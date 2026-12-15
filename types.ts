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
  // Desert, Tropical Jungle & Frozen Tundra terrain, flora & regional architecture voxels
  RED_SANDSTONE = 80,
  TEAL_GLAZE_TILE = 81,
  JUNGLE_GRASS = 82,
  TUNDRA_MOSS = 83,
  TURF_ROOF = 84,
  WOOD_PALM = 85,
  LEAVES_PALM = 86,
  WOOD_JUNGLE = 87,
  LEAVES_JUNGLE = 88,
  CACTUS = 89,
  BAMBOO = 90,
  SAMI_BLUE = 91,
  // Mountain mine gallery rails, ore carts, mineral veins, sconces & glowing crystals
  MINE_RAIL = 92,
  MINE_CART = 93,
  ORE_IRON = 94,
  ORE_GOLD = 95,
  TORCH_SCONCE = 96,
  CRYSTAL_AMETHYST = 97,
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
  GOLDEN_DESERT = 'Golden Desert',
  TROPICAL_JUNGLE = 'Tropical Jungle',
  FROZEN_TUNDRA = 'Frozen Tundra',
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

export type WeatherKind = 'clear' | 'rain' | 'thunderstorm' | 'snowstorm';
export type WeatherMode = 'auto' | WeatherKind;

export type FootstepSurface =
  | 'grass'
  | 'stone'
  | 'sand'
  | 'snow'
  | 'wood'
  | 'gravel'
  | 'water';

export type LandmarkKind =
  | 'village'
  | 'city'
  | 'castle'
  | 'farm'
  | 'ruins'
  | 'lighthouse'
  | 'observatory'
  | 'shrine'
  | 'stone_circle'
  | 'biome_poi';

export type SettlementTier =
  | 'capital'
  | 'city'
  | 'town'
  | 'village'
  | 'hamlet'
  | 'castle'
  | 'farm'
  | 'ruins'
  | 'lighthouse'
  | 'observatory'
  | 'shrine'
  | 'stone_circle'
  | 'biome_poi';

export type EconomyType =
  | 'maritime_fishing'
  | 'maritime_trade'
  | 'breadbasket_grain'
  | 'timber_craft'
  | 'highland_forge'
  | 'royal_trade'
  | 'frontier_defense'
  | 'ancient_relic'
  | 'coastal_beacon'
  | 'star_observatory'
  | 'sacred_grove'
  | 'megalith_mystery'
  | 'biome_wonder';

export type BiomePoiProximityTier = 'close' | 'medium' | 'wild';

export type BiomePoiCategory = 'monument' | 'nature' | 'camp' | 'sacred' | 'craft' | 'ruin';

export type BiomePoiId =
  // Golden Desert (6)
  | 'desert_pyramid'
  | 'desert_oasis'
  | 'desert_obelisk_ruins'
  | 'desert_caravanserai'
  | 'desert_sundial'
  | 'desert_colossus'
  // Tropical Jungle (6)
  | 'jungle_ziggurat'
  | 'jungle_lotus_pool'
  | 'jungle_bamboo_sanctuary'
  | 'jungle_giant_banyan'
  | 'jungle_deity_statue'
  | 'jungle_canopy_tower'
  // Frozen Tundra (6)
  | 'tundra_aurora_monolith'
  | 'tundra_reindeer_camp'
  | 'tundra_ice_citadel'
  | 'tundra_wind_totem'
  | 'tundra_hot_spring'
  | 'tundra_frozen_longship'
  // Grassy Plains (6)
  | 'plains_windmill'
  | 'plains_apiary_orchard'
  | 'plains_watchtower'
  | 'plains_traveler_camp'
  | 'plains_wishing_well'
  | 'plains_joust_arena'
  // Dense Forest (6)
  | 'forest_lumber_camp'
  | 'forest_elder_tree'
  | 'forest_mushroom_ring'
  | 'forest_moss_chapel'
  | 'forest_ranger_tower'
  | 'forest_herbalist_hut'
  // Whispering Taiga (6)
  | 'taiga_sawmill'
  | 'taiga_hunter_cairn'
  | 'taiga_trapper_lodge'
  | 'taiga_runestone_glade'
  | 'taiga_timber_bastion'
  | 'taiga_crystal_spring'
  // Autumn Woods (6)
  | 'autumn_cider_press'
  | 'autumn_tea_pavilion'
  | 'autumn_harvest_barn'
  | 'autumn_lantern_walk'
  | 'autumn_maple_shrine'
  | 'autumn_manor_ruins'
  // Blossom Grove (6)
  | 'blossom_pagoda'
  | 'blossom_zen_garden'
  | 'blossom_torii_gate'
  | 'blossom_gazebo'
  | 'blossom_terraced_garden'
  | 'blossom_bell_tower'
  // Golden Savanna (6)
  | 'savanna_giant_baobab'
  | 'savanna_watering_hole'
  | 'savanna_kraal_camp'
  | 'savanna_stone_arch'
  | 'savanna_sun_monolith'
  | 'savanna_trading_post'
  // Rocky Mountains (6)
  | 'mountain_mine_entrance'
  | 'mountain_monastery'
  | 'mountain_highland_forge'
  | 'mountain_signal_beacon'
  | 'mountain_stone_archway'
  | 'mountain_crystal_alcove';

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

export type ArchitecturalStyle = 'medieval' | 'arabic' | 'asian_hindu' | 'sami';

export type BuildingScaleTier = 'village' | 'town' | 'city' | 'capital';

export type BuildingShapeKind =
  | 'compact_gable'
  | 'l_wing'
  | 't_manor'
  | 'courtyard_u'
  | 'tower_house'
  | 'stepped_guildhall'
  | 'jettied_capital';

export type BuildingRoofStyle =
  | 'gable'
  | 'hipped'
  | 'mansard'
  | 'stepped_gable'
  | 'cross_gable'
  | 'flat_dome'
  | 'pagoda_eave'
  | 'lavvu_cone'
  | 'goahti_dome';

export interface BuildingBlueprint {
  role: BuildingRole;
  x: number;
  z: number;
  baseY: number;
  width: number;
  depth: number;
  wallHeight: number;
  stories: 1 | 2 | 3;
  archStyle?: ArchitecturalStyle;
  scaleTier?: BuildingScaleTier;
  shape?: BuildingShapeKind;
  roofStyle?: BuildingRoofStyle;
  jettySteps?: 0 | 1 | 2;
  hasTurret?: boolean;
  hasDormers?: boolean;
  hasOriel?: boolean;
  hasPortico?: boolean;
  hasSideLeanTo?: boolean;
  variantSeed?: number;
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
  isGrandQuay?: boolean;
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

export type LightAnchorKind = 'lantern' | 'torch' | 'crystal_cyan' | 'crystal_amethyst';

export interface LanternAnchor {
  x: number;
  y: number;
  z: number;
  kind?: LightAnchorKind;
}

export interface ChimneyAnchor {
  x: number;
  y: number;
  z: number;
}

export interface SettlementStreetSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
  tier: 'main' | 'secondary';
}

export interface MineTunnelSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  halfWidth: number;
  height: number;
  hasRails: boolean;
  hasSupports: boolean;
  isMainAdit?: boolean;
}

export interface MineChamberDescriptor {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  kind: 'junction' | 'ore_vault' | 'natural_cavern_breach';
}

export interface MineLayoutDescriptor {
  /** Cardinal horizontal unit vector pointing INTO the mountainside */
  dirX: number;
  dirZ: number;
  /** World-space horizontal bounding box covering forecourt + all galleries & caverns */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Lowest floor elevation reached by any gallery or chamber */
  minY: number;
  /** Deep underground galleries & branches */
  tunnels: MineTunnelSegment[];
  /** Junction halls, ore vaults & natural cavern breaches */
  chambers: MineChamberDescriptor[];
  /** Parked ore cart positions along the tracks */
  mineCarts: Array<{ x: number; y: number; z: number }>;
}

export interface LandmarkDescriptor {
  id: string;
  kind: LandmarkKind;
  tier: SettlementTier;
  poiSubtype?: BiomePoiId;
  poiCategory?: BiomePoiCategory;
  poiBiome?: BiomeId;
  archStyle?: ArchitecturalStyle;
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
  cityWallHalf?: number;
  cityRingOffset?: number;
  plazaRadius?: number;
  streets?: SettlementStreetSegment[];
  mineLayout?: MineLayoutDescriptor;
  campfirePos?: [number, number] | null;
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

export interface RoadBridgeSpan {
  /** Arc-length along road polyline where the bridge abutment starts */
  startDist: number;
  /** Arc-length along road polyline where the bridge abutment ends (strictly <= 50m span) */
  endDist: number;
  /** Deck voxel elevation at start abutment */
  startY: number;
  /** Deck voxel elevation at end abutment */
  endY: number;
  /** Graceful arch crown height in the center of the bridge */
  archRise: number;
}

export interface RoadSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  seed: number;
  tier: 'royal' | 'country';
  kingdomPaletteIdx: number;
  /** Precomputed terrain-aware centerline polyline [x0, z0, x1, z1, ...] */
  points?: Float32Array;
  /** Cumulative arc length in meters at each vertex of `points` */
  cumDist?: Float32Array;
  /** Coarse per-block [minX, maxX, minZ, maxZ] bounds (8 segments per block) for fast distance queries */
  subBounds?: Float32Array;
  /** Precomputed elevated bank-to-bank bridge spans (each strictly <= 50m) */
  bridges?: RoadBridgeSpan[];
  /** True arc length along `points` in meters (includes detours and mountain switchbacks) */
  totalLength?: number;
  /** Longest bridge span (abutment to abutment, meters) along this road (strictly <= 50m) */
  maxBridgeSpan?: number;
  /** True when the road includes serpentine zig-zag switchbacks on steep mountain relief */
  hasSwitchbacks?: boolean;
}

export interface WaterfallMistAnchor {
  x: number;
  y: number;
  z: number;
  topY: number;
  radius: number;
  intensity: number;
}

export interface TerrainColumnSample {
  /** Effective walkable top voxel height (includes elevated bridge deck when on a bridge) */
  height: number;
  /** Underlying ground / riverbed voxel height beneath any elevated bridge */
  terrainHeight: number;
  /** Elevated bridge deck voxel Y when on a bank-to-bank bridge, otherwise null */
  bridgeY: number | null;
  /** Distance from bridge start abutment (m) when on a bridge, used for even pier & arch spacing */
  bridgeLocalDist: number;
  /** Total span length (m) of the active bridge, or 0 */
  bridgeSpanLen: number;
  rawHeight: number;
  /** Effective water surface voxel Y (SEA_LEVEL for ocean/rivers, elevated Y for alpine lakes/plunge pools, or 0 if dry) */
  waterLevel: number;
  /** Top voxel Y of an active cascading waterfall sheet in this column (0 if none) */
  waterfallTopY: number;
  /** Bottom voxel Y of an active cascading waterfall sheet in this column (0 if none) */
  waterfallBottomY: number;
  /** 0..1 intensity of waterfall cascade / aerated plunge pool whitewater */
  waterfallFactor: number;
  /** 0..1 intensity of high-altitude alpine lake or plunge pool basin */
  alpineLakeFactor: number;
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
  | 'jovial'
  | 'grumpy'
  | 'mystical'
  | 'gossipy'
  | 'stoic';

export interface NpcIdentity {
  id: string;
  name: string;
  role: NpcRole;
  roleTitle: string;
  personality: NpcPersonality;
  temperamentLabel?: string;
  isBadMood?: boolean;
  voiceSeed?: number;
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

export interface DialogueRevealedPlace {
  id?: string;
  name: string;
  x: number;
  z: number;
  kind: 'landmark' | 'kingdom';
}

export interface DialogueMessage {
  id: string;
  topicLabel: string | null;
  text: string;
  mentionedTopics: Array<{ label: string; topicId: string }>;
  tone?: 'normal' | 'redirect' | 'dismissed';
  revealedPlaces?: DialogueRevealedPlace[];
}

export interface DialogueSession {
  npc: NpcIdentity;
  messages: DialogueMessage[];
  topics: DialogueTopic[];
  activeTopicId: string | null;
  visitedTopicIds: string[];
}

export type QuestMarkerState = 'none' | 'available' | 'in_progress' | 'turn_in';

export interface NearbyNpcPrompt {
  npcId: string;
  name: string;
  roleTitle: string;
  distance: number;
  activityLabel?: string;
  questMarker?: QuestMarkerState;
}

export interface BoatPrompt {
  kind: 'board' | 'disembark' | 'launch';
  title: string;
  subtitle: string;
  keyLabel: string;
}

export type QuestTaskType = 'fetch';
export type QuestStatus = 'available' | 'active' | 'ready_to_turn_in' | 'completed';
export type ShopItemId =
  | 'spyglass'
  | 'glider'
  | 'boat'
  | 'lantern_charm'
  | 'satchel_upgrade'
  | 'map_compass'
  | 'swift_boots';

export type ShopItemGroup = 'exploration' | 'upgrades';

export interface ShopItemDefinition {
  id: ShopItemId;
  group: ShopItemGroup;
  priceGold: number;
  visualKind: LostItemVisualKind;
  hotkey?: string;
  nameEn: string;
  nameFr: string;
  perkEn: string;
  perkFr: string;
  descriptionEn: string;
  descriptionFr: string;
}

export type InventoryItemCategory = 'quest' | 'gear' | 'misc';
export type LostItemVisualKind =
  | 'pouch'
  | 'tool'
  | 'key'
  | 'book'
  | 'lantern'
  | 'basket'
  | 'locket'
  | 'spyglass'
  | 'glider'
  | 'boat'
  | 'compass'
  | 'boots'
  | 'satchel';

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  category: InventoryItemCategory;
  visualKind: LostItemVisualKind;
  quantity: number;
  questId?: string;
  gearId?: ShopItemId;
  ownerNpcId?: string;
  ownerName?: string;
  ownerSettlementName?: string;
  acquiredAt: number;
}

export interface QuestTarget {
  landmarkId: string;
  landmarkName: string;
  landmarkKind: LandmarkKind;
  biome: BiomeId;
  x: number;
  y: number;
  z: number;
}

export interface QuestRecord {
  id: string;
  taskType: QuestTaskType;
  status: QuestStatus;
  title: string;
  pitch: string;
  objectiveText: string;
  turnInText: string;
  itemName: string;
  itemDescription: string;
  itemVisual: LostItemVisualKind;
  giverNpcId: string;
  giverName: string;
  giverRoleTitle: string;
  giverSettlementId: string;
  giverSettlementName: string;
  giverX: number;
  giverZ: number;
  target: QuestTarget;
  itemCollected: boolean;
  rewardGold: number;
  createdAt: number;
  completedAt?: number;
}

export interface QuestProgressSnapshot {
  activeQuests: QuestRecord[];
  pinnedQuestId: string | null;
  completedCount: number;
  gold: number;
  inventory: InventoryItem[];
  maxInventorySlots: number;
  ownedGear: ShopItemId[];
}

export interface LostItemPickupPrompt {
  questId: string;
  itemName: string;
  itemVisual: LostItemVisualKind;
  questTitle: string;
  ownerName: string;
  distance: number;
}

export interface ProjectedQuestPin {
  questId: string;
  title: string;
  taskType: QuestTaskType;
  status: QuestStatus;
  objectiveLabel: string;
  isPinned: boolean;
  worldX: number;
  worldZ: number;
  screenX: number;
  screenY: number;
  distanceFromPlayer: number;
}

export interface CaravanDestination {
  landmarkId: string;
  name: string;
  subtitle: string;
  tier: SettlementTier;
  biome: BiomeId;
  isCapital: boolean;
  sameKingdom: boolean;
  kingdomName: string;
  distanceMeters: number;
  estimatedSeconds: number;
  fareGold: number;
  bearingDeg: number;
  hasRoyalRoad: boolean;
  discovered: boolean;
  worldX: number;
  worldZ: number;
}

export interface CaravanStationContext {
  originLandmarkId: string;
  originName: string;
  originTier: SettlementTier;
  kingdom: KingdomCrestData;
  masterName: string;
  draftAnimalLabel: string;
  playerGold: number;
  destinations: CaravanDestination[];
}

export interface CaravanPostPrompt {
  landmarkId: string;
  landmarkName: string;
  masterName: string;
  destinationCount: number;
  distance: number;
}

export interface CaravanRideState {
  originName: string;
  destinationName: string;
  destinationTier: SettlementTier;
  kingdomName: string;
  progress: number; // 0..1
  remainingMeters: number;
  estimatedSeconds: number;
  speedMetersPerSec: number;
}

export interface ShipDestination {
  landmarkId: string;
  name: string;
  subtitle: string;
  tier: SettlementTier;
  biome: BiomeId;
  isCapital: boolean;
  sameKingdom: boolean;
  kingdomName: string;
  distanceMeters: number;
  estimatedSeconds: number;
  fareGold: number;
  bearingDeg: number;
  discovered: boolean;
  worldX: number;
  worldZ: number;
}

export interface HarborStationContext {
  originLandmarkId: string;
  originName: string;
  originTier: SettlementTier;
  kingdom: KingdomCrestData;
  harborMasterName: string;
  vesselName: string;
  vesselClassLabel: string;
  playerGold: number;
  destinations: ShipDestination[];
}

export interface HarborPostPrompt {
  landmarkId: string;
  landmarkName: string;
  harborMasterName: string;
  vesselName: string;
  destinationCount: number;
  distance: number;
}

export interface ShipVoyageState {
  originName: string;
  destinationName: string;
  destinationTier: SettlementTier;
  kingdomName: string;
  vesselName: string;
  progress: number; // 0..1
  remainingMeters: number;
  estimatedSeconds: number;
  speedMetersPerSec: number;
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
  weather: WeatherKind;
  weatherMode: WeatherMode;
  weatherIntensity: number;
  isDayCyclePaused: boolean;
  isGliding: boolean;
  isClimbing: boolean;
  isSwimming: boolean;
  isSailing: boolean;
  isSailDeployed: boolean;
  isRidingCaravan: boolean;
  isRidingShip: boolean;
  isSitting: boolean;
  isInCave: boolean;
  isSpyglassActive: boolean;
  spyglassZoom: number;
  ownedGear: ShopItemId[];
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
  nearbyLostItem: LostItemPickupPrompt | null;
  nearbyCaravanPost: CaravanPostPrompt | null;
  caravanRide: CaravanRideState | null;
  nearbyHarborPost: HarborPostPrompt | null;
  shipVoyage: ShipVoyageState | null;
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
  poiSubtype?: BiomePoiId;
  poiCategory?: BiomePoiCategory;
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
  questPins: ProjectedQuestPin[];
  regions: ProjectedRegionLabel[];
  kingdoms: ProjectedKingdomLabel[];
}

export type AchievementCategory = 'alpine' | 'caves' | 'landmarks';
export type AchievementTier = 'bronze' | 'silver' | 'gold';
export type AchievementEmblemKind =
  | 'peak_snow'
  | 'peak_cloud'
  | 'peak_crown'
  | 'waterfall'
  | 'cave_arch'
  | 'cave_depth'
  | 'cave_crystal'
  | 'cave_compass'
  | 'ruins'
  | 'observatory'
  | 'megalith'
  | 'lighthouse'
  | 'wonder'
  | 'chronicle';

export type AchievementId =
  | 'snowline_climber'
  | 'cloudpiercer_summit'
  | 'roof_of_the_world'
  | 'glacial_waters'
  | 'first_grotto'
  | 'subterranean_delver'
  | 'abyssal_heart'
  | 'cavern_cartographer'
  | 'ancient_seeker'
  | 'star_gazer'
  | 'megalith_walker'
  | 'beacon_watcher'
  | 'biome_wonder_collector'
  | 'legendary_chronicler';

export interface AchievementDefinition {
  id: AchievementId;
  category: AchievementCategory;
  tier: AchievementTier;
  emblem: AchievementEmblemKind;
  rewardGold: number;
  targetValue: number;
  unitEn?: string;
  unitFr?: string;
  titleEn: string;
  titleFr: string;
  descriptionEn: string;
  descriptionFr: string;
  hintEn: string;
  hintFr: string;
}

export interface AchievementProgressEntry {
  id: AchievementId;
  unlocked: boolean;
  unlockedAt: number | null;
  currentValue: number;
  targetValue: number;
  discoveredPlaceName?: string | null;
}

export interface AchievementStatsSnapshot {
  highestAltitude: number;
  deepestCaveDepth: number;
  lowestCaveY: number | null;
  caveSectorsVisited: number;
  biomeWondersDiscovered: number;
  legendaryClassesDiscovered: number;
}

export interface AchievementSnapshot {
  entries: AchievementProgressEntry[];
  unlockedCount: number;
  totalCount: number;
  stats: AchievementStatsSnapshot;
}

export interface AchievementUnlockEvent {
  definition: AchievementDefinition;
  discoveredPlaceName?: string | null;
  rewardGold: number;
}

