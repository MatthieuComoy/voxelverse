import * as THREE from 'three';
import {
  HERALDRY_PALETTES,
  isVoxelEmissive,
  isVoxelKingdomCloth,
  VOXEL_PALETTE,
} from '../constants';
import { VoxelId } from '../types';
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
    shade: 0.86,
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
    shade: 0.78,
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
    shade: 0.92,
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
    shade: 0.72,
  },
];

const AO_CURVE = [1.0, 0.85, 0.70, 0.56];

function srgbToLinear(c: number): number {
  const clamped = c < 0 ? 0 : c > 1 ? 1 : c;
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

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

interface MeshStream {
  pos: number[];
  norm: number[];
  col: number[];
  idx: number[];
}

function createStream(): MeshStream {
  return { pos: [], norm: [], col: [], idx: [] };
}

function streamToGeometry(s: MeshStream): THREE.BufferGeometry | null {
  if (s.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(s.norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
  geo.setIndex(s.idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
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
  private readonly opaque = createStream();
  private readonly emissive = createStream();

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

    // Rotation around local grid bounds so rotated prefabs remain centered around their footprint
    const rotSizeX = rot === 1 || rot === 3 ? sz : sx;
    const rotSizeZ = rot === 1 || rot === 3 ? sx : sz;

    const mapCoord = (x: number, z: number): [number, number] => {
      if (rot === 0) return [x, z];
      if (rot === 1) return [sz - 1 - z, x];
      if (rot === 2) return [sx - 1 - x, sz - 1 - z];
      return [z, sx - 1 - x];
    };

    const mapCorner = (cx: number, cz: number): [number, number] => {
      if (rot === 0) return [cx, cz];
      if (rot === 1) return [sz - cz, cx];
      if (rot === 2) return [sx - cx, sz - cz];
      return [cz, sx - cx];
    };

    const mapNormal = (nx: number, nz: number): [number, number] => {
      if (rot === 0) return [nx, nz];
      if (rot === 1) return [-nz, nx];
      if (rot === 2) return [-nx, -nz];
      return [nz, -nx];
    };

    const isOpaqueLocal = (x: number, y: number, z: number): boolean => {
      if (!vol.inBounds(x, y, z)) return false;
      return vol.voxels[vol.idx(x, y, z)] !== 0;
    };

    const resolveColor = (
      id: number,
      tint: number,
      x: number,
      y: number,
      z: number
    ): [number, number, number, boolean] => {
      let r = 0.7;
      let g = 0.7;
      let b = 0.7;
      let jitter = 0.03;
      let emissive = false;

      if (customPal && customPal[id]) {
        const entry = customPal[id];
        r = entry[0];
        g = entry[1];
        b = entry[2];
        jitter = entry[3];
        emissive = entry[4] > 0.5;
      } else {
        const entry = VOXEL_PALETTE[id as VoxelId];
        if (entry) {
          r = entry[0];
          g = entry[1];
          b = entry[2];
          jitter = entry[3];
          emissive = isVoxelEmissive(id);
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

      const j = (hash3D(x + Math.round(baseX * 2), y, z + Math.round(baseZ * 2), seed) - 0.5) * 2 * jitter;
      return [
        Math.min(1, Math.max(0, r + j)),
        Math.min(1, Math.max(0, g + j)),
        Math.min(1, Math.max(0, b + j)),
        emissive,
      ];
    };

    // Offset so rotated volumes stay aligned at their local origin
    const offX = baseX - (rotSizeX - sx) * 0.5 * vs * 0;
    const offZ = baseZ - (rotSizeZ - sz) * 0.5 * vs * 0;

    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        for (let x = 0; x < sx; x++) {
          const i = vol.idx(x, y, z);
          const id = vol.voxels[i];
          if (id === 0) continue;

          const tint = vol.tints[i];
          const [sr, sg, sb, isEm] = resolveColor(id, tint, x, y, z);
          const stream = isEm ? this.emissive : this.opaque;

          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const nx = x + face.dir[0];
            const ny = y + face.dir[1];
            const nz = z + face.dir[2];

            if (cullBottomAtZero && y === 0 && face.dir[1] === -1) continue;
            if (isOpaqueLocal(nx, ny, nz)) continue;

            const baseVert = stream.pos.length / 3;
            const [rnx, rnz] = mapNormal(face.dir[0], face.dir[2]);
            const rny = face.dir[1];

            const aoVals: [number, number, number, number] = [1, 1, 1, 1];
            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              const [rx, rz] = mapCorner(x + corner[0], z + corner[2]);
              const wy = baseY + (y + corner[1]) * vs;
              stream.pos.push(offX + rx * vs, wy, offZ + rz * vs);
              stream.norm.push(rnx, rny, rnz);

              let ao = 1.0;
              if (!isEm) {
                const [t1, t2] = face.aoTangents[c];
                const s1 = isOpaqueLocal(x + t1[0], y + t1[1], z + t1[2]) ? 1 : 0;
                const s2 = isOpaqueLocal(x + t2[0], y + t2[1], z + t2[2]) ? 1 : 0;
                const cDiag =
                  s1 && s2
                    ? 1
                    : isOpaqueLocal(
                          x + t1[0] + t2[0] - face.dir[0],
                          y + t1[1] + t2[1] - face.dir[1],
                          z + t1[2] + t2[2] - face.dir[2]
                        )
                      ? 1
                      : 0;
                const occ = s1 && s2 ? 3 : s1 + s2 + cDiag;
                ao = AO_CURVE[occ];
              }
              aoVals[c] = ao;

              const lit = isEm ? 1.0 : face.shade * ao;
              stream.col.push(
                srgbToLinear(sr * lit),
                srgbToLinear(sg * lit),
                srgbToLinear(sb * lit)
              );
            }

            // Preserve outward CCW winding for rotated quads (rot90 is an even determinant rotation!)
            if (aoVals[0] + aoVals[2] > aoVals[1] + aoVals[3]) {
              stream.idx.push(
                baseVert,
                baseVert + 1,
                baseVert + 2,
                baseVert,
                baseVert + 2,
                baseVert + 3
              );
            } else {
              stream.idx.push(
                baseVert + 1,
                baseVert + 2,
                baseVert + 3,
                baseVert + 1,
                baseVert + 3,
                baseVert
              );
            }
          }
        }
      }
    }

    // Keep helper referenced cleanly without lint warnings
    void mapCoord;
  }

  public build(): {
    opaqueGeometry: THREE.BufferGeometry | null;
    emissiveGeometry: THREE.BufferGeometry | null;
  } {
    return {
      opaqueGeometry: streamToGeometry(this.opaque),
      emissiveGeometry: streamToGeometry(this.emissive),
    };
  }
}
