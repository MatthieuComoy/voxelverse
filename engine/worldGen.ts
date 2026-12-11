import { CHUNK_HEIGHT, CHUNK_SIZE, SEA_LEVEL } from '../constants';
import {
  BiomeId,
  ChimneyAnchor,
  LandmarkDescriptor,
  LanternAnchor,
  TerrainColumnSample,
  VoxelId,
  WindmillBlueprint,
} from '../types';
import { KingdomRegistry } from './kingdoms';
import { LandmarkRegistry, RawTerrainQuery } from './landmarks';
import { hash2D, hash3D, SeededNoise, smoothstep } from './noise';
import { RegionRegistry } from './regions';
import { stampLandmarkIntoChunk } from './structureStamper';
import {
  pickGroundPlantForColumn,
  pickTreeForBiome,
  stampFallenLog,
  stampVariedTree,
} from './vegetation';

export interface GeneratedChunkData {
  cx: number;
  cz: number;
  voxels: Uint8Array;
  tints: Uint8Array;
  lanterns: LanternAnchor[];
  chimneys: ChimneyAnchor[];
  windmills: WindmillBlueprint[];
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

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.noise = new SeededNoise(this.seed);
    this.detailNoise = new SeededNoise(this.seed + 7919);
    this.caveNoise = new SeededNoise(this.seed + 31337);
    this.climateNoise = new SeededNoise(this.seed + 52127);
    this.continentNoise = new SeededNoise(this.seed + 69421);

    // Deterministic coastal bay azimuth ~620m from origin so exploring reveals a sunlit sea & fishing coast!
    const bayAng = hash2D(17, 41, this.seed + 881) * Math.PI * 2;
    this.spawnBayDirX = Math.cos(bayAng);
    this.spawnBayDirZ = Math.sin(bayAng);

    this.kingdoms = new KingdomRegistry(this.seed);
    this.landmarks = new LandmarkRegistry(
      this.seed,
      (x, z) => this.sampleRawTerrain(x, z),
      this.kingdoms
    );
    this.regions = new RegionRegistry(
      this.seed,
      (x, z) => this.sampleColumn(x, z).biome,
      this.kingdoms
    );
  }

  private sampleClimate(x: number, z: number): {
    temperature: number;
    moisture: number;
    groveMask: number;
  } {
    const cWarpX = this.climateNoise.fbm2D(x * 0.002 + 31, z * 0.002 - 17, 2) * 26;
    const cWarpZ = this.climateNoise.fbm2D(x * 0.002 - 47, z * 0.002 + 29, 2) * 26;
    const cx = x + cWarpX;
    const cz = z + cWarpZ;

    // Broad organic macro-biome patches (~180-280 blocks wide)
    const temperature = this.climateNoise.fbm2D(cx * 0.0031 + 140, cz * 0.0031 - 95, 2);
    const moisture = this.detailNoise.fbm2D(cx * 0.0033 + 210, cz * 0.0033 - 150, 2);
    const groveMask = this.climateNoise.fbm2D(cx * 0.0046 - 220, cz * 0.0046 + 185, 2);
    return { temperature, moisture, groveMask };
  }

  public sampleRawTerrain(x: number, z: number): RawTerrainQuery {
    const warpX = this.noise.fbm2D(x * 0.0022 + 12.4, z * 0.0022 - 8.1, 2) * 34;
    const warpZ = this.noise.fbm2D(x * 0.0022 - 19.7, z * 0.0022 + 23.2, 2) * 34;
    const wx = x + warpX;
    const wz = z + warpZ;

    // 1. Macro Continental Shelf with true Seas, Sheltered Bays & Coastal Peninsulas
    const macroCont = this.continentNoise.fbm2D(wx * 0.00056 + 73, wz * 0.00056 - 41, 3);
    const bayCarve = this.detailNoise.fbm2D(wx * 0.0017 - 19, wz * 0.0017 + 67, 2) * 0.24;

    // Guarantee lush habitable mainland near origin (0,0) plus an inviting sea bay ~650m away!
    const distOrigin = Math.hypot(x, z);
    const spawnLandLift = 0.44 * (1 - smoothstep(260, 760, distOrigin));
    const bayCenterX = this.spawnBayDirX * 720;
    const bayCenterZ = this.spawnBayDirZ * 720;
    const distBay = Math.hypot(x - bayCenterX, z - bayCenterZ);
    const spawnBayCarve = 0.56 * (1 - smoothstep(130, 390, distBay));

    const continentVal = macroCont + bayCarve + spawnLandLift - spawnBayCarve;

    // seaFactor: 0 inland -> 0.01..0.5 coastal bay/shelf -> 0.5..1.0 deep open sea
    const seaFactor = smoothstep(0.05, -0.26, continentVal);
    // coastFactor: peaks sharply along shorelines, beaches & sheltered bays!
    const coastFactor =
      1 - Math.min(1, Math.abs(continentVal - 0.025) / 0.13);

    const continent = this.noise.fbm2D(wx * 0.0018, wz * 0.0018, 3);
    const rolling = this.detailNoise.fbm2D(x * 0.0082, z * 0.0082, 3);
    const micro = this.detailNoise.noise2D(x * 0.028, z * 0.028) * 1.3;

    // 2. Dramatic rocky mountain chains & alpine peaks (taper gracefully toward oceans, with occasional sea cliffs)
    const mountainMaskRaw = this.noise.fbm2D(wx * 0.0025 + 50, wz * 0.0025 - 50, 2);
    const mountainMask =
      smoothstep(0.05, 0.40, mountainMaskRaw) * (1 - smoothstep(0.12, 0.55, seaFactor));
    const ridge = this.noise.ridged2D(wx * 0.0048 + 10, wz * 0.0048 - 10, 4);
    const crag = this.detailNoise.ridged2D(x * 0.015 - 40, z * 0.015 + 30, 2);

    // 3. Climate-informed landform shaping: wide fertile plains, rolling forests, terraced savannas
    const { temperature, moisture } = this.sampleClimate(x, z);
    const isPlainsMask =
      (1 - smoothstep(0.0, 0.25, mountainMask)) *
      (1 - smoothstep(-0.04, 0.14, moisture)) *
      (1 - smoothstep(0.18, 0.34, temperature));
    const isSavannaMask =
      (1 - smoothstep(0.06, 0.28, mountainMask)) *
      smoothstep(0.18, 0.34, temperature) *
      (1 - smoothstep(-0.18, 0.04, moisture));

    const hillAmp = 8.4 * (1 - isPlainsMask * 0.54) * (1 - coastFactor * 0.35);
    let h = SEA_LEVEL + 6.4 + continent * 12.8 + rolling * hillAmp + micro;

    if (isSavannaMask > 0.01 && seaFactor < 0.1) {
      const plateauTarget = SEA_LEVEL + 13.5 + rolling * 2.2;
      h = h * (1 - isSavannaMask * 0.65) + plateauTarget * (isSavannaMask * 0.65);
    }

    const mountainBoost = mountainMask * (13 + Math.pow(ridge, 1.32) * 62 + crag * 5.5);
    h += mountainBoost;

    // 4. Winding turquoise freshwater rivers carving inland valleys & widening into coastal estuaries!
    const riverNoise = this.noise.fbm2D(wx * 0.0026 - 120, wz * 0.0026 + 85, 3);
    const riverDist = Math.abs(riverNoise);
    const estuaryWidening = 1 + coastFactor * 0.65;
    const rawRiver = 1 - smoothstep(0.012 * estuaryWidening, 0.052 * estuaryWidening, riverDist);
    const riverFactor =
      rawRiver *
      (1 - smoothstep(0.26, 0.56, mountainMask)) *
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
          (0.55 + isPlainsMask * 0.35 + riverFactor * 0.45 - Math.abs(temperature) * 0.45)
      )
    );

    return {
      rawHeight: Math.max(6, Math.min(CHUNK_HEIGHT - 14, h)),
      riverFactor,
      seaFactor,
      coastFactor,
      mountainFactor: mountainMask * Math.min(1, ridge * 0.9 + crag * 0.2),
      moisture,
      temperature,
      fertility,
    };
  }

  public sampleColumn(x: number, z: number): TerrainColumnSample {
    const raw = this.sampleRawTerrain(x, z);
    const { blend, landmark } = this.landmarks.sampleLandmarkInfluence(x, z);

    let finalH = raw.rawHeight;
    if (landmark && blend > 0.001) {
      finalH = raw.rawHeight * (1 - blend) + landmark.baseY * blend;
    }

    const height = Math.round(finalH);
    const { temperature, moisture, groveMask } = this.sampleClimate(x, z);
    const autumnFactor = smoothstep(0.16, 0.36, groveMask);

    let biome: BiomeId = BiomeId.GRASSY_PLAINS;
    if (raw.seaFactor > 0.42 && height <= SEA_LEVEL) {
      biome = BiomeId.OPEN_SEA;
    } else if ((raw.seaFactor > 0.08 || raw.coastFactor > 0.48) && height <= SEA_LEVEL + 5) {
      biome = BiomeId.COASTAL_SHORE;
    } else if (height >= 66) {
      biome = BiomeId.ALPINE_PEAKS;
    } else if (height >= 45 || raw.mountainFactor > 0.38) {
      biome = BiomeId.ROCKY_MOUNTAINS;
    } else if (raw.riverFactor > 0.22 || height <= SEA_LEVEL) {
      biome = BiomeId.RIVER_VALLEY;
    } else if (temperature > 0.22 && moisture < -0.02) {
      biome = BiomeId.SUNBAKED_SAVANNA;
    } else if (temperature < -0.18 && moisture > -0.08) {
      biome = BiomeId.PINE_TAIGA;
    } else if (groveMask < -0.26 && temperature > -0.12 && moisture > -0.1) {
      biome = BiomeId.BLOSSOM_GROVE;
    } else if (autumnFactor > 0.45 && moisture > -0.14) {
      biome = BiomeId.AUTUMN_WOODS;
    } else if (moisture > 0.06) {
      biome = BiomeId.DENSE_FOREST;
    } else {
      biome = BiomeId.GRASSY_PLAINS;
    }

    let onRoad = false;
    let roadTier: 'royal' | 'country' | null = null;
    if (blend < 0.35 && height < 62 && raw.seaFactor < 0.32) {
      const roadSample = this.landmarks.sampleRoadAt(x, z);
      onRoad = roadSample.onRoad;
      roadTier = roadSample.tier;
    }

    return {
      height,
      rawHeight: raw.rawHeight,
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

    // Broad regional cave mask so most countryside hills & meadows stay unbroken
    const caveRegion = this.caveNoise.noise2D(x * 0.0085 - 50.2, z * 0.0085 + 50.7);
    if (caveRegion < 0.14) return false;

    const n1 = this.caveNoise.noise3D(x * 0.042, y * 0.056, z * 0.042);
    const n2 = this.caveNoise.noise3D(x * 0.042 + 71.3, y * 0.056 - 29.7, z * 0.042 + 43.1);

    const tunnel = n1 * n1 + n2 * n2;
    const chamber = this.caveNoise.noise3D(x * 0.024 - 18.2, y * 0.032 + 11.4, z * 0.024 + 9.8);

    const depth = surfaceY - y;
    const nearSurfaceGuard = smoothstep(3, 8, depth);

    const threshold = depth < 6 ? 0.009 * nearSurfaceGuard : 0.018;
    if (tunnel < threshold && y > SEA_LEVEL + 1) return true;
    if (chamber > 0.62 && depth >= 7 && y > 8 && y < surfaceY - 5) return true;

    return false;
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
    const landmarksInChunk: LandmarkDescriptor[] = [];

    const setVox = (lx: number, y: number, lz: number, id: VoxelId, tintByte = 0) => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) {
        return;
      }
      const idx = lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;
      voxels[idx] = id;
      tints[idx] = tintByte;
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

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const col = this.sampleColumn(wx, wz);
        const idx = lx + lz * CHUNK_SIZE;
        columns[idx] = col;
        heightGrid[idx] = col.height;
      }
    }

    // 1. Base volumetric terrain, coastal beaches & sea cliffs, stratified peaks, rivers, caves, royal & country roads
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const idx = lx + lz * CHUNK_SIZE;
        const col = columns[idx];
        const surfaceY = col.height;

        const hL = lx > 0 ? heightGrid[idx - 1] : this.sampleColumn(wx - 1, wz).height;
        const hR = lx < CHUNK_SIZE - 1 ? heightGrid[idx + 1] : this.sampleColumn(wx + 1, wz).height;
        const hD = lz > 0 ? heightGrid[idx - CHUNK_SIZE] : this.sampleColumn(wx, wz - 1).height;
        const hU =
          lz < CHUNK_SIZE - 1
            ? heightGrid[idx + CHUNK_SIZE]
            : this.sampleColumn(wx, wz + 1).height;
        const slope = Math.max(
          Math.abs(surfaceY - hL),
          Math.abs(surfaceY - hR),
          Math.abs(surfaceY - hD),
          Math.abs(surfaceY - hU)
        );

        const patchVal = this.detailNoise.noise2D(wx * 0.075, wz * 0.075);
        const maxFill = Math.max(surfaceY, SEA_LEVEL);

        for (let y = 0; y <= maxFill; y++) {
          if (y <= surfaceY) {
            if (this.isCaveCarved(wx, y, wz, surfaceY, col.landmarkBlend)) {
              setVox(lx, y, lz, VoxelId.AIR);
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
              } else if (surfaceY <= SEA_LEVEL + 2 && col.landmarkBlend < 0.4) {
                if (slope >= 2 && col.coastFactor > 0.25) {
                  mat = VoxelId.COASTAL_ROCK;
                } else {
                  mat =
                    hash2D(wx, wz, this.seed + 77) > 0.84 ? VoxelId.PATH_GRAVEL : VoxelId.SAND;
                }
              } else if (surfaceY >= 66 + Math.floor(hash2D(wx, wz, this.seed + 5) * 4)) {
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
                mat = slope >= 2 ? VoxelId.CLIFF_STONE : VoxelId.SNOW;
              } else if (col.biome === BiomeId.ROCKY_MOUNTAINS) {
                if (surfaceY > 56 || slope >= 2) {
                  mat = patchVal > 0.15 ? VoxelId.ROCKY_SCREE : VoxelId.STONE;
                } else if (patchVal > 0.02) {
                  mat = VoxelId.ROCKY_SCREE;
                } else {
                  mat = VoxelId.GRASS;
                }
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
              if (surfaceY <= SEA_LEVEL + 2) {
                mat = VoxelId.SAND;
              } else if (
                slope >= 2 ||
                surfaceY > 52 ||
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
          } else if (y <= SEA_LEVEL) {
            setVox(lx, y, lz, VoxelId.WATER);
          }
        }

        // Bridges whenever a Royal Highway (stone bridge) or Country Lane (wooden footbridge) crosses a river!
        if (col.onRoad && surfaceY <= SEA_LEVEL) {
          const bridgeY = SEA_LEVEL + 1;
          const deckMat = col.roadTier === 'royal' ? VoxelId.STONE_BRICK : VoxelId.PLANK;
          const postMat = col.roadTier === 'royal' ? VoxelId.STONE_BRICK : VoxelId.WOOD_OAK;
          setVox(lx, bridgeY, lz, deckMat);
          if ((wx + wz) % 4 === 0) {
            for (let py = surfaceY; py < bridgeY; py++) {
              setVox(lx, py, lz, postMat);
            }
          }
          const edgeL = !this.landmarks.isPointOnRoad(wx - 1, wz);
          const edgeR = !this.landmarks.isPointOnRoad(wx + 1, wz);
          const edgeU = !this.landmarks.isPointOnRoad(wx, wz - 1);
          const edgeD = !this.landmarks.isPointOnRoad(wx, wz + 1);
          if (edgeL || edgeR || edgeU || edgeD) {
            setVox(lx, bridgeY + 1, lz, col.roadTier === 'royal' ? VoxelId.STONE_BRICK : VoxelId.FENCE_WOOD);
          }
        }

        // Cave interior glowing moss & crystals
        for (let y = 7; y < surfaceY - 3; y++) {
          if (getVox(lx, y, lz) === VoxelId.AIR && getVox(lx, y - 1, lz) === VoxelId.STONE) {
            const r = hash3D(wx, y, wz, this.seed + 909);
            if (r > 0.968) {
              setVox(lx, y - 1, lz, VoxelId.GLOW_MOSS);
            } else if (r > 0.961) {
              setVox(lx, y, lz, VoxelId.CRYSTAL);
            }
          }
        }
      }
    }

    // 2. Stamp nearby procedural Landmarks (Capitals, Cities, Ports, Villages, Castles, Farms, Ruins)
    const nearbyLandmarks = this.landmarks.getNearbyLandmarks(baseX + 8, baseZ + 8, 1);
    for (const lm of nearbyLandmarks) {
      const distToChunk = Math.hypot(baseX + 8 - lm.centerX, baseZ + 8 - lm.centerZ);
      if (distToChunk > lm.radius + 46) continue;

      if (
        lm.centerX >= baseX &&
        lm.centerX < baseX + CHUNK_SIZE &&
        lm.centerZ >= baseZ &&
        lm.centerZ < baseZ + CHUNK_SIZE
      ) {
        landmarksInChunk.push(lm);
      }

      const kingdom = this.kingdoms.getKingdomById(lm.kingdomId) ?? this.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
      stampLandmarkIntoChunk(lm, kingdom, baseX, baseZ, this.seed, placeWorld, (wx, wz) =>
        this.sampleColumn(wx, wz).height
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

    // 3. Stamp richly varied procedural trees & fallen woodland logs (respecting sandy beaches & seas)
    const treeMargin = 6;
    for (let wz = baseZ - treeMargin; wz < baseZ + CHUNK_SIZE + treeMargin; wz++) {
      for (let wx = baseX - treeMargin; wx < baseX + CHUNK_SIZE + treeMargin; wx++) {
        if ((wx & 1) === 0 && (wz & 1) === 0) continue;

        const treeRoll = hash2D(wx, wz, this.seed + 404);
        if (treeRoll < 0.946) continue;

        const col = this.sampleColumn(wx, wz);
        if (col.height <= SEA_LEVEL + 2 || col.height > 70) continue;
        if (col.biome === BiomeId.OPEN_SEA) continue;
        if (col.landmarkBlend > 0.22 || col.onRoad) continue;
        if (col.riverFactor > 0.34) continue;

        const hCheck = this.sampleColumn(wx + 1, wz).height;
        const hCheck2 = this.sampleColumn(wx, wz + 1).height;
        const localSlope = Math.max(Math.abs(col.height - hCheck), Math.abs(col.height - hCheck2));
        if (localSlope >= 3) continue;

        const treeBiome =
          col.biome === BiomeId.COASTAL_SHORE ? BiomeId.GRASSY_PLAINS : col.biome;
        const cand = pickTreeForBiome(
          treeBiome,
          wx,
          wz,
          col.height,
          col.riverFactor,
          this.seed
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
        if (this.isCaveCarved(wx, col.height, wz, col.height, col.landmarkBlend)) continue;

        stampVariedTree(wx, col.height + 1, wz, cand.species, this.seed, placeWorld);
      }
    }

    // 4. Sculpted biome-tailored ground flora
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const col = columns[lx + lz * CHUNK_SIZE];
        if (
          col.height <= SEA_LEVEL + 1 ||
          col.height > 68 ||
          col.biome === BiomeId.OPEN_SEA ||
          col.landmarkBlend > 0.48 ||
          col.onRoad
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

    return {
      cx,
      cz,
      voxels,
      tints,
      lanterns,
      chimneys,
      windmills,
      landmarksInChunk,
    };
  }
}
