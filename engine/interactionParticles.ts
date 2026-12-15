import * as THREE from 'three';
import { BiomeId, FootstepSurface, VoxelId } from '../types';
import { WeatherAtmosphereState } from './weatherSystem';

export interface ParticleUpdateContext {
  biome: BiomeId;
  weather: WeatherAtmosphereState;
  nightFactor: number;
  isInCave: boolean;
  playerPos: THREE.Vector3;
  playerSpeed: number;
  playerFacingYaw: number;
  isGrounded: boolean;
  isSwimming: boolean;
  isSprinting: boolean;
  getVoxelAtWorld: (wx: number, wy: number, wz: number) => VoxelId | null;
  sampleSurfaceY: (wx: number, wz: number) => number;
}

interface DustParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  r: number;
  g: number;
  b: number;
}

interface SplashParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  maxAge: number;
  scale: number;
  stretchY: number;
  r: number;
  g: number;
  b: number;
}

interface RippleParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  startRadius: number;
  endRadius: number;
  r: number;
  g: number;
  b: number;
}

interface LeafParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  flutterPhase: number;
  flutterFreq: number;
  flutterAmp: number;
  fallSpeed: number;
  r: number;
  g: number;
  b: number;
}

const MAX_DUST = 220;
const MAX_SPLASH = 240;
const MAX_RIPPLES = 52;
const MAX_LEAVES = 220;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

// Biome-curated RGB palettes (sRGB hex converted lazily via _color)
const DUST_PALETTES: Record<string, readonly number[]> = {
  sand: [0xe6c98e, 0xd8b272, 0xc9a060],
  snow: [0xf2f8ff, 0xd6e8fb, 0xc3ddf6],
  grass_lush: [0x9e8f70, 0x877b5e, 0x6ea04c],
  grass_savanna: [0xc4ad78, 0xb2945e, 0xc9b45c],
  grass_forest: [0x6e5d48, 0x5c4d3b, 0x567a44],
  grass_autumn: [0x9a6d48, 0x7e5a3e, 0xc97b38],
  grass_jungle: [0x614e3a, 0x4f6d40, 0x786248],
  grass_blossom: [0x9d8f78, 0x8e836e, 0xe8a8c2],
  grass_tundra: [0x9aa8b4, 0xb5c6d4, 0x7a857e],
  stone: [0x9ca3ad, 0x828994, 0xb4bac4],
  cave: [0x758090, 0x606a78, 0x8d97a6],
  gravel: [0xb0a795, 0x99907f, 0xc4bca9],
  wood: [0xb89a72, 0x9d815d, 0xc9ae88],
  mud: [0x594635, 0x483829, 0x6b5642],
};

const WATER_PALETTES: Record<string, readonly number[]> = {
  ocean: [0x68bcf0, 0xa8dcf8, 0xeef9ff],
  tropical: [0x56d8cb, 0x9cf0e8, 0xe6fffd],
  arctic: [0x96d2f0, 0xcceafa, 0xf2fbff],
  river: [0x6ec4e8, 0xb2e2f7, 0xedf8ff],
  storm: [0x7898b0, 0xa8c2d6, 0xdcebf5],
  cave: [0x68afc2, 0xa2d6e4, 0xdcf4fa],
  puddle: [0x8ea9bd, 0xbad0e0, 0xe4f0f8],
};

const LEAF_PALETTES: Record<string, readonly number[]> = {
  oak: [0x4c913d, 0x66ab4b, 0x3b7830, 0x7dbb58],
  pine: [0x2d5e3f, 0x3a734c, 0x244d33],
  autumn: [0xe06a28, 0xc93b24, 0xeda932, 0xd9842c],
  birch: [0x8ec94c, 0xb5dc5e, 0x74b33e],
  sakura: [0xffb4d2, 0xffdbe9, 0xf48eb8, 0xffc8df],
  acacia: [0x8b9e42, 0xb3a84a, 0x768a38],
  willow: [0x6da862, 0x88bf74, 0x5a9152],
  jungle: [0x2d9c4b, 0x49c25c, 0x227d3b],
  palm: [0x48a846, 0x6bbf52, 0x3a8c38],
  wheat: [0xe6c85c, 0xd4b046, 0xf0d878],
  flower: [0xf7c948, 0xf2786d, 0x7ec2f7, 0xc29af2],
};

export function isFoliageVoxel(vox: VoxelId | null): boolean {
  if (vox === null || vox === VoxelId.AIR) return false;
  switch (vox) {
    case VoxelId.LEAVES_OAK:
    case VoxelId.LEAVES_PINE:
    case VoxelId.LEAVES_AUTUMN:
    case VoxelId.LEAVES_BIRCH:
    case VoxelId.LEAVES_SAKURA:
    case VoxelId.LEAVES_ACACIA:
    case VoxelId.LEAVES_WILLOW:
    case VoxelId.LEAVES_PALM:
    case VoxelId.LEAVES_JUNGLE:
    case VoxelId.TALL_GRASS:
    case VoxelId.FERN:
    case VoxelId.SHRUB:
    case VoxelId.BERRY_BUSH:
    case VoxelId.REED:
    case VoxelId.BAMBOO:
    case VoxelId.WHEAT_CROP:
    case VoxelId.FLOWER_GOLD:
    case VoxelId.FLOWER_CORAL:
    case VoxelId.FLOWER_SKY:
    case VoxelId.FLOWER_LAVENDER:
      return true;
    default:
      return false;
  }
}

function paletteForLeafVoxel(vox: VoxelId, biome: BiomeId): { key: string; isNeedle: boolean; isPetal: boolean; isBroad: boolean } {
  switch (vox) {
    case VoxelId.LEAVES_PINE:
      return { key: 'pine', isNeedle: true, isPetal: false, isBroad: false };
    case VoxelId.LEAVES_AUTUMN:
      return { key: 'autumn', isNeedle: false, isPetal: false, isBroad: false };
    case VoxelId.LEAVES_BIRCH:
      return { key: 'birch', isNeedle: false, isPetal: false, isBroad: false };
    case VoxelId.LEAVES_SAKURA:
      return { key: 'sakura', isNeedle: false, isPetal: true, isBroad: false };
    case VoxelId.LEAVES_ACACIA:
      return { key: 'acacia', isNeedle: false, isPetal: false, isBroad: false };
    case VoxelId.LEAVES_WILLOW:
      return { key: 'willow', isNeedle: false, isPetal: false, isBroad: false };
    case VoxelId.LEAVES_JUNGLE:
    case VoxelId.BAMBOO:
      return { key: 'jungle', isNeedle: false, isPetal: false, isBroad: true };
    case VoxelId.LEAVES_PALM:
      return { key: 'palm', isNeedle: false, isPetal: false, isBroad: true };
    case VoxelId.WHEAT_CROP:
      return { key: 'wheat', isNeedle: true, isPetal: false, isBroad: false };
    case VoxelId.FLOWER_GOLD:
    case VoxelId.FLOWER_CORAL:
    case VoxelId.FLOWER_SKY:
    case VoxelId.FLOWER_LAVENDER:
      return { key: 'flower', isNeedle: false, isPetal: true, isBroad: false };
    default:
      return paletteForBiomeLeaves(biome);
  }
}

function paletteForBiomeLeaves(biome: BiomeId): { key: string; isNeedle: boolean; isPetal: boolean; isBroad: boolean } {
  switch (biome) {
    case BiomeId.PINE_TAIGA:
    case BiomeId.FROZEN_TUNDRA:
      return { key: 'pine', isNeedle: true, isPetal: false, isBroad: false };
    case BiomeId.AUTUMN_WOODS:
      return { key: 'autumn', isNeedle: false, isPetal: false, isBroad: false };
    case BiomeId.BLOSSOM_GROVE:
      return { key: 'sakura', isNeedle: false, isPetal: true, isBroad: false };
    case BiomeId.SUNBAKED_SAVANNA:
      return { key: 'acacia', isNeedle: false, isPetal: false, isBroad: false };
    case BiomeId.TROPICAL_JUNGLE:
      return { key: 'jungle', isNeedle: false, isPetal: false, isBroad: true };
    case BiomeId.RIVER_VALLEY:
      return { key: 'willow', isNeedle: false, isPetal: false, isBroad: false };
    case BiomeId.COASTAL_SHORE:
    case BiomeId.GOLDEN_DESERT:
      return { key: 'palm', isNeedle: false, isPetal: false, isBroad: true };
    default:
      return { key: 'oak', isNeedle: false, isPetal: false, isBroad: false };
  }
}

function ambientLeafDensityForBiome(biome: BiomeId): number {
  switch (biome) {
    case BiomeId.AUTUMN_WOODS:
      return 1.35;
    case BiomeId.BLOSSOM_GROVE:
      return 1.25;
    case BiomeId.DENSE_FOREST:
      return 1.05;
    case BiomeId.TROPICAL_JUNGLE:
      return 1.0;
    case BiomeId.PINE_TAIGA:
      return 0.78;
    case BiomeId.RIVER_VALLEY:
      return 0.52;
    case BiomeId.GRASSY_PLAINS:
      return 0.22;
    case BiomeId.SUNBAKED_SAVANNA:
      return 0.28;
    case BiomeId.COASTAL_SHORE:
      return 0.16;
    default:
      return 0;
  }
}

function pickDustPalette(
  surface: FootstepSurface,
  biome: BiomeId,
  wetness: number,
  snowstormAmount: number,
  isInCave: boolean
): readonly number[] {
  if (isInCave && surface !== 'water') {
    return surface === 'wood' ? DUST_PALETTES.wood : DUST_PALETTES.cave;
  }
  if (snowstormAmount > 0.45 && surface !== 'wood') {
    return DUST_PALETTES.snow;
  }
  if (surface === 'snow') return DUST_PALETTES.snow;
  if (surface === 'sand') {
    return wetness > 0.55 ? DUST_PALETTES.mud : DUST_PALETTES.sand;
  }
  if (surface === 'stone') return DUST_PALETTES.stone;
  if (surface === 'wood') return DUST_PALETTES.wood;
  if (surface === 'gravel') {
    return wetness > 0.5 ? DUST_PALETTES.mud : DUST_PALETTES.gravel;
  }
  // Grass / dirt / moss varies strongly by biome and wetness
  if (wetness > 0.52) return DUST_PALETTES.mud;
  switch (biome) {
    case BiomeId.SUNBAKED_SAVANNA:
      return DUST_PALETTES.grass_savanna;
    case BiomeId.AUTUMN_WOODS:
      return DUST_PALETTES.grass_autumn;
    case BiomeId.DENSE_FOREST:
    case BiomeId.PINE_TAIGA:
      return DUST_PALETTES.grass_forest;
    case BiomeId.TROPICAL_JUNGLE:
      return DUST_PALETTES.grass_jungle;
    case BiomeId.BLOSSOM_GROVE:
      return DUST_PALETTES.grass_blossom;
    case BiomeId.FROZEN_TUNDRA:
    case BiomeId.ALPINE_PEAKS:
      return DUST_PALETTES.grass_tundra;
    default:
      return DUST_PALETTES.grass_lush;
  }
}

function pickWaterPalette(
  biome: BiomeId,
  weather: WeatherAtmosphereState,
  isInCave: boolean,
  isPuddle: boolean
): readonly number[] {
  if (isInCave) return WATER_PALETTES.cave;
  if (isPuddle) return WATER_PALETTES.puddle;
  if (weather.stormAmount > 0.35 || weather.overcast > 0.72) return WATER_PALETTES.storm;
  switch (biome) {
    case BiomeId.TROPICAL_JUNGLE:
      return WATER_PALETTES.tropical;
    case BiomeId.FROZEN_TUNDRA:
    case BiomeId.ALPINE_PEAKS:
      return WATER_PALETTES.arctic;
    case BiomeId.RIVER_VALLEY:
      return WATER_PALETTES.river;
    default:
      return WATER_PALETTES.ocean;
  }
}

/**
 * GPU-instanced, zero-allocation particle system for:
 * - Biome- and weather-reactive footstep dust, snow puffs, sand plumes, mud clumps & landing bursts
 * - Water splash droplets, plunge crowns, puddle kicks, boat wakes & expanding surface ripples
 * - Interactive foliage brush rustles & wind-swept biome leaves/petals/pine needles
 */
export class InteractionParticleSystem {
  public readonly group = new THREE.Group();

  // 1. Footstep dust / snow / sand / mud puffs (1 InstancedMesh draw call)
  private readonly dustPool: DustParticle[] = [];
  private dustCursor = 0;
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly dustMat: THREE.MeshLambertMaterial;

  // 2. Water splash droplets & foam beads (1 InstancedMesh draw call)
  private readonly splashPool: SplashParticle[] = [];
  private splashCursor = 0;
  private readonly splashMesh: THREE.InstancedMesh;
  private readonly splashMat: THREE.MeshLambertMaterial;

  // 3. Expanding water surface rings (1 InstancedMesh draw call)
  private readonly ripplePool: RippleParticle[] = [];
  private rippleCursor = 0;
  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly rippleMat: THREE.MeshBasicMaterial;

  // 4. Fluttering biome leaves, sakura petals & pine needles (1 InstancedMesh draw call)
  private readonly leafPool: LeafParticle[] = [];
  private leafCursor = 0;
  private readonly leafMesh: THREE.InstancedMesh;
  private readonly leafMat: THREE.MeshLambertMaterial;

  // Step alternation & timers
  private stepSide = 1;
  private foliageProbeTimer = 0;
  private ambientLeafTimer = 0;
  private boatWakeTimer = 0;
  private wheelDustTimer = 0;
  private elapsed = 0;

  // Active particle counters for diagnostics & lightweight culling
  public activeDustCount = 0;
  public activeSplashCount = 0;
  public activeRippleCount = 0;
  public activeLeafCount = 0;

  constructor(scene: THREE.Scene) {
    // 1. Dust / snow / sand puffs — soft voxel cubes with per-instance color
    const dustGeom = new THREE.BoxGeometry(1, 1, 1);
    this.dustMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.dustMesh = new THREE.InstancedMesh(dustGeom, this.dustMat, MAX_DUST);
    this.dustMesh.frustumCulled = false;
    this.dustMesh.count = 0;
    this.dustMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DUST * 3), 3);
    this.group.add(this.dustMesh);

    for (let i = 0; i < MAX_DUST; i++) {
      this.dustPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 3.5,
        drag: 2.2,
        age: 0,
        maxAge: 0.6,
        startScale: 0.14,
        endScale: 0.3,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinX: 0,
        spinY: 0,
        r: 1,
        g: 1,
        b: 1,
      });
    }

    // 2. Water splash droplets — crisp faceted voxel droplets
    const splashGeom = new THREE.BoxGeometry(1, 1, 1);
    this.splashMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeom, this.splashMat, MAX_SPLASH);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.count = 0;
    this.splashMesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_SPLASH * 3),
      3
    );
    this.group.add(this.splashMesh);

    for (let i = 0; i < MAX_SPLASH; i++) {
      this.splashPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 13.5,
        age: 0,
        maxAge: 0.55,
        scale: 0.12,
        stretchY: 1.4,
        r: 0.7,
        g: 0.9,
        b: 1,
      });
    }

    // 3. Expanding surface ripple rings (flat horizontal rings on water/puddles)
    const rippleGeom = new THREE.RingGeometry(0.76, 1.0, 14);
    rippleGeom.rotateX(-Math.PI / 2);
    this.rippleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rippleMesh = new THREE.InstancedMesh(rippleGeom, this.rippleMat, MAX_RIPPLES);
    this.rippleMesh.frustumCulled = false;
    this.rippleMesh.count = 0;
    this.rippleMesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_RIPPLES * 3),
      3
    );
    this.group.add(this.rippleMesh);

    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripplePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        age: 0,
        maxAge: 0.65,
        startRadius: 0.25,
        endRadius: 1.4,
        r: 0.85,
        g: 0.95,
        b: 1,
      });
    }

    // 4. Fluttering leaves / petals / pine needles (slim voxel leaf cards)
    const leafGeom = new THREE.BoxGeometry(0.24, 0.045, 0.17);
    this.leafMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: true,
    });
    this.leafMesh = new THREE.InstancedMesh(leafGeom, this.leafMat, MAX_LEAVES);
    this.leafMesh.frustumCulled = false;
    this.leafMesh.count = 0;
    this.leafMesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_LEAVES * 3),
      3
    );
    this.group.add(this.leafMesh);

    for (let i = 0; i < MAX_LEAVES; i++) {
      this.leafPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 2.6,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinX: 0,
        spinY: 0,
        spinZ: 0,
        flutterPhase: 0,
        flutterFreq: 4,
        flutterAmp: 0.6,
        fallSpeed: 0.85,
        r: 0.4,
        g: 0.8,
        b: 0.3,
      });
    }

    scene.add(this.group);
  }

  private allocDust(): DustParticle {
    const p = this.dustPool[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % MAX_DUST;
    return p;
  }

  private allocSplash(): SplashParticle {
    const p = this.splashPool[this.splashCursor];
    this.splashCursor = (this.splashCursor + 1) % MAX_SPLASH;
    return p;
  }

  private allocRipple(): RippleParticle {
    const p = this.ripplePool[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    return p;
  }

  private allocLeaf(): LeafParticle {
    const p = this.leafPool[this.leafCursor];
    this.leafCursor = (this.leafCursor + 1) % MAX_LEAVES;
    return p;
  }

  /**
   * Emits footstep dust, snow powder, sand plumes, mud flecks, or puddle/water splashes
   * tailored dynamically to the active surface, biome, and weather state.
   */
  public emitFootstep(
    pos: THREE.Vector3,
    facingYaw: number,
    surface: FootstepSurface,
    biome: BiomeId,
    weather: WeatherAtmosphereState,
    isSprinting: boolean,
    isInCave: boolean
  ): void {
    this.stepSide = -this.stepSide;
    const rightX = Math.cos(facingYaw);
    const rightZ = -Math.sin(facingYaw);
    const fwdX = Math.sin(facingYaw);
    const fwdZ = Math.cos(facingYaw);

    const footX = pos.x + rightX * this.stepSide * 0.20 - fwdX * 0.14;
    const footY = pos.y + 0.08;
    const footZ = pos.z + rightZ * this.stepSide * 0.20 - fwdZ * 0.14;

    // 1. Water wading / swimming step -> crisp splash arcs & ripple ring
    if (surface === 'water') {
      this.emitWaterSplash(
        footX,
        pos.y + 0.14,
        footZ,
        isSprinting ? 0.56 : 0.34,
        biome,
        weather,
        isInCave,
        false
      );
      return;
    }

    const wetness = isInCave ? 0 : weather.wetness;
    const rainAmt = isInCave ? 0 : weather.rainAmount;
    const snowAmt = isInCave ? 0 : weather.snowstormAmount;

    // 2. Wet ground / active rain -> kick up crisp puddle micro-splashes + ripple!
    if ((wetness > 0.48 || rainAmt > 0.22) && surface !== 'snow') {
      const puddleIntensity =
        Math.min(0.42, (wetness * 0.22 + rainAmt * 0.28) * (isSprinting ? 1.35 : 0.9));
      this.emitWaterSplash(
        footX,
        pos.y + 0.05,
        footZ,
        puddleIntensity,
        biome,
        weather,
        isInCave,
        true
      );
    }

    // 3. Footstep dust / snow / sand / mud puffs
    const palette = pickDustPalette(surface, biome, wetness, snowAmt, isInCave);
    const isSnowy = surface === 'snow' || snowAmt > 0.45;
    const isSandy = surface === 'sand' && wetness <= 0.55;
    const isMuddy = wetness > 0.52 && !isSnowy && surface !== 'stone' && surface !== 'wood';

    // Dry dust is richer in sand/snow/gravel, calmer on indoor wood, suppressed (turns to heavier mud) in rain
    let baseCount = isSprinting ? 6 : 3;
    if (isSandy || isSnowy) baseCount += isSprinting ? 3 : 2;
    else if (surface === 'wood') baseCount = isSprinting ? 2 : 1;
    else if (wetness > 0.45 && !isMuddy) baseCount = Math.max(1, Math.floor(baseCount * 0.55));

    const windPushX = isInCave ? 0 : weather.windDirX * weather.windSpeed * 0.08;
    const windPushZ = isInCave ? 0 : weather.windDirZ * weather.windSpeed * 0.08;

    for (let i = 0; i < baseCount; i++) {
      const p = this.allocDust();
      const ang = Math.random() * Math.PI * 2;
      const spread = (isSprinting ? 1.15 : 0.65) * (0.45 + Math.random() * 0.7);
      const hex = palette[Math.floor(Math.random() * palette.length)];
      _color.setHex(hex);
      // Dampen brightness slightly in wet weather
      const wetDark = isMuddy ? 0.78 : 1 - wetness * 0.16;
      const jitter = 0.9 + Math.random() * 0.2;

      p.active = true;
      p.x = footX + (Math.random() - 0.5) * 0.22;
      p.y = footY + Math.random() * 0.10;
      p.z = footZ + (Math.random() - 0.5) * 0.22;

      // Kick slightly backward behind the heel + radial puff + wind drift
      const kickBack = isSprinting ? 1.15 : 0.45;
      p.vx = Math.cos(ang) * spread - fwdX * kickBack + windPushX;
      p.vz = Math.sin(ang) * spread - fwdZ * kickBack + windPushZ;

      if (isMuddy) {
        p.vy = (1.6 + Math.random() * 1.4) * (isSprinting ? 1.25 : 0.9);
        p.gravity = 9.5;
        p.drag = 1.4;
        p.maxAge = 0.34 + Math.random() * 0.18;
        p.startScale = 0.09 + Math.random() * 0.06;
        p.endScale = 0.04;
      } else if (isSnowy) {
        p.vy = (0.95 + Math.random() * 1.0) * (isSprinting ? 1.2 : 0.85);
        p.gravity = 1.65;
        p.drag = 2.6;
        p.maxAge = 0.58 + Math.random() * 0.34;
        p.startScale = 0.11 + Math.random() * 0.07;
        p.endScale = 0.28 + Math.random() * 0.12;
      } else if (isSandy) {
        p.vy = (1.1 + Math.random() * 1.15) * (isSprinting ? 1.25 : 0.9);
        p.gravity = 3.2;
        p.drag = 2.0;
        p.maxAge = 0.52 + Math.random() * 0.28;
        p.startScale = 0.10 + Math.random() * 0.06;
        p.endScale = 0.26 + Math.random() * 0.10;
      } else {
        p.vy = (0.75 + Math.random() * 0.85) * (isSprinting ? 1.2 : 0.85);
        p.gravity = 1.85;
        p.drag = 2.8;
        p.maxAge = 0.46 + Math.random() * 0.26;
        p.startScale = 0.10 + Math.random() * 0.06;
        p.endScale = 0.27 + Math.random() * 0.11;
      }

      p.age = 0;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.rotZ = Math.random() * Math.PI;
      p.spinX = (Math.random() - 0.5) * 4.0;
      p.spinY = (Math.random() - 0.5) * 4.0;
      p.r = _color.r * wetDark * jitter;
      p.g = _color.g * wetDark * jitter;
      p.b = _color.b * wetDark * jitter;
    }
  }

  /**
   * Emits a radial landing impact cloud of dust, snow, sand, mud, or water splash.
   */
  public emitLanding(
    pos: THREE.Vector3,
    impactSpeed: number,
    surface: FootstepSurface,
    biome: BiomeId,
    weather: WeatherAtmosphereState,
    isInCave: boolean
  ): void {
    const strength = THREE.MathUtils.clamp((impactSpeed - 3.0) / 10.0, 0.25, 1.0);
    if (surface === 'water') {
      this.emitWaterSplash(pos.x, pos.y + 0.16, pos.z, Math.min(1, 0.45 + strength * 0.55), biome, weather, isInCave, false);
      return;
    }

    const wetness = isInCave ? 0 : weather.wetness;
    const snowAmt = isInCave ? 0 : weather.snowstormAmount;
    const palette = pickDustPalette(surface, biome, wetness, snowAmt, isInCave);
    const count = Math.round(7 + strength * 11);

    if (wetness > 0.45 || (!isInCave && weather.rainAmount > 0.25)) {
      this.emitWaterSplash(pos.x, pos.y + 0.06, pos.z, 0.28 + strength * 0.35, biome, weather, isInCave, true);
    }

    for (let i = 0; i < count; i++) {
      const p = this.allocDust();
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = (1.1 + Math.random() * 1.5) * (0.65 + strength * 0.75);
      const hex = palette[Math.floor(Math.random() * palette.length)];
      _color.setHex(hex);

      p.active = true;
      p.x = pos.x + Math.cos(ang) * 0.24;
      p.y = pos.y + 0.10;
      p.z = pos.z + Math.sin(ang) * 0.24;
      p.vx = Math.cos(ang) * spd;
      p.vy = 0.75 + Math.random() * (1.25 + strength * 1.1);
      p.vz = Math.sin(ang) * spd;
      p.gravity = wetness > 0.52 ? 7.5 : 2.1;
      p.drag = 2.6;
      p.age = 0;
      p.maxAge = 0.48 + Math.random() * 0.32;
      p.startScale = 0.12 + strength * 0.07;
      p.endScale = 0.34 + strength * 0.16;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.rotZ = Math.random() * Math.PI;
      p.spinX = (Math.random() - 0.5) * 4.5;
      p.spinY = (Math.random() - 0.5) * 4.5;
      p.r = _color.r;
      p.g = _color.g;
      p.b = _color.b;
    }
  }

  /**
   * Emits rock-chalk / gravel chips when gripping or mantling a cliff face.
   */
  public emitClimbDust(pos: THREE.Vector3, biome: BiomeId, isInCave: boolean): void {
    const palette =
      biome === BiomeId.ALPINE_PEAKS || biome === BiomeId.FROZEN_TUNDRA
        ? DUST_PALETTES.snow
        : isInCave
          ? DUST_PALETTES.cave
          : DUST_PALETTES.stone;
    for (let i = 0; i < 4; i++) {
      const p = this.allocDust();
      const ang = Math.random() * Math.PI * 2;
      _color.setHex(palette[Math.floor(Math.random() * palette.length)]);
      p.active = true;
      p.x = pos.x + Math.cos(ang) * 0.28;
      p.y = pos.y + 0.8 + Math.random() * 0.6;
      p.z = pos.z + Math.sin(ang) * 0.28;
      p.vx = Math.cos(ang) * (0.4 + Math.random() * 0.55);
      p.vy = 0.25 + Math.random() * 0.45;
      p.vz = Math.sin(ang) * (0.4 + Math.random() * 0.55);
      p.gravity = 5.2;
      p.drag = 1.6;
      p.age = 0;
      p.maxAge = 0.45 + Math.random() * 0.25;
      p.startScale = 0.08 + Math.random() * 0.05;
      p.endScale = 0.18;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.rotZ = Math.random() * Math.PI;
      p.spinX = (Math.random() - 0.5) * 5;
      p.spinY = (Math.random() - 0.5) * 5;
      p.r = _color.r;
      p.g = _color.g;
      p.b = _color.b;
    }
  }

  /**
   * Emits ballistic water droplets, seafoam spray, and expanding surface ripple rings.
   */
  public emitWaterSplash(
    x: number,
    y: number,
    z: number,
    intensity: number,
    biome: BiomeId,
    weather: WeatherAtmosphereState,
    isInCave: boolean,
    isPuddle = false
  ): void {
    const clamped = THREE.MathUtils.clamp(intensity, 0.12, 1.0);
    const palette = pickWaterPalette(biome, weather, isInCave, isPuddle);
    const stormBoost = isInCave ? 0 : weather.stormAmount * 0.35 + weather.rainAmount * 0.15;
    const count = Math.round((isPuddle ? 4 : 6) + clamped * (isPuddle ? 7 : 18));

    const windX = isInCave ? 0 : weather.windDirX * weather.windSpeed * 0.10;
    const windZ = isInCave ? 0 : weather.windDirZ * weather.windSpeed * 0.10;

    for (let i = 0; i < count; i++) {
      const p = this.allocSplash();
      const ang = Math.random() * Math.PI * 2;
      const radial = (0.75 + Math.random() * 1.9) * (0.45 + clamped * 0.95) * (isPuddle ? 0.72 : 1.0);
      const isFoam = Math.random() > 0.52;
      const hex = isFoam ? palette[palette.length - 1] : palette[Math.floor(Math.random() * palette.length)];
      _color.setHex(hex);

      p.active = true;
      p.x = x + Math.cos(ang) * (0.14 + clamped * 0.22);
      p.y = y + Math.random() * 0.12;
      p.z = z + Math.sin(ang) * (0.14 + clamped * 0.22);
      p.vx = Math.cos(ang) * radial + windX;
      p.vy =
        (isPuddle ? 1.55 : 2.35) * (0.5 + clamped * 0.85) * (0.65 + Math.random() * 0.75) * (1 + stormBoost * 0.3);
      p.vz = Math.sin(ang) * radial + windZ;
      p.gravity = isPuddle ? 12.5 : 13.8;
      p.age = 0;
      p.maxAge = (isPuddle ? 0.30 : 0.42) + Math.random() * (0.24 + clamped * 0.22);
      p.scale = (isPuddle ? 0.065 : 0.085) + Math.random() * (0.06 + clamped * 0.07);
      p.stretchY = isFoam ? 1.15 : 1.55 + Math.random() * 0.5;
      p.r = _color.r;
      p.g = _color.g;
      p.b = _color.b;
    }

    // Expanding surface ripple ring(s)
    const ringCount = clamped > 0.65 && !isPuddle ? 2 : 1;
    _color.setHex(palette[palette.length - 1]);
    for (let r = 0; r < ringCount; r++) {
      const rp = this.allocRipple();
      rp.active = true;
      rp.x = x;
      rp.y = y + 0.03;
      rp.z = z;
      rp.age = r * -0.10;
      rp.maxAge = (isPuddle ? 0.42 : 0.68) + clamped * 0.40;
      rp.startRadius = isPuddle ? 0.14 : 0.24 + r * 0.12;
      rp.endRadius = (isPuddle ? 0.68 : 1.25) + clamped * (isPuddle ? 0.45 : 1.45);
      rp.r = _color.r;
      rp.g = _color.g;
      rp.b = _color.b;
    }
  }

  /**
   * Emits fluttering leaves, sakura petals, or pine needles from a brushed bush/canopy
   * or wind-shaken treetop, modulated dynamically by biome & weather.
   */
  public emitLeafRustle(
    x: number,
    y: number,
    z: number,
    count: number,
    biome: BiomeId,
    weather: WeatherAtmosphereState,
    sourceVoxel?: VoxelId | null
  ): void {
    const spec =
      sourceVoxel && isFoliageVoxel(sourceVoxel)
        ? paletteForLeafVoxel(sourceVoxel, biome)
        : paletteForBiomeLeaves(biome);
    const palette = LEAF_PALETTES[spec.key] ?? LEAF_PALETTES.oak;

    const windSpeed = weather.windSpeed;
    const windX = weather.windDirX;
    const windZ = weather.windDirZ;
    const dampWeight = 1 + weather.rainAmount * 0.55 + weather.wetness * 0.25;
    const dampTint = 1 - weather.wetness * 0.14;

    for (let i = 0; i < count; i++) {
      const lf = this.allocLeaf();
      const ang = Math.random() * Math.PI * 2;
      const burstSpd = 0.55 + Math.random() * 1.15;
      const hex = palette[Math.floor(Math.random() * palette.length)];
      _color.setHex(hex);
      const jitter = 0.9 + Math.random() * 0.22;

      lf.active = true;
      lf.x = x + (Math.random() - 0.5) * 0.75;
      lf.y = y + (Math.random() - 0.35) * 0.65;
      lf.z = z + (Math.random() - 0.5) * 0.75;

      lf.vx = Math.cos(ang) * burstSpd + windX * windSpeed * (0.14 + Math.random() * 0.12);
      lf.vy = 0.45 + Math.random() * 0.85 + weather.stormAmount * 0.65;
      lf.vz = Math.sin(ang) * burstSpd + windZ * windSpeed * (0.14 + Math.random() * 0.12);

      lf.age = 0;
      lf.maxAge = (spec.isPetal ? 3.2 : 2.3) + Math.random() * 1.5;

      const s = 0.72 + Math.random() * 0.55;
      if (spec.isNeedle) {
        lf.scaleX = s * 0.45;
        lf.scaleY = s * 0.85;
        lf.scaleZ = s * 1.45;
        lf.fallSpeed = 1.18 * dampWeight;
        lf.flutterAmp = 0.35;
      } else if (spec.isPetal) {
        lf.scaleX = s * 0.82;
        lf.scaleY = s * 0.7;
        lf.scaleZ = s * 0.82;
        lf.fallSpeed = 0.55 * dampWeight;
        lf.flutterAmp = 1.05;
      } else if (spec.isBroad) {
        lf.scaleX = s * 1.28;
        lf.scaleY = s * 0.9;
        lf.scaleZ = s * 1.12;
        lf.fallSpeed = 0.82 * dampWeight;
        lf.flutterAmp = 0.82;
      } else {
        lf.scaleX = s;
        lf.scaleY = s;
        lf.scaleZ = s;
        lf.fallSpeed = 0.78 * dampWeight;
        lf.flutterAmp = 0.78;
      }

      lf.rotX = Math.random() * Math.PI * 2;
      lf.rotY = Math.random() * Math.PI * 2;
      lf.rotZ = Math.random() * Math.PI * 2;
      const spinMult = 1 + weather.stormAmount * 1.4;
      lf.spinX = (Math.random() - 0.5) * 4.8 * spinMult;
      lf.spinY = (Math.random() - 0.5) * 3.8 * spinMult;
      lf.spinZ = (Math.random() - 0.5) * 5.2 * spinMult;
      lf.flutterPhase = Math.random() * Math.PI * 2;
      lf.flutterFreq = 2.6 + Math.random() * 3.2;

      lf.r = _color.r * dampTint * jitter;
      lf.g = _color.g * dampTint * jitter;
      lf.b = _color.b * dampTint * jitter;
    }
  }

  /**
   * Emits trailing water spray & wake ripples behind an actively rowed/sailed boat.
   */
  public emitBoatWake(
    dt: number,
    boatPos: THREE.Vector3,
    yaw: number,
    speed: number,
    biome: BiomeId,
    weather: WeatherAtmosphereState
  ): void {
    if (speed < 0.8) return;
    this.boatWakeTimer += dt;
    const interval = THREE.MathUtils.clamp(0.22 - speed * 0.015, 0.08, 0.22);
    if (this.boatWakeTimer < interval) return;
    this.boatWakeTimer = 0;

    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const intensity = THREE.MathUtils.clamp(speed / 11, 0.16, 0.55);

    // Stern wake + alternating bow spray
    const side = Math.random() > 0.5 ? 1 : -1;
    this.emitWaterSplash(
      boatPos.x - fwdX * 1.15 + rightX * side * 0.55,
      boatPos.y - 0.15,
      boatPos.z - fwdZ * 1.15 + rightZ * side * 0.55,
      intensity,
      biome,
      weather,
      false,
      false
    );
  }

  /**
   * Emits rolling wheel dust/mud spray behind a moving caravan wagon.
   */
  public emitCaravanWheelDust(
    dt: number,
    wagonPos: THREE.Vector3,
    yaw: number,
    speed: number,
    biome: BiomeId,
    weather: WeatherAtmosphereState
  ): void {
    if (speed < 0.8) return;
    this.wheelDustTimer += dt;
    if (this.wheelDustTimer < 0.16) return;
    this.wheelDustTimer = 0;

    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const side = Math.random() > 0.5 ? 1 : -1;
    const wx = wagonPos.x - fwdX * 1.4 + rightX * side * 0.85;
    const wz = wagonPos.z - fwdZ * 1.4 + rightZ * side * 0.85;
    const wy = wagonPos.y - 0.9;

    const wheelPos = _dummy.position.set(wx, wy, wz);
    this.emitFootstep(wheelPos, yaw, 'gravel', biome, weather, speed > 4.5, false);
  }

  /**
   * Advances all particle pools, scans nearby foliage for interactive brush rustles,
   * and spawns wind-driven ambient biome leaves.
   */
  public update(dt: number, ctx: ParticleUpdateContext): void {
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;

    const { weather, biome, isInCave, playerPos, playerSpeed } = ctx;
    const windX = isInCave ? 0 : weather.windDirX * weather.windSpeed;
    const windZ = isInCave ? 0 : weather.windDirZ * weather.windSpeed;

    // 1. Interactive foliage brush detection when walking/sprinting/jumping through shrubs, tall grass, or low canopy
    if (!isInCave && playerSpeed > 0.8) {
      this.foliageProbeTimer += safeDt;
      const probeInterval = ctx.isSprinting ? 0.10 : 0.16;
      if (this.foliageProbeTimer >= probeInterval) {
        this.foliageProbeTimer = 0;
        const bx = Math.floor(playerPos.x);
        const by = Math.floor(playerPos.y);
        const bz = Math.floor(playerPos.z);

        let hitVoxel: VoxelId | null = null;
        let hitX = playerPos.x;
        let hitY = playerPos.y + 0.9;
        let hitZ = playerPos.z;

        // Probe immediate body & canopy clearance (fast 10-voxel cross check)
        const offsets: readonly [number, number, number][] = [
          [0, 0, 0],
          [0, 1, 0],
          [0, 2, 0],
          [0, 3, 0],
          [1, 1, 0],
          [-1, 1, 0],
          [0, 1, 1],
          [0, 1, -1],
          [1, 2, 0],
          [-1, 2, 0],
        ];
        for (let i = 0; i < offsets.length; i++) {
          const [ox, oy, oz] = offsets[i];
          const v = ctx.getVoxelAtWorld(bx + ox, by + oy, bz + oz);
          if (isFoliageVoxel(v)) {
            hitVoxel = v;
            hitX = bx + ox + 0.5;
            hitY = by + oy + 0.5;
            hitZ = bz + oz + 0.5;
            break;
          }
        }

        if (hitVoxel !== null) {
          const burst = ctx.isSprinting ? 4 : 2;
          this.emitLeafRustle(hitX, hitY, hitZ, burst, biome, weather, hitVoxel);
        }
      }
    }

    // 2. Ambient wind-driven canopy leaf rustles (scales dramatically with biome foliage & storm wind!)
    if (!isInCave) {
      const biomeDensity = ambientLeafDensityForBiome(biome);
      if (biomeDensity > 0) {
        const windFactor = 0.45 + Math.max(0, weather.windSpeed - 2.0) * 0.24 + weather.stormAmount * 1.4;
        const snowSuppress = Math.max(0.22, 1 - weather.snowstormAmount * 0.72);
        const rate = biomeDensity * windFactor * snowSuppress;
        this.ambientLeafTimer += safeDt * rate;

        if (this.ambientLeafTimer >= 0.38) {
          this.ambientLeafTimer = 0;
          // Sample a nearby canopy spot slightly upwind so leaves drift gracefully across the player's view
          const ang = Math.random() * Math.PI * 2;
          const dist = 4 + Math.random() * 14;
          const sx = playerPos.x + Math.cos(ang) * dist - weather.windDirX * (weather.windSpeed * 0.35);
          const sz = playerPos.z + Math.sin(ang) * dist - weather.windDirZ * (weather.windSpeed * 0.35);
          const groundY = ctx.sampleSurfaceY(sx, sz);

          // Try to find an actual nearby canopy voxel for exact species leaf match; fallback to biome canopy height
          let canopyVox: VoxelId | null = null;
          let spawnY = groundY + 4.5 + Math.random() * 5.0;
          const ibx = Math.floor(sx);
          const ibz = Math.floor(sz);
          for (let dy = 3; dy <= 10; dy++) {
            const v = ctx.getVoxelAtWorld(ibx, Math.floor(groundY) + dy, ibz);
            if (isFoliageVoxel(v)) {
              canopyVox = v;
              spawnY = Math.floor(groundY) + dy + 0.35;
              break;
            }
          }

          // Spawn either directly from a verified canopy voxel, or gently across wooded biomes in wind
          if (canopyVox !== null || biomeDensity >= 0.75 || weather.windSpeed > 6.5) {
            const gustCount = weather.stormAmount > 0.35 ? 3 : weather.windSpeed > 8 ? 2 : 1;
            this.emitLeafRustle(sx, spawnY, sz, gustCount, biome, weather, canopyVox);
          }
        }
      }
    }

    // Brightness modulation for night / heavy storms so translucent particles harmonize with lighting
    const nightDim = 1 - ctx.nightFactor * 0.42;
    const rippleDim = 1 - ctx.nightFactor * 0.52;

    // 3. Integrate & upload Dust / Snow / Sand / Mud InstancedMesh
    let dustAlive = 0;
    for (let i = 0; i < MAX_DUST; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      p.age += safeDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      const t = p.age / p.maxAge;
      const damp = Math.max(0, 1 - p.drag * safeDt);
      p.vx = p.vx * damp + windX * 0.04 * safeDt;
      p.vz = p.vz * damp + windZ * 0.04 * safeDt;
      p.vy -= p.gravity * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;
      p.rotX += p.spinX * safeDt;
      p.rotY += p.spinY * safeDt;

      // Expand softly then shrink cleanly to zero at end of life
      const fadeOut = t < 0.65 ? 1.0 : 1.0 - (t - 0.65) / 0.35;
      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, Math.sqrt(t)) * Math.max(0.02, fadeOut);

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      this.dustMesh.setMatrixAt(dustAlive, _dummy.matrix);
      _color.setRGB(p.r * nightDim, p.g * nightDim, p.b * nightDim);
      this.dustMesh.setColorAt(dustAlive, _color);
      dustAlive++;
    }
    this.dustMesh.count = dustAlive;
    this.activeDustCount = dustAlive;
    if (dustAlive > 0) {
      this.dustMesh.instanceMatrix.needsUpdate = true;
      if (this.dustMesh.instanceColor) this.dustMesh.instanceColor.needsUpdate = true;
    }

    // 4. Integrate & upload Water Splash Droplets InstancedMesh
    let splashAlive = 0;
    for (let i = 0; i < MAX_SPLASH; i++) {
      const p = this.splashPool[i];
      if (!p.active) continue;
      p.age += safeDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      const t = p.age / p.maxAge;
      p.vx += windX * 0.05 * safeDt;
      p.vz += windZ * 0.05 * safeDt;
      p.vy -= p.gravity * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      const s = p.scale * (1 - t * 0.72);
      const speedStretch = THREE.MathUtils.clamp(1 + Math.abs(p.vy) * 0.16, 1.0, p.stretchY + 0.6);

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(s, s * speedStretch, s);
      _dummy.updateMatrix();
      this.splashMesh.setMatrixAt(splashAlive, _dummy.matrix);
      _color.setRGB(p.r * nightDim, p.g * nightDim, p.b * nightDim);
      this.splashMesh.setColorAt(splashAlive, _color);
      splashAlive++;
    }
    this.splashMesh.count = splashAlive;
    this.activeSplashCount = splashAlive;
    if (splashAlive > 0) {
      this.splashMesh.instanceMatrix.needsUpdate = true;
      if (this.splashMesh.instanceColor) this.splashMesh.instanceColor.needsUpdate = true;
    }

    // 5. Integrate & upload Water Surface Ripple Rings InstancedMesh
    let rippleAlive = 0;
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const rp = this.ripplePool[i];
      if (!rp.active) continue;
      rp.age += safeDt;
      if (rp.age < 0) continue; // Delayed concentric ring
      if (rp.age >= rp.maxAge) {
        rp.active = false;
        continue;
      }

      const t = rp.age / rp.maxAge;
      const ease = 1 - (1 - t) * (1 - t);
      const rad = THREE.MathUtils.lerp(rp.startRadius, rp.endRadius, ease);
      const fade = (1 - t) * rippleDim;

      _dummy.position.set(rp.x, rp.y, rp.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(rad, 1, rad);
      _dummy.updateMatrix();
      this.rippleMesh.setMatrixAt(rippleAlive, _dummy.matrix);
      _color.setRGB(rp.r * fade, rp.g * fade, rp.b * fade);
      this.rippleMesh.setColorAt(rippleAlive, _color);
      rippleAlive++;
    }
    this.rippleMesh.count = rippleAlive;
    this.activeRippleCount = rippleAlive;
    if (rippleAlive > 0) {
      this.rippleMesh.instanceMatrix.needsUpdate = true;
      if (this.rippleMesh.instanceColor) this.rippleMesh.instanceColor.needsUpdate = true;
    }

    // 6. Integrate & upload Fluttering Leaves InstancedMesh
    let leafAlive = 0;
    const gustWave = Math.sin(this.elapsed * 1.4) * 0.35 + Math.cos(this.elapsed * 2.7) * 0.25;
    for (let i = 0; i < MAX_LEAVES; i++) {
      const lf = this.leafPool[i];
      if (!lf.active) continue;
      lf.age += safeDt;
      if (lf.age >= lf.maxAge) {
        lf.active = false;
        continue;
      }

      const t = lf.age / lf.maxAge;
      const flutter = Math.sin(lf.age * lf.flutterFreq + lf.flutterPhase);
      const flutterCos = Math.cos(lf.age * lf.flutterFreq * 0.8 + lf.flutterPhase);

      // Smooth aerodynamic air drag + live wind gusts + sinusoidal leaf gliding
      const targetVx = windX * (0.28 + 0.14 * gustWave) + flutter * lf.flutterAmp;
      const targetVz = windZ * (0.28 + 0.14 * gustWave) + flutterCos * lf.flutterAmp;
      const targetVy = -lf.fallSpeed + Math.abs(flutter) * 0.28;

      const blend = Math.min(1, safeDt * 2.4);
      lf.vx += (targetVx - lf.vx) * blend;
      lf.vy += (targetVy - lf.vy) * blend;
      lf.vz += (targetVz - lf.vz) * blend;

      lf.x += lf.vx * safeDt;
      lf.y += lf.vy * safeDt;
      lf.z += lf.vz * safeDt;

      lf.rotX += (lf.spinX + flutter * 1.8) * safeDt;
      lf.rotY += lf.spinY * safeDt;
      lf.rotZ += (lf.spinZ + flutterCos * 1.6) * safeDt;

      // Shrink smoothly during final 22% of lifespan so settled leaves vanish naturally
      const scaleFade = t < 0.78 ? 1.0 : 1.0 - (t - 0.78) / 0.22;

      _dummy.position.set(lf.x, lf.y, lf.z);
      _dummy.rotation.set(lf.rotX, lf.rotY, lf.rotZ);
      _dummy.scale.set(
        lf.scaleX * Math.max(0.04, scaleFade),
        lf.scaleY * Math.max(0.04, scaleFade),
        lf.scaleZ * Math.max(0.04, scaleFade)
      );
      _dummy.updateMatrix();
      this.leafMesh.setMatrixAt(leafAlive, _dummy.matrix);
      _color.setRGB(lf.r * nightDim, lf.g * nightDim, lf.b * nightDim);
      this.leafMesh.setColorAt(leafAlive, _color);
      leafAlive++;
    }
    this.leafMesh.count = leafAlive;
    this.activeLeafCount = leafAlive;
    if (leafAlive > 0) {
      this.leafMesh.instanceMatrix.needsUpdate = true;
      if (this.leafMesh.instanceColor) this.leafMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.dustMesh.geometry.dispose();
    this.dustMat.dispose();
    this.splashMesh.geometry.dispose();
    this.splashMat.dispose();
    this.rippleMesh.geometry.dispose();
    this.rippleMat.dispose();
    this.leafMesh.geometry.dispose();
    this.leafMat.dispose();
  }
}
