import * as THREE from 'three';
import { SEA_LEVEL } from '../constants';
import {
  BuildingBlueprint,
  CropFieldBlueprint,
  HarborPierBlueprint,
  LandmarkDescriptor,
} from '../types';
import {
  MV,
  buildVoxelLantern,
  compileVolumeMesh,
  getSharedMicroVoxelMaterial,
  hexToPal,
  shadeHex,
  voxCylinderY,
  voxEllipsoid,
  voxLine,
} from './microVoxelActors';
import { CustomPaletteEntry, VoxelVolume } from './voxelVolumeMesher';
import { WorldGenerator } from './worldGen';

export interface FishingBoatRig {
  group: THREE.Group;
  hullGroup: THREE.Group;
  seatAnchor: THREE.Group;
  leftOarPivot: THREE.Group;
  rightOarPivot: THREE.Group;
  fishMeshes: THREE.Mesh[];
  lanternMat: THREE.MeshStandardMaterial;
  rodGroup: THREE.Group;
  lineMesh: THREE.Mesh;
  bobberMesh: THREE.Mesh;
  rippleMesh: THREE.Mesh;
}

export interface NpcWorkProps {
  scytheGroup: THREE.Group;
  wheatSheafGroup: THREE.Group;
  axeGroup: THREE.Group;
  planksGroup: THREE.Group;
  cargoGroup: THREE.Group;
  cargoBreadGroup: THREE.Group;
  cargoFishGroup: THREE.Group;
  cargoGoodsGroup: THREE.Group;
  pierRodGroup: THREE.Group;
  pierLineMesh: THREE.Mesh;
  pierBobberMesh: THREE.Mesh;
  forgeSparkGroup: THREE.Group;
  forgeSparkMeshes: THREE.Mesh[];
}

export interface BoatFishingRoute {
  moorX: number;
  moorZ: number;
  moorYaw: number;
  dockWalkX: number;
  dockWalkZ: number;
  spots: Array<[number, number]>;
  dropOffX: number;
  dropOffZ: number;
}

export interface PierFishingSpot {
  standX: number;
  standZ: number;
  waterX: number;
  waterZ: number;
  faceYaw: number;
  dropOffX: number;
  dropOffZ: number;
}

export interface HarvestPlotPlan {
  points: Array<[number, number]>;
  dropOffX: number;
  dropOffZ: number;
}

export interface SettlementActivityPlan {
  boatRoutes: BoatFishingRoute[];
  pierSpots: PierFishingSpot[];
  harvestPlots: HarvestPlotPlan[];
  woodChopSpots: Array<[number, number]>;
  carpenterDropOff: [number, number] | null;
  forgeWorkSpot: [number, number] | null;
  forgeFaceYaw: number;
  bakeryDeliveryPoints: Array<[number, number]>;
  marketDeliveryPoints: Array<[number, number]>;
}

// ============================================================================
// SHARED CACHED MICRO-VOXEL PROP GEOMETRIES (MV = 0.0625m)
// ============================================================================

interface CachedActivityGeos {
  leftOar: THREE.BufferGeometry;
  rightOar: THREE.BufferGeometry;
  fishSilver: THREE.BufferGeometry;
  fishPale: THREE.BufferGeometry;
  boatRod: THREE.BufferGeometry;
  boatLine: THREE.BufferGeometry;
  bobber: THREE.BufferGeometry;
  ripple: THREE.BufferGeometry;
  scythe: THREE.BufferGeometry;
  axe: THREE.BufferGeometry;
  pierRod: THREE.BufferGeometry;
  pierLine: THREE.BufferGeometry;
  wheatSheaf: THREE.BufferGeometry;
  planks: THREE.BufferGeometry;
  breadBasket: THREE.BufferGeometry;
  fishCrate: THREE.BufferGeometry;
  goodsCrate: THREE.BufferGeometry;
  spark: THREE.BufferGeometry;
  lineMat: THREE.MeshBasicMaterial;
  rippleMat: THREE.MeshBasicMaterial;
  sparkMat: THREE.MeshStandardMaterial;
}

let cachedActivityGeos: CachedActivityGeos | null = null;

function getActivityGeos(): CachedActivityGeos {
  if (cachedActivityGeos) return cachedActivityGeos;

  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x5a3a22, 0.025), // dark oak
    2: hexToPal(0x825834, 0.03),  // medium timber
    3: hexToPal(0xb88f5c, 0.025), // pale ash / bamboo
    4: hexToPal(0xb5c0cc, 0.02),  // forged steel blade
    5: hexToPal(0xdbe5ef, 0.015), // honed steel edge
    6: hexToPal(0xe6be4c, 0.03),  // golden wheat
    7: hexToPal(0xc7962b, 0.03),  // deep wheat grain heads
    8: hexToPal(0x9c422c, 0.02),  // crimson binding twine
    9: hexToPal(0xb98d4c, 0.03),  // woven wicker basket
    10: hexToPal(0xd69444, 0.025), // golden baked bread crust
    11: hexToPal(0x7caac9, 0.02),  // silvery fish back
    12: hexToPal(0xdbe9f4, 0.02),  // pale fish belly
    13: hexToPal(0xd8cbb0, 0.03),  // burlap flour sack
    14: hexToPal(0xd93829, 0.02),  // red bobber top
    15: hexToPal(0xf7f9fc, 0.015), // white bobber bottom
    16: hexToPal(0xd4a44a, 0.02),  // brass reel
    17: hexToPal(0x363b42, 0.02),  // iron corner brackets
    18: hexToPal(0xeaf2f8, 0.0),   // taut fishing line
    19: hexToPal(0xffe066, 0.0, 1), // forge spark ember
  };

  const makeSharedGeo = (
    vol: VoxelVolume,
    ox: number,
    oy: number,
    oz: number,
    seed: number
  ): THREE.BufferGeometry => {
    const m = compileVolumeMesh(vol, P, ox, oy, oz, { seed, sharedGeometry: true });
    return m.geometry;
  };

  // --- Articulated Wooden Oars (left & right mirrored, MV = 0.0625m) ---
  const buildOarGeo = (side: -1 | 1): THREE.BufferGeometry => {
    const v = new VoxelVolume(38, 12, 5, MV);
    const ox = side > 0 ? 9 : 28;
    const oy = 9;
    const oz = 2;
    // Handle grip extending inward
    voxLine(v, ox - side * 8, oy, oz, ox, oy, oz, 3, 0);
    // Angled oar shaft reaching down to water
    voxLine(v, ox, oy, oz, ox + side * 22, 3, oz, 2, 0);
    // Flared flat wooden paddle blade at tip
    for (let i = 0; i < 8; i++) {
      const bx = ox + side * (20 + i);
      const by = Math.max(1, Math.round(3 - i * 0.25));
      v.fillBox(bx, by, oz - 1, bx, by, oz + 1, 3);
      if (i >= 3) {
        v.set(bx, by, oz - 2, 3);
        v.set(bx, by, oz + 2, 3);
      }
    }
    return makeSharedGeo(v, -ox * MV, -oy * MV, -oz * MV, side > 0 ? 601 : 602);
  };

  // --- Sculpted Silvery Voxel Fish (4×3×7 voxels @ MV) ---
  const buildFishGeo = (bodyMat: number, seed: number): THREE.BufferGeometry => {
    const v = new VoxelVolume(4, 3, 7, MV);
    // Tapered body + silvery belly + forked tail fin
    v.fillBox(1, 0, 1, 2, 1, 4, bodyMat);
    v.fillBox(1, 1, 2, 2, 2, 4, bodyMat);
    v.set(1, 0, 5, 12);
    v.set(2, 0, 5, 12);
    v.set(1, 1, 5, bodyMat); // snout
    v.set(1, 2, 0, bodyMat); // tail top lobe
    v.set(1, 0, 0, bodyMat); // tail bottom lobe
    return makeSharedGeo(v, -2 * MV, -1.5 * MV, -3.5 * MV, seed);
  };

  // --- Fishing Rod (Boat & Pier variants) ---
  const buildRodGeo = (lenV: number, riseV: number, seed: number): THREE.BufferGeometry => {
    const v = new VoxelVolume(4, riseV + 4, lenV + 2, MV);
    // Cork grip & brass reel near hand
    v.fillBox(1, 0, 0, 2, 1, 4, 1);
    v.set(2, 0, 3, 16);
    // Tapered bamboo rod curving upward
    voxLine(v, 1, 1, 2, 1, Math.round(riseV * 0.55), Math.round(lenV * 0.52), 2, 0);
    voxLine(v, 1, Math.round(riseV * 0.55), Math.round(lenV * 0.52), 1, riseV, lenV, 3, 0);
    return makeSharedGeo(v, -1.5 * MV, -0.5 * MV, 0, seed);
  };

  // --- Thin Voxel Fishing Line ---
  const buildLineGeo = (heightM: number, seed: number): THREE.BufferGeometry => {
    const steps = Math.max(8, Math.round(heightM / MV));
    const v = new VoxelVolume(1, steps, 1, MV);
    v.fillBox(0, 0, 0, 0, steps - 1, 0, 18);
    // Scale slightly thinner in X/Z so line looks crisp & taut
    const g = makeSharedGeo(v, -0.5 * MV, -(steps * 0.5) * MV, -0.5 * MV, seed);
    g.scale(0.28, 1, 0.28);
    return g;
  };

  // --- Red & White Floating Voxel Bobber ---
  const bobberVol = new VoxelVolume(3, 4, 3, MV * 0.72);
  bobberVol.fillBox(0, 2, 0, 2, 3, 2, 14); // red top half
  bobberVol.fillBox(0, 0, 0, 2, 1, 2, 15); // white bottom half
  bobberVol.set(1, 3, 1, 15);              // tiny white tip
  const bobber = makeSharedGeo(bobberVol, -1.5 * MV * 0.72, -2 * MV * 0.72, -1.5 * MV * 0.72, 608);

  // --- Voxel Water Ripple Ring ---
  const ripVol = new VoxelVolume(10, 1, 10, MV * 0.8);
  voxCylinderY(ripVol, 4.5, 4.5, 0, 0, 4.5, 18, 2.8);
  const ripple = makeSharedGeo(ripVol, -5 * MV * 0.8, -0.5 * MV * 0.8, -5 * MV * 0.8, 609);

  // --- A. Curved Harvesting Scythe ---
  const scyVol = new VoxelVolume(14, 10, 24, MV);
  // Long curved snath handle
  voxLine(scyVol, 11, 6, 0, 11, 2, 21, 2, 0);
  // Ergonomic side hand-grip peg
  scyVol.fillBox(8, 5, 5, 11, 5, 6, 3);
  // Sweeping crescent steel scythe blade + honed edge
  voxLine(scyVol, 11, 2, 21, 5, 2, 20, 4, 0);
  voxLine(scyVol, 5, 2, 20, 1, 2, 16, 4, 0);
  voxLine(scyVol, 10, 2, 20, 4, 2, 19, 5, 0);
  voxLine(scyVol, 4, 2, 19, 1, 2, 15, 5, 0);
  const scythe = makeSharedGeo(scyVol, -11 * MV, -5 * MV, -3 * MV, 610);

  // --- B. Woodcutter Axe ---
  const axeVol = new VoxelVolume(4, 10, 18, MV);
  // Ash haft handle
  axeVol.fillBox(1, 4, 0, 2, 4, 15, 2);
  axeVol.fillBox(1, 4, 0, 2, 4, 3, 3);
  // Wedged forged-steel axe head + bright bevel edge
  axeVol.fillBox(1, 2, 12, 2, 6, 15, 4);
  axeVol.fillBox(1, 1, 15, 2, 6, 16, 5);
  const axe = makeSharedGeo(axeVol, -1.5 * MV, -4.5 * MV, -2 * MV, 611);

  // --- D. Golden Wheat Sheaf Bundle ---
  const whVol = new VoxelVolume(18, 8, 8, MV);
  // Flared wheat stalks cinched tightly in middle with crimson twine
  for (let x = 0; x < 18; x++) {
    const distC = Math.abs(x - 8.5);
    const r = distC < 1.8 ? 2.2 : distC < 5.5 ? 2.8 : 3.3;
    const mat = distC < 1.3 ? 8 : x < 5 ? 7 : 6;
    for (let y = 0; y < 8; y++) {
      for (let z = 0; z < 8; z++) {
        const dy = y - 3.5;
        const dz = z - 3.5;
        if (dy * dy + dz * dz <= r * r) {
          whVol.set(x, y, z, mat);
        }
      }
    }
  }
  const wheatSheaf = makeSharedGeo(whVol, -9 * MV, -4 * MV, -4 * MV, 612);

  // --- E. Stacked Timber Planks Bundle ---
  const plVol = new VoxelVolume(20, 7, 5, MV);
  plVol.fillBox(0, 0, 1, 18, 1, 3, 3);
  plVol.fillBox(1, 2, 1, 19, 3, 3, 2);
  plVol.fillBox(0, 4, 2, 18, 5, 4, 3);
  // Twin crimson leather carrying straps
  plVol.fillBox(5, 0, 0, 6, 5, 4, 8);
  plVol.fillBox(13, 0, 0, 14, 5, 4, 8);
  const planks = makeSharedGeo(plVol, -10 * MV, -3 * MV, -2.5 * MV, 613);

  // --- F1. Woven Bread Basket with 3 Golden Loaves ---
  const brVol = new VoxelVolume(10, 8, 8, MV);
  brVol.fillBox(0, 0, 0, 9, 4, 7, 9);
  brVol.fillBox(1, 2, 1, 8, 4, 6, 0); // hollow interior
  // Basket rim & woven trim
  brVol.fillBox(0, 4, 0, 9, 4, 0, 1);
  brVol.fillBox(0, 4, 7, 9, 4, 7, 1);
  brVol.fillBox(0, 4, 0, 0, 4, 7, 1);
  brVol.fillBox(9, 4, 0, 9, 4, 7, 1);
  // 3 plump golden baked bread loaves nestled inside
  for (const lx of [2, 5, 7]) {
    voxEllipsoid(brVol, lx, 4.8, 3.5, 1.3, 1.5, 2.3, 10);
  }
  const breadBasket = makeSharedGeo(brVol, -5 * MV, -2.5 * MV, -4 * MV, 614);

  // --- F2. Slatted Wooden Fish Crate packed with Silvery Fish ---
  const fcVol = new VoxelVolume(10, 8, 8, MV);
  fcVol.fillBox(0, 0, 0, 9, 4, 7, 2);
  fcVol.fillBox(1, 2, 1, 8, 4, 6, 0);
  fcVol.fillBox(0, 0, 0, 0, 4, 0, 1);
  fcVol.fillBox(9, 0, 0, 9, 4, 0, 1);
  fcVol.fillBox(0, 0, 7, 0, 4, 7, 1);
  fcVol.fillBox(9, 0, 7, 9, 4, 7, 1);
  // 3 silvery fish heaped inside
  for (let i = 0; i < 3; i++) {
    const fx = 2 + i * 3;
    fcVol.fillBox(fx, 4, 1, fx + 1, 5, 6, i === 1 ? 12 : 11);
    fcVol.set(fx, 6, 1, 11); // tail fin poking up
  }
  const fishCrate = makeSharedGeo(fcVol, -5 * MV, -2.5 * MV, -4 * MV, 615);

  // --- F3. Iron-Cornered Market Goods Crate + Bulging Flour Sack ---
  const gcVol = new VoxelVolume(10, 10, 8, MV);
  gcVol.fillBox(0, 0, 0, 9, 5, 7, 2);
  gcVol.fillBox(0, 0, 0, 9, 0, 7, 1);
  gcVol.fillBox(0, 5, 0, 9, 5, 7, 1);
  gcVol.fillBox(0, 2, 0, 0, 3, 0, 17);
  gcVol.fillBox(9, 2, 0, 9, 3, 0, 17);
  gcVol.fillBox(0, 2, 7, 0, 3, 7, 17);
  gcVol.fillBox(9, 2, 7, 9, 3, 7, 17);
  // Bulging tied burlap flour sack resting on top
  voxEllipsoid(gcVol, 5.5, 7.2, 3.5, 2.8, 2.0, 2.4, 13);
  gcVol.set(5, 9, 3, 8);
  const goodsCrate = makeSharedGeo(gcVol, -5 * MV, -3 * MV, -4 * MV, 616);

  // --- G. Tiny Voxel Forge Ember Spark ---
  const spVol = new VoxelVolume(1, 1, 1, MV * 1.1);
  spVol.set(0, 0, 0, 19);
  const spark = makeSharedGeo(spVol, -0.55 * MV, -0.55 * MV, -0.55 * MV, 617);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xeaf2f8 });
  lineMat.userData.shared = true;
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xe6f6ff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  rippleMat.userData.shared = true;
  const sparkMat = new THREE.MeshStandardMaterial({
    color: 0xffe066,
    emissive: new THREE.Color(0xff7b1c),
    emissiveIntensity: 2.2,
    roughness: 0.25,
  });
  sparkMat.userData.shared = true;

  cachedActivityGeos = {
    leftOar: buildOarGeo(-1),
    rightOar: buildOarGeo(1),
    fishSilver: buildFishGeo(11, 603),
    fishPale: buildFishGeo(12, 604),
    boatRod: buildRodGeo(36, 12, 605),
    boatLine: buildLineGeo(1.75, 606),
    bobber,
    ripple,
    scythe,
    axe,
    pierRod: buildRodGeo(33, 10, 607),
    pierLine: buildLineGeo(2.2, 618),
    wheatSheaf,
    planks,
    breadBasket,
    fishCrate,
    goodsCrate,
    spark,
    lineMat,
    rippleMat,
    sparkMat,
  };
  return cachedActivityGeos;
}

// ============================================================================
// 1. 100% MICRO-VOXEL WOODEN FISHING BOAT RIG (MV = 0.0625m)
// ============================================================================

export function buildFishingBoatRig(
  seed: number,
  kPrimaryHex: number,
  kAccentHex: number
): FishingBoatRig {
  const geos = getActivityGeos();
  const sharedMat = getSharedMicroVoxelMaterial();

  const group = new THREE.Group();
  const hullGroup = new THREE.Group();
  group.add(hullGroup);

  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(seed % 2 === 0 ? 0x5c3c24 : 0x4f3522, 0.025), // dark oak keel, gunwales & stern
    2: hexToPal(seed % 3 === 0 ? 0x8b5e38 : 0x7c5330, 0.03),  // warm hull planking
    3: hexToPal(0xa87c4f, 0.025),                             // sunlit deck & thwart benches
    4: hexToPal(kPrimaryHex, 0.02),                           // kingdom painted hull stripe
    5: hexToPal(kAccentHex, 0.02),                            // bow prow emblem trim
    6: hexToPal(0x3b4048, 0.02),                              // forged iron oarlock pins
    7: hexToPal(0xb98d4c, 0.03),                              // woven wicker bow fish basket
    8: hexToPal(shadeHex(0x8b5e38, 0.82), 0.025),             // inner rib frames
  };

  // Sculpt curved clinker-planked wooden fishing skiff at MV = 0.0625m
  // X: 0..27 (cx=14 -> ±0.875m), Y: 0..15 (0..0.9375m), Z: 0..55 (cz=24 -> -1.5m..+2.0m)
  const hv = new VoxelVolume(28, 16, 56, MV);
  const cx = 14;
  const cz = 24;

  for (let vz = 3; vz <= 53; vz++) {
    const z = (vz - cz) * MV; // -1.31m stern to +1.81m bow stem
    let beamFrac = 1.0;
    if (z > 0.7) {
      const t = Math.min(1, (z - 0.7) / 1.15);
      beamFrac = Math.pow(1 - t * t, 0.65);
    } else if (z < -0.8) {
      const t = Math.min(1, (-0.8 - z) / 0.55);
      beamFrac = Math.max(0.82, 1 - t * t * 0.18);
    }
    const sheerV = z > 1.0 ? Math.min(2, Math.round(((z - 1.0) / 0.8) * 2)) : 0;
    const gunwaleY = 10 + sheerV;

    for (let vy = 0; vy <= gunwaleY; vy++) {
      const flare = vy <= 2 ? 0.68 + vy * 0.1 : Math.min(1.04, 0.88 + (vy - 2) * 0.022);
      const halfW = Math.max(0, Math.round(12 * beamFrac * flare));
      if (halfW === 0 && vy < 3) continue;

      let sideMat = 2;
      if (vy <= 1 || vy === gunwaleY) sideMat = 1;
      else if (vy === gunwaleY - 2) sideMat = 4; // painted kingdom hull stripe
      else if (vz >= 51 && vy >= gunwaleY - 2) sideMat = 5; // accent bow prow trim

      if (vy <= 1) {
        hv.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, 1);
      } else if (vy === 2) {
        hv.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, 3);
        hv.set(cx - halfW, vy, vz, sideMat);
        hv.set(cx + halfW, vy, vz, sideMat);
      } else if (vz <= 4) {
        // Solid flat oak stern transom
        hv.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, 1);
      } else if (vz >= 49) {
        // Solid pointed bow cutwater stem
        hv.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, sideMat);
      } else {
        hv.set(cx - halfW, vy, vz, sideMat);
        hv.set(cx + halfW, vy, vz, sideMat);
        if (halfW > 1 && vy === gunwaleY) {
          // Rolled oak gunwale lip
          hv.set(cx - halfW + 1, vy, vz, 1);
          hv.set(cx + halfW - 1, vy, vz, 1);
        }
        // Subtle curved inner boat ribs every 7 voxels
        if (vz % 7 === 0 && halfW > 2 && vy < gunwaleY) {
          hv.set(cx - halfW + 1, vy, vz, 8);
          hv.set(cx + halfW - 1, vy, vz, 8);
        }
      }
    }
  }

  // Forward triangular bow deck locker
  for (let vz = 40; vz <= 49; vz++) {
    const t = (vz - 40) / 10;
    const hw = Math.max(1, Math.round(8 * (1 - t * 0.72)));
    hv.fillBox(cx - hw, 8, vz, cx + hw, 8, vz, 3);
  }

  // Two cross-thwart rowing benches (midship + stern)
  hv.fillBox(cx - 10, 7, cz - 3, cx + 10, 7, cz + 2, 3);
  hv.fillBox(cx - 9, 7, cz - 17, cx + 9, 7, cz - 13, 3);

  // Iron oarlock pins mounted on both gunwales
  hv.fillBox(cx - 12, 11, cz + 2, cx - 12, 12, cz + 3, 6);
  hv.fillBox(cx + 12, 11, cz + 2, cx + 12, 12, cz + 3, 6);

  // Woven wicker fish basket resting in the bow
  hv.fillBox(cx - 5, 3, cz + 10, cx + 5, 7, cz + 17, 7);
  hv.fillBox(cx - 4, 5, cz + 11, cx + 4, 7, cz + 16, 0); // hollow basket top
  hv.fillBox(cx - 5, 8, cz + 10, cx + 5, 8, cz + 10, 1);
  hv.fillBox(cx - 5, 8, cz + 17, cx + 5, 8, cz + 17, 1);
  hv.fillBox(cx - 5, 8, cz + 10, cx - 5, 8, cz + 17, 1);
  hv.fillBox(cx + 5, 8, cz + 10, cx + 5, 8, cz + 17, 1);

  // Bow lantern wooden stanchion post
  hv.fillBox(cx, 9, cz + 26, cx, 15, cz + 27, 1);

  hullGroup.add(compileVolumeMesh(hv, P, -cx * MV, 0, -cz * MV, { seed: seed + 19 }));

  // 4 individual silvery micro-voxel fish inside the bow fish basket (revealed per catch!)
  const fishMeshes: THREE.Mesh[] = [];
  const fishOffsets: Array<[number, number, number, number]> = [
    [-0.14, 0.56, 0.76, 0.35],
    [0.12, 0.57, 0.87, -0.45],
    [-0.04, 0.61, 0.9, 1.1],
    [0.08, 0.62, 0.74, -1.2],
  ];
  for (let i = 0; i < fishOffsets.length; i++) {
    const [fx, fy, fz, rotY] = fishOffsets[i];
    const fishMesh = new THREE.Mesh(
      i % 2 === 0 ? geos.fishSilver : geos.fishPale,
      sharedMat
    );
    fishMesh.position.set(fx, fy, fz);
    fishMesh.rotation.set(0.12, rotY, 0.18);
    fishMesh.visible = false;
    hullGroup.add(fishMesh);
    fishMeshes.push(fishMesh);
  }

  // Bow Micro-Voxel Brass Lantern
  const bowLantern = buildVoxelLantern();
  bowLantern.group.position.set(0, 1.04, 1.66);
  bowLantern.group.scale.setScalar(0.95);
  bowLantern.glowMat.emissiveIntensity = 0.15;
  hullGroup.add(bowLantern.group);
  const lanternMat = bowLantern.glowMat;

  // Articulated Left & Right Micro-Voxel Wooden Oars
  const leftOarPivot = new THREE.Group();
  leftOarPivot.position.set(-0.75, 0.74, 0.18);
  const lOarMesh = new THREE.Mesh(geos.leftOar, sharedMat);
  lOarMesh.castShadow = true;
  leftOarPivot.add(lOarMesh);
  hullGroup.add(leftOarPivot);

  const rightOarPivot = new THREE.Group();
  rightOarPivot.position.set(0.75, 0.74, 0.18);
  const rOarMesh = new THREE.Mesh(geos.rightOar, sharedMat);
  rOarMesh.castShadow = true;
  rightOarPivot.add(rOarMesh);
  hullGroup.add(rightOarPivot);

  // Fisherman Seat Anchor
  const seatAnchor = new THREE.Group();
  seatAnchor.position.set(0, 0.44, -0.06);
  hullGroup.add(seatAnchor);

  // Articulated Micro-Voxel Fishing Rod + Line + Red-White Bobber + Water Ripple
  const rodGroup = new THREE.Group();
  rodGroup.position.set(0.42, 1.08, 0.16);
  rodGroup.visible = false;

  const rodMesh = new THREE.Mesh(geos.boatRod, sharedMat);
  rodGroup.add(rodMesh);

  const lineMesh = new THREE.Mesh(geos.boatLine, geos.lineMat);
  lineMesh.position.set(0, -0.08, 2.28);
  rodGroup.add(lineMesh);

  const bobberMesh = new THREE.Mesh(geos.bobber, sharedMat);
  bobberMesh.position.set(0, -0.95, 2.28);
  rodGroup.add(bobberMesh);

  const rippleMesh = new THREE.Mesh(geos.ripple, geos.rippleMat);
  rippleMesh.position.set(0, -0.96, 2.28);
  rippleMesh.visible = false;
  rodGroup.add(rippleMesh);

  hullGroup.add(rodGroup);

  return {
    group,
    hullGroup,
    seatAnchor,
    leftOarPivot,
    rightOarPivot,
    fishMeshes,
    lanternMat,
    rodGroup,
    lineMesh,
    bobberMesh,
    rippleMesh,
  };
}

// ============================================================================
// 2. 100% MICRO-VOXEL HANDHELD CRAFT, HARVEST & CARGO PROPS FOR VILLAGERS
// ============================================================================

export function attachNpcWorkProps(
  npcRoot: THREE.Group,
  rightArm: THREE.Object3D
): NpcWorkProps {
  const geos = getActivityGeos();
  const sharedMat = getSharedMicroVoxelMaterial();

  // A. Curved Harvesting Scythe
  const scytheGroup = new THREE.Group();
  scytheGroup.position.set(0, -0.52, 0.12);
  scytheGroup.visible = false;
  scytheGroup.add(new THREE.Mesh(geos.scythe, sharedMat));
  rightArm.add(scytheGroup);

  // B. Woodcutter Axe
  const axeGroup = new THREE.Group();
  axeGroup.position.set(0, -0.52, 0.12);
  axeGroup.visible = false;
  axeGroup.add(new THREE.Mesh(geos.axe, sharedMat));
  rightArm.add(axeGroup);

  // C. Pier Fishing Rod + Line + Bobber
  const pierRodGroup = new THREE.Group();
  pierRodGroup.position.set(0, -0.5, 0.14);
  pierRodGroup.visible = false;
  pierRodGroup.add(new THREE.Mesh(geos.pierRod, sharedMat));
  const pierLineMesh = new THREE.Mesh(geos.pierLine, geos.lineMat);
  pierLineMesh.position.set(0, -0.44, 2.08);
  pierRodGroup.add(pierLineMesh);
  const pierBobberMesh = new THREE.Mesh(geos.bobber, sharedMat);
  pierBobberMesh.position.set(0, -1.52, 2.08);
  pierRodGroup.add(pierBobberMesh);
  rightArm.add(pierRodGroup);

  // D. Golden Wheat Sheaf Bundle
  const wheatSheafGroup = new THREE.Group();
  wheatSheafGroup.position.set(0, 0.96, 0.42);
  wheatSheafGroup.visible = false;
  const sheafMesh = new THREE.Mesh(geos.wheatSheaf, sharedMat);
  sheafMesh.rotation.z = 0.14;
  wheatSheafGroup.add(sheafMesh);
  npcRoot.add(wheatSheafGroup);

  // E. Stacked Timber Planks Bundle
  const planksGroup = new THREE.Group();
  planksGroup.position.set(0, 0.98, 0.38);
  planksGroup.visible = false;
  const planksMesh = new THREE.Mesh(geos.planks, sharedMat);
  planksMesh.rotation.z = 0.06;
  planksGroup.add(planksMesh);
  npcRoot.add(planksGroup);

  // F. Carried Cargo Crates & Baskets (bread / fish / market goods)
  const cargoGroup = new THREE.Group();
  cargoGroup.position.set(0, 0.94, 0.42);
  cargoGroup.visible = false;

  const cargoBreadGroup = new THREE.Group();
  cargoBreadGroup.add(new THREE.Mesh(geos.breadBasket, sharedMat));
  cargoGroup.add(cargoBreadGroup);

  const cargoFishGroup = new THREE.Group();
  cargoFishGroup.add(new THREE.Mesh(geos.fishCrate, sharedMat));
  cargoGroup.add(cargoFishGroup);

  const cargoGoodsGroup = new THREE.Group();
  cargoGoodsGroup.add(new THREE.Mesh(geos.goodsCrate, sharedMat));
  cargoGroup.add(cargoGoodsGroup);

  npcRoot.add(cargoGroup);

  // G. Blacksmith Forge Sparks
  const forgeSparkGroup = new THREE.Group();
  forgeSparkGroup.position.set(0.24, 0.92, 0.62);
  forgeSparkGroup.visible = false;
  const forgeSparkMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(geos.spark, geos.sparkMat);
    forgeSparkGroup.add(s);
    forgeSparkMeshes.push(s);
  }
  npcRoot.add(forgeSparkGroup);

  return {
    scytheGroup,
    wheatSheafGroup,
    axeGroup,
    planksGroup,
    cargoGroup,
    cargoBreadGroup,
    cargoFishGroup,
    cargoGoodsGroup,
    pierRodGroup,
    pierLineMesh,
    pierBobberMesh,
    forgeSparkGroup,
    forgeSparkMeshes,
  };
}

// ============================================================================
// 3. SETTLEMENT ACTIVITY PLANNER (Water lanes, crop rows, craft & market spots)
// ============================================================================

function getBuildingFront(b: BuildingBlueprint, extra = 2.0): [number, number] {
  const dx = b.facing === 2 ? 1 : b.facing === 3 ? -1 : 0;
  const dz = b.facing === 0 ? 1 : b.facing === 1 ? -1 : 0;
  const dist = (b.facing < 2 ? Math.floor(b.depth / 2) : Math.floor(b.width / 2)) + extra;
  return [b.x + dx * dist, b.z + dz * dist];
}

function isNavigableWater(worldGen: WorldGenerator, x: number, z: number): boolean {
  const col = worldGen.sampleColumn(Math.round(x), Math.round(z));
  return col.terrainHeight <= SEA_LEVEL && !col.onRoad && col.bridgeY === null;
}

function isClearWaterPath(
  worldGen: WorldGenerator,
  ax: number,
  az: number,
  bx: number,
  bz: number
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(3, Math.ceil(dist / 2.2));
  const nx = -(bz - az) / Math.max(0.01, dist);
  const nz = (bx - ax) / Math.max(0.01, dist);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    if (!isNavigableWater(worldGen, x, z)) return false;
    if (
      !isNavigableWater(worldGen, x + nx * 0.85, z + nz * 0.85) ||
      !isNavigableWater(worldGen, x - nx * 0.85, z - nz * 0.85)
    ) {
      return false;
    }
  }
  return true;
}

function scanFishingSpotsFromMoor(
  worldGen: WorldGenerator,
  moorX: number,
  moorZ: number,
  baseAngle: number,
  sideSign: 1 | -1
): Array<[number, number]> {
  // Test seaward, diagonal, and perpendicular river-channel angles!
  const angleOffsets = [
    0,
    0.35 * sideSign,
    -0.35 * sideSign,
    0.75 * sideSign,
    -0.75 * sideSign,
    1.25 * sideSign,
    -1.25 * sideSign,
    1.65 * sideSign,
    -1.65 * sideSign,
    Math.PI * 0.85 * sideSign,
    -Math.PI * 0.85 * sideSign,
  ];
  const dists = [26, 18, 36, 12, 8];
  const spots: Array<[number, number]> = [];

  for (const aOff of angleOffsets) {
    const ang = baseAngle + aOff;
    for (const dist of dists) {
      const sx = moorX + Math.cos(ang) * dist;
      const sz = moorZ + Math.sin(ang) * dist;
      if (isClearWaterPath(worldGen, moorX, moorZ, sx, sz)) {
        const tooClose = spots.some(([ox, oz]) => Math.hypot(ox - sx, oz - sz) < 6);
        if (!tooClose) {
          spots.push([sx, sz]);
          break;
        }
      }
    }
    if (spots.length >= 4) break;
  }
  return spots;
}

function findBoatRouteFromPier(
  pier: HarborPierBlueprint,
  worldGen: WorldGenerator,
  dropOff: [number, number],
  sideSign: 1 | -1
): BoatFishingRoute | null {
  const perpX = -pier.dirZ * sideSign;
  const perpZ = pier.dirX * sideSign;

  let moorX = 0;
  let moorZ = 0;
  let dockWalkX = 0;
  let dockWalkZ = 0;
  let foundMoor = false;

  // 1. Check right alongside the seaward half of the wooden pier
  for (const alongFrac of [0.82, 0.96, 0.65, 0.48]) {
    const deckX = pier.startX + pier.dirX * (pier.length * alongFrac);
    const deckZ = pier.startZ + pier.dirZ * (pier.length * alongFrac);
    for (const sideOff of [pier.width * 0.5 + 2.0, pier.width * 0.5 + 3.2]) {
      const candX = deckX + perpX * sideOff;
      const candZ = deckZ + perpZ * sideOff;
      if (isNavigableWater(worldGen, candX, candZ)) {
        moorX = candX;
        moorZ = candZ;
        dockWalkX = deckX;
        dockWalkZ = deckZ;
        foundMoor = true;
        break;
      }
    }
    if (foundMoor) break;
  }

  // 2. Fallback: scan seaward past the tip of the pier across the beach into open water
  if (!foundMoor) {
    let lastShoreX = pier.startX + pier.dirX * Math.max(1, pier.length - 1.5);
    let lastShoreZ = pier.startZ + pier.dirZ * Math.max(1, pier.length - 1.5);
    for (let extra = 2; extra <= 48; extra += 2) {
      const candX = pier.startX + pier.dirX * (pier.length + extra) + perpX * (sideSign * 1.5);
      const candZ = pier.startZ + pier.dirZ * (pier.length + extra) + perpZ * (sideSign * 1.5);
      if (isNavigableWater(worldGen, candX, candZ)) {
        moorX = candX + pier.dirX * 1.5;
        moorZ = candZ + pier.dirZ * 1.5;
        if (!isNavigableWater(worldGen, moorX, moorZ)) {
          moorX = candX;
          moorZ = candZ;
        }
        dockWalkX = lastShoreX;
        dockWalkZ = lastShoreZ;
        foundMoor = true;
        break;
      } else {
        lastShoreX = candX;
        lastShoreZ = candZ;
      }
    }
  }

  if (!foundMoor) return null;

  const baseAngle = Math.atan2(pier.dirZ, pier.dirX);
  const spots = scanFishingSpotsFromMoor(worldGen, moorX, moorZ, baseAngle, sideSign);
  if (spots.length === 0) return null;

  return {
    moorX,
    moorZ,
    moorYaw: Math.atan2(pier.dirX, pier.dirZ),
    dockWalkX,
    dockWalkZ,
    spots,
    dropOffX: dropOff[0],
    dropOffZ: dropOff[1],
  };
}

function findShorelineBoatRoutes(
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  dropOff: [number, number],
  maxRoutes: number
): BoatFishingRoute[] {
  const routes: BoatFishingRoute[] = [];
  const startR = Math.max(10, Math.floor(landmark.radius * 0.55));
  const maxR = landmark.radius + 96;

  for (let i = 0; i < 24 && routes.length < maxRoutes; i++) {
    const ang = (i / 24) * Math.PI * 2 + (landmark.seedOffset % 7) * 0.15;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);

    let lastLandX = landmark.centerX + dx * startR;
    let lastLandZ = landmark.centerZ + dz * startR;
    let foundMoor: [number, number] | null = null;

    for (let r = startR; r <= maxR; r += 2) {
      const wx = landmark.centerX + dx * r;
      const wz = landmark.centerZ + dz * r;
      const col = worldGen.sampleColumn(Math.round(wx), Math.round(wz));
      if (col.terrainHeight > SEA_LEVEL) {
        lastLandX = wx;
        lastLandZ = wz;
      } else if (col.terrainHeight <= SEA_LEVEL && !col.onRoad && col.bridgeY === null) {
        const probeX = wx + dx * 2.0;
        const probeZ = wz + dz * 2.0;
        foundMoor = isNavigableWater(worldGen, probeX, probeZ) ? [probeX, probeZ] : [wx, wz];
        break;
      }
    }

    if (!foundMoor) continue;
    const [moorX, moorZ] = foundMoor;
    if (routes.some((rt) => Math.hypot(rt.moorX - moorX, rt.moorZ - moorZ) < 10)) continue;
    if (!isNavigableWater(worldGen, moorX, moorZ)) continue;

    const spots = scanFishingSpotsFromMoor(worldGen, moorX, moorZ, ang, i % 2 === 0 ? 1 : -1);
    if (spots.length > 0) {
      routes.push({
        moorX,
        moorZ,
        moorYaw: Math.atan2(dx, dz),
        dockWalkX: lastLandX,
        dockWalkZ: lastLandZ,
        spots,
        dropOffX: dropOff[0],
        dropOffZ: dropOff[1],
      });
    }
  }

  return routes;
}

export function planSettlementActivities(
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator
): SettlementActivityPlan {
  const buildings = landmark.buildings;
  const fishStall = buildings.find((b) => b.role === 'fish_stall');
  const bakery = buildings.find((b) => b.role === 'bakery');
  const armory = buildings.find((b) => b.role === 'armory');
  const carpenter = buildings.find((b) => b.role === 'carpenter');
  const barn = buildings.find((b) => b.role === 'barn');
  const inn = buildings.find((b) => b.role === 'inn');
  const marketStalls = buildings.filter((b) => b.role === 'market_stall');

  const plazaFallback: [number, number] = [landmark.centerX + 3, landmark.centerZ + 3];
  const fishDropOff: [number, number] = fishStall
    ? getBuildingFront(fishStall, 2.2)
    : marketStalls[0]
      ? getBuildingFront(marketStalls[0], 2.0)
      : plazaFallback;

  // 1. Fishing Boat Routes & Pier Fishing Spots
  const boatRoutes: BoatFishingRoute[] = [];
  const pierSpots: PierFishingSpot[] = [];

  for (let pIdx = 0; pIdx < landmark.piers.length; pIdx++) {
    const pier = landmark.piers[pIdx];
    const sideA: 1 | -1 = pIdx % 2 === 0 ? 1 : -1;
    const rtA = findBoatRouteFromPier(pier, worldGen, fishDropOff, sideA);
    if (rtA) boatRoutes.push(rtA);

    // Fishing villages can launch a second boat off the opposite side of the pier!
    if (
      (landmark.economy === 'maritime_fishing' || landmark.economy === 'maritime_trade') &&
      boatRoutes.length < 3
    ) {
      const rtB = findBoatRouteFromPier(pier, worldGen, fishDropOff, (sideA * -1) as 1 | -1);
      if (rtB && (!rtA || Math.hypot(rtB.moorX - rtA.moorX, rtB.moorZ - rtA.moorZ) > 3.5)) {
        boatRoutes.push(rtB);
      }
    }

    // Pier-tip fishing stand spot
    const standX = pier.startX + pier.dirX * Math.max(1, pier.length - 1.2);
    const standZ = pier.startZ + pier.dirZ * Math.max(1, pier.length - 1.2);
    const waterX = pier.startX + pier.dirX * (pier.length + 2.5);
    const waterZ = pier.startZ + pier.dirZ * (pier.length + 2.5);
    if (isNavigableWater(worldGen, waterX, waterZ)) {
      pierSpots.push({
        standX,
        standZ,
        waterX,
        waterZ,
        faceYaw: Math.atan2(pier.dirX, pier.dirZ),
        dropOffX: fishDropOff[0],
        dropOffZ: fishDropOff[1],
      });
    }
  }

  // Coastal/maritime/river settlements scan nearby shoreline whenever piers don't yield enough boats!
  if (
    boatRoutes.length < 2 &&
    (landmark.economy === 'maritime_fishing' ||
      landmark.economy === 'maritime_trade' ||
      landmark.piers.length > 0)
  ) {
    const shoreRoutes = findShorelineBoatRoutes(
      landmark,
      worldGen,
      fishDropOff,
      2 - boatRoutes.length
    );
    boatRoutes.push(...shoreRoutes);
  }

  // 2. Wheat Crop Field Harvest Plots
  const grainDropOff: [number, number] = landmark.windmill
    ? [landmark.windmill.x + 3.5, landmark.windmill.z + 3.5]
    : bakery
      ? getBuildingFront(bakery, 2.2)
      : barn
        ? getBuildingFront(barn, 2.2)
        : plazaFallback;

  const harvestPlots: HarvestPlotPlan[] = [];
  for (const field of landmark.cropFields) {
    const hw = Math.max(1.5, field.width * 0.5 - 0.8);
    const hd = Math.max(1.5, field.depth * 0.5 - 0.8);
    const points: Array<[number, number]> = [
      [field.x - hw * 0.65, field.z - hd * 0.6],
      [field.x + hw * 0.65, field.z - hd * 0.6],
      [field.x + hw * 0.65, field.z],
      [field.x - hw * 0.65, field.z],
      [field.x - hw * 0.65, field.z + hd * 0.6],
      [field.x + hw * 0.65, field.z + hd * 0.6],
    ];
    harvestPlots.push({
      points,
      dropOffX: grainDropOff[0],
      dropOffZ: grainDropOff[1],
    });
  }

  // Fallback harvest patch if a grain settlement somehow had no crop fields placed
  if (harvestPlots.length === 0 && landmark.economy === 'breadbasket_grain') {
    for (let attempt = 0; attempt < 8; attempt++) {
      const ang = (attempt / 8) * Math.PI * 2 + 0.5;
      const dist = Math.max(14, landmark.radius * 0.72);
      const cx = landmark.centerX + Math.cos(ang) * dist;
      const cz = landmark.centerZ + Math.sin(ang) * dist;
      const col = worldGen.sampleColumn(Math.round(cx), Math.round(cz));
      if (col.terrainHeight > SEA_LEVEL + 1 && !col.onRoad) {
        harvestPlots.push({
          points: [
            [cx - 2.2, cz - 1.8],
            [cx + 2.2, cz - 1.8],
            [cx + 2.2, cz + 1.8],
            [cx - 2.2, cz + 1.8],
          ],
          dropOffX: grainDropOff[0],
          dropOffZ: grainDropOff[1],
        });
        break;
      }
    }
  }

  // 3. Timber / Woodcutting Edge Spots & Carpenter Drop-Off
  const woodChopSpots: Array<[number, number]> = [];
  const carpenterDropOff: [number, number] | null = carpenter
    ? getBuildingFront(carpenter, 2.2)
    : landmark.economy === 'timber_craft'
      ? plazaFallback
      : null;

  if (carpenter || landmark.economy === 'timber_craft') {
    const chopDist = Math.max(16, landmark.radius * 0.78);
    for (let attempt = 0; attempt < 12 && woodChopSpots.length < 3; attempt++) {
      const ang = (attempt / 12) * Math.PI * 2 + (landmark.seedOffset % 5) * 0.3;
      const wx = landmark.centerX + Math.cos(ang) * chopDist;
      const wz = landmark.centerZ + Math.sin(ang) * chopDist;
      const col = worldGen.sampleColumn(Math.round(wx), Math.round(wz));
      if (col.terrainHeight <= SEA_LEVEL + 1 || col.onRoad) continue;
      const hitsBuilding = buildings.some(
        (b) => Math.abs(wx - b.x) < b.width * 0.5 + 3 && Math.abs(wz - b.z) < b.depth * 0.5 + 3
      );
      if (!hitsBuilding) {
        woodChopSpots.push([wx, wz]);
      }
    }
  }

  // 4. Blacksmith Forge Anvil Spot
  let forgeWorkSpot: [number, number] | null = null;
  let forgeFaceYaw = 0;
  if (armory) {
    forgeWorkSpot = getBuildingFront(armory, 2.0);
    forgeFaceYaw = Math.atan2(armory.x - forgeWorkSpot[0], armory.z - forgeWorkSpot[1]);
  } else if (landmark.economy === 'highland_forge') {
    forgeWorkSpot = [landmark.centerX + 4, landmark.centerZ - 4];
    forgeFaceYaw = Math.PI * 0.25;
  }

  // 5. Bakery & Market Delivery Routes
  const bakeryDeliveryPoints: Array<[number, number]> = [];
  if (bakery) bakeryDeliveryPoints.push(getBuildingFront(bakery, 2.1));
  if (inn) bakeryDeliveryPoints.push(getBuildingFront(inn, 2.2));
  for (const ms of marketStalls.slice(0, 2)) {
    bakeryDeliveryPoints.push(getBuildingFront(ms, 2.0));
  }
  if (landmark.windmill) {
    bakeryDeliveryPoints.push([landmark.windmill.x + 3.2, landmark.windmill.z + 3.2]);
  }
  if (bakeryDeliveryPoints.length < 2) {
    bakeryDeliveryPoints.push(plazaFallback);
  }

  const marketDeliveryPoints: Array<[number, number]> = [];
  for (const ms of marketStalls) marketDeliveryPoints.push(getBuildingFront(ms, 2.0));
  if (fishStall) marketDeliveryPoints.push(getBuildingFront(fishStall, 2.0));
  if (bakery) marketDeliveryPoints.push(getBuildingFront(bakery, 2.0));
  if (inn) marketDeliveryPoints.push(getBuildingFront(inn, 2.2));
  if (barn) marketDeliveryPoints.push(getBuildingFront(barn, 2.2));
  if (landmark.piers.length > 0) {
    const p = landmark.piers[0];
    marketDeliveryPoints.push([
      p.startX + p.dirX * Math.min(3, p.length * 0.4),
      p.startZ + p.dirZ * Math.min(3, p.length * 0.4),
    ]);
  }
  if (marketDeliveryPoints.length < 2) {
    marketDeliveryPoints.push(
      [landmark.centerX + 4.5, landmark.centerZ - 3.5],
      [landmark.centerX - 4.5, landmark.centerZ + 3.5]
    );
  }

  return {
    boatRoutes,
    pierSpots,
    harvestPlots,
    woodChopSpots,
    carpenterDropOff,
    forgeWorkSpot,
    forgeFaceYaw,
    bakeryDeliveryPoints,
    marketDeliveryPoints,
  };
}
