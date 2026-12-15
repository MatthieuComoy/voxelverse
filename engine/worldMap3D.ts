import * as THREE from 'three';
import { HERALDRY_PALETTES, KINGDOM_SECTOR_SIZE, SEA_LEVEL, VOXEL_PALETTE } from '../constants';
import {
  BiomeId,
  KingdomDescriptor,
  LandmarkDescriptor,
  MapOverlaySnapshot,
  ProjectedKingdomLabel,
  ProjectedMapMarker,
  ProjectedQuestPin,
  ProjectedRegionLabel,
  QuestRecord,
  VoxelId,
} from '../types';
import {
  ECONOMY_LABELS_I18N,
  Language,
  translateKingdomCrest,
  translateKingdomMotto,
  translateKingdomName,
  UI_STRINGS,
} from '../i18n';
import { BIOME_POI_BY_ID } from './biomePoiCatalog';
import { ExploredAnchor, ExplorationTracker } from './explorationTracker';
import { toKingdomCrestData } from './kingdoms';
import { hash2D, smoothstep } from './noise';
import { ProceduralRegion } from './regions';
import { WorldGenerator } from './worldGen';

const TILE_CELLS = 12; // 12x12 cells per fixed world-space tile (144 cells across all LOD tiers)
const TILE_STRIDE = TILE_CELLS + 2; // +1 cell border ring on each side for seamless inter-tile skirts
const FRAME_BUILD_BUDGET_MS = 2.6; // Strict per-frame budget so panning & zooming stay locked at 60fps
const MAP_Y_SCALE = 1.32; // Expressive vertical relief like Cube World's 3D map

export const MAP_MIN_DISTANCE = 325; // Matches previous 50% zoom level — no need to zoom closer
export const MAP_MAX_DISTANCE = 3200; // Full kingdom strategic view (>2400m kingdom span in viewport)
const DEFAULT_DISTANCE = 520;
const LOG_ZOOM_SPAN = Math.log(MAP_MAX_DISTANCE / MAP_MIN_DISTANCE);

export type MapLodLevel = 0 | 1 | 2;

interface LodConfig {
  level: MapLodLevel;
  step: number;
  tileWorldSize: number;
  tileHalfDiag: number;
  streamTileRadius: number;
  streamRadiusWorld: number;
  cacheMax: number;
  maxExploredPerFrame: number;
  maxFogPerFrame: number;
  initialRiseOffset: number;
  cloudFreqA: number;
  cloudFreqB: number;
  borderEdgeWidth: number;
  borderEdgeMin: number;
  borderEdgeSpan: number;
  borderInteriorTint: number;
  landmarkScale: number;
  skipRoadAndLandmarkPolys: boolean;
  treeBumpScale: number;
}

const LOD_CONFIGS: readonly [LodConfig, LodConfig, LodConfig] = [
  {
    level: 0,
    step: 8,
    tileWorldSize: TILE_CELLS * 8, // 96m
    tileHalfDiag: TILE_CELLS * 8 * 0.72,
    streamTileRadius: 8, // ~802m radius
    streamRadiusWorld: (8 + 0.35) * TILE_CELLS * 8,
    cacheMax: 280,
    maxExploredPerFrame: 3,
    maxFogPerFrame: 8,
    initialRiseOffset: -5.5,
    cloudFreqA: 0.021,
    cloudFreqB: 0.036,
    borderEdgeWidth: 28,
    borderEdgeMin: 0.14,
    borderEdgeSpan: 0.38,
    borderInteriorTint: 0.05,
    landmarkScale: 1.0,
    skipRoadAndLandmarkPolys: false,
    treeBumpScale: 1.0,
  },
  {
    level: 1,
    step: 20,
    tileWorldSize: TILE_CELLS * 20, // 240m
    tileHalfDiag: TILE_CELLS * 20 * 0.72,
    streamTileRadius: 7, // ~1,764m radius
    streamRadiusWorld: (7 + 0.35) * TILE_CELLS * 20,
    cacheMax: 220,
    maxExploredPerFrame: 4,
    maxFogPerFrame: 10,
    initialRiseOffset: -9.0,
    cloudFreqA: 0.011,
    cloudFreqB: 0.019,
    borderEdgeWidth: 46,
    borderEdgeMin: 0.18,
    borderEdgeSpan: 0.42,
    borderInteriorTint: 0.075,
    landmarkScale: 1.24,
    skipRoadAndLandmarkPolys: false,
    treeBumpScale: 0.45,
  },
  {
    level: 2,
    step: 48,
    tileWorldSize: TILE_CELLS * 48, // 576m
    tileHalfDiag: TILE_CELLS * 48 * 0.72,
    streamTileRadius: 6, // ~3,658m radius (>3 kingdoms across!)
    streamRadiusWorld: (6 + 0.35) * TILE_CELLS * 48,
    cacheMax: 170,
    maxExploredPerFrame: 5,
    maxFogPerFrame: 12,
    initialRiseOffset: -14.0,
    cloudFreqA: 0.0052,
    cloudFreqB: 0.0088,
    borderEdgeWidth: 82,
    borderEdgeMin: 0.24,
    borderEdgeSpan: 0.48,
    borderInteriorTint: 0.11,
    landmarkScale: 1.75,
    skipRoadAndLandmarkPolys: true,
    treeBumpScale: 0,
  },
];

interface MapTile {
  key: string;
  lod: MapLodLevel;
  tx: number;
  tz: number;
  centerX: number;
  centerZ: number;
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh | null;
  isPureFog: boolean;
  dirty: boolean;
  reveal: number;
  lastUsedFrame: number;
}

interface CachedLandmarkEntry {
  id: string;
  kind: LandmarkDescriptor['kind'];
  tier: LandmarkDescriptor['tier'];
  mesh: THREE.Mesh;
  x: number;
  z: number;
  lastUsedFrame: number;
}

function tileKey(tx: number, tz: number): string {
  return `${tx},${tz}`;
}

function srgbToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

function getVoxelLinearRgb(vox: VoxelId, jitter = 0): [number, number, number] {
  const p = VOXEL_PALETTE[vox];
  return [
    srgbToLinear(p[0] + jitter),
    srgbToLinear(p[1] + jitter),
    srgbToLinear(p[2] + jitter),
  ];
}

function pushQuad(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  nx: number,
  ny: number,
  nz: number,
  r: number,
  g: number,
  b: number
): void {
  const base = pos.length / 3;
  pos.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  for (let i = 0; i < 4; i++) {
    norm.push(nx, ny, nz);
    col.push(r, g, b);
  }
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushBox(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  cx: number,
  yMin: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  r: number,
  g: number,
  b: number
): void {
  const x0 = cx - w * 0.5;
  const x1 = cx + w * 0.5;
  const y0 = yMin;
  const y1 = yMin + h;
  const z0 = cz - d * 0.5;
  const z1 = cz + d * 0.5;

  // Top (+Y)
  pushQuad(pos, norm, col, idx, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, r * 1.05, g * 1.05, b * 1.05);
  // Front (+Z)
  pushQuad(pos, norm, col, idx, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, r * 0.88, g * 0.88, b * 0.88);
  // Back (-Z)
  pushQuad(pos, norm, col, idx, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, r * 0.82, g * 0.82, b * 0.82);
  // Right (+X)
  pushQuad(pos, norm, col, idx, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, r * 0.93, g * 0.93, b * 0.93);
  // Left (-X)
  pushQuad(pos, norm, col, idx, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, r * 0.78, g * 0.78, b * 0.78);
}

const SHALLOW_WATER_RGB: [number, number, number] = [
  srgbToLinear(0.18),
  srgbToLinear(0.69),
  srgbToLinear(0.89),
];
const DEEP_SEA_RGB: [number, number, number] = [
  srgbToLinear(0.08),
  srgbToLinear(0.36),
  srgbToLinear(0.68),
];
const CLIFF_PAL_RGB: [number, number, number] = getVoxelLinearRgb(VoxelId.CLIFF_STONE);

/**
 * Interactive Cube World-style 3D Voxel World Map Diorama.
 * Streams a 3-tier multi-LOD pyramid of fixed world-space 12x12 tiles within a strict
 * per-frame budget, scaling seamlessly from detailed town views (325m) to full-kingdom panoramas (3200m).
 */
export class WorldMap3D {
  private readonly scene = new THREE.Scene();
  private readonly fog: THREE.FogExp2;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly beaconGroup = new THREE.Group();
  private readonly beaconArrow: THREE.Mesh;
  private readonly beaconRing: THREE.Mesh;

  // 3-tier multi-LOD world-space tile pyramid + cached per-landmark miniature 3D meshes
  private readonly lodGroups: [THREE.Group, THREE.Group, THREE.Group] = [
    new THREE.Group(),
    new THREE.Group(),
    new THREE.Group(),
  ];
  private readonly tilesByLod: [Map<string, MapTile>, Map<string, MapTile>, Map<string, MapTile>] = [
    new Map(),
    new Map(),
    new Map(),
  ];
  private activeLod: MapLodLevel = 0;
  private fallbackLod: MapLodLevel | null = null;
  private fallbackTimer = 0;

  private readonly landmarkMeshes = new Map<string, CachedLandmarkEntry>();
  private pendingTileQueue: Array<{ tx: number; tz: number; key: string; prioritySq: number }> = [];
  private lastQueueLod: MapLodLevel | -1 = -1;
  private lastQueueCenterTx = Number.NaN;
  private lastQueueCenterTz = Number.NaN;
  private lastQueueLeadTx = Number.NaN;
  private lastQueueLeadTz = Number.NaN;
  private frameCounter = 0;

  private lastBuildSeed = -1;
  private lastExplorationVersion = -1;
  private showBorders = true;

  // Reusable scratch buffers for tile generation (zero per-tile typed-array allocations!)
  private readonly scratchHeights = new Float32Array(TILE_STRIDE * TILE_STRIDE);
  private readonly scratchColR = new Float32Array(TILE_CELLS * TILE_CELLS);
  private readonly scratchColG = new Float32Array(TILE_CELLS * TILE_CELLS);
  private readonly scratchColB = new Float32Array(TILE_CELLS * TILE_CELLS);
  private readonly scratchIsWater = new Uint8Array(TILE_CELLS * TILE_CELLS);
  private readonly scratchIsDeepSea = new Uint8Array(TILE_CELLS * TILE_CELLS);
  private readonly scratchWaterY = new Float32Array(TILE_CELLS * TILE_CELLS);
  private readonly scratchWaterKind = new Uint8Array(TILE_CELLS * TILE_CELLS);
  private readonly scratchIsFog = new Uint8Array(TILE_CELLS * TILE_CELLS);

  // Cached per-frame spatial lookups to avoid redundant sector/column work during smooth pan
  private lastQueryKey = '';
  private cachedNearbyLandmarks: LandmarkDescriptor[] = [];
  private cachedNearbyRegions: ProceduralRegion[] = [];
  private cachedNearbyKingdoms: KingdomDescriptor[] = [];
  private lastCenterSampleKey = '';
  private cachedCenterCol: { height: number; biome: BiomeId; seaFactor: number } | null = null;
  private cachedCenterRegion: ProceduralRegion | null = null;
  private cachedCenterKingdom: KingdomDescriptor | null = null;
  private lastPlayerSampleKey = '';
  private cachedPlayerGround = SEA_LEVEL;
  private readonly heightCache = new Map<string, number>();

  // Smooth damped orbital camera state
  private targetX = 0;
  private targetZ = 0;
  private desiredTargetX = 0;
  private desiredTargetZ = 0;
  private targetY = SEA_LEVEL * MAP_Y_SCALE;

  private yaw = 0.42;
  private desiredYaw = 0.42;
  private pitch = 0.98;
  private desiredPitch = 0.98;
  private distance = DEFAULT_DISTANCE;
  private desiredDistance = DEFAULT_DISTANCE;

  private elapsed = 0;
  private readonly projVec = new THREE.Vector3();
  private readonly projFwd = new THREE.Vector3();

  constructor(width: number, height: number) {
    const skyBg = new THREE.Color('#84c2ee');
    this.scene.background = skyBg;
    this.fog = new THREE.FogExp2('#8cc8f2', 0.00042);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 12, 11000);

    // Crisp Cube World cartographic lighting
    const hemi = new THREE.HemisphereLight('#c4e7ff', '#4b5c48', 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff4dd', 2.05);
    sun.position.set(220, 340, 170);
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#9ad0ff', 0.45);
    rim.position.set(-200, 140, -190);
    this.scene.add(rim);

    // Attach all 3 LOD tile pyramid groups (only activeLod + optional fallbackLod are visible)
    this.lodGroups[0].visible = true;
    this.lodGroups[1].visible = false;
    this.lodGroups[2].visible = false;
    this.scene.add(this.lodGroups[0], this.lodGroups[1], this.lodGroups[2]);

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: false,
    });

    this.waterMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });

    // 3D Traveler Beacon (floating golden voxel chevron + ring on terrain)
    const arrowGeo = new THREE.ConeGeometry(4.2, 10.5, 4);
    arrowGeo.rotateX(Math.PI); // Point downward onto the terrain
    const arrowMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    this.beaconArrow = new THREE.Mesh(arrowGeo, arrowMat);
    this.beaconArrow.position.y = 9.5;
    this.beaconGroup.add(this.beaconArrow);

    const ringGeo = new THREE.RingGeometry(4.8, 7.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#fde68a',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.beaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.beaconRing.position.y = 1.4;
    this.beaconGroup.add(this.beaconRing);

    this.scene.add(this.beaconGroup);
  }

  public onResize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public invalidate(): void {
    this.lastBuildSeed = -1;
    this.lastExplorationVersion = -1;
    this.disposeAllTilesAndLandmarks();
    this.resetSpatialCaches();
  }

  public toggleShowBorders(): boolean {
    this.showBorders = !this.showBorders;
    // Mark explored terrain tiles dirty across all 3 LODs so existing meshes stay visible while refreshing smoothly!
    for (let lod = 0; lod < 3; lod++) {
      for (const tile of this.tilesByLod[lod].values()) {
        if (!tile.isPureFog) {
          tile.dirty = true;
        }
      }
    }
    this.lastQueueCenterTx = Number.NaN;
    this.lastQueueCenterTz = Number.NaN;
    return this.showBorders;
  }

  public getDiagnostics(): {
    activeLod: MapLodLevel;
    distance: number;
    zoomLevel: number;
    visibleTilesInActiveLod: number;
    cachedTilesTotal: number;
    visibleLandmarkMeshes: number;
    streamRadiusWorld: number;
  } {
    const activeMap = this.tilesByLod[this.activeLod];
    let visibleTiles = 0;
    for (const tile of activeMap.values()) {
      if (tile.group.visible) visibleTiles++;
    }
    let cachedTotal = 0;
    for (let i = 0; i < 3; i++) cachedTotal += this.tilesByLod[i].size;
    let visibleLandmarks = 0;
    for (const lm of this.landmarkMeshes.values()) {
      if (lm.mesh.visible) visibleLandmarks++;
    }
    return {
      activeLod: this.activeLod,
      distance: this.distance,
      zoomLevel: this.computeZoomLevel(this.distance),
      visibleTilesInActiveLod: visibleTiles,
      cachedTilesTotal: cachedTotal,
      visibleLandmarkMeshes: visibleLandmarks,
      streamRadiusWorld: LOD_CONFIGS[this.activeLod].streamRadiusWorld,
    };
  }

  private computeZoomLevel(dist: number): number {
    const clamped = THREE.MathUtils.clamp(dist, MAP_MIN_DISTANCE, MAP_MAX_DISTANCE);
    const logRatio = Math.log(clamped / MAP_MIN_DISTANCE) / LOG_ZOOM_SPAN;
    return Math.max(0, Math.min(100, Math.round((1 - logRatio) * 100)));
  }

  private computeDesiredLod(dist: number): MapLodLevel {
    if (this.activeLod === 0) {
      if (dist > 1640) return 2;
      if (dist > 740) return 1;
      return 0;
    }
    if (this.activeLod === 1) {
      if (dist < 620) return 0;
      if (dist > 1640) return 2;
      return 1;
    }
    // activeLod === 2
    if (dist < 620) return 0;
    if (dist < 1440) return 1;
    return 2;
  }

  private updateActiveLodIfNeeded(
    dt: number,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker
  ): void {
    const desiredLod = this.computeDesiredLod(this.distance);
    if (desiredLod !== this.activeLod) {
      // Hide any previous unrelated fallback layer before switching
      if (this.fallbackLod !== null && this.fallbackLod !== desiredLod) {
        this.lodGroups[this.fallbackLod].visible = false;
        this.lodGroups[this.fallbackLod].position.y = 0;
      }

      this.fallbackLod = this.activeLod;
      this.activeLod = desiredLod;
      this.fallbackTimer = 0;

      this.lodGroups[this.activeLod].visible = true;
      this.lodGroups[this.activeLod].position.y = 0;

      // Keep previous LOD slightly lowered underneath until new LOD fills the viewport (zero flash & zero z-fighting!)
      this.lodGroups[this.fallbackLod].visible = true;
      this.lodGroups[this.fallbackLod].position.y = -2.2;

      this.lastQueueLod = -1;
      this.lastQueueCenterTx = Number.NaN;
      this.lastQueueCenterTz = Number.NaN;

      // Build immediate center tiles synchronously so the focal region transitions instantaneously
      this.refreshTileQueue(this.targetX, this.targetZ, this.targetX, this.targetZ);
      this.processTileBuildQueue(worldGen, exploration, true);
      return;
    }

    if (this.fallbackLod !== null) {
      this.fallbackTimer += dt;
      if (this.pendingTileQueue.length <= 14 || this.fallbackTimer >= 0.45) {
        this.lodGroups[this.fallbackLod].visible = false;
        this.lodGroups[this.fallbackLod].position.y = 0;
        this.fallbackLod = null;
      }
    }
  }

  public openAt(
    playerPos: THREE.Vector3,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker
  ): void {
    this.targetX = playerPos.x;
    this.targetZ = playerPos.z;
    this.desiredTargetX = playerPos.x;
    this.desiredTargetZ = playerPos.z;
    const h = this.sampleCachedGroundHeight(Math.round(playerPos.x), Math.round(playerPos.z), worldGen);
    this.targetY = Math.max(SEA_LEVEL, h) * MAP_Y_SCALE;

    this.distance = THREE.MathUtils.clamp(this.distance, MAP_MIN_DISTANCE, MAP_MAX_DISTANCE);
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance,
      MAP_MIN_DISTANCE,
      MAP_MAX_DISTANCE
    );

    const nextLod = this.computeDesiredLod(this.distance);
    this.activeLod = nextLod;
    this.fallbackLod = null;
    for (let i = 0; i < 3; i++) {
      this.lodGroups[i].visible = i === this.activeLod;
      this.lodGroups[i].position.y = 0;
    }

    this.syncSeedAndExploration(worldGen, exploration);
    this.lastQueueLod = -1;
    this.refreshTileQueue(this.targetX, this.targetZ, this.targetX, this.targetZ);
    // Synchronously build only the immediate center tiles so the map opens instantly,
    // then stream the outer horizon ring smoothly across the next few frames!
    this.processTileBuildQueue(worldGen, exploration, true);
  }

  public panTo(wx: number, wz: number): void {
    this.desiredTargetX = wx;
    this.desiredTargetZ = wz;
  }

  public panByScreenDelta(dx: number, dy: number): void {
    // Scale pan speed naturally with camera altitude/distance
    const scale = this.distance * 0.00175;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Screen right = (cosY, -sinY), Screen down = (sinY, cosY) projected on XZ
    this.desiredTargetX -= (dx * cosY + dy * sinY) * scale;
    this.desiredTargetZ -= (-dx * sinY + dy * cosY) * scale;
  }

  public panByKeys(forward: number, right: number, yawTurn: number, dt: number): void {
    if (yawTurn !== 0) {
      this.desiredYaw += yawTurn * dt * 1.45;
    }
    if (forward === 0 && right === 0) return;
    const speed = this.distance * 0.85 * dt;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    this.desiredTargetX += (right * cosY - forward * sinY) * speed;
    this.desiredTargetZ += (-right * sinY - forward * cosY) * speed;
  }

  public orbitByDelta(dx: number, dy: number): void {
    this.desiredYaw -= dx * 0.006;
    this.desiredPitch = THREE.MathUtils.clamp(this.desiredPitch + dy * 0.0055, 0.46, 1.44);
  }

  public zoomByDelta(deltaY: number): void {
    const mult = Math.exp(deltaY * 0.00145);
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance * mult,
      MAP_MIN_DISTANCE,
      MAP_MAX_DISTANCE
    );
  }

  public zoomByFactor(factor: number): void {
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance * factor,
      MAP_MIN_DISTANCE,
      MAP_MAX_DISTANCE
    );
  }

  private resetSpatialCaches(): void {
    this.lastQueueLod = -1;
    this.lastQueueCenterTx = Number.NaN;
    this.lastQueueCenterTz = Number.NaN;
    this.lastQueueLeadTx = Number.NaN;
    this.lastQueueLeadTz = Number.NaN;
    this.pendingTileQueue = [];
    this.lastQueryKey = '';
    this.cachedNearbyLandmarks = [];
    this.cachedNearbyRegions = [];
    this.cachedNearbyKingdoms = [];
    this.lastCenterSampleKey = '';
    this.cachedCenterCol = null;
    this.cachedCenterRegion = null;
    this.cachedCenterKingdom = null;
    this.lastPlayerSampleKey = '';
    this.heightCache.clear();
  }

  private syncSeedAndExploration(worldGen: WorldGenerator, exploration: ExplorationTracker): void {
    if (this.lastBuildSeed !== worldGen.seed) {
      this.disposeAllTilesAndLandmarks();
      this.resetSpatialCaches();
      this.lastBuildSeed = worldGen.seed;
      this.lastExplorationVersion = exploration.getVersion();
      return;
    }

    const expVer = exploration.getVersion();
    if (this.lastExplorationVersion !== expVer) {
      this.lastExplorationVersion = expVer;
      const exploreRadius = exploration.getExploreRadius();
      // Mark tiles whose fog state may have changed across all 3 LOD levels
      for (let lod = 0; lod < 3; lod++) {
        const cfg = LOD_CONFIGS[lod];
        const queryRadius = cfg.tileHalfDiag + cfg.step * 2;
        for (const tile of this.tilesByLod[lod].values()) {
          const anchors = exploration.getAnchorsNear(tile.centerX, tile.centerZ, queryRadius);
          if (anchors.length > 0 || !tile.isPureFog) {
            tile.dirty = true;
          }
        }
      }
      if (exploreRadius > 0) {
        this.lastQueueCenterTx = Number.NaN;
        this.lastQueueCenterTz = Number.NaN;
      }
    }
  }

  private refreshTileQueue(
    centerX: number,
    centerZ: number,
    leadX: number,
    leadZ: number
  ): void {
    const lod = this.activeLod;
    const cfg = LOD_CONFIGS[lod];
    const tiles = this.tilesByLod[lod];

    const centerTx = Math.floor(centerX / cfg.tileWorldSize);
    const centerTz = Math.floor(centerZ / cfg.tileWorldSize);
    const leadTx = Math.floor(leadX / cfg.tileWorldSize);
    const leadTz = Math.floor(leadZ / cfg.tileWorldSize);

    if (
      lod === this.lastQueueLod &&
      centerTx === this.lastQueueCenterTx &&
      centerTz === this.lastQueueCenterTz &&
      leadTx === this.lastQueueLeadTx &&
      leadTz === this.lastQueueLeadTz
    ) {
      return;
    }

    this.lastQueueLod = lod;
    this.lastQueueCenterTx = centerTx;
    this.lastQueueCenterTz = centerTz;
    this.lastQueueLeadTx = leadTx;
    this.lastQueueLeadTz = leadTz;

    const maxVisDistSq = cfg.streamRadiusWorld * cfg.streamRadiusWorld;
    const hideDistSq = (cfg.streamRadiusWorld + cfg.tileWorldSize * 0.75) ** 2;

    // Update visibility & LRU timestamps of existing cached tiles in this LOD
    for (const tile of tiles.values()) {
      const dx = tile.centerX - centerX;
      const dz = tile.centerZ - centerZ;
      const dSq = dx * dx + dz * dz;
      const visible = dSq <= hideDistSq;
      tile.group.visible = visible;
      if (visible) {
        tile.lastUsedFrame = this.frameCounter;
      }
    }

    // Collect missing or dirty tiles inside the streaming circle (plus gentle pan lookahead)
    const queue: Array<{ tx: number; tz: number; key: string; prioritySq: number }> = [];
    const seen = new Set<string>();
    const scanR = cfg.streamTileRadius + 1;

    for (let dz = -scanR; dz <= scanR; dz++) {
      const tz = centerTz + dz;
      const tileCz = (tz * TILE_CELLS + (TILE_CELLS - 1) * 0.5) * cfg.step;
      for (let dx = -scanR; dx <= scanR; dx++) {
        const tx = centerTx + dx;
        const tileCx = (tx * TILE_CELLS + (TILE_CELLS - 1) * 0.5) * cfg.step;
        const distCenterSq = (tileCx - centerX) ** 2 + (tileCz - centerZ) ** 2;
        const distLeadSq = (tileCx - leadX) ** 2 + (tileCz - leadZ) ** 2;
        if (distCenterSq > maxVisDistSq && distLeadSq > maxVisDistSq) continue;

        const key = tileKey(tx, tz);
        if (seen.has(key)) continue;
        seen.add(key);

        const existing = tiles.get(key);
        if (existing && !existing.dirty) {
          existing.group.visible = true;
          existing.lastUsedFrame = this.frameCounter;
          continue;
        }

        // Prioritize inner viewport first, biased toward active pan direction!
        const prioritySq = Math.min(distCenterSq, distLeadSq * 0.82);
        queue.push({ tx, tz, key, prioritySq });
      }
    }

    queue.sort((a, b) => a.prioritySq - b.prioritySq);
    this.pendingTileQueue = queue;
  }

  private processTileBuildQueue(
    worldGen: WorldGenerator,
    exploration: ExplorationTracker,
    isImmediateBurst: boolean
  ): number {
    if (this.pendingTileQueue.length === 0) return 0;

    const lod = this.activeLod;
    const cfg = LOD_CONFIGS[lod];
    const tiles = this.tilesByLod[lod];

    const startMs = performance.now();
    let exploredBuilt = 0;
    let totalBuilt = 0;

    const maxExplored = isImmediateBurst ? 9 : cfg.maxExploredPerFrame;
    const maxTotal = isImmediateBurst ? 18 : cfg.maxFogPerFrame;
    const budgetMs = isImmediateBurst ? 7.5 : FRAME_BUILD_BUDGET_MS;

    while (this.pendingTileQueue.length > 0) {
      const next = this.pendingTileQueue.shift()!;
      const existing = tiles.get(next.key);
      if (existing && !existing.dirty) continue;

      const wasPureFog = this.buildOrUpdateTile(
        lod,
        next.tx,
        next.tz,
        next.key,
        worldGen,
        exploration,
        isImmediateBurst
      );
      totalBuilt++;
      if (!wasPureFog) exploredBuilt++;

      const elapsed = performance.now() - startMs;
      if (exploredBuilt >= maxExplored || totalBuilt >= maxTotal || elapsed >= budgetMs) {
        break;
      }
    }

    if (tiles.size > cfg.cacheMax) {
      this.evictOldTiles(lod);
    }

    return performance.now() - startMs;
  }

  private buildOrUpdateTile(
    lod: MapLodLevel,
    tx: number,
    tz: number,
    key: string,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker,
    instantReveal: boolean
  ): boolean {
    const cfg = LOD_CONFIGS[lod];
    const tiles = this.tilesByLod[lod];
    const step = cfg.step;
    const cells = TILE_CELLS;
    const stride = TILE_STRIDE;
    const baseCellX = tx * cells;
    const baseCellZ = tz * cells;
    const tileCenterX = (baseCellX + (cells - 1) * 0.5) * step;
    const tileCenterZ = (baseCellZ + (cells - 1) * 0.5) * step;

    const heights = this.scratchHeights;
    const colR = this.scratchColR;
    const colG = this.scratchColG;
    const colB = this.scratchColB;
    const isWater = this.scratchIsWater;
    const isDeepSea = this.scratchIsDeepSea;
    const waterYBuf = this.scratchWaterY;
    const waterKind = this.scratchWaterKind;
    const isFog = this.scratchIsFog;

    isWater.fill(0);
    isDeepSea.fill(0);
    waterYBuf.fill(0);
    waterKind.fill(0);
    isFog.fill(0);

    const exploreRadius = exploration.getExploreRadius();
    const fogEdgeStart = exploreRadius - Math.min(36, Math.max(28, step * 0.85));
    const localAnchors: ExploredAnchor[] = exploration.getAnchorsNear(
      tileCenterX,
      tileCenterZ,
      cfg.tileHalfDiag + step * 2
    );
    const pureFogTile = localAnchors.length === 0;

    // Pre-filter overlapping landmarks/roads only for detailed/regional LODs;
    // Kingdom-scale LOD 2 skips per-cell road & plaza checks for ultra-fast macro terrain streaming!
    const minX = (baseCellX - 1) * step;
    const maxX = (baseCellX + cells) * step;
    const minZ = (baseCellZ - 1) * step;
    const maxZ = (baseCellZ + cells) * step;
    const tileLandmarks =
      pureFogTile || cfg.skipRoadAndLandmarkPolys
        ? []
        : worldGen.landmarks.getLoadedLandmarksInBounds(minX, maxX, minZ, maxZ);
    const tileRoads =
      pureFogTile || cfg.skipRoadAndLandmarkPolys
        ? []
        : worldGen.landmarks.getLoadedRoadsInBounds(minX, maxX, minZ, maxZ, lod === 1 ? 12 : 6);

    const freqA = cfg.cloudFreqA;
    const freqB = cfg.cloudFreqB;
    const treeBumpScale = cfg.treeBumpScale;

    // 1. Sample 14x14 height field (interior 12x12 + 1-cell border ring for zero-seam skirts)
    for (let sz = 0; sz < stride; sz++) {
      const gz = sz - 1;
      const wz = (baseCellZ + gz) * step;
      const isInteriorZ = gz >= 0 && gz < cells;

      for (let sx = 0; sx < stride; sx++) {
        const gx = sx - 1;
        const wx = (baseCellX + gx) * step;
        const hIdx = sx + sz * stride;
        const isInterior = isInteriorZ && gx >= 0 && gx < cells;
        const cIdx = isInterior ? gx + gz * cells : -1;

        // Soft billowing cloud elevation for Fog of War (frequency scales cleanly with LOD!)
        const cloudWave =
          Math.sin(wx * freqA + wz * freqA * 0.81) * 2.2 +
          Math.cos(wx * freqB - wz * freqB * 0.8) * 1.4 +
          (hash2D(wx, wz, 991) - 0.5) * 1.4;
        const fogHeight = Math.round(SEA_LEVEL + 17 + cloudWave) * MAP_Y_SCALE;

        if (pureFogTile) {
          heights[hIdx] = fogHeight;
          if (isInterior) {
            const cloudTone = 0.78 + cloudWave * 0.022;
            isFog[cIdx] = 1;
            colR[cIdx] = srgbToLinear(cloudTone * 0.93);
            colG[cIdx] = srgbToLinear(cloudTone * 1.03);
            colB[cIdx] = srgbToLinear(Math.min(1, cloudTone * 1.14));
          }
          continue;
        }

        const distToTrail = exploration.distanceToExplored(wx, wz, localAnchors);

        // Unexplored Fog of War cell
        if (distToTrail > exploreRadius) {
          heights[hIdx] = fogHeight;
          if (isInterior) {
            const cloudTone = 0.78 + cloudWave * 0.022;
            isFog[cIdx] = 1;
            colR[cIdx] = srgbToLinear(cloudTone * 0.93);
            colG[cIdx] = srgbToLinear(cloudTone * 1.03);
            colB[cIdx] = srgbToLinear(Math.min(1, cloudTone * 1.14));
          }
          continue;
        }

        const sample = worldGen.sampleMapColumn(wx, wz, tileLandmarks, tileRoads);
        const h = sample.height;
        const rDet = hash2D(wx, wz, worldGen.seed + 13);
        const onRoad = sample.onRoad;
        const isRoyalRoad = sample.roadTier === 'royal';

        // Border cells only need exact terrain height (with tree bump + fog rim blend) for skirt continuity
        if (!isInterior) {
          let borderTreeBump = 0;
          if (
            treeBumpScale > 0 &&
            h > SEA_LEVEL &&
            !onRoad &&
            !(sample.landmark && sample.landmarkBlend > 0.55)
          ) {
            if (sample.biome === BiomeId.TROPICAL_JUNGLE && rDet > 0.28) borderTreeBump = 3.0;
            else if (sample.biome === BiomeId.SUNBAKED_SAVANNA && rDet > 0.80) borderTreeBump = 1.6;
            else if (sample.biome === BiomeId.BLOSSOM_GROVE && rDet > 0.44) borderTreeBump = 2.0;
            else if (sample.biome === BiomeId.AUTUMN_WOODS && rDet > 0.36) borderTreeBump = 2.2;
            else if (sample.biome === BiomeId.PINE_TAIGA && rDet > 0.26) borderTreeBump = 2.6;
            else if (sample.biome === BiomeId.DENSE_FOREST) {
              if (rDet > 0.54) borderTreeBump = 2.5;
              else if (rDet > 0.28) borderTreeBump = 2.1;
            } else if (sample.biome === BiomeId.GRASSY_PLAINS && rDet > 0.92) borderTreeBump = 1.8;
            else if (sample.biome === BiomeId.RIVER_VALLEY && rDet > 0.82) borderTreeBump = 1.8;
            borderTreeBump *= treeBumpScale;
          }
          const yBorder = Math.round(h + borderTreeBump) * MAP_Y_SCALE;
          if (distToTrail > fogEdgeStart) {
            const t = smoothstep(fogEdgeStart, exploreRadius, distToTrail);
            heights[hIdx] = yBorder * (1 - t * 0.65) + fogHeight * (t * 0.65);
          } else {
            heights[hIdx] = yBorder;
          }
          continue;
        }

        let vox = VoxelId.GRASS;
        let treeBump = 0;

        const hasAlpineWater = sample.waterLevel > h && sample.waterLevel > SEA_LEVEL;
        const hasWaterfall = sample.waterfallFactor > 0.22;

        if (h <= SEA_LEVEL) {
          isWater[cIdx] = 1;
          waterYBuf[cIdx] = (SEA_LEVEL + 0.15) * MAP_Y_SCALE;
          isDeepSea[cIdx] = sample.seaFactor > 0.35 ? 1 : 0;
          vox = VoxelId.SAND;
        } else if (hasAlpineWater) {
          isWater[cIdx] = 1;
          waterYBuf[cIdx] = (sample.waterLevel + 0.15) * MAP_Y_SCALE;
          waterKind[cIdx] = hasWaterfall ? 2 : 1;
          vox = VoxelId.STONE;
        } else if (hasWaterfall) {
          vox = VoxelId.CRYSTAL;
        } else if (onRoad) {
          vox = isRoyalRoad ? VoxelId.COBBLE : VoxelId.PATH_GRAVEL;
        } else if (sample.landmark && sample.landmarkBlend > 0.55) {
          vox = sample.landmark.kind === 'farm' ? VoxelId.WHEAT_CROP : VoxelId.COBBLE;
        } else if (sample.biome === BiomeId.COASTAL_SHORE) {
          vox = h <= SEA_LEVEL + 2 ? VoxelId.SAND : rDet > 0.72 ? VoxelId.COASTAL_ROCK : VoxelId.MEADOW_GRASS;
        } else if (h >= 80 || sample.biome === BiomeId.ALPINE_PEAKS) {
          vox = VoxelId.SNOW;
        } else if (sample.biome === BiomeId.ROCKY_MOUNTAINS) {
          vox = h > 62 ? VoxelId.STONE : rDet > 0.35 ? VoxelId.ROCKY_SCREE : VoxelId.GRASS;
        } else if (sample.biome === BiomeId.GOLDEN_DESERT) {
          vox = rDet > 0.85 ? VoxelId.RED_SANDSTONE : VoxelId.SAND;
        } else if (sample.biome === BiomeId.TROPICAL_JUNGLE) {
          if (rDet > 0.28) {
            vox = VoxelId.LEAVES_JUNGLE;
            treeBump = 3.0;
          } else {
            vox = VoxelId.JUNGLE_GRASS;
          }
        } else if (sample.biome === BiomeId.FROZEN_TUNDRA) {
          vox = rDet > 0.44 ? VoxelId.SNOW : VoxelId.TUNDRA_MOSS;
        } else if (sample.biome === BiomeId.SUNBAKED_SAVANNA) {
          if (rDet > 0.80) {
            vox = VoxelId.LEAVES_ACACIA;
            treeBump = 1.6;
          } else {
            vox = VoxelId.SAVANNA_GRASS;
          }
        } else if (sample.biome === BiomeId.BLOSSOM_GROVE) {
          if (rDet > 0.44) {
            vox = VoxelId.LEAVES_SAKURA;
            treeBump = 2.0;
          } else {
            vox = VoxelId.MEADOW_GRASS;
          }
        } else if (sample.biome === BiomeId.AUTUMN_WOODS) {
          if (rDet > 0.36) {
            vox = VoxelId.LEAVES_AUTUMN;
            treeBump = 2.2;
          } else {
            vox = VoxelId.MEADOW_GRASS;
          }
        } else if (sample.biome === BiomeId.PINE_TAIGA) {
          if (rDet > 0.26) {
            vox = VoxelId.LEAVES_PINE;
            treeBump = 2.6;
          } else {
            vox = VoxelId.FOREST_MOSS;
          }
        } else if (sample.biome === BiomeId.DENSE_FOREST) {
          if (rDet > 0.54) {
            vox = VoxelId.LEAVES_OAK;
            treeBump = 2.5;
          } else if (rDet > 0.28) {
            vox = VoxelId.LEAVES_BIRCH;
            treeBump = 2.1;
          } else {
            vox = VoxelId.FOREST_MOSS;
          }
        } else if (sample.biome === BiomeId.GRASSY_PLAINS) {
          if (rDet > 0.92) {
            vox = VoxelId.LEAVES_OAK;
            treeBump = 1.8;
          } else {
            vox = VoxelId.MEADOW_GRASS;
          }
        } else if (sample.biome === BiomeId.RIVER_VALLEY) {
          vox = rDet > 0.82 ? VoxelId.LEAVES_WILLOW : VoxelId.GRASS;
          if (rDet > 0.82) treeBump = 1.8;
        }

        // Quantize gently to stepped Cube World voxel terraces!
        const yTerrain = Math.round(h + treeBump * treeBumpScale) * MAP_Y_SCALE;
        const pal = VOXEL_PALETTE[vox];
        const j = (hash2D(wx * 3, wz * 3, worldGen.seed + 5) - 0.5) * pal[3] * (lod === 2 ? 0.9 : 1.5);
        let r = srgbToLinear(pal[0] + j);
        let g = srgbToLinear(pal[1] + j);
        let b = srgbToLinear(pal[2] + j);

        // Cartographic Kingdom border tint (stronger & wider at regional/kingdom LOD so borders read crisply from orbit!)
        if (this.showBorders && !isWater[cIdx] && sample.seaFactor < 0.2) {
          const ks = worldGen.kingdoms.sampleKingdomAt(wx, wz);
          const kr = srgbToLinear(ks.kingdom.primaryRgb[0]);
          const kg = srgbToLinear(ks.kingdom.primaryRgb[1]);
          const kb = srgbToLinear(ks.kingdom.primaryRgb[2]);
          if (ks.borderDistance < cfg.borderEdgeWidth) {
            const edgeStrength =
              cfg.borderEdgeMin + cfg.borderEdgeSpan * (1 - ks.borderDistance / cfg.borderEdgeWidth);
            r = r * (1 - edgeStrength) + kr * edgeStrength;
            g = g * (1 - edgeStrength) + kg * edgeStrength;
            b = b * (1 - edgeStrength) + kb * edgeStrength;
          } else {
            const tint = cfg.borderInteriorTint;
            r = r * (1 - tint) + kr * tint;
            g = g * (1 - tint) + kg * tint;
            b = b * (1 - tint) + kb * tint;
          }
        }

        // Soft mist frontier transition across the outer edge of the exploration radius
        if (distToTrail > fogEdgeStart) {
          const cloudTone = 0.78 + cloudWave * 0.022;
          const fogR = srgbToLinear(cloudTone * 0.93);
          const fogG = srgbToLinear(cloudTone * 1.03);
          const fogB = srgbToLinear(Math.min(1, cloudTone * 1.14));
          const t = smoothstep(fogEdgeStart, exploreRadius, distToTrail);
          heights[hIdx] = yTerrain * (1 - t * 0.65) + fogHeight * (t * 0.65);
          colR[cIdx] = r * (1 - t * 0.78) + fogR * (t * 0.78);
          colG[cIdx] = g * (1 - t * 0.78) + fogG * (t * 0.78);
          colB[cIdx] = b * (1 - t * 0.78) + fogB * (t * 0.78);
          if (t > 0.55) {
            isWater[cIdx] = 0;
            isFog[cIdx] = 1;
          }
        } else {
          heights[hIdx] = yTerrain;
          colR[cIdx] = r;
          colG[cIdx] = g;
          colB[cIdx] = b;
        }
      }
    }

    // 2. Emit stepped-voxel terrain & water geometry for this 12x12 tile
    const tPos: number[] = [];
    const tNorm: number[] = [];
    const tCol: number[] = [];
    const tIdx: number[] = [];

    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wCol: number[] = [];
    const wIdx: number[] = [];

    const waterY = (SEA_LEVEL + 0.15) * MAP_Y_SCALE;
    const halfStep = step * 0.5;

    for (let gz = 0; gz < cells; gz++) {
      const sz = gz + 1;
      const z0 = (baseCellZ + gz) * step - halfStep;
      const z1 = z0 + step;
      for (let gx = 0; gx < cells; gx++) {
        const sx = gx + 1;
        const hIdx = sx + sz * stride;
        const cIdx = gx + gz * cells;

        const x0 = (baseCellX + gx) * step - halfStep;
        const x1 = x0 + step;
        const y = heights[hIdx];
        const r = colR[cIdx];
        const g = colG[cIdx];
        const b = colB[cIdx];
        const cellIsFog = isFog[cIdx] === 1;

        // Top face (+Y)
        pushQuad(
          tPos, tNorm, tCol, tIdx,
          [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0],
          0, 1, 0, r, g, b
        );

        // 4 stepped skirts checked against the 14x14 border-padded height field (zero seams!)
        const nyPosX = heights[hIdx + 1];
        if (y > nyPosX + 0.05) {
          this.pushSkirtQuad(tPos, tNorm, tCol, tIdx, x1, z1, x1, z0, nyPosX, y, 1, 0, r, g, b, cellIsFog);
        }
        const nyNegX = heights[hIdx - 1];
        if (y > nyNegX + 0.05) {
          this.pushSkirtQuad(tPos, tNorm, tCol, tIdx, x0, z0, x0, z1, nyNegX, y, -1, 0, r, g, b, cellIsFog);
        }
        const nyPosZ = heights[hIdx + stride];
        if (y > nyPosZ + 0.05) {
          this.pushSkirtQuad(tPos, tNorm, tCol, tIdx, x0, z1, x1, z1, nyPosZ, y, 0, 1, r, g, b, cellIsFog);
        }
        const nyNegZ = heights[hIdx - stride];
        if (y > nyNegZ + 0.05) {
          this.pushSkirtQuad(tPos, tNorm, tCol, tIdx, x1, z0, x0, z0, nyNegZ, y, 0, -1, r, g, b, cellIsFog);
        }

        if (isWater[cIdx]) {
          const wb = wPos.length / 3;
          const cellWaterY = waterYBuf[cIdx] > 0 ? waterYBuf[cIdx] : waterY;
          const wk = waterKind[cIdx];
          const wc =
            wk === 2
              ? [0.55, 0.88, 0.99]
              : wk === 1
                ? [0.04, 0.56, 0.72]
                : isDeepSea[cIdx]
                  ? DEEP_SEA_RGB
                  : SHALLOW_WATER_RGB;
          wPos.push(x0, cellWaterY, z1, x1, cellWaterY, z1, x1, cellWaterY, z0, x0, cellWaterY, z0);
          wNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          for (let k = 0; k < 4; k++) {
            wCol.push(wc[0], wc[1], wc[2]);
          }
          wIdx.push(wb, wb + 1, wb + 2, wb, wb + 2, wb + 3);
        }
      }
    }

    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
    tGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3));
    tGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
    tGeo.setIndex(tIdx);

    let wGeo: THREE.BufferGeometry | null = null;
    if (wIdx.length > 0) {
      wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      wGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
      wGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
      wGeo.setIndex(wIdx);
    }

    const existing = tiles.get(key);
    if (existing) {
      // Seamless in-place geometry swap when refreshing dirty tiles (zero flash!)
      existing.terrainMesh.geometry.dispose();
      existing.terrainMesh.geometry = tGeo;

      if (wGeo) {
        if (existing.waterMesh) {
          existing.waterMesh.geometry.dispose();
          existing.waterMesh.geometry = wGeo;
        } else {
          existing.waterMesh = new THREE.Mesh(wGeo, this.waterMat);
          existing.group.add(existing.waterMesh);
        }
      } else if (existing.waterMesh) {
        existing.group.remove(existing.waterMesh);
        existing.waterMesh.geometry.dispose();
        existing.waterMesh = null;
      }

      existing.isPureFog = pureFogTile;
      existing.dirty = false;
      existing.group.visible = true;
      existing.lastUsedFrame = this.frameCounter;
      return pureFogTile;
    }

    const group = new THREE.Group();
    const terrainMesh = new THREE.Mesh(tGeo, this.terrainMat);
    group.add(terrainMesh);

    let waterMesh: THREE.Mesh | null = null;
    if (wGeo) {
      waterMesh = new THREE.Mesh(wGeo, this.waterMat);
      group.add(waterMesh);
    }

    const initialReveal = instantReveal ? 1 : 0;
    group.position.y = (1 - initialReveal) * cfg.initialRiseOffset;
    this.lodGroups[lod].add(group);

    tiles.set(key, {
      key,
      lod,
      tx,
      tz,
      centerX: tileCenterX,
      centerZ: tileCenterZ,
      group,
      terrainMesh,
      waterMesh,
      isPureFog: pureFogTile,
      dirty: false,
      reveal: initialReveal,
      lastUsedFrame: this.frameCounter,
    });
    return pureFogTile;
  }

  private pushSkirtQuad(
    pos: number[],
    norm: number[],
    col: number[],
    idx: number[],
    ax: number,
    az: number,
    bx: number,
    bz: number,
    ny: number,
    y: number,
    nrmX: number,
    nrmZ: number,
    r: number,
    g: number,
    b: number,
    cellIsFog: boolean
  ): void {
    let sr: number;
    let sg: number;
    let sb: number;
    if (cellIsFog) {
      sr = r * 0.89;
      sg = g * 0.90;
      sb = b * 0.92;
    } else {
      const steep = y - ny > 4.5 * MAP_Y_SCALE;
      sr = steep ? CLIFF_PAL_RGB[0] * 0.85 : r * 0.78;
      sg = steep ? CLIFF_PAL_RGB[1] * 0.85 : g * 0.78;
      sb = steep ? CLIFF_PAL_RGB[2] * 0.85 : b * 0.78;
    }
    pushQuad(
      pos, norm, col, idx,
      [ax, ny, az],
      [bx, ny, bz],
      [bx, y, bz],
      [ax, y, az],
      nrmX, 0, nrmZ,
      sr, sg, sb
    );
  }

  private evictOldTiles(lod: MapLodLevel): void {
    const tiles = this.tilesByLod[lod];
    const cacheMax = LOD_CONFIGS[lod].cacheMax;
    const candidates: MapTile[] = [];
    for (const tile of tiles.values()) {
      if (!tile.group.visible) {
        candidates.push(tile);
      }
    }
    candidates.sort((a, b) => a.lastUsedFrame - b.lastUsedFrame);
    const toRemove = Math.min(candidates.length, tiles.size - cacheMax + 12);
    for (let i = 0; i < toRemove; i++) {
      const t = candidates[i];
      this.disposeTile(t);
      tiles.delete(t.key);
    }
  }

  private disposeTile(tile: MapTile): void {
    this.lodGroups[tile.lod].remove(tile.group);
    tile.terrainMesh.geometry.dispose();
    if (tile.waterMesh) {
      tile.waterMesh.geometry.dispose();
    }
  }

  private isLandmarkVisibleAtLod(
    kind: LandmarkDescriptor['kind'],
    tier: LandmarkDescriptor['tier'],
    lod: MapLodLevel
  ): boolean {
    if (lod === 0) return true;
    if (lod === 1) {
      return kind === 'city' || kind === 'village' || kind === 'castle';
    }
    // LOD 2 (Kingdom panoramic view): showcase Capitals, Cities, and Castles prominently
    return tier === 'capital' || kind === 'city' || kind === 'castle';
  }

  /**
   * Lazily builds & caches miniature 3D architecture per landmark ID within the remaining frame budget,
   * dynamically filtering & scaling miniatures by active LOD so kingdom views stay clean & 60fps.
   */
  private syncCachedMiniatureLandmarks(
    nearbyLandmarks: readonly LandmarkDescriptor[],
    centerX: number,
    centerZ: number,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker,
    remainingBudgetMs: number
  ): void {
    const startMs = performance.now();
    const lod = this.activeLod;
    const cfg = LOD_CONFIGS[lod];
    const maxRadius = cfg.streamRadiusWorld - cfg.step * 2;
    const exploreRadius = exploration.getExploreRadius();
    let builtThisFrame = 0;

    // Hide cached miniatures that drifted outside the active diorama circle or belong to a closer LOD
    const hideRadiusSq = (cfg.streamRadiusWorld + cfg.tileWorldSize * 0.6) ** 2;
    for (const entry of this.landmarkMeshes.values()) {
      const dSq = (entry.x - centerX) ** 2 + (entry.z - centerZ) ** 2;
      const allowed = this.isLandmarkVisibleAtLod(entry.kind, entry.tier, lod);
      entry.mesh.visible = allowed && dSq <= hideRadiusSq;
      if (entry.mesh.visible) {
        entry.mesh.scale.setScalar(cfg.landmarkScale);
        entry.lastUsedFrame = this.frameCounter;
      }
    }

    for (let i = 0; i < nearbyLandmarks.length; i++) {
      const lm = nearbyLandmarks[i];
      if (!this.isLandmarkVisibleAtLod(lm.kind, lm.tier, lod)) continue;
      if (Math.hypot(lm.centerX - centerX, lm.centerZ - centerZ) > maxRadius) continue;
      if (!exploration.isExplored(lm.centerX, lm.centerZ, exploreRadius - 10)) continue;

      const existing = this.landmarkMeshes.get(lm.id);
      if (existing) {
        existing.mesh.visible = true;
        existing.mesh.scale.setScalar(cfg.landmarkScale);
        existing.lastUsedFrame = this.frameCounter;
        continue;
      }

      if (builtThisFrame >= 2 || performance.now() - startMs >= Math.max(0.8, remainingBudgetMs)) {
        break;
      }

      const mesh = this.buildSingleLandmarkMesh(lm, worldGen);
      if (mesh) {
        mesh.scale.setScalar(cfg.landmarkScale);
        this.scene.add(mesh);
        this.landmarkMeshes.set(lm.id, {
          id: lm.id,
          kind: lm.kind,
          tier: lm.tier,
          mesh,
          x: lm.centerX,
          z: lm.centerZ,
          lastUsedFrame: this.frameCounter,
        });
        builtThisFrame++;
      }
    }

    // Evict far-away miniature meshes if cache grows large
    if (this.landmarkMeshes.size > 96) {
      const hidden: CachedLandmarkEntry[] = [];
      for (const entry of this.landmarkMeshes.values()) {
        if (!entry.mesh.visible) hidden.push(entry);
      }
      hidden.sort((a, b) => a.lastUsedFrame - b.lastUsedFrame);
      const drop = Math.min(hidden.length, this.landmarkMeshes.size - 80);
      for (let i = 0; i < drop; i++) {
        this.scene.remove(hidden[i].mesh);
        hidden[i].mesh.geometry.dispose();
        this.landmarkMeshes.delete(hidden[i].id);
      }
    }
  }

  private buildSingleLandmarkMesh(
    lm: LandmarkDescriptor,
    worldGen: WorldGenerator
  ): THREE.Mesh | null {
    const pos: number[] = [];
    const norm: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];

    const slate = getVoxelLinearRgb(VoxelId.DARK_SLATE);
    const gold = getVoxelLinearRgb(VoxelId.BANNER_GOLD);
    const mossy = getVoxelLinearRgb(VoxelId.MOSSY_BRICK);
    const wood = getVoxelLinearRgb(VoxelId.PLANK);
    const pierWood = getVoxelLinearRgb(VoxelId.PIER_WOOD);

    const baseY = lm.baseY * MAP_Y_SCALE;
    const kingdom =
      worldGen.kingdoms.getKingdomById(lm.kingdomId) ??
      worldGen.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
    const kPal = HERALDRY_PALETTES[lm.kingdomPaletteIdx % HERALDRY_PALETTES.length];
    const kPrimary: [number, number, number] = [
      srgbToLinear(kPal.primaryRgb[0]),
      srgbToLinear(kPal.primaryRgb[1]),
      srgbToLinear(kPal.primaryRgb[2]),
    ];
    const stone = getVoxelLinearRgb(kingdom.theme.masonry);
    const plaster = getVoxelLinearRgb(kingdom.theme.wallPlaster);
    const primaryRoof = getVoxelLinearRgb(kingdom.theme.primaryRoof);

    if (lm.kind === 'village' || lm.kind === 'city') {
      if (lm.kind === 'city') {
        const r = lm.radius * (lm.tier === 'capital' ? 0.92 : 0.86);
        const wallH = lm.tier === 'capital' ? 6.8 : 5.5;
        pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ - r, r * 2, wallH, 3, stone[0], stone[1], stone[2]);
        pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ + r, r * 2, wallH, 3, stone[0], stone[1], stone[2]);
        pushBox(pos, norm, col, idx, lm.centerX - r, baseY, lm.centerZ, 3, wallH, r * 2, stone[0], stone[1], stone[2]);
        pushBox(pos, norm, col, idx, lm.centerX + r, baseY, lm.centerZ, 3, wallH, r * 2, stone[0], stone[1], stone[2]);
        const corners: Array<[number, number]> = [
          [-r, -r], [r, -r], [-r, r], [r, r],
        ];
        for (const [cx, cz] of corners) {
          pushBox(pos, norm, col, idx, lm.centerX + cx, baseY, lm.centerZ + cz, 5.5, wallH + 4.2, 5.5, stone[0], stone[1], stone[2]);
          pushBox(pos, norm, col, idx, lm.centerX + cx, baseY + wallH + 4.2, lm.centerZ + cz, 4.2, 3.0, 4.2, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
        }
        pushBox(pos, norm, col, idx, lm.centerX, baseY + 11, lm.centerZ, 2.2, 7.5, 2.2, kPrimary[0], kPrimary[1], kPrimary[2]);
      }

      for (const pier of lm.piers) {
        const midX = pier.startX + pier.dirX * pier.length * 0.5;
        const midZ = pier.startZ + pier.dirZ * pier.length * 0.5;
        const pw = pier.dirX !== 0 ? pier.length : Math.max(4, pier.width * 1.15);
        const pd = pier.dirZ !== 0 ? pier.length : Math.max(4, pier.width * 1.15);
        pushBox(pos, norm, col, idx, midX, pier.baseY * MAP_Y_SCALE - 1.2, midZ, pw, 2.2, pd, pierWood[0], pierWood[1], pierWood[2]);
      }

      for (const b of lm.buildings) {
        if (b.role === 'church') {
          const cStone = getVoxelLinearRgb(b.masonryVoxel);
          pushBox(pos, norm, col, idx, b.x, baseY, b.z, 9.5, 8.5, 13.5, cStone[0], cStone[1], cStone[2]);
          pushBox(pos, norm, col, idx, b.x, baseY + 8.5, b.z, 8.2, 3.2, 12.2, slate[0], slate[1], slate[2]);
          pushBox(pos, norm, col, idx, b.x, baseY + 8.0, b.z - 2.5, 6.2, 15.0, 6.2, cStone[0], cStone[1], cStone[2]);
          pushBox(pos, norm, col, idx, b.x, baseY + 23.0, b.z - 2.5, 4.4, 7.5, 4.4, slate[0], slate[1], slate[2]);
          pushBox(pos, norm, col, idx, b.x, baseY + 30.5, b.z - 2.5, 2.2, 5.5, 2.2, slate[0], slate[1], slate[2]);
          pushBox(pos, norm, col, idx, b.x, baseY + 36.0, b.z - 2.5, 1.3, 3.2, 1.3, gold[0], gold[1], gold[2]);
        } else if (b.role === 'village_hall') {
          const hWall = getVoxelLinearRgb(b.wallVoxel);
          const hRoof = getVoxelLinearRgb(b.roofVoxel);
          pushBox(pos, norm, col, idx, b.x, baseY, b.z, Math.max(8, b.width * 0.9), 7.5, Math.max(7, b.depth * 0.9), hWall[0], hWall[1], hWall[2]);
          pushBox(pos, norm, col, idx, b.x, baseY + 7.5, b.z, Math.max(7.2, b.width * 0.8), 3.6, Math.max(6.2, b.depth * 0.8), hRoof[0], hRoof[1], hRoof[2]);
        } else if (b.role !== 'market_stall' && b.role !== 'fish_stall') {
          const bWall = getVoxelLinearRgb(b.wallVoxel);
          const roof = getVoxelLinearRgb(b.roofVoxel);
          const bw = Math.max(5.5, b.width * 0.85);
          const bd = Math.max(5.5, b.depth * 0.85);
          const bh = b.stories >= 2 ? 6.8 : 4.6;
          pushBox(pos, norm, col, idx, b.x, baseY, b.z, bw, bh, bd, bWall[0], bWall[1], bWall[2]);
          pushBox(pos, norm, col, idx, b.x, baseY + bh, b.z, bw * 0.9, 2.8, bd * 0.9, roof[0], roof[1], roof[2]);
        }
      }
    } else if (lm.kind === 'castle') {
      pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 16, 13.5, 16, stone[0], stone[1], stone[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 13.5, lm.centerZ, 11, 8.5, 11, stone[0], stone[1], stone[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 22.0, lm.centerZ, 8.5, 4.5, 8.5, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 26.5, lm.centerZ, 2.4, 6.5, 2.4, kPrimary[0], kPrimary[1], kPrimary[2]);
      const turrets: Array<[number, number]> = [
        [-11, -11], [11, -11], [-11, 11], [11, 11],
      ];
      for (const [tx, tz] of turrets) {
        pushBox(pos, norm, col, idx, lm.centerX + tx, baseY, lm.centerZ + tz, 6.2, 16.0, 6.2, stone[0], stone[1], stone[2]);
        pushBox(pos, norm, col, idx, lm.centerX + tx, baseY + 16.0, lm.centerZ + tz, 5.0, 4.0, 5.0, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
      }
    } else if (lm.kind === 'farm') {
      pushBox(pos, norm, col, idx, lm.centerX - 6, baseY, lm.centerZ, 9.5, 5.5, 11, wood[0], wood[1], wood[2]);
      pushBox(pos, norm, col, idx, lm.centerX - 6, baseY + 5.5, lm.centerZ, 8.6, 3.2, 10, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
      if (lm.windmill) {
        pushBox(pos, norm, col, idx, lm.windmill.x, baseY, lm.windmill.z, 5.2, 15.0, 5.2, plaster[0], plaster[1], plaster[2]);
        pushBox(pos, norm, col, idx, lm.windmill.x, baseY + 15.0, lm.windmill.z, 4.0, 3.4, 4.0, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
      }
    } else if (lm.kind === 'ruins') {
      const cols: Array<[number, number, number]> = [
        [-7, -5, 11], [7, -5, 8.5], [-6, 6, 7.2], [6, 7, 10.5], [0, -8, 12.5],
      ];
      for (const [rx, rz, rh] of cols) {
        pushBox(pos, norm, col, idx, lm.centerX + rx, baseY, lm.centerZ + rz, 3.4, rh, 3.4, mossy[0], mossy[1], mossy[2]);
      }
    } else if (lm.kind === 'lighthouse') {
      const white = getVoxelLinearRgb(VoxelId.WHITE_MARBLE);
      pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 6.2, 6.0, 6.2, white[0], white[1], white[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 6.0, lm.centerZ, 5.2, 5.5, 5.2, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 11.5, lm.centerZ, 4.4, 5.5, 4.4, white[0], white[1], white[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 17.0, lm.centerZ, 5.4, 1.5, 5.4, stone[0], stone[1], stone[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 18.5, lm.centerZ, 3.8, 3.6, 3.8, gold[0], gold[1], gold[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 22.1, lm.centerZ, 3.0, 3.2, 3.0, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
    } else if (lm.kind === 'observatory') {
      const white = getVoxelLinearRgb(VoxelId.WHITE_MARBLE);
      const domeBlue = getVoxelLinearRgb(VoxelId.ROOF_ROYAL_BLUE);
      pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 11.5, 8.0, 11.5, white[0], white[1], white[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 8.0, lm.centerZ, 9.6, 5.0, 9.6, domeBlue[0], domeBlue[1], domeBlue[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 13.0, lm.centerZ, 6.4, 3.2, 6.4, domeBlue[0], domeBlue[1], domeBlue[2]);
      pushBox(pos, norm, col, idx, lm.centerX + 3.2, baseY + 13.5, lm.centerZ, 4.6, 2.2, 2.2, gold[0], gold[1], gold[2]);
    } else if (lm.kind === 'shrine') {
      const crimson = getVoxelLinearRgb(VoxelId.BANNER_CRIMSON);
      const crystal = getVoxelLinearRgb(VoxelId.CRYSTAL);
      pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ + 7.5, 11.0, 2.2, 2.4, crimson[0], crimson[1], crimson[2]);
      pushBox(pos, norm, col, idx, lm.centerX - 3.6, baseY, lm.centerZ + 7.5, 2.0, 9.5, 2.0, crimson[0], crimson[1], crimson[2]);
      pushBox(pos, norm, col, idx, lm.centerX + 3.6, baseY, lm.centerZ + 7.5, 2.0, 9.5, 2.0, crimson[0], crimson[1], crimson[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 9.5, lm.centerZ + 7.5, 11.8, 2.2, 2.6, crimson[0], crimson[1], crimson[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 9.2, 6.5, 9.2, primaryRoof[0], primaryRoof[1], primaryRoof[2]);
      pushBox(pos, norm, col, idx, lm.centerX, baseY + 6.5, lm.centerZ, 4.2, 3.4, 4.2, crystal[0], crystal[1], crystal[2]);
    } else if (lm.kind === 'stone_circle') {
      const crystal = getVoxelLinearRgb(VoxelId.CRYSTAL);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const sx2 = Math.cos(ang) * 8.5;
        const sz2 = Math.sin(ang) * 8.5;
        pushBox(pos, norm, col, idx, lm.centerX + sx2, baseY, lm.centerZ + sz2, 3.2, 10.5, 3.2, mossy[0], mossy[1], mossy[2]);
      }
      pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 3.6, 6.5, 3.6, crystal[0], crystal[1], crystal[2]);
    } else if (lm.kind === 'biome_poi' && lm.poiSubtype) {
      const spec = BIOME_POI_BY_ID[lm.poiSubtype];
      if (spec) {
        const p = getVoxelLinearRgb(spec.lodPrimaryVoxel);
        const a = getVoxelLinearRgb(spec.lodAccentVoxel);
        const h = Math.max(9, spec.lodHeight);
        switch (spec.lodShape) {
          case 'pyramid':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 17, h * 0.35, 17, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.35, lm.centerZ, 12, h * 0.35, 12, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.70, lm.centerZ, 7, h * 0.28, 7, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.98, lm.centerZ, 3.2, 3.2, 3.2, a[0], a[1], a[2]);
            break;
          case 'tower':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 7.2, h * 0.6, 7.2, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.6, lm.centerZ, 5.6, h * 0.35, 5.6, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.95, lm.centerZ, 6.8, 3.6, 6.8, a[0], a[1], a[2]);
            break;
          case 'arch':
            pushBox(pos, norm, col, idx, lm.centerX - 6.0, baseY, lm.centerZ, 3.4, h * 0.82, 4.0, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX + 6.0, baseY, lm.centerZ, 3.4, h * 0.82, 4.0, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.78, lm.centerZ, 17.5, 3.4, 4.4, a[0], a[1], a[2]);
            break;
          case 'tree':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 5.6, h * 0.52, 5.6, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.45, lm.centerZ, 16.5, h * 0.42, 16.5, a[0], a[1], a[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.84, lm.centerZ, 10.5, 3.6, 10.5, a[0], a[1], a[2]);
            break;
          case 'pool':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 15.0, 2.2, 15.0, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + 1.8, lm.centerZ, 10.5, 2.0, 10.5, a[0], a[1], a[2]);
            pushBox(pos, norm, col, idx, lm.centerX - 5.5, baseY + 2.0, lm.centerZ - 5.5, 3.2, 8.5, 3.2, a[0], a[1], a[2]);
            break;
          case 'pavilion':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 12.0, h * 0.48, 12.0, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.48, lm.centerZ, 14.5, h * 0.30, 14.5, a[0], a[1], a[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.78, lm.centerZ, 8.2, 3.8, 8.2, a[0], a[1], a[2]);
            break;
          case 'citadel':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 16.0, h * 0.5, 16.0, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.5, lm.centerZ, 9.5, h * 0.38, 9.5, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.88, lm.centerZ, 11.0, 3.2, 11.0, a[0], a[1], a[2]);
            break;
          case 'monolith':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 6.2, h * 0.65, 6.2, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.65, lm.centerZ, 4.2, h * 0.4, 4.2, a[0], a[1], a[2]);
            break;
          case 'ship':
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 18.0, 4.5, 6.5, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + 4.5, lm.centerZ, 2.2, h * 0.85, 2.2, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + 6.5, lm.centerZ, 8.0, 6.5, 2.6, a[0], a[1], a[2]);
            break;
          case 'barn':
          default:
            pushBox(pos, norm, col, idx, lm.centerX, baseY, lm.centerZ, 13.5, h * 0.58, 10.0, p[0], p[1], p[2]);
            pushBox(pos, norm, col, idx, lm.centerX, baseY + h * 0.58, lm.centerZ, 14.8, h * 0.42, 11.2, a[0], a[1], a[2]);
            break;
        }
      }
    }

    if (idx.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    // Center geometry at local ground origin so LOD scaling pivots cleanly without drifting!
    geo.translate(-lm.centerX, -baseY, -lm.centerZ);
    const mesh = new THREE.Mesh(geo, this.terrainMat);
    mesh.position.set(lm.centerX, baseY, lm.centerZ);
    return mesh;
  }

  private sampleCachedGroundHeight(wx: number, wz: number, worldGen: WorldGenerator): number {
    const key = `${wx},${wz}`;
    const hit = this.heightCache.get(key);
    if (hit !== undefined) return hit;
    const h = worldGen.sampleMapColumnLoaded(wx, wz).height;
    if (this.heightCache.size > 400) {
      this.heightCache.clear();
    }
    this.heightCache.set(key, h);
    return h;
  }

  /**
   * Incrementally warms at most ONE cold explored sector slice per frame (~2-4ms) when spare frame
   * budget is available, eliminating 60ms+ freezes when panning across 1280m Kingdom sector boundaries.
   */
  private stepWarmExploredSectorIfNeeded(
    worldGen: WorldGenerator,
    exploration: ExplorationTracker
  ): void {
    const baseSx = Math.floor(this.targetX / KINGDOM_SECTOR_SIZE);
    const baseSz = Math.floor(this.targetZ / KINGDOM_SECTOR_SIZE);

    let bestSx = 0;
    let bestSz = 0;
    let bestDistSq = Infinity;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const sx = baseSx + dx;
        const sz = baseSz + dz;
        if (worldGen.landmarks.isSectorLoaded(sx, sz)) continue;

        const secCenterX = (sx + 0.5) * KINGDOM_SECTOR_SIZE;
        const secCenterZ = (sz + 0.5) * KINGDOM_SECTOR_SIZE;
        // Skip completely unexplored sectors under Fog of War!
        if (
          exploration.getAnchorsNear(secCenterX, secCenterZ, KINGDOM_SECTOR_SIZE * 0.85).length === 0
        ) {
          continue;
        }

        const dSq = (secCenterX - this.targetX) ** 2 + (secCenterZ - this.targetZ) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSx = sx;
          bestSz = sz;
        }
      }
    }

    if (!Number.isFinite(bestDistSq)) return;

    const status = worldGen.landmarks.stepWarmSector(bestSx, bestSz);
    if (status === 'completed') {
      this.lastQueryKey = '';
      this.lastCenterSampleKey = '';
      this.heightCache.clear();

      // Mark explored tiles near the newly warmed sector dirty across all 3 LODs
      const minX = bestSx * KINGDOM_SECTOR_SIZE - 140;
      const maxX = (bestSx + 1) * KINGDOM_SECTOR_SIZE + 140;
      const minZ = bestSz * KINGDOM_SECTOR_SIZE - 140;
      const maxZ = (bestSz + 1) * KINGDOM_SECTOR_SIZE + 140;
      for (let lod = 0; lod < 3; lod++) {
        for (const tile of this.tilesByLod[lod].values()) {
          if (
            !tile.isPureFog &&
            tile.centerX >= minX &&
            tile.centerX <= maxX &&
            tile.centerZ >= minZ &&
            tile.centerZ <= maxZ
          ) {
            tile.dirty = true;
          }
        }
      }
      this.lastQueueCenterTx = Number.NaN;
      this.lastQueueCenterTz = Number.NaN;
    }
  }

  private refreshSpatialQueriesIfNeeded(
    worldGen: WorldGenerator,
    exploration: ExplorationTracker,
    discoveredIds: ReadonlySet<string>
  ): void {
    const lod = this.activeLod;
    const cfg = LOD_CONFIGS[lod];
    const qx = Math.floor(this.targetX / cfg.tileWorldSize);
    const qz = Math.floor(this.targetZ / cfg.tileWorldSize);
    const hasExplored =
      exploration.getAnchorsNear(this.targetX, this.targetZ, cfg.streamRadiusWorld + 120).length > 0;
    const key = `${worldGen.seed}:${lod}:${qx}:${qz}:${hasExplored ? 1 : 0}:${discoveredIds.size > 0 ? 1 : 0}`;
    if (key === this.lastQueryKey) return;
    this.lastQueryKey = key;

    // Non-blocking query: reads already-loaded sectors (cold sectors warm incrementally 1 slice/frame!)
    if (hasExplored || discoveredIds.size > 0) {
      const sectorRad = lod === 2 ? 2 : 1;
      this.cachedNearbyLandmarks = worldGen.landmarks.getLoadedLandmarksNear(
        this.targetX,
        this.targetZ,
        sectorRad
      );
      this.cachedNearbyRegions = worldGen.regions.getNearbyRegions(this.targetX, this.targetZ, 1);
      this.cachedNearbyKingdoms = worldGen.kingdoms.getNearbyKingdoms(
        this.targetX,
        this.targetZ,
        sectorRad
      );
    } else {
      this.cachedNearbyLandmarks = [];
      this.cachedNearbyRegions = [];
      this.cachedNearbyKingdoms = [];
    }
  }

  private projectToScreen(
    wx: number,
    wy: number,
    wz: number,
    width: number,
    height: number
  ): { x: number; y: number; visible: boolean } {
    this.projVec.set(wx, wy, wz).project(this.camera);
    const visible =
      this.projVec.z >= -1 &&
      this.projVec.z <= 1 &&
      this.projVec.x >= -1.08 &&
      this.projVec.x <= 1.08 &&
      this.projVec.y >= -1.08 &&
      this.projVec.y <= 1.08;
    return {
      x: (this.projVec.x * 0.5 + 0.5) * width,
      y: (-this.projVec.y * 0.5 + 0.5) * height,
      visible,
    };
  }

  public renderAndProject(
    renderer: THREE.WebGLRenderer,
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    worldGen: WorldGenerator,
    exploration: ExplorationTracker,
    discoveredIds: ReadonlySet<string>,
    width: number,
    height: number,
    lang: Language = 'en',
    activeQuests: readonly QuestRecord[] = [],
    pinnedQuestId: string | null = null,
    getNpcPosition?: (npcId: string) => { x: number; z: number } | null
  ): MapOverlaySnapshot {
    this.frameCounter++;
    this.elapsed += dt;
    const exploreRadius = exploration.getExploreRadius();

    // 1. Smoothly damp map orbital camera
    const smooth = 1 - Math.exp(-10 * dt);
    this.targetX += (this.desiredTargetX - this.targetX) * smooth;
    this.targetZ += (this.desiredTargetZ - this.targetZ) * smooth;
    this.yaw += (this.desiredYaw - this.yaw) * smooth;
    this.distance += (this.desiredDistance - this.distance) * smooth;

    // Gently lift minimum pitch at kingdom altitude so the horizon never exposes empty void beyond the tile rim
    const minPitchForAltitude = THREE.MathUtils.lerp(
      0.46,
      0.74,
      smoothstep(1300, 2900, this.distance)
    );
    const effectiveDesiredPitch = Math.max(this.desiredPitch, minPitchForAltitude);
    this.pitch += (effectiveDesiredPitch - this.pitch) * smooth;

    // Switch LOD tier smoothly with hysteresis + zero-flash fallback layer
    this.syncSeedAndExploration(worldGen, exploration);
    this.updateActiveLodIfNeeded(dt, worldGen, exploration);

    const cfg = LOD_CONFIGS[this.activeLod];
    const centerExplored = exploration.isExplored(this.targetX, this.targetZ, exploreRadius);
    const centerSampleKey = `${worldGen.seed}:${Math.round(this.targetX / 8)}:${Math.round(this.targetZ / 8)}:${centerExplored ? 1 : 0}`;
    if (centerSampleKey !== this.lastCenterSampleKey) {
      this.lastCenterSampleKey = centerSampleKey;
      if (centerExplored) {
        const rx = Math.round(this.targetX);
        const rz = Math.round(this.targetZ);
        this.cachedCenterCol = worldGen.sampleMapColumnLoaded(rx, rz);
        this.cachedCenterRegion = worldGen.regions.getRegionAt(rx, rz);
        this.cachedCenterKingdom =
          this.cachedCenterCol.biome !== BiomeId.OPEN_SEA
            ? worldGen.kingdoms.getKingdomAt(rx, rz)
            : null;
      } else {
        this.cachedCenterCol = null;
        this.cachedCenterRegion = null;
        this.cachedCenterKingdom = null;
      }
    }

    const desiredY = this.cachedCenterCol
      ? Math.max(SEA_LEVEL, this.cachedCenterCol.height) * MAP_Y_SCALE
      : (SEA_LEVEL + 17) * MAP_Y_SCALE;
    this.targetY += (desiredY - this.targetY) * (1 - Math.exp(-6 * dt));

    // 2. Incrementally stream active-LOD 12x12 tiles within a strict 2.6ms frame budget
    const maxLead = cfg.tileWorldSize * 2.4;
    const leadX =
      this.targetX +
      THREE.MathUtils.clamp((this.desiredTargetX - this.targetX) * 1.4, -maxLead, maxLead);
    const leadZ =
      this.targetZ +
      THREE.MathUtils.clamp((this.desiredTargetZ - this.targetZ) * 1.4, -maxLead, maxLead);
    this.refreshTileQueue(this.targetX, this.targetZ, leadX, leadZ);
    const tileBuildMs = this.processTileBuildQueue(worldGen, exploration, false);

    // If spare budget remains, advance any cold explored sector by 1 lightweight slice
    if (tileBuildMs < 0.8) {
      this.stepWarmExploredSectorIfNeeded(worldGen, exploration);
    }

    // Smooth gentle rise-in for newly streamed edge tiles in the active LOD
    const revealAlpha = 1 - Math.exp(-13 * dt);
    const activeTiles = this.tilesByLod[this.activeLod];
    for (const tile of activeTiles.values()) {
      if (tile.reveal < 1) {
        tile.reveal += (1 - tile.reveal) * revealAlpha;
        if (tile.reveal > 0.996) tile.reveal = 1;
        tile.group.position.y = (1 - tile.reveal) * cfg.initialRiseOffset;
      }
    }

    // Refresh cached nearby landmarks/regions/kingdoms only when crossing a tile boundary or LOD
    this.refreshSpatialQueriesIfNeeded(worldGen, exploration, discoveredIds);
    this.syncCachedMiniatureLandmarks(
      this.cachedNearbyLandmarks,
      this.targetX,
      this.targetZ,
      worldGen,
      exploration,
      Math.max(0.6, FRAME_BUILD_BUDGET_MS - tileBuildMs)
    );

    // Scale atmospheric fog density with altitude so kingdom-scale terrain remains crisp and vivid
    this.fog.density = 0.00055 * Math.pow(MAP_MIN_DISTANCE / this.distance, 0.82);

    // Position orbital perspective camera around target
    const horizDist = Math.cos(this.pitch) * this.distance;
    const vertDist = Math.sin(this.pitch) * this.distance;
    this.camera.position.set(
      this.targetX + Math.sin(this.yaw) * horizDist,
      this.targetY + vertDist,
      this.targetZ + Math.cos(this.yaw) * horizDist
    );
    this.camera.lookAt(this.targetX, this.targetY, this.targetZ);
    this.camera.updateMatrixWorld();

    // Update 3D traveler beacon right on the map terrain, scaled with camera distance!
    const prx = Math.round(playerPos.x);
    const prz = Math.round(playerPos.z);
    const playerKey = `${worldGen.seed}:${prx}:${prz}`;
    if (playerKey !== this.lastPlayerSampleKey) {
      this.lastPlayerSampleKey = playerKey;
      this.cachedPlayerGround = Math.max(
        SEA_LEVEL,
        this.sampleCachedGroundHeight(prx, prz, worldGen)
      );
    }
    const pGround = this.cachedPlayerGround;
    const beaconScale = THREE.MathUtils.clamp(this.distance / 420, 0.9, 5.2);
    this.beaconGroup.position.set(playerPos.x, pGround * MAP_Y_SCALE, playerPos.z);
    this.beaconGroup.scale.setScalar(beaconScale);
    this.beaconArrow.position.y = 9.5 + Math.sin(this.elapsed * 3.4) * 1.8;
    this.beaconArrow.rotation.y = this.elapsed * 1.4;
    const ringScale = 1 + Math.sin(this.elapsed * 2.6) * 0.14;
    this.beaconRing.scale.set(ringScale, ringScale, 1);

    // 3. Render 3D Map Diorama using the existing shared WebGLRenderer!
    renderer.render(this.scene, this.camera);

    // 4. Project Traveler position & facing direction arrow into screen space
    const pProj = this.projectToScreen(
      playerPos.x,
      pGround * MAP_Y_SCALE + 4 * beaconScale,
      playerPos.z,
      width,
      height
    );
    const fwdStep = Math.max(6, this.distance * 0.02);
    const fwdX = playerPos.x + Math.sin(playerYaw) * fwdStep;
    const fwdZ = playerPos.z + Math.cos(playerYaw) * fwdStep;
    this.projFwd.set(fwdX, pGround * MAP_Y_SCALE + 4 * beaconScale, fwdZ).project(this.camera);
    const fScreenX = (this.projFwd.x * 0.5 + 0.5) * width;
    const fScreenY = (-this.projFwd.y * 0.5 + 0.5) * height;
    const playerHeadingScreenRad = Math.atan2(fScreenY - pProj.y, fScreenX - pProj.x);

    // 5. Project procedural region names ONLY for explored areas (decluttered at kingdom orbit!)
    const playerRegion = worldGen.regions.getRegionAt(playerPos.x, playerPos.z);
    const regions: ProjectedRegionLabel[] = [];
    if (this.distance <= 1650) {
      const maxRegionDist = Math.min(cfg.streamRadiusWorld * 0.88, 1350);
      for (const reg of this.cachedNearbyRegions) {
        let labelX = reg.centerX;
        let labelZ = reg.centerZ;
        const centerIsExplored = exploration.isExplored(reg.centerX, reg.centerZ, exploreRadius);

        if (!centerIsExplored) {
          if (reg.id === playerRegion.id) {
            const vx = reg.centerX - playerPos.x;
            const vz = reg.centerZ - playerPos.z;
            const vLen = Math.hypot(vx, vz) || 1;
            const clamped = Math.min(135, vLen);
            labelX = Math.round(playerPos.x + (vx / vLen) * clamped);
            labelZ = Math.round(playerPos.z + (vz / vLen) * clamped);
          } else {
            continue;
          }
        }

        if (Math.hypot(labelX - this.targetX, labelZ - this.targetZ) > maxRegionDist) continue;
        const rh = Math.max(SEA_LEVEL, this.sampleCachedGroundHeight(labelX, labelZ, worldGen));
        const sp = this.projectToScreen(labelX, rh * MAP_Y_SCALE + 22, labelZ, width, height);
        if (sp.visible && sp.x > 60 && sp.x < width - 60 && sp.y > 65 && sp.y < height - 70) {
          regions.push({
            id: reg.id,
            name: reg.name,
            biome: reg.biome,
            kingdomName: translateKingdomName(reg.kingdomName, lang),
            screenX: sp.x,
            screenY: sp.y,
          });
        }
      }
    }

    // 5b. Project explored Kingdom Crest banners (visible across the entire kingdom-scale view!)
    const playerKingdom = worldGen.kingdoms.getKingdomAt(playerPos.x, playerPos.z);
    const kingdoms: ProjectedKingdomLabel[] = [];
    const seenKingdomIds = new Set<string>();
    const maxKingdomDist = cfg.streamRadiusWorld + 350;
    const kingdomElevBoost = this.activeLod === 2 ? 120 : this.activeLod === 1 ? 82 : 56;
    for (const k of this.cachedNearbyKingdoms) {
      if (seenKingdomIds.has(k.id)) continue;
      seenKingdomIds.add(k.id);

      let kx = k.centerX;
      let kz = k.centerZ;
      let anchorValid = exploration.isExplored(kx, kz, exploreRadius - 20);

      if (!anchorValid && k.id === playerKingdom.id) {
        const vx = k.centerX - playerPos.x;
        const vz = k.centerZ - playerPos.z;
        const vLen = Math.hypot(vx, vz) || 1;
        const offset = Math.min(145, Math.max(70, vLen * 0.4));
        kx = Math.round(playerPos.x + (vx / vLen) * offset);
        kz = Math.round(playerPos.z + (vz / vLen) * offset);
        anchorValid = true;
      }

      if (!anchorValid) continue;
      if (Math.hypot(kx - this.targetX, kz - this.targetZ) > maxKingdomDist) continue;

      const kh = this.sampleCachedGroundHeight(kx, kz, worldGen);
      if (kh <= SEA_LEVEL - 2) continue;
      const sp = this.projectToScreen(
        kx,
        Math.max(SEA_LEVEL, kh) * MAP_Y_SCALE + kingdomElevBoost,
        kz,
        width,
        height
      );
      if (sp.visible && sp.x > 85 && sp.x < width - 85 && sp.y > 78 && sp.y < height - 85) {
        const crest = toKingdomCrestData(k);
        kingdoms.push({
          crest: translateKingdomCrest(crest, lang) ?? crest,
          motto: translateKingdomMotto(k.motto, lang),
          screenX: sp.x,
          screenY: sp.y,
        });
      }
    }

    // 6. Project ONLY explored or discovered landmarks with zoom-aware cartographic decluttering
    const markers: ProjectedMapMarker[] = [];
    const maxMarkerDist = cfg.streamRadiusWorld + 80;
    const isKingdomZoom = this.distance > 1750;
    const isRegionalZoom = this.distance > 920 && !isKingdomZoom;
    const elevScale = this.activeLod === 2 ? 1.6 : this.activeLod === 1 ? 1.18 : 1.0;

    for (const lm of this.cachedNearbyLandmarks) {
      const distFromPlayer = Math.hypot(lm.centerX - playerPos.x, lm.centerZ - playerPos.z);
      const distFromTarget = Math.hypot(lm.centerX - this.targetX, lm.centerZ - this.targetZ);
      const discovered = discoveredIds.has(lm.id);
      const explored = exploration.isExplored(lm.centerX, lm.centerZ, exploreRadius);

      if (!discovered && !explored) continue;
      if (distFromTarget > maxMarkerDist) continue;

      // Zoom-level decluttering so kingdom view highlights capitals, cities, fortresses & discovered towns cleanly
      if (isKingdomZoom) {
        const isStrategicHub =
          lm.tier === 'capital' ||
          lm.kind === 'city' ||
          lm.kind === 'castle' ||
          (lm.kind === 'village' && discovered);
        if (!isStrategicHub) continue;
      } else if (isRegionalZoom) {
        const isRegionalHighlight =
          lm.tier === 'capital' ||
          lm.kind === 'city' ||
          lm.kind === 'village' ||
          lm.kind === 'castle' ||
          (discovered && lm.kind !== 'farm');
        if (!isRegionalHighlight) continue;
      }

      const kPal = HERALDRY_PALETTES[lm.kingdomPaletteIdx % HERALDRY_PALETTES.length];
      const baseElevationOffset =
        lm.tier === 'capital'
          ? 44
          : lm.kind === 'village' || lm.kind === 'city'
            ? 38
            : lm.kind === 'castle'
              ? 32
              : 18;
      const sp = this.projectToScreen(
        lm.centerX,
        lm.baseY * MAP_Y_SCALE + baseElevationOffset * elevScale,
        lm.centerZ,
        width,
        height
      );
      if (!sp.visible) continue;
      if (sp.x < -20 || sp.x > width + 20 || sp.y < -20 || sp.y > height + 20) continue;

      markers.push({
        id: lm.id,
        kind: lm.kind,
        tier: lm.tier,
        poiSubtype: lm.poiSubtype,
        poiCategory: lm.poiCategory,
        economy: lm.economy,
        economyLabel: ECONOMY_LABELS_I18N[lang][lm.economy],
        kingdomName: translateKingdomName(lm.kingdomName, lang),
        kingdomPrimaryHex: kPal.primaryHex,
        kingdomSecondaryHex: kPal.secondaryHex,
        name: lm.name,
        subtitle: lang === 'fr' ? lm.subtitleFr : lm.subtitle,
        description: lang === 'fr' ? lm.descriptionFr : lm.description,
        discovered,
        worldX: lm.centerX,
        worldZ: lm.centerZ,
        screenX: sp.x,
        screenY: sp.y,
        distanceFromPlayer: Math.round(distFromPlayer),
      });
    }

    // 7. Project active Fetch Quest Pins (lost objects near villages or villagers waiting for turn-in)
    const questPins: ProjectedQuestPin[] = [];
    for (const q of activeQuests) {
      const pointingToGiver = q.status === 'ready_to_turn_in';
      const liveNpc = pointingToGiver ? getNpcPosition?.(q.giverNpcId) ?? null : null;
      const wx = pointingToGiver ? (liveNpc ? liveNpc.x : q.giverX) : q.target.x;
      const wz = pointingToGiver ? (liveNpc ? liveNpc.z : q.giverZ) : q.target.z;
      const qh = this.sampleCachedGroundHeight(Math.round(wx), Math.round(wz), worldGen);
      const wy = Math.max(SEA_LEVEL + 16, qh) * MAP_Y_SCALE + 34 * elevScale;
      const sp = this.projectToScreen(wx, wy, wz, width, height);
      if (!sp.visible) continue;
      if (sp.x < -30 || sp.x > width + 30 || sp.y < -30 || sp.y > height + 30) continue;

      const dist = Math.round(Math.hypot(wx - playerPos.x, wz - playerPos.z));
      const objectiveLabel = pointingToGiver
        ? lang === 'fr'
          ? `Rapporter à ${q.giverName} (${q.giverSettlementName})`
          : `Return to ${q.giverName} (${q.giverSettlementName})`
        : q.itemName;

      questPins.push({
        questId: q.id,
        title: q.title,
        taskType: q.taskType,
        status: q.status,
        objectiveLabel,
        isPinned: q.id === pinnedQuestId,
        worldX: wx,
        worldZ: wz,
        screenX: sp.x,
        screenY: sp.y,
        distanceFromPlayer: dist,
      });
    }

    const rawCenterKingdom = this.cachedCenterKingdom
      ? toKingdomCrestData(this.cachedCenterKingdom)
      : null;
    const centerKingdom = translateKingdomCrest(rawCenterKingdom, lang);

    return {
      centerRegionName: this.cachedCenterRegion
        ? this.cachedCenterRegion.name
        : UI_STRINGS[lang].unchartedLands,
      centerKingdom,
      centerBiome: this.cachedCenterCol ? this.cachedCenterCol.biome : 'Fog of War',
      centerWorldX: Math.round(this.targetX),
      centerWorldZ: Math.round(this.targetZ),
      zoomLevel: this.computeZoomLevel(this.distance),
      showBorders: this.showBorders,
      playerScreenX: pProj.x,
      playerScreenY: pProj.y,
      playerVisible: pProj.visible && pProj.x >= 0 && pProj.x <= width && pProj.y >= 0 && pProj.y <= height,
      playerHeadingScreenRad,
      markers,
      questPins,
      regions,
      kingdoms,
    };
  }

  private disposeAllTilesAndLandmarks(): void {
    for (let lod = 0; lod < 3; lod++) {
      for (const tile of this.tilesByLod[lod].values()) {
        this.disposeTile(tile);
      }
      this.tilesByLod[lod].clear();
    }
    this.fallbackLod = null;
    for (let lod = 0; lod < 3; lod++) {
      this.lodGroups[lod].position.y = 0;
    }

    for (const entry of this.landmarkMeshes.values()) {
      this.scene.remove(entry.mesh);
      entry.mesh.geometry.dispose();
    }
    this.landmarkMeshes.clear();
  }

  public dispose(): void {
    this.disposeAllTilesAndLandmarks();
    this.terrainMat.dispose();
    this.waterMat.dispose();
    this.beaconArrow.geometry.dispose();
    (this.beaconArrow.material as THREE.Material).dispose();
    this.beaconRing.geometry.dispose();
    (this.beaconRing.material as THREE.Material).dispose();
  }
}
