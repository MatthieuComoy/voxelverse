import { REGION_CELL_SIZE } from '../constants';
import { BiomeId, KingdomDescriptor } from '../types';
import { KingdomRegistry } from './kingdoms';
import { hash2D } from './noise';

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
  [BiomeId.RIVER_VALLEY]: ['Valley', 'Basin', 'Estuary', 'Waters', 'Fords'],
  [BiomeId.ROCKY_MOUNTAINS]: ['Mountains', 'Crags', 'Marches', 'Ridges', 'Peaks'],
  [BiomeId.ALPINE_PEAKS]: ['Peaks', 'Summits', 'Spirelands', 'Heights', 'Alps'],
  [BiomeId.CAVERN_DEPTHS]: ['Depths', 'Caverns'],
};

export interface ProceduralRegion {
  id: string;
  cellX: number;
  cellZ: number;
  name: string;
  biome: BiomeId;
  kingdomId: string;
  kingdomName: string;
  centerX: number;
  centerZ: number;
}

/**
 * Generates deterministic Cube World-style macro provinces (~460m across),
 * grouped into vast multi-region Kingdoms (5–8 regions per Kingdom).
 */
export class RegionRegistry {
  private readonly seed: number;
  private readonly cache = new Map<string, ProceduralRegion>();
  private readonly sampleBiome: (x: number, z: number) => BiomeId;
  private readonly kingdoms: KingdomRegistry;

  constructor(
    seed: number,
    sampleBiome: (x: number, z: number) => BiomeId,
    kingdoms: KingdomRegistry
  ) {
    this.seed = seed;
    this.sampleBiome = sampleBiome;
    this.kingdoms = kingdoms;
  }

  public getRegionInCell(cellX: number, cellZ: number): ProceduralRegion {
    const key = `${cellX},${cellZ}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const jitterX = (hash2D(cellX * 17 + 3, cellZ * 23 + 7, this.seed + 411) - 0.5) * 120;
    const jitterZ = (hash2D(cellX * 29 - 5, cellZ * 13 + 11, this.seed + 523) - 0.5) * 120;
    const centerX = Math.round((cellX + 0.5) * REGION_CELL_SIZE + jitterX);
    const centerZ = Math.round((cellZ + 0.5) * REGION_CELL_SIZE + jitterZ);

    // Sample a 3x3 grid inside the region to determine its dominant biome (including coastal & ocean waters)
    const counts = new Map<BiomeId, number>();
    let dominant: BiomeId = BiomeId.GRASSY_PLAINS;
    let bestCount = 0;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const b = this.sampleBiome(centerX + dx * 105, centerZ + dz * 105);
        const c = (counts.get(b) ?? 0) + 1;
        counts.set(b, c);
        if (c > bestCount) {
          bestCount = c;
          dominant = b;
        }
      }
    }

    const owner: KingdomDescriptor = this.kingdoms.getKingdomAt(centerX, centerZ);
    const prefixes = REGION_PREFIXES[dominant] ?? REGION_PREFIXES[BiomeId.GRASSY_PLAINS];
    const suffixes = REGION_SUFFIXES[dominant] ?? REGION_SUFFIXES[BiomeId.GRASSY_PLAINS];
    const pIdx = Math.floor(
      hash2D(cellX * 37 + 19, cellZ * 43 + 29, this.seed + 701) * prefixes.length
    );
    const sIdx = Math.floor(
      hash2D(cellX * 53 - 7, cellZ * 61 + 13, this.seed + 827) * suffixes.length
    );

    const region: ProceduralRegion = {
      id: `region_${cellX}_${cellZ}`,
      cellX,
      cellZ,
      name: `${prefixes[pIdx]} ${suffixes[sIdx]}`,
      biome: dominant,
      kingdomId: owner.id,
      kingdomName: dominant === BiomeId.OPEN_SEA ? 'Uncharted Waters' : owner.name,
      centerX,
      centerZ,
    };

    this.cache.set(key, region);
    return region;
  }

  public getRegionAt(worldX: number, worldZ: number): ProceduralRegion {
    const cx = Math.floor(worldX / REGION_CELL_SIZE);
    const cz = Math.floor(worldZ / REGION_CELL_SIZE);

    let best = this.getRegionInCell(cx, cz);
    let bestDist = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cand = this.getRegionInCell(cx + dx, cz + dz);
        const d = Math.hypot(worldX - cand.centerX, worldZ - cand.centerZ);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
    }
    return best;
  }

  public getNearbyRegions(worldX: number, worldZ: number, cellRadius = 1): ProceduralRegion[] {
    const cx = Math.floor(worldX / REGION_CELL_SIZE);
    const cz = Math.floor(worldZ / REGION_CELL_SIZE);
    const list: ProceduralRegion[] = [];
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      for (let dz = -cellRadius; dz <= cellRadius; dz++) {
        list.push(this.getRegionInCell(cx + dx, cz + dz));
      }
    }
    return list;
  }
}
