import * as THREE from 'three';
import { TimePhase } from '../types';

interface SkyKeyframe {
  t: number;
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  cloudTint: THREE.Color;
}

const KEYFRAMES: SkyKeyframe[] = [
  {
    t: 0.0, // Midnight
    zenith: new THREE.Color('#060D1F'),
    horizon: new THREE.Color('#13223E'),
    sunColor: new THREE.Color('#86B0F5'),
    sunIntensity: 0.72,
    hemiSky: new THREE.Color('#1D3566'),
    hemiGround: new THREE.Color('#0B1018'),
    hemiIntensity: 0.22,
    cloudTint: new THREE.Color('#233454'),
  },
  {
    t: 0.22, // Pre-dawn
    zenith: new THREE.Color('#1B2F63'),
    horizon: new THREE.Color('#BA687B'),
    sunColor: new THREE.Color('#FF966E'),
    sunIntensity: 1.15,
    hemiSky: new THREE.Color('#5A6EA8'),
    hemiGround: new THREE.Color('#24202D'),
    hemiIntensity: 0.28,
    cloudTint: new THREE.Color('#E89A90'),
  },
  {
    t: 0.28, // Sunlit Dawn
    zenith: new THREE.Color('#2D6BC4'),
    horizon: new THREE.Color('#FBB788'),
    sunColor: new THREE.Color('#FFC88E'),
    sunIntensity: 2.35,
    hemiSky: new THREE.Color('#74AEF0'),
    hemiGround: new THREE.Color('#32422E'),
    hemiIntensity: 0.38,
    cloudTint: new THREE.Color('#FFE2C4'),
  },
  {
    t: 0.38, // Crisp Sunlit Morning
    zenith: new THREE.Color('#2482DF'),
    horizon: new THREE.Color('#9EDBFF'),
    sunColor: new THREE.Color('#FFF5D8'),
    sunIntensity: 2.85,
    hemiSky: new THREE.Color('#6BB8FA'),
    hemiGround: new THREE.Color('#344A32'),
    hemiIntensity: 0.44,
    cloudTint: new THREE.Color('#FFFFFF'),
  },
  {
    t: 0.52, // Vibrant Midday (high sun-to-shadow contrast)
    zenith: new THREE.Color('#1D7CD8'),
    horizon: new THREE.Color('#A9E0FF'),
    sunColor: new THREE.Color('#FFFBE6'),
    sunIntensity: 3.1,
    hemiSky: new THREE.Color('#66B5FA'),
    hemiGround: new THREE.Color('#354F33'),
    hemiIntensity: 0.46,
    cloudTint: new THREE.Color('#FFFFFF'),
  },
  {
    t: 0.67, // Late Afternoon
    zenith: new THREE.Color('#2872C9'),
    horizon: new THREE.Color('#FFD39E'),
    sunColor: new THREE.Color('#FFDA94'),
    sunIntensity: 2.85,
    hemiSky: new THREE.Color('#73A7E3'),
    hemiGround: new THREE.Color('#3D3F2A'),
    hemiIntensity: 0.40,
    cloudTint: new THREE.Color('#FFEED1'),
  },
  {
    t: 0.75, // Luminous Golden Hour
    zenith: new THREE.Color('#274A8E'),
    horizon: new THREE.Color('#FA8E4B'),
    sunColor: new THREE.Color('#FFA247'),
    sunIntensity: 2.55,
    hemiSky: new THREE.Color('#BA7D78'),
    hemiGround: new THREE.Color('#2C2826'),
    hemiIntensity: 0.34,
    cloudTint: new THREE.Color('#FFB980'),
  },
  {
    t: 0.82, // Deep Twilight
    zenith: new THREE.Color('#122047'),
    horizon: new THREE.Color('#63436E'),
    sunColor: new THREE.Color('#8BA4E6'),
    sunIntensity: 0.85,
    hemiSky: new THREE.Color('#334275'),
    hemiGround: new THREE.Color('#151726'),
    hemiIntensity: 0.25,
    cloudTint: new THREE.Color('#65537A'),
  },
  {
    t: 1.0, // Midnight wrap
    zenith: new THREE.Color('#060D1F'),
    horizon: new THREE.Color('#13223E'),
    sunColor: new THREE.Color('#86B0F5'),
    sunIntensity: 0.72,
    hemiSky: new THREE.Color('#1D3566'),
    hemiGround: new THREE.Color('#0B1018'),
    hemiIntensity: 0.22,
    cloudTint: new THREE.Color('#233454'),
  },
];

const _zenith = new THREE.Color();
const _horizon = new THREE.Color();
const _sunColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _cloudTint = new THREE.Color();
const _sunDir = new THREE.Vector3();
const _moonDir = new THREE.Vector3();
const _dummy = new THREE.Object3D();

export function formatTimeOfDay(t: number): string {
  const norm = ((t % 1) + 1) % 1;
  const totalMinutes = Math.floor(norm * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function getTimePhase(t: number): TimePhase {
  const norm = ((t % 1) + 1) % 1;
  if (norm >= 0.22 && norm < 0.31) return 'Dawn';
  if (norm >= 0.31 && norm < 0.45) return 'Morning';
  if (norm >= 0.45 && norm < 0.62) return 'Midday';
  if (norm >= 0.62 && norm < 0.71) return 'Afternoon';
  if (norm >= 0.71 && norm < 0.79) return 'Golden Hour';
  if (norm >= 0.79 && norm < 0.86) return 'Twilight';
  return 'Starlit Night';
}

export function getNightFactor(t: number): number {
  const norm = ((t % 1) + 1) % 1;
  // 0 during bright day, smoothly rising to 1 during twilight/night
  if (norm >= 0.3 && norm <= 0.7) return 0;
  if (norm > 0.7 && norm < 0.84) return (norm - 0.7) / 0.14;
  if (norm >= 0.16 && norm < 0.3) return 1 - (norm - 0.16) / 0.14;
  return 1;
}

export class AtmosphereSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.Fog;
  public readonly skyGroup = new THREE.Group();

  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly starMaterial: THREE.PointsMaterial;
  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly cloudMaterial: THREE.MeshLambertMaterial;
  private readonly cloudBlocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
  private cloudDrift = 0;

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    // 1. Directional Sun / Moon Key Light with tight player-tracking shadow frustum
    this.sunLight = new THREE.DirectionalLight(0xfffdf2, 1.7);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 310;
    const d = 64;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 2. Hemisphere Sky / Ground Fill Light (cool shadow fill, controlled intensity)
    this.hemiLight = new THREE.HemisphereLight(0x66b5fa, 0x354f33, 0.44);
    scene.add(this.hemiLight);

    // 3. Long-range horizon-matched atmospheric fog (reveals distant village church steeples cleanly!)
    this.fog = new THREE.Fog('#A9E0FF', 175, 530);
    scene.fog = this.fog;
    scene.background = new THREE.Color('#A9E0FF');

    // 4. Custom Atmospheric Scattering Sky Dome (sun disc, golden halo, moon disc)
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#298AE3') },
        uHorizon: { value: new THREE.Color('#C2ECFF') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.4, -0.7, -0.5).normalize() },
        uSunColor: { value: new THREE.Color('#FFF8D6') },
        uNight: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform vec3 uSunColor;
        uniform float uNight;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);
          float curve = pow(elev, 0.52);
          vec3 sky = mix(uHorizon, uZenith, curve);

          // Subtle lower hemisphere mist match
          if (dir.y < 0.0) {
            sky = mix(uHorizon, uHorizon * 0.75, clamp(-dir.y * 2.0, 0.0, 1.0));
          }

          // Sun disc & golden Mie scattering halo
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunVisibility = smoothstep(-0.08, 0.06, uSunDir.y);
          float halo = pow(sunDot, 10.0) * 0.34 + pow(sunDot, 64.0) * 0.45;
          float disc = smoothstep(0.9982, 0.9994, sunDot);
          sky += uSunColor * (halo + disc * 1.6) * sunVisibility;

          // Pale silver moon at night
          float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
          float moonVis = smoothstep(-0.05, 0.1, uMoonDir.y) * uNight;
          float moonHalo = pow(moonDot, 42.0) * 0.18;
          float moonDisc = smoothstep(0.9988, 0.9995, moonDot);
          sky += vec3(0.84, 0.91, 1.0) * (moonHalo + moonDisc * 0.95) * moonVis;

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), this.skyMaterial);
    skyDome.frustumCulled = false;
    this.skyGroup.add(skyDome);

    // 5. Starfield Hemisphere
    const starCount = 700;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.08 + v * 0.92); // Upper hemisphere
      const r = 470;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMaterial = new THREE.PointsMaterial({
      color: 0xf4f8ff,
      size: 2.3,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeom, this.starMaterial);
    stars.frustumCulled = false;
    this.skyGroup.add(stars);

    // 6. Fluffy Multi-Voxel Drifting Clouds (Cube World signature high clouds)
    const cloudClusters = 42;
    for (let i = 0; i < cloudClusters; i++) {
      const cx = (Math.random() - 0.5) * 680;
      const cz = (Math.random() - 0.5) * 680;
      const cy = 114 + Math.random() * 20;
      const mainW = 18 + Math.random() * 26;
      const mainD = 12 + Math.random() * 18;
      const mainH = 3.2 + Math.random() * 2.5;
      this.cloudBlocks.push({ x: cx, y: cy, z: cz, sx: mainW, sy: mainH, sz: mainD });
      // Secondary stepped cloud puff on top/side
      this.cloudBlocks.push({
        x: cx + (Math.random() - 0.5) * mainW * 0.4,
        y: cy + mainH * 0.65,
        z: cz + (Math.random() - 0.5) * mainD * 0.4,
        sx: mainW * 0.62,
        sy: mainH * 0.8,
        sz: mainD * 0.62,
      });
    }

    this.cloudMaterial = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      fog: true,
    });
    const cloudGeom = new THREE.BoxGeometry(1, 1, 1);
    this.cloudMesh = new THREE.InstancedMesh(cloudGeom, this.cloudMaterial, this.cloudBlocks.length);
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.castShadow = false;
    this.cloudMesh.receiveShadow = false;
    scene.add(this.cloudMesh);

    scene.add(this.skyGroup);
  }

  public update(
    timeOfDay: number,
    playerPos: THREE.Vector3,
    dt: number,
    scene: THREE.Scene
  ): { nightFactor: number; sunElevation: number } {
    const t = ((timeOfDay % 1) + 1) % 1;

    // Interpolate keyframes
    let k0 = KEYFRAMES[0];
    let k1 = KEYFRAMES[KEYFRAMES.length - 1];
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (t >= KEYFRAMES[i].t && t <= KEYFRAMES[i + 1].t) {
        k0 = KEYFRAMES[i];
        k1 = KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.t - k0.t);
    const f = (t - k0.t) / span;
    const smoothF = f * f * (3 - 2 * f);

    _zenith.copy(k0.zenith).lerp(k1.zenith, smoothF);
    _horizon.copy(k0.horizon).lerp(k1.horizon, smoothF);
    _sunColor.copy(k0.sunColor).lerp(k1.sunColor, smoothF);
    _hemiSky.copy(k0.hemiSky).lerp(k1.hemiSky, smoothF);
    _hemiGround.copy(k0.hemiGround).lerp(k1.hemiGround, smoothF);
    _cloudTint.copy(k0.cloudTint).lerp(k1.cloudTint, smoothF);

    const sunIntensity = THREE.MathUtils.lerp(k0.sunIntensity, k1.sunIntensity, smoothF);
    const hemiIntensity = THREE.MathUtils.lerp(k0.hemiIntensity, k1.hemiIntensity, smoothF);
    const nightFactor = getNightFactor(t);

    // Sun orbital arc (rises at t=0.25 East, peaks at t=0.50 with dramatic angled shadows, sets at t=0.75 West)
    const sunAngle = (t - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle) * 0.86;
    const sunX = Math.cos(sunAngle);
    const sunZ = 0.56; // Generous southern angle so midday hills, trees & cottages cast rich crisp shadows
    _sunDir.set(sunX, sunY, sunZ).normalize();
    _moonDir.copy(_sunDir).negate();

    // Use sun during day and moon during night for crisp directional lighting
    const activeDir = sunY >= -0.05 ? _sunDir : _moonDir;
    const keyElev = Math.max(0.18, activeDir.y);

    // Snap shadow target slightly to reduce voxel shadow shimmer while walking
    const snapX = Math.round(playerPos.x / 2) * 2;
    const snapZ = Math.round(playerPos.z / 2) * 2;
    this.sunLight.target.position.set(snapX, playerPos.y, snapZ);
    this.sunLight.position.set(
      snapX + activeDir.x * 135,
      playerPos.y + keyElev * 135,
      snapZ + activeDir.z * 135
    );
    this.sunLight.color.copy(_sunColor);
    this.sunLight.intensity = sunIntensity;

    this.hemiLight.color.copy(_hemiSky);
    this.hemiLight.groundColor.copy(_hemiGround);
    this.hemiLight.intensity = hemiIntensity;

    // Match scene fog & background seamlessly to horizon color
    this.fog.color.copy(_horizon);
    (scene.background as THREE.Color).copy(_horizon);

    // Update Sky Dome centered on player
    this.skyGroup.position.set(playerPos.x, 0, playerPos.z);
    this.skyMaterial.uniforms.uZenith.value.copy(_zenith);
    this.skyMaterial.uniforms.uHorizon.value.copy(_horizon);
    this.skyMaterial.uniforms.uSunDir.value.copy(_sunDir);
    this.skyMaterial.uniforms.uMoonDir.value.copy(_moonDir);
    this.skyMaterial.uniforms.uSunColor.value.copy(_sunColor);
    this.skyMaterial.uniforms.uNight.value = nightFactor;

    // Stars twinkle gently at night
    this.starMaterial.opacity = Math.max(0, Math.min(0.95, (nightFactor - 0.18) * 1.3));

    // Drift fluffy voxel clouds across the world centered around player
    this.cloudDrift += dt * 2.2;
    this.cloudMaterial.color.copy(_cloudTint);
    const wrap = 680;
    const halfWrap = wrap * 0.5;
    for (let i = 0; i < this.cloudBlocks.length; i++) {
      const cb = this.cloudBlocks[i];
      let wx = cb.x + this.cloudDrift;
      let wz = cb.z;
      // Wrap smoothly relative to player
      wx = playerPos.x + ((((wx - playerPos.x + halfWrap) % wrap) + wrap) % wrap) - halfWrap;
      wz = playerPos.z + ((((wz - playerPos.z + halfWrap) % wrap) + wrap) % wrap) - halfWrap;

      _dummy.position.set(wx, cb.y, wz);
      _dummy.scale.set(cb.sx, cb.sy, cb.sz);
      _dummy.updateMatrix();
      this.cloudMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;

    return { nightFactor, sunElevation: sunY };
  }

  public dispose(): void {
    this.skyMaterial.dispose();
    this.starMaterial.dispose();
    this.cloudMesh.geometry.dispose();
    this.cloudMaterial.dispose();
  }
}
