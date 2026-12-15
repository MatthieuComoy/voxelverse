import { BiomePoiId, LandmarkDescriptor } from '../types';

/**
 * Distinct environmental soundscape profiles tailored to each of the 60 biome POIs
 * and classic world discovery landmarks.
 */
export type PoiAmbienceProfile =
  | 'none'
  | 'ruin_echo'
  | 'desert_monument'
  | 'oasis_spring'
  | 'hot_spring'
  | 'jungle_temple'
  | 'crystal_aurora'
  | 'zen_sacred'
  | 'bell_sanctuary'
  | 'frozen_ship'
  | 'lumber_mill'
  | 'mine_work'
  | 'windmill_farm'
  | 'apiary_meadow'
  | 'camp_caravan'
  | 'beacon_tower'
  | 'ancient_tree'
  | 'arena_crowd';

/**
 * Exhaustive mapping covering all 60 biome-specific Points of Interest (6 per each of the 10 land biomes).
 */
export const BIOME_POI_AUDIO_PROFILE: Record<BiomePoiId, PoiAmbienceProfile> = {
  // 1. GOLDEN DESERT (6)
  desert_pyramid: 'desert_monument',
  desert_oasis: 'oasis_spring',
  desert_obelisk_ruins: 'ruin_echo',
  desert_caravanserai: 'camp_caravan',
  desert_sundial: 'desert_monument',
  desert_colossus: 'desert_monument',

  // 2. TROPICAL JUNGLE (6)
  jungle_ziggurat: 'jungle_temple',
  jungle_lotus_pool: 'oasis_spring',
  jungle_bamboo_sanctuary: 'jungle_temple',
  jungle_giant_banyan: 'ancient_tree',
  jungle_deity_statue: 'jungle_temple',
  jungle_canopy_tower: 'beacon_tower',

  // 3. FROZEN TUNDRA (6)
  tundra_aurora_monolith: 'crystal_aurora',
  tundra_reindeer_camp: 'camp_caravan',
  tundra_ice_citadel: 'crystal_aurora',
  tundra_wind_totem: 'beacon_tower',
  tundra_hot_spring: 'hot_spring',
  tundra_frozen_longship: 'frozen_ship',

  // 4. GRASSY PLAINS (6)
  plains_windmill: 'windmill_farm',
  plains_apiary_orchard: 'apiary_meadow',
  plains_watchtower: 'beacon_tower',
  plains_traveler_camp: 'camp_caravan',
  plains_wishing_well: 'oasis_spring',
  plains_joust_arena: 'arena_crowd',

  // 5. DENSE FOREST (6)
  forest_lumber_camp: 'lumber_mill',
  forest_elder_tree: 'ancient_tree',
  forest_mushroom_ring: 'ancient_tree',
  forest_moss_chapel: 'zen_sacred',
  forest_ranger_tower: 'beacon_tower',
  forest_herbalist_hut: 'camp_caravan',

  // 6. PINE TAIGA (6)
  taiga_sawmill: 'lumber_mill',
  taiga_hunter_cairn: 'ruin_echo',
  taiga_trapper_lodge: 'camp_caravan',
  taiga_runestone_glade: 'ruin_echo',
  taiga_timber_bastion: 'beacon_tower',
  taiga_crystal_spring: 'hot_spring',

  // 7. AUTUMN WOODS (6)
  autumn_cider_press: 'lumber_mill',
  autumn_tea_pavilion: 'zen_sacred',
  autumn_harvest_barn: 'windmill_farm',
  autumn_lantern_walk: 'zen_sacred',
  autumn_maple_shrine: 'zen_sacred',
  autumn_manor_ruins: 'ruin_echo',

  // 8. BLOSSOM GROVE (6)
  blossom_pagoda: 'zen_sacred',
  blossom_zen_garden: 'zen_sacred',
  blossom_torii_gate: 'zen_sacred',
  blossom_gazebo: 'zen_sacred',
  blossom_terraced_garden: 'oasis_spring',
  blossom_bell_tower: 'bell_sanctuary',

  // 9. SUNBAKED SAVANNA (6)
  savanna_giant_baobab: 'ancient_tree',
  savanna_watering_hole: 'oasis_spring',
  savanna_kraal_camp: 'camp_caravan',
  savanna_stone_arch: 'ruin_echo',
  savanna_sun_monolith: 'bell_sanctuary',
  savanna_trading_post: 'camp_caravan',

  // 10. ROCKY MOUNTAINS (6)
  mountain_mine_entrance: 'mine_work',
  mountain_monastery: 'bell_sanctuary',
  mountain_highland_forge: 'mine_work',
  mountain_signal_beacon: 'beacon_tower',
  mountain_stone_archway: 'ruin_echo',
  mountain_crystal_alcove: 'crystal_aurora',
};

/**
 * Resolves the environmental soundscape profile for any LandmarkDescriptor (both the 60 biome POIs
 * and classic world landmarks).
 */
export function resolvePoiAmbienceProfile(lm: LandmarkDescriptor | null): PoiAmbienceProfile {
  if (!lm) return 'none';
  if (lm.kind === 'biome_poi' && lm.poiSubtype) {
    return BIOME_POI_AUDIO_PROFILE[lm.poiSubtype] ?? 'ruin_echo';
  }
  switch (lm.kind) {
    case 'ruins':
    case 'stone_circle':
      return 'ruin_echo';
    case 'shrine':
      return 'zen_sacred';
    case 'observatory':
      return 'crystal_aurora';
    case 'lighthouse':
    case 'castle':
      return 'beacon_tower';
    case 'farm':
      return 'windmill_farm';
    default:
      return 'none';
  }
}

/**
 * Returns true if this POI profile has hollow stone/chamber acoustics that produce subtle echoes
 * (ruins, pyramids, ziggurats, monasteries, mines, crystal alcoves, etc.).
 */
export function isEchoingPoiProfile(profile: PoiAmbienceProfile): boolean {
  return (
    profile === 'ruin_echo' ||
    profile === 'desert_monument' ||
    profile === 'jungle_temple' ||
    profile === 'mine_work' ||
    profile === 'crystal_aurora' ||
    profile === 'bell_sanctuary'
  );
}
