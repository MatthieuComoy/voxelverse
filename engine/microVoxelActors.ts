import * as THREE from 'three';
import { NpcRole } from '../types';
import {
  CharacterAppearance,
  DEFAULT_APPEARANCE,
  EYE_PALETTE,
  HAIR_PALETTE,
  OUTFIT_PALETTE,
  SCARF_PALETTE,
  SKIN_PALETTE,
  buildCharacterHeadPalette,
  clampAppearance,
  generateRandomAppearance,
  sculptCharacterHead,
} from './characterCustomization';
import { CustomPaletteEntry, VoxelMeshAccumulator, VoxelVolume } from './voxelVolumeMesher';

/**
 * Shared micro-voxel scales (strict power-of-two sub-divisions of the 1.0m terrain grid):
 * - MV = 0.0625m (1/16m) for articulated characters, wildlife & pack donkeys
 * - BV = 0.125m  (1/8m)  for curved wooden boats & billowing sails
 */
export const MV = 0.0625;
export const BV = 0.125;

let sharedMicroVoxelMat: THREE.MeshStandardMaterial | null = null;

/**
 * Shared vertex-colored PBR material used across every micro-voxel character,
 * creature, donkey, and boat for unified lighting, AO shading, and minimal WebGL state changes.
 * Marked with userData.shared = true so actor disposal never disposes the shared material.
 */
export function getSharedMicroVoxelMaterial(): THREE.MeshStandardMaterial {
  if (!sharedMicroVoxelMat) {
    sharedMicroVoxelMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.04,
    });
    sharedMicroVoxelMat.userData.shared = true;
  }
  return sharedMicroVoxelMat;
}

/**
 * Safely disposes geometries, textures, and non-shared materials inside any Object3D hierarchy.
 */
export function safeDisposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (!child.geometry.userData?.shared) {
        child.geometry.dispose();
      }
      const mat = child.material;
      if (Array.isArray(mat)) {
        for (const m of mat) {
          if (!m.userData?.shared) {
            if ('map' in m && m.map) (m.map as THREE.Texture).dispose();
            m.dispose();
          }
        }
      } else if (mat && !mat.userData?.shared) {
        if ('map' in mat && mat.map && !(mat.map as THREE.Texture).userData?.shared) {
          (mat.map as THREE.Texture).dispose();
        }
        mat.dispose();
      }
    } else if (child instanceof THREE.Sprite) {
      const mat = child.material;
      if (mat && !mat.userData?.shared) {
        if (mat.map && !mat.map.userData?.shared) {
          mat.map.dispose();
        }
        mat.dispose();
      }
    }
  });
}

/** Converts a 24-bit sRGB hex color into a VoxelMeshAccumulator CustomPaletteEntry. */
export function hexToPal(hex: number, jitter = 0.025, isEmissive = 0): CustomPaletteEntry {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  return [r, g, b, jitter, isEmissive];
}

/** Shades a 24-bit hex color by a scalar factor (e.g., 0.82 darker or 1.12 lighter). */
export function shadeHex(hex: number, factor: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 0xff) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 0xff) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((hex & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

/** Rasterizes a 3D line of voxels into a VoxelVolume with optional thickness radius (in voxels). */
export function voxLine(
  vol: VoxelVolume,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  mat: number,
  radius = 0
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) * 1.5));
  const r2 = radius * radius + 0.25;
  const ri = Math.ceil(radius);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.round(x0 + dx * t);
    const cy = Math.round(y0 + dy * t);
    const cz = Math.round(z0 + dz * t);
    if (ri <= 0) {
      vol.set(cx, cy, cz, mat);
    } else {
      for (let oy = -ri; oy <= ri; oy++) {
        for (let oz = -ri; oz <= ri; oz++) {
          for (let ox = -ri; ox <= ri; ox++) {
            if (ox * ox + oy * oy + oz * oz <= r2) {
              vol.set(cx + ox, cy + oy, cz + oz, mat);
            }
          }
        }
      }
    }
  }
}

/** Fills a vertical (Y-axis) voxel cylinder or hollow ring in a VoxelVolume. */
export function voxCylinderY(
  vol: VoxelVolume,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  rOuter: number,
  mat: number,
  rInner = 0
): void {
  const rMax = Math.ceil(rOuter);
  const rOut2 = rOuter * rOuter;
  const rIn2 = rInner > 0 ? rInner * rInner : -1;
  const ya = Math.round(Math.min(y0, y1));
  const yb = Math.round(Math.max(y0, y1));
  for (let y = ya; y <= yb; y++) {
    for (let dz = -rMax; dz <= rMax; dz++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 <= rOut2 && d2 >= rIn2) {
          vol.set(Math.round(cx + dx), y, Math.round(cz + dz), mat);
        }
      }
    }
  }
}

/** Fills an X-axis disk or ring (ideal for spoked wagon wheels in the YZ plane). */
export function voxDiskX(
  vol: VoxelVolume,
  x0: number,
  x1: number,
  cy: number,
  cz: number,
  rOuter: number,
  mat: number,
  rInner = 0
): void {
  const rMax = Math.ceil(rOuter);
  const rOut2 = rOuter * rOuter;
  const rIn2 = rInner > 0 ? rInner * rInner : -1;
  const xa = Math.round(Math.min(x0, x1));
  const xb = Math.round(Math.max(x0, x1));
  for (let x = xa; x <= xb; x++) {
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dz = -rMax; dz <= rMax; dz++) {
        const d2 = dy * dy + dz * dz;
        if (d2 <= rOut2 && d2 >= rIn2) {
          vol.set(x, Math.round(cy + dy), Math.round(cz + dz), mat);
        }
      }
    }
  }
}

/** Fills a Z-axis disk or ring (ideal for ship helm wheels, portholes & windmill hubs in the XY plane). */
export function voxDiskZ(
  vol: VoxelVolume,
  cx: number,
  cy: number,
  z0: number,
  z1: number,
  rOuter: number,
  mat: number,
  rInner = 0
): void {
  const rMax = Math.ceil(rOuter);
  const rOut2 = rOuter * rOuter;
  const rIn2 = rInner > 0 ? rInner * rInner : -1;
  const za = Math.round(Math.min(z0, z1));
  const zb = Math.round(Math.max(z0, z1));
  for (let z = za; z <= zb; z++) {
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= rOut2 && d2 >= rIn2) {
          vol.set(Math.round(cx + dx), Math.round(cy + dy), z, mat);
        }
      }
    }
  }
}

/** Fills a sculpted 3D voxel ellipsoid (ideal for stones, cushions, barrels, bird bodies). */
export function voxEllipsoid(
  vol: VoxelVolume,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  mat: number
): void {
  const mx = Math.ceil(rx);
  const my = Math.ceil(ry);
  const mz = Math.ceil(rz);
  for (let y = -my; y <= my; y++) {
    const ny = ry > 0 ? y / ry : 0;
    for (let z = -mz; z <= mz; z++) {
      const nz = rz > 0 ? z / rz : 0;
      for (let x = -mx; x <= mx; x++) {
        const nx = rx > 0 ? x / rx : 0;
        if (nx * nx + ny * ny + nz * nz <= 1.0) {
          vol.set(Math.round(cx + x), Math.round(cy + y), Math.round(cz + z), mat);
        }
      }
    }
  }
}

/**
 * Compiles a local VoxelVolume into a single face-culled, 4-corner AO-shaded THREE.Mesh.
 * (offsetX, offsetY, offsetZ) places voxel grid corner (0,0,0) in local pivot space.
 */
export function compileVolumeMesh(
  vol: VoxelVolume,
  palette: Record<number, CustomPaletteEntry>,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  options?: {
    castShadow?: boolean;
    receiveShadow?: boolean;
    seed?: number;
    material?: THREE.Material;
    sharedGeometry?: boolean;
  }
): THREE.Mesh {
  const acc = new VoxelMeshAccumulator();
  acc.appendVolume(vol, {
    worldX: offsetX,
    worldY: offsetY,
    worldZ: offsetZ,
    customPalette: palette,
    seed: options?.seed ?? 101,
  });
  const { opaqueGeometry, emissiveGeometry } = acc.build();
  const geo = opaqueGeometry ?? emissiveGeometry ?? new THREE.BufferGeometry();
  if (options?.sharedGeometry) {
    geo.userData.shared = true;
  }
  const mesh = new THREE.Mesh(geo, options?.material ?? getSharedMicroVoxelMaterial());
  mesh.castShadow = options?.castShadow ?? true;
  mesh.receiveShadow = options?.receiveShadow ?? true;
  return mesh;
}

/**
 * Compiles a VoxelVolume that contains both opaque AND emissive voxels (isEmissive = 1)
 * into a pair of crisp face-culled meshes sharing one parent Group, returning the
 * per-rig emissive material so lanterns / windows can pulse dynamically at dusk.
 */
export function compileVolumeWithEmissive(
  vol: VoxelVolume,
  palette: Record<number, CustomPaletteEntry>,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  options?: {
    castShadow?: boolean;
    receiveShadow?: boolean;
    seed?: number;
    emissiveColor?: number;
    emissiveIntensity?: number;
    emissiveMaterial?: THREE.MeshStandardMaterial;
  }
): {
  group: THREE.Group;
  opaqueMesh: THREE.Mesh | null;
  emissiveMesh: THREE.Mesh | null;
  emissiveMat: THREE.MeshStandardMaterial | null;
} {
  const acc = new VoxelMeshAccumulator();
  acc.appendVolume(vol, {
    worldX: offsetX,
    worldY: offsetY,
    worldZ: offsetZ,
    customPalette: palette,
    seed: options?.seed ?? 101,
  });
  const { opaqueGeometry, emissiveGeometry } = acc.build();
  const group = new THREE.Group();
  let opaqueMesh: THREE.Mesh | null = null;
  let emissiveMesh: THREE.Mesh | null = null;
  let emissiveMat: THREE.MeshStandardMaterial | null = options?.emissiveMaterial ?? null;

  if (opaqueGeometry) {
    opaqueMesh = new THREE.Mesh(opaqueGeometry, getSharedMicroVoxelMaterial());
    opaqueMesh.castShadow = options?.castShadow ?? true;
    opaqueMesh.receiveShadow = options?.receiveShadow ?? true;
    group.add(opaqueMesh);
  }
  if (emissiveGeometry) {
    if (!emissiveMat) {
      emissiveMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        emissive: options?.emissiveColor ?? 0xffa838,
        emissiveIntensity: options?.emissiveIntensity ?? 0.5,
        roughness: 0.35,
      });
    }
    emissiveMesh = new THREE.Mesh(emissiveGeometry, emissiveMat);
    emissiveMesh.castShadow = false;
    emissiveMesh.receiveShadow = false;
    group.add(emissiveMesh);
  }
  return { group, opaqueMesh, emissiveMesh, emissiveMat };
}

/**
 * Shared sculpted dusk lantern with dark iron cage, brass cap & animated amber voxel core.
 */
export function buildVoxelLantern(): {
  group: THREE.Group;
  glowMat: THREE.MeshStandardMaterial;
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x2d323b, 0.02),       // wrought iron cage
    2: hexToPal(0xd6a446, 0.02),       // brass cap & handle
    3: hexToPal(0xffe6a6, 0.015, 1),   // warm glowing amber core (emissive voxel)
  };
  const v = new VoxelVolume(4, 6, 4, MV);
  // Base plate
  v.fillBox(0, 0, 0, 3, 0, 3, 1);
  // Corner iron struts
  v.fillBox(0, 1, 0, 0, 3, 0, 1);
  v.fillBox(3, 1, 0, 3, 3, 0, 1);
  v.fillBox(0, 1, 3, 0, 3, 3, 1);
  v.fillBox(3, 1, 3, 3, 3, 3, 1);
  // Glowing 2x3x2 voxel glass core
  v.fillBox(1, 1, 1, 2, 3, 2, 3);
  // Brass hood + finial + loop handle
  v.fillBox(0, 4, 0, 3, 4, 3, 2);
  v.fillBox(1, 5, 1, 2, 5, 2, 2);

  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0xffa838,
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });

  const { group } = compileVolumeWithEmissive(v, P, -2 * MV, -5 * MV, -2 * MV, {
    castShadow: false,
    receiveShadow: false,
    seed: 71,
    emissiveMaterial: glowMat,
  });

  return { group, glowMat };
}

// ============================================================================
// 1. PLAYER TRAVELER MICRO-VOXEL RIG (0.0625m character + 0.125m hang glider)
// ============================================================================

export interface PlayerRigMeshes {
  torsoMesh: THREE.Mesh;
  leftLegMesh: THREE.Mesh;
  rightLegMesh: THREE.Mesh;
  leftArmMesh: THREE.Mesh;
  rightArmMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  scarfTailMesh: THREE.Mesh;
  gliderMesh: THREE.Mesh;
}

export function buildPlayerRigMeshes(rawAppearance?: CharacterAppearance): PlayerRigMeshes {
  const appearance = clampAppearance(rawAppearance ?? DEFAULT_APPEARANCE);
  const outfitHex = OUTFIT_PALETTE[appearance.outfitColorIdx].hex;
  const scarfHex = SCARF_PALETTE[appearance.scarfColorIdx].hex;
  const skinHex = SKIN_PALETTE[appearance.skinToneIdx].hex;

  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(outfitHex, 0.025),                  // explorer tunic
    2: hexToPal(shadeHex(outfitHex, 0.76), 0.02),   // tunic shadow / trim
    3: hexToPal(shadeHex(outfitHex, 0.64), 0.02),   // trouser deep tone
    4: hexToPal(0x5a361e, 0.03),                    // dark leather (boots, belt, pack)
    5: hexToPal(0x7c4e2d, 0.03),                    // warm saddle leather (cuffs, straps)
    6: hexToPal(0xdca84c, 0.02),                    // gleaming brass (buckle, clasps)
    7: hexToPal(skinHex, 0.015),                    // selected skin tone
    8: hexToPal(shadeHex(skinHex, 0.88), 0.015),    // shaded skin / hand crease
    11: hexToPal(scarfHex, 0.025),                  // explorer scarf
    12: hexToPal(shadeHex(scarfHex, 0.78), 0.02),   // scarf fold shadow
    13: hexToPal(0xe3b14d, 0.03),                   // golden rolled bedroll
    14: hexToPal(0xf3ebd8, 0.02),                   // cream undershirt collar / boot laces
    17: hexToPal(0x382112, 0.02),                   // boot sole
  };

  // --- Legs (4×10×5 voxels -> 0.25 × 0.625 × 0.3125m; pivot at top y = 0.62m) ---
  const buildLeg = (seed: number): THREE.Mesh => {
    const v = new VoxelVolume(4, 10, 5, MV);
    // Boot sole & toe box
    v.fillBox(0, 0, 0, 3, 0, 4, 17);
    v.fillBox(0, 1, 0, 3, 2, 4, 4);
    v.set(1, 2, 4, 5);
    v.set(2, 2, 4, 5);
    // Folded leather boot cuff
    v.fillBox(0, 3, 0, 3, 3, 3, 5);
    // Trousers
    v.fillBox(0, 4, 0, 3, 9, 3, 3);
    // Subtle trouser knee highlight
    v.fillBox(1, 5, 3, 2, 6, 3, 2);
    return compileVolumeMesh(v, P, -2 * MV, -10 * MV, -1.8 * MV, { seed });
  };
  const leftLegMesh = buildLeg(11);
  const rightLegMesh = buildLeg(17);

  // --- Torso + Belt + Brass Buckle + Backpack + Rolled Bedroll + Scarf Collar ---
  const tv = new VoxelVolume(10, 13, 12, MV);
  // Base tunic (z = 5..10, y = 0..9)
  tv.fillBox(0, 0, 5, 9, 9, 10, 1);
  // Tunic hem trim & side seams
  tv.fillBox(0, 0, 5, 9, 0, 10, 2);
  tv.fillBox(0, 1, 7, 0, 9, 8, 2);
  tv.fillBox(9, 1, 7, 9, 9, 8, 2);
  // V-neck cream undershirt at chest top
  tv.fillBox(3, 8, 10, 6, 9, 10, 14);
  tv.fillBox(4, 7, 10, 5, 7, 10, 14);
  // Leather belt & shining brass buckle
  tv.fillBox(0, 1, 5, 9, 2, 10, 4);
  tv.fillBox(4, 1, 10, 5, 2, 10, 6);
  // Shoulder pack straps down front chest
  tv.fillBox(2, 3, 10, 2, 9, 10, 5);
  tv.fillBox(7, 3, 10, 7, 9, 10, 5);
  // Backpack on back (z = 1..4, y = 2..8)
  tv.fillBox(1, 2, 1, 8, 8, 4, 4);
  // Backpack top flap & leather trim
  tv.fillBox(1, 6, 1, 8, 8, 1, 5);
  tv.fillBox(1, 8, 2, 8, 8, 4, 5);
  // Brass pack clasp & side pouch detail
  tv.fillBox(4, 5, 1, 5, 6, 1, 6);
  tv.fillBox(1, 3, 2, 1, 5, 3, 5);
  tv.fillBox(8, 3, 2, 8, 5, 3, 5);
  // Golden-ochre rolled bedroll perched atop backpack (y = 9..11, z = 1..4)
  tv.fillBox(0, 9, 2, 9, 11, 3, 13);
  tv.fillBox(0, 10, 1, 9, 10, 4, 13);
  // Leather bedroll tie straps
  tv.fillBox(2, 9, 1, 2, 11, 4, 4);
  tv.fillBox(7, 9, 1, 7, 11, 4, 4);
  // Cozy wrapped scarf collar (y = 10..11, z = 4..11)
  tv.fillBox(1, 10, 5, 8, 11, 10, 11);
  tv.fillBox(2, 10, 11, 7, 11, 11, 11);
  tv.fillBox(3, 10, 11, 6, 10, 11, 12);
  tv.fillBox(1, 10, 4, 8, 11, 4, 12);

  const torsoMesh = compileVolumeMesh(tv, P, -5 * MV, 0.625, -8 * MV, { seed: 23 });

  // --- Billowing Voxel Scarf Tail (pivot at (0.12, 1.28, -0.26)) ---
  const sv = new VoxelVolume(4, 3, 10, MV);
  sv.fillBox(0, 1, 6, 3, 2, 9, 11);
  sv.fillBox(0, 1, 2, 3, 1, 6, 11);
  sv.fillBox(1, 0, 0, 2, 1, 3, 12);
  sv.set(0, 1, 1, 11);
  sv.set(3, 1, 1, 11);
  sv.set(0, 0, 0, 12);
  sv.set(3, 0, 0, 12);
  const scarfTailMesh = compileVolumeMesh(sv, P, -2 * MV, -1.5 * MV, -9 * MV, {
    castShadow: true,
    seed: 29,
  });

  // --- Arms (4×10×4 voxels; shoulder pivot at top) ---
  const buildArm = (isRight: boolean): THREE.Mesh => {
    const v = new VoxelVolume(4, 10, 4, MV);
    // Tunic shoulder & sleeve
    v.fillBox(0, 4, 0, 3, 9, 3, 1);
    // Shoulder trim cap
    v.fillBox(0, 8, 0, 3, 9, 3, 2);
    // Leather adventurer bracer cuff
    v.fillBox(0, 2, 0, 3, 3, 3, 5);
    v.set(isRight ? 3 : 0, 3, 2, 6); // tiny brass wrist stud
    // Warm skin hand
    v.fillBox(0, 0, 0, 3, 1, 3, 7);
    v.set(isRight ? 0 : 3, 0, 3, 8); // subtle thumb shading
    return compileVolumeMesh(v, P, -2 * MV, -9 * MV, -2 * MV, { seed: isRight ? 37 : 31 });
  };
  const leftArmMesh = buildArm(false);
  const rightArmMesh = buildArm(true);

  // --- Expressive 16×16×16 Customizable Micro-Voxel Head (30×30×30×30 styles!) ---
  const hv = new VoxelVolume(16, 16, 16, MV);
  const { palette: headPalette, slots: headSlots } = buildCharacterHeadPalette(
    appearance,
    hexToPal,
    shadeHex
  );
  sculptCharacterHead(hv, appearance, headSlots);
  const headMesh = compileVolumeMesh(hv, headPalette, -8 * MV, -1 * MV, -8 * MV, { seed: 41 });

  // --- Sculpted Wooden-Framed Canvas Hang Glider (at BV = 0.125m) ---
  const GP: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x5c3b20, 0.03), // dark timber keel & spars
    2: hexToPal(0x875a34, 0.03), // warm wood ribs & grip bar
    3: hexToPal(0xf5ebd8, 0.02), // stitched cream sail canvas
    4: hexToPal(0xd45235, 0.025), // terracotta adventure wing stripe
    5: hexToPal(0xdca84c, 0.02), // brass wing fittings
  };
  // Width: 35 voxels (4.375m wingspan), Height: 6 voxels, Depth: 18 voxels (2.25m)
  const gv = new VoxelVolume(35, 6, 18, BV);
  const cx = 17;
  // Central keel beam + nose brass cap
  gv.fillBox(cx, 2, 1, cx, 3, 17, 1);
  gv.set(cx, 3, 17, 5);
  // Swept chevron wings (symmetric left & right)
  for (let dx = 1; dx <= 16; dx++) {
    const sweepBack = Math.floor(dx * 0.45);
    const frontZ = Math.max(2, 15 - sweepBack);
    const backZ = Math.max(1, frontZ - Math.max(4, 11 - Math.floor(dx * 0.35)));
    const wingY = dx > 10 ? 4 : 3;

    for (const side of [-1, 1]) {
      const wx = cx + side * dx;
      // Leading edge wooden spar
      gv.set(wx, wingY, frontZ, 1);
      gv.set(wx, wingY, frontZ - 1, 2);
      // Canvas sail wing + terracotta adventure stripe
      for (let wz = backZ; wz <= frontZ - 2; wz++) {
        const isStripe = wz === backZ + 2 || wz === backZ + 3;
        const isRib = dx === 5 || dx === 10 || dx === 14;
        gv.set(wx, wingY, wz, isRib ? 2 : isStripe ? 4 : 3);
      }
      // Subtle downward control strut near center
      if (dx === 4) {
        gv.set(wx, 1, 10, 2);
        gv.set(wx, 2, 10, 2);
      }
    }
  }
  // Control grip crossbar below keel
  gv.fillBox(cx - 4, 0, 10, cx + 4, 0, 10, 2);
  gv.set(cx - 4, 1, 10, 5);
  gv.set(cx + 4, 1, 10, 5);

  const gliderMesh = compileVolumeMesh(gv, GP, -(cx + 0.5) * BV, -3 * BV, -10 * BV, {
    castShadow: true,
    receiveShadow: false,
    seed: 53,
  });

  return {
    torsoMesh,
    leftLegMesh,
    rightLegMesh,
    leftArmMesh,
    rightArmMesh,
    headMesh,
    scarfTailMesh,
    gliderMesh,
  };
}

/**
 * Builds an articulated standalone player preview rig for the 3D Character Creator stage.
 */
export function buildPlayerPreviewGroup(appearance: CharacterAppearance): {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  head: THREE.Group;
  scarfTail: THREE.Mesh;
} {
  const rig = buildPlayerRigMeshes(appearance);
  // Preview doesn't display the hang glider — dispose its geometry cleanly immediately.
  rig.gliderMesh.geometry.dispose();

  const group = new THREE.Group();

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.16, 0.625, 0);
  leftLeg.add(rig.leftLegMesh);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.16, 0.625, 0);
  rightLeg.add(rig.rightLegMesh);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.4, 1.22, 0);
  leftArm.add(rig.leftArmMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.4, 1.22, 0);
  rightArm.add(rig.rightArmMesh);

  const head = new THREE.Group();
  head.position.set(0, 1.36, 0);
  head.add(rig.headMesh);

  rig.scarfTailMesh.position.set(0.12, 1.28, -0.26);

  group.add(leftLeg, rightLeg, rig.torsoMesh, rig.scarfTailMesh, leftArm, rightArm, head);

  return {
    group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    head,
    scarfTail: rig.scarfTailMesh,
  };
}

// ============================================================================
// 2. UNIFIED HUMANOID MICRO-VOXEL BUILDER (Town NPCs & Traveling Road Parties)
// ============================================================================

export type HumanoidKind =
  | NpcRole
  | 'merchant'
  | 'escort'
  | 'scout'
  | 'scholar'
  | 'wayfarer';

export interface HumanoidSpec {
  kind: HumanoidKind;
  tunicHex: number;
  sleeveHex: number;
  pantsHex: number;
  cloakHex?: number;
  hatHex?: number;
  kPrimary: number;
  kSecondary: number;
  kAccent?: number;
  seed: number;
  carryLantern?: boolean;
}

export interface HumanoidRig {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  head: THREE.Group;
  lanternGroup: THREE.Group;
  lanternMat: THREE.MeshStandardMaterial;
}

const SKIN_TONES = [0xf6d5b8, 0xf2c8a0, 0xebc098, 0xdca87c, 0xc68e62, 0x9e6a46, 0xf5cfb2];
const HAIR_TONES = [
  0x3b2618, // warm chestnut
  0x5c3c24, // sunlit brown
  0x221d1b, // raven black
  0xc9964c, // honey blonde
  0x9c4824, // auburn copper
  0xb56230, // bright ginger
  0x705843, // ash brown
  0xb8b2a6, // warm silver
  0x4a2f1e, // espresso
];
const EYE_TONES = [0x1b212d, 0x3b281c, 0x2a523c, 0x2b4d6e];
const VILLAGER_ACCENTS = [
  0xd96b52, // coral rust
  0xe3b856, // marigold
  0x5b8c6b, // sage leaf
  0x587da6, // cornflower
  0xb8768f, // dusty rose
  0xf2ead7, // warm cream
  0x8a6d9e, // heather plum
  0xc98a4b, // warm ochre
];

function seededPick(seed: number, salt: number, mod: number): number {
  const h = Math.imul((seed ^ (salt * 374761393)) >>> 0, 668265263);
  return ((h ^ (h >>> 13)) >>> 0) % mod;
}

export function buildHumanoidRig(spec: HumanoidSpec): HumanoidRig {
  const {
    kind,
    tunicHex,
    sleeveHex,
    pantsHex,
    cloakHex,
    hatHex,
    kPrimary,
    kSecondary,
    kAccent = kSecondary,
    seed,
  } = spec;

  // Full 30×30×30×30 randomized character appearance for every town NPC & road traveler!
  const npcAppearance = generateRandomAppearance(seed, true);
  if (kind === 'scholar' && npcAppearance.eyeStyle < 16) {
    npcAppearance.eyeStyle = 16 + seededPick(seed, 77, 3); // scholar glasses / monocle
  }

  const skinHex = SKIN_PALETTE[npcAppearance.skinToneIdx].hex;
  const hairHex =
    kind === 'priest' || kind === 'mayor'
      ? seededPick(seed, 2, 2) === 0
        ? 0xb8b2a6
        : HAIR_PALETTE[npcAppearance.hairColorIdx].hex
      : HAIR_PALETTE[npcAppearance.hairColorIdx].hex;
  const eyeHex = EYE_PALETTE[npcAppearance.eyeColorIdx].hex;
  const altEyeHex = EYE_PALETTE[(npcAppearance.eyeColorIdx + 5) % EYE_PALETTE.length].hex;
  const accentHex = VILLAGER_ACCENTS[seededPick(seed, 4, VILLAGER_ACCENTS.length)];
  const isTraveler =
    kind === 'merchant' ||
    kind === 'explorer' ||
    kind === 'escort' ||
    kind === 'scout' ||
    kind === 'scholar' ||
    kind === 'wayfarer';

  // Facial hair harmonizes cleanly with hairstyles (avoiding bearded pigtails)
  const facialHairRoll = seededPick(seed, 6, 10);
  const longHairStyles = new Set([3, 4, 5, 11, 12, 13, 18, 19, 27]);
  const facialHair: 'none' | 'mustache' | 'beard' =
    kind === 'blacksmith' || kind === 'mayor'
      ? 'beard'
      : kind === 'merchant' || kind === 'carpenter'
        ? facialHairRoll < 6
          ? 'beard'
          : 'mustache'
        : longHairStyles.has(npcAppearance.hairStyle)
          ? 'none'
          : facialHairRoll < 2
            ? 'beard'
            : facialHairRoll === 2
              ? 'mustache'
              : 'none';

  // Villager outfit & hat diversity so every resident feels like a unique individual!
  const villagerOutfit = seededPick(seed, 9, 6); // 0=vest, 1=striped, 2=scarf, 3=apron_dress, 4=capelet, 5=suspenders
  const villagerHatStyle = seededPick(seed, 10, 10); // 0..5=hatless (60% showcase 30 hairstyles!), 6=beret, 7=beanie, 8=sun_hat, 9=flower_ribbon
  const isSkirtSilhouette =
    kind === 'villager' && (villagerOutfit === 3 || (villagerOutfit === 4 && seededPick(seed, 11, 2) === 0));

  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(tunicHex, 0.025),
    2: hexToPal(shadeHex(tunicHex, 0.78), 0.02),
    3: hexToPal(sleeveHex, 0.025),
    4: hexToPal(pantsHex, 0.025),
    5: hexToPal(0x4b2f1b, 0.03),   // leather boots / belt / pack
    6: hexToPal(0x6e4729, 0.03),   // warm leather strap / wood handle
    7: hexToPal(skinHex, 0.015),
    8: hexToPal(shadeHex(skinHex, 0.89), 0.015), // blush / nose / ears
    9: hexToPal(hairHex, 0.03),
    10: hexToPal(eyeHex, 0.01),    // varied eye color
    11: hexToPal(0xffffff, 0.0),   // eye highlight / white chef toque / collar
    12: hexToPal(kPrimary, 0.025), // kingdom primary
    13: hexToPal(kSecondary, 0.025), // kingdom secondary
    14: hexToPal(kAccent, 0.02),   // kingdom accent / gold
    15: hexToPal(0x9ca7b5, 0.02),  // forged steel armor / tools
    16: hexToPal(0x636c78, 0.02),  // dark iron / steel shadow
    17: hexToPal(cloakHex ?? kSecondary, 0.025), // cloak / apron accent
    18: hexToPal(hatHex ?? 0x7a5131, 0.03),      // hat / straw / hood
    19: hexToPal(0xdca84c, 0.02),  // brass buckle / gold stole / spectacles
    20: hexToPal(0xe0ad62, 0.03),  // baked bread / bedroll / straw light
    21: hexToPal(0x88b4c9, 0.02),  // fish scales / scholar crystal
    22: hexToPal(accentHex, 0.025), // individual scarf / vest / stripe / ribbon accent
    23: hexToPal(0xdf8d84, 0.015), // warm rosy cheek / blossom flower
    24: hexToPal(0xf5efe2, 0.02),  // crisp linen shirt / cream stripes
    25: hexToPal(shadeHex(hairHex, 1.18), 0.025), // sunlit hair highlight
    26: hexToPal(altEyeHex, 0.01),                // heterochromia second eye
    27: hexToPal(0x282d36, 0.02),                 // dark eyewear / eyepatch frame
    28: hexToPal(shadeHex(skinHex, 0.93), 0.015), // subtle nose highlight
  };

  const group = new THREE.Group();

  // Natural per-NPC stature variation centered on the 1.985m player height
  const heightScale =
    kind === 'guard' || kind === 'escort' || kind === 'blacksmith'
      ? 1.01 + seededPick(seed, 12, 7) * 0.008
      : 0.965 + seededPick(seed, 12, 13) * 0.006;
  const widthScale =
    kind === 'blacksmith' || kind === 'guard' || kind === 'escort'
      ? 1.02 + seededPick(seed, 13, 6) * 0.009
      : kind === 'baker'
        ? 1.02 + seededPick(seed, 13, 5) * 0.01
        : 0.965 + seededPick(seed, 13, 11) * 0.007;
  group.scale.set(widthScale, heightScale, widthScale);

  // --- 1. Sculpted Legs (10 voxels = 0.625m, matching player hip height!) ---
  const buildLeg = (s: number): THREE.Mesh => {
    const v = new VoxelVolume(4, 10, 4, MV);
    // Boots / shoes
    v.fillBox(0, 0, 0, 3, 2, 3, kind === 'guard' || kind === 'escort' ? 16 : 5);
    v.fillBox(0, 2, 0, 3, 2, 3, kind === 'guard' || kind === 'escort' ? 15 : 6);
    // Pants or skirt lower hem
    v.fillBox(0, 3, 0, 3, 9, 3, isSkirtSilhouette ? 1 : 4);
    if (isSkirtSilhouette) {
      v.fillBox(0, 3, 0, 3, 3, 3, 22); // embroidered hem
    }
    return compileVolumeMesh(v, P, -2 * MV, -10 * MV, -2 * MV, { seed: s });
  };

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.155, 10 * MV, 0);
  leftLeg.add(buildLeg(seed + 1));

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.155, 10 * MV, 0);
  rightLeg.add(buildLeg(seed + 2));
  group.add(leftLeg, rightLeg);

  // --- 2. Sculpted Role & Villager Torso (y = 10*MV..21*MV = 0.625..1.3125m + neck to 1.375m) ---
  // Grid: 10 wide × 13 tall × 11 deep (body sits in z = 4..9; back cloak/pack in z = 0..3)
  const tv = new VoxelVolume(10, 13, 11, MV);
  // Base tunic (x = 0..9, y = 1..11, z = 4..9)
  tv.fillBox(0, 1, 4, 9, 11, 9, 1);
  // Subtle lower tunic hem
  tv.fillBox(0, 1, 4, 9, 1, 9, 2);
  // Belt + brass buckle
  tv.fillBox(0, 2, 4, 9, 3, 9, 5);
  tv.fillBox(4, 2, 9, 5, 3, 9, 19);
  // Sculpted neck column joining shoulders cleanly into head chin at y = 1.36m
  tv.fillBox(3, 12, 5, 6, 12, 8, 7);
  // Neck collar opening
  tv.fillBox(3, 11, 9, 6, 11, 9, 24);

  if (kind === 'baker') {
    tv.fillBox(1, 0, 9, 8, 9, 10, 17);
    tv.fillBox(2, 9, 9, 2, 11, 10, 17);
    tv.fillBox(7, 9, 9, 7, 11, 10, 17);
  } else if (kind === 'blacksmith') {
    tv.fillBox(1, 0, 9, 8, 10, 10, 5);
    tv.fillBox(2, 10, 9, 7, 11, 10, 6);
    tv.fillBox(0, 2, 4, 9, 3, 10, 5);
    tv.set(2, 3, 10, 15);
  } else if (kind === 'mayor') {
    tv.fillBox(0, 10, 3, 9, 12, 10, 13);
    tv.fillBox(4, 1, 9, 5, 11, 10, 14);
    tv.fillBox(3, 10, 10, 6, 10, 10, 19);
  } else if (kind === 'guard' || kind === 'escort') {
    tv.fillBox(0, 5, 4, 9, 11, 9, 15);
    tv.fillBox(0, 10, 4, 1, 12, 9, 15);
    tv.fillBox(8, 10, 4, 9, 12, 9, 15);
    tv.fillBox(2, 0, 4, 7, 9, 10, 12);
    tv.fillBox(4, 5, 10, 5, 8, 10, 13);
    tv.fillBox(0, 3, 4, 9, 4, 10, 5);
    tv.fillBox(4, 3, 10, 5, 4, 10, 19);
  } else if (kind === 'farmer') {
    tv.fillBox(1, 0, 4, 8, 8, 10, 4);
    tv.fillBox(2, 8, 9, 2, 11, 10, 4);
    tv.fillBox(7, 8, 9, 7, 11, 10, 4);
    tv.set(2, 8, 10, 19);
    tv.set(7, 8, 10, 19);
  } else if (kind === 'carpenter') {
    tv.fillBox(1, 0, 9, 8, 9, 10, 6);
    tv.fillBox(2, 3, 10, 7, 5, 10, 5);
  } else if (kind === 'fishmonger') {
    tv.fillBox(1, 0, 9, 8, 9, 10, 20);
    tv.fillBox(2, 9, 9, 7, 10, 10, 19);
  } else if (kind === 'priest') {
    tv.fillBox(0, 0, 4, 9, 11, 9, 1);
    tv.fillBox(3, 11, 4, 6, 12, 10, 11);
    tv.fillBox(4, 0, 9, 5, 10, 10, 19);
  } else if (kind === 'innkeeper') {
    tv.fillBox(1, 0, 9, 8, 8, 10, 24);
    tv.fillBox(0, 4, 4, 9, 11, 9, 2);
    tv.fillBox(3, 8, 9, 6, 11, 9, 24);
  } else if (kind === 'villager') {
    // 6 distinct everyday outfits so villagers feel lively and genuinely unique!
    if (villagerOutfit === 0) {
      // Crisp linen shirt beneath a buttoned woolen vest
      tv.fillBox(0, 2, 4, 9, 11, 9, 24);
      tv.fillBox(0, 3, 4, 3, 11, 10, 1);
      tv.fillBox(6, 3, 4, 9, 11, 10, 1);
      tv.fillBox(0, 3, 4, 9, 11, 5, 1);
      tv.set(3, 4, 10, 19);
      tv.set(3, 6, 10, 19);
      tv.set(3, 9, 10, 19);
    } else if (villagerOutfit === 1) {
      // Cozy horizontal striped countryside sweater
      tv.fillBox(0, 4, 4, 9, 5, 9, 24);
      tv.fillBox(0, 7, 4, 9, 8, 9, 22);
      tv.fillBox(0, 10, 4, 9, 11, 9, 24);
    } else if (villagerOutfit === 2) {
      // Cozy wrapped knit neck scarf with trailing front end
      tv.fillBox(1, 10, 4, 8, 12, 10, 22);
      tv.fillBox(6, 5, 10, 7, 10, 10, 22);
      tv.set(6, 4, 10, 24);
      tv.set(7, 4, 10, 24);
    } else if (villagerOutfit === 3) {
      // Embroidered tunic dress + patterned front apron
      tv.fillBox(0, 0, 4, 9, 11, 9, 1);
      tv.fillBox(2, 0, 9, 7, 8, 10, 24);
      tv.fillBox(2, 1, 10, 7, 1, 10, 22);
      tv.fillBox(3, 10, 9, 6, 11, 10, 24);
    } else if (villagerOutfit === 4) {
      // Cozy buttoned shoulder shawl / short capelet
      tv.fillBox(0, 9, 3, 9, 12, 10, 22);
      tv.fillBox(1, 4, 3, 8, 9, 3, 22);
      tv.fillBox(4, 10, 10, 5, 10, 10, 19); // brass brooch
    } else {
      // Rustic shirt + leather suspenders + woven pocket
      tv.fillBox(0, 2, 4, 9, 11, 9, 1);
      tv.fillBox(2, 3, 10, 2, 11, 10, 6);
      tv.fillBox(7, 3, 10, 7, 11, 10, 6);
      tv.set(2, 3, 10, 19);
      tv.set(7, 3, 10, 19);
      tv.fillBox(6, 5, 10, 8, 7, 10, 2);
    }
  }

  // Traveling road party cloak + adventurer backpack + rolled bedroll!
  if (isTraveler) {
    tv.fillBox(0, 1, 3, 9, 11, 3, 17);
    tv.fillBox(1, 0, 2, 8, 9, 3, 17);
    tv.fillBox(0, 11, 4, 9, 12, 9, 17);
    if (kind !== 'escort') {
      tv.fillBox(2, 3, 0, 7, 9, 2, 5);
      tv.fillBox(2, 7, 0, 7, 9, 0, 6);
      tv.fillBox(4, 5, 0, 5, 6, 0, 19);
      tv.fillBox(1, 10, 0, 8, 11, 2, 20);
    }
    if (kind === 'merchant') {
      for (let i = 0; i < 6; i++) {
        tv.set(2 + i, 4 + i, 10, 19);
      }
      tv.fillBox(7, 2, 9, 9, 4, 10, 6);
    }
  }

  const torsoMesh = compileVolumeMesh(tv, P, -5 * MV, 9 * MV, -7 * MV, { seed: seed + 3 });
  group.add(torsoMesh);

  // --- 3. Sculpted Arms + Role Handheld Props (10-voxel arm matching player shoulder y = 1.22m) ---
  const buildArm = (isRight: boolean): THREE.Mesh => {
    const v = new VoxelVolume(4, 16, 16, MV);
    const armClothId = kind === 'villager' && villagerOutfit === 0 ? 24 : 3;
    v.fillBox(0, 7, 4, 3, 13, 7, armClothId);
    if (kind === 'villager' && villagerOutfit === 1) {
      v.fillBox(0, 10, 4, 3, 10, 7, 24);
    }
    v.fillBox(0, 6, 4, 3, 6, 7, kind === 'guard' || kind === 'escort' ? 15 : 6);
    v.fillBox(0, 4, 4, 3, 5, 7, 7);

    if (isRight) {
      if (kind === 'baker') {
        v.fillBox(0, 3, 7, 3, 5, 11, 20);
        v.fillBox(1, 5, 8, 2, 5, 10, 6);
      } else if (kind === 'blacksmith') {
        v.fillBox(1, 3, 6, 2, 4, 11, 6);
        v.fillBox(0, 2, 11, 3, 5, 13, 16);
        v.fillBox(0, 3, 11, 3, 4, 13, 15);
      } else if (kind === 'carpenter') {
        v.fillBox(1, 3, 6, 2, 4, 10, 6);
        v.fillBox(0, 2, 10, 3, 5, 12, 20);
      } else if (kind === 'fishmonger') {
        v.fillBox(1, 2, 7, 2, 4, 11, 21);
        v.fillBox(1, 1, 11, 2, 5, 12, 15);
        v.set(1, 4, 8, 10);
      } else if (kind === 'guard' || kind === 'escort') {
        v.fillBox(1, 0, 8, 2, 13, 9, 6);
        v.fillBox(1, 13, 8, 2, 15, 9, 15);
        v.fillBox(1, 11, 6, 2, 12, 7, 12);
        v.fillBox(1, 11, 5, 2, 11, 5, 13);
      } else if (kind === 'scout' || kind === 'scholar' || kind === 'wayfarer' || kind === 'explorer') {
        v.fillBox(1, 0, 8, 2, 14, 9, 6);
        if (kind === 'scholar') {
          v.fillBox(1, 14, 8, 2, 15, 9, 21);
        } else {
          v.fillBox(1, 14, 8, 2, 14, 9, 19);
        }
      }
    }

    return compileVolumeMesh(v, P, -2 * MV, -13 * MV, -5.5 * MV, {
      seed: seed + (isRight ? 5 : 4),
    });
  };

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.39, 1.22, 0);
  leftArm.add(buildArm(false));

  const lantern = buildVoxelLantern();
  lantern.group.position.set(0, -0.56, 0.1);
  lantern.group.visible = Boolean(spec.carryLantern);
  leftArm.add(lantern.group);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.39, 1.22, 0);
  rightArm.add(buildArm(true));
  group.add(leftArm, rightArm);

  // --- 4. Sculpted Expressive 16×16×16 Head (30 heads × 30 hairstyles × 30 eyes × 30 noses!) ---
  const hv = new VoxelVolume(16, 16, 16, MV);
  const wearsClosedHat =
    kind === 'baker' ||
    kind === 'mayor' ||
    kind === 'guard' ||
    kind === 'escort' ||
    kind === 'farmer' ||
    kind === 'carpenter' ||
    kind === 'fishmonger' ||
    kind === 'merchant' ||
    kind === 'wayfarer' ||
    kind === 'explorer' ||
    kind === 'scout' ||
    kind === 'scholar' ||
    (kind === 'villager' && villagerHatStyle >= 6 && villagerHatStyle <= 8);

  sculptCharacterHead(
    hv,
    npcAppearance,
    {
      skin: 7,
      skinShade: 8,
      skinNose: 28,
      hair: 9,
      hairHighlight: 25,
      eye: 10,
      eyeHighlight: 11,
      eyeAlt: 26,
      blush: 23,
      accent: 22,
      brass: 19,
      darkFrame: 27,
      cream: 24,
    },
    {
      hasHatCoveringTop: wearsClosedHat,
      facialHair,
    }
  );

  // Role-specific & varied villager headwear positioned cleanly on 16×16×16 skull (x=4..11, y=8..15, z=4..11)
  if (kind === 'baker') {
    hv.fillBox(4, 9, 4, 11, 10, 11, 11);
    hv.fillBox(3, 11, 3, 12, 13, 12, 11);
    hv.fillBox(4, 14, 4, 11, 14, 11, 11);
  } else if (kind === 'blacksmith') {
    hv.fillBox(3, 8, 3, 12, 9, 12, 18);
    hv.fillBox(7, 6, 2, 8, 8, 3, 18);
  } else if (kind === 'mayor') {
    hv.fillBox(2, 9, 2, 13, 9, 13, 12);
    hv.fillBox(4, 10, 4, 11, 12, 11, 12);
    hv.fillBox(4, 10, 11, 11, 10, 11, 14);
    hv.fillBox(11, 11, 6, 12, 14, 7, 13);
    hv.set(12, 15, 6, 14);
  } else if (kind === 'guard' || kind === 'escort') {
    hv.fillBox(3, 8, 3, 12, 11, 12, 15);
    hv.fillBox(4, 12, 4, 11, 12, 11, 15);
    hv.fillBox(3, 4, 4, 3, 8, 9, 16);
    hv.fillBox(12, 4, 4, 12, 8, 9, 16);
    hv.fillBox(7, 5, 12, 8, 8, 12, 15);
    hv.fillBox(7, 12, 3, 8, 15, 10, 13);
    hv.fillBox(7, 10, 2, 8, 13, 3, 12);
  } else if (kind === 'farmer') {
    hv.fillBox(1, 9, 1, 14, 9, 14, 20);
    hv.fillBox(4, 10, 4, 11, 12, 11, 20);
    hv.fillBox(4, 10, 4, 11, 10, 11, 18);
  } else if (kind === 'carpenter') {
    hv.fillBox(3, 9, 3, 12, 11, 12, 18);
    hv.fillBox(4, 9, 12, 11, 9, 13, 6);
  } else if (kind === 'fishmonger') {
    hv.fillBox(3, 9, 3, 12, 10, 12, 18);
    hv.fillBox(4, 11, 4, 11, 12, 11, 18);
    hv.fillBox(6, 13, 6, 9, 13, 9, 11);
  } else if (kind === 'merchant' || kind === 'wayfarer' || kind === 'explorer') {
    hv.fillBox(2, 9, 2, 13, 9, 13, 18);
    hv.fillBox(4, 10, 4, 11, 12, 11, 18);
    hv.fillBox(4, 10, 4, 11, 10, 11, 5);
    hv.fillBox(11, 11, 7, 12, 14, 8, 13);
  } else if (kind === 'scout') {
    hv.fillBox(3, 8, 3, 12, 11, 12, 17);
    hv.fillBox(3, 3, 3, 12, 8, 5, 17);
    hv.fillBox(3, 4, 5, 3, 8, 10, 17);
    hv.fillBox(12, 4, 5, 12, 8, 10, 17);
    hv.fillBox(4, 10, 12, 11, 10, 12, 17);
  } else if (kind === 'scholar') {
    hv.fillBox(3, 9, 3, 12, 12, 12, 18);
    hv.fillBox(2, 12, 2, 13, 12, 13, 18);
    hv.fillBox(12, 9, 8, 13, 11, 9, 19);
  } else if (kind === 'innkeeper') {
    hv.fillBox(3, 8, 4, 12, 9, 11, 17);
  } else if (kind === 'villager') {
    if (villagerHatStyle === 6) {
      // Cozy tilted artist / village beret
      hv.fillBox(3, 10, 3, 12, 11, 12, 18);
      hv.fillBox(4, 12, 4, 12, 12, 11, 18);
      hv.set(8, 13, 7, 22);
    } else if (villagerHatStyle === 7) {
      // Ribbed knit beanie with pom-pom
      hv.fillBox(3, 9, 3, 12, 10, 12, 22);
      hv.fillBox(4, 11, 4, 11, 12, 11, 18);
      hv.fillBox(6, 13, 6, 9, 13, 9, 24);
    } else if (villagerHatStyle === 8) {
      // Wide woven sun hat with ribbon
      hv.fillBox(2, 9, 2, 13, 9, 13, 20);
      hv.fillBox(4, 10, 4, 11, 11, 11, 20);
      hv.fillBox(4, 10, 4, 11, 10, 11, 22);
    } else if (villagerHatStyle === 9) {
      // Cozy headband with tucked meadow blossom (keeps hairstyle visible!)
      hv.fillBox(3, 9, 4, 12, 9, 11, 22);
      hv.fillBox(10, 9, 10, 11, 10, 11, 23);
      hv.set(11, 10, 11, 20);
    }
    // villagerHatStyle 0..5 => hatless! Shows off all 30 sculpted hairstyles cleanly!
  }

  const head = new THREE.Group();
  head.position.set(0, 1.36, 0);
  head.add(compileVolumeMesh(hv, P, -8 * MV, -1 * MV, -8 * MV, { seed: seed + 7 }));
  group.add(head);

  return {
    group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    head,
    lanternGroup: lantern.group,
    lanternMat: lantern.glowMat,
  };
}

// ============================================================================
// 3. WILDLIFE MICRO-VOXEL RIGS (Sheep & Woodland Fox at 0.0625m)
// ============================================================================

export function buildSheepRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
} {
  const coatVariant = seededPick(seed, 31, 4);
  const woolMain = coatVariant === 2 ? 0xe5dac8 : coatVariant === 3 ? 0xc7bfb4 : 0xf5f2e8;
  const woolShade = shadeHex(woolMain, 0.91);
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(woolMain, 0.03),
    2: hexToPal(woolShade, 0.03),
    3: hexToPal(0x3b332d, 0.02),
    4: hexToPal(0x231e1a, 0.015),
    5: hexToPal(0xf5d6cc, 0.015),
    6: hexToPal(0x16191f, 0.01),
    7: hexToPal(0xffffff, 0.0),
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(12, 12, 20, MV);
  bv.fillBox(1, 1, 2, 10, 8, 14, 1);
  bv.fillBox(2, 9, 3, 9, 9, 13, 1);
  bv.fillBox(3, 9, 5, 8, 9, 11, 2);
  bv.fillBox(0, 2, 4, 0, 7, 12, 2);
  bv.fillBox(11, 2, 4, 11, 7, 12, 2);
  bv.fillBox(2, 0, 4, 9, 0, 12, 2);
  bv.fillBox(4, 3, 0, 7, 6, 1, 1);
  bv.fillBox(5, 2, 0, 6, 3, 0, 2);
  bv.fillBox(3, 3, 14, 8, 8, 19, 3);
  bv.fillBox(4, 4, 19, 7, 5, 19, 4);
  bv.fillBox(3, 8, 14, 8, 9, 17, 1);
  bv.fillBox(4, 9, 15, 7, 9, 16, 2);
  bv.fillBox(1, 5, 15, 2, 7, 16, 3);
  bv.fillBox(9, 5, 15, 10, 7, 16, 3);
  bv.set(2, 5, 16, 5);
  bv.set(9, 5, 16, 5);
  bv.set(3, 6, 18, 6);
  bv.set(3, 7, 18, 7);
  bv.set(8, 6, 18, 6);
  bv.set(8, 7, 18, 7);

  group.add(compileVolumeMesh(bv, P, -6 * MV, 5.5 * MV, -9 * MV, { seed }));

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.22, 0.28],
    [0.22, 0.28],
    [-0.22, -0.28],
    [0.22, -0.28],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 6 * MV, lz);
    const lv = new VoxelVolume(3, 6, 3, MV);
    lv.fillBox(0, 0, 0, 2, 1, 2, 4);
    lv.fillBox(0, 2, 0, 2, 5, 2, 3);
    pivot.add(compileVolumeMesh(lv, P, -1.5 * MV, -6 * MV, -1.5 * MV, { seed: seed + i + 10 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs };
}

export function buildFoxRig(
  seed: number,
  variant: 'russet' | 'arctic' = 'russet'
): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const isArctic = variant === 'arctic';
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isArctic ? 0xf2f6fa : 0xd66327, 0.025),
    2: hexToPal(isArctic ? 0xd9e3ee : 0xb54b18, 0.025),
    3: hexToPal(isArctic ? 0xffffff : 0xf7efe2, 0.015),
    4: hexToPal(isArctic ? 0x3b4452 : 0x28211d, 0.02),
    5: hexToPal(0x14171d, 0.01),
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(8, 10, 18, MV);
  bv.fillBox(1, 1, 1, 6, 5, 12, 1);
  bv.fillBox(2, 5, 2, 5, 5, 11, 2);
  bv.fillBox(2, 0, 3, 5, 1, 12, 3);
  bv.fillBox(2, 2, 12, 5, 3, 12, 3);
  bv.fillBox(1, 3, 11, 6, 7, 15, 1);
  bv.fillBox(1, 3, 12, 6, 4, 15, 3);
  bv.fillBox(2, 3, 15, 5, 5, 17, 1);
  bv.fillBox(2, 3, 16, 5, 3, 17, 3);
  bv.fillBox(3, 4, 17, 4, 4, 17, 4);
  bv.fillBox(1, 7, 12, 2, 9, 13, 1);
  bv.fillBox(5, 7, 12, 6, 9, 13, 1);
  bv.set(1, 9, 12, 4);
  bv.set(6, 9, 12, 4);
  bv.set(2, 8, 13, 3);
  bv.set(5, 8, 13, 3);
  bv.set(1, 5, 14, 5);
  bv.set(6, 5, 14, 5);

  group.add(compileVolumeMesh(bv, P, -4 * MV, 4.5 * MV, -7 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 7 * MV, -6 * MV);
  const tv = new VoxelVolume(4, 4, 9, MV);
  tv.fillBox(1, 1, 6, 2, 2, 8, 1);
  tv.fillBox(0, 0, 2, 3, 3, 6, 1);
  tv.fillBox(1, 3, 3, 2, 3, 6, 2);
  tv.fillBox(1, 1, 0, 2, 2, 2, 3);
  tail.add(compileVolumeMesh(tv, P, -2 * MV, -2 * MV, -8.5 * MV, { seed: seed + 5 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.14, 0.24],
    [0.14, 0.24],
    [-0.14, -0.26],
    [0.14, -0.26],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 5.5 * MV, lz);
    const lv = new VoxelVolume(2, 6, 2, MV);
    lv.fillBox(0, 0, 0, 1, 2, 1, isArctic ? 2 : 4);
    lv.fillBox(0, 3, 0, 1, 5, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -5.5 * MV, -1 * MV, { seed: seed + i + 20 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Graceful Woodland Stag / Doe or Blossom Grove Sakura Spotted Deer (0.0625m) */
export function buildDeerRig(
  seed: number,
  variant: 'woodland' | 'sakura' = 'woodland'
): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const isSakura = variant === 'sakura';
  const isStag = seededPick(seed, 41, 2) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isSakura ? 0xe8c4b0 : 0xa66f42, 0.03),  // coat main
    2: hexToPal(isSakura ? 0xd4a48e : 0x82512c, 0.025), // dorsal ridge
    3: hexToPal(0xf7f1e6, 0.02),                         // cream belly, rump & spots
    4: hexToPal(0x2a221c, 0.02),                         // hooves & nose
    5: hexToPal(isSakura ? 0xefe3d4 : 0x6b4e35, 0.025), // antlers
    6: hexToPal(0x16191f, 0.01),                         // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(12, 22, 24, MV);
  // Slender torso (x=3..8, y=0..6, z=2..16)
  bv.fillBox(3, 1, 2, 8, 6, 16, 1);
  bv.fillBox(4, 6, 3, 7, 6, 15, 2);
  bv.fillBox(4, 0, 4, 7, 1, 15, 3); // pale belly
  // Dappled fawn/sakura spots along flanks
  if (isSakura || !isStag) {
    for (const [sx, sy, sz] of [
      [3, 4, 5], [3, 5, 8], [3, 4, 11], [8, 4, 6], [8, 5, 9], [8, 4, 12],
    ]) {
      bv.set(sx, sy, sz, 3);
    }
  }
  // White rump patch
  bv.fillBox(4, 2, 2, 7, 4, 2, 3);
  // Tall graceful neck (x=4..7, y=5..13, z=14..18)
  bv.fillBox(4, 5, 14, 7, 13, 17, 1);
  bv.fillBox(5, 6, 17, 6, 11, 17, 3); // cream throat
  // Sculpted deer head + slender muzzle
  bv.fillBox(4, 12, 16, 7, 15, 20, 1);
  bv.fillBox(5, 12, 20, 6, 14, 23, 1);
  bv.fillBox(5, 12, 22, 6, 12, 23, 3);
  bv.fillBox(5, 13, 23, 6, 13, 23, 4); // dark nose
  bv.set(4, 14, 19, 6);
  bv.set(7, 14, 19, 6);
  // Alert oval ears
  bv.fillBox(2, 15, 16, 3, 17, 17, 1);
  bv.fillBox(8, 15, 16, 9, 17, 17, 1);
  bv.set(3, 16, 17, 3);
  bv.set(8, 16, 17, 3);

  // Branching antlers on stags!
  if (isStag) {
    bv.fillBox(4, 16, 17, 4, 18, 17, 5);
    bv.fillBox(7, 16, 17, 7, 18, 17, 5);
    bv.fillBox(2, 18, 17, 4, 18, 17, 5);
    bv.fillBox(7, 18, 17, 9, 18, 17, 5);
    bv.fillBox(2, 19, 17, 2, 21, 17, 5);
    bv.fillBox(9, 19, 17, 9, 21, 17, 5);
    bv.fillBox(1, 19, 18, 1, 20, 18, 5);
    bv.fillBox(10, 19, 18, 10, 20, 18, 5);
    bv.set(3, 19, 19, 5);
    bv.set(8, 19, 19, 5);
  }

  group.add(compileVolumeMesh(bv, P, -6 * MV, 11 * MV, -10 * MV, { seed }));

  // Cute flicking white tail
  const tail = new THREE.Group();
  tail.position.set(0, 15.5 * MV, -8.5 * MV);
  const tv = new VoxelVolume(2, 3, 3, MV);
  tv.fillBox(0, 0, 0, 1, 2, 2, 3);
  tv.fillBox(0, 2, 1, 1, 2, 2, 1);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -1 * MV, -2.5 * MV, { seed: seed + 3 }));
  group.add(tail);

  // 4 tall slender hooved legs
  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.16, 0.34],
    [0.16, 0.34],
    [-0.16, -0.4],
    [0.16, -0.4],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 12 * MV, lz);
    const lv = new VoxelVolume(2, 12, 2, MV);
    lv.fillBox(0, 0, 0, 1, 1, 1, 4);
    lv.fillBox(0, 2, 0, 1, 11, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -12 * MV, -1 * MV, { seed: seed + i + 15 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Cute Hopping Meadow / Blossom / Snow Rabbit (0.0625m) */
export function buildRabbitRig(
  seed: number,
  variant: 'meadow' | 'blossom' | 'snow' = 'meadow'
): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const furHex =
    variant === 'snow'
      ? 0xf4f7fa
      : variant === 'blossom'
        ? seededPick(seed, 51, 2) === 0
          ? 0xf5e5d8
          : 0xd9a88c
        : seededPick(seed, 51, 2) === 0
          ? 0xb88b63
          : 0x8f6b4c;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(furHex, 0.03),
    2: hexToPal(shadeHex(furHex, 0.85), 0.025),
    3: hexToPal(0xfaf7f2, 0.015), // cotton belly & tail
    4: hexToPal(0xf0b1b6, 0.015), // pink nose & inner ears
    5: hexToPal(0x181b22, 0.01),  // bright eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(6, 10, 10, MV);
  // Plump rounded rabbit body
  bv.fillBox(1, 0, 1, 4, 4, 7, 1);
  bv.fillBox(2, 4, 2, 3, 4, 6, 2);
  bv.fillBox(2, 0, 2, 3, 1, 7, 3);
  // Rounded head + pink nose
  bv.fillBox(1, 2, 6, 4, 5, 9, 1);
  bv.fillBox(2, 3, 9, 3, 3, 9, 4);
  bv.set(1, 4, 8, 5);
  bv.set(4, 4, 8, 5);
  // Tall adorable rabbit ears!
  bv.fillBox(1, 6, 6, 2, 9, 7, 1);
  bv.fillBox(3, 6, 6, 4, 9, 7, 1);
  bv.fillBox(1, 6, 7, 1, 8, 7, 4);
  bv.fillBox(4, 6, 7, 4, 8, 7, 4);

  group.add(compileVolumeMesh(bv, P, -3 * MV, 2 * MV, -4.5 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 4 * MV, -4 * MV);
  const tv = new VoxelVolume(2, 2, 2, MV);
  tv.fillBox(0, 0, 0, 1, 1, 1, 3);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -1 * MV, -1.5 * MV, { seed: seed + 2 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.1, 0.14],
    [0.1, 0.14],
    [-0.12, -0.14],
    [0.12, -0.14],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 2.5 * MV, lz);
    const lv = new VoxelVolume(2, 3, i >= 2 ? 3 : 2, MV);
    lv.fillBox(0, 0, 0, 1, 2, i >= 2 ? 2 : 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -2.5 * MV, -1 * MV, { seed: seed + i + 8 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Sturdy Bristled Woodland Boar with Ivory Tusks (0.0625m) */
export function buildBoarRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x523b2c, 0.03),  // bristly brown hide
    2: hexToPal(0x36261d, 0.025), // dark spine ridge mane
    3: hexToPal(0x826351, 0.02),  // flat pig snout
    4: hexToPal(0xf2ead6, 0.015), // curved ivory tusks
    5: hexToPal(0x211b17, 0.015), // hooves & eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 10, 18, MV);
  // Barrel-chested boar torso
  bv.fillBox(1, 0, 2, 8, 7, 13, 1);
  bv.fillBox(4, 7, 3, 5, 8, 13, 2); // spiky ridge mane
  // Broad head + flat snout
  bv.fillBox(2, 1, 12, 7, 6, 16, 1);
  bv.fillBox(3, 1, 16, 6, 4, 17, 3);
  bv.set(3, 2, 17, 5);
  bv.set(6, 2, 17, 5);
  // Curved little ivory tusks sticking up!
  bv.fillBox(2, 1, 16, 2, 3, 17, 4);
  bv.fillBox(7, 1, 16, 7, 3, 17, 4);
  // Ears & eyes
  bv.fillBox(1, 6, 13, 2, 8, 14, 2);
  bv.fillBox(7, 6, 13, 8, 8, 14, 2);
  bv.set(2, 4, 15, 5);
  bv.set(7, 4, 15, 5);

  group.add(compileVolumeMesh(bv, P, -5 * MV, 4.5 * MV, -8 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 9.5 * MV, -6 * MV);
  const tv = new VoxelVolume(2, 3, 2, MV);
  tv.fillBox(0, 0, 0, 1, 2, 1, 2);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -2 * MV, -1.5 * MV, { seed: seed + 4 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.2, 0.24],
    [0.2, 0.24],
    [-0.2, -0.32],
    [0.2, -0.32],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 5 * MV, lz);
    const lv = new VoxelVolume(2, 5, 2, MV);
    lv.fillBox(0, 0, 0, 1, 1, 1, 5);
    lv.fillBox(0, 2, 0, 1, 4, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -5 * MV, -1 * MV, { seed: seed + i + 12 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Shaggy Snowy Alpine Mountain Goat with Curved Horns & Goatee (0.0625m) */
export function buildMountainGoatRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xf3f1eb, 0.025), // thick shaggy white coat
    2: hexToPal(0xdcd9d0, 0.025), // shaded fleece folds
    3: hexToPal(0x3a3734, 0.02),  // curved mountain horns & hooves
    4: hexToPal(0x1b1e24, 0.01),  // eyes & nose
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 16, 20, MV);
  // Shaggy high-shouldered torso
  bv.fillBox(2, 1, 2, 7, 7, 14, 1);
  bv.fillBox(1, 2, 4, 8, 6, 13, 2); // shaggy flank tufts
  bv.fillBox(3, 7, 8, 6, 8, 14, 1); // alpine shoulder hump
  // Upright neck + bearded goat head
  bv.fillBox(3, 6, 13, 6, 11, 16, 1);
  bv.fillBox(3, 8, 15, 6, 12, 19, 1);
  bv.fillBox(4, 6, 17, 5, 8, 19, 2); // cute chin goatee!
  bv.set(4, 9, 19, 4);
  bv.set(5, 9, 19, 4);
  bv.set(3, 11, 18, 4);
  bv.set(6, 11, 18, 4);
  // Swept-back curved charcoal horns!
  bv.fillBox(3, 12, 16, 3, 15, 16, 3);
  bv.fillBox(6, 12, 16, 6, 15, 16, 3);
  bv.fillBox(3, 14, 14, 3, 15, 15, 3);
  bv.fillBox(6, 14, 14, 6, 15, 15, 3);
  // Ears
  bv.fillBox(1, 10, 16, 2, 11, 16, 2);
  bv.fillBox(7, 10, 16, 8, 11, 16, 2);

  group.add(compileVolumeMesh(bv, P, -5 * MV, 7.5 * MV, -9 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 13.5 * MV, -7 * MV);
  const tv = new VoxelVolume(2, 3, 2, MV);
  tv.fillBox(0, 0, 0, 1, 2, 1, 1);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -1 * MV, -1.5 * MV, { seed: seed + 5 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.18, 0.28],
    [0.18, 0.28],
    [-0.18, -0.34],
    [0.18, -0.34],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 8 * MV, lz);
    const lv = new VoxelVolume(2, 8, 2, MV);
    lv.fillBox(0, 0, 0, 1, 1, 1, 3);
    lv.fillBox(0, 2, 0, 1, 7, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -8 * MV, -1 * MV, { seed: seed + i + 18 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Vibrant Coral-Red Coastal Shore Crab with Raised Snapping Claws (0.0625m) */
export function buildCrabRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
} {
  const isOrange = seededPick(seed, 61, 2) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isOrange ? 0xd94b2b : 0xc73832, 0.03), // carapace shell
    2: hexToPal(isOrange ? 0xeb7844 : 0xe05d4a, 0.025), // bright claws & belly
    3: hexToPal(0x16191f, 0.01),                        // eyestalk beads
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(12, 6, 12, MV);
  // Broad oval carapace
  bv.fillBox(2, 1, 2, 9, 3, 7, 1);
  bv.fillBox(3, 4, 3, 8, 4, 6, 1);
  // Stalked little eyes
  bv.fillBox(3, 4, 7, 3, 5, 7, 2);
  bv.fillBox(8, 4, 7, 8, 5, 7, 2);
  bv.set(3, 5, 7, 3);
  bv.set(8, 5, 7, 3);
  // Raised snapping pincer claws forward (+Z)!
  bv.fillBox(1, 2, 7, 2, 3, 10, 2);
  bv.fillBox(1, 3, 9, 3, 4, 11, 2);
  bv.fillBox(9, 2, 7, 10, 3, 10, 2);
  bv.fillBox(8, 3, 9, 10, 4, 11, 2);

  group.add(compileVolumeMesh(bv, P, -6 * MV, 1 * MV, -5 * MV, { seed }));

  // 4 articulated scuttling leg pairs (2 left, 2 right)
  const legs: THREE.Group[] = [];
  const legOffsets: [number, number, number][] = [
    [-0.26, 0.08, -1],
    [0.26, 0.08, 1],
    [-0.26, -0.14, -1],
    [0.26, -0.14, 1],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz, side] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 2.5 * MV, lz);
    const lv = new VoxelVolume(4, 3, 2, MV);
    lv.fillBox(0, 2, 0, 2, 2, 1, 1);
    lv.fillBox(side > 0 ? 2 : 0, 0, 0, side > 0 ? 3 : 1, 2, 1, 2);
    pivot.add(
      compileVolumeMesh(lv, P, side > 0 ? 0 : -4 * MV, -2.5 * MV, -1 * MV, { seed: seed + i + 25 })
    );
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs };
}

/** Calm Patterned Domed-Shell Savanna / Riverbank Tortoise (0.0625m) */
export function buildTortoiseRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x636b3e, 0.03),  // mossy-olive shell plates
    2: hexToPal(0xa6894c, 0.025), // warm ochre shell rim & scute highlights
    3: hexToPal(0x7c8754, 0.025), // scaly head & legs
    4: hexToPal(0x1a1d21, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 7, 15, MV);
  // Domed patterned shell
  bv.fillBox(1, 1, 1, 8, 2, 10, 2);
  bv.fillBox(2, 3, 2, 7, 4, 9, 1);
  bv.fillBox(3, 5, 3, 6, 5, 8, 1);
  bv.set(4, 5, 4, 2);
  bv.set(5, 5, 7, 2);
  bv.set(2, 3, 5, 2);
  bv.set(7, 3, 6, 2);
  // Curious peeking head forward (+Z)
  bv.fillBox(4, 1, 10, 5, 3, 12, 3);
  bv.fillBox(3, 2, 12, 6, 4, 14, 3);
  bv.set(3, 3, 13, 4);
  bv.set(6, 3, 13, 4);

  group.add(compileVolumeMesh(bv, P, -5 * MV, 1.5 * MV, -6 * MV, { seed }));

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.22, 0.16],
    [0.22, 0.16],
    [-0.22, -0.22],
    [0.22, -0.22],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 2.5 * MV, lz);
    const lv = new VoxelVolume(2, 3, 2, MV);
    lv.fillBox(0, 0, 0, 1, 2, 1, 3);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -2.5 * MV, -1 * MV, { seed: seed + i + 30 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs };
}

/** Swift Golden-Tan Savanna Gazelle with Curved Lyre Horns (0.0625m) */
export function buildGazelleRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xd6a55c, 0.03),  // sunlit golden-tan coat
    2: hexToPal(0xf7f2e6, 0.015), // snowy belly & face stripe
    3: hexToPal(0x2e241d, 0.02),  // crisp dark flank stripe, horns & hooves
    4: hexToPal(0x16191f, 0.01),  // eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(8, 20, 22, MV);
  // Sleek gazelle body + iconic dark flank stripe over white belly
  bv.fillBox(2, 2, 2, 5, 6, 15, 1);
  bv.fillBox(2, 2, 4, 5, 2, 14, 3); // dark flank band
  bv.fillBox(2, 0, 3, 5, 1, 14, 2); // snowy belly
  // Long slender neck + head
  bv.fillBox(3, 6, 13, 4, 13, 16, 1);
  bv.fillBox(3, 7, 16, 4, 11, 16, 2);
  bv.fillBox(2, 12, 15, 5, 14, 19, 1);
  bv.fillBox(3, 12, 19, 4, 13, 21, 2);
  bv.set(3, 13, 21, 3);
  bv.set(2, 13, 18, 4);
  bv.set(5, 13, 18, 4);
  // Curved dark lyre horns!
  bv.fillBox(2, 15, 16, 2, 18, 16, 3);
  bv.fillBox(5, 15, 16, 5, 18, 16, 3);
  bv.fillBox(2, 18, 15, 2, 19, 15, 3);
  bv.fillBox(5, 18, 15, 5, 19, 15, 3);
  // Ears
  bv.fillBox(1, 14, 15, 1, 16, 16, 1);
  bv.fillBox(6, 14, 15, 6, 16, 16, 1);

  group.add(compileVolumeMesh(bv, P, -4 * MV, 10.5 * MV, -9 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 14 * MV, -7.5 * MV);
  const tv = new VoxelVolume(2, 4, 2, MV);
  tv.fillBox(0, 0, 0, 1, 3, 1, 3);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -3 * MV, -1 * MV, { seed: seed + 7 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.13, 0.3],
    [0.13, 0.3],
    [-0.13, -0.36],
    [0.13, -0.36],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 11 * MV, lz);
    const lv = new VoxelVolume(2, 11, 2, MV);
    lv.fillBox(0, 0, 0, 1, 1, 1, 3);
    lv.fillBox(0, 2, 0, 1, 10, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -11 * MV, -1 * MV, { seed: seed + i + 35 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Noble Silver-Gray Taiga Timber Wolf (0.0625m) */
export function buildWolfRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const isSnowy = seededPick(seed, 71, 3) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isSnowy ? 0xcbd2db : 0x7d838c, 0.03),  // silver-gray coat
    2: hexToPal(isSnowy ? 0x9aa3b0 : 0x4b5159, 0.025), // dark saddle back
    3: hexToPal(0xebeef2, 0.02),                        // pale chest & snout
    4: hexToPal(0x1f2329, 0.015),                       // nose, ear tips & paws
    5: hexToPal(0xe6b445, 0.01),                        // amber wolf eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(8, 11, 20, MV);
  bv.fillBox(1, 1, 1, 6, 6, 13, 1);
  bv.fillBox(2, 6, 2, 5, 6, 12, 2); // dark saddle
  bv.fillBox(2, 0, 4, 5, 1, 13, 3); // pale chest
  bv.fillBox(1, 3, 12, 6, 8, 16, 1); // broad ruffed head
  bv.fillBox(2, 3, 16, 5, 5, 19, 3); // muzzle
  bv.fillBox(3, 4, 19, 4, 5, 19, 4); // dark nose
  bv.fillBox(1, 8, 13, 2, 10, 14, 2); // pointed ears
  bv.fillBox(5, 8, 13, 6, 10, 14, 2);
  bv.set(1, 6, 15, 5); // bright amber eyes
  bv.set(6, 6, 15, 5);

  group.add(compileVolumeMesh(bv, P, -4 * MV, 7 * MV, -8 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 11 * MV, -7 * MV);
  const tv = new VoxelVolume(4, 4, 9, MV);
  tv.fillBox(1, 1, 5, 2, 2, 8, 1);
  tv.fillBox(0, 0, 1, 3, 3, 5, 1);
  tv.fillBox(1, 3, 2, 2, 3, 6, 2);
  tv.fillBox(1, 1, 0, 2, 2, 1, 2);
  tail.add(compileVolumeMesh(tv, P, -2 * MV, -2 * MV, -8.5 * MV, { seed: seed + 6 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.16, 0.3],
    [0.16, 0.3],
    [-0.16, -0.34],
    [0.16, -0.34],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 7.5 * MV, lz);
    const lv = new VoxelVolume(2, 8, 2, MV);
    lv.fillBox(0, 0, 0, 1, 1, 1, 4);
    lv.fillBox(0, 2, 0, 1, 7, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -7.5 * MV, -1 * MV, { seed: seed + i + 40 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Desert Dromedary Camel (0.0625m) with curved hump, swooping neck & optional woven saddle cloth */
export function buildCamelRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const hasSaddle = seededPick(seed, 43, 3) === 0;
  const coatHex = seededPick(seed, 59, 2) === 0 ? 0xd9b37c : 0xc79b63;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(coatHex, 0.03),                   // warm golden-sand coat
    2: hexToPal(shadeHex(coatHex, 0.84), 0.025),  // shaded hump crown & chest wool
    3: hexToPal(0xf0dfc0, 0.02),                  // pale underbelly & muzzle
    4: hexToPal(0x4a3828, 0.02),                  // hooves, tail tuft & eyelashes
    5: hexToPal(0x1b1d24, 0.01),                  // dark expressive eyes
    6: hexToPal(0xb8352e, 0.025),                 // woven crimson desert rug
    7: hexToPal(0x2899a8, 0.025),                 // turquoise desert rug stripe
    8: hexToPal(0xe5bd4c, 0.02),                  // golden tassels
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(12, 24, 28, MV);
  // Sturdy barrel torso (y = 0..8, z = 3..20)
  bv.fillBox(2, 1, 3, 9, 8, 20, 1);
  bv.fillBox(3, 0, 5, 8, 1, 18, 3); // pale underbelly
  // Prominent curved dromedary hump (y = 9..13, z = 7..16)
  bv.fillBox(3, 9, 7, 8, 11, 16, 1);
  bv.fillBox(4, 12, 9, 7, 13, 14, 2);

  if (hasSaddle) {
    // Festive Arabic caravan blanket draped across the hump flanks!
    bv.fillBox(1, 4, 7, 10, 9, 16, 6);
    bv.fillBox(1, 5, 8, 10, 6, 15, 7);
    bv.fillBox(1, 3, 7, 10, 3, 16, 8);
  }

  // Swooping U-curved camel neck (drops slightly forward then rises high!)
  bv.fillBox(4, 3, 20, 7, 9, 23, 1);
  bv.fillBox(4, 9, 21, 7, 17, 24, 1);
  bv.fillBox(5, 5, 23, 6, 12, 24, 2); // shaggy throat wool

  // Proud narrow desert camel head & nose
  bv.fillBox(4, 16, 21, 7, 20, 26, 1);
  bv.fillBox(4, 16, 26, 7, 18, 27, 3); // soft desert muzzle
  bv.set(5, 17, 27, 4); // nostrils
  bv.set(6, 17, 27, 4);
  bv.set(4, 19, 24, 5); // eyes
  bv.set(7, 19, 24, 5);
  // Small rounded camel ears
  bv.set(3, 20, 22, 2);
  bv.set(8, 20, 22, 2);

  group.add(compileVolumeMesh(bv, P, -6 * MV, 14 * MV, -12 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 19 * MV, -9 * MV);
  const tv = new VoxelVolume(2, 8, 2, MV);
  tv.fillBox(0, 2, 0, 1, 7, 1, 1);
  tv.fillBox(0, 0, 0, 1, 2, 1, 4);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -7 * MV, -1 * MV, { seed: seed + 11 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.22, 0.42],
    [0.22, 0.42],
    [-0.22, -0.44],
    [0.22, -0.44],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 14.5 * MV, lz);
    const lv = new VoxelVolume(3, 15, 3, MV);
    lv.fillBox(0, 0, 0, 2, 1, 2, 4); // wide sand pads
    lv.fillBox(0, 2, 0, 2, 14, 2, 1);
    pivot.add(compileVolumeMesh(lv, P, -1.5 * MV, -14.5 * MV, -1.5 * MV, { seed: seed + i + 21 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Desert Fennec Fox (0.0625m) — petite cream-sand fox with huge signature radar ears! */
export function buildFennecFoxRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xeed7b0, 0.025), // warm cream-sand fur
    2: hexToPal(0xfaf2e1, 0.02),  // snow-cream belly & cheeks
    3: hexToPal(0xd6a678, 0.025), // dusty-rose inner ear & sandy back
    4: hexToPal(0x26201c, 0.015), // dark nose & tail tip
    5: hexToPal(0x161820, 0.01),  // bright dark eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 12, 14, MV);
  // Compact body (x=3..6, y=1..4, z=1..8)
  bv.fillBox(3, 1, 1, 6, 4, 8, 1);
  bv.fillBox(4, 0, 2, 5, 1, 7, 2);
  bv.fillBox(4, 4, 2, 5, 4, 7, 3);
  // Delicate pointed fox head (x=3..6, y=2..6, z=8..11)
  bv.fillBox(3, 2, 8, 6, 6, 11, 1);
  bv.fillBox(4, 2, 11, 5, 4, 13, 2); // slim snout
  bv.set(4, 3, 13, 4); // tiny black nose
  bv.set(5, 3, 13, 4);
  bv.set(3, 4, 10, 5); // expressive dark eyes
  bv.set(6, 4, 10, 5);
  // Huge iconic oversized flared fennec ears!
  bv.fillBox(1, 6, 8, 3, 10, 9, 1);
  bv.fillBox(6, 6, 8, 8, 10, 9, 1);
  bv.fillBox(0, 8, 8, 1, 11, 9, 1);
  bv.fillBox(8, 8, 8, 9, 11, 9, 1);
  bv.fillBox(2, 7, 9, 2, 9, 9, 3); // warm inner ear
  bv.fillBox(7, 7, 9, 7, 9, 9, 3);

  group.add(compileVolumeMesh(bv, P, -5 * MV, 4.5 * MV, -5 * MV, { seed }));

  // Big fluffy desert-sand tail with dark tip
  const tail = new THREE.Group();
  tail.position.set(0, 7 * MV, -4.5 * MV);
  const tv = new VoxelVolume(4, 4, 8, MV);
  tv.fillBox(1, 1, 4, 2, 2, 7, 1);
  tv.fillBox(0, 0, 1, 3, 3, 5, 1);
  tv.fillBox(1, 1, 0, 2, 2, 1, 4);
  tail.add(compileVolumeMesh(tv, P, -2 * MV, -2 * MV, -7.5 * MV, { seed: seed + 7 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.1, 0.16],
    [0.1, 0.16],
    [-0.1, -0.2],
    [0.1, -0.2],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 5 * MV, lz);
    const lv = new VoxelVolume(2, 5, 2, MV);
    lv.fillBox(0, 0, 0, 1, 4, 1, 1);
    lv.fillBox(0, 0, 0, 1, 0, 1, 2);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -5 * MV, -1 * MV, { seed: seed + i + 31 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Tropical Jungle Tiger / Midnight Black Panther (0.0625m) with stripes & prowling tail */
export function buildTigerRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const isPanther = seededPick(seed, 67, 4) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isPanther ? 0x202229 : 0xe68429, 0.025), // tiger orange or panther midnight
    2: hexToPal(isPanther ? 0x121318 : 0x1b1a1c, 0.02),  // bold black tiger stripes
    3: hexToPal(isPanther ? 0x2e313b : 0xf7efe0, 0.02),  // white ruff, chest & muzzle
    4: hexToPal(isPanther ? 0x3e4250 : 0xd46a6a, 0.015), // pink/dark feline nose
    5: hexToPal(0xf0c83c, 0.01),                         // piercing golden-emerald eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(10, 12, 22, MV);
  // Muscular prowling feline body (x=2..7, y=1..7, z=1..15)
  bv.fillBox(2, 1, 1, 7, 7, 15, 1);
  bv.fillBox(3, 0, 3, 6, 1, 14, 3); // pale chest & belly
  // Crisp vertical tiger stripes along flanks & back!
  for (const sz of [3, 6, 9, 12]) {
    bv.fillBox(2, 3, sz, 7, 7, sz, 2);
  }
  // Broad feline head & cheek ruffs (z=14..19)
  bv.fillBox(1, 3, 14, 8, 9, 18, 1);
  bv.fillBox(1, 3, 15, 8, 5, 17, 3); // fluffy cheek ruffs
  bv.fillBox(3, 3, 18, 6, 6, 20, 3); // broad muzzle
  bv.fillBox(4, 4, 20, 5, 5, 20, 4); // nose
  bv.fillBox(3, 8, 16, 6, 9, 17, 2); // forehead stripes
  // Rounded feline ears
  bv.fillBox(2, 9, 15, 3, 10, 16, 2);
  bv.fillBox(6, 9, 15, 7, 10, 16, 2);
  // Glowing amber eyes
  bv.set(2, 6, 18, 5);
  bv.set(7, 6, 18, 5);

  group.add(compileVolumeMesh(bv, P, -5 * MV, 7.5 * MV, -9 * MV, { seed }));

  // Long sweeping striped feline tail
  const tail = new THREE.Group();
  tail.position.set(0, 12 * MV, -8 * MV);
  const tv = new VoxelVolume(2, 3, 11, MV);
  for (let tz = 0; tz < 11; tz++) {
    tv.fillBox(0, tz < 3 ? 1 : 0, tz, 1, tz < 3 ? 2 : 1, tz, tz % 3 === 0 ? 2 : 1);
  }
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -1.5 * MV, -10.5 * MV, { seed: seed + 13 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.19, 0.34],
    [0.19, 0.34],
    [-0.19, -0.38],
    [0.19, -0.38],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 8 * MV, lz);
    const lv = new VoxelVolume(3, 8, 3, MV);
    lv.fillBox(0, 0, 0, 2, 1, 2, 3); // soft paws
    lv.fillBox(0, 2, 0, 2, 7, 2, 1);
    lv.fillBox(0, 4, 0, 2, 4, 2, 2); // leg stripe
    pivot.add(compileVolumeMesh(lv, P, -1.5 * MV, -8 * MV, -1.5 * MV, { seed: seed + i + 45 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Tropical Jungle Scarlet/Cobalt Macaw Parrot (0.0625m) — wings returned in `legs` for lively flapping! */
export function buildParrotRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const variant = seededPick(seed, 83, 3);
  const bodyHex = variant === 0 ? 0xe0322b : variant === 1 ? 0x1e88e5 : 0x2eb85c;
  const wingHex = variant === 0 ? 0xf5c836 : variant === 1 ? 0xffc107 : 0xe53935;
  const tipHex = variant === 0 ? 0x1e66d0 : variant === 1 ? 0x1565c0 : 0x1d88d8;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(bodyHex, 0.025), // vivid plumage body
    2: hexToPal(wingHex, 0.025), // gold/scarlet upper wings
    3: hexToPal(tipHex, 0.025),  // cobalt flight feathers
    4: hexToPal(0xfaf6ec, 0.015), // white macaw cheek patch
    5: hexToPal(0x282624, 0.015), // curved hooked beak & claws
    6: hexToPal(0x111318, 0.01),  // bright eye
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(6, 10, 10, MV);
  // Plump chest & head
  bv.fillBox(1, 2, 2, 4, 7, 7, 1);
  bv.fillBox(1, 6, 4, 4, 9, 8, 1); // crown & head
  bv.fillBox(1, 7, 5, 4, 8, 7, 4); // macaw cheek patch
  bv.set(1, 8, 6, 6); // eyes
  bv.set(4, 8, 6, 6);
  // Hooked tropical macaw beak
  bv.fillBox(2, 6, 8, 3, 8, 9, 5);
  bv.fillBox(2, 5, 9, 3, 6, 9, 5);
  // Tiny perched talons
  bv.fillBox(1, 0, 4, 1, 1, 5, 5);
  bv.fillBox(4, 0, 4, 4, 1, 5, 5);

  group.add(compileVolumeMesh(bv, P, -3 * MV, 0, -4 * MV, { seed }));

  // Long streaming scarlet-and-cobalt tail feathers
  const tail = new THREE.Group();
  tail.position.set(0, 3 * MV, -2 * MV);
  const tv = new VoxelVolume(3, 2, 9, MV);
  tv.fillBox(0, 0, 4, 2, 1, 8, 1);
  tv.fillBox(1, 0, 0, 1, 1, 4, 3);
  tail.add(compileVolumeMesh(tv, P, -1.5 * MV, -1 * MV, -8.5 * MV, { seed: seed + 17 }));
  group.add(tail);

  // Articulated flapping wings (stored in legs[0..1] for livingWorld wing-flap animation!)
  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(side * 2.2 * MV, 5 * MV, 0);
    const wv = new VoxelVolume(8, 2, 5, MV);
    wv.fillBox(0, 0, 1, 3, 1, 4, 2);
    wv.fillBox(4, 0, 0, 7, 1, 3, 3);
    const ox = side === 1 ? 0 : -8 * MV;
    wing.add(compileVolumeMesh(wv, P, ox, -1 * MV, -2.5 * MV, { seed: seed + (side > 0 ? 51 : 52) }));
    group.add(wing);
    legs.push(wing);
  }

  return { group, legs, tail };
}

/** Agile Jungle Capuchin / Macaque Monkey (0.0625m) with curled upright tail */
export function buildMonkeyRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const darkCoat = seededPick(seed, 79, 2) === 0 ? 0x6b4528 : 0x8c5c34;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(darkCoat, 0.03),  // warm brown fur
    2: hexToPal(0xe2be96, 0.02),  // tan face, ears & belly
    3: hexToPal(0x3a2414, 0.02),  // dark crown cap & paws
    4: hexToPal(0x16181f, 0.01),  // curious bright eyes
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(8, 13, 12, MV);
  // Agile sloped monkey torso
  bv.fillBox(2, 1, 2, 5, 6, 8, 1);
  bv.fillBox(3, 1, 5, 4, 5, 8, 2); // tan belly
  // Expressive round head & flared ears
  bv.fillBox(2, 6, 5, 5, 11, 10, 1);
  bv.fillBox(2, 10, 6, 5, 11, 9, 3); // cap
  bv.fillBox(2, 7, 9, 5, 9, 10, 2);  // tan face mask
  bv.fillBox(3, 7, 10, 4, 8, 11, 2); // muzzle
  bv.set(2, 9, 10, 4); // eyes
  bv.set(5, 9, 10, 4);
  // Side ears
  bv.fillBox(1, 8, 7, 1, 9, 8, 2);
  bv.fillBox(6, 8, 7, 6, 9, 8, 2);

  group.add(compileVolumeMesh(bv, P, -4 * MV, 5 * MV, -5 * MV, { seed }));

  // Playful curled upright monkey tail!
  const tail = new THREE.Group();
  tail.position.set(0, 8 * MV, -3 * MV);
  const tv = new VoxelVolume(2, 10, 6, MV);
  tv.fillBox(0, 0, 3, 1, 1, 5, 1);
  tv.fillBox(0, 1, 2, 1, 7, 3, 1);
  tv.fillBox(0, 7, 0, 1, 9, 2, 1);
  tv.fillBox(0, 6, 0, 1, 7, 0, 3);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -1 * MV, -5.5 * MV, { seed: seed + 19 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.14, 0.16],
    [0.14, 0.16],
    [-0.14, -0.18],
    [0.14, -0.18],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 5.5 * MV, lz);
    const lv = new VoxelVolume(2, 6, 2, MV);
    lv.fillBox(0, 0, 0, 1, 1, 1, 3);
    lv.fillBox(0, 2, 0, 1, 5, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -5.5 * MV, -1 * MV, { seed: seed + i + 55 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Frozen Tundra Sámi Reindeer (0.0625m) with sweeping palmate antlers & optional Sámi woven collar! */
export function buildReindeerRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const isWhite = seededPick(seed, 37, 4) === 0;
  const hasSamiCollar = seededPick(seed, 61, 3) === 0;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(isWhite ? 0xe8edf2 : 0x8f7c6b, 0.03), // winter tundra coat
    2: hexToPal(isWhite ? 0xd2dce6 : 0x69594b, 0.025), // shaded saddle & flanks
    3: hexToPal(0xf4f7fa, 0.02),                      // thick snowy chest mane & rump
    4: hexToPal(0xc7b194, 0.025),                     // sweeping bone antlers
    5: hexToPal(0x23201e, 0.015),                     // hooves & nose
    6: hexToPal(0x1c4a9c, 0.025),                     // Sámi cobalt blue woven collar
    7: hexToPal(0xc8322b, 0.025),                     // Sámi crimson accent
    8: hexToPal(0xe8bd42, 0.02),                      // Sámi gold braid / bell
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(14, 24, 24, MV);
  // Sturdy barrel torso (x=4..9, y=1..8, z=2..15)
  bv.fillBox(4, 1, 2, 9, 8, 15, 1);
  bv.fillBox(5, 7, 3, 8, 8, 14, 2);
  bv.fillBox(5, 0, 4, 8, 1, 14, 3);
  // Thick snowy winter neck ruff
  bv.fillBox(4, 5, 14, 9, 13, 18, 3);
  bv.fillBox(5, 8, 14, 8, 13, 17, 1);

  if (hasSamiCollar) {
    // Festive Sámi Gákti woven collar band + tiny brass bell under throat!
    bv.fillBox(4, 9, 14, 9, 10, 18, 6);
    bv.fillBox(4, 10, 15, 9, 10, 17, 7);
    bv.fillBox(6, 7, 18, 7, 8, 19, 8);
  }

  // Reindeer head & broad snowy snout
  bv.fillBox(5, 11, 16, 8, 15, 20, 1);
  bv.fillBox(5, 11, 20, 8, 13, 23, 3);
  bv.fillBox(6, 12, 23, 7, 13, 23, 5); // nose
  bv.set(5, 14, 19, 5); // eyes
  bv.set(8, 14, 19, 5);
  // Ears
  bv.set(4, 15, 17, 2);
  bv.set(9, 15, 17, 2);

  // Sweeping wide palmate caribou/reindeer antlers!
  for (const side of [-1, 1]) {
    const xBase = side === -1 ? 5 : 8;
    const xMid = side === -1 ? 3 : 10;
    const xTip = side === -1 ? 1 : 12;
    bv.fillBox(xBase, 16, 17, xBase, 18, 18, 4);
    bv.fillBox(Math.min(xBase, xMid), 18, 16, Math.max(xBase, xMid), 19, 17, 4);
    bv.fillBox(xMid, 19, 15, xMid, 22, 16, 4);
    bv.fillBox(Math.min(xMid, xTip), 21, 15, Math.max(xMid, xTip), 22, 16, 4);
    bv.fillBox(xTip, 22, 15, xTip, 23, 17, 4);
    // Forward brow tine!
    bv.fillBox(xBase, 17, 19, xBase, 18, 21, 4);
  }

  group.add(compileVolumeMesh(bv, P, -7 * MV, 10 * MV, -10 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 15 * MV, -8.5 * MV);
  const tv = new VoxelVolume(2, 3, 3, MV);
  tv.fillBox(0, 0, 0, 1, 2, 2, 3);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -1.5 * MV, -2.5 * MV, { seed: seed + 14 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.17, 0.3],
    [0.17, 0.3],
    [-0.17, -0.34],
    [0.17, -0.34],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 10.5 * MV, lz);
    const lv = new VoxelVolume(2, 11, 2, MV);
    lv.fillBox(0, 0, 0, 1, 1, 1, 5);
    lv.fillBox(0, 2, 0, 1, 10, 1, 1);
    pivot.add(compileVolumeMesh(lv, P, -1 * MV, -10.5 * MV, -1 * MV, { seed: seed + i + 62 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

/** Majestic Arctic Polar Bear (0.0625m) with heavy snowy shoulders & rounded ears */
export function buildPolarBearRig(seed: number): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0xf4f7fa, 0.025), // snowy arctic white fur
    2: hexToPal(0xdde6ef, 0.025), // ice-blue shaded underfur
    3: hexToPal(0x1f232b, 0.015), // dark nose, eyes & claws
  };

  const group = new THREE.Group();
  const bv = new VoxelVolume(14, 15, 24, MV);
  // Broad muscular polar bear body (x=2..11, y=1..11, z=1..17)
  bv.fillBox(2, 1, 1, 11, 10, 17, 1);
  bv.fillBox(3, 10, 3, 10, 12, 14, 1); // heavy shoulder hump
  bv.fillBox(3, 0, 3, 10, 1, 16, 2);   // shaded belly
  // Long sloped arctic bear neck & head (z=16..23)
  bv.fillBox(3, 4, 16, 10, 11, 20, 1);
  bv.fillBox(4, 4, 20, 9, 8, 23, 1);   // snout
  bv.fillBox(5, 5, 23, 8, 7, 23, 3);   // dark nose
  bv.set(4, 9, 20, 3);                 // eyes
  bv.set(9, 9, 20, 3);
  // Rounded white ears
  bv.fillBox(3, 11, 17, 4, 12, 18, 1);
  bv.fillBox(9, 11, 17, 10, 12, 18, 1);
  bv.set(4, 11, 18, 2);
  bv.set(9, 11, 18, 2);

  group.add(compileVolumeMesh(bv, P, -7 * MV, 7.5 * MV, -10 * MV, { seed }));

  const tail = new THREE.Group();
  tail.position.set(0, 13 * MV, -9 * MV);
  const tv = new VoxelVolume(3, 3, 3, MV);
  tv.fillBox(0, 0, 0, 2, 2, 2, 1);
  tail.add(compileVolumeMesh(tv, P, -1.5 * MV, -1.5 * MV, -2.5 * MV, { seed: seed + 22 }));
  group.add(tail);

  const legs: THREE.Group[] = [];
  const legOffsets: [number, number][] = [
    [-0.26, 0.36],
    [0.26, 0.36],
    [-0.26, -0.4],
    [0.26, -0.4],
  ];
  for (let i = 0; i < legOffsets.length; i++) {
    const [lx, lz] = legOffsets[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 8 * MV, lz);
    const lv = new VoxelVolume(4, 8, 4, MV);
    lv.fillBox(0, 0, 0, 3, 1, 3, 2); // broad snow paws
    lv.fillBox(1, 0, 3, 2, 0, 3, 3); // dark claws
    lv.fillBox(0, 2, 0, 3, 7, 3, 1);
    pivot.add(compileVolumeMesh(lv, P, -2 * MV, -8 * MV, -2 * MV, { seed: seed + i + 70 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

// ============================================================================
// 4. TRAVELING CARAVAN PACK DONKEY (0.0625m sculpted donkey + saddle + crates)
// ============================================================================

export function buildPackDonkeyRig(
  kPrimary: number,
  kSecondary: number,
  seed: number
): {
  group: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
} {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x7c7166, 0.03), // warm donkey coat
    2: hexToPal(0x63594f, 0.025), // dorsal stripe / shaded fur
    3: hexToPal(0xbab0a2, 0.025), // pale muzzle & belly
    4: hexToPal(0x2e2925, 0.02),  // mane, hooves, ear tips
    5: hexToPal(kPrimary, 0.025), // kingdom saddle blanket
    6: hexToPal(kSecondary, 0.025), // blanket trim & goods cloth
    7: hexToPal(0x875c34, 0.03),  // oak cargo crates
    8: hexToPal(0x5c3c1e, 0.025), // crate corner battens & leather harness
    9: hexToPal(0xd6c7a1, 0.03),  // tied top spice sack
    10: hexToPal(0x181c24, 0.01), // expressive eyes
    11: hexToPal(0xc76742, 0.025), // clay amphora peeking from crate
    12: hexToPal(0xdca84c, 0.02),  // brass harness buckle
  };

  const group = new THREE.Group();

  // Grid: 20 wide (cargo crates on flanks!) × 22 tall × 28 deep
  const dv = new VoxelVolume(20, 22, 28, MV);
  const cx = 10; // body sits at x = 5..14 (width 10 = 0.625m)

  // Barrel torso (y = 0..8, z = 2..20)
  dv.fillBox(5, 1, 2, 14, 8, 20, 1);
  dv.fillBox(6, 0, 4, 13, 1, 18, 3); // pale underbelly
  dv.fillBox(9, 8, 2, 10, 8, 20, 2); // dorsal stripe

  // Draped Kingdom saddle blanket
  dv.fillBox(4, 3, 6, 15, 9, 17, 5);
  dv.fillBox(4, 3, 6, 15, 3, 17, 6); // secondary hem border
  dv.fillBox(4, 4, 6, 15, 8, 6, 6);
  dv.fillBox(4, 4, 17, 15, 8, 17, 6);

  // Twin slatted wooden cargo crates on left & right flanks!
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : 15;
    const x1 = side === 0 ? 4 : 19;
    dv.fillBox(x0, 2, 7, x1, 9, 16, 7);
    // Corner battens & middle brace
    dv.fillBox(x0, 2, 7, x1, 9, 7, 8);
    dv.fillBox(x0, 2, 16, x1, 9, 16, 8);
    dv.fillBox(x0, 2, 7, x1, 2, 16, 8);
    dv.fillBox(x0, 9, 7, x1, 9, 16, 8);
    // Goods peeking above the slatted crate rim!
    dv.fillBox(x0 + 1, 10, 9, x1 - 1, 11, 11, side === 0 ? 11 : 6);
    dv.fillBox(x0 + 1, 10, 13, x1 - 1, 11, 14, 9);
  }

  // Plump tied beige spice sack perched across the top + leather lashings
  dv.fillBox(5, 10, 8, 14, 13, 15, 9);
  dv.fillBox(6, 14, 9, 13, 14, 14, 9);
  dv.fillBox(4, 9, 11, 15, 14, 12, 8); // cinch strap
  dv.set(cx, 14, 11, 12);

  // Angled neck + spiky dark mane
  dv.fillBox(7, 6, 19, 12, 14, 23, 1);
  dv.fillBox(9, 9, 18, 10, 15, 19, 4); // spiky mane

  // Sculpted donkey head + pale muzzle + bridle + tall ears!
  dv.fillBox(7, 10, 21, 12, 15, 25, 1);
  dv.fillBox(7, 10, 25, 12, 13, 27, 3); // pale muzzle
  dv.set(8, 11, 27, 4); // nostrils
  dv.set(11, 11, 27, 4);
  // Leather bridle & brass bit
  dv.fillBox(6, 12, 24, 13, 12, 25, 8);
  dv.set(6, 12, 25, 12);
  dv.set(13, 12, 25, 12);
  // Expressive eyes
  dv.set(7, 13, 24, 10);
  dv.set(12, 13, 24, 10);
  // Tall angled donkey ears!
  dv.fillBox(7, 16, 21, 8, 20, 22, 1);
  dv.fillBox(11, 16, 21, 12, 20, 22, 1);
  dv.fillBox(7, 19, 21, 8, 21, 21, 4);
  dv.fillBox(11, 19, 21, 12, 21, 21, 4);
  dv.set(8, 17, 22, 3);
  dv.set(11, 17, 22, 3);

  group.add(compileVolumeMesh(dv, P, -cx * MV, 9 * MV, -12 * MV, { seed }));

  // Swishing tufted tail
  const tail = new THREE.Group();
  tail.position.set(0, 15 * MV, -10 * MV);
  const tv = new VoxelVolume(2, 7, 2, MV);
  tv.fillBox(0, 2, 0, 1, 6, 1, 1);
  tv.fillBox(0, 0, 0, 1, 2, 1, 4);
  tail.add(compileVolumeMesh(tv, P, -1 * MV, -6.5 * MV, -1 * MV, { seed: seed + 9 }));
  group.add(tail);

  // 4 sturdy dark-hooved legs
  const legs: THREE.Group[] = [];
  const legPos: [number, number][] = [
    [-0.22, 0.42],
    [0.22, 0.42],
    [-0.22, -0.44],
    [0.22, -0.44],
  ];
  for (let i = 0; i < legPos.length; i++) {
    const [lx, lz] = legPos[i];
    const pivot = new THREE.Group();
    pivot.position.set(lx, 10 * MV, lz);
    const lv = new VoxelVolume(3, 10, 3, MV);
    lv.fillBox(0, 0, 0, 2, 1, 2, 4); // dark hooves
    lv.fillBox(0, 2, 0, 2, 9, 2, 1);
    pivot.add(compileVolumeMesh(lv, P, -1.5 * MV, -10 * MV, -1.5 * MV, { seed: seed + i + 30 }));
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, tail };
}

// ============================================================================
// 5. DRIVABLE WOODEN BOAT MICRO-VOXEL BUILDER (0.125m hull & billowing sail)
// ============================================================================

export interface VoxelBoatParts {
  hullMesh: THREE.Mesh;
  lanternGlow: THREE.Mesh;
  lanternMat: THREE.MeshStandardMaterial;
  leftOar: THREE.Group;
  rightOar: THREE.Group;
  sailGroup: THREE.Group;
  sailCloth: THREE.Mesh;
}

export function buildVoxelBoatMeshes(stripeHex: number): VoxelBoatParts {
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x8f5b34, 0.03),  // seasoned oak hull planks
    2: hexToPal(0x5c3920, 0.03),  // dark oak gunwale rails, keel, rudder
    3: hexToPal(0xb07846, 0.03),  // warm pine deck planks & benches
    4: hexToPal(0xdca84a, 0.02),  // polished brass oarlocks & lantern hood
    5: hexToPal(0xc7b086, 0.03),  // coiled hemp mooring rope
    6: hexToPal(0xf7f0df, 0.02),  // woven cream sail canvas
    7: hexToPal(stripeHex, 0.025), // kingdom sail stripe & pennant
    8: hexToPal(0x3a2618, 0.02),  // iron crate bands & mast collar
  };

  // --- 1. Curved Stepped Voxel Hull (at BV = 0.125m) ---
  // Width X: 16 (0..15 -> 2.0m), Height Y: 12 (0..11 -> -0.25m..+1.25m), Length Z: 32 (0..31 -> -1.75m..+2.25m)
  const hv = new VoxelVolume(16, 12, 32, BV);
  const cx = 7.5; // symmetric across x = 0..15

  // Full keel under the hull (y = 0)
  hv.fillBox(7, 0, 3, 8, 0, 27, 2);

  // Curved tapered wooden hull profile along Z (stern at z=3, bow tip at z=29)
  for (let z = 3; z <= 29; z++) {
    // Taper smoothly toward bow (z > 21) and gently at stern (z < 6)
    let halfW = 6;
    if (z >= 29) halfW = 1;
    else if (z >= 27) halfW = 2;
    else if (z >= 25) halfW = 3;
    else if (z >= 23) halfW = 4;
    else if (z >= 21) halfW = 5;
    else if (z === 3) halfW = 5;

    const xMin = Math.floor(cx - halfW);
    const xMax = Math.ceil(cx + halfW);

    // Bottom hull floor (y = 1)
    hv.fillBox(xMin + 1, 1, z, xMax - 1, 1, z, z % 2 === 0 ? 3 : 1);

    // Curved chine bilge (y = 2) & raised oak hull walls (y = 2..5)
    if (z === 3 || z >= 28) {
      // Stern transom & solid pointed bow prow
      const topY = z >= 27 ? 6 : 5;
      hv.fillBox(xMin, 2, z, xMax, topY, z, 2);
    } else {
      const gunwaleY = z >= 24 ? 6 : 5;
      // Outer hull ribs & planking
      hv.fillBox(xMin, 2, z, xMin, gunwaleY - 1, z, 1);
      hv.fillBox(xMax, 2, z, xMax, gunwaleY - 1, z, 1);
      // Dark oak top gunwale rail (flared nicely)
      hv.set(xMin, gunwaleY, z, 2);
      hv.set(xMax, gunwaleY, z, 2);
      if (z === 25 || z === 26) {
        hv.fillBox(xMin, 2, z, xMax, 4, z, 1); // foredeck bulkhead
      }
    }
  }

  // Stern rudder blade (z = 0..2, y = 0..4)
  hv.fillBox(7, 0, 1, 8, 4, 2, 2);
  hv.fillBox(7, 5, 2, 8, 5, 4, 3); // tiller handle!

  // Wooden seating thwarts (aft rowing bench & fore mast bench)
  hv.fillBox(2, 3, 10, 13, 3, 13, 3);
  hv.fillBox(3, 3, 19, 12, 3, 21, 3);

  // Supply crate & coiled hemp rope tucked neatly in the bow
  hv.fillBox(8, 2, 22, 11, 4, 25, 2);
  hv.fillBox(9, 3, 23, 10, 4, 24, 3);
  hv.fillBox(5, 2, 23, 7, 2, 25, 5); // coiled mooring rope

  // Brass oarlocks perched on port & starboard rails
  hv.set(1, 6, 15, 4);
  hv.set(14, 6, 15, 4);

  // Compact mast step socket on fore bench
  hv.fillBox(7, 4, 20, 8, 6, 21, 2);
  hv.fillBox(7, 4, 20, 8, 4, 21, 8);

  // Curved bow lantern post + brass hood (core glass is separate animated mesh!)
  hv.fillBox(7, 6, 28, 8, 10, 28, 2);
  hv.fillBox(7, 10, 29, 8, 10, 30, 4);
  hv.fillBox(7, 7, 29, 8, 7, 30, 8); // lantern base tray

  const hullMesh = compileVolumeMesh(hv, P, -8 * BV, -2 * BV, -14 * BV, {
    castShadow: true,
    receiveShadow: true,
    seed: 131,
  });

  // Warm animated bow lantern glow core (100% micro-voxel!)
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a0,
    emissive: 0xffa838,
    emissiveIntensity: 0.4,
    roughness: 0.35,
    vertexColors: true,
  });
  const lgv = new VoxelVolume(3, 4, 3, MV);
  lgv.fillBox(0, 0, 0, 2, 3, 2, 1);
  const lanternGlow = compileVolumeMesh(lgv, { 1: hexToPal(0xffe4a0, 0.35, 1) }, -1.5 * MV, -2 * MV, -1.5 * MV, {
    material: lanternMat,
    seed: 132,
  });
  lanternGlow.position.set(0, 0.9, 1.94);

  // --- 2. Hinged Sculpted Voxel Oars (fine 0.0625m scale for crisp blades!) ---
  const makeOar = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.86, 0.56, 0.14);

    // 32 voxels long (2.0m), 2 tall, 4 wide for flared blade
    const ov = new VoxelVolume(32, 2, 4, MV);
    // Handle & main shaft
    ov.fillBox(0, 0, 1, 23, 0, 2, 3);
    ov.fillBox(0, 0, 1, 3, 1, 2, 2); // leather grip wrap
    ov.fillBox(8, 0, 1, 9, 1, 2, 4); // brass collar at oarlock
    // Flared wooden paddle blade
    ov.fillBox(23, 0, 0, 31, 0, 3, 2);
    ov.fillBox(24, 0, 1, 30, 0, 2, 1);

    const mesh = compileVolumeMesh(
      ov,
      P,
      -8 * MV,
      -0.5 * MV,
      -2 * MV,
      { castShadow: true, receiveShadow: false, seed: side === 1 ? 141 : 149 }
    );
    if (side === -1) {
      mesh.rotation.y = Math.PI;
    }
    pivot.add(mesh);
    return pivot;
  };

  const leftOar = makeOar(-1);
  const rightOar = makeOar(1);

  // --- 3. Hoistable Mast, Yardarm, Fluttering Pennant & Billowing Kingdom Sail ---
  const sailGroup = new THREE.Group();
  sailGroup.position.set(0, 0.55, 0.85);
  sailGroup.visible = false;

  // Mast + Yardarm + Pennant (BV = 0.125m)
  const mv = new VoxelVolume(18, 24, 8, BV);
  // Central vertical mast pole
  mv.fillBox(8, 0, 5, 9, 22, 6, 2);
  // Horizontal top yardarm spar
  mv.fillBox(1, 20, 6, 16, 20, 6, 2);
  mv.set(0, 20, 6, 4);
  mv.set(17, 20, 6, 4);
  // Fluttering kingdom pennant streaming aft (-Z) from mast top!
  mv.fillBox(8, 22, 3, 9, 23, 5, 7);
  mv.fillBox(8, 22, 1, 9, 22, 2, 7);
  mv.set(8, 23, 2, 4);

  const mastMesh = compileVolumeMesh(mv, P, -9 * BV, 0, -5.5 * BV, {
    castShadow: true,
    receiveShadow: false,
    seed: 157,
  });
  sailGroup.add(mastMesh);

  // Gently curved, wind-billowed kingdom-striped voxel sail (sailCloth scales Z with wind speed!)
  const sv = new VoxelVolume(14, 15, 3, BV);
  for (let y = 0; y < 15; y++) {
    // Subtle wind belly forward (+Z) in the center of the sail!
    const belly = y >= 3 && y <= 11 ? 2 : y >= 1 && y <= 13 ? 1 : 0;
    const isStripe = y >= 6 && y <= 8;
    const isBorder = y === 0 || y === 14;
    for (let x = 0; x < 14; x++) {
      const edgePull = x === 0 || x === 13 ? Math.max(0, belly - 1) : belly;
      const matId = isBorder ? 5 : isStripe ? 7 : 6;
      sv.set(x, y, edgePull, matId);
    }
  }
  const sailCloth = compileVolumeMesh(sv, P, -7 * BV, -7.5 * BV, -0.5 * BV, {
    castShadow: true,
    receiveShadow: true,
    seed: 163,
  });
  sailCloth.position.set(0, 1.56, 0.16);
  sailGroup.add(sailCloth);

  return {
    hullMesh,
    lanternGlow,
    lanternMat,
    leftOar,
    rightOar,
    sailGroup,
    sailCloth,
  };
}
