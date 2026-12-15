import { Language } from '../i18n';
import {
  ArchitecturalStyle,
  KingdomDescriptor,
  LandmarkDescriptor,
  NpcIdentity,
  NpcPersonality,
  NpcRole,
} from '../types';
import { hash2D } from './noise';

export type KingdomRelationStance =
  | 'allied'
  | 'trade_partners'
  | 'cordial'
  | 'rivalry'
  | 'tense_border'
  | 'ancient_feud';

export interface KingdomRelationInfo {
  stance: KingdomRelationStance;
  labelFr: string;
  labelEn: string;
  summaryFr: string;
  summaryEn: string;
  detailFr: string;
  detailEn: string;
}

export interface FellowResident {
  identity: NpcIdentity;
  x: number;
  z: number;
}

const RELATION_STANCES: readonly KingdomRelationStance[] = [
  'allied',
  'trade_partners',
  'cordial',
  'rivalry',
  'tense_border',
  'ancient_feud',
];

function detPick<T>(arr: readonly T[], a: number, b: number, seed: number): T {
  const h = hash2D(a, b, seed);
  return arr[Math.min(arr.length - 1, Math.floor(h * arr.length))];
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 99991);
}

/**
 * Deterministic, symmetric diplomatic relationship between any two kingdoms.
 * Both kingdoms always agree on the nature of their relationship!
 */
export function getKingdomRelation(
  kingdomA: KingdomDescriptor,
  kingdomB: KingdomDescriptor,
  worldSeed: number,
  nameA: string,
  nameB: string
): KingdomRelationInfo {
  const [id1, id2] =
    kingdomA.id < kingdomB.id ? [kingdomA.id, kingdomB.id] : [kingdomB.id, kingdomA.id];
  const h1 = hashStr(id1);
  const h2 = hashStr(id2);
  const stance = detPick(RELATION_STANCES, h1, h2, worldSeed + 4409);

  switch (stance) {
    case 'allied':
      return {
        stance,
        labelFr: 'Alliance fidèle',
        labelEn: 'Steadfast Alliance',
        summaryFr: `${nameA} et ${nameB} sont liés par une solide alliance depuis des générations.`,
        summaryEn: `${nameA} and ${nameB} have stood bound by a steadfast alliance for generations.`,
        detailFr: `Nos caravanes franchissent la frontière sans péage, nos ports accueillent leurs voiles et nos deux cours échangent chaque été des fêtes et des messagers.`,
        detailEn: `Caravans cross the border toll-free, our harbors welcome their sails, and both courts exchange envoys and summer festivals every year.`,
      };
    case 'trade_partners':
      return {
        stance,
        labelFr: 'Partenaires commerciaux',
        labelEn: 'Active Trade Partners',
        summaryFr: `Entre ${nameA} et ${nameB}, ce sont surtout les affaires qui dictent la paix : un commerce florissant unit nos routes.`,
        summaryEn: `Between ${nameA} and ${nameB}, brisk commerce keeps the peace—our roads stay busy with shared trade.`,
        detailFr: `Charrettes de grain, ballots d’étoffes, bois de charpente et tonneaux salés circulent sans relâche entre nos marchés, même si chacun marchande dur sur les tarifs.`,
        detailEn: `Wagons of grain, bolts of cloth, seasoned timber, and salted casks roll nonstop between our markets, even if both sides haggle hard over tariffs.`,
      };
    case 'cordial':
      return {
        stance,
        labelFr: 'Voisinage cordial',
        labelEn: 'Cordial Neighbors',
        summaryFr: `Nos relations avec ${nameB} sont polies et tranquilles — chacun garde ses coutumes et respecte les bornes frontalières.`,
        summaryEn: `Relations with ${nameB} are polite and calm—each realm keeps its own customs and respects the border stones.`,
        detailFr: `Les voyageurs et les pèlerins passent librement d’un territoire à l’autre, et les conseils se rencontrent une fois l’an pour régler les droits de passage.`,
        detailEn: `Travelers and pilgrims pass freely between realms, and envoys meet once a year to settle road upkeep and river crossings.`,
      };
    case 'rivalry':
      return {
        stance,
        labelFr: 'Rivalité fière',
        labelEn: 'Proud Rivalry',
        summaryFr: `Il règne une vieille rivalité d’orgueil entre ${nameA} et ${nameB} — rien de sanglant, mais personne ne veut céder la première place !`,
        summaryEn: `A fierce rivalry of pride runs between ${nameA} and ${nameB}—nothing bloody, yet neither realm will yield first place!`,
        detailFr: `On se compare sur tout : la hauteur des clochers, la finesse des forges, la taille des flottes et la richesse des capitales. Les marchands en profitent pour vanter leurs propres couleurs.`,
        detailEn: `Folks compare everything—taller spires, finer ironwork, grander fleets, and richer capitals. Merchants love boasting about whose banner shines brighter.`,
      };
    case 'tense_border':
      return {
        stance,
        labelFr: 'Frontière tendue',
        labelEn: 'Tense Border',
        summaryFr: `Les temps sont un peu tendus entre ${nameA} et ${nameB} à cause de vieilles querelles de péages et de terres frontalières.`,
        summaryEn: `Relations between ${nameA} and ${nameB} have grown prickly over disputed road tolls and border pastures.`,
        detailFr: `Les garnisons des châteaux frontaliers redoublent de vigilance et les douaniers fouillent les charrettes, même si les simples voyageurs passent encore sans encombre.`,
        detailEn: `Border castle garrisons keep sharper watch and toll-keepers inspect every cart, though lone travelers can still cross without trouble.`,
      };
    case 'ancient_feud':
      return {
        stance,
        labelFr: 'Vieille rancune historique',
        labelEn: 'Old Historical Grudge',
        summaryFr: `Les anciens de ${nameA} n’ont toujours pas oublié une vieille querelle territoriale avec ${nameB} qui remonte à trois générations.`,
        summaryEn: `The elders of ${nameA} still remember an old territorial feud with ${nameB} stretching back three generations.`,
        detailFr: `Les traités ont ramené le calme sur les routes depuis longtemps, mais mentionner leurs bannières à l’auberge suffit encore à faire gronder les vieux du coin.`,
        detailEn: `Treaties quieted the roads long ago, yet mentioning their banners inside the inn still gets the old-timers muttering into their mugs.`,
      };
  }
}

export function getRelationPersonalityComment(
  stance: KingdomRelationStance,
  personality: NpcPersonality,
  neighName: string,
  lang: Language
): string {
  const friendly = stance === 'allied' || stance === 'trade_partners' || stance === 'cordial';
  if (lang === 'fr') {
    switch (personality) {
      case 'proud':
        return friendly
          ? `Tant mieux s’ils nous respectent — ils savent bien que notre royaume tient toujours parole.`
          : `Qu’ils bombent le torse chez eux ! Nos artisans et nos murailles valent dix fois les leurs.`;
      case 'gossipy':
        return friendly
          ? `Entre nous, il paraît même qu’un notable de ${neighName} courtise quelqu’un de notre capitale !`
          : `On chuchote à l’auberge que les messagers de ${neighName} passent la frontière de nuit pour espionner nos prix !`;
      case 'grumpy':
        return friendly
          ? `Alliés ou pas, leurs charrettes soulèvent toujours autant de poussière sur nos routes.`
          : `Encore des querelles de seigneurs… et qui paie les taxes derrière ? Toujours les mêmes.`;
      case 'scholarly':
        return friendly
          ? `Les chroniques montrent que les périodes d’entente avec ${neighName} ont toujours apporté prospérité aux deux rives.`
          : `L’histoire enseigne que ces frictions naissent presque toujours d’un vieux traité mal recopié.`;
      case 'stoic':
        return friendly
          ? `La paix aux frontières est un bien précieux. Espérons qu’elle dure.`
          : `Les tensions vont et viennent comme les saisons. Nous restons vigilants, sans céder à la panique.`;
      case 'mystical':
        return friendly
          ? `Deux royaumes sous un même ciel s’éclairent l’un l’autre quand le vent reste doux.`
          : `Les frontières ne sont que des lignes sur la pierre — le vent et les oiseaux s’en moquent bien.`;
      case 'jovial':
        return friendly
          ? `Tant que leurs tonneaux et leurs chansons arrivent jusqu’ici, je lève mon verre à ${neighName} !`
          : `Bah, un bon repas partagé autour d’un feu réglerait toute cette histoire en une soirée !`;
      case 'weary':
        return friendly
          ? `Au moins on n’a pas à s’inquiéter d’une querelle à la frontière en plus du travail quotidien.`
          : `Comme si la vie n’était pas déjà assez fatigante sans ces histoires de frontières…`;
      case 'curious':
        return friendly
          ? `J’adorerais traverser la frontière un jour pour voir de mes yeux comment on vit à ${neighName} !`
          : `Ça me donne encore plus envie d’aller voir ce qui se passe vraiment de l’autre côté de la frontière !`;
      default:
        return friendly
          ? `Les gens de ${neighName} que j’ai croisés étaient tous fort aimables — on est faits pour s’entendre.`
          : `Au fond, les villageois de ${neighName} nous ressemblent beaucoup, quelles que soient les disputes des princes.`;
    }
  }

  switch (personality) {
    case 'proud':
      return friendly
        ? `Good that they respect us—everyone knows our realm keeps its word.`
        : `Let them boast all they want! Our craft and stonework outshine theirs ten to one.`;
    case 'gossipy':
      return friendly
        ? `Just between us, word is a noble from ${neighName} has been sending secret letters to our capital!`
        : `Folks whisper at the inn that couriers from ${neighName} slip across the border at night to check our market prices!`;
    case 'grumpy':
      return friendly
        ? `Allies or not, their supply wagons kick up just as much dust on our roads.`
        : `More squabbling among lords… and who pays the tolls in the end? Ordinary folks.`;
    case 'scholarly':
      return friendly
        ? `The chronicles show that every era of goodwill with ${neighName} enriched both realms.`
        : `History suggests these border disputes almost always trace back to one poorly copied charter.`;
    case 'stoic':
      return friendly
        ? `Peace along the border is worth guarding. May it hold.`
        : `Tensions rise and fall like the tide. We stay watchful without losing our heads.`;
    case 'mystical':
      return friendly
        ? `Two realms sharing the same horizon brighten each other when the winds stay kind.`
        : `Borders are only lines scratched on stone—the wind and migrating birds pay them no heed.`;
    case 'jovial':
      return friendly
        ? `Long as their fine barrels and road songs reach our square, I'll raise a cup to ${neighName}!`
        : `Ha, one good feast around a shared fire would settle the whole quarrel in a single evening!`;
    case 'weary':
      return friendly
        ? `At least we don't have border trouble piling on top of a long day's chores.`
        : `As if daily work weren't tiring enough without border squabbles…`;
    case 'curious':
      return friendly
        ? `I'd love to cross the border someday and see how folks really live in ${neighName}!`
        : `Honestly, all that talk just makes me want to hike across the border and see ${neighName} for myself!`;
    default:
      return friendly
        ? `Every traveler from ${neighName} I've met has been warm and polite—we're meant to get along.`
        : `Deep down, ordinary villagers in ${neighName} are just like us, whatever the courts argue about.`;
  }
}

export function getRoleWorkplaceHint(
  role: NpcRole,
  archStyle: ArchitecturalStyle | undefined,
  lang: Language
): string {
  if (lang === 'fr') {
    switch (role) {
      case 'mayor':
        return 'du côté de la mairie ou sur la grande place';
      case 'innkeeper':
        return 'près de l’auberge';
      case 'priest':
        return archStyle === 'arabic'
          ? 'près de la mosquée'
          : archStyle === 'asian_hindu'
            ? 'du côté du temple'
            : archStyle === 'sami'
              ? 'près du foyer sacré'
              : 'près de l’église';
      case 'blacksmith':
        return 'devant la forge';
      case 'baker':
        return 'près de la boulangerie';
      case 'carpenter':
        return 'vers l’atelier de charpente';
      case 'fishmonger':
        return 'sur les jetées du port';
      case 'guard':
        return 'en patrouille près des portes ou de la place';
      case 'farmer':
        return 'du côté des champs';
      case 'merchant':
        return 'près des étals du marché';
      default:
        return 'quelque part sur la place';
    }
  }

  switch (role) {
    case 'mayor':
      return 'over by the hall or main square';
    case 'innkeeper':
      return 'over at the inn';
    case 'priest':
      return archStyle === 'arabic'
        ? 'near the mosque'
        : archStyle === 'asian_hindu'
          ? 'over by the temple'
          : archStyle === 'sami'
            ? 'by the sacred hearth'
            : 'over by the church';
    case 'blacksmith':
      return 'at the forge';
    case 'baker':
      return 'near the bakery ovens';
    case 'carpenter':
      return 'at the carpenter’s bench';
    case 'fishmonger':
      return 'down along the harbor piers';
    case 'guard':
      return 'patrolling near the gates or square';
    case 'farmer':
      return 'out by the fields';
    case 'merchant':
      return 'near the market stalls';
    default:
      return 'somewhere around the square';
  }
}

/**
 * Defines which NPC roles are authoritative experts on each topic.
 * Experts NEVER redirect to someone else (guaranteeing zero redirect loops!).
 */
const TOPIC_EXPERT_ROLES: Record<string, readonly NpcRole[]> = {
  kingdom_capital: ['mayor', 'guard', 'merchant', 'explorer', 'priest', 'innkeeper'],
  neighbor_kingdom: ['mayor', 'guard', 'merchant', 'explorer', 'priest'],
  kingdom_relations: ['mayor', 'guard', 'merchant', 'priest', 'innkeeper'],
  kingdom_lore: ['mayor', 'priest', 'guard', 'merchant'],
  town_gossip: ['innkeeper', 'baker', 'fishmonger', 'villager', 'merchant'],
  latest_rumors: ['innkeeper', 'explorer', 'merchant', 'guard', 'villager'],
  nearby_places: ['guard', 'explorer', 'merchant', 'mayor', 'innkeeper', 'farmer'],
  this_region: ['explorer', 'farmer', 'guard', 'priest', 'mayor'],
  local_economy: ['mayor', 'merchant', 'blacksmith', 'baker', 'fishmonger', 'carpenter'],
};

const TOPIC_REDIRECT_PRIORITY: Record<string, readonly NpcRole[]> = {
  kingdom_capital: ['mayor', 'guard', 'innkeeper', 'priest', 'merchant'],
  neighbor_kingdom: ['mayor', 'guard', 'priest', 'merchant', 'innkeeper'],
  kingdom_relations: ['mayor', 'priest', 'guard', 'innkeeper', 'merchant'],
  kingdom_lore: ['priest', 'mayor', 'guard', 'innkeeper'],
  town_gossip: ['innkeeper', 'baker', 'fishmonger', 'villager'],
  latest_rumors: ['innkeeper', 'guard', 'baker', 'villager'],
  nearby_places: ['guard', 'mayor', 'innkeeper', 'farmer'],
  this_region: ['priest', 'mayor', 'farmer', 'guard'],
  local_economy: ['mayor', 'blacksmith', 'baker', 'carpenter', 'fishmonger'],
};

/**
 * Decides deterministically if the current NPC does not know the answer to `topicId`
 * and should point the player to a real fellow resident in the same town/village.
 */
export function chooseRedirectTarget(
  topicId: string,
  speaker: NpcIdentity,
  fellows: FellowResident[],
  vSeed: number
): FellowResident | null {
  // Never redirect on personal/core topics, road travelers, or specific unlocked near_ topics
  if (
    speaker.travelRoute ||
    topicId === 'about_me' ||
    topicId === 'my_trade' ||
    topicId === 'this_place' ||
    topicId.startsWith('near_')
  ) {
    return null;
  }
  if (fellows.length === 0) return null;

  const experts = TOPIC_EXPERT_ROLES[topicId];
  if (!experts) return null;

  // Experts & scholarly/gossipy/curious specialists for matching topics always answer directly
  if (experts.includes(speaker.role)) return null;
  if (topicId === 'town_gossip' && (speaker.personality === 'gossipy' || speaker.personality === 'jovial')) {
    return null;
  }
  if (
    (topicId === 'kingdom_capital' ||
      topicId === 'kingdom_relations' ||
      topicId === 'neighbor_kingdom' ||
      topicId === 'kingdom_lore') &&
    speaker.personality === 'scholarly'
  ) {
    return null;
  }

  // Deterministic probability that this NPC simply doesn't know and refers you to an expert in town
  const tHash = hashStr(topicId);
  const roll = hash2D(vSeed + 19, tHash + 7, vSeed + 881);
  const redirectChance =
    topicId === 'town_gossip' && (speaker.personality === 'stoic' || speaker.personality === 'scholarly')
      ? 0.58
      : speaker.personality === 'weary'
        ? 0.45
        : 0.36;

  if (roll >= redirectChance) return null;

  // Find the best-qualified real fellow resident who IS an expert (guarantees no redirect loop!)
  const priority = TOPIC_REDIRECT_PRIORITY[topicId] ?? experts;
  for (const preferredRole of priority) {
    const match = fellows.find((f) => f.identity.role === preferredRole);
    if (match) return match;
  }
  // If town has a gossipy resident for gossip
  if (topicId === 'town_gossip') {
    const gossiper = fellows.find((f) => f.identity.personality === 'gossipy');
    if (gossiper) return gossiper;
  }

  return null;
}

export function buildRedirectLine(
  speaker: NpcIdentity,
  target: FellowResident,
  topicId: string,
  landmark: LandmarkDescriptor,
  lang: Language,
  vSeed: number
): string {
  const tName = target.identity.name;
  const tRole = target.identity.roleTitle.toLowerCase();
  const where = getRoleWorkplaceHint(target.identity.role, landmark.archStyle, lang);
  const tHash = hashStr(topicId);

  if (lang === 'fr') {
    if (topicId === 'town_gossip') {
      const lines = [
        `Des potins ? Oh, je ne prête guère l’oreille aux bavardages… Allez plutôt trouver ${tName} (${tRole}), ${where} — rien ne lui échappe à ${landmark.name} !`,
        `Je préfère rester loin des commérages du village. Si vous voulez les dernières histoires croustillantes, demandez à ${tName}, notre ${tRole}, ${where}.`,
      ];
      return detPick(lines, vSeed, tHash, vSeed + 907);
    }
    if (topicId === 'kingdom_capital') {
      const lines = [
        `La route exacte vers la capitale ? Honnêtement, je n’ai pas quitté ${landmark.name} depuis des années… Allez demander à ${tName} (${tRole}), ${where} — c’est la meilleure personne pour vous orienter.`,
        `Je ne voudrais pas vous envoyer dans la mauvaise direction ! Parlez plutôt à ${tName}, notre ${tRole}, ${where} : vous aurez le cap exact vers la capitale.`,
      ];
      return detPick(lines, vSeed, tHash, vSeed + 919);
    }
    if (topicId === 'neighbor_kingdom' || topicId === 'kingdom_relations') {
      const lines = [
        `La politique entre royaumes, ce n’est vraiment pas mon domaine ! Allez plutôt interroger ${tName} (${tRole}), ${where} — on lui rapporte toutes les nouvelles de la frontière.`,
        `Je ne m’y connais guère en diplomatie, voyageur. Cherchez ${tName}, notre ${tRole}, ${where}, qui suit les relations avec nos voisins de bien plus près que moi.`,
      ];
      return detPick(lines, vSeed, tHash, vSeed + 929);
    }
    const genericFr = [
      `Hmm, je crains de ne pas avoir une réponse fiable là-dessus… Allez voir ${tName} (${tRole}), ${where} — il ou elle saura bien mieux vous renseigner que moi.`,
      `Vous me posez une colle ! Demandez plutôt à ${tName}, notre ${tRole}, que vous trouverez ${where}.`,
    ];
    return detPick(genericFr, vSeed, tHash, vSeed + 941);
  }

  if (topicId === 'town_gossip') {
    const lines = [
      `Gossip? Oh, I try to keep out of village chatter… Go talk to ${tName} (${tRole}), ${where}—nothing gets past them in ${landmark.name}!`,
      `I don't really keep up with local tittle-tattle. If you want the juiciest stories, ask ${tName}, our ${tRole}, ${where}.`,
    ];
    return detPick(lines, vSeed, tHash, vSeed + 907);
  }
  if (topicId === 'kingdom_capital') {
    const lines = [
      `Exact bearings to the capital? Truth be told, I haven't left ${landmark.name} in years… Ask ${tName} (${tRole}), ${where}—they'll set you straight.`,
      `I'd hate to point you down the wrong road! Go see ${tName}, our ${tRole}, ${where}—they know the exact way to the capital.`,
    ];
    return detPick(lines, vSeed, tHash, vSeed + 919);
  }
  if (topicId === 'neighbor_kingdom' || topicId === 'kingdom_relations') {
    const lines = [
      `Court politics and neighboring realms aren't really my specialty! Go ask ${tName} (${tRole}), ${where}—they hear every dispatch from the border.`,
      `I couldn't tell you half of what goes on between the crowns, traveler. Look for ${tName}, our ${tRole}, ${where}—they follow border affairs far closer than I do.`,
    ];
    return detPick(lines, vSeed, tHash, vSeed + 929);
  }
  const genericEn = [
    `Hmm, I'm afraid I don't have a good answer for that… Go find ${tName} (${tRole}), ${where}—they'll know far more than I do.`,
    `You've stumped me there! Try asking ${tName}, our ${tRole}, ${where}.`,
  ];
  return detPick(genericEn, vSeed, tHash, vSeed + 941);
}

export type DismissalResult =
  | { kind: 'none' }
  | { kind: 'dismissed'; text: string }
  | { kind: 'relent'; prefix: string };

/**
 * Grumpy or bad-mood NPCs may brush off or flatly ignore a question.
 * If the player insists (clicks the same topic again), they either stubbornly keep ignoring
 * or grudgingly relent with a grumbled prefix!
 */
export function checkBadMoodDismissal(
  speaker: NpcIdentity,
  topicId: string,
  prevClicksOnTopic: number,
  isBadMood: boolean,
  lang: Language,
  vSeed: number
): DismissalResult {
  const isPrickly = speaker.personality === 'grumpy' || isBadMood;
  if (!isPrickly) return { kind: 'none' };

  const tHash = hashStr(topicId);
  const baseRoll = hash2D(vSeed + 53, tHash + 17, vSeed + 1237);

  // Grumpy NPCs brush off ~42% of topics; bad-mood non-grumpy NPCs brush off ~30%
  // Keep about_me & my_trade slightly less likely to be dismissed
  const coreDiscount = topicId === 'about_me' || topicId === 'my_trade' ? 0.14 : 0;
  const dismissChance =
    (speaker.personality === 'grumpy' ? 0.44 : 0.3) - coreDiscount;

  if (baseRoll >= dismissChance) {
    return { kind: 'none' };
  }

  // Player clicked again after being brushed off
  if (prevClicksOnTopic >= 1) {
    const relentRoll = hash2D(vSeed + 89, tHash + prevClicksOnTopic * 13, vSeed + 1301);
    if (relentRoll < 0.55) {
      const prefixesFr = [
        `Pff… bon, d’accord, lâchez-moi les basques ! Puisque vous insistez :`,
        `Oh là là, vous êtes tenace vous ! Tenez, voilà votre réponse, et après laissez-moi souffler :`,
        `Soupir… très bien, si ça peut vous faire partir plus vite :`,
      ];
      const prefixesEn = [
        `Hmph… fine, get off my back! Since you won't let it drop:`,
        `Good grief, you're persistent! Here's your answer—now let me get back to work:`,
        `*Sigh*… alright, alright, if it'll get you moving along:`,
      ];
      const prefix = detPick(
        lang === 'fr' ? prefixesFr : prefixesEn,
        vSeed,
        tHash,
        vSeed + 1319
      );
      return { kind: 'relent', prefix };
    }

    const stubbornFr = [
      `… (${speaker.name} ne lève même plus les yeux et continue son ouvrage en vous ignorant royalement.)`,
      `J’ai dit non ! Trouvez quelqu’un d’autre à importuner aujourd’hui.`,
      `… (${speaker.name} grommelle dans sa barbe et vous tourne délibérément le dos.)`,
    ];
    const stubbornEn = [
      `… (${speaker.name} doesn't even glance up, pointedly ignoring you while returning to work.)`,
      `I said not today! Go pester somebody else.`,
      `… (${speaker.name} mutters under their breath and deliberately turns a cold shoulder.)`,
    ];
    return {
      kind: 'dismissed',
      text: detPick(
        lang === 'fr' ? stubbornFr : stubbornEn,
        vSeed + prevClicksOnTopic,
        tHash,
        vSeed + 1361
      ),
    };
  }

  // First dismissal — mix of curt brush-offs and pure silent ignoring!
  const firstFr = [
    `… (${speaker.name} hausse les épaules sans même vous regarder et fait mine de ne rien entendre.)`,
    `Pff… j’ai vraiment autre chose à faire que de jouer au guide aujourd’hui. Demandez à quelqu’un d’autre.`,
    `Vous n’avez pas mieux à faire que de poser des questions à longueur de journée ? Laissez-moi tranquille.`,
    `… (${speaker.name} marmonne quelque chose d’incompréhensible, vous jette un regard agacé et détourne la tête.)`,
    `Mal luné comme je suis aujourd’hui, vous feriez mieux de passer votre chemin, voyageur.`,
  ];
  const firstEn = [
    `… (${speaker.name} shrugs without even looking up, acting as if they didn't hear a word.)`,
    `Hmph… I've got far better things to do than play tour guide today. Ask someone else.`,
    `Don't you have anything better to do than pester working folks? Leave me be.`,
    `… (${speaker.name} mumbles something unintelligible, shoots you a sour look, and turns away.)`,
    `Not in the mood today, traveler—you'd better move right along.`,
  ];

  return {
    kind: 'dismissed',
    text: detPick(lang === 'fr' ? firstFr : firstEn, vSeed, tHash, vSeed + 1409),
  };
}

/**
 * Generates a cycling pool of lively, personal town gossip referencing real fellow residents
 * actually walking around the player's current settlement!
 */
export function buildTownGossipPool(
  speaker: NpcIdentity,
  fellows: FellowResident[],
  landmark: LandmarkDescriptor,
  kName: string,
  neighborRealmName: string | null,
  relationStance: KingdomRelationStance | null,
  lang: Language,
  vSeed: number
): string[] {
  const pool: string[] = [];

  const byRole = (role: NpcRole) => fellows.find((f) => f.identity.role === role);
  const baker = byRole('baker');
  const guard = byRole('guard');
  const mayor = byRole('mayor');
  const innkeeper = byRole('innkeeper');
  const blacksmith = byRole('blacksmith');
  const priest = byRole('priest');
  const carpenter = byRole('carpenter');
  const fishmonger = byRole('fishmonger');

  // Pick two distinct residents for pair gossip
  const rA = fellows.length > 0 ? detPick(fellows, vSeed + 3, 11, vSeed + 201) : null;
  const rB =
    fellows.length > 1
      ? detPick(
          fellows.filter((f) => f.identity.id !== rA?.identity.id),
          vSeed + 7,
          19,
          vSeed + 223
        )
      : null;

  if (lang === 'fr') {
    if (baker) {
      pool.push(
        `Ne répétez pas que ça vient de moi, mais ${baker.identity.name} a encore laissé brûler toute une fournée hier matin en bavardant sur le pas de la porte ! Tout le quartier sentait le pain grillé.`
      );
    }
    if (guard) {
      pool.push(
        `Chut… on raconte qu’on a surpris ${guard.identity.name} en train de piquer du nez debout près de la porte après sa ronde du soir ! Mais si vous en parlez, ${guard.identity.name} jurera avoir « scruté l’horizon les yeux fermés ».`
      );
    }
    if (innkeeper) {
      pool.push(
        `Tout le monde à ${landmark.name} essaie de deviner l’ingrédient secret du ragoût de ${innkeeper.identity.name} à l’auberge. Certains jurent que ce sont des herbes cueillies au clair de lune !`
      );
    }
    if (mayor) {
      pool.push(
        `Entre nous, ${mayor.identity.name} a passé deux heures hier à vérifier les comptes du marché parce qu’il manquait trois pièces de cuivre — avant de les retrouver dans sa propre poche !`
      );
    }
    if (blacksmith) {
      pool.push(
        `Il paraît que ${blacksmith.identity.name} reste tard à la forge certains soirs pour ciseler en secret un médaillon magnifique… Personne ne sait encore pour qui !`
      );
    }
    if (priest) {
      pool.push(
        `On chuchote que ${priest.identity.name} monte parfois observer les étoiles bien après minuit et note des présages sur de vieux parchemins cachés.`
      );
    }
    if (carpenter && fishmonger) {
      pool.push(
        `${carpenter.identity.name} et ${fishmonger.identity.name} se chamaillent depuis une semaine pour savoir si le bois du quai grince à cause de l’humidité ou des caisses trop lourdes !`
      );
    }
    if (rA && rB) {
      pool.push(
        `Hier soir sur la place, ${rA.identity.name} et ${rB.identity.name} ont débattu pendant une heure pour savoir qui avait le plus beau chapeau de ${landmark.name} — la moitié du voisinage comptait les points !`
      );
    }
    if (neighborRealmName) {
      const spicy =
        relationStance === 'tense_border' || relationStance === 'ancient_feud'
          ? `On murmure qu’un colporteur vend en douce des étoffes venues de ${neighborRealmName} sur la place, malgré les regards noirs des anciens !`
          : `Les jeunes d’ici essaient tous de copier les coiffures et les manteaux à la mode à ${neighborRealmName}, au grand dam des anciens de ${kName} !`;
      pool.push(spicy);
    }
    if (pool.length < 2) {
      pool.push(
        `Même dans un coin aussi tranquille que ${landmark.name}, il se passe toujours quelque chose : la semaine dernière, un chat errant a volé un poisson entier sous le nez de tout le monde !`
      );
    }
    return pool;
  }

  // English
  if (baker) {
    pool.push(
      `Don't say you heard it from me, but ${baker.identity.name} scorched an entire tray of honey loaves yesterday morning after getting caught up chatting at the doorway! Half the lane smelled like toast.`
    );
  }
  if (guard) {
    pool.push(
      `Hush now—word is someone caught ${guard.identity.name} nodding off on their feet near the gate after twilight patrol! Though ${guard.identity.name} swears they were “listening closely for distant hooves.”`
    );
  }
  if (innkeeper) {
    pool.push(
      `Half of ${landmark.name} has tried guessing the secret spice in ${innkeeper.identity.name}'s stew pot at the inn. Some folks swear it's wild herbs picked by moonlight!`
    );
  }
  if (mayor) {
    pool.push(
      `Just between us, ${mayor.identity.name} spent two hours tearing through the market ledger over three missing copper coins—only to find them tucked inside their own coat pocket!`
    );
  }
  if (blacksmith) {
    pool.push(
      `Word around the square is ${blacksmith.identity.name} has been staying late at the forge hammering out a delicate silver trinket in secret… Nobody's figured out who it's for yet!`
    );
  }
  if (priest) {
    pool.push(
      `Folks whisper that ${priest.identity.name} climbs up past midnight to watch the stars and scribbles quiet notes about the seasons in an old leather book.`
    );
  }
  if (carpenter && fishmonger) {
    pool.push(
      `${carpenter.identity.name} and ${fishmonger.identity.name} have been bickering all week over whether the pier planks creak from salt spray or overloaded fish crates!`
    );
  }
  if (rA && rB) {
    pool.push(
      `Last evening in the square, ${rA.identity.name} and ${rB.identity.name} argued for a full hour over who keeps the tidiest garden in ${landmark.name}—half the neighbors gathered round to judge!`
    );
  }
  if (neighborRealmName) {
    const spicy =
      relationStance === 'tense_border' || relationStance === 'ancient_feud'
        ? `Folks whisper a peddler has been quietly selling fine cloth from ${neighborRealmName} right in our square, despite the elders' scowls!`
        : `All the younger folks here keep copying the latest cloaks and fashions from ${neighborRealmName}, which drives the old-timers of ${kName} up the wall!`;
    pool.push(spicy);
  }
  if (pool.length < 2) {
    pool.push(
      `Even in a quiet spot like ${landmark.name}, there's always a tale—just last week a bold stray cat made off with a whole fish right under everyone's noses!`
    );
  }
  return pool;
}
