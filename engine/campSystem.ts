import * as THREE from 'three';

interface SmokePuff {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  driftX: number;
  driftZ: number;
  speedY: number;
}

interface EmberSpark {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  angle: number;
  radius: number;
  speedY: number;
}

/**
 * Procedural composite 3D voxel wilderness campsite:
 * Ring of mossy hearth stones, crisscrossed firewood, flickering multi-layered flames,
 * warm campfire point light, rising woodsmoke & embers, an A-frame canvas traveler's tent,
 * quilted bedroll, timber log seat, and hanging camp lantern.
 */
export class CampSystem {
  public readonly group = new THREE.Group();
  private readonly campPosition = new THREE.Vector3();
  private active = false;
  private elapsed = 0;

  private readonly fireLight: THREE.PointLight;
  private readonly flames: THREE.Mesh[] = [];
  private readonly smokePuffs: SmokePuff[] = [];
  private readonly embers: EmberSpark[] = [];

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(scene: THREE.Scene) {
    this.group.visible = false;

    // 1. Stone Hearth Ring (8 mossy river stones)
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6f7680, roughness: 0.94, metalness: 0.02 });
    const stoneDarkMat = new THREE.MeshStandardMaterial({ color: 0x565e68, roughness: 0.96, metalness: 0.02 });
    const logMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.92, metalness: 0.02 });
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xff621a,
      emissive: 0xff4c0d,
      emissiveIntensity: 1.5,
      roughness: 0.6,
    });
    const flameOuterMat = new THREE.MeshBasicMaterial({ color: 0xff7b1c });
    const flameInnerMat = new THREE.MeshBasicMaterial({ color: 0xffda57 });
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0xeee4cf, roughness: 0.9, metalness: 0.0 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xc94a30, roughness: 0.85, metalness: 0.0 });
    const darkInteriorMat = new THREE.MeshStandardMaterial({ color: 0x262226, roughness: 0.98 });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x4b311e, roughness: 0.88, metalness: 0.02 });
    const quiltMat = new THREE.MeshStandardMaterial({ color: 0xbd3a3d, roughness: 0.88, metalness: 0.0 });
    const pillowMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.85, metalness: 0.0 });
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffbe4f,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e9ee,
      roughness: 0.98,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffba42 });

    this.materials.push(
      stoneMat,
      stoneDarkMat,
      logMat,
      emberMat,
      flameOuterMat,
      flameInnerMat,
      canvasMat,
      trimMat,
      darkInteriorMat,
      timberMat,
      quiltMat,
      pillowMat,
      lanternGlassMat,
      smokeMat,
      sparkMat
    );

    const stoneGeo = new THREE.BoxGeometry(0.32, 0.22, 0.28);
    this.geometries.push(stoneGeo);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const stone = new THREE.Mesh(stoneGeo, i % 2 === 0 ? stoneMat : stoneDarkMat);
      stone.position.set(Math.cos(ang) * 0.64, 0.11, Math.sin(ang) * 0.64);
      stone.rotation.y = ang + 0.3;
      stone.castShadow = true;
      stone.receiveShadow = true;
      this.group.add(stone);
    }

    // 2. Crisscrossed Firewood Logs + Glowing Ember Bed
    const logGeo = new THREE.BoxGeometry(0.18, 0.16, 0.92);
    const emberBedGeo = new THREE.BoxGeometry(0.68, 0.12, 0.68);
    this.geometries.push(logGeo, emberBedGeo);

    const emberBed = new THREE.Mesh(emberBedGeo, emberMat);
    emberBed.position.set(0, 0.06, 0);
    this.group.add(emberBed);

    const logAngles = [0.25, 1.82, 0.98, 2.55];
    for (let i = 0; i < logAngles.length; i++) {
      const log = new THREE.Mesh(logGeo, logMat);
      log.position.set(0, 0.14 + (i % 2) * 0.08, 0);
      log.rotation.y = logAngles[i];
      log.rotation.x = i % 2 === 0 ? 0.14 : -0.14;
      log.castShadow = true;
      this.group.add(log);
    }

    // 3. Layered Dancing Voxel Flames
    const flameMainGeo = new THREE.BoxGeometry(0.34, 0.56, 0.34);
    const flameSideGeo = new THREE.BoxGeometry(0.22, 0.38, 0.22);
    const flameCoreGeo = new THREE.BoxGeometry(0.18, 0.42, 0.18);
    this.geometries.push(flameMainGeo, flameSideGeo, flameCoreGeo);

    const fMain = new THREE.Mesh(flameMainGeo, flameOuterMat);
    fMain.position.set(0, 0.42, 0);
    const fCore = new THREE.Mesh(flameCoreGeo, flameInnerMat);
    fCore.position.set(0, 0.38, 0);
    const fLeft = new THREE.Mesh(flameSideGeo, flameOuterMat);
    fLeft.position.set(-0.14, 0.3, 0.08);
    const fRight = new THREE.Mesh(flameSideGeo, flameOuterMat);
    fRight.position.set(0.14, 0.32, -0.08);
    this.flames.push(fMain, fCore, fLeft, fRight);
    this.group.add(fMain, fCore, fLeft, fRight);

    // 4. Warm Campfire PointLight (illuminates tent & cozy clearing at dusk/night!)
    this.fireLight = new THREE.PointLight(0xff9c42, 4.5, 22, 1.5);
    this.fireLight.position.set(0, 1.35, 0);
    this.group.add(this.fireLight);

    // 5. Cozy A-Frame Canvas Traveler's Tent (positioned behind the fire at -Z)
    const tentGroup = new THREE.Group();
    tentGroup.position.set(0, 0, -2.55);

    const tentSlopeGeo = new THREE.BoxGeometry(1.75, 0.12, 2.55);
    const tentTrimGeo = new THREE.BoxGeometry(1.78, 0.14, 0.28);
    const tentBackGeo = new THREE.BoxGeometry(2.15, 1.35, 0.12);
    const tentInteriorGeo = new THREE.BoxGeometry(1.85, 1.15, 2.2);
    const poleGeo = new THREE.BoxGeometry(0.12, 1.65, 0.12);
    const ridgeGeo = new THREE.BoxGeometry(0.14, 0.14, 2.75);
    this.geometries.push(tentSlopeGeo, tentTrimGeo, tentBackGeo, tentInteriorGeo, poleGeo, ridgeGeo);

    const leftWall = new THREE.Mesh(tentSlopeGeo, canvasMat);
    leftWall.position.set(-0.62, 0.82, 0);
    leftWall.rotation.z = 0.84;
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;

    const rightWall = new THREE.Mesh(tentSlopeGeo, canvasMat);
    rightWall.position.set(0.62, 0.82, 0);
    rightWall.rotation.z = -0.84;
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;

    const leftTrim = new THREE.Mesh(tentTrimGeo, trimMat);
    leftTrim.position.set(-0.63, 0.83, 1.05);
    leftTrim.rotation.z = 0.84;
    const rightTrim = new THREE.Mesh(tentTrimGeo, trimMat);
    rightTrim.position.set(0.63, 0.83, 1.05);
    rightTrim.rotation.z = -0.84;

    const backPanel = new THREE.Mesh(tentBackGeo, canvasMat);
    backPanel.position.set(0, 0.68, -1.2);
    backPanel.castShadow = true;

    const interiorShadow = new THREE.Mesh(tentInteriorGeo, darkInteriorMat);
    interiorShadow.position.set(0, 0.55, -0.15);

    const frontPole = new THREE.Mesh(poleGeo, timberMat);
    frontPole.position.set(0, 0.82, 1.24);
    const backPole = new THREE.Mesh(poleGeo, timberMat);
    backPole.position.set(0, 0.82, -1.24);
    const ridgePole = new THREE.Mesh(ridgeGeo, timberMat);
    ridgePole.position.set(0, 1.56, 0);

    tentGroup.add(
      leftWall,
      rightWall,
      leftTrim,
      rightTrim,
      backPanel,
      interiorShadow,
      frontPole,
      backPole,
      ridgePole
    );
    this.group.add(tentGroup);

    // 6. Quilted Traveler's Bedroll & Pillow tucked beside the tent facing the warmth
    const bedGeo = new THREE.BoxGeometry(0.92, 0.16, 1.75);
    const pillowGeo = new THREE.BoxGeometry(0.76, 0.18, 0.42);
    this.geometries.push(bedGeo, pillowGeo);

    const bedroll = new THREE.Mesh(bedGeo, quiltMat);
    bedroll.position.set(0.0, 0.08, -1.95);
    bedroll.receiveShadow = true;
    const pillow = new THREE.Mesh(pillowGeo, pillowMat);
    pillow.position.set(0.0, 0.16, -2.55);
    this.group.add(bedroll, pillow);

    // 7. Split Timber Log Seat opposite the tent
    const seatGeo = new THREE.BoxGeometry(1.55, 0.34, 0.42);
    this.geometries.push(seatGeo);
    const logSeat = new THREE.Mesh(seatGeo, logMat);
    logSeat.position.set(1.55, 0.17, 0.4);
    logSeat.rotation.y = -0.38;
    logSeat.castShadow = true;
    logSeat.receiveShadow = true;
    this.group.add(logSeat);

    // 8. Hanging Camp Lantern on a Rustic Timber Post
    const postGeo = new THREE.BoxGeometry(0.14, 1.9, 0.14);
    const armGeo = new THREE.BoxGeometry(0.55, 0.12, 0.12);
    const lanternGeo = new THREE.BoxGeometry(0.24, 0.32, 0.24);
    this.geometries.push(postGeo, armGeo, lanternGeo);

    const post = new THREE.Mesh(postGeo, timberMat);
    post.position.set(-1.55, 0.95, -0.55);
    post.castShadow = true;
    const arm = new THREE.Mesh(armGeo, timberMat);
    arm.position.set(-1.32, 1.84, -0.55);
    const lantern = new THREE.Mesh(lanternGeo, lanternGlassMat);
    lantern.position.set(-1.12, 1.62, -0.55);
    this.group.add(post, arm, lantern);

    // 9. Pooled Woodsmoke Puffs & Rising Ember Sparks (zero GC in loop)
    const smokeGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.geometries.push(smokeGeo, sparkGeo);

    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(smokeGeo, smokeMat);
      this.group.add(m);
      this.smokePuffs.push({
        mesh: m,
        age: (i / 8) * 3.2,
        maxAge: 2.8 + (i % 3) * 0.5,
        driftX: (Math.sin(i * 2.1) * 0.25),
        driftZ: (Math.cos(i * 1.7) * 0.25),
        speedY: 0.72 + (i % 3) * 0.16,
      });
    }

    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat);
      this.group.add(m);
      this.embers.push({
        mesh: m,
        age: (i / 7) * 1.8,
        maxAge: 1.5 + (i % 3) * 0.35,
        angle: i * 1.3,
        radius: 0.15 + (i % 3) * 0.11,
        speedY: 1.05 + (i % 2) * 0.35,
      });
    }

    scene.add(this.group);
  }

  public isActive(): boolean {
    return this.active;
  }

  public getPosition(): THREE.Vector3 | null {
    return this.active ? this.campPosition : null;
  }

  public distanceTo(pos: THREE.Vector3): number {
    if (!this.active) return Infinity;
    return this.campPosition.distanceTo(pos);
  }

  public pitchAt(x: number, groundY: number, z: number, facingYaw: number): void {
    this.campPosition.set(x, groundY, z);
    this.group.position.copy(this.campPosition);
    this.group.rotation.y = facingYaw;
    this.active = true;
    this.group.visible = true;
  }

  public packUp(): void {
    this.active = false;
    this.group.visible = false;
  }

  public update(dt: number, nightFactor: number): void {
    if (!this.active) return;
    this.elapsed += dt;

    // Gentle organic flickering campfire light (warmer & brighter as evening falls!)
    const flicker =
      Math.sin(this.elapsed * 9.5) * 0.45 +
      Math.sin(this.elapsed * 16.3) * 0.22 +
      Math.cos(this.elapsed * 5.2) * 0.28;
    const baseIntensity = 3.2 + nightFactor * 7.5;
    this.fireLight.intensity = Math.max(1.5, baseIntensity + flicker * (0.7 + nightFactor * 0.8));

    // Animate dancing voxel flame tongues
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      const phase = this.elapsed * (8.5 + i * 2.1) + i * 1.7;
      const sy = 0.85 + Math.sin(phase) * 0.26 + Math.cos(phase * 1.6) * 0.12;
      const sx = 0.92 + Math.cos(phase * 0.85) * 0.12;
      f.scale.set(sx, sy, sx);
      f.rotation.y = this.elapsed * (i % 2 === 0 ? 0.9 : -1.1) + i;
    }

    // Update rising soft campfire woodsmoke puffs
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const p = this.smokePuffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) p.age -= p.maxAge;
      const t = p.age / p.maxAge;
      const y = 0.75 + t * p.speedY * p.maxAge;
      p.mesh.position.set(
        p.driftX * t * 2.2 + Math.sin(this.elapsed * 1.5 + i) * 0.12,
        y,
        p.driftZ * t * 2.2
      );
      const s = 0.5 + t * 1.6;
      p.mesh.scale.setScalar(s);
      p.mesh.rotation.y = t * 1.8 + i;
    }

    // Update rising warm ember sparks
    for (let i = 0; i < this.embers.length; i++) {
      const e = this.embers[i];
      e.age += dt;
      if (e.age >= e.maxAge) e.age -= e.maxAge;
      const t = e.age / e.maxAge;
      const a = e.angle + t * 3.4;
      const r = e.radius * (1 + t * 0.9);
      e.mesh.position.set(Math.cos(a) * r, 0.45 + t * e.speedY * e.maxAge, Math.sin(a) * r);
      const s = Math.max(0.05, 1 - t);
      e.mesh.scale.setScalar(s);
    }
  }

  public dispose(): void {
    this.group.parent?.remove(this.group);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
