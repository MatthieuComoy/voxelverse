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
import { srgbToLinear } from './colorUtils';
import { GrowableMeshBuffer } from './meshScratch';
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
    shade: 0.66,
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
    shade: 0.90,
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
    shade: 0.85,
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
    shade: 0.94,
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
    shade: 0.81,
  },
];

// Voxel Ambient Occlusion lookup table (0..3 occluders) - soft natural global illumination bounce
const AO_CURVE = [1.0, 0.88, 0.76, 0.64];

// Module-scoped reusable scratch buffers (zero GC churn across hundreds of streamed chunks)
const scratchOpaque = new GrowableMeshBuffer(16384, 24576);
const scratchEmissive = new GrowableMeshBuffer(1024, 1536);
const scratchWater = new GrowableMeshBuffer(4096, 6144);

// Flat generation-stamped border column cache covering [-4..CHUNK_SIZE+3] (24x24 = 576 slots)
const BORDER_SPAN = CHUNK_SIZE + 8;
const BORDER_SLOTS = BORDER_SPAN * BORDER_SPAN;
const borderStamp = new Uint32Array(BORDER_SLOTS);
const borderHeight = new Int16Array(BORDER_SLOTS);
const borderWater = new Int16Array(BORDER_SLOTS);
const borderWfBot = new Int16Array(BORDER_SLOTS);
const borderWfTop = new Int16Array(BORDER_SLOTS);
const borderLandmarkBlend = new Float32Array(BORDER_SLOTS);
const borderAlpineLake = new Uint8Array(BORDER_SLOTS);
let currentBorderGen = 1;

const WHEAT_STALK_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [0.24, 0.26, 0.78],
  [0.74, 0.28, 0.86],
  [0.28, 0.74, 0.82],
  [0.72, 0.72, 0.75],
  [0.5, 0.5, 0.92],
];

function pushMiniBox(
  b: GrowableMeshBuffer,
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
  if (x0 > x1) {
    const t = x0;
    x0 = x1;
    x1 = t;
  }
  if (y0 > y1) {
    const t = y0;
    y0 = y1;
    y1 = t;
  }
  if (z0 > z1) {
    const t = z0;
    z0 = z1;
    z1 = t;
  }
  b.ensureCapacity(24, 36);
  const pos = b.pos;
  const norm = b.norm;
  const col = b.col;
  const idx = b.idx;
  let vc = b.vertCount;
  let ic = b.idxCount;

  for (let f = 0; f < 6; f++) {
    const face = FACES[f];
    const baseVertex = vc;
    const shade = face.shade;
    const cr = r * shade;
    const cg = g * shade;
    const cb = bl * shade;
    const nx = face.dir[0];
    const ny = face.dir[1];
    const nz = face.dir[2];

    for (let c = 0; c < 4; c++) {
      const corner = face.corners[c];
      const o = vc * 3;
      pos[o] = corner[0] ? x1 : x0;
      pos[o + 1] = corner[1] ? y1 : y0;
      pos[o + 2] = corner[2] ? z1 : z0;
      norm[o] = nx;
      norm[o + 1] = ny;
      norm[o + 2] = nz;
      col[o] = cr;
      col[o + 1] = cg;
      col[o + 2] = cb;
      vc++;
    }
    idx[ic] = baseVertex;
    idx[ic + 1] = baseVertex + 1;
    idx[ic + 2] = baseVertex + 2;
    idx[ic + 3] = baseVertex;
    idx[ic + 4] = baseVertex + 2;
    idx[ic + 5] = baseVertex + 3;
    ic += 6;
  }

  b.vertCount = vc;
  b.idxCount = ic;
}

export function buildChunkMeshes(
  chunk: GeneratedChunkData,
  worldGen: WorldGenerator,
  getNeighborVoxel?: (wx: number, y: number, wz: number) => number | null
): ChunkMeshResult {
  const opaque = scratchOpaque;
  const emissive = scratchEmissive;
  const water = scratchWater;
  opaque.reset();
  emissive.reset();
  water.reset();

  const { cx, cz, voxels, tints } = chunk;
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  const strideY = CHUNK_SIZE * CHUNK_SIZE;
  const seed = worldGen.seed;

  currentBorderGen = (currentBorderGen + 1) >>> 0;
  if (currentBorderGen === 0) {
    borderStamp.fill(0);
    currentBorderGen = 1;
  }
  const gen = currentBorderGen;

  const sampleBorderVoxel = (lx: number, y: number, lz: number): number => {
    const wx = baseX + lx;
    const wz = baseZ + lz;
    if (getNeighborVoxel) {
      const nv = getNeighborVoxel(wx, y, wz);
      if (nv !== null) return nv;
    }
    const bx = lx + 4;
    const bz = lz + 4;
    let h: number;
    let wl: number;
    let wfBot: number;
    let wfTop: number;
    let landmarkBlend: number;
    let isAlpineLakeBed: boolean;
    if (bx >= 0 && bx < BORDER_SPAN && bz >= 0 && bz < BORDER_SPAN) {
      const slot = bx + bz * BORDER_SPAN;
      if (borderStamp[slot] !== gen) {
        const c = worldGen.sampleColumn(wx, wz);
        borderStamp[slot] = gen;
        borderHeight[slot] = c.terrainHeight;
        borderWater[slot] = Math.max(SEA_LEVEL, c.waterLevel);
        borderWfBot[slot] = c.waterfallBottomY;
        borderWfTop[slot] = c.waterfallTopY;
        borderLandmarkBlend[slot] = c.landmarkBlend;
        borderAlpineLake[slot] = c.waterLevel > SEA_LEVEL && c.terrainHeight < c.waterLevel ? 1 : 0;
      }
      h = borderHeight[slot];
      wl = borderWater[slot];
      wfBot = borderWfBot[slot];
      wfTop = borderWfTop[slot];
      landmarkBlend = borderLandmarkBlend[slot];
      isAlpineLakeBed = borderAlpineLake[slot] === 1;
    } else {
      const c = worldGen.sampleColumn(wx, wz);
      h = c.terrainHeight;
      wl = Math.max(SEA_LEVEL, c.waterLevel);
      wfBot = c.waterfallBottomY;
      wfTop = c.waterfallTopY;
      landmarkBlend = c.landmarkBlend;
      isAlpineLakeBed = c.waterLevel > SEA_LEVEL && c.terrainHeight < c.waterLevel;
    }
    if (y <= h) {
      if (
        !(isAlpineLakeBed && y >= h - 5) &&
        !(wfTop > 0 && y >= h - 4) &&
        worldGen.isCaveCarved(wx, y, wz, h, landmarkBlend)
      ) {
        return VoxelId.AIR;
      }
      return VoxelId.STONE;
    }
    if (y <= wl) return VoxelId.WATER;
    if (wfTop > 0 && y >= wfBot && y <= wfTop) return VoxelId.WATER;
    return VoxelId.AIR;
  };

  const sampleVoxel = (lx: number, y: number, lz: number): number => {
    if (y < 0) return VoxelId.STONE;
    if (y >= CHUNK_HEIGHT) return VoxelId.AIR;
    if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
      return voxels[lx + lz * CHUNK_SIZE + y * strideY];
    }
    return sampleBorderVoxel(lx, y, lz);
  };

  const yLimit = Math.min(CHUNK_HEIGHT - 1, (chunk.maxY ?? CHUNK_HEIGHT - 2) + 2);
  for (let y = 1; y < yLimit; y++) {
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
          } else if (below === VoxelId.JUNGLE_GRASS) {
            baseR0 = 0.16;
            baseG0 = 0.64;
            baseB0 = 0.24;
          } else if (below === VoxelId.TUNDRA_MOSS) {
            baseR0 = 0.58;
            baseG0 = 0.67;
            baseB0 = 0.55;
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
          for (let s = 0; s < WHEAT_STALK_OFFSETS.length; s++) {
            const st = WHEAT_STALK_OFFSETS[s];
            const sx = st[0];
            const sz = st[1];
            const sh = st[2];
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

        // Auto-connecting iron minecart rails with dark oak cross-sleepers & slope risers!
        if (id === VoxelId.MINE_RAIL) {
          const woodR = srgbToLinear(0.35);
          const woodG = srgbToLinear(0.23);
          const woodB = srgbToLinear(0.14);
          const railR = srgbToLinear(0.66);
          const railG = srgbToLinear(0.70);
          const railB = srgbToLinear(0.76);

          const hasRailNear = (ox: number, oz: number): boolean => {
            const v0 = sampleVoxel(lx + ox, y, lz + oz);
            if (v0 === VoxelId.MINE_RAIL || v0 === VoxelId.MINE_CART) return true;
            const vUp = sampleVoxel(lx + ox, y + 1, lz + oz);
            if (vUp === VoxelId.MINE_RAIL || vUp === VoxelId.MINE_CART) return true;
            const vDn = sampleVoxel(lx + ox, y - 1, lz + oz);
            return vDn === VoxelId.MINE_RAIL || vDn === VoxelId.MINE_CART;
          };

          const cN = hasRailNear(0, -1);
          const cS = hasRailNear(0, 1);
          const cE = hasRailNear(1, 0);
          const cW = hasRailNear(-1, 0);

          const hasZ = cN || cS;
          const hasX = cE || cW;
          const drawZ = hasZ || !hasX;
          const drawX = hasX;

          if (drawZ) {
            // Wooden cross-sleepers perpendicular to Z
            for (let t = 0; t < 3; t++) {
              const tz = lz + 0.14 + t * 0.31;
              pushMiniBox(opaque, lx + 0.08, y, tz, lx + 0.92, y + 0.06, tz + 0.11, woodR, woodG, woodB);
            }
            // Twin iron rails running along Z
            const z0 = cN || !hasX ? lz : lz + 0.16;
            const z1 = cS || !hasX ? lz + 1.0 : lz + 0.84;
            pushMiniBox(opaque, lx + 0.18, y + 0.06, z0, lx + 0.28, y + 0.14, z1, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.72, y + 0.06, z0, lx + 0.82, y + 0.14, z1, railR, railG, railB);
          }
          if (drawX) {
            // Wooden cross-sleepers perpendicular to X
            for (let t = 0; t < 3; t++) {
              const tx = lx + 0.14 + t * 0.31;
              pushMiniBox(opaque, tx, y, lz + 0.08, tx + 0.11, y + 0.06, lz + 0.92, woodR, woodG, woodB);
            }
            // Twin iron rails running along X
            const x0 = cW || !hasZ ? lx : lx + 0.16;
            const x1 = cE || !hasZ ? lx + 1.0 : lx + 0.84;
            pushMiniBox(opaque, x0, y + 0.06, lz + 0.18, x1, y + 0.14, lz + 0.28, railR, railG, railB);
            pushMiniBox(opaque, x0, y + 0.06, lz + 0.72, x1, y + 0.14, lz + 0.82, railR, railG, railB);
          }

          // Stepped riser rail bars when stepping up 1 block to an adjacent upper rail
          const upN = sampleVoxel(lx, y + 1, lz - 1) === VoxelId.MINE_RAIL;
          const upS = sampleVoxel(lx, y + 1, lz + 1) === VoxelId.MINE_RAIL;
          const upE = sampleVoxel(lx + 1, y + 1, lz) === VoxelId.MINE_RAIL;
          const upW = sampleVoxel(lx - 1, y + 1, lz) === VoxelId.MINE_RAIL;
          if (upN) {
            pushMiniBox(opaque, lx + 0.18, y + 0.12, lz, lx + 0.28, y + 0.62, lz + 0.45, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.72, y + 0.12, lz, lx + 0.82, y + 0.62, lz + 0.45, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.18, y + 0.56, lz, lx + 0.28, y + 1.08, lz + 0.16, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.72, y + 0.56, lz, lx + 0.82, y + 1.08, lz + 0.16, railR, railG, railB);
          } else if (upS) {
            pushMiniBox(opaque, lx + 0.18, y + 0.12, lz + 0.55, lx + 0.28, y + 0.62, lz + 1.0, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.72, y + 0.12, lz + 0.55, lx + 0.82, y + 0.62, lz + 1.0, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.18, y + 0.56, lz + 0.84, lx + 0.28, y + 1.08, lz + 1.0, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.72, y + 0.56, lz + 0.84, lx + 0.82, y + 1.08, lz + 1.0, railR, railG, railB);
          } else if (upE) {
            pushMiniBox(opaque, lx + 0.55, y + 0.12, lz + 0.18, lx + 1.0, y + 0.62, lz + 0.28, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.55, y + 0.12, lz + 0.72, lx + 1.0, y + 0.62, lz + 0.82, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.84, y + 0.56, lz + 0.18, lx + 1.0, y + 1.08, lz + 0.28, railR, railG, railB);
            pushMiniBox(opaque, lx + 0.84, y + 0.56, lz + 0.72, lx + 1.0, y + 1.08, lz + 0.82, railR, railG, railB);
          } else if (upW) {
            pushMiniBox(opaque, lx, y + 0.12, lz + 0.18, lx + 0.45, y + 0.62, lz + 0.28, railR, railG, railB);
            pushMiniBox(opaque, lx, y + 0.12, lz + 0.72, lx + 0.45, y + 0.62, lz + 0.82, railR, railG, railB);
            pushMiniBox(opaque, lx, y + 0.56, lz + 0.18, lx + 0.16, y + 1.08, lz + 0.28, railR, railG, railB);
            pushMiniBox(opaque, lx, y + 0.56, lz + 0.72, lx + 0.16, y + 1.08, lz + 0.82, railR, railG, railB);
          }
          continue;
        }

        // Iron-banded wooden ore minecart resting on tracks & heaped with gold/iron/crystal ore!
        if (id === VoxelId.MINE_CART) {
          const ironR = srgbToLinear(0.24);
          const ironG = srgbToLinear(0.26);
          const ironB = srgbToLinear(0.30);
          const woodR = srgbToLinear(0.46);
          const woodG = srgbToLinear(0.31);
          const woodB = srgbToLinear(0.19);
          const stoneR = srgbToLinear(0.44);
          const stoneG = srgbToLinear(0.47);
          const stoneB = srgbToLinear(0.53);
          const goldR = srgbToLinear(0.96);
          const goldG = srgbToLinear(0.78);
          const goldB = srgbToLinear(0.22);

          // 4 iron wheels resting directly on rail height
          pushMiniBox(opaque, lx + 0.14, y, lz + 0.14, lx + 0.30, y + 0.22, lz + 0.32, ironR, ironG, ironB);
          pushMiniBox(opaque, lx + 0.70, y, lz + 0.14, lx + 0.86, y + 0.22, lz + 0.32, ironR, ironG, ironB);
          pushMiniBox(opaque, lx + 0.14, y, lz + 0.68, lx + 0.30, y + 0.22, lz + 0.86, ironR, ironG, ironB);
          pushMiniBox(opaque, lx + 0.70, y, lz + 0.68, lx + 0.86, y + 0.22, lz + 0.86, ironR, ironG, ironB);
          // Chassis + timber hopper body
          pushMiniBox(opaque, lx + 0.10, y + 0.18, lz + 0.08, lx + 0.90, y + 0.28, lz + 0.92, ironR * 1.1, ironG * 1.1, ironB * 1.1);
          pushMiniBox(opaque, lx + 0.08, y + 0.28, lz + 0.06, lx + 0.92, y + 0.76, lz + 0.94, woodR, woodG, woodB);
          // Forged iron rim band around the top of the hopper
          pushMiniBox(opaque, lx + 0.05, y + 0.70, lz + 0.04, lx + 0.95, y + 0.80, lz + 0.96, ironR * 1.25, ironG * 1.25, ironB * 1.25);
          // Heaped rock & gleaming gold ore chunks inside
          pushMiniBox(opaque, lx + 0.18, y + 0.78, lz + 0.16, lx + 0.82, y + 0.94, lz + 0.84, stoneR, stoneG, stoneB);
          pushMiniBox(opaque, lx + 0.28, y + 0.88, lz + 0.24, lx + 0.56, y + 1.04, lz + 0.52, goldR, goldG, goldB);
          pushMiniBox(opaque, lx + 0.50, y + 0.84, lz + 0.52, lx + 0.76, y + 1.00, lz + 0.76, goldR * 0.92, goldG * 0.92, goldB * 0.92);
          continue;
        }

        // Ambient wrought-iron & timber wall torch sconce (auto-attaches to adjacent wall/post, with glowing flame!)
        if (id === VoxelId.TORCH_SCONCE) {
          const ironR = srgbToLinear(0.20);
          const ironG = srgbToLinear(0.22);
          const ironB = srgbToLinear(0.26);
          const ironHiR = srgbToLinear(0.30);
          const ironHiG = srgbToLinear(0.32);
          const ironHiB = srgbToLinear(0.37);
          const woodR = srgbToLinear(0.38);
          const woodG = srgbToLinear(0.24);
          const woodB = srgbToLinear(0.14);

          const flameOutR = srgbToLinear(1.0);
          const flameOutG = srgbToLinear(0.46);
          const flameOutB = srgbToLinear(0.10);
          const flameMidR = srgbToLinear(1.0);
          const flameMidG = srgbToLinear(0.78);
          const flameMidB = srgbToLinear(0.24);
          const flameTipR = srgbToLinear(1.0);
          const flameTipG = srgbToLinear(0.95);
          const flameTipB = srgbToLinear(0.74);

          const wallW = isVoxelOpaque(sampleVoxel(lx - 1, y, lz));
          const wallE = isVoxelOpaque(sampleVoxel(lx + 1, y, lz));
          const wallN = isVoxelOpaque(sampleVoxel(lx, y, lz - 1));
          const wallS = isVoxelOpaque(sampleVoxel(lx, y, lz + 1));

          // 0: -X wall, 1: +X wall, 2: -Z wall, 3: +Z wall, -1: freestanding floor torch stand
          const mount = wallW ? 0 : wallE ? 1 : wallN ? 2 : wallS ? 3 : -1;

          if (mount >= 0) {
            const pushWallBox = (
              buf: GrowableMeshBuffer,
              u0: number,
              y0: number,
              v0: number,
              u1: number,
              y1: number,
              v1: number,
              r: number,
              g: number,
              bl: number
            ) => {
              if (mount === 0) {
                pushMiniBox(buf, lx + u0, y + y0, lz + v0, lx + u1, y + y1, lz + v1, r, g, bl);
              } else if (mount === 1) {
                pushMiniBox(buf, lx + 1 - u1, y + y0, lz + v0, lx + 1 - u0, y + y1, lz + v1, r, g, bl);
              } else if (mount === 2) {
                pushMiniBox(buf, lx + v0, y + y0, lz + u0, lx + v1, y + y1, lz + u1, r, g, bl);
              } else {
                pushMiniBox(buf, lx + v0, y + y0, lz + 1 - u1, lx + v1, y + y1, lz + 1 - u0, r, g, bl);
              }
            };

            // Forged iron wall backplate, rivets & support bracket
            pushWallBox(opaque, 0.0, 0.14, 0.37, 0.08, 0.60, 0.63, ironR, ironG, ironB);
            pushWallBox(opaque, 0.0, 0.56, 0.42, 0.10, 0.66, 0.58, ironHiR, ironHiG, ironHiB);
            pushWallBox(opaque, 0.06, 0.34, 0.43, 0.27, 0.43, 0.57, ironHiR, ironHiG, ironHiB);
            pushWallBox(opaque, 0.06, 0.21, 0.44, 0.19, 0.34, 0.56, ironR, ironG, ironB);
            // Angled wooden torch shaft + iron fire-cup collar
            pushWallBox(opaque, 0.14, 0.20, 0.43, 0.26, 0.46, 0.57, woodR, woodG, woodB);
            pushWallBox(opaque, 0.20, 0.44, 0.42, 0.34, 0.68, 0.58, woodR * 1.08, woodG * 1.08, woodB * 1.08);
            pushWallBox(opaque, 0.17, 0.62, 0.39, 0.37, 0.72, 0.61, ironHiR, ironHiG, ironHiB);
            // Layered luminous torch flame (emissive buffer!)
            pushWallBox(emissive, 0.19, 0.71, 0.41, 0.35, 0.90, 0.59, flameOutR, flameOutG, flameOutB);
            pushWallBox(emissive, 0.22, 0.75, 0.44, 0.32, 0.98, 0.56, flameMidR, flameMidG, flameMidB);
            pushWallBox(emissive, 0.24, 0.91, 0.46, 0.30, 1.05, 0.54, flameTipR, flameTipG, flameTipB);
          } else {
            // Freestanding wrought-iron floor torch brazier
            pushMiniBox(opaque, lx + 0.30, y, lz + 0.30, lx + 0.70, y + 0.12, lz + 0.70, ironR, ironG, ironB);
            pushMiniBox(opaque, lx + 0.43, y + 0.12, lz + 0.43, lx + 0.57, y + 0.64, lz + 0.57, woodR, woodG, woodB);
            pushMiniBox(opaque, lx + 0.37, y + 0.60, lz + 0.37, lx + 0.63, y + 0.72, lz + 0.63, ironHiR, ironHiG, ironHiB);
            pushMiniBox(emissive, lx + 0.40, y + 0.71, lz + 0.40, lx + 0.60, y + 0.91, lz + 0.60, flameOutR, flameOutG, flameOutB);
            pushMiniBox(emissive, lx + 0.43, y + 0.76, lz + 0.43, lx + 0.57, y + 0.99, lz + 0.57, flameMidR, flameMidG, flameMidB);
            pushMiniBox(emissive, lx + 0.46, y + 0.92, lz + 0.46, lx + 0.54, y + 1.06, lz + 0.54, flameTipR, flameTipG, flameTipB);
          }
          continue;
        }

        // Sculpted multi-shard bioluminescent voxel crystal clusters (floor, ceiling, wall & tall spires!)
        if (id === VoxelId.CRYSTAL || id === VoxelId.CRYSTAL_AMETHYST) {
          const pal = VOXEL_PALETTE[id];
          const h1 = hash3D(wx, y, wz, seed + 881);
          const h2 = hash3D(wx, y, wz, seed + 907);
          const h3 = hash3D(wx, y, wz, seed + 937);

          const shift = (h1 - 0.5) * pal[3] * 1.8;
          const baseR = srgbToLinear(Math.min(1, Math.max(0.05, pal[0] + shift)));
          const baseG = srgbToLinear(Math.min(1, Math.max(0.05, pal[1] + shift * 0.7)));
          const baseB = srgbToLinear(Math.min(1, Math.max(0.05, pal[2] - shift * 0.5)));

          // Deeper base hue + luminous crystalline tip highlight
          const deepR = baseR * 0.72;
          const deepG = baseG * 0.72;
          const deepB = baseB * 0.78;
          const tipR = Math.min(1.0, baseR * 0.68 + 0.34);
          const tipG = Math.min(1.0, baseG * 0.68 + 0.34);
          const tipB = Math.min(1.0, baseB * 0.68 + 0.36);

          const above = sampleVoxel(lx, y + 1, lz);
          const below = sampleVoxel(lx, y - 1, lz);
          const nW = sampleVoxel(lx - 1, y, lz);
          const nE = sampleVoxel(lx + 1, y, lz);
          const nN = sampleVoxel(lx, y, lz - 1);
          const nS = sampleVoxel(lx, y, lz + 1);

          const isCryst = (v: number) => v === VoxelId.CRYSTAL || v === VoxelId.CRYSTAL_AMETHYST;
          const cAbove = isCryst(above);
          const cBelow = isCryst(below);
          const hasHorizCrystal = isCryst(nW) || isCryst(nE) || isCryst(nN) || isCryst(nS);

          if ((cAbove || cBelow) && hasHorizCrystal) {
            // Monumental crystal monolith segment (e.g., mountain crystal alcove / aurora monolith)
            pushMiniBox(emissive, lx + 0.03, y, lz + 0.03, lx + 0.97, y + 1.0, lz + 0.97, baseR, baseG, baseB);
            continue;
          }

          if (cBelow && !cAbove) {
            // Upper tapering crystal apex crowning a 2-block tall spire
            const cx0 = lx + 0.5 + (h1 - 0.5) * 0.08;
            const cz0 = lz + 0.5 + (h2 - 0.5) * 0.08;
            const apexH = 0.76 + h3 * 0.22;
            pushMiniBox(emissive, cx0 - 0.22, y, cz0 - 0.22, cx0 + 0.22, y + apexH * 0.45, cz0 + 0.22, baseR, baseG, baseB);
            pushMiniBox(emissive, cx0 - 0.15, y + apexH * 0.42, cz0 - 0.15, cx0 + 0.15, y + apexH * 0.78, cz0 + 0.15, tipR * 0.94, tipG * 0.94, tipB * 0.94);
            pushMiniBox(emissive, cx0 - 0.08, y + apexH * 0.75, cz0 - 0.08, cx0 + 0.08, y + apexH, cz0 + 0.08, tipR, tipG, tipB);
            // Flanking crystalline spur near the seam
            const sx = cx0 + (h1 > 0.5 ? 0.19 : -0.19);
            const sz = cz0 + (h2 > 0.5 ? 0.16 : -0.16);
            pushMiniBox(emissive, sx - 0.09, y, sz - 0.09, sx + 0.09, y + 0.34 + h1 * 0.16, sz + 0.09, baseR * 1.08, baseG * 1.08, baseB * 1.08);
            continue;
          }

          const solidBelow = isVoxelOpaque(below);
          const solidAbove = isVoxelOpaque(above);
          const solidW = isVoxelOpaque(nW);
          const solidE = isVoxelOpaque(nE);
          const solidN = isVoxelOpaque(nN);
          const solidS = isVoxelOpaque(nS);

          // Skip completely buried crystals with zero exposed faces
          if (solidBelow && solidAbove && solidW && solidE && solidN && solidS) {
            continue;
          }

          if (!solidBelow && solidAbove) {
            // Hanging ceiling crystal stalactite cluster growing downward from cavern roof!
            const cx0 = lx + 0.5 + (h1 - 0.5) * 0.16;
            const cz0 = lz + 0.5 + (h2 - 0.5) * 0.16;
            const mainLen = 0.68 + h3 * 0.26;
            pushMiniBox(emissive, cx0 - 0.18, y + 1.0 - mainLen * 0.68, cz0 - 0.18, cx0 + 0.18, y + 1.0, cz0 + 0.18, baseR, baseG, baseB);
            pushMiniBox(emissive, cx0 - 0.10, y + 1.0 - mainLen, cz0 - 0.10, cx0 + 0.10, y + 1.0 - mainLen * 0.62, cz0 + 0.10, tipR, tipG, tipB);

            for (let s = 0; s < 3; s++) {
              const ang = h1 * Math.PI * 2 + (s * Math.PI * 2) / 3;
              const dist = 0.21 + hash3D(wx + s * 5, y, wz - s * 3, seed + 953) * 0.10;
              const slen = 0.36 + hash3D(wx - s * 7, y, wz + s * 5, seed + 971) * 0.28;
              const sx = cx0 + Math.cos(ang) * dist;
              const sz = cz0 + Math.sin(ang) * dist;
              const sw = 0.085 + (s === 0 ? 0.025 : 0);
              pushMiniBox(emissive, sx - sw, y + 1.0 - slen, sz - sw, sx + sw, y + 1.0, sz + sw, s === 0 ? tipR * 0.94 : baseR * 0.96, s === 0 ? tipG * 0.94 : baseG * 0.96, s === 0 ? tipB * 0.94 : baseB * 0.96);
            }
          } else if (!solidBelow && !solidAbove && (solidW || solidE || solidN || solidS)) {
            // Wall-protruding glowing crystal spur jutting horizontally from rock wall!
            const mount = solidW ? 0 : solidE ? 1 : solidN ? 2 : 3;
            const pushWallCryst = (
              u0: number,
              y0: number,
              v0: number,
              u1: number,
              y1: number,
              v1: number,
              r: number,
              g: number,
              bl: number
            ) => {
              if (mount === 0) {
                pushMiniBox(emissive, lx + u0, y + y0, lz + v0, lx + u1, y + y1, lz + v1, r, g, bl);
              } else if (mount === 1) {
                pushMiniBox(emissive, lx + 1 - u1, y + y0, lz + v0, lx + 1 - u0, y + y1, lz + v1, r, g, bl);
              } else if (mount === 2) {
                pushMiniBox(emissive, lx + v0, y + y0, lz + u0, lx + v1, y + y1, lz + u1, r, g, bl);
              } else {
                pushMiniBox(emissive, lx + v0, y + y0, lz + 1 - u1, lx + v1, y + y1, lz + 1 - u0, r, g, bl);
              }
            };
            const mainReach = 0.66 + h3 * 0.24;
            const cy = 0.46 + (h2 - 0.5) * 0.14;
            const cv = 0.50 + (h1 - 0.5) * 0.14;
            // Main protruding stepped crystal prism + luminous tip
            pushWallCryst(0.0, cy - 0.15, cv - 0.15, mainReach * 0.72, cy + 0.17, cv + 0.15, baseR, baseG, baseB);
            pushWallCryst(mainReach * 0.68, cy - 0.08, cv - 0.08, mainReach, cy + 0.12, cv + 0.08, tipR, tipG, tipB);
            // Upper & lower flanking angled side shards
            pushWallCryst(0.0, cy + 0.12, cv - 0.24, mainReach * 0.58, cy + 0.34, cv - 0.06, baseR * 1.06, baseG * 1.06, baseB * 1.06);
            pushWallCryst(0.0, cy - 0.30, cv + 0.06, mainReach * 0.52, cy - 0.08, cv + 0.24, deepR * 1.15, deepG * 1.15, deepB * 1.15);
          } else {
            // Floor-anchored multi-shard glowing crystal cluster (hero spire + 3 radiating side shards!)
            const cx0 = lx + 0.5 + (h1 - 0.5) * 0.14;
            const cz0 = lz + 0.5 + (h2 - 0.5) * 0.14;

            if (cAbove) {
              // Lower half of a tall 2-block crystal spire — joins cleanly at y + 1.0
              pushMiniBox(emissive, cx0 - 0.24, y, cz0 - 0.24, cx0 + 0.24, y + 1.0, cz0 + 0.24, baseR, baseG, baseB);
            } else {
              // Faceted tapering central spire + bright crystalline apex
              const mainH = 0.72 + h3 * 0.26;
              pushMiniBox(emissive, cx0 - 0.19, y, cz0 - 0.19, cx0 + 0.19, y + mainH * 0.68, cz0 + 0.19, baseR, baseG, baseB);
              pushMiniBox(emissive, cx0 - 0.11, y + mainH * 0.64, cz0 - 0.11, cx0 + 0.11, y + mainH, cz0 + 0.11, tipR, tipG, tipB);
            }

            // 3 asymmetrical radiating side crystal shards of varied height & luminance
            for (let s = 0; s < 3; s++) {
              const ang = h1 * Math.PI * 2 + (s * Math.PI * 2) / 3 + (s & 1) * 0.26;
              const pLen = hash3D(wx + s * 11, y, wz - s * 7, seed + 983);
              const dist = 0.22 + pLen * 0.12;
              const sh = 0.36 + pLen * 0.36;
              const sw = 0.10 + (s === 0 ? 0.025 : 0);
              const sx = cx0 + Math.cos(ang) * dist;
              const sz = cz0 + Math.sin(ang) * dist;
              const cr = s === 0 ? tipR * 0.92 : s === 1 ? baseR : deepR * 1.18;
              const cg = s === 0 ? tipG * 0.92 : s === 1 ? baseG : deepG * 1.18;
              const cb = s === 0 ? tipB * 0.92 : s === 1 ? baseB : deepB * 1.18;
              pushMiniBox(emissive, sx - sw, y, sz - sw, sx + sw, y + sh, sz + sw, cr, cg, cb);
            }
          }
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

        // Translucent sea/river water, luminous glacial turquoise alpine lakes & 3D cascading waterfalls!
        if (id === VoxelId.WATER) {
          const waterTint = tints[voxIdx];
          const isCascade = waterTint === 255;
          const isAlpineTarn = waterTint === 254;
          const above = sampleVoxel(lx, y + 1, lz);
          const hasWaterAbove = above === VoxelId.WATER;
          const topY = hasWaterAbove ? y + 1.0 : isCascade ? y + 0.94 : y + 0.84;

          const pal = VOXEL_PALETTE[VoxelId.WATER];
          const j = (hash3D(wx, y, wz, seed) - 0.5) * pal[3];
          let baseR = pal[0] + j;
          let baseG = pal[1] + j;
          let baseB = pal[2] + j;
          if (isAlpineTarn) {
            // Crystal glacial turquoise-emerald alpine tarn tint
            baseR = 0.16 + j;
            baseG = 0.78 + j;
            baseB = 0.86 + j;
          } else if (isCascade) {
            // Sparkling aerated whitewater & foaming plunge pool tint
            baseR = 0.64 + j * 0.8;
            baseG = 0.90 + j * 0.6;
            baseB = 0.99 + j * 0.4;
          }

          // Top surface (+Y)
          if (!hasWaterAbove && !isVoxelOpaque(above)) {
            water.ensureCapacity(4, 6);
            const baseV = water.vertCount;
            const r = srgbToLinear(baseR);
            const g = srgbToLinear(baseG);
            const bl = srgbToLinear(baseB);
            water.pushVertex(lx, topY, lz + 1, 0, 1, 0, r, g, bl);
            water.pushVertex(lx + 1, topY, lz + 1, 0, 1, 0, r, g, bl);
            water.pushVertex(lx + 1, topY, lz, 0, 1, 0, r, g, bl);
            water.pushVertex(lx, topY, lz, 0, 1, 0, r, g, bl);
            water.pushQuadIndices(baseV, baseV + 1, baseV + 2, baseV + 3);
          }

          // Exposed vertical side faces (+X, -X, +Z, -Z) for 3D cascading waterfalls & spillways
          for (let f = 2; f < 6; f++) {
            const face = FACES[f];
            const nb = sampleVoxel(lx + face.dir[0], y, lz + face.dir[2]);
            if (nb === VoxelId.WATER || isVoxelOpaque(nb)) continue;

            water.ensureCapacity(4, 6);
            const baseV = water.vertCount;
            const shade = face.shade;
            // Vertical falling water catches extra sunlight & whitewater aeration
            const sideR = srgbToLinear(Math.min(1, (isCascade ? 0.76 : baseR * 0.65 + 0.30) * shade));
            const sideG = srgbToLinear(Math.min(1, (isCascade ? 0.94 : baseG * 0.65 + 0.32) * shade));
            const sideB = srgbToLinear(Math.min(1, (isCascade ? 1.0 : baseB * 0.65 + 0.34) * shade));

            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              water.pushVertex(
                lx + corner[0],
                corner[1] === 1 ? topY : y,
                lz + corner[2],
                face.dir[0],
                face.dir[1],
                face.dir[2],
                sideR,
                sideG,
                sideB
              );
            }
            water.pushQuadIndices(baseV, baseV + 1, baseV + 2, baseV + 3);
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

        // Emit exposed faces with 4-corner baked voxel AO (zero per-face allocations)
        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const dirX = face.dir[0];
          const dirY = face.dir[1];
          const dirZ = face.dir[2];

          const neighbor = sampleVoxel(lx + dirX, y + dirY, lz + dirZ);
          if (isVoxelOpaque(neighbor)) continue;

          builder.ensureCapacity(4, 6);
          const baseV = builder.vertCount;
          const pos = builder.pos;
          const norm = builder.norm;
          const col = builder.col;
          const shadeBase = isEmissive ? 1.0 : face.shade;

          let ao0 = 1.0;
          let ao1 = 1.0;
          let ao2 = 1.0;
          let ao3 = 1.0;

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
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
                const cxOff = t1[0] + t2[0] - dirX;
                const cyOff = t1[1] + t2[1] - dirY;
                const czOff = t1[2] + t2[2] - dirZ;
                const cornerOcc = isVoxelOpaque(
                  sampleVoxel(lx + cxOff, y + cyOff, lz + czOff)
                )
                  ? 1
                  : 0;
                occ = s1 + s2 + cornerOcc;
              }
              aoMult = AO_CURVE[occ];
            }
            if (c === 0) ao0 = aoMult;
            else if (c === 1) ao1 = aoMult;
            else if (c === 2) ao2 = aoMult;
            else ao3 = aoMult;

            const o = (baseV + c) * 3;
            pos[o] = lx + corner[0];
            pos[o + 1] = y + corner[1];
            pos[o + 2] = lz + corner[2];
            norm[o] = dirX;
            norm[o + 1] = dirY;
            norm[o + 2] = dirZ;
            const mult = shadeBase * aoMult;
            col[o] = baseR * mult;
            col[o + 1] = baseG * mult;
            col[o + 2] = baseB * mult;
          }
          builder.vertCount = baseV + 4;

          // Flip quad diagonal to prevent anisotropic AO shading artifacts
          if (ao0 + ao2 > ao1 + ao3) {
            builder.pushQuadIndices(baseV, baseV + 1, baseV + 2, baseV + 3);
          } else {
            builder.pushQuadIndices(baseV + 1, baseV + 2, baseV + 3, baseV);
          }
        }
      }
    }
  }

  return {
    opaqueGeometry: opaque.toBufferGeometry(false),
    emissiveGeometry: emissive.toBufferGeometry(false),
    waterGeometry: water.toBufferGeometry(false),
  };
}
