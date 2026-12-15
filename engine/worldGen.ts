import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  isVoxelLeaf,
  isVoxelPlant,
  isVoxelWood,
  SEA_LEVEL,
} from '../constants';
import {
  BiomeId,
  ChimneyAnchor,
  LandmarkDescriptor,
  LanternAnchor,
  RoadSegment,
  TerrainColumnSample,
  VoxelId,
  WaterfallMistAnchor,
  WindmillBlueprint,
} from '../types';
import { AlpineHydrologySystem } from './alpineHydrology';
import { KingdomRegistry } from './kingdoms';
import {
  closestPointOnRoad,
  LandmarkRegistry,
  RawTerrainQuery,
  sampleBridgeDeckAtDist,
} from './landmarks';
import { sampleMineForecourtBlend } from './mineGenerator';
import { hash2D, hash3D, SeededNoise, smoothstep } from './noise';
import { RegionRegistry } from './regions';
import { stampLandmarkIntoChunk } from './structureStamper';
import {
  pickGroundPlantForColumn,
  pickTreeForBiome,
  stampFallenLog,
  stampVariedTree,
} from './vegetation';

interface LandformWeights {
  readonly plains: number;
  readonly desert: number;
  readonly savanna: number;
  readonly tundra: number;
  readonly mountain: number;
}

const WEIGHTS_PLAINS: LandformWeights = { plains: 1, desert: 0, savanna: 0, tundra: 0, mountain: 0 };
const WEIGHTS_DESERT: LandformWeights = { plains: 0.25, desert: 1, savanna: 0, tundra: 0, mountain: 0 };
const WEIGHTS_SAVANNA: LandformWeights = { plains: 0.2, desert: 0, savanna: 1, tundra: 0, mountain: 0 };
const WEIGHTS_TUNDRA: LandformWeights = { plains: 0.35, desert: 0, savanna: 0, tundra: 1, mountain: 0 };
const WEIGHTS_MOUNTAIN: LandformWeights = { plains: 0, desert: 0, savanna: 0, tundra: 0, mountain: 1 };
const WEIGHTS_DEFAULT: LandformWeights = { plains: 0.15, desert: 0, savanna: 0, tundra: 0, mountain: 0.08 };

export interface GeneratedChunkData {
  cx: number;
  cz: number;
  voxels: Uint8Array;
  tints: Uint8Array;
  surfaceHeights: Int16Array;
  maxY: number;
  lanterns: LanternAnchor[];
  chimneys: ChimneyAnchor[];
  windmills: WindmillBlueprint[];
  waterfalls: WaterfallMistAnchor[];
  landmarksInChunk: LandmarkDescriptor[];
}

export class WorldGenerator {
  public readonly seed: number;
  private readonly noise: SeededNoise;
  private readonly detailNoise: SeededNoise;
  private readonly caveNoise: SeededNoise;
  private readonly climateNoise: SeededNoise;
  private readonly continentNoise: SeededNoise;
  private readonly spawnBayDirX: number;
  private readonly spawnBayDirZ: number;

  public readonly kingdoms: KingdomRegistry;
  public readonly landmarks: LandmarkRegistry;
  public readonly regions: RegionRegistry;
  public readonly hydrology: AlpineHydrologySystem;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.noise = new SeededNoise(this.seed);
    this.detailNoise = new SeededNoise(this.seed + 7919);
    this.caveNoise = new SeededNoise(this.seed + 31337);
    this.climateNoise = new SeededNoise(this.seed + 52127);
    this.continentNoise = new SeededNoise(this.seed + 69421);

    // Deterministic coastal bay azimuth ~960m from origin so exploring reveals a sunlit sea & fishing coast!
    const bayAng = hash2D(17, 41, this.seed + 881) * Math.PI * 2;
    this.spawnBayDirX = Math.cos(bayAng);
    this.spawnBayDirZ = Math.sin(bayAng);

    this.kingdoms = new KingdomRegistry(this.seed);
    this.regions = new RegionRegistry(this.seed, this.kingdoms);
    this.hydrology = new AlpineHydrologySystem(this.seed, (x, z) => this.sampleBaseTerrain(x, z));
    this.landmarks = new LandmarkRegistry(
      this.seed,
      (x, z) => this.sampleRawTerrain(x, z),
      this.kingdoms
    );
  }

  private getBiomeLandformWeights(biome: BiomeId): LandformWeights {
    switch (biome) {
      case BiomeId.GRASSY_PLAINS:
        return WEIGHTS_PLAINS;
      case BiomeId.GOLDEN_DESERT:
        return WEIGHTS_DESERT;
      case BiomeId.SUNBAKED_SAVANNA:
        return WEIGHTS_SAVANNA;
      case BiomeId.FROZEN_TUNDRA:
        return WEIGHTS_TUNDRA;
      case BiomeId.ROCKY_MOUNTAINS:
      case BiomeId.ALPINE_PEAKS:
        return WEIGHTS_MOUNTAIN;
      default:
        return WEIGHTS_DEFAULT;
    }
  }

  /**
   * Pure macro & mountain relief BEFORE alpine lake/waterfall carving.
   * Used directly by AlpineHydrologySystem to place glacial tarns on mountain benches and carve cliff cascades.
   */
  public sampleBaseTerrain(x: number, z: number): RawTerrainQuery {
    const warpX = this.noise.fbm2D(x * 0.0014 + 12.4, z * 0.0014 - 8.1, 2) * 52;
    const warpZ = this.noise.fbm2D(x * 0.0014 - 19.7, z * 0.0014 + 23.2, 2) * 52;
    const wx = x + warpX;
    const wz = z + warpZ;

    // 1. Vast Macro Continental Shelf with true Seas, Sheltered Bays & Coastal Peninsulas
    const macroCont = this.continentNoise.fbm2D(wx * 0.00034 + 73, wz * 0.00034 - 41, 3);
    const bayCarve = this.detailNoise.fbm2D(wx * 0.0011 - 19, wz * 0.0011 + 67, 2) * 0.22;

    // Guarantee lush habitable mainland near origin (0,0) plus an inviting sea bay ~960m away!
    const distOrigin = Math.hypot(x, z);
    const spawnLandLift = 0.46 * (1 - smoothstep(380, 1100, distOrigin));
    const bayCenterX = this.spawnBayDirX * 1020;
    const bayCenterZ = this.spawnBayDirZ * 1020;
    const distBay = Math.hypot(x - bayCenterX, z - bayCenterZ);
    const spawnBayCarve = 0.56 * (1 - smoothstep(180, 520, distBay));

    const continentVal = macroCont + bayCarve + spawnLandLift - spawnBayCarve;

    // seaFactor: 0 inland -> 0.01..0.5 coastal bay/shelf -> 0.5..1.0 deep open sea
    const seaFactor = smoothstep(0.04, -0.27, continentVal);
    // coastFactor: peaks sharply along shorelines, beaches & sheltered bays!
    const coastFactor =
      1 - Math.min(1, Math.abs(continentVal - 0.025) / 0.13);

    const continent = this.noise.fbm2D(wx * 0.0012, wz * 0.0012, 3);
    const rolling = this.detailNoise.fbm2D(x * 0.0064, z * 0.0064, 3);
    const micro = this.detailNoise.noise2D(x * 0.024, z * 0.024) * 1.35;

    // 2. Authoritative Single-Biome Region lookup with smooth ~85m landform blending across borders!
    const regSample = this.regions.sampleRegionAt(x, z);
    const primaryW = this.getBiomeLandformWeights(regSample.region.biome);
    const neighborW = this.getBiomeLandformWeights(regSample.secondRegion.biome);
    const borderMix =
      regSample.region.biome === regSample.secondRegion.biome
        ? 0
        : 0.5 * (1 - smoothstep(0, 88, regSample.borderDistance));

    const isPlainsMask = primaryW.plains * (1 - borderMix) + neighborW.plains * borderMix;
    const isDesertMask = primaryW.desert * (1 - borderMix) + neighborW.desert * borderMix;
    const isSavannaMask = primaryW.savanna * (1 - borderMix) + neighborW.savanna * borderMix;
    const isTundraMask = primaryW.tundra * (1 - borderMix) + neighborW.tundra * borderMix;
    const isMountainRegion = primaryW.mountain * (1 - borderMix) + neighborW.mountain * borderMix;

    const temperature = regSample.region.temperature;
    const moisture = regSample.region.moisture;
    const groveMask = this.climateNoise.fbm2D(x * 0.0032 - 220, z * 0.0032 + 185, 2);

    // 3. Towering Alpine Massifs, Razorback Ridges, Glacial Cirque Benches & Sculpted Escarpments!
    const mountainNoiseRaw = this.noise.fbm2D(wx * 0.00185 + 50, wz * 0.00185 - 50, 2);
    const baseMountain =
      isMountainRegion * (0.48 + 0.52 * smoothstep(-0.26, 0.30, mountainNoiseRaw)) +
      (1 - isMountainRegion) * smoothstep(0.16, 0.48, mountainNoiseRaw) * 0.34;
    const mountainMask = baseMountain * (1 - smoothstep(0.08, 0.46, seaFactor));

    const ridge = this.noise.ridged2D(wx * 0.0036 + 10, wz * 0.0036 - 10, 4);
    const spurRidge = this.noise.ridged2D(wx * 0.0074 - 85, wz * 0.0074 + 62, 3);
    const crag = this.detailNoise.ridged2D(x * 0.014 - 40, z * 0.014 + 30, 2);

    // Stronger overall relief across highlands, forests, taiga & jungles while keeping plains & coasts graceful
    const hillAmp =
      11.8 *
      (1 - isPlainsMask * 0.56) *
      (1 - isTundraMask * 0.42) *
      (1 - coastFactor * 0.38);
    let h = SEA_LEVEL + 6.8 + continent * 16.4 + rolling * hillAmp + micro;

    // Dramatic terraced escarpments in non-plains wooded/jungle/taiga uplands for natural vertical cliffs
    const escarpmentNoise = this.noise.fbm2D(wx * 0.0042 + 135, wz * 0.0042 - 92, 2);
    const escarpmentMask =
      smoothstep(0.18, 0.48, escarpmentNoise) *
      (1 - isPlainsMask * 0.8) *
      (1 - isDesertMask * 0.7) *
      (1 - smoothstep(0.05, 0.35, seaFactor));
    h += escarpmentMask * (11.5 + spurRidge * 9.0);

    if (isDesertMask > 0.01 && seaFactor < 0.1) {
      // Sweeping wind-sculpted sand dunes + occasional red-sandstone desert mesas
      const duneWave = Math.sin(wx * 0.062 + wz * 0.038 + rolling * 2.5) * 3.2;
      const mesaMask = smoothstep(0.36, 0.54, escarpmentNoise);
      const duneTarget = SEA_LEVEL + 8.8 + continent * 6.4 + duneWave + mesaMask * 18.0 + micro * 0.55;
      h = h * (1 - isDesertMask * 0.72) + duneTarget * (isDesertMask * 0.72);
    }
    if (isSavannaMask > 0.01 && seaFactor < 0.1) {
      const plateauStep = smoothstep(0.18, 0.34, rolling) * 14.0;
      const plateauTarget = SEA_LEVEL + 13.5 + rolling * 3.2 + plateauStep;
      h = h * (1 - isSavannaMask * 0.62) + plateauTarget * (isSavannaMask * 0.62);
    }

    // Multi-layered alpine verticality: broad highland pedestal + soaring razorback ridges + cross-ridge spurs + crags
    const massifPedestal = smoothstep(0.08, 0.55, mountainMask) * 20.0;
    const primaryPeaks = Math.pow(ridge, 1.44) * 86.0;
    const secondarySpurs = Math.pow(spurRidge, 1.65) * 26.0;
    const mountainBoost =
      massifPedestal + mountainMask * (10.0 + primaryPeaks + secondarySpurs + crag * 8.2);
    h += mountainBoost;

    // Subtle geological cliff stratification on steep alpine slopes
    if (mountainMask > 0.35 && h > SEA_LEVEL + 26) {
      const strata = Math.sin(h * 0.34) * 0.75 * smoothstep(0.35, 0.75, mountainMask);
      h += strata;
    }

    // 4. Winding turquoise freshwater rivers carving deep scenic gorges & coastal estuaries!
    const riverNoise = this.noise.fbm2D(wx * 0.00175 - 120, wz * 0.00175 + 85, 3);
    const riverDist = Math.abs(riverNoise);
    const estuaryWidening = 1 + coastFactor * 0.65;
    const rawRiver = 1 - smoothstep(0.010 * estuaryWidening, 0.044 * estuaryWidening, riverDist);
    const riverFactor =
      rawRiver *
      (1 - smoothstep(0.28, 0.56, mountainMask)) *
      (1 - smoothstep(0.45, 0.85, seaFactor));

    if (riverFactor > 0.001) {
      const riverBed = SEA_LEVEL - 4.2 + this.detailNoise.noise2D(x * 0.04, z * 0.04) * 1.2;
      h = h * (1 - riverFactor) + riverBed * riverFactor;
    }

    // 5. Gently slope continental shelves down beneath SEA_LEVEL into sunlit turquoise bays & open sea
    if (seaFactor > 0.001) {
      const seabed = SEA_LEVEL - 2.2 - seaFactor * 9.5 + rolling * 1.6;
      const shelfBlend = smoothstep(0.04, 0.62, seaFactor);
      h = h * (1 - shelfBlend) + seabed * shelfBlend;
    } else if (h < SEA_LEVEL + 1.5 && riverFactor < 0.2) {
      h = Math.max(SEA_LEVEL + 1.5, h);
    }

    // Arable fertility score: lush temperate lowlands & river valleys
    const fertility = Math.max(
      0,
      Math.min(
        1,
        (1 - mountainMask) *
          (1 - seaFactor) *
          (0.55 + isPlainsMask * 0.35 + riverFactor * 0.45 - Math.abs(temperature) * 0.42)
      )
    );

    return {
      rawHeight: Math.max(6, Math.min(CHUNK_HEIGHT - 12, h)),
      riverFactor,
      seaFactor,
      coastFactor,
      mountainFactor: mountainMask * Math.min(1, ridge * 0.9 + crag * 0.2),
      moisture,
      temperature,
      fertility,
      groveMask,
      regionBiome: regSample.region.biome,
    };
  }

  public sampleRawTerrain(x: number, z: number): RawTerrainQuery {
    const base = this.sampleBaseTerrain(x, z);
    const hydro = this.hydrology.sampleAt(x, z, base.rawHeight);
    const waterLevel =
      hydro.waterLevel > 0 ? hydro.waterLevel : hydro.height <= SEA_LEVEL ? SEA_LEVEL : 0;

    return {
      ...base,
      rawHeight: hydro.height,
      waterLevel,
      waterfallTopY: hydro.waterfallTopY,
      waterfallBottomY: hydro.waterfallBottomY,
      waterfallFactor: hydro.waterfallFactor,
      alpineLakeFactor: hydro.alpineLakeFactor,
      alpineWater: hydro.alpineWater,
    };
  }

  private classifyBiome(height: number, raw: RawTerrainQuery): BiomeId {
    if (raw.seaFactor > 0.42 && height <= SEA_LEVEL) {
      return BiomeId.OPEN_SEA;
    }
    if ((raw.seaFactor > 0.08 || raw.coastFactor > 0.48) && height <= SEA_LEVEL + 4) {
      return BiomeId.COASTAL_SHORE;
    }
    if (height >= 84) {
      return BiomeId.ALPINE_PEAKS;
    }
    if (raw.riverFactor > 0.34 && height <= SEA_LEVEL + 1) {
      return BiomeId.RIVER_VALLEY;
    }
    // Every region strictly maintains ONE cohesive land biome across its entire territory!
    return raw.regionBiome;
  }

  public sampleRawBiome(x: number, z: number): BiomeId {
    const raw = this.sampleRawTerrain(x, z);
    const height = Math.round(raw.rawHeight);
    return this.classifyBiome(height, raw);
  }

  public sampleColumn(x: number, z: number): TerrainColumnSample {
    const raw = this.sampleRawTerrain(x, z);
    const { blend, landmark } = this.landmarks.sampleLandmarkInfluence(x, z);

    let finalH = raw.rawHeight;
    if (landmark && blend > 0.001) {
      finalH = raw.rawHeight * (1 - blend) + landmark.baseY * blend;
    }

    // Smoothly grade terrain along every Settlement Ring Road (level roadbed + gentle embankments)
    const ringSample = this.landmarks.sampleRingRoadAt(x, z);
    const isRiverBed = raw.rawHeight <= SEA_LEVEL && raw.riverFactor >= 0.22;
    if (ringSample.gradeBlend > 0.001 && raw.seaFactor < 0.34 && !isRiverBed) {
      finalH = finalH * (1 - ringSample.gradeBlend) + ringSample.targetY * ringSample.gradeBlend;
    }

    let terrainHeight = Math.round(finalH);
    const moisture = raw.moisture;

    let onRoad = false;
    let roadTier: 'royal' | 'country' | null = null;
    let bridgeY: number | null = null;
    let bridgeLocalDist = 0;
    let bridgeSpanLen = 0;

    if (blend < 0.56 && terrainHeight < CHUNK_HEIGHT - 16 && raw.seaFactor < 0.42 && !raw.alpineWater) {
      const roadSample = this.landmarks.sampleRoadAt(x, z);
      onRoad = roadSample.onRoad;
      roadTier = roadSample.tier;
      bridgeY = roadSample.bridgeY;
      bridgeLocalDist = roadSample.bridgeLocalDist;
      bridgeSpanLen = roadSample.bridgeSpanLen;

      // Terrace mountain & hillside roadbeds flat across their cross-section (when not on a bridge)
      // so zig-zag switchbacks form authentic, carriage-ready carved stone ledges!
      if (
        onRoad &&
        bridgeY === null &&
        blend < 0.18 &&
        ringSample.gradeBlend < 0.5 &&
        raw.rawHeight > SEA_LEVEL + 1.4 &&
        roadSample.halfWidth > 0
      ) {
        const centerRaw = this.sampleRawTerrain(
          Math.round(roadSample.centerX),
          Math.round(roadSample.centerZ)
        );
        const crossDelta = Math.abs(raw.rawHeight - centerRaw.rawHeight);
        if (centerRaw.rawHeight > SEA_LEVEL + 1.4 && crossDelta > 0.35 && crossDelta <= 7.0) {
          const terraceBlend =
            1 - smoothstep(roadSample.halfWidth * 0.58, roadSample.halfWidth, roadSample.dist);
          finalH = Math.max(
            SEA_LEVEL + 1.4,
            finalH * (1 - terraceBlend * 0.9) + centerRaw.rawHeight * (terraceBlend * 0.9)
          );
          terrainHeight = Math.round(finalH);
        }
      }

      // Safety fallback if a tiny water edge pixel falls right outside a bridge abutment
      if (onRoad && bridgeY === null && terrainHeight <= SEA_LEVEL) {
        bridgeY = SEA_LEVEL + 2;
        bridgeLocalDist = 0;
        bridgeSpanLen = 4;
      }
    }

    // Merge paved Settlement Ring Road (evaluates cleanly all 360° around dry land, including city corners!)
    if (ringSample.onRingRoad && terrainHeight < CHUNK_HEIGHT - 16 && raw.seaFactor < 0.34 && !raw.alpineWater) {
      onRoad = true;
      if (roadTier !== 'royal' && ringSample.tier) {
        roadTier = ringSample.tier;
      }
      if (
        ringSample.bridgeY !== null &&
        (terrainHeight <= SEA_LEVEL || ringSample.bridgeY > terrainHeight)
      ) {
        if (bridgeY === null || ringSample.bridgeY > bridgeY) {
          bridgeY = ringSample.bridgeY;
          bridgeLocalDist = ringSample.bridgeLocalDist;
          bridgeSpanLen = ringSample.bridgeSpanLen;
        }
      } else if (bridgeY === null && terrainHeight <= SEA_LEVEL) {
        bridgeY = Math.max(SEA_LEVEL + 2, Math.round(ringSample.targetY));
        bridgeLocalDist = 0;
        bridgeSpanLen = 4;
      }
    }

    const height = bridgeY !== null ? bridgeY : terrainHeight;
    const biome = this.classifyBiome(terrainHeight, raw);
    const autumnFactor = biome === BiomeId.AUTUMN_WOODS ? 1 : 0;

    // Suppress alpine water only when inside an actual flattened landmark plaza
    const allowAlpine = blend < 0.35;
    const alpineWaterY = allowAlpine ? (raw.waterLevel ?? 0) : 0;
    const effectiveWaterLevel = Math.max(
      terrainHeight <= SEA_LEVEL ? SEA_LEVEL : 0,
      alpineWaterY > terrainHeight ? alpineWaterY : 0
    );
    const waterfallTopY = allowAlpine ? (raw.waterfallTopY ?? 0) : 0;
    const waterfallBottomY = allowAlpine ? (raw.waterfallBottomY ?? 0) : 0;
    const waterfallFactor = allowAlpine ? (raw.waterfallFactor ?? 0) : 0;
    const alpineLakeFactor = allowAlpine ? (raw.alpineLakeFactor ?? 0) : 0;

    return {
      height,
      terrainHeight,
      bridgeY,
      bridgeLocalDist,
      bridgeSpanLen,
      rawHeight: raw.rawHeight,
      waterLevel: effectiveWaterLevel,
      waterfallTopY,
      waterfallBottomY,
      waterfallFactor,
      alpineLakeFactor,
      biome,
      riverFactor: raw.riverFactor,
      seaFactor: raw.seaFactor,
      coastFactor: raw.coastFactor,
      mountainFactor: raw.mountainFactor,
      moisture,
      autumnFactor,
      landmarkBlend: blend,
      landmark,
      onRoad,
      roadTier,
    };
  }

  /**
   * Fast tile-bounded sampler for WorldMap3D: evaluates ONLY the 0..2 pre-filtered landmarks and
   * 0..3 pre-filtered roads overlapping the tile, with zero per-cell sector lookups or cold sector stalls.
   */
  public sampleMapColumn(
    x: number,
    z: number,
    tileLandmarks: readonly LandmarkDescriptor[],
    tileRoads: readonly RoadSegment[]
  ): {
    height: number;
    waterLevel: number;
    waterfallFactor: number;
    biome: BiomeId;
    seaFactor: number;
    landmark: LandmarkDescriptor | null;
    landmarkBlend: number;
    onRoad: boolean;
    roadTier: 'royal' | 'country' | null;
  } {
    const raw = this.sampleRawTerrain(x, z);

    let blend = 0;
    let landmark: LandmarkDescriptor | null = null;
    for (let i = 0; i < tileLandmarks.length; i++) {
      const l = tileLandmarks[i];
      if (l.mineLayout) {
        const b = sampleMineForecourtBlend(x, z, l);
        if (b > blend) {
          blend = b;
          landmark = l;
        }
        continue;
      }
      const wallHalf = l.cityWallHalf ?? 38;
      const outerR = l.kind === 'city' ? wallHalf + 22 : l.radius + 18;
      const adx = Math.abs(x - l.centerX);
      const adz = Math.abs(z - l.centerZ);
      if (adx > outerR || adz > outerR) continue;
      const dist = l.kind === 'city' ? Math.max(adx, adz) : Math.hypot(adx, adz);
      if (dist < outerR) {
        const innerFlat = l.kind === 'city' ? wallHalf + 4 : l.radius * 0.82;
        const b = 1 - smoothstep(innerFlat, outerR, dist);
        if (b > blend) {
          blend = b;
          landmark = l;
        }
      }
    }

    let finalH = raw.rawHeight;
    if (landmark && blend > 0.001) {
      finalH = raw.rawHeight * (1 - blend) + landmark.baseY * blend;
    }

    const ringSample = this.landmarks.sampleRingRoadForLandmarks(x, z, tileLandmarks);
    const isMapRiverBed = raw.rawHeight <= SEA_LEVEL && raw.riverFactor >= 0.22;
    if (ringSample.gradeBlend > 0.001 && raw.seaFactor < 0.34 && !isMapRiverBed) {
      finalH = finalH * (1 - ringSample.gradeBlend) + ringSample.targetY * ringSample.gradeBlend;
    }

    let height = Math.round(finalH);
    const biome = this.classifyBiome(height, raw);

    let onRoad = false;
    let roadTier: 'royal' | 'country' | null = null;
    if (tileRoads.length > 0 && raw.seaFactor < 0.42) {
      for (let i = 0; i < tileRoads.length; i++) {
        const road = tileRoads[i];
        const width = road.tier === 'royal' ? 5.8 : 4.5;
        const hit = closestPointOnRoad(x, z, road, width);
        if (hit.dist < width) {
          onRoad = true;
          roadTier = road.tier;
          const bSample = sampleBridgeDeckAtDist(road, hit.arcDist);
          if (bSample && bSample.deckY > height) {
            height = bSample.deckY;
          }
          if (roadTier === 'royal') break;
        }
      }
    }
    if (ringSample.onRingRoad && raw.seaFactor < 0.34) {
      onRoad = true;
      if (roadTier !== 'royal' && ringSample.tier) {
        roadTier = ringSample.tier;
      }
      if (ringSample.bridgeY !== null && ringSample.bridgeY > height) {
        height = ringSample.bridgeY;
      }
    }

    const mapWaterLevel =
      blend < 0.35 && (raw.waterLevel ?? 0) > height
        ? raw.waterLevel!
        : height <= SEA_LEVEL
          ? SEA_LEVEL
          : 0;
    const mapWaterfallFactor = blend < 0.35 ? (raw.waterfallFactor ?? 0) : 0;

    return {
      height,
      waterLevel: mapWaterLevel,
      waterfallFactor: mapWaterfallFactor,
      biome,
      seaFactor: raw.seaFactor,
      landmark,
      landmarkBlend: blend,
      onRoad,
      roadTier,
    };
  }

  /**
   * Non-blocking single-point map column sampler (never triggers cold landmark sector generation).
   */
  public sampleMapColumnLoaded(x: number, z: number): {
    height: number;
    biome: BiomeId;
    seaFactor: number;
  } {
    const lms = this.landmarks.getLoadedLandmarksInBounds(x - 1, x + 1, z - 1, z + 1);
    const sample = this.sampleMapColumn(x, z, lms, []);
    return { height: sample.height, biome: sample.biome, seaFactor: sample.seaFactor };
  }

  private isCaveCarvedInActiveRegion(
    x: number,
    y: number,
    z: number,
    surfaceY: number,
    landmarkBlend: number
  ): boolean {
    if (y <= 4 || y > surfaceY) return false;
    if (landmarkBlend > 0.12 && y > surfaceY - 12) return false;
    if (surfaceY <= SEA_LEVEL + 2 && y > surfaceY - 8) return false;

    const n1 = this.caveNoise.noise3D(x * 0.042, y * 0.056, z * 0.042);
    const n2 = this.caveNoise.noise3D(x * 0.042 + 71.3, y * 0.056 - 29.7, z * 0.042 + 43.1);

    const tunnel = n1 * n1 + n2 * n2;
    const depth = surfaceY - y;
    const nearSurfaceGuard = smoothstep(2, 7, depth);
    const threshold = depth < 6 ? 0.0125 * nearSurfaceGuard : 0.0235;
    if (tunnel < threshold && y > SEA_LEVEL + 1) return true;

    if (depth >= 7 && y > 8 && y < surfaceY - 5) {
      const chamber = this.caveNoise.noise3D(x * 0.024 - 18.2, y * 0.032 + 11.4, z * 0.024 + 9.8);
      if (chamber > 0.585) return true;
    }

    return false;
  }

  public isCaveCarved(
    x: number,
    y: number,
    z: number,
    surfaceY: number,
    landmarkBlend: number
  ): boolean {
    if (y <= 4 || y > surfaceY) return false;
    if (landmarkBlend > 0.12 && y > surfaceY - 12) return false;
    if (surfaceY <= SEA_LEVEL + 2 && y > surfaceY - 8) return false;

    // Broad regional cave mask so countryside hills keep a natural mix of solid slopes & cave mouths
    const caveRegion = this.caveNoise.noise2D(x * 0.0085 - 50.2, z * 0.0085 + 50.7);
    if (caveRegion < 0.04) return false;

    return this.isCaveCarvedInActiveRegion(x, y, z, surfaceY, landmarkBlend);
  }

  public findScenicSpawn(): { x: number; y: number; z: number; yaw: number } {
    const nearby = this.landmarks.getNearbyLandmarks(0, 0, 1);
    const sorted = nearby
      .filter((l) => l.kind === 'village' || l.kind === 'city')
      .sort((a, b) => Math.hypot(a.centerX, a.centerZ) - Math.hypot(b.centerX, b.centerZ));
    const startVillage = sorted[0] ?? nearby[0] ?? null;

    if (startVillage) {
      let bestX = startVillage.centerX;
      let bestZ = startVillage.centerZ + startVillage.radius + 14;
      let bestY = startVillage.baseY + 4;
      let bestScore = -Infinity;

      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2;
        const dist = startVillage.radius + 12 + (i % 3) * 8;
        const px = Math.round(startVillage.centerX + Math.cos(ang) * dist);
        const pz = Math.round(startVillage.centerZ + Math.sin(ang) * dist);
        const col = this.sampleColumn(px, pz);
        if (col.height <= SEA_LEVEL + 2) continue;
        const elevBonus = 1 - Math.abs(col.height - (startVillage.baseY + 8)) / 14;
        const dryBonus = col.riverFactor < 0.15 && col.seaFactor < 0.1 ? 1 : -2;
        const score = elevBonus * 2 + dryBonus;
        if (score > bestScore) {
          bestScore = score;
          bestX = px;
          bestZ = pz;
          bestY = col.height;
        }
      }

      const yaw = Math.atan2(startVillage.centerX - bestX, startVillage.centerZ - bestZ);
      return { x: bestX + 0.5, y: bestY + 1.0, z: bestZ + 0.5, yaw };
    }

    const fallback = this.sampleColumn(0, 0);
    return { x: 0.5, y: Math.max(SEA_LEVEL + 2, fallback.height + 1.0), z: 0.5, yaw: 0 };
  }

  public generateChunk(cx: number, cz: number): GeneratedChunkData {
    const totalVox = CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE;
    const voxels = new Uint8Array(totalVox);
    const tints = new Uint8Array(totalVox);
    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    const lanterns: LanternAnchor[] = [];
    const chimneys: ChimneyAnchor[] = [];
    const windmills: WindmillBlueprint[] = [];
    const waterfalls = this.hydrology.getWaterfallsInBounds(
      baseX,
      baseX + CHUNK_SIZE,
      baseZ,
      baseZ + CHUNK_SIZE
    );
    const landmarksInChunk: LandmarkDescriptor[] = [];
    let maxY = SEA_LEVEL + 2;

    const setVox = (lx: number, y: number, lz: number, id: VoxelId, tintByte = 0) => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) {
        return;
      }
      const idx = lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;
      voxels[idx] = id;
      tints[idx] = tintByte;
      if (id !== VoxelId.AIR && y > maxY) {
        maxY = y;
      }
    };

    const getVox = (lx: number, y: number, lz: number): number => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) {
        return VoxelId.AIR;
      }
      return voxels[lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE];
    };

    const placeWorld = (wx: number, y: number, wz: number, id: VoxelId, tintByte = 0) => {
      setVox(wx - baseX, y, wz - baseZ, id, tintByte);
    };

    const columns: TerrainColumnSample[] = new Array(CHUNK_SIZE * CHUNK_SIZE);
    const heightGrid = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    const surfaceHeights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const col = this.sampleColumn(wx, wz);
        const idx = lx + lz * CHUNK_SIZE;
        columns[idx] = col;
        heightGrid[idx] = col.terrainHeight;
        surfaceHeights[idx] = col.height;
      }
    }

    const nearbyLandmarks = this.landmarks.getNearbyLandmarks(baseX + 8, baseZ + 8, 1);
    const overlappingMines: LandmarkDescriptor[] = [];
    for (let i = 0; i < nearbyLandmarks.length; i++) {
      const ml = nearbyLandmarks[i].mineLayout;
      if (!ml) continue;
      if (
        ml.maxX + 12 >= baseX &&
        ml.minX - 12 < baseX + CHUNK_SIZE &&
        ml.maxZ + 12 >= baseZ &&
        ml.minZ - 12 < baseZ + CHUNK_SIZE
      ) {
        overlappingMines.push(nearbyLandmarks[i]);
      }
    }

    // 1. Base volumetric terrain, coastal beaches & sea cliffs, stratified peaks, rivers, caves, royal & country roads
    const caveColMask = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    let chunkHasCarvedCave = false;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const idx = lx + lz * CHUNK_SIZE;
        const col = columns[idx];
        const surfaceY = col.terrainHeight;

        const hL = lx > 0 ? heightGrid[idx - 1] : this.sampleColumn(wx - 1, wz).terrainHeight;
        const hR = lx < CHUNK_SIZE - 1 ? heightGrid[idx + 1] : this.sampleColumn(wx + 1, wz).terrainHeight;
        const hD = lz > 0 ? heightGrid[idx - CHUNK_SIZE] : this.sampleColumn(wx, wz - 1).terrainHeight;
        const hU =
          lz < CHUNK_SIZE - 1
            ? heightGrid[idx + CHUNK_SIZE]
            : this.sampleColumn(wx, wz + 1).terrainHeight;
        const slope = Math.max(
          Math.abs(surfaceY - hL),
          Math.abs(surfaceY - hR),
          Math.abs(surfaceY - hD),
          Math.abs(surfaceY - hU)
        );

        const patchVal = this.detailNoise.noise2D(wx * 0.075, wz * 0.075);
        const colWaterTop = Math.max(SEA_LEVEL, col.waterLevel);
        const maxFill = Math.min(CHUNK_HEIGHT - 2, Math.max(surfaceY, colWaterTop, col.waterfallTopY));
        const isAlpineLakeBed = col.waterLevel > SEA_LEVEL && surfaceY < col.waterLevel;
        const isWaterfallCol = col.waterfallTopY > 0;
        const waterTintByte =
          col.waterfallFactor > 0.35
            ? 255 // Aerated cascading whitewater / foaming plunge pool
            : col.waterLevel > SEA_LEVEL
              ? 254 // Luminous glacial turquoise alpine tarn
              : 0; // Sea & lowland rivers

        // Allow natural underground caves to organically cross deep mine galleries inside the mountain!
        let inDeepMineCaveZone = false;
        for (let mi = 0; mi < overlappingMines.length; mi++) {
          const m = overlappingMines[mi];
          const ml = m.mineLayout!;
          const into = (wx - m.centerX) * ml.dirX + (wz - m.centerZ) * ml.dirZ;
          if (
            into >= 14 &&
            wx >= ml.minX - 10 &&
            wx <= ml.maxX + 10 &&
            wz >= ml.minZ - 10 &&
            wz <= ml.maxZ + 10
          ) {
            inDeepMineCaveZone = true;
            break;
          }
        }

        // Hoist 2D cave-region check once per column (skips non-cave regions & avoids 80x redundant noise2D)
        const hasCaveRegion =
          inDeepMineCaveZone ||
          this.caveNoise.noise2D(wx * 0.0085 - 50.2, wz * 0.0085 + 50.7) >= 0.04;

        for (let y = 0; y <= maxFill; y++) {
          if (y <= surfaceY) {
            // Never carve hollow caves directly through high-altitude lake beds or waterfall rock walls
            const caveLandmarkGuard = inDeepMineCaveZone && surfaceY - y >= 8 ? 0 : col.landmarkBlend;
            if (
              hasCaveRegion &&
              !(isAlpineLakeBed && y >= surfaceY - 5) &&
              !(isWaterfallCol && y >= surfaceY - 4) &&
              !(inDeepMineCaveZone && surfaceY - y < 7) &&
              this.isCaveCarvedInActiveRegion(wx, y, wz, surfaceY, caveLandmarkGuard)
            ) {
              setVox(lx, y, lz, VoxelId.AIR);
              caveColMask[lx + lz * CHUNK_SIZE] = 1;
              chunkHasCarvedCave = true;
              continue;
            }

            let mat: VoxelId = VoxelId.STONE;
            const depth = surfaceY - y;

            if (depth === 0) {
              if (col.onRoad && surfaceY > SEA_LEVEL) {
                if (col.roadTier === 'royal') {
                  mat =
                    hash2D(wx, wz, this.seed + 61) > 0.35
                      ? VoxelId.COBBLE
                      : VoxelId.STONE_BRICK;
                } else {
                  mat =
                    hash2D(wx, wz, this.seed + 61) > 0.32
                      ? VoxelId.PATH_GRAVEL
                      : VoxelId.COBBLE;
                }
              } else if (isAlpineLakeBed) {
                // Smooth glacial cobble, slate & mossy stone beneath high-altitude mountain lakes
                mat =
                  patchVal > 0.22
                    ? VoxelId.ROCKY_SCREE
                    : patchVal < -0.25
                      ? VoxelId.DARK_SLATE
                      : VoxelId.STONE;
              } else if (isWaterfallCol) {
                // Wet mossy granite & dark cliff slate behind cascading mountain waterfalls
                mat =
                  y % 5 === 0
                    ? VoxelId.DARK_SLATE
                    : patchVal > 0.15
                      ? VoxelId.MOSSY_BRICK
                      : VoxelId.CLIFF_STONE;
              } else if (surfaceY <= SEA_LEVEL + 2 && col.landmarkBlend < 0.4) {
                if (slope >= 2 && col.coastFactor > 0.25) {
                  mat = VoxelId.COASTAL_ROCK;
                } else {
                  mat =
                    hash2D(wx, wz, this.seed + 77) > 0.84 ? VoxelId.PATH_GRAVEL : VoxelId.SAND;
                }
              } else if (surfaceY >= 80 + Math.floor(hash2D(wx, wz, this.seed + 5) * 6)) {
                mat = slope >= 3 ? VoxelId.CLIFF_STONE : VoxelId.SNOW;
              } else if (slope >= 2 && surfaceY > SEA_LEVEL + 7) {
                mat =
                  col.coastFactor > 0.35
                    ? VoxelId.COASTAL_ROCK
                    : y % 6 === 0
                      ? VoxelId.DARK_SLATE
                      : slope >= 3
                        ? VoxelId.CLIFF_STONE
                        : VoxelId.STONE;
              } else if (col.biome === BiomeId.COASTAL_SHORE) {
                mat =
                  surfaceY <= SEA_LEVEL + 3
                    ? VoxelId.SAND
                    : patchVal > 0.08
                      ? VoxelId.MEADOW_GRASS
                      : VoxelId.GRASS;
              } else if (col.biome === BiomeId.ALPINE_PEAKS) {
                mat = slope >= 3 ? VoxelId.CLIFF_STONE : VoxelId.SNOW;
              } else if (col.biome === BiomeId.ROCKY_MOUNTAINS) {
                if (surfaceY > 64 || slope >= 2) {
                  mat = patchVal > 0.15 ? VoxelId.ROCKY_SCREE : VoxelId.STONE;
                } else if (patchVal > 0.02) {
                  mat = VoxelId.ROCKY_SCREE;
                } else {
                  mat = VoxelId.GRASS;
                }
              } else if (col.biome === BiomeId.GOLDEN_DESERT) {
                mat =
                  slope >= 2
                    ? VoxelId.RED_SANDSTONE
                    : patchVal > 0.42
                      ? VoxelId.SANDSTONE_BRICK
                      : VoxelId.SAND;
              } else if (col.biome === BiomeId.TROPICAL_JUNGLE) {
                mat = patchVal > -0.1 ? VoxelId.JUNGLE_GRASS : VoxelId.FOREST_MOSS;
              } else if (col.biome === BiomeId.FROZEN_TUNDRA) {
                mat =
                  patchVal > 0.08
                    ? VoxelId.SNOW
                    : patchVal > -0.34
                      ? VoxelId.TUNDRA_MOSS
                      : VoxelId.ROCKY_SCREE;
              } else if (col.biome === BiomeId.SUNBAKED_SAVANNA) {
                mat = patchVal > -0.35 ? VoxelId.SAVANNA_GRASS : VoxelId.PATH_GRAVEL;
              } else if (col.biome === BiomeId.DENSE_FOREST || col.biome === BiomeId.PINE_TAIGA) {
                mat = patchVal > -0.05 ? VoxelId.FOREST_MOSS : VoxelId.GRASS;
              } else if (
                col.biome === BiomeId.GRASSY_PLAINS ||
                col.biome === BiomeId.BLOSSOM_GROVE ||
                col.biome === BiomeId.AUTUMN_WOODS
              ) {
                mat = patchVal > 0.02 ? VoxelId.MEADOW_GRASS : VoxelId.GRASS;
              } else {
                mat = VoxelId.GRASS;
              }
            } else if (depth <= 3) {
              if (col.onRoad && surfaceY > SEA_LEVEL + 9 && slope >= 2 && depth <= 2) {
                mat = col.roadTier === 'royal' ? VoxelId.STONE_BRICK : VoxelId.COBBLE;
              } else if (surfaceY <= SEA_LEVEL + 2 || col.biome === BiomeId.GOLDEN_DESERT) {
                mat =
                  col.biome === BiomeId.GOLDEN_DESERT && depth >= 2
                    ? VoxelId.RED_SANDSTONE
                    : VoxelId.SAND;
              } else if (
                slope >= 2 ||
                surfaceY > 56 ||
                col.biome === BiomeId.ROCKY_MOUNTAINS ||
                col.biome === BiomeId.ALPINE_PEAKS
              ) {
                mat = y % 5 === 0 ? VoxelId.CLIFF_STONE : VoxelId.STONE;
              } else {
                mat = VoxelId.DIRT;
              }
            } else {
              const band = (y + Math.floor(patchVal * 3)) % 9;
              mat =
                band === 0
                  ? VoxelId.DARK_SLATE
                  : band === 4
                    ? VoxelId.CLIFF_STONE
                    : VoxelId.STONE;
            }

            setVox(lx, y, lz, mat);
          } else if (y <= colWaterTop) {
            setVox(lx, y, lz, VoxelId.WATER, waterTintByte);
          } else if (isWaterfallCol && y >= col.waterfallBottomY && y <= col.waterfallTopY) {
            setVox(lx, y, lz, VoxelId.WATER, 255);
          }
        }

        // Elevated bank-to-bank arched viaduct bridges connecting high riverbanks without plunging to water level!
        if (col.onRoad && col.bridgeY !== null) {
          const bridgeY = col.bridgeY;
          const isRoyal = col.roadTier === 'royal';
          const deckMat = isRoyal ? VoxelId.STONE_BRICK : VoxelId.PLANK;
          const archMat = isRoyal ? VoxelId.COBBLE : VoxelId.WOOD_OAK;
          const postMat = isRoyal ? VoxelId.STONE_BRICK : VoxelId.WOOD_OAK;

          const edgeL = !this.landmarks.isPointOnRoad(wx - 1, wz);
          const edgeR = !this.landmarks.isPointOnRoad(wx + 1, wz);
          const edgeU = !this.landmarks.isPointOnRoad(wx, wz - 1);
          const edgeD = !this.landmarks.isPointOnRoad(wx, wz + 1);
          const isEdge = edgeL || edgeR || edgeU || edgeD;

          // Carve clear headroom above the bridge deck (including clean cut-through notches at tall bank abutments)
          const clearTop = Math.min(CHUNK_HEIGHT - 1, Math.max(surfaceY + 2, bridgeY + 7));
          for (let cy = bridgeY + 1; cy <= clearTop; cy++) {
            setVox(lx, cy, lz, VoxelId.AIR);
          }

          // Bridge deck & structural underside beam
          setVox(lx, bridgeY, lz, deckMat);
          if (bridgeY - 1 > surfaceY) {
            setVox(lx, bridgeY - 1, lz, archMat);
          }

          // Solid bank abutments, evenly spaced viaduct piers, and arched corbel haunches beneath elevated spans
          if (bridgeY > surfaceY) {
            const localD = col.bridgeLocalDist;
            const spanLen = Math.max(4, col.bridgeSpanLen);
            const nearAbutment = localD <= 2.4 || spanLen - localD <= 2.4;
            const pierCycle = ((localD % 8.0) + 8.0) % 8.0;
            const isPierSlice = Math.abs(pierCycle - 4.0) >= 3.15;
            const isArchHaunch = Math.abs(pierCycle - 4.0) >= 2.05;

            if (nearAbutment) {
              for (let py = Math.max(1, surfaceY); py < bridgeY; py++) {
                setVox(lx, py, lz, postMat);
              }
            } else if (isPierSlice && (isEdge || ((wx + wz) & 1) === 0)) {
              for (let py = Math.max(1, surfaceY); py < bridgeY; py++) {
                setVox(lx, py, lz, postMat);
              }
            } else if (isArchHaunch && bridgeY - 2 > surfaceY) {
              setVox(lx, bridgeY - 2, lz, archMat);
            }

            // Stone parapets or timber bridge railings along the outer edges of the elevated span
            if (isEdge) {
              setVox(lx, bridgeY + 1, lz, isRoyal ? VoxelId.STONE_BRICK : VoxelId.FENCE_WOOD);
              if (isRoyal && isPierSlice && bridgeY + 2 < CHUNK_HEIGHT) {
                setVox(lx, bridgeY + 2, lz, VoxelId.STONE_BRICK);
              }
            }
          }
        }

      }
    }

    // 1b. Post-carve Natural Cave Decoration: sculpted cyan & amethyst crystal grottos, hanging crystal
    // clusters, wall-protruding crystal spurs, bioluminescent glow moss & dynamic crystal light anchors!
    if (chunkHasCarvedCave) {
      const caveLights: LanternAnchor[] = [];
      const tryRegisterCaveLight = (wx: number, y: number, wz: number, isAmethyst: boolean) => {
        if (caveLights.length >= 3) return;
        for (let i = 0; i < caveLights.length; i++) {
          const dx = caveLights[i].x - wx;
          const dy = caveLights[i].y - y;
          const dz = caveLights[i].z - wz;
          if (dx * dx + dy * dy + dz * dz < 49) return; // Keep >= 7m spacing
        }
        const anchor: LanternAnchor = {
          x: wx,
          y,
          z: wz,
          kind: isAmethyst ? 'crystal_amethyst' : 'crystal_cyan',
        };
        caveLights.push(anchor);
        lanterns.push(anchor);
      };

      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          if (caveColMask[lx + lz * CHUNK_SIZE] === 0) continue;
          const wx = baseX + lx;
          const wz = baseZ + lz;
          const surfaceY = columns[lx + lz * CHUNK_SIZE].terrainHeight;
          const maxCaveY = Math.min(CHUNK_HEIGHT - 3, surfaceY - 4);
          if (maxCaveY <= 7) continue;

          // Smooth regional grotto hue (some caves glow azure-cyan, others mystical amethyst, some twin-hued!)
          const grottoHue = this.detailNoise.noise2D(wx * 0.042 + 19.3, wz * 0.042 - 11.7);
          const grottoDensity = this.detailNoise.noise2D(wx * 0.065 - 7.1, wz * 0.065 + 23.4);
          const densityBoost = grottoDensity > 0.32 ? 0.012 : 0;

          for (let y = 7; y < maxCaveY; y++) {
            if (getVox(lx, y, lz) !== VoxelId.AIR) continue;
            const below = getVox(lx, y - 1, lz);
            const above = getVox(lx, y + 1, lz);
            const r = hash3D(wx, y, wz, this.seed + 909);

            // Floor glow moss & multi-shard floor crystal clusters / tall spires
            if (below === VoxelId.STONE || below === VoxelId.CLIFF_STONE || below === VoxelId.DARK_SLATE) {
              if (r > 0.978 - densityBoost) {
                const isAmethyst = grottoHue + (r - 0.98) * 6.0 > 0.12;
                const cId = isAmethyst ? VoxelId.CRYSTAL_AMETHYST : VoxelId.CRYSTAL;
                setVox(lx, y, lz, cId);
                // Occasional dramatic 2-block tall crystal spire when headroom allows
                if (
                  r > 0.993 - densityBoost * 0.25 &&
                  above === VoxelId.AIR &&
                  y + 2 < maxCaveY &&
                  getVox(lx, y + 2, lz) === VoxelId.AIR
                ) {
                  setVox(lx, y + 1, lz, cId);
                  tryRegisterCaveLight(wx, y + 1, wz, isAmethyst);
                } else {
                  tryRegisterCaveLight(wx, y + 1, wz, isAmethyst);
                }
              } else if (r > 0.945 - densityBoost) {
                setVox(lx, y - 1, lz, VoxelId.GLOW_MOSS);
              }
              continue;
            }

            // Hanging ceiling crystal clusters descending from cave roofs
            if (
              above === VoxelId.STONE &&
              below === VoxelId.AIR &&
              y > 9 &&
              getVox(lx, y - 2, lz) === VoxelId.AIR
            ) {
              if (r > 0.989 - densityBoost * 0.45) {
                const isAmethyst = grottoHue > 0.08;
                setVox(lx, y, lz, isAmethyst ? VoxelId.CRYSTAL_AMETHYST : VoxelId.CRYSTAL);
                tryRegisterCaveLight(wx, y - 1, wz, isAmethyst);
              }
              continue;
            }

            // Wall-protruding crystal spurs jutting out from cavern rock walls
            if (
              below === VoxelId.AIR &&
              above === VoxelId.AIR &&
              lx > 0 &&
              lx < CHUNK_SIZE - 1 &&
              lz > 0 &&
              lz < CHUNK_SIZE - 1 &&
              r > 0.993 - densityBoost * 0.35
            ) {
              const adjStone =
                getVox(lx - 1, y, lz) === VoxelId.STONE ||
                getVox(lx + 1, y, lz) === VoxelId.STONE ||
                getVox(lx, y, lz - 1) === VoxelId.STONE ||
                getVox(lx, y, lz + 1) === VoxelId.STONE;
              if (adjStone) {
                const isAmethyst = grottoHue + (r - 0.994) * 10.0 > 0.1;
                setVox(lx, y, lz, isAmethyst ? VoxelId.CRYSTAL_AMETHYST : VoxelId.CRYSTAL);
                tryRegisterCaveLight(wx, y, wz, isAmethyst);
              }
            }
          }
        }
      }
    }

    // 2. Stamp nearby procedural Landmarks (Capitals, Cities, Ports, Villages, Castles, Farms, Ruins, Mines)
    const getWorldVox = (wx: number, y: number, wz: number): VoxelId => {
      const lx = wx - baseX;
      const lz = wz - baseZ;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) {
        return VoxelId.STONE;
      }
      return getVox(lx, y, lz) as VoxelId;
    };

    for (const lm of nearbyLandmarks) {
      if (lm.mineLayout) {
        const ml = lm.mineLayout;
        if (
          ml.maxX < baseX ||
          ml.minX >= baseX + CHUNK_SIZE ||
          ml.maxZ < baseZ ||
          ml.minZ >= baseZ + CHUNK_SIZE
        ) {
          continue;
        }
      } else {
        const distToChunk = Math.hypot(baseX + 8 - lm.centerX, baseZ + 8 - lm.centerZ);
        if (distToChunk > lm.radius + 46) continue;
      }

      if (
        lm.centerX >= baseX &&
        lm.centerX < baseX + CHUNK_SIZE &&
        lm.centerZ >= baseZ &&
        lm.centerZ < baseZ + CHUNK_SIZE
      ) {
        landmarksInChunk.push(lm);
      }

      const kingdom = this.kingdoms.getKingdomById(lm.kingdomId) ?? this.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
      stampLandmarkIntoChunk(
        lm,
        kingdom,
        baseX,
        baseZ,
        this.seed,
        placeWorld,
        (wx, wz) => this.sampleColumn(wx, wz).height,
        getWorldVox
      );

      for (const l of lm.lanterns) {
        if (l.x >= baseX && l.x < baseX + CHUNK_SIZE && l.z >= baseZ && l.z < baseZ + CHUNK_SIZE) {
          lanterns.push(l);
        }
      }
      for (const c of lm.chimneys) {
        if (c.x >= baseX && c.x < baseX + CHUNK_SIZE && c.z >= baseZ && c.z < baseZ + CHUNK_SIZE) {
          chimneys.push(c);
        }
      }
      if (lm.windmill) {
        const w = lm.windmill;
        if (w.x >= baseX && w.x < baseX + CHUNK_SIZE && w.z >= baseZ && w.z < baseZ + CHUNK_SIZE) {
          windmills.push(w);
        }
      }
    }

    // 3. Stamp richly varied procedural trees & fallen woodland logs (alternating sunlit clearings & cozy bosquets)
    const treeMargin = 7;
    for (let wz = baseZ - treeMargin; wz < baseZ + CHUNK_SIZE + treeMargin; wz++) {
      for (let wx = baseX - treeMargin; wx < baseX + CHUNK_SIZE + treeMargin; wx++) {
        if ((wx & 1) === 0 && (wz & 1) === 0) continue;

        const treeRoll = hash2D(wx, wz, this.seed + 404);
        if (treeRoll < 0.926) continue;

        const col = this.sampleColumn(wx, wz);
        if (col.height <= SEA_LEVEL + 2 || col.height > 84) continue;
        if (col.waterLevel > col.terrainHeight || col.waterfallTopY > 0 || col.alpineLakeFactor > 0.05) continue;
        if (col.biome === BiomeId.OPEN_SEA) continue;
        // Keep tree trunks, fallen logs, and wide canopies well clear of every road & bridge!
        if (col.landmarkBlend > 0.22 || col.onRoad || this.landmarks.isNearRoad(wx, wz, 4.8)) continue;
        if (col.riverFactor > 0.34) continue;

        const hCheck = this.sampleColumn(wx + 1, wz).height;
        const hCheck2 = this.sampleColumn(wx, wz + 1).height;
        const localSlope = Math.max(Math.abs(col.height - hCheck), Math.abs(col.height - hCheck2));
        if (localSlope >= 3) continue;

        // Multi-scale 2D grove/clearing field: broad open glades (~60m) + intimate bosquets (~22m)
        const clearingWave = this.detailNoise.noise2D(wx * 0.017 + 131.4, wz * 0.017 - 87.2);
        const copseWave = this.detailNoise.noise2D(wx * 0.044 - 49.7, wz * 0.044 + 63.1);
        const groveFactor = Math.max(
          0,
          Math.min(1, 0.5 + clearingWave * 0.36 + copseWave * 0.28)
        );

        const treeBiome =
          col.biome === BiomeId.COASTAL_SHORE ? BiomeId.GRASSY_PLAINS : col.biome;
        const cand = pickTreeForBiome(
          treeBiome,
          wx,
          wz,
          col.height,
          col.riverFactor,
          this.seed,
          groveFactor
        );
        if (!cand) continue;

        if (
          (col.biome === BiomeId.DENSE_FOREST || col.biome === BiomeId.PINE_TAIGA) &&
          treeRoll > 0.946 &&
          treeRoll < 0.9495 &&
          localSlope === 0
        ) {
          stampFallenLog(
            wx,
            col.height + 1,
            wz,
            col.biome === BiomeId.PINE_TAIGA,
            this.seed,
            placeWorld
          );
          continue;
        }

        if (treeRoll < cand.densityThreshold) continue;

        // Deterministic local trunk-spacing filter: avoids overlapping trunks while letting bosquets stay cozy
        let blockedByCloserTree = false;
        const spacingR = cand.minSpacing;
        for (let oz = -spacingR; oz <= spacingR && !blockedByCloserTree; oz++) {
          for (let ox = -spacingR; ox <= spacingR; ox++) {
            if (ox === 0 && oz === 0) continue;
            if (ox * ox + oz * oz > spacingR * spacingR) continue;
            const nx = wx + ox;
            const nz = wz + oz;
            if ((nx & 1) === 0 && (nz & 1) === 0) continue;
            const nRoll = hash2D(nx, nz, this.seed + 404);
            if (nRoll > treeRoll && nRoll >= cand.densityThreshold) {
              blockedByCloserTree = true;
              break;
            }
          }
        }
        if (blockedByCloserTree) continue;

        if (this.isCaveCarved(wx, col.height, wz, col.height, col.landmarkBlend)) continue;

        stampVariedTree(wx, col.height + 1, wz, cand.species, this.seed, placeWorld, groveFactor);
      }
    }

    // 4. Sculpted biome-tailored ground flora (strictly off roads & shoulders)
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const col = columns[lx + lz * CHUNK_SIZE];
        if (
          col.height <= SEA_LEVEL + 1 ||
          col.height > 82 ||
          col.waterLevel > col.terrainHeight ||
          col.waterfallTopY > 0 ||
          col.alpineLakeFactor > 0.05 ||
          col.biome === BiomeId.OPEN_SEA ||
          col.landmarkBlend > 0.48 ||
          col.onRoad ||
          this.landmarks.isNearRoad(wx, wz, 1.4)
        ) {
          continue;
        }

        const surface = getVox(lx, col.height, lz) as VoxelId;
        if (getVox(lx, col.height + 1, lz) !== VoxelId.AIR) continue;

        const patchNoise = this.detailNoise.noise2D(wx * 0.065 + 41, wz * 0.065 - 23);
        const floraBiome =
          col.biome === BiomeId.COASTAL_SHORE ? BiomeId.GRASSY_PLAINS : col.biome;
        const plant = pickGroundPlantForColumn(
          floraBiome,
          surface,
          wx,
          wz,
          col.riverFactor,
          patchNoise,
          this.seed
        );
        if (plant !== null) {
          setVox(lx, col.height + 1, lz, plant);
        }
      }
    }

    // 4b. Guaranteed road & bridge overhead corridor clearance: trim any stray overhanging branches,
    // canopies, trunks, cacti, bamboo, bushes, or ground vegetation up to 7m above the road deck!
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const col = columns[lx + lz * CHUNK_SIZE];
        if (!col.onRoad) continue;
        const roadDeckY = col.height <= SEA_LEVEL ? SEA_LEVEL + 1 : col.height;
        const maxClearY = Math.min(CHUNK_HEIGHT - 1, roadDeckY + 7);
        for (let y = roadDeckY + 1; y <= maxClearY; y++) {
          const v = getVox(lx, y, lz) as VoxelId;
          if (v === VoxelId.AIR) continue;
          if (
            isVoxelWood(v) ||
            isVoxelLeaf(v) ||
            isVoxelPlant(v) ||
            v === VoxelId.CACTUS ||
            v === VoxelId.BAMBOO
          ) {
            setVox(lx, y, lz, VoxelId.AIR);
          }
        }
      }
    }

    return {
      cx,
      cz,
      voxels,
      tints,
      surfaceHeights,
      maxY,
      lanterns,
      chimneys,
      windmills,
      waterfalls,
      landmarksInChunk,
    };
  }
}
