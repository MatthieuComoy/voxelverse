import {
  BiomeId,
  DialogueCategory,
  EconomyType,
  KingdomCrestData,
  LandmarkKind,
  NpcActivity,
  NpcRole,
  SettlementTier,
  TimePhase,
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
    { id: 'rumors', label: 'Rumors' },
    { id: 'kingdom', label: 'The Realm' },
  ],
  fr: [
    { id: 'identity', label: 'Identité et métier' },
    { id: 'place', label: 'Ce lieu' },
    { id: 'nearby', label: 'Lieux voisins' },
    { id: 'rumors', label: 'Rumeurs' },
    { id: 'kingdom', label: 'Le royaume' },
  ],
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
  freeLook: string;
  timeOfDay: string;
  presetDawn: string;
  presetDay: string;
  presetGolden: string;
  presetNight: string;
  resumeCycle: string;
  pauseCycle: string;
  timeOfDayAria: string;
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
}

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
    freeLook: 'Free-Look',
    timeOfDay: 'Time of Day',
    presetDawn: 'Dawn',
    presetDay: 'Day',
    presetGolden: 'Golden',
    presetNight: 'Night',
    resumeCycle: 'Resume day cycle',
    pauseCycle: 'Pause day cycle',
    timeOfDayAria: 'Time of day',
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
    boardBoatSubtitle: 'Sail rivers & open seas',
    disembarkBoatTitle: 'Step Ashore',
    disembarkBoatSubtitle: 'Shift for full sail',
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
    freeLook: 'Vue libre',
    timeOfDay: 'Heure du jour',
    presetDawn: 'Aube',
    presetDay: 'Jour',
    presetGolden: 'Dorée',
    presetNight: 'Nuit',
    resumeCycle: 'Reprendre le cycle du jour',
    pauseCycle: 'Mettre le temps en pause',
    timeOfDayAria: 'Heure du jour',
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
    boardBoatSubtitle: 'Naviguer sur rivières et mers',
    disembarkBoatTitle: 'Accoster',
    disembarkBoatSubtitle: 'Maj pour hisser la voile',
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
  },
};
