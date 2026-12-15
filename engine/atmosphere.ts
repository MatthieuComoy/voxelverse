import * as THREE from 'three';
import { BiomeId, TimePhase } from '../types';
import { WeatherAtmosphereState } from './weatherSystem';

interface SkyKeyframe {
  t: number;
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  bounceIntensity: number;
  envIntensity: number;
  cloudTint: THREE.Color;
  cloudShadow: THREE.Color;
  fogNear: number;
  fogFar: number;
  heightFogDensity: number;
  sunScatterStrength: number;
}

export interface AtmosphereContext {
  biome: BiomeId;
  forestFactor: number;
  isInCave: boolean;
  playerY: number;
  cameraPos: THREE.Vector3;
  weather?: WeatherAtmosphereState;
}

export interface SharedAtmosphereUniforms {
  uAtmosFogColor: { value: THREE.Color };
  uAtmosZenithColor: { value: THREE.Color };
  uAtmosSunDir: { value: THREE.Vector3 };
  uAtmosSunColor: { value: THREE.Color };
  uAtmosFogDensity: { value: number };
  uAtmosFogNear: { value: number };
  uAtmosFogFar: { value: number };
  uAtmosOvercast: { value: number };
  uAtmosHeightFogY: { value: number };
  uAtmosHeightFogDensity: { value: number };
  uAtmosSunScatter: { value: number };
  uAtmosGiColor: { value: THREE.Color };
  uAtmosGiStrength: { value: number };
  uAtmosLightningFlash: { value: number };
  uAtmosLightningDir: { value: THREE.Vector3 };
}

// Rebalanced natural outdoor key-to-fill ratios with rich chromatic Rayleigh/Mie horizons (never washed-out white)
const KEYFRAMES: SkyKeyframe[] = [
  {
    t: 0.0, // Starlit Midnight — deep indigo-navy horizon with readable moonlit relief
    zenith: new THREE.Color('#060D21'),
    horizon: new THREE.Color('#132342'),
    sunColor: new THREE.Color('#8CB4F0'),
    sunIntensity: 0.62,
    hemiSky: new THREE.Color('#324F8A'),
    hemiGround: new THREE.Color('#162033'),
    hemiIntensity: 0.48,
    bounceIntensity: 0.18,
    envIntensity: 0.16,
    cloudTint: new THREE.Color('#273B60'),
    cloudShadow: new THREE.Color('#10192E'),
    fogNear: 205,
    fogFar: 940,
    heightFogDensity: 0.22,
    sunScatterStrength: 0.08,
  },
  {
    t: 0.22, // Rose Pre-Dawn — velvety sapphire zenith into dusty rose-plum horizon
    zenith: new THREE.Color('#192F66'),
    horizon: new THREE.Color('#B5687A'),
    sunColor: new THREE.Color('#FF9E6E'),
    sunIntensity: 1.12,
    hemiSky: new THREE.Color('#7C8EC4'),
    hemiGround: new THREE.Color('#3B3442'),
    hemiIntensity: 0.68,
    bounceIntensity: 0.28,
    envIntensity: 0.22,
    cloudTint: new THREE.Color('#E8A698'),
    cloudShadow: new THREE.Color('#5A4D70'),
    fogNear: 215,
    fogFar: 980,
    heightFogDensity: 0.28,
    sunScatterStrength: 0.36,
  },
  {
    t: 0.29, // Luminous Sunlit Dawn — crisp cobalt sky melting into warm apricot-peach horizon
    zenith: new THREE.Color('#2864BE'),
    horizon: new THREE.Color('#E09D78'),
    sunColor: new THREE.Color('#FFC88A'),
    sunIntensity: 1.82,
    hemiSky: new THREE.Color('#92C4F8'),
    hemiGround: new THREE.Color('#5A6E50'),
    hemiIntensity: 0.92,
    bounceIntensity: 0.42,
    envIntensity: 0.30,
    cloudTint: new THREE.Color('#FFE2C4'),
    cloudShadow: new THREE.Color('#7C91B4'),
    fogNear: 240,
    fogFar: 1080,
    heightFogDensity: 0.24,
    sunScatterStrength: 0.44,
  },
  {
    t: 0.39, // Crisp Airy Morning — vivid azure sky fading into natural cerulean atmospheric haze
    zenith: new THREE.Color('#1E6FD0'),
    horizon: new THREE.Color('#72B2E0'),
    sunColor: new THREE.Color('#FFF3D6'),
    sunIntensity: 2.02,
    hemiSky: new THREE.Color('#8CCBFF'),
    hemiGround: new THREE.Color('#66805A'),
    hemiIntensity: 1.05,
    bounceIntensity: 0.46,
    envIntensity: 0.34,
    cloudTint: new THREE.Color('#F7FAFF'),
    cloudShadow: new THREE.Color('#8BAECF'),
    fogNear: 265,
    fogFar: 1185,
    heightFogDensity: 0.14,
    sunScatterStrength: 0.24,
  },
  {
    t: 0.52, // Sunlit Midday — deep cerulean zenith into authentic Rayleigh sky-blue horizon
    zenith: new THREE.Color('#1668CC'),
    horizon: new THREE.Color('#6CAEE0'),
    sunColor: new THREE.Color('#FFF9E4'),
    sunIntensity: 2.14,
    hemiSky: new THREE.Color('#89CBFF'),
    hemiGround: new THREE.Color('#6C8760'),
    hemiIntensity: 1.12,
    bounceIntensity: 0.50,
    envIntensity: 0.36,
    cloudTint: new THREE.Color('#F8FBFF'),
    cloudShadow: new THREE.Color('#87ABC9'),
    fogNear: 280,
    fogFar: 1235,
    heightFogDensity: 0.11,
    sunScatterStrength: 0.20,
  },
  {
    t: 0.67, // Warm Afternoon — rich cobalt sky softening into golden-amber horizon mist
    zenith: new THREE.Color('#2364BD'),
    horizon: new THREE.Color('#C8A88D'),
    sunColor: new THREE.Color('#FFD690'),
    sunIntensity: 1.98,
    hemiSky: new THREE.Color('#8DBBF0'),
    hemiGround: new THREE.Color('#706D52'),
    hemiIntensity: 0.98,
    bounceIntensity: 0.45,
    envIntensity: 0.32,
    cloudTint: new THREE.Color('#FCECD2'),
    cloudShadow: new THREE.Color('#8694B5'),
    fogNear: 255,
    fogFar: 1150,
    heightFogDensity: 0.16,
    sunScatterStrength: 0.34,
  },
  {
    t: 0.75, // Golden Hour — royal twilight-blue sky meeting glowing amber-terracotta sunset
    zenith: new THREE.Color('#1E3E82'),
    horizon: new THREE.Color('#DC7B46'),
    sunColor: new THREE.Color('#FFA652'),
    sunIntensity: 1.78,
    hemiSky: new THREE.Color('#CC958C'),
    hemiGround: new THREE.Color('#574B44'),
    hemiIntensity: 0.84,
    bounceIntensity: 0.38,
    envIntensity: 0.26,
    cloudTint: new THREE.Color('#FFB980'),
    cloudShadow: new THREE.Color('#6A5470'),
    fogNear: 230,
    fogFar: 1045,
    heightFogDensity: 0.25,
    sunScatterStrength: 0.52,
  },
  {
    t: 0.82, // Deep Twilight — dark dusk indigo fading into velvety plum-violet horizon
    zenith: new THREE.Color('#101E46'),
    horizon: new THREE.Color('#563E6B'),
    sunColor: new THREE.Color('#92ACEB'),
    sunIntensity: 0.74,
    hemiSky: new THREE.Color('#4A5C94'),
    hemiGround: new THREE.Color('#25283C'),
    hemiIntensity: 0.54,
    bounceIntensity: 0.20,
    envIntensity: 0.18,
    cloudTint: new THREE.Color('#6C5B85'),
    cloudShadow: new THREE.Color('#2A2442'),
    fogNear: 210,
    fogFar: 960,
    heightFogDensity: 0.24,
    sunScatterStrength: 0.16,
  },
  {
    t: 1.0, // Midnight wrap
    zenith: new THREE.Color('#060D21'),
    horizon: new THREE.Color('#132342'),
    sunColor: new THREE.Color('#8CB4F0'),
    sunIntensity: 0.62,
    hemiSky: new THREE.Color('#324F8A'),
    hemiGround: new THREE.Color('#162033'),
    hemiIntensity: 0.48,
    bounceIntensity: 0.18,
    envIntensity: 0.16,
    cloudTint: new THREE.Color('#273B60'),
    cloudShadow: new THREE.Color('#10192E'),
    fogNear: 205,
    fogFar: 940,
    heightFogDensity: 0.22,
    sunScatterStrength: 0.08,
  },
];

interface BiomeAtmosphereProfile {
  fogTint: THREE.Color;
  fogTintWeight: number;
  fogDensityMult: number;
  heightMistBonus: number;
  giBounce: THREE.Color;
}

const DEFAULT_BIOME_ATMOS: BiomeAtmosphereProfile = {
  fogTint: new THREE.Color('#72B0DC'),
  fogTintWeight: 0.10,
  fogDensityMult: 1.0,
  heightMistBonus: 0.0,
  giBounce: new THREE.Color('#86B87E'),
};

const BIOME_ATMOS_PROFILES: Partial<Record<BiomeId, BiomeAtmosphereProfile>> = {
  [BiomeId.GOLDEN_DESERT]: {
    fogTint: new THREE.Color('#C9A878'),
    fogTintWeight: 0.28,
    fogDensityMult: 1.16,
    heightMistBonus: 0.06,
    giBounce: new THREE.Color('#EBC888'),
  },
  [BiomeId.SUNBAKED_SAVANNA]: {
    fogTint: new THREE.Color('#BEA680'),
    fogTintWeight: 0.20,
    fogDensityMult: 1.06,
    heightMistBonus: 0.04,
    giBounce: new THREE.Color('#D8BC7A'),
  },
  [BiomeId.TROPICAL_JUNGLE]: {
    fogTint: new THREE.Color('#68A89D'),
    fogTintWeight: 0.26,
    fogDensityMult: 1.32,
    heightMistBonus: 0.24,
    giBounce: new THREE.Color('#64B874'),
  },
  [BiomeId.DENSE_FOREST]: {
    fogTint: new THREE.Color('#6FA490'),
    fogTintWeight: 0.18,
    fogDensityMult: 1.20,
    heightMistBonus: 0.16,
    giBounce: new THREE.Color('#6DA672'),
  },
  [BiomeId.PINE_TAIGA]: {
    fogTint: new THREE.Color('#769EB8'),
    fogTintWeight: 0.22,
    fogDensityMult: 1.22,
    heightMistBonus: 0.18,
    giBounce: new THREE.Color('#6C9A82'),
  },
  [BiomeId.AUTUMN_WOODS]: {
    fogTint: new THREE.Color('#B89A7E'),
    fogTintWeight: 0.20,
    fogDensityMult: 1.14,
    heightMistBonus: 0.10,
    giBounce: new THREE.Color('#DA9E66'),
  },
  [BiomeId.BLOSSOM_GROVE]: {
    fogTint: new THREE.Color('#B89AB5'),
    fogTintWeight: 0.18,
    fogDensityMult: 1.10,
    heightMistBonus: 0.08,
    giBounce: new THREE.Color('#E6B5C9'),
  },
  [BiomeId.FROZEN_TUNDRA]: {
    fogTint: new THREE.Color('#84A9C8'),
    fogTintWeight: 0.26,
    fogDensityMult: 1.24,
    heightMistBonus: 0.15,
    giBounce: new THREE.Color('#BDD8F5'),
  },
  [BiomeId.ALPINE_PEAKS]: {
    fogTint: new THREE.Color('#7CA6CE'),
    fogTintWeight: 0.24,
    fogDensityMult: 1.14,
    heightMistBonus: 0.12,
    giBounce: new THREE.Color('#C4DDF7'),
  },
  [BiomeId.RIVER_VALLEY]: {
    fogTint: new THREE.Color('#72A8C2'),
    fogTintWeight: 0.18,
    fogDensityMult: 1.14,
    heightMistBonus: 0.18,
    giBounce: new THREE.Color('#80B69C'),
  },
  [BiomeId.COASTAL_SHORE]: {
    fogTint: new THREE.Color('#6EAAC9'),
    fogTintWeight: 0.18,
    fogDensityMult: 1.06,
    heightMistBonus: 0.10,
    giBounce: new THREE.Color('#9AC8D8'),
  },
};

const _zenith = new THREE.Color();
const _horizon = new THREE.Color();
const _sunColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _cloudTint = new THREE.Color();
const _cloudShadow = new THREE.Color();
const _targetFog = new THREE.Color();
const _targetGi = new THREE.Color();
const _sunDir = new THREE.Vector3();
const _moonDir = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _shaftQuat = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _rainZenith = new THREE.Color('#3A4E63');
const _rainHorizon = new THREE.Color('#6A7F94');
const _stormZenith = new THREE.Color('#1B2433');
const _stormHorizon = new THREE.Color('#3A4759');
const _snowZenith = new THREE.Color('#6F88A1');
const _snowHorizon = new THREE.Color('#9BB3C7');
const _nightStormZenith = new THREE.Color('#070C17');
const _nightStormHorizon = new THREE.Color('#141D2D');
const _nightSnowHorizon = new THREE.Color('#223347');
const _lightningTint = new THREE.Color('#c8e2ff');
const _stormCloudLight = new THREE.Color('#4f5c6e');
const _stormCloudShadow = new THREE.Color('#1c2432');
const _rainCloudLight = new THREE.Color('#8b99a8');
const _rainCloudShadow = new THREE.Color('#465465');
const _snowCloudLight = new THREE.Color('#bed0e0');
const _snowCloudShadow = new THREE.Color('#778ea6');
const _weatherTargetZenith = new THREE.Color();
const _weatherTargetHorizon = new THREE.Color();
const _weatherTargetCloudL = new THREE.Color();
const _weatherTargetCloudS = new THREE.Color();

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
  if (norm >= 0.3 && norm <= 0.7) return 0;
  if (norm > 0.7 && norm < 0.84) return (norm - 0.7) / 0.14;
  if (norm >= 0.16 && norm < 0.3) return 1 - (norm - 0.16) / 0.14;
  return 1;
}

interface CloudLobe {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  layerSpeed: number;
}

interface GodRayAnchor {
  x: number;
  z: number;
  width: number;
  length: number;
  phase: number;
}

export class AtmosphereSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly bounceLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.Fog;
  public readonly skyGroup = new THREE.Group();

  // Shared GPU uniforms injected into terrain/water/settlement materials for seamless skybox-matched horizon dissolution
  public readonly atmosUniforms: SharedAtmosphereUniforms = {
    uAtmosFogColor: { value: new THREE.Color('#6CAEE0') },
    uAtmosZenithColor: { value: new THREE.Color('#1668CC') },
    uAtmosSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uAtmosSunColor: { value: new THREE.Color('#FFF9E4') },
    uAtmosFogDensity: { value: 0.0012 },
    uAtmosFogNear: { value: 280.0 },
    uAtmosFogFar: { value: 1235.0 },
    uAtmosOvercast: { value: 0.0 },
    uAtmosHeightFogY: { value: 26.0 },
    uAtmosHeightFogDensity: { value: 0.12 },
    uAtmosSunScatter: { value: 0.22 },
    uAtmosGiColor: { value: new THREE.Color('#86B87E') },
    uAtmosGiStrength: { value: 0.14 },
    uAtmosLightningFlash: { value: 0.0 },
    uAtmosLightningDir: { value: new THREE.Vector3(0.4, 0.5, 0.7).normalize() },
  };

  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly starMaterial: THREE.PointsMaterial;

  // Volumetric-style sculpted 3D cumulus cloud field (1 single InstancedMesh draw call!)
  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly cloudMaterial: THREE.ShaderMaterial;
  private readonly cloudLobes: CloudLobe[] = [];
  private cloudDriftX = 0;
  private cloudDriftZ = 0;

  // Volumetric forest god rays / crepuscular light shafts (1 single InstancedMesh draw call!)
  private readonly godRayMesh: THREE.InstancedMesh;
  private readonly godRayMaterial: THREE.ShaderMaterial;
  private readonly godRayAnchors: GodRayAnchor[] = [];

  // Smoothly blended biome atmosphere state
  private readonly smoothFogColor = new THREE.Color('#6CAEE0');
  private readonly smoothGiColor = new THREE.Color('#86B87E');
  private smoothFogDensityMult = 1.0;
  private smoothHeightMist = 0.14;
  private smoothGodRayStrength = 0.0;
  private elapsed = 0;

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    // 1. Directional Sun / Moon Key Light — softer shadow penumbra & balanced contrast
    this.sunLight = new THREE.DirectionalLight(0xfffdf2, 2.0);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 310;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.048;
    this.sunLight.shadow.radius = 3.2; // Soft diffused shadow edges!
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 2. Global Illumination Bounce Fill Light (zero shadow cost, opposes sun to lift & tint shadows!)
    this.bounceLight = new THREE.DirectionalLight(0x9bc49a, 0.46);
    this.bounceLight.castShadow = false;
    scene.add(this.bounceLight);
    scene.add(this.bounceLight.target);

    // 3. Airy Hemisphere Sky / Ground Ambient Fill Light (generous sky scatter into shaded faces)
    this.hemiLight = new THREE.HemisphereLight(0x89cbff, 0x6c8760, 1.08);
    scene.add(this.hemiLight);

    // 4. Horizon-matched Atmospheric Fog (for non-terrain entities; terrain/water run full directional sky dissolution)
    this.fog = new THREE.Fog('#6CAEE0', 280, 1235);
    scene.fog = this.fog;
    scene.background = new THREE.Color('#6CAEE0');

    // 5. Atmospheric Scattering Sky Dome + High-Altitude Procedural Cirrus Cloud Layer (tone-mapped & sRGB-matched!)
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#1668CC') },
        uHorizon: { value: new THREE.Color('#6CAEE0') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.4, -0.7, -0.5).normalize() },
        uSunColor: { value: new THREE.Color('#FFF9E4') },
        uCloudTint: { value: new THREE.Color('#F8FBFF') },
        uNight: { value: 0.0 },
        uTime: { value: 0.0 },
        uOvercast: { value: 0.0 },
        uStormDarkness: { value: 0.0 },
        uLightningFlash: { value: 0.0 },
        uLightningDir: { value: new THREE.Vector3(0.4, 0.5, 0.7).normalize() },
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
        uniform vec3 uCloudTint;
        uniform float uNight;
        uniform float uTime;
        uniform float uOvercast;
        uniform float uStormDarkness;
        uniform float uLightningFlash;
        uniform vec3 uLightningDir;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbmCirrus(vec2 p) {
          float v = 0.0;
          float a = 0.55;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 3; i++) {
            v += a * vnoise(p);
            p = rot * p * 2.06;
            a *= 0.48;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);
          float curve = pow(elev, mix(0.52, 0.36, uOvercast));
          vec3 sky = mix(uHorizon, uZenith, curve);

          // Smooth lower-hemisphere continuity (matches distant ocean & valley rays identically!)
          if (dir.y < 0.0) {
            vec3 lowerCol = mix(uHorizon, uZenith * 0.65 + uHorizon * 0.35, 0.25);
            sky = mix(uHorizon, lowerCol, smoothstep(0.0, 0.45, -dir.y));
          }

          // Directional Rayleigh/Mie scattering near the sun azimuth (chroma-preserving, never washes the horizon white!)
          vec3 sDir = normalize(uSunDir);
          float sunDot = max(dot(dir, sDir), 0.0);
          float sunClear = 1.0 - smoothstep(0.18, 0.85, uOvercast);
          float sunVisibility = smoothstep(-0.10, 0.08, sDir.y) * sunClear;
          float lowSun = 1.0 - smoothstep(0.05, 0.58, sDir.y);
          float horizonBand = exp(-abs(dir.y) * mix(4.2, 2.4, lowSun));
          float mieGlow = pow(sunDot, 3.0) * horizonBand * (0.14 + lowSun * 0.34) * sunVisibility;
          vec3 mieColor = mix(uHorizon, uSunColor, 0.72);
          sky = mix(sky, mieColor, clamp(mieGlow * 0.65, 0.0, 0.58)) + uSunColor * (mieGlow * 0.16);

          // Crisp solar corona & disc localized tightly around the sun
          float halo = pow(sunDot, 16.0) * 0.24 + pow(sunDot, 96.0) * 0.44;
          float disc = smoothstep(0.9982, 0.9994, sunDot);
          sky += uSunColor * (halo + disc * 1.45) * sunVisibility;

          // High-altitude cirrus wisps -> thickening into brooding storm deck during overcast/storms!
          if (dir.y > 0.01) {
            float speedScale = 1.0 + uOvercast * 2.2;
            vec2 skyUv = dir.xz / (dir.y + 0.19) * 1.35;
            skyUv += vec2(uTime * 0.011 * speedScale, uTime * 0.004 * speedScale);
            float wisp1 = fbmCirrus(skyUv * vec2(1.0, 1.65));
            float wisp2 = fbmCirrus(skyUv * 2.15 - vec2(uTime * 0.006 * speedScale, 0.0));
            float rawCloud = wisp1 * 0.68 + wisp2 * 0.32;
            float lowEdge = mix(0.50, 0.16, uOvercast);
            float highEdge = mix(0.84, 0.64, uOvercast);
            float cirrus = smoothstep(lowEdge, highEdge, rawCloud);
            float horizonFade = smoothstep(0.02, 0.26, dir.y) * (1.0 - smoothstep(0.78, 0.99, dir.y) * (0.35 * (1.0 - uOvercast * 0.7)));
            float silverLining = pow(sunDot, 6.0) * 0.42 * sunVisibility;
            vec3 cirrusCol = mix(uCloudTint, uSunColor, clamp(0.20 + silverLining, 0.0, 0.74) * sunClear);
            // Brooding dark cloud undersides during thunderstorms
            cirrusCol = mix(cirrusCol, uZenith * 0.62, uStormDarkness * (1.0 - rawCloud) * 0.65);
            float cloudAlpha = mix(0.38 - uNight * 0.24, 0.84 - uNight * 0.24, uOvercast);
            sky = mix(sky, cirrusCol, cirrus * horizonFade * cloudAlpha);
          }

          // Pale silver moon at night (veiled by overcast)
          vec3 mDir = normalize(uMoonDir);
          float moonDot = max(dot(dir, mDir), 0.0);
          float moonVis = smoothstep(-0.05, 0.1, mDir.y) * uNight * (1.0 - uOvercast * 0.82);
          float moonHalo = pow(moonDot, 38.0) * 0.18;
          float moonDisc = smoothstep(0.9988, 0.9995, moonDot);
          sky += vec3(0.84, 0.91, 1.0) * (moonHalo + moonDisc * 0.92) * moonVis;

          // Dramatic sheet-lightning glow illuminating storm clouds from within
          if (uLightningFlash > 0.005) {
            float lDot = max(dot(dir, normalize(uLightningDir)), 0.0);
            float boltSheet = pow(lDot, 3.0) * 0.75 + 0.25 * smoothstep(0.0, 0.65, elev);
            sky += vec3(0.76, 0.88, 1.0) * uLightningFlash * boltSheet * 0.95;
          }

          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1480, 32, 20), this.skyMaterial);
    skyDome.frustumCulled = false;
    this.skyGroup.add(skyDome);

    // 6. Starfield Hemisphere
    const starCount = 780;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.08 + v * 0.92);
      const r = 1380;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMaterial = new THREE.PointsMaterial({
      color: 0xf4f8ff,
      size: 5.0,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeom, this.starMaterial);
    stars.frustumCulled = false;
    this.skyGroup.add(stars);

    // 7. Realistic Sculpted 3D Volumetric-Style Cumulus Cloud Clusters (1 single InstancedMesh draw call!)
    const clusterCount = isSoftwareGl ? 30 : 54;
    for (let i = 0; i < clusterCount; i++) {
      const cx = (Math.random() - 0.5) * 1480;
      const cz = (Math.random() - 0.5) * 1480;
      const isUpper = i % 4 === 0;
      const cy = isUpper ? 174 + Math.random() * 22 : 140 + Math.random() * 22;
      const baseSpan = isUpper ? 22 + Math.random() * 22 : 19 + Math.random() * 26;
      const baseH = isUpper ? 3.8 + Math.random() * 2.4 : 4.8 + Math.random() * 3.4;
      const speed = isUpper ? 1.45 : 1.0;

      // Central sunlit billow dome
      this.cloudLobes.push({
        x: cx,
        y: cy + baseH * 0.25,
        z: cz,
        sx: baseSpan * 0.72,
        sy: baseH * 1.05,
        sz: baseSpan * 0.56,
        rotY: Math.random() * Math.PI * 2,
        layerSpeed: speed,
      });

      // 4 surrounding organic cumulus billows forming realistic tapered cloud silhouettes
      const puffCount = isSoftwareGl ? 3 : 4;
      for (let p = 0; p < puffCount; p++) {
        const ang = (p / puffCount) * Math.PI * 2 + Math.random() * 0.7;
        const dist = baseSpan * (0.34 + Math.random() * 0.24);
        const scaleFrac = 0.52 + Math.random() * 0.34;
        this.cloudLobes.push({
          x: cx + Math.cos(ang) * dist,
          y: cy + (Math.random() - 0.35) * baseH * 0.55,
          z: cz + Math.sin(ang) * dist * 0.78,
          sx: baseSpan * 0.58 * scaleFrac,
          sy: baseH * (0.68 + Math.random() * 0.32),
          sz: baseSpan * 0.48 * scaleFrac,
          rotY: Math.random() * Math.PI * 2,
          layerSpeed: speed,
        });
      }
    }

    const cloudGeom = new THREE.IcosahedronGeometry(1, 1);
    this.cloudMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      fog: false,
      uniforms: {
        uLightDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uSunColor: { value: new THREE.Color('#FFF9E4') },
        uCloudLight: { value: new THREE.Color('#F8FBFF') },
        uCloudShadow: { value: new THREE.Color('#87ABC9') },
        uHorizon: { value: new THREE.Color('#6CAEE0') },
        uZenith: { value: new THREE.Color('#1668CC') },
        uPlayerPos: { value: new THREE.Vector3() },
        uLightningFlash: { value: 0.0 },
        uOvercast: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vLocalY;
        void main() {
          vLocalY = position.y;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          mat3 instMat = mat3(instanceMatrix);
          vWorldNormal = normalize(mat3(modelMatrix) * (instMat * normal));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLightDir;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uCloudLight;
        uniform vec3 uCloudShadow;
        uniform vec3 uHorizon;
        uniform vec3 uZenith;
        uniform vec3 uPlayerPos;
        uniform float uLightningFlash;
        uniform float uOvercast;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vLocalY;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uLightDir);
          vec3 sDir = normalize(uSunDir);
          vec3 viewVec = vWorldPos - cameraPosition;
          float viewDist = length(viewVec);
          vec3 viewDir = viewVec / max(viewDist, 0.001);
          vec3 V = -viewDir;

          // Soft wrap-around volumetric cumulus lighting (bright sunlit top, moody underside in storms!)
          float topGrad = smoothstep(-0.85, 0.75, vLocalY);
          float sunWrap = clamp(dot(N, L) * 0.48 + 0.58, 0.0, 1.0);
          float litFactor = clamp(topGrad * 0.62 + sunWrap * 0.48, 0.0, 1.0);
          vec3 col = mix(uCloudShadow, uCloudLight, litFactor);

          // Subtle Henyey-Greenstein forward scattering ("silver lining" when backlit by sun!)
          float backScatter = pow(max(dot(viewDir, L), 0.0), 5.0) * (1.0 - uOvercast * 0.75);
          float rim = pow(1.0 - abs(dot(N, V)), 2.2);
          col += uSunColor * (backScatter * 0.28 + backScatter * rim * 0.34);

          // Lightning underside illumination inside storm cloud bellies
          if (uLightningFlash > 0.005) {
            float underBelly = smoothstep(0.6, -0.7, vLocalY);
            col += vec3(0.75, 0.88, 1.0) * uLightningFlash * (0.28 + underBelly * 0.65);
          }

          // Directional skybox-matched horizon fade so distant clouds dissolve invisibly into the real sky gradient!
          float elev = clamp(viewDir.y, 0.0, 1.0);
          vec3 skyBg = mix(uHorizon, uZenith, pow(elev, mix(0.52, 0.36, uOvercast)));
          float sunClear = 1.0 - smoothstep(0.18, 0.85, uOvercast);
          float sunVis = smoothstep(-0.10, 0.08, sDir.y) * sunClear;
          float lowSun = 1.0 - smoothstep(0.05, 0.58, sDir.y);
          float horizonBand = exp(-abs(viewDir.y) * mix(4.2, 2.4, lowSun));
          float mieGlow = pow(max(dot(viewDir, sDir), 0.0), 3.0) * horizonBand * (0.14 + lowSun * 0.34) * sunVis;
          skyBg = mix(skyBg, mix(uHorizon, uSunColor, 0.72), clamp(mieGlow * 0.65, 0.0, 0.58)) + uSunColor * (mieGlow * 0.16);

          float distXZ = length(vWorldPos.xz - uPlayerPos.xz);
          float haze = smoothstep(mix(310.0, 140.0, uOvercast), mix(690.0, 420.0, uOvercast), distXZ);
          col = mix(col, skyBg, haze * 0.94);
          float alpha = (1.0 - smoothstep(520.0, 730.0, distXZ)) * mix(0.90, 0.96, uOvercast);
          if (alpha < 0.01) discard;

          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.cloudMesh = new THREE.InstancedMesh(cloudGeom, this.cloudMaterial, this.cloudLobes.length);
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.castShadow = false;
    this.cloudMesh.receiveShadow = false;
    scene.add(this.cloudMesh);

    // 8. Volumetric Forest God Rays (Crepuscular Sun Shafts — 1 single InstancedMesh draw call!)
    const shaftCount = isSoftwareGl ? 14 : 26;
    for (let i = 0; i < shaftCount; i++) {
      this.godRayAnchors.push({
        x: (Math.random() - 0.5) * 96,
        z: (Math.random() - 0.5) * 96,
        width: 1.5 + Math.random() * 2.1,
        length: 26 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Open-ended tapered 8-sided volumetric shaft + per-instance phase attribute
    const shaftGeom = new THREE.CylinderGeometry(0.45, 1.38, 1.0, 8, 1, true);
    const phases = new Float32Array(shaftCount);
    for (let i = 0; i < shaftCount; i++) phases[i] = this.godRayAnchors[i].phase;
    shaftGeom.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    this.godRayMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uRayColor: { value: new THREE.Color('#FFE9B0') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uIntensity: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vPhase;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * normal));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uRayColor;
        uniform vec3 uSunDir;
        uniform float uIntensity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vPhase;

        void main() {
          if (uIntensity < 0.004) discard;
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);

          // Soft Fresnel radial falloff eliminates ALL polygon edges!
          float fresnel = pow(abs(dot(N, V)), 1.65);

          // Smooth vertical canopy-to-ground fade
          float vFade = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));

          // Gently shimmering leaf-dappled light striations
          float dapple = 0.76 + 0.24 * sin(vUv.x * 18.84 + uTime * 0.65 + vPhase);
          float pulse = 0.86 + 0.14 * sin(uTime * 0.45 + vPhase * 1.7);

          // Smooth near-camera & far-distance fade so walking through shafts feels silky
          float camDist = length(cameraPosition - vWorldPos);
          float nearFade = smoothstep(3.0, 10.5, camDist);
          float farFade = 1.0 - smoothstep(34.0, 52.0, camDist);

          // Subtle boost when looking toward the sun (crepuscular scattering!)
          float sunView = 0.65 + 0.55 * pow(max(dot(-V, normalize(uSunDir)), 0.0), 2.5);

          float alpha = fresnel * vFade * dapple * pulse * nearFade * farFade * sunView * uIntensity;
          if (alpha < 0.003) discard;

          gl_FragColor = vec4(uRayColor * alpha, alpha);
        }
      `,
    });

    this.godRayMesh = new THREE.InstancedMesh(shaftGeom, this.godRayMaterial, shaftCount);
    this.godRayMesh.frustumCulled = false;
    this.godRayMesh.castShadow = false;
    this.godRayMesh.receiveShadow = false;
    this.godRayMesh.renderOrder = 3;
    scene.add(this.godRayMesh);

    scene.add(this.skyGroup);
  }

  public update(
    timeOfDay: number,
    playerPos: THREE.Vector3,
    dt: number,
    scene: THREE.Scene,
    ctx?: AtmosphereContext
  ): { nightFactor: number; sunElevation: number } {
    this.elapsed += dt;
    const t = ((timeOfDay % 1) + 1) % 1;

    // 1. Interpolate time-of-day keyframes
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
    _cloudShadow.copy(k0.cloudShadow).lerp(k1.cloudShadow, smoothF);

    let sunIntensity = THREE.MathUtils.lerp(k0.sunIntensity, k1.sunIntensity, smoothF);
    let hemiIntensity = THREE.MathUtils.lerp(k0.hemiIntensity, k1.hemiIntensity, smoothF);
    let bounceIntensity = THREE.MathUtils.lerp(k0.bounceIntensity, k1.bounceIntensity, smoothF);
    let envIntensity = THREE.MathUtils.lerp(k0.envIntensity, k1.envIntensity, smoothF);
    let fogNear = THREE.MathUtils.lerp(k0.fogNear, k1.fogNear, smoothF);
    let fogFar = THREE.MathUtils.lerp(k0.fogFar, k1.fogFar, smoothF);
    let baseHeightFog = THREE.MathUtils.lerp(k0.heightFogDensity, k1.heightFogDensity, smoothF);
    let sunScatter = THREE.MathUtils.lerp(k0.sunScatterStrength, k1.sunScatterStrength, smoothF);
    const nightFactor = getNightFactor(t);

    // 1b. Apply Dynamic Weather Modulation (Rolling Rain Showers, Thunderstorms, Mountain Snowstorms)
    const w = ctx?.weather;
    const overcast = w ? w.overcast : 0;
    const rainAmt = w ? w.rainAmount : 0;
    const stormAmt = w ? w.stormAmount : 0;
    const snowAmt = w ? w.snowstormAmount : 0;
    const lightningFlash = w ? w.lightningFlash : 0;

    if (overcast > 0.004 || rainAmt > 0.004 || stormAmt > 0.004 || snowAmt > 0.004) {
      // Choose weather sky palette adapted cleanly for both daylight and nighttime
      _weatherTargetZenith.copy(_rainZenith).lerp(_stormZenith, stormAmt);
      _weatherTargetHorizon.copy(_rainHorizon).lerp(_stormHorizon, stormAmt);
      _weatherTargetCloudL.copy(_rainCloudLight).lerp(_stormCloudLight, stormAmt);
      _weatherTargetCloudS.copy(_rainCloudShadow).lerp(_stormCloudShadow, stormAmt);

      if (snowAmt > 0.01) {
        _weatherTargetZenith.lerp(_snowZenith, snowAmt);
        _weatherTargetHorizon.lerp(_snowHorizon, snowAmt);
        _weatherTargetCloudL.lerp(_snowCloudLight, snowAmt);
        _weatherTargetCloudS.lerp(_snowCloudShadow, snowAmt);
      }

      if (nightFactor > 0.01) {
        _weatherTargetZenith.lerp(_nightStormZenith, nightFactor * 0.92);
        _weatherTargetHorizon.lerp(
          snowAmt > 0.4 ? _nightSnowHorizon : _nightStormHorizon,
          nightFactor * 0.90
        );
        _weatherTargetCloudL.lerp(_nightStormHorizon, nightFactor * 0.85);
        _weatherTargetCloudS.lerp(_nightStormZenith, nightFactor * 0.92);
      }

      const skyBlend = Math.min(0.95, overcast * 0.84 + stormAmt * 0.16 + snowAmt * 0.22);
      _zenith.lerp(_weatherTargetZenith, skyBlend);
      _horizon.lerp(_weatherTargetHorizon, skyBlend);
      _cloudTint.lerp(_weatherTargetCloudL, Math.min(0.95, overcast * 0.88 + snowAmt * 0.20));
      _cloudShadow.lerp(_weatherTargetCloudS, Math.min(0.95, overcast * 0.90 + stormAmt * 0.15));

      // Cool & desaturate directional sun light under storm overcast, preserve diffuse alpine whiteout light in snow
      _sunColor.lerp(_weatherTargetHorizon, Math.min(0.78, overcast * 0.65 + snowAmt * 0.20));
      _hemiSky.lerp(_weatherTargetHorizon, Math.min(0.85, overcast * 0.72 + snowAmt * 0.22));
      _hemiGround.lerp(_weatherTargetCloudS, Math.min(0.65, overcast * 0.45 + stormAmt * 0.20));

      // Lighting intensity shifts: dramatic dimming during rain & thunderstorms, soft bright diffuse whiteout in snowstorms
      const directDim =
        1.0 -
        overcast * 0.48 -
        rainAmt * 0.14 -
        stormAmt * 0.24 -
        snowAmt * 0.28;
      sunIntensity *= Math.max(0.16, directDim);

      const hemiScale =
        1.0 -
        rainAmt * 0.12 -
        stormAmt * 0.26 +
        snowAmt * 0.14 * (1 - nightFactor * 0.65);
      hemiIntensity *= Math.max(0.42, hemiScale);
      bounceIntensity *= Math.max(0.32, 1.0 - overcast * 0.35 - stormAmt * 0.28 + snowAmt * 0.22);
      envIntensity *= Math.max(0.45, 1.0 - overcast * 0.28 - stormAmt * 0.22);

      // Visibility contraction: rolling rain haze -> moody thunderstorm shroud -> dense alpine snowstorm whiteout
      const visScale = Math.max(
        0.16,
        1.0 -
          overcast * 0.18 -
          rainAmt * 0.34 -
          stormAmt * 0.24 -
          snowAmt * 0.68
      );
      fogNear = Math.max(18, fogNear * Math.pow(visScale, 1.45));
      fogFar = Math.max(115, fogFar * Math.pow(visScale, 1.35));
      baseHeightFog += rainAmt * 0.28 + stormAmt * 0.24 + snowAmt * 0.46;
      sunScatter *= Math.max(0.05, 1.0 - overcast * 0.88);
    }

    // Lightning flash spike illuminates scene with stark cool-white discharge!
    if (lightningFlash > 0.005) {
      const f = Math.min(1, lightningFlash);
      _sunColor.lerp(_lightningTint, f * 0.92);
      _hemiSky.lerp(_lightningTint, f * 0.75);
      _horizon.lerp(_lightningTint, f * 0.38);
      sunIntensity += f * 2.45;
      hemiIntensity += f * 0.95;
      envIntensity += f * 0.28;
    }

    // 2. Smoothly blend Biome-specific Fog, Height Mist & Global Illumination Bounce Color!
    const biomeProfile =
      (ctx && BIOME_ATMOS_PROFILES[ctx.biome]) || DEFAULT_BIOME_ATMOS;
    const blendRate = Math.min(1, dt * 1.6);

    const weatherFogOverride = Math.min(0.88, rainAmt * 0.55 + stormAmt * 0.35 + snowAmt * 0.78);
    // Preserve vivid dawn/sunset horizon chroma across all biomes (only apply biome tint gently during midday/clear)
    const twilightHorizonPreserve =
      Math.max(
        THREE.MathUtils.smoothstep(t, 0.19, 0.27) * (1 - THREE.MathUtils.smoothstep(t, 0.29, 0.37)),
        THREE.MathUtils.smoothstep(t, 0.67, 0.75) * (1 - THREE.MathUtils.smoothstep(t, 0.77, 0.84))
      ) * 0.65;
    _targetFog.copy(_horizon).lerp(
      biomeProfile.fogTint,
      biomeProfile.fogTintWeight *
        (1 - nightFactor * 0.78) *
        (1 - twilightHorizonPreserve) *
        (1 - weatherFogOverride)
    );
    // Keep lightning flashes crisp on the fog color without lag
    this.smoothFogColor.lerp(_targetFog, Math.max(blendRate, lightningFlash * 0.85));

    _targetGi.copy(_hemiGround).lerp(biomeProfile.giBounce, 0.65 * (1 - nightFactor * 0.6) * (1 - overcast * 0.5));
    this.smoothGiColor.lerp(_targetGi, blendRate);

    const weatherDensityMult =
      1.0 + rainAmt * 0.95 + stormAmt * 1.15 + snowAmt * 2.45;
    this.smoothFogDensityMult = THREE.MathUtils.lerp(
      this.smoothFogDensityMult,
      biomeProfile.fogDensityMult * weatherDensityMult,
      blendRate
    );
    this.smoothHeightMist = THREE.MathUtils.lerp(
      this.smoothHeightMist,
      Math.min(0.85, baseHeightFog + biomeProfile.heightMistBonus * (1 - nightFactor * 0.45)),
      blendRate
    );

    // 3. Sun & Moon Orbital Arc
    const sunAngle = (t - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle) * 0.84;
    const sunX = Math.cos(sunAngle);
    const sunZ = 0.56;
    _sunDir.set(sunX, sunY, sunZ).normalize();
    _moonDir.copy(_sunDir).negate();

    const activeDir = sunY >= -0.05 ? _sunDir : _moonDir;
    const keyElev = Math.max(0.22, activeDir.y);

    // Snap shadow target smoothly to eliminate voxel shadow shimmer while walking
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

    // 4. Global Illumination Bounce Fill Light (lifts opposite shadow faces with warm biome-tinted bounce!)
    this.bounceLight.target.position.set(snapX, playerPos.y, snapZ);
    this.bounceLight.position.set(
      snapX - activeDir.x * 90,
      playerPos.y + 42,
      snapZ - activeDir.z * 90
    );
    this.bounceLight.color.copy(this.smoothGiColor).lerp(_hemiSky, 0.32 + overcast * 0.35);
    this.bounceLight.intensity = bounceIntensity;

    // 5. Hemisphere Sky / Ground Fill + Dynamic Scene PBR Environment Reflection Intensity
    this.hemiLight.color.copy(_hemiSky);
    this.hemiLight.groundColor.copy(this.smoothGiColor);
    this.hemiLight.intensity = hemiIntensity;
    scene.environmentIntensity = envIntensity;

    // 6. Horizon & Depth Fog (smoothly adapts to biome + time of day + rolling weather visibility)
    const effectiveFogNear = fogNear / Math.sqrt(Math.max(1, biomeProfile.fogDensityMult));
    const effectiveFogFar = Math.min(
      1235,
      fogFar / Math.pow(Math.max(1, biomeProfile.fogDensityMult), 0.35)
    );
    this.fog.color.copy(this.smoothFogColor);
    this.fog.near = effectiveFogNear;
    this.fog.far = effectiveFogFar;
    (scene.background as THREE.Color).copy(this.smoothFogColor);

    // Sync shared GPU shader uniforms (exact skybox-matched directional horizon fade, height mist & GI lift)
    this.atmosUniforms.uAtmosFogColor.value.copy(this.smoothFogColor);
    this.atmosUniforms.uAtmosZenithColor.value.copy(_zenith);
    this.atmosUniforms.uAtmosSunDir.value.copy(_sunDir);
    this.atmosUniforms.uAtmosSunColor.value.copy(_sunColor);
    this.atmosUniforms.uAtmosFogDensity.value = 0.00118 * this.smoothFogDensityMult;
    this.atmosUniforms.uAtmosFogNear.value = effectiveFogNear;
    this.atmosUniforms.uAtmosFogFar.value = effectiveFogFar;
    this.atmosUniforms.uAtmosOvercast.value = overcast;
    this.atmosUniforms.uAtmosHeightFogY.value = Math.max(22, (ctx?.playerY ?? 26) - 2.0);
    this.atmosUniforms.uAtmosHeightFogDensity.value = ctx?.isInCave ? 0.0 : this.smoothHeightMist;
    this.atmosUniforms.uAtmosSunScatter.value = sunScatter * (1 - nightFactor * 0.85);
    this.atmosUniforms.uAtmosGiColor.value.copy(this.smoothGiColor);
    this.atmosUniforms.uAtmosGiStrength.value = 0.14 * (1 - nightFactor * 0.65) * (1 - stormAmt * 0.45);
    this.atmosUniforms.uAtmosLightningFlash.value = lightningFlash;
    if (w) {
      this.atmosUniforms.uAtmosLightningDir.value.copy(w.lightningDir);
    }

    // 7. Update Sky Dome + Cirrus / Overcast Storm Deck (centered on camera so viewDir == skyDome dir at all altitudes!)
    const skyAnchor = ctx?.cameraPos ?? playerPos;
    this.skyGroup.position.copy(skyAnchor);
    this.skyMaterial.uniforms.uZenith.value.copy(_zenith);
    this.skyMaterial.uniforms.uHorizon.value.copy(this.smoothFogColor);
    this.skyMaterial.uniforms.uSunDir.value.copy(_sunDir);
    this.skyMaterial.uniforms.uMoonDir.value.copy(_moonDir);
    this.skyMaterial.uniforms.uSunColor.value.copy(_sunColor);
    this.skyMaterial.uniforms.uCloudTint.value.copy(_cloudTint);
    this.skyMaterial.uniforms.uNight.value = nightFactor;
    this.skyMaterial.uniforms.uTime.value = this.elapsed;
    this.skyMaterial.uniforms.uOvercast.value = overcast;
    this.skyMaterial.uniforms.uStormDarkness.value = stormAmt;
    this.skyMaterial.uniforms.uLightningFlash.value = lightningFlash;
    if (w) {
      this.skyMaterial.uniforms.uLightningDir.value.copy(w.lightningDir);
    }

    // Stars twinkle gently at night (veiled behind storm/snow clouds!)
    this.starMaterial.opacity =
      Math.max(0, Math.min(0.95, (nightFactor - 0.18) * 1.3)) * (1.0 - overcast * 0.92);

    // 8. Update Realistic 3D Volumetric-Style Cumulus Cloud Clusters (swell & race with storm wind!)
    const windSpeed = w ? w.windSpeed : 2.8;
    const windDirX = w ? w.windDirX : 0.96;
    const windDirZ = w ? w.windDirZ : 0.22;
    this.cloudDriftX += dt * windDirX * (0.85 + windSpeed * 0.72);
    this.cloudDriftZ += dt * windDirZ * (0.85 + windSpeed * 0.72);

    this.cloudMaterial.uniforms.uLightDir.value.copy(activeDir);
    this.cloudMaterial.uniforms.uSunDir.value.copy(_sunDir);
    this.cloudMaterial.uniforms.uSunColor.value.copy(_sunColor);
    this.cloudMaterial.uniforms.uCloudLight.value.copy(_cloudTint);
    this.cloudMaterial.uniforms.uCloudShadow.value.copy(_cloudShadow);
    this.cloudMaterial.uniforms.uHorizon.value.copy(this.smoothFogColor);
    this.cloudMaterial.uniforms.uZenith.value.copy(_zenith);
    this.cloudMaterial.uniforms.uPlayerPos.value.copy(playerPos);
    this.cloudMaterial.uniforms.uLightningFlash.value = lightningFlash;
    this.cloudMaterial.uniforms.uOvercast.value = overcast;

    // Storm clouds swell wider & thicker and lower slightly overhead
    const cloudSpanScale = 1.0 + overcast * 0.58 + stormAmt * 0.22;
    const cloudHeightScale = 1.0 + overcast * 0.42 + stormAmt * 0.35;
    const cloudDropY = overcast * 8.0 + stormAmt * 5.0;

    const wrap = 1480;
    const halfWrap = wrap * 0.5;
    for (let i = 0; i < this.cloudLobes.length; i++) {
      const cb = this.cloudLobes[i];
      let wx = cb.x + this.cloudDriftX * cb.layerSpeed;
      let wz = cb.z + this.cloudDriftZ * cb.layerSpeed;
      wx = playerPos.x + ((((wx - playerPos.x + halfWrap) % wrap) + wrap) % wrap) - halfWrap;
      wz = playerPos.z + ((((wz - playerPos.z + halfWrap) % wrap) + wrap) % wrap) - halfWrap;

      _dummy.position.set(wx, cb.y - cloudDropY, wz);
      _dummy.rotation.set(0, cb.rotY, 0);
      _dummy.scale.set(
        cb.sx * cloudSpanScale,
        cb.sy * cloudHeightScale,
        cb.sz * cloudSpanScale
      );
      _dummy.updateMatrix();
      this.cloudMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;

    // 9. Update Volumetric Forest God Rays (fade naturally when storm clouds hide the sun!)
    const forestFactor = ctx?.forestFactor ?? 0;
    const inCave = ctx?.isInCave ?? false;
    const sunAngleBoost =
      THREE.MathUtils.smoothstep(sunY, 0.04, 0.24) *
      (1.0 - THREE.MathUtils.smoothstep(sunY, 0.62, 0.85) * 0.38);
    const lowSunBonus =
      THREE.MathUtils.smoothstep(sunY, 0.04, 0.16) *
      (1.0 - THREE.MathUtils.smoothstep(sunY, 0.28, 0.52));
    const targetRayStrength = inCave
      ? 0
      : (forestFactor * 0.24 + lowSunBonus * 0.055) *
        sunAngleBoost *
        (1 - nightFactor) *
        Math.max(0, 1 - overcast * 1.15);
    this.smoothGodRayStrength = THREE.MathUtils.lerp(
      this.smoothGodRayStrength,
      targetRayStrength,
      Math.min(1, dt * 2.2)
    );

    this.godRayMaterial.uniforms.uIntensity.value = this.smoothGodRayStrength;
    this.godRayMaterial.uniforms.uSunDir.value.copy(_sunDir);
    this.godRayMaterial.uniforms.uRayColor.value.copy(_sunColor).lerp(_cloudTint, 0.22);
    this.godRayMaterial.uniforms.uTime.value = this.elapsed;

    const showRays = this.smoothGodRayStrength > 0.004;
    this.godRayMesh.visible = showRays;
    if (showRays) {
      _shaftQuat.setFromUnitVectors(_upVec, _sunDir);
      const rayWrap = 96;
      const rayHalf = rayWrap * 0.5;
      const baseY = playerPos.y + 11.5;

      for (let i = 0; i < this.godRayAnchors.length; i++) {
        const a = this.godRayAnchors[i];
        const wx =
          playerPos.x + ((((a.x - playerPos.x + rayHalf) % rayWrap) + rayWrap) % rayWrap) - rayHalf;
        const wz =
          playerPos.z + ((((a.z - playerPos.z + rayHalf) % rayWrap) + rayWrap) % rayWrap) - rayHalf;

        _dummy.position.set(wx, baseY, wz);
        _dummy.quaternion.copy(_shaftQuat);
        _dummy.scale.set(a.width, a.length, a.width);
        _dummy.updateMatrix();
        this.godRayMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.godRayMesh.instanceMatrix.needsUpdate = true;
    }

    return { nightFactor, sunElevation: sunY };
  }

  public dispose(): void {
    this.skyMaterial.dispose();
    this.starMaterial.dispose();
    this.cloudMesh.geometry.dispose();
    this.cloudMaterial.dispose();
    this.godRayMesh.geometry.dispose();
    this.godRayMaterial.dispose();
  }
}
