export enum VoxelId {
  AIR = 0,
  GRASS = 1,
  MEADOW_GRASS = 2,
  DIRT = 3,
  STONE = 4,
  CLIFF_STONE = 5,
  SNOW = 6,
  SAND = 7,
  WATER = 8,
  WOOD_OAK = 9,
  WOOD_PINE = 10,
  LEAVES_OAK = 11,
  LEAVES_PINE = 12,
  LEAVES_AUTUMN = 13,
  COBBLE = 14,
  PLANK = 15,
  PLASTER = 16,
  ROOF_TERRACOTTA = 17,
  ROOF_SLATE = 18,
  ROOF_THATCH = 19,
  LANTERN = 20,
  WINDOW_LIT = 21,
  GLOW_MOSS = 22,
  CRYSTAL = 23,
  FLOWER_GOLD = 24,
  FLOWER_CORAL = 25,
  FLOWER_SKY = 26,
  PATH_GRAVEL = 27,
  TIMBER_DARK = 28,
  BRICK_CHIMNEY = 29,
  CAMPFIRE_EMBER = 30,
  HAY = 31,
  // Architectural, interior & agricultural voxels
  STONE_BRICK = 32,
  MOSSY_BRICK = 33,
  DARK_SLATE = 34,
  FARMLAND = 35,
  WHEAT_CROP = 36,
  BOOKSHELF = 37,
  CARPET_RED = 38,
  CARPET_BLUE = 39,
  ANVIL_IRON = 40,
  FORGE_FIRE = 41,
  TABLE_WOOD = 42,
  BREAD_SHELF = 43,
  BANNER_GOLD = 44,
  BANNER_CRIMSON = 45,
  AWNING_STRIPE = 46,
  FENCE_WOOD = 47,
  // Expanded biome terrain & flora voxels
  FOREST_MOSS = 48,
  SAVANNA_GRASS = 49,
  ROCKY_SCREE = 50,
  WOOD_BIRCH = 51,
  WOOD_ACACIA = 52,
  LEAVES_BIRCH = 53,
  LEAVES_SAKURA = 54,
  LEAVES_ACACIA = 55,
  LEAVES_WILLOW = 56,
  TALL_GRASS = 57,
  FERN = 58,
  SHRUB = 59,
  BERRY_BUSH = 60,
  REED = 61,
  MUSHROOM = 62,
  FLOWER_LAVENDER = 63,
  ROCK_CLUSTER = 64,
  // Church & specialty shop architectural voxels
  STAINED_GLASS = 65,
  AWNING_BLUE = 66,
  FISH_CRATE = 67,
  LOG_STACK = 68,
  BED_QUILT = 69,
  INN_SIGN = 70,
  // Kingdom visual identity, heraldry & maritime port voxels
  ROOF_EMERALD = 71,
  ROOF_ROYAL_BLUE = 72,
  ROOF_OCHRE = 73,
  SANDSTONE_BRICK = 74,
  WHITE_MARBLE = 75,
  BANNER_PRIMARY = 76,
  BANNER_SECONDARY = 77,
  PIER_WOOD = 78,
  COASTAL_ROCK = 79,
}

export enum BiomeId {
  OPEN_SEA = 'Open Sea',
  COASTAL_SHORE = 'Coastal Shore',
  GRASSY_PLAINS = 'Grassy Plains',
  DENSE_FOREST = 'Dense Forest',
  PINE_TAIGA = 'Whispering Taiga',
  AUTUMN_WOODS = 'Autumn Woods',
  BLOSSOM_GROVE = 'Blossom Grove',
  SUNBAKED_SAVANNA = 'Golden Savanna',
  RIVER_VALLEY = 'River Valley',
  ROCKY_MOUNTAINS = 'Rocky Mountains',
  ALPINE_PEAKS = 'Snowy Peaks',
  CAVERN_DEPTHS = 'Echoing Grotto',
}

export type TimePhase =
  | 'Dawn'
  | 'Morning'
  | 'Midday'
  | 'Afternoon'
  | 'Golden Hour'
  | 'Twilight'
  | 'Starlit Night';

export type LandmarkKind = 'village' | 'city' | 'castle' | 'farm' | 'ruins';

export type SettlementTier =
  | 'capital'
  | 'city'
  | 'town'
  | 'village'
  | 'hamlet'
  | 'castle'
  | 'farm'
  | 'ruins';

export type EconomyType =
  | 'maritime_fishing'
  | 'maritime_trade'
  | 'breadbasket_grain'
  | 'timber_craft'
  | 'highland_forge'
  | 'royal_trade'
  | 'frontier_defense'
  | 'ancient_relic';

export type FlagPattern =
  | 'bicolor_v'
  | 'bicolor_h'
  | 'quartered'
  | 'chevron'
  | 'cross'
  | 'nordic';

export type FlagEmblem =
  | 'crown'
  | 'sun'
  | 'anchor'
  | 'tower'
  | 'tree'
  | 'star'
  | 'fleur'
  | 'shield';

export interface KingdomArchitecturalTheme {
  primaryRoof: VoxelId;
  secondaryRoof: VoxelId;
  masonry: VoxelId;
  wallPlaster: VoxelId;
  trimWood: VoxelId;
}

export interface KingdomCrestData {
  id: string;
  name: string;
  shortName: string;
  paletteIdx: number;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  pattern: FlagPattern;
  emblem: FlagEmblem;
}

export interface KingdomDescriptor extends KingdomCrestData {
  cellX: number;
  cellZ: number;
  motto: string;
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  theme: KingdomArchitecturalTheme;
  centerX: number;
  centerZ: number;
}

export type BuildingRole =
  | 'cottage'
  | 'bakery'
  | 'armory'
  | 'village_hall'
  | 'church'
  | 'inn'
  | 'carpenter'
  | 'fish_stall'
  | 'townhouse'
  | 'barn'
  | 'market_stall';

export type NpcRole =
  | 'villager'
  | 'baker'
  | 'blacksmith'
  | 'mayor'
  | 'guard'
  | 'farmer'
  | 'carpenter'
  | 'fishmonger'
  | 'priest'
  | 'innkeeper'
  | 'merchant'
  | 'explorer';

export type NpcActivity =
  | 'sleeping'
  | 'waking'
  | 'working'
  | 'socializing'
  | 'commuting'
  | 'patrolling'
  | 'traveling';

export interface BuildingBlueprint {
  role: BuildingRole;
  x: number;
  z: number;
  baseY: number;
  width: number;
  depth: number;
  wallHeight: number;
  stories: 1 | 2;
  roofVoxel: VoxelId;
  wallVoxel: VoxelId;
  masonryVoxel: VoxelId;
  trimVoxel: VoxelId;
  kingdomPaletteIdx: number;
  facing: 0 | 1 | 2 | 3; // 0:+Z, 1:-Z, 2:+X, 3:-X
  hasChimney: boolean;
  chimneyPos: [number, number, number];
}

export interface WindmillBlueprint {
  x: number;
  z: number;
  baseY: number;
  height: number;
  facing: 0 | 1 | 2 | 3;
  hubPos: [number, number, number];
}

export interface CropFieldBlueprint {
  x: number;
  z: number;
  width: number;
  depth: number;
  baseY: number;
}

export interface HarborPierBlueprint {
  startX: number;
  startZ: number;
  dirX: number;
  dirZ: number;
  length: number;
  width: number;
  baseY: number;
}

export interface FlagPoleBlueprint {
  x: number;
  z: number;
  baseY: number;
  height: number;
  dirX: number;
  dirZ: number;
}

export interface NpcSpawnBlueprint {
  role: NpcRole;
  x: number;
  z: number;
  baseY: number;
  homeWaypoints: Array<[number, number]>;
}

export interface LanternAnchor {
  x: number;
  y: number;
  z: number;
}

export interface ChimneyAnchor {
  x: number;
  y: number;
  z: number;
}

export interface LandmarkDescriptor {
  id: string;
  kind: LandmarkKind;
  tier: SettlementTier;
  economy: EconomyType;
  economyLabel: string;
  kingdomId: string;
  kingdomName: string;
  kingdomPaletteIdx: number;
  name: string;
  subtitle: string;
  subtitleFr: string;
  description: string;
  descriptionFr: string;
  centerX: number;
  centerZ: number;
  baseY: number;
  radius: number;
  spirePos: [number, number, number] | null; // [worldX, baseY, worldZ] of church bell tower for horizon skyline
  buildings: BuildingBlueprint[];
  piers: HarborPierBlueprint[];
  flagPoles: FlagPoleBlueprint[];
  windmill: WindmillBlueprint | null;
  cropFields: CropFieldBlueprint[];
  lanterns: LanternAnchor[];
  chimneys: ChimneyAnchor[];
  waypoints: Array<[number, number]>;
  npcs: NpcSpawnBlueprint[];
  seedOffset: number;
}

export interface RoadSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  seed: number;
  tier: 'royal' | 'country';
  kingdomPaletteIdx: number;
}

export interface TerrainColumnSample {
  height: number;
  rawHeight: number;
  biome: BiomeId;
  riverFactor: number;
  seaFactor: number;
  coastFactor: number;
  mountainFactor: number;
  moisture: number;
  autumnFactor: number;
  landmarkBlend: number;
  landmark: LandmarkDescriptor | null;
  onRoad: boolean;
  roadTier: 'royal' | 'country' | null;
}

export type NpcPersonality =
  | 'warm'
  | 'proud'
  | 'weary'
  | 'curious'
  | 'scholarly'
  | 'jovial';

export interface NpcIdentity {
  id: string;
  name: string;
  role: NpcRole;
  roleTitle: string;
  personality: NpcPersonality;
  homeLandmarkId: string;
  homeLandmarkName: string;
  kingdom: KingdomCrestData;
  currentActivity?: NpcActivity;
  travelRoute?: {
    fromName: string;
    toName: string;
    partyKind: 'merchant' | 'explorer';
  };
}

export type DialogueCategory = 'identity' | 'place' | 'nearby' | 'rumors' | 'kingdom';

export interface DialogueTopic {
  id: string;
  label: string;
  category: DialogueCategory;
  isNew?: boolean;
}

export interface DialogueMessage {
  id: string;
  topicLabel: string | null;
  text: string;
  mentionedTopics: Array<{ label: string; topicId: string }>;
}

export interface DialogueSession {
  npc: NpcIdentity;
  messages: DialogueMessage[];
  topics: DialogueTopic[];
  activeTopicId: string | null;
  visitedTopicIds: string[];
}

export interface NearbyNpcPrompt {
  npcId: string;
  name: string;
  roleTitle: string;
  distance: number;
  activityLabel?: string;
}

export interface BoatPrompt {
  kind: 'board' | 'disembark' | 'launch';
  title: string;
  subtitle: string;
  keyLabel: string;
}

export interface HudSnapshot {
  biome: BiomeId;
  regionName: string;
  kingdom: KingdomCrestData | null;
  altitude: number;
  headingDeg: number;
  cardinal: string;
  timeOfDay: number;
  timeFormatted: string;
  timePhase: TimePhase;
  isDayCyclePaused: boolean;
  isGliding: boolean;
  isClimbing: boolean;
  isSwimming: boolean;
  isSailing: boolean;
  isInCave: boolean;
  isPointerLocked: boolean;
  isMapOpen: boolean;
  discoveredCount: number;
  activeLandmarkName: string | null;
  activeLandmarkSubtitle: string | null;
  activeLandmarkDescription: string | null;
  activeLandmarkEconomy: string | null;
  nearestLandmarkName: string | null;
  nearestLandmarkKind: LandmarkKind | null;
  nearestLandmarkDist: number;
  nearestLandmarkBearingDeg: number;
  seed: number;
  audioEnabled: boolean;
  audioVolume: number;
  loadedChunks: number;
  hasActiveCamp: boolean;
  canPackCamp: boolean;
  canLaunchBoat: boolean;
  nearbyNpc: NearbyNpcPrompt | null;
  boatPrompt: BoatPrompt | null;
  restPrompt: {
    kind: 'inn' | 'camp';
    title: string;
    subtitle: string;
  } | null;
  sleepState: {
    active: boolean;
    title: string;
    subtitle: string;
  } | null;
}

export interface ProjectedMapMarker {
  id: string;
  kind: LandmarkKind;
  tier: SettlementTier;
  economy: EconomyType;
  economyLabel: string;
  kingdomName: string;
  kingdomPrimaryHex: string;
  kingdomSecondaryHex: string;
  name: string;
  subtitle: string;
  description: string;
  discovered: boolean;
  worldX: number;
  worldZ: number;
  screenX: number;
  screenY: number;
  distanceFromPlayer: number;
}

export interface ProjectedRegionLabel {
  id: string;
  name: string;
  biome: BiomeId;
  kingdomName: string;
  screenX: number;
  screenY: number;
}

export interface ProjectedKingdomLabel {
  crest: KingdomCrestData;
  motto: string;
  screenX: number;
  screenY: number;
}

export interface MapOverlaySnapshot {
  centerRegionName: string;
  centerKingdom: KingdomCrestData | null;
  centerBiome: string;
  centerWorldX: number;
  centerWorldZ: number;
  zoomLevel: number;
  showBorders: boolean;
  playerScreenX: number;
  playerScreenY: number;
  playerVisible: boolean;
  playerHeadingScreenRad: number;
  markers: ProjectedMapMarker[];
  regions: ProjectedRegionLabel[];
  kingdoms: ProjectedKingdomLabel[];
}
