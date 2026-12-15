import * as THREE from 'three';
import { ChimneyAnchor, LanternAnchor, WaterfallMistAnchor, WindmillBlueprint } from '../types';
import {
  BV,
  compileVolumeMesh,
  getSharedMicroVoxelMaterial,
  hexToPal,
  safeDisposeObject3D,
  voxDiskZ,
} from './microVoxelActors';
import { CustomPaletteEntry, VoxelVolume } from './voxelVolumeMesher';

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
const LIGHT_POOL_SIZE = 4;
const COLOR_LANTERN = new THREE.Color(0xffaa44);
const COLOR_TORCH = new THREE.Color(0xff842b);
const COLOR_CRYSTAL_CYAN = new THREE.Color(0x36e6ff);
const COLOR_CRYSTAL_AMETHYST = new THREE.Color(0xb86bff);

/**
 * Manages atmospheric village life & subterranean environmental effects:
 * - Pooled dynamic point lights (<= 4 active lights: warm village lanterns, flickering mine torches & glowing cave crystals)
 * - Rising chimney smoke puffs & waterfall mist
 * - Dusk & night glowing fireflies / sunlit motes / underground luminous crystal spores & torch embers
 * - Rotating composite voxel windmill sails
 */
export class AmbientEffectsSystem {
  public readonly group = new THREE.Group();

  // Pooled dynamic lights (strictly 4 max for high GPU/WebGL FPS; zero shadows)
  private readonly lanternLights: THREE.PointLight[] = [];
  private readonly topLightAnchors: Array<LanternAnchor | null> = [null, null, null, null];
  private readonly topLightD2 = new Float32Array(LIGHT_POOL_SIZE);

  // Chimney smoke InstancedMesh
  private readonly maxSmoke = 110;
  private readonly smokePool: SmokeParticle[] = [];
  private readonly smokeMesh: THREE.InstancedMesh;
  private smokeSpawnAccum = 0;

  // Waterfall plunge-pool mist & rising spray puffs (1 InstancedMesh draw call)
  private readonly maxMist = 110;
  private readonly mistPool: SmokeParticle[] = [];
  private readonly mistMesh: THREE.InstancedMesh;
  private mistSpawnAccum = 0;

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
    // 1. Pooled dynamic lantern, mine torch & crystal glow point lights
    for (let i = 0; i < LIGHT_POOL_SIZE; i++) {
      const light = new THREE.PointLight(0xffaa44, 0, 24, 1.65);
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

    // 2b. Soft billowing alpine waterfall mist puffs
    const mistGeom = new THREE.IcosahedronGeometry(0.65, 1);
    const mistMat = new THREE.MeshLambertMaterial({
      color: 0xecf8ff,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.mistMesh = new THREE.InstancedMesh(mistGeom, mistMat, this.maxMist);
    this.mistMesh.frustumCulled = false;
    this.mistMesh.count = 0;
    this.group.add(this.mistMesh);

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
    sampleHeight: (x: number, z: number) => number,
    weather?: {
      windSpeed: number;
      windDirX: number;
      windDirZ: number;
      overcast: number;
      precipAmount: number;
    },
    waterfalls?: WaterfallMistAnchor[],
    isInCave = false
  ): void {
    this.elapsed += dt;
    const windSpeed = weather?.windSpeed ?? 3.0;
    const windDirX = weather?.windDirX ?? 0.9;
    const windDirZ = weather?.windDirZ ?? 0.3;
    const overcast = weather?.overcast ?? 0;
    const precipAmount = weather?.precipAmount ?? 0;

    // 1. Rotate windmill sails faster in brisk storm winds
    const sailRate = 0.55 + Math.max(0, windSpeed - 3.0) * 0.11;
    for (const sailGroup of this.windmillSails.values()) {
      const rotor = sailGroup.userData.rotor as THREE.Object3D | undefined;
      if (rotor) {
        rotor.rotation.z -= dt * sailRate;
      }
    }

    // 2. Attach up to 4 dynamic point lights (mine torches & cave crystals stay active day & night;
    //    village lanterns glow during dusk/night, dark storms, or inside underground chambers!)
    const warmStrength = Math.max(0.08, Math.max(nightFactor * 1.15, overcast * 0.72));
    const allowSurfaceLanterns = isInCave || warmStrength > 0.12;
    let foundCount = 0;
    for (let k = 0; k < LIGHT_POOL_SIZE; k++) {
      this.topLightAnchors[k] = null;
      this.topLightD2[k] = 1e9;
    }

    if (lanterns.length > 0) {
      const eyeY = playerPos.y + 1.2;
      const maxRangeSq = 68 * 68;
      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        const kind = l.kind ?? 'lantern';
        if (kind === 'lantern' && !allowSurfaceLanterns) continue;

        const dx = l.x - playerPos.x;
        const dy = l.y - eyeY;
        const dz = l.z - playerPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > maxRangeSq) continue;

        // Zero-allocation insertion into sorted top-4 pool
        if (foundCount < LIGHT_POOL_SIZE || d2 < this.topLightD2[LIGHT_POOL_SIZE - 1]) {
          const insertMax = foundCount < LIGHT_POOL_SIZE ? foundCount : LIGHT_POOL_SIZE - 1;
          let pos = insertMax;
          while (pos > 0 && d2 < this.topLightD2[pos - 1]) {
            this.topLightD2[pos] = this.topLightD2[pos - 1];
            this.topLightAnchors[pos] = this.topLightAnchors[pos - 1];
            pos--;
          }
          this.topLightD2[pos] = d2;
          this.topLightAnchors[pos] = l;
          if (foundCount < LIGHT_POOL_SIZE) foundCount++;
        }
      }

      for (let i = 0; i < this.lanternLights.length; i++) {
        const light = this.lanternLights[i];
        const l = i < foundCount ? this.topLightAnchors[i] : null;
        if (!l) {
          light.intensity = 0;
          continue;
        }
        const kind = l.kind ?? 'lantern';
        const phase = (l.x * 0.37 + l.y * 0.71 + l.z * 0.53) % (Math.PI * 2);
        light.position.set(l.x + 0.5, l.y + 0.65, l.z + 0.5);

        if (kind === 'torch') {
          light.color.copy(COLOR_TORCH);
          light.distance = 22;
          const flicker =
            1 +
            Math.sin(this.elapsed * 7.6 + phase) * 0.08 +
            Math.sin(this.elapsed * 14.3 - phase * 1.7) * 0.045;
          light.intensity = (isInCave ? 28 : 22) * flicker;
        } else if (kind === 'crystal_cyan' || kind === 'crystal_amethyst') {
          light.color.copy(kind === 'crystal_amethyst' ? COLOR_CRYSTAL_AMETHYST : COLOR_CRYSTAL_CYAN);
          light.distance = 25;
          const pulse = 1 + Math.sin(this.elapsed * 2.1 + phase) * 0.13;
          light.intensity = (isInCave ? 25 : 18) * pulse;
        } else {
          light.color.copy(COLOR_LANTERN);
          light.distance = 22;
          const flicker = 1 + Math.sin(this.elapsed * 5.2 + i * 2.1) * 0.06;
          const effStrength = isInCave ? Math.max(1.0, warmStrength) : warmStrength;
          light.intensity = 22 * effStrength * flicker;
        }
      }
    } else {
      for (const light of this.lanternLights) light.intensity = 0;
    }

    // 3. Spawn & animate chimney smoke puffs (leaning dynamically with wind!)
    this.smokeSpawnAccum += dt;
    if (this.smokeSpawnAccum > 0.24 && chimneys.length > 0) {
      this.smokeSpawnAccum = 0;
      const windPush = 0.25 + windSpeed * 0.14;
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
            vx: windDirX * windPush + (Math.random() - 0.5) * 0.25,
            vy: 1.15 + Math.random() * 0.45,
            vz: windDirZ * windPush + (Math.random() - 0.5) * 0.25,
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

    // 3b. Spawn & animate soft rising waterfall spray/mist billows around plunge pools
    this.mistSpawnAccum += dt;
    if (this.mistSpawnAccum > 0.14 && waterfalls && waterfalls.length > 0) {
      this.mistSpawnAccum = 0;
      const windPush = 0.22 + windSpeed * 0.10;
      for (let i = 0; i < waterfalls.length; i++) {
        const wf = waterfalls[i];
        const dx = wf.x - playerPos.x;
        const dz = wf.z - playerPos.z;
        if (dx * dx + dz * dz > 135 * 135) continue;
        const spawns = wf.intensity > 0.65 ? 2 : 1;
        for (let s = 0; s < spawns; s++) {
          if (this.mistPool.length >= this.maxMist) break;
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.random() * Math.max(2.0, wf.radius * 0.72);
          this.mistPool.push({
            x: wf.x + Math.cos(ang) * rad,
            y: wf.y + Math.random() * 1.4,
            z: wf.z + Math.sin(ang) * rad,
            vx: Math.cos(ang) * (0.45 + Math.random() * 0.65) + windDirX * windPush,
            vy: 0.95 + Math.random() * 1.25 * wf.intensity,
            vz: Math.sin(ang) * (0.45 + Math.random() * 0.65) + windDirZ * windPush,
            age: 0,
            maxAge: 2.2 + Math.random() * 1.5,
            scale: 0.85 + wf.intensity * 0.75,
          });
        }
      }
    }

    let mistAlive = 0;
    for (let i = this.mistPool.length - 1; i >= 0; i--) {
      const m = this.mistPool[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.mistPool.splice(i, 1);
        continue;
      }
      const life = m.age / m.maxAge;
      m.x += m.vx * dt;
      m.y += m.vy * dt * (1 - life * 0.55);
      m.z += m.vz * dt;
      const swell = Math.sin(life * Math.PI);
      const s = m.scale * (0.55 + life * 1.9) * (0.35 + swell * 0.75);

      _dummy.position.set(m.x, m.y, m.z);
      _dummy.rotation.set(life * 0.5, life * 0.9, 0);
      _dummy.scale.set(Math.max(0.08, s * 1.25), Math.max(0.08, s * 0.85), Math.max(0.08, s * 1.25));
      _dummy.updateMatrix();
      this.mistMesh.setMatrixAt(mistAlive++, _dummy.matrix);
    }
    this.mistMesh.count = mistAlive;
    if (mistAlive > 0) this.mistMesh.instanceMatrix.needsUpdate = true;

    // 4. Underground bioluminescent crystal spores & warm mine torch embers (when isInCave),
    //    or outdoor fireflies at dusk/night & sunlit pollen motes during day (tuck away in rain/snow!)
    if (isInCave) {
      const nearestKind = foundCount > 0 ? this.topLightAnchors[0]?.kind : undefined;
      const moteHex =
        nearestKind === 'crystal_amethyst'
          ? 0xd69cff
          : nearestKind === 'crystal_cyan'
            ? 0x74f2ff
            : nearestKind === 'torch' || nearestKind === 'lantern'
              ? 0xffb85c
              : 0x8ef4e6;
      this.fireflyMat.color.setHex(moteHex);
      this.fireflyMat.size = 0.72;
      this.fireflyMat.opacity = 0.74;
      this.fireflyPoints.visible = true;

      const wrap = 36;
      const half = wrap * 0.5;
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
        const ox = Math.cos(this.elapsed * f.speed * 0.55 + f.phase) * (f.radius * 0.65);
        const oz = Math.sin(this.elapsed * f.speed * 0.45 + f.phase) * (f.radius * 0.65);
        const driftY = ((f.baseY + this.elapsed * (0.32 + f.speed * 0.18)) % 9.0) - 2.4;
        const wy = playerPos.y + driftY + Math.sin(this.elapsed * f.speed + f.phase) * 0.45;
        posAttr.setXYZ(i, wx + ox, wy, wz + oz);
      }
      posAttr.needsUpdate = true;
      return;
    }

    const wrap = 88;
    const half = wrap * 0.5;
    const isNightish = nightFactor > 0.25;
    const weatherFade = Math.max(0, 1.0 - precipAmount * 1.45);
    this.fireflyMat.color.setHex(isNightish ? 0xffe066 : 0xfff7d6);
    this.fireflyMat.size = isNightish ? 1.15 : 0.45;
    this.fireflyMat.opacity =
      (isNightish ? Math.min(0.95, 0.3 + nightFactor * 0.7) : 0.28) * weatherFade;
    this.fireflyPoints.visible = this.fireflyMat.opacity > 0.02;
    if (!this.fireflyPoints.visible) return;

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
    this.mistMesh.geometry.dispose();
    (this.mistMesh.material as THREE.Material).dispose();
    this.fireflyGeom.dispose();
    this.fireflyMat.map?.dispose();
    this.fireflyMat.dispose();
    for (const grp of this.windmillSails.values()) {
      disposeGroup(grp);
    }
    this.windmillSails.clear();
  }
}

let sharedWindmillRotorGeo: THREE.BufferGeometry | null = null;

function getSharedWindmillRotorGeometry(): THREE.BufferGeometry {
  if (sharedWindmillRotorGeo) return sharedWindmillRotorGeo;
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x523620, 0.025), // dark oak main sail stocks & crossbars
    2: hexToPal(0x7c5432, 0.025), // warm wood lattice ribs
    3: hexToPal(0xf4ecd8, 0.02),  // woven cream linen sailcloth
    4: hexToPal(0xded2b8, 0.02),  // shaded linen seam
    5: hexToPal(0x363b42, 0.02),  // forged iron hub cap & bolts
    6: hexToPal(0xc89a44, 0.02),  // brass hub centerpiece
  };

  // Sculpt the entire 4-blade windmill sail rotor in one crisp BV = 0.125m VoxelVolume
  // X/Y: -6.25m..+6.25m (101v, c=50), Z: 12v (-0.625m..+0.875m)
  const v = new VoxelVolume(101, 101, 12, BV);
  const c = 50;

  // Heavy forged-iron & oak central axle hub
  voxDiskZ(v, c, c, 0, 9, 3.8, 5);
  voxDiskZ(v, c, c, 9, 10, 2.2, 6);

  // Helper to write a voxel rotated by 90° * k around Z
  const setRot = (k: number, lx: number, ly: number, lz: number, mat: number) => {
    let rx = lx;
    let ry = ly;
    if (k === 1) {
      rx = -ly;
      ry = lx;
    } else if (k === 2) {
      rx = -lx;
      ry = -ly;
    } else if (k === 3) {
      rx = ly;
      ry = -lx;
    }
    v.set(c + rx, c + ry, lz, mat);
  };

  for (let k = 0; k < 4; k++) {
    // Sturdy tapered timber stock spar extending 49 voxels (~6.125m) outward
    for (let y = 3; y <= 49; y++) {
      const halfThick = y < 22 ? 1 : 0;
      for (let x = -halfThick; x <= halfThick; x++) {
        setRot(k, x, y, 5, 1);
        setRot(k, x, y, 6, 1);
      }
    }
    // Framed linen sailcloth & timber lattice ribs with stepped aerodynamic pitch
    for (let y = 10; y <= 48; y++) {
      const isCrossBar = y === 10 || y === 18 || y === 26 || y === 34 || y === 42 || y === 48;
      for (let x = 2; x <= 12; x++) {
        // Aerodynamic pitch: outer edge steps slightly forward in Z
        const pitchZ = 6 + Math.floor((x - 2) * 0.25);
        const isEdge = x === 12;
        if (isCrossBar || isEdge) {
          setRot(k, x, y, pitchZ, 2);
          setRot(k, x, y, pitchZ + 1, 2);
        } else {
          setRot(k, x, y, pitchZ, (x + y) % 5 === 0 ? 4 : 3);
        }
      }
      // Subtle short counter-lattice lip on trailing side
      if (isCrossBar) {
        setRot(k, -2, y, 6, 2);
        setRot(k, -3, y, 6, 2);
      }
    }
  }

  const m = compileVolumeMesh(v, P, -c * BV, -c * BV, -5 * BV, {
    seed: 701,
    sharedGeometry: true,
  });
  sharedWindmillRotorGeo = m.geometry;
  return sharedWindmillRotorGeo;
}

function buildWindmillSailGroup(wm: WindmillBlueprint): THREE.Group {
  const root = new THREE.Group();
  root.position.set(wm.hubPos[0], wm.hubPos[1], wm.hubPos[2]);

  // Orient facing outward from windmill face
  if (wm.facing === 1) root.rotation.y = Math.PI;
  else if (wm.facing === 2) root.rotation.y = Math.PI / 2;
  else if (wm.facing === 3) root.rotation.y = -Math.PI / 2;

  const rotor = new THREE.Group();
  const rotorMesh = new THREE.Mesh(
    getSharedWindmillRotorGeometry(),
    getSharedMicroVoxelMaterial()
  );
  rotorMesh.castShadow = true;
  rotorMesh.receiveShadow = true;
  rotor.add(rotorMesh);
  root.add(rotor);
  root.userData.rotor = rotor;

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
  safeDisposeObject3D(group);
}
