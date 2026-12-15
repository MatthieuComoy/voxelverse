import { HERALDRY_PALETTES, KINGDOM_SECTOR_SIZE } from '../constants';
import {
  FlagEmblem,
  FlagPattern,
  KingdomArchitecturalTheme,
  KingdomCrestData,
  KingdomDescriptor,
  VoxelId,
} from '../types';
import { hash2D, SeededNoise } from './noise';

const REALM_TITLES = [
  'Kingdom of',
  'Grand Duchy of',
  'Crown of',
  'Realm of',
  'Principality of',
  'Marches of',
  'Freehold of',
  'Sovereignty of',
];

const REALM_ROOTS_A = [
  'Val',
  'Aurel',
  'Sol',
  'Mont',
  'Clair',
  'Iron',
  'Mer',
  'Beau',
  'Alder',
  'Vire',
  'Oakh',
  'Lyr',
  'Cor',
  'Sable',
  'Ver',
  'Astor',
];

const REALM_ROOTS_B = [
  'mont',
  'ia',
  'mere',
  'vale',
  'haven',
  'ford',
  'crest',
  'garde',
  'land',
  'onne',
  'spire',
  'mar',
  'bourg',
  'heim',
  'terre',
  'wick',
];

const REALM_MOTTOS = [
  'Steadfast as the Mountain',
  'By Wind and Tide',
  'Golden Harvest, Peaceful Hearth',
  'Under Sun and Spire',
  'Honour in Craft and Trade',
  'Where Rivers Meet the Sea',
  'Strong Walls, Open Gates',
  'Rooted in Stone and Timber',
  'Guided by the Morning Star',
  'Crown of the Rolling Vales',
];

const FLAG_PATTERNS: FlagPattern[] = [
  'bicolor_v',
  'bicolor_h',
  'quartered',
  'chevron',
  'cross',
  'nordic',
];

const FLAG_EMBLEMS: FlagEmblem[] = [
  'crown',
  'sun',
  'anchor',
  'tower',
  'tree',
  'star',
  'fleur',
  'shield',
];

// Curated architectural material harmonies aligned with the 12 heraldic palettes
const ARCHITECTURAL_THEMES: KingdomArchitecturalTheme[] = [
  // 0: Royal Cobalt & Gold -> Blue-slate & royal blue roofs, alabaster marble
  {
    primaryRoof: VoxelId.ROOF_ROYAL_BLUE,
    secondaryRoof: VoxelId.ROOF_SLATE,
    masonry: VoxelId.WHITE_MARBLE,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.TIMBER_DARK,
  },
  // 1: Crimson & Ivory -> Terracotta roofs, warm plaster & stone brick
  {
    primaryRoof: VoxelId.ROOF_TERRACOTTA,
    secondaryRoof: VoxelId.ROOF_THATCH,
    masonry: VoxelId.STONE_BRICK,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.TIMBER_DARK,
  },
  // 2: Emerald & Gold -> Emerald copper roofs, limestone & oak timber
  {
    primaryRoof: VoxelId.ROOF_EMERALD,
    secondaryRoof: VoxelId.ROOF_THATCH,
    masonry: VoxelId.STONE_BRICK,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.WOOD_OAK,
  },
  // 3: Sapphire & Silver -> Northern slate roofs, pale granite stone
  {
    primaryRoof: VoxelId.ROOF_SLATE,
    secondaryRoof: VoxelId.ROOF_ROYAL_BLUE,
    masonry: VoxelId.STONE_BRICK,
    wallPlaster: VoxelId.WHITE_MARBLE,
    trimWood: VoxelId.WOOD_PINE,
  },
  // 4: Amber & Charcoal -> Sunlit ochre roofs, warm sandstone brick
  {
    primaryRoof: VoxelId.ROOF_OCHRE,
    secondaryRoof: VoxelId.ROOF_TERRACOTTA,
    masonry: VoxelId.SANDSTONE_BRICK,
    wallPlaster: VoxelId.SANDSTONE_BRICK,
    trimWood: VoxelId.WOOD_ACACIA,
  },
  // 5: Royal Violet & Gold -> Dark slate roofs, bright marble masonry
  {
    primaryRoof: VoxelId.DARK_SLATE,
    secondaryRoof: VoxelId.ROOF_SLATE,
    masonry: VoxelId.WHITE_MARBLE,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.TIMBER_DARK,
  },
  // 6: Forest Pine & Cream -> Cozy thatch & emerald roofs, dark timber
  {
    primaryRoof: VoxelId.ROOF_THATCH,
    secondaryRoof: VoxelId.ROOF_EMERALD,
    masonry: VoxelId.COBBLE,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.WOOD_PINE,
  },
  // 7: Burgundy & Ochre -> Classic terracotta & ochre roofs, warm sandstone
  {
    primaryRoof: VoxelId.ROOF_TERRACOTTA,
    secondaryRoof: VoxelId.ROOF_OCHRE,
    masonry: VoxelId.SANDSTONE_BRICK,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.TIMBER_DARK,
  },
  // 8: Teal Maritime & Pearl -> Maritime royal blue & emerald roofs, white limestone
  {
    primaryRoof: VoxelId.ROOF_ROYAL_BLUE,
    secondaryRoof: VoxelId.ROOF_EMERALD,
    masonry: VoxelId.WHITE_MARBLE,
    wallPlaster: VoxelId.WHITE_MARBLE,
    trimWood: VoxelId.WOOD_OAK,
  },
  // 9: Ochre Sun & Terracotta -> Warm Mediterranean ochre & terracotta
  {
    primaryRoof: VoxelId.ROOF_OCHRE,
    secondaryRoof: VoxelId.ROOF_TERRACOTTA,
    masonry: VoxelId.SANDSTONE_BRICK,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.WOOD_ACACIA,
  },
  // 10: Indigo & Rose -> Slate roofs, limestone plaster & dark oak
  {
    primaryRoof: VoxelId.ROOF_SLATE,
    secondaryRoof: VoxelId.ROOF_TERRACOTTA,
    masonry: VoxelId.STONE_BRICK,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.TIMBER_DARK,
  },
  // 11: Copper & Sage -> Terracotta & emerald roofs, rustic stone
  {
    primaryRoof: VoxelId.ROOF_TERRACOTTA,
    secondaryRoof: VoxelId.ROOF_EMERALD,
    masonry: VoxelId.COBBLE,
    wallPlaster: VoxelId.PLASTER,
    trimWood: VoxelId.WOOD_OAK,
  },
];

export function toKingdomCrestData(k: KingdomDescriptor): KingdomCrestData {
  return {
    id: k.id,
    name: k.name,
    shortName: k.shortName,
    paletteIdx: k.paletteIdx,
    primaryHex: k.primaryHex,
    secondaryHex: k.secondaryHex,
    accentHex: k.accentHex,
    pattern: k.pattern,
    emblem: k.emblem,
  };
}

/**
 * Generates vast, deterministic multi-region Kingdoms (~1280m across, spanning 5–8 Voronoi regions each).
 * Each kingdom receives a distinct heraldic flag, color palette, architectural roof/masonry identity,
 * and organic natural-barrier domain-warped borders.
 */
export class KingdomRegistry {
  private readonly seed: number;
  private readonly borderNoise: SeededNoise;
  private readonly cache = new Map<string, KingdomDescriptor>();
  private readonly byId = new Map<string, KingdomDescriptor>();

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.borderNoise = new SeededNoise(this.seed + 88421);
  }

  public getKingdomInCell(cellX: number, cellZ: number): KingdomDescriptor {
    const key = `${cellX},${cellZ}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    // Keep kingdom heartland jittered naturally inside its 2400m macro territory
    const jx = (hash2D(cellX * 23 + 7, cellZ * 31 + 13, this.seed + 111) - 0.5) * 680;
    const jz = (hash2D(cellX * 41 - 11, cellZ * 17 + 19, this.seed + 223) - 0.5) * 680;
    // Center the origin kingdom gently near spawn so the traveler begins firmly inside a realm!
    const centerX =
      cellX === 0 && cellZ === 0
        ? Math.round(jx * 0.28)
        : Math.round((cellX + 0.5) * KINGDOM_SECTOR_SIZE + jx);
    const centerZ =
      cellX === 0 && cellZ === 0
        ? Math.round(jz * 0.28)
        : Math.round((cellZ + 0.5) * KINGDOM_SECTOR_SIZE + jz);

    // Ensure neighboring kingdoms pick distinct color palettes using a deterministic spatial hash + latin offset
    const basePalette =
      (((cellX * 5 + cellZ * 3 + Math.floor(hash2D(cellX, cellZ, this.seed + 337) * 4)) %
        HERALDRY_PALETTES.length) +
        HERALDRY_PALETTES.length) %
      HERALDRY_PALETTES.length;
    const pal = HERALDRY_PALETTES[basePalette];
    const theme = ARCHITECTURAL_THEMES[basePalette];

    const titleIdx = Math.floor(
      hash2D(cellX * 19 + 3, cellZ * 29 + 5, this.seed + 449) * REALM_TITLES.length
    );
    const rootAIdx = Math.floor(
      hash2D(cellX * 37 + 11, cellZ * 43 + 17, this.seed + 557) * REALM_ROOTS_A.length
    );
    const rootBIdx = Math.floor(
      hash2D(cellX * 53 - 7, cellZ * 61 + 23, this.seed + 661) * REALM_ROOTS_B.length
    );
    const shortName = `${REALM_ROOTS_A[rootAIdx]}${REALM_ROOTS_B[rootBIdx]}`;
    const name = `${REALM_TITLES[titleIdx]} ${shortName}`;

    const mottoIdx = Math.floor(
      hash2D(cellX * 71 + 13, cellZ * 83 - 19, this.seed + 773) * REALM_MOTTOS.length
    );
    const patternIdx = Math.floor(
      hash2D(cellX * 17 + 29, cellZ * 23 + 31, this.seed + 887) * FLAG_PATTERNS.length
    );
    const emblemIdx = Math.floor(
      hash2D(cellX * 47 - 5, cellZ * 59 + 41, this.seed + 991) * FLAG_EMBLEMS.length
    );

    const desc: KingdomDescriptor = {
      id: `kingdom_${cellX}_${cellZ}`,
      cellX,
      cellZ,
      name,
      shortName,
      motto: REALM_MOTTOS[mottoIdx],
      paletteIdx: basePalette,
      primaryHex: pal.primaryHex,
      secondaryHex: pal.secondaryHex,
      accentHex: pal.accentHex,
      primaryRgb: pal.primaryRgb,
      secondaryRgb: pal.secondaryRgb,
      accentRgb: pal.accentRgb,
      pattern: FLAG_PATTERNS[patternIdx],
      emblem: FLAG_EMBLEMS[emblemIdx],
      theme,
      centerX,
      centerZ,
    };

    this.cache.set(key, desc);
    this.byId.set(desc.id, desc);
    return desc;
  }

  public getKingdomById(id: string): KingdomDescriptor | null {
    const found = this.byId.get(id);
    if (found) return found;
    const match = /^kingdom_(-?\d+)_(-?\d+)$/.exec(id);
    if (!match) return null;
    return this.getKingdomInCell(parseInt(match[1], 10), parseInt(match[2], 10));
  }

  private warpCoords(worldX: number, worldZ: number): [number, number] {
    // Organic domain warp so vast kingdom borders curve naturally around valleys & ranges (~280m bend)
    const wx = worldX + this.borderNoise.fbm2D(worldX * 0.00082 + 41, worldZ * 0.00082 - 27, 2) * 280;
    const wz = worldZ + this.borderNoise.fbm2D(worldX * 0.00082 - 63, worldZ * 0.00082 + 52, 2) * 280;
    return [wx, wz];
  }

  /**
   * Returns the owning Kingdom and a border proximity score (0 = deep interior, 1 = exact frontier)
   * used for both strategic Frontier Border Castle placement and 3D Atlas border tinting!
   */
  public sampleKingdomAt(worldX: number, worldZ: number): {
    kingdom: KingdomDescriptor;
    neighbor: KingdomDescriptor;
    borderDistance: number;
    borderFactor: number;
  } {
    const [wx, wz] = this.warpCoords(worldX, worldZ);
    const cx = Math.floor(wx / KINGDOM_SECTOR_SIZE);
    const cz = Math.floor(wz / KINGDOM_SECTOR_SIZE);

    let best = this.getKingdomInCell(cx, cz);
    let second = best;
    let bestDist = Infinity;
    let secondDist = Infinity;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cand = this.getKingdomInCell(cx + dx, cz + dz);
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
    }

    // Approximate perpendicular distance to the Voronoi frontier line
    const borderDistance = Math.max(0, (secondDist - bestDist) * 0.5);
    const borderFactor = Math.max(0, Math.min(1, 1 - borderDistance / 190));

    return { kingdom: best, neighbor: second, borderDistance, borderFactor };
  }

  public getKingdomAt(worldX: number, worldZ: number): KingdomDescriptor {
    return this.sampleKingdomAt(worldX, worldZ).kingdom;
  }

  public getNearbyKingdoms(worldX: number, worldZ: number, cellRadius = 1): KingdomDescriptor[] {
    const cx = Math.floor(worldX / KINGDOM_SECTOR_SIZE);
    const cz = Math.floor(worldZ / KINGDOM_SECTOR_SIZE);
    const list: KingdomDescriptor[] = [];
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      for (let dz = -cellRadius; dz <= cellRadius; dz++) {
        list.push(this.getKingdomInCell(cx + dx, cz + dz));
      }
    }
    return list;
  }
}

/**
 * Evaluates whether a voxel at normalized (u, v) in [0..1] on a kingdom flag
 * uses the primary cloth, secondary cloth, or central accent emblem!
 */
export function sampleFlagVoxel(
  pattern: FlagPattern,
  u: number,
  v: number
): 'primary' | 'secondary' | 'accent' {
  // Subtle central emblem pip
  const nearCenter = Math.abs(u - 0.5) < 0.17 && Math.abs(v - 0.5) < 0.22;
  if (nearCenter && (pattern === 'bicolor_v' || pattern === 'bicolor_h' || pattern === 'chevron')) {
    return 'accent';
  }

  switch (pattern) {
    case 'bicolor_v':
      return u < 0.5 ? 'primary' : 'secondary';
    case 'bicolor_h':
      return v < 0.5 ? 'primary' : 'secondary';
    case 'quartered':
      return (u < 0.5) === (v < 0.5) ? 'primary' : 'secondary';
    case 'chevron':
      return u < 0.45 - Math.abs(v - 0.5) * 0.85 ? 'secondary' : 'primary';
    case 'cross':
      return Math.abs(u - 0.5) < 0.16 || Math.abs(v - 0.5) < 0.2 ? 'secondary' : 'primary';
    case 'nordic':
      return Math.abs(u - 0.34) < 0.15 || Math.abs(v - 0.5) < 0.2 ? 'secondary' : 'primary';
  }
}
