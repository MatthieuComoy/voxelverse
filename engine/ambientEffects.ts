import * as THREE from 'three';
import { ChimneyAnchor, LanternAnchor, WindmillBlueprint } from '../types';

interface SmokeParticle {
  x: number;
  y: number;
  z: number;
  vy: number;
  vx: number;
  vz: number;
  age: number;
  maxAge: number;
  scale: number;
}

interface FireflyParticle {
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  radius: number;
}

const _dummy = new THREE.Object3D();

/**
 * Manages atmospheric village life & environmental effects:
 * - Pooled warm amber lantern point lights (<= 3 active lights)
 * - Rising chimney smoke puffs
 * - Dusk & night glowing fireflies / sunlit golden-hour dust motes
 * - Rotating composite voxel windmill sails
 */
export class AmbientEffectsSystem {
  public readonly group = new THREE.Group();

  // Pooled warm village lantern lights (strictly 3 max for high GPU/WebGL FPS)
  private readonly lanternLights: THREE.PointLight[] = [];

  // Chimney smoke InstancedMesh
  private readonly maxSmoke = 110;
  private readonly smokePool: SmokeParticle[] = [];
  private readonly smokeMesh: THREE.InstancedMesh;
  private smokeSpawnAccum = 0;

  // Fireflies / Sunlit motes Points
  private readonly fireflyCount = 150;
  private readonly fireflies: FireflyParticle[] = [];
  private readonly fireflyPositions: Float32Array;
  private readonly fireflyGeom: THREE.BufferGeometry;
  private readonly fireflyMat: THREE.PointsMaterial;
  private readonly fireflyPoints: THREE.Points;

  // Rotating Windmill sail groups keyed by windmill coordinate string
  private readonly windmillSails = new Map<string, THREE.Group>();

  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    // 1. Pooled warm amber lantern lights
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffaa44, 0, 22, 1.7);
      light.castShadow = false;
      this.group.add(light);
      this.lanternLights.push(light);
    }

    // 2. Chimney smoke puffs (soft pale voxel cubes)
    const smokeGeom = new THREE.BoxGeometry(0.55, 0.55, 0.55);
    const smokeMat = new THREE.MeshLambertMaterial({
      color: 0xe6e8ee,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeom, smokeMat, this.maxSmoke);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.count = 0;
    this.group.add(this.smokeMesh);

    // 3. Procedural soft circular glow texture for fireflies & sunlit motes
    const glowTex = createSoftGlowTexture();
    this.fireflyPositions = new Float32Array(this.fireflyCount * 3);
    for (let i = 0; i < this.fireflyCount; i++) {
      this.fireflies.push({
        baseX: (Math.random() - 0.5) * 90,
        baseY: 2 + Math.random() * 14,
        baseZ: (Math.random() - 0.5) * 90,
        phase: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 0.9,
        radius: 1.5 + Math.random() * 3.0,
      });
    }
    this.fireflyGeom = new THREE.BufferGeometry();
    this.fireflyGeom.setAttribute(
      'position',
      new THREE.BufferAttribute(this.fireflyPositions, 3)
    );
    this.fireflyMat = new THREE.PointsMaterial({
      color: 0xffd766,
      size: 0.95,
      map: glowTex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.fireflyPoints = new THREE.Points(this.fireflyGeom, this.fireflyMat);
    this.fireflyPoints.frustumCulled = false;
    this.group.add(this.fireflyPoints);

    scene.add(this.group);
  }

  public syncWindmills(activeWindmills: WindmillBlueprint[]): void {
    const keepKeys = new Set<string>();
    for (const wm of activeWindmills) {
      const key = `${wm.x},${wm.z}`;
      keepKeys.add(key);
      if (!this.windmillSails.has(key)) {
        const sailGroup = buildWindmillSailGroup(wm);
        this.group.add(sailGroup);
        this.windmillSails.set(key, sailGroup);
      }
    }

    for (const [key, grp] of this.windmillSails.entries()) {
      if (!keepKeys.has(key)) {
        this.group.remove(grp);
        disposeGroup(grp);
        this.windmillSails.delete(key);
      }
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    nightFactor: number,
    lanterns: LanternAnchor[],
    chimneys: ChimneyAnchor[],
    sampleHeight: (x: number, z: number) => number
  ): void {
    this.elapsed += dt;

    // 1. Rotate windmill sails smoothly in the breeze
    for (const sailGroup of this.windmillSails.values()) {
      const rotor = sailGroup.userData.rotor as THREE.Object3D | undefined;
      if (rotor) {
        rotor.rotation.z -= dt * 0.55;
      }
    }

    // 2. Attach up to 3 warm amber point lights to the nearest lanterns during dusk/night
    const warmStrength = Math.max(0.08, nightFactor * 1.15);
    if (lanterns.length > 0 && warmStrength > 0.12) {
      // Find up to 3 nearest lanterns without full sort allocation
      const top: Array<{ l: LanternAnchor; d2: number }> = [];
      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        const dx = l.x - playerPos.x;
        const dz = l.z - playerPos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 68 * 68) continue;
        if (top.length < 3) {
          top.push({ l, d2 });
          top.sort((a, b) => a.d2 - b.d2);
        } else if (d2 < top[2].d2) {
          top[2] = { l, d2 };
          top.sort((a, b) => a.d2 - b.d2);
        }
      }

      for (let i = 0; i < this.lanternLights.length; i++) {
        const light = this.lanternLights[i];
        if (i < top.length) {
          const l = top[i].l;
          const flicker = 1 + Math.sin(this.elapsed * 5.2 + i * 2.1) * 0.06;
          light.position.set(l.x + 0.5, l.y + 0.5, l.z + 0.5);
          light.intensity = 22 * warmStrength * flicker;
        } else {
          light.intensity = 0;
        }
      }
    } else {
      for (const light of this.lanternLights) light.intensity = 0;
    }

    // 3. Spawn & animate chimney smoke puffs
    this.smokeSpawnAccum += dt;
    if (this.smokeSpawnAccum > 0.24 && chimneys.length > 0) {
      this.smokeSpawnAccum = 0;
      for (let i = 0; i < chimneys.length; i++) {
        const c = chimneys[i];
        const dx = c.x - playerPos.x;
        const dz = c.z - playerPos.z;
        if (dx * dx + dz * dz > 95 * 95) continue;
        if (this.smokePool.length < this.maxSmoke && Math.random() > 0.35) {
          this.smokePool.push({
            x: c.x + (Math.random() - 0.5) * 0.25,
            y: c.y,
            z: c.z + (Math.random() - 0.5) * 0.25,
            vx: 0.45 + Math.random() * 0.25,
            vy: 1.15 + Math.random() * 0.45,
            vz: 0.18 + (Math.random() - 0.5) * 0.2,
            age: 0,
            maxAge: 3.6 + Math.random() * 1.6,
            scale: 0.55,
          });
        }
      }
    }

    let alive = 0;
    for (let i = this.smokePool.length - 1; i >= 0; i--) {
      const p = this.smokePool[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.smokePool.splice(i, 1);
        continue;
      }
      const life = p.age / p.maxAge;
      p.x += p.vx * dt;
      p.y += p.vy * dt * (1 - life * 0.35);
      p.z += p.vz * dt;
      const s = (0.65 + life * 1.65) * (1 - life * 0.65);

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(life * 0.8, life * 1.2, 0);
      _dummy.scale.setScalar(Math.max(0.05, s));
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(alive++, _dummy.matrix);
    }
    this.smokeMesh.count = alive;
    if (alive > 0) this.smokeMesh.instanceMatrix.needsUpdate = true;

    // 4. Fireflies at dusk/night, gentle warm sunlit pollen motes during day
    const wrap = 88;
    const half = wrap * 0.5;
    const isNightish = nightFactor > 0.25;
    this.fireflyMat.color.setHex(isNightish ? 0xffe066 : 0xfff7d6);
    this.fireflyMat.size = isNightish ? 1.15 : 0.45;
    this.fireflyMat.opacity = isNightish
      ? Math.min(0.95, 0.3 + nightFactor * 0.7)
      : 0.28;

    const posAttr = this.fireflyGeom.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.fireflyCount; i++) {
      const f = this.fireflies[i];
      const wx =
        playerPos.x +
        ((((f.baseX - playerPos.x + half) % wrap) + wrap) % wrap) -
        half;
      const wz =
        playerPos.z +
        ((((f.baseZ - playerPos.z + half) % wrap) + wrap) % wrap) -
        half;

      const ox = Math.cos(this.elapsed * f.speed + f.phase) * f.radius;
      const oz = Math.sin(this.elapsed * f.speed * 0.8 + f.phase) * f.radius;
      const groundH = sampleHeight(wx + ox, wz + oz);
      const bob = Math.sin(this.elapsed * (f.speed * 1.4) + f.phase * 2) * 1.1;
      const wy = Math.max(groundH + 1.4, groundH + 1.2 + (f.baseY % 6.5) + bob);

      posAttr.setXYZ(i, wx + ox, wy, wz + oz);
    }
    posAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.fireflyGeom.dispose();
    this.fireflyMat.map?.dispose();
    this.fireflyMat.dispose();
    for (const grp of this.windmillSails.values()) {
      disposeGroup(grp);
    }
    this.windmillSails.clear();
  }
}

function buildWindmillSailGroup(wm: WindmillBlueprint): THREE.Group {
  const root = new THREE.Group();
  root.position.set(wm.hubPos[0], wm.hubPos[1], wm.hubPos[2]);

  // Orient facing outward from windmill face
  if (wm.facing === 1) root.rotation.y = Math.PI;
  else if (wm.facing === 2) root.rotation.y = Math.PI / 2;
  else if (wm.facing === 3) root.rotation.y = -Math.PI / 2;

  const rotor = new THREE.Group();
  root.add(rotor);
  root.userData.rotor = rotor;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.85, metalness: 0.05 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.92, metalness: 0.0 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.4, metalness: 0.7 });

  // Central hub axle & cap
  const axle = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 1.3), ironMat);
  rotor.add(axle);

  // 4 timber blades with framed linen cloth sails
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Group();
    blade.rotation.z = (i * Math.PI) / 2;

    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.2, 0.28), woodMat);
    spar.position.set(0, 3.2, 0.2);
    blade.add(spar);

    const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.35, 4.6, 0.12), clothMat);
    cloth.position.set(0.75, 3.6, 0.22);
    cloth.rotation.y = 0.14; // Subtle aerodynamic pitch
    blade.add(cloth);

    // Cross ribs
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.18), woodMat);
      rib.position.set(0.75, 1.8 + r * 1.7, 0.25);
      blade.add(rib);
    }

    rotor.add(blade);
  }

  return root;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 245, 1)');
  grad.addColorStop(0.32, 'rgba(255, 232, 130, 0.85)');
  grad.addColorStop(0.7, 'rgba(255, 200, 80, 0.2)');
  grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}
