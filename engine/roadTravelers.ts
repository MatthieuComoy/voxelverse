import * as THREE from 'three';
import { ENTITY_LOAD_RADIUS, ENTITY_UNLOAD_RADIUS, SEA_LEVEL } from '../constants';
import {
  KingdomDescriptor,
  LandmarkDescriptor,
  NpcIdentity,
  RoadSegment,
} from '../types';
import { generateRoadLeaderIdentity } from './dialogue';
import { distanceToMeanderingRoad, sampleMeanderingRoadPoint } from './landmarks';
import {
  buildHumanoidRig,
  buildPackDonkeyRig,
  safeDisposeObject3D,
} from './microVoxelActors';
import { hash2D } from './noise';
import { WorldGenerator } from './worldGen';

interface RoadCompanion {
  kind: 'human' | 'donkey';
  group: THREE.Group;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  legs?: THREE.Object3D[];
  tail?: THREE.Object3D;
  lanternGroup?: THREE.Group;
  lanternMat?: THREE.MeshStandardMaterial;
  followOffset: number; // meters behind leader
  lateralOffset: number; // meters left/right of centerline
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
}

export interface RoadParty {
  id: string;
  partyKind: 'merchant' | 'explorer';
  road: RoadSegment;
  roadKey: string;
  originLandmark: LandmarkDescriptor;
  destLandmark: LandmarkDescriptor;
  kingdom: KingdomDescriptor;
  leaderIdentity: NpcIdentity;
  t: number; // progress along road [0.07 .. 0.93]
  dir: 1 | -1;
  speed: number; // meters/sec
  restTimer: number; // pauses briefly at town ends or scenic vista stops
  greetCooldown: number;
  companions: RoadCompanion[];
}

export interface TalkableRoadActor {
  id: string;
  identity: NpcIdentity;
  landmark: LandmarkDescriptor;
  x: number;
  y: number;
  z: number;
}

function hexStringToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

function makeRoadKey(r: RoadSegment): string {
  return r.ax < r.bx || (r.ax === r.bx && r.az < r.bz)
    ? `${r.ax},${r.az}_${r.bx},${r.bz}`
    : `${r.bx},${r.bz}_${r.ax},${r.az}`;
}

/**
 * Populates Royal Highways and Country Lanes with living traveling parties:
 * - Merchant Caravans: Caravan Master + loaded Pack Donkey + Escort Guard
 * - Explorer Parties: Pathfinder Scout + Road Scholar + Wayfarer Companion
 * Parties follow exact meandering road centerlines, light lanterns at dusk,
 * rest briefly when arriving in settlements, and pause courteously to chat with the player.
 */
export class RoadTravelerSystem {
  public readonly group = new THREE.Group();

  private readonly partiesByRoad = new Map<string, RoadParty>();
  private talkingActorId: string | null = null;
  private syncAccum = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  public setTalkingActorId(id: string | null): void {
    this.talkingActorId = id;
  }

  public getLeaderById(id: string): TalkableRoadActor | null {
    for (const p of this.partiesByRoad.values()) {
      if (p.leaderIdentity.id === id) {
        const leader = p.companions[0];
        return {
          id: p.leaderIdentity.id,
          identity: p.leaderIdentity,
          landmark: p.dir === 1 ? p.destLandmark : p.originLandmark,
          x: leader.x,
          y: leader.y,
          z: leader.z,
        };
      }
    }
    return null;
  }

  public findNearestTalkableLeader(
    playerPos: THREE.Vector3,
    camYaw: number,
    maxDist = 5.8
  ): { actor: TalkableRoadActor; dist: number } | null {
    const fwdX = Math.sin(camYaw);
    const fwdZ = Math.cos(camYaw);
    let best: TalkableRoadActor | null = null;
    let bestDist = maxDist;
    let bestScore = Infinity;

    for (const p of this.partiesByRoad.values()) {
      const leader = p.companions[0];
      if (!leader) continue;
      const dx = leader.x - playerPos.x;
      const dy = Math.abs(leader.y - playerPos.y);
      const dz = leader.z - playerPos.z;
      if (dy > 3.5) continue;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist) continue;
      const dot = dist > 0.05 ? (dx * fwdX + dz * fwdZ) / dist : 1;
      const score = dist - dot * 1.1;
      if (score < bestScore) {
        bestScore = score;
        bestDist = dist;
        best = {
          id: p.leaderIdentity.id,
          identity: p.leaderIdentity,
          landmark: p.dir === 1 ? p.destLandmark : p.originLandmark,
          x: leader.x,
          y: leader.y,
          z: leader.z,
        };
      }
    }
    return best ? { actor: best, dist: bestDist } : null;
  }

  public syncAroundPlayer(
    dt: number,
    playerPos: THREE.Vector3,
    worldGen: WorldGenerator
  ): void {
    this.syncAccum += dt;
    if (this.syncAccum < 1.6) return;
    this.syncAccum = 0;

    const roads = worldGen.landmarks.getNearbyRoads(playerPos.x, playerPos.z);
    const nearbyLandmarks = worldGen.landmarks.getNearbyLandmarks(playerPos.x, playerPos.z, 1);
    const keepKeys = new Set<string>();

    for (const road of roads) {
      const roadLen = Math.hypot(road.bx - road.ax, road.bz - road.az);
      if (roadLen < 90) continue;

      const key = makeRoadKey(road);
      const existing = this.partiesByRoad.get(key);
      if (existing) {
        const leader = existing.companions[0];
        const leaderDist = leader
          ? Math.hypot(leader.x - playerPos.x, leader.z - playerPos.z)
          : Infinity;
        if (leaderDist <= ENTITY_UNLOAD_RADIUS || existing.leaderIdentity.id === this.talkingActorId) {
          keepKeys.add(key);
        }
        continue;
      }

      // Only consider roads whose actual curving/switchback path passes within 200m of the player
      const roadDist = distanceToMeanderingRoad(playerPos.x, playerPos.z, road);
      if (roadDist > ENTITY_LOAD_RADIUS) continue;

      // Verify the party's deterministic spawn point along the road is within 200m before instantiating!
      const startT = 0.18 + hash2D(road.ax, road.az, worldGen.seed + 401) * 0.64;
      const startPt = sampleMeanderingRoadPoint(road, startT);
      if (Math.hypot(startPt.x - playerPos.x, startPt.z - playerPos.z) > ENTITY_LOAD_RADIUS) {
        continue;
      }

      // Spawn a deterministic party on ~78% of nearby roads (more frequent on royal highways!)
      const roll = hash2D(road.ax * 0.07, road.bz * 0.07, worldGen.seed + 913);
      if (road.tier === 'country' && roll < 0.25) continue;

      const partyKind: 'merchant' | 'explorer' =
        road.tier === 'royal'
          ? roll > 0.36
            ? 'merchant'
            : 'explorer'
          : roll > 0.62
            ? 'merchant'
            : 'explorer';

      const originLm = this.findNearestLandmarkToPoint(road.ax, road.az, nearbyLandmarks);
      const destLm = this.findNearestLandmarkToPoint(road.bx, road.bz, nearbyLandmarks);
      if (!originLm || !destLm) continue;

      const party = this.createParty(key, partyKind, road, originLm, destLm, worldGen);
      this.partiesByRoad.set(key, party);
      keepKeys.add(key);
    }

    // Despawn road parties beyond 220m cleanly
    for (const [key, party] of this.partiesByRoad.entries()) {
      if (!keepKeys.has(key) && party.leaderIdentity.id !== this.talkingActorId) {
        for (const c of party.companions) {
          this.group.remove(c.group);
          disposeObject3D(c.group);
        }
        this.partiesByRoad.delete(key);
      }
    }
  }

  private findNearestLandmarkToPoint(
    x: number,
    z: number,
    landmarks: LandmarkDescriptor[]
  ): LandmarkDescriptor | null {
    let best: LandmarkDescriptor | null = null;
    let bestD = Infinity;
    for (const lm of landmarks) {
      if (
        lm.kind === 'ruins' ||
        lm.kind === 'lighthouse' ||
        lm.kind === 'observatory' ||
        lm.kind === 'shrine' ||
        lm.kind === 'stone_circle' ||
        lm.kind === 'biome_poi'
      ) {
        continue;
      }
      const d = Math.hypot(lm.centerX - x, lm.centerZ - z);
      if (d < bestD) {
        bestD = d;
        best = lm;
      }
    }
    return best;
  }

  private createParty(
    roadKey: string,
    partyKind: 'merchant' | 'explorer',
    road: RoadSegment,
    originLandmark: LandmarkDescriptor,
    destLandmark: LandmarkDescriptor,
    worldGen: WorldGenerator
  ): RoadParty {
    const startT = 0.18 + hash2D(road.ax, road.az, worldGen.seed + 401) * 0.64;
    const dir: 1 | -1 = hash2D(road.bx, road.bz, worldGen.seed + 409) > 0.5 ? 1 : -1;
    const kingdom =
      worldGen.kingdoms.getKingdomById(originLandmark.kingdomId) ??
      worldGen.kingdoms.getKingdomAt(road.ax, road.az);

    const fromName = dir === 1 ? originLandmark.name : destLandmark.name;
    const toName = dir === 1 ? destLandmark.name : originLandmark.name;

    const originBiome = worldGen.sampleColumn(
      Math.round(originLandmark.centerX),
      Math.round(originLandmark.centerZ)
    ).biome;
    const leaderIdentity = generateRoadLeaderIdentity(
      partyKind,
      roadKey,
      originLandmark,
      fromName,
      toName,
      worldGen.seed,
      kingdom,
      originBiome
    );

    const companions: RoadCompanion[] = [];
    const kPrimary = hexStringToNumber(kingdom.primaryHex);
    const kSecondary = hexStringToNumber(kingdom.secondaryHex);

    if (partyKind === 'merchant') {
      // 1. Caravan Master (lead)
      companions.push(
        this.createHumanTraveler('merchant', kPrimary, kSecondary, 0, 0, true)
      );
      // 2. Loaded Pack Donkey trotting right behind
      companions.push(this.createPackDonkey(kPrimary, kSecondary, 2.35, 0.25));
      // 3. Armored Caravan Escort Guard bringing up the rear
      companions.push(
        this.createHumanTraveler('escort', kPrimary, kSecondary, 4.6, -0.35, true)
      );
    } else {
      // 1. Pathfinder Scout (lead)
      companions.push(
        this.createHumanTraveler('scout', kPrimary, kSecondary, 0, 0, true)
      );
      // 2. Road Scholar / Cartographer
      companions.push(
        this.createHumanTraveler('scholar', kPrimary, kSecondary, 2.25, 0.65, true)
      );
      // 3. Optional Wayfarer Companion on ~65% of explorer parties
      if (hash2D(road.ax + 11, road.bz - 7, worldGen.seed + 613) > 0.35) {
        companions.push(
          this.createHumanTraveler('wayfarer', kPrimary, kSecondary, 3.6, -0.6, false)
        );
      }
    }

    // Place every member cleanly along the road initially
    for (const c of companions) {
      const sample = this.sampleCompanionSpot(road, startT, dir, c.followOffset, c.lateralOffset);
      const h = worldGen.sampleColumn(Math.round(sample.x), Math.round(sample.z)).height + 1;
      c.x = sample.x;
      c.y = Math.max(SEA_LEVEL + 1, h);
      c.z = sample.z;
      c.yaw = Math.atan2(sample.dx * dir, sample.dz * dir);
      c.group.position.set(c.x, c.y, c.z);
      c.group.rotation.y = c.yaw;
      this.group.add(c.group);
    }

    return {
      id: leaderIdentity.id,
      partyKind,
      road,
      roadKey,
      originLandmark,
      destLandmark,
      kingdom,
      leaderIdentity,
      t: startT,
      dir,
      speed: partyKind === 'merchant' ? 2.15 : 2.65,
      restTimer: 0,
      greetCooldown: 0,
      companions,
    };
  }

  private sampleCompanionSpot(
    road: RoadSegment,
    t: number,
    dir: 1 | -1,
    followOffset: number,
    lateralOffset: number
  ): { x: number; z: number; dx: number; dz: number } {
    const base = sampleMeanderingRoadPoint(road, t);
    const dtOffset = (followOffset / Math.max(40, base.length)) * dir;
    const ct = Math.max(0.04, Math.min(0.96, t - dtOffset));
    const pt = sampleMeanderingRoadPoint(road, ct);
    const perpX = -pt.dz;
    const perpZ = pt.dx;
    return {
      x: pt.x + perpX * lateralOffset,
      z: pt.z + perpZ * lateralOffset,
      dx: pt.dx,
      dz: pt.dz,
    };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    sampleHeight: (x: number, z: number) => number,
    nightFactor: number,
    onPartyGreet?: (personality?: NpcIdentity['personality'], voiceSeed?: number) => void,
    onPassingHoofStep?: (distanceScale: number) => void
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const nowMs = performance.now();
    const showLanterns = nightFactor > 0.22;

    for (const p of this.partiesByRoad.values()) {
      if (p.greetCooldown > 0) p.greetCooldown = Math.max(0, p.greetCooldown - safeDt);
      const leader = p.companions[0];
      if (!leader) continue;

      const distToPlayer = Math.hypot(playerPos.x - leader.x, playerPos.z - leader.z);
      const isTalking = this.talkingActorId === p.leaderIdentity.id;

      // Hard 200m character culling: hide & pause road parties past 200m
      if (!isTalking && distToPlayer > ENTITY_LOAD_RADIUS) {
        for (const c of p.companions) {
          c.group.visible = false;
        }
        continue;
      }
      for (const c of p.companions) {
        c.group.visible = true;
      }

      const shouldPauseForPlayer = isTalking || distToPlayer < 5.2;

      if (shouldPauseForPlayer) {
        if (!isTalking && p.greetCooldown <= 0) {
          p.greetCooldown = 16;
          onPartyGreet?.(p.leaderIdentity.personality, p.leaderIdentity.voiceSeed);
        }
      } else if (p.restTimer > 0) {
        p.restTimer -= safeDt;
      } else {
        // Advance smoothly along the real curving road
        const base = sampleMeanderingRoadPoint(p.road, p.t);
        const dtStep = (p.speed * safeDt) / Math.max(40, base.length);
        p.t += dtStep * p.dir;

        // Reached settlement destination: rest briefly and flip heading for return journey!
        if (p.t >= 0.93) {
          p.t = 0.93;
          p.dir = -1;
          p.restTimer = 8.0 + Math.random() * 6.0;
          if (p.leaderIdentity.travelRoute) {
            p.leaderIdentity.travelRoute.fromName = p.destLandmark.name;
            p.leaderIdentity.travelRoute.toName = p.originLandmark.name;
          }
        } else if (p.t <= 0.07) {
          p.t = 0.07;
          p.dir = 1;
          p.restTimer = 8.0 + Math.random() * 6.0;
          if (p.leaderIdentity.travelRoute) {
            p.leaderIdentity.travelRoute.fromName = p.originLandmark.name;
            p.leaderIdentity.travelRoute.toName = p.destLandmark.name;
          }
        }
      }

      const isMoving = !shouldPauseForPlayer && p.restTimer <= 0;

      for (let i = 0; i < p.companions.length; i++) {
        const c = p.companions[i];

        // Update handheld dusk/night lanterns
        if (c.lanternGroup && c.lanternMat) {
          c.lanternGroup.visible = showLanterns;
          c.lanternMat.emissiveIntensity = 0.45 + nightFactor * 2.1;
        }

        if (isMoving) {
          const spot = this.sampleCompanionSpot(p.road, p.t, p.dir, c.followOffset, c.lateralOffset);
          const dx = spot.x - c.x;
          const dz = spot.z - c.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.05) {
            const step = Math.min(dist, p.speed * 1.25 * safeDt);
            c.x += (dx / dist) * step;
            c.z += (dz / dist) * step;
            c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 7.5, safeDt);
          }
          const groundY = Math.max(SEA_LEVEL + 0.85, sampleHeight(c.x, c.z) + 1);
          c.y = THREE.MathUtils.damp(c.y, groundY, 10, safeDt);

          if (c.kind === 'human') {
            c.walkPhase += safeDt * 6.8;
            const swing = Math.sin(c.walkPhase) * 0.56;
            if (c.leftLeg) c.leftLeg.rotation.x = swing;
            if (c.rightLeg) c.rightLeg.rotation.x = -swing;
            if (c.leftArm) c.leftArm.rotation.x = showLanterns ? -0.68 : -swing * 0.65;
            if (c.rightArm) c.rightArm.rotation.x = swing * 0.65;
          } else if (c.legs) {
            const prevPhase = c.walkPhase;
            c.walkPhase += safeDt * 7.4;
            if (
              onPassingHoofStep &&
              distToPlayer < 16 &&
              Math.floor(c.walkPhase / Math.PI) !== Math.floor(prevPhase / Math.PI)
            ) {
              const distScale = Math.max(0.14, (1 - distToPlayer / 16) * 0.52);
              onPassingHoofStep(distScale);
            }
            const s = Math.sin(c.walkPhase) * 0.48;
            c.legs[0].rotation.x = s;
            c.legs[3].rotation.x = s;
            c.legs[1].rotation.x = -s;
            c.legs[2].rotation.x = -s;
            if (c.tail) c.tail.rotation.z = Math.sin(nowMs * 0.005 + c.walkPhase) * 0.18;
          }
        } else {
          // Stopped: face player politely if chatting/greeting, relax legs
          if (shouldPauseForPlayer && c.kind === 'human') {
            const lookYaw = Math.atan2(playerPos.x - c.x, playerPos.z - c.z);
            c.yaw = dampAngle(c.yaw, lookYaw, isTalking ? 8 : 4.5, safeDt);
          }
          if (c.kind === 'human') {
            if (c.leftLeg) c.leftLeg.rotation.x = THREE.MathUtils.damp(c.leftLeg.rotation.x, 0, 8, safeDt);
            if (c.rightLeg) c.rightLeg.rotation.x = THREE.MathUtils.damp(c.rightLeg.rotation.x, 0, 8, safeDt);
            if (c.leftArm) {
              c.leftArm.rotation.x = THREE.MathUtils.damp(
                c.leftArm.rotation.x,
                showLanterns ? -0.72 : 0,
                7,
                safeDt
              );
            }
            if (c.rightArm) {
              const wave =
                i === 0 && shouldPauseForPlayer
                  ? -0.45 + Math.sin(nowMs * 0.0055) * 0.18
                  : 0;
              c.rightArm.rotation.x = THREE.MathUtils.damp(c.rightArm.rotation.x, wave, 7, safeDt);
            }
          } else if (c.legs) {
            for (const l of c.legs) {
              l.rotation.x = THREE.MathUtils.damp(l.rotation.x, 0, 8, safeDt);
            }
            if (c.tail) c.tail.rotation.z = Math.sin(nowMs * 0.004 + c.walkPhase) * 0.22;
          }
        }

        c.group.position.set(c.x, c.y, c.z);
        c.group.rotation.y = c.yaw;
      }
    }
  }

  private createHumanTraveler(
    archetype: 'merchant' | 'escort' | 'scout' | 'scholar' | 'wayfarer',
    kPrimary: number,
    kSecondary: number,
    followOffset: number,
    lateralOffset: number,
    carryLantern: boolean
  ): RoadCompanion {
    const paletteMap: Record<
      typeof archetype,
      { tunic: number; cloak: number; pants: number; hat: number }
    > = {
      merchant: { tunic: 0x9b3e30, cloak: kSecondary, pants: 0x3f332a, hat: 0x6b3a24 },
      escort: { tunic: kPrimary, cloak: 0x7c8794, pants: 0x353b45, hat: 0x9aa5b2 },
      scout: { tunic: 0x3f6e49, cloak: 0x5c432b, pants: 0x453b31, hat: 0x6b4c2d },
      scholar: { tunic: 0x3b537a, cloak: 0x2c3c59, pants: 0x2f2b33, hat: 0x324669 },
      wayfarer: { tunic: 0xb37435, cloak: 0x49614a, pants: 0x4a3d31, hat: 0x87542b },
    };
    const pal = paletteMap[archetype];
    const seed = Math.abs(Math.round(followOffset * 37 + lateralOffset * 91 + kPrimary)) & 0xffff;

    const rig = buildHumanoidRig({
      kind: archetype,
      tunicHex: pal.tunic,
      sleeveHex: archetype === 'escort' ? 0x8e99a6 : pal.tunic,
      pantsHex: pal.pants,
      cloakHex: pal.cloak,
      hatHex: pal.hat,
      kPrimary,
      kSecondary,
      seed,
      carryLantern: false,
    });

    return {
      kind: 'human',
      group: rig.group,
      leftLeg: rig.leftLeg,
      rightLeg: rig.rightLeg,
      leftArm: rig.leftArm,
      rightArm: rig.rightArm,
      lanternGroup: carryLantern ? rig.lanternGroup : undefined,
      lanternMat: carryLantern ? rig.lanternMat : undefined,
      followOffset,
      lateralOffset,
      x: 0,
      y: SEA_LEVEL + 1,
      z: 0,
      yaw: 0,
      walkPhase: followOffset * 1.4,
    };
  }

  /**
   * Sculpted 0.0625m micro-voxel Pack Donkey loaded with slatted trade crates,
   * draped kingdom saddle blanket, amphorae, and a lashed top spice sack!
   */
  private createPackDonkey(
    kPrimary: number,
    kSecondary: number,
    followOffset: number,
    lateralOffset: number
  ): RoadCompanion {
    const seed = Math.abs(Math.round(followOffset * 53 + lateralOffset * 71 + kPrimary)) & 0xffff;
    const rig = buildPackDonkeyRig(kPrimary, kSecondary, seed);
    rig.group.scale.setScalar(1.18);

    return {
      kind: 'donkey',
      group: rig.group,
      legs: rig.legs,
      tail: rig.tail,
      followOffset,
      lateralOffset,
      x: 0,
      y: SEA_LEVEL + 1,
      z: 0,
      yaw: 0,
      walkPhase: followOffset,
    };
  }

  public clearAll(): void {
    for (const p of this.partiesByRoad.values()) {
      for (const c of p.companions) {
        this.group.remove(c.group);
        disposeObject3D(c.group);
      }
    }
    this.partiesByRoad.clear();
  }

  public dispose(): void {
    this.clearAll();
  }
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function disposeObject3D(obj: THREE.Object3D): void {
  safeDisposeObject3D(obj);
}
