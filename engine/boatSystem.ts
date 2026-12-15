import * as THREE from 'three';
import { SEA_LEVEL } from '../constants';
import { LandmarkDescriptor } from '../types';
import { InputState, WorldCollisionQuery } from './traveler';
import { buildVoxelBoatMeshes, safeDisposeObject3D } from './microVoxelActors';
import { WorldGenerator } from './worldGen';

export interface BoatActor {
  id: string;
  isPlayerOwned: boolean;
  landmarkId: string | null;
  group: THREE.Group;
  hullTilt: THREE.Group;
  leftOar: THREE.Group;
  rightOar: THREE.Group;
  sailGroup: THREE.Group;
  sailCloth: THREE.Mesh;
  lanternMat: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  turnVel: number;
  oarPhase: number;
  sailDeployed: boolean;
  sailDeploy: number;
  oarStow: number;
  bobPhase: number;
  oarAudioAccum: number;
}

interface WakeParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  vx: number;
  vz: number;
}

const WATER_SURFACE_Y = SEA_LEVEL + 0.84;

const _seatOut = new THREE.Vector3();

/**
 * Manages drivable wooden voxel skiffs/sailboats:
 * - Moored harbor boats automatically tied alongside coastal piers
 * - Pocket skiff the traveler can launch near any riverbank, shore, or open sea
 * - Default manual rowing mode with animated oars, plus toggleable auto-cruising sail mode that stows the oars
 */
export class BoatSystem {
  public readonly group = new THREE.Group();

  private readonly boats: BoatActor[] = [];
  private activeBoat: BoatActor | null = null;
  private playerBoat: BoatActor | null = null;

  private readonly wakePool: WakeParticle[] = [];
  private wakeCursor = 0;
  private wakeSpawnAccum = 0;
  private clock = 0;

  private readonly wakeGeo: THREE.PlaneGeometry;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.wakeGeo = new THREE.PlaneGeometry(0.95, 0.95);
    this.wakeGeo.rotateX(-Math.PI / 2);

    // Pre-allocate pooled water wake foam quads (zero GC in render loop)
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xeaf8ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.wakeGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.wakePool.push({ mesh, mat, age: 10, life: 1, vx: 0, vz: 0 });
    }
  }

  public getActiveBoat(): BoatActor | null {
    return this.activeBoat;
  }

  public isSailing(): boolean {
    return this.activeBoat !== null;
  }

  public isSailDeployed(): boolean {
    return this.activeBoat !== null && this.activeBoat.sailDeployed;
  }

  /**
   * Toggles between manual rowing (default) and automatic sail cruising (stows oars).
   * Returns the new deployed state.
   */
  public toggleSail(): boolean {
    if (!this.activeBoat) return false;
    this.activeBoat.sailDeployed = !this.activeBoat.sailDeployed;
    return this.activeBoat.sailDeployed;
  }

  /**
   * Automatically moors wooden boats alongside harbor piers of active coastal settlements.
   */
  public syncHarborBoats(activeLandmarks: LandmarkDescriptor[], worldGen: WorldGenerator): void {
    const keepIds = new Set<string>();
    for (const lm of activeLandmarks) {
      if (lm.piers.length === 0) continue;
      for (let i = 0; i < lm.piers.length; i++) {
        const boatId = `harbor_${lm.id}_${i}`;
        keepIds.add(boatId);
        if (this.boats.some((b) => b.id === boatId)) continue;

        const pier = lm.piers[i];
        const perpX = -pier.dirZ;
        const perpZ = pier.dirX;
        // Keep the deep-water starboard (+1) berth of Grand Quays exclusively for the large packet ship!
        const side = pier.isGrandQuay ? -1 : i % 2 === 0 ? 1 : -1;
        const along = pier.isGrandQuay ? Math.max(8, pier.length - 12) : pier.length - 5;
        // Position boat floating peacefully beside the pier
        const bx = pier.startX + pier.dirX * along + perpX * (pier.width * 0.5 + 2.2) * side;
        const bz = pier.startZ + pier.dirZ * along + perpZ * (pier.width * 0.5 + 2.2) * side;
        const col = worldGen.sampleColumn(Math.round(bx), Math.round(bz));
        if (col.height > SEA_LEVEL - 1) continue;

        const kingdom = worldGen.kingdoms.getKingdomById(lm.kingdomId);
        const accentHex = kingdom ? parseInt(kingdom.primaryHex.replace('#', ''), 16) : 0x2e6ca4;
        const yaw = Math.atan2(pier.dirX, pier.dirZ);
        const boat = this.createBoat(boatId, false, lm.id, bx, bz, yaw, accentHex);
        this.boats.push(boat);
        this.group.add(boat.group);
      }
    }

    // Remove harbor boats from unloaded landmarks (never remove the boat currently being sailed!)
    for (let i = this.boats.length - 1; i >= 0; i--) {
      const b = this.boats[i];
      if (b.isPlayerOwned || b === this.activeBoat) continue;
      if (!keepIds.has(b.id)) {
        this.group.remove(b.group);
        disposeObject3D(b.group);
        this.boats.splice(i, 1);
      }
    }
  }

  /**
   * Scans around & in front of the traveler for open navigable water to launch a skiff.
   */
  public findWaterLaunchSpot(
    pos: THREE.Vector3,
    facingYaw: number,
    world: WorldCollisionQuery
  ): { x: number; z: number; yaw: number } | null {
    const fwdX = Math.sin(facingYaw);
    const fwdZ = Math.cos(facingYaw);

    const isOpenWaterSpot = (wx: number, wz: number): boolean => {
      const ix = Math.floor(wx);
      const iz = Math.floor(wz);
      // Need water at sea level and clear air above for the hull
      if (!world.isWater(ix, SEA_LEVEL, iz)) return false;
      if (world.isSolid(ix, SEA_LEVEL + 1, iz) || world.isSolid(ix, SEA_LEVEL + 2, iz)) {
        return false;
      }
      // Check immediate neighbors so the boat isn't wedged inside a 1-block puddle
      let waterNeighbors = 0;
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dz] of dirs) {
        if (world.isWater(ix + dx, SEA_LEVEL, iz + dz) && !world.isSolid(ix + dx, SEA_LEVEL + 1, iz + dz)) {
          waterNeighbors++;
        }
      }
      return waterNeighbors >= 2;
    };

    // 1. If already swimming right in open water, launch immediately at traveler's spot
    if (isOpenWaterSpot(pos.x, pos.z)) {
      return { x: pos.x, z: pos.z, yaw: facingYaw };
    }

    // 2. Probe forward arc first (preferred when standing on a pier or beach facing water)
    for (const dist of [2.4, 3.6, 4.8, 6.0]) {
      for (const angOff of [0, 0.35, -0.35, 0.75, -0.75, 1.3, -1.3, Math.PI]) {
        const a = facingYaw + angOff;
        const cx = pos.x + Math.sin(a) * dist;
        const cz = pos.z + Math.cos(a) * dist;
        if (isOpenWaterSpot(cx, cz)) {
          return { x: cx, z: cz, yaw: Math.atan2(fwdX, fwdZ) };
        }
      }
    }

    return null;
  }

  /**
   * Launches or relocates the traveler's own wooden skiff onto open water.
   */
  public launchPlayerBoat(x: number, z: number, yaw: number): BoatActor {
    if (this.playerBoat) {
      this.playerBoat.x = x;
      this.playerBoat.y = WATER_SURFACE_Y;
      this.playerBoat.z = z;
      this.playerBoat.yaw = yaw;
      this.playerBoat.speed = 0;
      this.playerBoat.turnVel = 0;
      this.playerBoat.sailDeployed = false;
      this.playerBoat.sailDeploy = 0;
      this.playerBoat.oarStow = 0;
      this.playerBoat.group.position.set(x, WATER_SURFACE_Y, z);
      this.playerBoat.group.rotation.y = yaw;
      return this.playerBoat;
    }

    const boat = this.createBoat('player_skiff', true, null, x, z, yaw, 0xd45235);
    this.playerBoat = boat;
    this.boats.push(boat);
    this.group.add(boat.group);
    return boat;
  }

  public findNearestBoat(pos: THREE.Vector3, maxDist = 4.9): { boat: BoatActor; dist: number } | null {
    let best: BoatActor | null = null;
    let bestDist = maxDist;
    for (const b of this.boats) {
      const dy = Math.abs(b.y - pos.y);
      if (dy > 4.2) continue;
      const d = Math.hypot(b.x - pos.x, b.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best ? { boat: best, dist: bestDist } : null;
  }

  public boardBoat(boat: BoatActor): void {
    this.activeBoat = boat;
    boat.turnVel = 0;
    // Always start in oar mode by default when boarding
    boat.sailDeployed = false;
  }

  /**
   * Safely steps ashore onto the nearest dry dock/bank voxel, or drops cleanly into the water if in open sea.
   */
  public disembark(world: WorldCollisionQuery): { x: number; y: number; z: number } | null {
    const boat = this.activeBoat;
    if (!boat) return null;
    this.activeBoat = null;
    boat.sailDeployed = false;
    boat.speed *= 0.25;

    // Scan outward for a dry solid block (pier, beach, riverbank) with clear headroom
    const bestRadiusSteps = [1.8, 2.5, 3.3, 4.2];
    for (const r of bestRadiusSteps) {
      for (let i = 0; i < 12; i++) {
        const ang = boat.yaw + (i / 12) * Math.PI * 2;
        const cx = Math.floor(boat.x + Math.sin(ang) * r) + 0.5;
        const cz = Math.floor(boat.z + Math.cos(ang) * r) + 0.5;
        for (let ty = SEA_LEVEL; ty <= SEA_LEVEL + 3; ty++) {
          const solidFloor = world.isSolid(Math.floor(cx), ty, Math.floor(cz));
          const clearFeet =
            !world.isSolid(Math.floor(cx), ty + 1, Math.floor(cz)) &&
            !world.isWater(Math.floor(cx), ty + 1, Math.floor(cz));
          const clearHead = !world.isSolid(Math.floor(cx), ty + 2, Math.floor(cz));
          if (solidFloor && clearFeet && clearHead) {
            return { x: cx, y: ty + 1.0, z: cz };
          }
        }
      }
    }

    // Fallback in open sea: hop gracefully into the water right beside the hull
    const sideX = boat.x + Math.cos(boat.yaw) * 1.65;
    const sideZ = boat.z - Math.sin(boat.yaw) * 1.65;
    return { x: sideX, y: SEA_LEVEL + 0.35, z: sideZ };
  }

  public update(
    dt: number,
    input: InputState | null,
    world: WorldCollisionQuery,
    nightFactor: number,
    onOarStroke?: () => void,
    sailingSpeedMult = 1,
    sailingTurnMult = 1
  ): { seatPos: THREE.Vector3; yaw: number; speed: number; sailDeployed: boolean; isRowing: boolean } | null {
    const safeDt = Math.min(dt, 0.05);
    this.clock += safeDt;

    let activeSeatResult: {
      seatPos: THREE.Vector3;
      yaw: number;
      speed: number;
      sailDeployed: boolean;
      isRowing: boolean;
    } | null = null;

    for (const b of this.boats) {
      const isActive = b === this.activeBoat;

      // Warm bow lantern glows vividly during golden hour & starlit night
      b.lanternMat.emissiveIntensity = 0.25 + nightFactor * 2.2;

      let activelyRowing = false;

      if (isActive && input) {
        const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
        const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);

        let targetSpeed = 0;
        let accel = 2.2;

        if (b.sailDeployed) {
          // Sail deployed: automatic forward cruise without holding the forward key!
          // Holding Backward trims/slows the boat gently for tight docking; Forward/Shift catches a brisker gust.
          const autoCruiseSpeed = 12.6 * sailingSpeedMult;
          if (throttle < 0) {
            targetSpeed = 3.2 * sailingSpeedMult;
            accel = 3.2;
          } else if (throttle > 0 || input.sprint) {
            targetSpeed = 14.6 * sailingSpeedMult;
            accel = 2.8;
          } else {
            targetSpeed = autoCruiseSpeed;
            accel = 2.5;
          }
        } else {
          // Oars mode (default): manual propulsion with Forward/Backward keys only
          const maxOarFwd = (input.sprint ? 9.2 : 7.4) * sailingSpeedMult;
          targetSpeed = throttle > 0 ? maxOarFwd : throttle < 0 ? -3.8 : 0;
          accel = throttle !== 0 ? 4.4 : 2.3;
        }

        b.speed = THREE.MathUtils.damp(b.speed, targetSpeed, accel, safeDt);

        const steerFactor = 0.65 + Math.min(0.6, Math.abs(b.speed) / 10);
        const targetTurnVel =
          steer * 1.85 * sailingTurnMult * steerFactor * (b.speed < -0.5 ? -1 : 1);
        b.turnVel = THREE.MathUtils.damp(b.turnVel, targetTurnVel, 7.5, safeDt);
        b.yaw += b.turnVel * safeDt;

        // Water-safe hull movement with smooth riverbank sliding
        const fwdX = Math.sin(b.yaw);
        const fwdZ = Math.cos(b.yaw);
        const dx = fwdX * b.speed * safeDt;
        const dz = fwdZ * b.speed * safeDt;

        if (this.canBoatOccupy(b.x + dx, b.z + dz, b.yaw, world)) {
          b.x += dx;
          b.z += dz;
        } else if (this.canBoatOccupy(b.x + dx, b.z, b.yaw, world)) {
          b.x += dx;
          b.speed *= 0.88;
        } else if (this.canBoatOccupy(b.x, b.z + dz, b.yaw, world)) {
          b.z += dz;
          b.speed *= 0.88;
        } else {
          // Gentle cushion bounce off dock/shoreline
          b.speed *= -0.15;
        }

        // Smoothly unfurl/furl sail and stow/deploy oars according to explicit sail toggle
        b.sailDeploy = THREE.MathUtils.damp(b.sailDeploy, b.sailDeployed ? 1 : 0, 5.2, safeDt);
        b.oarStow = THREE.MathUtils.damp(b.oarStow, b.sailDeployed ? 1 : 0, 6.2, safeDt);

        // Animate oars: active rowing in oar mode vs. neatly stowed inside the hull when under sail
        if (!b.sailDeployed && b.oarStow < 0.35) {
          if (Math.abs(b.speed) > 0.35 || throttle !== 0) {
            activelyRowing = true;
            const strokeDir = b.speed < -0.2 ? -1 : 1;
            const strokeRate = 2.7 + Math.abs(b.speed) * 0.5;
            b.oarPhase += safeDt * strokeRate * strokeDir;
            b.oarAudioAccum += safeDt * (strokeRate / (Math.PI * 2));
            if (b.oarAudioAccum >= 1) {
              b.oarAudioAccum = 0;
              onOarStroke?.();
            }
            const sweep = Math.sin(b.oarPhase) * 0.52;
            const dip = Math.cos(b.oarPhase) * 0.24;
            b.leftOar.rotation.x = THREE.MathUtils.damp(b.leftOar.rotation.x, 0, 10, safeDt);
            b.rightOar.rotation.x = THREE.MathUtils.damp(b.rightOar.rotation.x, 0, 10, safeDt);
            b.leftOar.rotation.y = THREE.MathUtils.damp(b.leftOar.rotation.y, sweep, 14, safeDt);
            b.leftOar.rotation.z = THREE.MathUtils.damp(b.leftOar.rotation.z, -0.22 + dip, 14, safeDt);
            b.rightOar.rotation.y = THREE.MathUtils.damp(b.rightOar.rotation.y, -sweep, 14, safeDt);
            b.rightOar.rotation.z = THREE.MathUtils.damp(b.rightOar.rotation.z, 0.22 - dip, 14, safeDt);
          } else {
            // Oars poised gently in the oarlocks, ready to row
            b.leftOar.rotation.x = THREE.MathUtils.damp(b.leftOar.rotation.x, 0, 8, safeDt);
            b.rightOar.rotation.x = THREE.MathUtils.damp(b.rightOar.rotation.x, 0, 8, safeDt);
            b.leftOar.rotation.y = THREE.MathUtils.damp(b.leftOar.rotation.y, 0.08, 7, safeDt);
            b.leftOar.rotation.z = THREE.MathUtils.damp(b.leftOar.rotation.z, -0.14, 7, safeDt);
            b.rightOar.rotation.y = THREE.MathUtils.damp(b.rightOar.rotation.y, -0.08, 7, safeDt);
            b.rightOar.rotation.z = THREE.MathUtils.damp(b.rightOar.rotation.z, 0.14, 7, safeDt);
          }
        } else {
          // Stow oars neatly inside the boat hull along the port & starboard inner gunwales
          b.leftOar.rotation.x = THREE.MathUtils.damp(b.leftOar.rotation.x, 0.05, 7, safeDt);
          b.rightOar.rotation.x = THREE.MathUtils.damp(b.rightOar.rotation.x, 0.05, 7, safeDt);
          b.leftOar.rotation.y = THREE.MathUtils.damp(b.leftOar.rotation.y, -Math.PI * 0.5, 7, safeDt);
          b.leftOar.rotation.z = THREE.MathUtils.damp(b.leftOar.rotation.z, 0.02, 7, safeDt);
          b.rightOar.rotation.y = THREE.MathUtils.damp(b.rightOar.rotation.y, Math.PI * 0.5, 7, safeDt);
          b.rightOar.rotation.z = THREE.MathUtils.damp(b.rightOar.rotation.z, -0.02, 7, safeDt);
        }

        // Spawn gentle translucent wake foam behind the stern
        if (Math.abs(b.speed) > 1.8) {
          this.wakeSpawnAccum += safeDt * Math.min(18, Math.abs(b.speed) * 1.45);
          while (this.wakeSpawnAccum >= 1) {
            this.wakeSpawnAccum -= 1;
            this.spawnWake(
              b.x - fwdX * 1.65 + (Math.random() - 0.5) * 0.65,
              b.z - fwdZ * 1.65 + (Math.random() - 0.5) * 0.65,
              -fwdX * 0.4 + (Math.random() - 0.5) * 0.5,
              -fwdZ * 0.4 + (Math.random() - 0.5) * 0.5
            );
          }
        }
      } else {
        // Gentle idle drift damping for moored / unoccupied boats (sail furled, oars stowed neatly inside)
        b.sailDeployed = false;
        b.speed = THREE.MathUtils.damp(b.speed, 0, 2.5, safeDt);
        b.turnVel = THREE.MathUtils.damp(b.turnVel, 0, 4, safeDt);
        b.sailDeploy = THREE.MathUtils.damp(b.sailDeploy, 0, 4.5, safeDt);
        b.oarStow = THREE.MathUtils.damp(b.oarStow, 1, 5, safeDt);
        b.leftOar.rotation.x = THREE.MathUtils.damp(b.leftOar.rotation.x, 0.05, 5, safeDt);
        b.rightOar.rotation.x = THREE.MathUtils.damp(b.rightOar.rotation.x, 0.05, 5, safeDt);
        b.leftOar.rotation.y = THREE.MathUtils.damp(b.leftOar.rotation.y, -Math.PI * 0.5, 5, safeDt);
        b.leftOar.rotation.z = THREE.MathUtils.damp(b.leftOar.rotation.z, 0.02, 5, safeDt);
        b.rightOar.rotation.y = THREE.MathUtils.damp(b.rightOar.rotation.y, Math.PI * 0.5, 5, safeDt);
        b.rightOar.rotation.z = THREE.MathUtils.damp(b.rightOar.rotation.z, -0.02, 5, safeDt);
      }

      // Slide oar pivots cleanly between outer brass oarlocks (0) and stowed inner hull rails (1)
      const stow = b.oarStow;
      const oarX = THREE.MathUtils.lerp(0.86, 0.56, stow);
      const oarY = THREE.MathUtils.lerp(0.56, 0.34, stow);
      const oarZ = THREE.MathUtils.lerp(0.14, 0.12, stow);
      b.leftOar.position.set(-oarX, oarY, oarZ);
      b.rightOar.position.set(oarX, oarY, oarZ);

      // Billowing sail scale & soft wind flutter
      b.sailGroup.visible = b.sailDeploy > 0.03;
      b.sailGroup.scale.set(1, Math.max(0.05, b.sailDeploy), 1);
      b.sailCloth.scale.z = 1 + b.sailDeploy * Math.min(0.45, Math.abs(b.speed) * 0.032);
      b.sailCloth.rotation.y =
        Math.sin(this.clock * 2.4 + b.bobPhase) * 0.08 - b.turnVel * 0.14;

      // Buoyant wave bobbing, speed bow lift & smooth turn heel
      const bobY = Math.sin(this.clock * 1.9 + b.bobPhase) * 0.055;
      const waveRoll = Math.sin(this.clock * 1.45 + b.bobPhase * 1.3) * 0.035;
      const wavePitch = Math.cos(this.clock * 1.7 + b.bobPhase * 0.8) * 0.025;
      const turnHeel = -b.turnVel * 0.11;
      const speedPitch = -Math.min(0.11, Math.max(-0.04, b.speed * 0.0075));

      b.y = WATER_SURFACE_Y + bobY;
      b.group.position.set(b.x, b.y, b.z);
      b.group.rotation.y = b.yaw;
      b.hullTilt.rotation.z = THREE.MathUtils.damp(b.hullTilt.rotation.z, waveRoll + turnHeel, 7, safeDt);
      b.hullTilt.rotation.x = THREE.MathUtils.damp(b.hullTilt.rotation.x, wavePitch + speedPitch, 7, safeDt);

      if (isActive) {
        // Compute stern seat world coordinates for the seated traveler
        const fwdX = Math.sin(b.yaw);
        const fwdZ = Math.cos(b.yaw);
        _seatOut.set(b.x - fwdX * 0.28, b.y + 0.14, b.z - fwdZ * 0.28);
        activeSeatResult = {
          seatPos: _seatOut,
          yaw: b.yaw,
          speed: Math.abs(b.speed),
          sailDeployed: b.sailDeployed,
          isRowing: activelyRowing,
        };
      }
    }

    // Update water wake foam particles
    for (const p of this.wakePool) {
      if (p.age >= p.life) continue;
      p.age += safeDt;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.z += p.vz * safeDt;
      const scale = 0.65 + u * 1.6;
      p.mesh.scale.setScalar(scale);
      p.mat.opacity = (1 - u) * 0.48;
    }

    return activeSeatResult;
  }

  private canBoatOccupy(x: number, z: number, yaw: number, world: WorldCollisionQuery): boolean {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Sample bow, stern, and port/starboard beam points so the hull never clips piers or shores
    const probes: Array<[number, number]> = [
      [x, z],
      [x + fwdX * 1.35, z + fwdZ * 1.35],
      [x - fwdX * 1.25, z - fwdZ * 1.25],
      [x + rightX * 0.72, z + rightZ * 0.72],
      [x - rightX * 0.72, z - rightZ * 0.72],
    ];

    for (const [px, pz] of probes) {
      const ix = Math.floor(px);
      const iz = Math.floor(pz);
      if (world.isSolid(ix, SEA_LEVEL + 1, iz) || world.isSolid(ix, SEA_LEVEL, iz)) {
        return false;
      }
    }

    // Center & bow must remain over water!
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    if (!world.isWater(cx, SEA_LEVEL, cz) && !world.isWater(cx, SEA_LEVEL - 1, cz)) {
      return false;
    }
    return true;
  }

  private spawnWake(x: number, z: number, vx: number, vz: number): void {
    const p = this.wakePool[this.wakeCursor];
    this.wakeCursor = (this.wakeCursor + 1) % this.wakePool.length;
    p.age = 0;
    p.life = 0.95 + Math.random() * 0.55;
    p.vx = vx;
    p.vz = vz;
    p.mesh.position.set(x, WATER_SURFACE_Y + 0.04, z);
    p.mesh.rotation.y = Math.random() * Math.PI * 2;
    p.mesh.scale.setScalar(0.65);
    p.mat.opacity = 0.46;
    p.mesh.visible = true;
  }

  /**
   * Builds a composite 12+ part voxel wooden skiff with hull gunwales, prow, benches,
   * crate cargo, brass oarlocks, hinged oars, hoistable kingdom-striped sail, and glowing bow lantern.
   */
  private createBoat(
    id: string,
    isPlayerOwned: boolean,
    landmarkId: string | null,
    x: number,
    z: number,
    yaw: number,
    stripeHex: number
  ): BoatActor {
    const root = new THREE.Group();
    root.position.set(x, WATER_SURFACE_Y, z);
    root.rotation.y = yaw;

    const hullTilt = new THREE.Group();
    root.add(hullTilt);

    // Sculpted 0.125m curved voxel hull, 0.0625m oars, and billowing kingdom-striped voxel sail
    const parts = buildVoxelBoatMeshes(stripeHex);
    hullTilt.add(
      parts.hullMesh,
      parts.lanternGlow,
      parts.leftOar,
      parts.rightOar,
      parts.sailGroup
    );

    return {
      id,
      isPlayerOwned,
      landmarkId,
      group: root,
      hullTilt,
      leftOar: parts.leftOar,
      rightOar: parts.rightOar,
      sailGroup: parts.sailGroup,
      sailCloth: parts.sailCloth,
      lanternMat: parts.lanternMat,
      x,
      y: WATER_SURFACE_Y,
      z,
      yaw,
      speed: 0,
      turnVel: 0,
      oarPhase: 0,
      sailDeployed: false,
      sailDeploy: 0,
      oarStow: isPlayerOwned ? 0 : 1,
      bobPhase: (x * 0.17 + z * 0.23) % (Math.PI * 2),
      oarAudioAccum: 0,
    };
  }

  public clearAll(): void {
    this.activeBoat = null;
    this.playerBoat = null;
    for (const b of this.boats) {
      this.group.remove(b.group);
      disposeObject3D(b.group);
    }
    this.boats.length = 0;
    for (const p of this.wakePool) {
      p.age = 10;
      p.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.clearAll();
    for (const p of this.wakePool) {
      this.group.remove(p.mesh);
      p.mat.dispose();
    }
    this.wakeGeo.dispose();
  }
}

function disposeObject3D(obj: THREE.Object3D): void {
  safeDisposeObject3D(obj);
}
