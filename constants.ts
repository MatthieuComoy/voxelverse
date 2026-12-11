import { VoxelId } from './types';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 112;
export const SEA_LEVEL = 24;

// Near detailed volumetric chunk radius
export const NEAR_CHUNK_RADIUS = 7;

// Distant Vista LOD Ring extends panoramic mountains, coastlines, valleys & church steeples to 520 blocks
export const VISTA_INNER_RADIUS = 96;
export const VISTA_OUTER_RADIUS = 520;
export const VISTA_CELL_SIZE = 6;

// Macro geopolitical & settlement planning sector size (spans 5–8 Voronoi regions per vast Kingdom!)
export const KINGDOM_SECTOR_SIZE = 1280;
export const REGION_CELL_SIZE = 460;

// Legacy spacing reference retained for road & lookup bounds
export const LANDMARK_CELL_SIZE = 320;

// 12 Curated Sunlit Medieval Heraldic Color Palettes [primary sRGB, secondary sRGB, accent sRGB]
export interface HeraldryPaletteSpec {
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  accentRgb: [number, number, number];
}

export const HERALDRY_PALETTES: HeraldryPaletteSpec[] = [
  {
    primaryHex: '#2558b8',
    secondaryHex: '#f0c43c',
    accentHex: '#f8fafc',
    primaryRgb: [0.15, 0.35, 0.72],
    secondaryRgb: [0.94, 0.77, 0.24],
    accentRgb: [0.96, 0.97, 0.99],
  },
  {
    primaryHex: '#b82934',
    secondaryHex: '#f2e8cf',
    accentHex: '#e6b83c',
    primaryRgb: [0.72, 0.16, 0.20],
    secondaryRgb: [0.95, 0.91, 0.81],
    accentRgb: [0.90, 0.72, 0.24],
  },
  {
    primaryHex: '#1e784b',
    secondaryHex: '#e8be42',
    accentHex: '#f4f1e6',
    primaryRgb: [0.12, 0.47, 0.29],
    secondaryRgb: [0.91, 0.75, 0.26],
    accentRgb: [0.96, 0.95, 0.90],
  },
  {
    primaryHex: '#286c96',
    secondaryHex: '#dce6f2',
    accentHex: '#f0c243',
    primaryRgb: [0.16, 0.42, 0.59],
    secondaryRgb: [0.86, 0.90, 0.95],
    accentRgb: [0.94, 0.76, 0.26],
  },
  {
    primaryHex: '#d4741c',
    secondaryHex: '#2c3545',
    accentHex: '#f5e6c4',
    primaryRgb: [0.83, 0.45, 0.11],
    secondaryRgb: [0.17, 0.21, 0.27],
    accentRgb: [0.96, 0.90, 0.77],
  },
  {
    primaryHex: '#6a3894',
    secondaryHex: '#f2c94c',
    accentHex: '#f6f2fa',
    primaryRgb: [0.42, 0.22, 0.58],
    secondaryRgb: [0.95, 0.79, 0.30],
    accentRgb: [0.96, 0.95, 0.98],
  },
  {
    primaryHex: '#2d5c38',
    secondaryHex: '#efe4c8',
    accentHex: '#d9932c',
    primaryRgb: [0.18, 0.36, 0.22],
    secondaryRgb: [0.94, 0.89, 0.78],
    accentRgb: [0.85, 0.58, 0.17],
  },
  {
    primaryHex: '#85243b',
    secondaryHex: '#e8aa3a',
    accentHex: '#f5efe4',
    primaryRgb: [0.52, 0.14, 0.23],
    secondaryRgb: [0.91, 0.67, 0.23],
    accentRgb: [0.96, 0.94, 0.89],
  },
  {
    primaryHex: '#187a82',
    secondaryHex: '#edf5f7',
    accentHex: '#e8b93c',
    primaryRgb: [0.09, 0.48, 0.51],
    secondaryRgb: [0.93, 0.96, 0.97],
    accentRgb: [0.91, 0.73, 0.24],
  },
  {
    primaryHex: '#c78826',
    secondaryHex: '#a33829',
    accentHex: '#f7efd9',
    primaryRgb: [0.78, 0.53, 0.15],
    secondaryRgb: [0.64, 0.22, 0.16],
    accentRgb: [0.97, 0.94, 0.85],
  },
  {
    primaryHex: '#354087',
    secondaryHex: '#d95868',
    accentHex: '#f5f2ea',
    primaryRgb: [0.21, 0.25, 0.53],
    secondaryRgb: [0.85, 0.35, 0.41],
    accentRgb: [0.96, 0.95, 0.92],
  },
  {
    primaryHex: '#b3522b',
    secondaryHex: '#7da674',
    accentHex: '#f2e8d0',
    primaryRgb: [0.70, 0.32, 0.17],
    secondaryRgb: [0.49, 0.65, 0.45],
    accentRgb: [0.95, 0.91, 0.82],
  },
];

// Vibrant sunlit Cube World palette in sRGB [0..1] (converted to linear in mesher)
// Format: [r, g, b, jitterAmount, isEmissive]
export const VOXEL_PALETTE: Record<VoxelId, [number, number, number, number, number]> = {
  [VoxelId.AIR]: [0, 0, 0, 0, 0],
  [VoxelId.GRASS]: [0.34, 0.72, 0.27, 0.045, 0],
  [VoxelId.MEADOW_GRASS]: [0.45, 0.78, 0.30, 0.05, 0],
  [VoxelId.DIRT]: [0.51, 0.35, 0.21, 0.04, 0],
  [VoxelId.STONE]: [0.51, 0.55, 0.61, 0.045, 0],
  [VoxelId.CLIFF_STONE]: [0.41, 0.44, 0.51, 0.05, 0],
  [VoxelId.SNOW]: [0.94, 0.96, 1.0, 0.015, 0],
  [VoxelId.SAND]: [0.90, 0.81, 0.58, 0.035, 0],
  [VoxelId.WATER]: [0.16, 0.68, 0.90, 0.02, 0],
  [VoxelId.WOOD_OAK]: [0.45, 0.30, 0.18, 0.04, 0],
  [VoxelId.WOOD_PINE]: [0.33, 0.22, 0.14, 0.035, 0],
  [VoxelId.LEAVES_OAK]: [0.21, 0.59, 0.24, 0.06, 0],
  [VoxelId.LEAVES_PINE]: [0.14, 0.40, 0.28, 0.05, 0],
  [VoxelId.LEAVES_AUTUMN]: [0.89, 0.52, 0.16, 0.07, 0],
  [VoxelId.COBBLE]: [0.60, 0.59, 0.56, 0.06, 0],
  [VoxelId.PLANK]: [0.69, 0.50, 0.31, 0.04, 0],
  [VoxelId.PLASTER]: [0.92, 0.89, 0.80, 0.025, 0],
  [VoxelId.ROOF_TERRACOTTA]: [0.80, 0.34, 0.24, 0.045, 0],
  [VoxelId.ROOF_SLATE]: [0.30, 0.39, 0.52, 0.04, 0],
  [VoxelId.ROOF_THATCH]: [0.83, 0.69, 0.34, 0.05, 0],
  [VoxelId.LANTERN]: [1.0, 0.78, 0.36, 0.01, 1],
  [VoxelId.WINDOW_LIT]: [1.0, 0.82, 0.45, 0.01, 1],
  [VoxelId.GLOW_MOSS]: [0.24, 0.86, 0.74, 0.04, 1],
  [VoxelId.CRYSTAL]: [0.38, 0.80, 1.0, 0.04, 1],
  [VoxelId.FLOWER_GOLD]: [0.99, 0.80, 0.20, 0.04, 0],
  [VoxelId.FLOWER_CORAL]: [0.94, 0.38, 0.34, 0.04, 0],
  [VoxelId.FLOWER_SKY]: [0.42, 0.76, 0.98, 0.04, 0],
  [VoxelId.PATH_GRAVEL]: [0.74, 0.66, 0.50, 0.05, 0],
  [VoxelId.TIMBER_DARK]: [0.32, 0.21, 0.13, 0.03, 0],
  [VoxelId.BRICK_CHIMNEY]: [0.56, 0.40, 0.35, 0.05, 0],
  [VoxelId.CAMPFIRE_EMBER]: [1.0, 0.48, 0.14, 0.04, 1],
  [VoxelId.HAY]: [0.86, 0.72, 0.30, 0.05, 0],
  // Architectural, interior, crop & fortress materials
  [VoxelId.STONE_BRICK]: [0.58, 0.60, 0.65, 0.045, 0],
  [VoxelId.MOSSY_BRICK]: [0.42, 0.51, 0.41, 0.06, 0],
  [VoxelId.DARK_SLATE]: [0.24, 0.29, 0.38, 0.035, 0],
  [VoxelId.FARMLAND]: [0.34, 0.23, 0.14, 0.035, 0],
  [VoxelId.WHEAT_CROP]: [0.90, 0.74, 0.26, 0.06, 0],
  [VoxelId.BOOKSHELF]: [0.48, 0.31, 0.22, 0.08, 0],
  [VoxelId.CARPET_RED]: [0.74, 0.21, 0.21, 0.03, 0],
  [VoxelId.CARPET_BLUE]: [0.22, 0.42, 0.68, 0.03, 0],
  [VoxelId.ANVIL_IRON]: [0.22, 0.24, 0.28, 0.025, 0],
  [VoxelId.FORGE_FIRE]: [1.0, 0.42, 0.12, 0.04, 1],
  [VoxelId.TABLE_WOOD]: [0.58, 0.39, 0.22, 0.035, 0],
  [VoxelId.BREAD_SHELF]: [0.89, 0.66, 0.32, 0.05, 0],
  [VoxelId.BANNER_GOLD]: [0.94, 0.72, 0.20, 0.03, 0],
  [VoxelId.BANNER_CRIMSON]: [0.76, 0.19, 0.22, 0.03, 0],
  [VoxelId.AWNING_STRIPE]: [0.88, 0.32, 0.26, 0.04, 0],
  [VoxelId.FENCE_WOOD]: [0.47, 0.32, 0.19, 0.035, 0],
  // Expanded biome terrain & flora voxels
  [VoxelId.FOREST_MOSS]: [0.24, 0.56, 0.23, 0.055, 0],
  [VoxelId.SAVANNA_GRASS]: [0.76, 0.72, 0.31, 0.05, 0],
  [VoxelId.ROCKY_SCREE]: [0.47, 0.49, 0.53, 0.075, 0],
  [VoxelId.WOOD_BIRCH]: [0.87, 0.85, 0.80, 0.055, 0],
  [VoxelId.WOOD_ACACIA]: [0.54, 0.42, 0.31, 0.045, 0],
  [VoxelId.LEAVES_BIRCH]: [0.46, 0.75, 0.25, 0.065, 0],
  [VoxelId.LEAVES_SAKURA]: [0.97, 0.71, 0.81, 0.055, 0],
  [VoxelId.LEAVES_ACACIA]: [0.47, 0.61, 0.23, 0.06, 0],
  [VoxelId.LEAVES_WILLOW]: [0.33, 0.65, 0.31, 0.055, 0],
  [VoxelId.TALL_GRASS]: [0.38, 0.74, 0.26, 0.07, 0],
  [VoxelId.FERN]: [0.18, 0.54, 0.24, 0.065, 0],
  [VoxelId.SHRUB]: [0.24, 0.58, 0.25, 0.065, 0],
  [VoxelId.BERRY_BUSH]: [0.21, 0.53, 0.24, 0.06, 0],
  [VoxelId.REED]: [0.37, 0.64, 0.25, 0.05, 0],
  [VoxelId.MUSHROOM]: [0.86, 0.26, 0.22, 0.05, 0],
  [VoxelId.FLOWER_LAVENDER]: [0.70, 0.52, 0.96, 0.05, 0],
  [VoxelId.ROCK_CLUSTER]: [0.50, 0.53, 0.57, 0.06, 0],
  // Church & specialty shop voxels
  [VoxelId.STAINED_GLASS]: [0.52, 0.72, 0.98, 0.14, 1],
  [VoxelId.AWNING_BLUE]: [0.22, 0.54, 0.84, 0.04, 0],
  [VoxelId.FISH_CRATE]: [0.52, 0.74, 0.84, 0.05, 0],
  [VoxelId.LOG_STACK]: [0.56, 0.39, 0.23, 0.05, 0],
  [VoxelId.BED_QUILT]: [0.78, 0.26, 0.28, 0.04, 0],
  [VoxelId.INN_SIGN]: [0.98, 0.78, 0.30, 0.02, 1],
  // Kingdom visual identity, heraldry & maritime port voxels
  [VoxelId.ROOF_EMERALD]: [0.22, 0.52, 0.42, 0.045, 0],
  [VoxelId.ROOF_ROYAL_BLUE]: [0.22, 0.42, 0.74, 0.04, 0],
  [VoxelId.ROOF_OCHRE]: [0.84, 0.58, 0.24, 0.045, 0],
  [VoxelId.SANDSTONE_BRICK]: [0.84, 0.73, 0.52, 0.045, 0],
  [VoxelId.WHITE_MARBLE]: [0.91, 0.92, 0.94, 0.025, 0],
  [VoxelId.BANNER_PRIMARY]: [0.22, 0.44, 0.78, 0.025, 0],
  [VoxelId.BANNER_SECONDARY]: [0.94, 0.78, 0.26, 0.025, 0],
  [VoxelId.PIER_WOOD]: [0.48, 0.36, 0.25, 0.045, 0],
  [VoxelId.COASTAL_ROCK]: [0.37, 0.41, 0.46, 0.05, 0],
};

export function isVoxelPlant(id: number): boolean {
  return (
    id === VoxelId.FLOWER_GOLD ||
    id === VoxelId.FLOWER_CORAL ||
    id === VoxelId.FLOWER_SKY ||
    id === VoxelId.FLOWER_LAVENDER ||
    id === VoxelId.WHEAT_CROP ||
    id === VoxelId.TALL_GRASS ||
    id === VoxelId.FERN ||
    id === VoxelId.SHRUB ||
    id === VoxelId.BERRY_BUSH ||
    id === VoxelId.REED ||
    id === VoxelId.MUSHROOM ||
    id === VoxelId.ROCK_CLUSTER
  );
}

export function isVoxelLeaf(id: number): boolean {
  return (
    id === VoxelId.LEAVES_OAK ||
    id === VoxelId.LEAVES_PINE ||
    id === VoxelId.LEAVES_AUTUMN ||
    id === VoxelId.LEAVES_BIRCH ||
    id === VoxelId.LEAVES_SAKURA ||
    id === VoxelId.LEAVES_ACACIA ||
    id === VoxelId.LEAVES_WILLOW
  );
}

export function isVoxelWood(id: number): boolean {
  return (
    id === VoxelId.WOOD_OAK ||
    id === VoxelId.WOOD_PINE ||
    id === VoxelId.WOOD_BIRCH ||
    id === VoxelId.WOOD_ACACIA
  );
}

export function isVoxelKingdomCloth(id: number): boolean {
  return (
    id === VoxelId.BANNER_PRIMARY ||
    id === VoxelId.BANNER_SECONDARY ||
    id === VoxelId.AWNING_STRIPE
  );
}

export function isVoxelPartialProp(id: number): boolean {
  return (
    id === VoxelId.CARPET_RED ||
    id === VoxelId.CARPET_BLUE ||
    id === VoxelId.FENCE_WOOD ||
    id === VoxelId.ANVIL_IRON ||
    id === VoxelId.TABLE_WOOD ||
    id === VoxelId.BREAD_SHELF ||
    id === VoxelId.FISH_CRATE ||
    id === VoxelId.LOG_STACK
  );
}

export function isVoxelOpaque(id: number): boolean {
  return (
    id !== VoxelId.AIR &&
    id !== VoxelId.WATER &&
    !isVoxelPlant(id) &&
    !isVoxelPartialProp(id)
  );
}

export function isVoxelSolidForCollision(id: number): boolean {
  return (
    id !== VoxelId.AIR &&
    id !== VoxelId.WATER &&
    id !== VoxelId.CARPET_RED &&
    id !== VoxelId.CARPET_BLUE &&
    (!isVoxelPlant(id) || id === VoxelId.ROCK_CLUSTER)
  );
}

export function isVoxelFlower(id: number): boolean {
  return (
    id === VoxelId.FLOWER_GOLD ||
    id === VoxelId.FLOWER_CORAL ||
    id === VoxelId.FLOWER_SKY ||
    id === VoxelId.FLOWER_LAVENDER
  );
}

export function isVoxelWheat(id: number): boolean {
  return id === VoxelId.WHEAT_CROP;
}

export function isVoxelEmissive(id: number): boolean {
  return (
    id === VoxelId.LANTERN ||
    id === VoxelId.WINDOW_LIT ||
    id === VoxelId.STAINED_GLASS ||
    id === VoxelId.INN_SIGN ||
    id === VoxelId.GLOW_MOSS ||
    id === VoxelId.CRYSTAL ||
    id === VoxelId.CAMPFIRE_EMBER ||
    id === VoxelId.FORGE_FIRE
  );
}