import {
  BiomeId,
  DialogueCategory,
  EconomyType,
  KingdomCrestData,
  LandmarkKind,
  NpcActivity,
  NpcPersonality,
  NpcRole,
  QuestTaskType,
  SettlementTier,
  TimePhase,
  WeatherKind,
} from './types';

export type Language = 'en' | 'fr';

const LANG_STORAGE_KEY = 'voxelverse_language_v1';

export function loadInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    // Ignore storage access errors
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    if (navigator.language.toLowerCase().startsWith('fr')) return 'fr';
  }
  return 'en';
}

export function saveLanguage(lang: Language): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage access errors
  }
}

export const BIOME_LABELS: Record<Language, Record<BiomeId, string>> = {
  en: {
    [BiomeId.OPEN_SEA]: 'Open Sea',
    [BiomeId.COASTAL_SHORE]: 'Coastal Shore',
    [BiomeId.GRASSY_PLAINS]: 'Grassy Plains',
    [BiomeId.DENSE_FOREST]: 'Dense Forest',
    [BiomeId.PINE_TAIGA]: 'Whispering Taiga',
    [BiomeId.AUTUMN_WOODS]: 'Autumn Woods',
    [BiomeId.BLOSSOM_GROVE]: 'Blossom Grove',
    [BiomeId.SUNBAKED_SAVANNA]: 'Golden Savanna',
    [BiomeId.GOLDEN_DESERT]: 'Golden Desert',
    [BiomeId.TROPICAL_JUNGLE]: 'Tropical Jungle',
    [BiomeId.FROZEN_TUNDRA]: 'Frozen Tundra',
    [BiomeId.RIVER_VALLEY]: 'River Valley',
    [BiomeId.ROCKY_MOUNTAINS]: 'Rocky Mountains',
    [BiomeId.ALPINE_PEAKS]: 'Snowy Peaks',
    [BiomeId.CAVERN_DEPTHS]: 'Echoing Grotto',
  },
  fr: {
    [BiomeId.OPEN_SEA]: 'Haute mer',
    [BiomeId.COASTAL_SHORE]: 'Rivage côtier',
    [BiomeId.GRASSY_PLAINS]: 'Plaines verdoyantes',
    [BiomeId.DENSE_FOREST]: 'Forêt dense',
    [BiomeId.PINE_TAIGA]: 'Taïga murmurante',
    [BiomeId.AUTUMN_WOODS]: "Bois d'automne",
    [BiomeId.BLOSSOM_GROVE]: 'Bosquet en fleurs',
    [BiomeId.SUNBAKED_SAVANNA]: 'Savane dorée',
    [BiomeId.GOLDEN_DESERT]: 'Désert doré',
    [BiomeId.TROPICAL_JUNGLE]: 'Jungle tropicale',
    [BiomeId.FROZEN_TUNDRA]: 'Toundra arctique',
    [BiomeId.RIVER_VALLEY]: 'Vallée fluviale',
    [BiomeId.ROCKY_MOUNTAINS]: 'Montagnes rocheuses',
    [BiomeId.ALPINE_PEAKS]: 'Sommets enneigés',
    [BiomeId.CAVERN_DEPTHS]: 'Grotte résonnante',
  },
};

export function translateBiome(biome: BiomeId | string, lang: Language): string {
  if (biome === 'Fog of War') {
    return lang === 'fr' ? 'Brouillard de guerre' : 'Fog of War';
  }
  const map = BIOME_LABELS[lang];
  return (map as Record<string, string>)[biome] ?? biome;
}

export const TIME_PHASE_LABELS: Record<Language, Record<TimePhase, string>> = {
  en: {
    Dawn: 'Dawn',
    Morning: 'Morning',
    Midday: 'Midday',
    Afternoon: 'Afternoon',
    'Golden Hour': 'Golden Hour',
    Twilight: 'Twilight',
    'Starlit Night': 'Starlit Night',
  },
  fr: {
    Dawn: 'Aube',
    Morning: 'Matin',
    Midday: 'Midi',
    Afternoon: 'Après-midi',
    'Golden Hour': 'Heure dorée',
    Twilight: 'Crépuscule',
    'Starlit Night': 'Nuit étoilée',
  },
};

export function translateTimePhase(phase: TimePhase, lang: Language): string {
  return TIME_PHASE_LABELS[lang][phase] ?? phase;
}

export const WEATHER_LABELS: Record<Language, Record<WeatherKind, string>> = {
  en: {
    clear: 'Clear Skies',
    rain: 'Rain Shower',
    thunderstorm: 'Thunderstorm',
    snowstorm: 'Mountain Snowstorm',
  },
  fr: {
    clear: 'Ciel dégagé',
    rain: 'Averse de pluie',
    thunderstorm: 'Orage',
    snowstorm: 'Tempête de neige',
  },
};

export function translateWeather(weather: WeatherKind, lang: Language): string {
  return WEATHER_LABELS[lang][weather] ?? weather;
}

const CARDINAL_LABELS: Record<Language, Record<string, string>> = {
  en: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SW', W: 'W', NW: 'NW' },
  fr: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' },
};

export function translateCardinal(cardinal: string, lang: Language): string {
  return CARDINAL_LABELS[lang][cardinal] ?? cardinal;
}

export function bearingToCardinal(deg: number, lang: Language): string {
  const dirs =
    lang === 'fr'
      ? ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
      : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export const ECONOMY_LABELS_I18N: Record<Language, Record<EconomyType, string>> = {
  en: {
    maritime_fishing: 'Fishing & Harbor',
    maritime_trade: 'Maritime Trade',
    breadbasket_grain: 'Grain & Bakery',
    timber_craft: 'Timber & Craft',
    highland_forge: 'Stone & Forge',
    royal_trade: 'Royal Market',
    frontier_defense: 'Border Garrison',
    ancient_relic: 'Ancient Relics',
    coastal_beacon: 'Coastal Beacon',
    star_observatory: 'Star Observatory',
    sacred_grove: 'Sacred Shrine',
    megalith_mystery: 'Standing Stones',
    biome_wonder: 'Biome Landmark',
  },
  fr: {
    maritime_fishing: 'Pêche et port',
    maritime_trade: 'Commerce maritime',
    breadbasket_grain: 'Céréales et boulangerie',
    timber_craft: 'Bois et artisanat',
    highland_forge: 'Pierre et forge',
    royal_trade: 'Marché royal',
    frontier_defense: 'Garnison frontalière',
    ancient_relic: 'Reliques antiques',
    coastal_beacon: 'Phare côtier',
    star_observatory: 'Observatoire céleste',
    sacred_grove: 'Sanctuaire sacré',
    megalith_mystery: 'Cercle mégalithique',
    biome_wonder: 'Lieu remarquable',
  },
};

export const ECONOMY_SHORT_LABELS: Record<Language, Record<EconomyType, string>> = {
  en: {
    maritime_fishing: 'Fishing',
    maritime_trade: 'Sea Trade',
    breadbasket_grain: 'Grain',
    timber_craft: 'Timber',
    highland_forge: 'Forge',
    royal_trade: 'Royal Trade',
    frontier_defense: 'Garrison',
    ancient_relic: 'Relic',
    coastal_beacon: 'Beacon',
    star_observatory: 'Stars',
    sacred_grove: 'Shrine',
    megalith_mystery: 'Stones',
    biome_wonder: 'Wonder',
  },
  fr: {
    maritime_fishing: 'Pêche',
    maritime_trade: 'Port',
    breadbasket_grain: 'Céréales',
    timber_craft: 'Bois',
    highland_forge: 'Forge',
    royal_trade: 'Marché',
    frontier_defense: 'Garnison',
    ancient_relic: 'Reliques',
    coastal_beacon: 'Phare',
    star_observatory: 'Étoiles',
    sacred_grove: 'Sanctuaire',
    megalith_mystery: 'Mégalithes',
    biome_wonder: 'Site',
  },
};

const REALM_TITLE_FR: Record<string, string> = {
  'Kingdom of': 'Royaume de',
  'Grand Duchy of': 'Grand-Duché de',
  'Crown of': 'Couronne de',
  'Realm of': 'Domaine de',
  'Principality of': 'Principauté de',
  'Marches of': 'Marches de',
  'Freehold of': 'Terre libre de',
  'Sovereignty of': 'Souveraineté de',
};

const REALM_MOTTO_FR: Record<string, string> = {
  'Steadfast as the Mountain': 'Inébranlable comme la montagne',
  'By Wind and Tide': 'Par le vent et la marée',
  'Golden Harvest, Peaceful Hearth': "Moisson d'or, foyer paisible",
  'Under Sun and Spire': 'Sous le soleil et le clocher',
  'Honour in Craft and Trade': "Honneur dans l'artisanat et le négoce",
  'Where Rivers Meet the Sea': 'Là où les rivières rejoignent la mer',
  'Strong Walls, Open Gates': 'Murs solides, portes ouvertes',
  'Rooted in Stone and Timber': 'Enraciné dans la pierre et le bois',
  'Guided by the Morning Star': "Guidé par l'étoile du matin",
  'Crown of the Rolling Vales': 'Couronne des vallons verdoyants',
};

export function translateKingdomName(name: string, lang: Language): string {
  if (lang === 'en') return name;
  if (name === 'Uncharted Waters') return 'Eaux inexplorées';
  for (const [enPrefix, frPrefix] of Object.entries(REALM_TITLE_FR)) {
    if (name.startsWith(`${enPrefix} `)) {
      const rest = name.slice(enPrefix.length + 1);
      // Use French elision d' before vowels (A, E, I, O, U, Y)
      if (/^[AEIOUYaeiouyÉÈÊÂÔ]/.test(rest) && frPrefix.endsWith(' de')) {
        return `${frPrefix.slice(0, -3)} d'${rest}`;
      }
      return `${frPrefix} ${rest}`;
    }
  }
  return name;
}

export function translateKingdomCrest(
  crest: KingdomCrestData | null,
  lang: Language
): KingdomCrestData | null {
  if (!crest) return null;
  if (lang === 'en') return crest;
  return {
    ...crest,
    name: translateKingdomName(crest.name, lang),
  };
}

export function translateKingdomMotto(motto: string, lang: Language): string {
  if (lang === 'en') return motto;
  return REALM_MOTTO_FR[motto] ?? motto;
}

export function formatLandmarkSubtitle(
  kind: LandmarkKind,
  tier: SettlementTier,
  economy: EconomyType,
  kingdomShortName: string,
  isFrontierCastle: boolean,
  lang: Language
): string {
  const econ = ECONOMY_LABELS_I18N[lang][economy];
  const isCoastal = economy === 'maritime_fishing' || economy === 'maritime_trade';

  if (kind === 'ruins') {
    return lang === 'fr' ? 'Ruines antiques envahies par la mousse' : 'Ancient Overgrown Ruins';
  }
  if (kind === 'lighthouse') {
    return lang === 'fr' ? 'Phare côtier · Guide des navigateurs' : 'Coastal Lighthouse · Mariners’ Beacon';
  }
  if (kind === 'observatory') {
    return lang === 'fr' ? 'Observatoire d’altitude · Coupole des étoiles' : 'Highland Observatory · Starlit Dome';
  }
  if (kind === 'shrine') {
    return lang === 'fr' ? 'Sanctuaire de la forêt · Clairière paisible' : 'Forest Shrine · Peaceful Clearing';
  }
  if (kind === 'stone_circle') {
    return lang === 'fr' ? 'Cercle de pierres levées · Mégalithes anciens' : 'Ancient Stone Circle · Sunlit Megaliths';
  }
  if (kind === 'biome_poi') {
    return lang === 'fr' ? 'Lieu remarquable du biome' : 'Regional Biome Landmark';
  }
  if (kind === 'farm') {
    return lang === 'fr'
      ? 'Ferme de vallée fertile · Blé et farine'
      : 'Fertile Valley Homestead · Grain & Flour';
  }
  if (kind === 'castle') {
    if (lang === 'fr') {
      return isFrontierCastle
        ? `Forteresse frontalière · ${kingdomShortName}`
        : `Citadelle des hauteurs · ${kingdomShortName}`;
    }
    return isFrontierCastle
      ? `Frontier Border Keep · ${kingdomShortName}`
      : `Highland Citadel · ${kingdomShortName}`;
  }
  if (kind === 'city') {
    if (lang === 'fr') {
      if (tier === 'capital') {
        return isCoastal
          ? `Capitale maritime royale · ${econ}`
          : `Capitale royale · ${econ}`;
      }
      return isCoastal ? `Grande cité portuaire · ${econ}` : `Cité régionale fortifiée · ${econ}`;
    }
    if (tier === 'capital') {
      return isCoastal ? `Royal Maritime Capital · ${econ}` : `Royal Capital · ${econ}`;
    }
    return isCoastal ? `Grand Port City · ${econ}` : `Walled Regional City · ${econ}`;
  }

  // Villages, market towns & hamlets
  if (lang === 'fr') {
    const tierWord = isCoastal
      ? tier === 'hamlet'
        ? 'Anse de pêcheurs'
        : tier === 'village'
          ? 'Village de pêcheurs'
          : 'Bourg portuaire'
      : tier === 'hamlet'
        ? 'Hameau champêtre'
        : tier === 'village'
          ? 'Village pastoral'
          : 'Bourg marchand';
    return `${tierWord} · ${econ}`;
  }
  const tierWord = isCoastal
    ? tier === 'hamlet'
      ? 'Fishing Cove'
      : tier === 'village'
        ? 'Fishing Village'
        : 'Harbor Town'
    : tier === 'hamlet'
      ? 'Countryside Hamlet'
      : tier === 'village'
        ? 'Pastoral Village'
        : 'Market Town';
  return `${tierWord} · ${econ}`;
}

export function getLocalizedRoleTitle(
  role: NpcRole,
  kind: LandmarkKind,
  tier: SettlementTier,
  economy: EconomyType,
  lang: Language
): string {
  if (lang === 'fr') {
    switch (role) {
      case 'priest':
        return kind === 'city' ? 'Prêtre de la cathédrale' : 'Curé de paroisse';
      case 'mayor':
        if (kind === 'castle') return 'Châtelain';
        if (tier === 'capital') return 'Grand Intendant';
        if (kind === 'city') return 'Seigneur Maire';
        return 'Maire du village';
      case 'baker':
        return 'Maître boulanger';
      case 'blacksmith':
        return 'Forgeron';
      case 'carpenter':
        return economy === 'maritime_fishing' || economy === 'maritime_trade'
          ? 'Charpentier de marine'
          : 'Maître charpentier';
      case 'fishmonger':
        return 'Poissonnier';
      case 'innkeeper':
        return 'Aubergiste';
      case 'guard':
        return kind === 'castle' ? 'Garde de garnison' : 'Garde de la ville';
      case 'farmer':
        return 'Fermier';
      case 'merchant':
        return 'Marchand itinérant';
      case 'explorer':
        return 'Explorateur des routes';
      case 'villager':
      default:
        return kind === 'city' ? 'Citadin' : 'Villageois';
    }
  }

  switch (role) {
    case 'priest':
      return kind === 'city' ? 'Cathedral Priest' : 'Parish Priest';
    case 'mayor':
      if (kind === 'castle') return 'Castellan';
      if (tier === 'capital') return 'High Steward';
      if (kind === 'city') return 'Lord Mayor';
      return 'Village Mayor';
    case 'baker':
      return 'Master Baker';
    case 'blacksmith':
      return 'Blacksmith';
    case 'carpenter':
      return economy === 'maritime_fishing' || economy === 'maritime_trade'
        ? 'Shipwright & Carpenter'
        : 'Master Carpenter';
    case 'fishmonger':
      return 'Fishmonger';
    case 'innkeeper':
      return 'Innkeeper';
    case 'guard':
      return kind === 'castle' ? 'Garrison Guard' : 'Town Watch';
    case 'farmer':
      return 'Homestead Farmer';
    case 'merchant':
      return 'Traveling Merchant';
    case 'explorer':
      return 'Road Explorer';
    case 'villager':
    default:
      return kind === 'city' ? 'Citizen' : 'Villager';
  }
}

export function getLocalizedActivityLabel(activity: NpcActivity, lang: Language): string {
  if (lang === 'fr') {
    switch (activity) {
      case 'sleeping':
        return 'Se repose chez soi';
      case 'waking':
        return 'Commence sa journée';
      case 'working':
        return 'Au travail';
      case 'socializing':
        return "Détente au crépuscule";
      case 'commuting':
        return 'En chemin';
      case 'patrolling':
        return 'Ronde de garde';
      case 'traveling':
        return 'En voyage sur la route';
    }
  }
  switch (activity) {
    case 'sleeping':
      return 'Resting at home';
    case 'waking':
      return 'Starting the day';
    case 'working':
      return 'At work';
    case 'socializing':
      return 'Evening stroll';
    case 'commuting':
      return 'On the way';
    case 'patrolling':
      return 'On watch';
    case 'traveling':
      return 'Traveling the road';
  }
}

export function formatNpcDisplayName(rawName: string, role: NpcRole, lang: Language): string {
  if (role === 'priest' && lang === 'fr' && rawName.startsWith('Father ')) {
    return `Père ${rawName.slice(7)}`;
  }
  return rawName;
}

export const DIALOGUE_CATEGORIES: Record<
  Language,
  Array<{ id: DialogueCategory; label: string }>
> = {
  en: [
    { id: 'identity', label: 'Identity & Craft' },
    { id: 'place', label: 'This Place' },
    { id: 'nearby', label: 'Nearby Places' },
    { id: 'rumors', label: 'Rumors & Gossip' },
    { id: 'kingdom', label: 'The Realm' },
  ],
  fr: [
    { id: 'identity', label: 'Identité et métier' },
    { id: 'place', label: 'Ce lieu' },
    { id: 'nearby', label: 'Lieux voisins' },
    { id: 'rumors', label: 'Rumeurs et potins' },
    { id: 'kingdom', label: 'Le royaume' },
  ],
};

export const NPC_PERSONALITY_LABELS: Record<Language, Record<NpcPersonality, string>> = {
  en: {
    warm: 'Warm-hearted',
    proud: 'Proud',
    weary: 'Weary',
    curious: 'Curious',
    scholarly: 'Scholarly',
    jovial: 'Jovial',
    grumpy: 'Gruff',
    mystical: 'Mystical',
    gossipy: 'Chatty',
    stoic: 'Stoic',
  },
  fr: {
    warm: 'Chaleureux',
    proud: 'Fier',
    weary: 'Lassé',
    curious: 'Curieux',
    scholarly: 'Érudit',
    jovial: 'Jovial',
    grumpy: 'Bourru',
    mystical: 'Mystique',
    gossipy: 'Bavard',
    stoic: 'Stoïque',
  },
};

export interface UiStrings {
  // App fallback
  contextLostTitle: string;
  contextLostBody: string;
  // Compass & location card
  showLocationAria: string;
  hideLocationAria: string;
  showLocationTitle: string;
  hideLocationTitle: string;
  closeLocationAria: string;
  nearestLabel: string;
  glidingLabel: string;
  climbingLabel: string;
  sailingLabel: string;
  rowingLabel: string;
  underSailLabel: string;
  // Settings / Traveler menu
  openSettingsAria: string;
  closeSettingsAria: string;
  openSettingsTitle: string;
  closeSettingsTitle: string;
  menuTitle: string;
  menuSubtitle: string;
  closeMenuAria: string;
  quickTools: string;
  worldMap: string;
  glider: string;
  foldGlider: string;
  pitchCamp: string;
  packCamp: string;
  launchBoat: string;
  leaveBoat: string;
  hoistSailShort: string;
  furlSailShort: string;
  customizeCharacter: string;
  freeLook: string;
  timeOfDay: string;
  presetDawn: string;
  presetDay: string;
  presetGolden: string;
  presetNight: string;
  resumeCycle: string;
  pauseCycle: string;
  timeOfDayAria: string;
  weatherLabel: string;
  weatherAuto: string;
  weatherClear: string;
  weatherRain: string;
  weatherStorm: string;
  weatherSnow: string;
  soundscape: string;
  muted: string;
  muteSound: string;
  enableSound: string;
  soundVolumeAria: string;
  languageLabel: string;
  controlsGuide: string;
  ctrlMoveSprint: string;
  ctrlMoveSprintKeys: string;
  ctrlJumpGlide: string;
  ctrlJumpGlideKeys: string;
  ctrlClimb: string;
  ctrlClimbKeys: string;
  ctrlBoat: string;
  ctrlBoatKeys: string;
  ctrlBoatSail: string;
  ctrlBoatSailKeys: string;
  ctrlTalk: string;
  ctrlTalkKeys: string;
  ctrlCampSleep: string;
  ctrlCampSleepKeys: string;
  ctrlMap: string;
  ctrlMapKeys: string;
  ctrlInfoMenu: string;
  ctrlInfoMenuKeys: string;
  generateNewWorld: string;
  currentSeedPrefix: string;
  // Contextual prompts & sleep
  talkToPrefix: string;
  boardBoatTitle: string;
  boardBoatSubtitle: string;
  disembarkBoatTitle: string;
  disembarkBoatSubtitle: string;
  hoistSailTitle: string;
  hoistSailSubtitle: string;
  furlSailTitle: string;
  furlSailSubtitle: string;
  sailKeyLabel: string;
  launchBoatTitle: string;
  launchBoatSubtitle: string;
  restAtInnTitle: (name: string) => string;
  restByCampTitle: string;
  sleepUntilMorning: string;
  restingAtInnTitle: (name: string) => string;
  restingAtInnSubtitle: string;
  restingAtCampTitle: string;
  restingAtCampSubtitle: string;
  goodMorningTitle: string;
  goodMorningSubtitle: string;
  enteringRealmBanner: (motto: string) => string;
  // Dialogue
  goodbye: string;
  askAbout: string;
  newTag: string;
  // 3D World Map
  worldAtlasTitle: string;
  unchartedLands: string;
  unexplored: string;
  unexploredTooltip: (dist: number) => string;
  markerTooltip: (name: string, subtitle: string, economy: string, dist: number) => string;
  youLabel: string;
  placesDiscovered: (count: number) => string;
  closeMap: string;
  returnToWorldTitle: string;
  ancientRuins: string;
  closeNoteAria: string;
  distanceAway: (dist: number) => string;
  centerOnMe: string;
  borders: string;
  toggleBordersTitle: string;
  zoomOut: string;
  zoomIn: string;
  mapControlsHint: string;
  // Quests, Basic Inventory & Gold
  journalTitle: string;
  journalAria: string;
  inventoryAria: string;
  journalButtonLabel: string;
  inventoryButtonLabel: string;
  ctrlJournal: string;
  ctrlJournalKeys: string;
  collectLostItemTitle: (itemName: string) => string;
  collectLostItemSubtitle: (ownerName: string) => string;
  acceptQuest: string;
  questLogFull: string;
  readyToTurnIn: string;
  inProgressQuest: string;
  deliverItemBtn: (gold: number) => string;
  returnToNpcLabel: (npcName: string, placeName: string) => string;
  pinQuest: string;
  pinnedQuest: string;
  showOnMap: string;
  abandonQuest: string;
  activeQuestsTab: string;
  inventoryTab: string;
  noActiveQuestsTitle: string;
  noActiveQuestsBody: string;
  completedTally: (count: number) => string;
  goldCoinsLabel: (amount: number) => string;
  goldShort: string;
  inventorySlotsLabel: (used: number, max: number) => string;
  inventoryEmptyTitle: string;
  inventoryEmptyBody: string;
  questItemCategory: string;
  miscItemCategory: string;
  belongsToLabel: (npcName: string, placeName: string) => string;
  questTurnInReady: string;
  villagerRequestLabel: string;
  rewardPreviewLabel: string;
  questAcceptedBanner: string;
  inventoryFullTitle: string;
  inventoryFullBanner: string;
  questCompleteBannerSubtitle: (gold: number) => string;
  lostItemFoundBannerSubtitle: (npcName: string, placeName: string) => string;
  npcQuestAvailableTag: string;
  npcQuestTurnInTag: string;
  // Town-edge Caravan Travel
  caravanLabel: string;
  ctrlCaravan: string;
  ctrlCaravanKeys: string;
  caravanPostPromptTitle: (townName: string) => string;
  caravanPostPromptSubtitle: (count: number) => string;
  caravanStationSubtitle: string;
  caravanMasterLine: (masterName: string, draftAnimal: string) => string;
  caravanPaceNote: string;
  caravanCapitalSection: string;
  caravanNearbySection: string;
  caravanBoardBtn: string;
  caravanRoyalRoad: string;
  caravanOverlandTrail: string;
  caravanDiscovered: string;
  caravanUncharted: string;
  caravanNoRoutes: string;
  caravanEnRouteTo: (destName: string) => string;
  caravanDismountBtn: string;
  caravanDismountHint: string;
  caravanArrivedSubtitle: (originName: string) => string;
  caravanDepartedSubtitle: (destName: string) => string;
  // Sit Anywhere to Rest
  sittingLabel: string;
  sitDownBtn: string;
  standUpBtn: string;
  sittingRestHint: string;
  ctrlSitRest: string;
  ctrlSitRestKeys: string;
  // Merchant Outfitter Shop, Spyglass & Distance-Scaled Caravan Fares
  gearItemCategory: string;
  shopTitle: string;
  shopSubtitle: string;
  shopButtonLabel: string;
  shopAria: string;
  openMerchantShopBtn: string;
  shopExplorationSection: string;
  shopUpgradesSection: string;
  shopBuyBtn: (price: number) => string;
  shopOwnedLabel: string;
  shopNotEnoughGold: string;
  shopNeedMoreGold: (missing: number) => string;
  shopPurchasedBannerSubtitle: (remainingGold: number) => string;
  shopEarnHint: string;
  ctrlShop: string;
  ctrlShopKeys: string;
  spyglassLabel: string;
  spyglassExitLabel: string;
  spyglassOverlayHint: string;
  ctrlSpyglass: string;
  ctrlSpyglassKeys: string;
  gearLockedTitle: (itemName: string) => string;
  gearLockedSubtitle: (price: number) => string;
  caravanFareLabel: (fare: number) => string;
  caravanNotEnoughGold: string;
  caravanFareHint: string;
  caravanPaidSubtitle: (destName: string, fare: number) => string;
  caravanInsufficientBannerTitle: string;
  caravanInsufficientBannerSubtitle: (fare: number) => string;
  // Grand Port Maritime Ship Lines
  shipVoyageLabel: string;
  ctrlHarbor: string;
  ctrlHarborKeys: string;
  harborPostPromptTitle: (portName: string) => string;
  harborPostPromptSubtitle: (count: number) => string;
  harborStationSubtitle: string;
  harborMasterLine: (masterName: string, vesselName: string, vesselClass: string) => string;
  harborPaceNote: string;
  harborFareHint: string;
  harborCapitalSection: string;
  harborCoastalSection: string;
  harborBoardBtn: string;
  harborNoRoutes: string;
  harborEnRouteTo: (destName: string) => string;
  harborDisembarkBtn: string;
  harborDisembarkHint: string;
  harborArrivedSubtitle: (originName: string) => string;
  harborPaidSubtitle: (destName: string, fare: number) => string;
  harborInsufficientBannerTitle: string;
  harborInsufficientBannerSubtitle: (fare: number) => string;
  // Explorer Achievement Badges
  badgesTitle: string;
  badgesButtonLabel: string;
  badgesAria: string;
  badgesAllTab: string;
  badgesAlpineTab: string;
  badgesCavesTab: string;
  badgesLandmarksTab: string;
  badgeTierBronze: string;
  badgeTierSilver: string;
  badgeTierGold: string;
  badgeUnlockedLabel: string;
  badgeLockedLabel: string;
  badgeUnlockedBannerKicker: (tierLabel: string) => string;
  badgeDiscoveredAtLabel: (placeName: string) => string;
  badgeRecordPeakLabel: string;
  badgeRecordCaveLabel: string;
  badgeRecordWondersLabel: string;
  badgeRankNovice: string;
  badgeRankPathfinder: string;
  badgeRankCartographer: string;
  badgeRankLegend: string;
  badgeFooterHint: string;
  ctrlBadges: string;
  ctrlBadgesKeys: string;
}

export const QUEST_TYPE_LABELS: Record<Language, Record<QuestTaskType, string>> = {
  en: {
    fetch: 'Lost Object',
  },
  fr: {
    fetch: 'Objet perdu',
  },
};

export const UI_STRINGS: Record<Language, UiStrings> = {
  en: {
    contextLostTitle: 'Graphics Context Paused',
    contextLostBody:
      'Your browser paused WebGL rendering. The landscape will resume automatically once the graphics context recovers.',
    showLocationAria: 'Show location info',
    hideLocationAria: 'Hide location info',
    showLocationTitle: 'Show location & compass (I)',
    hideLocationTitle: 'Hide location info (I)',
    closeLocationAria: 'Close location info',
    nearestLabel: 'Nearest:',
    glidingLabel: 'Gliding',
    climbingLabel: 'Climbing',
    sailingLabel: 'Sailing',
    rowingLabel: 'Rowing',
    underSailLabel: 'Under Sail',
    openSettingsAria: 'Open settings',
    closeSettingsAria: 'Close settings',
    openSettingsTitle: 'Menu & settings (H)',
    closeSettingsTitle: 'Close settings (H)',
    menuTitle: 'Traveler Menu',
    menuSubtitle: 'Tools, atmosphere & controls',
    closeMenuAria: 'Close menu',
    quickTools: 'Quick Tools',
    worldMap: 'World Map',
    glider: 'Glider',
    foldGlider: 'Fold Glider',
    pitchCamp: 'Pitch Camp',
    packCamp: 'Pack Camp',
    launchBoat: 'Launch Boat',
    leaveBoat: 'Disembark',
    hoistSailShort: 'Hoist Sail',
    furlSailShort: 'Furl Sail',
    customizeCharacter: 'Character',
    freeLook: 'Free-Look',
    timeOfDay: 'Time of Day',
    presetDawn: 'Dawn',
    presetDay: 'Day',
    presetGolden: 'Golden',
    presetNight: 'Night',
    resumeCycle: 'Resume day cycle',
    pauseCycle: 'Pause day cycle',
    timeOfDayAria: 'Time of day',
    weatherLabel: 'Weather',
    weatherAuto: 'Auto',
    weatherClear: 'Clear',
    weatherRain: 'Rain',
    weatherStorm: 'Storm',
    weatherSnow: 'Snow',
    soundscape: 'Soundscape',
    muted: 'Muted',
    muteSound: 'Mute sound',
    enableSound: 'Enable sound',
    soundVolumeAria: 'Soundscape volume',
    languageLabel: 'Language',
    controlsGuide: 'Controls Guide',
    ctrlMoveSprint: 'Move & Sprint',
    ctrlMoveSprintKeys: 'WASD / Shift',
    ctrlJumpGlide: 'Jump / Air Glide',
    ctrlJumpGlideKeys: 'Space / G',
    ctrlClimb: 'Climb Cliffs',
    ctrlClimbKeys: 'Walk into cliff',
    ctrlBoat: 'Boat (Launch / Board)',
    ctrlBoatKeys: 'B / E',
    ctrlBoatSail: 'Boat Sail (Auto-Cruise)',
    ctrlBoatSailKeys: 'Space',
    ctrlTalk: 'Talk to Villagers',
    ctrlTalkKeys: 'F (or E)',
    ctrlCampSleep: 'Camp / Sleep',
    ctrlCampSleepKeys: 'C / E',
    ctrlMap: 'World Map',
    ctrlMapKeys: 'M',
    ctrlInfoMenu: 'Info / Menu',
    ctrlInfoMenuKeys: 'I / H',
    generateNewWorld: 'Generate New World',
    currentSeedPrefix: 'Current seed:',
    talkToPrefix: 'Talk to',
    boardBoatTitle: 'Board Boat',
    boardBoatSubtitle: 'Row or sail rivers & seas',
    disembarkBoatTitle: 'Step Ashore',
    disembarkBoatSubtitle: 'Leave boat',
    hoistSailTitle: 'Hoist Sail',
    hoistSailSubtitle: 'Auto-cruise · stow oars',
    furlSailTitle: 'Furl Sail',
    furlSailSubtitle: 'Switch back to oars',
    sailKeyLabel: 'Space',
    launchBoatTitle: 'Launch Boat',
    launchBoatSubtitle: 'Place wooden skiff on water',
    restAtInnTitle: (name) => `Rest at ${name} Inn`,
    restByCampTitle: 'Rest by Campfire',
    sleepUntilMorning: 'Sleep until morning (07:05)',
    restingAtInnTitle: (name) => `Resting at ${name} Inn`,
    restingAtInnSubtitle: 'Warm hearth, soft quilts, and quiet countryside night',
    restingAtCampTitle: 'Resting by the Campfire',
    restingAtCampSubtitle: 'Crackling embers beneath a starlit sky',
    goodMorningTitle: 'Good Morning',
    goodMorningSubtitle: 'A fresh sunlit day awaits',
    enteringRealmBanner: (motto) => `Entering Realm · "${motto}"`,
    goodbye: 'Goodbye',
    askAbout: 'Ask About',
    newTag: 'New',
    worldAtlasTitle: '3D World Atlas',
    unchartedLands: 'Uncharted Lands',
    unexplored: 'Unexplored',
    unexploredTooltip: (dist) => `Unexplored landmark · ${dist}m away`,
    markerTooltip: (name, subtitle, economy, dist) =>
      `${name} (${subtitle} · ${economy}) · ${dist}m away`,
    youLabel: 'You',
    placesDiscovered: (count) => `${count} ${count === 1 ? 'place' : 'places'} discovered`,
    closeMap: 'Close Map',
    returnToWorldTitle: 'Return to World (M)',
    ancientRuins: 'Ancient Ruins',
    closeNoteAria: 'Close location note',
    distanceAway: (dist) => `${dist}m away`,
    centerOnMe: 'Center on Me',
    borders: 'Borders',
    toggleBordersTitle: 'Toggle soft Kingdom border tints on explored terrain',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    mapControlsHint: 'Drag to pan · Right-drag or Q/E to rotate · Scroll to zoom',
    journalTitle: 'Journal & Inventory',
    journalAria: 'Open Quest Journal and Inventory',
    inventoryAria: 'Open Inventory',
    journalButtonLabel: 'Journal',
    inventoryButtonLabel: 'Inventory',
    ctrlJournal: 'Quest Journal & Inventory',
    ctrlJournalKeys: 'J / Tab',
    collectLostItemTitle: (itemName) => `Pick up ${itemName}`,
    collectLostItemSubtitle: (ownerName) => `Lost item for ${ownerName}`,
    acceptQuest: 'Accept Quest',
    questLogFull: 'Quest log full (max 5 active)',
    readyToTurnIn: 'In Inventory · Ready to Return',
    inProgressQuest: 'In Progress',
    deliverItemBtn: (gold) => `Return Item (+${gold} gold)`,
    returnToNpcLabel: (npcName, placeName) => `Bring back to ${npcName} (${placeName})`,
    pinQuest: 'Pin',
    pinnedQuest: 'Pinned',
    showOnMap: 'Show on Map',
    abandonQuest: 'Abandon',
    activeQuestsTab: 'Quests',
    inventoryTab: 'Inventory',
    noActiveQuestsTitle: 'No Active Quests',
    noActiveQuestsBody:
      'Look for villagers with a golden exclamation mark (!) above their heads. Find their lost objects nearby and bring them back for gold coins.',
    completedTally: (count) =>
      `${count} ${count === 1 ? 'quest' : 'quests'} completed`,
    goldCoinsLabel: (amount) => `${amount} ${amount === 1 ? 'gold coin' : 'gold coins'}`,
    goldShort: 'gold',
    inventorySlotsLabel: (used, max) => `${used} / ${max} slots`,
    inventoryEmptyTitle: 'Your Inventory is Empty',
    inventoryEmptyBody:
      'Lost items you recover for villagers and treasures you find on your travels will appear here.',
    questItemCategory: 'Quest Item',
    miscItemCategory: 'Item',
    belongsToLabel: (npcName, placeName) => `Return to ${npcName} · ${placeName}`,
    questTurnInReady: 'Ready to Return',
    villagerRequestLabel: 'Lost Object Request',
    rewardPreviewLabel: 'Reward',
    questAcceptedBanner: 'Quest Accepted',
    inventoryFullTitle: 'Inventory Full',
    inventoryFullBanner: 'Inventory full — make room before picking up this item.',
    questCompleteBannerSubtitle: (gold) => `Quest Complete · +${gold} gold coins`,
    lostItemFoundBannerSubtitle: (npcName, placeName) =>
      `Item Found · Return to ${npcName} (${placeName})`,
    npcQuestAvailableTag: 'Quest available',
    npcQuestTurnInTag: 'Return lost item',
    caravanLabel: 'By Caravan',
    ctrlCaravan: 'Town Caravan (Board / Dismount)',
    ctrlCaravanKeys: 'E',
    caravanPostPromptTitle: (townName) => `${townName} Caravan Post`,
    caravanPostPromptSubtitle: (count) =>
      `${count} ${count === 1 ? 'route' : 'routes'} across the realm`,
    caravanStationSubtitle: 'Outskirts Caravan Post',
    caravanMasterLine: (masterName, draftAnimal) =>
      `Caravan Master ${masterName} · ${draftAnimal}`,
    caravanPaceNote: 'Steady wagon ride, faster than walking · step off anytime with E',
    caravanCapitalSection: 'Royal Capital',
    caravanNearbySection: 'Nearby Towns in the Kingdom',
    caravanBoardBtn: 'Board',
    caravanRoyalRoad: 'Royal Highway',
    caravanOverlandTrail: 'Caravan Trail',
    caravanDiscovered: 'Visited',
    caravanUncharted: 'Uncharted',
    caravanNoRoutes: 'No reachable caravan routes from this post.',
    caravanEnRouteTo: (destName) => `Caravan to ${destName}`,
    caravanDismountBtn: 'Step Off',
    caravanDismountHint: 'Look around freely · E to step off',
    caravanArrivedSubtitle: (originName) => `Caravan arrived from ${originName}`,
    caravanDepartedSubtitle: (destName) => `Departing for ${destName}`,
    sittingLabel: 'Resting',
    sitDownBtn: 'Sit & Rest',
    standUpBtn: 'Stand Up',
    sittingRestHint: 'Move or press X to stand up',
    ctrlSitRest: 'Sit / Rest Anywhere',
    ctrlSitRestKeys: 'X',
    gearItemCategory: 'Exploration Gear',
    shopTitle: "Explorer's Outfitter",
    shopSubtitle: 'Spend your gold coins on travel gear & upgrades',
    shopButtonLabel: 'Shop',
    shopAria: 'Open Explorer Shop',
    openMerchantShopBtn: 'Open Shop',
    shopExplorationSection: 'Exploration Equipment',
    shopUpgradesSection: 'Wayfarer Upgrades',
    shopBuyBtn: (price) => `Buy · ${price} gold`,
    shopOwnedLabel: 'Owned',
    shopNotEnoughGold: 'Not enough gold',
    shopNeedMoreGold: (missing) => `${missing} more gold needed`,
    shopPurchasedBannerSubtitle: (remainingGold) =>
      `Purchased · ${remainingGold} gold remaining`,
    shopEarnHint: 'Help villagers recover lost objects to earn more gold coins.',
    ctrlShop: 'Explorer Shop',
    ctrlShopKeys: 'O',
    spyglassLabel: 'Spyglass',
    spyglassExitLabel: 'Put Away',
    spyglassOverlayHint: 'Scroll to zoom · Z or Esc to lower spyglass',
    ctrlSpyglass: 'Brass Spyglass (Zoom)',
    ctrlSpyglassKeys: 'Z / Scroll',
    gearLockedTitle: (itemName) => `${itemName} Required`,
    gearLockedSubtitle: (price) => `Available at the Explorer Shop (O) for ${price} gold coins`,
    caravanFareLabel: (fare) => `${fare} gold`,
    caravanNotEnoughGold: 'Not enough gold',
    caravanFareHint: 'Fares scale with route distance',
    caravanPaidSubtitle: (destName, fare) => `Departing for ${destName} · ${fare} gold paid`,
    caravanInsufficientBannerTitle: 'Not Enough Gold',
    caravanInsufficientBannerSubtitle: (fare) =>
      `This carriage trip costs ${fare} gold coins`,
    shipVoyageLabel: 'At Sea',
    ctrlHarbor: 'Port Ship Line (Board / Disembark)',
    ctrlHarborKeys: 'E',
    harborPostPromptTitle: (portName) => `${portName} Grand Harbor`,
    harborPostPromptSubtitle: (count) =>
      `${count} maritime ${count === 1 ? 'line' : 'lines'} by ship`,
    harborStationSubtitle: 'Grand Maritime Quay',
    harborMasterLine: (masterName, vesselName, vesselClass) =>
      `${masterName} · ${vesselName} (${vesselClass})`,
    harborPaceNote: 'Direct sea crossing between accessible ports · E to disembark',
    harborFareHint: 'Passage fare scales with sea distance',
    harborCapitalSection: 'Maritime Capitals',
    harborCoastalSection: 'Sea-Accessible Port Cities',
    harborBoardBtn: 'Set Sail',
    harborNoRoutes: 'No sea-accessible port cities reachable from this harbor.',
    harborEnRouteTo: (destName) => `Sailing to ${destName}`,
    harborDisembarkBtn: 'Disembark',
    harborDisembarkHint: 'Look around freely · E to disembark',
    harborArrivedSubtitle: (originName) => `Ship docked from ${originName}`,
    harborPaidSubtitle: (destName, fare) => `Setting sail for ${destName} · ${fare} gold paid`,
    harborInsufficientBannerTitle: 'Not Enough Gold',
    harborInsufficientBannerSubtitle: (fare) =>
      `This sea passage costs ${fare} gold coins`,
    badgesTitle: 'Explorer Badges',
    badgesButtonLabel: 'Badges',
    badgesAria: 'Open Explorer Achievement Badges',
    badgesAllTab: 'All',
    badgesAlpineTab: 'Alpine Peaks',
    badgesCavesTab: 'Deep Caves',
    badgesLandmarksTab: 'Landmarks',
    badgeTierBronze: 'Bronze',
    badgeTierSilver: 'Silver',
    badgeTierGold: 'Gold',
    badgeUnlockedLabel: 'Earned',
    badgeLockedLabel: 'Undiscovered',
    badgeUnlockedBannerKicker: (tierLabel) => `Explorer Badge Earned · ${tierLabel}`,
    badgeDiscoveredAtLabel: (placeName) => `Discovered at ${placeName}`,
    badgeRecordPeakLabel: 'Highest Peak',
    badgeRecordCaveLabel: 'Deepest Cave',
    badgeRecordWondersLabel: 'Biome Wonders',
    badgeRankNovice: 'Wayfarer',
    badgeRankPathfinder: 'Trailblazer',
    badgeRankCartographer: 'Master Cartographer',
    badgeRankLegend: 'Grand Explorer',
    badgeFooterHint: 'Every earned badge awards bonus gold coins directly to your purse.',
    ctrlBadges: 'Explorer Badges',
    ctrlBadgesKeys: 'U',
  },
  fr: {
    contextLostTitle: 'Affichage en pause',
    contextLostBody:
      'Votre navigateur a mis le rendu WebGL en pause. Le paysage reprendra automatiquement dès le retour du contexte graphique.',
    showLocationAria: 'Afficher le lieu et la boussole',
    hideLocationAria: 'Masquer les informations du lieu',
    showLocationTitle: 'Afficher le lieu et la boussole (I)',
    hideLocationTitle: 'Masquer les informations du lieu (I)',
    closeLocationAria: 'Fermer la carte du lieu',
    nearestLabel: 'À proximité :',
    glidingLabel: 'Vol plané',
    climbingLabel: 'Escalade',
    sailingLabel: 'Navigation',
    rowingLabel: 'Aux rames',
    underSailLabel: 'Sous voile',
    openSettingsAria: 'Ouvrir le menu',
    closeSettingsAria: 'Fermer le menu',
    openSettingsTitle: 'Menu et réglages (H)',
    closeSettingsTitle: 'Fermer le menu (H)',
    menuTitle: 'Menu du Voyageur',
    menuSubtitle: 'Outils, atmosphère et réglages',
    closeMenuAria: 'Fermer le menu',
    quickTools: 'Outils rapides',
    worldMap: 'Carte (M)',
    glider: 'Planeur',
    foldGlider: 'Replier',
    pitchCamp: 'Camper',
    packCamp: 'Lever camp',
    launchBoat: 'Barque',
    leaveBoat: 'Débarquer',
    hoistSailShort: 'Voile',
    furlSailShort: 'Rames',
    customizeCharacter: 'Personnage',
    freeLook: 'Vue libre',
    timeOfDay: 'Heure du jour',
    presetDawn: 'Aube',
    presetDay: 'Jour',
    presetGolden: 'Dorée',
    presetNight: 'Nuit',
    resumeCycle: 'Reprendre le cycle du jour',
    pauseCycle: 'Mettre le temps en pause',
    timeOfDayAria: 'Heure du jour',
    weatherLabel: 'Météo',
    weatherAuto: 'Auto',
    weatherClear: 'Clair',
    weatherRain: 'Pluie',
    weatherStorm: 'Orage',
    weatherSnow: 'Neige',
    soundscape: 'Ambiance sonore',
    muted: 'Muet',
    muteSound: 'Couper le son',
    enableSound: 'Activer le son',
    soundVolumeAria: "Volume de l'ambiance sonore",
    languageLabel: 'Langue',
    controlsGuide: 'Commandes',
    ctrlMoveSprint: 'Déplacement / Courir',
    ctrlMoveSprintKeys: 'ZQSD / Maj',
    ctrlJumpGlide: 'Sauter / Planeur',
    ctrlJumpGlideKeys: 'Espace / G',
    ctrlClimb: 'Escalade',
    ctrlClimbKeys: 'Marcher contre la paroi',
    ctrlBoat: 'Barque (Lancer / Monter)',
    ctrlBoatKeys: 'B / E',
    ctrlBoatSail: 'Voile du bateau (Auto)',
    ctrlBoatSailKeys: 'Espace',
    ctrlTalk: 'Parler aux habitants',
    ctrlTalkKeys: 'F (ou E)',
    ctrlCampSleep: 'Campement / Dormir',
    ctrlCampSleepKeys: 'C / E',
    ctrlMap: 'Carte du monde',
    ctrlMapKeys: 'M',
    ctrlInfoMenu: 'Infos / Menu',
    ctrlInfoMenuKeys: 'I / H',
    generateNewWorld: 'Nouveau monde',
    currentSeedPrefix: 'Graine actuelle :',
    talkToPrefix: 'Parler à',
    boardBoatTitle: 'Monter en barque',
    boardBoatSubtitle: 'Ramer ou naviguer à la voile',
    disembarkBoatTitle: 'Accoster',
    disembarkBoatSubtitle: 'Quitter la barque',
    hoistSailTitle: 'Déployer la voile',
    hoistSailSubtitle: 'Avance auto · range les rames',
    furlSailTitle: 'Replier la voile',
    furlSailSubtitle: 'Repasser aux rames',
    sailKeyLabel: 'Espace',
    launchBoatTitle: 'Mettre la barque à l’eau',
    launchBoatSubtitle: 'Déployer votre esquif en bois',
    restAtInnTitle: (name) => `Dormir à l'auberge de ${name}`,
    restByCampTitle: 'Se reposer au feu de camp',
    sleepUntilMorning: "Dormir jusqu'au matin (07:05)",
    restingAtInnTitle: (name) => `Repos à l'auberge de ${name}`,
    restingAtInnSubtitle: 'Âtre chaleureux, couettes douces et nuit paisible à la campagne',
    restingAtCampTitle: 'Repos près du feu de camp',
    restingAtCampSubtitle: 'Braises crépitantes sous un ciel étoilé',
    goodMorningTitle: 'Bonjour',
    goodMorningSubtitle: 'Une belle journée ensoleillée vous attend',
    enteringRealmBanner: (motto) => `Entrée dans le royaume · « ${motto} »`,
    goodbye: 'Au revoir',
    askAbout: 'Sujets',
    newTag: 'Nouveau',
    worldAtlasTitle: 'Atlas du Monde 3D',
    unchartedLands: 'Terres inexplorées',
    unexplored: 'Inexploré',
    unexploredTooltip: (dist) => `Lieu inexploré · à ${dist} m`,
    markerTooltip: (name, subtitle, economy, dist) =>
      `${name} (${subtitle} · ${economy}) · à ${dist} m`,
    youLabel: 'Vous',
    placesDiscovered: (count) =>
      `${count} ${count <= 1 ? 'lieu découvert' : 'lieux découverts'}`,
    closeMap: 'Fermer',
    returnToWorldTitle: 'Retourner dans le monde (M)',
    ancientRuins: 'Ruines antiques',
    closeNoteAria: 'Fermer la note du lieu',
    distanceAway: (dist) => `à ${dist} m`,
    centerOnMe: 'Centrer',
    borders: 'Frontières',
    toggleBordersTitle: 'Afficher ou masquer les teintes frontalières des royaumes',
    zoomOut: 'Dézoomer',
    zoomIn: 'Zoomer',
    mapControlsHint: 'Glisser pour déplacer · Clic droit ou A/E pour pivoter · Molette pour zoomer',
    journalTitle: 'Journal et Inventaire',
    journalAria: 'Ouvrir le journal de quêtes et l’inventaire',
    inventoryAria: 'Ouvrir l’inventaire',
    journalButtonLabel: 'Journal',
    inventoryButtonLabel: 'Inventaire',
    ctrlJournal: 'Journal de quêtes & Inventaire',
    ctrlJournalKeys: 'J / Tab',
    collectLostItemTitle: (itemName) => `Ramasser : ${itemName}`,
    collectLostItemSubtitle: (ownerName) => `Objet perdu de ${ownerName}`,
    acceptQuest: 'Accepter la quête',
    questLogFull: 'Journal plein (5 quêtes max)',
    readyToTurnIn: 'Dans l’inventaire · À rapporter',
    inProgressQuest: 'En cours',
    deliverItemBtn: (gold) => `Rendre l’objet (+${gold} or)`,
    returnToNpcLabel: (npcName, placeName) => `Rapporter à ${npcName} (${placeName})`,
    pinQuest: 'Épingler',
    pinnedQuest: 'Épinglée',
    showOnMap: 'Voir sur la carte',
    abandonQuest: 'Abandonner',
    activeQuestsTab: 'Quêtes',
    inventoryTab: 'Inventaire',
    noActiveQuestsTitle: 'Aucune quête en cours',
    noActiveQuestsBody:
      'Repérez les villageois avec un point d’exclamation doré (!) au-dessus de leur tête. Retrouvez leurs objets perdus près du village et rapportez-les pour gagner des pièces d’or.',
    completedTally: (count) =>
      `${count} ${count <= 1 ? 'quête terminée' : 'quêtes terminées'}`,
    goldCoinsLabel: (amount) => `${amount} ${amount <= 1 ? 'pièce d’or' : 'pièces d’or'}`,
    goldShort: 'or',
    inventorySlotsLabel: (used, max) => `${used} / ${max} emplacements`,
    inventoryEmptyTitle: 'Votre inventaire est vide',
    inventoryEmptyBody:
      'Les objets perdus retrouvés pour les villageois et vos trouvailles de voyage apparaîtront ici.',
    questItemCategory: 'Objet de quête',
    miscItemCategory: 'Objet',
    belongsToLabel: (npcName, placeName) => `À rapporter à ${npcName} · ${placeName}`,
    questTurnInReady: 'Objet à rendre',
    villagerRequestLabel: 'Objet perdu près du village',
    rewardPreviewLabel: 'Récompense',
    questAcceptedBanner: 'Quête acceptée',
    inventoryFullTitle: 'Inventaire plein',
    inventoryFullBanner: 'Inventaire plein — libérez un emplacement avant de ramasser cet objet.',
    questCompleteBannerSubtitle: (gold) => `Quête terminée · +${gold} pièces d’or`,
    lostItemFoundBannerSubtitle: (npcName, placeName) =>
      `Objet retrouvé · Rapportez-le à ${npcName} (${placeName})`,
    npcQuestAvailableTag: 'Quête disponible',
    npcQuestTurnInTag: 'Rendre l’objet',
    caravanLabel: 'En caravane',
    ctrlCaravan: 'Caravane de ville (Trajet / Descendre)',
    ctrlCaravanKeys: 'E',
    caravanPostPromptTitle: (townName) => `Caravane de ${townName}`,
    caravanPostPromptSubtitle: (count) =>
      `${count} ${count <= 1 ? 'trajet disponible' : 'trajets disponibles'} dans le royaume`,
    caravanStationSubtitle: 'Relais de caravane · Bordure de ville',
    caravanMasterLine: (masterName, draftAnimal) =>
      `Chef de caravane ${masterName} · ${draftAnimal}`,
    caravanPaceNote: 'Trajet un peu plus rapide qu’à pied · appuyez sur E pour descendre en chemin',
    caravanCapitalSection: 'Capitale du royaume',
    caravanNearbySection: 'Villes et villages du royaume',
    caravanBoardBtn: 'Embarquer',
    caravanRoyalRoad: 'Route royale',
    caravanOverlandTrail: 'Piste de caravane',
    caravanDiscovered: 'Déjà visité',
    caravanUncharted: 'À découvrir',
    caravanNoRoutes: 'Aucun trajet de caravane disponible depuis ce relais.',
    caravanEnRouteTo: (destName) => `En route vers ${destName}`,
    caravanDismountBtn: 'Descendre',
    caravanDismountHint: 'Vue libre à la souris · E pour descendre',
    caravanArrivedSubtitle: (originName) => `Caravane arrivée depuis ${originName}`,
    caravanDepartedSubtitle: (destName) => `Départ de la caravane vers ${destName}`,
    sittingLabel: 'Au repos',
    sitDownBtn: 'S’asseoir',
    standUpBtn: 'Se lever',
    sittingRestHint: 'Bougez ou appuyez sur X pour vous relever',
    ctrlSitRest: 'S’asseoir / Se reposer partout',
    ctrlSitRestKeys: 'X',
    gearItemCategory: 'Équipement',
    shopTitle: 'Échoppe de l’Explorateur',
    shopSubtitle: 'Dépensez vos pièces d’or en équipement et améliorations',
    shopButtonLabel: 'Boutique',
    shopAria: 'Ouvrir la boutique',
    openMerchantShopBtn: 'Boutique',
    shopExplorationSection: 'Équipement d’exploration',
    shopUpgradesSection: 'Améliorations de voyage',
    shopBuyBtn: (price) => `Acheter · ${price} or`,
    shopOwnedLabel: 'Acquis',
    shopNotEnoughGold: 'Or insuffisant',
    shopNeedMoreGold: (missing) => `Il manque ${missing} or`,
    shopPurchasedBannerSubtitle: (remainingGold) =>
      `Acheté · ${remainingGold} pièces d’or restantes`,
    shopEarnHint: 'Rendez les objets perdus aux villageois pour gagner davantage de pièces d’or.',
    ctrlShop: 'Boutique de l’explorateur',
    ctrlShopKeys: 'O',
    spyglassLabel: 'Longue-vue',
    spyglassExitLabel: 'Ranger',
    spyglassOverlayHint: 'Molette : zoom · V ou Échap : quitter la longue-vue',
    ctrlSpyglass: 'Longue-vue (Zoom)',
    ctrlSpyglassKeys: 'V / Molette',
    gearLockedTitle: (itemName) => `${itemName} requis`,
    gearLockedSubtitle: (price) =>
      `Disponible à la boutique (O) pour ${price} pièces d’or`,
    caravanFareLabel: (fare) => `${fare} or`,
    caravanNotEnoughGold: 'Or insuffisant',
    caravanFareHint: 'Tarif calculé selon la distance du trajet',
    caravanPaidSubtitle: (destName, fare) =>
      `Départ en calèche vers ${destName} · ${fare} or payés`,
    caravanInsufficientBannerTitle: 'Or insuffisant',
    caravanInsufficientBannerSubtitle: (fare) =>
      `Ce voyage en calèche coûte ${fare} pièces d’or`,
    shipVoyageLabel: 'En mer',
    ctrlHarbor: 'Ligne maritime (Navire / Débarquer)',
    ctrlHarborKeys: 'E',
    harborPostPromptTitle: (portName) => `Grand port de ${portName}`,
    harborPostPromptSubtitle: (count) =>
      `${count} ${count <= 1 ? 'liaison maritime' : 'liaisons maritimes'} par navire`,
    harborStationSubtitle: 'Capitainerie · Grand quai maritime',
    harborMasterLine: (masterName, vesselName, vesselClass) =>
      `${masterName} · ${vesselName} (${vesselClass})`,
    harborPaceNote: 'Traversée directe entre ports accessibles par mer · E pour débarquer',
    harborFareHint: 'Tarif calculé selon la distance maritime',
    harborCapitalSection: 'Capitales portuaires',
    harborCoastalSection: 'Villes portuaires accessibles par mer',
    harborBoardBtn: 'Embarquer',
    harborNoRoutes: 'Aucune autre ville portuaire accessible par mer depuis ce port.',
    harborEnRouteTo: (destName) => `Cap sur ${destName}`,
    harborDisembarkBtn: 'Débarquer',
    harborDisembarkHint: 'Vue libre à la souris · E pour débarquer',
    harborArrivedSubtitle: (originName) => `Navire arrivé depuis ${originName}`,
    harborPaidSubtitle: (destName, fare) =>
      `Appareillage vers ${destName} · ${fare} or payés`,
    harborInsufficientBannerTitle: 'Or insuffisant',
    harborInsufficientBannerSubtitle: (fare) =>
      `Cette traversée en navire coûte ${fare} pièces d’or`,
    badgesTitle: 'Badges d’explorateur',
    badgesButtonLabel: 'Badges',
    badgesAria: 'Ouvrir les badges d’explorateur',
    badgesAllTab: 'Tous',
    badgesAlpineTab: 'Sommets alpins',
    badgesCavesTab: 'Grottes profondes',
    badgesLandmarksTab: 'Sites légendaires',
    badgeTierBronze: 'Bronze',
    badgeTierSilver: 'Argent',
    badgeTierGold: 'Or',
    badgeUnlockedLabel: 'Obtenu',
    badgeLockedLabel: 'À découvrir',
    badgeUnlockedBannerKicker: (tierLabel) => `Badge d’explorateur · ${tierLabel}`,
    badgeDiscoveredAtLabel: (placeName) => `Découvert à ${placeName}`,
    badgeRecordPeakLabel: 'Plus haut sommet',
    badgeRecordCaveLabel: 'Grotte la plus profonde',
    badgeRecordWondersLabel: 'Merveilles',
    badgeRankNovice: 'Voyageur',
    badgeRankPathfinder: 'Éclaireur',
    badgeRankCartographer: 'Maître cartographe',
    badgeRankLegend: 'Grand Explorateur',
    badgeFooterHint: 'Chaque badge obtenu verse automatiquement une prime en pièces d’or dans votre bourse.',
    ctrlBadges: 'Badges d’explorateur',
    ctrlBadgesKeys: 'U',
  },
};
