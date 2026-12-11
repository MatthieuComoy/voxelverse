import * as THREE from 'three';
import { SEA_LEVEL } from '../constants';
import {
  BiomeId,
  BuildingBlueprint,
  KingdomDescriptor,
  LandmarkDescriptor,
  NpcActivity,
  NpcIdentity,
  NpcRole,
  NpcSpawnBlueprint,
} from '../types';
import { generateNpcIdentity } from './dialogue';
import {
  buildBoarRig,
  buildCrabRig,
  buildDeerRig,
  buildFoxRig,
  buildGazelleRig,
  buildHumanoidRig,
  buildMountainGoatRig,
  buildRabbitRig,
  buildSheepRig,
  buildTortoiseRig,
  buildWolfRig,
  safeDisposeObject3D,
} from './microVoxelActors';
import { hash2D } from './noise';
import { WorldGenerator } from './worldGen';

function hexStringToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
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
}

type WildlifeKind =
  | 'sheep'
  | 'fox'
  | 'arctic_fox'
  | 'deer'
  | 'sakura_deer'
  | 'rabbit'
  | 'boar'
  | 'goat'
  | 'crab'
  | 'tortoise'
  | 'gazelle'
  | 'wolf';

interface WildlifeActor {
  kind: WildlifeKind;
  group: THREE.Group;
  legs: THREE.Object3D[];
  tail?: THREE.Object3D;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  pauseTimer: number;
  walkPhase: number;
  speed: number;
  radius: number;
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
  private readonly wildlifeByCell = new Map<string, WildlifeActor[]>();
  private readonly birds: SoaringBird[] = [];
  private talkingNpcId: string | null = null;

  private readonly sharedGeoms: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.initSoaringBirds();
  }

  public setTalkingNpcId(id: string | null): void {
    this.talkingNpcId = id;
  }

  public getNpcById(id: string): NpcActor | null {
    for (const actors of this.npcsByLandmark.values()) {
      for (const a of actors) {
        if (a.id === id) return a;
      }
    }
    return null;
  }

  public findNearestTalkableNpc(
    playerPos: THREE.Vector3,
    camYaw: number,
    maxDist = 5.6
  ): { actor: NpcActor; dist: number } | null {
    const fwdX = Math.sin(camYaw);
    const fwdZ = -Math.cos(camYaw);
    let best: NpcActor | null = null;
    let bestDist = maxDist;
    let bestScore = Infinity;

    for (const actors of this.npcsByLandmark.values()) {
      for (const a of actors) {
        if (!a.group.visible) continue;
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
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.8 });
    const wingTipMat = new THREE.MeshStandardMaterial({ color: 0x3b4554, roughness: 0.85 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xe8a43a, roughness: 0.7 });
    this.sharedMats.push(bodyMat, wingTipMat, beakMat);

    const bodyGeo = new THREE.BoxGeometry(0.32, 0.22, 0.85);
    const wingGeo = new THREE.BoxGeometry(0.95, 0.08, 0.36);
    const beakGeo = new THREE.BoxGeometry(0.12, 0.1, 0.22);
    this.sharedGeoms.push(bodyGeo, wingGeo, beakGeo);

    for (let i = 0; i < 14; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.set(0, -0.02, 0.5);

      const leftWing = new THREE.Group();
      leftWing.position.set(-0.14, 0.04, 0.05);
      const lwMesh = new THREE.Mesh(wingGeo, wingTipMat);
      lwMesh.position.set(-0.46, 0, 0);
      leftWing.add(lwMesh);

      const rightWing = new THREE.Group();
      rightWing.position.set(0.14, 0.04, 0.05);
      const rwMesh = new THREE.Mesh(wingGeo, wingTipMat);
      rwMesh.position.set(0.46, 0, 0);
      rightWing.add(rwMesh);

      grp.add(body, beak, leftWing, rightWing);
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

  public syncLandmarks(activeLandmarks: LandmarkDescriptor[], worldGen: WorldGenerator): void {
    const keepIds = new Set<string>();
    for (const lm of activeLandmarks) {
      keepIds.add(lm.id);
      if (!this.npcsByLandmark.has(lm.id)) {
        const kingdom =
          worldGen.kingdoms.getKingdomById(lm.kingdomId) ??
          worldGen.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
        const actors: NpcActor[] = [];
        for (let i = 0; i < lm.npcs.length; i++) {
          const spec = lm.npcs[i];
          const actor = this.createNpc(spec, i, worldGen.seed + lm.seedOffset, worldGen, kingdom, lm);
          this.group.add(actor.group);
          actors.push(actor);
        }
        this.npcsByLandmark.set(lm.id, actors);
      }
    }

    for (const [id, actors] of this.npcsByLandmark.entries()) {
      if (!keepIds.has(id)) {
        for (const a of actors) {
          this.group.remove(a.group);
          disposeObject3D(a.group);
        }
        this.npcsByLandmark.delete(id);
      }
    }
  }

  public syncWildlifeAround(playerPos: THREE.Vector3, worldGen: WorldGenerator): void {
    const cellSize = 48;
    const pcx = Math.floor(playerPos.x / cellSize);
    const pcz = Math.floor(playerPos.z / cellSize);
    const keep = new Set<string>();

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = `${cx},${cz}`;
        keep.add(key);

        if (!this.wildlifeByCell.has(key)) {
          const actors = this.spawnWildlifeInCell(cx, cz, cellSize, worldGen);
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
    if (roll < 0.28) return [];

    const wx = cx * cellSize + Math.floor(hash2D(cx, cz, worldGen.seed + 11) * (cellSize - 10)) + 5;
    const wz = cz * cellSize + Math.floor(hash2D(cx + 5, cz - 9, worldGen.seed + 22) * (cellSize - 10)) + 5;
    const col = worldGen.sampleColumn(wx, wz);

    const isCoast = col.biome === BiomeId.COASTAL_SHORE;
    if (
      col.biome === BiomeId.OPEN_SEA ||
      col.biome === BiomeId.CAVERN_DEPTHS ||
      col.height <= (isCoast ? SEA_LEVEL : SEA_LEVEL + 1) ||
      col.height > 84 ||
      col.landmarkBlend > 0.35
    ) {
      return [];
    }

    // Pick authentic biome-native wildlife species & natural herd sizes!
    const pick = hash2D(cx * 31 + 11, cz * 17 + 29, worldGen.seed + 911);
    let kind: WildlifeKind = 'sheep';
    let count = 2;

    switch (col.biome) {
      case BiomeId.COASTAL_SHORE:
        kind = 'crab';
        count = 2 + Math.floor(pick * 2);
        break;
      case BiomeId.GRASSY_PLAINS:
        if (pick < 0.58) {
          kind = 'sheep';
          count = 2 + Math.floor(roll * 2);
        } else {
          kind = 'rabbit';
          count = 2 + Math.floor(roll * 2);
        }
        break;
      case BiomeId.RIVER_VALLEY:
        if (pick < 0.36) {
          kind = 'tortoise';
          count = 1 + Math.floor(roll * 2);
        } else if (pick < 0.72) {
          kind = 'rabbit';
          count = 2;
        } else {
          kind = 'deer';
          count = 2;
        }
        break;
      case BiomeId.DENSE_FOREST:
        if (pick < 0.42) {
          kind = 'deer';
          count = 1 + Math.floor(roll * 2);
        } else if (pick < 0.74) {
          kind = 'boar';
          count = 1 + Math.floor(roll * 2);
        } else {
          kind = 'fox';
          count = 1;
        }
        break;
      case BiomeId.AUTUMN_WOODS:
        if (pick < 0.4) {
          kind = 'fox';
          count = 1 + (roll > 0.75 ? 1 : 0);
        } else if (pick < 0.74) {
          kind = 'deer';
          count = 2;
        } else {
          kind = 'boar';
          count = 1 + Math.floor(roll * 2);
        }
        break;
      case BiomeId.PINE_TAIGA:
        if (pick < 0.42) {
          kind = 'wolf';
          count = 1 + (roll > 0.65 ? 1 : 0);
        } else if (pick < 0.75) {
          kind = 'deer';
          count = 2;
        } else {
          kind = 'rabbit';
          count = 2;
        }
        break;
      case BiomeId.BLOSSOM_GROVE:
        if (pick < 0.56) {
          kind = 'sakura_deer';
          count = 2;
        } else {
          kind = 'rabbit';
          count = 2 + Math.floor(roll * 2);
        }
        break;
      case BiomeId.SUNBAKED_SAVANNA:
        if (pick < 0.62) {
          kind = 'gazelle';
          count = 2 + Math.floor(roll * 2);
        } else {
          kind = 'tortoise';
          count = 1 + Math.floor(roll * 2);
        }
        break;
      case BiomeId.ROCKY_MOUNTAINS:
        kind = 'goat';
        count = 1 + Math.floor(roll * 2);
        break;
      case BiomeId.ALPINE_PEAKS:
        if (pick < 0.45) {
          kind = 'goat';
          count = 1 + Math.floor(roll * 2);
        } else if (pick < 0.8) {
          kind = 'arctic_fox';
          count = 1 + (roll > 0.7 ? 1 : 0);
        } else {
          kind = 'rabbit';
          count = 2;
        }
        break;
      default:
        kind = 'sheep';
        count = 2;
        break;
    }

    const actors: WildlifeActor[] = [];
    for (let i = 0; i < count; i++) {
      // Spread spawn points cleanly in a small ring so animals never start overlapped
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + pick * Math.PI;
      const dist = count === 1 ? 0 : 1.8 + hash2D(wx + i * 5, wz + i * 7, worldGen.seed) * 3.8;
      const sx = wx + Math.cos(angle) * dist;
      const sz = wz + Math.sin(angle) * dist;
      const sample = worldGen.sampleColumn(sx, sz);
      const sy = sample.height + 1;
      if (sy <= (isCoast ? SEA_LEVEL : SEA_LEVEL + 1)) continue;

      const actor = this.createWildlife(kind, col.biome, sx, sy, sz);
      this.group.add(actor.group);
      actors.push(actor);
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
    const y = Math.max(spec.baseY + 1, worldGen.sampleColumn(Math.round(x), Math.round(z)).height + 1);
    const role = spec.role;
    const identity = generateNpcIdentity(role, landmark, idx, worldGen.seed, kingdom);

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
    };
  }

  private createWildlife(
    kind: WildlifeKind,
    biome: BiomeId,
    x: number,
    y: number,
    z: number
  ): WildlifeActor {
    const seed = Math.abs(Math.floor(x * 17 + z * 31)) + kind.length * 19;
    let group: THREE.Group;
    let legs: THREE.Object3D[];
    let tail: THREE.Object3D | undefined;
    let speed = 1.6;
    let radius = 0.55;

    switch (kind) {
      case 'sheep': {
        const rig = buildSheepRig(seed);
        group = rig.group;
        legs = rig.legs;
        speed = 1.45;
        radius = 0.58;
        break;
      }
      case 'fox': {
        const rig = buildFoxRig(seed, 'russet');
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 2.6;
        radius = 0.45;
        break;
      }
      case 'arctic_fox': {
        const rig = buildFoxRig(seed, 'arctic');
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 2.7;
        radius = 0.45;
        break;
      }
      case 'deer': {
        const rig = buildDeerRig(seed, 'woodland');
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 2.35;
        radius = 0.62;
        break;
      }
      case 'sakura_deer': {
        const rig = buildDeerRig(seed, 'sakura');
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 2.25;
        radius = 0.62;
        break;
      }
      case 'rabbit': {
        const variant =
          biome === BiomeId.ALPINE_PEAKS || biome === BiomeId.PINE_TAIGA
            ? 'snow'
            : biome === BiomeId.BLOSSOM_GROVE
              ? 'blossom'
              : 'meadow';
        const rig = buildRabbitRig(seed, variant);
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 2.4;
        radius = 0.34;
        break;
      }
      case 'boar': {
        const rig = buildBoarRig(seed);
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 1.85;
        radius = 0.55;
        break;
      }
      case 'goat': {
        const rig = buildMountainGoatRig(seed);
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 1.9;
        radius = 0.56;
        break;
      }
      case 'crab': {
        const rig = buildCrabRig(seed);
        group = rig.group;
        legs = rig.legs;
        speed = 1.35;
        radius = 0.36;
        break;
      }
      case 'tortoise': {
        const rig = buildTortoiseRig(seed);
        group = rig.group;
        legs = rig.legs;
        speed = 0.62;
        radius = 0.45;
        break;
      }
      case 'gazelle': {
        const rig = buildGazelleRig(seed);
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 3.0;
        radius = 0.56;
        break;
      }
      case 'wolf': {
        const rig = buildWolfRig(seed);
        group = rig.group;
        legs = rig.legs;
        tail = rig.tail;
        speed = 2.75;
        radius = 0.54;
        break;
      }
    }

    group.position.set(x, y, z);

    return {
      kind,
      group,
      legs,
      tail,
      homeX: x,
      homeZ: z,
      x,
      y,
      z,
      targetX: x,
      targetZ: z,
      yaw: Math.random() * Math.PI * 2,
      pauseTimer: 0.8 + Math.random() * 2.8,
      walkPhase: Math.random() * Math.PI * 2,
      speed,
      radius,
    };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    sampleHeight: (x: number, z: number) => number,
    timeOfDay: number,
    nightFactor: number,
    onVillagerGreet?: () => void
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const hour = ((timeOfDay % 1) + 1) % 1 * 24;
    const showLanterns = nightFactor > 0.24;

    // 1. Update peaceful landmark NPCs with real homes & 24-hour daily schedules!
    const nowMs = performance.now();
    for (const actors of this.npcsByLandmark.values()) {
      for (const v of actors) {
        if (v.greetCooldown > 0) v.greetCooldown = Math.max(0, v.greetCooldown - safeDt);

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

        // Warm handheld lantern when outside at dusk/night!
        v.lanternGroup.visible = showLanterns && !v.isIndoors;
        v.lanternMat.emissiveIntensity = 0.4 + nightFactor * 2.15;

        const distToPlayer = Math.hypot(playerPos.x - v.x, playerPos.z - v.z);
        const isTalking = this.talkingNpcId === v.id;

        // If asleep inside their home at night, rest calmly indoors (hidden if far, resting gently inside if player peeks in)
        if (desiredActivity === 'sleeping') {
          const distHomeIn = Math.hypot(v.homeInsidePos[0] - v.x, v.homeInsidePos[1] - v.z);
          if (v.isIndoors || distHomeIn < 1.15) {
            v.isIndoors = true;
            v.x = v.homeInsidePos[0];
            v.z = v.homeInsidePos[1];
            v.y = v.homeBaseY + 1;
            v.group.position.set(v.x, v.y, v.z);
            v.lanternGroup.visible = false;
            // Visible only when player steps right up to their cottage/home
            v.group.visible = distToPlayer < 14;
            if (isTalking) {
              const lookYaw = Math.atan2(playerPos.x - v.x, playerPos.z - v.z);
              v.yaw = dampAngle(v.yaw, lookYaw, 7, safeDt);
              v.group.rotation.y = v.yaw;
            }
            v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, safeDt);
            v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, safeDt);
            v.leftArm.rotation.x = THREE.MathUtils.damp(v.leftArm.rotation.x, 0, 8, safeDt);
            v.rightArm.rotation.x = THREE.MathUtils.damp(v.rightArm.rotation.x, 0, 8, safeDt);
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
            this.stepNpcToward(v, homeTarget[0], homeTarget[1], safeDt, sampleHeight, showLanterns, actors);
            continue;
          }
        } else if (v.isIndoors) {
          // Morning wake-up: step out from inside home to the front doorway!
          v.group.visible = true;
          const distDoor = Math.hypot(v.homeDoorPos[0] - v.x, v.homeDoorPos[1] - v.z);
          if (distDoor < 1.1) {
            v.isIndoors = false;
          } else {
            this.stepNpcToward(v, v.homeDoorPos[0], v.homeDoorPos[1], safeDt, sampleHeight, showLanterns, actors);
            continue;
          }
        } else {
          v.group.visible = true;
        }

        // Pause & wave attentively when player approaches or chats
        if (isTalking || distToPlayer < 5.6) {
          if (!isTalking && v.greetCooldown <= 0) {
            v.greetCooldown = 14;
            onVillagerGreet?.();
          }
          const lookYaw = Math.atan2(playerPos.x - v.x, playerPos.z - v.z);
          v.yaw = dampAngle(v.yaw, lookYaw, isTalking ? 8.5 : 4.5, safeDt);
          v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, safeDt);
          v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, safeDt);
          v.leftArm.rotation.x = THREE.MathUtils.damp(
            v.leftArm.rotation.x,
            showLanterns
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
            v.role === 'guard' ? -0.06 : -0.38 + Math.sin(nowMs * 0.005) * 0.16,
            6,
            safeDt
          );
          v.group.rotation.y = v.yaw;
          continue;
        }

        // Evening socializing at the village Inn or Town Plaza!
        if (desiredActivity === 'socializing') {
          const distSoc = Math.hypot(v.socialPos[0] - v.x, v.socialPos[1] - v.z);
          if (distSoc > 1.8) {
            this.stepNpcToward(v, v.socialPos[0], v.socialPos[1], safeDt, sampleHeight, showLanterns, actors);
          } else {
            // Relaxed evening gathering & friendly chatting motion
            const centerYaw = Math.atan2(v.landmark.centerX - v.x, v.landmark.centerZ - v.z);
            v.yaw = dampAngle(v.yaw, centerYaw, 3.5, safeDt);
            v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, safeDt);
            v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, safeDt);
            v.leftArm.rotation.x = THREE.MathUtils.damp(
              v.leftArm.rotation.x,
              showLanterns ? -0.72 : 0,
              7,
              safeDt
            );
            v.rightArm.rotation.x = THREE.MathUtils.damp(
              v.rightArm.rotation.x,
              -0.16 + Math.sin(nowMs * 0.0038 + v.walkPhase) * 0.14,
              6,
              safeDt
            );
            v.group.rotation.y = v.yaw;
          }
          continue;
        }

        // Daytime work / Guard patrol loop along workplace waypoints
        if (v.pauseTimer > 0) {
          v.pauseTimer -= safeDt;
          v.leftLeg.rotation.x = THREE.MathUtils.damp(v.leftLeg.rotation.x, 0, 8, safeDt);
          v.rightLeg.rotation.x = THREE.MathUtils.damp(v.rightLeg.rotation.x, 0, 8, safeDt);
          v.leftArm.rotation.x = THREE.MathUtils.damp(
            v.leftArm.rotation.x,
            showLanterns ? -0.72 : 0,
            8,
            safeDt
          );
          const idleRightArm =
            v.role === 'blacksmith' || v.role === 'carpenter'
              ? -0.38 + Math.sin(nowMs * 0.0065 + v.walkPhase) * 0.28
              : v.role === 'guard'
                ? -0.08
                : 0;
          v.rightArm.rotation.x = THREE.MathUtils.damp(v.rightArm.rotation.x, idleRightArm, 8, safeDt);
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
          v.pauseTimer =
            v.role === 'baker' || v.role === 'blacksmith' || v.role === 'carpenter'
              ? 3.2 + Math.random() * 4.2
              : 2.0 + Math.random() * 3.5;
          continue;
        }

        this.stepNpcToward(v, wp[0], wp[1], safeDt, sampleHeight, showLanterns, actors);
      }

      // Hard pairwise collision separation pass so villagers never clip or stack into each other!
      this.resolveNpcCollisions(actors, playerPos, sampleHeight);
    }

    // 2. Update biome-specific wildlife with authentic species movement & herd separation
    for (const actors of this.wildlifeByCell.values()) {
      for (const w of actors) {
        if (w.pauseTimer > 0) {
          w.pauseTimer -= safeDt;
          for (const l of w.legs) {
            l.rotation.x = THREE.MathUtils.damp(l.rotation.x, 0, 8, safeDt);
            l.rotation.z = THREE.MathUtils.damp(l.rotation.z, 0, 8, safeDt);
          }
          if (w.tail) {
            w.tail.rotation.y = Math.sin(nowMs * 0.004 + w.walkPhase) * 0.25;
          }
          continue;
        }

        const dx = w.targetX - w.x;
        const dz = w.targetZ - w.z;
        const d = Math.hypot(dx, dz);

        if (d < 1.0) {
          const ang = Math.random() * Math.PI * 2;
          const dist = w.kind === 'crab' || w.kind === 'tortoise' ? 2.5 + Math.random() * 4.5 : 4 + Math.random() * 9;
          const candX = w.homeX + Math.cos(ang) * dist;
          const candZ = w.homeZ + Math.sin(ang) * dist;
          const minH = w.kind === 'crab' ? SEA_LEVEL : SEA_LEVEL + 1;
          if (sampleHeight(candX, candZ) > minH) {
            w.targetX = candX;
            w.targetZ = candZ;
          }
          w.pauseTimer =
            w.kind === 'sheep' || w.kind === 'tortoise'
              ? 2.4 + Math.random() * 4.2
              : w.kind === 'rabbit' || w.kind === 'crab'
                ? 0.9 + Math.random() * 2.0
                : 1.4 + Math.random() * 2.8;
          continue;
        }

        const nx = dx / d;
        const nz = dz / d;
        const nextX = w.x + nx * w.speed * safeDt;
        const nextZ = w.z + nz * w.speed * safeDt;
        const groundH = sampleHeight(nextX, nextZ);
        if (groundH <= (w.kind === 'crab' ? SEA_LEVEL - 0.5 : SEA_LEVEL)) {
          w.pauseTimer = 1.0;
          w.targetX = w.homeX;
          w.targetZ = w.homeZ;
          continue;
        }

        w.x = nextX;
        w.z = nextZ;
        w.y = THREE.MathUtils.damp(w.y, groundH + 1, 10, safeDt);

        // Authentic species gaits!
        if (w.kind === 'crab') {
          // Crabs scuttle sideways!
          w.yaw = dampAngle(w.yaw, Math.atan2(nx, nz) + Math.PI * 0.5, 8, safeDt);
          w.walkPhase += safeDt * 13.0;
          const sc = Math.sin(w.walkPhase) * 0.35;
          w.legs[0].rotation.z = sc;
          w.legs[3].rotation.z = sc;
          w.legs[1].rotation.z = -sc;
          w.legs[2].rotation.z = -sc;
          w.group.position.set(w.x, w.y, w.z);
        } else if (w.kind === 'rabbit') {
          // Rabbits bound forward with cute vertical hops!
          w.yaw = dampAngle(w.yaw, Math.atan2(nx, nz), 8, safeDt);
          w.walkPhase += safeDt * 10.5;
          const hop = Math.abs(Math.sin(w.walkPhase)) * 0.28;
          const s = Math.sin(w.walkPhase) * 0.65;
          w.legs[0].rotation.x = s;
          w.legs[1].rotation.x = s;
          w.legs[2].rotation.x = -s;
          w.legs[3].rotation.x = -s;
          w.group.position.set(w.x, w.y + hop, w.z);
        } else {
          w.yaw = dampAngle(w.yaw, Math.atan2(nx, nz), 6, safeDt);
          const cadence =
            w.kind === 'tortoise'
              ? 3.2
              : w.kind === 'fox' || w.kind === 'arctic_fox' || w.kind === 'wolf' || w.kind === 'gazelle'
                ? 9.2
                : 6.0;
          w.walkPhase += safeDt * cadence;
          const amp = w.kind === 'tortoise' ? 0.32 : 0.56;
          const s = Math.sin(w.walkPhase) * amp;
          w.legs[0].rotation.x = s;
          w.legs[3].rotation.x = s;
          w.legs[1].rotation.x = -s;
          w.legs[2].rotation.x = -s;
          if (w.tail) {
            w.tail.rotation.y = Math.sin(w.walkPhase * 0.7) * 0.25;
          }
          w.group.position.set(w.x, w.y, w.z);
        }

        w.group.rotation.y = w.yaw;
      }

      // Keep herd wildlife spaced comfortably so animals never overlap inside one another
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        for (let j = i + 1; j < actors.length; j++) {
          const b = actors[j];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const minDist = a.radius + b.radius + 0.15;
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

      b.group.position.set(bx, by, bz);
      b.group.rotation.y = Math.atan2(tx, tz);
      b.group.rotation.z = -dirSign * 0.24;

      // Lazy glide with occasional gentle wing flaps
      const flapCycle = Math.sin(b.flapPhase * 0.25) > 0.35 ? Math.sin(b.flapPhase) * 0.52 : 0.1;
      b.leftWing.rotation.z = flapCycle;
      b.rightWing.rotation.z = -flapCycle;
    }
  }

  private stepNpcToward(
    v: NpcActor,
    tx: number,
    tz: number,
    dt: number,
    sampleHeight: (x: number, z: number) => number,
    carryingLantern: boolean,
    peers: NpcActor[]
  ): void {
    const dx = tx - v.x;
    const dz = tz - v.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return;
    let dirX = dx / d;
    let dirZ = dz / d;

    // Smooth steering avoidance around other outdoor villagers so they sidestep gracefully!
    if (!v.isIndoors) {
      let avoidX = 0;
      let avoidZ = 0;
      const avoidRange = 1.75;
      for (const other of peers) {
        if (other === v || other.isIndoors || !other.group.visible) continue;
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

    v.x += dirX * v.speed * dt;
    v.z += dirZ * v.speed * dt;
    const targetY = v.isIndoors ? v.homeBaseY + 1 : sampleHeight(v.x, v.z) + 1;
    v.y = THREE.MathUtils.damp(v.y, targetY, 10, dt);
    v.yaw = dampAngle(v.yaw, Math.atan2(dirX, dirZ), 7, dt);

    v.walkPhase += dt * 6.5;
    const swing = Math.sin(v.walkPhase) * 0.55;
    v.leftLeg.rotation.x = swing;
    v.rightLeg.rotation.x = -swing;
    v.leftArm.rotation.x = carryingLantern ? -0.7 : -swing * 0.7;
    v.rightArm.rotation.x = v.role === 'guard' ? -0.1 : swing * 0.7;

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
        if (a.isIndoors || !a.group.visible) continue;
        const aLocked = this.talkingNpcId === a.id;

        for (let j = i + 1; j < actors.length; j++) {
          const b = actors[j];
          if (b.isIndoors || !b.group.visible) continue;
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
      if (a.isIndoors || !a.group.visible) continue;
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
