import * as THREE from 'three';
import {
  MV,
  buildVoxelLantern,
  compileVolumeMesh,
  compileVolumeWithEmissive,
  hexToPal,
  safeDisposeObject3D,
  voxEllipsoid,
  voxLine,
} from './microVoxelActors';
import { CustomPaletteEntry, VoxelVolume } from './voxelVolumeMesher';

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
 * 100% micro-voxel (MV = 0.0625m) procedural wilderness campsite:
 * Sculpted river-stone hearth ring, crisscrossed firewood & glowing ember bed,
 * animated multi-layered voxel flames, warm campfire point light, rising woodsmoke & embers,
 * A-frame canvas traveler's hut/tent with tied-back entry flaps, lashed timber poles,
 * wooden pegs, quilted patchwork bedroll & pillow, split timber log seat, and hanging voxel lantern.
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
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    this.group.visible = false;

    const P: Record<number, CustomPaletteEntry> = {
      1: hexToPal(0x6e7680, 0.035),      // river hearth stone light
      2: hexToPal(0x525a64, 0.035),      // river hearth stone dark
      3: hexToPal(0x536b48, 0.03),       // moss accent on stones
      4: hexToPal(0x5b3b22, 0.03),       // bark & firewood dark
      5: hexToPal(0x8e643e, 0.025),      // split pale heartwood
      6: hexToPal(0x2b2522, 0.02),       // charred wood & ash
      7: hexToPal(0xeee4cf, 0.02),       // cream woven tent canvas
      8: hexToPal(0xdcd0b6, 0.02),       // shaded canvas fold
      9: hexToPal(0xc6472d, 0.02),       // crimson tent trim & blanket
      10: hexToPal(0x4a301d, 0.025),     // lashed timber tent poles & lantern post
      11: hexToPal(0x282328, 0.015),     // cozy shaded tent floor mat
      12: hexToPal(0xe2b14d, 0.02),      // golden quilt stitching / cord
      13: hexToPal(0xf7f2e8, 0.015),     // plump cream pillow
      14: hexToPal(0x323740, 0.02),      // wrought iron hook
      15: hexToPal(0xff6b1f, 0.03, 1),   // glowing coal & ember bed (emissive)
      16: hexToPal(0xff8224, 0.02, 1),   // outer orange flame
      17: hexToPal(0xffdc5c, 0.015, 1),  // bright yellow flame core
    };

    // ========================================================================
    // 1. SCULPTED RIVER-STONE HEARTH RING, CRISSCROSSED LOGS & GLOWING EMBERS
    // ========================================================================
    const hearthVol = new VoxelVolume(26, 10, 26, MV);
    const hc = 13;
    // Ash bed + glowing hot coals at center
    for (let z = -6; z <= 6; z++) {
      for (let x = -6; x <= 6; x++) {
        const d2 = x * x + z * z;
        if (d2 <= 30) {
          hearthVol.set(hc + x, 0, hc + z, d2 <= 18 ? 15 : 6);
          if (d2 <= 12 && (x + z) % 2 === 0) {
            hearthVol.set(hc + x, 1, hc + z, 15);
          }
        }
      }
    }
    // 8 organic river stones encircling the campfire
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const sx = hc + Math.cos(ang) * 9.8;
      const sz = hc + Math.sin(ang) * 9.8;
      voxEllipsoid(hearthVol, sx, 1.4, sz, 2.6, 1.9, 2.3, i % 2 === 0 ? 1 : 2);
      if (i % 3 === 0) {
        hearthVol.set(Math.round(sx), 3, Math.round(sz), 3); // touch of moss
      }
    }
    // Crisscrossed split firewood logs stacked over the coals
    voxLine(hearthVol, hc - 6, 1, hc - 2, hc + 6, 3, hc + 2, 4, 0.85);
    voxLine(hearthVol, hc + 2, 1, hc - 6, hc - 2, 3, hc + 6, 4, 0.85);
    voxLine(hearthVol, hc - 5, 2, hc + 4, hc + 5, 4, hc - 4, 5, 0.7);
    voxLine(hearthVol, hc - 3, 2, hc - 5, hc + 3, 4, hc + 5, 4, 0.7);

    const hearthCompiled = compileVolumeWithEmissive(hearthVol, P, -hc * MV, 0, -hc * MV, {
      seed: 501,
      emissiveColor: 0xff4c0d,
      emissiveIntensity: 1.5,
    });
    this.group.add(hearthCompiled.group);

    // ========================================================================
    // 2. LAYERED ANIMATED DANCING MICRO-VOXEL FLAME TONGUES
    // ========================================================================
    const flameOuterMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const flameInnerMat = new THREE.MeshBasicMaterial({ vertexColors: true });

    const buildFlameMesh = (
      rx: number,
      heightV: number,
      matId: number,
      material: THREE.Material,
      seed: number
    ): THREE.Mesh => {
      const sz = rx * 2 + 2;
      const fv = new VoxelVolume(sz, heightV, sz, MV);
      const fc = Math.floor(sz / 2);
      for (let y = 0; y < heightV; y++) {
        const t = y / Math.max(1, heightV - 1);
        const r = Math.max(0.5, rx * (1 - t * 0.85));
        for (let z = -rx; z <= rx; z++) {
          for (let x = -rx; x <= rx; x++) {
            if (x * x + z * z <= r * r + 0.25) {
              fv.set(fc + x, y, fc + z, matId);
            }
          }
        }
      }
      return compileVolumeMesh(fv, P, -fc * MV, 0, -fc * MV, {
        castShadow: false,
        receiveShadow: false,
        material,
        seed,
      });
    };

    const fMain = buildFlameMesh(3, 10, 16, flameOuterMat, 502);
    fMain.position.set(0, 0.16, 0);
    const fCore = buildFlameMesh(2, 7, 17, flameInnerMat, 503);
    fCore.position.set(0, 0.18, 0);
    const fLeft = buildFlameMesh(2, 6, 16, flameOuterMat, 504);
    fLeft.position.set(-0.14, 0.14, 0.08);
    const fRight = buildFlameMesh(2, 6, 16, flameOuterMat, 505);
    fRight.position.set(0.14, 0.15, -0.08);
    this.flames.push(fMain, fCore, fLeft, fRight);
    this.group.add(fMain, fCore, fLeft, fRight);

    // ========================================================================
    // 3. WARM CAMPFIRE POINTLIGHT
    // ========================================================================
    this.fireLight = new THREE.PointLight(0xff9c42, 4.5, 22, 1.5);
    this.fireLight.position.set(0, 1.35, 0);
    this.group.add(this.fireLight);

    // ========================================================================
    // 4. MICRO-VOXEL A-FRAME CANVAS TRAVELER'S HUT / TENT + QUILTED BEDROLL
    //    (46 × 30 × 52 voxels @ MV = 0.0625m -> 2.875m × 1.875m × 3.25m)
    // ========================================================================
    const tentVol = new VoxelVolume(46, 30, 52, MV);
    const tcx = 23;
    const tcz = 26;
    const peakY = 25;

    // Ground floor mat & cozy dark shaded interior floor
    tentVol.fillBox(tcx - 16, 0, tcz - 20, tcx + 16, 0, tcz + 18, 11);

    // Stepped A-frame canvas walls (front entrance opens cleanly at +Z, back enclosed at -Z)
    for (let y = 0; y <= peakY; y++) {
      const halfSpan = Math.max(1, Math.round(18 * (1 - y / peakY)));
      for (let z = tcz - 20; z <= tcz + 20; z++) {
        const isFrontTrim = z >= tcz + 17 && z <= tcz + 20;
        const isRibSeam = (z - (tcz - 20)) % 8 === 0;
        const wallMat = isFrontTrim ? 9 : isRibSeam ? 8 : 7;

        // Left & right pitched canvas walls (2 voxels thick along slope)
        tentVol.set(tcx - halfSpan, y, z, wallMat);
        if (halfSpan > 1) tentVol.set(tcx - halfSpan + 1, y, z, 8);
        tentVol.set(tcx + halfSpan, y, z, wallMat);
        if (halfSpan > 1) tentVol.set(tcx + halfSpan - 1, y, z, 8);

        // Enclosed rear triangular canvas wall
        if (z === tcz - 20) {
          tentVol.fillBox(tcx - halfSpan, y, z, tcx + halfSpan, y, z, y % 5 === 0 ? 8 : 7);
        }
        // Tied-back open front door flaps framing the cozy entrance
        if (z === tcz + 20 && y <= 14) {
          const flapW = Math.max(2, Math.round(4 - y * 0.15));
          tentVol.fillBox(tcx - halfSpan, y, z, tcx - halfSpan + flapW, y, z + 1, 9);
          tentVol.fillBox(tcx + halfSpan - flapW, y, z, tcx + halfSpan, y, z + 1, 9);
        }
      }
    }

    // Sturdy lashed timber poles (front & rear A-frame uprights + overhanging ridgepole)
    tentVol.fillBox(tcx - 1, 0, tcz - 21, tcx, peakY + 2, tcz - 20, 10);
    tentVol.fillBox(tcx - 1, 0, tcz + 20, tcx, peakY + 2, tcz + 21, 10);
    tentVol.fillBox(tcx - 1, peakY, tcz - 23, tcx, peakY + 1, tcz + 23, 10);
    // Golden lashing rope collars at ridge ends
    tentVol.fillBox(tcx - 1, peakY + 1, tcz + 20, tcx, peakY + 2, tcz + 21, 12);
    tentVol.fillBox(tcx - 1, peakY + 1, tcz - 21, tcx, peakY + 2, tcz - 20, 12);

    // Wooden tent pegs hammered beside the canvas eaves with guy-lines
    for (const sx of [-20, 20]) {
      for (const pz of [tcz - 16, tcz, tcz + 16]) {
        tentVol.fillBox(tcx + sx, 0, pz, tcx + sx, 2, pz, 10);
        voxLine(tentVol, tcx + sx, 2, pz, tcx + (sx > 0 ? 17 : -17), 4, pz, 12, 0);
      }
    }

    // Quilted Traveler's Bedroll & Plump Cream Pillow tucked neatly inside the tent facing the fire!
    for (let z = tcz - 10; z <= tcz + 22; z++) {
      for (let x = tcx - 7; x <= tcx + 7; x++) {
        const isBorder = x === tcx - 7 || x === tcx + 7 || z === tcz + 22;
        const isStitch = (x + z) % 5 === 0;
        tentVol.fillBox(x, 1, z, x, 2, z, isBorder || isStitch ? 12 : 9);
      }
    }
    // Plump sculpted cream pillow at the head of the bedroll
    voxEllipsoid(tentVol, tcx, 3.2, tcz - 2, 6.0, 1.8, 3.4, 13);

    const tentMesh = compileVolumeMesh(tentVol, P, -tcx * MV, 0, -tcz * MV, { seed: 509 });
    tentMesh.position.set(0, 0, -2.55);
    this.group.add(tentMesh);

    // ========================================================================
    // 5. SPLIT TIMBER LOG SEAT OPPOSITE THE TENT
    // ========================================================================
    const logVol = new VoxelVolume(26, 8, 9, MV);
    // Two notched support blocks beneath the split log
    logVol.fillBox(4, 0, 1, 6, 2, 7, 4);
    logVol.fillBox(19, 0, 1, 21, 2, 7, 4);
    // Split log body: dark bark underside/sides, warm pale flat-hewn wood seat top & cut end rings
    logVol.fillBox(1, 2, 1, 24, 5, 7, 4);
    logVol.fillBox(1, 5, 2, 24, 5, 6, 5);
    logVol.fillBox(1, 3, 2, 1, 4, 6, 5);
    logVol.fillBox(24, 3, 2, 24, 4, 6, 5);
    const logSeat = compileVolumeMesh(logVol, P, -13 * MV, 0, -4.5 * MV, { seed: 511 });
    logSeat.position.set(1.55, 0, 0.4);
    logSeat.rotation.y = -0.38;
    this.group.add(logSeat);

    // ========================================================================
    // 6. RUSTIC HANGING CAMP LANTERN POST + MICRO-VOXEL LANTERN
    // ========================================================================
    const postVol = new VoxelVolume(14, 32, 6, MV);
    // Sturdy vertical post + stone collar at base
    postVol.fillBox(1, 0, 1, 4, 2, 4, 2);
    postVol.fillBox(2, 0, 2, 3, 30, 3, 10);
    // Horizontal hanging arm + diagonal corner brace + wrought-iron hook
    postVol.fillBox(2, 28, 2, 11, 29, 3, 10);
    voxLine(postVol, 3, 23, 2, 8, 28, 2, 10, 0.4);
    voxLine(postVol, 3, 23, 3, 8, 28, 3, 10, 0.4);
    postVol.fillBox(10, 26, 2, 10, 27, 3, 14);
    const lanternPost = compileVolumeMesh(postVol, P, -2.5 * MV, 0, -2.5 * MV, { seed: 513 });
    lanternPost.position.set(-1.55, 0, -0.55);
    this.group.add(lanternPost);

    const campLantern = buildVoxelLantern();
    campLantern.group.position.set(-1.05, 1.66, -0.55);
    campLantern.group.scale.setScalar(1.15);
    campLantern.glowMat.emissiveIntensity = 1.25;
    this.lanternGlowMat = campLantern.glowMat;
    this.group.add(campLantern.group);

    // ========================================================================
    // 7. POOLED VOXEL WOODSMOKE PUFFS & RISING EMBER SPARKS (zero GC in loop)
    // ========================================================================
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e9ee,
      roughness: 0.98,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffba42 });

    // Sculpted 3×2×3 puffy micro-voxel smoke cloudlet (cached geometry)
    const smokeVol = new VoxelVolume(4, 3, 4, MV * 1.4);
    smokeVol.fillBox(1, 0, 1, 2, 2, 2, 1);
    smokeVol.fillBox(0, 1, 1, 3, 1, 2, 1);
    smokeVol.fillBox(1, 1, 0, 2, 1, 3, 1);
    const smokeMeshProto = compileVolumeMesh(
      smokeVol,
      { 1: hexToPal(0xe6e9ee, 0.02) },
      -2 * MV * 1.4,
      -1.5 * MV * 1.4,
      -2 * MV * 1.4,
      { castShadow: false, receiveShadow: false, material: smokeMat, seed: 515 }
    );
    const smokeGeo = smokeMeshProto.geometry;
    smokeGeo.userData.shared = true;

    const sparkVol = new VoxelVolume(1, 1, 1, MV * 1.2);
    sparkVol.set(0, 0, 0, 1);
    const sparkMeshProto = compileVolumeMesh(
      sparkVol,
      { 1: hexToPal(0xffba42, 0.0) },
      -0.5 * MV * 1.2,
      -0.5 * MV * 1.2,
      -0.5 * MV * 1.2,
      { castShadow: false, receiveShadow: false, material: sparkMat, seed: 516 }
    );
    const sparkGeo = sparkMeshProto.geometry;
    sparkGeo.userData.shared = true;

    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(smokeGeo, smokeMat);
      this.group.add(m);
      this.smokePuffs.push({
        mesh: m,
        age: (i / 8) * 3.2,
        maxAge: 2.8 + (i % 3) * 0.5,
        driftX: Math.sin(i * 2.1) * 0.25,
        driftZ: Math.cos(i * 1.7) * 0.25,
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

    // Gentle organic flickering campfire light & hanging lantern glow
    const flicker =
      Math.sin(this.elapsed * 9.5) * 0.45 +
      Math.sin(this.elapsed * 16.3) * 0.22 +
      Math.cos(this.elapsed * 5.2) * 0.28;
    const baseIntensity = 3.2 + nightFactor * 7.5;
    this.fireLight.intensity = Math.max(1.5, baseIntensity + flicker * (0.7 + nightFactor * 0.8));
    this.lanternGlowMat.emissiveIntensity = 0.6 + nightFactor * 1.15 + Math.sin(this.elapsed * 6.0) * 0.08;

    // Animate dancing micro-voxel flame tongues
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
    // Explicitly dispose shared smoke/spark geometries owned by this singleton CampSystem
    if (this.smokePuffs[0]) this.smokePuffs[0].mesh.geometry.dispose();
    if (this.embers[0]) this.embers[0].mesh.geometry.dispose();
    safeDisposeObject3D(this.group);
  }
}
