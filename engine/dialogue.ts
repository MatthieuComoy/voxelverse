import {
  ECONOMY_LABELS_I18N,
  formatNpcDisplayName,
  getLocalizedRoleTitle,
  Language,
  translateKingdomCrest,
  translateKingdomMotto,
  translateKingdomName,
} from '../i18n';
import {
  DialogueMessage,
  DialogueSession,
  DialogueTopic,
  KingdomDescriptor,
  LandmarkDescriptor,
  NpcIdentity,
  NpcPersonality,
  NpcRole,
} from '../types';
import { toKingdomCrestData } from './kingdoms';
import { hash2D } from './noise';
import { WorldGenerator } from './worldGen';

const GIVEN_NAMES = [
  'Alaric',
  'Margaux',
  'Bastien',
  'Celine',
  'Gauthier',
  'Elodie',
  'Thibault',
  'Isolde',
  'Hector',
  'Maelys',
  'Laurent',
  'Sabine',
  'Ronan',
  'Aveline',
  'Corin',
  'Odette',
  'Benoit',
  'Nadia',
  'Cedric',
  'Sylvie',
  'Perrin',
  'Mireille',
  'Lucian',
  'Colette',
  'Gerard',
  'Tessa',
  'Dorian',
  'Claire',
  'Armand',
  'Estelle',
  'Mathieu',
  'Noemie',
];

const SURNAMES = [
  'Vasseur',
  'Mercier',
  'Delacroix',
  'Bouchard',
  'Lefevre',
  'Moreau',
  'Beaumont',
  'Marceau',
  'Riviere',
  'Garnier',
  'Lemaire',
  'Dumont',
  'Caron',
  'Rousseau',
  'Chevalier',
  'Faure',
  'Arnaud',
  'Besson',
  'Meunier',
  'Chatelain',
  'Valois',
  'Lacroix',
  'Girard',
  'Perrin',
];

const PERSONALITIES: NpcPersonality[] = [
  'warm',
  'proud',
  'weary',
  'curious',
  'scholarly',
  'jovial',
];

const COMPASS_NAMES: Record<Language, string[]> = {
  en: ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'],
  fr: ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'],
};

function detPick<T>(arr: readonly T[], a: number, b: number, seed: number): T {
  const h = hash2D(a, b, seed);
  return arr[Math.min(arr.length - 1, Math.floor(h * arr.length))];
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

function formatPaces(dist: number, lang: Language): string {
  const rounded = Math.max(20, Math.round(dist / 10) * 10);
  return lang === 'fr' ? `${rounded} mètres` : `${rounded} meters`;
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
  kingdom: KingdomDescriptor
): NpcIdentity {
  const s = worldSeed + landmark.seedOffset + idx * 131;
  const first = detPick(GIVEN_NAMES, landmark.centerX + idx * 7, landmark.centerZ - idx * 5, s + 11);
  const last = detPick(SURNAMES, landmark.centerX - idx * 11, landmark.centerZ + idx * 13, s + 29);

  // Bias personality naturally toward craft while preserving individual variety
  let personality = detPick(PERSONALITIES, idx * 19, landmark.seedOffset, s + 47);
  if (role === 'priest' && hash2D(idx, landmark.seedOffset, s + 5) > 0.45) {
    personality = 'scholarly';
  } else if (role === 'innkeeper' && hash2D(idx, landmark.seedOffset, s + 7) > 0.4) {
    personality = 'jovial';
  } else if (role === 'mayor' && hash2D(idx, landmark.seedOffset, s + 9) > 0.45) {
    personality = 'proud';
  }

  const name = role === 'priest' ? `Father ${first} ${last}` : `${first} ${last}`;
  return {
    id: `${landmark.id}_npc_${idx}`,
    name,
    role,
    roleTitle: getNpcRoleTitle(role, landmark, 'en'),
    personality,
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
  kingdom: KingdomDescriptor
): NpcIdentity {
  let keyHash = 0;
  for (let i = 0; i < roadKey.length; i++) {
    keyHash = (keyHash * 31 + roadKey.charCodeAt(i)) | 0;
  }
  const s = worldSeed + Math.abs(keyHash % 9973);
  const first = detPick(GIVEN_NAMES, originLandmark.centerX + 23, originLandmark.centerZ - 17, s + 13);
  const last = detPick(SURNAMES, originLandmark.centerX - 19, originLandmark.centerZ + 31, s + 41);
  const personality: NpcPersonality =
    partyKind === 'merchant'
      ? detPick(['jovial', 'warm', 'proud', 'weary'] as const, keyHash, 7, s + 59)
      : detPick(['curious', 'scholarly', 'warm', 'proud'] as const, keyHash, 11, s + 73);

  return {
    id: `road_${roadKey}`,
    name: `${first} ${last}`,
    role: partyKind,
    roleTitle: getNpcRoleTitle(partyKind, originLandmark, 'en'),
    personality,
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
  if (lang === 'en') return npc;
  return {
    ...npc,
    name: formatNpcDisplayName(npc.name, npc.role, lang),
    roleTitle: getNpcRoleTitle(npc.role, landmark, lang),
    kingdom: translateKingdomCrest(npc.kingdom, lang) ?? npc.kingdom,
  };
}

function getNearbyOtherLandmarks(
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  lang: Language
): Array<{ lm: LandmarkDescriptor; dist: number; dir: string }> {
  const candidates = worldGen.landmarks.getNearbyLandmarks(landmark.centerX, landmark.centerZ, 1);
  return candidates
    .filter((other) => other.id !== landmark.id)
    .map((other) => ({
      lm: other,
      dist: Math.hypot(other.centerX - landmark.centerX, other.centerZ - landmark.centerZ),
      dir: compassDirection(landmark.centerX, landmark.centerZ, other.centerX, other.centerZ, lang),
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 4);
}

function getNeighborKingdom(
  landmark: LandmarkDescriptor,
  homeKingdom: KingdomDescriptor,
  worldGen: WorldGenerator,
  lang: Language
): { kingdom: KingdomDescriptor; dir: string } | null {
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
    dir: compassDirection(
      landmark.centerX,
      landmark.centerZ,
      nearest.centerX,
      nearest.centerZ,
      lang
    ),
  };
}

function buildGreeting(
  npc: NpcIdentity,
  landmark: LandmarkDescriptor,
  seed: number,
  lang: Language
): DialogueMessage {
  const p = npc.personality;

  if (lang === 'fr') {
    const openByPersonality: Record<NpcPersonality, string[]> = {
      warm: [
        `Bien le bonjour, voyageur ! Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} ici à ${landmark.name}.`,
        `Bonjour à vous, l’ami. On m’appelle ${npc.name} — vous êtes toujours le bienvenu à ${landmark.name}.`,
      ],
      proud: [
        `Salutations, marcheur. Vous parlez à ${npc.name}, ${npc.roleTitle.toLowerCase()} de ${landmark.name}, sous la bannière de ${npc.kingdom.name}.`,
        `Soyez le bienvenu ! Je suis ${npc.name}, fier de servir ${landmark.name} et ${npc.kingdom.name}.`,
      ],
      weary: [
        `Ah, un visage venu des chemins. Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} à ${landmark.name}. La journée est longue, mais j’ai un moment pour discuter.`,
        `Doucement, voyageur — je reprends juste mon souffle. Je m’appelle ${npc.name}. Qu’est-ce qui vous amène à ${landmark.name} ?`,
      ],
      curious: [
        `Oh, un voyageur couvert de poussière de routes lointaines ! Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} ici à ${landmark.name}. Venez-vous de loin ?`,
        `Bonjour ! Vous n’avez pas l’air d’être d’ici, à ${landmark.name}. Je suis ${npc.name} — toujours ravi d’échanger des nouvelles et les dernières rumeurs.`,
      ],
      scholarly: [
        `Paix sur votre route. Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} de ${landmark.name}. Interrogez-moi sur notre histoire ou les lieux voisins.`,
        `Bienvenue, promeneur. Je suis ${npc.name}. Peu de gens traversent ${landmark.name} sans s’enquérir de ${npc.kingdom.name}.`,
      ],
      jovial: [
        `Ha ! Bienvenue, bienvenue à ${landmark.name} ! Moi c’est ${npc.name}, votre dévoué ${npc.roleTitle.toLowerCase()}.`,
        `Magnifique journée pour marcher, n’est-ce pas ? Je suis ${npc.name}, de ${landmark.name} ! Restez un instant écouter les dernières rumeurs.`,
      ],
    };

    const line = npc.travelRoute
      ? npc.travelRoute.partyKind === 'merchant'
        ? `Bien le bonjour sur la route ! Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} de ${npc.kingdom.name}. Notre caravane quitte ${npc.travelRoute.fromName} en direction de ${npc.travelRoute.toName}.`
        : `Salutations, compagnon de route ! Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()}. Mon groupe arpente le chemin entre ${npc.travelRoute.fromName} et ${npc.travelRoute.toName} pour cartographier ${npc.kingdom.name}.`
      : detPick(openByPersonality[p], landmark.centerX, landmark.centerZ, seed + 3);

    const scheduleNoteFr =
      !npc.travelRoute && npc.currentActivity === 'socializing'
        ? ` Quelle belle soirée pour souffler un peu sur la place après la journée de travail.`
        : !npc.travelRoute && (npc.currentActivity === 'commuting' || npc.currentActivity === 'sleeping')
          ? ` La journée touche à sa fin — je rentre tranquillement chez moi pour la nuit.`
          : '';

    const roleTag =
      npc.role === 'merchant'
        ? ` Notre âne de bât transporte des marchandises fraîches — demandez-moi des nouvelles des lieux voisins ou des dernières rumeurs de la route.`
        : npc.role === 'explorer'
          ? ` On croise toutes sortes de merveilles par-delà les collines — interrogez-moi sur les lieux voisins ou les dernières rumeurs.`
          : npc.role === 'innkeeper'
            ? ` Si vous avez les pieds las, les lits de notre auberge sont frais et l’âtre reste allumé jusqu’à l’aube.`
            : npc.role === 'priest'
              ? ` Le clocher veille sur chaque chemin qui mène à la vallée.`
              : npc.role === 'guard'
                ? ` Suivez les chemins si le cœur vous en dit, même si les collines sont très paisibles aujourd’hui.`
                : npc.role === 'fishmonger'
                  ? ` La pêche vient tout juste d’arriver avec la marée — le meilleur poisson de ${npc.kingdom.shortName}.`
                  : npc.role === 'baker'
                    ? ` Vous sentez cette croûte dorée ? Je viens de sortir une fournée du four en briques.`
                    : ` Demandez-moi des nouvelles de ${landmark.name}, des lieux voisins ou des dernières rumeurs.`;

    const text = `${line}${scheduleNoteFr}${roleTag}`;
    const mentioned: Array<{ label: string; topicId: string }> = [
      { label: landmark.name, topicId: 'this_place' },
      { label: npc.kingdom.name, topicId: 'kingdom_lore' },
      { label: 'lieux voisins', topicId: 'nearby_places' },
      { label: 'dernières rumeurs', topicId: 'latest_rumors' },
    ].filter((m) => text.toLowerCase().includes(m.label.toLowerCase()));

    return {
      id: 'msg_greeting',
      topicLabel: null,
      text,
      mentionedTopics: mentioned,
    };
  }

  const openByPersonality: Record<NpcPersonality, string[]> = {
    warm: [
      `Well met, traveler! I am ${npc.name}, ${npc.roleTitle.toLowerCase()} here in ${landmark.name}.`,
      `Good day to you, friend. ${npc.name} is the name—you are always welcome in ${landmark.name}.`,
    ],
    proud: [
      `Greetings, wayfarer. You speak with ${npc.name}, ${npc.roleTitle} of ${landmark.name} under the banner of ${npc.kingdom.name}.`,
      `Stand tall, traveler! I am ${npc.name}, serving ${landmark.name} with pride in ${npc.kingdom.name}.`,
    ],
    weary: [
      `Ah, another face from the road. I'm ${npc.name}, ${npc.roleTitle.toLowerCase()} in ${landmark.name}. Been a long day, but I have a moment to talk.`,
      `Easy, stranger—just catching my breath. ${npc.name}'s my name. What brings you out to ${landmark.name}?`,
    ],
    curious: [
      `Ooh, a traveler with dust from distant roads! I'm ${npc.name}, ${npc.roleTitle.toLowerCase()} here in ${landmark.name}. Have you come far?`,
      `Hello there! You don't look like you're from ${landmark.name}. I am ${npc.name}—always eager to swap news and latest rumors.`,
    ],
    scholarly: [
      `Peace upon your journey. I am ${npc.name}, ${npc.roleTitle.toLowerCase()} of ${landmark.name}. Ask what you will of our history or nearby places.`,
      `Well met, wanderer. I am ${npc.name}. Few pass through ${landmark.name} without pausing to learn of ${npc.kingdom.name}.`,
    ],
    jovial: [
      `Ha! Welcome, welcome to ${landmark.name}! Name's ${npc.name}, your friendly ${npc.roleTitle.toLowerCase()}.`,
      `Splendid day for a walk, eh? I'm ${npc.name} of ${landmark.name}! Pull up a moment and ask me for the latest rumors.`,
    ],
  };

  const line = npc.travelRoute
    ? npc.travelRoute.partyKind === 'merchant'
      ? `Well met upon the highway! I am ${npc.name}, ${npc.roleTitle.toLowerCase()} out of ${npc.kingdom.name}. Our caravan is hauling goods from ${npc.travelRoute.fromName} toward ${npc.travelRoute.toName}.`
      : `Hail, fellow wanderer! I'm ${npc.name}, ${npc.roleTitle.toLowerCase()}. My party is charting the roads between ${npc.travelRoute.fromName} and ${npc.travelRoute.toName} across ${npc.kingdom.name}.`
    : detPick(openByPersonality[p], landmark.centerX, landmark.centerZ, seed + 3);

  const scheduleNoteEn =
    !npc.travelRoute && npc.currentActivity === 'socializing'
      ? ` Lovely evening to unwind in the square now that the day's chores are done.`
      : !npc.travelRoute && (npc.currentActivity === 'commuting' || npc.currentActivity === 'sleeping')
        ? ` Dusk is settling in—I'm just heading back to my cottage for the night.`
        : '';

  const roleTag =
    npc.role === 'merchant'
      ? ` Our pack donkey's panniers are full—ask me about nearby places or the latest rumors from down the road.`
      : npc.role === 'explorer'
        ? ` You spot all sorts of hidden ridges and harbors along these routes—ask me about nearby places or the latest rumors.`
        : npc.role === 'innkeeper'
          ? ` If your feet are sore, our inn beds are fresh and the hearth stays lit till dawn.`
          : npc.role === 'priest'
            ? ` The bell tower watches over every road into the valley.`
            : npc.role === 'guard'
              ? ` Keep to the roads if you like, though the hills are peaceful enough today.`
              : npc.role === 'fishmonger'
                ? ` Catch came in fresh with the tide—best fish in ${npc.kingdom.shortName}.`
                : npc.role === 'baker'
                  ? ` Smell that crust? Just pulled a batch from the brick oven.`
                  : ` Ask me about ${landmark.name}, nearby places, or the latest rumors.`;

  const text = `${line}${scheduleNoteEn}${roleTag}`;
  const mentioned: Array<{ label: string; topicId: string }> = [
    { label: landmark.name, topicId: 'this_place' },
    { label: npc.kingdom.name, topicId: 'kingdom_lore' },
    { label: 'nearby places', topicId: 'nearby_places' },
    { label: 'latest rumors', topicId: 'latest_rumors' },
  ].filter((m) => text.toLowerCase().includes(m.label.toLowerCase()));

  return {
    id: 'msg_greeting',
    topicLabel: null,
    text,
    mentionedTopics: mentioned,
  };
}

export function createDialogueSession(
  rawNpc: NpcIdentity,
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  lang: Language = 'en'
): DialogueSession {
  const npc = localizeNpcIdentity(rawNpc, landmark, lang);
  const greeting = buildGreeting(npc, landmark, worldGen.seed + landmark.seedOffset, lang);

  const topics: DialogueTopic[] =
    lang === 'fr'
      ? [
          { id: 'about_me', label: 'Parcours', category: 'identity' },
          { id: 'my_trade', label: `Mon métier (${npc.roleTitle})`, category: 'identity' },
          { id: 'this_place', label: landmark.name, category: 'place' },
          { id: 'local_economy', label: 'Commerce local', category: 'place' },
          { id: 'nearby_places', label: 'Lieux voisins', category: 'nearby' },
          { id: 'latest_rumors', label: 'Dernières rumeurs', category: 'rumors' },
          { id: 'kingdom_lore', label: npc.kingdom.name, category: 'kingdom' },
        ]
      : [
          { id: 'about_me', label: 'Background', category: 'identity' },
          { id: 'my_trade', label: `My Trade (${npc.roleTitle})`, category: 'identity' },
          { id: 'this_place', label: landmark.name, category: 'place' },
          { id: 'local_economy', label: 'Local Trade', category: 'place' },
          { id: 'nearby_places', label: 'Nearby Places', category: 'nearby' },
          { id: 'latest_rumors', label: 'Latest Rumors', category: 'rumors' },
          { id: 'kingdom_lore', label: npc.kingdom.name, category: 'kingdom' },
        ];

  return {
    npc,
    messages: [greeting],
    topics,
    activeTopicId: null,
    visitedTopicIds: [],
  };
}

export function selectDialogueTopic(
  session: DialogueSession,
  topicId: string,
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator,
  lang: Language = 'en'
): DialogueSession {
  const npc = session.npc;
  const homeKingdom =
    worldGen.kingdoms.getKingdomById(landmark.kingdomId) ??
    worldGen.kingdoms.getKingdomAt(landmark.centerX, landmark.centerZ);
  const kName = translateKingdomName(homeKingdom.name, lang);
  const kMotto = translateKingdomMotto(homeKingdom.motto, lang);
  const nearby = getNearbyOtherLandmarks(landmark, worldGen, lang);
  const neighborRealm = getNeighborKingdom(landmark, homeKingdom, worldGen, lang);
  const seed = worldGen.seed + landmark.seedOffset;

  let topicLabel =
    session.topics.find((t) => t.id === topicId)?.label ??
    (lang === 'fr' ? 'Discussion' : 'Conversation');
  let text = '';
  const extraTopicsToUnlock: DialogueTopic[] = [];
  const mentionedTopics: Array<{ label: string; topicId: string }> = [];

  if (lang === 'fr') {
    const econFr = ECONOMY_LABELS_I18N.fr[landmark.economy].toLowerCase();

    if (topicId === 'about_me') {
      const moodNote: Record<NpcPersonality, string> = {
        warm: `Je vis sous les toits de ${landmark.name} depuis assez longtemps pour connaître chaque cheminée et chaque voisin par son prénom.`,
        proud: `Ma famille porte les couleurs de ${kName} depuis trois générations — travail honnête et mains sûres.`,
        weary: `Debout avant l’aube, couché après le crépuscule — la vie rurale use les bottes, mais je n’échangerais l’air de la vallée contre tout l’or du monde.`,
        curious: `J’ai passé toute ma vie à ${landmark.name}, à écouter les colporteurs de passage et à rêver de ce qui se cache derrière la crête.`,
        scholarly: `Je note le passage des saisons, les vieilles bornes de pierre et les voyageurs qui passent sous notre bannière.`,
        jovial: `Bonne compagnie, soupe chaude et ciel dégagé — c’est tout ce que ${npc.name} demande à la vie !`,
      };
      text = `Je suis ${npc.name}, ${npc.roleTitle.toLowerCase()} ici à ${landmark.name}. ${moodNote[npc.personality]} Si mon travail quotidien vous intrigue, parlez-moi de mon métier, ou je peux vous indiquer les lieux voisins.`;
      mentionedTopics.push(
        { label: landmark.name, topicId: 'this_place' },
        { label: kName, topicId: 'kingdom_lore' },
        { label: 'mon métier', topicId: 'my_trade' },
        { label: 'lieux voisins', topicId: 'nearby_places' }
      );
    } else if (topicId === 'my_trade') {
      const tradeLines: Record<NpcRole, string> = {
        priest: `Je veille sur l’église paroissiale et je sonne les cloches à l’aube et au crépuscule. Les voyageurs à travers les collines de ${homeKingdom.shortName} me disent qu’ils s’orientent grâce à notre clocher qui pointe à l’horizon.`,
        mayor:
          landmark.kind === 'castle'
            ? `En tant que châtelain de ${landmark.name}, je supervise la garde, j’inspecte les vivres des fermes alentour et je veille à ce que les bannières de ${kName} flottent fièrement.`
            : `Je tiens les registres à la mairie, règle les affaires du marché et veille à ce que les étals de ${landmark.name} restent animés pour les marchands parcourant les routes de ${homeKingdom.shortName}.`,
        baker: `Chaque matin avant que la brume ne se lève, j’allume le four en pierre et je pétris la farine apportée par les fermes de la campagne. Rien ne vaut d’offrir une miche chaude à un voyageur de passage à ${landmark.name}.`,
        blacksmith: `Le fer ne chôme jamais — socs de charrue pour les fermiers, gonds pour les charpentiers et pièces solides pour la garde. Vous entendez ce marteau ? C’est le cœur battant de ${landmark.name}.`,
        carpenter:
          landmark.piers.length > 0
            ? `L’eau salée ronge le bois plus vite qu’on ne le croit ! Entre réparer les jetées du port, calfater les barques de pêche et tailler les charpentes, mon établi est toujours couvert de copeaux de cèdre.`
            : `Du bon chêne et du pin bien secs gardent chaque toit à l’abri des pluies d’automne. Je rabote des poutres, répare les étals du marché et sculpte les faîtages dans le style de ${homeKingdom.shortName}.`,
        fishmonger: `Avant même le lever du soleil sur la mer, les filets reviennent pleins sur les jetées. Harengs argentés, morues côtières et barils salés — on vient des villages de l’intérieur rien que pour un panier de ${landmark.name}.`,
        innkeeper: `J’entretiens le feu dans l’âtre, la marmite qui mijote et des draps propres à l’étage. Quand la nuit tombe sur ${landmark.name}, passez à l’auberge vous reposer jusqu’au matin — les oiseaux vous réveilleront à l’aube.`,
        guard: `Je patrouille aux portes et sur la place aux couleurs de ${kName}. À vrai dire, nos terres sont très paisibles — j’aide surtout les voyageurs à trouver les lieux voisins et je veille sur la route au crépuscule.`,
        farmer: `Du soleil, de la pluie et une terre riche. Nous travaillons les champs de blé dès l’aube et faisons tourner le moulin pour que les boulangers de ${landmark.name} et des bourgs voisins ne manquent jamais de farine.`,
        villager: `Un peu de tout — entretenir le potager, troquer aux étals de la place, aider aux moissons et écouter les dernières rumeurs dès qu’un voyageur arrive à ${landmark.name}.`,
        merchant: npc.travelRoute
          ? `Je mène notre convoi entre ${npc.travelRoute.fromName} et ${npc.travelRoute.toName} avec notre fidèle âne de bât et un garde d’escorte. Nous échangeons sel, farine, étoffes et outils d’un marché à l’autre à travers ${kName}.`
          : `Je parcours les routes royales de ${kName} pour relier les marchés des villages et des ports.`,
        explorer: npc.travelRoute
          ? `Avec mes compagnons, nous relevons les routes entre ${npc.travelRoute.fromName} et ${npc.travelRoute.toName}, notons les vieilles ruines, les gués et les criques où mettre une barque à l’eau.`
          : `Nous parcourons les vallées et les côtes de ${kName} pour dessiner de meilleures cartes des lieux voisins.`,
      };
      text = tradeLines[npc.role];
      mentionedTopics.push(
        { label: landmark.name, topicId: 'this_place' },
        { label: kName, topicId: 'kingdom_lore' },
        { label: 'lieux voisins', topicId: 'nearby_places' },
        { label: 'dernières rumeurs', topicId: 'latest_rumors' }
      );
    } else if (topicId === 'this_place') {
      const features: string[] = [];
      if (landmark.spirePos && landmark.kind !== 'castle') {
        features.push('notre haut clocher');
      }
      if (landmark.piers.length > 0) {
        features.push('les jetées en bois du port');
      }
      if (landmark.buildings.some((b) => b.role === 'inn')) {
        features.push('une auberge chaleureuse');
      }
      if (landmark.windmill) {
        features.push('un moulin à grain qui tourne au vent');
      }
      const featureNote =
        features.length > 0
          ? ` Ici, les habitants sont particulièrement fiers de ${features.join(', ')}.`
          : '';
      text = `${landmark.descriptionFr}${featureNote} Vous pouvez aussi m’interroger sur le commerce local ou sur la place de ${landmark.name} au sein de ${kName}.`;
      mentionedTopics.push(
        { label: 'commerce local', topicId: 'local_economy' },
        { label: kName, topicId: 'kingdom_lore' }
      );
    } else if (topicId === 'local_economy') {
      const econDetails: Record<LandmarkDescriptor['economy'], string> = {
        maritime_fishing: `${landmark.name} vit au rythme de la marée — ${econFr}. La plupart de nos étals proposent du poisson fraîchement pêché et des tonneaux salés destinés aux villages des terres.`,
        maritime_trade: `Notre prospérité vient de la baie grâce au ${econFr}. Les navires déchargent bois, poisson salé et étoffes le long des jetées avant que les charrettes ne prennent la route royale.`,
        breadbasket_grain: `La fertilité du sol est notre plus grande richesse — ${econFr}. Le blé des parcelles voisines alimente nos fours et part en chariots vers les bourgs de ${homeKingdom.shortName}.`,
        timber_craft: `Avec de grandes forêts à notre porte, ${landmark.name} prospère grâce au ${econFr}. Nos charpentiers fournissent poutres, charrettes et bardeaux pour toute la région.`,
        highland_forge: `Les crêtes pierreuses des environs offrent un bon minerai pour la ${econFr}. Nos forgerons battent outils, clous et ferrures échangés dans les vallées.`,
        royal_trade: `Au carrefour des routes de ${kName}, ${landmark.name} s’épanouit grâce au ${econFr} — artisans, boulangers, forgerons et voyageurs de toutes les provinces se croisent sur notre place.`,
        frontier_defense: `${landmark.name} n’est pas une ville marchande — sa vocation est la ${econFr}. Des convois apportent farine et fer des villages voisins pour ravitailler la garnison.`,
        ancient_relic: `Il n’y a plus aucun commerce ici — seulement de vieilles pierres laissées par un âge oublié.`,
      };
      text = `${econDetails[landmark.economy]} Si vous cherchez d’autres villages à visiter, demandez-moi les lieux voisins.`;
      mentionedTopics.push(
        { label: kName, topicId: 'kingdom_lore' },
        { label: 'lieux voisins', topicId: 'nearby_places' }
      );
    } else if (topicId === 'nearby_places') {
      if (nearby.length === 0) {
        text = `Nous sommes loin aux confins du territoire — il vous faudra marcher un bon moment par-delà les collines avant d’apercevoir un autre clocher à l’horizon.`;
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
          const shortType = n.lm.subtitleFr.split('·')[0].trim().toLowerCase();
          return `${n.lm.name} (${shortType}) à environ ${formatPaces(n.dist, 'fr')} vers le ${n.dir}`;
        });
        text = `Depuis ${landmark.name}, les voyageurs se dirigent le plus souvent vers ${listParts.join(' ; ')}. Cliquez sur l’un de ces lieux et je vous dirai ce que j’en sais.`;
      }
    } else if (topicId.startsWith('near_')) {
      const targetId = topicId.slice(5);
      const match = nearby.find((n) => n.lm.id === targetId);
      if (match) {
        topicLabel = match.lm.name;
        const sameRealm = match.lm.kingdomId === landmark.kingdomId;
        const matchKingdomFr = translateKingdomName(match.lm.kingdomName, 'fr');
        const realmNote =
          match.lm.kind === 'ruins'
            ? `Personne ne revendique plus ces pierres couvertes de mousse, mais les gens adorent colporter les dernières rumeurs à leur sujet.`
            : sameRealm
              ? `Comme nous, ${match.lm.name} arbore les couleurs de ${kName}.`
              : `Ouvrez l’œil en franchissant les collines — ${match.lm.name} se trouve de l’autre côté de la frontière, dans ${matchKingdomFr}.`;
        text = `${match.lm.name} se trouve à environ ${formatPaces(match.dist, 'fr')} au ${match.dir} d’ici. ${match.lm.descriptionFr} ${realmNote}`;
        if (match.lm.kind === 'ruins') {
          mentionedTopics.push({ label: 'dernières rumeurs', topicId: 'latest_rumors' });
        }
        if (sameRealm) {
          mentionedTopics.push({ label: kName, topicId: 'kingdom_lore' });
        }
      } else {
        text = `J’ai déjà entendu ce nom au passage, mais c’est bien au-delà de notre vallée.`;
      }
    } else if (topicId === 'latest_rumors') {
      const ruinNear = nearby.find((n) => n.lm.kind === 'ruins');
      const castleNear = nearby.find((n) => n.lm.kind === 'castle');
      const townNear = nearby.find((n) => n.lm.kind === 'city' || n.lm.kind === 'village');

      const rumorPool: Array<{
        text: string;
        unlocks?: DialogueTopic[];
        mentions?: Array<{ label: string; topicId: string }>;
      }> = [];

      if (ruinNear) {
        const rTopicId = `near_${ruinNear.lm.id}`;
        rumorPool.push({
          text: `Des voyageurs venus du ${ruinNear.dir} murmurent au sujet de ${ruinNear.lm.name}, à environ ${formatPaces(ruinNear.dist, 'fr')}. Ils racontent que de la mousse lumineuse et d’étranges cristaux bleus brillent dans les grottes sous ces collines à la nuit tombée.`,
          unlocks: [{ id: rTopicId, label: ruinNear.lm.name, category: 'nearby', isNew: true }],
          mentions: [{ label: ruinNear.lm.name, topicId: rTopicId }],
        });
      }

      if (castleNear) {
        const cTopicId = `near_${castleNear.lm.id}`;
        rumorPool.push({
          text: `Un messager est passé à l’aube en disant que la garde de ${castleNear.lm.name}, au ${castleNear.dir}, a hissé de nouveaux étendards sur les remparts. Rien d’inquiétant — une simple cérémonie pour ${kName}, même si les marchands adorent bavarder.`,
          unlocks: [{ id: cTopicId, label: castleNear.lm.name, category: 'nearby', isNew: true }],
          mentions: [
            { label: castleNear.lm.name, topicId: cTopicId },
            { label: kName, topicId: 'kingdom_lore' },
          ],
        });
      }

      if (townNear) {
        const tTopicId = `near_${townNear.lm.id}`;
        const tradeFlavor =
          townNear.lm.economy === 'maritime_fishing' || townNear.lm.economy === 'maritime_trade'
            ? `les barques ont ramené une pêche exceptionnellement abondante sur les jetées`
            : townNear.lm.economy === 'breadbasket_grain'
              ? `la moisson de blé a rempli chaque grange jusqu’aux chevrons`
              : `leur place du marché n’a pas désempli de l’aube à l’heure dorée`;
        rumorPool.push({
          text: `On raconte depuis ${townNear.lm.name}, au ${townNear.dir}, que ${tradeFlavor}. Si vous grimpez sur une crête par matin clair, vous verrez leur clocher dépasser au-dessus des arbres.`,
          unlocks: [{ id: tTopicId, label: townNear.lm.name, category: 'nearby', isNew: true }],
          mentions: [{ label: townNear.lm.name, topicId: tTopicId }],
        });
      }

      if (neighborRealm) {
        const neighFr = translateKingdomName(neighborRealm.kingdom.name, 'fr');
        rumorPool.push({
          text: `Les colporteurs arrivant de ${neighFr}, au ${neighborRealm.dir}, disent que leurs villes ont un tout autre visage — autres toitures, autres pierres et livrées éclatantes. Passer la frontière donne l’impression d’entrer dans un autre monde.`,
          mentions: [{ label: kName, topicId: 'kingdom_lore' }],
        });
      }

      rumorPool.push({
        text: `Un vieux voyageur en planeur a dormi à l’auberge la semaine dernière : il jure qu’en escaladant le plus haut sommet rocheux à l’heure dorée pour s’élancer dans le vent, on peut planer à travers toute la vallée sans toucher un seul chemin.`,
        mentions: [{ label: landmark.name, topicId: 'this_place' }],
      });

      const prevRumorClicks = session.messages.filter(
        (m) => m.topicLabel === 'Dernières rumeurs'
      ).length;
      const baseOffset = Math.floor(
        hash2D(npc.name.length, landmark.centerX, seed + 77) * rumorPool.length
      );
      const chosen = rumorPool[(baseOffset + prevRumorClicks) % rumorPool.length];
      text = chosen.text;
      if (chosen.unlocks) extraTopicsToUnlock.push(...chosen.unlocks);
      if (chosen.mentions) mentionedTopics.push(...chosen.mentions);
    } else if (topicId === 'kingdom_lore') {
      const borderNote = neighborRealm
        ? ` Plus loin vers le ${neighborRealm.dir}, nos terres rejoignent les frontières de ${translateKingdomName(neighborRealm.kingdom.name, 'fr')}.`
        : '';
      text = `${kName} est notre royaume — sa devise est « ${kMotto} ». On reconnaît nos villes de loin à nos bannières, à nos toitures, à notre pierre et aux livrées que portent nos gardes et nos notables.${borderNote}`;
      mentionedTopics.push(
        { label: landmark.name, topicId: 'this_place' },
        { label: 'lieux voisins', topicId: 'nearby_places' }
      );
    }
  } else if (topicId === 'about_me') {
    const moodNote: Record<NpcPersonality, string> = {
      warm: `I've lived under the roofs of ${landmark.name} long enough to know every chimney and every neighbor by first name.`,
      proud: `My family has worn the colors of ${homeKingdom.name} for three generations—honest work and steady hands.`,
      weary: `Up before sunrise, asleep past dusk—countryside life keeps your boots muddy, though I wouldn't trade the valley air for gold.`,
      curious: `I've spent my whole life in ${landmark.name}, listening to passing peddlers and dreaming of what lies beyond the ridge.`,
      scholarly: `I keep notes on the changing seasons, old boundary stones, and the travelers who pass beneath our banner.`,
      jovial: `Good company, warm soup, and a clear sky overhead—that's all ${npc.name} ever asks of the world!`,
    };
    text = `I am ${npc.name}, serving as ${npc.roleTitle.toLowerCase()} here in ${landmark.name}. ${moodNote[npc.personality]} If you're curious about my daily work, ask me about my trade, or I can point you toward nearby places.`;
    mentionedTopics.push(
      { label: landmark.name, topicId: 'this_place' },
      { label: homeKingdom.name, topicId: 'kingdom_lore' },
      { label: 'my trade', topicId: 'my_trade' },
      { label: 'nearby places', topicId: 'nearby_places' }
    );
  } else if (topicId === 'my_trade') {
    const tradeLines: Record<NpcRole, string> = {
      priest: `I tend the parish church and ring the bells at dawn and dusk. Travelers miles away across the hills of ${homeKingdom.shortName} tell me they steer by our church steeple peeking over the horizon.`,
      mayor:
        landmark.kind === 'castle'
          ? `As Castellan of ${landmark.name}, I oversee the watch, inspect supplies from nearby farms, and ensure the banners of ${homeKingdom.name} remain unbroken along the approaches.`
          : `I manage the ledger at the hall, settle market disputes, and make sure the guild stalls of ${landmark.name} stay lively for merchants coming down the roads of ${homeKingdom.shortName}.`,
      baker: `Every morning before the mist lifts, I fire the stone hearth and knead sacks of flour hauled in from countryside farms. Nothing beats handing a warm loaf to a weary traveler passing through ${landmark.name}.`,
      blacksmith: `Ironwork never truly stops—ploughshares for the farmers, hinges for the carpenters, and sturdy boots of steel for the watch. Hear that hammer ring? That's the heartbeat of ${landmark.name}.`,
      carpenter:
        landmark.piers.length > 0
          ? `Salt water chews through timber faster than folks think! Between mending the harbor piers, caulking fishing skiffs, and framing cottage eaves, my workbench stays buried in cedar shavings.`
          : `Good seasoned oak and pine keep every roof dry through autumn rain. I plane beams for new cottages, mend market stalls, and carve roof finials in the style of ${homeKingdom.shortName}.`,
      fishmonger: `Before the sun clears the sea, the nets come back heavy onto the piers. Silver herring, coastal cod, and salted fillets—people ride in from inland villages just for a basket from ${landmark.name}.`,
      innkeeper: `I keep the hearth crackling, the stew pot simmering, and clean quilts aired upstairs. Whenever night settles over ${landmark.name}, step inside or beside the inn and rest till morning—the birds will wake you at sunrise.`,
      guard: `I walk the gates and square wearing the colors of ${homeKingdom.name}. Truth be told, these lands are peaceful—mostly I point lost wanderers toward nearby places and keep an eye on the road at dusk.`,
      farmer: `Sun, rain, and rich dark soil. We turn the grain fields at dawn and keep the windmill sails turning so the bakers in ${landmark.name} and neighboring towns never run short of flour.`,
      villager: `A bit of everything—tending the garden plot, trading at the square stalls, lending a hand at harvest, and catching up on the latest rumors whenever a traveler strolls into ${landmark.name}.`,
      merchant: npc.travelRoute
        ? `I guide our pack donkey and escort along the highway between ${npc.travelRoute.fromName} and ${npc.travelRoute.toName}. We haul salted fish, grain sacks, wool, and tools between the markets of ${homeKingdom.name}.`
        : `I travel the royal highways of ${homeKingdom.name}, linking coastal harbors with inland market squares.`,
      explorer: npc.travelRoute
        ? `My companions and I are surveying the route from ${npc.travelRoute.fromName} to ${npc.travelRoute.toName}, jotting down ancient ruins, river crossings, and calm coves good for launching a boat.`
        : `We roam the valleys and coastlines of ${homeKingdom.name}, sketching fresh maps of nearby places.`,
    };
    text = tradeLines[npc.role];
    mentionedTopics.push(
      { label: landmark.name, topicId: 'this_place' },
      { label: homeKingdom.name, topicId: 'kingdom_lore' },
      { label: 'nearby places', topicId: 'nearby_places' },
      { label: 'latest rumors', topicId: 'latest_rumors' }
    );
  } else if (topicId === 'this_place') {
    const features: string[] = [];
    if (landmark.spirePos && landmark.kind !== 'castle') {
      features.push('our tall church steeple');
    }
    if (landmark.piers.length > 0) {
      features.push('the timber harbor piers');
    }
    if (landmark.buildings.some((b) => b.role === 'inn')) {
      features.push('a warm travelers’ inn');
    }
    if (landmark.windmill) {
      features.push('a turning grain windmill');
    }
    const featureNote =
      features.length > 0
        ? ` Around here, folks take special pride in ${features.join(', ')}.`
        : '';
    text = `${landmark.description}${featureNote} You can also ask about local trade or how ${landmark.name} stands within ${homeKingdom.name}.`;
    mentionedTopics.push(
      { label: 'local trade', topicId: 'local_economy' },
      { label: homeKingdom.name, topicId: 'kingdom_lore' }
    );
  } else if (topicId === 'local_economy') {
    const econDetails: Record<LandmarkDescriptor['economy'], string> = {
      maritime_fishing: `${landmark.name} lives by the tide—${landmark.economyLabel.toLowerCase()}. Most of our market stalls sell fresh-caught fish and salted barrels bound for inland villages.`,
      maritime_trade: `Our wealth flows across the bay through ${landmark.economyLabel.toLowerCase()}. Vessels unload timber, salted fish, and cloth along the piers before caravans carry them along the royal highway.`,
      breadbasket_grain: `Rich soil is our greatest fortune—${landmark.economyLabel.toLowerCase()}. Wheat from the surrounding plots feeds our ovens and travels by wagon to towns across ${homeKingdom.shortName}.`,
      timber_craft: `With tall woods right at our doorstep, ${landmark.name} thrives on ${landmark.economyLabel.toLowerCase()}. Carpenters here supply beams, carts, and roof shingles for half the region.`,
      highland_forge: `The stony ridges nearby yield sturdy ore for ${landmark.economyLabel.toLowerCase()}. Our smithies hammer out tools, nails, and fittings traded down into the valleys.`,
      royal_trade: `Standing at the heart of ${homeKingdom.name}'s road network, ${landmark.name} prospers on ${landmark.economyLabel.toLowerCase()}—guild artisans, bakers, smiths, and travelers from every province meet in our square.`,
      frontier_defense: `${landmark.name} isn't a merchant town—its purpose is ${landmark.economyLabel.toLowerCase()}. Supply carts bring flour and iron from neighboring villages to keep the garrison ready.`,
      ancient_relic: `There is no trade here now—only old stones left behind by a forgotten age.`,
    };
    text = `${econDetails[landmark.economy]} If you're looking to visit other settlements, ask me about nearby places.`;
    mentionedTopics.push(
      { label: homeKingdom.name, topicId: 'kingdom_lore' },
      { label: 'nearby places', topicId: 'nearby_places' }
    );
  } else if (topicId === 'nearby_places') {
    if (nearby.length === 0) {
      text = `We sit quite far out on the frontier—you'll have to hike a good stretch over the hills before another steeple rises on the horizon.`;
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
        const kindWord =
          n.lm.tier === 'capital'
            ? 'the royal capital'
            : n.lm.kind === 'city'
              ? 'the walled city'
              : n.lm.kind === 'castle'
                ? 'the keep of'
                : n.lm.kind === 'farm'
                  ? 'the homestead'
                  : n.lm.kind === 'ruins'
                    ? 'the old ruins of'
                    : 'the settlement of';
        return `${n.lm.name} (${kindWord === 'the keep of' || kindWord === 'the old ruins of' || kindWord === 'the settlement of' ? `${n.lm.subtitle.split('·')[0].trim()}` : kindWord}) roughly ${formatPaces(n.dist, 'en')} to the ${n.dir}`;
      });
      text = `From ${landmark.name}, travelers most often head toward ${listParts.join('; ')}. Click any of those places and I'll tell you what I know of it.`;
    }
  } else if (topicId.startsWith('near_')) {
    const targetId = topicId.slice(5);
    const match = nearby.find((n) => n.lm.id === targetId);
    if (match) {
      topicLabel = match.lm.name;
      const sameRealm = match.lm.kingdomId === landmark.kingdomId;
      const realmNote =
        match.lm.kind === 'ruins'
          ? `Nobody claims those moss-covered stones anymore, though folks love trading latest rumors about them.`
          : sameRealm
            ? `Like us, ${match.lm.name} flies the colors of ${homeKingdom.name}.`
            : `Careful when crossing the hills—${match.lm.name} lies across the border in ${match.lm.kingdomName}.`;
      text = `${match.lm.name} lies about ${formatPaces(match.dist, 'en')} to the ${match.dir} from here. ${match.lm.description} ${realmNote}`;
      if (match.lm.kind === 'ruins') {
        mentionedTopics.push({ label: 'latest rumors', topicId: 'latest_rumors' });
      }
      if (sameRealm) {
        mentionedTopics.push({ label: homeKingdom.name, topicId: 'kingdom_lore' });
      }
    } else {
      text = `I've heard the name in passing, though it's well beyond our immediate valley.`;
    }
  } else if (topicId === 'latest_rumors') {
    const ruinNear = nearby.find((n) => n.lm.kind === 'ruins');
    const castleNear = nearby.find((n) => n.lm.kind === 'castle');
    const townNear = nearby.find((n) => n.lm.kind === 'city' || n.lm.kind === 'village');

    const rumorPool: Array<{
      text: string;
      unlocks?: DialogueTopic[];
      mentions?: Array<{ label: string; topicId: string }>;
    }> = [];

    if (ruinNear) {
      const rTopicId = `near_${ruinNear.lm.id}`;
      rumorPool.push({
        text: `Travelers coming in from the ${ruinNear.dir} whisper about ${ruinNear.lm.name}, about ${formatPaces(ruinNear.dist, 'en')} out. They say glowing moss and strange blue crystals peek out from the caverns beneath those hills when night falls.`,
        unlocks: [{ id: rTopicId, label: ruinNear.lm.name, category: 'nearby', isNew: true }],
        mentions: [{ label: ruinNear.lm.name, topicId: rTopicId }],
      });
    }

    if (castleNear) {
      const cTopicId = `near_${castleNear.lm.id}`;
      rumorPool.push({
        text: `A courier rode past at dawn saying the watch at ${castleNear.lm.name} to the ${castleNear.dir} raised fresh pennants along the battlements. Nothing alarming—just proud ceremony for ${homeKingdom.name}, though merchants always gossip.`,
        unlocks: [{ id: cTopicId, label: castleNear.lm.name, category: 'nearby', isNew: true }],
        mentions: [
          { label: castleNear.lm.name, topicId: cTopicId },
          { label: homeKingdom.name, topicId: 'kingdom_lore' },
        ],
      });
    }

    if (townNear) {
      const tTopicId = `near_${townNear.lm.id}`;
      const tradeFlavor =
        townNear.lm.economy === 'maritime_fishing' || townNear.lm.economy === 'maritime_trade'
          ? `boats landed an unusually rich catch along the piers`
          : townNear.lm.economy === 'breadbasket_grain'
            ? `the autumn grain harvest filled every barn to the rafters`
            : `their market square was packed from sunrise to golden hour`;
      rumorPool.push({
        text: `Word from ${townNear.lm.name} to the ${townNear.dir} is that ${tradeFlavor}. If you climb a ridge on a clear morning, you can spot their spire rising above the trees.`,
        unlocks: [{ id: tTopicId, label: townNear.lm.name, category: 'nearby', isNew: true }],
        mentions: [{ label: townNear.lm.name, topicId: tTopicId }],
      });
    }

    if (neighborRealm) {
      rumorPool.push({
        text: `Peddlers crossing over from ${neighborRealm.kingdom.name} to the ${neighborRealm.dir} say their towns look completely different—different roof tiles, stone walls, and bright liveries. Makes crossing the border feel like entering another world.`,
        mentions: [{ label: homeKingdom.name, topicId: 'kingdom_lore' }],
      });
    }

    rumorPool.push({
      text: `An old glider-wanderer stayed at the inn last week claiming that if you climb the tallest rocky peak at golden hour and leap into the wind, you can glide halfway across the valley without touching a single road.`,
      mentions: [{ label: landmark.name, topicId: 'this_place' }],
    });

    const prevRumorClicks = session.messages.filter((m) => m.topicLabel === 'Latest Rumors').length;
    const baseOffset = Math.floor(
      hash2D(npc.name.length, landmark.centerX, seed + 77) * rumorPool.length
    );
    const chosen = rumorPool[(baseOffset + prevRumorClicks) % rumorPool.length];
    text = chosen.text;
    if (chosen.unlocks) extraTopicsToUnlock.push(...chosen.unlocks);
    if (chosen.mentions) mentionedTopics.push(...chosen.mentions);
  } else if (topicId === 'kingdom_lore') {
    const borderNote = neighborRealm
      ? ` Farther to the ${neighborRealm.dir}, our marches meet the borders of ${neighborRealm.kingdom.name}.`
      : '';
    text = `${homeKingdom.name} is our realm—its motto is "${homeKingdom.motto}." You can recognize our towns from afar by the banners flying in our colors, our distinct roofs and stonework, and the liveries worn by our watch and elders.${borderNote}`;
    mentionedTopics.push(
      { label: landmark.name, topicId: 'this_place' },
      { label: 'nearby places', topicId: 'nearby_places' }
    );
  }

  // Merge newly unlocked topics cleanly without duplicates
  const nextTopics = session.topics.map((t) =>
    t.id === topicId ? { ...t, isNew: false } : t
  );
  for (const extra of extraTopicsToUnlock) {
    if (!nextTopics.some((t) => t.id === extra.id)) {
      nextTopics.push(extra);
    }
  }

  const visitedTopicIds = session.visitedTopicIds.includes(topicId)
    ? session.visitedTopicIds
    : [...session.visitedTopicIds, topicId];

  const validMentions = mentionedTopics.filter((m) =>
    text.toLowerCase().includes(m.label.toLowerCase())
  );

  const newMessage: DialogueMessage = {
    id: `msg_${session.messages.length}_${topicId}`,
    topicLabel,
    text,
    mentionedTopics: validMentions,
  };

  return {
    ...session,
    messages: [...session.messages, newMessage],
    topics: nextTopics,
    activeTopicId: topicId,
    visitedTopicIds,
  };
}
