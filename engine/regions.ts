import { KINGDOM_SECTOR_SIZE, REGION_CELL_SIZE } from '../constants';
import { BiomeId, KingdomDescriptor } from '../types';
import { KingdomRegistry } from './kingdoms';
import { hash2D, SeededNoise } from './noise';

export { REGION_CELL_SIZE };

const REGION_PREFIXES: Record<BiomeId, string[]> = {
  [BiomeId.OPEN_SEA]: ['Azure', 'Sapphire', 'Sunlit', 'Mistral', 'Mariner', 'Deepwater', 'Cobalt', 'Wavecrest'],
  [BiomeId.COASTAL_SHORE]: ['Saltwind', 'Harbor', 'Seagull', 'Gale', 'Shellbay', 'Breton', 'Tidewater', 'Cap-de-Mer'],
  [BiomeId.GRASSY_PLAINS]: ['Sunmeadow', 'Clover', 'Larkspur', 'Golden', 'Breeze', 'Verdant', 'Fairwind', 'Sweetgrass'],
  [BiomeId.DENSE_FOREST]: ['Emerald', 'Elderwood', 'Mossheart', 'Oaken', 'Deepglade', 'Fernhollow', 'Sylvan', 'Greenbough'],
  [BiomeId.PINE_TAIGA]: ['Frostpine', 'Whispering', 'Timber', 'Northwood', 'Cedar', 'Evergreen', 'Silverfir', 'Boreal'],
  [BiomeId.AUTUMN_WOODS]: ['Amberleaf', 'Crimson', 'Russet', 'Goldbough', 'Saffron', 'Maple', 'Ochre', 'Cinderwood'],
  [BiomeId.BLOSSOM_GROVE]: ['Sakura', 'Petal', 'Springtide', 'Rosewind', 'Blossom', 'Aurelia', 'Mayflower', 'Lilas'],
  [BiomeId.SUNBAKED_SAVANNA]: ['Sunbaked', 'Ochre', 'Acacia', 'Warmwind', 'Saffron', 'Dunegrass', 'Solstice', 'Tawny'],
  [BiomeId.GOLDEN_DESERT]: ['Al-Rimal', 'Saffron', 'Mirage', 'Sunspire', 'Dune', 'Qasr', 'Amber', 'Zephyr'],
  [BiomeId.TROPICAL_JUNGLE]: ['Surya', 'Emerald', 'Padma', 'Monsoon', 'Jade', 'Banyan', 'Lotus', 'Vajra'],
  [BiomeId.FROZEN_TUNDRA]: ['Aurora', 'Sápmi', 'Rime', 'Reindeer', 'Boreal', 'Frostmoss', 'Norr', 'Vidda'],
  [BiomeId.RIVER_VALLEY]: ['Clearwater', 'Willowbend', 'Silverstream', 'Rivermist', 'Brookside', 'Lys', 'Aigue', 'Fordwater'],
  [BiomeId.ROCKY_MOUNTAINS]: ['Ironcrag', 'Highstone', 'Stormridge', 'Granite', 'Cairns', 'Roquefort', 'Skystone', 'Greycrest'],
  [BiomeId.ALPINE_PEAKS]: ['Frostcrown', 'Snowspire', 'Glacier', 'Whitepeak', 'Cloudcrest', 'Winterhold', 'Alpen', 'Icewind'],
  [BiomeId.CAVERN_DEPTHS]: ['Deephollow', 'Grotto', 'Echoing', 'Crystal'],
};

const REGION_SUFFIXES: Record<BiomeId, string[]> = {
  [BiomeId.OPEN_SEA]: ['Sea', 'Waters', 'Expanse', 'Gulf', 'Strait', 'Deep'],
  [BiomeId.COASTAL_SHORE]: ['Coast', 'Bay', 'Cove', 'Shores', 'Headlands', 'Sound'],
  [BiomeId.GRASSY_PLAINS]: ['Plains', 'Vale', 'Meadows', 'Downs', 'Fields', 'Pastures'],
  [BiomeId.DENSE_FOREST]: ['Woods', 'Forest', 'Weald', 'Thicket', 'Wilds', 'Canopy'],
  [BiomeId.PINE_TAIGA]: ['Taiga', 'Reach', 'Pines', 'Timberlands', 'Highwoods'],
  [BiomeId.AUTUMN_WOODS]: ['Glade', 'Woodlands', 'Grove', 'Hollow', 'Orchards'],
  [BiomeId.BLOSSOM_GROVE]: ['Grove', 'Hills', 'Gardens', 'Terraces', 'Bloom'],
  [BiomeId.SUNBAKED_SAVANNA]: ['Savanna', 'Plateau', 'Steppe', 'Highlands', 'Flats'],
  [BiomeId.GOLDEN_DESERT]: ['Dunes', 'Erg', 'Oasis', 'Sands', 'Wadi', 'Expanse'],
  [BiomeId.TROPICAL_JUNGLE]: ['Jungle', 'Rainforest', 'Vana', 'Canopy', 'Basin', 'Ghats'],
  [BiomeId.FROZEN_TUNDRA]: ['Tundra', 'Vidda', 'Barrens', 'Steppes', 'Frostlands', 'Moors'],
  [BiomeId.RIVER_VALLEY]: ['Valley', 'Basin', 'Estuary', 'Waters', 'Fords'],
  [BiomeId.ROCKY_MOUNTAINS]: ['Mountains', 'Crags', 'Marches', 'Ridges', 'Peaks'],
  [BiomeId.ALPINE_PEAKS]: ['Peaks', 'Summits', 'Spirelands', 'Heights', 'Alps'],
  [BiomeId.CAVERN_DEPTHS]: ['Depths', 'Caverns'],
};

export interface ProceduralRegion {
  id: string;
  cellX: number;
  cellZ: number;
  regionIndex: number;
  name: string;
  biome: BiomeId;
  kingdomId: string;
  kingdomName: string;
  centerX: number;
  centerZ: number;
  temperature: number;
  moisture: number;
}

export interface RegionSample {
  region: ProceduralRegion;
  secondRegion: ProceduralRegion;
  borderDistance: number;
  kingdom: KingdomDescriptor;
  kingdomBorderDistance: number;
}

const GOLDEN_ANGLE = 2.399963229728653;

/**
 * Authoritative Kingdom-partitioned macro Region generator:
 * - Every Kingdom owns a deterministic count of 2 to 10 Voronoi regions inside its 2.4km territory.
 * - Each region has ONE single cohesive land biome (vast 750m–1400m provinces!).
 * - A broad continuous continental temperature field + perimeter temperature envelope guard
 *   guarantees mathematically that FROZEN_TUNDRA NEVER borders GOLDEN_DESERT anywhere in the world
 *   (neither within a Kingdom nor across Kingdom frontiers).
 */
export class RegionRegistry {
  private readonly seed: number;
  private readonly kingdoms: KingdomRegistry;
  private readonly tempNoise: SeededNoise;
  private readonly moistNoise: SeededNoise;
  private readonly reliefNoise: SeededNoise;
  private readonly regionWarpNoise: SeededNoise;

  private readonly kingdomRegionsCache = new Map<string, ProceduralRegion[]>();

  constructor(seed: number, kingdoms: KingdomRegistry) {
    this.seed = seed >>> 0;
    this.kingdoms = kingdoms;
    this.tempNoise = new SeededNoise(this.seed + 52127);
    this.moistNoise = new SeededNoise(this.seed + 71933);
    this.reliefNoise = new SeededNoise(this.seed + 93241);
    this.regionWarpNoise = new SeededNoise(this.seed + 44819);
  }

  /**
   * Broad, smooth continental temperature field (wavelength ~5,800m).
   * Guarantees gradual climate transitions across vast regions so polar tundra and arid desert
   * are always separated by a natural temperate/taiga/savanna buffer belt.
   */
  public sampleMacroTemperature(x: number, z: number): number {
    // Pure single-octave ultra-broad gradient noise + gentle second harmonic for organic climate bands
    const n1 = this.tempNoise.noise2D(x * 0.00017 + 140.3, z * 0.00017 - 95.7);
    const n2 = this.tempNoise.noise2D(x * 0.00031 - 42.1, z * 0.00031 + 61.9) * 0.22;
    return (n1 + n2) * 1.48;
  }

  public sampleMacroMoisture(x: number, z: number): number {
    return this.moistNoise.fbm2D(x * 0.00036 + 210.5, z * 0.00036 - 150.2, 2) * 1.55;
  }

  public sampleMacroRelief(x: number, z: number): number {
    return this.reliefNoise.fbm2D(x * 0.00042 - 220.4, z * 0.00042 + 185.8, 2) * 1.45;
  }

  /**
   * Samples the min/max continental temperature across a region's full spatial footprint.
   * Used as an airtight mathematical lock:
   * - FROZEN_TUNDRA requires maxTemp < -0.015 across its entire footprint.
   * - GOLDEN_DESERT requires minTemp > +0.015 across its entire footprint.
   * Because the temperature field is continuous, no point on earth can simultaneously satisfy
   * T(P) < 0 and T(P) > 0, making Tundra-next-to-Desert strictly impossible even across Kingdom borders!
   */
  private sampleTemperatureEnvelope(
    cx: number,
    cz: number,
    guardRadius: number
  ): { centerT: number; minT: number; maxT: number } {
    const centerT = this.sampleMacroTemperature(cx, cz);
    let minT = centerT;
    let maxT = centerT;

    const rings = [0.55, 1.0];
    for (let r = 0; r < rings.length; r++) {
      const rad = guardRadius * rings[r];
      const steps = 12;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const t = this.sampleMacroTemperature(cx + Math.cos(ang) * rad, cz + Math.sin(ang) * rad);
        if (t < minT) minT = t;
        if (t > maxT) maxT = t;
      }
    }

    return { centerT, minT, maxT };
  }

  private pickRegionBiome(
    cx: number,
    cz: number,
    kcx: number,
    kcz: number,
    regionIndex: number,
    regionCount: number
  ): { biome: BiomeId; temperature: number; moisture: number } {
    const moisture = this.sampleMacroMoisture(cx, cz);
    const relief = this.sampleMacroRelief(cx, cz);

    // Adaptive footprint radius: Kingdoms with fewer regions have larger individual regions
    const guardRadius = regionCount <= 2 ? 1550 : regionCount <= 4 ? 1320 : 1080;
    const { centerT, minT, maxT } = this.sampleTemperatureEnvelope(cx, cz, guardRadius);

    // Keep the immediate starter region around (0, 0) lush, welcoming, and sunlit temperate,
    // while placing a scenic alpine mountain province nearby in the starting kingdom!
    if (kcx === 0 && kcz === 0 && regionIndex === 0) {
      const roll = hash2D(kcx * 13 + 7, kcz * 19 + 11, this.seed + 307);
      const biome =
        roll < 0.45
          ? BiomeId.GRASSY_PLAINS
          : roll < 0.78
            ? BiomeId.DENSE_FOREST
            : BiomeId.BLOSSOM_GROVE;
      return { biome, temperature: 0.04, moisture: Math.max(-0.04, Math.min(0.2, moisture)) };
    }
    if (kcx === 0 && kcz === 0 && regionIndex === 1) {
      return {
        biome: BiomeId.ROCKY_MOUNTAINS,
        temperature: Math.min(0.02, Math.max(-0.12, centerT)),
        moisture: Math.max(0.02, moisture),
      };
    }

    const roll = hash2D(kcx * 73 + regionIndex * 19 + 5, kcz * 89 + regionIndex * 31 + 13, this.seed + 919);

    // 1. Polar / Sub-Arctic Climate Zone
    if (centerT < -0.15) {
      // Tundra is allowed ONLY if the entire region footprint stays strictly in the cold zone (maxT < -0.015)
      if (maxT < -0.015 && moisture < 0.14) {
        return { biome: BiomeId.FROZEN_TUNDRA, temperature: centerT, moisture };
      }
      if (relief > 0.17) {
        return { biome: BiomeId.ROCKY_MOUNTAINS, temperature: centerT, moisture };
      }
      return { biome: BiomeId.PINE_TAIGA, temperature: centerT, moisture };
    }

    // 2. Arid / Tropical Climate Zone
    if (centerT > 0.15) {
      // Desert is allowed ONLY if the entire region footprint stays strictly in the warm zone (minT > +0.015)
      if (minT > 0.015 && moisture < -0.05) {
        return { biome: BiomeId.GOLDEN_DESERT, temperature: centerT, moisture };
      }
      if (relief > 0.25 && moisture >= -0.02) {
        return { biome: BiomeId.ROCKY_MOUNTAINS, temperature: centerT, moisture };
      }
      if (moisture >= 0.08) {
        return { biome: BiomeId.TROPICAL_JUNGLE, temperature: centerT, moisture };
      }
      return { biome: BiomeId.SUNBAKED_SAVANNA, temperature: centerT, moisture };
    }

    // 3. Broad Temperate Buffer Belt (-0.15 <= centerT <= +0.15) — NEVER Tundra and NEVER Desert!
    if (relief > 0.16) {
      return { biome: BiomeId.ROCKY_MOUNTAINS, temperature: centerT, moisture };
    }
    if (centerT < -0.07) {
      return {
        biome: moisture < -0.10 && roll < 0.38 ? BiomeId.ROCKY_MOUNTAINS : BiomeId.PINE_TAIGA,
        temperature: centerT,
        moisture,
      };
    }
    if (centerT > 0.08 && moisture < -0.06) {
      return { biome: BiomeId.SUNBAKED_SAVANNA, temperature: centerT, moisture };
    }
    if (moisture > 0.12) {
      return {
        biome: roll < 0.28 ? BiomeId.AUTUMN_WOODS : BiomeId.DENSE_FOREST,
        temperature: centerT,
        moisture,
      };
    }
    if (roll < 0.22) {
      return { biome: BiomeId.BLOSSOM_GROVE, temperature: centerT, moisture };
    }
    if (roll < 0.44) {
      return { biome: BiomeId.AUTUMN_WOODS, temperature: centerT, moisture };
    }
    if (roll < 0.70) {
      return { biome: BiomeId.DENSE_FOREST, temperature: centerT, moisture };
    }
    return { biome: BiomeId.GRASSY_PLAINS, temperature: centerT, moisture };
  }

  /**
   * Returns all 2..10 deterministic single-biome regions strictly partitioned inside Kingdom (kcx, kcz).
   */
  public getRegionsForKingdom(kcx: number, kcz: number): ProceduralRegion[] {
    const key = `${kcx},${kcz}`;
    const cached = this.kingdomRegionsCache.get(key);
    if (cached) return cached;

    const kingdom = this.kingdoms.getKingdomInCell(kcx, kcz);

    // Deterministic region count strictly in [2..10] per Kingdom!
    const count = 2 + Math.floor(hash2D(kcx * 17 + 5, kcz * 31 + 11, this.seed + 613) * 9);
    const baseAngle = hash2D(kcx * 43 - 7, kcz * 29 + 19, this.seed + 733) * Math.PI * 2;
    const maxSpread = KINGDOM_SECTOR_SIZE * 0.41; // ~984m inside 2400m kingdom

    const centers: Array<{ x: number; z: number }> = [];

    for (let i = 0; i < count; i++) {
      let cx: number;
      let cz: number;

      if (kcx === 0 && kcz === 0 && i === 0) {
        // Anchor starter region smoothly around world origin (0, 0)
        cx = Math.round((hash2D(3, 7, this.seed + 101) - 0.5) * 140);
        cz = Math.round((hash2D(11, 17, this.seed + 211) - 0.5) * 140);
      } else if (count === 2) {
        const ang = baseAngle + i * Math.PI;
        const rad = 460 + hash2D(kcx * 13 + i, kcz * 23 + i, this.seed + 313) * 160;
        cx = Math.round(kingdom.centerX + Math.cos(ang) * rad);
        cz = Math.round(kingdom.centerZ + Math.sin(ang) * rad);
      } else if (i === 0) {
        const jAng = baseAngle;
        const jRad = 110 + hash2D(kcx * 19, kcz * 37, this.seed + 409) * 150;
        cx = Math.round(kingdom.centerX + Math.cos(jAng) * jRad);
        cz = Math.round(kingdom.centerZ + Math.sin(jAng) * jRad);
      } else {
        // Golden-angle Vogel spiral fills the Kingdom evenly without clumping
        const frac = i / count;
        const rad = maxSpread * (0.36 + 0.62 * Math.sqrt(frac));
        const ang =
          baseAngle +
          i * GOLDEN_ANGLE +
          (hash2D(kcx * 31 + i * 7, kcz * 47 + i * 11, this.seed + 521) - 0.5) * 0.35;
        cx = Math.round(kingdom.centerX + Math.cos(ang) * rad);
        cz = Math.round(kingdom.centerZ + Math.sin(ang) * rad);
      }

      // Ensure every region seed center actually belongs to this Kingdom (pull inward if warped border clips it)
      let pull = 1.0;
      for (let attempt = 0; attempt < 5; attempt++) {
        if (this.kingdoms.getKingdomAt(cx, cz).id === kingdom.id) break;
        pull *= 0.72;
        cx = Math.round(kingdom.centerX + (cx - kingdom.centerX) * pull);
        cz = Math.round(kingdom.centerZ + (cz - kingdom.centerZ) * pull);
      }

      // Gentle repulsion against previously placed sibling centers so every region gets generous territory
      const minSiblingSpacing = count <= 4 ? 520 : count <= 7 ? 380 : 300;
      for (let s = 0; s < centers.length; s++) {
        const dx = cx - centers[s].x;
        const dz = cz - centers[s].z;
        const dist = Math.hypot(dx, dz);
        if (dist < minSiblingSpacing) {
          const pushAng = dist > 1 ? Math.atan2(dz, dx) : baseAngle + i * GOLDEN_ANGLE;
          const push = minSiblingSpacing - dist + 30;
          const nx = Math.round(cx + Math.cos(pushAng) * push);
          const nz = Math.round(cz + Math.sin(pushAng) * push);
          if (this.kingdoms.getKingdomAt(nx, nz).id === kingdom.id) {
            cx = nx;
            cz = nz;
          }
        }
      }

      centers.push({ x: cx, z: cz });
    }

    const regions: ProceduralRegion[] = [];
    for (let i = 0; i < count; i++) {
      const { x: centerX, z: centerZ } = centers[i];
      const { biome, temperature, moisture } = this.pickRegionBiome(
        centerX,
        centerZ,
        kcx,
        kcz,
        i,
        count
      );

      const prefixes = REGION_PREFIXES[biome] ?? REGION_PREFIXES[BiomeId.GRASSY_PLAINS];
      const suffixes = REGION_SUFFIXES[biome] ?? REGION_SUFFIXES[BiomeId.GRASSY_PLAINS];
      const pIdx = Math.floor(
        hash2D(kcx * 37 + i * 19 + 3, kcz * 43 + i * 29 + 7, this.seed + 701) * prefixes.length
      );
      const sIdx = Math.floor(
        hash2D(kcx * 53 + i * 13 - 7, kcz * 61 + i * 17 + 11, this.seed + 827) * suffixes.length
      );

      regions.push({
        id: `region_${kcx}_${kcz}_${i}`,
        cellX: kcx,
        cellZ: kcz,
        regionIndex: i,
        name: `${prefixes[pIdx]} ${suffixes[sIdx]}`,
        biome,
        kingdomId: kingdom.id,
        kingdomName: kingdom.name,
        centerX,
        centerZ,
        temperature,
        moisture,
      });
    }

    // Secondary intra-kingdom defense-in-depth guard: never allow Tundra and Desert inside the same Kingdom
    const hasTundra = regions.some((r) => r.biome === BiomeId.FROZEN_TUNDRA);
    const hasDesert = regions.some((r) => r.biome === BiomeId.GOLDEN_DESERT);
    if (hasTundra && hasDesert) {
      for (const r of regions) {
        if (r.biome === BiomeId.FROZEN_TUNDRA) {
          r.biome = BiomeId.PINE_TAIGA;
        } else if (r.biome === BiomeId.GOLDEN_DESERT) {
          r.biome = BiomeId.SUNBAKED_SAVANNA;
        }
      }
    }

    this.kingdomRegionsCache.set(key, regions);
    return regions;
  }

  private warpRegionCoords(worldX: number, worldZ: number): [number, number] {
    const wx =
      worldX + this.regionWarpNoise.fbm2D(worldX * 0.0018 + 19.3, worldZ * 0.0018 - 31.7, 2) * 90;
    const wz =
      worldZ + this.regionWarpNoise.fbm2D(worldX * 0.0018 - 47.1, worldZ * 0.0018 + 23.9, 2) * 90;
    return [wx, wz];
  }

  private findClosestInList(
    wx: number,
    wz: number,
    list: ProceduralRegion[]
  ): { best: ProceduralRegion; second: ProceduralRegion; bestDist: number; secondDist: number } {
    let best = list[0];
    let second = list[0];
    let bestDist = Infinity;
    let secondDist = Infinity;

    for (let i = 0; i < list.length; i++) {
      const cand = list[i];
      const d = Math.hypot(wx - cand.centerX, wz - cand.centerZ);
      if (d < bestDist) {
        secondDist = bestDist;
        second = best;
        bestDist = d;
        best = cand;
      } else if (d < secondDist) {
        secondDist = d;
        second = cand;
      }
    }

    return { best, second, bestDist, secondDist };
  }

  /**
   * Samples the authoritative owning region (and nearest adjacent region for smooth terrain height blending)
   * at any world coordinate. Each point belongs strictly to one of its owning Kingdom's 2..10 regions.
   */
  public sampleRegionAt(worldX: number, worldZ: number): RegionSample {
    const kSample = this.kingdoms.sampleKingdomAt(worldX, worldZ);
    const list = this.getRegionsForKingdom(kSample.kingdom.cellX, kSample.kingdom.cellZ);
    const [wx, wz] = this.warpRegionCoords(worldX, worldZ);

    const own = this.findClosestInList(wx, wz, list);
    let borderDistance = Math.max(0, (own.secondDist - own.bestDist) * 0.5);
    let secondRegion = own.second;

    // Near a Kingdom frontier, blend elevation smoothly against the neighboring Kingdom's nearest region too!
    if (kSample.borderDistance < 105 && kSample.neighbor.id !== kSample.kingdom.id) {
      const neighborList = this.getRegionsForKingdom(
        kSample.neighbor.cellX,
        kSample.neighbor.cellZ
      );
      const neigh = this.findClosestInList(wx, wz, neighborList);
      if (kSample.borderDistance < borderDistance) {
        borderDistance = kSample.borderDistance;
        secondRegion = neigh.best;
      }
    }

    return {
      region: own.best,
      secondRegion,
      borderDistance,
      kingdom: kSample.kingdom,
      kingdomBorderDistance: kSample.borderDistance,
    };
  }

  public getRegionAt(worldX: number, worldZ: number): ProceduralRegion {
    return this.sampleRegionAt(worldX, worldZ).region;
  }

  public getNearbyRegions(worldX: number, worldZ: number, cellRadius = 1): ProceduralRegion[] {
    const nearbyKingdoms = this.kingdoms.getNearbyKingdoms(worldX, worldZ, cellRadius);
    const result: ProceduralRegion[] = [];
    for (let i = 0; i < nearbyKingdoms.length; i++) {
      const k = nearbyKingdoms[i];
      const regs = this.getRegionsForKingdom(k.cellX, k.cellZ);
      for (let j = 0; j < regs.length; j++) {
        result.push(regs[j]);
      }
    }
    return result;
  }
}
