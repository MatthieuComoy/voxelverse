import * as THREE from 'three';
import {
  HERALDRY_PALETTES,
  isVoxelEmissive,
  isVoxelKingdomCloth,
  VOXEL_PALETTE,
} from '../constants';
import { VoxelId } from '../types';
import { srgbToLinear } from './colorUtils';
import { GrowableMeshBuffer } from './meshScratch';
import { hash3D } from './noise';

export type CustomPaletteEntry = [number, number, number, number, number]; // [r, g, b, jitter, isEmissive]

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

// Identical 6-face CCW winding & vertex AO tangents as terrain chunkMesher for 100% unified lighting!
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
    shade: 0.68,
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
    shade: 0.92,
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
    shade: 0.87,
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
    shade: 0.95,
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
    shade: 0.84,
  },
];

const AO_CURVE = [1.0, 0.91, 0.81, 0.70];

/**
 * Compact scale-agnostic integer voxel grid usable for:
 * - 0.5m (2x) detailed buildings & architecture
 * - 0.25m (4x) micro-voxel furniture & street props
 * - 0.125m (8x) articulated micro-voxel characters & creatures (Phase 3)
 */
export class VoxelVolume {
  public readonly sizeX: number;
  public readonly sizeY: number;
  public readonly sizeZ: number;
  public readonly voxelSize: number;
  public readonly originX: number;
  public readonly originY: number;
  public readonly originZ: number;
  public readonly voxels: Uint8Array;
  public readonly tints: Uint8Array;

  constructor(
    sizeX: number,
    sizeY: number,
    sizeZ: number,
    voxelSize: number,
    originX = 0,
    originY = 0,
    originZ = 0
  ) {
    this.sizeX = sizeX;
    this.sizeY = sizeY;
    this.sizeZ = sizeZ;
    this.voxelSize = voxelSize;
    this.originX = originX;
    this.originY = originY;
    this.originZ = originZ;
    const total = sizeX * sizeY * sizeZ;
    this.voxels = new Uint8Array(total);
    this.tints = new Uint8Array(total);
  }

  public inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < this.sizeX && y >= 0 && y < this.sizeY && z >= 0 && z < this.sizeZ;
  }

  public idx(x: number, y: number, z: number): number {
    return x + z * this.sizeX + y * this.sizeX * this.sizeZ;
  }

  public set(x: number, y: number, z: number, id: number, tint = 0): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return;
    const i = this.idx(ix, iy, iz);
    this.voxels[i] = id;
    this.tints[i] = tint;
  }

  public get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.voxels[this.idx(x, y, z)];
  }

  public getTint(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.tints[this.idx(x, y, z)];
  }

  public fillBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    id: number,
    tint = 0
  ): void {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min(this.sizeX - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(this.sizeY - 1, Math.max(y0, y1));
    const minZ = Math.max(0, Math.min(z0, z1));
    const maxZ = Math.min(this.sizeZ - 1, Math.max(z0, z1));

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        let rowIdx = this.idx(minX, y, z);
        for (let x = minX; x <= maxX; x++) {
          this.voxels[rowIdx] = id;
          this.tints[rowIdx] = tint;
          rowIdx++;
        }
      }
    }
  }

  /**
   * Fast O(1) solid collision check in continuous world coordinates.
   * Ignores AIR, decorative non-solid carpets, and flowers.
   */
  public isSolidAtWorld(wx: number, wy: number, wz: number): boolean {
    const inv = 1 / this.voxelSize;
    const lx = Math.floor((wx - this.originX) * inv);
    const ly = Math.floor((wy - this.originY) * inv);
    const lz = Math.floor((wz - this.originZ) * inv);
    if (!this.inBounds(lx, ly, lz)) return false;
    const id = this.voxels[this.idx(lx, ly, lz)];
    if (id === VoxelId.AIR || id === VoxelId.CARPET_RED || id === VoxelId.CARPET_BLUE) {
      return false;
    }
    return true;
  }

  /**
   * Returns the exact VoxelId at world coordinates (wx, wy, wz) within this volume, or VoxelId.AIR.
   */
  public getVoxelAtWorld(wx: number, wy: number, wz: number): number {
    const inv = 1 / this.voxelSize;
    const lx = Math.floor((wx - this.originX) * inv);
    const ly = Math.floor((wy - this.originY) * inv);
    const lz = Math.floor((wz - this.originZ) * inv);
    if (!this.inBounds(lx, ly, lz)) return VoxelId.AIR;
    return this.voxels[this.idx(lx, ly, lz)];
  }

  /**
   * Returns highest solid floor top Y in world coordinates at (wx, wz) within this volume, or null.
   */
  public getTopSolidYAtWorld(wx: number, wz: number, maxWorldY: number): number | null {
    const inv = 1 / this.voxelSize;
    const lx = Math.floor((wx - this.originX) * inv);
    const lz = Math.floor((wz - this.originZ) * inv);
    if (lx < 0 || lx >= this.sizeX || lz < 0 || lz >= this.sizeZ) return null;
    const maxLy = Math.min(this.sizeY - 1, Math.floor((maxWorldY - this.originY) * inv));
    for (let ly = maxLy; ly >= 0; ly--) {
      const id = this.voxels[this.idx(lx, ly, lz)];
      if (id !== VoxelId.AIR && id !== VoxelId.CARPET_RED && id !== VoxelId.CARPET_BLUE) {
        return this.originY + (ly + 1) * this.voxelSize;
      }
    }
    return null;
  }
}

export interface AppendVolumeOptions {
  /** World-space origin override (defaults to volume.originX/Y/Z) */
  worldX?: number;
  worldY?: number;
  worldZ?: number;
  /** Quarter-turn clockwise rotations around local center: 0, 1 (90°), 2 (180°), 3 (270°) */
  rot90?: 0 | 1 | 2 | 3;
  /** Optional override for Kingdom palette index (0..11) for cloth/quilt/banner voxels */
  kingdomPaletteIdx?: number;
  /** Optional custom palette map (for 0.25m furniture & future 0.125m characters) */
  customPalette?: Record<number, CustomPaletteEntry>;
  /** Seed for deterministic color micro-variation */
  seed?: number;
  /** Skip bottom (-Y) faces that rest flush on y=0 */
  cullBottomAtZero?: boolean;
}

/**
 * Merges multiple multi-resolution VoxelVolumes into two shared indexed BufferGeometries
 * (opaque + emissive) with hidden-face culling, smooth 4-corner AO, and unified PBR vertex colors.
 */
export class VoxelMeshAccumulator {
  private readonly opaque = new GrowableMeshBuffer(4096, 6144);
  private readonly emissive = new GrowableMeshBuffer(512, 768);

  public appendVolume(vol: VoxelVolume, opts: AppendVolumeOptions = {}): void {
    const sx = vol.sizeX;
    const sy = vol.sizeY;
    const sz = vol.sizeZ;
    const vs = vol.voxelSize;
    const rot = (opts.rot90 ?? 0) & 3;
    const seed = opts.seed ?? 101;
    const customPal = opts.customPalette;
    const defaultKingdomIdx = opts.kingdomPaletteIdx;
    const cullBottomAtZero = opts.cullBottomAtZero ?? false;

    const baseX = opts.worldX ?? vol.originX;
    const baseY = opts.worldY ?? vol.originY;
    const baseZ = opts.worldZ ?? vol.originZ;
    const hashBaseX = Math.round(baseX * 2);
    const hashBaseZ = Math.round(baseZ * 2);
    const voxArr = vol.voxels;
    const tintArr = vol.tints;
    const strideY = sx * sz;

    const isOpaqueLocal = (x: number, y: number, z: number): boolean => {
      if (x < 0 || x >= sx || y < 0 || y >= sy || z < 0 || z >= sz) return false;
      return voxArr[x + z * sx + y * strideY] !== 0;
    };

    for (let y = 0; y < sy; y++) {
      const yOff = y * strideY;
      for (let z = 0; z < sz; z++) {
        const zOff = yOff + z * sx;
        for (let x = 0; x < sx; x++) {
          const i = zOff + x;
          const id = voxArr[i];
          if (id === 0) continue;

          const tint = tintArr[i];

          let r = 0.7;
          let g = 0.7;
          let b = 0.7;
          let jitter = 0.03;
          let isEm = false;

          if (customPal && customPal[id]) {
            const entry = customPal[id];
            r = entry[0];
            g = entry[1];
            b = entry[2];
            jitter = entry[3];
            isEm = entry[4] > 0.5;
          } else {
            const entry = VOXEL_PALETTE[id as VoxelId];
            if (entry) {
              r = entry[0];
              g = entry[1];
              b = entry[2];
              jitter = entry[3];
              isEm = isVoxelEmissive(id);
            }
          }

          // Apply Kingdom heraldic colors to cloth, banners, awnings, quilts & carpets
          const palIdx = tint > 0 ? tint - 1 : defaultKingdomIdx;
          if (palIdx !== undefined && palIdx >= 0) {
            const kp = HERALDRY_PALETTES[palIdx % HERALDRY_PALETTES.length];
            if (
              id === VoxelId.BANNER_PRIMARY ||
              id === VoxelId.AWNING_STRIPE ||
              id === VoxelId.BED_QUILT ||
              id === VoxelId.CARPET_RED
            ) {
              r = kp.primaryRgb[0];
              g = kp.primaryRgb[1];
              b = kp.primaryRgb[2];
            } else if (id === VoxelId.BANNER_SECONDARY || id === VoxelId.CARPET_BLUE) {
              r = kp.secondaryRgb[0];
              g = kp.secondaryRgb[1];
              b = kp.secondaryRgb[2];
            } else if (isVoxelKingdomCloth(id)) {
              r = kp.primaryRgb[0];
              g = kp.primaryRgb[1];
              b = kp.primaryRgb[2];
            }
          }

          const j = (hash3D(x + hashBaseX, y, z + hashBaseZ, seed) - 0.5) * 2 * jitter;
          const sr = r + j < 0 ? 0 : r + j > 1 ? 1 : r + j;
          const sg = g + j < 0 ? 0 : g + j > 1 ? 1 : g + j;
          const sb = b + j < 0 ? 0 : b + j > 1 ? 1 : b + j;

          const stream = isEm ? this.emissive : this.opaque;

          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const dirX = face.dir[0];
            const dirY = face.dir[1];
            const dirZ = face.dir[2];

            if (cullBottomAtZero && y === 0 && dirY === -1) continue;
            if (isOpaqueLocal(x + dirX, y + dirY, z + dirZ)) continue;

            stream.ensureCapacity(4, 6);
            const baseVert = stream.vertCount;
            const pos = stream.pos;
            const norm = stream.norm;
            const col = stream.col;

            let rnx: number;
            let rnz: number;
            if (rot === 0) {
              rnx = dirX;
              rnz = dirZ;
            } else if (rot === 1) {
              rnx = -dirZ;
              rnz = dirX;
            } else if (rot === 2) {
              rnx = -dirX;
              rnz = -dirZ;
            } else {
              rnx = dirZ;
              rnz = -dirX;
            }

            let ao0 = 1.0;
            let ao1 = 1.0;
            let ao2 = 1.0;
            let ao3 = 1.0;

            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              const cx0 = x + corner[0];
              const cz0 = z + corner[2];
              let rx: number;
              let rz: number;
              if (rot === 0) {
                rx = cx0;
                rz = cz0;
              } else if (rot === 1) {
                rx = sz - cz0;
                rz = cx0;
              } else if (rot === 2) {
                rx = sx - cx0;
                rz = sz - cz0;
              } else {
                rx = cz0;
                rz = sx - cx0;
              }

              let ao = 1.0;
              if (!isEm) {
                const t1 = face.aoTangents[c][0];
                const t2 = face.aoTangents[c][1];
                const s1 = isOpaqueLocal(x + t1[0], y + t1[1], z + t1[2]) ? 1 : 0;
                const s2 = isOpaqueLocal(x + t2[0], y + t2[1], z + t2[2]) ? 1 : 0;
                const occ =
                  s1 && s2
                    ? 3
                    : s1 +
                      s2 +
                      (isOpaqueLocal(
                        x + t1[0] + t2[0] - dirX,
                        y + t1[1] + t2[1] - dirY,
                        z + t1[2] + t2[2] - dirZ
                      )
                        ? 1
                        : 0);
                ao = AO_CURVE[occ];
              }
              if (c === 0) ao0 = ao;
              else if (c === 1) ao1 = ao;
              else if (c === 2) ao2 = ao;
              else ao3 = ao;

              const lit = isEm ? 1.0 : face.shade * ao;
              const o = (baseVert + c) * 3;
              pos[o] = baseX + rx * vs;
              pos[o + 1] = baseY + (y + corner[1]) * vs;
              pos[o + 2] = baseZ + rz * vs;
              norm[o] = rnx;
              norm[o + 1] = dirY;
              norm[o + 2] = rnz;
              col[o] = srgbToLinear(sr * lit);
              col[o + 1] = srgbToLinear(sg * lit);
              col[o + 2] = srgbToLinear(sb * lit);
            }
            stream.vertCount = baseVert + 4;

            // Preserve outward CCW winding for rotated quads (rot90 is an even determinant rotation!)
            if (ao0 + ao2 > ao1 + ao3) {
              stream.pushQuadIndices(baseVert, baseVert + 1, baseVert + 2, baseVert + 3);
            } else {
              stream.pushQuadIndices(baseVert + 1, baseVert + 2, baseVert + 3, baseVert);
            }
          }
        }
      }
    }
  }

  public build(): {
    opaqueGeometry: THREE.BufferGeometry | null;
    emissiveGeometry: THREE.BufferGeometry | null;
  } {
    return {
      opaqueGeometry: this.opaque.toBufferGeometry(true),
      emissiveGeometry: this.emissive.toBufferGeometry(true),
    };
  }
}
