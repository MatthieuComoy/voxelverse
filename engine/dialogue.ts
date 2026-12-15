import {
  ECONOMY_LABELS_I18N,
  formatNpcDisplayName,
  getLocalizedRoleTitle,
  Language,
  NPC_PERSONALITY_LABELS,
  translateBiome,
  translateKingdomCrest,
  translateKingdomMotto,
  translateKingdomName,
} from '../i18n';
import {
  BiomeId,
  BiomePoiCategory,
  DialogueMessage,
  DialogueRevealedPlace,
  DialogueSession,
  DialogueTopic,
  KingdomDescriptor,
  LandmarkDescriptor,
  NpcIdentity,
  NpcPersonality,
  NpcRole,
} from '../types';
import { BIOME_POI_BY_ID } from './biomePoiCatalog';
import {
  buildRedirectLine,
  buildTownGossipPool,
  checkBadMoodDismissal,
  chooseRedirectTarget,
  FellowResident,
  getKingdomRelation,
  getRelationPersonalityComment,
} from './dialogueRelations';
import {
  BIOME_DIALOGUE_LORE,
  CULTURAL_NAME_POOLS,
  getSettlementTierFlavor,
  getTimeOfDayGreetingNote,
  PERSONALITY_VOICES,
  pickNameCulture,
} from './dialogueVoices';
import { toKingdomCrestData } from './kingdoms';
import { hash2D } from './noise';
import { WorldGenerator } from './worldGen';

const ALL_PERSONALITIES: readonly NpcPersonality[] = [
  'warm',
  'proud',
  'weary',
  'curious',
  'scholarly',
  'jovial',
  'grumpy',
  'mystical',
  'gossipy',
  'stoic',
];

const ROLE_PERSONALITY_BIAS: Record<NpcRole, readonly NpcPersonality[]> = {
  priest: ['scholarly', 'mystical', 'warm', 'stoic'],
  innkeeper: ['jovial', 'gossipy', 'warm', 'weary'],
  mayor: ['proud', 'scholarly', 'stoic', 'warm'],
  guard: ['stoic', 'proud', 'grumpy', 'weary'],
  blacksmith: ['grumpy', 'proud', 'stoic', 'warm'],
  baker: ['warm', 'jovial', 'gossipy', 'weary'],
  carpenter: ['stoic', 'proud', 'weary', 'grumpy'],
  fishmonger: ['jovial', 'gossipy', 'grumpy', 'weary'],
  farmer: ['weary', 'warm', 'stoic', 'grumpy'],
  villager: ALL_PERSONALITIES,
  merchant: ['jovial', 'gossipy', 'proud', 'curious', 'weary', 'grumpy'],
  explorer: ['curious', 'mystical', 'scholarly', 'jovial', 'stoic', 'warm'],
};

const COMPASS_NAMES: Record<Language, string[]> = {
  en: ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'],
  fr: ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'],
};

function detPick<T>(arr: readonly T[], a: number, b: number, seed: number): T {
  const h = hash2D(a, b, seed);
  return arr[Math.min(arr.length - 1, Math.floor(h * arr.length))];
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 99991);
}

function voiceSeedOf(npc: NpcIdentity, landmark: LandmarkDescriptor, worldSeed: number): number {
  if (typeof npc.voiceSeed === 'number' && Number.isFinite(npc.voiceSeed)) {
    return npc.voiceSeed;
  }
  return worldSeed + landmark.seedOffset + hashString(npc.id) * 17;
}

function compassDirection(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  lang: Language
): string {
  const deg = ((Math.atan2(toX - fromX, -(toZ - fromZ)) * 180) / Math.PI + 360) % 360;
  return COMPASS_NAMES[lang][Math.round(deg / 45) % 8];
}

function isFrenchVowelStart(word: string): boolean {
  return /^[aeiouéèêàâîôù]/i.test(word);
}

function frAu(dir: string): string {
  return isFrenchVowelStart(dir) ? `à l’${dir}` : `au ${dir}`;
}

function frDu(dir: string): string {
  return isFrenchVowelStart(dir) ? `de l’${dir}` : `du ${dir}`;
}

function frVers(dir: string): string {
  return isFrenchVowelStart(dir) ? `vers l’${dir}` : `vers le ${dir}`;
}

function formatDistance(dist: number, lang: Language): string {
  if (dist >= 1000) {
    const km = (dist / 1000).toFixed(1);
    return lang === 'fr' ? `${km.replace('.', ',')} km` : `${km} km`;
  }
  const rounded = Math.max(20, Math.round(dist / 10) * 10);
  return lang === 'fr' ? `${rounded} mètres` : `${rounded} meters`;
}

function inferPoiCategory(lm: LandmarkDescriptor): BiomePoiCategory | null {
  if (lm.poiCategory) return lm.poiCategory;
  if (lm.poiSubtype && BIOME_POI_BY_ID[lm.poiSubtype]) {
    return BIOME_POI_BY_ID[lm.poiSubtype].category;
  }
  if (lm.kind === 'ruins') return 'ruin';
  if (lm.kind === 'shrine' || lm.kind === 'stone_circle') return 'sacred';
  if (lm.kind === 'lighthouse' || lm.kind === 'observatory') return 'monument';
  return null;
}

function computeIsBadMood(npc: NpcIdentity, timeOfDay: number, vSeed: number): boolean {
  if (npc.personality === 'grumpy') return true;
  if (npc.personality === 'jovial' || npc.personality === 'warm') return false;
  // Deterministic mood slice by time of day so certain NPCs can be "mal lunés" at times
  const periodBucket = Math.floor(timeOfDay * 4);
  const latePenalty = timeOfDay >= 0.78 || timeOfDay < 0.23 ? 0.1 : 0;
  const roll = hash2D(vSeed + 31, periodBucket * 17 + 5, vSeed + 1777);
  const chance = (npc.personality === 'weary' ? 0.24 : 0.14) + latePenalty;
  return roll < chance;
}

export function getNpcRoleTitle(
  role: NpcRole,
  landmark: LandmarkDescriptor,
  lang: Language = 'en'
): string {
  return getLocalizedRoleTitle(role, landmark.kind, landmark.tier, landmark.economy, lang);
}

export function generateNpcIdentity(
  role: NpcRole,
  landmark: LandmarkDescriptor,
  idx: number,
  worldSeed: number,
  kingdom: KingdomDescriptor,
  biome: BiomeId = BiomeId.GRASSY_PLAINS
): NpcIdentity {
  const s = worldSeed + landmark.seedOffset + idx * 131;
  const culture = pickNameCulture(landmark.archStyle, biome);
  const pool = CULTURAL_NAME_POOLS[culture];

  const first = detPick(pool.given, landmark.centerX + idx * 7, landmark.centerZ - idx * 5, s + 11);
  const last = detPick(pool.surnames, landmark.centerX - idx * 11, landmark.centerZ + idx * 13, s + 29);

  // Blend natural role tendencies with full 10-archetype individuality
  const useBiased = role !== 'villager' && hash2D(idx * 3, landmark.seedOffset, s + 19) < 0.65;
  const personalityPool = useBiased ? ROLE_PERSONALITY_BIAS[role] : ALL_PERSONALITIES;
  const personality = detPick(personalityPool, idx * 19 + 3, landmark.seedOffset + idx, s + 47);

  const isMedievalPriest =
    role === 'priest' && (!landmark.archStyle || landmark.archStyle === 'medieval');
  const name = isMedievalPriest ? `Father ${first} ${last}` : `${first} ${last}`;

  return {
    id: `${landmark.id}_npc_${idx}`,
    name,
    role,
    roleTitle: getNpcRoleTitle(role, landmark, 'en'),
    personality,
    temperamentLabel: NPC_PERSONALITY_LABELS.en[personality],
    voiceSeed: s,
    homeLandmarkId: landmark.id,
    homeLandmarkName: landmark.name,
    kingdom: toKingdomCrestData(kingdom),
  };
}

export function generateRoadLeaderIdentity(
  partyKind: 'merchant' | 'explorer',
  roadKey: string,
  originLandmark: LandmarkDescriptor,
  fromName: string,
  toName: string,
  worldSeed: number,
  kingdom: KingdomDescriptor,
  biome: BiomeId = BiomeId.GRASSY_PLAINS
): NpcIdentity {
  const keyHash = hashString(roadKey);
  const s = worldSeed + (keyHash % 9973);
  const culture = pickNameCulture(originLandmark.archStyle, biome);
  const pool = CULTURAL_NAME_POOLS[culture];

  const first = detPick(
    pool.given,
    originLandmark.centerX + 23,
    originLandmark.centerZ - 17,
    s + 13
  );
  const last = detPick(
    pool.surnames,
    originLandmark.centerX - 19,
    originLandmark.centerZ + 31,
    s + 41
  );
  const personality = detPick(ROLE_PERSONALITY_BIAS[partyKind], keyHash, 11, s + 73);

  return {
    id: `road_${roadKey}`,
    name: `${first} ${last}`,
    role: partyKind,
    roleTitle: getNpcRoleTitle(partyKind, originLandmark, 'en'),
    personality,
    temperamentLabel: NPC_PERSONALITY_LABELS.en[personality],
    voiceSeed: s,
    homeLandmarkId: originLandmark.id,
    homeLandmarkName: originLandmark.name,
    kingdom: toKingdomCrestData(kingdom),
    currentActivity: 'traveling',
    travelRoute: {
      fromName,
      toName,
      partyKind,
    },
  };
}

function localizeNpcIdentity(
  npc: NpcIdentity,
  landmark: LandmarkDescriptor,
  lang: Language
): NpcIdentity {
  const temperamentLabel = NPC_PERSONALITY_LABELS[lang][npc.personality];
  if (lang === 'en') {
    return {
      ...npc,
      temperamentLabel,
    };
  }
  return {
    ...npc,
    name: formatNpcDisplayName(npc.name, npc.role, lang),
    roleTitle: getNpcRoleTitle(npc.role, landmark, lang),
    temperamentLabel,
    kingdom: translateKingdomCrest(npc.kingdom, lang) ?? npc.kingdom,
  };
}

interface NearbyLandmarkEntry {
  lm: LandmarkDescriptor;
  dist: number;
  dir: string;
}

function isSettlementKind(kind: LandmarkDescriptor['kind']): boolean {
  return kind === 'city' || kind === 'village' || kind === 'castle' || kind === 'farm';
}

function getNearbyOtherLandmarks(
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  lang: Language
): NearbyLandmarkEntry[] {
  const candidates = worldGen.landmarks.getNearbyLandmarks(landmark.centerX, landmark.centerZ, 1);

  const mapped: NearbyLandmarkEntry[] = candidates
    .filter((other) => other.id !== landmark.id)
    .map((other) => ({
      lm: other,
      dist: Math.hypot(other.centerX - landmark.centerX, other.centerZ - landmark.centerZ),
      dir: compassDirection(landmark.centerX, landmark.centerZ, other.centerX, other.centerZ, lang),
    }))
    .sort((a, b) => a.dist - b.dist);

  // Balance closest settlements (up to 3) + closest wonders/POIs (up to 3), then fill to 6
  const settlements = mapped.filter((m) => isSettlementKind(m.lm.kind)).slice(0, 3);
  const wonders = mapped.filter((m) => !isSettlementKind(m.lm.kind)).slice(0, 3);

  const chosenIds = new Set<string>();
  const combined: NearbyLandmarkEntry[] = [];
  for (const item of [...settlements, ...wonders]) {
    if (!chosenIds.has(item.lm.id)) {
      chosenIds.add(item.lm.id);
      combined.push(item);
    }
  }
  for (const item of mapped) {
    if (combined.length >= 6) break;
    if (!chosenIds.has(item.lm.id)) {
      chosenIds.add(item.lm.id);
      combined.push(item);
    }
  }

  return combined.sort((a, b) => a.dist - b.dist);
}

function findKingdomCapital(
  landmark: LandmarkDescriptor,
  homeKingdom: KingdomDescriptor,
  worldGen: WorldGenerator,
  lang: Language
): { lm: LandmarkDescriptor; dist: number; dir: string; isExactCapital: boolean } | null {
  if (landmark.tier === 'capital' && landmark.kingdomId === homeKingdom.id) {
    return { lm: landmark, dist: 0, dir: COMPASS_NAMES[lang][0], isExactCapital: true };
  }

  const seen = new Map<string, LandmarkDescriptor>();
  const aroundHere = worldGen.landmarks.getNearbyLandmarks(landmark.centerX, landmark.centerZ, 1);
  const aroundCenter = worldGen.landmarks.getNearbyLandmarks(
    homeKingdom.centerX,
    homeKingdom.centerZ,
    1
  );
  for (const lm of [...aroundHere, ...aroundCenter]) {
    seen.set(lm.id, lm);
  }
  const all = Array.from(seen.values());

  const rankClosest = (list: LandmarkDescriptor[]): LandmarkDescriptor | null => {
    if (list.length === 0) return null;
    list.sort(
      (a, b) =>
        Math.hypot(a.centerX - landmark.centerX, a.centerZ - landmark.centerZ) -
        Math.hypot(b.centerX - landmark.centerX, b.centerZ - landmark.centerZ)
    );
    return list[0];
  };

  // 1. Royal capital belonging strictly to homeKingdom
  const realmCapital = rankClosest(
    all.filter((lm) => lm.tier === 'capital' && lm.kingdomId === homeKingdom.id)
  );
  if (realmCapital) {
    return {
      lm: realmCapital,
      dist: Math.hypot(
        realmCapital.centerX - landmark.centerX,
        realmCapital.centerZ - landmark.centerZ
      ),
      dir: compassDirection(
        landmark.centerX,
        landmark.centerZ,
        realmCapital.centerX,
        realmCapital.centerZ,
        lang
      ),
      isExactCapital: true,
    };
  }

  // 2. Fallback: largest city in homeKingdom
  const realmCity = rankClosest(
    all.filter((lm) => lm.kind === 'city' && lm.kingdomId === homeKingdom.id && lm.id !== landmark.id)
  );
  if (realmCity) {
    return {
      lm: realmCity,
      dist: Math.hypot(realmCity.centerX - landmark.centerX, realmCity.centerZ - landmark.centerZ),
      dir: compassDirection(
        landmark.centerX,
        landmark.centerZ,
        realmCity.centerX,
        realmCity.centerZ,
        lang
      ),
      isExactCapital: false,
    };
  }

  return null;
}

function getNeighborKingdom(
  landmark: LandmarkDescriptor,
  homeKingdom: KingdomDescriptor,
  worldGen: WorldGenerator,
  lang: Language
): { kingdom: KingdomDescriptor; dist: number; dir: string } | null {
  const others = worldGen.kingdoms
    .getNearbyKingdoms(landmark.centerX, landmark.centerZ, 1)
    .filter((k) => k.id !== homeKingdom.id);
  if (others.length === 0) return null;
  others.sort(
    (a, b) =>
      Math.hypot(a.centerX - landmark.centerX, a.centerZ - landmark.centerZ) -
      Math.hypot(b.centerX - landmark.centerX, b.centerZ - landmark.centerZ)
  );
  const nearest = others[0];
  return {
    kingdom: nearest,
    dist: Math.hypot(nearest.centerX - landmark.centerX, nearest.centerZ - landmark.centerZ),
    dir: compassDirection(
      landmark.centerX,
      landmark.centerZ,
      nearest.centerX,
      nearest.centerZ,
      lang
    ),
  };
}

function getFellowTownResidents(
  speaker: NpcIdentity,
  landmark: LandmarkDescriptor,
  homeKingdom: KingdomDescriptor,
  worldGen: WorldGenerator,
  lang: Language
): FellowResident[] {
  if (!landmark.npcs || landmark.npcs.length === 0) return [];
  const fellows: FellowResident[] = [];
  for (let idx = 0; idx < landmark.npcs.length; idx++) {
    const spec = landmark.npcs[idx];
    const id = `${landmark.id}_npc_${idx}`;
    if (id === speaker.id) continue;
    const col = worldGen.sampleColumn(Math.round(spec.x), Math.round(spec.z));
    const raw = generateNpcIdentity(
      spec.role,
      landmark,
      idx,
      worldGen.seed,
      homeKingdom,
      col.biome
    );
    fellows.push({
      identity: localizeNpcIdentity(raw, landmark, lang),
      x: spec.x,
      z: spec.z,
    });
  }
  return fellows;
}

interface DialogueWorldContext {
  biome: BiomeId;
  biomeName: string;
  regionName: string;
  homeKingdom: KingdomDescriptor;
  kName: string;
  kMotto: string;
  nearby: NearbyLandmarkEntry[];
  capital: { lm: LandmarkDescriptor; dist: number; dir: string; isExactCapital: boolean } | null;
  neighborRealm: { kingdom: KingdomDescriptor; dist: number; dir: string } | null;
}

function resolveDialogueContext(
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  lang: Language
): DialogueWorldContext {
  const col = worldGen.sampleColumn(landmark.centerX, landmark.centerZ);
  const biome = col.biome;
  const region = worldGen.regions.getRegionAt(landmark.centerX, landmark.centerZ);
  const homeKingdom =
    worldGen.kingdoms.getKingdomById(landmark.kingdomId) ??
    worldGen.kingdoms.getKingdomAt(landmark.centerX, landmark.centerZ);

  return {
    biome,
    biomeName: translateBiome(biome, lang),
    regionName: region.name,
    homeKingdom,
    kName: translateKingdomName(homeKingdom.name, lang),
    kMotto: translateKingdomMotto(homeKingdom.motto, lang),
    nearby: getNearbyOtherLandmarks(landmark, worldGen, lang),
    capital: findKingdomCapital(landmark, homeKingdom, worldGen, lang),
    neighborRealm: getNeighborKingdom(landmark, homeKingdom, worldGen, lang),
  };
}

function getBiomeLore(biome: BiomeId, lang: Language) {
  return BIOME_DIALOGUE_LORE[lang][biome] ?? BIOME_DIALOGUE_LORE[lang][BiomeId.GRASSY_PLAINS];
}

function addRevealedLandmark(list: DialogueRevealedPlace[], lm: LandmarkDescriptor): void {
  if (list.some((p) => p.id === lm.id)) return;
  list.push({
    id: lm.id,
    name: lm.name,
    x: lm.centerX,
    z: lm.centerZ,
    kind: 'landmark',
  });
}

function addRevealedKingdom(
  list: DialogueRevealedPlace[],
  kingdom: KingdomDescriptor,
  localizedName: string
): void {
  if (list.some((p) => p.id === kingdom.id)) return;
  list.push({
    id: kingdom.id,
    name: localizedName,
    x: kingdom.centerX,
    z: kingdom.centerZ,
    kind: 'kingdom',
  });
}

function buildSelfIntro(
  npc: NpcIdentity,
  landmark: LandmarkDescriptor,
  lang: Language
): string {
  const p = npc.personality;
  if (lang === 'fr') {
    switch (p) {
      case 'proud':
        return `Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} de ${landmark.name}, au service de ${npc.kingdom.name}.`;
      case 'grumpy':
        return `${npc.name}, ${npc.roleTitle.toLowerCase()} à ${landmark.name}.`;
      case 'stoic':
        return `Je me nomme ${npc.name}. J’exerce comme ${npc.roleTitle.toLowerCase()} à ${landmark.name}.`;
      case 'mystical':
        return `Les habitants de ${landmark.name} m’appellent ${npc.name}, ${npc.roleTitle.toLowerCase()} de ces terres.`;
      case 'gossipy':
        return `Moi c’est ${npc.name}, ${npc.roleTitle.toLowerCase()} à ${landmark.name} — si quelque chose bouge dans le coin, je suis au courant !`;
      case 'jovial':
        return `Moi c’est ${npc.name}, votre dévoué ${npc.roleTitle.toLowerCase()} ici à ${landmark.name} !`;
      case 'weary':
        return `Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} à ${landmark.name} — la journée pèse un peu, mais j’ai un moment.`;
      case 'curious':
        return `Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} à ${landmark.name} — vous arrivez d’au-delà de nos collines ?`;
      case 'scholarly':
        return `Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} à ${landmark.name}, fidèle observateur de ${npc.kingdom.name}.`;
      default:
        return `Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} ici à ${landmark.name}.`;
    }
  }

  switch (p) {
    case 'proud':
      return `I am ${npc.name}, ${npc.roleTitle.toLowerCase()} of ${landmark.name}, serving beneath the banner of ${npc.kingdom.name}.`;
    case 'grumpy':
      return `${npc.name}, ${npc.roleTitle.toLowerCase()} here in ${landmark.name}.`;
    case 'stoic':
      return `My name is ${npc.name}. I serve as ${npc.roleTitle.toLowerCase()} in ${landmark.name}.`;
    case 'mystical':
      return `Folks in ${landmark.name} call me ${npc.name}, ${npc.roleTitle.toLowerCase()} of these lands.`;
    case 'gossipy':
      return `I'm ${npc.name}, ${npc.roleTitle.toLowerCase()} here in ${landmark.name}—if anything stirs around the district, I hear it first!`;
    case 'jovial':
      return `Name's ${npc.name}, your friendly ${npc.roleTitle.toLowerCase()} in ${landmark.name}!`;
    case 'weary':
      return `I'm ${npc.name}, ${npc.roleTitle.toLowerCase()} in ${landmark.name}—long day on my feet, though I've a moment to talk.`;
    case 'curious':
      return `I'm ${npc.name}, ${npc.roleTitle.toLowerCase()} here in ${landmark.name}—have you wandered in from far beyond our ridges?`;
    case 'scholarly':
      return `I am ${npc.name}, ${npc.roleTitle.toLowerCase()} of ${landmark.name} and a keen student of ${npc.kingdom.name}.`;
    default:
      return `I am ${npc.name}, ${npc.roleTitle.toLowerCase()} here in ${landmark.name}.`;
  }
}

function buildRoleHook(
  npc: NpcIdentity,
  landmark: LandmarkDescriptor,
  ctx: DialogueWorldContext,
  lang: Language,
  vSeed: number,
  revealedPlaces: DialogueRevealedPlace[]
): string {
  const nearestWonder = ctx.nearby.find((n) => !isSettlementKind(n.lm.kind));

  // Curious, gossipy, mystical NPCs and explorers often drop a direct hint about the closest nearby POI!
  if (
    nearestWonder &&
    !npc.isBadMood &&
    (npc.personality === 'curious' ||
      npc.personality === 'gossipy' ||
      npc.personality === 'mystical' ||
      npc.role === 'explorer') &&
    hash2D(vSeed, nearestWonder.lm.centerX, 911) > 0.25
  ) {
    addRevealedLandmark(revealedPlaces, nearestWonder.lm);
    if (lang === 'fr') {
      return ` On parle beaucoup de ${nearestWonder.lm.name} ${frVers(nearestWonder.dir)} ces jours-ci — demandez-moi les lieux voisins ou les dernières rumeurs !`;
    }
    return ` Folks have been buzzing about ${nearestWonder.lm.name} off to the ${nearestWonder.dir} lately—ask me about nearby places or the latest rumors!`;
  }

  if (npc.isBadMood && npc.personality !== 'grumpy') {
    return lang === 'fr'
      ? ` Faites vite si vous avez une question, je ne suis pas dans mon meilleur jour.`
      : ` Make it quick if you need something—not in my finest mood today.`;
  }

  if (lang === 'fr') {
    switch (npc.role) {
      case 'merchant':
        return ` Notre âne de bât transporte des marchandises fraîches — demandez-moi des nouvelles des lieux voisins ou des dernières rumeurs de la route.`;
      case 'explorer':
        return ` On croise des sites fascinants à travers ${ctx.regionName} — interrogez-moi sur les lieux voisins ou les dernières rumeurs.`;
      case 'innkeeper':
        return ` Si vous avez les pieds las, les lits de l’auberge sont prêts — et demandez-moi les potins du coin autour d’un bon bol chaud !`;
      case 'priest':
        return landmark.archStyle === 'arabic'
          ? ` L’appel du minaret porte loin au-dessus des toits de ${landmark.name}.`
          : landmark.archStyle === 'asian_hindu'
            ? ` L’encens du temple embaume les allées depuis le lever du jour.`
            : landmark.archStyle === 'sami'
              ? ` Le feu du sanctuaire protège nos voyageurs des vents de ${ctx.regionName}.`
              : ` Le clocher veille sur chaque route qui traverse ${ctx.regionName}.`;
      case 'guard':
        return ` Les chemins autour de ${landmark.name} sont calmes aujourd’hui — demandez-moi où est la capitale ou les lieux voisins si vous cherchez votre cap.`;
      case 'fishmonger':
        return ` Les filets viennent juste d’arriver sur les jetées — rien de plus frais dans tout ${npc.kingdom.shortName}.`;
      case 'baker':
        return ctx.biome === BiomeId.GOLDEN_DESERT
          ? ` Le pain plat aux épices sort tout juste du four brûlant !`
          : ` Vous sentez cette croûte dorée ? Je viens tout juste de sortir une fournée.`;
      case 'blacksmith':
        return ` Mon enclume résonne depuis l’aube — demandez-moi mon métier ou les lieux voisins si vous cherchez votre route.`;
      default:
        return ` Interrogez-moi sur ${landmark.name}, la région, les lieux voisins ou les potins du coin.`;
    }
  }

  switch (npc.role) {
    case 'merchant':
      return ` Our pack donkey's panniers are brimming—ask me about nearby places or the latest rumors along the road.`;
    case 'explorer':
      return ` You spot extraordinary wonders across ${ctx.regionName}—ask me about nearby places or the latest rumors.`;
    case 'innkeeper':
      return ` If your boots are sore, our inn beds are fresh—and ask me for local gossip over a warm bowl!`;
    case 'priest':
      return landmark.archStyle === 'arabic'
        ? ` The minaret's call carries far above the rooftops of ${landmark.name}.`
        : landmark.archStyle === 'asian_hindu'
          ? ` Temple incense has drifted gently down the lanes since daybreak.`
          : landmark.archStyle === 'sami'
            ? ` The hearth-shrine fire keeps travelers warm against the winds of ${ctx.regionName}.`
            : ` The bell tower watches over every road winding through ${ctx.regionName}.`;
    case 'guard':
      return ` The roads around ${landmark.name} are peaceful today—ask where the capital lies or about nearby places if you need bearings.`;
    case 'fishmonger':
      return ` Fresh nets just landed on the piers—best catch in all of ${npc.kingdom.shortName}.`;
    case 'baker':
      return ctx.biome === BiomeId.GOLDEN_DESERT
        ? ` Fresh spiced flatbread just came off the clay oven!`
        : ` Smell that golden crust? Just pulled a batch from the brick oven.`;
    case 'blacksmith':
      return ` My anvil's been ringing since sunrise—ask about my trade or nearby places if you need your bearings.`;
    default:
      return ` Ask me about ${landmark.name}, this region, nearby places, or local gossip.`;
  }
}

function buildGreeting(
  npc: NpcIdentity,
  landmark: LandmarkDescriptor,
  ctx: DialogueWorldContext,
  worldSeed: number,
  lang: Language,
  timeOfDay: number
): DialogueMessage {
  const vSeed = voiceSeedOf(npc, landmark, worldSeed);
  const voice = PERSONALITY_VOICES[lang][npc.personality];
  const biomeLore = getBiomeLore(ctx.biome, lang);
  const revealedPlaces: DialogueRevealedPlace[] = [];

  const opener = detPick(voice.openers, landmark.centerX + 3, landmark.centerZ + 7, vSeed + 13);
  const biomeFlavor = detPick(
    biomeLore.greetingFlavor,
    landmark.centerX - 5,
    landmark.centerZ + 11,
    vSeed + 29
  );
  const timeNote = getTimeOfDayGreetingNote(timeOfDay, lang);

  let coreLine: string;
  if (npc.travelRoute) {
    if (lang === 'fr') {
      coreLine =
        npc.travelRoute.partyKind === 'merchant'
          ? `${opener} Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} de ${npc.kingdom.name}. Notre caravane relie ${npc.travelRoute.fromName} à ${npc.travelRoute.toName} à travers ${ctx.regionName}.`
          : `${opener} Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()}. Nous explorons la piste entre ${npc.travelRoute.fromName} et ${npc.travelRoute.toName} pour cartographier ${ctx.regionName}.`;
    } else {
      coreLine =
        npc.travelRoute.partyKind === 'merchant'
          ? `${opener} I am ${npc.name}, ${npc.roleTitle.toLowerCase()} out of ${npc.kingdom.name}. Our caravan is hauling goods from ${npc.travelRoute.fromName} toward ${npc.travelRoute.toName} across ${ctx.regionName}.`
          : `${opener} I'm ${npc.name}, ${npc.roleTitle.toLowerCase()}. My party is charting the route between ${npc.travelRoute.fromName} and ${npc.travelRoute.toName} through ${ctx.regionName}.`;
    }
  } else {
    const intro = buildSelfIntro(npc, landmark, lang);
    coreLine = `${opener} ${intro}`;
  }

  let scheduleNote = '';
  if (!npc.travelRoute && npc.currentActivity === 'socializing') {
    scheduleNote =
      lang === 'fr'
        ? ` Quel plaisir de souffler un peu sur la place en fin de journée.`
        : ` Lovely evening to unwind in the square now that the day's work is done.`;
  } else if (
    !npc.travelRoute &&
    (npc.currentActivity === 'commuting' || npc.currentActivity === 'sleeping')
  ) {
    scheduleNote =
      lang === 'fr'
        ? ` La journée touche à sa fin — je rentre tranquillement me reposer.`
        : ` Dusk is gathering—I'm just heading back home for the night.`;
  } else if (timeNote) {
    scheduleNote = timeNote;
  }

  const roleHook = buildRoleHook(npc, landmark, ctx, lang, vSeed, revealedPlaces);
  const text = `${coreLine} ${biomeFlavor}${scheduleNote}${roleHook}`;

  const mentionedCandidates: Array<{ label: string; topicId: string }> =
    lang === 'fr'
      ? [
          { label: landmark.name, topicId: 'this_place' },
          { label: ctx.regionName, topicId: 'this_region' },
          { label: 'la région', topicId: 'this_region' },
          { label: npc.kingdom.name, topicId: 'kingdom_lore' },
          { label: 'où est la capitale', topicId: 'kingdom_capital' },
          { label: 'mon métier', topicId: 'my_trade' },
          { label: 'lieux voisins', topicId: 'nearby_places' },
          { label: 'dernières rumeurs', topicId: 'latest_rumors' },
          { label: 'potins du coin', topicId: 'town_gossip' },
        ]
      : [
          { label: landmark.name, topicId: 'this_place' },
          { label: ctx.regionName, topicId: 'this_region' },
          { label: 'this region', topicId: 'this_region' },
          { label: npc.kingdom.name, topicId: 'kingdom_lore' },
          { label: 'where the capital lies', topicId: 'kingdom_capital' },
          { label: 'my trade', topicId: 'my_trade' },
          { label: 'nearby places', topicId: 'nearby_places' },
          { label: 'latest rumors', topicId: 'latest_rumors' },
          { label: 'local gossip', topicId: 'town_gossip' },
        ];

  const mentioned = mentionedCandidates.filter((m) =>
    text.toLowerCase().includes(m.label.toLowerCase())
  );

  return {
    id: 'msg_greeting',
    topicLabel: null,
    text,
    mentionedTopics: mentioned,
    revealedPlaces: revealedPlaces.length > 0 ? revealedPlaces : undefined,
  };
}

export function createDialogueSession(
  rawNpc: NpcIdentity,
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  lang: Language = 'en',
  timeOfDay: number = 0.45
): DialogueSession {
  const localized = localizeNpcIdentity(rawNpc, landmark, lang);
  const vSeed = voiceSeedOf(localized, landmark, worldGen.seed);
  const isBadMood = computeIsBadMood(localized, timeOfDay, vSeed);
  const npc: NpcIdentity = { ...localized, isBadMood };

  const ctx = resolveDialogueContext(landmark, worldGen, lang);
  const greeting = buildGreeting(npc, landmark, ctx, worldGen.seed, lang, timeOfDay);

  const neighborLabelFr = ctx.neighborRealm
    ? `Royaume voisin (${translateKingdomName(ctx.neighborRealm.kingdom.name, 'fr')})`
    : 'Royaume voisin';
  const neighborLabelEn = ctx.neighborRealm
    ? `Neighboring Realm (${ctx.neighborRealm.kingdom.name})`
    : 'Neighboring Realm';

  const topics: DialogueTopic[] =
    lang === 'fr'
      ? [
          { id: 'about_me', label: 'Parcours', category: 'identity' },
          { id: 'my_trade', label: `Mon métier (${npc.roleTitle})`, category: 'identity' },
          { id: 'this_place', label: landmark.name, category: 'place' },
          { id: 'this_region', label: `La région (${ctx.regionName})`, category: 'place' },
          { id: 'local_economy', label: 'Commerce local', category: 'place' },
          { id: 'nearby_places', label: 'Lieux voisins', category: 'nearby' },
          { id: 'latest_rumors', label: 'Dernières rumeurs', category: 'rumors' },
          { id: 'town_gossip', label: 'Potins du coin', category: 'rumors' },
          { id: 'kingdom_capital', label: 'Où est la capitale ?', category: 'kingdom' },
          { id: 'kingdom_lore', label: npc.kingdom.name, category: 'kingdom' },
          ...(ctx.neighborRealm
            ? [
                { id: 'neighbor_kingdom', label: neighborLabelFr, category: 'kingdom' as const },
                {
                  id: 'kingdom_relations',
                  label: 'Relations diplomatiques',
                  category: 'kingdom' as const,
                },
              ]
            : []),
        ]
      : [
          { id: 'about_me', label: 'Background', category: 'identity' },
          { id: 'my_trade', label: `My Trade (${npc.roleTitle})`, category: 'identity' },
          { id: 'this_place', label: landmark.name, category: 'place' },
          { id: 'this_region', label: `This Region (${ctx.regionName})`, category: 'place' },
          { id: 'local_economy', label: 'Local Trade', category: 'place' },
          { id: 'nearby_places', label: 'Nearby Places', category: 'nearby' },
          { id: 'latest_rumors', label: 'Latest Rumors', category: 'rumors' },
          { id: 'town_gossip', label: 'Local Gossip', category: 'rumors' },
          { id: 'kingdom_capital', label: 'Where is the capital?', category: 'kingdom' },
          { id: 'kingdom_lore', label: npc.kingdom.name, category: 'kingdom' },
          ...(ctx.neighborRealm
            ? [
                { id: 'neighbor_kingdom', label: neighborLabelEn, category: 'kingdom' as const },
                { id: 'kingdom_relations', label: 'Realm Relations', category: 'kingdom' as const },
              ]
            : []),
        ];

  return {
    npc,
    messages: [greeting],
    topics,
    activeTopicId: null,
    visitedTopicIds: [],
  };
}

function buildTradeText(
  npc: NpcIdentity,
  landmark: LandmarkDescriptor,
  ctx: DialogueWorldContext,
  lang: Language
): string {
  const { biome, regionName, homeKingdom, kName } = ctx;
  const arch = landmark.archStyle ?? 'medieval';

  if (lang === 'fr') {
    switch (npc.role) {
      case 'priest':
        if (arch === 'arabic') {
          return `J’entretiens la mosquée et la cour fraîche de ${landmark.name}. Du haut du minaret, ma voix porte au-dessus des dunes de ${regionName} pour guider les caravanes rentrant avant la nuit.`;
        }
        if (arch === 'asian_hindu') {
          return `J’entretiens les autels sculptés et les lanternes du temple de ${landmark.name}. Les voyageurs traversant ${regionName} viennent y chercher le calme à l’ombre des colonnades.`;
        }
        if (arch === 'sami') {
          return `Je veille sur le grand foyer sacré et les bois sculptés du sanctuaire de ${landmark.name}. Ici dans les glaces de ${regionName}, la chaleur de la communauté est notre plus belle prière.`;
        }
        return `Je veille sur l’église paroissiale et je sonne les cloches à l’aube et au crépuscule. Les voyageurs parcourant ${regionName} me disent qu’ils s’orientent grâce à notre clocher à l’horizon.`;

      case 'mayor':
        return landmark.kind === 'castle'
          ? `En tant que châtelain de ${landmark.name}, je supervise la garnison, j’inspecte les vivres arrivant de ${regionName} et je veille à ce que les bannières de ${kName} flottent fièrement.`
          : `Je tiens les registres de ${landmark.name}, j’arbitre les affaires du marché et je veille à ce que les voyageurs de ${regionName} trouvent ici des étals prospères sous la bannière de ${kName}.`;

      case 'baker':
        if (biome === BiomeId.GOLDEN_DESERT) {
          return `Dès l’aube fraîche, je fais chauffer le four en terre pour cuire pains plats dorés, galettes aux dattes et pâtisseries au miel — les caravanes traversant ${regionName} en achètent toujours pour la route.`;
        }
        if (biome === BiomeId.FROZEN_TUNDRA) {
          return `Dans le froid de ${regionName}, mon four de pierre ne s’éteint presque jamais ! Je cuis des pains denses au seigle et aux baies fumantes qui réchauffent jusqu’aux os.`;
        }
        if (biome === BiomeId.TROPICAL_JUNGLE || biome === BiomeId.BLOSSOM_GROVE) {
          return `Je prépare chaque matin des galettes parfumées, des pains vapeur et des brioches dorées aux fleurs et aux fruits de ${regionName}.`;
        }
        return `Chaque matin avant que la brume ne se lève sur ${regionName}, j’allume le four en pierre et je pétris la farine des fermes alentour. Rien ne vaut d’offrir une miche chaude à un voyageur passant par ${landmark.name}.`;

      case 'blacksmith':
        if (biome === BiomeId.GOLDEN_DESERT) {
          return `La forge brûle fort sous le soleil de ${regionName} ! Je façonne cerclages de chariots, lames ciselées, lanternes en laiton et outils capables de résister au sable fin.`;
        }
        if (biome === BiomeId.ROCKY_MOUNTAINS || biome === BiomeId.FROZEN_TUNDRA) {
          return `Avec le bon minerai des crêtes de ${regionName}, le fer ne chôme jamais — piolets, fers épais, gonds massifs et pièces pour la garde. Ce marteau est le cœur battant de ${landmark.name}.`;
        }
        return `Le fer ne chôme jamais — socs de charrue pour les fermiers, gonds pour les charpentiers et pièces solides pour la garde. Vous entendez ce marteau ? C’est le cœur battant de ${landmark.name}.`;

      case 'carpenter':
        if (landmark.piers.length > 0) {
          return `L’eau salée ronge le bois plus vite qu’on ne le croit ! Entre réparer les jetées du port, calfater les barques et tailler les charpentes de ${landmark.name}, mon établi déborde de copeaux.`;
        }
        if (arch === 'arabic') {
          return `Le bois est précieux dans ${regionName} ! Je travaille le bois de palmier et de cèdre pour sculpter des moucharabiehs, des portes ajourées et des poutres d’ombrage.`;
        }
        if (arch === 'asian_hindu') {
          return `Je travaille le bambou robuste et le teck parfumé de ${regionName} pour assembler des avant-toits incurvés et des pavillons qui résistent aux pluies tropicales.`;
        }
        if (arch === 'sami') {
          return `Ici, chaque charpente doit supporter le poids de la neige ! Je courbe le bouleau et j’assemble des poutres serrées pour garder les foyers de ${landmark.name} bien au chaud.`;
        }
        if (biome === BiomeId.BLOSSOM_GROVE) {
          return `Nous travaillons le bois clair des vergers de ${regionName} pour tailler des auvents élégants, des ponts courbes et des boiseries finement sculptées.`;
        }
        return `Du bon chêne et du pin bien secs gardent chaque toit à l’abri des pluies. Je rabote des poutres, répare les étals du marché et sculpte les faîtages dans le style de ${homeKingdom.shortName}.`;

      case 'fishmonger':
        return `Avant même le lever du soleil sur la côte de ${regionName}, les filets reviennent pleins sur les jetées. Harengs argentés, morues et barils salés — on vient des villages de l’intérieur rien que pour un panier de ${landmark.name}.`;

      case 'innkeeper':
        return `J’entretiens le feu dans l’âtre, la marmite qui mijote et des draps propres à l’étage. Après avoir arpenté ${regionName}, passez vous reposer à l’auberge de ${landmark.name} — le confort y est toujours garanti.`;

      case 'guard':
        return `Je patrouille aux portes et sur la place de ${landmark.name} aux couleurs de ${kName}. Nos routes à travers ${regionName} sont calmes, alors j’aide surtout les voyageurs à repérer les lieux voisins et je veille au crépuscule.`;

      case 'farmer':
        if (biome === BiomeId.GOLDEN_DESERT) {
          return `Nous entretenons des canaux d’irrigation précieux pour cultiver dattes, figues et céréales autour de ${landmark.name}. Dans ${regionName}, chaque goutte d’eau vaut de l’or !`;
        }
        if (biome === BiomeId.FROZEN_TUNDRA) {
          return `Nous élevons des troupeaux robustes et cultivons des racines rustiques capables de résister aux gelées de ${regionName}.`;
        }
        if (biome === BiomeId.RIVER_VALLEY) {
          return `Nous récoltons herbes aromatiques, roseaux tressés et légumes frais le long des berges fertiles de ${regionName}.`;
        }
        return `Du soleil, de la pluie et la terre généreuse de ${regionName}. Nous travaillons les champs dès l’aube pour que les fours de ${landmark.name} et des bourgs voisins ne manquent jamais de farine.`;

      case 'merchant':
        return npc.travelRoute
          ? `Je mène notre convoi entre ${npc.travelRoute.fromName} et ${npc.travelRoute.toName} avec notre fidèle âne de bât. Nous transportons épices, sel, étoffes et outils d’un marché à l’autre à travers ${kName}.`
          : `Je parcours les routes de ${regionName} et de ${kName} pour relier les marchés des villages et des ports.`;

      case 'explorer':
        return npc.travelRoute
          ? `Avec mes compagnons, nous relevons les pistes entre ${npc.travelRoute.fromName} et ${npc.travelRoute.toName}, notant les anciens monuments, les gués et les merveilles cachées de ${regionName}.`
          : `Nous arpentons les reliefs et les côtes de ${regionName} pour dessiner de meilleures cartes des lieux voisins.`;

      default:
        return `Un peu de tout — entretenir notre maison, troquer aux étals de ${landmark.name}, aider les voisins dans ${regionName} et recueillir les dernières rumeurs dès qu’un voyageur arrive.`;
    }
  }

  // English
  switch (npc.role) {
    case 'priest':
      if (arch === 'arabic') {
        return `I tend the mosque and shaded courtyard of ${landmark.name}. From the minaret, the call carries far across the dunes of ${regionName}, guiding caravans home before nightfall.`;
      }
      if (arch === 'asian_hindu') {
        return `I tend the carved altars and temple lanterns of ${landmark.name}. Travelers crossing ${regionName} pause beneath our colonnades to catch their breath in peace.`;
      }
      if (arch === 'sami') {
        return `I watch over the sacred hearth and carved timbers of ${landmark.name}'s sanctuary. Out in the frost of ${regionName}, shared warmth is the finest blessing we have.`;
      }
      return `I tend the parish church and ring the bells at dawn and dusk. Travelers wandering across ${regionName} tell me they steer by our steeple rising on the horizon.`;

    case 'mayor':
      return landmark.kind === 'castle'
        ? `As Castellan of ${landmark.name}, I oversee the garrison, inspect supply wagons from across ${regionName}, and make sure the banners of ${kName} fly unbroken.`
        : `I manage the town ledger at ${landmark.name}, settle market affairs, and make sure merchants crossing ${regionName} find lively stalls under ${kName}'s banner.`;

    case 'baker':
      if (biome === BiomeId.GOLDEN_DESERT) {
        return `At cool first light I heat the clay oven for crisp flatbreads, date cakes, and honey pastries—caravans crossing ${regionName} always stock up before heading into the dunes.`;
      }
      if (biome === BiomeId.FROZEN_TUNDRA) {
        return `Out in the chill of ${regionName}, my stone oven almost never cools! I bake hearty rye loaves and steaming berry buns that warm a traveler clear through.`;
      }
      if (biome === BiomeId.TROPICAL_JUNGLE || biome === BiomeId.BLOSSOM_GROVE) {
        return `Every morning I prepare fragrant steamed buns, spiced griddle cakes, and sweet loaves infused with fruits and blossoms from ${regionName}.`;
      }
      return `Every morning before the mist clears over ${regionName}, I fire the stone hearth and knead flour hauled in from nearby farms. Nothing beats handing a warm loaf to a traveler passing through ${landmark.name}.`;

    case 'blacksmith':
      if (biome === BiomeId.GOLDEN_DESERT) {
        return `The forge runs fierce beneath ${regionName}'s sun! I hammer wagon rims, chased brass lanterns, and tough tools built to shrug off blowing sand.`;
      }
      if (biome === BiomeId.ROCKY_MOUNTAINS || biome === BiomeId.FROZEN_TUNDRA) {
        return `With fine ore coming off the ridges of ${regionName}, ironwork never stops—picks, heavy hinges, and sturdy fittings for the watch. That ringing anvil is the heartbeat of ${landmark.name}.`;
      }
      return `Ironwork never truly stops—ploughshares for the farmers, hinges for the carpenters, and sturdy fittings for the watch. Hear that hammer ring? That's the heartbeat of ${landmark.name}.`;

    case 'carpenter':
      if (landmark.piers.length > 0) {
        return `Salt water chews through timber faster than folks think! Between mending the harbor piers, caulking fishing skiffs, and framing roofs in ${landmark.name}, my workbench stays buried in shavings.`;
      }
      if (arch === 'arabic') {
        return `Good timber is treasured out in ${regionName}! I shape palm beams and cedar latticework for shaded awnings, carved doors, and cool courtyards.`;
      }
      if (arch === 'asian_hindu') {
        return `I work supple bamboo and fragrant teak from ${regionName} into sweeping eaves and airy pavilions built to shed tropical rain.`;
      }
      if (arch === 'sami') {
        return `Up here every frame has to carry winter snow! I bend seasoned birch and fit tight roof beams to keep the hearths of ${landmark.name} snug.`;
      }
      if (biome === BiomeId.BLOSSOM_GROVE) {
        return `We craft fine pale timber from ${regionName}'s groves into arched footbridges, graceful eaves, and carved market trim.`;
      }
      return `Good seasoned oak and pine keep every roof dry through autumn rain. I plane beams, mend market stalls, and carve roof finials in the style of ${homeKingdom.shortName}.`;

    case 'fishmonger':
      return `Before the sun clears the coast of ${regionName}, nets come back heavy onto the piers. Silver herring, coastal cod, and salted barrels—folks ride in from inland just for a basket from ${landmark.name}.`;

    case 'innkeeper':
      return `I keep the hearth crackling, the stew pot simmering, and clean quilts aired upstairs. After trekking across ${regionName}, step into ${landmark.name}'s inn and rest easy till morning.`;

    case 'guard':
      return `I walk the gates and square of ${landmark.name} wearing the colors of ${kName}. Our roads through ${regionName} are peaceful—mostly I point wanderers toward nearby places and keep watch at dusk.`;

    case 'farmer':
      if (biome === BiomeId.GOLDEN_DESERT) {
        return `We tend careful irrigation channels to grow dates, figs, and hardy grain around ${landmark.name}. Out in ${regionName}, every drop of water is treasure!`;
      }
      if (biome === BiomeId.FROZEN_TUNDRA) {
        return `We herd hardy stock and raise frost-tolerant roots that thrive even in the crisp winds of ${regionName}.`;
      }
      if (biome === BiomeId.RIVER_VALLEY) {
        return `We gather fragrant herbs, woven reeds, and rich river-bank produce along the quiet bends of ${regionName}.`;
      }
      return `Sun, rain, and the rich soil of ${regionName}. We turn the fields at dawn so the ovens of ${landmark.name} and neighboring towns never run short of flour.`;

    case 'merchant':
      return npc.travelRoute
        ? `I guide our pack donkey and escort between ${npc.travelRoute.fromName} and ${npc.travelRoute.toName}. We haul spices, salted fish, grain, cloth, and tools between the markets of ${kName}.`
        : `I travel the roads of ${regionName} and ${kName}, linking coastal harbors with inland market squares.`;

    case 'explorer':
      return npc.travelRoute
        ? `My companions and I are surveying the trail from ${npc.travelRoute.fromName} to ${npc.travelRoute.toName}, logging ancient monuments, river crossings, and hidden wonders across ${regionName}.`
        : `We roam the valleys and shores of ${regionName}, sketching fresh maps of nearby places.`;

    default:
      return `A bit of everything—tending the garden, trading at ${landmark.name}'s stalls, lending neighbors a hand across ${regionName}, and swapping the latest rumors whenever a traveler strolls in.`;
  }
}

function getLandmarkArchitectureFeatures(
  landmark: LandmarkDescriptor,
  lang: Language
): string[] {
  const arch = landmark.archStyle ?? 'medieval';
  const features: string[] = [];

  if (landmark.spirePos && landmark.kind !== 'castle') {
    if (arch === 'arabic') {
      features.push(lang === 'fr' ? 'notre minaret élancé' : 'our graceful minaret');
    } else if (arch === 'asian_hindu') {
      features.push(lang === 'fr' ? 'notre grand temple sculpté' : 'our carved temple spire');
    } else if (arch === 'sami') {
      features.push(lang === 'fr' ? 'notre grand pavillon-foyer' : 'our great timber hearth-hall');
    } else {
      features.push(lang === 'fr' ? 'notre haut clocher' : 'our tall church steeple');
    }
  }
  if (landmark.piers.length > 0) {
    features.push(lang === 'fr' ? 'les jetées en bois du port' : 'the timber harbor piers');
  }
  if (landmark.buildings.some((b) => b.role === 'inn')) {
    features.push(lang === 'fr' ? 'une auberge chaleureuse' : 'a warm travelers’ inn');
  }
  if (landmark.windmill) {
    features.push(
      lang === 'fr' ? 'un moulin à grain qui tourne au vent' : 'a turning grain windmill'
    );
  }
  return features;
}

export function selectDialogueTopic(
  session: DialogueSession,
  topicId: string,
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  lang: Language = 'en',
  timeOfDay: number = 0.45
): DialogueSession {
  const npc = session.npc;
  const ctx = resolveDialogueContext(landmark, worldGen, lang);
  const {
    biome,
    biomeName,
    regionName,
    homeKingdom,
    kName,
    kMotto,
    nearby,
    capital,
    neighborRealm,
  } = ctx;
  const vSeed = voiceSeedOf(npc, landmark, worldGen.seed);
  const voice = PERSONALITY_VOICES[lang][npc.personality];
  const biomeLore = getBiomeLore(biome, lang);
  const isBadMood = npc.isBadMood ?? computeIsBadMood(npc, timeOfDay, vSeed);

  let topicLabel =
    session.topics.find((t) => t.id === topicId)?.label ??
    (lang === 'fr' ? 'Discussion' : 'Conversation');

  const prevClicksOnTopic = session.messages.filter((m) => m.id.endsWith(`_${topicId}`)).length;

  // 1. Grumpy or bad-mood NPCs may brush off or flatly ignore the player!
  const dismissal = checkBadMoodDismissal(npc, topicId, prevClicksOnTopic, isBadMood, lang, vSeed);
  if (dismissal.kind === 'dismissed') {
    const dismissedMsg: DialogueMessage = {
      id: `msg_${session.messages.length}_${topicId}`,
      topicLabel,
      text: dismissal.text,
      mentionedTopics: [],
      tone: 'dismissed',
    };
    return {
      ...session,
      messages: [...session.messages, dismissedMsg],
      activeTopicId: topicId,
    };
  }

  const fellows = getFellowTownResidents(npc, landmark, homeKingdom, worldGen, lang);

  // 2. Non-expert NPCs may honestly not know the answer and redirect to a real fellow resident in town!
  if (dismissal.kind === 'none') {
    const redirectTarget = chooseRedirectTarget(topicId, npc, fellows, vSeed);
    if (redirectTarget) {
      const redirectText = buildRedirectLine(npc, redirectTarget, topicId, landmark, lang, vSeed);
      const redirectMsg: DialogueMessage = {
        id: `msg_${session.messages.length}_${topicId}`,
        topicLabel,
        text: redirectText,
        mentionedTopics: [],
        tone: 'redirect',
      };
      const visited = session.visitedTopicIds.includes(topicId)
        ? session.visitedTopicIds
        : [...session.visitedTopicIds, topicId];
      return {
        ...session,
        messages: [...session.messages, redirectMsg],
        activeTopicId: topicId,
        visitedTopicIds: visited,
      };
    }
  }

  const topicHash = hashString(topicId);
  const leadIn =
    dismissal.kind === 'relent'
      ? dismissal.prefix
      : detPick(voice.topicLeadIns, topicHash, vSeed, vSeed + 101);
  const nudge = detPick(voice.nudges, topicHash + 5, vSeed + 7, vSeed + 211);

  let text = '';
  const extraTopicsToUnlock: DialogueTopic[] = [];
  const mentionedTopics: Array<{ label: string; topicId: string }> = [];
  const revealedPlaces: DialogueRevealedPlace[] = [];

  const neighNameLoc = neighborRealm
    ? translateKingdomName(neighborRealm.kingdom.name, lang)
    : null;
  const relationInfo =
    neighborRealm && neighNameLoc
      ? getKingdomRelation(
          homeKingdom,
          neighborRealm.kingdom,
          worldGen.seed,
          kName,
          neighNameLoc
        )
      : null;

  if (lang === 'fr') {
    const econFr = ECONOMY_LABELS_I18N.fr[landmark.economy].toLowerCase();

    if (topicId === 'about_me') {
      const memory = detPick(voice.personalMemories, vSeed, landmark.centerX, vSeed + 37);
      const tierFlavor = getSettlementTierFlavor(landmark.tier, 'fr', npc.personality);
      text = `${leadIn} Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} à ${landmark.name}. ${memory} ${tierFlavor} ${biomeLore.dailyLifeNote} ${nudge} Parlez-moi de mon métier, de la région ou des lieux voisins si le cœur vous en dit.`;
      mentionedTopics.push(
        { label: landmark.name, topicId: 'this_place' },
        { label: 'mon métier', topicId: 'my_trade' },
        { label: 'la région', topicId: 'this_region' },
        { label: 'lieux voisins', topicId: 'nearby_places' }
      );
    } else if (topicId === 'my_trade') {
      const tradeBody = buildTradeText(npc, landmark, ctx, 'fr');
      text = `${leadIn} ${tradeBody}`;
      mentionedTopics.push(
        { label: landmark.name, topicId: 'this_place' },
        { label: regionName, topicId: 'this_region' },
        { label: kName, topicId: 'kingdom_lore' },
        { label: 'lieux voisins', topicId: 'nearby_places' },
        { label: 'dernières rumeurs', topicId: 'latest_rumors' }
      );
    } else if (topicId === 'this_place') {
      const tierFlavor = getSettlementTierFlavor(landmark.tier, 'fr', npc.personality);
      const features = getLandmarkArchitectureFeatures(landmark, 'fr');
      const featureNote =
        features.length > 0
          ? ` Ici, les habitants sont particulièrement fiers de ${features.join(', ')} ainsi que de ${biomeLore.archDetail}.`
          : ` On y retrouve fièrement ${biomeLore.archDetail}.`;
      text = `${leadIn} ${tierFlavor} ${landmark.descriptionFr}${featureNote} Vous pouvez aussi m’interroger sur la région, le commerce local, les potins du coin ou ${kName}.`;
      mentionedTopics.push(
        { label: 'la région', topicId: 'this_region' },
        { label: 'commerce local', topicId: 'local_economy' },
        { label: 'potins du coin', topicId: 'town_gossip' },
        { label: kName, topicId: 'kingdom_lore' }
      );
    } else if (topicId === 'this_region') {
      const regSummary = detPick(biomeLore.regionSummary, vSeed + 3, landmark.centerZ, vSeed + 53);
      const nearestPoi = nearby.find((n) => !isSettlementKind(n.lm.kind));
      let poiHint = '';
      if (nearestPoi) {
        const pTopicId = `near_${nearestPoi.lm.id}`;
        extraTopicsToUnlock.push({
          id: pTopicId,
          label: nearestPoi.lm.name,
          category: 'nearby',
          isNew: true,
        });
        mentionedTopics.push({ label: nearestPoi.lm.name, topicId: pTopicId });
        addRevealedLandmark(revealedPlaces, nearestPoi.lm);
        poiHint = ` Si vous explorez le secteur, ne manquez pas ${nearestPoi.lm.name} ${frVers(nearestPoi.dir)} (${formatDistance(nearestPoi.dist, 'fr')}).`;
      }
      text = `${leadIn} Vous parcourez ${regionName}, une terre de ${biomeName.toLowerCase()}. ${regSummary} ${biomeLore.dailyLifeNote} ${biomeLore.weatherWarning}${poiHint}`;
      mentionedTopics.push(
        { label: kName, topicId: 'kingdom_lore' },
        { label: 'lieux voisins', topicId: 'nearby_places' }
      );
    } else if (topicId === 'local_economy') {
      const econDetails: Record<LandmarkDescriptor['economy'], string> = {
        maritime_fishing: `${landmark.name} vit au rythme de la marée — ${econFr}. Nos étals proposent du poisson fraîchement pêché et des tonneaux salés destinés aux bourgs de ${regionName}.`,
        maritime_trade: `Notre prospérité vient de la baie grâce au ${econFr}. Les navires déchargent bois, poisson salé et étoffes le long des jetées avant que les charrettes ne sillonnent ${regionName}.`,
        breadbasket_grain: `La fertilité de ${regionName} est notre plus grande richesse — ${econFr}. Les récoltes alentour alimentent nos fours et partent en chariots vers les bourgs de ${homeKingdom.shortName}.`,
        timber_craft: `Avec de grandes forêts à notre porte, ${landmark.name} prospère grâce au ${econFr}. Nos charpentiers fournissent poutres, charrettes et bardeaux pour tout ${regionName}.`,
        highland_forge: `Les crêtes pierreuses de ${regionName} offrent un bon minerai pour la ${econFr}. Nos forgerons battent outils, clous et ferrures échangés dans les vallées.`,
        royal_trade: `Au carrefour des routes de ${kName}, ${landmark.name} s’épanouit grâce au ${econFr} — artisans, boulangers, forgerons et caravanes de tout ${regionName} se croisent sur notre place.`,
        frontier_defense: `${landmark.name} n’est pas une ville marchande — sa vocation est la ${econFr}. Des convois apportent vivres et fer des villages de ${regionName} pour ravitailler la garnison.`,
        ancient_relic: `Il n’y a plus aucun commerce ici — seulement de vieilles pierres laissées par un âge oublié.`,
        coastal_beacon: `Le phare veille sur la côte nuit et jour, guidant les barques loin des récifs.`,
        star_observatory: `Les astronomes y cartographient les étoiles et les saisons loin des lumières des villes.`,
        sacred_grove: `C’est un sanctuaire calme dédié à la méditation et à l’harmonie avec les bois.`,
        megalith_mystery: `Personne ne sait qui a dressé ces grandes pierres levées — seulement qu’elles veillent sur la plaine depuis des siècles.`,
        biome_wonder: `C’est l’un des sites remarquables de ${regionName}, bien connu des explorateurs et des voyageurs de passage.`,
      };
      text = `${leadIn} ${econDetails[landmark.economy]} ${biomeLore.dailyLifeNote} Demandez-moi les lieux voisins si vous cherchez d’autres étapes.`;
      mentionedTopics.push(
        { label: regionName, topicId: 'this_region' },
        { label: kName, topicId: 'kingdom_lore' },
        { label: 'lieux voisins', topicId: 'nearby_places' }
      );
    } else if (topicId === 'nearby_places') {
      if (nearby.length === 0) {
        text = `${leadIn} Nous sommes loin aux confins de ${regionName} — il vous faudra marcher un bon moment avant d’apercevoir un autre repère à l’horizon.`;
      } else {
        const listParts = nearby.map((n) => {
          const tId = `near_${n.lm.id}`;
          extraTopicsToUnlock.push({
            id: tId,
            label: n.lm.name,
            category: 'nearby',
            isNew: true,
          });
          mentionedTopics.push({ label: n.lm.name, topicId: tId });
          addRevealedLandmark(revealedPlaces, n.lm);
          const shortType = n.lm.subtitleFr.split('·')[0].trim().toLowerCase();
          return `${n.lm.name} (${shortType}) à environ ${formatDistance(n.dist, 'fr')} ${frVers(n.dir)}`;
        });
        text = `${leadIn} Autour de ${landmark.name}, on trouve notamment ${listParts.join(' ; ')}. Je vous les indique sur votre carte — cliquez sur l’un de ces noms pour en savoir plus !`;
      }
    } else if (topicId.startsWith('near_')) {
      const targetId = topicId.slice(5);
      const match =
        nearby.find((n) => n.lm.id === targetId) ??
        (capital && capital.lm.id === targetId ? capital : null);
      if (match) {
        topicLabel = match.lm.name;
        addRevealedLandmark(revealedPlaces, match.lm);
        const sameRealm = match.lm.kingdomId === landmark.kingdomId;
        const matchKingdomFr = translateKingdomName(match.lm.kingdomName, 'fr');
        const poiCat = inferPoiCategory(match.lm);
        const poiSpec = match.lm.poiSubtype ? BIOME_POI_BY_ID[match.lm.poiSubtype] : null;

        let reactionNote = '';
        if (poiCat) {
          const reaction = detPick(
            voice.poiReactions[poiCat],
            match.lm.centerX,
            vSeed,
            vSeed + 313
          );
          reactionNote = ` ${reaction}`;
        }

        let relicNote = '';
        if (
          poiSpec &&
          (npc.personality === 'scholarly' ||
            npc.personality === 'mystical' ||
            npc.personality === 'curious' ||
            npc.personality === 'gossipy' ||
            npc.role === 'explorer' ||
            hash2D(vSeed, match.lm.centerZ, 419) > 0.55)
        ) {
          relicNote = ` Les explorateurs parlent souvent d’y trouver ${poiSpec.relicFr.toLowerCase()}.`;
        }

        const realmNote =
          match.lm.kind === 'ruins' || match.lm.kind === 'biome_poi'
            ? ` Les voyageurs adorent colporter les dernières rumeurs sur cet endroit.`
            : sameRealm
              ? ` Comme nous, ${match.lm.name} arbore les couleurs de ${kName}.`
              : ` Ouvrez l’œil en franchissant la frontière — ${match.lm.name} dépend de ${matchKingdomFr}.`;

        text = `${leadIn} ${match.lm.name} se trouve à environ ${formatDistance(match.dist, 'fr')} ${frAu(match.dir)} d’ici. ${match.lm.descriptionFr}${reactionNote}${relicNote}${realmNote}`;
        if (match.lm.kind === 'ruins' || match.lm.kind === 'biome_poi') {
          mentionedTopics.push({ label: 'dernières rumeurs', topicId: 'latest_rumors' });
        }
        if (sameRealm && isSettlementKind(match.lm.kind)) {
          mentionedTopics.push({ label: kName, topicId: 'kingdom_lore' });
        }
      } else {
        text = `${leadIn} J’ai déjà entendu ce nom au passage, mais c’est bien au-delà de notre secteur de ${regionName}.`;
      }
    } else if (topicId === 'kingdom_capital') {
      if (landmark.tier === 'capital') {
        text = `${leadIn} Haha, mais vous y êtes déjà, voyageur ! Vous foulez les pavés de ${landmark.name}, la grande capitale royale de ${kName}. ${landmark.descriptionFr}`;
        mentionedTopics.push(
          { label: landmark.name, topicId: 'this_place' },
          { label: kName, topicId: 'kingdom_lore' }
        );
      } else if (capital) {
        const capTopicId = `near_${capital.lm.id}`;
        extraTopicsToUnlock.push({
          id: capTopicId,
          label: capital.lm.name,
          category: 'nearby',
          isNew: true,
        });
        addRevealedLandmark(revealedPlaces, capital.lm);
        const capWord = capital.isExactCapital
          ? `la capitale royale de ${kName}`
          : `la plus grande cité de ${kName} dans notre province`;
        const portNote =
          capital.lm.piers.length > 0
            ? ` C’est une cité maritime animée dont on aperçoit les jetées et les grandes murailles de loin.`
            : ` On reconnaît ses hautes murailles et ses bannières royales dès qu’on approche de la crête.`;
        text = `${leadIn} ${capital.lm.name}, ${capWord}, se situe ${frAu(capital.dir)} d’ici, à environ ${formatDistance(capital.dist, 'fr')}.${portNote} Je vous marque sa position sur votre carte — suivez les grandes routes royales pour y parvenir sans détour.`;
        mentionedTopics.push(
          { label: capital.lm.name, topicId: capTopicId },
          { label: kName, topicId: 'kingdom_lore' }
        );
      } else {
        const heartDir = compassDirection(
          landmark.centerX,
          landmark.centerZ,
          homeKingdom.centerX,
          homeKingdom.centerZ,
          'fr'
        );
        const heartDist = Math.hypot(
          homeKingdom.centerX - landmark.centerX,
          homeKingdom.centerZ - landmark.centerZ
        );
        addRevealedKingdom(revealedPlaces, homeKingdom, kName);
        text = `${leadIn} Le cœur royal de ${kName} s’étend loin ${frVers(heartDir)}, à environ ${formatDistance(heartDist, 'fr')}. Suivez les grandes routes pavées et vous finirez par voir ses murailles et ses tours à l’horizon !`;
        mentionedTopics.push({ label: kName, topicId: 'kingdom_lore' });
      }
    } else if (topicId === 'neighbor_kingdom') {
      if (neighborRealm && neighNameLoc && relationInfo) {
        const neighMotto = translateKingdomMotto(neighborRealm.kingdom.motto, 'fr');
        addRevealedKingdom(revealedPlaces, neighborRealm.kingdom, neighNameLoc);
        text = `${leadIn} Le royaume le plus proche est ${neighNameLoc}, dont le cœur s’étend ${frVers(neighborRealm.dir)} à environ ${formatDistance(neighborRealm.dist, 'fr')}. Leur devise est « ${neighMotto} ». Nos relations diplomatiques actuelles relèvent d’une ${relationInfo.labelFr.toLowerCase()} — demandez-moi nos relations diplomatiques si vous voulez connaître le fond de l’histoire !`;
        mentionedTopics.push(
          { label: 'relations diplomatiques', topicId: 'kingdom_relations' },
          { label: kName, topicId: 'kingdom_lore' }
        );
      } else {
        text = `${leadIn} Nos terres s’étendent loin dans toutes les directions — rares sont ceux ici qui ont déjà vu un autre royaume.`;
      }
    } else if (topicId === 'kingdom_relations') {
      if (neighborRealm && neighNameLoc && relationInfo) {
        const personalTake = getRelationPersonalityComment(
          relationInfo.stance,
          npc.personality,
          neighNameLoc,
          'fr'
        );
        addRevealedKingdom(revealedPlaces, neighborRealm.kingdom, neighNameLoc);
        text = `${leadIn} ${relationInfo.summaryFr} ${relationInfo.detailFr} ${personalTake}`;
        mentionedTopics.push(
          { label: kName, topicId: 'kingdom_lore' },
          { label: neighNameLoc, topicId: 'neighbor_kingdom' }
        );
      } else {
        text = `${leadIn} Nos frontières sont si éloignées d’ici que la diplomatie royale nous semble bien lointaine.`;
      }
    } else if (topicId === 'town_gossip') {
      const gossipPool = buildTownGossipPool(
        npc,
        fellows,
        landmark,
        kName,
        neighNameLoc,
        relationInfo?.stance ?? null,
        'fr',
        vSeed
      );
      const prevGossipClicks = session.messages.filter(
        (m) => m.id.endsWith('_town_gossip') && m.tone !== 'dismissed' && m.tone !== 'redirect'
      ).length;
      const baseOffset = Math.floor(
        hash2D(vSeed + 13, landmark.centerZ, worldGen.seed + 331) * gossipPool.length
      );
      const chosen = gossipPool[(baseOffset + prevGossipClicks) % gossipPool.length];
      text = `${leadIn} ${chosen}`;
      if (neighNameLoc) {
        mentionedTopics.push({ label: neighNameLoc, topicId: 'neighbor_kingdom' });
      }
    } else if (topicId === 'latest_rumors') {
      const rumorPool: Array<{
        text: string;
        unlocks?: DialogueTopic[];
        mentions?: Array<{ label: string; topicId: string }>;
        reveals?: DialogueRevealedPlace[];
      }> = [];

      const nearbyWonders = nearby.filter((n) => !isSettlementKind(n.lm.kind)).slice(0, 3);
      for (const w of nearbyWonders) {
        const wTopicId = `near_${w.lm.id}`;
        const spec = w.lm.poiSubtype ? BIOME_POI_BY_ID[w.lm.poiSubtype] : null;
        const cat = inferPoiCategory(w.lm);
        const reaction = cat
          ? ` ${detPick(voice.poiReactions[cat], w.lm.centerX, vSeed, vSeed + 503)}`
          : '';
        const rev: DialogueRevealedPlace[] = [
          { id: w.lm.id, name: w.lm.name, x: w.lm.centerX, z: w.lm.centerZ, kind: 'landmark' },
        ];

        if (spec) {
          rumorPool.push({
            text: `${leadIn} Des voyageurs revenus ${frDu(w.dir)} (à environ ${formatDistance(w.dist, 'fr')}) ne parlent que de ${w.lm.name} — ${spec.subtitleFr.toLowerCase()}. On murmure qu’un œil attentif y remarque ${spec.relicFr.toLowerCase()}.${reaction}`,
            unlocks: [{ id: wTopicId, label: w.lm.name, category: 'nearby', isNew: true }],
            mentions: [{ label: w.lm.name, topicId: wTopicId }],
            reveals: rev,
          });
        } else if (w.lm.kind === 'ruins') {
          rumorPool.push({
            text: `${leadIn} Des promeneurs venus ${frDu(w.dir)} murmurent au sujet de ${w.lm.name}, à environ ${formatDistance(w.dist, 'fr')}. On dit que l’écho y porte loin et que d’étranges lueurs brillent dans la pierre à la nuit tombée.${reaction}`,
            unlocks: [{ id: wTopicId, label: w.lm.name, category: 'nearby', isNew: true }],
            mentions: [{ label: w.lm.name, topicId: wTopicId }],
            reveals: rev,
          });
        } else {
          const classicDesc =
            w.lm.kind === 'lighthouse'
              ? `la lanterne dorée de ${w.lm.name} perce le brouillard au bord des flots`
              : w.lm.kind === 'observatory'
                ? `la coupole de ${w.lm.name} scintille sur la crête face aux constellations`
                : w.lm.kind === 'shrine'
                  ? `un sanctuaire paisible nommé ${w.lm.name} veille entre les lanternes de pierre`
                  : `les grandes pierres levées de ${w.lm.name} luisent doucement au crépuscule`;
          rumorPool.push({
            text: `${leadIn} On raconte que ${frAu(w.dir)}, à environ ${formatDistance(w.dist, 'fr')}, ${classicDesc}.${reaction}`,
            unlocks: [{ id: wTopicId, label: w.lm.name, category: 'nearby', isNew: true }],
            mentions: [{ label: w.lm.name, topicId: wTopicId }],
            reveals: rev,
          });
        }
      }

      const castleNear = nearby.find((n) => n.lm.kind === 'castle');
      if (castleNear) {
        const cTopicId = `near_${castleNear.lm.id}`;
        rumorPool.push({
          text: `${leadIn} Un courrier est passé ce matin : la garnison de ${castleNear.lm.name}, ${frAu(castleNear.dir)}, vient de renouveler les bannières de ${kName} sur les remparts. Rien d’alarmant, mais ça fait jaser sur la place !`,
          unlocks: [{ id: cTopicId, label: castleNear.lm.name, category: 'nearby', isNew: true }],
          mentions: [
            { label: castleNear.lm.name, topicId: cTopicId },
            { label: kName, topicId: 'kingdom_lore' },
          ],
          reveals: [
            {
              id: castleNear.lm.id,
              name: castleNear.lm.name,
              x: castleNear.lm.centerX,
              z: castleNear.lm.centerZ,
              kind: 'landmark',
            },
          ],
        });
      }

      const townNear = nearby.find((n) => n.lm.kind === 'city' || n.lm.kind === 'village');
      if (townNear) {
        const tTopicId = `near_${townNear.lm.id}`;
        const tradeFlavor =
          townNear.lm.economy === 'maritime_fishing' || townNear.lm.economy === 'maritime_trade'
            ? `les barques ont ramené une pêche record sur leurs jetées`
            : townNear.lm.economy === 'breadbasket_grain'
              ? `les récoltes ont rempli chaque grange jusqu’aux poutres`
              : `leur marché n’a pas désempli de l’aube à l’heure dorée`;
        rumorPool.push({
          text: `${leadIn} Des colporteurs arrivés de ${townNear.lm.name}, ${frAu(townNear.dir)}, racontent que ${tradeFlavor}. Un bel endroit à visiter si vous quittez ${landmark.name}.`,
          unlocks: [{ id: tTopicId, label: townNear.lm.name, category: 'nearby', isNew: true }],
          mentions: [{ label: townNear.lm.name, topicId: tTopicId }],
          reveals: [
            {
              id: townNear.lm.id,
              name: townNear.lm.name,
              x: townNear.lm.centerX,
              z: townNear.lm.centerZ,
              kind: 'landmark',
            },
          ],
        });
      }

      if (neighborRealm && neighNameLoc) {
        const kingdomAttitude = detPick(voice.kingdomAttitude, vSeed + 17, 9, vSeed + 607);
        rumorPool.push({
          text: `${leadIn} Les marchands venus de ${neighNameLoc}, ${frAu(neighborRealm.dir)}, disent que leurs cités changent complètement d’allure passé la frontière — autres pierres, autres toits, autres coutumes. ${kingdomAttitude}`,
          mentions: [
            { label: neighNameLoc, topicId: 'neighbor_kingdom' },
            { label: kName, topicId: 'kingdom_lore' },
          ],
          reveals: [
            {
              id: neighborRealm.kingdom.id,
              name: neighNameLoc,
              x: neighborRealm.kingdom.centerX,
              z: neighborRealm.kingdom.centerZ,
              kind: 'kingdom',
            },
          ],
        });
      }

      rumorPool.push({
        text: `${leadIn} Les anciens de ${regionName} disent que le meilleur moment pour admirer nos terres de ${biomeName.toLowerCase()}, c’est depuis une crête à l’heure dorée avec un planeur. ${biomeLore.weatherWarning}`,
        mentions: [{ label: regionName, topicId: 'this_region' }],
      });

      const prevRumorClicks = session.messages.filter(
        (m) => m.id.endsWith('_latest_rumors') && m.tone !== 'dismissed' && m.tone !== 'redirect'
      ).length;
      const baseOffset = Math.floor(
        hash2D(vSeed, landmark.centerX + npc.name.length, worldGen.seed + 77) * rumorPool.length
      );
      const chosen = rumorPool[(baseOffset + prevRumorClicks) % rumorPool.length];
      text = chosen.text;
      if (chosen.unlocks) extraTopicsToUnlock.push(...chosen.unlocks);
      if (chosen.mentions) mentionedTopics.push(...chosen.mentions);
      if (chosen.reveals) revealedPlaces.push(...chosen.reveals);
    } else if (topicId === 'kingdom_lore') {
      const attitude = detPick(voice.kingdomAttitude, vSeed + 5, landmark.centerZ, vSeed + 701);
      const borderNote =
        neighborRealm && neighNameLoc
          ? ` Plus loin ${frVers(neighborRealm.dir)}, nos terres rejoignent les frontières de ${neighNameLoc}.`
          : '';
      const capHint =
        capital && capital.lm.id !== landmark.id
          ? ` Demandez-moi où est la capitale si vous souhaitez vous rendre à ${capital.lm.name}.`
          : '';
      text = `${leadIn} ${kName} est notre royaume — sa devise est « ${kMotto} ». ${attitude} Ici dans ${regionName}, nos cités se reconnaissent de loin à ${biomeLore.archDetail} et aux livrées que portent nos gardes.${borderNote}${capHint}`;
      mentionedTopics.push(
        { label: regionName, topicId: 'this_region' },
        { label: landmark.name, topicId: 'this_place' },
        { label: 'où est la capitale', topicId: 'kingdom_capital' },
        { label: 'lieux voisins', topicId: 'nearby_places' }
      );
      if (neighNameLoc) {
        mentionedTopics.push({ label: neighNameLoc, topicId: 'neighbor_kingdom' });
      }
    }
  } else if (topicId === 'about_me') {
    const memory = detPick(voice.personalMemories, vSeed, landmark.centerX, vSeed + 37);
    const tierFlavor = getSettlementTierFlavor(landmark.tier, 'en', npc.personality);
    text = `${leadIn} I am ${npc.name}, serving as ${npc.roleTitle.toLowerCase()} here in ${landmark.name}. ${memory} ${tierFlavor} ${biomeLore.dailyLifeNote} ${nudge} Ask me about my trade, this region, or nearby places if you like.`;
    mentionedTopics.push(
      { label: landmark.name, topicId: 'this_place' },
      { label: 'my trade', topicId: 'my_trade' },
      { label: 'this region', topicId: 'this_region' },
      { label: 'nearby places', topicId: 'nearby_places' }
    );
  } else if (topicId === 'my_trade') {
    const tradeBody = buildTradeText(npc, landmark, ctx, 'en');
    text = `${leadIn} ${tradeBody}`;
    mentionedTopics.push(
      { label: landmark.name, topicId: 'this_place' },
      { label: regionName, topicId: 'this_region' },
      { label: kName, topicId: 'kingdom_lore' },
      { label: 'nearby places', topicId: 'nearby_places' },
      { label: 'latest rumors', topicId: 'latest_rumors' }
    );
  } else if (topicId === 'this_place') {
    const tierFlavor = getSettlementTierFlavor(landmark.tier, 'en', npc.personality);
    const features = getLandmarkArchitectureFeatures(landmark, 'en');
    const featureNote =
      features.length > 0
        ? ` Around here, folks take special pride in ${features.join(', ')} alongside ${biomeLore.archDetail}.`
        : ` You can spot ${biomeLore.archDetail} everywhere you look.`;
    text = `${leadIn} ${tierFlavor} ${landmark.description}${featureNote} You can also ask about this region, local trade, local gossip, or how ${landmark.name} stands within ${kName}.`;
    mentionedTopics.push(
      { label: 'this region', topicId: 'this_region' },
      { label: 'local trade', topicId: 'local_economy' },
      { label: 'local gossip', topicId: 'town_gossip' },
      { label: kName, topicId: 'kingdom_lore' }
    );
  } else if (topicId === 'this_region') {
    const regSummary = detPick(biomeLore.regionSummary, vSeed + 3, landmark.centerZ, vSeed + 53);
    const nearestPoi = nearby.find((n) => !isSettlementKind(n.lm.kind));
    let poiHint = '';
    if (nearestPoi) {
      const pTopicId = `near_${nearestPoi.lm.id}`;
      extraTopicsToUnlock.push({
        id: pTopicId,
        label: nearestPoi.lm.name,
        category: 'nearby',
        isNew: true,
      });
      mentionedTopics.push({ label: nearestPoi.lm.name, topicId: pTopicId });
      addRevealedLandmark(revealedPlaces, nearestPoi.lm);
      poiHint = ` If you're exploring the area, don't miss ${nearestPoi.lm.name} off to the ${nearestPoi.dir} (${formatDistance(nearestPoi.dist, 'en')}).`;
    }
    text = `${leadIn} You're standing in ${regionName}, a stretch of ${biomeName.toLowerCase()}. ${regSummary} ${biomeLore.dailyLifeNote} ${biomeLore.weatherWarning}${poiHint}`;
    mentionedTopics.push(
      { label: kName, topicId: 'kingdom_lore' },
      { label: 'nearby places', topicId: 'nearby_places' }
    );
  } else if (topicId === 'local_economy') {
    const econDetails: Record<LandmarkDescriptor['economy'], string> = {
      maritime_fishing: `${landmark.name} lives by the tide—${landmark.economyLabel.toLowerCase()}. Our stalls sell fresh-caught fish and salted barrels bound for towns across ${regionName}.`,
      maritime_trade: `Our prosperity flows across the bay through ${landmark.economyLabel.toLowerCase()}. Ships unload timber, salted fish, and cloth along the piers before caravans cross ${regionName}.`,
      breadbasket_grain: `The rich earth of ${regionName} is our greatest fortune—${landmark.economyLabel.toLowerCase()}. Harvests from surrounding plots feed our ovens and travel by wagon across ${homeKingdom.shortName}.`,
      timber_craft: `With tall woods right at our doorstep, ${landmark.name} thrives on ${landmark.economyLabel.toLowerCase()}. Carpenters here supply beams, carts, and shingles for all of ${regionName}.`,
      highland_forge: `The stony ridges of ${regionName} yield sturdy ore for ${landmark.economyLabel.toLowerCase()}. Our smithies hammer out tools, nails, and fittings traded down into the valleys.`,
      royal_trade: `Standing at the heart of ${kName}'s road network, ${landmark.name} prospers on ${landmark.economyLabel.toLowerCase()}—guild artisans, bakers, smiths, and caravans from across ${regionName} meet in our square.`,
      frontier_defense: `${landmark.name} isn't a merchant town—its purpose is ${landmark.economyLabel.toLowerCase()}. Supply wagons haul grain and iron from villages across ${regionName} to keep the garrison ready.`,
      ancient_relic: `There is no trade here now—only old stones left behind by a forgotten age.`,
      coastal_beacon: `The lighthouse keeps watch over the headland night and day, guiding skiffs safely past the shoals.`,
      star_observatory: `Stargazers chart constellations and shifting seasons up here under the clearest skies.`,
      sacred_grove: `No coin changes hands in this quiet sanctuary—only footsteps, wind chimes, and lantern light.`,
      megalith_mystery: `No living chronicler remembers who raised these standing stones, yet travelers still gather here at dusk.`,
      biome_wonder: `It is one of ${regionName}'s most distinctive landmarks, beloved by passing scouts and wanderers.`,
    };
    text = `${leadIn} ${econDetails[landmark.economy]} ${biomeLore.dailyLifeNote} Ask me about nearby places if you're looking for your next stop.`;
    mentionedTopics.push(
      { label: regionName, topicId: 'this_region' },
      { label: kName, topicId: 'kingdom_lore' },
      { label: 'nearby places', topicId: 'nearby_places' }
    );
  } else if (topicId === 'nearby_places') {
    if (nearby.length === 0) {
      text = `${leadIn} We sit far out on the edge of ${regionName}—you'll have a long hike before another landmark rises on the horizon.`;
    } else {
      const listParts = nearby.map((n) => {
        const tId = `near_${n.lm.id}`;
        extraTopicsToUnlock.push({
          id: tId,
          label: n.lm.name,
          category: 'nearby',
          isNew: true,
        });
        mentionedTopics.push({ label: n.lm.name, topicId: tId });
        addRevealedLandmark(revealedPlaces, n.lm);
        const shortType = n.lm.subtitle.split('·')[0].trim().toLowerCase();
        return `${n.lm.name} (${shortType}) about ${formatDistance(n.dist, 'en')} to the ${n.dir}`;
      });
      text = `${leadIn} Around ${landmark.name}, travelers most often head for ${listParts.join('; ')}. I've marked them on your map—click any place and I'll tell you what I think of it!`;
    }
  } else if (topicId.startsWith('near_')) {
    const targetId = topicId.slice(5);
    const match =
      nearby.find((n) => n.lm.id === targetId) ??
      (capital && capital.lm.id === targetId ? capital : null);
    if (match) {
      topicLabel = match.lm.name;
      addRevealedLandmark(revealedPlaces, match.lm);
      const sameRealm = match.lm.kingdomId === landmark.kingdomId;
      const poiCat = inferPoiCategory(match.lm);
      const poiSpec = match.lm.poiSubtype ? BIOME_POI_BY_ID[match.lm.poiSubtype] : null;

      let reactionNote = '';
      if (poiCat) {
        const reaction = detPick(
          voice.poiReactions[poiCat],
          match.lm.centerX,
          vSeed,
          vSeed + 313
        );
        reactionNote = ` ${reaction}`;
      }

      let relicNote = '';
      if (
        poiSpec &&
        (npc.personality === 'scholarly' ||
          npc.personality === 'mystical' ||
          npc.personality === 'curious' ||
          npc.personality === 'gossipy' ||
          npc.role === 'explorer' ||
          hash2D(vSeed, match.lm.centerZ, 419) > 0.55)
      ) {
        relicNote = ` Explorers often speak of finding ${poiSpec.relicEn.toLowerCase()} there.`;
      }

      const realmNote =
        match.lm.kind === 'ruins' || match.lm.kind === 'biome_poi'
          ? ` Travelers love trading the latest rumors about that spot.`
          : sameRealm
            ? ` Like us, ${match.lm.name} flies the colors of ${kName}.`
            : ` Watch the border markers on your way—${match.lm.name} lies within ${match.lm.kingdomName}.`;

      text = `${leadIn} ${match.lm.name} lies roughly ${formatDistance(match.dist, 'en')} to the ${match.dir}. ${match.lm.description}${reactionNote}${relicNote}${realmNote}`;
      if (match.lm.kind === 'ruins' || match.lm.kind === 'biome_poi') {
        mentionedTopics.push({ label: 'latest rumors', topicId: 'latest_rumors' });
      }
      if (sameRealm && isSettlementKind(match.lm.kind)) {
        mentionedTopics.push({ label: kName, topicId: 'kingdom_lore' });
      }
    } else {
      text = `${leadIn} I've heard the name in passing, though it's well beyond our corner of ${regionName}.`;
    }
  } else if (topicId === 'kingdom_capital') {
    if (landmark.tier === 'capital') {
      text = `${leadIn} Haha, you're already standing in it, traveler! You're walking the avenues of ${landmark.name}, the royal capital of ${kName}. ${landmark.description}`;
      mentionedTopics.push(
        { label: landmark.name, topicId: 'this_place' },
        { label: kName, topicId: 'kingdom_lore' }
      );
    } else if (capital) {
      const capTopicId = `near_${capital.lm.id}`;
      extraTopicsToUnlock.push({
        id: capTopicId,
        label: capital.lm.name,
        category: 'nearby',
        isNew: true,
      });
      addRevealedLandmark(revealedPlaces, capital.lm);
      const capWord = capital.isExactCapital
        ? `the royal capital of ${kName}`
        : `the grandest city of ${kName} in our province`;
      const portNote =
        capital.lm.piers.length > 0
          ? ` It's a bustling harbor city whose piers and tall walls can be spotted from miles away.`
          : ` You'll spot its high battlements and royal banners rising above the horizon as you draw near.`;
      text = `${leadIn} ${capital.lm.name}, ${capWord}, lies roughly ${formatDistance(capital.dist, 'en')} to the ${capital.dir}.${portNote} I've marked its location on your map—follow the royal highways to reach it cleanly.`;
      mentionedTopics.push(
        { label: capital.lm.name, topicId: capTopicId },
        { label: kName, topicId: 'kingdom_lore' }
      );
    } else {
      const heartDir = compassDirection(
        landmark.centerX,
        landmark.centerZ,
        homeKingdom.centerX,
        homeKingdom.centerZ,
        'en'
      );
      const heartDist = Math.hypot(
        homeKingdom.centerX - landmark.centerX,
        homeKingdom.centerZ - landmark.centerZ
      );
      addRevealedKingdom(revealedPlaces, homeKingdom, kName);
      text = `${leadIn} The royal heartland of ${kName} stretches far to the ${heartDir}, roughly ${formatDistance(heartDist, 'en')} away. Follow the paved royal roads and its tall walls will greet you over the hills!`;
      mentionedTopics.push({ label: kName, topicId: 'kingdom_lore' });
    }
  } else if (topicId === 'neighbor_kingdom') {
    if (neighborRealm && neighNameLoc && relationInfo) {
      addRevealedKingdom(revealedPlaces, neighborRealm.kingdom, neighNameLoc);
      text = `${leadIn} Our nearest neighbor is ${neighNameLoc}, whose heartland lies roughly ${formatDistance(neighborRealm.dist, 'en')} to the ${neighborRealm.dir}. Their motto is “${neighborRealm.kingdom.motto}.” Our current realm relations are best described as ${relationInfo.labelEn.toLowerCase()}—ask me about realm relations if you'd like the whole story!`;
      mentionedTopics.push(
        { label: 'realm relations', topicId: 'kingdom_relations' },
        { label: kName, topicId: 'kingdom_lore' }
      );
    } else {
      text = `${leadIn} Our lands stretch far in every direction—few folks out here have ever crossed into another kingdom.`;
    }
  } else if (topicId === 'kingdom_relations') {
    if (neighborRealm && neighNameLoc && relationInfo) {
      const personalTake = getRelationPersonalityComment(
        relationInfo.stance,
        npc.personality,
        neighNameLoc,
        'en'
      );
      addRevealedKingdom(revealedPlaces, neighborRealm.kingdom, neighNameLoc);
      text = `${leadIn} ${relationInfo.summaryEn} ${relationInfo.detailEn} ${personalTake}`;
      mentionedTopics.push(
        { label: kName, topicId: 'kingdom_lore' },
        { label: neighNameLoc, topicId: 'neighbor_kingdom' }
      );
    } else {
      text = `${leadIn} Our borders lie so far away that royal diplomacy barely reaches this quiet corner.`;
    }
  } else if (topicId === 'town_gossip') {
    const gossipPool = buildTownGossipPool(
      npc,
      fellows,
      landmark,
      kName,
      neighNameLoc,
      relationInfo?.stance ?? null,
      'en',
      vSeed
    );
    const prevGossipClicks = session.messages.filter(
      (m) => m.id.endsWith('_town_gossip') && m.tone !== 'dismissed' && m.tone !== 'redirect'
    ).length;
    const baseOffset = Math.floor(
      hash2D(vSeed + 13, landmark.centerZ, worldGen.seed + 331) * gossipPool.length
    );
    const chosen = gossipPool[(baseOffset + prevGossipClicks) % gossipPool.length];
    text = `${leadIn} ${chosen}`;
    if (neighNameLoc) {
      mentionedTopics.push({ label: neighNameLoc, topicId: 'neighbor_kingdom' });
    }
  } else if (topicId === 'latest_rumors') {
    const rumorPool: Array<{
      text: string;
      unlocks?: DialogueTopic[];
      mentions?: Array<{ label: string; topicId: string }>;
      reveals?: DialogueRevealedPlace[];
    }> = [];

    const nearbyWonders = nearby.filter((n) => !isSettlementKind(n.lm.kind)).slice(0, 3);
    for (const w of nearbyWonders) {
      const wTopicId = `near_${w.lm.id}`;
      const spec = w.lm.poiSubtype ? BIOME_POI_BY_ID[w.lm.poiSubtype] : null;
      const cat = inferPoiCategory(w.lm);
      const reaction = cat
        ? ` ${detPick(voice.poiReactions[cat], w.lm.centerX, vSeed, vSeed + 503)}`
        : '';
      const rev: DialogueRevealedPlace[] = [
        { id: w.lm.id, name: w.lm.name, x: w.lm.centerX, z: w.lm.centerZ, kind: 'landmark' },
      ];

      if (spec) {
        rumorPool.push({
          text: `${leadIn} Travelers returning from the ${w.dir} (roughly ${formatDistance(w.dist, 'en')} out) can't stop talking about ${w.lm.name}—${spec.subtitleEn.toLowerCase()}. Word is a sharp eye can spot ${spec.relicEn.toLowerCase()} there.${reaction}`,
          unlocks: [{ id: wTopicId, label: w.lm.name, category: 'nearby', isNew: true }],
          mentions: [{ label: w.lm.name, topicId: wTopicId }],
          reveals: rev,
        });
      } else if (w.lm.kind === 'ruins') {
        rumorPool.push({
          text: `${leadIn} Wanderers coming in from the ${w.dir} whisper about ${w.lm.name}, about ${formatDistance(w.dist, 'en')} out. They say footsteps echo strangely there and pale crystals glint in the stone after dusk.${reaction}`,
          unlocks: [{ id: wTopicId, label: w.lm.name, category: 'nearby', isNew: true }],
          mentions: [{ label: w.lm.name, topicId: wTopicId }],
          reveals: rev,
        });
      } else {
        const classicDesc =
          w.lm.kind === 'lighthouse'
            ? `the golden lantern of ${w.lm.name} shines clear through sea mist along the shore`
            : w.lm.kind === 'observatory'
              ? `the dome of ${w.lm.name} glints on the ridge beneath the stars`
              : w.lm.kind === 'shrine'
                ? `a quiet sanctuary called ${w.lm.name} glows softly with stone lanterns`
                : `the standing stones of ${w.lm.name} shimmer faintly at twilight`;
        rumorPool.push({
          text: `${leadIn} Folks say that ${formatDistance(w.dist, 'en')} to the ${w.dir}, ${classicDesc}.${reaction}`,
          unlocks: [{ id: wTopicId, label: w.lm.name, category: 'nearby', isNew: true }],
          mentions: [{ label: w.lm.name, topicId: wTopicId }],
          reveals: rev,
        });
      }
    }

    const castleNear = nearby.find((n) => n.lm.kind === 'castle');
    if (castleNear) {
      const cTopicId = `near_${castleNear.lm.id}`;
      rumorPool.push({
        text: `${leadIn} A courier rode through at dawn saying the watch at ${castleNear.lm.name}, to the ${castleNear.dir}, just raised fresh banners of ${kName} on the battlements. Nothing alarming—just enough to get the square talking!`,
        unlocks: [{ id: cTopicId, label: castleNear.lm.name, category: 'nearby', isNew: true }],
        mentions: [
          { label: castleNear.lm.name, topicId: cTopicId },
          { label: kName, topicId: 'kingdom_lore' },
        ],
        reveals: [
          {
            id: castleNear.lm.id,
            name: castleNear.lm.name,
            x: castleNear.lm.centerX,
            z: castleNear.lm.centerZ,
            kind: 'landmark',
          },
        ],
      });
    }

    const townNear = nearby.find((n) => n.lm.kind === 'city' || n.lm.kind === 'village');
    if (townNear) {
      const tTopicId = `near_${townNear.lm.id}`;
      const tradeFlavor =
        townNear.lm.economy === 'maritime_fishing' || townNear.lm.economy === 'maritime_trade'
          ? `their boats hauled in a record catch onto the piers`
          : townNear.lm.economy === 'breadbasket_grain'
            ? `this season's harvest packed every barn to the rafters`
            : `their market square stayed bustling from sunrise to golden hour`;
      rumorPool.push({
        text: `${leadIn} Peddlers arriving from ${townNear.lm.name}, to the ${townNear.dir}, say ${tradeFlavor}. Worth a visit once you leave ${landmark.name}.`,
        unlocks: [{ id: tTopicId, label: townNear.lm.name, category: 'nearby', isNew: true }],
        mentions: [{ label: townNear.lm.name, topicId: tTopicId }],
        reveals: [
          {
            id: townNear.lm.id,
            name: townNear.lm.name,
            x: townNear.lm.centerX,
            z: townNear.lm.centerZ,
            kind: 'landmark',
          },
        ],
      });
    }

    if (neighborRealm && neighNameLoc) {
      const kingdomAttitude = detPick(voice.kingdomAttitude, vSeed + 17, 9, vSeed + 607);
      rumorPool.push({
        text: `${leadIn} Merchants riding in from ${neighNameLoc}, off to the ${neighborRealm.dir}, say their towns look completely different past the border—different stonework, roofs, and livery. ${kingdomAttitude}`,
        mentions: [
          { label: neighNameLoc, topicId: 'neighbor_kingdom' },
          { label: kName, topicId: 'kingdom_lore' },
        ],
        reveals: [
          {
            id: neighborRealm.kingdom.id,
            name: neighNameLoc,
            x: neighborRealm.kingdom.centerX,
            z: neighborRealm.kingdom.centerZ,
            kind: 'kingdom',
          },
        ],
      });
    }

    rumorPool.push({
      text: `${leadIn} Old hands in ${regionName} swear the finest way to see our ${biomeName.toLowerCase()} is launching a glider off a high ridge at golden hour. ${biomeLore.weatherWarning}`,
      mentions: [{ label: regionName, topicId: 'this_region' }],
    });

    const prevRumorClicks = session.messages.filter(
      (m) => m.id.endsWith('_latest_rumors') && m.tone !== 'dismissed' && m.tone !== 'redirect'
    ).length;
    const baseOffset = Math.floor(
      hash2D(vSeed, landmark.centerX + npc.name.length, worldGen.seed + 77) * rumorPool.length
    );
    const chosen = rumorPool[(baseOffset + prevRumorClicks) % rumorPool.length];
    text = chosen.text;
    if (chosen.unlocks) extraTopicsToUnlock.push(...chosen.unlocks);
    if (chosen.mentions) mentionedTopics.push(...chosen.mentions);
    if (chosen.reveals) revealedPlaces.push(...chosen.reveals);
  } else if (topicId === 'kingdom_lore') {
    const attitude = detPick(voice.kingdomAttitude, vSeed + 5, landmark.centerZ, vSeed + 701);
    const borderNote =
      neighborRealm && neighNameLoc
        ? ` Further to the ${neighborRealm.dir}, our lands meet the border of ${neighNameLoc}.`
        : '';
    const capHint =
      capital && capital.lm.id !== landmark.id
        ? ` Ask me where the capital lies if you want bearings to ${capital.lm.name}.`
        : '';
    text = `${leadIn} ${kName} is our realm—our motto is “${kMotto}.” ${attitude} Here in ${regionName}, you can spot our settlements from afar by ${biomeLore.archDetail} and the livery worn by our watch.${borderNote}${capHint}`;
    mentionedTopics.push(
      { label: regionName, topicId: 'this_region' },
      { label: landmark.name, topicId: 'this_place' },
      { label: 'where the capital lies', topicId: 'kingdom_capital' },
      { label: 'nearby places', topicId: 'nearby_places' }
    );
    if (neighNameLoc) {
      mentionedTopics.push({ label: neighNameLoc, topicId: 'neighbor_kingdom' });
    }
  }

  // Merge newly discovered topics without duplicates
  const existingIds = new Set(session.topics.map((t) => t.id));
  const mergedTopics = session.topics.map((t) =>
    t.id === topicId ? { ...t, isNew: false } : t
  );
  for (const nt of extraTopicsToUnlock) {
    if (!existingIds.has(nt.id)) {
      existingIds.add(nt.id);
      mergedTopics.push(nt);
    }
  }

  const visited = session.visitedTopicIds.includes(topicId)
    ? session.visitedTopicIds
    : [...session.visitedTopicIds, topicId];

  const msg: DialogueMessage = {
    id: `msg_${session.messages.length}_${topicId}`,
    topicLabel,
    text,
    mentionedTopics: mentionedTopics.filter((m) =>
      text.toLowerCase().includes(m.label.toLowerCase())
    ),
    tone: 'normal',
    revealedPlaces: revealedPlaces.length > 0 ? revealedPlaces : undefined,
  };

  return {
    ...session,
    messages: [...session.messages, msg],
    topics: mergedTopics,
    activeTopicId: topicId,
    visitedTopicIds: visited,
  };
}
