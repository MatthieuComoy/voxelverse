import * as THREE from 'three';
import {
  HERALDRY_PALETTES,
  SEA_LEVEL,
  VISTA_CELL_SIZE,
  VISTA_INNER_RADIUS,
  VISTA_OUTER_RADIUS,
  VOXEL_PALETTE,
} from '../constants';
import { BiomeId, VoxelId } from '../types';
import { hash2D } from './noise';
import { WorldGenerator } from './worldGen';

function srgbToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

/**
 * Coarse-voxel Distant Vista LOD Ring (96m -> 440m).
 * Renders towering distant snow-capped mountain chains, winding river valleys,
 * and forested ridges in a single lightweight draw call so climbing any hill
 * rewards you with sweeping Cube World panoramas.
 */
export class DistantVistaRing {
  public readonly group = new THREE.Group();
  private terrainMesh: THREE.Mesh | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private lastCenterX = Number.NaN;
  private lastCenterZ = Number.NaN;

  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;

  constructor(terrainMat: THREE.MeshStandardMaterial, waterMat: THREE.MeshStandardMaterial) {
    this.terrainMat = terrainMat;
    this.waterMat = waterMat;
  }

  public updateCenter(worldX: number, worldZ: number, worldGen: WorldGenerator, force = false): void {
    const snap = VISTA_CELL_SIZE * 4;
    const cx = Math.round(worldX / snap) * snap;
    const cz = Math.round(worldZ / snap) * snap;

    if (!force && cx === this.lastCenterX && cz === this.lastCenterZ) return;
    this.lastCenterX = cx;
    this.lastCenterZ = cz;

    this.rebuild(cx, cz, worldGen);
  }

  private rebuild(centerX: number, centerZ: number, worldGen: WorldGenerator): void {
    this.disposeMeshes();

    const step = VISTA_CELL_SIZE;
    const halfCells = Math.ceil(VISTA_OUTER_RADIUS / step);
    const gridW = halfCells * 2 + 1;

    const heights = new Int16Array(gridW * gridW);
    const colorsR = new Float32Array(gridW * gridW);
    const colorsG = new Float32Array(gridW * gridW);
    const colorsB = new Float32Array(gridW * gridW);
    const isWater = new Uint8Array(gridW * gridW);
    const isDeepSea = new Uint8Array(gridW * gridW);
    const active = new Uint8Array(gridW * gridW);

    const innerR2 = (VISTA_INNER_RADIUS - step) * (VISTA_INNER_RADIUS - step);
    const outerR2 = VISTA_OUTER_RADIUS * VISTA_OUTER_RADIUS;

    for (let gz = 0; gz < gridW; gz++) {
      const dz = (gz - halfCells) * step;
      const wz = centerZ + dz;
      for (let gx = 0; gx < gridW; gx++) {
        const dx = (gx - halfCells) * step;
        const wx = centerX + dx;
        const dist2 = dx * dx + dz * dz;
        const idx = gx + gz * gridW;

        if (dist2 < innerR2 || dist2 > outerR2) {
          active[idx] = 0;
          continue;
        }
        active[idx] = 1;

        const col = worldGen.sampleColumn(wx, wz);
        const h = col.height;
        heights[idx] = h;

        let vox = VoxelId.GRASS;
        const rDet = hash2D(wx, wz, worldGen.seed + 9);
        if (h <= SEA_LEVEL) {
          isWater[idx] = 1;
          isDeepSea[idx] = col.seaFactor > 0.35 ? 1 : 0;
          vox = VoxelId.SAND;
        } else if (col.biome === BiomeId.COASTAL_SHORE) {
          vox = h <= SEA_LEVEL + 2 ? VoxelId.SAND : rDet > 0.72 ? VoxelId.COASTAL_ROCK : VoxelId.MEADOW_GRASS;
        } else if (h >= 66 || col.biome === BiomeId.ALPINE_PEAKS) {
          vox = VoxelId.SNOW;
        } else if (col.biome === BiomeId.ROCKY_MOUNTAINS) {
          vox = h > 52 ? VoxelId.STONE : rDet > 0.35 ? VoxelId.ROCKY_SCREE : VoxelId.GRASS;
        } else if (col.biome === BiomeId.SUNBAKED_SAVANNA) {
          vox = rDet > 0.78 ? VoxelId.LEAVES_ACACIA : VoxelId.SAVANNA_GRASS;
        } else if (col.biome === BiomeId.BLOSSOM_GROVE) {
          vox = rDet > 0.42 ? VoxelId.LEAVES_SAKURA : VoxelId.MEADOW_GRASS;
        } else if (col.biome === BiomeId.AUTUMN_WOODS) {
          vox = rDet > 0.35 ? VoxelId.LEAVES_AUTUMN : VoxelId.MEADOW_GRASS;
        } else if (col.biome === BiomeId.PINE_TAIGA) {
          vox = rDet > 0.25 ? VoxelId.LEAVES_PINE : VoxelId.FOREST_MOSS;
        } else if (col.biome === BiomeId.DENSE_FOREST) {
          vox = rDet > 0.55 ? VoxelId.LEAVES_OAK : rDet > 0.28 ? VoxelId.LEAVES_BIRCH : VoxelId.FOREST_MOSS;
        } else if (col.biome === BiomeId.GRASSY_PLAINS) {
          vox = rDet > 0.92 ? VoxelId.LEAVES_OAK : VoxelId.MEADOW_GRASS;
        }

        const pal = VOXEL_PALETTE[vox];
        const j = (hash2D(wx, wz, worldGen.seed + 3) - 0.5) * pal[3] * 1.6;
        colorsR[idx] = srgbToLinear(pal[0] + j);
        colorsG[idx] = srgbToLinear(pal[1] + j);
        colorsB[idx] = srgbToLinear(pal[2] + j);
      }
    }

    const tPos: number[] = [];
    const tNorm: number[] = [];
    const tCol: number[] = [];
    const tIdx: number[] = [];

    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wCol: number[] = [];
    const wIdx: number[] = [];

    const waterPal = VOXEL_PALETTE[VoxelId.WATER].map((v, i) => (i < 3 ? srgbToLinear(v) : v));
    const deepSeaPal = [srgbToLinear(0.08), srgbToLinear(0.36), srgbToLinear(0.68)];
    const cliffPal = VOXEL_PALETTE[VoxelId.CLIFF_STONE].map((v, i) => (i < 3 ? srgbToLinear(v) : v));

    const pushQuad = (
      pos: number[],
      norm: number[],
      col: number[],
      indices: number[],
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      cx: number,
      cy: number,
      cz: number,
      dx: number,
      dy: number,
      dz: number,
      nx: number,
      ny: number,
      nz: number,
      r: number,
      g: number,
      b: number
    ) => {
      const base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      col.push(r, g, b, r, g, b, r, g, b, r, g, b);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    for (let gz = 0; gz < gridW; gz++) {
      const z0 = centerZ + (gz - halfCells) * step - step * 0.5;
      const z1 = z0 + step;
      for (let gx = 0; gx < gridW; gx++) {
        const idx = gx + gz * gridW;
        if (!active[idx]) continue;

        const x0 = centerX + (gx - halfCells) * step - step * 0.5;
        const x1 = x0 + step;
        const h = heights[idx];
        const r = colorsR[idx];
        const g = colorsG[idx];
        const b = colorsB[idx];

        // Top stepped voxel face
        pushQuad(
          tPos,
          tNorm,
          tCol,
          tIdx,
          x0, h, z1,
          x1, h, z1,
          x1, h, z0,
          x0, h, z0,
          0, 1, 0,
          r, g, b
        );

        // Stepped cliff skirt walls between adjacent cells
        const neighbors: Array<[number, number, number, number]> = [
          [gx + 1, gz, 1, 0],
          [gx - 1, gz, -1, 0],
          [gx, gz + 1, 0, 1],
          [gx, gz - 1, 0, -1],
        ];

        for (const [nx, nz, dirX, dirZ] of neighbors) {
          let nh = SEA_LEVEL - 8;
          if (nx >= 0 && nx < gridW && nz >= 0 && nz < gridW) {
            const nIdx = nx + nz * gridW;
            nh = active[nIdx] ? heights[nIdx] : SEA_LEVEL - 8;
          }
          if (h <= nh) continue;

          const drop = h - nh;
          const useCliff = drop >= 4 || h > 46;
          const sr = (useCliff ? cliffPal[0] : r) * 0.68;
          const sg = (useCliff ? cliffPal[1] : g) * 0.68;
          const sb = (useCliff ? cliffPal[2] : b) * 0.68;

          if (dirX === 1) {
            pushQuad(
              tPos, tNorm, tCol, tIdx,
              x1, nh, z1,
              x1, nh, z0,
              x1, h, z0,
              x1, h, z1,
              1, 0, 0,
              sr, sg, sb
            );
          } else if (dirX === -1) {
            pushQuad(
              tPos, tNorm, tCol, tIdx,
              x0, nh, z0,
              x0, nh, z1,
              x0, h, z1,
              x0, h, z0,
              -1, 0, 0,
              sr, sg, sb
            );
          } else if (dirZ === 1) {
            pushQuad(
              tPos, tNorm, tCol, tIdx,
              x0, nh, z1,
              x1, nh, z1,
              x1, h, z1,
              x0, h, z1,
              0, 0, 1,
              sr * 1.05, sg * 1.05, sb * 1.05
            );
          } else {
            pushQuad(
              tPos, tNorm, tCol, tIdx,
              x1, nh, z0,
              x0, nh, z0,
              x0, h, z0,
              x1, h, z0,
              0, 0, -1,
              sr * 0.94, sg * 0.94, sb * 0.94
            );
          }
        }

        if (isWater[idx]) {
          const wy = SEA_LEVEL + 0.84;
          const wp = isDeepSea[idx] ? deepSeaPal : waterPal;
          pushQuad(
            wPos, wNorm, wCol, wIdx,
            x0, wy, z1,
            x1, wy, z1,
            x1, wy, z0,
            x0, wy, z0,
            0, 1, 0,
            wp[0], wp[1], wp[2]
          );
        }
      }
    }

    // Distant Horizon Landmarks: French countryside church steeples peeking behind distant hills,
    // clustered warm terracotta village roofs, hilltop castle keeps & barns (zero extra draw calls!)
    const pushRgbBox = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      r: number,
      g: number,
      b: number
    ) => {
      pushQuad(tPos, tNorm, tCol, tIdx, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, r, g, b);
      pushQuad(tPos, tNorm, tCol, tIdx, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, r * 0.8, g * 0.8, b * 0.8);
      pushQuad(tPos, tNorm, tCol, tIdx, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, r * 0.72, g * 0.72, b * 0.72);
      pushQuad(tPos, tNorm, tCol, tIdx, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, r * 0.86, g * 0.86, b * 0.86);
      pushQuad(tPos, tNorm, tCol, tIdx, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, r * 0.64, g * 0.64, b * 0.64);
    };

    const pushBox = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      voxId: VoxelId
    ) => {
      const p = VOXEL_PALETTE[voxId];
      pushRgbBox(x0, y0, z0, x1, y1, z1, srgbToLinear(p[0]), srgbToLinear(p[1]), srgbToLinear(p[2]));
    };

    const distantLandmarks = worldGen.landmarks.getNearbyLandmarks(centerX, centerZ, 1);
    for (const lm of distantLandmarks) {
      const d = Math.hypot(lm.centerX - centerX, lm.centerZ - centerZ);
      if (d < VISTA_INNER_RADIUS - 12 || d > VISTA_OUTER_RADIUS - 10) continue;

      const kPal = HERALDRY_PALETTES[lm.kingdomPaletteIdx % HERALDRY_PALETTES.length];
      const bannerR = srgbToLinear(kPal.primaryRgb[0]);
      const bannerG = srgbToLinear(kPal.primaryRgb[1]);
      const bannerB = srgbToLinear(kPal.primaryRgb[2]);
      const kingdom =
        worldGen.kingdoms.getKingdomById(lm.kingdomId) ??
        worldGen.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
      const masonryVox = kingdom.theme.masonry;

      if (lm.kind === 'village' || lm.kind === 'city') {
        // Low clustered kingdom-styled roofs so the church steeple dominates the skyline!
        for (const b of lm.buildings) {
          if (b.role === 'market_stall' || b.role === 'fish_stall') continue;
          const hw = Math.max(2.5, b.width * 0.5);
          const hd = Math.max(2.5, b.depth * 0.5);
          const y0 = b.baseY;

          if (b.role === 'church') {
            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, y0 + 6, b.z + hd, b.masonryVoxel);
            pushBox(b.x - hw + 0.5, y0 + 6, b.z - hd + 0.5, b.x + hw - 0.5, y0 + 10.5, b.z + hd - 0.5, VoxelId.DARK_SLATE);
            // Iconic soaring bell tower & tapered dark-slate spire peeking over distant hills!
            const towerOff = 3;
            const tx = b.x + (b.facing === 2 ? towerOff : b.facing === 3 ? -towerOff : 0);
            const tz = b.z + (b.facing === 0 ? towerOff : b.facing === 1 ? -towerOff : 0);
            pushBox(tx - 2.6, y0 + 5, tz - 2.6, tx + 2.6, y0 + 17.5, tz + 2.6, b.masonryVoxel);
            pushBox(tx - 2.2, y0 + 17.5, tz - 2.2, tx + 2.2, y0 + 20.5, tz + 2.2, VoxelId.DARK_SLATE);
            pushBox(tx - 1.3, y0 + 20.5, tz - 1.3, tx + 1.3, y0 + 24.5, tz + 1.3, VoxelId.DARK_SLATE);
            pushBox(tx - 0.65, y0 + 24.5, tz - 0.65, tx + 0.65, y0 + 27.5, tz + 0.65, VoxelId.DARK_SLATE);
            pushBox(tx - 0.45, y0 + 27.5, tz - 0.45, tx + 0.45, y0 + 29.2, tz + 0.45, VoxelId.BANNER_GOLD);
          } else {
            const wallTop = y0 + b.wallHeight;
            const roofTop = wallTop + (b.role === 'village_hall' ? 4.5 : 3.2);
            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, wallTop, b.z + hd, b.wallVoxel);
            pushBox(b.x - hw - 0.3, wallTop, b.z - hd - 0.3, b.x + hw + 0.3, roofTop, b.z + hd + 0.3, b.roofVoxel);
          }
        }

        // Wooden coastal harbor piers extending out into sheltered bays
        for (const pier of lm.piers) {
          const endX = pier.startX + pier.dirX * pier.length;
          const endZ = pier.startZ + pier.dirZ * pier.length;
          const minX = Math.min(pier.startX, endX) - (pier.dirX === 0 ? pier.width * 0.5 : 0);
          const maxX = Math.max(pier.startX, endX) + (pier.dirX === 0 ? pier.width * 0.5 : 0);
          const minZ = Math.min(pier.startZ, endZ) - (pier.dirZ === 0 ? pier.width * 0.5 : 0);
          const maxZ = Math.max(pier.startZ, endZ) + (pier.dirZ === 0 ? pier.width * 0.5 : 0);
          pushBox(minX, pier.baseY - 0.8, minZ, maxX, pier.baseY + 0.8, maxZ, VoxelId.PIER_WOOD);
        }

        // City / Capital stone curtain wall & kingdom banners
        if (lm.kind === 'city') {
          const wr = lm.tier === 'capital' ? 32 : 29;
          const y0 = lm.baseY;
          pushBox(lm.centerX - wr, y0, lm.centerZ - wr, lm.centerX + wr, y0 + 5.5, lm.centerZ - wr + 2, masonryVox);
          pushBox(lm.centerX - wr, y0, lm.centerZ + wr - 2, lm.centerX + wr, y0 + 5.5, lm.centerZ + wr, masonryVox);
          pushBox(lm.centerX - wr, y0, lm.centerZ - wr, lm.centerX - wr + 2, y0 + 5.5, lm.centerZ + wr, masonryVox);
          pushBox(lm.centerX + wr - 2, y0, lm.centerZ - wr, lm.centerX + wr, y0 + 5.5, lm.centerZ + wr, masonryVox);
          pushRgbBox(
            lm.centerX - 1.2,
            y0 + 14,
            lm.centerZ - 1.2,
            lm.centerX + 1.2,
            y0 + 21,
            lm.centerZ + 1.2,
            bannerR,
            bannerG,
            bannerB
          );
        }
      } else if (lm.kind === 'castle') {
        const y0 = lm.baseY;
        const cx0 = lm.centerX;
        const cz0 = lm.centerZ;
        // Central stone keep + 4 corner fortress turrets + soaring Kingdom banner
        pushBox(cx0 - 6, y0, cz0 - 6, cx0 + 6, y0 + 12, cz0 + 6, masonryVox);
        pushRgbBox(cx0 - 1.2, y0 + 12, cz0 - 1.2, cx0 + 1.2, y0 + 19.5, cz0 + 1.2, bannerR, bannerG, bannerB);
        const corners: Array<[number, number]> = [[-15, -15], [15, -15], [-15, 15], [15, 15]];
        for (const [ox, oz] of corners) {
          pushBox(cx0 + ox - 2.5, y0, cz0 + oz - 2.5, cx0 + ox + 2.5, y0 + 12, cz0 + oz + 2.5, masonryVox);
          pushBox(cx0 + ox - 2.2, y0 + 12, cz0 + oz - 2.2, cx0 + ox + 2.2, y0 + 15.5, cz0 + oz + 2.2, kingdom.theme.primaryRoof);
        }
      } else if (lm.kind === 'farm' && lm.windmill) {
        const wm = lm.windmill;
        pushBox(wm.x - 2.2, wm.baseY, wm.z - 2.2, wm.x + 2.2, wm.baseY + wm.height, wm.z + 2.2, kingdom.theme.wallPlaster);
        pushBox(wm.x - 2, wm.baseY + wm.height, wm.z - 2, wm.x + 2, wm.baseY + wm.height + 2.5, wm.z + 2, kingdom.theme.primaryRoof);
      }
    }

    if (tPos.length > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
      geom.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
      geom.setIndex(tIdx);
      geom.computeBoundingSphere();

      this.terrainMesh = new THREE.Mesh(geom, this.terrainMat);
      this.terrainMesh.receiveShadow = false;
      this.terrainMesh.castShadow = false;
      this.terrainMesh.frustumCulled = false;
      this.group.add(this.terrainMesh);
    }

    if (wPos.length > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      geom.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
      geom.setIndex(wIdx);
      geom.computeBoundingSphere();

      this.waterMesh = new THREE.Mesh(geom, this.waterMat);
      this.waterMesh.frustumCulled = false;
      this.group.add(this.waterMesh);
    }
  }

  private disposeMeshes(): void {
    if (this.terrainMesh) {
      this.group.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      this.terrainMesh = null;
    }
    if (this.waterMesh) {
      this.group.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      this.waterMesh = null;
    }
  }

  public dispose(): void {
    this.disposeMeshes();
  }
}
