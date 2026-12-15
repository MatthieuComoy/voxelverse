import * as THREE from 'three';
import { BiomeId, WeatherKind, WeatherMode } from '../types';
import { SeededNoise, smoothstep } from './noise';

export interface WeatherAtmosphereState {
  kind: WeatherKind;
  mode: WeatherMode;
  /** Overall weather intensity 0..1 (0 = clear, 1 = peak storm/blizzard) */
  intensity: number;
  /** Cloud cover & sky darkening factor 0..1 */
  overcast: number;
  /** Active rain precipitation intensity 0..1 */
  rainAmount: number;
  /** Active thunderstorm intensity 0..1 */
  stormAmount: number;
  /** Active mountain snowstorm / blizzard intensity 0..1 */
  snowstormAmount: number;
  /** Accumulated surface wetness 0..1 (slowly dries after rain clears!) */
  wetness: number;
  /** Wind speed in m/s (2..18) */
  windSpeed: number;
  /** Normalized wind direction XZ */
  windDirX: number;
  windDirZ: number;
  /** Instantaneous lightning illumination pulse 0..1 */
  lightningFlash: number;
  /** World direction toward the active lightning bolt/sheet flash */
  lightningDir: THREE.Vector3;
}

export interface WeatherUpdateContext {
  biome: BiomeId;
  altitude: number;
  moisture: number;
  isInCave: boolean;
  nightFactor: number;
  sunColor: THREE.Color;
  fogColor: THREE.Color;
  sampleSurfaceY: (x: number, z: number) => number;
  onThunder?: (closeness: number) => void;
}

interface SplashParticle {
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface PendingThunder {
  delay: number;
  closeness: number;
}

const _dummy = new THREE.Object3D();
const _boltColorCore = new THREE.Color('#eef7ff');
const _boltColorHalo = new THREE.Color('#8ec8ff');

function createSnowflakeTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;

  // Soft icy crystal glow
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.32, 'rgba(240, 249, 255, 0.92)');
  grad.addColorStop(0.68, 'rgba(214, 236, 255, 0.35)');
  grad.addColorStop(1.0, 'rgba(200, 228, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Delicate 6-point crystalline core highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    const dx = Math.cos(a) * 14;
    const dy = Math.sin(a) * 14;
    ctx.beginPath();
    ctx.moveTo(half - dx, half - dy);
    ctx.lineTo(half + dx, half + dy);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSplashRingTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(225, 240, 255, 0.85)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  const inner = ctx.createRadialGradient(half, half, 0, half, half, half * 0.45);
  inner.addColorStop(0, 'rgba(235, 246, 255, 0.55)');
  inner.addColorStop(1, 'rgba(215, 235, 255, 0.0)');
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.45, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dynamic, spatially rolling 3D Weather System:
 * - Traveling pressure fronts produce organic rolling rain showers, thunderstorms, and mountain snowstorms
 * - GPU-wrapped slanted wind-driven rain streaks + terrain splash ripples
 * - GPU-wrapped swirling alpine snowstorm flakes with crosswind blizzard gusts
 * - Procedural branching 3D lightning bolts with double-strike flash envelope & distance-delayed thunder
 * - Exposes smooth weather state for AtmosphereSystem (fog/visibility/clouds/lighting) and ProceduralSoundscape
 */
export class WeatherSystem {
  public readonly group = new THREE.Group();
  public readonly wetnessUniform = { value: 0.0 };
  public readonly windSpeedUniform = { value: 3.0 };

  private noise: SeededNoise;
  private mode: WeatherMode = 'auto';
  private elapsed = 0;

  // Smooth weather state exposed each frame (reused object -> zero GC!)
  public readonly state: WeatherAtmosphereState = {
    kind: 'clear',
    mode: 'auto',
    intensity: 0,
    overcast: 0,
    rainAmount: 0,
    stormAmount: 0,
    snowstormAmount: 0,
    wetness: 0,
    windSpeed: 3.2,
    windDirX: 0.82,
    windDirZ: 0.57,
    lightningFlash: 0,
    lightningDir: new THREE.Vector3(0.4, 0.5, 0.7).normalize(),
  };

  // Internal smoothly damped channels
  private smoothOvercast = 0;
  private smoothRain = 0;
  private smoothStorm = 0;
  private smoothSnow = 0;
  private smoothWetness = 0;
  private smoothWindSpeed = 3.2;
  private smoothWindAngle = 0.58;
  private smoothExposure = 1.0; // 0 when sheltered inside cave, 1 outdoors

  // 1. Slanted Wind-Driven Rain Streaks (1 draw call, GPU toroidal wrap!)
  private readonly rainMesh: THREE.Mesh;
  private readonly rainMaterial: THREE.ShaderMaterial;

  // 2. Ground / Water Rain Splash Ripples (1 InstancedMesh draw call)
  private readonly maxSplashes: number;
  private readonly splashPool: SplashParticle[] = [];
  private readonly splashMesh: THREE.InstancedMesh;
  private readonly splashMaterial: THREE.MeshBasicMaterial;
  private splashSpawnAccum = 0;

  // 3. Swirling Mountain Snowstorm Flakes (1 Points draw call, GPU toroidal wrap!)
  private readonly snowPoints: THREE.Points;
  private readonly snowMaterial: THREE.ShaderMaterial;

  // 4. Procedural Branching 3D Lightning Bolt (core + soft additive halo)
  private readonly maxBoltSegments = 64;
  private readonly boltPositions: Float32Array;
  private readonly boltGeom: THREE.BufferGeometry;
  private readonly boltCoreMat: THREE.LineBasicMaterial;
  private readonly boltHaloMat: THREE.LineBasicMaterial;
  private readonly boltCoreLines: THREE.LineSegments;
  private readonly boltHaloLines: THREE.LineSegments;

  private lightningTimer = 6.0;
  private lightningAge = 99;
  private lightningDuration = 0.48;
  private lightningPeak = 1.0;
  private readonly pendingThunders: PendingThunder[] = [];

  constructor(scene: THREE.Scene, seed: number, isSoftwareGl: boolean) {
    this.noise = new SeededNoise((seed ^ 0x5f3759df) >>> 0);

    // Offset initial clock so new worlds begin in inviting crisp weather, with first rolling front arriving naturally
    this.elapsed = 18.0 + (seed % 47);

    // --- 1. GPU Toroidal Rain Streak Instanced Quad Field ---
    const rainCount = isSoftwareGl ? 620 : 1250;
    const baseQuad = new THREE.PlaneGeometry(1, 1);
    const rainGeom = new THREE.InstancedBufferGeometry();
    rainGeom.index = baseQuad.index;
    rainGeom.attributes.position = baseQuad.attributes.position;
    rainGeom.attributes.uv = baseQuad.attributes.uv;
    rainGeom.instanceCount = rainCount;

    const rainSeeds = new Float32Array(rainCount * 4);
    for (let i = 0; i < rainCount; i++) {
      rainSeeds[i * 4] = Math.random();
      rainSeeds[i * 4 + 1] = Math.random();
      rainSeeds[i * 4 + 2] = Math.random();
      rainSeeds[i * 4 + 3] = 0.72 + Math.random() * 0.56; // speed & length variance
    }
    rainGeom.setAttribute('aSeed', new THREE.InstancedBufferAttribute(rainSeeds, 4));
    baseQuad.dispose();

    this.rainMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3() },
        uWindVel: { value: new THREE.Vector3(3.0, -25.0, 2.0) },
        uOpacity: { value: 0.0 },
        uColor: { value: new THREE.Color('#cce4ff') },
        uGroundY: { value: 24.0 },
        uBoxSize: { value: new THREE.Vector3(46.0, 28.0, 46.0) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform vec3 uPlayerPos;
        uniform vec3 uWindVel;
        uniform vec3 uBoxSize;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vWorldY;

        void main() {
          vUv = uv;
          float speedMult = aSeed.w;

          // Continuous toroidal wrap around player inside uBoxSize (zero CPU buffer updates!)
          vec3 rawPos = aSeed.xyz * uBoxSize + uWindVel * (uTime * speedMult);
          vec3 rel = mod(rawPos - uPlayerPos + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 center = uPlayerPos + rel + vec3(0.0, 5.5, 0.0);

          // Cylindrical billboarding aligned with slanted rain velocity vector
          vec3 streakDir = normalize(uWindVel);
          vec3 toCam = normalize(cameraPosition - center);
          vec3 right = cross(streakDir, toCam);
          float rightLen = length(right);
          right = rightLen > 0.001 ? right / rightLen : vec3(1.0, 0.0, 0.0);

          float streakWidth = 0.028 + 0.012 * aSeed.w;
          float streakLen = (0.72 + 0.45 * aSeed.w) * clamp(length(uWindVel) / 24.0, 0.85, 1.45);

          vec3 worldPos = center
            + right * (position.x * streakWidth)
            + streakDir * (position.y * streakLen);

          vWorldY = worldPos.y;

          // Smooth distance fade (avoid popping near camera lens or box boundaries)
          float horizDist = length(rel.xz);
          float camDist = length(cameraPosition - center);
          float nearFade = smoothstep(1.8, 4.2, camDist);
          float farFade = 1.0 - smoothstep(13.0, 22.5, horizDist);
          float vertFade = 1.0 - smoothstep(11.0, 14.0, abs(rel.y));
          vAlpha = nearFade * farFade * vertFade;

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform vec3 uColor;
        uniform float uGroundY;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vWorldY;

        void main() {
          if (uOpacity < 0.004 || vAlpha < 0.01) discard;
          // Soft horizontal needle profile + tapered rain streak tail
          float radial = 1.0 - abs(vUv.x - 0.5) * 2.0;
          radial = pow(clamp(radial, 0.0, 1.0), 1.6);
          float tail = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
          float groundCut = smoothstep(uGroundY - 2.5, uGroundY + 1.0, vWorldY);
          float a = radial * tail * vAlpha * groundCut * uOpacity;
          if (a < 0.008) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });

    this.rainMesh = new THREE.Mesh(rainGeom, this.rainMaterial);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.renderOrder = 4;
    this.rainMesh.visible = false;
    this.group.add(this.rainMesh);

    // --- 2. Ground Rain Splash Ripples ---
    this.maxSplashes = isSoftwareGl ? 50 : 95;
    const splashTex = createSplashRingTexture();
    const splashGeom = new THREE.PlaneGeometry(0.68, 0.68);
    splashGeom.rotateX(-Math.PI * 0.5);
    this.splashMaterial = new THREE.MeshBasicMaterial({
      map: splashTex,
      color: 0xdcecff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeom, this.splashMaterial, this.maxSplashes);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.count = 0;
    this.splashMesh.renderOrder = 3;
    this.group.add(this.splashMesh);

    // --- 3. GPU Swirling Mountain Snowstorm Flakes ---
    const snowCount = isSoftwareGl ? 820 : 1650;
    const snowSeeds = new Float32Array(snowCount * 4);
    const snowPositions = new Float32Array(snowCount * 3); // dummy positions for Points draw count
    for (let i = 0; i < snowCount; i++) {
      snowSeeds[i * 4] = Math.random();
      snowSeeds[i * 4 + 1] = Math.random();
      snowSeeds[i * 4 + 2] = Math.random();
      snowSeeds[i * 4 + 3] = Math.random();
    }
    const snowGeom = new THREE.BufferGeometry();
    snowGeom.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    snowGeom.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 4));

    const snowTex = createSnowflakeTexture();
    this.snowMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3() },
        uWindVel: { value: new THREE.Vector3(6.5, -3.4, 4.0) },
        uOpacity: { value: 0.0 },
        uColor: { value: new THREE.Color('#f4f9ff') },
        uBoxSize: { value: new THREE.Vector3(52.0, 30.0, 52.0) },
        uMap: { value: snowTex },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform vec3 uPlayerPos;
        uniform vec3 uWindVel;
        uniform vec3 uBoxSize;
        uniform float uPixelRatio;
        varying float vAlpha;

        void main() {
          float phase = aSeed.w * 6.2831853;
          float speedMult = 0.68 + aSeed.w * 0.64;

          // Multi-frequency alpine blizzard swirl + horizontal gusts
          vec3 drift = uWindVel * (uTime * speedMult);
          drift.x += sin(uTime * 1.65 + phase + aSeed.y * 9.0) * 2.1;
          drift.z += cos(uTime * 1.42 + phase * 1.3 + aSeed.x * 9.0) * 2.1;
          drift.y += sin(uTime * 2.1 + phase * 2.0) * 0.45;

          vec3 rawPos = aSeed.xyz * uBoxSize + drift;
          vec3 rel = mod(rawPos - uPlayerPos + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldPos = uPlayerPos + rel + vec3(0.0, 4.0, 0.0);

          vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
          float camDist = max(1.0, -mvPos.z);

          float horizDist = length(rel.xz);
          float nearFade = smoothstep(1.2, 3.4, camDist);
          float farFade = 1.0 - smoothstep(15.0, 25.5, horizDist);
          float vertFade = 1.0 - smoothstep(11.5, 14.8, abs(rel.y));
          vAlpha = nearFade * farFade * vertFade;

          float baseSize = 18.0 + aSeed.w * 24.0;
          gl_PointSize = clamp((baseSize * uPixelRatio) / camDist, 2.0, 28.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;

        void main() {
          if (uOpacity < 0.004 || vAlpha < 0.01) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha * uOpacity;
          if (a < 0.015) discard;
          gl_FragColor = vec4(uColor * tex.rgb, a);
        }
      `,
    });

    this.snowPoints = new THREE.Points(snowGeom, this.snowMaterial);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.renderOrder = 4;
    this.snowPoints.visible = false;
    this.group.add(this.snowPoints);

    // --- 4. Procedural Branching 3D Lightning Bolts ---
    this.boltPositions = new Float32Array(this.maxBoltSegments * 2 * 3);
    this.boltGeom = new THREE.BufferGeometry();
    this.boltGeom.setAttribute('position', new THREE.BufferAttribute(this.boltPositions, 3));
    this.boltGeom.setDrawRange(0, 0);

    this.boltCoreMat = new THREE.LineBasicMaterial({
      color: _boltColorCore,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.boltHaloMat = new THREE.LineBasicMaterial({
      color: _boltColorHalo,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    this.boltCoreLines = new THREE.LineSegments(this.boltGeom, this.boltCoreMat);
    this.boltCoreLines.frustumCulled = false;
    this.boltCoreLines.renderOrder = 5;
    this.boltCoreLines.visible = false;

    this.boltHaloLines = new THREE.LineSegments(this.boltGeom, this.boltHaloMat);
    this.boltHaloLines.frustumCulled = false;
    this.boltHaloLines.renderOrder = 5;
    this.boltHaloLines.visible = false;
    this.boltHaloLines.position.set(0.45, 0, 0.35); // Subtle offset widens the electric glow on WebGL!

    this.group.add(this.boltCoreLines);
    this.group.add(this.boltHaloLines);

    scene.add(this.group);
  }

  public getMode(): WeatherMode {
    return this.mode;
  }

  public setMode(nextMode: WeatherMode): void {
    this.mode = nextMode;
    this.state.mode = nextMode;
    if (nextMode === 'thunderstorm') {
      // Trigger a dramatic introductory strike soon when player selects Thunderstorm!
      this.lightningTimer = Math.min(this.lightningTimer, 2.2);
    }
  }

  public resetForSeed(seed: number): void {
    this.noise = new SeededNoise((seed ^ 0x5f3759df) >>> 0);
    this.elapsed = 18.0 + (seed % 47);
    this.pendingThunders.length = 0;
    this.splashPool.length = 0;
    this.splashMesh.count = 0;
    this.splashMesh.visible = false;
    this.lightningAge = 99;
    this.lightningTimer = 6.0;
    this.state.lightningFlash = 0;
    this.boltCoreLines.visible = false;
    this.boltHaloLines.visible = false;
    if (this.mode === 'auto') {
      this.smoothOvercast = 0;
      this.smoothRain = 0;
      this.smoothStorm = 0;
      this.smoothSnow = 0;
      this.smoothWetness = 0;
      this.wetnessUniform.value = 0;
    }
  }

  /**
   * Evaluates target rolling weather at world (x, z, altitude, biome, moisture, time)
   * Pure deterministic pressure-front math so fronts literally roll across the landscape!
   */
  public evaluateTargetWeather(
    worldX: number,
    worldZ: number,
    biome: BiomeId,
    altitude: number,
    moisture: number
  ): {
    overcast: number;
    rain: number;
    storm: number;
    snow: number;
    windSpeed: number;
    windAngle: number;
  } {
    // Slow drifting wind direction (rotates gracefully over minutes)
    const windAngle =
      0.55 + this.noise.noise2D(this.elapsed * 0.0022, 13.7) * 1.45;

    // Manual override modes (smoothly damped by caller so transitions stay natural!)
    if (this.mode === 'clear') {
      return { overcast: 0.0, rain: 0.0, storm: 0.0, snow: 0.0, windSpeed: 2.8, windAngle };
    }
    if (this.mode === 'rain') {
      return { overcast: 0.72, rain: 0.78, storm: 0.0, snow: 0.0, windSpeed: 7.4, windAngle };
    }
    if (this.mode === 'thunderstorm') {
      return { overcast: 0.98, rain: 1.0, storm: 0.96, snow: 0.0, windSpeed: 13.8, windAngle };
    }
    if (this.mode === 'snowstorm') {
      return { overcast: 0.90, rain: 0.0, storm: 0.0, snow: 0.96, windSpeed: 14.5, windAngle };
    }

    // --- AUTO MODE: Rolling Spatial & Temporal Pressure Fronts ---
    // Traveling weather front coordinates advected across the world at ~6.5 m/s macro drift
    const wx = worldX * 0.00055 - this.elapsed * 0.0048;
    const wz = worldZ * 0.00055 - this.elapsed * 0.0027;

    // Macro front wave + medium passing shower cells (contrast-expanded so fronts span clear -> storm cleanly)
    const macroFront = THREE.MathUtils.clamp(
      this.noise.fbm2D(wx + 4.1, wz - 2.3, 3) * 0.95 + 0.5,
      0,
      1
    );
    const showerCell = THREE.MathUtils.clamp(
      this.noise.fbm2D(wx * 2.35 + 19.4, wz * 2.35 + 7.2, 2) * 0.95 + 0.5,
      0,
      1
    );
    const cycleWave = 0.5 + 0.5 * Math.sin(this.elapsed * 0.024 + 0.35); // ~260s broad pressure rhythm

    // Combine into raw storminess potential (0..1)
    let frontStrength = macroFront * 0.48 + showerCell * 0.27 + cycleWave * 0.25;

    // Biome & elevation climate modifiers
    let coldFactor = 0.0;
    if (biome === BiomeId.ALPINE_PEAKS) {
      coldFactor = 1.0;
      frontStrength += 0.14; // High alpine peaks frequently catch rolling mountain snowstorms
    } else if (biome === BiomeId.FROZEN_TUNDRA) {
      coldFactor = 0.96;
      frontStrength += 0.08;
    } else if (biome === BiomeId.ROCKY_MOUNTAINS) {
      coldFactor = smoothstep(56, 78, altitude);
      frontStrength += smoothstep(62, 96, altitude) * 0.14;
    } else if (biome === BiomeId.PINE_TAIGA) {
      coldFactor = smoothstep(60, 78, altitude) * 0.85;
      frontStrength += 0.05;
    } else {
      coldFactor = smoothstep(72, 92, altitude);
    }

    // Regional humidity modifiers
    if (biome === BiomeId.GOLDEN_DESERT) {
      frontStrength -= 0.36; // Arid deserts stay sunny with only occasional passing clouds
    } else if (biome === BiomeId.SUNBAKED_SAVANNA) {
      frontStrength -= 0.16;
    } else if (biome === BiomeId.TROPICAL_JUNGLE) {
      frontStrength += 0.11; // Lush passing tropical rain showers & thunderheads
    } else if (biome === BiomeId.COASTAL_SHORE || biome === BiomeId.OPEN_SEA) {
      frontStrength += 0.06;
    } else if (biome === BiomeId.DENSE_FOREST || biome === BiomeId.RIVER_VALLEY) {
      frontStrength += 0.04;
    }
    frontStrength += (moisture - 0.5) * 0.12;
    frontStrength = THREE.MathUtils.clamp(frontStrength, 0, 1);

    // Smooth staged rollout:
    // 0.00..0.44: Clear sunny skies
    // 0.44..0.56: Gathering clouds / overcast prelude
    // 0.56..0.72: Rolling rain shower (or mountain snow flurries in cold high zones)
    // 0.72..1.00: Full thunderstorm (or howling mountain snowstorm / blizzard in cold zones)
    const overcast = smoothstep(0.43, 0.72, frontStrength);
    const precip = smoothstep(0.55, 0.74, frontStrength);
    const severe = smoothstep(0.70, 0.84, frontStrength);

    const rain = precip * (1.0 - coldFactor);
    const storm = severe * (1.0 - coldFactor * 0.85);
    const snow = precip * coldFactor * (0.72 + severe * 0.45);

    const windSpeed =
      3.0 +
      overcast * 2.8 +
      rain * 3.2 +
      storm * 6.8 +
      snow * 8.2 +
      smoothstep(55, 118, altitude) * 3.2;

    return {
      overcast: Math.min(1, overcast),
      rain: Math.min(1, rain),
      storm: Math.min(1, storm),
      snow: Math.min(1, snow),
      windSpeed,
      windAngle,
    };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    ctx: WeatherUpdateContext
  ): WeatherAtmosphereState {
    const clampedDt = Math.min(dt, 0.1);
    this.elapsed += clampedDt;

    // 1. Evaluate target weather front & damp smoothly for organic rolling transitions
    const target = this.evaluateTargetWeather(
      playerPos.x,
      playerPos.z,
      ctx.biome,
      ctx.altitude,
      ctx.moisture
    );

    // Faster transitions when manually toggled so feedback feels responsive, slower & organic in auto
    const dampSpeed = this.mode === 'auto' ? 0.34 : 0.92;
    this.smoothOvercast = THREE.MathUtils.damp(this.smoothOvercast, target.overcast, dampSpeed, clampedDt);
    this.smoothRain = THREE.MathUtils.damp(this.smoothRain, target.rain, dampSpeed, clampedDt);
    this.smoothStorm = THREE.MathUtils.damp(this.smoothStorm, target.storm, dampSpeed, clampedDt);
    this.smoothSnow = THREE.MathUtils.damp(this.smoothSnow, target.snow, dampSpeed, clampedDt);
    this.smoothWindSpeed = THREE.MathUtils.damp(this.smoothWindSpeed, target.windSpeed, 0.65, clampedDt);
    this.smoothWindAngle = THREE.MathUtils.damp(this.smoothWindAngle, target.windAngle, 0.35, clampedDt);

    // Surface wetness accumulates during rain/storms and lingers gently while drying afterward
    const targetWet = Math.min(1, this.smoothRain * 1.15 + this.smoothStorm * 0.35);
    const wetRate = targetWet > this.smoothWetness ? 0.25 : 0.08;
    this.smoothWetness = THREE.MathUtils.damp(this.smoothWetness, targetWet, wetRate, clampedDt);
    this.wetnessUniform.value = this.smoothWetness;
    this.windSpeedUniform.value = this.smoothWindSpeed;

    // Shelter fade inside caves
    const targetExposure = ctx.isInCave ? 0.0 : 1.0;
    this.smoothExposure = THREE.MathUtils.damp(this.smoothExposure, targetExposure, 5.0, clampedDt);

    const windDirX = Math.cos(this.smoothWindAngle);
    const windDirZ = Math.sin(this.smoothWindAngle);

    // 2. Lightning Bolt & Delayed Thunder Simulation during Thunderstorms
    this.updateLightning(clampedDt, playerPos, ctx);

    // 3. Determine active discrete WeatherKind for HUD / audio clarity
    let kind: WeatherKind = 'clear';
    let intensity = 0;
    if (this.smoothSnow >= 0.24 && this.smoothSnow >= this.smoothRain) {
      kind = 'snowstorm';
      intensity = this.smoothSnow;
    } else if (this.smoothStorm >= 0.28) {
      kind = 'thunderstorm';
      intensity = Math.max(this.smoothStorm, this.smoothRain);
    } else if (this.smoothRain >= 0.18) {
      kind = 'rain';
      intensity = this.smoothRain;
    } else {
      kind = 'clear';
      intensity = this.smoothOvercast * 0.35;
    }

    this.state.kind = kind;
    this.state.mode = this.mode;
    this.state.intensity = intensity;
    this.state.overcast = this.smoothOvercast;
    this.state.rainAmount = this.smoothRain;
    this.state.stormAmount = this.smoothStorm;
    this.state.snowstormAmount = this.smoothSnow;
    this.state.wetness = this.smoothWetness;
    this.state.windSpeed = this.smoothWindSpeed;
    this.state.windDirX = windDirX;
    this.state.windDirZ = windDirZ;

    // 4. Update Rain Streaks Shader (GPU wrapped)
    const rainVis = this.smoothRain * this.smoothExposure;
    this.rainMesh.visible = rainVis > 0.02;
    if (this.rainMesh.visible) {
      const fallSpeed = 23.0 + this.smoothRain * 7.0 + this.smoothStorm * 6.0;
      const horizDrift = this.smoothWindSpeed * 0.44;
      this.rainMaterial.uniforms.uTime.value = this.elapsed;
      this.rainMaterial.uniforms.uPlayerPos.value.copy(playerPos);
      this.rainMaterial.uniforms.uWindVel.value.set(
        windDirX * horizDrift,
        -fallSpeed,
        windDirZ * horizDrift
      );
      this.rainMaterial.uniforms.uOpacity.value = Math.min(0.62, rainVis * (0.46 + this.smoothStorm * 0.16));
      this.rainMaterial.uniforms.uGroundY.value = ctx.sampleSurfaceY(playerPos.x, playerPos.z);

      // Tint rain subtly with ambient sky/fog light + lightning flash illumination
      const rCol = this.rainMaterial.uniforms.uColor.value as THREE.Color;
      rCol.copy(ctx.fogColor).lerp(ctx.sunColor, 0.22);
      if (ctx.nightFactor > 0.2) {
        rCol.lerp(_boltColorHalo, 0.32 * ctx.nightFactor);
      }
      if (this.state.lightningFlash > 0.02) {
        rCol.lerp(_boltColorCore, Math.min(1, this.state.lightningFlash * 0.85));
      }
    }

    // 5. Update Ground Rain Splash Ripples
    this.updateSplashes(clampedDt, playerPos, rainVis, ctx.sampleSurfaceY);

    // 6. Update Swirling Mountain Snowstorm Flakes (GPU wrapped)
    const snowVis = this.smoothSnow * this.smoothExposure;
    this.snowPoints.visible = snowVis > 0.02;
    if (this.snowPoints.visible) {
      const gustPulse =
        1.0 +
        0.32 * Math.sin(this.elapsed * 0.85) +
        0.18 * Math.sin(this.elapsed * 1.95 + 1.2);
      const snowDrift = this.smoothWindSpeed * 0.62 * gustPulse;
      const snowFall = 2.6 + this.smoothSnow * 2.4;

      this.snowMaterial.uniforms.uTime.value = this.elapsed;
      this.snowMaterial.uniforms.uPlayerPos.value.copy(playerPos);
      this.snowMaterial.uniforms.uWindVel.value.set(
        windDirX * snowDrift,
        -snowFall,
        windDirZ * snowDrift
      );
      this.snowMaterial.uniforms.uOpacity.value = Math.min(0.92, snowVis * 0.94);

      const sCol = this.snowMaterial.uniforms.uColor.value as THREE.Color;
      sCol.set('#f4f9ff').lerp(ctx.fogColor, 0.25);
      if (ctx.nightFactor > 0.2) {
        sCol.multiplyScalar(1.0 - ctx.nightFactor * 0.38);
      }
    }

    return this.state;
  }

  private updateLightning(
    dt: number,
    playerPos: THREE.Vector3,
    ctx: WeatherUpdateContext
  ): void {
    // Drain distance-delayed thunderclap queue
    for (let i = this.pendingThunders.length - 1; i >= 0; i--) {
      const t = this.pendingThunders[i];
      t.delay -= dt;
      if (t.delay <= 0) {
        this.pendingThunders.splice(i, 1);
        ctx.onThunder?.(t.closeness);
      }
    }

    // Schedule new lightning strikes when thunderstorm is active
    if (this.smoothStorm > 0.30) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        const freqScale = 1.35 - this.smoothStorm * 0.65; // ~5.5s..13s between strikes
        this.lightningTimer = (5.0 + Math.random() * 8.5) * freqScale;
        this.triggerLightningStrike(playerPos, ctx.sampleSurfaceY);
      }
    } else {
      this.lightningTimer = Math.max(this.lightningTimer, 3.0);
    }

    // Evaluate double-pulse realistic lightning flash envelope
    if (this.lightningAge < this.lightningDuration) {
      this.lightningAge += dt;
      const u = this.lightningAge / this.lightningDuration;
      let env = 0;
      if (u < 0.10) {
        env = u / 0.10; // sharp initial leader spike
      } else if (u < 0.22) {
        env = 1.0 - ((u - 0.10) / 0.12) * 0.72; // brief dark channel dip
      } else if (u < 0.34) {
        env = 0.28 + ((u - 0.22) / 0.12) * 0.66; // bright return stroke!
      } else {
        const tail = (u - 0.34) / 0.66;
        env = 0.94 * Math.pow(1.0 - tail, 2.4);
      }

      const flash = Math.max(0, env * this.lightningPeak);
      this.state.lightningFlash = ctx.isInCave ? flash * 0.18 : flash;

      const boltVis = !ctx.isInCave && flash > 0.05;
      this.boltCoreLines.visible = boltVis;
      this.boltHaloLines.visible = boltVis;
      if (boltVis) {
        this.boltCoreMat.opacity = Math.min(1, flash * 1.15);
        this.boltHaloMat.opacity = Math.min(0.65, flash * 0.62);
      }
    } else {
      this.state.lightningFlash = 0;
      this.boltCoreLines.visible = false;
      this.boltHaloLines.visible = false;
    }
  }

  private triggerLightningStrike(
    playerPos: THREE.Vector3,
    sampleSurfaceY: (x: number, z: number) => number
  ): void {
    // Pick a dramatic horizon strike location 80m..215m away
    const angle = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 135;
    const tx = playerPos.x + Math.cos(angle) * dist;
    const tz = playerPos.z + Math.sin(angle) * dist;
    const groundY = sampleSurfaceY(tx, tz);
    const cloudY = Math.max(groundY + 72, 114);

    // Direction toward strike for sky cloud underbelly illumination
    this.state.lightningDir
      .set(tx - playerPos.x, (cloudY - playerPos.y) * 0.65, tz - playerPos.z)
      .normalize();

    this.lightningAge = 0;
    this.lightningDuration = 0.38 + Math.random() * 0.24;
    const closeness = THREE.MathUtils.clamp(1.0 - (dist - 80) / 145, 0.28, 1.0);
    this.lightningPeak = 0.62 + closeness * 0.38;

    // Build jagged procedural main lightning bolt + 2..3 branching forks
    let segIdx = 0;
    const pushSeg = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number
    ) => {
      if (segIdx >= this.maxBoltSegments) return;
      const o = segIdx * 6;
      this.boltPositions[o] = x0;
      this.boltPositions[o + 1] = y0;
      this.boltPositions[o + 2] = z0;
      this.boltPositions[o + 3] = x1;
      this.boltPositions[o + 4] = y1;
      this.boltPositions[o + 5] = z1;
      segIdx++;
    };

    const mainSteps = 16;
    let cx = tx + (Math.random() - 0.5) * 14;
    let cy = cloudY;
    let cz = tz + (Math.random() - 0.5) * 14;
    const forks: Array<{ x: number; y: number; z: number; steps: number }> = [];

    for (let i = 1; i <= mainSteps; i++) {
      const f = i / mainSteps;
      const jitter = (1.0 - f * 0.7) * 7.5;
      const nx = THREE.MathUtils.lerp(cx, tx, 0.28) + (Math.random() - 0.5) * jitter;
      const ny = THREE.MathUtils.lerp(cloudY, groundY, f);
      const nz = THREE.MathUtils.lerp(cz, tz, 0.28) + (Math.random() - 0.5) * jitter;
      pushSeg(cx, cy, cz, nx, ny, nz);

      // Spawn 2..3 atmospheric side forks in upper/mid channel
      if (i >= 3 && i <= 11 && forks.length < 3 && Math.random() < 0.38) {
        forks.push({ x: nx, y: ny, z: nz, steps: 4 + Math.floor(Math.random() * 4) });
      }
      cx = nx;
      cy = ny;
      cz = nz;
    }

    for (let fi = 0; fi < forks.length; fi++) {
      const fk = forks[fi];
      let fx = fk.x;
      let fy = fk.y;
      let fz = fk.z;
      const branchAng = Math.random() * Math.PI * 2;
      const bdx = Math.cos(branchAng) * (3.2 + Math.random() * 3.0);
      const bdz = Math.sin(branchAng) * (3.2 + Math.random() * 3.0);
      for (let s = 0; s < fk.steps; s++) {
        const nfx = fx + bdx + (Math.random() - 0.5) * 3.2;
        const nfy = fy - (4.0 + Math.random() * 3.5);
        const nfz = fz + bdz + (Math.random() - 0.5) * 3.2;
        pushSeg(fx, fy, fz, nfx, nfy, nfz);
        fx = nfx;
        fy = nfy;
        fz = nfz;
      }
    }

    const posAttr = this.boltGeom.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.boltGeom.setDrawRange(0, segIdx * 2);

    // Queue realistic speed-of-sound delayed thunderclap (~0.45s to 2.1s after the flash)
    const thunderDelay = Math.max(0.35, dist / 115);
    this.pendingThunders.push({ delay: thunderDelay, closeness });
  }

  private updateSplashes(
    dt: number,
    playerPos: THREE.Vector3,
    rainVis: number,
    sampleSurfaceY: (x: number, z: number) => number
  ): void {
    if (rainVis > 0.08) {
      this.splashSpawnAccum += dt * rainVis * 68;
      while (this.splashSpawnAccum >= 1 && this.splashPool.length < this.maxSplashes) {
        this.splashSpawnAccum -= 1;
        const ang = Math.random() * Math.PI * 2;
        const rad = 1.8 + Math.sqrt(Math.random()) * 18.0;
        const sx = playerPos.x + Math.cos(ang) * rad;
        const sz = playerPos.z + Math.sin(ang) * rad;
        const sy = sampleSurfaceY(sx, sz) + 0.05;
        this.splashPool.push({
          x: sx,
          y: sy,
          z: sz,
          age: 0,
          maxAge: 0.24 + Math.random() * 0.22,
          maxScale: 0.55 + Math.random() * 0.55,
        });
      }
    }

    let alive = 0;
    for (let i = this.splashPool.length - 1; i >= 0; i--) {
      const p = this.splashPool[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.splashPool.splice(i, 1);
        continue;
      }
      const life = p.age / p.maxAge;
      const scale = (0.18 + life * 0.82) * p.maxScale;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, p.x * 1.3 + p.z, 0);
      _dummy.scale.set(scale, 1, scale);
      _dummy.updateMatrix();
      this.splashMesh.setMatrixAt(alive++, _dummy.matrix);
    }

    this.splashMesh.count = alive;
    this.splashMesh.visible = alive > 0;
    if (alive > 0) {
      this.splashMaterial.opacity = Math.min(0.45, rainVis * 0.48);
      this.splashMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.rainMesh.geometry.dispose();
    this.rainMaterial.dispose();
    this.splashMesh.geometry.dispose();
    this.splashMaterial.map?.dispose();
    this.splashMaterial.dispose();
    this.snowPoints.geometry.dispose();
    (this.snowMaterial.uniforms.uMap.value as THREE.Texture | null)?.dispose();
    this.snowMaterial.dispose();
    this.boltGeom.dispose();
    this.boltCoreMat.dispose();
    this.boltHaloMat.dispose();
  }
}
