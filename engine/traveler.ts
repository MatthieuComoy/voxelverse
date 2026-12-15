import * as THREE from 'three';
import { SEA_LEVEL } from '../constants';
import { CharacterAppearance } from './characterCustomization';
import { buildPlayerRigMeshes, safeDisposeObject3D } from './microVoxelActors';

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jump: boolean;
}

export interface WorldCollisionQuery {
  isSolid: (x: number, y: number, z: number) => boolean;
  isSolidFine?: (wx: number, wy: number, wz: number) => boolean;
  isWater: (x: number, y: number, z: number) => boolean;
  getSurfaceHeight: (x: number, z: number) => number;
}

export interface TravelerAudioHooks {
  onFootstep?: (isWater: boolean, isSprinting: boolean) => void;
  onJump?: () => void;
  onLand?: (impactSpeed: number) => void;
  onWaterSplash?: (intensity: number) => void;
  onClimbHold?: () => void;
  onMantle?: () => void;
  onGliderToggle?: (opened: boolean) => void;
}

const _moveDir = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

/**
 * Third-person articulated voxel traveler with:
 * - Zero-jitter rock-solid voxel ground contact
 * - Full cliff & mountain climbing with wall-shimmy, ledge mantling, and wall-jump
 * - Wooden-framed canvas hang glider with ridge thermal updrafts
 * - Smooth auto-step hill climbing, river swimming, and damped chase camera
 */
export class VoxelTraveler {
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();

  public facingYaw = 0;
  public camYaw = 0;
  public camPitch = 0.28;
  public camDistance = 8.2;

  public isGrounded = false;
  public isSwimming = false;
  public isGliding = false;
  public isClimbing = false;
  public isSailing = false;
  public isRidingCaravan = false;
  public isRidingShip = false;
  public isSitting = false;
  public isInCave = false;
  public isSpyglassActive = false;
  public spyglassFov = 18;
  public speedMultiplier = 1.0;
  public speed = 0;

  private readonly bodyTiltGroup = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private torsoMesh: THREE.Mesh | null = null;
  private scarfTail!: THREE.Mesh;
  private readonly gliderGroup = new THREE.Group();
  private readonly contactShadow: THREE.Mesh;
  private readonly lanternLight: THREE.PointLight;

  private walkCycle = 0;
  private sitCycle = 0;
  private climbCycle = 0;
  private climbAudioAccum = 0;
  private coyoteTimer = 0;
  private climbCooldown = 0;
  private jumpWasPressed = false;
  private glideDeploy = 0;
  private bankAngle = 0;
  private stepAudioAccum = 0;

  // Outward cardinal normal of the cliff currently being climbed
  private wallNormalX = 0;
  private wallNormalZ = 0;

  private readonly smoothCamPos = new THREE.Vector3();
  private readonly smoothLookAt = new THREE.Vector3();
  private camInitialized = false;

  constructor(scene: THREE.Scene, initialAppearance?: CharacterAppearance) {
    this.root.add(this.bodyTiltGroup);

    this.leftLegPivot.position.set(-0.16, 0.625, 0);
    this.rightLegPivot.position.set(0.16, 0.625, 0);
    this.leftArmPivot.position.set(-0.4, 1.22, 0);
    this.rightArmPivot.position.set(0.4, 1.22, 0);
    this.headGroup.position.set(0, 1.36, 0);

    this.bodyTiltGroup.add(
      this.leftLegPivot,
      this.rightLegPivot,
      this.leftArmPivot,
      this.rightArmPivot,
      this.headGroup
    );

    const rig = buildPlayerRigMeshes(initialAppearance);
    this.mountRigMeshes(rig, true);

    this.gliderGroup.position.set(0, 2.2, 0.05);
    this.gliderGroup.scale.setScalar(0.001);
    this.gliderGroup.visible = false;
    this.bodyTiltGroup.add(this.gliderGroup);

    // Soft radial contact shadow beneath boots
    const shadowTex = createContactShadowTexture();
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.03;
    this.root.add(this.contactShadow);

    // Warm portable light for the Wayfarer Lantern shop upgrade (disabled at 0 until owned & dark)
    this.lanternLight = new THREE.PointLight(0xffbe63, 0, 17, 1.5);
    this.lanternLight.position.set(0, 1.55, 0.28);
    this.lanternLight.visible = false;
    this.root.add(this.lanternLight);

    scene.add(this.root);
  }

  public setLanternGlow(intensity: number): void {
    const clamped = Math.max(0, intensity);
    this.lanternLight.intensity = clamped;
    this.lanternLight.visible = clamped > 0.02;
  }

  private mountRigMeshes(
    rig: ReturnType<typeof buildPlayerRigMeshes>,
    mountGlider: boolean
  ): void {
    const clearPivot = (pivot: THREE.Group) => {
      while (pivot.children.length > 0) {
        const child = pivot.children[0];
        pivot.remove(child);
        safeDisposeObject3D(child);
      }
    };

    clearPivot(this.leftLegPivot);
    clearPivot(this.rightLegPivot);
    clearPivot(this.leftArmPivot);
    clearPivot(this.rightArmPivot);
    clearPivot(this.headGroup);

    if (this.torsoMesh) {
      this.bodyTiltGroup.remove(this.torsoMesh);
      safeDisposeObject3D(this.torsoMesh);
    }
    if (this.scarfTail) {
      this.bodyTiltGroup.remove(this.scarfTail);
      safeDisposeObject3D(this.scarfTail);
    }

    this.leftLegPivot.add(rig.leftLegMesh);
    this.rightLegPivot.add(rig.rightLegMesh);
    this.leftArmPivot.add(rig.leftArmMesh);
    this.rightArmPivot.add(rig.rightArmMesh);
    this.headGroup.add(rig.headMesh);

    this.torsoMesh = rig.torsoMesh;
    this.bodyTiltGroup.add(this.torsoMesh);

    this.scarfTail = rig.scarfTailMesh;
    this.scarfTail.position.set(0.12, 1.28, -0.26);
    this.bodyTiltGroup.add(this.scarfTail);

    if (mountGlider) {
      this.gliderGroup.add(rig.gliderMesh);
    } else {
      safeDisposeObject3D(rig.gliderMesh);
    }
  }

  public applyAppearance(appearance: CharacterAppearance): void {
    const rig = buildPlayerRigMeshes(appearance);
    this.mountRigMeshes(rig, false);
  }

  public spawnAt(x: number, y: number, z: number, yaw: number): void {
    this.position.set(x, Math.floor(y), z);
    this.velocity.set(0, 0, 0);
    this.facingYaw = yaw;
    this.camYaw = yaw;
    this.camPitch = 0.26;
    this.isGliding = false;
    this.isClimbing = false;
    this.isSailing = false;
    this.isRidingCaravan = false;
    this.isRidingShip = false;
    this.isSitting = false;
    this.isSpyglassActive = false;
    this.root.visible = true;
    this.isGrounded = false;
    this.glideDeploy = 0;
    this.camInitialized = false;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;
  }

  public standUp(): void {
    this.isSitting = false;
  }

  /**
   * Lets the traveler sit down anywhere on solid ground to rest and admire the view,
   * or smoothly stand back up when toggled again.
   */
  public toggleSitting(): boolean {
    if (this.isSitting) {
      this.isSitting = false;
      return false;
    }
    if (
      !this.isGrounded ||
      this.isSwimming ||
      this.isGliding ||
      this.isClimbing ||
      this.isSailing ||
      this.isRidingCaravan ||
      this.isRidingShip
    ) {
      return false;
    }
    this.isSitting = true;
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    return true;
  }

  public updateSeatedInBoat(
    dt: number,
    seatPos: THREE.Vector3,
    boatYaw: number,
    boatSpeed: number,
    camera: THREE.PerspectiveCamera,
    world: WorldCollisionQuery,
    sailDeployed = false,
    isRowing = false
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.isSailing = true;
    this.isSitting = false;
    this.isGliding = false;
    this.isClimbing = false;
    this.isSwimming = false;
    this.isGrounded = true;
    this.isInCave = false;
    this.speed = boatSpeed;
    this.velocity.set(Math.sin(boatYaw) * boatSpeed, 0, Math.cos(boatYaw) * boatSpeed);

    this.position.copy(seatPos);
    this.facingYaw = boatYaw;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;

    // Seated rowing OR relaxed tiller-holding posture under sail
    this.glideDeploy = THREE.MathUtils.damp(this.glideDeploy, 0, 10, safeDt);
    this.gliderGroup.visible = this.glideDeploy > 0.02;
    this.gliderGroup.scale.setScalar(Math.max(0.001, this.glideDeploy));

    this.walkCycle += safeDt * (isRowing ? 3.2 + boatSpeed * 0.45 : 1.5);
    const rowSwing = isRowing && !sailDeployed ? Math.sin(this.walkCycle) * 0.28 : 0;

    this.bodyTiltGroup.position.y = THREE.MathUtils.damp(this.bodyTiltGroup.position.y, -0.34, 12, safeDt);
    const targetTorsoPitch = sailDeployed ? -0.05 : 0.08 + rowSwing * 0.35;
    this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(this.bodyTiltGroup.rotation.x, targetTorsoPitch, 8, safeDt);
    this.bodyTiltGroup.rotation.z = THREE.MathUtils.damp(this.bodyTiltGroup.rotation.z, 0, 8, safeDt);

    // Legs bent forward comfortably over the thwart bench
    this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, -1.25, 12, safeDt);
    this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -1.25, 12, safeDt);
    this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, -0.1, 10, safeDt);
    this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0.1, 10, safeDt);
    this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, 0, 8, safeDt);
    this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, 0, 8, safeDt);

    if (sailDeployed) {
      // Relaxed sailing pose: left arm resting easily at side, right arm lightly guiding the helm/tiller
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -0.22, 9, safeDt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, 0.26, 9, safeDt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, -0.14, 9, safeDt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, 0.22, 9, safeDt);
    } else {
      // Arms reaching out to hold and pull the oar handles
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -0.82 + rowSwing, 10, safeDt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -0.82 + rowSwing, 10, safeDt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, -0.26, 10, safeDt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, 0.26, 10, safeDt);
    }

    const windFlutter =
      Math.sin(performance.now() * 0.008) * (0.1 + Math.min(0.32, boatSpeed * 0.025));
    this.scarfTail.rotation.x = -0.22 - Math.min(0.45, boatSpeed * 0.03) + windFlutter;
    this.scarfTail.rotation.y = windFlutter * 0.9;
    this.contactShadow.visible = false;

    this.updateCamera(safeDt, camera, world);
  }

  public updateAboardShip(
    dt: number,
    lookoutPos: THREE.Vector3,
    shipYaw: number,
    shipSpeed: number,
    camera: THREE.PerspectiveCamera,
    world: WorldCollisionQuery
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.isRidingShip = true;
    this.isRidingCaravan = false;
    this.isSitting = false;
    this.isSailing = false;
    this.isGliding = false;
    this.isClimbing = false;
    this.isSwimming = false;
    this.isGrounded = true;
    this.isInCave = false;
    this.speed = shipSpeed;
    this.velocity.set(Math.sin(shipYaw) * shipSpeed, 0, Math.cos(shipYaw) * shipSpeed);

    this.position.copy(lookoutPos);
    this.facingYaw = shipYaw;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;

    this.glideDeploy = THREE.MathUtils.damp(this.glideDeploy, 0, 10, safeDt);
    this.gliderGroup.visible = this.glideDeploy > 0.02;
    this.gliderGroup.scale.setScalar(Math.max(0.001, this.glideDeploy));

    // Proud standing lookout stance on the raised quarterdeck, leaning gently with the ocean swell
    this.walkCycle += safeDt * 1.8;
    const seaSway = Math.sin(this.walkCycle) * 0.035;
    this.bodyTiltGroup.position.y = THREE.MathUtils.damp(this.bodyTiltGroup.position.y, 0, 10, safeDt);
    this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(this.bodyTiltGroup.rotation.x, 0.04, 8, safeDt);
    this.bodyTiltGroup.rotation.z = THREE.MathUtils.damp(this.bodyTiltGroup.rotation.z, seaSway, 8, safeDt);

    this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0.04, 10, safeDt);
    this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -0.04, 10, safeDt);
    this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, -0.06, 10, safeDt);
    this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0.06, 10, safeDt);

    // Hands resting lightly on the quarterdeck rail
    this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -0.34, 8, safeDt);
    this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -0.34, 8, safeDt);
    this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, -0.1, 8, safeDt);
    this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, 0.1, 8, safeDt);
    this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, -0.04, 6, safeDt);
    this.headGroup.rotation.y = THREE.MathUtils.damp(
      this.headGroup.rotation.y,
      Math.sin(this.walkCycle * 0.45) * 0.14,
      5,
      safeDt
    );

    const windFlutter =
      Math.sin(performance.now() * 0.011) * (0.16 + Math.min(0.36, shipSpeed * 0.018));
    this.scarfTail.rotation.x = -0.32 - Math.min(0.55, shipSpeed * 0.025) + windFlutter;
    this.scarfTail.rotation.y = windFlutter * 1.1;
    this.contactShadow.visible = false;

    this.updateCamera(safeDt, camera, world);
  }

  public updateSeatedInCaravan(
    dt: number,
    seatPos: THREE.Vector3,
    caravanYaw: number,
    caravanSpeed: number,
    camera: THREE.PerspectiveCamera,
    world: WorldCollisionQuery
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.isRidingCaravan = true;
    this.isRidingShip = false;
    this.isSitting = false;
    this.isSailing = false;
    this.isGliding = false;
    this.isClimbing = false;
    this.isSwimming = false;
    this.isGrounded = true;
    this.isInCave = false;
    this.speed = caravanSpeed;
    this.velocity.set(Math.sin(caravanYaw) * caravanSpeed, 0, Math.cos(caravanYaw) * caravanSpeed);

    this.position.copy(seatPos);
    this.facingYaw = caravanYaw;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;

    this.glideDeploy = THREE.MathUtils.damp(this.glideDeploy, 0, 10, safeDt);
    this.gliderGroup.visible = this.glideDeploy > 0.02;
    this.gliderGroup.scale.setScalar(Math.max(0.001, this.glideDeploy));

    // Expressive seated passenger animation on the cushioned rear bench of the open-top wagon
    this.walkCycle += safeDt * (2.0 + caravanSpeed * 0.22);
    this.sitCycle += safeDt * 1.15;
    const gentleSway = Math.sin(this.walkCycle * 0.8) * 0.04;
    const roadJostle = Math.sin(this.walkCycle * 1.65) * 0.02;

    // Hip sits flush on the rear bench cushion (leg pivot = 0.625, thigh bottom ~0.515 -> offset -0.50)
    this.bodyTiltGroup.position.y = THREE.MathUtils.damp(this.bodyTiltGroup.position.y, -0.50, 14, safeDt);
    this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(
      this.bodyTiltGroup.rotation.x,
      -0.08 + roadJostle,
      8,
      safeDt
    );
    this.bodyTiltGroup.rotation.z = THREE.MathUtils.damp(this.bodyTiltGroup.rotation.z, gentleSway, 8, safeDt);

    // Legs bent comfortably forward over the bench with subtle carriage sway
    this.leftLegPivot.rotation.x = THREE.MathUtils.damp(
      this.leftLegPivot.rotation.x,
      -1.38 + roadJostle * 0.8,
      12,
      safeDt
    );
    this.rightLegPivot.rotation.x = THREE.MathUtils.damp(
      this.rightLegPivot.rotation.x,
      -1.34 - roadJostle * 0.8,
      12,
      safeDt
    );
    this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, -0.15, 10, safeDt);
    this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0.15, 10, safeDt);

    // Hands resting casually on knees / open timber side rail
    this.leftArmPivot.rotation.x = THREE.MathUtils.damp(
      this.leftArmPivot.rotation.x,
      -0.54 + roadJostle,
      9,
      safeDt
    );
    this.rightArmPivot.rotation.x = THREE.MathUtils.damp(
      this.rightArmPivot.rotation.x,
      -0.48 - roadJostle,
      9,
      safeDt
    );
    this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.16, 9, safeDt);
    this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.16, 9, safeDt);

    // Scenic gaze looking out across the passing open countryside
    const lookYaw = Math.sin(this.sitCycle * 0.55) * 0.28;
    const lookPitch = -0.02 + Math.sin(this.sitCycle * 0.9) * 0.04;
    this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, lookYaw, 5, safeDt);
    this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, lookPitch, 5, safeDt);

    const windFlutter =
      Math.sin(performance.now() * 0.009) * (0.12 + Math.min(0.32, caravanSpeed * 0.02));
    this.scarfTail.rotation.x = -0.24 - Math.min(0.45, caravanSpeed * 0.026) + windFlutter;
    this.scarfTail.rotation.y = windFlutter * 0.85;
    this.contactShadow.visible = false;

    this.updateCamera(safeDt, camera, world);
  }

  public toggleGlider(hooks?: TravelerAudioHooks): void {
    this.isSitting = false;
    if (this.isGliding) {
      this.isGliding = false;
      hooks?.onGliderToggle?.(false);
      return;
    }
    if (this.isClimbing) {
      // Leap off cliff directly into hang glider!
      this.isClimbing = false;
      this.climbCooldown = 0.35;
      this.velocity.x = this.wallNormalX * 7.5;
      this.velocity.z = this.wallNormalZ * 7.5;
      this.velocity.y = 4.5;
      this.isGliding = true;
      hooks?.onGliderToggle?.(true);
      return;
    }
    if (!this.isGrounded && !this.isSwimming) {
      this.isGliding = true;
      this.velocity.y = Math.max(this.velocity.y, -1.8);
      hooks?.onGliderToggle?.(true);
    } else if (this.isGrounded) {
      this.velocity.y = 9.4;
      this.isGrounded = false;
      this.isGliding = true;
      hooks?.onGliderToggle?.(true);
    }
  }

  public update(
    dt: number,
    input: InputState,
    world: WorldCollisionQuery,
    camera: THREE.PerspectiveCamera,
    hooks?: TravelerAudioHooks
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const jumpJustPressed = input.jump && !this.jumpWasPressed;
    this.jumpWasPressed = input.jump;
    if (this.climbCooldown > 0) {
      this.climbCooldown = Math.max(0, this.climbCooldown - safeDt);
    }

    // Water & cave detection
    const wasSwimming = this.isSwimming;
    const feetInWater = world.isWater(
      Math.floor(this.position.x),
      Math.floor(this.position.y + 0.45),
      Math.floor(this.position.z)
    );
    this.isSwimming = feetInWater || this.position.y < SEA_LEVEL + 0.35;
    if (!wasSwimming && this.isSwimming) {
      const plungeIntensity = Math.min(1.0, Math.max(0.32, Math.abs(this.velocity.y) / 11));
      hooks?.onWaterSplash?.(plungeIntensity);
    } else if (wasSwimming && !this.isSwimming) {
      hooks?.onWaterSplash?.(0.38);
    }
    if (this.isSwimming) {
      if (this.isGliding) {
        this.isGliding = false;
        hooks?.onGliderToggle?.(false);
      }
      this.isClimbing = false;
    }

    const surfaceY = world.getSurfaceHeight(this.position.x, this.position.z);
    this.isInCave = this.position.y < surfaceY - 3.5;

    // Camera-relative horizontal directions
    const forwardX = Math.sin(this.camYaw);
    const forwardZ = Math.cos(this.camYaw);
    const rightX = -Math.cos(this.camYaw);
    const rightZ = Math.sin(this.camYaw);

    let ix = 0;
    let iz = 0;
    if (input.forward) {
      ix += forwardX;
      iz += forwardZ;
    }
    if (input.backward) {
      ix -= forwardX;
      iz -= forwardZ;
    }
    if (input.right) {
      ix += rightX;
      iz += rightZ;
    }
    if (input.left) {
      ix -= rightX;
      iz -= rightZ;
    }

    _moveDir.set(ix, 0, iz);
    const hasMove = _moveDir.lengthSq() > 0.001;
    if (hasMove) _moveDir.normalize();

    // --- STATE 0: SITTING TO REST ANYWHERE ON SOLID GROUND ---
    if (this.isSitting) {
      if (hasMove || jumpJustPressed || this.isSwimming || !this.isGrounded) {
        this.isSitting = false;
      } else {
        this.velocity.set(0, 0, 0);
        this.speed = 0;
        this.bankAngle = THREE.MathUtils.damp(this.bankAngle, 0, 8, safeDt);
        this.moveWithCollision(safeDt, world);
        if (!this.isGrounded) {
          this.isSitting = false;
        }
        this.animateRig(safeDt, surfaceY);
        this.updateCamera(safeDt, camera, world);
        return;
      }
    }

    // --- STATE 1: CLIFF CLIMBING ---
    if (this.isClimbing) {
      this.updateClimbing(safeDt, input, jumpJustPressed, world, hooks);
      this.root.position.copy(this.position);
      this.root.rotation.y = this.facingYaw;
      this.animateRig(safeDt, surfaceY);
      this.updateCamera(safeDt, camera, world);
      return;
    }

    // Check if pressing forward into a tall climbable cliff wall (>= 2 blocks high)
    if (
      this.climbCooldown <= 0 &&
      !this.isSwimming &&
      input.forward &&
      hasMove
    ) {
      const wall = this.detectClimbableWall(_moveDir.x, _moveDir.z, world);
      if (wall) {
        if (this.isGliding) {
          this.isGliding = false;
          hooks?.onGliderToggle?.(false);
        }
        this.isClimbing = true;
        this.isGrounded = false;
        this.wallNormalX = wall.nx;
        this.wallNormalZ = wall.nz;
        this.velocity.set(0, 0, 0);
        this.facingYaw = Math.atan2(-wall.nx, -wall.nz);
        hooks?.onClimbHold?.();
        this.root.position.copy(this.position);
        this.root.rotation.y = this.facingYaw;
        this.animateRig(safeDt, surfaceY);
        this.updateCamera(safeDt, camera, world);
        return;
      }
    }

    // --- STATE 2: HANG GLIDING ---
    if (this.isGliding) {
      const turnRate = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      if (turnRate !== 0) {
        this.facingYaw += turnRate * 1.45 * safeDt;
      } else {
        this.facingYaw = dampAngle(this.facingYaw, this.camYaw, 2.8, safeDt);
      }

      const targetBank = turnRate * 0.36;
      this.bankAngle = THREE.MathUtils.damp(this.bankAngle, targetBank, 7, safeDt);

      const glideSpeed = input.forward ? 21.5 : input.backward ? 12.5 : 17.2;
      const gx = Math.sin(this.facingYaw) * glideSpeed;
      const gz = Math.cos(this.facingYaw) * glideSpeed;

      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, gx, 4.5, safeDt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, gz, 4.5, safeDt);

      const clearance = this.position.y - surfaceY;
      const thermalLift = surfaceY > 44 && clearance > 3 && clearance < 26 ? 1.45 : 0;
      const targetSink = -2.35 + thermalLift - (input.forward ? 0.65 : 0);
      this.velocity.y = THREE.MathUtils.damp(this.velocity.y, targetSink, 4.0, safeDt);
    } else if (this.isSwimming) {
      // --- STATE 3: SWIMMING ---
      const swimSpeed = input.sprint ? 6.8 : 4.8;
      const tx = hasMove ? _moveDir.x * swimSpeed : 0;
      const tz = hasMove ? _moveDir.z * swimSpeed : 0;
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, tx, 6, safeDt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, tz, 6, safeDt);

      const targetWaterY = SEA_LEVEL + 0.15;
      const buoy = (targetWaterY - this.position.y) * 9.0;
      this.velocity.y = THREE.MathUtils.damp(
        this.velocity.y,
        input.jump ? 4.8 : buoy,
        5,
        safeDt
      );

      if (hasMove) {
        const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
        this.facingYaw = dampAngle(this.facingYaw, targetYaw, 8, safeDt);
      }
      this.bankAngle = THREE.MathUtils.damp(this.bankAngle, 0, 8, safeDt);
    } else {
      // --- STATE 4: GROUNDED / AIRBORNE ---
      const spyglassDamp = this.isSpyglassActive ? 0.55 : 1.0;
      const targetSpeed = hasMove
        ? (input.sprint ? 12.4 : 7.6) * this.speedMultiplier * spyglassDamp
        : 0;
      const tx = hasMove ? _moveDir.x * targetSpeed : 0;
      const tz = hasMove ? _moveDir.z * targetSpeed : 0;
      const accel = this.isGrounded ? 13.5 : 5.5;

      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, tx, accel, safeDt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, tz, accel, safeDt);

      if (this.isGrounded) {
        this.coyoteTimer = 0.14;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - safeDt);
      }

      if (jumpJustPressed && this.coyoteTimer > 0) {
        this.velocity.y = 10.6;
        this.isGrounded = false;
        this.coyoteTimer = 0;
        hooks?.onJump?.();
      } else if (!this.isGrounded) {
        // Apply gravity ONLY while airborne so resting on flat ground never oscillates!
        this.velocity.y -= 26.5 * safeDt;
        if (this.velocity.y < -34) this.velocity.y = -34;
      }

      if (hasMove) {
        const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
        this.facingYaw = dampAngle(this.facingYaw, targetYaw, 11, safeDt);
      }
      this.bankAngle = THREE.MathUtils.damp(this.bankAngle, 0, 9, safeDt);
    }

    const prevVy = this.velocity.y;
    const wasGrounded = this.isGrounded;
    this.moveWithCollision(safeDt, world);

    if (!wasGrounded && this.isGrounded) {
      if (this.isGliding) {
        this.isGliding = false;
        hooks?.onGliderToggle?.(false);
      }
      if (prevVy < -5.5) {
        hooks?.onLand?.(Math.abs(prevVy));
      }
    }

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);

    if ((this.isGrounded || this.isSwimming) && this.speed > 1.2) {
      this.stepAudioAccum += safeDt * (this.speed * 0.255);
      if (this.stepAudioAccum >= 1) {
        this.stepAudioAccum = 0;
        hooks?.onFootstep?.(this.isSwimming, input.sprint);
      }
    } else if (this.isGrounded || this.isSwimming) {
      // Prime accumulator at rest so the very first step triggers promptly when starting to walk
      this.stepAudioAccum = Math.max(this.stepAudioAccum, 0.72);
    }

    this.animateRig(safeDt, surfaceY);
    this.updateCamera(safeDt, camera, world);
  }

  private detectClimbableWall(
    dirX: number,
    dirZ: number,
    world: WorldCollisionQuery
  ): { nx: number; nz: number } | null {
    // Check primary cardinal direction the traveler is pushing toward
    const candidates: Array<[number, number]> =
      Math.abs(dirX) >= Math.abs(dirZ)
        ? [
            [Math.sign(dirX), 0],
            [0, Math.sign(dirZ)],
          ]
        : [
            [0, Math.sign(dirZ)],
            [Math.sign(dirX), 0],
          ];

    const reach = 0.56;
    for (const [cx, cz] of candidates) {
      if (cx === 0 && cz === 0) continue;
      const probeX = Math.floor(this.position.x + cx * reach);
      const probeZ = Math.floor(this.position.z + cz * reach);
      const lowSolid = world.isSolid(probeX, Math.floor(this.position.y + 0.55), probeZ);
      const highSolid = world.isSolid(probeX, Math.floor(this.position.y + 1.35), probeZ);
      // Require at least 2 blocks of solid cliff face so 1-block hills still auto-step naturally
      if (lowSolid && highSolid) {
        return { nx: -cx, nz: -cz };
      }
    }
    return null;
  }

  private updateClimbing(
    dt: number,
    input: InputState,
    jumpJustPressed: boolean,
    world: WorldCollisionQuery,
    hooks?: TravelerAudioHooks
  ): void {
    // Wall-jump off cliff!
    if (jumpJustPressed) {
      this.isClimbing = false;
      this.climbCooldown = 0.28;
      this.velocity.x = this.wallNormalX * 6.8;
      this.velocity.z = this.wallNormalZ * 6.8;
      this.velocity.y = 9.8;
      this.facingYaw = Math.atan2(this.wallNormalX, this.wallNormalZ);
      hooks?.onJump?.();
      return;
    }

    // Face cleanly into the cliff wall
    this.facingYaw = dampAngle(
      this.facingYaw,
      Math.atan2(-this.wallNormalX, -this.wallNormalZ),
      14,
      dt
    );
    this.bankAngle = THREE.MathUtils.damp(this.bankAngle, 0, 10, dt);

    const climbUpSpeed = input.sprint ? 6.6 : 4.8;
    const climbDownSpeed = 4.4;
    const shimmySpeed = 3.5;

    let vy = 0;
    if (input.forward) vy = climbUpSpeed;
    else if (input.backward) vy = -climbDownSpeed;

    // Wall tangent (right side when facing into the wall)
    const rightX = -this.wallNormalZ;
    const rightZ = this.wallNormalX;
    let strafe = 0;
    if (input.right) strafe += 1;
    if (input.left) strafe -= 1;

    const r = 0.32;
    const h = 1.72;

    // Vertical climb movement
    if (vy !== 0) {
      const nextY = this.position.y + vy * dt;
      if (vy > 0) {
        // Check ceiling clearance
        if (!this.collidesBox(this.position.x, nextY, this.position.z, r, h, world)) {
          this.position.y = nextY;
        }
      } else {
        // Climbing down: if boots touch solid ground, dismount cleanly!
        const footHalfY = Math.floor((nextY - 0.005) * 2);
        if (this.hasSolidAtHalfY(this.position.x, footHalfY, this.position.z, r, world)) {
          this.position.y = (footHalfY + 1) * 0.5;
          this.isClimbing = false;
          this.isGrounded = true;
          this.velocity.set(0, 0, 0);
          return;
        }
        this.position.y = nextY;
      }
    }

    // Sideways shimmy along cliff wall
    if (strafe !== 0) {
      const nextX = this.position.x + rightX * strafe * shimmySpeed * dt;
      const nextZ = this.position.z + rightZ * strafe * shimmySpeed * dt;
      if (!this.collidesBox(nextX, this.position.y, nextZ, r, h, world)) {
        this.position.x = nextX;
        this.position.z = nextZ;
      }
    }

    // Check if wall still exists in front of chest / waist
    const probeX = Math.floor(this.position.x - this.wallNormalX * 0.62);
    const probeZ = Math.floor(this.position.z - this.wallNormalZ * 0.62);
    const waistWall = world.isSolid(probeX, Math.floor(this.position.y + 0.45), probeZ);
    const chestWall = world.isSolid(probeX, Math.floor(this.position.y + 1.25), probeZ);

    // Mantle smoothly over top of cliff ledge!
    if (!chestWall && waistWall && input.forward) {
      const topY = Math.floor(this.position.y + 0.45) + 1.0;
      const landX = this.position.x - this.wallNormalX * 0.55;
      const landZ = this.position.z - this.wallNormalZ * 0.55;
      if (!this.collidesBox(landX, topY, landZ, r, h, world)) {
        this.position.set(landX, topY, landZ);
        this.velocity.set(-this.wallNormalX * 2.4, 2.2, -this.wallNormalZ * 2.4);
        this.isClimbing = false;
        this.isGrounded = true;
        this.climbCooldown = 0.25;
        hooks?.onMantle?.();
        return;
      }
    }

    // If wall disappeared completely (shimmied off edge), release cleanly
    if (!waistWall && !chestWall) {
      this.isClimbing = false;
      this.climbCooldown = 0.2;
      return;
    }

    // Climbing animation & cute hand-hold pebble taps
    const moveMag = Math.hypot(vy, strafe * shimmySpeed);
    this.speed = moveMag;
    if (moveMag > 0.2) {
      this.climbCycle += dt * (moveMag * 1.9);
      this.climbAudioAccum += dt * (moveMag * 0.52);
      if (this.climbAudioAccum >= 1) {
        this.climbAudioAccum = 0;
        hooks?.onClimbHold?.();
      }
    }
  }

  private sampleSolidAtHalf(
    hx: number,
    hy: number,
    hz: number,
    world: WorldCollisionQuery
  ): boolean {
    if (world.isSolidFine) {
      return world.isSolidFine(hx * 0.5 + 0.25, hy * 0.5 + 0.25, hz * 0.5 + 0.25);
    }
    return world.isSolid(hx >> 1, hy >> 1, hz >> 1);
  }

  private hasSolidAtHalfY(
    px: number,
    halfY: number,
    pz: number,
    r: number,
    world: WorldCollisionQuery
  ): boolean {
    const minX = Math.floor((px - r) * 2);
    const maxX = Math.floor((px + r) * 2);
    const minZ = Math.floor((pz - r) * 2);
    const maxZ = Math.floor((pz + r) * 2);
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (this.sampleSolidAtHalf(x, halfY, z, world)) return true;
      }
    }
    return false;
  }

  private collidesBox(
    px: number,
    py: number,
    pz: number,
    r: number,
    h: number,
    world: WorldCollisionQuery
  ): boolean {
    const minX = Math.floor((px - r) * 2);
    const maxX = Math.floor((px + r) * 2);
    const minY = Math.floor((py + 0.08) * 2);
    const maxY = Math.floor((py + h) * 2);
    const minZ = Math.floor((pz - r) * 2);
    const maxZ = Math.floor((pz + r) * 2);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (this.sampleSolidAtHalf(x, y, z, world)) return true;
        }
      }
    }
    return false;
  }

  private moveWithCollision(dt: number, world: WorldCollisionQuery): void {
    const r = 0.30;
    const h = 1.72;

    // Horizontal X with effortless 0.5m stair/doorstep auto-step & 1.0m terrain hill auto-step!
    const nextX = this.position.x + this.velocity.x * dt;
    if (!this.collidesBox(nextX, this.position.y, this.position.z, r, h, world)) {
      this.position.x = nextX;
    } else if (this.isGrounded || this.isSwimming) {
      const stepHalf = Math.floor(this.position.y * 2 + 0.01) * 0.5 + 0.5;
      const stepFull = Math.floor(this.position.y * 2 + 0.01) * 0.5 + 1.0;
      if (!this.collidesBox(nextX, stepHalf, this.position.z, r, h, world)) {
        this.position.x = nextX;
        this.position.y = stepHalf;
        this.velocity.y = 0;
      } else if (!this.collidesBox(nextX, stepFull, this.position.z, r, h, world)) {
        this.position.x = nextX;
        this.position.y = stepFull;
        this.velocity.y = 0;
      } else {
        this.velocity.x = 0;
      }
    } else {
      this.velocity.x = 0;
    }

    // Horizontal Z with effortless 0.5m stair/doorstep auto-step & 1.0m terrain hill auto-step!
    const nextZ = this.position.z + this.velocity.z * dt;
    if (!this.collidesBox(this.position.x, this.position.y, nextZ, r, h, world)) {
      this.position.z = nextZ;
    } else if (this.isGrounded || this.isSwimming) {
      const stepHalf = Math.floor(this.position.y * 2 + 0.01) * 0.5 + 0.5;
      const stepFull = Math.floor(this.position.y * 2 + 0.01) * 0.5 + 1.0;
      if (!this.collidesBox(this.position.x, stepHalf, nextZ, r, h, world)) {
        this.position.z = nextZ;
        this.position.y = stepHalf;
        this.velocity.y = 0;
      } else if (!this.collidesBox(this.position.x, stepFull, nextZ, r, h, world)) {
        this.position.z = nextZ;
        this.position.y = stepFull;
        this.velocity.y = 0;
      } else {
        this.velocity.z = 0;
      }
    } else {
      this.velocity.z = 0;
    }

    // Vertical Y: rock-solid zero-jitter resting contact at 0.5m half-voxel precision!
    if (this.isGrounded && this.velocity.y === 0 && !this.isSwimming) {
      const supportHalfY = Math.floor((this.position.y - 0.02) * 2);
      if (this.hasSolidAtHalfY(this.position.x, supportHalfY, this.position.z, r, world)) {
        this.position.y = (supportHalfY + 1) * 0.5;
        this.isGrounded = true;
      } else {
        this.isGrounded = false;
      }
    } else {
      const nextY = this.position.y + this.velocity.y * dt;
      if (this.velocity.y <= 0) {
        const footHalfY = Math.floor((nextY - 0.001) * 2);
        if (this.hasSolidAtHalfY(this.position.x, footHalfY, this.position.z, r, world)) {
          this.position.y = (footHalfY + 1) * 0.5;
          this.velocity.y = 0;
          this.isGrounded = true;
        } else {
          this.position.y = nextY;
          this.isGrounded = false;
        }
      } else {
        // Rising: check exact ceiling contact at 0.5m precision
        const headHalfY = Math.floor((nextY + h) * 2);
        if (this.hasSolidAtHalfY(this.position.x, headHalfY, this.position.z, r, world)) {
          this.position.y = headHalfY * 0.5 - h - 0.01;
          this.velocity.y = 0;
        } else {
          this.position.y = nextY;
          this.isGrounded = false;
        }
      }
    }

    // Safety floor guard
    if (this.position.y < 3) {
      const sh = world.getSurfaceHeight(this.position.x, this.position.z);
      this.position.y = sh + 1.0;
      this.velocity.y = 0;
      this.isGrounded = true;
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;
  }

  private animateRig(dt: number, surfaceY: number): void {
    const glideTarget = this.isGliding ? 1 : 0;
    this.glideDeploy = THREE.MathUtils.damp(this.glideDeploy, glideTarget, 11, dt);
    this.gliderGroup.visible = this.glideDeploy > 0.02;
    this.gliderGroup.scale.setScalar(Math.max(0.001, this.glideDeploy));

    const pitchLean = this.isSitting
      ? -0.06
      : this.isClimbing
        ? -0.08
        : this.isGliding
          ? 0.24
          : this.isSwimming
            ? 0.42
            : Math.min(0.14, this.speed * 0.012);
    this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(
      this.bodyTiltGroup.rotation.x,
      pitchLean,
      9,
      dt
    );
    this.bodyTiltGroup.rotation.z = THREE.MathUtils.damp(
      this.bodyTiltGroup.rotation.z,
      this.bankAngle,
      8,
      dt
    );

    if (this.isSitting) {
      // Cozy, grounded sitting-to-rest animation (legs stretched slightly outward, hands on lap, calm gaze)
      this.sitCycle += dt * 1.25;
      const breath = Math.sin(this.sitCycle) * 0.025;
      this.bodyTiltGroup.position.y = THREE.MathUtils.damp(this.bodyTiltGroup.position.y, -0.50, 11, dt);
      this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(
        this.bodyTiltGroup.rotation.x,
        -0.06 + breath,
        8,
        dt
      );
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, -1.50, 11, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -1.44, 11, dt);
      this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, -0.22, 10, dt);
      this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0.22, 10, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -0.58 + breath, 9, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -0.52 - breath, 9, dt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.16, 9, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.16, 9, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(
        this.headGroup.rotation.y,
        Math.sin(this.sitCycle * 0.52) * 0.24,
        4.5,
        dt
      );
      this.headGroup.rotation.x = THREE.MathUtils.damp(
        this.headGroup.rotation.x,
        0.04 + Math.sin(this.sitCycle * 0.85) * 0.035,
        4.5,
        dt
      );
    } else if (this.isClimbing) {
      // Alternating arm reach & knee drive against cliff wall
      const reach = Math.sin(this.climbCycle);
      this.leftArmPivot.rotation.x = -2.15 + reach * 0.55;
      this.rightArmPivot.rotation.x = -2.15 - reach * 0.55;
      this.leftArmPivot.rotation.z = -0.18;
      this.rightArmPivot.rotation.z = 0.18;
      this.leftLegPivot.rotation.x = -0.35 - reach * 0.42;
      this.rightLegPivot.rotation.x = -0.35 + reach * 0.42;
      this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, 0, 12, dt);
      this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0, 12, dt);
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, -0.15, 8, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, 0, 8, dt);
      this.bodyTiltGroup.position.y = THREE.MathUtils.damp(this.bodyTiltGroup.position.y, 0, 10, dt);
    } else if (this.isGliding) {
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -2.55, 10, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -2.55, 10, dt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, -0.22, 10, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, 0.22, 10, dt);
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0.35, 8, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, 0.22, 8, dt);
      this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, 0, 12, dt);
      this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0, 12, dt);
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, 0, 8, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, 0, 8, dt);
      this.bodyTiltGroup.position.y = THREE.MathUtils.damp(this.bodyTiltGroup.position.y, 0, 8, dt);
    } else if (this.speed > 0.35) {
      this.walkCycle += dt * (this.speed * 1.15);
      const swing = Math.sin(this.walkCycle) * (this.isSwimming ? 0.55 : 0.72);
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
      this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, 0, 12, dt);
      this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0, 12, dt);
      this.leftArmPivot.rotation.x = -swing * 0.85;
      this.rightArmPivot.rotation.x = swing * 0.85;
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0, 10, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, 0, 10, dt);
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, 0, 10, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, 0, 10, dt);
      this.bodyTiltGroup.position.y = Math.abs(Math.cos(this.walkCycle)) * 0.08;
    } else {
      // Calm, grounded idle breathing (zero vertical bounce at rest!)
      this.walkCycle += dt * 1.8;
      const breath = Math.sin(this.walkCycle) * 0.025;
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0, 12, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, 0, 12, dt);
      this.leftLegPivot.rotation.z = THREE.MathUtils.damp(this.leftLegPivot.rotation.z, 0, 12, dt);
      this.rightLegPivot.rotation.z = THREE.MathUtils.damp(this.rightLegPivot.rotation.z, 0, 12, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, breath, 10, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -breath, 10, dt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.05, 10, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.05, 10, dt);
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, 0, 8, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, 0, 8, dt);
      this.bodyTiltGroup.position.y = THREE.MathUtils.damp(this.bodyTiltGroup.position.y, 0, 14, dt);
    }

    const windFlutter =
      Math.sin(performance.now() * 0.008) * (0.08 + Math.min(0.28, this.speed * 0.02));
    this.scarfTail.rotation.x = -0.18 - Math.min(0.42, this.speed * 0.025) + windFlutter;
    this.scarfTail.rotation.y = windFlutter * 0.9;

    const heightAboveGround = Math.max(0, this.position.y - (surfaceY + 1));
    const shadowVis = Math.max(0, 1 - heightAboveGround / 8);
    this.contactShadow.visible = shadowVis > 0.02 && !this.isSwimming && !this.isClimbing;
    this.contactShadow.scale.setScalar(this.isSitting ? 1.24 : 1.0);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.48 * shadowVis;
  }

  private updateCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    world: WorldCollisionQuery
  ): void {
    const targetFov = this.isSpyglassActive
      ? this.spyglassFov
      : this.isGliding
        ? 73
        : this.isRidingShip
          ? 71
          : this.isRidingCaravan
            ? 67
            : this.isSitting
              ? 58
              : this.isSailing
                ? this.speed > 10
                  ? 70
                  : 66
                : this.speed > 10
                  ? 66
                  : 62;
    const fovLambda = this.isSpyglassActive ? 11 : 6;
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, fovLambda, dt);
      camera.updateProjectionMatrix();
    }

    // First-person Brass Spyglass optical view (hide avatar so hat/head never clip the lens)
    this.root.visible = !this.isSpyglassActive;
    if (this.isSpyglassActive) {
      const eyeY = this.position.y + (this.isSitting ? 1.15 : this.isSailing ? 1.85 : 1.78);
      const cosP = Math.cos(this.camPitch);
      const sinP = Math.sin(this.camPitch);
      const dirX = Math.sin(this.camYaw) * cosP;
      const dirY = -sinP;
      const dirZ = Math.cos(this.camYaw) * cosP;

      _desiredCamPos.set(this.position.x + dirX * 0.35, eyeY, this.position.z + dirZ * 0.35);
      _camTarget.set(
        _desiredCamPos.x + dirX * 40,
        _desiredCamPos.y + dirY * 40,
        _desiredCamPos.z + dirZ * 40
      );

      this.smoothCamPos.x = THREE.MathUtils.damp(this.smoothCamPos.x, _desiredCamPos.x, 18, dt);
      this.smoothCamPos.y = THREE.MathUtils.damp(this.smoothCamPos.y, _desiredCamPos.y, 18, dt);
      this.smoothCamPos.z = THREE.MathUtils.damp(this.smoothCamPos.z, _desiredCamPos.z, 18, dt);
      this.smoothLookAt.copy(_camTarget);
      this.camInitialized = true;

      camera.position.copy(this.smoothCamPos);
      camera.lookAt(this.smoothLookAt);
      return;
    }

    const dist = this.isGliding
      ? this.camDistance + 2.4
      : this.isRidingShip
        ? this.camDistance + 7.2
        : this.isRidingCaravan
          ? this.camDistance + 2.8
          : this.isSitting
            ? Math.max(4.6, this.camDistance - 1.3)
            : this.isSailing
              ? this.camDistance + 2.1
              : this.camDistance;
    _camTarget.set(
      this.position.x,
      this.position.y +
        (this.isRidingShip
          ? 2.2
          : this.isRidingCaravan
            ? 1.35
            : this.isSitting
              ? 1.02
              : this.isSailing
                ? 1.85
                : 1.65),
      this.position.z
    );

    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    const ox = -Math.sin(this.camYaw) * cosP * dist;
    const oz = -Math.cos(this.camYaw) * cosP * dist;
    const oy = sinP * dist + 0.7;

    _desiredCamPos.set(_camTarget.x + ox, _camTarget.y + oy, _camTarget.z + oz);

    const isPointSolid = (wx: number, wy: number, wz: number): boolean =>
      world.isSolidFine
        ? world.isSolidFine(wx, wy, wz)
        : world.isSolid(Math.floor(wx), Math.floor(wy), Math.floor(wz));

    _rayDir.subVectors(_desiredCamPos, _camTarget);
    const fullLen = _rayDir.length();
    let hitWall = false;
    if (fullLen > 0.35) {
      _rayDir.divideScalar(fullLen);
      // Perpendicular horizontal vector to test a narrow camera-frustum clearance envelope
      const horizLen = Math.hypot(_rayDir.x, _rayDir.z) || 1;
      const sideX = (-_rayDir.z / horizLen) * 0.22;
      const sideZ = (_rayDir.x / horizLen) * 0.22;
      let safeDist = fullLen;
      for (let d = 0.35; d <= fullLen; d += 0.20) {
        const wx = _camTarget.x + _rayDir.x * d;
        const wy = _camTarget.y + _rayDir.y * d;
        const wz = _camTarget.z + _rayDir.z * d;
        if (
          isPointSolid(wx, wy, wz) ||
          isPointSolid(wx, wy + 0.18, wz) ||
          isPointSolid(wx, wy - 0.16, wz) ||
          isPointSolid(wx + sideX, wy, wz + sideZ) ||
          isPointSolid(wx - sideX, wy, wz - sideZ)
        ) {
          hitWall = true;
          safeDist = Math.max(0.42, d - 0.36);
          break;
        }
      }
      _desiredCamPos.copy(_camTarget).addScaledVector(_rayDir, safeDist);
    }

    if (!this.camInitialized) {
      this.smoothCamPos.copy(_desiredCamPos);
      this.smoothLookAt.copy(_camTarget);
      this.camInitialized = true;
    } else {
      const posLambda = hitWall ? 26 : 12;
      this.smoothCamPos.x = THREE.MathUtils.damp(this.smoothCamPos.x, _desiredCamPos.x, posLambda, dt);
      this.smoothCamPos.y = THREE.MathUtils.damp(this.smoothCamPos.y, _desiredCamPos.y, posLambda, dt);
      this.smoothCamPos.z = THREE.MathUtils.damp(this.smoothCamPos.z, _desiredCamPos.z, posLambda, dt);

      // Never let damped camera interpolation pass inside a solid cave/mine block (prevents X-ray clipping)
      if (isPointSolid(this.smoothCamPos.x, this.smoothCamPos.y, this.smoothCamPos.z)) {
        this.smoothCamPos.copy(_desiredCamPos);
      }

      this.smoothLookAt.x = THREE.MathUtils.damp(this.smoothLookAt.x, _camTarget.x, 14, dt);
      this.smoothLookAt.y = THREE.MathUtils.damp(this.smoothLookAt.y, _camTarget.y, 14, dt);
      this.smoothLookAt.z = THREE.MathUtils.damp(this.smoothLookAt.z, _camTarget.z, 14, dt);
    }

    camera.position.copy(this.smoothCamPos);
    camera.lookAt(this.smoothLookAt);
  }

  public dispose(): void {
    safeDisposeObject3D(this.root);
  }
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(10, 16, 26, 0.9)');
  grad.addColorStop(0.55, 'rgba(10, 16, 26, 0.4)');
  grad.addColorStop(1, 'rgba(10, 16, 26, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
