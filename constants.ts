import { VoxelId } from './types';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 168;
export const SEA_LEVEL = 24;

// Near detailed volumetric chunk radius (9 chunks = 144m full voxel detail)
export const NEAR_CHUNK_RADIUS = 9;

// 2-Tier Tiled Distant Vista LOD Horizon extends panoramic mountains, coastlines, forests & landmarks to 1,280 blocks!
export const VISTA_INNER_RADIUS = 128;
export const VISTA_MID_OUTER_RADIUS = 544;
export const VISTA_OUTER_RADIUS = 1280;
export const VISTA_TREE_MAX_RADIUS = 480;
export const VISTA_CELL_SIZE = 8;
export const VISTA_FAR_CELL_SIZE = 16;
export const VISTA_MID_TILE_SIZE = 128; // 16x16 cells @ 8m
export const VISTA_FAR_TILE_SIZE = 256; // 16x16 cells @ 16m

// Dynamic character, NPC, road party & wildlife loading/culling budget (no entities loaded beyond 200m)
export const ENTITY_LOAD_RADIUS = 200;
export const ENTITY_UNLOAD_RADIUS = 220;

// Macro geopolitical & settlement planning sector size (2.4km Kingdoms owning 2–10 single-biome regions)
export const KINGDOM_SECTOR_SIZE = 2400;
export const REGION_CELL_SIZE = 900;

// Strict global exclusion spheres between settlements (1000m/800m/400m) and inter-POI spacing (240m)
export const EXCLUSION_RADIUS_CAPITAL = 1000;
export const EXCLUSION_RADIUS_CITY = 800;
export const EXCLUSION_RADIUS_VILLAGE = 400;
export const EXCLUSION_RADIUS_POI = 240;

// Legacy spacing reference retained for road & lookup bounds
export const LANDMARK_CELL_SIZE = 480;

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
  [VoxelId.GLOW_MOSS]: [0.22, 0.90, 0.76, 0.04, 1],
  [VoxelId.CRYSTAL]: [0.30, 0.88, 1.0, 0.045, 1],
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
  // Desert, Tropical Jungle & Frozen Tundra terrain, flora & regional architecture voxels
  [VoxelId.RED_SANDSTONE]: [0.76, 0.44, 0.28, 0.045, 0],
  [VoxelId.TEAL_GLAZE_TILE]: [0.14, 0.62, 0.64, 0.035, 0],
  [VoxelId.JUNGLE_GRASS]: [0.17, 0.66, 0.24, 0.055, 0],
  [VoxelId.TUNDRA_MOSS]: [0.64, 0.68, 0.56, 0.055, 0],
  [VoxelId.TURF_ROOF]: [0.36, 0.48, 0.30, 0.06, 0],
  [VoxelId.WOOD_PALM]: [0.58, 0.45, 0.31, 0.05, 0],
  [VoxelId.LEAVES_PALM]: [0.27, 0.68, 0.26, 0.06, 0],
  [VoxelId.WOOD_JUNGLE]: [0.38, 0.26, 0.17, 0.045, 0],
  [VoxelId.LEAVES_JUNGLE]: [0.11, 0.54, 0.22, 0.065, 0],
  [VoxelId.CACTUS]: [0.24, 0.58, 0.27, 0.05, 0],
  [VoxelId.BAMBOO]: [0.46, 0.74, 0.26, 0.045, 0],
  [VoxelId.SAMI_BLUE]: [0.14, 0.36, 0.74, 0.03, 0],
  [VoxelId.MINE_RAIL]: [0.56, 0.59, 0.65, 0.02, 0],
  [VoxelId.MINE_CART]: [0.42, 0.31, 0.22, 0.03, 0],
  [VoxelId.ORE_IRON]: [0.64, 0.52, 0.44, 0.06, 0],
  [VoxelId.ORE_GOLD]: [0.95, 0.76, 0.24, 0.055, 0],
  [VoxelId.TORCH_SCONCE]: [1.0, 0.56, 0.16, 0.02, 1],
  [VoxelId.CRYSTAL_AMETHYST]: [0.76, 0.42, 1.0, 0.05, 1],
};

// Precomputed O(1) bitflag lookup table for hot-path voxel predicates (chunk meshing & collision)
const VF_PLANT = 1 << 0;
const VF_LEAF = 1 << 1;
const VF_WOOD = 1 << 2;
const VF_KINGDOM_CLOTH = 1 << 3;
const VF_PARTIAL_PROP = 1 << 4;
const VF_OPAQUE = 1 << 5;
const VF_SOLID = 1 << 6;
const VF_EMISSIVE = 1 << 7;

const VOXEL_FLAGS = new Uint8Array(256);

const PLANT_IDS = [
  VoxelId.FLOWER_GOLD,
  VoxelId.FLOWER_CORAL,
  VoxelId.FLOWER_SKY,
  VoxelId.FLOWER_LAVENDER,
  VoxelId.WHEAT_CROP,
  VoxelId.TALL_GRASS,
  VoxelId.FERN,
  VoxelId.SHRUB,
  VoxelId.BERRY_BUSH,
  VoxelId.REED,
  VoxelId.MUSHROOM,
  VoxelId.ROCK_CLUSTER,
];
const LEAF_IDS = [
  VoxelId.LEAVES_OAK,
  VoxelId.LEAVES_PINE,
  VoxelId.LEAVES_AUTUMN,
  VoxelId.LEAVES_BIRCH,
  VoxelId.LEAVES_SAKURA,
  VoxelId.LEAVES_ACACIA,
  VoxelId.LEAVES_WILLOW,
  VoxelId.LEAVES_PALM,
  VoxelId.LEAVES_JUNGLE,
];
const WOOD_IDS = [
  VoxelId.WOOD_OAK,
  VoxelId.WOOD_PINE,
  VoxelId.WOOD_BIRCH,
  VoxelId.WOOD_ACACIA,
  VoxelId.WOOD_PALM,
  VoxelId.WOOD_JUNGLE,
  VoxelId.BAMBOO,
];
const CLOTH_IDS = [VoxelId.BANNER_PRIMARY, VoxelId.BANNER_SECONDARY, VoxelId.AWNING_STRIPE];
const PARTIAL_IDS = [
  VoxelId.CARPET_RED,
  VoxelId.CARPET_BLUE,
  VoxelId.FENCE_WOOD,
  VoxelId.ANVIL_IRON,
  VoxelId.TABLE_WOOD,
  VoxelId.BREAD_SHELF,
  VoxelId.FISH_CRATE,
  VoxelId.LOG_STACK,
  VoxelId.MINE_RAIL,
  VoxelId.MINE_CART,
  VoxelId.TORCH_SCONCE,
  VoxelId.CRYSTAL,
  VoxelId.CRYSTAL_AMETHYST,
];
const EMISSIVE_IDS = [
  VoxelId.LANTERN,
  VoxelId.WINDOW_LIT,
  VoxelId.STAINED_GLASS,
  VoxelId.INN_SIGN,
  VoxelId.GLOW_MOSS,
  VoxelId.CRYSTAL,
  VoxelId.CRYSTAL_AMETHYST,
  VoxelId.TORCH_SCONCE,
  VoxelId.CAMPFIRE_EMBER,
  VoxelId.FORGE_FIRE,
];

for (const id of PLANT_IDS) VOXEL_FLAGS[id] |= VF_PLANT;
for (const id of LEAF_IDS) VOXEL_FLAGS[id] |= VF_LEAF;
for (const id of WOOD_IDS) VOXEL_FLAGS[id] |= VF_WOOD;
for (const id of CLOTH_IDS) VOXEL_FLAGS[id] |= VF_KINGDOM_CLOTH;
for (const id of PARTIAL_IDS) VOXEL_FLAGS[id] |= VF_PARTIAL_PROP;
for (const id of EMISSIVE_IDS) VOXEL_FLAGS[id] |= VF_EMISSIVE;

for (let id = 1; id < 256; id++) {
  if (id === VoxelId.WATER) continue;
  const f = VOXEL_FLAGS[id];
  if ((f & (VF_PLANT | VF_PARTIAL_PROP)) === 0) {
    VOXEL_FLAGS[id] |= VF_OPAQUE;
  }
  if (
    id !== VoxelId.CARPET_RED &&
    id !== VoxelId.CARPET_BLUE &&
    id !== VoxelId.MINE_RAIL &&
    id !== VoxelId.TORCH_SCONCE &&
    ((f & VF_PLANT) === 0 || id === VoxelId.ROCK_CLUSTER)
  ) {
    VOXEL_FLAGS[id] |= VF_SOLID;
  }
}

export function isVoxelPlant(id: number): boolean {
  return (VOXEL_FLAGS[id & 255] & VF_PLANT) !== 0;
}

export function isVoxelLeaf(id: number): boolean {
  return (VOXEL_FLAGS[id & 255] & VF_LEAF) !== 0;
}

export function isVoxelWood(id: number): boolean {
  return (VOXEL_FLAGS[id & 255] & VF_WOOD) !== 0;
}

export function isVoxelKingdomCloth(id: number): boolean {
  return (VOXEL_FLAGS[id & 255] & VF_KINGDOM_CLOTH) !== 0;
}

export function isVoxelPartialProp(id: number): boolean {
  return (VOXEL_FLAGS[id & 255] & VF_PARTIAL_PROP) !== 0;
}

export function isVoxelOpaque(id: number): boolean {
  return (VOXEL_FLAGS[id & 255] & VF_OPAQUE) !== 0;
}

export function isVoxelSolidForCollision(id: number): boolean {
  return (VOXEL_FLAGS[id & 255] & VF_SOLID) !== 0;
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
  return (VOXEL_FLAGS[id & 255] & VF_EMISSIVE) !== 0;
}