import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  isVoxelSolidForCollision,
  SEA_LEVEL,
} from '../constants';
import {
  AchievementSnapshot,
  AchievementUnlockEvent,
  BiomeId,
  BoatPrompt,
  CaravanPostPrompt,
  CaravanStationContext,
  ChimneyAnchor,
  DialogueMessage,
  DialogueSession,
  FootstepSurface,
  HarborPostPrompt,
  HarborStationContext,
  HudSnapshot,
  KingdomCrestData,
  LandmarkDescriptor,
  LandmarkKind,
  LanternAnchor,
  LostItemPickupPrompt,
  MapOverlaySnapshot,
  NearbyNpcPrompt,
  NpcIdentity,
  QuestProgressSnapshot,
  QuestRecord,
  ShopItemId,
  TerrainColumnSample,
  VoxelId,
  WaterfallMistAnchor,
  WeatherMode,
  WindmillBlueprint,
} from '../types';
import {
  ECONOMY_LABELS_I18N,
  formatNpcDisplayName,
  getLocalizedActivityLabel,
  getLocalizedRoleTitle,
  Language,
  translateKingdomCrest,
  translateKingdomMotto,
  translateKingdomName,
  UI_STRINGS,
} from '../i18n';
import { AchievementSystem } from './achievementSystem';
import { AmbientEffectsSystem } from './ambientEffects';
import { AtmosphereSystem, formatTimeOfDay, getNightFactor, getTimePhase } from './atmosphere';
import { BoatSystem } from './boatSystem';
import { CampSystem } from './campSystem';
import { CaravanSystem } from './caravanSystem';
import { CharacterAppearance } from './characterCustomization';
import { ChunkStreamingManager } from './chunkStreamer';
import { DetailedSettlementSystem } from './detailedArchitecture';
import { createDialogueSession, selectDialogueTopic } from './dialogue';
import { DistantVistaRing } from './distantVista';
import { ExplorationTracker } from './explorationTracker';
import { InteractionParticleSystem, isFoliageVoxel } from './interactionParticles';
import { toKingdomCrestData } from './kingdoms';
import { LivingWorldSystem } from './livingWorld';
import { PoiAmbienceProfile, resolvePoiAmbienceProfile } from './poiAudioProfiles';
import { QuestSystem } from './questSystem';
import { QuestWorldObjectsSystem } from './questWorldObjects';
import { RoadTravelerSystem } from './roadTravelers';
import { ShipTravelSystem } from './shipTravelSystem';
import { getLocalizedShopItemName, getShopItemDef } from './shopCatalog';
import { ProceduralSoundscape } from './soundscape';
import { InputState, VoxelTraveler, WorldCollisionQuery } from './traveler';
import { createVoxelMaterials, VoxelMaterialBundle } from './voxelMaterials';
import { WeatherSystem } from './weatherSystem';
import { WorldGenerator } from './worldGen';
import { WorldMap3D } from './worldMap3D';

const _camFwd = new THREE.Vector3();
const HEIGHT_CACHE_SIZE = 2048;
const HEIGHT_CACHE_MASK = HEIGHT_CACHE_SIZE - 1;

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLandmarkDiscovered: (
    name: string,
    subtitle: string,
    description?: string | null,
    kingdom?: KingdomCrestData | null
  ) => void;
  onMapUpdate?: (snapshot: MapOverlaySnapshot | null) => void;
  onDialogueChange?: (session: DialogueSession | null) => void;
  onQuestProgressChange?: (snapshot: QuestProgressSnapshot) => void;
  onAchievementsChange?: (snapshot: AchievementSnapshot) => void;
  onAchievementUnlocked?: (event: AchievementUnlockEvent) => void;
  onCaravanStationOpen?: (context: CaravanStationContext) => void;
  onHarborStationOpen?: (context: HarborStationContext) => void;
  onQuestEventBanner?: (banner: {
    name: string;
    subtitle: string;
    description?: string | null;
    goldEarned?: number | null;
  }) => void;
  onContextLost?: (lost: boolean) => void;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/**
 * Maps any terrain or 0.5m settlement VoxelId to its corresponding acoustic footstep surface.
 */
export function mapVoxelToFootstepSurface(vox: VoxelId): FootstepSurface {
  switch (vox) {
    case VoxelId.WATER:
      return 'water';
    case VoxelId.SNOW:
      return 'snow';
    case VoxelId.SAND:
      return 'sand';
    case VoxelId.PLANK:
    case VoxelId.PIER_WOOD:
    case VoxelId.WOOD_OAK:
    case VoxelId.WOOD_PINE:
    case VoxelId.WOOD_BIRCH:
    case VoxelId.WOOD_ACACIA:
    case VoxelId.WOOD_PALM:
    case VoxelId.WOOD_JUNGLE:
    case VoxelId.TIMBER_DARK:
    case VoxelId.TABLE_WOOD:
    case VoxelId.FENCE_WOOD:
    case VoxelId.LOG_STACK:
    case VoxelId.BAMBOO:
    case VoxelId.BOOKSHELF:
    case VoxelId.BREAD_SHELF:
    case VoxelId.FISH_CRATE:
      return 'wood';
    case VoxelId.STONE:
    case VoxelId.CLIFF_STONE:
    case VoxelId.COBBLE:
    case VoxelId.STONE_BRICK:
    case VoxelId.MOSSY_BRICK:
    case VoxelId.DARK_SLATE:
    case VoxelId.SANDSTONE_BRICK:
    case VoxelId.RED_SANDSTONE:
    case VoxelId.WHITE_MARBLE:
    case VoxelId.BRICK_CHIMNEY:
    case VoxelId.COASTAL_ROCK:
    case VoxelId.ROCK_CLUSTER:
    case VoxelId.ROCKY_SCREE:
    case VoxelId.ROOF_SLATE:
    case VoxelId.ROOF_TERRACOTTA:
    case VoxelId.ROOF_EMERALD:
    case VoxelId.ROOF_ROYAL_BLUE:
    case VoxelId.ROOF_OCHRE:
    case VoxelId.TEAL_GLAZE_TILE:
    case VoxelId.PLASTER:
    case VoxelId.ANVIL_IRON:
    case VoxelId.ORE_IRON:
    case VoxelId.ORE_GOLD:
    case VoxelId.MINE_RAIL:
    case VoxelId.MINE_CART:
    case VoxelId.CRYSTAL:
    case VoxelId.CRYSTAL_AMETHYST:
      return 'stone';
    case VoxelId.PATH_GRAVEL:
    case VoxelId.DIRT:
    case VoxelId.FARMLAND:
      return 'gravel';
    default:
      return 'grass';
  }
}

function isTextTypingTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    const t = target.type.toLowerCase();
    return t !== 'range' && t !== 'checkbox' && t !== 'radio' && t !== 'button' && t !== 'submit';
  }
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return false;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class VoxelWorldEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envTexture: THREE.Texture;

  private readonly materials: VoxelMaterialBundle;
  private readonly chunkStreamer: ChunkStreamingManager;
  private lastPlayerChunkX = Number.NaN;
  private lastPlayerChunkZ = Number.NaN;

  // Fast 2048-slot direct-mapped surface height cache for columns outside loaded chunks
  private readonly heightCacheX = new Int32Array(HEIGHT_CACHE_SIZE);
  private readonly heightCacheZ = new Int32Array(HEIGHT_CACHE_SIZE);
  private readonly heightCacheVal = new Int16Array(HEIGHT_CACHE_SIZE);
  private readonly heightCacheValid = new Uint8Array(HEIGHT_CACHE_SIZE);
  private readonly worldCollisionQuery: WorldCollisionQuery;

  private worldGen: WorldGenerator;
  private readonly atmosphere: AtmosphereSystem;
  private readonly weather: WeatherSystem;
  private readonly distantVista: DistantVistaRing;
  private readonly ambientFx: AmbientEffectsSystem;
  private readonly interactionFx: InteractionParticleSystem;
  private readonly detailedSettlements: DetailedSettlementSystem;
  private readonly livingWorld: LivingWorldSystem;
  private readonly boats: BoatSystem;
  private readonly caravans: CaravanSystem;
  private readonly ships: ShipTravelSystem;
  private readonly roadTravelers: RoadTravelerSystem;
  private readonly traveler: VoxelTraveler;
  private readonly campSystem: CampSystem;
  private readonly worldMap: WorldMap3D;
  private readonly quests = new QuestSystem();
  private readonly achievements: AchievementSystem;
  private readonly questWorld: QuestWorldObjectsSystem;
  public readonly soundscape = new ProceduralSoundscape();
  private lastAchievementStatsSig = '';

  // Cached active landmark anchors aggregated across loaded chunks
  private activeLanterns: LanternAnchor[] = [];
  private activeChimneys: ChimneyAnchor[] = [];
  private activeWindmills: WindmillBlueprint[] = [];
  private activeWaterfalls: WaterfallMistAnchor[] = [];
  private activeLandmarks: LandmarkDescriptor[] = [];

  // Dynamic day-night state (24 in-game hours = 24 real minutes = 1440s)
  private timeOfDay = 0.44;
  private isDayCyclePaused = false;
  private readonly dayCycleDurationSec = 1440;

  // Rest-until-morning transition state
  private sleepState: {
    elapsed: number;
    duration: number;
    woken: boolean;
    title: string;
    subtitle: string;
  } | null = null;

  // Discovery, 3D World Map, NPC Dialogue, Quests & HUD throttling
  private lastActiveLandmarkId: string | null = null;
  private lastKingdomId: string | null = null;
  private discoveredLandmarks = new Set<string>();
  private readonly exploration = new ExplorationTracker();
  private isMapOpen = false;
  private lang: Language = 'en';
  private activeDialogue: DialogueSession | null = null;
  private activeDialogueLandmark: LandmarkDescriptor | null = null;
  private activeDialogueActor: {
    id: string;
    identity: NpcIdentity;
    landmark: LandmarkDescriptor;
    x: number;
    z: number;
  } | null = null;
  private hudAccum = 0;
  private wildlifeSyncAccum = 0;
  private caveAcousticsAccum = 0.25;
  private cachedCaveOpenness = 0.5;
  private cachedNearSubWater = false;
  private positionSaveAccum = 0;
  private lastSavedPosX = Number.NaN;
  private lastSavedPosY = Number.NaN;
  private lastSavedPosZ = Number.NaN;
  private lastSavedYaw = Number.NaN;

  // Scenic panoramic camera mode for the launch Main Menu
  private titleScreenMode = true;
  private titleOrbitTime = 0;
  private readonly titleCamTarget = new THREE.Vector3();
  private readonly titleLookTarget = new THREE.Vector3();

  // Input state
  private readonly input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
  };
  private isPointerLocked = false;
  private isMouseDragging = false;
  private isMapOrbitDragging = false;
  private mapTurnLeft = false;
  private mapTurnRight = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private inputPaused = false;

  // Render loop lifecycle
  private disposed = false;
  private frameId = 0;
  private lastFrameMs = performance.now();

  constructor(
    container: HTMLElement,
    initialSeed: number,
    callbacks: EngineCallbacks,
    initialLanguage: Language = 'en',
    initialAppearance?: CharacterAppearance
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.lang = initialLanguage;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.achievements = new AchievementSystem(initialSeed);

    // 1. Modern WebGLRenderer calibrated for Cube World crispness & software-WebGL safety
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const dom = this.renderer.domElement;
    dom.style.display = 'block';
    dom.style.width = '100%';
    dom.style.height = '100%';
    container.appendChild(dom);

    // 2. Scene + Procedural RoomEnvironment PBR reflections (dynamically modulated for lush GI fill)
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();

    // 3. Camera (extended 1,650m far plane for panoramic 1,280m tiled vista + 1,480m sky dome)
    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.25,
      1650
    );

    // 4. Core World, Atmosphere, Weather & Shared PBR Voxel Material Bundle
    this.worldGen = new WorldGenerator(initialSeed);
    this.atmosphere = new AtmosphereSystem(this.scene, this.isSoftwareGl);
    this.weather = new WeatherSystem(this.scene, initialSeed, this.isSoftwareGl);
    this.materials = createVoxelMaterials(
      this.atmosphere.atmosUniforms,
      this.weather.wetnessUniform,
      this.weather.windSpeedUniform
    );

    this.chunkStreamer = new ChunkStreamingManager(
      this.scene,
      this.materials.terrainMaterial,
      this.materials.emissiveMaterial,
      this.materials.waterMaterial,
      this.isSoftwareGl
    );

    this.worldCollisionQuery = {
      isSolid: this.isSolidAt,
      isSolidFine: this.isSolidFineAt,
      isWater: this.isWaterAt,
      getSurfaceHeight: this.getSurfaceHeight,
    };

    // 5. Subsystems
    this.distantVista = new DistantVistaRing(
      this.materials.terrainMaterial,
      this.materials.waterMaterial
    );
    this.scene.add(this.distantVista.group);
    this.ambientFx = new AmbientEffectsSystem(this.scene);
    this.interactionFx = new InteractionParticleSystem(this.scene);
    this.detailedSettlements = new DetailedSettlementSystem(
      this.scene,
      this.materials.terrainMaterial,
      this.materials.emissiveMaterial,
      this.isSoftwareGl
    );
    this.livingWorld = new LivingWorldSystem(this.scene);
    this.boats = new BoatSystem(this.scene);
    this.caravans = new CaravanSystem(this.scene);
    this.ships = new ShipTravelSystem(this.scene);
    this.roadTravelers = new RoadTravelerSystem(this.scene);
    this.traveler = new VoxelTraveler(this.scene, initialAppearance);
    this.campSystem = new CampSystem(this.scene);
    this.questWorld = new QuestWorldObjectsSystem(
      this.scene,
      this.materials.terrainMaterial,
      this.materials.emissiveMaterial,
      this.isSoftwareGl
    );
    this.worldMap = new WorldMap3D(
      container.clientWidth || window.innerWidth,
      Math.max(1, container.clientHeight || window.innerHeight)
    );

    // Spawn on a memorable sunlit scenic overlook facing a nearby valley village
    this.spawnInitialWorld();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHudSnapshot();

    this.lastFrameMs = performance.now();
    this.tick();
  }

  private getDiscoveryStorageKey(seed: number): string {
    return `voxelverse_discovered_landmarks_${seed}`;
  }

  private loadDiscoveredLandmarks(seed: number): void {
    this.discoveredLandmarks.clear();
    try {
      const raw = localStorage.getItem(this.getDiscoveryStorageKey(seed));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const id of parsed) {
            if (typeof id === 'string') this.discoveredLandmarks.add(id);
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  private saveDiscoveredLandmarks(): void {
    try {
      localStorage.setItem(
        this.getDiscoveryStorageKey(this.worldGen.seed),
        JSON.stringify(Array.from(this.discoveredLandmarks))
      );
    } catch {
      // Ignore storage access errors
    }
  }

  private static readonly PLAYER_POS_STORAGE_KEY = 'voxelverse_last_player_position_v1';

  private loadSavedPlayerPosition(seed: number): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    camYaw: number;
    camPitch: number;
  } | null {
    try {
      const raw = localStorage.getItem(VoxelWorldEngine.PLAYER_POS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.seed !== seed) return null;
      const x = Number(parsed.x);
      const y = Number(parsed.y);
      const z = Number(parsed.z);
      const yaw = Number(parsed.yaw);
      const camYaw = Number.isFinite(Number(parsed.camYaw)) ? Number(parsed.camYaw) : yaw;
      const camPitch = Number.isFinite(Number(parsed.camPitch))
        ? THREE.MathUtils.clamp(Number(parsed.camPitch), -0.48, 1.18)
        : 0.26;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(z) ||
        !Number.isFinite(yaw) ||
        y < 1 ||
        y >= CHUNK_HEIGHT - 2
      ) {
        return null;
      }
      return { x, y, z, yaw, camYaw, camPitch };
    } catch {
      return null;
    }
  }

  private savePlayerPosition(force = false): void {
    const pos = this.traveler.position;
    const yaw = this.traveler.facingYaw;
    if (
      !Number.isFinite(pos.x) ||
      !Number.isFinite(pos.y) ||
      !Number.isFinite(pos.z) ||
      !Number.isFinite(yaw)
    ) {
      return;
    }
    if (!force && Number.isFinite(this.lastSavedPosX)) {
      const dx = pos.x - this.lastSavedPosX;
      const dy = pos.y - this.lastSavedPosY;
      const dz = pos.z - this.lastSavedPosZ;
      const dYaw = Math.abs(yaw - this.lastSavedYaw);
      if (dx * dx + dy * dy + dz * dz < 0.25 && dYaw < 0.15) {
        return;
      }
    }
    this.lastSavedPosX = pos.x;
    this.lastSavedPosY = pos.y;
    this.lastSavedPosZ = pos.z;
    this.lastSavedYaw = yaw;
    try {
      localStorage.setItem(
        VoxelWorldEngine.PLAYER_POS_STORAGE_KEY,
        JSON.stringify({
          seed: this.worldGen.seed,
          x: Math.round(pos.x * 100) / 100,
          y: Math.round(pos.y * 100) / 100,
          z: Math.round(pos.z * 100) / 100,
          yaw: Math.round(yaw * 1000) / 1000,
          camYaw: Math.round(this.traveler.camYaw * 1000) / 1000,
          camPitch: Math.round(this.traveler.camPitch * 1000) / 1000,
        })
      );
    } catch {
      // Ignore storage access errors
    }
  }

  private clearSavedPlayerPosition(): void {
    this.lastSavedPosX = Number.NaN;
    this.lastSavedPosY = Number.NaN;
    this.lastSavedPosZ = Number.NaN;
    this.lastSavedYaw = Number.NaN;
    try {
      localStorage.removeItem(VoxelWorldEngine.PLAYER_POS_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  private emitAchievementsIfChanged(force = false): void {
    const snap = this.achievements.getSnapshot();
    const sig = `${snap.unlockedCount}:${snap.stats.highestAltitude}:${snap.stats.deepestCaveDepth}:${snap.stats.caveSectorsVisited}:${snap.stats.biomeWondersDiscovered}:${snap.stats.legendaryClassesDiscovered}`;
    if (force || sig !== this.lastAchievementStatsSig) {
      this.lastAchievementStatsSig = sig;
      this.callbacks.onAchievementsChange?.(snap);
    }
  }

  private handleAchievementUnlocks(
    events: AchievementUnlockEvent[],
    allowBanner: boolean
  ): void {
    if (events.length === 0) {
      this.emitAchievementsIfChanged(false);
      return;
    }
    let totalGoldEarned = 0;
    for (const ev of events) {
      totalGoldEarned += ev.rewardGold;
    }
    if (totalGoldEarned > 0) {
      this.quests.addGold(totalGoldEarned);
      this.callbacks.onQuestProgressChange?.(this.quests.getSnapshot());
    }
    this.emitAchievementsIfChanged(true);
    if (allowBanner && !this.titleScreenMode) {
      this.soundscape.playAchievementUnlocked();
      for (const ev of events) {
        this.callbacks.onAchievementUnlocked?.(ev);
      }
    }
  }

  private recordLandmarkDiscovery(lm: LandmarkDescriptor, allowAchievementBanner = true): void {
    if (!this.discoveredLandmarks.has(lm.id)) {
      this.discoveredLandmarks.add(lm.id);
      this.saveDiscoveredLandmarks();
    }
    const unlocked = this.achievements.recordLandmark(lm);
    this.handleAchievementUnlocks(unlocked, allowAchievementBanner);
  }

  private spawnInitialWorld(): void {
    const savedPos = this.loadSavedPlayerPosition(this.worldGen.seed);
    const spawn = savedPos
      ? { x: savedPos.x, y: savedPos.y, z: savedPos.z, yaw: savedPos.yaw }
      : this.worldGen.findScenicSpawn();
    this.traveler.spawnAt(spawn.x, spawn.y, spawn.z, spawn.yaw);
    if (savedPos) {
      this.traveler.camYaw = savedPos.camYaw;
      this.traveler.camPitch = savedPos.camPitch;
    }
    this.lastPlayerChunkX = Number.NaN;
    this.lastPlayerChunkZ = Number.NaN;
    this.lastActiveLandmarkId = null;
    this.lastKingdomId = this.worldGen.kingdoms.getKingdomAt(spawn.x, spawn.z).id;

    this.loadDiscoveredLandmarks(this.worldGen.seed);
    this.exploration.loadForSeed(this.worldGen.seed);
    this.quests.loadForSeed(this.worldGen.seed);
    this.achievements.loadForSeed(this.worldGen.seed);
    this.lastAchievementStatsSig = '';
    this.quests.relocalizeOwnedGear(this.lang);
    this.applyOwnedGearPerks();
    this.syncQuestWorldAndMarkers();
    this.exploration.recordPosition(spawn.x, spawn.z);
    // Mark nearby starting village as discovered so the map shows an initial marker
    const nearSpawn = this.worldGen.landmarks.getNearbyLandmarks(spawn.x, spawn.z, 1);
    for (const lm of nearSpawn) {
      if (Math.hypot(lm.centerX - spawn.x, lm.centerZ - spawn.z) < 165) {
        this.recordLandmarkDiscovery(lm, false);
      }
    }
    this.emitAchievementsIfChanged(true);
    this.worldMap.invalidate();

    // Immediately generate the 3x3 core chunks around spawn so ground is solid on frame 1
    const scx = Math.floor(spawn.x / CHUNK_SIZE);
    const scz = Math.floor(spawn.z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        this.chunkStreamer.loadChunkSync(scx + dx, scz + dz, this.worldGen);
      }
    }

    this.chunkStreamer.refreshQueue(scx, scz, Math.sin(spawn.yaw), Math.cos(spawn.yaw));
    this.rebuildActiveAnchors(true);

    // Ensure restored elevation clears terrain/settlement geometry and floats cleanly above open water
    if (savedPos) {
      const bx = Math.floor(savedPos.x);
      const bz = Math.floor(savedPos.z);
      let safeY = savedPos.y;
      const isBlockedAt = (yVal: number): boolean =>
        this.isSolidAt(bx, Math.floor(yVal + 0.08), bz) ||
        this.isSolidAt(bx, Math.floor(yVal + 1.1), bz);

      if (isBlockedAt(safeY)) {
        let cleared = false;
        for (let step = 1; step <= 6; step++) {
          const cand = Math.floor(safeY) + step;
          if (!isBlockedAt(cand)) {
            safeY = cand;
            cleared = true;
            break;
          }
        }
        if (!cleared) {
          safeY = Math.max(SEA_LEVEL + 1, this.getSurfaceHeight(savedPos.x, savedPos.z) + 1.1);
        }
      }
      if (safeY < SEA_LEVEL + 0.15 && this.isWaterAt(bx, Math.floor(SEA_LEVEL), bz)) {
        safeY = SEA_LEVEL + 0.2;
      }
      safeY = THREE.MathUtils.clamp(safeY, 2, CHUNK_HEIGHT - 3);
      this.traveler.position.y = safeY;
      this.traveler.root.position.y = safeY;
      this.lastSavedPosX = this.traveler.position.x;
      this.lastSavedPosY = safeY;
      this.lastSavedPosZ = this.traveler.position.z;
      this.lastSavedYaw = this.traveler.facingYaw;
    }

    this.distantVista.updateCenter(
      spawn.x,
      spawn.z,
      this.worldGen,
      true,
      this.detailedSettlements.getLoadedLandmarkIds()
    );
    this.livingWorld.syncWildlifeAround(this.traveler.position, this.worldGen);
  }

  public regenerateWorld(newSeed: number): void {
    // Cleanly dispose all existing chunk meshes and entities
    this.chunkStreamer.clearAll();
    this.heightCacheValid.fill(0);
    this.livingWorld.clearAll();
    this.detailedSettlements.clearAll();
    this.distantVista.reset();
    this.questWorld.clearAll();
    this.boats.clearAll();
    this.caravans.clearAll();
    this.ships.clearAll();
    this.roadTravelers.clearAll();
    this.traveler.isSailing = false;
    this.traveler.isRidingCaravan = false;
    this.traveler.isRidingShip = false;
    this.ambientFx.syncWindmills([]);
    this.campSystem.packUp();
    this.sleepState = null;
    this.closeDialogue();

    this.clearSavedPlayerPosition();
    this.worldGen = new WorldGenerator(newSeed);
    this.weather.resetForSeed(newSeed);
    this.titleOrbitTime = 0;
    this.spawnInitialWorld();
    if (this.isMapOpen) {
      this.worldMap.openAt(this.traveler.position, this.worldGen, this.exploration);
    }
    this.emitHudSnapshot();
  }

  private findNearbyInn(): { landmarkName: string; dist: number } | null {
    const px = this.traveler.position.x;
    const py = this.traveler.position.y;
    const pz = this.traveler.position.z;
    const nearby = this.worldGen.landmarks.getNearbyLandmarks(px, pz, 1);

    for (const lm of nearby) {
      if (lm.kind !== 'village' && lm.kind !== 'city') continue;
      for (const b of lm.buildings) {
        if (b.role !== 'inn') continue;
        const halfW = Math.floor(b.width / 2) + 4.8;
        const halfD = Math.floor(b.depth / 2) + 4.8;
        if (
          Math.abs(px - b.x) <= halfW &&
          Math.abs(pz - b.z) <= halfD &&
          Math.abs(py - b.baseY) <= 6.5
        ) {
          return {
            landmarkName: lm.name,
            dist: Math.hypot(px - b.x, pz - b.z),
          };
        }
      }
    }
    return null;
  }

  public toggleCamp(): void {
    if (this.isMapOpen || this.sleepState) return;
    this.soundscape.unlock();

    // If already standing beside your camp, pack it up cleanly
    if (this.campSystem.isActive() && this.campSystem.distanceTo(this.traveler.position) < 6.5) {
      this.campSystem.packUp();
      this.soundscape.playCampPack();
      this.emitHudSnapshot();
      return;
    }

    // Cannot pitch camp while sailing, swimming, or mid-air gliding
    if (this.boats.isSailing() || this.traveler.isSwimming || !this.traveler.isGrounded) {
      return;
    }

    // Pick a grounded clearing ~2.8 blocks in front of the traveler (or right beside feet if water/cliff)
    const fwdX = Math.sin(this.traveler.camYaw);
    const fwdZ = Math.cos(this.traveler.camYaw);
    let targetX = this.traveler.position.x + fwdX * 2.8;
    let targetZ = this.traveler.position.z + fwdZ * 2.8;

    let groundY = this.getSurfaceHeight(targetX, targetZ);
    const playerGroundY = Math.floor(this.traveler.position.y);

    // If the forward spot is water or too steep, fall back cleanly to right beside the traveler
    if (groundY <= SEA_LEVEL || Math.abs(groundY + 1 - playerGroundY) > 2.5) {
      targetX = this.traveler.position.x + fwdX * 1.4;
      targetZ = this.traveler.position.z + fwdZ * 1.4;
      groundY = playerGroundY - 1;
    }

    // Orient tent mouth toward the traveler (tent is at local -Z facing fire at origin)
    const campYaw = Math.atan2(this.traveler.position.x - targetX, this.traveler.position.z - targetZ);
    this.campSystem.pitchAt(targetX, groundY + 1, targetZ, campYaw);
    this.soundscape.playCampPitch();
    this.emitHudSnapshot();
  }

  public toggleSit(): boolean {
    if (
      this.isMapOpen ||
      this.sleepState ||
      this.boats.isSailing() ||
      this.caravans.isRiding() ||
      this.ships.isRiding()
    ) {
      return false;
    }
    this.soundscape.unlock();
    const nowSitting = this.traveler.toggleSitting();
    this.soundscape.playUiTap(nowSitting ? 0.9 : 1.08);
    this.emitHudSnapshot();
    return nowSitting;
  }

  public restUntilMorning(): void {
    if (this.isMapOpen || this.sleepState) return;
    this.soundscape.unlock();

    const inn = this.findNearbyInn();
    const nearCamp = this.campSystem.isActive() && this.campSystem.distanceTo(this.traveler.position) < 6.5;

    if (!inn && !nearCamp) return;

    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.jump = false;
    this.input.sprint = false;

    const s = UI_STRINGS[this.lang];
    const title = inn ? s.restingAtInnTitle(inn.landmarkName) : s.restingAtCampTitle;
    const subtitle = inn ? s.restingAtInnSubtitle : s.restingAtCampSubtitle;

    this.sleepState = {
      elapsed: 0,
      duration: 2.5,
      woken: false,
      title,
      subtitle,
    };
    this.soundscape.playRestLullaby();
    this.emitHudSnapshot();
  }

  private isSolidFineAt = (wx: number, wy: number, wz: number): boolean => {
    if (this.isSolidAt(Math.floor(wx), Math.floor(wy), Math.floor(wz))) return true;
    return this.detailedSettlements.isSolidAt(wx, wy, wz);
  };

  private getWalkableSurfaceHeight = (wx: number, wz: number): number => {
    const baseH = this.getSurfaceHeight(wx, wz);
    const floorY = this.detailedSettlements.getWalkableFloorY(wx, wz, baseH + 1.0);
    return floorY - 1.0;
  };

  private getWorldCollisionQuery(): WorldCollisionQuery {
    return this.worldCollisionQuery;
  }

  public handleBoatAction(): void {
    if (this.isMapOpen || this.sleepState || this.activeDialogue) return;
    this.soundscape.unlock();
    const worldQuery = this.getWorldCollisionQuery();

    if (this.boats.isSailing()) {
      const landing = this.boats.disembark(worldQuery);
      this.traveler.isSailing = false;
      if (landing) {
        this.traveler.position.set(landing.x, landing.y, landing.z);
        this.traveler.velocity.set(0, 0, 0);
      }
      this.soundscape.playBoatLaunch();
      this.emitHudSnapshot();
      return;
    }

    const nearBoat = this.boats.findNearestBoat(this.traveler.position, 4.9);
    if (nearBoat) {
      this.boats.boardBoat(nearBoat.boat);
      this.traveler.isGliding = false;
      this.traveler.isClimbing = false;
      this.traveler.isSailing = true;
      this.soundscape.playBoatLaunch();
      this.emitHudSnapshot();
      return;
    }

    const launchSpot = this.boats.findWaterLaunchSpot(
      this.traveler.position,
      this.traveler.camYaw,
      worldQuery
    );
    if (launchSpot) {
      if (!this.quests.hasGear('boat')) {
        this.notifyLockedGear('boat');
        return;
      }
      const skiff = this.boats.launchPlayerBoat(launchSpot.x, launchSpot.z, launchSpot.yaw);
      this.boats.boardBoat(skiff);
      this.traveler.isGliding = false;
      this.traveler.isClimbing = false;
      this.traveler.isSailing = true;
      this.soundscape.playBoatLaunch();
      this.emitHudSnapshot();
    } else if (!this.quests.hasGear('boat')) {
      this.notifyLockedGear('boat');
    }
  }

  public toggleBoatSail(): void {
    if (this.isMapOpen || this.sleepState || this.activeDialogue) return;
    if (!this.boats.isSailing()) return;
    this.soundscape.unlock();
    const deployed = this.boats.toggleSail();
    this.soundscape.playSailToggle(deployed);
    this.emitHudSnapshot();
  }

  private findClosestTalkableActor() {
    const villageNpc = this.livingWorld.findNearestTalkableNpc(
      this.traveler.position,
      this.traveler.camYaw,
      5.6
    );
    const roadLeader = this.roadTravelers.findNearestTalkableLeader(
      this.traveler.position,
      this.traveler.camYaw,
      5.8
    );

    if (villageNpc && roadLeader) {
      return villageNpc.dist <= roadLeader.dist
        ? { source: 'village' as const, actor: villageNpc.actor, dist: villageNpc.dist }
        : { source: 'road' as const, actor: roadLeader.actor, dist: roadLeader.dist };
    }
    if (villageNpc) {
      return { source: 'village' as const, actor: villageNpc.actor, dist: villageNpc.dist };
    }
    if (roadLeader) {
      return { source: 'road' as const, actor: roadLeader.actor, dist: roadLeader.dist };
    }
    return null;
  }

  public openDialogueWithNearbyNpc(): void {
    if (this.isMapOpen || this.sleepState || this.activeDialogue || this.boats.isSailing()) return;
    this.soundscape.unlock();

    const found = this.findClosestTalkableActor();
    if (!found) return;

    this.setSpyglassActive(false, false);
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.jump = false;
    this.input.sprint = false;
    this.isMouseDragging = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }

    const session = createDialogueSession(
      found.actor.identity,
      found.actor.landmark,
      this.worldGen,
      this.lang,
      this.timeOfDay
    );
    this.activeDialogue = session;
    this.activeDialogueLandmark = found.actor.landmark;
    this.activeDialogueActor = {
      id: found.actor.id,
      identity: found.actor.identity,
      landmark: found.actor.landmark,
      x: found.actor.x,
      z: found.actor.z,
    };
    this.livingWorld.setTalkingNpcId(found.source === 'village' ? found.actor.id : null);
    this.roadTravelers.setTalkingActorId(found.source === 'road' ? found.actor.id : null);
    this.applyDialogueMapDiscoveries(session.messages[0]);
    this.soundscape.playDialogueOpen();
    this.soundscape.playNpcSpeech({
      personality: session.npc.personality,
      voiceSeed: session.npc.voiceSeed,
      isGreeting: true,
      textLength: session.messages[0]?.text.length,
    });
    this.callbacks.onDialogueChange?.(session);
    this.emitHudSnapshot();
  }

  public selectDialogueTopic(topicId: string): void {
    if (!this.activeDialogue || !this.activeDialogueLandmark) return;
    const next = selectDialogueTopic(
      this.activeDialogue,
      topicId,
      this.activeDialogueLandmark,
      this.worldGen,
      this.lang,
      this.timeOfDay
    );
    this.activeDialogue = next;
    const newestMsg = next.messages[next.messages.length - 1];
    const revealedNew = this.applyDialogueMapDiscoveries(newestMsg);
    if (revealedNew) {
      this.soundscape.playVillageDiscoveryChime();
    } else {
      this.soundscape.playDialogueTopic();
    }
    this.soundscape.playNpcSpeech({
      personality: next.npc.personality,
      voiceSeed: next.npc.voiceSeed,
      tone: newestMsg?.tone,
      textLength: newestMsg?.text.length,
    });
    this.callbacks.onDialogueChange?.(next);
  }

  private applyDialogueMapDiscoveries(msg: DialogueMessage | undefined): boolean {
    if (!msg?.revealedPlaces || msg.revealedPlaces.length === 0) return false;
    let anyNew = false;
    let anyLandmarkSaved = false;
    for (const place of msg.revealedPlaces) {
      if (this.exploration.recordPosition(place.x, place.z)) {
        anyNew = true;
      }
      if (place.kind === 'landmark' && place.id && !this.discoveredLandmarks.has(place.id)) {
        this.discoveredLandmarks.add(place.id);
        anyLandmarkSaved = true;
        anyNew = true;
      }
    }
    if (anyLandmarkSaved) {
      this.saveDiscoveredLandmarks();
    }
    if (anyNew) {
      this.worldMap.invalidate();
      this.emitHudSnapshot();
    }
    return anyNew;
  }

  public closeDialogue(): void {
    if (!this.activeDialogue) return;
    const closingNpc = this.activeDialogue.npc;
    this.activeDialogue = null;
    this.activeDialogueLandmark = null;
    this.activeDialogueActor = null;
    this.livingWorld.setTalkingNpcId(null);
    this.roadTravelers.setTalkingActorId(null);
    this.soundscape.playDialogueClose();
    this.soundscape.playNpcSpeech({
      personality: closingNpc.personality,
      voiceSeed: closingNpc.voiceSeed,
      isFarewell: true,
    });
    this.callbacks.onDialogueChange?.(null);
    this.emitHudSnapshot();
  }

  private syncQuestWorldAndMarkers(): void {
    this.questWorld.syncActiveLostItems(
      this.quests.getActiveQuests(),
      this.worldGen,
      this.getSurfaceHeight
    );
    this.livingWorld.syncQuestMarkers((npcId, lm) =>
      this.quests.getNpcQuestMarker(npcId, lm)
    );
    this.callbacks.onQuestProgressChange?.(this.quests.getSnapshot());
  }

  public getQuestSnapshot(): QuestProgressSnapshot {
    return this.quests.getSnapshot();
  }

  public getAchievementSnapshot(): AchievementSnapshot {
    return this.achievements.getSnapshot();
  }

  private applyOwnedGearPerks(): void {
    this.traveler.speedMultiplier = this.quests.hasGear('swift_boots') ? 1.18 : 1.0;
    this.exploration.setRadiusMultiplier(this.quests.hasGear('map_compass') ? 1.45 : 1.0);
    if (!this.quests.hasGear('lantern_charm')) {
      this.traveler.setLanternGlow(0);
    }
  }

  private notifyLockedGear(itemId: ShopItemId): void {
    const def = getShopItemDef(itemId);
    const s = UI_STRINGS[this.lang];
    this.soundscape.unlock();
    this.soundscape.playUiTap(0.76);
    this.callbacks.onQuestEventBanner?.({
      name: s.gearLockedTitle(getLocalizedShopItemName(def, this.lang)),
      subtitle: s.gearLockedSubtitle(def.priceGold),
    });
  }

  public purchaseShopItem(itemId: ShopItemId): {
    ok: boolean;
    reason?: 'already_owned' | 'insufficient_gold';
    remainingGold: number;
  } {
    this.soundscape.unlock();
    const res = this.quests.purchaseShopItem(itemId, this.lang);
    if (!res.ok) {
      this.soundscape.playUiTap(0.76);
      return { ok: false, reason: res.reason, remainingGold: res.remainingGold };
    }

    this.applyOwnedGearPerks();
    if (itemId === 'map_compass') {
      this.worldMap.invalidate();
    }
    this.soundscape.playPurchaseSuccess();
    this.callbacks.onQuestProgressChange?.(this.quests.getSnapshot());
    if (res.item) {
      const s = UI_STRINGS[this.lang];
      this.callbacks.onQuestEventBanner?.({
        name: getLocalizedShopItemName(res.item, this.lang),
        subtitle: s.shopPurchasedBannerSubtitle(res.remainingGold),
        description: this.lang === 'fr' ? res.item.perkFr : res.item.perkEn,
      });
    }
    this.emitHudSnapshot();
    return { ok: true, remainingGold: res.remainingGold };
  }

  public setSpyglassActive(active: boolean, withSound = true): void {
    if (active && !this.quests.hasGear('spyglass')) return;
    if (this.traveler.isSpyglassActive === active) return;
    this.traveler.isSpyglassActive = active;
    if (active) {
      this.traveler.spyglassFov = THREE.MathUtils.clamp(this.traveler.spyglassFov, 10, 28);
    }
    if (withSound) {
      this.soundscape.playSpyglassToggle(active);
    }
    this.emitHudSnapshot();
  }

  public toggleSpyglass(): void {
    if (this.isMapOpen || this.sleepState || this.activeDialogue || this.inputPaused) return;
    if (!this.quests.hasGear('spyglass')) {
      this.notifyLockedGear('spyglass');
      return;
    }
    this.setSpyglassActive(!this.traveler.isSpyglassActive, true);
  }

  public getPlayerPosition(): { x: number; z: number } {
    return { x: this.traveler.position.x, z: this.traveler.position.z };
  }

  public getNpcLivePosition(npcId: string): { x: number; z: number } | null {
    return this.livingWorld.getNpcLivePosition(npcId);
  }

  public getActiveNpcTurnInQuests(): QuestRecord[] {
    if (!this.activeDialogueActor) return [];
    return this.quests.getTurnInQuestsForNpc(this.activeDialogueActor.id);
  }

  public getActiveNpcFetchOffer(): QuestRecord | null {
    if (!this.activeDialogueActor) return null;
    const actor = this.activeDialogueActor;
    return this.quests.getOfferForNpc(
      actor.identity,
      actor.landmark,
      actor.x,
      actor.z,
      this.worldGen,
      this.lang
    );
  }

  public getActiveNpcInProgressQuest(): QuestRecord | null {
    if (!this.activeDialogueActor) return null;
    return this.quests.getActiveQuestForNpc(this.activeDialogueActor.id);
  }

  public acceptQuest(quest: QuestRecord): { ok: boolean; reason?: 'full' | 'duplicate' } {
    const res = this.quests.acceptQuest(quest);
    if (res.ok) {
      this.soundscape.playQuestAccepted();
      if (this.activeDialogueActor) {
        this.soundscape.playNpcSpeech({
          personality: this.activeDialogueActor.identity.personality,
          voiceSeed: this.activeDialogueActor.identity.voiceSeed,
          tone: 'normal',
          textLength: 48,
        });
      }
      this.syncQuestWorldAndMarkers();
      this.emitHudSnapshot();
    }
    return res;
  }

  public pinQuest(questId: string): void {
    this.quests.pinQuest(questId);
    this.soundscape.playUiTap(1.06);
    this.callbacks.onQuestProgressChange?.(this.quests.getSnapshot());
  }

  public abandonQuest(questId: string): void {
    if (this.quests.abandonQuest(questId)) {
      this.soundscape.playUiPopClose();
      this.syncQuestWorldAndMarkers();
      this.emitHudSnapshot();
    }
  }

  public completeQuestWithActiveNpc(
    questId: string
  ): { quest: QuestRecord; goldEarned: number; totalGold: number } | null {
    if (!this.activeDialogueActor) return null;
    const result = this.quests.completeQuestWithNpc(questId, this.activeDialogueActor.id);
    if (!result) return null;
    this.soundscape.playQuestReward();
    this.soundscape.playNpcSpeech({
      personality: this.activeDialogueActor.identity.personality,
      voiceSeed: this.activeDialogueActor.identity.voiceSeed,
      tone: 'normal',
      textLength: 56,
    });
    this.syncQuestWorldAndMarkers();
    const s = UI_STRINGS[this.lang];
    this.callbacks.onQuestEventBanner?.({
      name: result.quest.title,
      subtitle: s.questCompleteBannerSubtitle(result.goldEarned),
      description: result.quest.turnInText,
      goldEarned: result.goldEarned,
    });
    this.emitHudSnapshot();
    return result;
  }

  public collectNearbyLostItem(): boolean {
    if (
      this.isMapOpen ||
      this.sleepState ||
      this.activeDialogue ||
      this.boats.isSailing() ||
      this.caravans.isRiding() ||
      this.ships.isRiding()
    ) {
      return false;
    }
    const found = this.questWorld.findNearestLostItem(this.traveler.position);
    if (!found) return false;
    const res = this.quests.collectLostItem(found.prompt.questId);
    const s = UI_STRINGS[this.lang];
    if (!res.ok) {
      if (res.reason === 'inventory_full') {
        this.soundscape.unlock();
        this.soundscape.playUiTap(0.75);
        this.callbacks.onQuestEventBanner?.({
          name: s.inventoryFullTitle,
          subtitle: s.inventoryFullBanner,
        });
      }
      return false;
    }
    const updated = res.quest!;
    this.soundscape.unlock();
    this.soundscape.playRelicFound();
    this.syncQuestWorldAndMarkers();
    this.callbacks.onQuestEventBanner?.({
      name: updated.itemName,
      subtitle: s.lostItemFoundBannerSubtitle(updated.giverName, updated.giverSettlementName),
      description: updated.title,
    });
    this.emitHudSnapshot();
    return true;
  }

  public openNearbyCaravanStation(): boolean {
    if (
      this.isMapOpen ||
      this.sleepState ||
      this.activeDialogue ||
      this.boats.isSailing() ||
      this.caravans.isRiding() ||
      this.ships.isRiding()
    ) {
      return false;
    }
    const found = this.caravans.findNearestPost(
      this.traveler.position,
      this.worldGen,
      this.discoveredLandmarks,
      this.lang
    );
    if (!found) return false;

    const ctx = this.caravans.buildStationContext(
      found.post.landmark.id,
      this.worldGen,
      this.discoveredLandmarks,
      this.lang,
      this.quests.getGold()
    );
    if (!ctx || ctx.destinations.length === 0) return false;

    const localizedKingdom = translateKingdomCrest(ctx.kingdom, this.lang) ?? ctx.kingdom;
    const localizedDestinations = ctx.destinations.map((d) => ({
      ...d,
      kingdomName: translateKingdomName(d.kingdomName, this.lang),
    }));

    this.setSpyglassActive(false, false);
    this.soundscape.unlock();
    this.soundscape.playUiPopOpen();
    this.soundscape.playNpcSpeech({
      personality: 'jovial',
      voiceSeed: Math.abs(found.post.landmark.centerX * 13 + found.post.landmark.centerZ * 29) % 997,
      isGreeting: true,
      textLength: 44,
    });
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.callbacks.onCaravanStationOpen?.({
      ...ctx,
      kingdom: localizedKingdom,
      destinations: localizedDestinations,
    });
    return true;
  }

  public startCaravanJourney(originLandmarkId: string, destLandmarkId: string): boolean {
    if (this.boats.isSailing() || this.caravans.isRiding() || this.ships.isRiding()) return false;
    this.soundscape.unlock();
    const fareGold =
      this.caravans.getDestinationFare(
        originLandmarkId,
        destLandmarkId,
        this.worldGen,
        this.discoveredLandmarks,
        this.lang
      ) ?? 8;

    const s = UI_STRINGS[this.lang];
    if (!this.quests.canAfford(fareGold)) {
      this.soundscape.playUiTap(0.76);
      this.callbacks.onQuestEventBanner?.({
        name: s.caravanInsufficientBannerTitle,
        subtitle: s.caravanInsufficientBannerSubtitle(fareGold),
      });
      return false;
    }

    const res = this.caravans.startRide(originLandmarkId, destLandmarkId, this.worldGen);
    if (!res.ok) return false;

    this.quests.spendGold(fareGold);
    this.callbacks.onQuestProgressChange?.(this.quests.getSnapshot());
    this.setSpyglassActive(false, false);
    this.soundscape.playCoinSpend();
    this.soundscape.playCaravanBell(false);
    // Frame the scenic chase camera smoothly behind the departing wagon
    if (typeof res.initialYaw === 'number') {
      this.traveler.camYaw = res.initialYaw;
      this.traveler.camPitch = 0.24;
    }
    const destLm = res.destLandmark;
    if (destLm) {
      const kDesc = this.worldGen.kingdoms.getKingdomById(destLm.kingdomId);
      const crest = kDesc ? translateKingdomCrest(toKingdomCrestData(kDesc), this.lang) : null;
      this.callbacks.onLandmarkDiscovered(
        destLm.name,
        s.caravanPaidSubtitle(destLm.name, fareGold),
        null,
        crest
      );
    }
    this.emitHudSnapshot();
    return true;
  }

  public dismountCaravan(): boolean {
    if (!this.caravans.isRiding()) return false;
    const landed = this.caravans.dismount(this.getSurfaceHeight);
    if (!landed) return false;

    this.traveler.isRidingCaravan = false;
    this.traveler.position.set(landed.x, landed.y, landed.z);
    this.traveler.velocity.set(0, 0, 0);
    this.traveler.facingYaw = landed.yaw;
    this.traveler.root.position.copy(this.traveler.position);
    this.traveler.root.rotation.y = landed.yaw;
    this.traveler.isGrounded = true;

    if (landed.arrived) {
      this.soundscape.playCaravanBell(true);
      const lm = landed.destLandmark;
      this.discoveredLandmarks.add(lm.id);
      this.exploration.recordPosition(lm.centerX, lm.centerZ);
      const kDesc = this.worldGen.kingdoms.getKingdomById(lm.kingdomId);
      const crest = kDesc ? translateKingdomCrest(toKingdomCrestData(kDesc), this.lang) : null;
      const s = UI_STRINGS[this.lang];
      this.callbacks.onLandmarkDiscovered(
        lm.name,
        s.caravanArrivedSubtitle(landed.originName),
        this.lang === 'fr' ? lm.descriptionFr : lm.description,
        crest
      );
    } else {
      this.soundscape.playUiPopClose();
    }

    this.emitHudSnapshot();
    return true;
  }

  public openNearbyHarborStation(): boolean {
    if (
      this.isMapOpen ||
      this.sleepState ||
      this.activeDialogue ||
      this.boats.isSailing() ||
      this.caravans.isRiding() ||
      this.ships.isRiding()
    ) {
      return false;
    }
    const found = this.ships.findNearestPost(
      this.traveler.position,
      this.worldGen,
      this.discoveredLandmarks,
      this.lang
    );
    if (!found) return false;

    const ctx = this.ships.buildStationContext(
      found.post.landmark.id,
      this.worldGen,
      this.discoveredLandmarks,
      this.lang,
      this.quests.getGold()
    );
    if (!ctx || ctx.destinations.length === 0) return false;

    const localizedKingdom = translateKingdomCrest(ctx.kingdom, this.lang) ?? ctx.kingdom;
    const localizedDestinations = ctx.destinations.map((d) => ({
      ...d,
      kingdomName: translateKingdomName(d.kingdomName, this.lang),
    }));

    this.setSpyglassActive(false, false);
    this.soundscape.unlock();
    this.soundscape.playUiPopOpen();
    this.soundscape.playNpcSpeech({
      personality: 'jovial',
      voiceSeed: Math.abs(found.post.landmark.centerX * 17 + found.post.landmark.centerZ * 31) % 997,
      isGreeting: true,
      textLength: 48,
    });
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.callbacks.onHarborStationOpen?.({
      ...ctx,
      kingdom: localizedKingdom,
      destinations: localizedDestinations,
    });
    return true;
  }

  public startShipVoyage(originLandmarkId: string, destLandmarkId: string): boolean {
    if (this.boats.isSailing() || this.caravans.isRiding() || this.ships.isRiding()) return false;
    this.soundscape.unlock();
    const fareGold =
      this.ships.getDestinationFare(
        originLandmarkId,
        destLandmarkId,
        this.worldGen,
        this.discoveredLandmarks,
        this.lang
      ) ?? 12;

    const s = UI_STRINGS[this.lang];
    if (!this.quests.canAfford(fareGold)) {
      this.soundscape.playUiTap(0.76);
      this.callbacks.onQuestEventBanner?.({
        name: s.harborInsufficientBannerTitle,
        subtitle: s.harborInsufficientBannerSubtitle(fareGold),
      });
      return false;
    }

    const res = this.ships.startVoyage(originLandmarkId, destLandmarkId, this.worldGen, this.lang);
    if (!res.ok) return false;

    this.quests.spendGold(fareGold);
    this.callbacks.onQuestProgressChange?.(this.quests.getSnapshot());
    this.setSpyglassActive(false, false);
    this.soundscape.playCoinSpend();
    this.soundscape.playShipBell(false);

    if (typeof res.initialYaw === 'number') {
      this.traveler.camYaw = res.initialYaw;
      this.traveler.camPitch = 0.24;
    }
    const destLm = res.destLandmark;
    if (destLm) {
      const kDesc = this.worldGen.kingdoms.getKingdomById(destLm.kingdomId);
      const crest = kDesc ? translateKingdomCrest(toKingdomCrestData(kDesc), this.lang) : null;
      this.callbacks.onLandmarkDiscovered(
        destLm.name,
        s.harborPaidSubtitle(destLm.name, fareGold),
        null,
        crest
      );
    }
    this.emitHudSnapshot();
    return true;
  }

  public dismountShip(): boolean {
    if (!this.ships.isRiding()) return false;
    const landed = this.ships.dismount(this.getSurfaceHeight);
    if (!landed) return false;

    this.traveler.isRidingShip = false;
    this.traveler.position.set(landed.x, landed.y, landed.z);
    this.traveler.velocity.set(0, 0, 0);
    this.traveler.facingYaw = landed.yaw;
    this.traveler.root.position.copy(this.traveler.position);
    this.traveler.root.rotation.y = landed.yaw;
    this.traveler.isGrounded = true;

    if (landed.arrived) {
      this.soundscape.playShipBell(true);
      const lm = landed.destLandmark;
      this.discoveredLandmarks.add(lm.id);
      this.exploration.recordPosition(lm.centerX, lm.centerZ);
      const kDesc = this.worldGen.kingdoms.getKingdomById(lm.kingdomId);
      const crest = kDesc ? translateKingdomCrest(toKingdomCrestData(kDesc), this.lang) : null;
      const s = UI_STRINGS[this.lang];
      this.callbacks.onLandmarkDiscovered(
        lm.name,
        s.harborArrivedSubtitle(landed.originName),
        this.lang === 'fr' ? lm.descriptionFr : lm.description,
        crest
      );
    } else {
      this.soundscape.playUiPopClose();
    }

    this.emitHudSnapshot();
    return true;
  }

  public openMapAt(x: number, z: number): void {
    if (!this.isMapOpen) {
      this.setMapOpen(true);
    }
    this.worldMap.panTo(x, z);
  }

  public setLanguage(lang: Language): void {
    if (this.lang === lang) return;
    this.lang = lang;
    this.quests.relocalizeOwnedGear(lang);
    this.callbacks.onQuestProgressChange?.(this.quests.getSnapshot());
    this.emitHudSnapshot();
  }

  public setPlayerAppearance(appearance: CharacterAppearance): void {
    this.traveler.applyAppearance(appearance);
  }

  public setInputPaused(paused: boolean): void {
    this.inputPaused = paused;
    if (paused) {
      this.setSpyglassActive(false, false);
      this.input.forward = false;
      this.input.backward = false;
      this.input.left = false;
      this.input.right = false;
      this.input.jump = false;
      this.input.sprint = false;
      this.isMouseDragging = false;
      this.isMapOrbitDragging = false;
      this.mapTurnLeft = false;
      this.mapTurnRight = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
  }

  public setTitleScreenMode(active: boolean): void {
    if (this.titleScreenMode === active) return;
    if (active) {
      this.savePlayerPosition(true);
    }
    this.titleScreenMode = active;
    if (active) {
      this.setMapOpen(false);
      this.closeDialogue();
      this.titleOrbitTime = 0;
    }
  }

  public playUiSound(kind: 'open' | 'close' | 'tap', pitchMult = 1): void {
    if (kind === 'open') this.soundscape.playUiPopOpen();
    else if (kind === 'close') this.soundscape.playUiPopClose();
    else this.soundscape.playUiTap(pitchMult);
  }

  public toggleMap(): void {
    this.setMapOpen(!this.isMapOpen);
  }

  public setMapOpen(open: boolean): void {
    if (this.isMapOpen === open) return;
    if (open && this.activeDialogue) {
      this.closeDialogue();
    }
    this.isMapOpen = open;
    this.soundscape.playMapToggle(open);
    this.isMouseDragging = false;
    this.isMapOrbitDragging = false;
    this.mapTurnLeft = false;
    this.mapTurnRight = false;

    if (open) {
      this.setSpyglassActive(false, false);
      this.input.forward = false;
      this.input.backward = false;
      this.input.left = false;
      this.input.right = false;
      this.input.jump = false;
      this.input.sprint = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.exploration.recordPosition(this.traveler.position.x, this.traveler.position.z);
      this.worldMap.openAt(this.traveler.position, this.worldGen, this.exploration);
    } else {
      this.callbacks.onMapUpdate?.(null);
    }
    this.emitHudSnapshot();
  }

  public panMapTo(x: number, z: number): void {
    this.worldMap.panTo(x, z);
  }

  public centerMapOnPlayer(): void {
    this.worldMap.panTo(this.traveler.position.x, this.traveler.position.z);
  }

  public zoomMap(factor: number): void {
    this.worldMap.zoomByFactor(factor);
  }

  public toggleMapBorders(): void {
    this.worldMap.toggleShowBorders();
  }

  public setTimeOfDay(t: number): void {
    this.timeOfDay = ((t % 1) + 1) % 1;
    this.emitHudSnapshot();
  }

  public setDayCyclePaused(paused: boolean): void {
    this.isDayCyclePaused = paused;
    this.emitHudSnapshot();
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.weather.setMode(mode);
    this.emitHudSnapshot();
  }

  public toggleGlider(): void {
    if (this.boats.isSailing() || this.caravans.isRiding() || this.ships.isRiding()) return;
    if (!this.traveler.isGliding && !this.quests.hasGear('glider')) {
      this.notifyLockedGear('glider');
      return;
    }
    this.setSpyglassActive(false, false);
    this.soundscape.unlock();
    this.traveler.toggleGlider({
      onGliderToggle: (opened) => this.soundscape.playGliderToggle(opened),
    });
    this.emitHudSnapshot();
  }

  public setAudioEnabled(enabled: boolean): void {
    this.soundscape.setEnabled(enabled);
    this.emitHudSnapshot();
  }

  public setAudioVolume(volume: number): void {
    this.soundscape.setVolume(volume);
    this.emitHudSnapshot();
  }

  public requestPointerLock(): void {
    if (this.inputPaused) return;
    this.soundscape.unlock();
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Fallback drag-orbit works automatically if pointer lock is restricted
    }
  }

  private getVoxelAtWorld(wx: number, y: number, wz: number): number | null {
    return this.chunkStreamer.getVoxelAtWorld(wx, y, wz);
  }

  private isSolidAt = (wx: number, y: number, wz: number): boolean => {
    const v = this.getVoxelAtWorld(wx, y, wz);
    if (v !== null) return isVoxelSolidForCollision(v);
    // Fallback before chunk finishes streaming
    const h = this.getSurfaceHeight(wx, wz);
    return y <= h;
  };

  private isWaterAt = (wx: number, y: number, wz: number): boolean => {
    const v = this.getVoxelAtWorld(wx, y, wz);
    if (v !== null) return v === VoxelId.WATER;
    const col = this.worldGen.sampleColumn(wx, wz);
    const topWater = Math.max(SEA_LEVEL, col.waterLevel);
    if (y > col.terrainHeight && y <= topWater) return true;
    if (col.waterfallTopY > 0 && y >= col.waterfallBottomY && y <= col.waterfallTopY) return true;
    return false;
  };

  private getSurfaceHeight = (wx: number, wz: number): number => {
    const ix = Math.round(wx);
    const iz = Math.round(wz);
    // O(1) lookup from loaded chunk's precomputed surface height map
    const loadedH = this.chunkStreamer.getLoadedSurfaceHeight(ix, iz);
    if (loadedH !== null) return loadedH;

    // Fast direct-mapped cache for columns outside loaded chunks
    const slot = ((ix * 73856093) ^ (iz * 19349663)) & (HEIGHT_CACHE_SIZE - 1);
    if (
      this.heightCacheValid[slot] === 1 &&
      this.heightCacheX[slot] === ix &&
      this.heightCacheZ[slot] === iz
    ) {
      return this.heightCacheVal[slot];
    }

    const h = this.worldGen.sampleColumn(ix, iz).height;
    this.heightCacheX[slot] = ix;
    this.heightCacheZ[slot] = iz;
    this.heightCacheVal[slot] = h;
    this.heightCacheValid[slot] = 1;
    return h;
  };

  /**
   * Detects the exact surface material right beneath the traveler's boots
   * (checking shallow water, 0.5m detailed settlement floors/stairs/planks, and terrain voxels).
   */
  private getFootstepSurfaceAt(pos: THREE.Vector3, isWater: boolean): FootstepSurface {
    if (isWater) return 'water';

    const bx = Math.floor(pos.x);
    const bz = Math.floor(pos.z);

    // Check shallow puddles / wading ankles
    const ankleVox = this.getVoxelAtWorld(bx, Math.floor(pos.y + 0.08), bz);
    if (ankleVox === VoxelId.WATER) return 'water';

    // Check thin indoor carpet first (soft muffled step like grass), then 0.5m detailed building floor
    const carpetVox = this.detailedSettlements.getVoxelAt(pos.x, pos.y + 0.08, pos.z);
    if (carpetVox === VoxelId.CARPET_RED || carpetVox === VoxelId.CARPET_BLUE) {
      return 'grass';
    }
    const fineUnder = this.detailedSettlements.getVoxelAt(pos.x, pos.y - 0.14, pos.z);
    if (fineUnder !== VoxelId.AIR) {
      return mapVoxelToFootstepSurface(fineUnder);
    }

    // Check 1m terrain voxel directly beneath boots
    const underY = Math.floor(pos.y - 0.14);
    const vox = this.getVoxelAtWorld(bx, underY, bz);
    if (vox !== null && vox !== VoxelId.AIR) {
      return mapVoxelToFootstepSurface(vox as VoxelId);
    }
    const voxDeep = this.getVoxelAtWorld(bx, underY - 1, bz);
    if (voxDeep !== null && voxDeep !== VoxelId.AIR) {
      return mapVoxelToFootstepSurface(voxDeep as VoxelId);
    }

    // Biome fallback while a chunk is streaming
    const col = this.worldGen.sampleColumn(bx, bz);
    if (col.height <= SEA_LEVEL) return 'water';
    if (col.onRoad) return 'gravel';
    if (col.biome === BiomeId.GOLDEN_DESERT || col.biome === BiomeId.COASTAL_SHORE) return 'sand';
    if (col.biome === BiomeId.ALPINE_PEAKS || col.biome === BiomeId.FROZEN_TUNDRA) return 'snow';
    if (col.biome === BiomeId.ROCKY_MOUNTAINS) return 'stone';
    return 'grass';
  }

  /**
   * Lightweight 5-ray voxel probe measuring subterranean chamber spaciousness (ceiling height +
   * horizontal clearance) and nearby underground water pockets for real-time reverb & cave drips.
   */
  private probeSubterraneanAcoustics(px: number, py: number, pz: number): void {
    const bx = Math.floor(px);
    const by = Math.floor(py);
    const bz = Math.floor(pz);

    const isOpen = (x: number, y: number, z: number): boolean => {
      const v = this.getVoxelAtWorld(x, y, z);
      return (
        v === null ||
        v === VoxelId.AIR ||
        v === VoxelId.WATER ||
        v === VoxelId.TORCH_SCONCE ||
        v === VoxelId.LANTERN ||
        v === VoxelId.MINE_RAIL ||
        v === VoxelId.CRYSTAL ||
        v === VoxelId.CRYSTAL_AMETHYST
      );
    };

    // 1. Ceiling height ray (+Y up to 11m above player feet)
    let ceilingClear = 0;
    for (let dy = 2; dy <= 12; dy++) {
      if (!isOpen(bx, by + dy, bz)) break;
      ceilingClear++;
    }

    // 2. Horizontal chamber width along ±X and ±Z at torso height (up to 7m each direction)
    const dirs: ReadonlyArray<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let horizSum = 0;
    for (let d = 0; d < dirs.length; d++) {
      const [dx, dz] = dirs[d];
      let clear = 0;
      for (let step = 1; step <= 7; step++) {
        if (!isOpen(bx + dx * step, by + 1, bz + dz * step)) break;
        clear++;
      }
      horizSum += clear;
    }

    const ceilingNorm = Math.min(1, ceilingClear / 9.5);
    const horizNorm = Math.min(1, horizSum / 22);
    this.cachedCaveOpenness = Math.max(0.15, Math.min(1, ceilingNorm * 0.48 + horizNorm * 0.52));

    // 3. Check immediate subterranean puddles / cavern spring water within ±4m
    let foundWater = false;
    for (let dx = -4; dx <= 4 && !foundWater; dx += 2) {
      for (let dz = -4; dz <= 4 && !foundWater; dz += 2) {
        for (let dy = -2; dy <= 1; dy++) {
          if (this.getVoxelAtWorld(bx + dx, by + dy, bz + dz) === VoxelId.WATER) {
            foundWater = true;
            break;
          }
        }
      }
    }
    this.cachedNearSubWater = foundWater;
  }

  private rebuildActiveAnchors(syncAllSettlements = false): void {
    const anchors = this.chunkStreamer.collectActiveAnchors();
    this.activeLanterns = anchors.lanterns;
    this.activeChimneys = anchors.chimneys;
    this.activeWindmills = anchors.windmills;
    this.activeWaterfalls = anchors.waterfalls;
    this.activeLandmarks = anchors.landmarks;

    this.ambientFx.syncWindmills(this.activeWindmills);
    this.detailedSettlements.syncLandmarks(
      this.activeLandmarks,
      this.worldGen,
      this.traveler.position.x,
      this.traveler.position.z,
      syncAllSettlements ? Infinity : 1
    );
    // Immediately hide distant LOD proxies for any village/city/castle/farm now loaded in high detail!
    this.distantVista.syncActiveLandmarkIds(this.detailedSettlements.getLoadedLandmarkIds());
    this.questWorld.syncActiveLostItems(
      this.quests.getActiveQuests(),
      this.worldGen,
      this.getSurfaceHeight
    );
    this.livingWorld.syncLandmarks(this.activeLandmarks, this.worldGen, this.traveler.position);
    this.boats.syncHarborBoats(this.activeLandmarks, this.worldGen);
    this.caravans.syncPosts(this.activeLandmarks, this.worldGen, this.traveler.position);
    this.ships.syncHarborPosts(
      this.activeLandmarks,
      this.worldGen,
      this.traveler.position,
      this.lang
    );
  }

  private tick = (): void => {
    if (this.disposed) return;

    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    // 0. If the Cube World 3D World Map is open, render the interactive 3D map diorama instead
    if (this.isMapOpen) {
      const fwd = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0);
      const right = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      const yawTurn = (this.mapTurnLeft ? 1 : 0) - (this.mapTurnRight ? 1 : 0);
      this.worldMap.panByKeys(fwd, right, yawTurn, dt);

      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      const mapYaw =
        this.boats.isSailing() || this.caravans.isRiding() || this.ships.isRiding()
          ? this.traveler.facingYaw
          : this.traveler.camYaw;
      const mapSnap = this.worldMap.renderAndProject(
        this.renderer,
        dt,
        this.traveler.position,
        mapYaw,
        this.worldGen,
        this.exploration,
        this.discoveredLandmarks,
        w,
        h,
        this.lang,
        this.quests.getActiveQuests(),
        this.quests.getPinnedQuestId(),
        (npcId) => this.livingWorld.getNpcLivePosition(npcId)
      );
      this.callbacks.onMapUpdate?.(mapSnap);

      if (this.isSoftwareGl) {
        this.afterDraw(this.tick);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
      return;
    }

    // 1. Advance continuous day-night cycle (and peaceful rest-until-morning sequence if active)
    if (this.sleepState) {
      this.sleepState.elapsed += dt;
      if (!this.sleepState.woken && this.sleepState.elapsed >= 1.05) {
        this.sleepState.woken = true;
        // Wake up refreshed at crisp golden morning (07:05)
        this.timeOfDay = 0.295;
        const s = UI_STRINGS[this.lang];
        this.sleepState.title = s.goodMorningTitle;
        this.sleepState.subtitle = s.goodMorningSubtitle;
        this.soundscape.playMorningWakeChime();
        this.emitHudSnapshot();
      }
      if (this.sleepState.elapsed >= this.sleepState.duration) {
        this.sleepState = null;
        this.emitHudSnapshot();
      }
    } else if (!this.isDayCyclePaused) {
      this.timeOfDay = (this.timeOfDay + dt / this.dayCycleDurationSec) % 1;
    }

    // 2. Update drivable boats & third-person traveler (seated in skiff OR on foot/gliding)
    const worldQuery = this.getWorldCollisionQuery();
    const canControl = !this.sleepState && !this.activeDialogue && !this.inputPaused;
    const approxNightFactor =
      this.timeOfDay < 0.23 || this.timeOfDay > 0.78
        ? 1
        : this.timeOfDay < 0.3
          ? 1 - (this.timeOfDay - 0.23) / 0.07
          : this.timeOfDay > 0.72
            ? (this.timeOfDay - 0.72) / 0.06
            : 0;
    const boatSeat = this.boats.update(
      dt,
      canControl ? this.input : null,
      worldQuery,
      approxNightFactor,
      () => this.soundscape.playOarStroke(),
      1,
      1
    );

    const caravanSeat = this.caravans.update(
      dt,
      this.traveler.position,
      this.getSurfaceHeight,
      approxNightFactor,
      () => this.soundscape.playCaravanHoofStep()
    );

    const shipLookout = this.ships.update(
      dt,
      this.traveler.position,
      approxNightFactor,
      () => this.soundscape.playShipWaveWash()
    );

    if (shipLookout) {
      this.traveler.updateAboardShip(
        dt,
        shipLookout.lookoutPos,
        shipLookout.yaw,
        shipLookout.speed,
        this.camera,
        worldQuery
      );
      this.exploration.recordPosition(this.traveler.position.x, this.traveler.position.z);
      if (shipLookout.arrived) {
        this.dismountShip();
      }
    } else if (caravanSeat) {
      this.traveler.isRidingShip = false;
      this.traveler.updateSeatedInCaravan(
        dt,
        caravanSeat.seatPos,
        caravanSeat.yaw,
        caravanSeat.speed,
        this.camera,
        worldQuery
      );
      this.interactionFx.emitCaravanWheelDust(
        dt,
        caravanSeat.seatPos,
        caravanSeat.yaw,
        caravanSeat.speed,
        this.worldGen.sampleColumn(
          Math.floor(caravanSeat.seatPos.x),
          Math.floor(caravanSeat.seatPos.z)
        ).biome,
        this.weather.state
      );
      this.exploration.recordPosition(this.traveler.position.x, this.traveler.position.z);
      if (caravanSeat.arrived) {
        this.dismountCaravan();
      }
    } else if (boatSeat) {
      this.traveler.isRidingCaravan = false;
      this.traveler.isRidingShip = false;
      this.traveler.updateSeatedInBoat(
        dt,
        boatSeat.seatPos,
        boatSeat.yaw,
        boatSeat.speed,
        this.camera,
        worldQuery,
        boatSeat.sailDeployed,
        boatSeat.isRowing
      );
      this.interactionFx.emitBoatWake(
        dt,
        boatSeat.seatPos,
        boatSeat.yaw,
        boatSeat.speed,
        this.worldGen.sampleColumn(
          Math.floor(boatSeat.seatPos.x),
          Math.floor(boatSeat.seatPos.z)
        ).biome,
        this.weather.state
      );
      this.exploration.recordPosition(this.traveler.position.x, this.traveler.position.z);
    } else {
      this.traveler.isSailing = false;
      this.traveler.isRidingCaravan = false;
      this.traveler.isRidingShip = false;
      if (canControl) {
        const wasSitting = this.traveler.isSitting;
        const stepBiome = this.traveler.isInCave
          ? BiomeId.CAVERN_DEPTHS
          : this.worldGen.sampleColumn(
              Math.floor(this.traveler.position.x),
              Math.floor(this.traveler.position.z)
            ).biome;
        this.traveler.update(dt, this.input, worldQuery, this.camera, {
          onFootstep: (isWater, isSprinting) => {
            const surface = this.getFootstepSurfaceAt(this.traveler.position, isWater);
            this.soundscape.playFootstep(surface, isSprinting);
            this.interactionFx.emitFootstep(
              this.traveler.position,
              this.traveler.facingYaw,
              surface,
              stepBiome,
              this.weather.state,
              isSprinting,
              this.traveler.isInCave
            );
          },
          onJump: () => {
            this.soundscape.playJump();
            if (!this.traveler.isSwimming) {
              const surface = this.getFootstepSurfaceAt(this.traveler.position, false);
              this.interactionFx.emitFootstep(
                this.traveler.position,
                this.traveler.facingYaw,
                surface,
                stepBiome,
                this.weather.state,
                true,
                this.traveler.isInCave
              );
            }
          },
          onLand: (impact) => {
            const surface = this.getFootstepSurfaceAt(
              this.traveler.position,
              this.traveler.isSwimming
            );
            this.soundscape.playLand(impact, surface);
            this.interactionFx.emitLanding(
              this.traveler.position,
              impact,
              surface,
              stepBiome,
              this.weather.state,
              this.traveler.isInCave
            );
            // Shaking leaves loose if landing near shrubs/grass or beneath low tree branches
            if (!this.traveler.isInCave) {
              const bx = Math.floor(this.traveler.position.x);
              const by = Math.floor(this.traveler.position.y);
              const bz = Math.floor(this.traveler.position.z);
              for (let dy = 0; dy <= 4; dy++) {
                const v = this.getVoxelAtWorld(bx, by + dy, bz);
                if (isFoliageVoxel(v)) {
                  this.interactionFx.emitLeafRustle(
                    bx + 0.5,
                    by + dy + 0.4,
                    bz + 0.5,
                    5,
                    stepBiome,
                    this.weather.state,
                    v
                  );
                  break;
                }
              }
            }
          },
          onWaterSplash: (intensity) => {
            this.soundscape.playWaterSplash(intensity);
            this.interactionFx.emitWaterSplash(
              this.traveler.position.x,
              this.traveler.position.y + 0.18,
              this.traveler.position.z,
              intensity,
              stepBiome,
              this.weather.state,
              this.traveler.isInCave,
              false
            );
          },
          onClimbHold: () => {
            this.soundscape.playClimbHold();
            this.interactionFx.emitClimbDust(
              this.traveler.position,
              stepBiome,
              this.traveler.isInCave
            );
          },
          onMantle: () => {
            this.soundscape.playMantle();
            this.interactionFx.emitClimbDust(
              this.traveler.position,
              stepBiome,
              this.traveler.isInCave
            );
          },
          onGliderToggle: (opened) => this.soundscape.playGliderToggle(opened),
        });
        if (wasSitting !== this.traveler.isSitting) {
          this.emitHudSnapshot();
        }
        this.exploration.recordPosition(this.traveler.position.x, this.traveler.position.z);
      } else if (this.titleScreenMode) {
        // Serene slow panoramic sweep overlooking the traveler, valley village & mountain skyline
        this.titleOrbitTime += dt;
        const baseYaw = this.traveler.facingYaw;
        const swayYaw = baseYaw + Math.sin(this.titleOrbitTime * 0.14) * 0.36;
        const radius = 17.5 + Math.sin(this.titleOrbitTime * 0.09) * 2.2;
        const camX = this.traveler.position.x - Math.sin(swayYaw) * radius;
        const camZ = this.traveler.position.z - Math.cos(swayYaw) * radius;
        const groundAtCam = this.worldGen.sampleMapColumnLoaded(Math.round(camX), Math.round(camZ)).height;
        const camY = Math.max(
          this.traveler.position.y + 9.2 + Math.sin(this.titleOrbitTime * 0.11) * 1.1,
          groundAtCam + 5.5
        );
        this.titleCamTarget.set(camX, camY, camZ);
        this.titleLookTarget.set(
          this.traveler.position.x + Math.sin(baseYaw) * 26,
          this.traveler.position.y + 3.2,
          this.traveler.position.z + Math.cos(baseYaw) * 26
        );
        if (this.titleOrbitTime <= dt * 1.5) {
          this.camera.position.copy(this.titleCamTarget);
        } else {
          const alpha = 1 - Math.exp(-3.2 * dt);
          this.camera.position.lerp(this.titleCamTarget, alpha);
        }
        this.camera.lookAt(this.titleLookTarget);
      }
    }

    // 3. Stream volumetric chunks, detailed settlements & 1,280m tiled vista within frame budget
    this.camera.getWorldDirection(_camFwd);
    const fwdLen = Math.hypot(_camFwd.x, _camFwd.z) || 1;
    const fwdX = _camFwd.x / fwdLen;
    const fwdZ = _camFwd.z / fwdLen;

    const pcx = Math.floor(this.traveler.position.x / CHUNK_SIZE);
    const pcz = Math.floor(this.traveler.position.z / CHUNK_SIZE);
    if (pcx !== this.lastPlayerChunkX || pcz !== this.lastPlayerChunkZ) {
      this.lastPlayerChunkX = pcx;
      this.lastPlayerChunkZ = pcz;
      this.chunkStreamer.refreshQueue(pcx, pcz, fwdX, fwdZ);
      this.distantVista.updateCenter(
        this.traveler.position.x,
        this.traveler.position.z,
        this.worldGen,
        false,
        this.detailedSettlements.getLoadedLandmarkIds()
      );
    }

    this.chunkStreamer.stepBuild(
      this.worldGen,
      this.isSoftwareGl ? 2.5 : 4.5,
      this.isSoftwareGl ? 2 : 4
    );

    if (this.chunkStreamer.anchorsDirty) {
      this.rebuildActiveAnchors(false);
    } else if (this.detailedSettlements.hasPending()) {
      const builtSettlement = this.detailedSettlements.stepPending(
        this.worldGen,
        this.traveler.position.x,
        this.traveler.position.z,
        1
      );
      if (builtSettlement) {
        this.distantVista.syncActiveLandmarkIds(this.detailedSettlements.getLoadedLandmarkIds());
      }
    }

    // Smoothly stream the 2-tier 1,280m panoramic horizon & distant landmarks in camera-cone order
    this.distantVista.stepStreaming(
      this.worldGen,
      this.isSoftwareGl ? 1.8 : 3.2,
      fwdX,
      fwdZ,
      this.isSoftwareGl ? 2 : 3,
      2
    );

    this.wildlifeSyncAccum += dt;
    if (this.wildlifeSyncAccum > 1.2) {
      this.wildlifeSyncAccum = 0;
      this.livingWorld.syncWildlifeAround(this.traveler.position, this.worldGen);
      this.livingWorld.syncLandmarks(this.activeLandmarks, this.worldGen, this.traveler.position);
      this.caravans.syncPosts(this.activeLandmarks, this.worldGen, this.traveler.position);
      this.ships.syncHarborPosts(
        this.activeLandmarks,
        this.worldGen,
        this.traveler.position,
        this.lang
      );
    }

    // 4. Sample local biome & canopy context for Atmosphere, God Rays, Fog & Soundscape
    const col = this.worldGen.sampleColumn(
      Math.round(this.traveler.position.x),
      Math.round(this.traveler.position.z)
    );
    const activeSettlement =
      col.landmark !== null &&
      (col.landmark.kind === 'city' ||
        col.landmark.kind === 'village' ||
        col.landmark.kind === 'castle' ||
        col.landmark.kind === 'farm') &&
      col.landmarkBlend > 0.35
        ? col.landmark
        : null;
    const inVillage =
      activeSettlement !== null &&
      (activeSettlement.kind === 'city' || activeSettlement.kind === 'village');
    const isForestBiome =
      col.biome === BiomeId.DENSE_FOREST ||
      col.biome === BiomeId.PINE_TAIGA ||
      col.biome === BiomeId.AUTUMN_WOODS ||
      col.biome === BiomeId.BLOSSOM_GROVE ||
      col.biome === BiomeId.TROPICAL_JUNGLE;
    const forestFactor = isForestBiome ? (inVillage ? 0.38 : 1.0) : 0.0;

    // Update Dynamic Weather (rolling rain showers, thunderstorms, mountain snowstorms, lightning)
    const activeBiome = this.traveler.isInCave ? BiomeId.CAVERN_DEPTHS : col.biome;
    const weatherState = this.weather.update(dt, this.traveler.position, {
      biome: activeBiome,
      altitude: this.traveler.position.y,
      moisture: col.moisture,
      isInCave: this.traveler.isInCave,
      nightFactor: getNightFactor(this.timeOfDay),
      sunColor: this.atmosphere.sunLight.color,
      fogColor: this.atmosphere.fog.color,
      sampleSurfaceY: this.getWalkableSurfaceHeight,
      onThunder: (closeness) => this.soundscape.playThunderclap(closeness),
    });

    // Update Atmosphere, Sky Dome, Volumetric Clouds, Forest God Rays & Emissive Village Glow
    this.materials.waterTimeUniform.value += dt;
    const { nightFactor } = this.atmosphere.update(
      this.timeOfDay,
      this.traveler.position,
      dt,
      this.scene,
      {
        biome: activeBiome,
        forestFactor,
        isInCave: this.traveler.isInCave,
        playerY: this.traveler.position.y,
        cameraPos: this.camera.position,
        weather: weatherState,
      }
    );
    // Warm cottage windows, village lanterns, mine torch sconces & glowing cave crystals shine vividly
    // during golden hour, night, dark storms, AND deep underground caves/mines even at midday!
    const emissiveBoost = Math.max(
      nightFactor,
      weatherState.overcast * 0.65,
      this.traveler.isInCave ? 0.92 : 0
    );
    this.materials.emissiveMaterial.emissiveIntensity = 0.55 + emissiveBoost * 1.95;

    // Portable Wayfarer Lantern illuminates the traveler at night, during dark storms, and inside caves
    if (this.quests.hasGear('lantern_charm')) {
      const darkness = Math.max(
        nightFactor,
        this.traveler.isInCave ? 0.95 : 0,
        weatherState.overcast * 0.55
      );
      const flicker = 0.94 + Math.sin(performance.now() * 0.007) * 0.06;
      this.traveler.setLanternGlow(darkness > 0.12 ? darkness * 2.4 * flicker : 0);
    } else {
      this.traveler.setLanternGlow(0);
    }

    // 5. Update Ambient FX (smoke, lanterns/torches/crystals, fireflies/cave spores, windmills), Campfire, Daily-Schedule NPCs & Road Parties
    this.campSystem.update(dt, nightFactor);
    this.questWorld.update(dt);
    this.ambientFx.update(
      dt,
      this.traveler.position,
      nightFactor,
      this.activeLanterns,
      this.activeChimneys,
      this.getSurfaceHeight,
      {
        windSpeed: weatherState.windSpeed,
        windDirX: weatherState.windDirX,
        windDirZ: weatherState.windDirZ,
        overcast: weatherState.overcast,
        precipAmount: Math.max(weatherState.rainAmount, weatherState.snowstormAmount),
      },
      this.activeWaterfalls,
      this.traveler.isInCave
    );
    this.interactionFx.update(dt, {
      biome: activeBiome,
      weather: weatherState,
      nightFactor,
      isInCave: this.traveler.isInCave,
      playerPos: this.traveler.position,
      playerSpeed: this.traveler.speed,
      playerFacingYaw: this.traveler.facingYaw,
      isGrounded: this.traveler.isGrounded,
      isSwimming: this.traveler.isSwimming,
      isSprinting: this.input.sprint,
      getVoxelAtWorld: (wx, wy, wz) => this.getVoxelAtWorld(wx, wy, wz),
      sampleSurfaceY: this.getWalkableSurfaceHeight,
    });
    this.livingWorld.update(
      dt,
      this.traveler.position,
      this.getWalkableSurfaceHeight,
      this.timeOfDay,
      nightFactor,
      (personality, voiceSeed) => this.soundscape.playVillagerGreeting(personality, voiceSeed)
    );
    this.roadTravelers.syncAroundPlayer(dt, this.traveler.position, this.worldGen);
    this.roadTravelers.update(
      dt,
      this.traveler.position,
      this.getSurfaceHeight,
      nightFactor,
      (personality, voiceSeed) => this.soundscape.playVillagerGreeting(personality, voiceSeed),
      (distScale) => this.soundscape.playCaravanHoofStep(distScale)
    );

    // 6. Update Procedural Soundscape (biome winds, POI acoustics & echoes, water, village ambiance & music)
    let nearPoiProfile: PoiAmbienceProfile = 'none';
    let nearPoiProximity = 0;
    let nearPoiCampfire = false;
    let inMineTunnel = false;
    let mineChamberOpenness: number | null = null;
    let mineChamberWater = false;
    const px = this.traveler.position.x;
    const py = this.traveler.position.y;
    const pz = this.traveler.position.z;
    for (let i = 0; i < this.activeLandmarks.length; i++) {
      const lm = this.activeLandmarks[i];
      if (lm.kind === 'city' || lm.kind === 'village') continue;

      // Full bounding-box detection for deep mountain mine galleries & breached caverns
      if (lm.mineLayout) {
        const ml = lm.mineLayout;
        if (px >= ml.minX - 6 && px <= ml.maxX + 6 && pz >= ml.minZ - 6 && pz <= ml.maxZ + 6) {
          nearPoiProfile = 'mine_work';
          nearPoiProximity = 1.0;
          if (
            px >= ml.minX &&
            px <= ml.maxX &&
            pz >= ml.minZ &&
            pz <= ml.maxZ &&
            (this.traveler.isInCave || py < col.height - 2.0)
          ) {
            inMineTunnel = true;
            for (let c = 0; c < ml.chambers.length; c++) {
              const ch = ml.chambers[c];
              const nx = (px - ch.x) / Math.max(2, ch.rx);
              const ny = (py - ch.y) / Math.max(2, ch.ry);
              const nz = (pz - ch.z) / Math.max(2, ch.rz);
              if (nx * nx + ny * ny + nz * nz <= 1.4) {
                if (ch.kind === 'natural_cavern_breach') {
                  mineChamberOpenness = 0.94;
                  mineChamberWater = true;
                } else if (ch.kind === 'junction') {
                  mineChamberOpenness = Math.max(mineChamberOpenness ?? 0, 0.56);
                } else {
                  mineChamberOpenness = Math.max(mineChamberOpenness ?? 0, 0.44);
                }
              }
            }
          }
        }
      }

      const d = Math.hypot(px - lm.centerX, pz - lm.centerZ);
      const outerR = lm.radius + 52;
      if (d < outerR) {
        const innerR = lm.radius + 8;
        const prox = d <= innerR ? 1.0 : Math.max(0, 1 - (d - innerR) / (outerR - innerR));
        if (prox > nearPoiProximity) {
          const prof = resolvePoiAmbienceProfile(lm);
          if (prof !== 'none') {
            nearPoiProximity = prox;
            nearPoiProfile = prof;
          }
        }
        if (
          lm.campfirePos &&
          Math.hypot(px - lm.campfirePos[0], pz - lm.campfirePos[1]) < 14
        ) {
          nearPoiCampfire = true;
        }
      }
    }

    // Measure subterranean depth, chamber openness, & underground water pockets for real-time reverb & cave drips
    const rawDepthBelowSurface = Math.max(0, col.height - py);
    const caveDepth = this.traveler.isInCave || inMineTunnel
      ? Math.max(0, Math.min(1, rawDepthBelowSurface / 28))
      : 0;
    if (this.traveler.isInCave || inMineTunnel) {
      this.caveAcousticsAccum += dt;
      if (this.caveAcousticsAccum >= 0.25) {
        this.caveAcousticsAccum = 0;
        this.probeSubterraneanAcoustics(px, py, pz);
      }
    } else {
      this.caveAcousticsAccum = 0.25;
      this.cachedNearSubWater = false;
    }

    const caveOpenness = inMineTunnel
      ? mineChamberOpenness !== null
        ? Math.max(mineChamberOpenness, this.cachedCaveOpenness * 0.88)
        : Math.min(0.46, 0.2 + this.cachedCaveOpenness * 0.34)
      : this.cachedCaveOpenness;
    const nearSubterraneanWater =
      (this.traveler.isInCave || inMineTunnel) && (mineChamberWater || this.cachedNearSubWater);

    const nearCampfire =
      nearPoiCampfire ||
      (this.campSystem.isActive() && this.campSystem.distanceTo(this.traveler.position) < 12);
    const hasChurchSpire = activeSettlement !== null && activeSettlement.spirePos !== null;
    const hasForge =
      activeSettlement !== null &&
      (activeSettlement.economy === 'highland_forge' ||
        activeSettlement.buildings.some((b) => b.role === 'armory'));

    const isSeaBiome = col.biome === BiomeId.OPEN_SEA || col.biome === BiomeId.COASTAL_SHORE;
    const isMaritimePort =
      activeSettlement !== null &&
      (activeSettlement.economy === 'maritime_fishing' ||
        activeSettlement.economy === 'maritime_trade');
    const rawCoastal = Math.max(
      col.coastFactor,
      col.seaFactor,
      isSeaBiome ? 0.88 : 0,
      isMaritimePort ? 0.65 * col.landmarkBlend : 0
    );
    const onWater = this.traveler.isSwimming || this.traveler.isSailing;
    const coastalFactor = onWater && rawCoastal > 0.35 ? 1.0 : Math.min(1, rawCoastal);
    const riverFactor =
      onWater && rawCoastal <= 0.35 ? 1.0 : Math.max(col.riverFactor, col.alpineLakeFactor * 0.45);

    // Spatial proximity to cascading mountain waterfalls for soothing/roaring water acoustics
    let waterfallFactor = col.waterfallFactor;
    for (let i = 0; i < this.activeWaterfalls.length; i++) {
      const wf = this.activeWaterfalls[i];
      const midY = (wf.y + wf.topY) * 0.5;
      const dist = Math.hypot(
        px - wf.x,
        (py - midY) * 0.65,
        pz - wf.z
      );
      if (dist < 72) {
        const prox = Math.max(0, 1 - Math.max(0, dist - (wf.radius + 4)) / 64);
        const f = prox * prox * (0.55 + wf.intensity * 0.45);
        if (f > waterfallFactor) waterfallFactor = f;
      }
    }

    this.soundscape.update(dt, {
      altitude: py,
      speed: this.traveler.speed,
      isGliding: this.traveler.isGliding,
      riverFactor,
      coastalFactor,
      forestFactor,
      isInCave: this.traveler.isInCave,
      inVillage,
      hasChurchSpire,
      hasForge,
      nearCampfire,
      nightFactor,
      biome: col.biome,
      poiProfile: nearPoiProfile,
      poiProximity: nearPoiProximity,
      rainAmount: weatherState.rainAmount,
      stormAmount: weatherState.stormAmount,
      snowstormAmount: weatherState.snowstormAmount,
      windSpeed: weatherState.windSpeed,
      waterfallFactor,
      caveDepth,
      inMineTunnel,
      caveOpenness,
      nearSubterraneanWater,
      caravanSpeed: caravanSeat ? caravanSeat.speed : 0,
      shipSpeed: shipLookout ? shipLookout.speed : 0,
      boatSailSpeed: boatSeat && boatSeat.sailDeployed ? boatSeat.speed : 0,
    });

    // 7. Throttled HUD update, organic village discovery chime & periodic player position save
    this.hudAccum += dt;
    if (this.hudAccum >= 0.22) {
      this.hudAccum = 0;
      this.emitHudSnapshot(col);
    }

    if (!this.titleScreenMode) {
      this.positionSaveAccum += dt;
      if (this.positionSaveAccum >= 1.5) {
        this.positionSaveAccum = 0;
        this.savePlayerPosition(false);
      }
    }

    // 8. Render frame (paced cleanly on software WebGL via fenceSync)
    this.renderer.render(this.scene, this.camera);
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private emitHudSnapshot(preSampledCol?: TerrainColumnSample): void {
    const px = this.traveler.position.x;
    const py = this.traveler.position.y;
    const pz = this.traveler.position.z;
    const col = preSampledCol ?? this.worldGen.sampleColumn(Math.round(px), Math.round(pz));

    const biome = this.traveler.isInCave ? BiomeId.CAVERN_DEPTHS : col.biome;

    // Track Explorer Achievements for alpine peaks, alpine lakes/waterfalls, and deep caves
    if (!this.titleScreenMode) {
      let nearWaterfallFactor = col.waterfallFactor;
      for (let i = 0; i < this.activeWaterfalls.length; i++) {
        const wf = this.activeWaterfalls[i];
        const d = Math.hypot(px - wf.x, pz - wf.z);
        if (d < wf.radius + 16) {
          const proximity = (1 - d / (wf.radius + 16)) * wf.intensity;
          if (proximity > nearWaterfallFactor) nearWaterfallFactor = proximity;
        }
      }
      const posUnlocks = this.achievements.recordPosition({
        x: px,
        y: py,
        z: pz,
        surfaceY: col.terrainHeight,
        biome: col.biome,
        isInCave: this.traveler.isInCave,
        alpineLakeFactor: col.alpineLakeFactor,
        waterfallFactor: nearWaterfallFactor,
      });
      this.handleAchievementUnlocks(posUnlocks, true);
    }

    // Compass heading (0 = North = -Z, 90 = East = +X)
    const rawDeg = ((Math.atan2(Math.sin(this.traveler.camYaw), -Math.cos(this.traveler.camYaw)) * 180) / Math.PI + 360) % 360;
    const cardinal = CARDINALS[Math.round(rawDeg / 45) % 8];

    const currentKingdomDesc = this.worldGen.kingdoms.getKingdomAt(px, pz);
    const rawKingdomCrest =
      col.biome === BiomeId.OPEN_SEA ? null : toKingdomCrestData(currentKingdomDesc);
    const currentKingdomCrest = translateKingdomCrest(rawKingdomCrest, this.lang);

    // Check active & nearest landmark (village, city, castle, farm, or ruins)
    let activeLandmarkName: string | null = null;
    let activeLandmarkSubtitle: string | null = null;
    let activeLandmarkDescription: string | null = null;
    let activeLandmarkEconomy: string | null = null;
    let triggeredLandmarkBanner = false;
    if (
      col.landmark &&
      Math.hypot(px - col.landmark.centerX, pz - col.landmark.centerZ) < col.landmark.radius + 12
    ) {
      const lmSub = this.lang === 'fr' ? col.landmark.subtitleFr : col.landmark.subtitle;
      const lmDesc = this.lang === 'fr' ? col.landmark.descriptionFr : col.landmark.description;
      activeLandmarkName = col.landmark.name;
      activeLandmarkSubtitle = lmSub;
      activeLandmarkDescription = lmDesc;
      activeLandmarkEconomy = ECONOMY_LABELS_I18N[this.lang][col.landmark.economy];
      this.recordLandmarkDiscovery(col.landmark);
      if (this.lastActiveLandmarkId !== col.landmark.id) {
        this.lastActiveLandmarkId = col.landmark.id;
        triggeredLandmarkBanner = true;
        const lmKingdom =
          this.worldGen.kingdoms.getKingdomById(col.landmark.kingdomId) ?? currentKingdomDesc;
        const lmKingdomName = translateKingdomName(lmKingdom.name, this.lang);
        const bannerSubtitle =
          col.landmark.kind === 'ruins' ? lmSub : `${lmSub} · ${lmKingdomName}`;
        this.callbacks.onLandmarkDiscovered(
          col.landmark.name,
          bannerSubtitle,
          lmDesc,
          col.landmark.kind === 'ruins'
            ? null
            : translateKingdomCrest(toKingdomCrestData(lmKingdom), this.lang)
        );
        this.soundscape.playVillageDiscoveryChime();
      }
    } else if (
      this.lastActiveLandmarkId &&
      (!col.landmark ||
        Math.hypot(px - col.landmark.centerX, pz - col.landmark.centerZ) > col.landmark.radius + 24)
    ) {
      this.lastActiveLandmarkId = null;
    }

    // Emit a calm Kingdom border crossing banner when wandering into a new realm on land
    if (
      !triggeredLandmarkBanner &&
      currentKingdomCrest &&
      this.lastKingdomId !== null &&
      this.lastKingdomId !== currentKingdomDesc.id
    ) {
      this.lastKingdomId = currentKingdomDesc.id;
      const mottoLoc = translateKingdomMotto(currentKingdomDesc.motto, this.lang);
      this.callbacks.onLandmarkDiscovered(
        currentKingdomCrest.name,
        UI_STRINGS[this.lang].enteringRealmBanner(mottoLoc),
        null,
        currentKingdomCrest
      );
      this.soundscape.playVillageDiscoveryChime();
    } else if (currentKingdomCrest && this.lastKingdomId === null) {
      this.lastKingdomId = currentKingdomDesc.id;
    }

    const nearby = this.worldGen.landmarks.getNearbyLandmarks(px, pz, 1);
    let nearestName: string | null = null;
    let nearestKind: LandmarkKind | null = null;
    let nearestDist = Infinity;
    let nearestBearingDeg = 0;

    for (const lm of nearby) {
      const d = Math.hypot(lm.centerX - px, lm.centerZ - pz);
      if (d < lm.radius + 28) {
        this.recordLandmarkDiscovery(lm);
      }
      if (d < nearestDist) {
        nearestDist = d;
        nearestName = lm.name;
        nearestKind = lm.kind;
        nearestBearingDeg =
          ((Math.atan2(lm.centerX - px, -(lm.centerZ - pz)) * 180) / Math.PI + 360) % 360;
      }
    }

    const currentRegion = this.worldGen.regions.getRegionAt(px, pz);
    const nearbyInn = this.findNearbyInn();
    const nearCamp = this.campSystem.isActive() && this.campSystem.distanceTo(this.traveler.position) < 6.5;

    const s = UI_STRINGS[this.lang];
    const isSailing = this.boats.isSailing();
    const isRidingCaravan = this.caravans.isRiding();
    const caravanRide = isRidingCaravan ? this.caravans.getRideState() : null;
    const isRidingShip = this.ships.isRiding();
    const shipVoyage = isRidingShip ? this.ships.getVoyageState() : null;

    let nearbyNpc: NearbyNpcPrompt | null = null;
    let nearbyLostItem: LostItemPickupPrompt | null = null;
    let nearbyCaravanPost: CaravanPostPrompt | null = null;
    let nearbyHarborPost: HarborPostPrompt | null = null;
    if (
      !this.isMapOpen &&
      !this.sleepState &&
      !this.activeDialogue &&
      !isSailing &&
      !isRidingCaravan &&
      !isRidingShip
    ) {
      const foundLostItem = this.questWorld.findNearestLostItem(this.traveler.position);
      if (foundLostItem) {
        nearbyLostItem = foundLostItem.prompt;
      }
      const foundHarbor = this.ships.findNearestPost(
        this.traveler.position,
        this.worldGen,
        this.discoveredLandmarks,
        this.lang
      );
      if (foundHarbor) {
        nearbyHarborPost = foundHarbor.prompt;
      }
      const foundCaravan = this.caravans.findNearestPost(
        this.traveler.position,
        this.worldGen,
        this.discoveredLandmarks,
        this.lang
      );
      if (foundCaravan) {
        nearbyCaravanPost = foundCaravan.prompt;
      }
      const foundNpc = this.findClosestTalkableActor();
      if (foundNpc) {
        const id = foundNpc.actor.identity;
        const lm = foundNpc.actor.landmark;
        nearbyNpc = {
          npcId: foundNpc.actor.id,
          name: formatNpcDisplayName(id.name, id.role, this.lang),
          roleTitle: getLocalizedRoleTitle(id.role, lm.kind, lm.tier, lm.economy, this.lang),
          distance: Math.round(foundNpc.dist * 10) / 10,
          activityLabel: id.currentActivity
            ? getLocalizedActivityLabel(id.currentActivity, this.lang)
            : undefined,
          questMarker:
            foundNpc.source === 'village'
              ? this.quests.getNpcQuestMarker(foundNpc.actor.id, lm)
              : 'none',
        };
      }
    }

    let restPrompt: HudSnapshot['restPrompt'] = null;
    if (
      !this.isMapOpen &&
      !this.sleepState &&
      !this.activeDialogue &&
      !isSailing &&
      !isRidingCaravan &&
      !isRidingShip
    ) {
      if (nearbyInn) {
        restPrompt = {
          kind: 'inn',
          title: s.restAtInnTitle(nearbyInn.landmarkName),
          subtitle: s.sleepUntilMorning,
        };
      } else if (nearCamp) {
        restPrompt = {
          kind: 'camp',
          title: s.restByCampTitle,
          subtitle: s.sleepUntilMorning,
        };
      }
    }

    let canLaunchBoat = false;
    let boatPrompt: BoatPrompt | null = null;
    if (
      !this.isMapOpen &&
      !this.sleepState &&
      !this.activeDialogue &&
      !isRidingCaravan &&
      !isRidingShip
    ) {
      if (isSailing) {
        boatPrompt = {
          kind: 'disembark',
          title: s.disembarkBoatTitle,
          subtitle: s.disembarkBoatSubtitle,
          keyLabel: 'E',
        };
      } else {
        const nearBoat = this.boats.findNearestBoat(this.traveler.position, 4.9);
        if (nearBoat) {
          canLaunchBoat = true;
          boatPrompt = {
            kind: 'board',
            title: s.boardBoatTitle,
            subtitle: s.boardBoatSubtitle,
            keyLabel: 'E',
          };
        } else if (this.quests.hasGear('boat')) {
          const launchSpot = this.boats.findWaterLaunchSpot(
            this.traveler.position,
            this.traveler.camYaw,
            this.getWorldCollisionQuery()
          );
          if (launchSpot) {
            canLaunchBoat = true;
            if (
              !restPrompt &&
              !nearbyNpc &&
              !nearbyLostItem &&
              !nearbyCaravanPost &&
              !nearbyHarborPost
            ) {
              boatPrompt = {
                kind: 'launch',
                title: s.launchBoatTitle,
                subtitle: s.launchBoatSubtitle,
                keyLabel: 'B',
              };
            }
          }
        }
      }
    }

    this.callbacks.onHudUpdate({
      biome,
      regionName: currentRegion.name,
      kingdom: currentKingdomCrest,
      altitude: Math.round(py),
      headingDeg: Math.round(rawDeg),
      cardinal,
      timeOfDay: this.timeOfDay,
      timeFormatted: formatTimeOfDay(this.timeOfDay),
      timePhase: getTimePhase(this.timeOfDay),
      isDayCyclePaused: this.isDayCyclePaused,
      weather: this.weather.state.kind,
      weatherMode: this.weather.state.mode,
      weatherIntensity: Math.round(this.weather.state.intensity * 100) / 100,
      isGliding: this.traveler.isGliding,
      isClimbing: this.traveler.isClimbing,
      isSwimming: this.traveler.isSwimming,
      isSailing,
      isSailDeployed: this.boats.isSailDeployed(),
      isRidingCaravan,
      isRidingShip,
      isSitting: this.traveler.isSitting,
      isInCave: this.traveler.isInCave,
      isSpyglassActive: this.traveler.isSpyglassActive,
      spyglassZoom: Math.round((62 / this.traveler.spyglassFov) * 10) / 10,
      ownedGear: this.quests.getOwnedGear(),
      isPointerLocked: this.isPointerLocked,
      isMapOpen: this.isMapOpen,
      discoveredCount: this.discoveredLandmarks.size,
      activeLandmarkName,
      activeLandmarkSubtitle,
      activeLandmarkDescription,
      activeLandmarkEconomy,
      nearestLandmarkName: nearestName,
      nearestLandmarkKind: nearestKind,
      nearestLandmarkDist: Number.isFinite(nearestDist) ? Math.round(nearestDist) : 0,
      nearestLandmarkBearingDeg: Math.round(nearestBearingDeg),
      seed: this.worldGen.seed,
      audioEnabled: this.soundscape.isEnabled(),
      audioVolume: this.soundscape.getVolume(),
      loadedChunks: this.chunkStreamer.size,
      hasActiveCamp: this.campSystem.isActive(),
      canPackCamp: nearCamp,
      canLaunchBoat,
      nearbyNpc,
      nearbyLostItem,
      nearbyCaravanPost,
      caravanRide,
      nearbyHarborPost,
      shipVoyage,
      restPrompt,
      boatPrompt,
      sleepState: this.sleepState
        ? {
            active: true,
            title: this.sleepState.title,
            subtitle: this.sleepState.subtitle,
          }
        : null,
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.inputPaused) return;
    if (isTextTypingTarget(e.target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.soundscape.unlock();

    const code = e.code;
    const key = e.key.toLowerCase();

    if (this.activeDialogue) {
      if ((code === 'Escape' || key === 'f' || code === 'KeyF') && !e.repeat) {
        this.closeDialogue();
      }
      return;
    }

    // Support both printed 'm' (AZERTY/QWERTZ/QWERTY) and physical KeyM!
    if ((key === 'm' || code === 'KeyM') && !e.repeat) {
      e.preventDefault();
      this.toggleMap();
      return;
    }
    if ((key === 'u' || code === 'KeyU') && !e.repeat) {
      this.setAudioEnabled(!this.soundscape.isEnabled());
      return;
    }

    if (this.isMapOpen) {
      if (code === 'Escape') {
        this.setMapOpen(false);
        return;
      }
      if (code === 'Space') {
        e.preventDefault();
        this.centerMapOnPlayer();
        return;
      }
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = true;
      else if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = true;
      else if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
      else if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
      else if (code === 'KeyQ') this.mapTurnLeft = true;
      else if (code === 'KeyE') this.mapTurnRight = true;
      return;
    }

    if (code === 'Escape' && !e.repeat && this.traveler.isSpyglassActive) {
      this.setSpyglassActive(false, true);
      return;
    }

    if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = true;
    else if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = true;
    else if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
    else if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
    else if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = true;
    else if (code === 'Space') {
      e.preventDefault();
      if (this.boats.isSailing()) {
        if (!e.repeat) {
          this.toggleBoatSail();
        }
        return;
      }
      // Mid-air Space tap unfurls/folds the hang glider intuitively once purchased (unless wall-jumping off a cliff!)
      if (
        !this.input.jump &&
        !this.traveler.isGrounded &&
        !this.traveler.isSwimming &&
        !this.traveler.isClimbing &&
        !this.boats.isSailing() &&
        (this.traveler.isGliding || this.quests.hasGear('glider'))
      ) {
        this.setSpyglassActive(false, false);
        this.traveler.toggleGlider({
          onGliderToggle: (opened) => this.soundscape.playGliderToggle(opened),
        });
        this.emitHudSnapshot();
      }
      this.input.jump = true;
    } else if ((key === 'g' || code === 'KeyG') && !e.repeat) {
      if (!this.boats.isSailing() && !this.caravans.isRiding() && !this.ships.isRiding()) {
        this.toggleGlider();
      }
    } else if ((key === 'z' || code === 'KeyZ') && !e.repeat) {
      // Support 'Z' on QWERTY and avoid interfering with AZERTY KeyW (which maps to 'z' on French keyboards!)
      // Use KeyZ physical key OR 'y'/'z' only when code is NOT KeyW!
      if (code !== 'KeyW') {
        this.toggleSpyglass();
      }
    } else if ((key === 'v' || code === 'KeyV') && !e.repeat) {
      this.toggleSpyglass();
    } else if ((key === 'b' || code === 'KeyB') && !e.repeat) {
      if (!this.caravans.isRiding() && !this.ships.isRiding()) {
        this.handleBoatAction();
      }
    } else if ((key === 'c' || code === 'KeyC') && !e.repeat) {
      if (!this.caravans.isRiding() && !this.ships.isRiding()) {
        this.toggleCamp();
      }
    } else if ((key === 'x' || code === 'KeyX') && !e.repeat) {
      if (!this.caravans.isRiding() && !this.boats.isSailing() && !this.ships.isRiding()) {
        this.toggleSit();
      }
    } else if ((key === 'f' || code === 'KeyF') && !e.repeat) {
      if (!this.caravans.isRiding() && !this.ships.isRiding()) {
        this.openDialogueWithNearbyNpc();
      }
    } else if ((key === 'e' || code === 'KeyE') && !e.repeat) {
      if (this.ships.isRiding()) {
        this.dismountShip();
        return;
      }
      if (this.caravans.isRiding()) {
        this.dismountCaravan();
        return;
      }
      if (this.collectNearbyLostItem()) {
        return;
      }
      if (this.openNearbyHarborStation()) {
        return;
      }
      if (this.openNearbyCaravanStation()) {
        return;
      }
      if (
        this.boats.isSailing() ||
        this.boats.findNearestBoat(this.traveler.position, 4.9) !== null
      ) {
        this.handleBoatAction();
      } else {
        const inn = this.findNearbyInn();
        const nearCamp =
          this.campSystem.isActive() && this.campSystem.distanceTo(this.traveler.position) < 6.5;
        if (inn || nearCamp) {
          this.restUntilMorning();
        } else {
          this.openDialogueWithNearbyNpc();
        }
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = false;
    else if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = false;
    else if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
    else if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
    else if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = false;
    else if (code === 'Space') this.input.jump = false;
    else if (code === 'KeyQ') this.mapTurnLeft = false;
    else if (code === 'KeyE') this.mapTurnRight = false;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.inputPaused || this.activeDialogue) return;
    if (e.target !== this.renderer.domElement) return;
    this.soundscape.unlock();
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    if (this.isMapOpen) {
      if (e.button === 2 || e.shiftKey) {
        this.isMapOrbitDragging = true;
      } else if (e.button === 0) {
        this.isMouseDragging = true;
      }
      return;
    }
    this.isMouseDragging = true;
  };

  private onMouseUp = (): void => {
    this.isMouseDragging = false;
    this.isMapOrbitDragging = false;
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.isMapOpen) {
      e.preventDefault();
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.inputPaused || this.activeDialogue) return;
    if (this.isMapOpen) {
      if (this.isMapOrbitDragging || this.isMouseDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        if (this.isMapOrbitDragging) {
          this.worldMap.orbitByDelta(dx, dy);
        } else {
          this.worldMap.panByScreenDelta(dx, dy);
        }
      }
      return;
    }

    const zoomScale = this.traveler.isSpyglassActive
      ? Math.max(0.2, this.camera.fov / 62)
      : 1.0;
    const sensitivity = 0.0032 * zoomScale;
    if (this.isPointerLocked) {
      this.traveler.camYaw -= e.movementX * sensitivity;
      this.traveler.camPitch = THREE.MathUtils.clamp(
        this.traveler.camPitch + e.movementY * sensitivity,
        -0.48,
        1.18
      );
    } else if (this.isMouseDragging) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      const dragSens = 0.0052 * zoomScale;
      this.traveler.camYaw -= dx * dragSens;
      this.traveler.camPitch = THREE.MathUtils.clamp(
        this.traveler.camPitch + dy * dragSens,
        -0.48,
        1.18
      );
    }
  };

  private onDoubleClick = (e: MouseEvent): void => {
    if (this.inputPaused || this.isMapOpen || this.activeDialogue) return;
    if (e.target === this.renderer.domElement) {
      this.requestPointerLock();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.inputPaused || this.activeDialogue) return;
    if (e.target !== this.renderer.domElement) return;
    if (this.isMapOpen) {
      this.worldMap.zoomByDelta(e.deltaY);
      return;
    }
    if (this.traveler.isSpyglassActive) {
      this.traveler.spyglassFov = THREE.MathUtils.clamp(
        this.traveler.spyglassFov + e.deltaY * 0.018,
        10,
        28
      );
      this.emitHudSnapshot();
      return;
    }
    this.traveler.camDistance = THREE.MathUtils.clamp(
      this.traveler.camDistance + e.deltaY * 0.006,
      4.5,
      16.5
    );
  };

  private onPointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHudSnapshot();
  };

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.worldMap.onResize(w, h);
    this.renderer.setSize(w, h);
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private onContextRestored = (): void => {
    this.callbacks.onContextLost?.(false);
  };

  private onPageUnload = (): void => {
    if (!this.titleScreenMode) {
      this.savePlayerPosition(true);
    }
  };

  private onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden' && !this.titleScreenMode) {
      this.savePlayerPosition(true);
    }
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('beforeunload', this.onPageUnload);
    window.addEventListener('pagehide', this.onPageUnload);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    dom.addEventListener('mousedown', this.onMouseDown);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('dblclick', this.onDoubleClick);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  public dispose(): void {
    if (!this.titleScreenMode) {
      this.savePlayerPosition(true);
    }
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('beforeunload', this.onPageUnload);
    window.removeEventListener('pagehide', this.onPageUnload);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('dblclick', this.onDoubleClick);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.chunkStreamer.dispose();

    this.distantVista.dispose();
    this.atmosphere.dispose();
    this.weather.dispose();
    this.ambientFx.dispose();
    this.interactionFx.dispose();
    this.detailedSettlements.dispose();
    this.questWorld.dispose();
    this.livingWorld.dispose();
    this.boats.dispose();
    this.caravans.dispose();
    this.ships.dispose();
    this.roadTravelers.dispose();
    this.traveler.dispose();
    this.campSystem.dispose();
    this.worldMap.dispose();
    this.soundscape.dispose();

    this.materials.dispose();
    this.envTexture.dispose();

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
