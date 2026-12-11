import * as THREE from 'three';
import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  HERALDRY_PALETTES,
  isVoxelEmissive,
  isVoxelFlower,
  isVoxelKingdomCloth,
  isVoxelLeaf,
  isVoxelOpaque,
  isVoxelWheat,
  isVoxelWood,
  SEA_LEVEL,
  VOXEL_PALETTE,
} from '../constants';
import { VoxelId } from '../types';
import { hash3D } from './noise';
import { decodeTreeTint } from './vegetation';
import { GeneratedChunkData, WorldGenerator } from './worldGen';

export interface ChunkMeshResult {
  opaqueGeometry: THREE.BufferGeometry | null;
  emissiveGeometry: THREE.BufferGeometry | null;
  waterGeometry: THREE.BufferGeometry | null;
}

interface FaceDef {
  dir: [number, number, number];
  corners: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  aoTangents: [
    [[number, number, number], [number, number, number]],
    [[number, number, number], [number, number, number]],
    [[number, number, number], [number, number, number]],
    [[number, number, number], [number, number, number]],
  ];
  shade: number;
}

// 6 cardinal voxel faces with CCW winding facing outward
const FACES: FaceDef[] = [
  // +Y (Top)
  {
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    aoTangents: [
      [[-1, 1, 0], [0, 1, 1]],
      [[1, 1, 0], [0, 1, 1]],
      [[1, 1, 0], [0, 1, -1]],
      [[-1, 1, 0], [0, 1, -1]],
    ],
    shade: 1.0,
  },
  // -Y (Bottom)
  {
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    aoTangents: [
      [[-1, -1, 0], [0, -1, -1]],
      [[1, -1, 0], [0, -1, -1]],
      [[1, -1, 0], [0, -1, 1]],
      [[-1, -1, 0], [0, -1, 1]],
    ],
    shade: 0.44,
  },
  // +X (East)
  {
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    aoTangents: [
      [[1, -1, 0], [1, 0, 1]],
      [[1, -1, 0], [1, 0, -1]],
      [[1, 1, 0], [1, 0, -1]],
      [[1, 1, 0], [1, 0, 1]],
    ],
    shade: 0.80,
  },
  // -X (West)
  {
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    aoTangents: [
      [[-1, -1, 0], [-1, 0, -1]],
      [[-1, -1, 0], [-1, 0, 1]],
      [[-1, 1, 0], [-1, 0, 1]],
      [[-1, 1, 0], [-1, 0, -1]],
    ],
    shade: 0.72,
  },
  // +Z (South)
  {
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    aoTangents: [
      [[-1, 0, 1], [0, -1, 1]],
      [[1, 0, 1], [0, -1, 1]],
      [[1, 0, 1], [0, 1, 1]],
      [[-1, 0, 1], [0, 1, 1]],
    ],
    shade: 0.86,
  },
  // -Z (North)
  {
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    aoTangents: [
      [[1, 0, -1], [0, -1, -1]],
      [[-1, 0, -1], [0, -1, -1]],
      [[-1, 0, -1], [0, 1, -1]],
      [[1, 0, -1], [0, 1, -1]],
    ],
    shade: 0.64,
  },
];

// Voxel Ambient Occlusion lookup table (0..3 occluders) - crisp sculpted voxel crevices
const AO_CURVE = [1.0, 0.75, 0.54, 0.36];

function srgbToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

interface MeshBuilder {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}

function createBuilder(): MeshBuilder {
  return { positions: [], normals: [], colors: [], indices: [] };
}

function finalizeGeometry(b: MeshBuilder): THREE.BufferGeometry | null {
  if (b.positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(b.colors, 3));
  geom.setIndex(b.indices);
  geom.computeBoundingSphere();
  return geom;
}

function pushMiniBox(
  b: MeshBuilder,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  r: number,
  g: number,
  bl: number
): void {
  for (let f = 0; f < 6; f++) {
    const face = FACES[f];
    const baseVertex = b.positions.length / 3;
    const shade = face.shade;
    for (let c = 0; c < 4; c++) {
      const corner = face.corners[c];
      b.positions.push(
        corner[0] ? x1 : x0,
        corner[1] ? y1 : y0,
        corner[2] ? z1 : z0
      );
      b.normals.push(face.dir[0], face.dir[1], face.dir[2]);
      b.colors.push(r * shade, g * shade, bl * shade);
    }
    b.indices.push(
      baseVertex,
      baseVertex + 1,
      baseVertex + 2,
      baseVertex,
      baseVertex + 2,
      baseVertex + 3
    );
  }
}

export function buildChunkMeshes(
  chunk: GeneratedChunkData,
  worldGen: WorldGenerator,
  getNeighborVoxel?: (wx: number, y: number, wz: number) => number | null
): ChunkMeshResult {
  const opaque = createBuilder();
  const emissive = createBuilder();
  const water = createBuilder();

  const { cx, cz, voxels, tints } = chunk;
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  const strideY = CHUNK_SIZE * CHUNK_SIZE;
  const seed = worldGen.seed;

  const borderHeightCache = new Map<number, number>();
  const getBorderHeight = (wx: number, wz: number): number => {
    const key = ((wx - baseX + 4) << 8) | (wz - baseZ + 4);
    let h = borderHeightCache.get(key);
    if (h === undefined) {
      h = worldGen.sampleColumn(wx, wz).height;
      borderHeightCache.set(key, h);
    }
    return h;
  };

  const sampleVoxel = (lx: number, y: number, lz: number): number => {
    if (y < 0) return VoxelId.STONE;
    if (y >= CHUNK_HEIGHT) return VoxelId.AIR;
    if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
      return voxels[lx + lz * CHUNK_SIZE + y * strideY];
    }
    const wx = baseX + lx;
    const wz = baseZ + lz;
    if (getNeighborVoxel) {
      const nv = getNeighborVoxel(wx, y, wz);
      if (nv !== null) return nv;
    }
    const bh = getBorderHeight(wx, wz);
    if (y <= bh) return VoxelId.STONE;
    if (y <= SEA_LEVEL) return VoxelId.WATER;
    return VoxelId.AIR;
  };

  for (let y = 1; y < CHUNK_HEIGHT - 1; y++) {
    const yOff = y * strideY;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const zOff = yOff + lz * CHUNK_SIZE;
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const voxIdx = zOff + lx;
        const id = voxels[voxIdx] as VoxelId;
        if (id === VoxelId.AIR) continue;

        const wx = baseX + lx;

        // 1. Individually varied 3D voxel wildflowers (1..3 stems, unique heights, blossom shapes & hue tints!)
        if (isVoxelFlower(id)) {
          const pal = VOXEL_PALETTE[id];
          const h1 = hash3D(wx, y, wz, seed + 17);
          const h2 = hash3D(wx, y, wz, seed + 53);
          const h3 = hash3D(wx, y, wz, seed + 97);
          const count = h1 > 0.62 ? 3 : h1 > 0.25 ? 2 : 1;
          const shapeKind = h2 > 0.66 ? 'daisy' : h2 > 0.33 ? 'tulip' : 'cluster';

          const stemR = srgbToLinear(0.22 + (h3 - 0.5) * 0.08);
          const stemG = srgbToLinear(0.56 + (h1 - 0.5) * 0.14);
          const stemB = srgbToLinear(0.19 + (h2 - 0.5) * 0.06);

          for (let i = 0; i < count; i++) {
            const p1 = hash3D(wx + i * 7, y, wz - i * 5, seed + 131);
            const p2 = hash3D(wx - i * 11, y, wz + i * 13, seed + 173);
            const p3 = hash3D(wx + i * 17, y, wz + i * 3, seed + 199);

            const cx0 = lx + 0.24 + p1 * 0.52;
            const cz0 = lz + 0.24 + p2 * 0.52;
            const stemH = 0.26 + p3 * 0.34;
            const stemW = 0.04 + p1 * 0.02;

            pushMiniBox(
              opaque,
              cx0 - stemW, y, cz0 - stemW,
              cx0 + stemW, y + stemH, cz0 + stemW,
              stemR, stemG, stemB
            );

            // Unique flower petal color shift per blossom
            const warm = (p1 - 0.5) * 0.14;
            const bright = (p2 - 0.5) * 0.14;
            const br = srgbToLinear(pal[0] + warm + bright);
            const bg = srgbToLinear(pal[1] + warm * 0.35 + bright);
            const bb = srgbToLinear(pal[2] - warm * 0.5 + bright);

            if (shapeKind === 'daisy') {
              const rad = 0.13 + p3 * 0.06;
              pushMiniBox(opaque, cx0 - rad, y + stemH - 0.02, cz0 - rad, cx0 + rad, y + stemH + 0.08, cz0 + rad, br, bg, bb);
              pushMiniBox(
                opaque,
                cx0 - 0.055, y + stemH + 0.06, cz0 - 0.055,
                cx0 + 0.055, y + stemH + 0.12, cz0 + 0.055,
                srgbToLinear(0.98), srgbToLinear(0.84), srgbToLinear(0.24)
              );
            } else if (shapeKind === 'tulip') {
              const rad = 0.095 + p3 * 0.04;
              const bh = 0.18 + p1 * 0.1;
              pushMiniBox(opaque, cx0 - rad, y + stemH - 0.02, cz0 - rad, cx0 + rad, y + stemH + bh, cz0 + rad, br, bg, bb);
            } else {
              const rad = 0.11 + p3 * 0.05;
              pushMiniBox(opaque, cx0 - rad, y + stemH - 0.02, cz0 - rad, cx0 + rad, y + stemH + 0.15, cz0 + rad, br, bg, bb);
              pushMiniBox(
                opaque,
                cx0 - rad * 0.65, y + stemH + 0.14, cz0 - rad * 0.65,
                cx0 + rad * 0.65, y + stemH + 0.24, cz0 + rad * 0.65,
                br * 1.12, bg * 1.12, bb * 1.12
              );
            }
          }
          continue;
        }

        // 2. Individually varied tall grass blades (3..5 blades, unique heights, widths & soil-adapted greens!)
        if (id === VoxelId.TALL_GRASS) {
          const below = sampleVoxel(lx, y - 1, lz) as VoxelId;
          const h1 = hash3D(wx, y, wz, seed + 223);
          const h2 = hash3D(wx, y, wz, seed + 257);
          const bladeCount = 3 + Math.floor(h1 * 2.6); // 3..5 blades

          // Blend slightly toward savanna golden grass or deep forest moss!
          let baseR0 = 0.36;
          let baseG0 = 0.72;
          let baseB0 = 0.24;
          if (below === VoxelId.SAVANNA_GRASS) {
            baseR0 = 0.78;
            baseG0 = 0.71;
            baseB0 = 0.29;
          } else if (below === VoxelId.FOREST_MOSS) {
            baseR0 = 0.24;
            baseG0 = 0.58;
            baseB0 = 0.22;
          }

          const warm = (h1 - 0.5) * 0.12;
          const bright = (h2 - 0.5) * 0.12;
          const r = srgbToLinear(baseR0 + warm + bright);
          const g = srgbToLinear(baseG0 + warm * 0.3 + bright);
          const bl = srgbToLinear(baseB0 - warm * 0.4 + bright);

          for (let i = 0; i < bladeCount; i++) {
            const p1 = hash3D(wx + i * 5, y, wz + i * 9, seed + 271);
            const p2 = hash3D(wx - i * 7, y, wz - i * 3, seed + 293);
            const p3 = hash3D(wx + i * 11, y, wz - i * 13, seed + 311);
            const bx = lx + 0.15 + p1 * 0.7;
            const bz = lz + 0.15 + p2 * 0.7;
            const bh = 0.30 + p3 * 0.54;
            const bw = 0.045 + p1 * 0.025;
            const shade = 0.92 + p2 * 0.16;
            pushMiniBox(
              opaque,
              bx - bw, y, bz - bw,
              bx + bw, y + bh, bz + bw,
              r * shade, g * shade, bl * shade
            );
          }
          continue;
        }

        // 3. Sculpted woodland fern rosette (4..6 radiating stepped fronds of varied length & jade tone!)
        if (id === VoxelId.FERN) {
          const pal = VOXEL_PALETTE[id];
          const h1 = hash3D(wx, y, wz, seed + 337);
          const h2 = hash3D(wx, y, wz, seed + 359);
          const warm = (h1 - 0.5) * 0.12;
          const bright = (h2 - 0.5) * 0.14;
          const r = srgbToLinear(pal[0] + warm + bright);
          const g = srgbToLinear(pal[1] + bright);
          const bl = srgbToLinear(pal[2] - warm * 0.5 + bright);

          const cx0 = lx + 0.5 + (h1 - 0.5) * 0.16;
          const cz0 = lz + 0.5 + (h2 - 0.5) * 0.16;
          const scale = 0.78 + h1 * 0.42;

          // Center crown stem
          pushMiniBox(
            opaque,
            cx0 - 0.09, y, cz0 - 0.09,
            cx0 + 0.09, y + 0.24 * scale, cz0 + 0.09,
            r * 0.85, g * 0.85, bl * 0.85
          );

          // 4..6 outward fanning fronds at varied heights & lengths
          const fronds = 4 + (h2 > 0.45 ? 2 : 0);
          for (let i = 0; i < fronds; i++) {
            const ang = (i / fronds) * Math.PI * 2 + h1 * 1.4;
            const fLen = (0.28 + hash3D(wx + i, y, wz - i, seed + 383) * 0.16) * scale;
            const fx = Math.cos(ang) * fLen;
            const fz = Math.sin(ang) * fLen;
            const midX = cx0 + fx * 0.55;
            const midZ = cz0 + fz * 0.55;
            const tipX = cx0 + fx;
            const tipZ = cz0 + fz;
            const fh = (0.24 + (i % 2) * 0.1) * scale;
            pushMiniBox(opaque, midX - 0.11, y + fh * 0.55, midZ - 0.11, midX + 0.11, y + fh + 0.07, midZ + 0.11, r, g, bl);
            pushMiniBox(opaque, tipX - 0.08, y + fh * 0.35, tipZ - 0.08, tipX + 0.08, y + fh * 0.75, tipZ + 0.08, r * 1.12, g * 1.12, bl * 1.12);
          }
          continue;
        }

        // 4. Organic multi-lobe low Shrub & Berry Bush (unique shape, size, foliage tint & berry colors!)
        if (id === VoxelId.SHRUB || id === VoxelId.BERRY_BUSH) {
          const pal = VOXEL_PALETTE[id];
          const below = sampleVoxel(lx, y - 1, lz) as VoxelId;
          const h1 = hash3D(wx, y, wz, seed + 401);
          const h2 = hash3D(wx, y, wz, seed + 431);
          const h3 = hash3D(wx, y, wz, seed + 461);

          let baseR0 = pal[0];
          let baseG0 = pal[1];
          let baseB0 = pal[2];
          if (below === VoxelId.SAVANNA_GRASS) {
            baseR0 = 0.54;
            baseG0 = 0.58;
            baseB0 = 0.24;
          } else if (below === VoxelId.ROCKY_SCREE || below === VoxelId.STONE) {
            baseR0 = 0.24;
            baseG0 = 0.45;
            baseB0 = 0.28;
          }

          const warm = (h1 - 0.5) * 0.15;
          const bright = (h2 - 0.5) * 0.15;
          const r = srgbToLinear(baseR0 + warm + bright);
          const g = srgbToLinear(baseG0 + warm * 0.25 + bright);
          const bl = srgbToLinear(baseB0 - warm * 0.4 + bright);

          const scale = 0.72 + h3 * 0.45;
          const mainW = 0.30 * scale;
          const mainH = 0.52 * scale;
          const cx0 = lx + 0.5 + (h1 - 0.5) * 0.14;
          const cz0 = lz + 0.5 + (h2 - 0.5) * 0.14;

          // Main foliage mound
          pushMiniBox(
            opaque,
            cx0 - mainW, y + 0.06, cz0 - mainW,
            cx0 + mainW, y + mainH, cz0 + mainW,
            r, g, bl
          );
          // 2..3 asymmetric side clumps for natural bush silhouette
          const lobes = h3 > 0.45 ? 3 : 2;
          for (let i = 0; i < lobes; i++) {
            const ang = h1 * Math.PI * 2 + (i * Math.PI * 2) / lobes;
            const ox = Math.cos(ang) * 0.19 * scale;
            const oz = Math.sin(ang) * 0.19 * scale;
            const lw = (0.19 + hash3D(wx + i, y, wz, seed + 479) * 0.09) * scale;
            const lh = (0.34 + hash3D(wx, y, wz + i, seed + 491) * 0.22) * scale;
            const tint = 0.92 + i * 0.07;
            pushMiniBox(
              opaque,
              cx0 + ox - lw, y, cz0 + oz - lw,
              cx0 + ox + lw, y + lh, cz0 + oz + lw,
              r * tint, g * tint, bl * tint
            );
          }

          // Vibrant red or blueberry dots on Berry Bushes!
          if (id === VoxelId.BERRY_BUSH) {
            const isBlueberry = h2 > 0.58;
            const br = srgbToLinear(isBlueberry ? 0.24 : 0.92);
            const bg = srgbToLinear(isBlueberry ? 0.36 : 0.18);
            const bb = srgbToLinear(isBlueberry ? 0.84 : 0.24);
            const berryOffsets: Array<[number, number, number]> = [
              [mainW * 0.85, mainH * 0.65, 0.08],
              [-mainW * 0.85, mainH * 0.55, -0.06],
              [0.05, mainH * 0.82, mainW * 0.85],
              [-0.08, mainH * 0.72, -mainW * 0.85],
            ];
            for (const [bx, by, bz] of berryOffsets) {
              pushMiniBox(
                opaque,
                cx0 + bx - 0.055, y + by - 0.055, cz0 + bz - 0.055,
                cx0 + bx + 0.055, y + by + 0.055, cz0 + bz + 0.055,
                br, bg, bb
              );
            }
          }
          continue;
        }

        // 5. Tall riverbank reeds & cattails (2..4 varied stalks + brown cattail spikes!)
        if (id === VoxelId.REED) {
          const pal = VOXEL_PALETTE[id];
          const h1 = hash3D(wx, y, wz, seed + 521);
          const h2 = hash3D(wx, y, wz, seed + 547);
          const stalks = 2 + Math.floor(h1 * 2.5);
          const r = srgbToLinear(pal[0] + (h1 - 0.5) * 0.1);
          const g = srgbToLinear(pal[1] + (h2 - 0.5) * 0.12);
          const bl = srgbToLinear(pal[2] + (h1 - 0.5) * 0.06);
          const catR = srgbToLinear(0.45);
          const catG = srgbToLinear(0.28);
          const catB = srgbToLinear(0.16);

          for (let i = 0; i < stalks; i++) {
            const p1 = hash3D(wx + i * 7, y, wz + i * 3, seed + 563);
            const p2 = hash3D(wx - i * 5, y, wz + i * 11, seed + 587);
            const p3 = hash3D(wx + i * 13, y, wz - i * 7, seed + 599);
            const sx = lx + 0.18 + p1 * 0.64;
            const sz = lz + 0.18 + p2 * 0.64;
            const sh = 0.82 + p3 * 0.72;
            pushMiniBox(opaque, sx - 0.045, y, sz - 0.045, sx + 0.045, y + sh, sz + 0.045, r, g, bl);
            if (p3 > 0.42) {
              pushMiniBox(
                opaque,
                sx - 0.075, y + sh - 0.28, sz - 0.075,
                sx + 0.075, y + sh - 0.05, sz + 0.075,
                catR, catG, catB
              );
            }
          }
          continue;
        }

        // 6. Cute woodland mushroom clusters (1..3 spotted red toadstools or honey porcini!)
        if (id === VoxelId.MUSHROOM) {
          const h1 = hash3D(wx, y, wz, seed + 617);
          const h2 = hash3D(wx, y, wz, seed + 641);
          const isRed = h1 > 0.42;
          const count = h2 > 0.6 ? 3 : h2 > 0.25 ? 2 : 1;

          const stemR = srgbToLinear(0.92);
          const stemG = srgbToLinear(0.88);
          const stemB = srgbToLinear(0.78);

          const capR = srgbToLinear((isRed ? 0.86 : 0.64) + (h1 - 0.5) * 0.12);
          const capG = srgbToLinear((isRed ? 0.24 : 0.45) + (h2 - 0.5) * 0.1);
          const capB = srgbToLinear((isRed ? 0.21 : 0.28) + (h1 - 0.5) * 0.08);

          for (let i = 0; i < count; i++) {
            const p1 = hash3D(wx + i * 9, y, wz - i * 5, seed + 659);
            const p2 = hash3D(wx - i * 3, y, wz + i * 11, seed + 677);
            const p3 = hash3D(wx + i * 13, y, wz + i * 7, seed + 691);
            const mx = lx + 0.24 + p1 * 0.52;
            const mz = lz + 0.24 + p2 * 0.52;
            const sh = 0.14 + p3 * 0.18;
            const capW = 0.10 + p1 * 0.09;
            const capH = 0.09 + p2 * 0.07;

            pushMiniBox(opaque, mx - 0.045, y, mz - 0.045, mx + 0.045, y + sh, mz + 0.045, stemR, stemG, stemB);
            pushMiniBox(opaque, mx - capW, y + sh, mz - capW, mx + capW, y + sh + capH, mz + capW, capR, capG, capB);
            if (isRed && capW > 0.13) {
              pushMiniBox(
                opaque,
                mx - 0.03, y + sh + capH, mz - 0.03,
                mx + 0.03, y + sh + capH + 0.025, mz + 0.03,
                stemR, stemG, stemB
              );
            }
          }
          continue;
        }

        // 7. Sculpted scree stones & mossy boulders (2..3 angular stones of varied size & granite shade!)
        if (id === VoxelId.ROCK_CLUSTER) {
          const pal = VOXEL_PALETTE[id];
          const below = sampleVoxel(lx, y - 1, lz) as VoxelId;
          const h1 = hash3D(wx, y, wz, seed + 719);
          const h2 = hash3D(wx, y, wz, seed + 739);
          const h3 = hash3D(wx, y, wz, seed + 761);
          const shadeShift = (h1 - 0.5) * 0.14;
          const r = srgbToLinear(pal[0] + shadeShift);
          const g = srgbToLinear(pal[1] + shadeShift);
          const bl = srgbToLinear(pal[2] + shadeShift + (h2 - 0.5) * 0.05);

          const scale = 0.65 + h3 * 0.55;
          const bx0 = lx + 0.46 + (h1 - 0.5) * 0.16;
          const bz0 = lz + 0.46 + (h2 - 0.5) * 0.16;
          const rw = 0.28 * scale;
          const rh = 0.34 * scale;

          pushMiniBox(opaque, bx0 - rw, y, bz0 - rw, bx0 + rw, y + rh, bz0 + rw, r, g, bl);
          // Secondary smaller resting pebble
          const sx = bx0 + (h1 > 0.5 ? rw * 0.85 : -rw * 0.85);
          const sz = bz0 + (h2 > 0.5 ? rw * 0.6 : -rw * 0.6);
          pushMiniBox(opaque, sx - 0.14, y, sz - 0.14, sx + 0.14, y + rh * 0.55, sz + 0.14, r * 0.9, g * 0.9, bl * 0.9);
          // Optional mossy cap on woodland/meadow boulders!
          if ((below === VoxelId.FOREST_MOSS || below === VoxelId.GRASS) && h3 > 0.45) {
            pushMiniBox(
              opaque,
              bx0 - rw * 0.82, y + rh, bz0 - rw * 0.82,
              bx0 + rw * 0.82, y + rh + 0.06, bz0 + rw * 0.82,
              srgbToLinear(0.26), srgbToLinear(0.58), srgbToLinear(0.24)
            );
          }
          continue;
        }

        // Lush multi-stalk golden wheat crops
        if (isVoxelWheat(id)) {
          const pal = VOXEL_PALETTE[id];
          const j = (hash3D(wx, y, wz, seed + 29) - 0.5) * pal[3] * 1.4;
          const r = srgbToLinear(pal[0] + j);
          const g = srgbToLinear(pal[1] + j);
          const bl = srgbToLinear(pal[2] + j);
          const stalkOffsets: Array<[number, number, number]> = [
            [0.24, 0.26, 0.78],
            [0.74, 0.28, 0.86],
            [0.28, 0.74, 0.82],
            [0.72, 0.72, 0.75],
            [0.5, 0.5, 0.92],
          ];
          for (const [sx, sz, sh] of stalkOffsets) {
            pushMiniBox(
              opaque,
              lx + sx - 0.08,
              y,
              lz + sz - 0.08,
              lx + sx + 0.08,
              y + sh,
              lz + sz + 0.08,
              r,
              g,
              bl
            );
          }
          continue;
        }

        // Low-profile woven floor carpets (walk-over interiors!)
        if (id === VoxelId.CARPET_RED || id === VoxelId.CARPET_BLUE) {
          const pal = VOXEL_PALETTE[id];
          pushMiniBox(
            opaque,
            lx,
            y,
            lz,
            lx + 1,
            y + 0.12,
            lz + 1,
            srgbToLinear(pal[0]),
            srgbToLinear(pal[1]),
            srgbToLinear(pal[2])
          );
          continue;
        }

        // Rustic timber fence post + horizontal rails
        if (id === VoxelId.FENCE_WOOD) {
          const pal = VOXEL_PALETTE[id];
          const r = srgbToLinear(pal[0]);
          const g = srgbToLinear(pal[1]);
          const bl = srgbToLinear(pal[2]);
          pushMiniBox(opaque, lx + 0.38, y, lz + 0.38, lx + 0.62, y + 0.95, lz + 0.62, r, g, bl);
          if (sampleVoxel(lx + 1, y, lz) === VoxelId.FENCE_WOOD) {
            pushMiniBox(opaque, lx + 0.55, y + 0.68, lz + 0.44, lx + 1.0, y + 0.82, lz + 0.56, r, g, bl);
            pushMiniBox(opaque, lx + 0.55, y + 0.32, lz + 0.44, lx + 1.0, y + 0.46, lz + 0.56, r, g, bl);
          }
          if (sampleVoxel(lx - 1, y, lz) === VoxelId.FENCE_WOOD) {
            pushMiniBox(opaque, lx, y + 0.68, lz + 0.44, lx + 0.45, y + 0.82, lz + 0.56, r, g, bl);
            pushMiniBox(opaque, lx, y + 0.32, lz + 0.44, lx + 0.45, y + 0.46, lz + 0.56, r, g, bl);
          }
          if (sampleVoxel(lx, y, lz + 1) === VoxelId.FENCE_WOOD) {
            pushMiniBox(opaque, lx + 0.44, y + 0.68, lz + 0.55, lx + 0.56, y + 0.82, lz + 1.0, r, g, bl);
            pushMiniBox(opaque, lx + 0.44, y + 0.32, lz + 0.55, lx + 0.56, y + 0.46, lz + 1.0, r, g, bl);
          }
          if (sampleVoxel(lx, y, lz - 1) === VoxelId.FENCE_WOOD) {
            pushMiniBox(opaque, lx + 0.44, y + 0.68, lz, lx + 0.56, y + 0.82, lz + 0.45, r, g, bl);
            pushMiniBox(opaque, lx + 0.44, y + 0.32, lz, lx + 0.56, y + 0.46, lz + 0.45, r, g, bl);
          }
          continue;
        }

        // Forged iron anvil (base + narrow waist + broad striking horn)
        if (id === VoxelId.ANVIL_IRON) {
          const pal = VOXEL_PALETTE[id];
          const r = srgbToLinear(pal[0]);
          const g = srgbToLinear(pal[1]);
          const bl = srgbToLinear(pal[2]);
          pushMiniBox(opaque, lx + 0.16, y, lz + 0.22, lx + 0.84, y + 0.26, lz + 0.78, r, g, bl);
          pushMiniBox(opaque, lx + 0.3, y + 0.26, lz + 0.32, lx + 0.7, y + 0.56, lz + 0.68, r, g, bl);
          pushMiniBox(opaque, lx + 0.08, y + 0.56, lz + 0.2, lx + 0.92, y + 0.88, lz + 0.8, r * 1.15, g * 1.15, bl * 1.15);
          continue;
        }

        // Oak furniture table (4 legs + polished tabletop)
        if (id === VoxelId.TABLE_WOOD) {
          const pal = VOXEL_PALETTE[id];
          const r = srgbToLinear(pal[0]);
          const g = srgbToLinear(pal[1]);
          const bl = srgbToLinear(pal[2]);
          pushMiniBox(opaque, lx + 0.04, y + 0.72, lz + 0.04, lx + 0.96, y + 0.9, lz + 0.96, r * 1.08, g * 1.08, bl * 1.08);
          pushMiniBox(opaque, lx + 0.1, y, lz + 0.1, lx + 0.24, y + 0.72, lz + 0.24, r * 0.85, g * 0.85, bl * 0.85);
          pushMiniBox(opaque, lx + 0.76, y, lz + 0.1, lx + 0.9, y + 0.72, lz + 0.24, r * 0.85, g * 0.85, bl * 0.85);
          pushMiniBox(opaque, lx + 0.1, y, lz + 0.76, lx + 0.24, y + 0.72, lz + 0.9, r * 0.85, g * 0.85, bl * 0.85);
          pushMiniBox(opaque, lx + 0.76, y, lz + 0.76, lx + 0.9, y + 0.72, lz + 0.9, r * 0.85, g * 0.85, bl * 0.85);
          continue;
        }

        // Bakery counter topped with warm golden bread loaves!
        if (id === VoxelId.BREAD_SHELF) {
          const woodPal = VOXEL_PALETTE[VoxelId.TABLE_WOOD];
          const breadPal = VOXEL_PALETTE[VoxelId.BREAD_SHELF];
          pushMiniBox(
            opaque,
            lx + 0.04, y, lz + 0.04, lx + 0.96, y + 0.78, lz + 0.96,
            srgbToLinear(woodPal[0]), srgbToLinear(woodPal[1]), srgbToLinear(woodPal[2])
          );
          pushMiniBox(
            opaque,
            lx + 0.14, y + 0.78, lz + 0.2, lx + 0.48, y + 0.98, lz + 0.56,
            srgbToLinear(breadPal[0]), srgbToLinear(breadPal[1]), srgbToLinear(breadPal[2])
          );
          pushMiniBox(
            opaque,
            lx + 0.54, y + 0.78, lz + 0.42, lx + 0.88, y + 0.96, lz + 0.82,
            srgbToLinear(breadPal[0] * 0.94), srgbToLinear(breadPal[1] * 0.92), srgbToLinear(breadPal[2] * 0.88)
          );
          continue;
        }

        // Fishmonger's counter crate topped with crushed ice & silvery voxel fish!
        if (id === VoxelId.FISH_CRATE) {
          const woodPal = VOXEL_PALETTE[VoxelId.TABLE_WOOD];
          pushMiniBox(
            opaque,
            lx + 0.04, y, lz + 0.04, lx + 0.96, y + 0.76, lz + 0.96,
            srgbToLinear(woodPal[0]), srgbToLinear(woodPal[1]), srgbToLinear(woodPal[2])
          );
          // Crushed pale ice bed
          pushMiniBox(
            opaque,
            lx + 0.1, y + 0.76, lz + 0.1, lx + 0.9, y + 0.85, lz + 0.9,
            srgbToLinear(0.84), srgbToLinear(0.93), srgbToLinear(0.98)
          );
          // 3 silvery-blue fresh fish resting on top
          pushMiniBox(
            opaque,
            lx + 0.16, y + 0.84, lz + 0.22, lx + 0.78, y + 0.96, lz + 0.38,
            srgbToLinear(0.46), srgbToLinear(0.68), srgbToLinear(0.82)
          );
          pushMiniBox(
            opaque,
            lx + 0.22, y + 0.84, lz + 0.48, lx + 0.84, y + 0.95, lz + 0.64,
            srgbToLinear(0.58), srgbToLinear(0.75), srgbToLinear(0.86)
          );
          pushMiniBox(
            opaque,
            lx + 0.18, y + 0.84, lz + 0.70, lx + 0.68, y + 0.94, lz + 0.84,
            srgbToLinear(0.38), srgbToLinear(0.58), srgbToLinear(0.74)
          );
          continue;
        }

        // Carpenter's stacked cut timber logs!
        if (id === VoxelId.LOG_STACK) {
          const barkPal = VOXEL_PALETTE[VoxelId.WOOD_OAK];
          const r = srgbToLinear(barkPal[0]);
          const g = srgbToLinear(barkPal[1]);
          const bl = srgbToLinear(barkPal[2]);
          const r2 = srgbToLinear(barkPal[0] * 1.18);
          const g2 = srgbToLinear(barkPal[1] * 1.18);
          const bl2 = srgbToLinear(barkPal[2] * 1.15);
          // Bottom row of 2 logs + top resting log
          pushMiniBox(opaque, lx + 0.04, y, lz + 0.08, lx + 0.96, y + 0.44, lz + 0.48, r, g, bl);
          pushMiniBox(opaque, lx + 0.04, y, lz + 0.52, lx + 0.96, y + 0.44, lz + 0.92, r2, g2, bl2);
          pushMiniBox(opaque, lx + 0.04, y + 0.44, lz + 0.28, lx + 0.96, y + 0.88, lz + 0.72, r, g, bl);
          continue;
        }

        // Translucent turquoise water surface
        if (id === VoxelId.WATER) {
          const above = sampleVoxel(lx, y + 1, lz);
          if (above === VoxelId.AIR) {
            const pal = VOXEL_PALETTE[VoxelId.WATER];
            const baseV = water.positions.length / 3;
            const waterY = y + 0.84;
            const j = (hash3D(wx, y, wz, seed) - 0.5) * pal[3];
            const r = srgbToLinear(pal[0] + j);
            const g = srgbToLinear(pal[1] + j);
            const bl = srgbToLinear(pal[2] + j);
            water.positions.push(
              lx, waterY, lz + 1,
              lx + 1, waterY, lz + 1,
              lx + 1, waterY, lz,
              lx, waterY, lz
            );
            water.normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
            water.colors.push(r, g, bl, r, g, bl, r, g, bl, r, g, bl);
            water.indices.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
          }
          continue;
        }

        const isEmissive = isVoxelEmissive(id);
        const builder = isEmissive ? emissive : opaque;
        const pal = VOXEL_PALETTE[id];

        // Subtle Cube World per-voxel variation + per-tree individual foliage/bark color personality!
        const jitter = (hash3D(wx, y, wz, seed + 13) - 0.5) * 2 * pal[3];
        let sR = pal[0] + jitter;
        let sG = pal[1] + jitter;
        let sB = pal[2] + jitter;

        const tintByte = tints[voxIdx];
        if (tintByte !== 0) {
          if (isVoxelKingdomCloth(id)) {
            const kPal = HERALDRY_PALETTES[(tintByte - 1) % HERALDRY_PALETTES.length];
            const rgb =
              id === VoxelId.BANNER_SECONDARY ? kPal.secondaryRgb : kPal.primaryRgb;
            sR = rgb[0] + jitter * 0.6;
            sG = rgb[1] + jitter * 0.6;
            sB = rgb[2] + jitter * 0.6;
          } else {
            const isLeaf = isVoxelLeaf(id);
            if (isLeaf || isVoxelWood(id)) {
              const [dr, dg, db] = decodeTreeTint(tintByte, isLeaf);
              sR += dr;
              sG += dg;
              sB += db;
              // Subtle sunlit canopy top lift when leaf has open sky above
              if (isLeaf && sampleVoxel(lx, y + 1, lz) === VoxelId.AIR) {
                sR += 0.035;
                sG += 0.04;
                sB += 0.015;
              }
            }
          }
        }

        // Authentic dark knot bands on silver birch trunks
        if (id === VoxelId.WOOD_BIRCH && hash3D(wx, y * 3, wz, seed + 823) > 0.68) {
          sR *= 0.62;
          sG *= 0.60;
          sB *= 0.58;
        }

        const baseR = srgbToLinear(sR);
        const baseG = srgbToLinear(sG);
        const baseB = srgbToLinear(sB);

        // Emit exposed faces with 4-corner baked voxel AO
        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = lx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = lz + face.dir[2];

          const neighbor = sampleVoxel(nx, ny, nz);
          if (isVoxelOpaque(neighbor)) continue;

          const baseV = builder.positions.length / 3;
          const aos = [1, 1, 1, 1];

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            builder.positions.push(lx + corner[0], y + corner[1], lz + corner[2]);
            builder.normals.push(face.dir[0], face.dir[1], face.dir[2]);

            let aoMult = 1.0;
            if (!isEmissive) {
              const t1 = face.aoTangents[c][0];
              const t2 = face.aoTangents[c][1];
              const s1 = isVoxelOpaque(sampleVoxel(lx + t1[0], y + t1[1], lz + t1[2])) ? 1 : 0;
              const s2 = isVoxelOpaque(sampleVoxel(lx + t2[0], y + t2[1], lz + t2[2])) ? 1 : 0;
              let occ = 0;
              if (s1 && s2) {
                occ = 3;
              } else {
                const cxOff = t1[0] + t2[0] - face.dir[0];
                const cyOff = t1[1] + t2[1] - face.dir[1];
                const czOff = t1[2] + t2[2] - face.dir[2];
                const cornerOcc = isVoxelOpaque(
                  sampleVoxel(lx + cxOff, y + cyOff, lz + czOff)
                )
                  ? 1
                  : 0;
                occ = s1 + s2 + cornerOcc;
              }
              aoMult = AO_CURVE[occ];
            }
            aos[c] = aoMult;

            const mult = (isEmissive ? 1.0 : face.shade) * aoMult;
            builder.colors.push(baseR * mult, baseG * mult, baseB * mult);
          }

          // Flip quad diagonal to prevent anisotropic AO shading artifacts
          if (aos[0] + aos[2] > aos[1] + aos[3]) {
            builder.indices.push(
              baseV,
              baseV + 1,
              baseV + 2,
              baseV,
              baseV + 2,
              baseV + 3
            );
          } else {
            builder.indices.push(
              baseV + 1,
              baseV + 2,
              baseV + 3,
              baseV + 1,
              baseV + 3,
              baseV
            );
          }
        }
      }
    }
  }

  return {
    opaqueGeometry: finalizeGeometry(opaque),
    emissiveGeometry: finalizeGeometry(emissive),
    waterGeometry: finalizeGeometry(water),
  };
}
