import * as THREE from 'three';
import {
  HERALDRY_PALETTES,
  SEA_LEVEL,
  VISTA_CELL_SIZE,
  VISTA_FAR_CELL_SIZE,
  VISTA_FAR_TILE_SIZE,
  VISTA_INNER_RADIUS,
  VISTA_MID_OUTER_RADIUS,
  VISTA_MID_TILE_SIZE,
  VISTA_OUTER_RADIUS,
  VOXEL_PALETTE,
} from '../constants';
import { BiomeId, LandmarkDescriptor, VoxelId } from '../types';
import { BIOME_POI_BY_ID } from './biomePoiCatalog';
import { getVoxelLinearB, getVoxelLinearG, getVoxelLinearR, srgbToLinear } from './colorUtils';
import { GrowableMeshBuffer } from './meshScratch';
import { hash2D } from './noise';
import { WorldGenerator } from './worldGen';

// Compact biome index table for fast typed-array LOD tree placement
const BIOME_TO_CODE: Record<BiomeId, number> = {
  [BiomeId.OPEN_SEA]: 0,
  [BiomeId.COASTAL_SHORE]: 1,
  [BiomeId.GRASSY_PLAINS]: 2,
  [BiomeId.DENSE_FOREST]: 3,
  [BiomeId.PINE_TAIGA]: 4,
  [BiomeId.AUTUMN_WOODS]: 5,
  [BiomeId.BLOSSOM_GROVE]: 6,
  [BiomeId.SUNBAKED_SAVANNA]: 7,
  [BiomeId.GOLDEN_DESERT]: 8,
  [BiomeId.TROPICAL_JUNGLE]: 9,
  [BiomeId.FROZEN_TUNDRA]: 10,
  [BiomeId.RIVER_VALLEY]: 11,
  [BiomeId.ROCKY_MOUNTAINS]: 12,
  [BiomeId.ALPINE_PEAKS]: 13,
  [BiomeId.CAVERN_DEPTHS]: 14,
};

type VistaTier = 1 | 2;

interface VistaTileEntry {
  key: string;
  tier: VistaTier;
  tx: number;
  tz: number;
  centerX: number;
  centerZ: number;
  halfSize: number;
  clipped: boolean;
  clipSnapX: number;
  clipSnapZ: number;
  terrainMesh: THREE.Mesh | null;
  waterMesh: THREE.Mesh | null;
}

interface PendingTileJob {
  key: string;
  tier: VistaTier;
  tx: number;
  tz: number;
  centerX: number;
  centerZ: number;
  clipped: boolean;
  clipSnapX: number;
  clipSnapZ: number;
}

interface CachedLandmarkLod {
  id: string;
  mesh: THREE.Mesh;
  centerX: number;
  centerZ: number;
}

// Module-scoped scratch buffers shared across tile & landmark LOD builds (zero GC churn)
const scratchTerrain = new GrowableMeshBuffer(8192, 12288);
const scratchWater = new GrowableMeshBuffer(1024, 1536);
const scratchLandmark = new GrowableMeshBuffer(2048, 3072);

// Pre-allocated 18x18 (interior 16x16 + 1-cell watertight neighbor halo) tile sample buffers
const TILE_CELLS = 16;
const HALO_W = TILE_CELLS + 2; // 18
const HALO_TOTAL = HALO_W * HALO_W; // 324
const cellHeights = new Float32Array(HALO_TOTAL);
const cellWaterLevels = new Float32Array(HALO_TOTAL);
const cellR = new Float32Array(HALO_TOTAL);
const cellG = new Float32Array(HALO_TOTAL);
const cellB = new Float32Array(HALO_TOTAL);
const cellIsWater = new Uint8Array(HALO_TOTAL);
const cellIsDeepSea = new Uint8Array(HALO_TOTAL);
const cellIsAlpineWater = new Uint8Array(HALO_TOTAL);
const cellIsWaterfall = new Uint8Array(HALO_TOTAL);
const cellActive = new Uint8Array(HALO_TOTAL);
const cellBiomeCode = new Uint8Array(HALO_TOTAL);
const cellVegEligible = new Uint8Array(HALO_TOTAL);

// Precomputed linear water & cliff tints
const WATER_LIN: readonly [number, number, number] = [
  srgbToLinear(VOXEL_PALETTE[VoxelId.WATER][0]),
  srgbToLinear(VOXEL_PALETTE[VoxelId.WATER][1]),
  srgbToLinear(VOXEL_PALETTE[VoxelId.WATER][2]),
];
const ALPINE_LAKE_LIN: readonly [number, number, number] = [
  srgbToLinear(0.16),
  srgbToLinear(0.78),
  srgbToLinear(0.86),
];
const WATERFALL_LIN: readonly [number, number, number] = [
  srgbToLinear(0.74),
  srgbToLinear(0.94),
  srgbToLinear(1.0),
];
const DEEP_SEA_LIN: readonly [number, number, number] = [
  srgbToLinear(0.08),
  srgbToLinear(0.36),
  srgbToLinear(0.68),
];
const CLIFF_LIN: readonly [number, number, number] = [
  srgbToLinear(VOXEL_PALETTE[VoxelId.CLIFF_STONE][0]),
  srgbToLinear(VOXEL_PALETTE[VoxelId.CLIFF_STONE][1]),
  srgbToLinear(VOXEL_PALETTE[VoxelId.CLIFF_STONE][2]),
];
const WATERFALL_SURFACE_R = srgbToLinear(0.68);
const WATERFALL_SURFACE_G = srgbToLinear(0.92);
const WATERFALL_SURFACE_B = srgbToLinear(1.0);

function tileMinMaxDistToPoint(
  centerX: number,
  centerZ: number,
  halfSize: number,
  px: number,
  pz: number
): { minDist: number; maxDist: number } {
  const dx = Math.abs(px - centerX);
  const dz = Math.abs(pz - centerZ);
  const nearX = Math.max(0, dx - halfSize);
  const nearZ = Math.max(0, dz - halfSize);
  const farX = dx + halfSize;
  const farZ = dz + halfSize;
  return {
    minDist: Math.hypot(nearX, nearZ),
    maxDist: Math.hypot(farX, farZ),
  };
}

/**
 * 2-Tier World-Aligned Tiled Distant Vista Horizon (128m -> 1,280m).
 *
 * - Tier 1 (LOD1): 128m x 128m tiles (8m cells) from 128m to 544m with biome-authentic low-LOD trees,
 *   alpine lakes, waterfalls & watertight 1-cell halos. Outer LOD1 tiles are cached permanently while
 *   only the narrow inner straddling ring refreshes smoothly over time.
 * - Tier 2 (LOD2): 256m x 256m tiles (16m cells) from 512m to 1,280m for towering panoramic mountain
 *   ranges, coastlines & distant seas. 100% immutable once built & individually GPU frustum-culled!
 * - Landmark Silhouettes: Cached per-landmark LODs visible out to 1,200m, mutually exclusive with
 *   DetailedSettlementSystem (zero overlap!).
 */
export class DistantVistaRing {
  public readonly group = new THREE.Group();
  private readonly terrainTileGroup = new THREE.Group();
  private readonly landmarkLodGroup = new THREE.Group();

  private readonly tiles = new Map<string, VistaTileEntry>();
  private readonly pendingTiles = new Map<string, PendingTileJob>();

  private readonly landmarkLods = new Map<string, CachedLandmarkLod>();
  private readonly pendingLandmarks = new Map<string, LandmarkDescriptor>();
  private activeDetailedIds = new Set<string>();

  private lastSnapX = Number.NaN;
  private lastSnapZ = Number.NaN;
  private lastPlayerX = 0;
  private lastPlayerZ = 0;

  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;

  constructor(terrainMat: THREE.MeshStandardMaterial, waterMat: THREE.MeshStandardMaterial) {
    this.terrainMat = terrainMat;
    this.waterMat = waterMat;
    this.group.matrixAutoUpdate = false;
    this.group.updateMatrix();
    this.terrainTileGroup.matrixAutoUpdate = false;
    this.terrainTileGroup.updateMatrix();
    this.landmarkLodGroup.matrixAutoUpdate = false;
    this.landmarkLodGroup.updateMatrix();
    this.group.add(this.terrainTileGroup);
    this.group.add(this.landmarkLodGroup);
  }

  /**
   * Instant frame-exact mutual exclusion between detailed 0.5m settlements and distant LOD proxies.
   */
  public syncActiveLandmarkIds(activeIds: ReadonlySet<string>): void {
    const prevSize = this.activeDetailedIds.size;
    let changed = prevSize !== activeIds.size;
    if (!changed) {
      for (const id of activeIds) {
        if (!this.activeDetailedIds.has(id)) {
          changed = true;
          break;
        }
      }
    }
    this.activeDetailedIds = new Set(activeIds);
    this.applyLandmarkLodVisibility();

    // If an active settlement just loaded/unloaded, schedule a lightweight refresh of straddling LOD1 tiles
    if (changed && Number.isFinite(this.lastSnapX)) {
      for (const tile of this.tiles.values()) {
        if (tile.tier === 1 && tile.clipped) {
          this.pendingTiles.set(tile.key, {
            key: tile.key,
            tier: 1,
            tx: tile.tx,
            tz: tile.tz,
            centerX: tile.centerX,
            centerZ: tile.centerZ,
            clipped: true,
            clipSnapX: this.lastSnapX,
            clipSnapZ: this.lastSnapZ,
          });
        }
      }
    }
  }

  private applyLandmarkLodVisibility(): void {
    const maxDist = VISTA_OUTER_RADIUS - 60;
    const maxDistSq = maxDist * maxDist;
    for (const entry of this.landmarkLods.values()) {
      const dx = entry.centerX - this.lastPlayerX;
      const dz = entry.centerZ - this.lastPlayerZ;
      const inOuterRange = dx * dx + dz * dz <= maxDistSq;
      entry.mesh.visible = inOuterRange && !this.activeDetailedIds.has(entry.id);
    }
  }

  /**
   * Updates target tile & landmark sets around the player.
   * When `force === true` (spawn/teleport), pre-warms the immediate skyline synchronously and
   * queues the remaining 1,280m panorama for zero-stutter incremental streaming via `stepStreaming()`.
   */
  public updateCenter(
    worldX: number,
    worldZ: number,
    worldGen: WorldGenerator,
    force = false,
    activeDetailedIds?: ReadonlySet<string>
  ): void {
    this.lastPlayerX = worldX;
    this.lastPlayerZ = worldZ;
    if (activeDetailedIds) {
      this.activeDetailedIds = new Set(activeDetailedIds);
    }

    const snap = VISTA_CELL_SIZE * 4; // 32m snap
    const snapX = Math.round(worldX / snap) * snap;
    const snapZ = Math.round(worldZ / snap) * snap;

    if (!force && snapX === this.lastSnapX && snapZ === this.lastSnapZ) {
      this.applyLandmarkLodVisibility();
      return;
    }
    this.lastSnapX = snapX;
    this.lastSnapZ = snapZ;

    this.planTileGrid(snapX, snapZ);
    this.planLandmarkLods(snapX, snapZ, worldGen);

    if (force) {
      // Pre-warm immediate inner skyline ring + nearest far landmarks synchronously (~25ms)
      // so Frame 1 already shows a rich horizon while outer 1,280m tiles stream seamlessly!
      this.stepStreaming(worldGen, 28, 0, 1, 18, 8);
    }
  }

  private planTileGrid(snapX: number, snapZ: number): void {
    const neededKeys = new Set<string>();

    // --- Tier 1 (LOD1): 128m tiles covering up to 544m ---
    const midTile = VISTA_MID_TILE_SIZE;
    const midHalf = midTile * 0.5;
    const midOuterR = VISTA_MID_OUTER_RADIUS;
    const midUnloadR = midOuterR + 96;
    const straddleThreshold = VISTA_INNER_RADIUS + 28; // 156m
    const innerHideThreshold = VISTA_INNER_RADIUS - 8; // 120m

    const minTx1 = Math.floor((snapX - midOuterR) / midTile);
    const maxTx1 = Math.floor((snapX + midOuterR) / midTile);
    const minTz1 = Math.floor((snapZ - midOuterR) / midTile);
    const maxTz1 = Math.floor((snapZ + midOuterR) / midTile);

    for (let tz = minTz1; tz <= maxTz1; tz++) {
      const centerZ = tz * midTile + midHalf;
      for (let tx = minTx1; tx <= maxTx1; tx++) {
        const centerX = tx * midTile + midHalf;
        const { minDist, maxDist } = tileMinMaxDistToPoint(centerX, centerZ, midHalf, snapX, snapZ);
        if (minDist > midOuterR) continue;

        const key = `1:${tx},${tz}`;
        neededKeys.add(key);

        // Tile completely inside loaded full-detail near chunks -> hide if cached, don't build
        if (maxDist <= innerHideThreshold) {
          const existing = this.tiles.get(key);
          if (existing) {
            if (existing.terrainMesh) existing.terrainMesh.visible = false;
            if (existing.waterMesh) existing.waterMesh.visible = false;
          }
          this.pendingTiles.delete(key);
          continue;
        }

        const needsClip = minDist < straddleThreshold;
        const existing = this.tiles.get(key);
        if (existing) {
          if (existing.terrainMesh) existing.terrainMesh.visible = true;
          if (existing.waterMesh) existing.waterMesh.visible = true;

          // Only rebuild if clipped state changed or snap center moved for a straddling tile
          const stale =
            existing.clipped !== needsClip ||
            (needsClip && (existing.clipSnapX !== snapX || existing.clipSnapZ !== snapZ));
          if (!stale) {
            this.pendingTiles.delete(key);
            continue;
          }
        }

        this.pendingTiles.set(key, {
          key,
          tier: 1,
          tx,
          tz,
          centerX,
          centerZ,
          clipped: needsClip,
          clipSnapX: snapX,
          clipSnapZ: snapZ,
        });
      }
    }

    // --- Tier 2 (LOD2): 256m tiles covering 512m -> 1,280m (100% immutable once built!) ---
    const farTile = VISTA_FAR_TILE_SIZE;
    const farHalf = farTile * 0.5;
    const farOuterR = VISTA_OUTER_RADIUS;
    const farUnloadR = farOuterR + 180;
    const farCoverThreshold = VISTA_MID_OUTER_RADIUS - 32; // Hide LOD2 tiles fully underneath LOD1

    const minTx2 = Math.floor((snapX - farOuterR) / farTile);
    const maxTx2 = Math.floor((snapX + farOuterR) / farTile);
    const minTz2 = Math.floor((snapZ - farOuterR) / farTile);
    const maxTz2 = Math.floor((snapZ + farOuterR) / farTile);

    for (let tz = minTz2; tz <= maxTz2; tz++) {
      const centerZ = tz * farTile + farHalf;
      for (let tx = minTx2; tx <= maxTx2; tx++) {
        const centerX = tx * farTile + farHalf;
        const { minDist, maxDist } = tileMinMaxDistToPoint(centerX, centerZ, farHalf, snapX, snapZ);
        if (minDist > farOuterR) continue;

        const key = `2:${tx},${tz}`;
        neededKeys.add(key);

        if (maxDist <= farCoverThreshold) {
          const existing = this.tiles.get(key);
          if (existing) {
            if (existing.terrainMesh) existing.terrainMesh.visible = false;
            if (existing.waterMesh) existing.waterMesh.visible = false;
          }
          this.pendingTiles.delete(key);
          continue;
        }

        const existing = this.tiles.get(key);
        if (existing) {
          if (existing.terrainMesh) existing.terrainMesh.visible = true;
          if (existing.waterMesh) existing.waterMesh.visible = true;
          this.pendingTiles.delete(key);
          continue;
        }

        this.pendingTiles.set(key, {
          key,
          tier: 2,
          tx,
          tz,
          centerX,
          centerZ,
          clipped: false,
          clipSnapX: 0,
          clipSnapZ: 0,
        });
      }
    }

    // Cancel stale queued jobs no longer in range
    for (const key of this.pendingTiles.keys()) {
      if (!neededKeys.has(key)) {
        this.pendingTiles.delete(key);
      }
    }

    // Hysteresis eviction of far-away cached tiles so GPU memory stays bounded
    for (const [key, tile] of this.tiles.entries()) {
      const unloadR = tile.tier === 1 ? midUnloadR : farUnloadR;
      const { minDist } = tileMinMaxDistToPoint(
        tile.centerX,
        tile.centerZ,
        tile.halfSize,
        snapX,
        snapZ
      );
      if (minDist > unloadR) {
        this.disposeTile(tile);
        this.tiles.delete(key);
      }
    }
  }

  private planLandmarkLods(snapX: number, snapZ: number, worldGen: WorldGenerator): void {
    const distantLandmarks = worldGen.landmarks.getNearbyLandmarks(snapX, snapZ, 1);
    const buildRadius = VISTA_OUTER_RADIUS - 60;
    const keepRadius = VISTA_OUTER_RADIUS + 180;

    for (let i = 0; i < distantLandmarks.length; i++) {
      const lm = distantLandmarks[i];
      const d = Math.hypot(lm.centerX - snapX, lm.centerZ - snapZ);
      if (d > buildRadius) continue;
      if (this.landmarkLods.has(lm.id)) continue;
      this.pendingLandmarks.set(lm.id, lm);
    }

    // Evict far-out landmark LODs
    for (const [id, entry] of this.landmarkLods.entries()) {
      const d = Math.hypot(entry.centerX - snapX, entry.centerZ - snapZ);
      if (d > keepRadius) {
        this.landmarkLodGroup.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        this.landmarkLods.delete(id);
      }
    }

    // Drop out-of-range pending landmark jobs
    for (const [id, lm] of this.pendingLandmarks.entries()) {
      const d = Math.hypot(lm.centerX - snapX, lm.centerZ - snapZ);
      if (d > buildRadius) {
        this.pendingLandmarks.delete(id);
      }
    }

    this.applyLandmarkLodVisibility();
  }

  /**
   * Time-sliced per-frame tile & distant-landmark builder.
   * Prioritizes inner straddling tiles and tiles inside the camera's forward cone first,
   * eliminating all 32m vista stalls while smoothly streaming the 1,280m horizon!
   */
  public stepStreaming(
    worldGen: WorldGenerator,
    budgetMs = 3.0,
    forwardX = 0,
    forwardZ = 1,
    maxTiles = 4,
    maxLandmarks = 2
  ): number {
    if (this.pendingTiles.size === 0 && this.pendingLandmarks.size === 0) return 0;

    const start = performance.now();
    const px = this.lastPlayerX;
    const pz = this.lastPlayerZ;

    // Fetch nearby landmarks once for this frame's tile builds
    let nearbyLandmarks: LandmarkDescriptor[] | null = null;
    let builtTiles = 0;

    while (this.pendingTiles.size > 0 && builtTiles < maxTiles) {
      if (builtTiles > 0 && performance.now() - start >= budgetMs) break;

      // Pick highest priority tile (lowest score wins)
      let bestJob: PendingTileJob | null = null;
      let bestScore = Infinity;

      for (const job of this.pendingTiles.values()) {
        const dx = job.centerX - px;
        const dz = job.centerZ - pz;
        const dist = Math.hypot(dx, dz) + 0.001;
        const dot = (dx * forwardX + dz * forwardZ) / dist;
        // Forward-cone bonus: tiles in front of the camera stream ~45% earlier
        const frustumFactor = dot > 0.15 ? 0.55 : dot > -0.25 ? 0.85 : 1.25;
        let score = dist * frustumFactor;
        // Straddling inner ring tiles always get highest priority to stay watertight with near chunks
        if (job.clipped) score *= 0.35;
        else if (job.tier === 1) score *= 0.72;

        if (score < bestScore) {
          bestScore = score;
          bestJob = job;
        }
      }

      if (!bestJob) break;
      this.pendingTiles.delete(bestJob.key);

      if (nearbyLandmarks === null) {
        nearbyLandmarks = worldGen.landmarks.getNearbyLandmarks(this.lastSnapX, this.lastSnapZ, 1);
      }

      const built = this.buildTileEntry(bestJob, worldGen, nearbyLandmarks);
      const prev = this.tiles.get(bestJob.key);
      if (prev) {
        this.disposeTile(prev);
      }
      this.tiles.set(bestJob.key, built);
      if (built.terrainMesh) this.terrainTileGroup.add(built.terrainMesh);
      if (built.waterMesh) this.terrainTileGroup.add(built.waterMesh);
      builtTiles++;
    }

    // Time-slice distant landmark silhouettes (closest first)
    let builtLandmarks = 0;
    while (
      this.pendingLandmarks.size > 0 &&
      builtLandmarks < maxLandmarks &&
      performance.now() - start < budgetMs + 0.8
    ) {
      let bestLm: LandmarkDescriptor | null = null;
      let bestDistSq = Infinity;
      for (const lm of this.pendingLandmarks.values()) {
        const dx = lm.centerX - px;
        const dz = lm.centerZ - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestLm = lm;
        }
      }
      if (!bestLm) break;
      this.pendingLandmarks.delete(bestLm.id);
      if (this.landmarkLods.has(bestLm.id)) continue;

      const mesh = this.buildSingleLandmarkLodMesh(bestLm, worldGen);
      if (!mesh) continue;
      mesh.visible = !this.activeDetailedIds.has(bestLm.id);
      this.landmarkLodGroup.add(mesh);
      this.landmarkLods.set(bestLm.id, {
        id: bestLm.id,
        mesh,
        centerX: bestLm.centerX,
        centerZ: bestLm.centerZ,
      });
      builtLandmarks++;
    }

    return builtTiles + builtLandmarks;
  }

  public getPendingCount(): number {
    return this.pendingTiles.size + this.pendingLandmarks.size;
  }

  public getLoadedTileCounts(): { lod1: number; lod2: number; landmarks: number } {
    let lod1 = 0;
    let lod2 = 0;
    for (const tile of this.tiles.values()) {
      if (tile.tier === 1) lod1++;
      else lod2++;
    }
    return { lod1, lod2, landmarks: this.landmarkLods.size };
  }

  private buildTileEntry(
    job: PendingTileJob,
    worldGen: WorldGenerator,
    nearbyLandmarks: readonly LandmarkDescriptor[]
  ): VistaTileEntry {
    const isLod1 = job.tier === 1;
    const step = isLod1 ? VISTA_CELL_SIZE : VISTA_FAR_CELL_SIZE;
    const tileSize = isLod1 ? VISTA_MID_TILE_SIZE : VISTA_FAR_TILE_SIZE;
    const halfSize = tileSize * 0.5;
    const originX = job.tx * tileSize;
    const originZ = job.tz * tileSize;

    // Pre-filter landmarks overlapping this tile + halo once (0..2 landmarks typically)
    const tileLandmarks: LandmarkDescriptor[] = [];
    const lmCullR = halfSize + step + 95;
    for (let i = 0; i < nearbyLandmarks.length; i++) {
      const lm = nearbyLandmarks[i];
      if (
        Math.abs(lm.centerX - job.centerX) <= lmCullR &&
        Math.abs(lm.centerZ - job.centerZ) <= lmCullR
      ) {
        tileLandmarks.push(lm);
      }
    }

    const innerClipR = VISTA_INNER_RADIUS - step; // 120m
    const innerClipR2 = innerClipR * innerClipR;
    const seamTuckR = VISTA_INNER_RADIUS + 26; // 154m
    const treeInnerR2 = 136 * 136;
    const clipX = job.clipSnapX;
    const clipZ = job.clipSnapZ;
    const seed = worldGen.seed;

    // Sample 18x18 (interior 16x16 + 1-cell border halo for watertight cliff skirts)
    for (let gz = 0; gz < HALO_W; gz++) {
      const wz = originZ + (gz - 1 + 0.5) * step;
      const dz = wz - clipZ;
      for (let gx = 0; gx < HALO_W; gx++) {
        const wx = originX + (gx - 1 + 0.5) * step;
        const idx = gx + gz * HALO_W;

        let seamTuck = isLod1 ? 0 : -1.45;
        let dist2 = 0;

        if (job.clipped) {
          const dx = wx - clipX;
          dist2 = dx * dx + dz * dz;
          if (dist2 < innerClipR2) {
            cellActive[idx] = 0;
            continue;
          }
          const dist = Math.sqrt(dist2);
          if (dist < seamTuckR) {
            seamTuck = -0.55 * (1 - (dist - innerClipR) / (seamTuckR - innerClipR));
          }
        }

        const col = worldGen.sampleMapColumn(wx, wz, tileLandmarks, []);

        // Skip cells strictly inside an actively loaded detailed settlement on inner clipped tiles
        if (
          job.clipped &&
          col.landmark !== null &&
          this.activeDetailedIds.has(col.landmark.id) &&
          col.landmarkBlend > 0.08
        ) {
          cellActive[idx] = 0;
          continue;
        }

        cellActive[idx] = 1;
        const h = col.height + seamTuck;
        cellHeights[idx] = h;
        cellBiomeCode[idx] = BIOME_TO_CODE[col.biome] ?? 2;

        const hasAlpineWater = col.waterLevel > col.height && col.waterLevel > SEA_LEVEL;
        const hasWaterfall = col.waterfallFactor > 0.18;

        const isInterior = gx >= 1 && gx <= TILE_CELLS && gz >= 1 && gz <= TILE_CELLS;
        const allowTreeDist = !job.clipped || dist2 >= treeInnerR2;
        cellVegEligible[idx] =
          isLod1 &&
          isInterior &&
          allowTreeDist &&
          col.height > SEA_LEVEL + 1 &&
          col.height < 82 &&
          !hasAlpineWater &&
          !hasWaterfall &&
          col.landmarkBlend < 0.12 &&
          col.biome !== BiomeId.OPEN_SEA &&
          col.biome !== BiomeId.COASTAL_SHORE &&
          col.biome !== BiomeId.ALPINE_PEAKS &&
          col.biome !== BiomeId.CAVERN_DEPTHS
            ? 1
            : 0;

        cellIsWater[idx] = 0;
        cellIsDeepSea[idx] = 0;
        cellIsAlpineWater[idx] = 0;
        cellIsWaterfall[idx] = 0;
        cellWaterLevels[idx] = 0;

        let vox = VoxelId.GRASS;
        const rDet = hash2D(wx, wz, seed + 9);
        const farCanopyTint = !isLod1;
        if (col.height <= SEA_LEVEL) {
          cellIsWater[idx] = 1;
          cellWaterLevels[idx] = SEA_LEVEL + (isLod1 ? 0 : -1.15);
          cellIsDeepSea[idx] = col.seaFactor > 0.35 ? 1 : 0;
          vox = VoxelId.SAND;
        } else if (hasAlpineWater) {
          cellIsWater[idx] = 1;
          cellIsAlpineWater[idx] = 1;
          cellWaterLevels[idx] = col.waterLevel + seamTuck;
          if (hasWaterfall) cellIsWaterfall[idx] = 1;
          vox = VoxelId.STONE;
        } else if (hasWaterfall) {
          cellIsWaterfall[idx] = 1;
          vox = VoxelId.CLIFF_STONE;
        } else if (col.biome === BiomeId.COASTAL_SHORE) {
          vox =
            col.height <= SEA_LEVEL + 2
              ? VoxelId.SAND
              : rDet > 0.72
                ? VoxelId.COASTAL_ROCK
                : VoxelId.MEADOW_GRASS;
        } else if (col.height >= 80 || col.biome === BiomeId.ALPINE_PEAKS) {
          vox = VoxelId.SNOW;
        } else if (col.biome === BiomeId.ROCKY_MOUNTAINS) {
          vox = col.height > 62 ? VoxelId.STONE : rDet > 0.35 ? VoxelId.ROCKY_SCREE : VoxelId.GRASS;
        } else if (col.biome === BiomeId.GOLDEN_DESERT) {
          vox = rDet > 0.86 ? VoxelId.RED_SANDSTONE : VoxelId.SAND;
        } else if (col.biome === BiomeId.TROPICAL_JUNGLE) {
          vox = farCanopyTint && rDet > 0.28 ? VoxelId.LEAVES_JUNGLE : VoxelId.JUNGLE_GRASS;
        } else if (col.biome === BiomeId.FROZEN_TUNDRA) {
          vox = rDet > 0.45 ? VoxelId.SNOW : VoxelId.TUNDRA_MOSS;
        } else if (col.biome === BiomeId.SUNBAKED_SAVANNA) {
          vox = farCanopyTint && rDet > 0.78 ? VoxelId.LEAVES_ACACIA : VoxelId.SAVANNA_GRASS;
        } else if (col.biome === BiomeId.BLOSSOM_GROVE) {
          vox = farCanopyTint && rDet > 0.44 ? VoxelId.LEAVES_SAKURA : VoxelId.MEADOW_GRASS;
        } else if (col.biome === BiomeId.AUTUMN_WOODS) {
          vox = farCanopyTint && rDet > 0.36 ? VoxelId.LEAVES_AUTUMN : VoxelId.MEADOW_GRASS;
        } else if (col.biome === BiomeId.PINE_TAIGA) {
          vox = farCanopyTint && rDet > 0.26 ? VoxelId.LEAVES_PINE : VoxelId.FOREST_MOSS;
        } else if (col.biome === BiomeId.DENSE_FOREST) {
          vox = farCanopyTint && rDet > 0.48 ? VoxelId.LEAVES_OAK : VoxelId.FOREST_MOSS;
        } else if (col.biome === BiomeId.GRASSY_PLAINS) {
          vox = VoxelId.MEADOW_GRASS;
        }

        if (hasWaterfall && !hasAlpineWater) {
          cellR[idx] = WATERFALL_SURFACE_R;
          cellG[idx] = WATERFALL_SURFACE_G;
          cellB[idx] = WATERFALL_SURFACE_B;
        } else {
          const pal = VOXEL_PALETTE[vox];
          const j = (hash2D(wx, wz, seed + 3) - 0.5) * pal[3] * 1.6;
          cellR[idx] = srgbToLinear(pal[0] + j);
          cellG[idx] = srgbToLinear(pal[1] + j);
          cellB[idx] = srgbToLinear(pal[2] + j);
        }
      }
    }

    scratchTerrain.reset();
    scratchWater.reset();

    const pushBox = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      voxId: VoxelId,
      shadeMult = 1.0
    ) => {
      pushRgbBox(
        scratchTerrain,
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        getVoxelLinearR(voxId) * shadeMult,
        getVoxelLinearG(voxId) * shadeMult,
        getVoxelLinearB(voxId) * shadeMult
      );
    };

    // Emit interior 16x16 stepped terrain, watertight cliff skirts, water & LOD1 trees
    for (let gz = 1; gz <= TILE_CELLS; gz++) {
      const z0 = originZ + (gz - 1) * step;
      const z1 = z0 + step;
      const wz = z0 + step * 0.5;
      for (let gx = 1; gx <= TILE_CELLS; gx++) {
        const idx = gx + gz * HALO_W;
        if (!cellActive[idx]) continue;

        const x0 = originX + (gx - 1) * step;
        const x1 = x0 + step;
        const wx = x0 + step * 0.5;
        const h = cellHeights[idx];
        const r = cellR[idx];
        const g = cellG[idx];
        const b = cellB[idx];

        pushQuad(
          scratchTerrain,
          x0, h, z1,
          x1, h, z1,
          x1, h, z0,
          x0, h, z0,
          0, 1, 0,
          r, g, b
        );

        let maxDrop = 0;

        // +X neighbor
        {
          const nIdx = idx + 1;
          const nh = cellActive[nIdx] ? cellHeights[nIdx] : SEA_LEVEL - 8;
          if (cellActive[nIdx]) {
            const d = Math.abs(h - nh);
            if (d > maxDrop) maxDrop = d;
          }
          if (h > nh) {
            const drop = h - nh;
            const wf = cellIsWaterfall[idx] === 1 && drop >= 2;
            const useCliff = drop >= 4 || h > 54;
            const sr = wf ? WATERFALL_LIN[0] * 0.92 : (useCliff ? CLIFF_LIN[0] : r) * 0.68;
            const sg = wf ? WATERFALL_LIN[1] * 0.92 : (useCliff ? CLIFF_LIN[1] : g) * 0.68;
            const sb = wf ? WATERFALL_LIN[2] * 0.92 : (useCliff ? CLIFF_LIN[2] : b) * 0.68;
            pushQuad(scratchTerrain, x1, nh, z1, x1, nh, z0, x1, h, z0, x1, h, z1, 1, 0, 0, sr, sg, sb);
          }
        }
        // -X neighbor
        {
          const nIdx = idx - 1;
          const nh = cellActive[nIdx] ? cellHeights[nIdx] : SEA_LEVEL - 8;
          if (cellActive[nIdx]) {
            const d = Math.abs(h - nh);
            if (d > maxDrop) maxDrop = d;
          }
          if (h > nh) {
            const drop = h - nh;
            const wf = cellIsWaterfall[idx] === 1 && drop >= 2;
            const useCliff = drop >= 4 || h > 54;
            const sr = wf ? WATERFALL_LIN[0] * 0.92 : (useCliff ? CLIFF_LIN[0] : r) * 0.68;
            const sg = wf ? WATERFALL_LIN[1] * 0.92 : (useCliff ? CLIFF_LIN[1] : g) * 0.68;
            const sb = wf ? WATERFALL_LIN[2] * 0.92 : (useCliff ? CLIFF_LIN[2] : b) * 0.68;
            pushQuad(scratchTerrain, x0, nh, z0, x0, nh, z1, x0, h, z1, x0, h, z0, -1, 0, 0, sr, sg, sb);
          }
        }
        // +Z neighbor
        {
          const nIdx = idx + HALO_W;
          const nh = cellActive[nIdx] ? cellHeights[nIdx] : SEA_LEVEL - 8;
          if (cellActive[nIdx]) {
            const d = Math.abs(h - nh);
            if (d > maxDrop) maxDrop = d;
          }
          if (h > nh) {
            const drop = h - nh;
            const wf = cellIsWaterfall[idx] === 1 && drop >= 2;
            const useCliff = drop >= 4 || h > 54;
            const sr = (wf ? WATERFALL_LIN[0] * 0.92 : (useCliff ? CLIFF_LIN[0] : r) * 0.68) * 1.05;
            const sg = (wf ? WATERFALL_LIN[1] * 0.92 : (useCliff ? CLIFF_LIN[1] : g) * 0.68) * 1.05;
            const sb = (wf ? WATERFALL_LIN[2] * 0.92 : (useCliff ? CLIFF_LIN[2] : b) * 0.68) * 1.05;
            pushQuad(scratchTerrain, x0, nh, z1, x1, nh, z1, x1, h, z1, x0, h, z1, 0, 0, 1, sr, sg, sb);
          }
        }
        // -Z neighbor
        {
          const nIdx = idx - HALO_W;
          const nh = cellActive[nIdx] ? cellHeights[nIdx] : SEA_LEVEL - 8;
          if (cellActive[nIdx]) {
            const d = Math.abs(h - nh);
            if (d > maxDrop) maxDrop = d;
          }
          if (h > nh) {
            const drop = h - nh;
            const wf = cellIsWaterfall[idx] === 1 && drop >= 2;
            const useCliff = drop >= 4 || h > 54;
            const sr = (wf ? WATERFALL_LIN[0] * 0.92 : (useCliff ? CLIFF_LIN[0] : r) * 0.68) * 0.94;
            const sg = (wf ? WATERFALL_LIN[1] * 0.92 : (useCliff ? CLIFF_LIN[1] : g) * 0.68) * 0.94;
            const sb = (wf ? WATERFALL_LIN[2] * 0.92 : (useCliff ? CLIFF_LIN[2] : b) * 0.68) * 0.94;
            pushQuad(scratchTerrain, x1, nh, z0, x0, nh, z0, x0, h, z0, x1, h, z0, 0, 0, -1, sr, sg, sb);
          }
        }

        if (cellIsWater[idx]) {
          const wy = (cellWaterLevels[idx] > 0 ? cellWaterLevels[idx] : SEA_LEVEL) + 0.84;
          const wp = cellIsWaterfall[idx]
            ? WATERFALL_LIN
            : cellIsAlpineWater[idx]
              ? ALPINE_LAKE_LIN
              : cellIsDeepSea[idx]
                ? DEEP_SEA_LIN
                : WATER_LIN;
          pushQuad(
            scratchWater,
            x0, wy, z1,
            x1, wy, z1,
            x1, wy, z0,
            x0, wy, z0,
            0, 1, 0,
            wp[0], wp[1], wp[2]
          );
        }

        // Biome-authentic low-LOD trees on LOD1 tiles (140m -> 544m)
        if (cellVegEligible[idx] && maxDrop <= 5) {
          const bCode = cellBiomeCode[idx];
          const tRoll = hash2D(wx * 0.37 + 13, wz * 0.41 - 19, seed + 701);
          const vRoll = hash2D(wx * 0.53 - 7, wz * 0.29 + 23, seed + 919);

          let treeChance = 0;
          if (bCode === 9) treeChance = 0.52;
          else if (bCode === 3) treeChance = 0.44;
          else if (bCode === 4) treeChance = 0.46;
          else if (bCode === 5) treeChance = 0.42;
          else if (bCode === 6) treeChance = 0.36;
          else if (bCode === 7) treeChance = 0.14;
          else if (bCode === 10) treeChance = 0.09;
          else if (bCode === 8) treeChance = h <= SEA_LEVEL + 4 ? 0.15 : 0.05;
          else if (bCode === 2 || bCode === 11) treeChance = 0.09;
          else if (bCode === 12 && h < 48) treeChance = 0.12;

          if (tRoll < treeChance) {
            const jx = (hash2D(wx + 5, wz - 3, seed + 131) - 0.5) * (step * 0.65);
            const jz = (hash2D(wx - 9, wz + 7, seed + 257) - 0.5) * (step * 0.65);
            const tx = wx + jx;
            const tz = wz + jz;
            const shadeVar = 0.88 + vRoll * 0.24;

            if (bCode === 4 || bCode === 10 || bCode === 12) {
              const tall = 6.4 + vRoll * 4.2;
              pushBox(tx - 0.55, h, tz - 0.55, tx + 0.55, h + 3.0, tz + 0.55, VoxelId.WOOD_PINE);
              pushBox(tx - 2.25, h + 2.2, tz - 2.25, tx + 2.25, h + 2.2 + tall * 0.5, tz + 2.25, VoxelId.LEAVES_PINE, shadeVar);
              pushBox(tx - 1.3, h + 2.2 + tall * 0.48, tz - 1.3, tx + 1.3, h + 2.2 + tall, tz + 1.3, VoxelId.LEAVES_PINE, shadeVar * 1.06);
              if (bCode === 10 && vRoll > 0.5) {
                pushBox(tx - 1.2, h + 2.2 + tall, tz - 1.2, tx + 1.2, h + 2.8 + tall, tz + 1.2, VoxelId.SNOW);
              }
            } else if (bCode === 9) {
              if (vRoll < 0.15) {
                pushBox(tx - 0.4, h, tz - 0.4, tx + 0.4, h + 6.5 + vRoll * 11, tz + 0.4, VoxelId.BAMBOO, shadeVar);
              } else {
                const trunkH = 6.0 + vRoll * 6.0;
                const rad = 2.8 + vRoll * 1.3;
                pushBox(tx - 0.72, h, tz - 0.72, tx + 0.72, h + trunkH, tz + 0.72, VoxelId.WOOD_JUNGLE);
                pushBox(tx - rad, h + trunkH - 1.0, tz - rad, tx + rad, h + trunkH + 3.2, tz + rad, VoxelId.LEAVES_JUNGLE, shadeVar);
              }
            } else if (bCode === 7) {
              const trunkH = 4.2 + vRoll * 2.0;
              const rad = 3.1 + vRoll * 1.0;
              pushBox(tx - 0.55, h, tz - 0.55, tx + 0.55, h + trunkH, tz + 0.55, VoxelId.WOOD_ACACIA);
              pushBox(tx - rad, h + trunkH, tz - rad, tx + rad, h + trunkH + 1.9, tz + rad, VoxelId.LEAVES_ACACIA, shadeVar);
            } else if (bCode === 8) {
              if (h <= SEA_LEVEL + 4) {
                const trunkH = 5.2 + vRoll * 2.2;
                pushBox(tx - 0.5, h, tz - 0.5, tx + 0.5, h + trunkH, tz + 0.5, VoxelId.WOOD_PALM);
                pushBox(tx - 2.6, h + trunkH, tz - 2.6, tx + 2.6, h + trunkH + 1.6, tz + 2.6, VoxelId.LEAVES_PALM, shadeVar);
              } else {
                const cH = 3.0 + vRoll * 2.4;
                pushBox(tx - 0.55, h, tz - 0.55, tx + 0.55, h + cH, tz + 0.55, VoxelId.CACTUS, shadeVar);
              }
            } else {
              let trunkVox = VoxelId.WOOD_OAK;
              let leafVox = VoxelId.LEAVES_OAK;
              if (bCode === 5) leafVox = VoxelId.LEAVES_AUTUMN;
              else if (bCode === 6) leafVox = VoxelId.LEAVES_SAKURA;
              else if (bCode === 3 && vRoll > 0.58) {
                trunkVox = VoxelId.WOOD_BIRCH;
                leafVox = VoxelId.LEAVES_BIRCH;
              } else if (bCode === 11 && vRoll > 0.45) {
                leafVox = VoxelId.LEAVES_WILLOW;
              }

              const trunkH = 3.4 + vRoll * 2.2;
              const rad = 2.15 + vRoll * 1.0;
              const cH = 3.4 + vRoll * 1.8;
              pushBox(tx - 0.55, h, tz - 0.55, tx + 0.55, h + trunkH, tz + 0.55, trunkVox);
              pushBox(tx - rad, h + trunkH - 0.4, tz - rad, tx + rad, h + trunkH + cH, tz + rad, leafVox, shadeVar);
            }
          }
        }
      }
    }

    let terrainMesh: THREE.Mesh | null = null;
    const tGeom = scratchTerrain.toBufferGeometry(false);
    if (tGeom) {
      terrainMesh = new THREE.Mesh(tGeom, this.terrainMat);
      terrainMesh.receiveShadow = false;
      terrainMesh.castShadow = false;
      terrainMesh.frustumCulled = true;
      terrainMesh.matrixAutoUpdate = false;
      terrainMesh.updateMatrix();
    }

    let waterMesh: THREE.Mesh | null = null;
    const wGeom = scratchWater.toBufferGeometry(false);
    if (wGeom) {
      waterMesh = new THREE.Mesh(wGeom, this.waterMat);
      waterMesh.receiveShadow = false;
      waterMesh.castShadow = false;
      waterMesh.frustumCulled = true;
      waterMesh.matrixAutoUpdate = false;
      waterMesh.updateMatrix();
    }

    return {
      key: job.key,
      tier: job.tier,
      tx: job.tx,
      tz: job.tz,
      centerX: job.centerX,
      centerZ: job.centerZ,
      halfSize,
      clipped: job.clipped,
      clipSnapX: job.clipSnapX,
      clipSnapZ: job.clipSnapZ,
      terrainMesh,
      waterMesh,
    };
  }

  private buildSingleLandmarkLodMesh(
    lm: LandmarkDescriptor,
    worldGen: WorldGenerator
  ): THREE.Mesh | null {
    scratchLandmark.reset();

    const pushBox = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      voxId: VoxelId,
      shadeMult = 1.0
    ) => {
      pushRgbBox(
        scratchLandmark,
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        getVoxelLinearR(voxId) * shadeMult,
        getVoxelLinearG(voxId) * shadeMult,
        getVoxelLinearB(voxId) * shadeMult
      );
    };

    const kPal = HERALDRY_PALETTES[lm.kingdomPaletteIdx % HERALDRY_PALETTES.length];
    const bannerR = srgbToLinear(kPal.primaryRgb[0]);
    const bannerG = srgbToLinear(kPal.primaryRgb[1]);
    const bannerB = srgbToLinear(kPal.primaryRgb[2]);
    const kingdom =
      worldGen.kingdoms.getKingdomById(lm.kingdomId) ??
      worldGen.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
    const masonryVox = kingdom.theme.masonry;
    const style = lm.archStyle ?? 'medieval';

    if (lm.kind === 'village' || lm.kind === 'city') {
      for (const b of lm.buildings) {
        if (b.role === 'market_stall' || b.role === 'fish_stall') continue;
        const hw = Math.max(2.5, b.width * 0.5);
        const hd = Math.max(2.5, b.depth * 0.5);
        const y0 = b.baseY;

        if (b.role === 'church') {
          if (style === 'arabic') {
            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, y0 + 7.5, b.z + hd, VoxelId.SANDSTONE_BRICK);
            pushBox(b.x - hw * 0.55, y0 + 7.5, b.z - hd * 0.55, b.x + hw * 0.55, y0 + 12.2, b.z + hd * 0.55, VoxelId.TEAL_GLAZE_TILE);
            pushBox(b.x - 1.2, y0 + 12.2, b.z - 1.2, b.x + 1.2, y0 + 14.5, b.z + 1.2, VoxelId.BANNER_GOLD);
            const mx = b.x + hw + 1.4;
            const mz = b.z - hd + 1.4;
            pushBox(mx - 1.6, y0, mz - 1.6, mx + 1.6, y0 + 19.5, mz + 1.6, VoxelId.SANDSTONE_BRICK);
            pushBox(mx - 1.2, y0 + 19.5, mz - 1.2, mx + 1.2, y0 + 23.0, mz + 1.2, VoxelId.TEAL_GLAZE_TILE);
            pushBox(mx - 0.45, y0 + 23.0, mz - 0.45, mx + 0.45, y0 + 25.0, mz + 0.45, VoxelId.BANNER_GOLD);
          } else if (style === 'asian_hindu') {
            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, y0 + 6.0, b.z + hd, VoxelId.RED_SANDSTONE);
            pushBox(b.x - hw * 0.72, y0 + 6.0, b.z - hd * 0.72, b.x + hw * 0.72, y0 + 11.5, b.z + hd * 0.72, VoxelId.RED_SANDSTONE);
            pushBox(b.x - hw * 0.48, y0 + 11.5, b.z - hd * 0.48, b.x + hw * 0.48, y0 + 17.5, b.z + hd * 0.48, VoxelId.RED_SANDSTONE);
            pushBox(b.x - hw * 0.28, y0 + 17.5, b.z - hd * 0.28, b.x + hw * 0.28, y0 + 22.5, b.z + hd * 0.28, VoxelId.ROOF_OCHRE);
            pushBox(b.x - 0.9, y0 + 22.5, b.z - 0.9, b.x + 0.9, y0 + 25.2, b.z + 0.9, VoxelId.BANNER_GOLD);
          } else if (style === 'sami') {
            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, y0 + 4.5, b.z + hd, VoxelId.WOOD_PINE);
            pushBox(b.x - hw * 0.76, y0 + 4.5, b.z - hd * 0.76, b.x + hw * 0.76, y0 + 9.2, b.z + hd * 0.76, VoxelId.SAMI_BLUE);
            pushBox(b.x - hw * 0.48, y0 + 9.2, b.z - hd * 0.48, b.x + hw * 0.48, y0 + 14.0, b.z + hd * 0.48, VoxelId.WOOD_PINE);
            pushBox(b.x - 1.2, y0 + 14.0, b.z - 1.2, b.x + 1.2, y0 + 17.5, b.z + 1.2, VoxelId.TIMBER_DARK);
          } else {
            const tier = b.scaleTier ?? 'village';
            const isCap = tier === 'capital';
            const isCit = tier === 'city' || isCap;
            const naveH = isCap ? 10 : isCit ? 8 : 7;
            const roofH = naveH + (isCap ? 6.5 : 5.2);
            const roofVox = b.roofVoxel;
            const fDx = b.facing === 2 ? 1 : b.facing === 3 ? -1 : 0;
            const fDz = b.facing === 0 ? 1 : b.facing === 1 ? -1 : 0;
            const pDx = -fDz;
            const pDz = fDx;

            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, y0 + naveH, b.z + hd, b.masonryVoxel);
            pushBox(b.x - hw + 0.5, y0 + naveH, b.z - hd + 0.5, b.x + hw - 0.5, y0 + roofH, b.z + hd - 0.5, roofVox);

            const pushSpire = (tx: number, tz: number, r: number, shaftTop: number, spireTop: number) => {
              pushBox(tx - r, y0, tz - r, tx + r, y0 + shaftTop, tz + r, b.masonryVoxel);
              const s1 = shaftTop + (spireTop - shaftTop) * 0.34;
              const s2 = shaftTop + (spireTop - shaftTop) * 0.68;
              pushBox(tx - r * 0.82, y0 + shaftTop, tz - r * 0.82, tx + r * 0.82, y0 + s1, tz + r * 0.82, roofVox);
              pushBox(tx - r * 0.52, y0 + s1, tz - r * 0.52, tx + r * 0.52, y0 + s2, tz + r * 0.52, roofVox);
              pushBox(tx - r * 0.24, y0 + s2, tz - r * 0.24, tx + r * 0.24, y0 + spireTop, tz + r * 0.24, roofVox);
              pushBox(tx - 0.4, y0 + spireTop, tz - 0.4, tx + 0.4, y0 + spireTop + 2.2, tz + 0.4, VoxelId.BANNER_GOLD);
            };

            if (isCap) {
              const fwd = Math.max(hw, hd) - 1.5;
              const side = Math.min(hw, hd) - 1.8;
              pushSpire(b.x + fDx * fwd + pDx * side, b.z + fDz * fwd + pDz * side, 2.2, 23.5, 36.0);
              pushSpire(b.x + fDx * fwd - pDx * side, b.z + fDz * fwd - pDz * side, 2.2, 23.5, 36.0);
              pushBox(b.x - 0.7, y0 + roofH, b.z - 0.7, b.x + 0.7, y0 + roofH + 9.0, b.z + 0.7, roofVox);
              pushBox(b.x - 0.35, y0 + roofH + 9.0, b.z - 0.35, b.x + 0.35, y0 + roofH + 10.8, b.z + 0.35, VoxelId.BANNER_GOLD);
            } else {
              const towerOff = Math.max(hw, hd) - (isCit ? 2.2 : 1.8);
              const tx = b.x + fDx * towerOff;
              const tz = b.z + fDz * towerOff;
              pushSpire(tx, tz, isCit ? 2.6 : 2.2, isCit ? 22.5 : 19.5, isCit ? 35.5 : 31.0);
            }
          }
        } else {
          const wallTop = y0 + b.wallHeight;
          const roofTop = wallTop + (b.role === 'village_hall' ? 4.5 : 3.2);
          const jetty = b.jettySteps ?? 0;
          const hasWideUpper = jetty > 0 && b.stories >= 2;

          if (hasWideUpper) {
            const splitY = y0 + Math.max(4, Math.floor(b.wallHeight * 0.44));
            const ov = jetty * 0.65;
            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, splitY, b.z + hd, b.masonryVoxel);
            pushBox(b.x - hw - ov, splitY, b.z - hd - ov, b.x + hw + ov, wallTop, b.z + hd + ov, b.wallVoxel);
            pushBox(b.x - hw - ov - 0.35, wallTop, b.z - hd - ov - 0.35, b.x + hw + ov + 0.35, roofTop, b.z + hd + ov + 0.35, b.roofVoxel);
          } else {
            pushBox(b.x - hw, y0, b.z - hd, b.x + hw, wallTop, b.z + hd, b.wallVoxel);
            pushBox(b.x - hw - 0.3, wallTop, b.z - hd - 0.3, b.x + hw + 0.3, roofTop, b.z + hd + 0.3, b.roofVoxel);
          }
        }
      }

      for (const pier of lm.piers) {
        const endX = pier.startX + pier.dirX * pier.length;
        const endZ = pier.startZ + pier.dirZ * pier.length;
        const minX = Math.min(pier.startX, endX) - (pier.dirX === 0 ? pier.width * 0.5 : 0);
        const maxX = Math.max(pier.startX, endX) + (pier.dirX === 0 ? pier.width * 0.5 : 0);
        const minZ = Math.min(pier.startZ, endZ) - (pier.dirZ === 0 ? pier.width * 0.5 : 0);
        const maxZ = Math.max(pier.startZ, endZ) + (pier.dirZ === 0 ? pier.width * 0.5 : 0);
        pushBox(minX, pier.baseY - 0.8, minZ, maxX, pier.baseY + 0.8, maxZ, VoxelId.PIER_WOOD);
      }

      if (lm.kind === 'city') {
        const wr = lm.cityWallHalf ?? (lm.tier === 'capital' ? 42 : 34);
        const y0 = lm.baseY;
        const wallVox =
          style === 'arabic'
            ? VoxelId.SANDSTONE_BRICK
            : style === 'asian_hindu'
              ? VoxelId.RED_SANDSTONE
              : style === 'sami'
                ? VoxelId.WOOD_PINE
                : masonryVox;
        pushBox(lm.centerX - wr, y0, lm.centerZ - wr, lm.centerX + wr, y0 + 5.5, lm.centerZ - wr + 2, wallVox);
        pushBox(lm.centerX - wr, y0, lm.centerZ + wr - 2, lm.centerX + wr, y0 + 5.5, lm.centerZ + wr, wallVox);
        pushBox(lm.centerX - wr, y0, lm.centerZ - wr, lm.centerX - wr + 2, y0 + 5.5, lm.centerZ + wr, wallVox);
        pushBox(lm.centerX + wr - 2, y0, lm.centerZ - wr, lm.centerX + wr, y0 + 5.5, lm.centerZ + wr, wallVox);
        pushRgbBox(
          scratchLandmark,
          lm.centerX - 1.2, y0 + 14, lm.centerZ - 1.2,
          lm.centerX + 1.2, y0 + 21, lm.centerZ + 1.2,
          bannerR, bannerG, bannerB
        );
      }
    } else if (lm.kind === 'castle') {
      const y0 = lm.baseY;
      const cx0 = lm.centerX;
      const cz0 = lm.centerZ;
      pushBox(cx0 - 6, y0, cz0 - 6, cx0 + 6, y0 + 12, cz0 + 6, masonryVox);
      pushRgbBox(scratchLandmark, cx0 - 1.2, y0 + 12, cz0 - 1.2, cx0 + 1.2, y0 + 19.5, cz0 + 1.2, bannerR, bannerG, bannerB);
      const corners: Array<[number, number]> = [[-15, -15], [15, -15], [-15, 15], [15, 15]];
      for (const [ox, oz] of corners) {
        pushBox(cx0 + ox - 2.5, y0, cz0 + oz - 2.5, cx0 + ox + 2.5, y0 + 12, cz0 + oz + 2.5, masonryVox);
        pushBox(cx0 + ox - 2.2, y0 + 12, cz0 + oz - 2.2, cx0 + ox + 2.2, y0 + 15.5, cz0 + oz + 2.2, kingdom.theme.primaryRoof);
      }
    } else if (lm.kind === 'farm' && lm.windmill) {
      const wm = lm.windmill;
      pushBox(wm.x - 2.2, wm.baseY, wm.z - 2.2, wm.x + 2.2, wm.baseY + wm.height, wm.z + 2.2, kingdom.theme.wallPlaster);
      pushBox(wm.x - 2, wm.baseY + wm.height, wm.z - 2, wm.x + 2, wm.baseY + wm.height + 2.5, wm.z + 2, kingdom.theme.primaryRoof);
    } else if (lm.kind === 'lighthouse') {
      const y0 = lm.baseY;
      pushBox(lm.centerX - 3.2, y0, lm.centerZ - 3.2, lm.centerX + 3.2, y0 + 6, lm.centerZ + 3.2, VoxelId.WHITE_MARBLE);
      pushBox(lm.centerX - 2.6, y0 + 6, lm.centerZ - 2.6, lm.centerX + 2.6, y0 + 11.5, lm.centerZ + 2.6, kingdom.theme.primaryRoof);
      pushBox(lm.centerX - 2.2, y0 + 11.5, lm.centerZ - 2.2, lm.centerX + 2.2, y0 + 17, lm.centerZ + 2.2, VoxelId.WHITE_MARBLE);
      pushBox(lm.centerX - 1.9, y0 + 17, lm.centerZ - 1.9, lm.centerX + 1.9, y0 + 20.5, lm.centerZ + 1.9, VoxelId.BANNER_GOLD);
      pushBox(lm.centerX - 1.6, y0 + 20.5, lm.centerZ - 1.6, lm.centerX + 1.6, y0 + 23.5, lm.centerZ + 1.6, kingdom.theme.primaryRoof);
    } else if (lm.kind === 'observatory') {
      const y0 = lm.baseY;
      pushBox(lm.centerX - 5.5, y0, lm.centerZ - 5.5, lm.centerX + 5.5, y0 + 8, lm.centerZ + 5.5, VoxelId.WHITE_MARBLE);
      pushBox(lm.centerX - 4.6, y0 + 8, lm.centerZ - 4.6, lm.centerX + 4.6, y0 + 13, lm.centerZ + 4.6, VoxelId.ROOF_ROYAL_BLUE);
      pushBox(lm.centerX - 3.0, y0 + 13, lm.centerZ - 3.0, lm.centerX + 3.0, y0 + 16, lm.centerZ + 3.0, VoxelId.ROOF_ROYAL_BLUE);
    } else if (lm.kind === 'biome_poi' && lm.poiSubtype) {
      const spec = BIOME_POI_BY_ID[lm.poiSubtype];
      if (spec) {
        const y0 = lm.baseY;
        const cx0 = lm.centerX;
        const cz0 = lm.centerZ;
        const pVox = spec.lodPrimaryVoxel;
        const aVox = spec.lodAccentVoxel;
        const h = spec.lodHeight;
        switch (spec.lodShape) {
          case 'pyramid':
            pushBox(cx0 - 9.5, y0, cz0 - 9.5, cx0 + 9.5, y0 + h * 0.34, cz0 + 9.5, pVox);
            pushBox(cx0 - 6.5, y0 + h * 0.34, cz0 - 6.5, cx0 + 6.5, y0 + h * 0.68, cz0 + 6.5, pVox);
            pushBox(cx0 - 3.4, y0 + h * 0.68, cz0 - 3.4, cx0 + 3.4, y0 + h * 0.92, cz0 + 3.4, pVox);
            pushBox(cx0 - 1.6, y0 + h * 0.92, cz0 - 1.6, cx0 + 1.6, y0 + h + 1.5, cz0 + 1.6, aVox);
            break;
          case 'tower':
            pushBox(cx0 - 3.6, y0, cz0 - 3.6, cx0 + 3.6, y0 + h * 0.55, cz0 + 3.6, pVox);
            pushBox(cx0 - 2.8, y0 + h * 0.55, cz0 - 2.8, cx0 + 2.8, y0 + h * 0.88, cz0 + 2.8, pVox);
            pushBox(cx0 - 3.2, y0 + h * 0.88, cz0 - 3.2, cx0 + 3.2, y0 + h + 1.8, cz0 + 3.2, aVox);
            break;
          case 'arch':
            pushBox(cx0 - 8.0, y0, cz0 - 2.4, cx0 - 4.2, y0 + h * 0.82, cz0 + 2.4, pVox);
            pushBox(cx0 + 4.2, y0, cz0 - 2.4, cx0 + 8.0, y0 + h * 0.82, cz0 + 2.4, pVox);
            pushBox(cx0 - 9.2, y0 + h * 0.78, cz0 - 2.6, cx0 + 9.2, y0 + h, cz0 + 2.6, aVox);
            break;
          case 'tree':
            pushBox(cx0 - 3.2, y0, cz0 - 3.2, cx0 + 3.2, y0 + h * 0.55, cz0 + 3.2, pVox);
            pushBox(cx0 - 9.5, y0 + h * 0.48, cz0 - 9.5, cx0 + 9.5, y0 + h * 0.86, cz0 + 9.5, aVox);
            pushBox(cx0 - 6.0, y0 + h * 0.84, cz0 - 6.0, cx0 + 6.0, y0 + h + 1.2, cz0 + 6.0, aVox);
            break;
          case 'pool':
            pushBox(cx0 - 8.5, y0, cz0 - 8.5, cx0 + 8.5, y0 + 2.2, cz0 + 8.5, pVox);
            pushBox(cx0 - 5.5, y0 + 1.0, cz0 - 5.5, cx0 + 5.5, y0 + 3.2, cz0 + 5.5, aVox);
            pushBox(cx0 - 7.0, y0 + 2.0, cz0 - 7.0, cx0 - 4.5, y0 + Math.max(8, h), cz0 - 4.5, aVox);
            break;
          case 'pavilion':
            pushBox(cx0 - 6.5, y0, cz0 - 6.5, cx0 + 6.5, y0 + h * 0.45, cz0 + 6.5, pVox);
            pushBox(cx0 - 7.8, y0 + h * 0.45, cz0 - 7.8, cx0 + 7.8, y0 + h * 0.72, cz0 + 7.8, aVox);
            pushBox(cx0 - 4.6, y0 + h * 0.72, cz0 - 4.6, cx0 + 4.6, y0 + h, cz0 + 4.6, aVox);
            break;
          case 'citadel':
            pushBox(cx0 - 9.0, y0, cz0 - 9.0, cx0 + 9.0, y0 + h * 0.52, cz0 + 9.0, pVox);
            pushBox(cx0 - 5.0, y0 + h * 0.52, cz0 - 5.0, cx0 + 5.0, y0 + h * 0.88, cz0 + 5.0, pVox);
            pushBox(cx0 - 5.8, y0 + h * 0.88, cz0 - 5.8, cx0 + 5.8, y0 + h + 1.6, cz0 + 5.8, aVox);
            break;
          case 'monolith':
            pushBox(cx0 - 3.6, y0, cz0 - 3.6, cx0 + 3.6, y0 + h * 0.65, cz0 + 3.6, pVox);
            pushBox(cx0 - 2.4, y0 + h * 0.65, cz0 - 2.4, cx0 + 2.4, y0 + h, cz0 + 2.4, aVox);
            break;
          case 'ship':
            pushBox(cx0 - 10.5, y0, cz0 - 3.5, cx0 + 10.5, y0 + 4.5, cz0 + 3.5, pVox);
            pushBox(cx0 - 1.2, y0 + 4.5, cz0 - 1.2, cx0 + 1.2, y0 + h, cz0 + 1.2, pVox);
            pushBox(cx0 - 4.5, y0 + 6.0, cz0 - 1.5, cx0 + 4.5, y0 + h * 0.85, cz0 + 1.5, aVox);
            break;
          case 'barn':
          default:
            pushBox(cx0 - 7.5, y0, cz0 - 5.5, cx0 + 7.5, y0 + h * 0.62, cz0 + 5.5, pVox);
            pushBox(cx0 - 8.2, y0 + h * 0.62, cz0 - 6.2, cx0 + 8.2, y0 + h, cz0 + 6.2, aVox);
            break;
        }
      }
    }

    const geom = scratchLandmark.toBufferGeometry(false);
    if (!geom) return null;

    const mesh = new THREE.Mesh(geom, this.terrainMat);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    mesh.frustumCulled = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }

  private disposeTile(tile: VistaTileEntry): void {
    if (tile.terrainMesh) {
      this.terrainTileGroup.remove(tile.terrainMesh);
      tile.terrainMesh.geometry.dispose();
      tile.terrainMesh = null;
    }
    if (tile.waterMesh) {
      this.terrainTileGroup.remove(tile.waterMesh);
      tile.waterMesh.geometry.dispose();
      tile.waterMesh = null;
    }
  }

  private disposeAllTiles(): void {
    for (const tile of this.tiles.values()) {
      this.disposeTile(tile);
    }
    this.tiles.clear();
    this.pendingTiles.clear();
  }

  private disposeLandmarkLods(): void {
    for (const entry of this.landmarkLods.values()) {
      this.landmarkLodGroup.remove(entry.mesh);
      entry.mesh.geometry.dispose();
    }
    this.landmarkLods.clear();
    this.pendingLandmarks.clear();
  }

  public reset(): void {
    this.disposeAllTiles();
    this.disposeLandmarkLods();
    this.activeDetailedIds.clear();
    this.lastSnapX = Number.NaN;
    this.lastSnapZ = Number.NaN;
  }

  public dispose(): void {
    this.reset();
  }
}

function pushQuad(
  buf: GrowableMeshBuffer,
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
): void {
  buf.ensureCapacity(4, 6);
  const base = buf.vertCount;
  buf.pushVertex(ax, ay, az, nx, ny, nz, r, g, b);
  buf.pushVertex(bx, by, bz, nx, ny, nz, r, g, b);
  buf.pushVertex(cx, cy, cz, nx, ny, nz, r, g, b);
  buf.pushVertex(dx, dy, dz, nx, ny, nz, r, g, b);
  buf.pushQuadIndices(base, base + 1, base + 2, base + 3);
}

function pushRgbBox(
  buf: GrowableMeshBuffer,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  r: number,
  g: number,
  b: number
): void {
  pushQuad(buf, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, r, g, b);
  pushQuad(buf, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, r * 0.84, g * 0.84, b * 0.84);
  pushQuad(buf, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, r * 0.78, g * 0.78, b * 0.78);
  pushQuad(buf, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, r * 0.88, g * 0.88, b * 0.88);
  pushQuad(buf, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, r * 0.72, g * 0.72, b * 0.72);
}
