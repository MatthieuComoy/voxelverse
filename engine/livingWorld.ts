import * as THREE from 'three';
import { ENTITY_LOAD_RADIUS, ENTITY_UNLOAD_RADIUS, SEA_LEVEL } from '../constants';
import {
  BiomeId,
  BuildingBlueprint,
  KingdomDescriptor,
  LandmarkDescriptor,
  NpcActivity,
  NpcIdentity,
  NpcRole,
  NpcSpawnBlueprint,
  QuestMarkerState,
} from '../types';
import { generateNpcIdentity } from './dialogue';
import {
  MV,
  buildBoarRig,
  buildCamelRig,
  buildCrabRig,
  buildDeerRig,
  buildFennecFoxRig,
  buildFoxRig,
  buildGazelleRig,
  buildHumanoidRig,
  buildMonkeyRig,
  buildMountainGoatRig,
  buildParrotRig,
  buildPolarBearRig,
  buildRabbitRig,
  buildReindeerRig,
  buildSheepRig,
  buildTigerRig,
  buildTortoiseRig,
  buildWolfRig,
  compileVolumeMesh,
  getSharedMicroVoxelMaterial,
  hexToPal,
  safeDisposeObject3D,
  voxCylinderY,
} from './microVoxelActors';
import { CustomPaletteEntry, VoxelVolume } from './voxelVolumeMesher';
import { hash2D } from './noise';
import {
  BIOME_WILDLIFE_ROSTER,
  canPredatorHuntPrey,
  WILDLIFE_SPECIES,
  WildlifeDiet,
  WildlifeFoodType,
  WildlifeKind,
} from './wildlifeCatalog';
import {
  buildBrownBearRig,
  buildCowRig,
  buildCrocodileRig,
  buildFoodPropMesh,
  buildHyenaRig,
  buildJackalRig,
  buildJaguarRig,
  buildLionRig,
  buildLynxRig,
  buildPandaRig,
  buildSnowLeopardRig,
  buildYakRig,
  buildZebraRig,
  createSleepZzzTexture,
} from './wildlifeRigs';
import {
  attachNpcWorkProps,
  BoatFishingRoute,
  buildFishingBoatRig,
  FishingBoatRig,
  HarvestPlotPlan,
  NpcWorkProps,
  PierFishingSpot,
  planSettlementActivities,
  SettlementActivityPlan,
} from './settlementActivities';
import { WorldGenerator } from './worldGen';

const WATER_SURFACE_Y = SEA_LEVEL + 0.84;
const BOAT_DRAFT = 0.16;

function hexStringToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

export type NpcTaskKind =
  | 'boat_fisher'
  | 'pier_fisher'
  | 'wheat_farmer'
  | 'woodcutter'
  | 'blacksmith_forge'
  | 'bakery_carrier'
  | 'market_carrier'
  | 'town_life';

export type NpcTaskPhase =
  | 'to_dock'
  | 'rowing_out'
  | 'fishing_water'
  | 'rowing_back'
  | 'deliver_catch'
  | 'to_pier'
  | 'fishing_pier'
  | 'to_field'
  | 'harvesting'
  | 'carry_wheat'
  | 'unload_wheat'
  | 'to_timber'
  | 'chopping'
  | 'carry_planks'
  | 'workshop_work'
  | 'to_forge'
  | 'forging'
  | 'forge_errand'
  | 'carry_cargo'
  | 'unload_cargo'
  | 'idle';

export interface FishingBoatActor {
  rig: FishingBoatRig;
  route: BoatFishingRoute;
  ownerNpcId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  oarPhase: number;
  bobPhase: number;
  catchCount: number;
  biteTimer: number;
  biteFlash: number;
  currentSpotIdx: number;
  isOccupied: boolean;
}

export interface NpcActor {
  id: string;
  identity: NpcIdentity;
  landmark: LandmarkDescriptor;
  role: NpcRole;
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
  lanternGroup: THREE.Group;
  lanternMat: THREE.MeshStandardMaterial;
  workProps: NpcWorkProps;
  taskKind: NpcTaskKind;
  taskPhase: NpcTaskPhase;
  taskTimer: number;
  taskStepIdx: number;
  isAboardBoat: boolean;
  boat?: FishingBoatActor;
  pierSpot?: PierFishingSpot;
  harvestPlot?: HarvestPlotPlan;
  woodSpots?: Array<[number, number]>;
  woodDropOff?: [number, number];
  forgeSpot?: [number, number];
  forgeFaceYaw?: number;
  deliveryRoute?: Array<[number, number]>;
  deliveryCargo?: 'bread' | 'fish' | 'goods';
  chatPartnerId: string | null;
  chatTimer: number;
  chatCooldown: number;
  waypoints: Array<[number, number]>;
  homeInsidePos: [number, number];
  homeDoorPos: [number, number];
  homeBaseY: number;
  socialPos: [number, number];
  wakeHour: number;
  workEndHour: number;
  sleepHour: number;
  activity: NpcActivity;
  isIndoors: boolean;
  targetIdx: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pauseTimer: number;
  walkPhase: number;
  speed: number;
  greetCooldown: number;
  questMarkerGroup: THREE.Group;
  questMarkerExclaimMesh: THREE.Group;
  questMarkerQuestionMesh: THREE.Group;
  questMarkerBodyMat: THREE.MeshStandardMaterial;
  questMarkerTrimMat: THREE.MeshStandardMaterial;
  questMarkerHaloSprite: THREE.Sprite;
  questMarkerHaloMat: THREE.SpriteMaterial;
  questMarkerState: QuestMarkerState;
}

type WildlifeState =
  | 'roaming'
  | 'foraging'
  | 'eating'
  | 'stalking'
  | 'chasing'
  | 'fleeing'
  | 'socializing'
  | 'sleeping'
  | 'respawning';

interface WildlifeActor {
  id: number;
  kind: WildlifeKind;
  diet: WildlifeDiet;
  foodType: WildlifeFoodType;
  group: THREE.Group;
  rigGroup: THREE.Group;
  legs: THREE.Object3D[];
  tail?: THREE.Object3D;
  foodProp: THREE.Mesh;
  zzzGroup: THREE.Group;
  zzzSprites: THREE.Sprite[];
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  state: WildlifeState;
  stateTimer: number;
  socialCooldown: number;
  hunger: number;
  partnerId: number | null;
  sleepHour: number;
  wakeHour: number;
  scale: number;
  bodyHeight: number;
  sleepDrop: number;
  walkPhase: number;
  speed: number;
  sprintMult: number;
  radius: number;
  strength: number;
  skittish: boolean;
  seed: number;
}

interface SoaringBird {
  group: THREE.Group;
  leftWing: THREE.Object3D;
  rightWing: THREE.Object3D;
  centerX: number;
  centerZ: number;
  altitude: number;
  orbitRadius: number;
  angle: number;
  angularSpeed: number;
  flapPhase: number;
}

const VILLAGER_TUNICS = [
  0x4c8c5e, // sage green
  0xc97b38, // warm ochre
  0x4876a8, // cornflower blue
  0x9b576d, // rosewood plum
  0x7d8c45, // olive moss
  0xb85642, // terracotta
  0xd4a446, // marigold
  0x5e7d8a, // slate teal
  0x84699c, // heather lavender
  0xbf8262, // apricot clay
  0x3f6b5a, // pine forest
  0xa86443, // cinnamon
  0x6a7899, // periwinkle
  0xd9ccb2, // natural linen
];
const VILLAGER_PANTS = [
  0x4b4238,
  0x384354,
  0x5c4738,
  0x3f4a3c,
  0x4d3c47,
  0x635542,
  0x2f3540,
];
const VILLAGER_HATS = [
  0xd8b97a,
  0x6b4b32,
  0x3b4d63,
  0x8c4438,
  0x4c6e53,
  0x7a546e,
  0xb88644,
  0x5c6978,
];

/**
 * Populates the world with peaceful themed NPCs across villages, cities, castles,
 * and farms (bakers, blacksmiths, mayors, guards, farmers, villagers), plus
 * meadow sheep, woodland foxes, and soaring alpine birds.
 */
export class LivingWorldSystem {
  public readonly group = new THREE.Group();

  private readonly npcsByLandmark = new Map<string, NpcActor[]>();
  private readonly boatsByLandmark = new Map<string, FishingBoatActor[]>();
  private readonly wildlifeByCell = new Map<string, WildlifeActor[]>();
  private readonly birds: SoaringBird[] = [];
  private talkingNpcId: string | null = null;
  private nextWildlifeId = 1;
  private sleepZzzTexture: THREE.CanvasTexture | null = null;
  private questGlowTexture: THREE.CanvasTexture | null = null;
  private questMarkerGeoms: {
    exclaimBar: THREE.BufferGeometry;
    exclaimDot: THREE.BufferGeometry;
    exclaimRing: THREE.BufferGeometry;
    questionHook: THREE.BufferGeometry;
    questionDot: THREE.BufferGeometry;
  } | null = null;
  private questMarkerResolver:
    | ((npcId: string, landmark: LandmarkDescriptor) => QuestMarkerState)
    | null = null;
  private readonly activeWildlifeScratch: WildlifeActor[] = [];
  private updateTickCount = 0;

  private readonly sharedGeoms: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.initSoaringBirds();
  }

  public setTalkingNpcId(id: string | null): void {
    this.talkingNpcId = id;
  }

  public syncQuestMarkers(
    resolver: (npcId: string, landmark: LandmarkDescriptor) => QuestMarkerState
  ): void {
    this.questMarkerResolver = resolver;
    for (const actors of this.npcsByLandmark.values()) {
      for (const actor of actors) {
        this.applyQuestMarkerState(actor, resolver(actor.id, actor.landmark));
      }
    }
  }

  public getNpcById(id: string): NpcActor | null {
    for (const actors of this.npcsByLandmark.values()) {
      for (const a of actors) {
        if (a.id === id) return a;
      }
    }
    return null;
  }

  public getNpcLivePosition(id: string): { x: number; y: number; z: number } | null {
    const actor = this.getNpcById(id);
    if (!actor) return null;
    return { x: actor.x, y: actor.y, z: actor.z };
  }

  /** Procedural soft radial aura texture for the pulsing golden/emerald quest halo */
  private getQuestGlowTexture(): THREE.CanvasTexture | null {
    if (this.questGlowTexture) return this.questGlowTexture;
    if (typeof document === 'undefined') return null;

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      ctx.clearRect(0, 0, size, size);
      const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 250, 210, 0.95)');
      grad.addColorStop(0.28, 'rgba(255, 216, 94, 0.62)');
      grad.addColorStop(0.60, 'rgba(255, 178, 36, 0.22)');
      grad.addColorStop(1.0, 'rgba(255, 165, 20, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.shared = true;
    tex.needsUpdate = true;
    this.questGlowTexture = tex;
    return tex;
  }

  /** Lazily creates shared sculpted micro-voxel geometries for floating ! and ? quest markers */
  private getQuestMarkerGeoms() {
    if (this.questMarkerGeoms) return this.questMarkerGeoms;
    const QM_V = 0.045;
    const whitePal: Record<number, CustomPaletteEntry> = { 1: hexToPal(0xffffff, 0.0) };

    // 1. Sculpted micro-voxel exclamation mark bar (tapered obelisk)
    const barVol = new VoxelVolume(6, 11, 4, QM_V);
    barVol.fillBox(1, 0, 1, 4, 3, 2, 1);
    barVol.fillBox(1, 4, 0, 4, 9, 3, 1);
    barVol.fillBox(0, 6, 1, 5, 9, 2, 1);
    barVol.fillBox(1, 10, 1, 4, 10, 2, 1);
    const exclaimBar = compileVolumeMesh(barVol, whitePal, -3 * QM_V, 0.02, -2 * QM_V, {
      seed: 801,
      sharedGeometry: true,
    }).geometry;

    // 2. Sculpted micro-voxel exclamation dot (faceted voxel diamond-cube)
    const dotVol = new VoxelVolume(4, 4, 4, QM_V);
    dotVol.fillBox(1, 0, 1, 2, 3, 2, 1);
    dotVol.fillBox(0, 1, 1, 3, 2, 2, 1);
    dotVol.fillBox(1, 1, 0, 2, 2, 3, 1);
    const exclaimDot = compileVolumeMesh(dotVol, whitePal, -2 * QM_V, -0.145 - 2 * QM_V, -2 * QM_V, {
      seed: 802,
      sharedGeometry: true,
    }).geometry;

    // 3. Delicate micro-voxel halo ring encircling the exclamation dot
    const ringVol = new VoxelVolume(9, 1, 9, QM_V * 0.85);
    voxCylinderY(ringVol, 4, 4, 0, 0, 4.1, 1, 2.8);
    const exclaimRing = compileVolumeMesh(
      ringVol,
      whitePal,
      -4.5 * QM_V * 0.85,
      -0.145 - 0.5 * QM_V * 0.85,
      -4.5 * QM_V * 0.85,
      { seed: 803, sharedGeometry: true }
    ).geometry;

    // 4. Sculpted micro-voxel question mark hook (for turn-in & in-progress states)
    const qVol = new VoxelVolume(9, 12, 3, QM_V);
    // Top arch of '?'
    qVol.fillBox(2, 10, 0, 6, 11, 2, 1);
    qVol.fillBox(1, 8, 0, 3, 10, 2, 1);
    qVol.fillBox(6, 7, 0, 8, 10, 2, 1);
    // Right bend returning to center stem
    qVol.fillBox(4, 5, 0, 7, 7, 2, 1);
    qVol.fillBox(3, 3, 0, 5, 5, 2, 1);
    qVol.fillBox(3, 0, 0, 5, 3, 2, 1);
    const questionHook = compileVolumeMesh(qVol, whitePal, -4.5 * QM_V, 0.02, -1.5 * QM_V, {
      seed: 804,
      sharedGeometry: true,
    }).geometry;

    const questionDot = exclaimDot.clone();
    questionDot.userData.shared = true;

    this.questMarkerGeoms = {
      exclaimBar,
      exclaimDot,
      exclaimRing,
      questionHook,
      questionDot,
    };
    return this.questMarkerGeoms;
  }

  private applyQuestMarkerState(actor: NpcActor, state: QuestMarkerState): void {
    actor.questMarkerState = state;
    if (state === 'none') {
      actor.questMarkerGroup.visible = false;
      return;
    }

    const isAvailable = state === 'available';
    const isTurnIn = state === 'turn_in';
    actor.questMarkerExclaimMesh.visible = isAvailable;
    actor.questMarkerQuestionMesh.visible = !isAvailable;

    if (isAvailable) {
      // Radiant sunlit gold with rich amber emissive glow
      actor.questMarkerBodyMat.color.setHex(0xffd747);
      actor.questMarkerBodyMat.emissive.setHex(0xffaa14);
      actor.questMarkerBodyMat.metalness = 0.42;
      actor.questMarkerBodyMat.roughness = 0.22;
      actor.questMarkerBodyMat.opacity = 1.0;
      actor.questMarkerBodyMat.transparent = false;

      actor.questMarkerTrimMat.color.setHex(0xffe994);
      actor.questMarkerTrimMat.emissive.setHex(0xffbe2e);
      actor.questMarkerTrimMat.emissiveIntensity = 0.9;
      actor.questMarkerTrimMat.opacity = 0.92;

      actor.questMarkerHaloMat.color.setHex(0xffcf40);
      actor.questMarkerHaloSprite.visible = true;
    } else if (isTurnIn) {
      // Vibrant emerald-gold glow for completed quests ready to turn in
      actor.questMarkerBodyMat.color.setHex(0x63f09b);
      actor.questMarkerBodyMat.emissive.setHex(0x28c96b);
      actor.questMarkerBodyMat.metalness = 0.35;
      actor.questMarkerBodyMat.roughness = 0.24;
      actor.questMarkerBodyMat.opacity = 1.0;
      actor.questMarkerBodyMat.transparent = false;

      actor.questMarkerTrimMat.color.setHex(0xbaffd4);
      actor.questMarkerTrimMat.emissive.setHex(0x4be38a);
      actor.questMarkerTrimMat.emissiveIntensity = 0.85;
      actor.questMarkerTrimMat.opacity = 0.88;

      actor.questMarkerHaloMat.color.setHex(0x52f295);
      actor.questMarkerHaloSprite.visible = true;
    } else {
      // Muted warm ivory-silver while quest is in progress
      actor.questMarkerBodyMat.color.setHex(0xe8dfc8);
      actor.questMarkerBodyMat.emissive.setHex(0x9a8f76);
      actor.questMarkerBodyMat.metalness = 0.18;
      actor.questMarkerBodyMat.roughness = 0.48;
      actor.questMarkerBodyMat.opacity = 0.84;
      actor.questMarkerBodyMat.transparent = true;

      actor.questMarkerTrimMat.color.setHex(0xd4c8ae);
      actor.questMarkerTrimMat.emissive.setHex(0x6e6450);
      actor.questMarkerTrimMat.emissiveIntensity = 0.25;
      actor.questMarkerTrimMat.opacity = 0.65;

      actor.questMarkerHaloMat.color.setHex(0xefe6cf);
      actor.questMarkerHaloSprite.visible = false;
    }

    actor.questMarkerBodyMat.needsUpdate = true;
    actor.questMarkerGroup.visible = true;
  }

  public findNearestTalkableNpc(
    playerPos: THREE.Vector3,
    camYaw: number,
    maxDist = 5.6
  ): { actor: NpcActor; dist: number } | null {
    const fwdX = Math.sin(camYaw);
    const fwdZ = Math.cos(camYaw);
    let best: NpcActor | null = null;
    let bestDist = maxDist;
    let bestScore = Infinity;

    for (const actors of this.npcsByLandmark.values()) {
      for (const a of actors) {
        if (!a.group.visible || a.isAboardBoat) continue;
        const dx = a.x - playerPos.x;
        const dy = Math.abs(a.y - playerPos.y);
        const dz = a.z - playerPos.z;
        if (dy > 3.2) continue;
        const dist = Math.hypot(dx, dz);
        if (dist > maxDist) continue;
        // Prefer NPCs the traveler is facing, while still allowing close-range conversation
        const dot = dist > 0.05 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        const score = dist - dot * 1.15;
        if (score < bestScore) {
          bestScore = score;
          best = a;
          bestDist = dist;
        }
      }
    }
    return best ? { actor: best, dist: bestDist } : null;
  }

  private initSoaringBirds(): void {
    const birdPal: Record<number, CustomPaletteEntry> = {
      1: hexToPal(0xf4f7fb, 0.015), // bright gull white plumage
      2: hexToPal(0xd6dee8, 0.02),  // soft grey mantle feathers
      3: hexToPal(0x3a4452, 0.02),  // slate primary wingtips & tail band
      4: hexToPal(0xe8a43a, 0.02),  // golden hooked beak
      5: hexToPal(0x1f242c, 0.01),  // crisp eye
    };
    const sharedMat = getSharedMicroVoxelMaterial();

    // Sculpted soaring gull body (6×5×18 voxels @ MV = 0.0625m -> 0.375m × 0.3125m × 1.125m)
    const bodyVol = new VoxelVolume(6, 5, 18, MV);
    // Streamlined white torso + grey mantle back
    bodyVol.fillBox(1, 1, 5, 4, 3, 12, 1);
    bodyVol.fillBox(1, 3, 6, 4, 3, 11, 2);
    bodyVol.fillBox(2, 0, 6, 3, 1, 11, 1);
    // Raised neck & rounded head
    bodyVol.fillBox(2, 2, 12, 3, 4, 14, 1);
    bodyVol.set(1, 3, 13, 5); // left eye
    bodyVol.set(4, 3, 13, 5); // right eye
    // Hooked golden beak
    bodyVol.fillBox(2, 2, 15, 3, 3, 16, 4);
    bodyVol.set(2, 2, 17, 4);
    // Fanned forked tail feathers with dark terminal bar
    bodyVol.fillBox(1, 2, 2, 4, 2, 5, 1);
    bodyVol.fillBox(0, 2, 0, 1, 2, 2, 3);
    bodyVol.fillBox(4, 2, 0, 5, 2, 2, 3);
    bodyVol.fillBox(2, 2, 1, 3, 2, 2, 1);

    const bodyGeo = compileVolumeMesh(bodyVol, birdPal, -3 * MV, -2 * MV, -9 * MV, {
      castShadow: false,
      receiveShadow: false,
      seed: 811,
      sharedGeometry: true,
    }).geometry;

    // Tapered arched gull wings (17×4×8 voxels @ MV -> ~1.06m span per wing!)
    const buildWingGeo = (side: -1 | 1): THREE.BufferGeometry => {
      const wv = new VoxelVolume(17, 4, 8, MV);
      for (let i = 0; i < 16; i++) {
        const x = side > 0 ? i : 16 - i;
        // Subtle aerodynamic camber & swept-back gull tip
        const y = i < 7 ? 2 : i < 12 ? 1 : 0;
        const zStart = i < 6 ? 1 : i < 11 ? 2 : 3;
        const zEnd = i < 8 ? 6 : i < 13 ? 5 : 4;
        const mat = i >= 11 ? 3 : i >= 5 ? 2 : 1;
        wv.fillBox(x, y, zStart, x, y, zEnd, mat);
        if (i < 5) wv.fillBox(x, y + 1, zStart + 1, x, y + 1, zEnd - 1, 2);
      }
      const ox = side > 0 ? 0 : -17 * MV;
      return compileVolumeMesh(wv, birdPal, ox, -2 * MV, -4 * MV, {
        castShadow: false,
        receiveShadow: false,
        seed: side > 0 ? 812 : 813,
        sharedGeometry: true,
      }).geometry;
    };

    const leftWingGeo = buildWingGeo(-1);
    const rightWingGeo = buildWingGeo(1);

    for (let i = 0; i < 14; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, sharedMat);

      const leftWing = new THREE.Group();
      leftWing.position.set(-0.12, 0.04, 0.05);
      leftWing.add(new THREE.Mesh(leftWingGeo, sharedMat));

      const rightWing = new THREE.Group();
      rightWing.position.set(0.12, 0.04, 0.05);
      rightWing.add(new THREE.Mesh(rightWingGeo, sharedMat));

      grp.add(body, leftWing, rightWing);
      this.group.add(grp);

      this.birds.push({
        group: grp,
        leftWing,
        rightWing,
        centerX: (Math.random() - 0.5) * 140,
        centerZ: (Math.random() - 0.5) * 140,
        altitude: 58 + Math.random() * 32,
        orbitRadius: 24 + Math.random() * 38,
        angle: Math.random() * Math.PI * 2,
        angularSpeed: (0.14 + Math.random() * 0.14) * (Math.random() > 0.5 ? 1 : -1),
        flapPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  public syncLandmarks(
    activeLandmarks: LandmarkDescriptor[],
    worldGen: WorldGenerator,
    playerPos?: THREE.Vector3
  ): void {
    const keepIds = new Set<string>();
    for (const lm of activeLandmarks) {
      const alreadyLoaded = this.npcsByLandmark.has(lm.id);
      if (playerPos) {
        const distCenter = Math.hypot(lm.centerX - playerPos.x, lm.centerZ - playerPos.z);
        const edgeDist = Math.max(0, distCenter - lm.radius);
        const talkingInLandmark =
          alreadyLoaded &&
          this.talkingNpcId !== null &&
          this.npcsByLandmark.get(lm.id)!.some((a) => a.id === this.talkingNpcId);
        const maxDist = alreadyLoaded ? ENTITY_UNLOAD_RADIUS : ENTITY_LOAD_RADIUS;
        if (!talkingInLandmark && edgeDist > maxDist) {
          continue;
        }
      }

      keepIds.add(lm.id);
      if (!alreadyLoaded) {
        const kingdom =
          worldGen.kingdoms.getKingdomById(lm.kingdomId) ??
          worldGen.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
        const plan = planSettlementActivities(lm, worldGen);
        const actors: NpcActor[] = [];
        const boats: FishingBoatActor[] = [];

        for (let i = 0; i < lm.npcs.length; i++) {
          const spec = lm.npcs[i];
          const actor = this.createNpc(spec, i, worldGen.seed + lm.seedOffset, worldGen, kingdom, lm);
          if (playerPos) {
            const dNpc = Math.hypot(actor.x - playerPos.x, actor.z - playerPos.z);
            actor.group.visible = dNpc <= ENTITY_LOAD_RADIUS;
          }
          this.group.add(actor.group);
          actors.push(actor);
        }

        // Assign economy-authentic village & town routines + spawn wooden fishing boats!
        this.assignSettlementTasks(actors, boats, plan, lm, kingdom, worldGen.seed + lm.seedOffset, playerPos);

        // Apply overhead ! / ? quest markers immediately for newly loaded villagers
        if (this.questMarkerResolver) {
          for (const actor of actors) {
            this.applyQuestMarkerState(actor, this.questMarkerResolver(actor.id, actor.landmark));
          }
        }

        this.npcsByLandmark.set(lm.id, actors);
        if (boats.length > 0) {
          this.boatsByLandmark.set(lm.id, boats);
        }
      }
    }

    for (const [id, actors] of this.npcsByLandmark.entries()) {
      if (!keepIds.has(id)) {
        for (const a of actors) {
          this.group.remove(a.group);
          disposeObject3D(a.group);
        }
        this.npcsByLandmark.delete(id);

        const boats = this.boatsByLandmark.get(id);
        if (boats) {
          for (const b of boats) {
            this.group.remove(b.rig.group);
            disposeObject3D(b.rig.group);
          }
          this.boatsByLandmark.delete(id);
        }
      }
    }
  }

  public syncWildlifeAround(playerPos: THREE.Vector3, worldGen: WorldGenerator): void {
    const cellSize = 48;
    const pcx = Math.floor(playerPos.x / cellSize);
    const pcz = Math.floor(playerPos.z / cellSize);
    const cellRange = Math.ceil(ENTITY_UNLOAD_RADIUS / cellSize);
    const keep = new Set<string>();

    for (let dx = -cellRange; dx <= cellRange; dx++) {
      for (let dz = -cellRange; dz <= cellRange; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const cellCenterX = (cx + 0.5) * cellSize;
        const cellCenterZ = (cz + 0.5) * cellSize;
        const dist = Math.hypot(cellCenterX - playerPos.x, cellCenterZ - playerPos.z);

        const key = `${cx},${cz}`;
        const alreadyLoaded = this.wildlifeByCell.has(key);
        const maxDist = alreadyLoaded ? ENTITY_UNLOAD_RADIUS : ENTITY_LOAD_RADIUS - 8;
        if (dist > maxDist) continue;

        keep.add(key);

        if (!alreadyLoaded) {
          const actors = this.spawnWildlifeInCell(cx, cz, cellSize, worldGen);
          for (const a of actors) {
            a.group.visible = Math.hypot(a.x - playerPos.x, a.z - playerPos.z) <= ENTITY_LOAD_RADIUS;
          }
          this.wildlifeByCell.set(key, actors);
        }
      }
    }

    for (const [key, actors] of this.wildlifeByCell.entries()) {
      if (!keep.has(key)) {
        for (const a of actors) {
          this.group.remove(a.group);
          disposeObject3D(a.group);
        }
        this.wildlifeByCell.delete(key);
      }
    }
  }

  private spawnWildlifeInCell(
    cx: number,
    cz: number,
    cellSize: number,
    worldGen: WorldGenerator
  ): WildlifeActor[] {
    const roll = hash2D(cx * 13 + 7, cz * 19 + 3, worldGen.seed + 555);
    if (roll < 0.2) return [];

    const wx = cx * cellSize + Math.floor(hash2D(cx, cz, worldGen.seed + 11) * (cellSize - 10)) + 5;
    const wz = cz * cellSize + Math.floor(hash2D(cx + 5, cz - 9, worldGen.seed + 22) * (cellSize - 10)) + 5;
    const col = worldGen.sampleColumn(wx, wz);

    const isCoast = col.biome === BiomeId.COASTAL_SHORE;
    if (
      col.biome === BiomeId.OPEN_SEA ||
      col.biome === BiomeId.CAVERN_DEPTHS ||
      col.height <= (isCoast ? SEA_LEVEL : SEA_LEVEL + 1) ||
      col.height > 88 ||
      col.landmarkBlend > 0.35
    ) {
      return [];
    }

    const roster = BIOME_WILDLIFE_ROSTER[col.biome];
    if (!roster) return [];

    const pick = hash2D(cx * 31 + 11, cz * 17 + 29, worldGen.seed + 911);
    const dietRoll = hash2D(cx * 41 + 3, cz * 23 + 19, worldGen.seed + 1307);
    const actors: WildlifeActor[] = [];

    const spawnGroup = (
      kind: WildlifeKind,
      centerX: number,
      centerZ: number,
      salt: number
    ): void => {
      const profile = WILDLIFE_SPECIES[kind];
      const [minCount, maxCount] = profile.herdRange;
      const countRoll = hash2D(cx * 7 + salt, cz * 11 - salt, worldGen.seed + 733);
      const count = minCount + Math.floor(countRoll * (maxCount - minCount + 0.999));

      for (let i = 0; i < count; i++) {
        const angle = (i / Math.max(1, count)) * Math.PI * 2 + pick * Math.PI + salt;
        const spread =
          count === 1
            ? 0
            : Math.max(2.2, profile.radius * 2.6) +
              hash2D(centerX + i * 5 + salt, centerZ + i * 7, worldGen.seed) * 3.6;
        const sx = centerX + Math.cos(angle) * spread;
        const sz = centerZ + Math.sin(angle) * spread;
        const sample = worldGen.sampleColumn(sx, sz);
        const sy = sample.height + 1;
        if (sy <= (isCoast ? SEA_LEVEL : SEA_LEVEL + 1)) continue;
        if (sample.landmarkBlend > 0.42) continue;

        const actor = this.createWildlife(kind, sample.biome, sx, sy, sz);
        this.group.add(actor.group);
        actors.push(actor);
      }
    };

    if (dietRoll < 0.62) {
      // Primary herbivore herd (rotates cleanly through all 2..4 biome herbivores)
      const hIdx = Math.min(roster.herbivores.length - 1, Math.floor(pick * roster.herbivores.length));
      spawnGroup(roster.herbivores[hIdx], wx, wz, 1);

      // On ~46% of herbivore cells, also place a native carnivore across the cell so
      // players naturally observe living predator-prey interactions!
      const pairRoll = hash2D(cx * 53 + 9, cz * 37 + 13, worldGen.seed + 1811);
      if (pairRoll < 0.46 && roster.carnivores.length > 0) {
        const cIdx = Math.min(
          roster.carnivores.length - 1,
          Math.floor(hash2D(cx * 19, cz * 29, worldGen.seed + 1999) * roster.carnivores.length)
        );
        const pAngle = pairRoll * Math.PI * 2 * 3.7;
        const px = wx + Math.cos(pAngle) * (17 + pairRoll * 7);
        const pz = wz + Math.sin(pAngle) * (17 + pairRoll * 7);
        const pCol = worldGen.sampleColumn(px, pz);
        if (
          pCol.biome === col.biome &&
          pCol.height > (isCoast ? SEA_LEVEL : SEA_LEVEL + 1) &&
          pCol.landmarkBlend <= 0.35
        ) {
          spawnGroup(roster.carnivores[cIdx], px, pz, 7);
        }
      }
    } else {
      // Dedicated carnivore territory (rotates cleanly through all 2..3 biome carnivores)
      const cIdx = Math.min(roster.carnivores.length - 1, Math.floor(pick * roster.carnivores.length));
      spawnGroup(roster.carnivores[cIdx], wx, wz, 3);
    }

    return actors;
  }

  private createNpc(
    spec: NpcSpawnBlueprint,
    idx: number,
    seed: number,
    worldGen: WorldGenerator,
    kingdom: KingdomDescriptor,
    landmark: LandmarkDescriptor
  ): NpcActor {
    const x = spec.x;
    const z = spec.z;
    const col = worldGen.sampleColumn(Math.round(x), Math.round(z));
    const y = Math.max(spec.baseY + 1, col.height + 1);
    const role = spec.role;
    const identity = generateNpcIdentity(role, landmark, idx, worldGen.seed, kingdom, col.biome);

    const kPrimary = hexStringToNumber(kingdom.primaryHex);
    const kSecondary = hexStringToNumber(kingdom.secondaryHex);
    const kAccent = hexStringToNumber(kingdom.accentHex);

    // Diverse village wardrobe so every resident looks distinct while kingdom colors subtly echo the realm
    const npcSeed = Math.abs((idx + 1) * 7919 + seed * 37 + Math.round(x * 13 + z * 29));
    const useKingdomHue = npcSeed % 5 === 0;
    let tunicHex = useKingdomHue
      ? npcSeed % 10 === 0
        ? kPrimary
        : kSecondary
      : VILLAGER_TUNICS[npcSeed % VILLAGER_TUNICS.length];
    let pantsHex = VILLAGER_PANTS[(npcSeed >> 2) % VILLAGER_PANTS.length];
    let sleeveHex =
      npcSeed % 3 === 0 ? 0xf2ead7 : tunicHex;

    if (role === 'baker') {
      tunicHex = 0xf5efe2;
      sleeveHex = 0xf5efe2;
      pantsHex = 0x6b523b;
    } else if (role === 'blacksmith') {
      tunicHex = 0x6f432b;
      sleeveHex = 0x6f432b;
      pantsHex = 0x302b28;
    } else if (role === 'mayor') {
      tunicHex = kPrimary;
      sleeveHex = kPrimary;
      pantsHex = 0x2a262c;
    } else if (role === 'innkeeper') {
      tunicHex = kPrimary;
      sleeveHex = 0xf0e4cf;
      pantsHex = 0x45352b;
    } else if (role === 'guard') {
      tunicHex = kPrimary;
      sleeveHex = 0x8e99a6;
      pantsHex = 0x3b414c;
    } else if (role === 'farmer') {
      tunicHex = 0xc99242;
      sleeveHex = 0xc99242;
      pantsHex = 0x3b5878;
    } else if (role === 'carpenter') {
      tunicHex = 0x9c6b43;
      sleeveHex = 0x9c6b43;
      pantsHex = 0x4a3b2c;
    } else if (role === 'fishmonger') {
      tunicHex = 0x264c73;
      sleeveHex = 0x264c73;
      pantsHex = 0x2c3642;
    } else if (role === 'priest') {
      tunicHex = 0x262936;
      sleeveHex = 0x262936;
      pantsHex = 0x1e202b;
    }

    const villagerHatChoices = [kPrimary, VILLAGER_HATS[(idx * 3 + seed) % VILLAGER_HATS.length], kSecondary];
    const hatChoices: Record<NpcRole, number> = {
      baker: 0xfbf8f2,
      blacksmith: 0xa8382c,
      mayor: kPrimary,
      innkeeper: kSecondary,
      guard: 0x9aa5b2,
      farmer: 0xe6c366,
      carpenter: 0x5c4632,
      fishmonger: kPrimary,
      priest: 0x262936,
      merchant: 0x6b3a24,
      explorer: 0x6b4c2d,
      villager: villagerHatChoices[(idx + seed) % villagerHatChoices.length],
    };

    const rig = buildHumanoidRig({
      kind: role,
      tunicHex,
      sleeveHex,
      pantsHex,
      cloakHex: role === 'baker' ? 0xc98a5b : kSecondary,
      hatHex: hatChoices[role],
      kPrimary,
      kSecondary,
      kAccent,
      seed: npcSeed,
      carryLantern: false,
    });
    const grp = rig.group;
    grp.position.set(x, y, z);
    const { leftLeg, rightLeg, leftArm, rightArm, head, lanternGroup, lanternMat } = rig;

    const waypoints: Array<[number, number]> =
      spec.homeWaypoints.length > 0 ? spec.homeWaypoints : [[x, z]];

    // Assign a real home building (cottage/townhouse/workplace) & evening social gathering spot
    const homeInfo = pickNpcHomeAndSocial(role, idx, x, z, landmark);

    // Role-authentic daily schedule hours (24-hour clock)
    const jitter = ((idx * 17 + seed) % 7) * 0.12 - 0.36;
    let wakeHour = 6.4 + jitter;
    let workEndHour = 17.6 + jitter;
    let sleepHour = 21.2 + jitter;

    if (role === 'baker' || role === 'farmer') {
      wakeHour = 5.4 + jitter * 0.5;
      workEndHour = 16.8 + jitter * 0.5;
      sleepHour = 20.6 + jitter * 0.5;
    } else if (role === 'innkeeper') {
      wakeHour = 6.5;
      workEndHour = 22.8;
      sleepHour = 23.4;
    } else if (role === 'priest') {
      wakeHour = 6.0;
      workEndHour = 18.5;
      sleepHour = 21.0;
    } else if (role === 'guard') {
      // Guards alternate day & night watch shifts so towns always feel safe & alive!
      wakeHour = 0;
      workEndHour = 24;
      sleepHour = 25;
    }

    identity.currentActivity = 'working';

    const workProps = attachNpcWorkProps(grp, rightArm);

    // Sculpted floating 3D overhead quest marker (! when offering a quest, ? when awaiting turn-in)
    const markerGeoms = this.getQuestMarkerGeoms();
    const questMarkerGroup = new THREE.Group();
    questMarkerGroup.position.set(0, 2.74, 0);
    questMarkerGroup.visible = false;

    const questMarkerBodyMat = new THREE.MeshStandardMaterial({
      color: 0xffd747,
      emissive: 0xffaa14,
      emissiveIntensity: 0.95,
      metalness: 0.42,
      roughness: 0.22,
    });
    const questMarkerTrimMat = new THREE.MeshStandardMaterial({
      color: 0xffe994,
      emissive: 0xffbe2e,
      emissiveIntensity: 0.9,
      metalness: 0.65,
      roughness: 0.18,
      transparent: true,
      opacity: 0.92,
    });

    const questMarkerExclaimMesh = new THREE.Group();
    const exclaimBarMesh = new THREE.Mesh(markerGeoms.exclaimBar, questMarkerBodyMat);
    const exclaimDotMesh = new THREE.Mesh(markerGeoms.exclaimDot, questMarkerBodyMat);
    const exclaimRingMesh = new THREE.Mesh(markerGeoms.exclaimRing, questMarkerTrimMat);
    questMarkerExclaimMesh.add(exclaimBarMesh, exclaimDotMesh, exclaimRingMesh);
    questMarkerGroup.add(questMarkerExclaimMesh);

    const questMarkerQuestionMesh = new THREE.Group();
    const questionHookMesh = new THREE.Mesh(markerGeoms.questionHook, questMarkerBodyMat);
    const questionDotMesh = new THREE.Mesh(markerGeoms.questionDot, questMarkerBodyMat);
    questMarkerQuestionMesh.add(questionHookMesh, questionDotMesh);
    questMarkerQuestionMesh.visible = false;
    questMarkerGroup.add(questMarkerQuestionMesh);

    const questMarkerHaloMat = new THREE.SpriteMaterial({
      map: this.getQuestGlowTexture(),
      color: 0xffcf40,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    const questMarkerHaloSprite = new THREE.Sprite(questMarkerHaloMat);
    questMarkerHaloSprite.position.set(0, 0.16, 0);
    questMarkerHaloSprite.scale.set(1.22, 1.38, 1);
    questMarkerGroup.add(questMarkerHaloSprite);

    grp.add(questMarkerGroup);

    return {
      id: identity.id,
      identity,
      landmark,
      role,
      group: grp,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      head,
      lanternGroup,
      lanternMat,
      workProps,
      taskKind: 'town_life',
      taskPhase: 'idle',
      taskTimer: 0,
      taskStepIdx: 0,
      isAboardBoat: false,
      chatPartnerId: null,
      chatTimer: 0,
      chatCooldown: 2 + (idx % 4) * 1.5,
      waypoints,
      homeInsidePos: homeInfo.insidePos,
      homeDoorPos: homeInfo.doorPos,
      homeBaseY: homeInfo.baseY,
      socialPos: homeInfo.socialPos,
      wakeHour,
      workEndHour,
      sleepHour,
      activity: role === 'guard' ? 'patrolling' : 'working',
      isIndoors: false,
      targetIdx: waypoints.length > 1 ? 1 : 0,
      x,
      y,
      z,
      yaw: 0,
      pauseTimer: 1.0 + (idx % 4) * 0.65,
      walkPhase: idx * 1.3,
      speed:
        role === 'guard'
          ? 1.75
          : role === 'baker' || role === 'blacksmith'
            ? 1.65
            : 2.1 + (idx % 2) * 0.35,
      greetCooldown: 0,
      questMarkerGroup,
      questMarkerExclaimMesh,
      questMarkerQuestionMesh,
      questMarkerBodyMat,
      questMarkerTrimMat,
      questMarkerHaloSprite,
      questMarkerHaloMat,
      questMarkerState: 'none',
    };
  }

  private assignSettlementTasks(
    actors: NpcActor[],
    boats: FishingBoatActor[],
    plan: SettlementActivityPlan,
    landmark: LandmarkDescriptor,
    kingdom: KingdomDescriptor,
    seed: number,
    playerPos?: THREE.Vector3
  ): void {
    const kPrimary = hexStringToNumber(kingdom.primaryHex);
    const kAccent = hexStringToNumber(kingdom.accentHex);

    let nextBoatRouteIdx = 0;
    let nextPierSpotIdx = 0;
    let nextHarvestPlotIdx = 0;
    let marketCarrierCount = 0;
    const assigned = new Set<string>();

    const bindBoatFisher = (npc: NpcActor, route: BoatFishingRoute, boatIdx: number): void => {
      const boatRig = buildFishingBoatRig(seed + boatIdx * 37, kPrimary, kAccent);
      const boatY = WATER_SURFACE_Y - BOAT_DRAFT;
      boatRig.group.position.set(route.moorX, boatY, route.moorZ);
      boatRig.group.rotation.y = route.moorYaw;
      if (playerPos) {
        boatRig.group.visible =
          Math.hypot(route.moorX - playerPos.x, route.moorZ - playerPos.z) <= ENTITY_LOAD_RADIUS;
      }
      this.group.add(boatRig.group);

      const boatActor: FishingBoatActor = {
        rig: boatRig,
        route,
        ownerNpcId: npc.id,
        x: route.moorX,
        y: boatY,
        z: route.moorZ,
        yaw: route.moorYaw,
        oarPhase: boatIdx * 1.7,
        bobPhase: boatIdx * 2.1,
        catchCount: 0,
        biteTimer: 3.2 + (boatIdx % 3) * 1.1,
        biteFlash: 0,
        currentSpotIdx: boatIdx % route.spots.length,
        isOccupied: false,
      };
      boats.push(boatActor);

      npc.taskKind = 'boat_fisher';
      npc.boat = boatActor;
      // Stagger initial phases so some boats are already rowing/fishing when the player arrives!
      if (boatIdx % 2 === 0 && route.spots.length > 0) {
        const [sx, sz] = route.spots[boatActor.currentSpotIdx];
        const frac = 0.55;
        boatActor.x = route.moorX + (sx - route.moorX) * frac;
        boatActor.z = route.moorZ + (sz - route.moorZ) * frac;
        boatActor.yaw = Math.atan2(sx - route.moorX, sz - route.moorZ);
        boatActor.isOccupied = true;
        boatRig.group.position.set(boatActor.x, boatY, boatActor.z);
        boatRig.group.rotation.y = boatActor.yaw;
        npc.isAboardBoat = true;
        npc.x = boatActor.x;
        npc.y = boatY;
        npc.z = boatActor.z;
        npc.yaw = boatActor.yaw;
        npc.group.position.set(npc.x, npc.y, npc.z);
        npc.group.rotation.y = npc.yaw;
        npc.taskPhase = 'rowing_out';
      } else {
        npc.taskPhase = 'to_dock';
      }
      npc.taskTimer = 0;
      assigned.add(npc.id);
    };

    // 1. Assign Fishing Boat & Pier Fishermen first (fishmongers, then coastal villagers if needed)
    for (const npc of actors) {
      if (npc.role !== 'fishmonger') continue;
      if (nextBoatRouteIdx < plan.boatRoutes.length) {
        bindBoatFisher(npc, plan.boatRoutes[nextBoatRouteIdx], nextBoatRouteIdx);
        nextBoatRouteIdx++;
      } else if (nextPierSpotIdx < plan.pierSpots.length) {
        npc.taskKind = 'pier_fisher';
        npc.pierSpot = plan.pierSpots[nextPierSpotIdx++];
        npc.taskPhase = 'to_pier';
        npc.taskTimer = 0;
        assigned.add(npc.id);
      } else if (plan.marketDeliveryPoints.length >= 2) {
        npc.taskKind = 'market_carrier';
        npc.deliveryRoute = plan.marketDeliveryPoints;
        npc.deliveryCargo = 'fish';
        npc.taskPhase = 'carry_cargo';
        npc.taskStepIdx = 0;
        assigned.add(npc.id);
      }
    }

    // If a maritime/fishing settlement still has an unused boat route, assign a villager to crew it!
    if (
      nextBoatRouteIdx < plan.boatRoutes.length &&
      (landmark.economy === 'maritime_fishing' ||
        landmark.economy === 'maritime_trade' ||
        landmark.piers.length > 0)
    ) {
      for (const npc of actors) {
        if (assigned.has(npc.id) || npc.role !== 'villager') continue;
        bindBoatFisher(npc, plan.boatRoutes[nextBoatRouteIdx], nextBoatRouteIdx);
        nextBoatRouteIdx++;
        if (nextBoatRouteIdx >= plan.boatRoutes.length) break;
      }
    }

    // 2. Assign Wheat Harvesters (every farmer + 1 extra farmhand villager in grain towns)
    if (plan.harvestPlots.length > 0) {
      for (const npc of actors) {
        if (assigned.has(npc.id) || npc.role !== 'farmer') continue;
        const plot = plan.harvestPlots[nextHarvestPlotIdx % plan.harvestPlots.length];
        npc.taskKind = 'wheat_farmer';
        npc.harvestPlot = plot;
        npc.taskStepIdx = (nextHarvestPlotIdx * 2) % plot.points.length;
        npc.taskPhase = 'to_field';
        npc.taskTimer = 0;
        nextHarvestPlotIdx++;
        assigned.add(npc.id);
      }
      if (landmark.economy === 'breadbasket_grain' && nextHarvestPlotIdx < 3) {
        for (const npc of actors) {
          if (assigned.has(npc.id) || npc.role !== 'villager') continue;
          const plot = plan.harvestPlots[nextHarvestPlotIdx % plan.harvestPlots.length];
          npc.taskKind = 'wheat_farmer';
          npc.harvestPlot = plot;
          npc.taskStepIdx = (nextHarvestPlotIdx * 2) % plot.points.length;
          npc.taskPhase = 'to_field';
          npc.taskTimer = 0;
          nextHarvestPlotIdx++;
          assigned.add(npc.id);
          if (nextHarvestPlotIdx >= 3) break;
        }
      }
    }

    // 3. Assign Timber / Carpenters, Blacksmiths, Bakers & Market Carriers
    for (const npc of actors) {
      if (assigned.has(npc.id)) continue;
      if (npc.role === 'carpenter' && plan.woodChopSpots.length > 0 && plan.carpenterDropOff) {
        npc.taskKind = 'woodcutter';
        npc.woodSpots = plan.woodChopSpots;
        npc.woodDropOff = plan.carpenterDropOff;
        npc.taskStepIdx = 0;
        npc.taskPhase = 'to_timber';
        npc.taskTimer = 0;
        assigned.add(npc.id);
      } else if (npc.role === 'blacksmith' && plan.forgeWorkSpot) {
        npc.taskKind = 'blacksmith_forge';
        npc.forgeSpot = plan.forgeWorkSpot;
        npc.forgeFaceYaw = plan.forgeFaceYaw;
        npc.deliveryRoute = plan.marketDeliveryPoints;
        npc.taskPhase = 'to_forge';
        npc.taskTimer = 0;
        assigned.add(npc.id);
      } else if (npc.role === 'baker' && plan.bakeryDeliveryPoints.length >= 2) {
        npc.taskKind = 'bakery_carrier';
        npc.deliveryRoute = plan.bakeryDeliveryPoints;
        npc.deliveryCargo = 'bread';
        npc.taskStepIdx = 0;
        npc.taskPhase = 'carry_cargo';
        npc.taskTimer = 0;
        assigned.add(npc.id);
      } else if (
        (npc.role === 'villager' || npc.role === 'merchant') &&
        landmark.economy === 'timber_craft' &&
        plan.woodChopSpots.length > 0 &&
        plan.carpenterDropOff &&
        marketCarrierCount === 0
      ) {
        npc.taskKind = 'woodcutter';
        npc.woodSpots = plan.woodChopSpots;
        npc.woodDropOff = plan.carpenterDropOff;
        npc.taskStepIdx = 1 % plan.woodChopSpots.length;
        npc.taskPhase = 'to_timber';
        npc.taskTimer = 0;
        marketCarrierCount++;
        assigned.add(npc.id);
      } else if (
        (npc.role === 'villager' || npc.role === 'merchant') &&
        plan.marketDeliveryPoints.length >= 2 &&
        marketCarrierCount < 2
      ) {
        npc.taskKind = 'market_carrier';
        npc.deliveryRoute = plan.marketDeliveryPoints;
        npc.deliveryCargo =
          landmark.economy === 'maritime_fishing' || landmark.economy === 'maritime_trade'
            ? 'fish'
            : 'goods';
        npc.taskStepIdx = marketCarrierCount % plan.marketDeliveryPoints.length;
        npc.taskPhase = 'carry_cargo';
        npc.taskTimer = 0;
        marketCarrierCount++;
        assigned.add(npc.id);
      }
    }
  }

  private getSleepZzzTexture(): THREE.CanvasTexture | null {
    if (!this.sleepZzzTexture && typeof document !== 'undefined') {
      this.sleepZzzTexture = createSleepZzzTexture();
    }
    return this.sleepZzzTexture;
  }

  private createWildlife(
    kind: WildlifeKind,
    biome: BiomeId,
    x: number,
    y: number,
    z: number
  ): WildlifeActor {
    const seed = Math.abs(Math.floor(x * 17 + z * 31)) + kind.length * 19;
    const profile = WILDLIFE_SPECIES[kind];

    let rig: { group: THREE.Group; legs: THREE.Group[]; tail?: THREE.Group };
    switch (kind) {
      case 'sheep':
        rig = buildSheepRig(seed);
        break;
      case 'cow':
        rig = buildCowRig(seed);
        break;
      case 'fox':
        rig = buildFoxRig(seed, 'russet');
        break;
      case 'arctic_fox':
        rig = buildFoxRig(seed, 'arctic');
        break;
      case 'deer':
        rig = buildDeerRig(seed, 'woodland');
        break;
      case 'sakura_deer':
        rig = buildDeerRig(seed, 'sakura');
        break;
      case 'rabbit': {
        const variant =
          biome === BiomeId.ALPINE_PEAKS ||
          biome === BiomeId.PINE_TAIGA ||
          biome === BiomeId.FROZEN_TUNDRA
            ? 'snow'
            : biome === BiomeId.BLOSSOM_GROVE
              ? 'blossom'
              : 'meadow';
        rig = buildRabbitRig(seed, variant);
        break;
      }
      case 'boar':
        rig = buildBoarRig(seed);
        break;
      case 'goat':
        rig = buildMountainGoatRig(seed);
        break;
      case 'crab':
        rig = buildCrabRig(seed);
        break;
      case 'tortoise':
        rig = buildTortoiseRig(seed);
        break;
      case 'gazelle':
        rig = buildGazelleRig(seed);
        break;
      case 'wolf':
        rig = buildWolfRig(seed);
        break;
      case 'camel':
        rig = buildCamelRig(seed);
        break;
      case 'fennec_fox':
        rig = buildFennecFoxRig(seed);
        break;
      case 'tiger':
        rig = buildTigerRig(seed);
        break;
      case 'parrot':
        rig = buildParrotRig(seed);
        break;
      case 'monkey':
        rig = buildMonkeyRig(seed);
        break;
      case 'reindeer':
        rig = buildReindeerRig(seed);
        break;
      case 'polar_bear':
        rig = buildPolarBearRig(seed);
        break;
      case 'brown_bear':
        rig = buildBrownBearRig(seed);
        break;
      case 'zebra':
        rig = buildZebraRig(seed);
        break;
      case 'yak':
        rig = buildYakRig(seed);
        break;
      case 'panda':
        rig = buildPandaRig(seed);
        break;
      case 'lion':
        rig = buildLionRig(seed);
        break;
      case 'hyena':
        rig = buildHyenaRig(seed);
        break;
      case 'jackal':
        rig = buildJackalRig(seed);
        break;
      case 'lynx':
        rig = buildLynxRig(seed);
        break;
      case 'jaguar':
        rig = buildJaguarRig(seed);
        break;
      case 'snow_leopard':
        rig = buildSnowLeopardRig(seed);
        break;
      case 'crocodile':
        rig = buildCrocodileRig(seed);
        break;
    }

    // Calibrated species scale with subtle ±7% organic individual variation
    const individualVar = 0.93 + hash2D(x * 3, z * 5, seed + 41) * 0.14;
    const finalScale = profile.scale * individualVar;
    const scaledRadius = profile.radius * individualVar;
    const scaledBodyH = profile.bodyHeight * individualVar;
    const scaledSleepDrop = profile.sleepDrop * individualVar;

    const outerGroup = new THREE.Group();
    outerGroup.position.set(x, y, z);

    const rigGroup = rig.group;
    rigGroup.scale.setScalar(finalScale);
    outerGroup.add(rigGroup);

    // Stylized voxel food prop (grass tuft / berries / meat chunk) shown while eating
    const foodProp = buildFoodPropMesh(profile.foodType, seed + 17);
    foodProp.visible = false;
    foodProp.position.set(0, 0.02, scaledRadius * 0.92);
    outerGroup.add(foodProp);

    // Floating nighttime "Zzz" sprites (pooled 3 sprites per animal, hidden during day)
    const zzzGroup = new THREE.Group();
    zzzGroup.visible = false;
    zzzGroup.position.set(0, Math.max(0.45, scaledBodyH - scaledSleepDrop + 0.18), scaledRadius * 0.35);
    const zzzSprites: THREE.Sprite[] = [];
    const zzzTex = this.getSleepZzzTexture();
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({
        map: zzzTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.setScalar(0.3);
      zzzGroup.add(sprite);
      zzzSprites.push(sprite);
    }
    outerGroup.add(zzzGroup);

    const sleepStagger = hash2D(x * 7, z * 11, seed + 97);
    const sleepHour = 19.8 + sleepStagger * 1.5; // 19:48 – 21:18
    const wakeHour = 5.2 + sleepStagger * 1.3;   // 05:12 – 06:30

    return {
      id: this.nextWildlifeId++,
      kind,
      diet: profile.diet,
      foodType: profile.foodType,
      group: outerGroup,
      rigGroup,
      legs: rig.legs,
      tail: rig.tail,
      foodProp,
      zzzGroup,
      zzzSprites,
      homeX: x,
      homeZ: z,
      x,
      y,
      z,
      targetX: x,
      targetZ: z,
      yaw: Math.random() * Math.PI * 2,
      state: 'roaming',
      stateTimer: 0.6 + Math.random() * 2.5,
      socialCooldown: 4 + Math.random() * 6,
      hunger: 0.18 + Math.random() * 0.45,
      partnerId: null,
      sleepHour,
      wakeHour,
      scale: finalScale,
      bodyHeight: scaledBodyH,
      sleepDrop: scaledSleepDrop,
      walkPhase: Math.random() * Math.PI * 2,
      speed: profile.baseSpeed,
      sprintMult: profile.sprintMult,
      radius: scaledRadius,
      strength: profile.strength,
      skittish: profile.skittish,
      seed,
    };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    sampleHeight: (x: number, z: number) => number,
    timeOfDay: number,
    nightFactor: number,
    onVillagerGreet?: (personality?: NpcIdentity['personality'], voiceSeed?: number) => void
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.updateTickCount++;
    const hour = ((timeOfDay % 1) + 1) % 1 * 24;
    const showLanterns = nightFactor > 0.24;

    // 1. Update peaceful landmark NPCs with real homes, 24-hour schedules & living settlement jobs!
    const nowMs = performance.now();
    for (const [landmarkId, actors] of this.npcsByLandmark.entries()) {
      const boats = this.boatsByLandmark.get(landmarkId);

      for (let idx = 0; idx < actors.length; idx++) {
        const v = actors[idx];
        if (v.greetCooldown > 0) v.greetCooldown = Math.max(0, v.greetCooldown - safeDt);
        if (v.chatCooldown > 0) v.chatCooldown = Math.max(0, v.chatCooldown - safeDt);

        // Determine scheduled activity for current hour
        let desiredActivity: NpcActivity;
        if (v.role === 'guard') {
          desiredActivity = 'patrolling';
        } else if (hour < v.wakeHour || hour >= v.sleepHour) {
          desiredActivity = 'sleeping';
        } else if (hour < v.wakeHour + 0.75) {
          desiredActivity = 'waking';
        } else if (hour < v.workEndHour) {
          desiredActivity = 'working';
        } else {
          desiredActivity = 'socializing';
        }

        v.activity = desiredActivity;
        v.identity.currentActivity = desiredActivity;

        // Warm handheld lantern when outside at dusk/night (and not rowing/carrying)
        v.lanternGroup.visible = showLanterns && !v.isIndoors && !v.isAboardBoat;
        v.lanternMat.emissiveIntensity = 0.4 + nightFactor * 2.15;

        const distToPlayer = Math.hypot(playerPos.x - v.x, playerPos.z - v.z);
        const isTalking = this.talkingNpcId === v.id;

        // Animate sculpted 3D floating overhead quest marker (! or ?) with gentle vertical bobbing & golden glow pulse
        if (v.questMarkerState !== 'none') {
          const showMarker = distToPlayer <= 92 && (!v.isIndoors || distToPlayer <= 14);
          v.questMarkerGroup.visible = showMarker;
          if (showMarker) {
            const tSec = nowMs * 0.001;
            const phaseOffset = v.walkPhase * 1.37;
            const isAvailable = v.questMarkerState === 'available';
            const isTurnIn = v.questMarkerState === 'turn_in';

            // Smooth, airy vertical bobbing wave above the villager's head
            const bobFreq = v.questMarkerState === 'in_progress' ? 2.1 : 2.85;
            const bobAmp = v.questMarkerState === 'in_progress' ? 0.045 : 0.105;
            const bobPhase = tSec * bobFreq + phaseOffset;
            v.questMarkerGroup.position.y =
              2.72 + Math.sin(bobPhase) * bobAmp + Math.sin(bobPhase * 2.0) * (bobAmp * 0.14);

            // Gentle turntable spin so beveled 3D gold surfaces gleam from every viewing angle
            const spinSpeed = v.questMarkerState === 'in_progress' ? 0.75 : 1.35;
            const spinAngle = tSec * spinSpeed + phaseOffset;
            v.questMarkerExclaimMesh.rotation.y = spinAngle;
            v.questMarkerQuestionMesh.rotation.y = spinAngle;

            // Synchronized glowing golden pulse (emissive brightness + warm gold shift + halo bloom + subtle breath scale)
            const pulse01 = 0.5 + 0.5 * Math.sin(tSec * 3.4 + phaseOffset * 1.15);
            const pulseEase = pulse01 * pulse01 * (3 - 2 * pulse01);
            const nightBoost = 1.0 + nightFactor * 0.42;

            if (isAvailable) {
              v.questMarkerBodyMat.emissiveIntensity = (0.58 + pulseEase * 1.25) * nightBoost;
              v.questMarkerBodyMat.emissive.setRGB(
                1.0,
                0.60 + pulseEase * 0.28,
                0.08 + pulseEase * 0.26
              );
              v.questMarkerTrimMat.emissiveIntensity = (0.65 + pulseEase * 1.45) * nightBoost;
              v.questMarkerHaloMat.opacity = (0.34 + pulseEase * 0.44) * (1.0 + nightFactor * 0.25);
              const haloScale = 1.08 + pulseEase * 0.34;
              v.questMarkerHaloSprite.scale.set(haloScale * 0.96, haloScale * 1.14, 1);
            } else if (isTurnIn) {
              v.questMarkerBodyMat.emissiveIntensity = (0.62 + pulseEase * 1.15) * nightBoost;
              v.questMarkerTrimMat.emissiveIntensity = (0.60 + pulseEase * 1.25) * nightBoost;
              v.questMarkerHaloMat.opacity = (0.34 + pulseEase * 0.42) * (1.0 + nightFactor * 0.25);
              const haloScale = 1.08 + pulseEase * 0.32;
              v.questMarkerHaloSprite.scale.set(haloScale, haloScale * 1.12, 1);
            } else {
              v.questMarkerBodyMat.emissiveIntensity = 0.22 + pulseEase * 0.14;
            }

            const baseScale =
              v.questMarkerState === 'in_progress'
                ? 0.86
                : isTurnIn
                  ? 1.08
                  : 1.04;
            const scalePulse =
              v.questMarkerState === 'in_progress' ? 1.0 : 0.97 + pulseEase * 0.10;
            // Gently enlarge from afar so quest-giving villagers stand out across town squares
            const distScale = 1 + THREE.MathUtils.clamp((distToPlayer - 14) / 68, 0, 0.55);
            const s = baseScale * scalePulse * distScale;
            v.questMarkerGroup.scale.set(s, s, s);
          }
        }

        // Hard 200m character culling: skip animation & rendering for distant NPCs
        if (!isTalking && distToPlayer > ENTITY_LOAD_RADIUS) {
          v.group.visible = false;
          if (v.boat && v.isAboardBoat) {
            v.boat.rig.group.visible = false;
          }
          continue;
        }

        // Distance-based LOD: throttle distant on-land NPCs (>68m) to 20Hz while preserving smooth walking speed
        const isDistantLod = !isTalking && !v.isAboardBoat && distToPlayer > 68;
        if (isDistantLod && ((idx + this.updateTickCount) % 3) !== 0) {
          continue;
        }
        const npcDt = isDistantLod ? Math.min(0.15, safeDt * 3) : safeDt;

        // If a boat fisherman is out on the water when evening/night begins, row back to the pier cleanly first!
        if (v.isAboardBoat && v.boat && desiredActivity !== 'working' && desiredActivity !== 'waking') {
          v.group.visible = true;
          v.boat.rig.group.visible = true;
          this.updateBoatFisher(v, npcDt, nowMs, sampleHeight, showLanterns, nightFactor, actors, true);
          continue;
        }

        // If asleep inside their home at night, rest calmly indoors (hidden if far, resting gently inside if player peeks in)
        if (desiredActivity === 'sleeping') {
          this.hideWorkProps(v);
          v.chatPartnerId = null;
          v.chatTimer = 0;
          const distHomeIn = Math.hypot(v.homeInsidePos[0] - v.x, v.homeInsidePos[1] - v.z);
          if (v.isIndoors || distHomeIn < 1.15) {
            v.isIndoors = true;
            v.x = v.homeInsidePos[0];
            v.z = v.homeInsidePos[1];
            v.y = v.homeBaseY + 1;
            v.group.position.set(v.x, v.y, v.z);
            v.lanternGroup.visible = false;
            v.group.visible = distToPlayer < 14;
            if (isTalking) {
              const lookYaw = Math.atan2(playerPos.x - v.x, playerPos.z - v.z);
              v.yaw = dampAngle(v.yaw, lookYaw, 7, npcDt);
              v.group.rotation.y = v.yaw;
            }
            v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, npcDt);
            v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, npcDt);
            v.leftArm.rotation.x = THREE.MathUtils.damp(v.leftArm.rotation.x, 0, 8, npcDt);
            v.rightArm.rotation.x = THREE.MathUtils.damp(v.rightArm.rotation.x, 0, 8, npcDt);
            v.head.rotation.x = THREE.MathUtils.damp(v.head.rotation.x, 0, 8, npcDt);
            continue;
          }
          // Walk home: first to doorstep, then step cleanly inside!
          v.group.visible = true;
          const distDoor = Math.hypot(v.homeDoorPos[0] - v.x, v.homeDoorPos[1] - v.z);
          const homeTarget: [number, number] =
            distDoor > 1.35 && distHomeIn > 3.2 ? v.homeDoorPos : v.homeInsidePos;
          v.activity = 'commuting';
          v.identity.currentActivity = 'commuting';
          if (!isTalking) {
            this.stepNpcToward(v, homeTarget[0], homeTarget[1], npcDt, sampleHeight, showLanterns, actors);
            continue;
          }
        } else if (v.isIndoors) {
          // Morning wake-up: step out from inside home to the front doorway!
          this.hideWorkProps(v);
          v.group.visible = true;
          const distDoor = Math.hypot(v.homeDoorPos[0] - v.x, v.homeDoorPos[1] - v.z);
          if (distDoor < 1.1) {
            v.isIndoors = false;
          } else {
            this.stepNpcToward(v, v.homeDoorPos[0], v.homeDoorPos[1], npcDt, sampleHeight, showLanterns, actors);
            continue;
          }
        } else {
          v.group.visible = true;
        }

        // Pause & wave attentively when player approaches or chats (on land)
        if (!v.isAboardBoat && (isTalking || distToPlayer < 5.6)) {
          if (!isTalking && v.greetCooldown <= 0) {
            v.greetCooldown = 14;
            onVillagerGreet?.(v.identity.personality, v.identity.voiceSeed);
          }
          v.workProps.forgeSparkGroup.visible = false;
          v.chatPartnerId = null;
          v.chatTimer = 0;
          const lookYaw = Math.atan2(playerPos.x - v.x, playerPos.z - v.z);
          v.yaw = dampAngle(v.yaw, lookYaw, isTalking ? 8.5 : 4.5, safeDt);
          v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, safeDt);
          v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, safeDt);
          const carryingTwoHands =
            v.workProps.wheatSheafGroup.visible ||
            v.workProps.planksGroup.visible ||
            v.workProps.cargoGroup.visible;
          v.leftArm.rotation.x = THREE.MathUtils.damp(
            v.leftArm.rotation.x,
            carryingTwoHands
              ? -0.85
              : showLanterns
                ? -0.72
                : v.role === 'guard'
                  ? -0.32 + Math.sin(nowMs * 0.005) * 0.14
                  : isTalking
                    ? -0.18 + Math.sin(nowMs * 0.004) * 0.08
                    : 0,
            6,
            safeDt
          );
          v.rightArm.rotation.x = THREE.MathUtils.damp(
            v.rightArm.rotation.x,
            carryingTwoHands
              ? -0.85
              : v.role === 'guard'
                ? -0.06
                : -0.38 + Math.sin(nowMs * 0.005) * 0.16,
            6,
            safeDt
          );
          v.head.rotation.x = THREE.MathUtils.damp(v.head.rotation.x, Math.sin(nowMs * 0.004) * 0.06, 6, safeDt);
          v.group.rotation.y = v.yaw;
          continue;
        }

        // Evening socializing at the village Inn or Town Plaza!
        if (desiredActivity === 'socializing') {
          this.hideWorkProps(v);
          const distSoc = Math.hypot(v.socialPos[0] - v.x, v.socialPos[1] - v.z);
          if (distSoc > 1.8) {
            this.stepNpcToward(v, v.socialPos[0], v.socialPos[1], npcDt, sampleHeight, showLanterns, actors);
          } else {
            // Turn toward nearest socializing neighbor for natural evening chatter
            let lookX = v.landmark.centerX;
            let lookZ = v.landmark.centerZ;
            let closestPeerSq = 4.2 * 4.2;
            for (const peer of actors) {
              if (peer === v || peer.isIndoors || peer.isAboardBoat) continue;
              const pdSq = (peer.x - v.x) ** 2 + (peer.z - v.z) ** 2;
              if (pdSq < closestPeerSq) {
                closestPeerSq = pdSq;
                lookX = peer.x;
                lookZ = peer.z;
              }
            }
            const centerYaw = Math.atan2(lookX - v.x, lookZ - v.z);
            v.yaw = dampAngle(v.yaw, centerYaw, 3.5, npcDt);
            v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, npcDt);
            v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, npcDt);
            v.leftArm.rotation.x = THREE.MathUtils.damp(
              v.leftArm.rotation.x,
              showLanterns ? -0.72 : -0.1 + Math.sin(nowMs * 0.0032 + v.walkPhase) * 0.1,
              7,
              npcDt
            );
            v.rightArm.rotation.x = THREE.MathUtils.damp(
              v.rightArm.rotation.x,
              -0.2 + Math.sin(nowMs * 0.0042 + v.walkPhase) * 0.18,
              6,
              npcDt
            );
            v.head.rotation.x = THREE.MathUtils.damp(
              v.head.rotation.x,
              Math.sin(nowMs * 0.0035 + v.walkPhase) * 0.08,
              6,
              npcDt
            );
            v.group.rotation.y = v.yaw;
          }
          continue;
        }

        // Daytime living settlement routines (boats, wheat fields, woodcutting, forging, deliveries, village chatter)!
        if (v.taskKind !== 'town_life') {
          this.updateLivingTask(v, npcDt, nowMs, sampleHeight, showLanterns, nightFactor, actors);
          continue;
        }

        // General town life: stroll & hold lively face-to-face conversations with nearby villagers!
        this.hideWorkProps(v);
        if (v.chatTimer > 0 && v.chatPartnerId) {
          const partner = actors.find(
            (p) => p.id === v.chatPartnerId && !p.isIndoors && !p.isAboardBoat && p.group.visible
          );
          if (!partner || Math.hypot(partner.x - v.x, partner.z - v.z) > 4.2) {
            v.chatPartnerId = null;
            v.chatTimer = 0;
          } else {
            v.chatTimer -= npcDt;
            const faceYaw = Math.atan2(partner.x - v.x, partner.z - v.z);
            v.yaw = dampAngle(v.yaw, faceYaw, 6, npcDt);
            v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, npcDt);
            v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, npcDt);
            v.leftArm.rotation.x = THREE.MathUtils.damp(
              v.leftArm.rotation.x,
              showLanterns ? -0.72 : -0.14 + Math.sin(nowMs * 0.0046 + v.walkPhase) * 0.14,
              7,
              npcDt
            );
            v.rightArm.rotation.x = THREE.MathUtils.damp(
              v.rightArm.rotation.x,
              -0.24 + Math.cos(nowMs * 0.0052 + v.walkPhase) * 0.2,
              7,
              npcDt
            );
            v.head.rotation.x = THREE.MathUtils.damp(
              v.head.rotation.x,
              Math.sin(nowMs * 0.004 + v.walkPhase) * 0.1,
              7,
              npcDt
            );
            v.group.rotation.y = v.yaw;
            if (v.chatTimer <= 0) {
              v.chatPartnerId = null;
              v.chatCooldown = 14 + Math.random() * 10;
            }
            continue;
          }
        }

        if (v.pauseTimer > 0) {
          v.pauseTimer -= npcDt;
          v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, npcDt);
          v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, npcDt);
          v.leftArm.rotation.x = THREE.MathUtils.damp(
            v.leftArm.rotation.x,
            showLanterns ? -0.72 : 0,
            8,
            npcDt
          );
          const idleRightArm =
            v.role === 'guard'
              ? -0.08
              : v.role === 'priest' || v.role === 'mayor' || v.role === 'innkeeper'
                ? -0.18 + Math.sin(nowMs * 0.004 + v.walkPhase) * 0.12
                : 0;
          v.rightArm.rotation.x = THREE.MathUtils.damp(v.rightArm.rotation.x, idleRightArm, 8, npcDt);
          v.head.rotation.x = THREE.MathUtils.damp(v.head.rotation.x, 0, 8, npcDt);

          // Initiate spontaneous face-to-face village conversation with a nearby free peer!
          if (v.role !== 'guard' && v.chatCooldown <= 0) {
            for (const peer of actors) {
              if (
                peer === v ||
                peer.role === 'guard' ||
                peer.taskKind !== 'town_life' ||
                peer.isIndoors ||
                peer.isAboardBoat ||
                peer.chatPartnerId !== null ||
                peer.chatCooldown > 0
              ) {
                continue;
              }
              const pd = Math.hypot(peer.x - v.x, peer.z - v.z);
              if (pd > 1.1 && pd < 3.4) {
                const dur = 4.2 + Math.random() * 2.8;
                v.chatPartnerId = peer.id;
                v.chatTimer = dur;
                peer.chatPartnerId = v.id;
                peer.chatTimer = dur;
                break;
              }
            }
          }
          continue;
        }

        if (v.waypoints.length <= 1) {
          v.pauseTimer = 3.0;
          continue;
        }

        const wp = v.waypoints[v.targetIdx];
        const d = Math.hypot(wp[0] - v.x, wp[1] - v.z);
        if (d < 0.9) {
          v.targetIdx = (v.targetIdx + 1) % v.waypoints.length;
          v.pauseTimer = 2.0 + Math.random() * 3.5;
          continue;
        }

        this.stepNpcToward(v, wp[0], wp[1], npcDt, sampleHeight, showLanterns, actors);
      }

      // Gently animate moored/unoccupied fishing boats (wave bobbing + evening bow lantern)
      if (boats) {
        for (const boat of boats) {
          if (!boat.isOccupied) {
            this.updateMooredBoat(boat, safeDt, nowMs, nightFactor, playerPos);
          }
        }
      }

      // Hard pairwise collision separation pass so villagers never clip or stack into each other!
      this.resolveNpcCollisions(actors, playerPos, sampleHeight);
    }

    // 2. Update biome-specific wildlife: daytime foraging, predator-prey ecology, herd bonding & nighttime Zzz sleep!
    const maxEntityDistSq = ENTITY_LOAD_RADIUS * ENTITY_LOAD_RADIUS;
    const activeWildlife = this.activeWildlifeScratch;
    activeWildlife.length = 0;

    for (const actors of this.wildlifeByCell.values()) {
      for (const w of actors) {
        if (w.state === 'respawning') {
          w.stateTimer -= safeDt;
          w.group.visible = false;
          if (w.stateTimer <= 0) {
            w.x = w.homeX;
            w.z = w.homeZ;
            w.y = sampleHeight(w.x, w.z) + 1;
            w.targetX = w.homeX;
            w.targetZ = w.homeZ;
            w.state = 'roaming';
            w.stateTimer = 1.0;
            w.hunger = 0.2;
            w.partnerId = null;
            w.foodProp.visible = false;
            w.zzzGroup.visible = false;
            w.group.position.set(w.x, w.y, w.z);
          }
          continue;
        }
        const pdx = playerPos.x - w.x;
        const pdz = playerPos.z - w.z;
        if (pdx * pdx + pdz * pdz > maxEntityDistSq) {
          w.group.visible = false;
          continue;
        }
        w.group.visible = true;
        activeWildlife.push(w);
      }
    }

    for (let idx = 0; idx < activeWildlife.length; idx++) {
      const w = activeWildlife[idx];
      if (w.state === 'respawning') continue;

      if (w.socialCooldown > 0) w.socialCooldown = Math.max(0, w.socialCooldown - safeDt);

      const shouldSleep = hour >= w.sleepHour || hour < w.wakeHour;

      // --- A. NIGHTTIME SLEEPING WITH FLOATING ZZZ PARTICLES ---
      if (shouldSleep) {
        w.state = 'sleeping';
        w.partnerId = null;
        w.foodProp.visible = false;

        // Smoothly curl down onto ground & tuck legs
        const breath = Math.sin(nowMs * 0.0022 + w.seed) * 0.025;
        w.rigGroup.position.y = THREE.MathUtils.damp(w.rigGroup.position.y, -w.sleepDrop, 4.5, safeDt);
        w.rigGroup.rotation.x = THREE.MathUtils.damp(w.rigGroup.rotation.x, 0, 5, safeDt);
        w.rigGroup.rotation.z = THREE.MathUtils.damp(
          w.rigGroup.rotation.z,
          w.kind === 'tortoise' || w.kind === 'crab' || w.kind === 'crocodile' ? 0.04 : 0.22,
          4.5,
          safeDt
        );
        w.rigGroup.scale.set(w.scale * (1 + breath * 0.5), w.scale * (1 + breath), w.scale);

        for (let l = 0; l < w.legs.length; l++) {
          if (w.kind === 'parrot') {
            w.legs[l].rotation.z = THREE.MathUtils.damp(w.legs[l].rotation.z, 0, 6, safeDt);
          } else if (w.kind === 'crab') {
            w.legs[l].rotation.z = THREE.MathUtils.damp(w.legs[l].rotation.z, 0, 6, safeDt);
          } else {
            const tuck = l < 2 ? -0.95 : 0.95;
            w.legs[l].rotation.x = THREE.MathUtils.damp(w.legs[l].rotation.x, tuck, 5, safeDt);
          }
        }
        if (w.tail) {
          w.tail.rotation.y = THREE.MathUtils.damp(w.tail.rotation.y, 0.35, 4, safeDt);
        }

        const groundH = sampleHeight(w.x, w.z);
        w.y = THREE.MathUtils.damp(w.y, groundH + 1, 6, safeDt);
        w.group.position.set(w.x, w.y, w.z);

        // Animate 3 staggered floating "Z" particles above the sleeping creature!
        w.zzzGroup.visible = true;
        const zBaseScale = Math.max(0.65, Math.min(1.25, w.bodyHeight * 0.52));
        for (let z = 0; z < w.zzzSprites.length; z++) {
          const sp = w.zzzSprites[z];
          const phase = ((nowMs * 0.00042 + z * 0.333 + (w.seed % 100) * 0.01) % 1 + 1) % 1;
          sp.position.set(
            Math.sin(phase * Math.PI * 2 + z * 1.4) * 0.16,
            phase * 1.15,
            Math.cos(phase * Math.PI * 1.5 + z) * 0.08
          );
          const s = (0.22 + phase * 0.24) * zBaseScale;
          sp.scale.set(s, s, 1);
          const alpha =
            phase < 0.18 ? phase / 0.18 : phase > 0.72 ? (1 - phase) / 0.28 : 1.0;
          sp.material.opacity = Math.max(0, Math.min(0.95, alpha * 0.92));
        }
        continue;
      }

      // --- B. WAKING UP FROM SLEEP AT DAWN ---
      if (w.state === 'sleeping') {
        w.state = 'roaming';
        w.stateTimer = 0.8 + Math.random() * 1.6;
        w.hunger = Math.max(w.hunger, 0.56); // Hungry right after waking up!
      }
      if (w.zzzGroup.visible) {
        w.zzzGroup.visible = false;
      }
      w.rigGroup.rotation.z = THREE.MathUtils.damp(w.rigGroup.rotation.z, 0, 6, safeDt);
      w.rigGroup.scale.setScalar(THREE.MathUtils.damp(w.rigGroup.scale.x, w.scale, 6, safeDt));

      // Gradual daytime hunger buildup
      w.hunger = Math.min(1, w.hunger + safeDt * 0.022);

      // --- C. ECOLOGICAL PERCEPTION & INTERACTIONS ---
      let moveSpeed = w.speed;
      let isMoving = true;
      let crouchDrop = 0;
      let headDip = 0;

      if (w.diet === 'herbivore') {
        // 1. Scan for nearby threatening carnivores
        let threat: WildlifeActor | null = null;
        let threatDistSq = 16 * 16;
        for (let j = 0; j < activeWildlife.length; j++) {
          const other = activeWildlife[j];
          if (other === w || other.state === 'sleeping' || other.state === 'respawning') continue;
          if (!canPredatorHuntPrey(other.kind, w.kind)) continue;
          const dSq = (other.x - w.x) ** 2 + (other.z - w.z) ** 2;
          if (dSq < threatDistSq) {
            threatDistSq = dSq;
            threat = other;
          }
        }

        if (threat) {
          w.state = 'fleeing';
          w.partnerId = threat.id;
          w.stateTimer = 2.6;
          w.foodProp.visible = false;
          const fdx = w.x - threat.x;
          const fdz = w.z - threat.z;
          const fLen = Math.hypot(fdx, fdz) || 1;
          w.targetX = w.x + (fdx / fLen) * 16;
          w.targetZ = w.z + (fdz / fLen) * 16;

          // Alert same-species herd mates within 11m so the whole herd bolts together!
          for (let j = 0; j < activeWildlife.length; j++) {
            const mate = activeWildlife[j];
            if (mate === w || mate.kind !== w.kind || mate.state === 'fleeing' || mate.state === 'sleeping') {
              continue;
            }
            if ((mate.x - w.x) ** 2 + (mate.z - w.z) ** 2 < 11 * 11) {
              mate.state = 'fleeing';
              mate.partnerId = threat.id;
              mate.stateTimer = 2.4;
              mate.foodProp.visible = false;
              mate.targetX = mate.x + (fdx / fLen) * 15;
              mate.targetZ = mate.z + (fdz / fLen) * 15;
            }
          }
        } else if (w.state === 'fleeing') {
          w.stateTimer -= safeDt;
          if (w.stateTimer <= 0) {
            w.state = 'roaming';
            w.partnerId = null;
            w.stateTimer = 1.5;
          }
        }

        // Skittish small prey gently hop aside if player sprints right up to them
        if (w.skittish && w.state !== 'fleeing') {
          const pDistSq = (playerPos.x - w.x) ** 2 + (playerPos.z - w.z) ** 2;
          if (pDistSq < 3.6 * 3.6) {
            const pDist = Math.sqrt(pDistSq) || 1;
            w.state = 'fleeing';
            w.stateTimer = 1.4;
            w.foodProp.visible = false;
            w.targetX = w.x + ((w.x - playerPos.x) / pDist) * 8;
            w.targetZ = w.z + ((w.z - playerPos.z) / pDist) * 8;
          }
        }

        if (w.state === 'fleeing') {
          moveSpeed = w.speed * w.sprintMult;
        } else if (w.state === 'eating') {
          isMoving = false;
          w.stateTimer -= safeDt;
          w.foodProp.visible = true;
          const progress = Math.max(0.25, Math.min(1, w.stateTimer / 5.0));
          w.foodProp.scale.setScalar(0.65 + progress * 0.45);
          headDip = 0.26 + Math.sin(nowMs * 0.011 + w.seed) * 0.09;
          if (w.stateTimer <= 0) {
            w.hunger = 0.05;
            w.foodProp.visible = false;
            w.state = 'roaming';
            w.stateTimer = 1.2 + Math.random() * 2.2;
          }
        } else if (w.state === 'socializing') {
          isMoving = false;
          w.stateTimer -= safeDt;
          w.foodProp.visible = false;
          const friend = activeWildlife.find((o) => o.id === w.partnerId);
          if (friend) {
            const ang = Math.atan2(friend.x - w.x, friend.z - w.z);
            w.yaw = dampAngle(w.yaw, ang, 6, safeDt);
          }
          headDip = Math.sin(nowMs * 0.008 + w.seed) * 0.08;
          if (w.stateTimer <= 0) {
            w.state = 'roaming';
            w.partnerId = null;
            w.socialCooldown = 14 + Math.random() * 12;
            w.stateTimer = 0.8 + Math.random() * 1.5;
          }
        } else if (w.state === 'foraging') {
          const distToFood = Math.hypot(w.targetX - w.x, w.targetZ - w.z);
          if (distToFood < 1.1) {
            w.state = 'eating';
            w.stateTimer = 4.2 + Math.random() * 2.6;
            isMoving = false;
          }
        } else {
          // Roaming herbivore: seek grass/fruit when hungry, or bond with same-species herd
          if (w.hunger > 0.54) {
            const ang = Math.random() * Math.PI * 2;
            const fDist = 3.5 + Math.random() * 7.5;
            const fx = w.homeX + Math.cos(ang) * fDist;
            const fz = w.homeZ + Math.sin(ang) * fDist;
            const minH = w.kind === 'crab' ? SEA_LEVEL : SEA_LEVEL + 1;
            if (sampleHeight(fx, fz) > minH) {
              w.targetX = fx;
              w.targetZ = fz;
              w.state = 'foraging';
              w.stateTimer = 0;
            }
          } else if (w.socialCooldown <= 0) {
            // Brief nose-to-nose greeting with a nearby herd mate
            for (let j = 0; j < activeWildlife.length; j++) {
              const mate = activeWildlife[j];
              if (
                mate === w ||
                mate.kind !== w.kind ||
                mate.state !== 'roaming' ||
                mate.socialCooldown > 0
              ) {
                continue;
              }
              const dSq = (mate.x - w.x) ** 2 + (mate.z - w.z) ** 2;
              if (dSq < 2.8 * 2.8 && dSq > 0.4) {
                w.state = 'socializing';
                w.partnerId = mate.id;
                w.stateTimer = 2.6 + Math.random() * 1.5;
                mate.state = 'socializing';
                mate.partnerId = w.id;
                mate.stateTimer = w.stateTimer;
                isMoving = false;
                break;
              }
            }
          }
        }
      } else {
        // --- CARNIVORE BEHAVIOR ---
        // 1. Respect larger apex predators (smaller carnivore yields space)
        let dominant: WildlifeActor | null = null;
        let domDistSq = 9.5 * 9.5;
        for (let j = 0; j < activeWildlife.length; j++) {
          const other = activeWildlife[j];
          if (other === w || other.diet !== 'carnivore' || other.state === 'sleeping') continue;
          if (other.strength >= w.strength + 2) {
            const dSq = (other.x - w.x) ** 2 + (other.z - w.z) ** 2;
            if (dSq < domDistSq) {
              domDistSq = dSq;
              dominant = other;
            }
          }
        }

        if (dominant && w.state !== 'eating') {
          w.state = 'fleeing';
          w.partnerId = dominant.id;
          w.stateTimer = 2.2;
          const fdx = w.x - dominant.x;
          const fdz = w.z - dominant.z;
          const fLen = Math.hypot(fdx, fdz) || 1;
          w.targetX = w.x + (fdx / fLen) * 13;
          w.targetZ = w.z + (fdz / fLen) * 13;
          moveSpeed = w.speed * 1.35;
        } else if (w.state === 'fleeing') {
          w.stateTimer -= safeDt;
          moveSpeed = w.speed * 1.3;
          if (w.stateTimer <= 0) {
            w.state = 'roaming';
            w.partnerId = null;
          }
        } else if (w.state === 'eating') {
          isMoving = false;
          w.stateTimer -= safeDt;
          w.foodProp.visible = true;
          const progress = Math.max(0.25, Math.min(1, w.stateTimer / 7.0));
          w.foodProp.scale.setScalar(0.65 + progress * 0.45);
          headDip = 0.28 + Math.sin(nowMs * 0.012 + w.seed) * 0.1;
          if (w.stateTimer <= 0) {
            w.hunger = 0.0;
            w.foodProp.visible = false;
            w.state = 'roaming';
            w.stateTimer = 2.5 + Math.random() * 3.0;
          }
        } else if (w.state === 'stalking' || w.state === 'chasing') {
          const prey = activeWildlife.find(
            (o) => o.id === w.partnerId && o.state !== 'respawning' && o.state !== 'sleeping'
          );
          w.stateTimer -= safeDt;
          if (!prey || w.stateTimer <= 0) {
            w.state = 'roaming';
            w.partnerId = null;
            w.stateTimer = 2.0;
          } else {
            const distToPrey = Math.hypot(prey.x - w.x, prey.z - w.z);
            w.targetX = prey.x;
            w.targetZ = prey.z;

            if (distToPrey > 28) {
              // Prey escaped cleanly
              w.state = 'roaming';
              w.partnerId = null;
              w.stateTimer = 1.8;
            } else if (distToPrey < w.radius + prey.radius + 0.95) {
              // Catch! Prey schedules calm home respawn while carnivore feasts on meat morsel
              prey.state = 'respawning';
              prey.stateTimer = 28 + Math.random() * 12;
              prey.group.visible = false;
              prey.foodProp.visible = false;

              w.state = 'eating';
              w.stateTimer = 6.5 + Math.random() * 2.5;
              w.partnerId = null;
              w.hunger = 0.0;
              w.foodProp.visible = true;
              isMoving = false;
            } else if (distToPrey < 14) {
              w.state = 'chasing';
              moveSpeed = w.speed * w.sprintMult;
            } else {
              w.state = 'stalking';
              moveSpeed = w.speed * 0.82;
              crouchDrop = w.sleepDrop * 0.34;
            }
          }
        } else if (w.state === 'foraging') {
          const distToFood = Math.hypot(w.targetX - w.x, w.targetZ - w.z);
          if (distToFood < 1.1) {
            w.state = 'eating';
            w.stateTimer = 5.5 + Math.random() * 2.5;
            isMoving = false;
          }
        } else if (w.hunger > 0.44) {
          // Look for valid herbivore prey within 24m
          let bestPrey: WildlifeActor | null = null;
          let bestPreyDistSq = 24 * 24;
          for (let j = 0; j < activeWildlife.length; j++) {
            const cand = activeWildlife[j];
            if (cand === w || cand.state === 'respawning' || cand.state === 'sleeping') continue;
            if (!canPredatorHuntPrey(w.kind, cand.kind)) continue;
            const dSq = (cand.x - w.x) ** 2 + (cand.z - w.z) ** 2;
            if (dSq < bestPreyDistSq) {
              bestPreyDistSq = dSq;
              bestPrey = cand;
            }
          }
          if (bestPrey) {
            w.partnerId = bestPrey.id;
            w.state = bestPreyDistSq < 14 * 14 ? 'chasing' : 'stalking';
            w.stateTimer = 8.5 + Math.random() * 3.0;
            w.targetX = bestPrey.x;
            w.targetZ = bestPrey.z;
          } else if (w.hunger > 0.82) {
            // Scavenge a meat spot if no prey is nearby
            const ang = Math.random() * Math.PI * 2;
            const sDist = 4.5 + Math.random() * 7.5;
            const sx = w.homeX + Math.cos(ang) * sDist;
            const sz = w.homeZ + Math.sin(ang) * sDist;
            if (sampleHeight(sx, sz) > SEA_LEVEL + 1) {
              w.targetX = sx;
              w.targetZ = sz;
              w.state = 'foraging';
              w.stateTimer = 0;
            }
          }
        }
      }

      // Smooth posture adjustments (crouch while stalking, head dip while eating/socializing)
      w.rigGroup.position.y = THREE.MathUtils.damp(w.rigGroup.position.y, -crouchDrop, 7, safeDt);
      w.rigGroup.rotation.x = THREE.MathUtils.damp(w.rigGroup.rotation.x, headDip, 8, safeDt);

      // Pause/idle handling while roaming
      if (w.state === 'roaming' && w.stateTimer > 0) {
        w.stateTimer -= safeDt;
        isMoving = false;
      }

      if (!isMoving) {
        for (const l of w.legs) {
          l.rotation.x = THREE.MathUtils.damp(l.rotation.x, 0, 8, safeDt);
          l.rotation.z = THREE.MathUtils.damp(l.rotation.z, 0, 8, safeDt);
        }
        if (w.tail) {
          w.tail.rotation.y = Math.sin(nowMs * 0.004 + w.walkPhase) * 0.25;
        }
        w.group.rotation.y = w.yaw;
        continue;
      }

      const dx = w.targetX - w.x;
      const dz = w.targetZ - w.z;
      const d = Math.hypot(dx, dz);

      if (d < 1.0 && w.state === 'roaming') {
        const ang = Math.random() * Math.PI * 2;
        const dist =
          w.kind === 'crab' || w.kind === 'tortoise'
            ? 2.8 + Math.random() * 5.0
            : 4.5 + Math.random() * 10.5;
        let candX = w.homeX + Math.cos(ang) * dist;
        let candZ = w.homeZ + Math.sin(ang) * dist;

        // Gentle herd cohesion for herbivores when drifting far from same-species mates
        if (w.diet === 'herbivore') {
          let sumX = 0;
          let sumZ = 0;
          let mateCount = 0;
          for (let j = 0; j < activeWildlife.length; j++) {
            const mate = activeWildlife[j];
            if (mate === w || mate.kind !== w.kind) continue;
            const mdSq = (mate.x - w.x) ** 2 + (mate.z - w.z) ** 2;
            if (mdSq < 26 * 26) {
              sumX += mate.x;
              sumZ += mate.z;
              mateCount++;
            }
          }
          if (mateCount > 0) {
            candX = candX * 0.65 + (sumX / mateCount) * 0.35;
            candZ = candZ * 0.65 + (sumZ / mateCount) * 0.35;
          }
        }

        const minH = w.kind === 'crab' || w.kind === 'crocodile' ? SEA_LEVEL : SEA_LEVEL + 1;
        if (sampleHeight(candX, candZ) > minH) {
          w.targetX = candX;
          w.targetZ = candZ;
        }
        w.stateTimer =
          w.kind === 'sheep' || w.kind === 'cow' || w.kind === 'tortoise' || w.kind === 'panda'
            ? 2.0 + Math.random() * 3.6
            : w.kind === 'rabbit' || w.kind === 'crab'
              ? 0.8 + Math.random() * 1.8
              : 1.2 + Math.random() * 2.4;
        continue;
      }

      if (d < 0.05) continue;

      const nx = dx / d;
      const nz = dz / d;
      const nextX = w.x + nx * moveSpeed * safeDt;
      const nextZ = w.z + nz * moveSpeed * safeDt;
      const groundH = sampleHeight(nextX, nextZ);
      const minWalkH = w.kind === 'crab' || w.kind === 'crocodile' ? SEA_LEVEL - 0.5 : SEA_LEVEL;
      if (groundH <= minWalkH) {
        w.state = 'roaming';
        w.stateTimer = 0.8;
        w.targetX = w.homeX;
        w.targetZ = w.homeZ;
        continue;
      }

      w.x = nextX;
      w.z = nextZ;
      w.y = THREE.MathUtils.damp(w.y, groundH + 1, 10, safeDt);

      const speedRatio = moveSpeed / Math.max(0.5, w.speed);

      // Authentic species gaits scaled by sprint intensity!
      if (w.kind === 'crab') {
        w.yaw = dampAngle(w.yaw, Math.atan2(nx, nz) + Math.PI * 0.5, 8, safeDt);
        w.walkPhase += safeDt * 13.0 * speedRatio;
        const sc = Math.sin(w.walkPhase) * 0.35;
        w.legs[0].rotation.z = sc;
        w.legs[3].rotation.z = sc;
        w.legs[1].rotation.z = -sc;
        w.legs[2].rotation.z = -sc;
        w.group.position.set(w.x, w.y, w.z);
      } else if (w.kind === 'parrot') {
        w.yaw = dampAngle(w.yaw, Math.atan2(nx, nz), 8, safeDt);
        w.walkPhase += safeDt * 16.5 * speedRatio;
        const flap = Math.sin(w.walkPhase) * 0.85;
        if (w.legs.length >= 2) {
          w.legs[0].rotation.z = flap;
          w.legs[1].rotation.z = -flap;
        }
        const hoverY = 1.65 + Math.sin(w.walkPhase * 0.35) * 0.35;
        w.group.position.set(w.x, w.y + hoverY, w.z);
      } else if (w.kind === 'rabbit' || w.kind === 'monkey') {
        w.yaw = dampAngle(w.yaw, Math.atan2(nx, nz), 8, safeDt);
        w.walkPhase += safeDt * (w.kind === 'monkey' ? 9.5 : 10.5) * speedRatio;
        const hop = Math.abs(Math.sin(w.walkPhase)) * (w.kind === 'monkey' ? 0.24 : 0.3);
        const s = Math.sin(w.walkPhase) * 0.65;
        w.legs[0].rotation.x = s;
        w.legs[1].rotation.x = s;
        w.legs[2].rotation.x = -s;
        w.legs[3].rotation.x = -s;
        w.group.position.set(w.x, w.y + hop, w.z);
      } else {
        w.yaw = dampAngle(w.yaw, Math.atan2(nx, nz), 7, safeDt);
        const baseCadence =
          w.kind === 'tortoise' || w.kind === 'crocodile'
            ? 3.8
            : w.kind === 'camel' || w.kind === 'polar_bear' || w.kind === 'brown_bear' || w.kind === 'yak' || w.kind === 'cow' || w.kind === 'panda'
              ? 4.8
              : w.diet === 'carnivore' || w.kind === 'gazelle' || w.kind === 'zebra'
                ? 8.8
                : 6.2;
        w.walkPhase += safeDt * baseCadence * speedRatio;
        const amp =
          w.kind === 'tortoise' || w.kind === 'crocodile'
            ? 0.34
            : w.kind === 'camel' || w.kind === 'yak'
              ? 0.46
              : 0.58;
        const s = Math.sin(w.walkPhase) * amp;
        w.legs[0].rotation.x = s;
        w.legs[3].rotation.x = s;
        w.legs[1].rotation.x = -s;
        w.legs[2].rotation.x = -s;
        if (w.tail) {
          w.tail.rotation.y =
            Math.sin(w.walkPhase * 0.75) * (w.kind === 'crocodile' ? 0.38 : 0.26);
        }
        w.group.position.set(w.x, w.y, w.z);
      }

      w.group.rotation.y = w.yaw;
    }

    // Cross-cell wildlife separation so animals never overlap inside one another
    for (let i = 0; i < activeWildlife.length; i++) {
      const a = activeWildlife[i];
      if (!a.group.visible || a.state === 'respawning') continue;
      for (let j = i + 1; j < activeWildlife.length; j++) {
        const b = activeWildlife[j];
        if (!b.group.visible || b.state === 'respawning') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const minDist = a.radius + b.radius + 0.16;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const nx = dist > 0.001 ? dx / dist : Math.cos(i * 1.9 + j);
          const nz = dist > 0.001 ? dz / dist : Math.sin(i * 1.9 + j);
          const push = (minDist - dist) * 0.5;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
          a.group.position.x = a.x;
          a.group.position.z = a.z;
          b.group.position.x = b.x;
          b.group.position.z = b.z;
        }
      }
    }

    // 3. Update distant soaring highland birds centered loosely around player
    for (const b of this.birds) {
      b.angle += b.angularSpeed * safeDt;
      b.flapPhase += safeDt * 5.2;

      const wrap = 220;
      const half = wrap * 0.5;
      const cx =
        playerPos.x + ((((b.centerX - playerPos.x + half) % wrap) + wrap) % wrap) - half;
      const cz =
        playerPos.z + ((((b.centerZ - playerPos.z + half) % wrap) + wrap) % wrap) - half;

      const bx = cx + Math.cos(b.angle) * b.orbitRadius;
      const bz = cz + Math.sin(b.angle) * b.orbitRadius;
      const by = b.altitude + Math.sin(b.angle * 2) * 3.5;

      const dirSign = b.angularSpeed >= 0 ? 1 : -1;
      const tx = -Math.sin(b.angle) * dirSign;
      const tz = Math.cos(b.angle) * dirSign;

      const birdDist = Math.hypot(bx - playerPos.x, bz - playerPos.z);
      b.group.visible = birdDist <= ENTITY_LOAD_RADIUS;
      if (!b.group.visible) continue;

      b.group.position.set(bx, by, bz);
      b.group.rotation.y = Math.atan2(tx, tz);
      b.group.rotation.z = -dirSign * 0.24;

      // Lazy glide with occasional gentle wing flaps
      const flapCycle = Math.sin(b.flapPhase * 0.25) > 0.35 ? Math.sin(b.flapPhase) * 0.52 : 0.1;
      b.leftWing.rotation.z = flapCycle;
      b.rightWing.rotation.z = -flapCycle;
    }
  }

  private hideWorkProps(v: NpcActor): void {
    const wp = v.workProps;
    wp.scytheGroup.visible = false;
    wp.wheatSheafGroup.visible = false;
    wp.axeGroup.visible = false;
    wp.planksGroup.visible = false;
    wp.cargoGroup.visible = false;
    wp.pierRodGroup.visible = false;
    wp.forgeSparkGroup.visible = false;
  }

  private showCargoProp(v: NpcActor, kind: 'bread' | 'fish' | 'goods'): void {
    const wp = v.workProps;
    wp.cargoGroup.visible = true;
    wp.cargoBreadGroup.visible = kind === 'bread';
    wp.cargoFishGroup.visible = kind === 'fish';
    wp.cargoGoodsGroup.visible = kind === 'goods';
  }

  private updateMooredBoat(
    boat: FishingBoatActor,
    dt: number,
    nowMs: number,
    nightFactor: number,
    playerPos: THREE.Vector3
  ): void {
    const dist = Math.hypot(boat.x - playerPos.x, boat.z - playerPos.z);
    boat.rig.group.visible = dist <= ENTITY_LOAD_RADIUS;
    if (!boat.rig.group.visible) return;

    boat.bobPhase += dt * 1.8;
    const bob = Math.sin(boat.bobPhase) * 0.045;
    boat.x = THREE.MathUtils.damp(boat.x, boat.route.moorX, 4, dt);
    boat.z = THREE.MathUtils.damp(boat.z, boat.route.moorZ, 4, dt);
    boat.y = WATER_SURFACE_Y - BOAT_DRAFT + bob;
    boat.yaw = dampAngle(boat.yaw, boat.route.moorYaw, 3, dt);

    boat.rig.group.position.set(boat.x, boat.y, boat.z);
    boat.rig.group.rotation.y = boat.yaw;
    boat.rig.hullGroup.rotation.z = Math.sin(boat.bobPhase * 0.85) * 0.045;
    boat.rig.hullGroup.rotation.x = Math.cos(boat.bobPhase * 0.7) * 0.03;

    // Tuck oars neatly along the hull when moored
    boat.rig.leftOarPivot.rotation.set(0, -1.15, 0.2);
    boat.rig.rightOarPivot.rotation.set(0, 1.15, -0.2);
    boat.rig.rodGroup.visible = false;
    boat.rig.rippleMesh.visible = false;

    // Bow lantern glows warmly at dusk & night!
    boat.rig.lanternMat.emissiveIntensity = 0.12 + nightFactor * 2.4;
    void nowMs;
  }

  private updateBoatFisher(
    v: NpcActor,
    dt: number,
    nowMs: number,
    sampleHeight: (x: number, z: number) => number,
    showLanterns: boolean,
    nightFactor: number,
    peers: NpcActor[],
    mustReturnNow: boolean
  ): void {
    const boat = v.boat;
    if (!boat) return;
    const rt = boat.route;
    this.hideWorkProps(v);

    if (mustReturnNow && v.isAboardBoat && v.taskPhase !== 'rowing_back') {
      v.taskPhase = 'rowing_back';
      v.taskTimer = 0;
    }

    if (v.taskPhase === 'to_dock') {
      v.isAboardBoat = false;
      boat.isOccupied = false;
      const distDock = Math.hypot(rt.dockWalkX - v.x, rt.dockWalkZ - v.z);
      if (distDock < 1.35) {
        // Board the moored wooden fishing boat!
        v.isAboardBoat = true;
        boat.isOccupied = true;
        boat.catchCount = 0;
        for (const fm of boat.rig.fishMeshes) fm.visible = false;
        boat.currentSpotIdx = (boat.currentSpotIdx + 1) % rt.spots.length;
        v.taskPhase = 'rowing_out';
        v.taskTimer = 0;
      } else {
        this.stepNpcToward(v, rt.dockWalkX, rt.dockWalkZ, dt, sampleHeight, showLanterns, peers);
      }
      return;
    }

    if (v.taskPhase === 'deliver_catch') {
      v.isAboardBoat = false;
      boat.isOccupied = false;
      this.showCargoProp(v, 'fish');
      const distDrop = Math.hypot(rt.dropOffX - v.x, rt.dropOffZ - v.z);
      if (distDrop < 1.35) {
        v.taskTimer += dt;
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, dt);
        v.leftArm.rotation.x = THREE.MathUtils.damp(v.leftArm.rotation.x, -0.55, 7, dt);
        v.rightArm.rotation.x = THREE.MathUtils.damp(v.rightArm.rotation.x, -0.55, 7, dt);
        if (v.taskTimer >= 2.8) {
          v.taskTimer = 0;
          v.taskPhase = 'to_dock';
        }
      } else {
        this.stepNpcToward(v, rt.dropOffX, rt.dropOffZ, dt, sampleHeight, false, peers, true);
      }
      return;
    }

    // Aboard the boat on the water!
    v.isAboardBoat = true;
    boat.isOccupied = true;
    boat.rig.group.visible = v.group.visible;
    boat.rig.lanternMat.emissiveIntensity = 0.18 + nightFactor * 2.4;
    boat.bobPhase += dt * 2.1;

    const spot = rt.spots[boat.currentSpotIdx % rt.spots.length];
    const isRowingOut = v.taskPhase === 'rowing_out';
    const isRowingBack = v.taskPhase === 'rowing_back';

    if (isRowingOut || isRowingBack) {
      const targetX = isRowingOut ? spot[0] : rt.moorX;
      const targetZ = isRowingOut ? spot[1] : rt.moorZ;
      const dx = targetX - boat.x;
      const dz = targetZ - boat.z;
      const dist = Math.hypot(dx, dz);

      boat.rig.rodGroup.visible = false;
      boat.rig.rippleMesh.visible = false;

      if (dist < 1.1) {
        if (isRowingOut) {
          v.taskPhase = 'fishing_water';
          v.taskTimer = 15 + Math.random() * 8;
          boat.biteTimer = 3.0 + Math.random() * 2.5;
          boat.biteFlash = 0;
        } else {
          // Disembark back onto the pier / shore carrying the catch!
          v.isAboardBoat = false;
          boat.isOccupied = false;
          v.x = rt.dockWalkX;
          v.z = rt.dockWalkZ;
          v.y = sampleHeight(v.x, v.z) + 1;
          v.group.position.set(v.x, v.y, v.z);
          v.leftLeg.rotation.x = 0;
          v.rightLeg.rotation.x = 0;
          v.taskPhase = mustReturnNow ? 'to_dock' : 'deliver_catch';
          v.taskTimer = 0;
          return;
        }
      } else {
        const boatSpeed = 2.65;
        const nx = dx / dist;
        const nz = dz / dist;
        boat.x += nx * boatSpeed * dt;
        boat.z += nz * boatSpeed * dt;
        boat.yaw = dampAngle(boat.yaw, Math.atan2(nx, nz), 3.6, dt);
        boat.oarPhase += dt * 4.4;
      }

      const stroke = Math.sin(boat.oarPhase);
      const dip = Math.cos(boat.oarPhase);
      const bob = Math.sin(boat.bobPhase) * 0.04;
      boat.y = WATER_SURFACE_Y - BOAT_DRAFT + bob;

      boat.rig.group.position.set(boat.x, boat.y, boat.z);
      boat.rig.group.rotation.y = boat.yaw;
      boat.rig.hullGroup.rotation.z = Math.sin(boat.bobPhase * 0.9) * 0.04;
      boat.rig.hullGroup.rotation.x = -0.02 + stroke * 0.035;

      // Sweeping wooden oar stroke
      boat.rig.leftOarPivot.rotation.set(0, stroke * 0.58, 0.16 + dip * 0.2);
      boat.rig.rightOarPivot.rotation.set(0, -stroke * 0.58, -0.16 - dip * 0.2);

      // Seated rower posture inside the boat (hips at +0.625m -> thighs rest flush on 0.495m bench)
      v.x = boat.x - Math.sin(boat.yaw) * 0.06;
      v.z = boat.z - Math.cos(boat.yaw) * 0.06;
      v.y = boat.y;
      v.yaw = boat.yaw;
      v.group.position.set(v.x, v.y, v.z);
      v.group.rotation.y = v.yaw;
      v.leftLeg.rotation.x = -1.36;
      v.rightLeg.rotation.x = -1.36;
      v.leftArm.rotation.x = -0.78 - stroke * 0.34;
      v.rightArm.rotation.x = -0.78 - stroke * 0.34;
      v.head.rotation.x = stroke * 0.08;
      return;
    }

    // State: 'fishing_water' — drift calmly on waves, cast rod & bobber, reel in catches!
    v.taskTimer -= dt;
    boat.biteTimer -= dt;
    if (boat.biteFlash > 0) boat.biteFlash = Math.max(0, boat.biteFlash - dt);

    if (boat.biteTimer <= 0) {
      boat.biteTimer = 3.8 + Math.random() * 2.8;
      boat.biteFlash = 1.25;
      if (boat.catchCount < boat.rig.fishMeshes.length) {
        boat.rig.fishMeshes[boat.catchCount].visible = true;
        boat.catchCount++;
      }
    }

    const bob = Math.sin(boat.bobPhase) * 0.05;
    boat.y = WATER_SURFACE_Y - BOAT_DRAFT + bob;
    boat.rig.group.position.set(boat.x, boat.y, boat.z);
    boat.rig.group.rotation.y = boat.yaw;
    boat.rig.hullGroup.rotation.z = Math.sin(boat.bobPhase * 0.8) * 0.05;
    boat.rig.hullGroup.rotation.x = Math.cos(boat.bobPhase * 0.65) * 0.03;

    // Rest oars tucked along the sides while fishing
    boat.rig.leftOarPivot.rotation.set(0, -1.12, 0.22);
    boat.rig.rightOarPivot.rotation.set(0, 1.12, -0.22);

    // Fishing rod + taut line + bobbing red-white float on the water surface!
    boat.rig.rodGroup.visible = true;
    const tugJerk = boat.biteFlash > 0 ? Math.sin(boat.biteFlash * Math.PI * 3.5) * 0.26 : 0;
    boat.rig.rodGroup.rotation.x = Math.sin(nowMs * 0.002 + boat.bobPhase) * 0.04 - Math.max(0, tugJerk);

    const bobberDip = boat.biteFlash > 0 ? -Math.abs(Math.sin(boat.biteFlash * 14)) * 0.16 : Math.sin(nowMs * 0.005 + boat.bobPhase) * 0.035;
    const localWaterY = WATER_SURFACE_Y - boat.y - boat.rig.rodGroup.position.y;
    boat.rig.bobberMesh.position.y = localWaterY + bobberDip;
    boat.rig.rippleMesh.position.y = localWaterY + 0.02;
    if (boat.biteFlash > 0) {
      boat.rig.rippleMesh.visible = true;
      const rScale = 1.0 + (1.25 - boat.biteFlash) * 2.2;
      boat.rig.rippleMesh.scale.set(rScale, rScale, 1);
    } else {
      boat.rig.rippleMesh.visible = false;
    }

    // Fisherman seated holding rod attentively
    v.x = boat.x - Math.sin(boat.yaw) * 0.06;
    v.z = boat.z - Math.cos(boat.yaw) * 0.06;
    v.y = boat.y;
    v.yaw = boat.yaw;
    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.y = v.yaw;
    v.leftLeg.rotation.x = -1.36;
    v.rightLeg.rotation.x = -1.36;
    v.leftArm.rotation.x = -0.35;
    v.rightArm.rotation.x = -0.82 - Math.max(0, tugJerk) * 0.9;
    v.head.rotation.x = 0.12 + Math.sin(nowMs * 0.0022 + boat.bobPhase) * 0.05;

    if (v.taskTimer <= 0 || boat.catchCount >= boat.rig.fishMeshes.length) {
      v.taskPhase = 'rowing_back';
      v.taskTimer = 0;
    }
  }

  private updateLivingTask(
    v: NpcActor,
    dt: number,
    nowMs: number,
    sampleHeight: (x: number, z: number) => number,
    showLanterns: boolean,
    nightFactor: number,
    peers: NpcActor[]
  ): void {
    if (v.taskKind === 'boat_fisher') {
      this.updateBoatFisher(v, dt, nowMs, sampleHeight, showLanterns, nightFactor, peers, false);
      return;
    }

    this.hideWorkProps(v);

    // 2. Pier-side Fisherman casting rod & bobber off the dock!
    if (v.taskKind === 'pier_fisher' && v.pierSpot) {
      const ps = v.pierSpot;
      if (v.taskPhase === 'to_pier') {
        const d = Math.hypot(ps.standX - v.x, ps.standZ - v.z);
        if (d < 1.0) {
          v.taskPhase = 'fishing_pier';
          v.taskTimer = 11 + Math.random() * 6;
        } else {
          this.stepNpcToward(v, ps.standX, ps.standZ, dt, sampleHeight, showLanterns, peers);
        }
      } else if (v.taskPhase === 'fishing_pier') {
        v.workProps.pierRodGroup.visible = true;
        v.taskTimer -= dt;
        v.yaw = dampAngle(v.yaw, ps.faceYaw, 5, dt);
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, dt);
        v.leftArm.rotation.x = THREE.MathUtils.damp(v.leftArm.rotation.x, -0.25, 6, dt);
        const tug = Math.sin(nowMs * 0.003 + v.walkPhase) > 0.88 ? -0.32 : 0;
        v.rightArm.rotation.x = THREE.MathUtils.damp(v.rightArm.rotation.x, -0.78 + tug, 7, dt);
        v.workProps.pierBobberMesh.position.y =
          -1.52 + Math.sin(nowMs * 0.0055 + v.walkPhase) * 0.06 + tug * 0.25;
        v.head.rotation.x = 0.14;
        v.group.rotation.y = v.yaw;
        if (v.taskTimer <= 0) {
          v.taskPhase = 'deliver_catch';
          v.taskTimer = 0;
        }
      } else {
        this.showCargoProp(v, 'fish');
        const d = Math.hypot(ps.dropOffX - v.x, ps.dropOffZ - v.z);
        if (d < 1.25) {
          v.taskTimer += dt;
          v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, dt);
          v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, dt);
          if (v.taskTimer >= 2.5) {
            v.taskTimer = 0;
            v.taskPhase = 'to_pier';
          }
        } else {
          this.stepNpcToward(v, ps.dropOffX, ps.dropOffZ, dt, sampleHeight, false, peers, true);
        }
      }
      return;
    }

    // 3. Wheat Harvester walking rows inside cropFields, reaping with curved scythe, carrying golden wheat sheaf!
    if (v.taskKind === 'wheat_farmer' && v.harvestPlot) {
      const plot = v.harvestPlot;
      if (v.taskPhase === 'to_field') {
        v.workProps.scytheGroup.visible = true;
        const pt = plot.points[v.taskStepIdx % plot.points.length];
        const d = Math.hypot(pt[0] - v.x, pt[1] - v.z);
        if (d < 0.85) {
          v.taskPhase = 'harvesting';
          v.taskTimer = 4.2 + Math.random() * 2.2;
        } else {
          this.stepNpcToward(v, pt[0], pt[1], dt, sampleHeight, showLanterns, peers);
        }
      } else if (v.taskPhase === 'harvesting') {
        v.workProps.scytheGroup.visible = true;
        v.taskTimer -= dt;
        const nextPt = plot.points[(v.taskStepIdx + 1) % plot.points.length];
        const rowYaw = Math.atan2(nextPt[0] - v.x, nextPt[1] - v.z);
        const sweep = Math.sin(nowMs * 0.0052 + v.walkPhase);
        v.yaw = dampAngle(v.yaw, rowYaw + sweep * 0.34, 6, dt);
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0.14, 7, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, -0.14, 7, dt);
        v.rightArm.rotation.x = -0.95 + Math.cos(nowMs * 0.0052 + v.walkPhase) * 0.25;
        v.leftArm.rotation.x = -0.78 - sweep * 0.2;
        v.head.rotation.x = 0.22;
        v.group.rotation.y = v.yaw;

        if (v.taskTimer <= 0) {
          v.taskStepIdx = (v.taskStepIdx + 1) % plot.points.length;
          // Harvest 2 spots along the wheat row, then carry a golden sheaf to the windmill/bakery!
          if (v.taskStepIdx % 2 === 0) {
            v.taskPhase = 'carry_wheat';
            v.taskTimer = 0;
          } else {
            v.taskPhase = 'to_field';
          }
        }
      } else if (v.taskPhase === 'carry_wheat') {
        v.workProps.wheatSheafGroup.visible = true;
        const d = Math.hypot(plot.dropOffX - v.x, plot.dropOffZ - v.z);
        if (d < 1.35) {
          v.taskPhase = 'unload_wheat';
          v.taskTimer = 2.4;
        } else {
          this.stepNpcToward(v, plot.dropOffX, plot.dropOffZ, dt, sampleHeight, false, peers, true);
        }
      } else {
        v.workProps.wheatSheafGroup.visible = v.taskTimer > 1.0;
        v.taskTimer -= dt;
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, dt);
        v.leftArm.rotation.x = THREE.MathUtils.damp(v.leftArm.rotation.x, -0.35, 6, dt);
        v.rightArm.rotation.x = THREE.MathUtils.damp(v.rightArm.rotation.x, -0.35, 6, dt);
        v.head.rotation.x = 0.08;
        if (v.taskTimer <= 0) {
          v.taskPhase = 'to_field';
        }
      }
      return;
    }

    // 4. Woodcutter / Carpenter chopping timber at village edge & hauling sawn planks to workshop!
    if (v.taskKind === 'woodcutter' && v.woodSpots && v.woodDropOff) {
      if (v.taskPhase === 'to_timber') {
        v.workProps.axeGroup.visible = true;
        const spot = v.woodSpots[v.taskStepIdx % v.woodSpots.length];
        const d = Math.hypot(spot[0] - v.x, spot[1] - v.z);
        if (d < 1.0) {
          v.taskPhase = 'chopping';
          v.taskTimer = 5.5 + Math.random() * 2.5;
        } else {
          this.stepNpcToward(v, spot[0], spot[1], dt, sampleHeight, showLanterns, peers);
        }
      } else if (v.taskPhase === 'chopping') {
        v.workProps.axeGroup.visible = true;
        v.taskTimer -= dt;
        const chopCycle = (nowMs * 0.0046 + v.walkPhase) % (Math.PI * 2);
        const swing = chopCycle < Math.PI ? -1.45 + (chopCycle / Math.PI) * 1.1 : -0.35 - ((chopCycle - Math.PI) / Math.PI) * 1.1;
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0.16, 8, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, -0.16, 8, dt);
        v.rightArm.rotation.x = swing;
        v.leftArm.rotation.x = swing * 0.8;
        v.head.rotation.x = 0.15;
        if (v.taskTimer <= 0) {
          v.taskStepIdx = (v.taskStepIdx + 1) % v.woodSpots.length;
          v.taskPhase = 'carry_planks';
          v.taskTimer = 0;
        }
      } else if (v.taskPhase === 'carry_planks') {
        v.workProps.planksGroup.visible = true;
        const d = Math.hypot(v.woodDropOff[0] - v.x, v.woodDropOff[1] - v.z);
        if (d < 1.3) {
          v.taskPhase = 'workshop_work';
          v.taskTimer = 4.5 + Math.random() * 2.5;
        } else {
          this.stepNpcToward(v, v.woodDropOff[0], v.woodDropOff[1], dt, sampleHeight, false, peers, true);
        }
      } else {
        v.taskTimer -= dt;
        const saw = Math.sin(nowMs * 0.0085 + v.walkPhase);
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, dt);
        v.rightArm.rotation.x = -0.68 + saw * 0.34;
        v.leftArm.rotation.x = -0.52;
        v.head.rotation.x = 0.2;
        if (v.taskTimer <= 0) {
          v.taskPhase = 'to_timber';
        }
      }
      return;
    }

    // 5. Blacksmith hammering glowing metal outside the smithy with amber spark bursts!
    if (v.taskKind === 'blacksmith_forge' && v.forgeSpot) {
      if (v.taskPhase === 'to_forge') {
        const d = Math.hypot(v.forgeSpot[0] - v.x, v.forgeSpot[1] - v.z);
        if (d < 0.9) {
          v.taskPhase = 'forging';
          v.taskTimer = 9.0 + Math.random() * 5.0;
        } else {
          this.stepNpcToward(v, v.forgeSpot[0], v.forgeSpot[1], dt, sampleHeight, showLanterns, peers);
        }
      } else if (v.taskPhase === 'forging') {
        v.taskTimer -= dt;
        v.yaw = dampAngle(v.yaw, v.forgeFaceYaw ?? 0, 5, dt);
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0.1, 8, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, -0.1, 8, dt);

        const strikePhase = ((nowMs * 0.0038 + v.walkPhase) % 1 + 1) % 1;
        // Raise hammer smoothly, then snap down cleanly onto the anvil!
        const armAngle =
          strikePhase < 0.62
            ? -0.35 - (strikePhase / 0.62) * 1.15
            : -1.5 + ((strikePhase - 0.62) / 0.38) * 1.25;
        v.rightArm.rotation.x = armAngle;
        v.leftArm.rotation.x = -0.62;
        v.head.rotation.x = 0.16;
        v.group.rotation.y = v.yaw;

        // Pop glowing amber forge sparks right on hammer impact!
        const sparkLife = strikePhase > 0.84 ? (strikePhase - 0.84) / 0.16 : strikePhase < 0.12 ? 1.0 : -1;
        if (sparkLife >= 0) {
          v.workProps.forgeSparkGroup.visible = true;
          const t = strikePhase > 0.84 ? sparkLife * 0.5 : 0.5 + (strikePhase / 0.12) * 0.5;
          for (let i = 0; i < v.workProps.forgeSparkMeshes.length; i++) {
            const s = v.workProps.forgeSparkMeshes[i];
            const ang = (i / v.workProps.forgeSparkMeshes.length) * Math.PI * 2 + v.walkPhase;
            const spread = 0.08 + t * 0.34;
            s.position.set(
              Math.cos(ang) * spread,
              t * 0.28 - t * t * 0.32,
              Math.sin(ang) * spread
            );
            s.scale.setScalar(Math.max(0.15, 1.15 - t * 0.95));
          }
        } else {
          v.workProps.forgeSparkGroup.visible = false;
        }

        if (v.taskTimer <= 0) {
          v.workProps.forgeSparkGroup.visible = false;
          if (v.deliveryRoute && v.deliveryRoute.length > 0) {
            v.taskStepIdx = (v.taskStepIdx + 1) % v.deliveryRoute.length;
            v.taskPhase = 'forge_errand';
            v.taskTimer = 0;
          } else {
            v.taskTimer = 8.0;
          }
        }
      } else if (v.deliveryRoute && v.deliveryRoute.length > 0) {
        this.showCargoProp(v, 'goods');
        const dest = v.deliveryRoute[v.taskStepIdx % v.deliveryRoute.length];
        const d = Math.hypot(dest[0] - v.x, dest[1] - v.z);
        if (d < 1.25) {
          v.taskTimer += dt;
          v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, dt);
          v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, dt);
          if (v.taskTimer >= 2.6) {
            v.taskPhase = 'to_forge';
            v.taskTimer = 0;
          }
        } else {
          this.stepNpcToward(v, dest[0], dest[1], dt, sampleHeight, false, peers, true);
        }
      }
      return;
    }

    // 6. Bakers & Market Carriers shuttling bread baskets, fish crates & merchant goods!
    if ((v.taskKind === 'bakery_carrier' || v.taskKind === 'market_carrier') && v.deliveryRoute) {
      const cargo = v.deliveryCargo ?? 'goods';
      if (v.taskPhase === 'carry_cargo') {
        this.showCargoProp(v, cargo);
        const dest = v.deliveryRoute[v.taskStepIdx % v.deliveryRoute.length];
        const d = Math.hypot(dest[0] - v.x, dest[1] - v.z);
        if (d < 1.2) {
          v.taskPhase = 'unload_cargo';
          v.taskTimer = 2.8 + Math.random() * 2.2;
        } else {
          this.stepNpcToward(v, dest[0], dest[1], dt, sampleHeight, false, peers, true);
        }
      } else {
        if (v.taskTimer > 1.4) {
          this.showCargoProp(v, cargo);
        }
        v.taskTimer -= dt;
        v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, dt);
        v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, dt);
        v.leftArm.rotation.x = THREE.MathUtils.damp(v.leftArm.rotation.x, -0.35, 7, dt);
        v.rightArm.rotation.x = THREE.MathUtils.damp(
          v.rightArm.rotation.x,
          -0.3 + Math.sin(nowMs * 0.0045 + v.walkPhase) * 0.16,
          7,
          dt
        );
        if (v.taskTimer <= 0) {
          v.taskStepIdx = (v.taskStepIdx + 1) % v.deliveryRoute.length;
          v.taskPhase = 'carry_cargo';
        }
      }
    }
  }

  private stepNpcToward(
    v: NpcActor,
    tx: number,
    tz: number,
    dt: number,
    sampleHeight: (x: number, z: number) => number,
    carryingLantern: boolean,
    peers: NpcActor[],
    carryTwoHands = false
  ): void {
    const dx = tx - v.x;
    const dz = tz - v.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return;
    let dirX = dx / d;
    let dirZ = dz / d;

    // Smooth steering avoidance around other outdoor villagers so they sidestep gracefully!
    if (!v.isIndoors && !v.isAboardBoat) {
      let avoidX = 0;
      let avoidZ = 0;
      const avoidRange = 1.75;
      for (const other of peers) {
        if (other === v || other.isIndoors || other.isAboardBoat || !other.group.visible) continue;
        const ox = v.x - other.x;
        const oz = v.z - other.z;
        const distSq = ox * ox + oz * oz;
        if (distSq < avoidRange * avoidRange && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const weight = (avoidRange - dist) / avoidRange;
          const invD = 1 / dist;
          // Radial push + gentle right-hand sidestep to avoid head-on deadlocks
          avoidX += (ox * invD + oz * invD * 0.35) * weight * 1.45;
          avoidZ += (oz * invD - ox * invD * 0.35) * weight * 1.45;
        }
      }
      const steeredX = dirX + avoidX;
      const steeredZ = dirZ + avoidZ;
      const steeredLen = Math.hypot(steeredX, steeredZ);
      if (steeredLen > 0.05) {
        dirX = steeredX / steeredLen;
        dirZ = steeredZ / steeredLen;
      }
    }

    const moveSpeed = carryTwoHands ? v.speed * 0.86 : v.speed;
    v.x += dirX * moveSpeed * dt;
    v.z += dirZ * moveSpeed * dt;
    const targetY = v.isIndoors ? v.homeBaseY + 1 : sampleHeight(v.x, v.z) + 1;
    v.y = THREE.MathUtils.damp(v.y, targetY, 10, dt);
    v.yaw = dampAngle(v.yaw, Math.atan2(dirX, dirZ), 7, dt);

    v.walkPhase += dt * (carryTwoHands ? 5.6 : 6.5);
    const swing = Math.sin(v.walkPhase) * (carryTwoHands ? 0.46 : 0.55);
    v.leftLeg.rotation.x = swing;
    v.rightLeg.rotation.x = -swing;
    if (carryTwoHands) {
      v.leftArm.rotation.x = -0.88 + Math.sin(v.walkPhase * 2) * 0.04;
      v.rightArm.rotation.x = -0.88 + Math.sin(v.walkPhase * 2) * 0.04;
    } else {
      v.leftArm.rotation.x = carryingLantern ? -0.7 : -swing * 0.7;
      v.rightArm.rotation.x = v.role === 'guard' ? -0.1 : swing * 0.7;
    }
    v.head.rotation.x = THREE.MathUtils.damp(v.head.rotation.x, 0, 8, dt);

    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.y = v.yaw;
  }

  /**
   * Two-pass pairwise separation solver ensuring outdoor villagers can never overlap
   * or pass through one another (nor clip directly into the player).
   */
  private resolveNpcCollisions(
    actors: NpcActor[],
    playerPos: THREE.Vector3,
    sampleHeight: (x: number, z: number) => number
  ): void {
    const minNpcDist = 0.92;
    const minNpcDistSq = minNpcDist * minNpcDist;
    const minPlayerDist = 0.82;
    const minPlayerDistSq = minPlayerDist * minPlayerDist;

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        if (a.isIndoors || a.isAboardBoat || !a.group.visible) continue;
        const aLocked = this.talkingNpcId === a.id;

        for (let j = i + 1; j < actors.length; j++) {
          const b = actors[j];
          if (b.isIndoors || b.isAboardBoat || !b.group.visible) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const distSq = dx * dx + dz * dz;
          if (distSq >= minNpcDistSq) continue;

          const dist = Math.sqrt(distSq);
          const nx = dist > 0.001 ? dx / dist : Math.cos(i * 2.1 + j);
          const nz = dist > 0.001 ? dz / dist : Math.sin(i * 2.1 + j);
          const overlap = minNpcDist - dist;
          const bLocked = this.talkingNpcId === b.id;

          if (aLocked && !bLocked) {
            b.x += nx * overlap;
            b.z += nz * overlap;
          } else if (bLocked && !aLocked) {
            a.x -= nx * overlap;
            a.z -= nz * overlap;
          } else {
            const half = overlap * 0.5;
            a.x -= nx * half;
            a.z -= nz * half;
            b.x += nx * half;
            b.z += nz * half;
          }
        }

        // Prevent NPCs from walking directly inside the player's body
        if (!aLocked) {
          const px = a.x - playerPos.x;
          const pz = a.z - playerPos.z;
          const pDistSq = px * px + pz * pz;
          if (pDistSq < minPlayerDistSq && Math.abs(a.y - playerPos.y) < 2.2) {
            const pDist = Math.sqrt(pDistSq);
            const pnx = pDist > 0.001 ? px / pDist : 1;
            const pnz = pDist > 0.001 ? pz / pDist : 0;
            const push = minPlayerDist - pDist;
            a.x += pnx * push;
            a.z += pnz * push;
          }
        }
      }
    }

    for (const a of actors) {
      if (a.isIndoors || a.isAboardBoat || !a.group.visible) continue;
      const groundY = sampleHeight(a.x, a.z) + 1;
      if (Math.abs(groundY - a.y) < 2.0) {
        a.y = groundY;
      }
      a.group.position.set(a.x, a.y, a.z);
    }
  }

  public clearAll(): void {
    for (const actors of this.npcsByLandmark.values()) {
      for (const a of actors) {
        this.group.remove(a.group);
        disposeObject3D(a.group);
      }
    }
    this.npcsByLandmark.clear();

    for (const boats of this.boatsByLandmark.values()) {
      for (const b of boats) {
        this.group.remove(b.rig.group);
        disposeObject3D(b.rig.group);
      }
    }
    this.boatsByLandmark.clear();

    for (const actors of this.wildlifeByCell.values()) {
      for (const a of actors) {
        this.group.remove(a.group);
        disposeObject3D(a.group);
      }
    }
    this.wildlifeByCell.clear();
  }

  public dispose(): void {
    this.clearAll();
    for (const b of this.birds) {
      this.group.remove(b.group);
    }
    this.sharedGeoms.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
    if (this.sleepZzzTexture) {
      this.sleepZzzTexture.dispose();
      this.sleepZzzTexture = null;
    }
    if (this.questGlowTexture) {
      this.questGlowTexture.dispose();
      this.questGlowTexture = null;
    }
    if (this.questMarkerGeoms) {
      this.questMarkerGeoms.exclaimBar.dispose();
      this.questMarkerGeoms.exclaimDot.dispose();
      this.questMarkerGeoms.exclaimRing.dispose();
      this.questMarkerGeoms.questionHook.dispose();
      this.questMarkerGeoms.questionDot.dispose();
      this.questMarkerGeoms = null;
    }
  }
}

function buildingFrontPos(b: BuildingBlueprint): [number, number] {
  const dx = b.facing === 2 ? 1 : b.facing === 3 ? -1 : 0;
  const dz = b.facing === 0 ? 1 : b.facing === 1 ? -1 : 0;
  const dist = (b.facing < 2 ? Math.floor(b.depth / 2) : Math.floor(b.width / 2)) + 2;
  return [b.x + dx * dist, b.z + dz * dist];
}

function pickNpcHomeAndSocial(
  role: NpcRole,
  idx: number,
  spawnX: number,
  spawnZ: number,
  landmark: LandmarkDescriptor
): {
  insidePos: [number, number];
  doorPos: [number, number];
  baseY: number;
  socialPos: [number, number];
} {
  const buildings = landmark.buildings;
  const residential = buildings.filter(
    (b) => b.role === 'cottage' || b.role === 'townhouse'
  );

  // Match each role to their authentic home building!
  let homeBuilding: BuildingBlueprint | null = null;
  if (role === 'innkeeper') {
    homeBuilding = buildings.find((b) => b.role === 'inn') ?? null;
  } else if (role === 'priest') {
    homeBuilding = buildings.find((b) => b.role === 'church') ?? null;
  } else if (role === 'mayor') {
    homeBuilding = buildings.find((b) => b.role === 'village_hall') ?? null;
  } else if (role === 'baker') {
    homeBuilding = buildings.find((b) => b.role === 'bakery') ?? null;
  } else if (role === 'blacksmith') {
    homeBuilding = buildings.find((b) => b.role === 'armory') ?? null;
  } else if (role === 'carpenter') {
    homeBuilding = buildings.find((b) => b.role === 'carpenter') ?? null;
  } else if (role === 'farmer') {
    homeBuilding =
      residential[0] ?? buildings.find((b) => b.role === 'barn') ?? null;
  }

  if (!homeBuilding && residential.length > 0) {
    homeBuilding = residential[idx % residential.length];
  }
  if (!homeBuilding && buildings.length > 0) {
    homeBuilding = buildings[idx % buildings.length];
  }

  const insidePos: [number, number] = homeBuilding
    ? [homeBuilding.x, homeBuilding.z]
    : [spawnX, spawnZ];
  const doorPos: [number, number] = homeBuilding
    ? buildingFrontPos(homeBuilding)
    : [spawnX, spawnZ];
  const baseY = homeBuilding ? homeBuilding.baseY : landmark.baseY;

  // Evening gathering spot: around the village Inn if present, otherwise the lively town plaza!
  const inn = buildings.find((b) => b.role === 'inn');
  const socialCenter: [number, number] = inn
    ? buildingFrontPos(inn)
    : [landmark.centerX, landmark.centerZ];
  const angle = (idx * 1.49) % (Math.PI * 2);
  const spread = 2.6 + (idx % 3) * 1.45;
  const socialPos: [number, number] = [
    socialCenter[0] + Math.cos(angle) * spread,
    socialCenter[1] + Math.sin(angle) * spread,
  ];

  return { insidePos, doorPos, baseY, socialPos };
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function disposeObject3D(obj: THREE.Object3D): void {
  safeDisposeObject3D(obj);
}
