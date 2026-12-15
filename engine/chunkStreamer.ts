import * as THREE from 'three';
import { CHUNK_HEIGHT, CHUNK_SIZE, isVoxelOpaque, NEAR_CHUNK_RADIUS } from '../constants';
import {
  ChimneyAnchor,
  LandmarkDescriptor,
  LanternAnchor,
  VoxelId,
  WaterfallMistAnchor,
  WindmillBlueprint,
} from '../types';
import { buildChunkMeshes } from './chunkMesher';
import { GeneratedChunkData, WorldGenerator } from './worldGen';

export interface LoadedChunk {
  cx: number;
  cz: number;
  data: GeneratedChunkData;
  group: THREE.Group;
  opaqueMesh: THREE.Mesh | null;
  emissiveMesh: THREE.Mesh | null;
  waterMesh: THREE.Mesh | null;
}

export interface ChunkAnchorSnapshot {
  lanterns: LanternAnchor[];
  chimneys: ChimneyAnchor[];
  windmills: WindmillBlueprint[];
  waterfalls: WaterfallMistAnchor[];
  landmarks: LandmarkDescriptor[];
}

interface ChunkQueueItem {
  cx: number;
  cz: number;
  priority: number;
}

// Shadow camera covers ±68m (~4.25 chunks); casting shadows beyond 5 chunks (80m) wastes shadow pass draw calls
const SHADOW_CAST_RADIUS_CHUNKS_SQ = 5 * 5;
const KEY_BIAS = 0x200000;
const KEY_STRIDE = 0x400000;

export function packChunkKey(cx: number, cz: number): number {
  return (cx + KEY_BIAS) * KEY_STRIDE + (cz + KEY_BIAS);
}

/**
 * Manages volumetric 16x168x16 chunk streaming with:
 * - Zero-allocation integer chunk keys
 * - Camera-frustum + distance prioritized build queue
 * - Adaptive millisecond frame-time chunk budgeting
 * - Dynamic distance-culled shadow casting (<= 80m)
 * - Static matrix freezing (matrixAutoUpdate = false)
 * - O(1) voxel & surface-height queries on loaded chunks
 */
export class ChunkStreamingManager {
  public readonly group = new THREE.Group();
  public anchorsDirty = true;

  private readonly loaded = new Map<number, LoadedChunk>();
  private queue: ChunkQueueItem[] = [];
  private readonly remeshQueue = new Set<number>();
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;

  private readonly terrainMaterial: THREE.MeshStandardMaterial;
  private readonly emissiveMaterial: THREE.MeshStandardMaterial;
  private readonly waterMaterial: THREE.MeshStandardMaterial;
  private readonly isSoftwareGl: boolean;

  constructor(
    scene: THREE.Scene,
    terrainMaterial: THREE.MeshStandardMaterial,
    emissiveMaterial: THREE.MeshStandardMaterial,
    waterMaterial: THREE.MeshStandardMaterial,
    isSoftwareGl: boolean
  ) {
    this.terrainMaterial = terrainMaterial;
    this.emissiveMaterial = emissiveMaterial;
    this.waterMaterial = waterMaterial;
    this.isSoftwareGl = isSoftwareGl;
    this.group.matrixAutoUpdate = false;
    this.group.updateMatrix();
    scene.add(this.group);
  }

  public get size(): number {
    return this.loaded.size;
  }

  public getVoxelAtWorld(wx: number, y: number, wz: number): number | null {
    if (y < 0 || y >= CHUNK_HEIGHT) return null;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.loaded.get(packChunkKey(cx, cz));
    if (!chunk) return null;
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    return chunk.data.voxels[lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE];
  }

  /**
   * O(1) ground/bridge surface height lookup directly from loaded chunk data (zero noise calls).
   */
  public getLoadedSurfaceHeight(ix: number, iz: number): number | null {
    const cx = Math.floor(ix / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    const chunk = this.loaded.get(packChunkKey(cx, cz));
    if (!chunk) return null;
    const lx = ix - cx * CHUNK_SIZE;
    const lz = iz - cz * CHUNK_SIZE;
    return chunk.data.surfaceHeights[lx + lz * CHUNK_SIZE];
  }

  public loadChunkSync(cx: number, cz: number, worldGen: WorldGenerator): void {
    const key = packChunkKey(cx, cz);
    if (this.loaded.has(key)) return;

    const data = worldGen.generateChunk(cx, cz);
    const meshes = buildChunkMeshes(data, worldGen, (wx, y, wz) =>
      this.getVoxelAtWorld(wx, y, wz)
    );

    const group = new THREE.Group();
    group.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
    group.matrixAutoUpdate = false;
    group.updateMatrix();

    const dx = Number.isFinite(this.lastCenterCx) ? cx - this.lastCenterCx : 0;
    const dz = Number.isFinite(this.lastCenterCz) ? cz - this.lastCenterCz : 0;
    const shouldCastShadow =
      !this.isSoftwareGl && dx * dx + dz * dz <= SHADOW_CAST_RADIUS_CHUNKS_SQ;

    let opaqueMesh: THREE.Mesh | null = null;
    if (meshes.opaqueGeometry) {
      opaqueMesh = new THREE.Mesh(meshes.opaqueGeometry, this.terrainMaterial);
      opaqueMesh.castShadow = shouldCastShadow;
      opaqueMesh.receiveShadow = !this.isSoftwareGl;
      opaqueMesh.matrixAutoUpdate = false;
      opaqueMesh.updateMatrix();
      group.add(opaqueMesh);
    }

    let emissiveMesh: THREE.Mesh | null = null;
    if (meshes.emissiveGeometry) {
      emissiveMesh = new THREE.Mesh(meshes.emissiveGeometry, this.emissiveMaterial);
      emissiveMesh.castShadow = false;
      emissiveMesh.receiveShadow = false;
      emissiveMesh.matrixAutoUpdate = false;
      emissiveMesh.updateMatrix();
      group.add(emissiveMesh);
    }

    let waterMesh: THREE.Mesh | null = null;
    if (meshes.waterGeometry) {
      waterMesh = new THREE.Mesh(meshes.waterGeometry, this.waterMaterial);
      waterMesh.castShadow = false;
      waterMesh.receiveShadow = !this.isSoftwareGl;
      waterMesh.matrixAutoUpdate = false;
      waterMesh.updateMatrix();
      group.add(waterMesh);
    }

    this.group.add(group);
    const createdEntry: LoadedChunk = {
      cx,
      cz,
      data,
      group,
      opaqueMesh,
      emissiveMesh,
      waterMesh,
    };
    this.loaded.set(key, createdEntry);
    this.anchorsDirty = true;

    // Repair any already-loaded cardinal neighbor whose boundary faces may have been culled
    // before this chunk's caves, mine tunnels, or carved landmarks were available.
    const nearPlayer =
      !Number.isFinite(this.lastCenterCx) ||
      dx * dx + dz * dz <= 4 * 4;
    const neighborSpecs: ReadonlyArray<readonly [number, number, 'W' | 'E' | 'N' | 'S']> = [
      [cx - 1, cz, 'W'],
      [cx + 1, cz, 'E'],
      [cx, cz - 1, 'N'],
      [cx, cz + 1, 'S'],
    ];
    for (let i = 0; i < neighborSpecs.length; i++) {
      const [ncx, ncz, side] = neighborSpecs[i];
      const nKey = packChunkKey(ncx, ncz);
      const neighbor = this.loaded.get(nKey);
      if (!neighbor) continue;
      if (!this.needsBorderRemesh(neighbor, createdEntry, side)) continue;
      if (nearPlayer) {
        this.remeshQueue.delete(nKey);
        this.remeshChunk(neighbor, worldGen);
      } else {
        this.remeshQueue.add(nKey);
      }
    }
  }

  /**
   * Scans the single 16-wide touching border strip between an already-loaded neighbor chunk
   * and a newly loaded chunk to detect whether any face culling or border-attached prop
   * (cave/mine openings, water cascades, crystals, sconces, rails, fences) needs a seamless remesh.
   */
  private needsBorderRemesh(
    neighbor: LoadedChunk,
    newlyLoaded: LoadedChunk,
    side: 'W' | 'E' | 'N' | 'S'
  ): boolean {
    const nVox = neighbor.data.voxels;
    const lVox = newlyLoaded.data.voxels;
    const strideY = CHUNK_SIZE * CHUNK_SIZE;
    const maxY = Math.min(
      CHUNK_HEIGHT - 1,
      Math.max(neighbor.data.maxY ?? 0, newlyLoaded.data.maxY ?? 0) + 1
    );

    const isBorderSensitiveProp = (v: number): boolean =>
      v === VoxelId.MINE_RAIL ||
      v === VoxelId.FENCE_WOOD ||
      v === VoxelId.TORCH_SCONCE ||
      v === VoxelId.CRYSTAL ||
      v === VoxelId.CRYSTAL_AMETHYST;

    for (let y = 1; y <= maxY; y++) {
      const yOff = y * strideY;
      for (let t = 0; t < CHUNK_SIZE; t++) {
        let nIdx: number;
        let lIdx: number;
        if (side === 'W') {
          // neighbor is at cx-1 (its east edge lx=15 touches newlyLoaded west edge lx=0)
          nIdx = yOff + t * CHUNK_SIZE + (CHUNK_SIZE - 1);
          lIdx = yOff + t * CHUNK_SIZE;
        } else if (side === 'E') {
          // neighbor is at cx+1 (its west edge lx=0 touches newlyLoaded east edge lx=15)
          nIdx = yOff + t * CHUNK_SIZE;
          lIdx = yOff + t * CHUNK_SIZE + (CHUNK_SIZE - 1);
        } else if (side === 'N') {
          // neighbor is at cz-1 (its south edge lz=15 touches newlyLoaded north edge lz=0)
          nIdx = yOff + (CHUNK_SIZE - 1) * CHUNK_SIZE + t;
          lIdx = yOff + t;
        } else {
          // neighbor is at cz+1 (its north edge lz=0 touches newlyLoaded south edge lz=15)
          nIdx = yOff + t;
          lIdx = yOff + (CHUNK_SIZE - 1) * CHUNK_SIZE + t;
        }

        const oldV = nVox[nIdx];
        const newV = lVox[lIdx];
        if (oldV === VoxelId.AIR) continue;

        if (isVoxelOpaque(oldV)) {
          if (!isVoxelOpaque(newV)) return true;
        } else if (oldV === VoxelId.WATER) {
          if (newV !== VoxelId.WATER && !isVoxelOpaque(newV)) return true;
        } else if (isBorderSensitiveProp(oldV)) {
          return true;
        }
      }
    }
    return false;
  }

  private remeshChunk(entry: LoadedChunk, worldGen: WorldGenerator): void {
    const meshes = buildChunkMeshes(entry.data, worldGen, (wx, y, wz) =>
      this.getVoxelAtWorld(wx, y, wz)
    );

    const dx = Number.isFinite(this.lastCenterCx) ? entry.cx - this.lastCenterCx : 0;
    const dz = Number.isFinite(this.lastCenterCz) ? entry.cz - this.lastCenterCz : 0;
    const shouldCastShadow =
      !this.isSoftwareGl && dx * dx + dz * dz <= SHADOW_CAST_RADIUS_CHUNKS_SQ;

    if (entry.opaqueMesh) {
      entry.group.remove(entry.opaqueMesh);
      entry.opaqueMesh.geometry.dispose();
      entry.opaqueMesh = null;
    }
    if (meshes.opaqueGeometry) {
      const m = new THREE.Mesh(meshes.opaqueGeometry, this.terrainMaterial);
      m.castShadow = shouldCastShadow;
      m.receiveShadow = !this.isSoftwareGl;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      entry.group.add(m);
      entry.opaqueMesh = m;
    }

    if (entry.emissiveMesh) {
      entry.group.remove(entry.emissiveMesh);
      entry.emissiveMesh.geometry.dispose();
      entry.emissiveMesh = null;
    }
    if (meshes.emissiveGeometry) {
      const m = new THREE.Mesh(meshes.emissiveGeometry, this.emissiveMaterial);
      m.castShadow = false;
      m.receiveShadow = false;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      entry.group.add(m);
      entry.emissiveMesh = m;
    }

    if (entry.waterMesh) {
      entry.group.remove(entry.waterMesh);
      entry.waterMesh.geometry.dispose();
      entry.waterMesh = null;
    }
    if (meshes.waterGeometry) {
      const m = new THREE.Mesh(meshes.waterGeometry, this.waterMaterial);
      m.castShadow = false;
      m.receiveShadow = !this.isSoftwareGl;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      entry.group.add(m);
      entry.waterMesh = m;
    }
  }

  public refreshQueue(
    pcx: number,
    pcz: number,
    forwardX = 0,
    forwardZ = 1
  ): void {
    this.lastCenterCx = pcx;
    this.lastCenterCz = pcz;

    const r = NEAR_CHUNK_RADIUS;
    const maxDist2 = (r + 0.5) * (r + 0.5);
    const unloadDist2 = (r + 2.2) * (r + 2.2);

    // 1. Unload far chunks & dynamically cull shadow casting outside the ±68m shadow frustum
    for (const [key, entry] of this.loaded.entries()) {
      const dx = entry.cx - pcx;
      const dz = entry.cz - pcz;
      const d2 = dx * dx + dz * dz;
      if (d2 > unloadDist2) {
        this.disposeChunkEntry(entry);
        this.loaded.delete(key);
        this.remeshQueue.delete(key);
        this.anchorsDirty = true;
      } else if (!this.isSoftwareGl && entry.opaqueMesh) {
        const wantShadow = d2 <= SHADOW_CAST_RADIUS_CHUNKS_SQ;
        if (entry.opaqueMesh.castShadow !== wantShadow) {
          entry.opaqueMesh.castShadow = wantShadow;
        }
      }
    }

    // 2. Build camera-frustum & distance prioritized queue of missing chunks
    const nextQueue: ChunkQueueItem[] = [];
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > maxDist2) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        if (this.loaded.has(packChunkKey(cx, cz))) continue;

        let priority: number;
        if (d2 <= 4) {
          // Immediate 3x3..5x5 surroundings around player always build first
          priority = d2 * 0.25;
        } else {
          const dist = Math.sqrt(d2);
          const dot = (dx * forwardX + dz * forwardZ) / dist;
          // Prioritize chunks inside the forward viewing cone (~40% faster perceived pop-in)
          const frustumWeight = dot > 0.2 ? 0.62 : dot > -0.2 ? 0.92 : 1.28;
          priority = dist * frustumWeight;
        }
        nextQueue.push({ cx, cz, priority });
      }
    }
    nextQueue.sort((a, b) => a.priority - b.priority);
    this.queue = nextQueue;
  }

  /**
   * Time-sliced chunk builder: builds up to `maxChunks` within `budgetMs` per frame
   * (always builds at least 1 chunk when queued so streaming never stalls).
   */
  public stepBuild(
    worldGen: WorldGenerator,
    budgetMs = 4.5,
    maxChunks = 4
  ): number {
    if (this.queue.length === 0 && this.remeshQueue.size === 0) return 0;
    const start = performance.now();
    let built = 0;

    // 1. Drain any pending border-seam remeshes first so caves & mines stay watertight
    if (this.remeshQueue.size > 0) {
      for (const rKey of Array.from(this.remeshQueue)) {
        if (built > 0 && performance.now() - start >= budgetMs) break;
        this.remeshQueue.delete(rKey);
        const entry = this.loaded.get(rKey);
        if (!entry) continue;
        this.remeshChunk(entry, worldGen);
        built++;
        if (built >= maxChunks) break;
      }
    }

    // 2. Stream new chunks in priority order
    while (this.queue.length > 0 && built < maxChunks) {
      if (built > 0 && performance.now() - start >= budgetMs) break;
      const next = this.queue.shift()!;
      if (this.loaded.has(packChunkKey(next.cx, next.cz))) continue;
      this.loadChunkSync(next.cx, next.cz, worldGen);
      built++;
    }

    return built;
  }

  public collectActiveAnchors(): ChunkAnchorSnapshot {
    this.anchorsDirty = false;
    const lanterns: LanternAnchor[] = [];
    const chimneys: ChimneyAnchor[] = [];
    const windmills: WindmillBlueprint[] = [];
    const waterfalls: WaterfallMistAnchor[] = [];
    const landmarkMap = new Map<string, LandmarkDescriptor>();
    const windmillSeen = new Set<string>();
    const waterfallSeen = new Set<string>();

    for (const entry of this.loaded.values()) {
      const d = entry.data;
      if (d.lanterns.length) {
        for (let i = 0; i < d.lanterns.length; i++) lanterns.push(d.lanterns[i]);
      }
      if (d.chimneys.length) {
        for (let i = 0; i < d.chimneys.length; i++) chimneys.push(d.chimneys[i]);
      }
      if (d.waterfalls && d.waterfalls.length) {
        for (let i = 0; i < d.waterfalls.length; i++) {
          const wf = d.waterfalls[i];
          const wKey = `${Math.round(wf.x)},${Math.round(wf.z)}`;
          if (!waterfallSeen.has(wKey)) {
            waterfallSeen.add(wKey);
            waterfalls.push(wf);
          }
        }
      }
      for (let i = 0; i < d.windmills.length; i++) {
        const wm = d.windmills[i];
        const key = `${wm.x},${wm.z}`;
        if (!windmillSeen.has(key)) {
          windmillSeen.add(key);
          windmills.push(wm);
        }
      }
      for (let i = 0; i < d.landmarksInChunk.length; i++) {
        const lm = d.landmarksInChunk[i];
        landmarkMap.set(lm.id, lm);
      }
    }

    return {
      lanterns,
      chimneys,
      windmills,
      waterfalls,
      landmarks: Array.from(landmarkMap.values()),
    };
  }

  private disposeChunkEntry(entry: LoadedChunk): void {
    this.group.remove(entry.group);
    if (entry.opaqueMesh) entry.opaqueMesh.geometry.dispose();
    if (entry.emissiveMesh) entry.emissiveMesh.geometry.dispose();
    if (entry.waterMesh) entry.waterMesh.geometry.dispose();
  }

  public clearAll(): void {
    for (const entry of this.loaded.values()) {
      this.disposeChunkEntry(entry);
    }
    this.loaded.clear();
    this.queue = [];
    this.remeshQueue.clear();
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
    this.anchorsDirty = true;
  }

  public dispose(): void {
    this.clearAll();
  }
}
