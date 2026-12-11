import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  isVoxelSolidForCollision,
  NEAR_CHUNK_RADIUS,
  SEA_LEVEL,
} from '../constants';
import {
  BiomeId,
  BoatPrompt,
  ChimneyAnchor,
  DialogueSession,
  HudSnapshot,
  KingdomCrestData,
  LandmarkDescriptor,
  LandmarkKind,
  LanternAnchor,
  MapOverlaySnapshot,
  NearbyNpcPrompt,
  VoxelId,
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
import { AmbientEffectsSystem } from './ambientEffects';
import { AtmosphereSystem, formatTimeOfDay, getTimePhase } from './atmosphere';
import { BoatSystem } from './boatSystem';
import { CampSystem } from './campSystem';
import { buildChunkMeshes } from './chunkMesher';
import { DetailedSettlementSystem } from './detailedArchitecture';
import { createDialogueSession, selectDialogueTopic } from './dialogue';
import { DistantVistaRing } from './distantVista';
import { ExplorationTracker } from './explorationTracker';
import { toKingdomCrestData } from './kingdoms';
import { LivingWorldSystem } from './livingWorld';
import { RoadTravelerSystem } from './roadTravelers';
import { ProceduralSoundscape } from './soundscape';
import { InputState, VoxelTraveler } from './traveler';
import { GeneratedChunkData, WorldGenerator } from './worldGen';
import { WorldMap3D } from './worldMap3D';

interface LoadedChunk {
  cx: number;
  cz: number;
  data: GeneratedChunkData;
  group: THREE.Group;
  opaqueMesh: THREE.Mesh | null;
  emissiveMesh: THREE.Mesh | null;
  waterMesh: THREE.Mesh | null;
}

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
  onContextLost?: (lost: boolean) => void;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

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

  private readonly terrainMaterial: THREE.MeshStandardMaterial;
  private readonly emissiveMaterial: THREE.MeshStandardMaterial;
  private readonly waterMaterial: THREE.MeshStandardMaterial;
  private readonly waterTimeUniform = { value: 0 };

  private readonly chunksGroup = new THREE.Group();
  private readonly loadedChunks = new Map<string, LoadedChunk>();
  private chunkBuildQueue: Array<{ cx: number; cz: number; dist2: number }> = [];
  private lastPlayerChunkX = Number.NaN;
  private lastPlayerChunkZ = Number.NaN;

  private worldGen: WorldGenerator;
  private readonly atmosphere: AtmosphereSystem;
  private readonly distantVista: DistantVistaRing;
  private readonly ambientFx: AmbientEffectsSystem;
  private readonly detailedSettlements: DetailedSettlementSystem;
  private readonly livingWorld: LivingWorldSystem;
  private readonly boats: BoatSystem;
  private readonly roadTravelers: RoadTravelerSystem;
  private readonly traveler: VoxelTraveler;
  private readonly campSystem: CampSystem;
  private readonly worldMap: WorldMap3D;
  public readonly soundscape = new ProceduralSoundscape();

  // Cached active landmark anchors aggregated across loaded chunks
  private activeLanterns: LanternAnchor[] = [];
  private activeChimneys: ChimneyAnchor[] = [];
  private activeWindmills: WindmillBlueprint[] = [];
  private activeLandmarks: LandmarkDescriptor[] = [];
  private anchorsDirty = true;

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

  // Discovery, 3D World Map, NPC Dialogue & HUD throttling
  private lastActiveLandmarkId: string | null = null;
  private lastKingdomId: string | null = null;
  private discoveredLandmarks = new Set<string>();
  private readonly exploration = new ExplorationTracker();
  private isMapOpen = false;
  private lang: Language = 'en';
  private activeDialogue: DialogueSession | null = null;
  private activeDialogueLandmark: LandmarkDescriptor | null = null;
  private hudAccum = 0;
  private wildlifeSyncAccum = 0;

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

  // Render loop lifecycle
  private disposed = false;
  private frameId = 0;
  private lastFrameMs = performance.now();

  constructor(
    container: HTMLElement,
    initialSeed: number,
    callbacks: EngineCallbacks,
    initialLanguage: Language = 'en'
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.lang = initialLanguage;
    this.isSoftwareGl = detectSoftwareWebGL();

    // 1. Modern WebGLRenderer calibrated for Cube World crispness & software-WebGL safety
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const dom = this.renderer.domElement;
    dom.style.display = 'block';
    dom.style.width = '100%';
    dom.style.height = '100%';
    container.appendChild(dom);

    // 2. Scene + Procedural RoomEnvironment PBR reflections (subtle so shadows stay rich & deep)
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.09;
    pmrem.dispose();

    // 3. Camera
    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      620
    );

    // 4. Shared PBR Voxel Materials (1 opaque, 1 emissive glow, 1 animated turquoise water)
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });

    this.emissiveMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.05,
      emissive: new THREE.Color('#ffcf78'),
      emissiveIntensity: 0.85,
    });

    this.waterMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.waterMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = this.waterTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;
           varying vec3 vWaterWorldPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 wp = modelMatrix * vec4(transformed, 1.0);
           vWaterWorldPos = wp.xyz;
           transformed.y += sin(wp.x * 0.75 + uWaterTime * 1.9) * 0.055 + cos(wp.z * 0.65 + uWaterTime * 1.5) * 0.055;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;
           varying vec3 vWaterWorldPos;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float shimmer = sin(vWaterWorldPos.x * 1.4 + uWaterTime * 2.1) * cos(vWaterWorldPos.z * 1.4 - uWaterTime * 1.7);
           diffuseColor.rgb += vec3(0.05, 0.08, 0.09) * shimmer;`
        );
    };

    this.scene.add(this.chunksGroup);

    // 5. Subsystems
    this.worldGen = new WorldGenerator(initialSeed);
    this.atmosphere = new AtmosphereSystem(this.scene, this.isSoftwareGl);
    this.distantVista = new DistantVistaRing(this.terrainMaterial, this.waterMaterial);
    this.scene.add(this.distantVista.group);
    this.ambientFx = new AmbientEffectsSystem(this.scene);
    this.detailedSettlements = new DetailedSettlementSystem(
      this.scene,
      this.terrainMaterial,
      this.emissiveMaterial,
      this.isSoftwareGl
    );
    this.livingWorld = new LivingWorldSystem(this.scene);
    this.boats = new BoatSystem(this.scene);
    this.roadTravelers = new RoadTravelerSystem(this.scene);
    this.traveler = new VoxelTraveler(this.scene);
    this.campSystem = new CampSystem(this.scene);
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

  private recordLandmarkDiscovery(lm: LandmarkDescriptor): void {
    if (!this.discoveredLandmarks.has(lm.id)) {
      this.discoveredLandmarks.add(lm.id);
      this.saveDiscoveredLandmarks();
    }
  }

  private spawnInitialWorld(): void {
    const spawn = this.worldGen.findScenicSpawn();
    this.traveler.spawnAt(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.lastPlayerChunkX = Number.NaN;
    this.lastPlayerChunkZ = Number.NaN;
    this.lastActiveLandmarkId = null;
    this.lastKingdomId = this.worldGen.kingdoms.getKingdomAt(spawn.x, spawn.z).id;

    this.loadDiscoveredLandmarks(this.worldGen.seed);
    this.exploration.loadForSeed(this.worldGen.seed);
    this.exploration.recordPosition(spawn.x, spawn.z);
    // Mark the scenic overlook's starting village as discovered so the map shows an initial home marker
    const nearSpawn = this.worldGen.landmarks.getNearbyLandmarks(spawn.x, spawn.z, 1);
    for (const lm of nearSpawn) {
      if (Math.hypot(lm.centerX - spawn.x, lm.centerZ - spawn.z) < 165) {
        this.recordLandmarkDiscovery(lm);
      }
    }
    this.worldMap.invalidate();

    // Immediately generate the 3x3 core chunks around spawn so ground is solid on frame 1
    const scx = Math.floor(spawn.x / CHUNK_SIZE);
    const scz = Math.floor(spawn.z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        this.loadChunkSync(scx + dx, scz + dz);
      }
    }

    this.refreshChunkQueue(scx, scz);
    this.distantVista.updateCenter(spawn.x, spawn.z, this.worldGen, true);
    this.livingWorld.syncWildlifeAround(this.traveler.position, this.worldGen);
  }

  public regenerateWorld(newSeed: number): void {
    // Cleanly dispose all existing chunk meshes and entities
    for (const chunk of this.loadedChunks.values()) {
      this.disposeChunkEntry(chunk);
    }
    this.loadedChunks.clear();
    this.chunkBuildQueue = [];
    this.livingWorld.clearAll();
    this.detailedSettlements.clearAll();
    this.boats.clearAll();
    this.roadTravelers.clearAll();
    this.traveler.isSailing = false;
    this.ambientFx.syncWindmills([]);
    this.campSystem.packUp();
    this.sleepState = null;
    this.closeDialogue();

    this.worldGen = new WorldGenerator(newSeed);
    this.anchorsDirty = true;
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
    const fwdZ = -Math.cos(this.traveler.camYaw);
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

  private getWorldCollisionQuery() {
    return {
      isSolid: this.isSolidAt,
      isSolidFine: this.isSolidFineAt,
      isWater: this.isWaterAt,
      getSurfaceHeight: this.getSurfaceHeight,
    };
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

    const facingYaw = Math.atan2(Math.sin(this.traveler.camYaw), -Math.cos(this.traveler.camYaw));
    const launchSpot = this.boats.findWaterLaunchSpot(
      this.traveler.position,
      facingYaw,
      worldQuery
    );
    if (launchSpot) {
      const skiff = this.boats.launchPlayerBoat(launchSpot.x, launchSpot.z, launchSpot.yaw);
      this.boats.boardBoat(skiff);
      this.traveler.isGliding = false;
      this.traveler.isClimbing = false;
      this.traveler.isSailing = true;
      this.soundscape.playBoatLaunch();
      this.emitHudSnapshot();
    }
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
      this.lang
    );
    this.activeDialogue = session;
    this.activeDialogueLandmark = found.actor.landmark;
    this.livingWorld.setTalkingNpcId(found.source === 'village' ? found.actor.id : null);
    this.roadTravelers.setTalkingActorId(found.source === 'road' ? found.actor.id : null);
    this.soundscape.playDialogueOpen();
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
      this.lang
    );
    this.activeDialogue = next;
    this.soundscape.playDialogueTopic();
    this.callbacks.onDialogueChange?.(next);
  }

  public closeDialogue(): void {
    if (!this.activeDialogue) return;
    this.activeDialogue = null;
    this.activeDialogueLandmark = null;
    this.livingWorld.setTalkingNpcId(null);
    this.roadTravelers.setTalkingActorId(null);
    this.soundscape.playDialogueClose();
    this.callbacks.onDialogueChange?.(null);
    this.emitHudSnapshot();
  }

  public setLanguage(lang: Language): void {
    if (this.lang === lang) return;
    this.lang = lang;
    this.emitHudSnapshot();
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

  public toggleGlider(): void {
    if (this.boats.isSailing()) return;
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
    this.soundscape.unlock();
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Fallback drag-orbit works automatically if pointer lock is restricted
    }
  }

  private getVoxelAtWorld(wx: number, y: number, wz: number): number | null {
    if (y < 0 || y >= CHUNK_HEIGHT) return VoxelId.AIR;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.loadedChunks.get(`${cx},${cz}`);
    if (!chunk) return null;
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk.data.voxels[lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE];
  }

  private isSolidAt = (wx: number, y: number, wz: number): boolean => {
    const v = this.getVoxelAtWorld(wx, y, wz);
    if (v !== null) return isVoxelSolidForCollision(v);
    // Fallback before chunk finishes streaming
    const h = this.worldGen.sampleColumn(wx, wz).height;
    return y <= h;
  };

  private isWaterAt = (wx: number, y: number, wz: number): boolean => {
    const v = this.getVoxelAtWorld(wx, y, wz);
    if (v !== null) return v === VoxelId.WATER;
    const h = this.worldGen.sampleColumn(wx, wz).height;
    return y > h && y <= SEA_LEVEL;
  };

  private getSurfaceHeight = (wx: number, wz: number): number => {
    return this.worldGen.sampleColumn(Math.round(wx), Math.round(wz)).height;
  };

  private loadChunkSync(cx: number, cz: number): void {
    const key = `${cx},${cz}`;
    if (this.loadedChunks.has(key)) return;

    const data = this.worldGen.generateChunk(cx, cz);
    const meshes = buildChunkMeshes(data, this.worldGen, (wx, y, wz) =>
      this.getVoxelAtWorld(wx, y, wz)
    );

    const group = new THREE.Group();
    group.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);

    let opaqueMesh: THREE.Mesh | null = null;
    if (meshes.opaqueGeometry) {
      opaqueMesh = new THREE.Mesh(meshes.opaqueGeometry, this.terrainMaterial);
      opaqueMesh.castShadow = !this.isSoftwareGl;
      opaqueMesh.receiveShadow = !this.isSoftwareGl;
      group.add(opaqueMesh);
    }

    let emissiveMesh: THREE.Mesh | null = null;
    if (meshes.emissiveGeometry) {
      emissiveMesh = new THREE.Mesh(meshes.emissiveGeometry, this.emissiveMaterial);
      emissiveMesh.castShadow = false;
      emissiveMesh.receiveShadow = false;
      group.add(emissiveMesh);
    }

    let waterMesh: THREE.Mesh | null = null;
    if (meshes.waterGeometry) {
      waterMesh = new THREE.Mesh(meshes.waterGeometry, this.waterMaterial);
      waterMesh.receiveShadow = !this.isSoftwareGl;
      group.add(waterMesh);
    }

    this.chunksGroup.add(group);
    this.loadedChunks.set(key, {
      cx,
      cz,
      data,
      group,
      opaqueMesh,
      emissiveMesh,
      waterMesh,
    });
    this.anchorsDirty = true;
  }

  private disposeChunkEntry(entry: LoadedChunk): void {
    this.chunksGroup.remove(entry.group);
    if (entry.opaqueMesh) entry.opaqueMesh.geometry.dispose();
    if (entry.emissiveMesh) entry.emissiveMesh.geometry.dispose();
    if (entry.waterMesh) entry.waterMesh.geometry.dispose();
  }

  private refreshChunkQueue(pcx: number, pcz: number): void {
    const r = NEAR_CHUNK_RADIUS;
    const maxDist2 = (r + 0.5) * (r + 0.5);
    const unloadDist2 = (r + 2.2) * (r + 2.2);

    // 1. Unload far chunks cleanly
    for (const [key, entry] of this.loadedChunks.entries()) {
      const dx = entry.cx - pcx;
      const dz = entry.cz - pcz;
      if (dx * dx + dz * dz > unloadDist2) {
        this.disposeChunkEntry(entry);
        this.loadedChunks.delete(key);
        this.anchorsDirty = true;
      }
    }

    // 2. Build sorted queue of missing chunks (nearest first)
    const queue: Array<{ cx: number; cz: number; dist2: number }> = [];
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > maxDist2) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        if (!this.loadedChunks.has(`${cx},${cz}`)) {
          queue.push({ cx, cz, dist2: d2 });
        }
      }
    }
    queue.sort((a, b) => a.dist2 - b.dist2);
    this.chunkBuildQueue = queue;
  }

  private rebuildActiveAnchors(): void {
    this.anchorsDirty = false;
    this.activeLanterns = [];
    this.activeChimneys = [];
    this.activeWindmills = [];
    const landmarkMap = new Map<string, LandmarkDescriptor>();
    const windmillSeen = new Set<string>();

    for (const entry of this.loadedChunks.values()) {
      if (entry.data.lanterns.length) this.activeLanterns.push(...entry.data.lanterns);
      if (entry.data.chimneys.length) this.activeChimneys.push(...entry.data.chimneys);
      for (const wm of entry.data.windmills) {
        const key = `${wm.x},${wm.z}`;
        if (!windmillSeen.has(key)) {
          windmillSeen.add(key);
          this.activeWindmills.push(wm);
        }
      }
      for (const lm of entry.data.landmarksInChunk) {
        landmarkMap.set(lm.id, lm);
      }
    }

    this.activeLandmarks = Array.from(landmarkMap.values());
    this.ambientFx.syncWindmills(this.activeWindmills);
    this.detailedSettlements.syncLandmarks(this.activeLandmarks, this.worldGen);
    this.livingWorld.syncLandmarks(this.activeLandmarks, this.worldGen);
    this.boats.syncHarborBoats(this.activeLandmarks, this.worldGen);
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
      const mapSnap = this.worldMap.renderAndProject(
        this.renderer,
        dt,
        this.traveler.position,
        this.traveler.camYaw,
        this.worldGen,
        this.exploration,
        this.discoveredLandmarks,
        w,
        h,
        this.lang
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
    const canControl = !this.sleepState && !this.activeDialogue;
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
      () => this.soundscape.playOarStroke()
    );

    if (boatSeat) {
      this.traveler.updateSeatedInBoat(
        dt,
        boatSeat.seatPos,
        boatSeat.yaw,
        boatSeat.speed,
        this.camera,
        worldQuery
      );
      this.exploration.recordPosition(this.traveler.position.x, this.traveler.position.z);
    } else {
      this.traveler.isSailing = false;
      if (canControl) {
        this.traveler.update(dt, this.input, worldQuery, this.camera, {
          onFootstep: (isWater) => this.soundscape.playFootstep(isWater),
          onJump: () => this.soundscape.playJump(),
          onLand: (impact) => this.soundscape.playLand(impact),
          onClimbHold: () => this.soundscape.playClimbHold(),
          onMantle: () => this.soundscape.playMantle(),
          onGliderToggle: (opened) => this.soundscape.playGliderToggle(opened),
        });
        this.exploration.recordPosition(this.traveler.position.x, this.traveler.position.z);
      }
    }

    // 3. Stream volumetric chunks within frame budget (smooth zero-stutter vistas)
    const pcx = Math.floor(this.traveler.position.x / CHUNK_SIZE);
    const pcz = Math.floor(this.traveler.position.z / CHUNK_SIZE);
    if (pcx !== this.lastPlayerChunkX || pcz !== this.lastPlayerChunkZ) {
      this.lastPlayerChunkX = pcx;
      this.lastPlayerChunkZ = pcz;
      this.refreshChunkQueue(pcx, pcz);
      this.distantVista.updateCenter(
        this.traveler.position.x,
        this.traveler.position.z,
        this.worldGen
      );
    }

    const budget = this.isSoftwareGl ? 2 : 3;
    let built = 0;
    while (this.chunkBuildQueue.length > 0 && built < budget) {
      const next = this.chunkBuildQueue.shift()!;
      this.loadChunkSync(next.cx, next.cz);
      built++;
    }

    if (this.anchorsDirty) {
      this.rebuildActiveAnchors();
    }

    this.wildlifeSyncAccum += dt;
    if (this.wildlifeSyncAccum > 1.2) {
      this.wildlifeSyncAccum = 0;
      this.livingWorld.syncWildlifeAround(this.traveler.position, this.worldGen);
    }

    // 4. Update Atmosphere, Sky Dome, Clouds & Emissive Village Glow
    this.waterTimeUniform.value += dt;
    const { nightFactor } = this.atmosphere.update(
      this.timeOfDay,
      this.traveler.position,
      dt,
      this.scene
    );
    // Warm cottage windows & hanging lanterns glow vividly during golden hour & night!
    this.emissiveMaterial.emissiveIntensity = 0.35 + nightFactor * 2.15;

    // 5. Update Ambient FX (smoke, lanterns, fireflies, windmills), Campfire, Daily-Schedule NPCs & Road Parties
    this.campSystem.update(dt, nightFactor);
    this.ambientFx.update(
      dt,
      this.traveler.position,
      nightFactor,
      this.activeLanterns,
      this.activeChimneys,
      this.getSurfaceHeight
    );
    this.livingWorld.update(
      dt,
      this.traveler.position,
      this.getWalkableSurfaceHeight,
      this.timeOfDay,
      nightFactor,
      () => this.soundscape.playVillagerGreeting()
    );
    this.roadTravelers.syncAroundPlayer(dt, this.traveler.position, this.worldGen);
    this.roadTravelers.update(
      dt,
      this.traveler.position,
      this.getSurfaceHeight,
      nightFactor,
      () => this.soundscape.playVillagerGreeting()
    );

    // 6. Update Procedural Soundscape (gentle wind, ocean waves, forest canopy, village ambiance & chill music)
    const col = this.worldGen.sampleColumn(
      Math.round(this.traveler.position.x),
      Math.round(this.traveler.position.z)
    );
    const nearCampfire =
      this.campSystem.isActive() && this.campSystem.distanceTo(this.traveler.position) < 12;
    const activeSettlement =
      col.landmark !== null && col.landmark.kind !== 'ruins' && col.landmarkBlend > 0.35
        ? col.landmark
        : null;
    const inVillage = activeSettlement !== null;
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
    const riverFactor = onWater && rawCoastal <= 0.35 ? 1.0 : col.riverFactor;

    const isForestBiome =
      col.biome === BiomeId.DENSE_FOREST ||
      col.biome === BiomeId.PINE_TAIGA ||
      col.biome === BiomeId.AUTUMN_WOODS ||
      col.biome === BiomeId.BLOSSOM_GROVE;
    const forestFactor = isForestBiome ? (inVillage ? 0.38 : 1.0) : 0.0;

    this.soundscape.update(dt, {
      altitude: this.traveler.position.y,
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
    });

    // 7. Throttled HUD update & organic village discovery chime
    this.hudAccum += dt;
    if (this.hudAccum >= 0.22) {
      this.hudAccum = 0;
      this.emitHudSnapshot();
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

  private emitHudSnapshot(): void {
    const px = this.traveler.position.x;
    const py = this.traveler.position.y;
    const pz = this.traveler.position.z;
    const col = this.worldGen.sampleColumn(Math.round(px), Math.round(pz));

    const biome = this.traveler.isInCave ? BiomeId.CAVERN_DEPTHS : col.biome;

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

    let nearbyNpc: NearbyNpcPrompt | null = null;
    if (!this.isMapOpen && !this.sleepState && !this.activeDialogue && !isSailing) {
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
        };
      }
    }

    let restPrompt: HudSnapshot['restPrompt'] = null;
    if (!this.isMapOpen && !this.sleepState && !this.activeDialogue && !isSailing) {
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
    if (!this.isMapOpen && !this.sleepState && !this.activeDialogue) {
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
        } else {
          const facingYaw = Math.atan2(
            Math.sin(this.traveler.camYaw),
            -Math.cos(this.traveler.camYaw)
          );
          const launchSpot = this.boats.findWaterLaunchSpot(
            this.traveler.position,
            facingYaw,
            this.getWorldCollisionQuery()
          );
          if (launchSpot) {
            canLaunchBoat = true;
            if (!restPrompt && !nearbyNpc) {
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
      isGliding: this.traveler.isGliding,
      isClimbing: this.traveler.isClimbing,
      isSwimming: this.traveler.isSwimming,
      isSailing,
      isInCave: this.traveler.isInCave,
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
      loadedChunks: this.loadedChunks.size,
      hasActiveCamp: this.campSystem.isActive(),
      canPackCamp: nearCamp,
      canLaunchBoat,
      nearbyNpc,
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

    if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = true;
    else if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = true;
    else if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
    else if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
    else if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = true;
    else if (code === 'Space') {
      e.preventDefault();
      // Mid-air Space tap unfurls/folds the hang glider intuitively (unless wall-jumping off a cliff!)
      if (
        !this.input.jump &&
        !this.traveler.isGrounded &&
        !this.traveler.isSwimming &&
        !this.traveler.isClimbing &&
        !this.boats.isSailing()
      ) {
        this.traveler.toggleGlider({
          onGliderToggle: (opened) => this.soundscape.playGliderToggle(opened),
        });
        this.emitHudSnapshot();
      }
      this.input.jump = true;
    } else if ((key === 'g' || code === 'KeyG') && !e.repeat) {
      if (!this.boats.isSailing()) {
        this.traveler.toggleGlider({
          onGliderToggle: (opened) => this.soundscape.playGliderToggle(opened),
        });
        this.emitHudSnapshot();
      }
    } else if ((key === 'b' || code === 'KeyB') && !e.repeat) {
      this.handleBoatAction();
    } else if ((key === 'c' || code === 'KeyC') && !e.repeat) {
      this.toggleCamp();
    } else if ((key === 'f' || code === 'KeyF') && !e.repeat) {
      this.openDialogueWithNearbyNpc();
    } else if ((key === 'e' || code === 'KeyE') && !e.repeat) {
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
    if (this.activeDialogue) return;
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
    if (this.activeDialogue) return;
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

    const sensitivity = 0.0032;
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
      this.traveler.camYaw -= dx * 0.0052;
      this.traveler.camPitch = THREE.MathUtils.clamp(
        this.traveler.camPitch + dy * 0.0052,
        -0.48,
        1.18
      );
    }
  };

  private onDoubleClick = (e: MouseEvent): void => {
    if (this.isMapOpen || this.activeDialogue) return;
    if (e.target === this.renderer.domElement) {
      this.requestPointerLock();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.activeDialogue) return;
    if (e.target !== this.renderer.domElement) return;
    if (this.isMapOpen) {
      this.worldMap.zoomByDelta(e.deltaY);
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

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    dom.addEventListener('mousedown', this.onMouseDown);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('dblclick', this.onDoubleClick);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('dblclick', this.onDoubleClick);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    for (const chunk of this.loadedChunks.values()) {
      this.disposeChunkEntry(chunk);
    }
    this.loadedChunks.clear();

    this.distantVista.dispose();
    this.atmosphere.dispose();
    this.ambientFx.dispose();
    this.detailedSettlements.dispose();
    this.livingWorld.dispose();
    this.boats.dispose();
    this.roadTravelers.dispose();
    this.traveler.dispose();
    this.campSystem.dispose();
    this.worldMap.dispose();
    this.soundscape.dispose();

    this.terrainMaterial.dispose();
    this.emissiveMaterial.dispose();
    this.waterMaterial.dispose();
    this.envTexture.dispose();

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
