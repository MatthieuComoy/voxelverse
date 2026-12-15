import { Language } from '../i18n';
import {
  ArchitecturalStyle,
  BiomeId,
  BiomePoiCategory,
  NpcPersonality,
  SettlementTier,
} from '../types';

export interface NameCulturePool {
  given: string[];
  surnames: string[];
}

export const CULTURAL_NAME_POOLS: Record<
  'medieval' | 'arabic' | 'asian_hindu' | 'sami' | 'blossom',
  NameCulturePool
> = {
  medieval: {
    given: [
      'Alaric', 'Margaux', 'Bastien', 'Céline', 'Gauthier', 'Élodie', 'Thibault', 'Isolde',
      'Hector', 'Maëlys', 'Laurent', 'Sabine', 'Ronan', 'Aveline', 'Corin', 'Odette',
      'Benoît', 'Cédric', 'Sylvie', 'Perrin', 'Mireille', 'Lucian', 'Colette', 'Gérard',
      'Tessa', 'Dorian', 'Claire', 'Armand', 'Estelle', 'Mathieu', 'Noémie', 'Gaspard',
    ],
    surnames: [
      'Vasseur', 'Mercier', 'Delacroix', 'Bouchard', 'Lefèvre', 'Moreau', 'Beaumont', 'Marceau',
      'Rivière', 'Garnier', 'Lemaire', 'Dumont', 'Caron', 'Rousseau', 'Chevalier', 'Faure',
      'Arnaud', 'Besson', 'Meunier', 'Châtelain', 'Valois', 'Lacroix', 'Girard', 'Perrin',
    ],
  },
  arabic: {
    given: [
      'Tariq', 'Yasmin', 'Karim', 'Samira', 'Farid', 'Leila', 'Hakim', 'Nadia',
      'Rashid', 'Amina', 'Zayd', 'Soraya', 'Idris', 'Malika', 'Nabil', 'Inès',
      'Omar', 'Salma', 'Youssef', 'Kenza', 'Samir', 'Dalia',
    ],
    surnames: [
      'Al-Mansur', 'Benali', 'Haddad', 'El-Khoury', 'Al-Farsi', 'Ziani', 'Nassar', 'Berrada',
      'Qasimi', 'Al-Rashid', 'Darwish', 'Sahraoui', 'Al-Harbi', 'Tazi',
    ],
  },
  asian_hindu: {
    given: [
      'Arjun', 'Priya', 'Dev', 'Ananya', 'Rohan', 'Kavya', 'Vikram', 'Meera',
      'Kavi', 'Tara', 'Nikhil', 'Sita', 'Aarav', 'Lakshmi', 'Surya', 'Maya',
      'Kiran', 'Nalini', 'Rishi', 'Amara',
    ],
    surnames: [
      'Chandra', 'Varma', 'Sen', 'Nair', 'Rao', 'Devi', 'Kulkarni', 'Sharma',
      'Menon', 'Bose', 'Iyer', 'Dutta', 'Kapoor', 'Desai',
    ],
  },
  sami: {
    given: [
      'Mikkel', 'Aina', 'Nils', 'Sanna', 'Eirik', 'Astrid', 'Torsten', 'Freja',
      'Jouni', 'Linnea', 'Aslak', 'Signe', 'Halvor', 'Ingrid', 'Olav', 'Biret',
      'Lukas', 'Kaisa', 'Matti', 'Solveig',
    ],
    surnames: [
      'Lindholm', 'Gaup', 'Solberg', 'Aikio', 'Nyström', 'Bergström', 'Valkonen', 'Hetta',
      'Fjell', 'Keskitalo', 'Sara', 'Holm', 'Ranta', 'Nordvik',
    ],
  },
  blossom: {
    given: [
      'Haruto', 'Sakura', 'Kenji', 'Hana', 'Ren', 'Mei', 'Sora', 'Yuki',
      'Takumi', 'Aoi', 'Kaito', 'Kaede', 'Daiki', 'Yumi', 'Riku', 'Koharu',
    ],
    surnames: [
      'Takahashi', 'Morita', 'Fujimoto', 'Aoki', 'Hayashi', 'Mizuno', 'Kuroda', 'Sato',
      'Nakamura', 'Kobayashi', 'Ishida', 'Hoshino',
    ],
  },
};

export function pickNameCulture(
  archStyle: ArchitecturalStyle | undefined,
  biome: BiomeId
): keyof typeof CULTURAL_NAME_POOLS {
  if (archStyle === 'arabic' || biome === BiomeId.GOLDEN_DESERT) return 'arabic';
  if (archStyle === 'asian_hindu' || biome === BiomeId.TROPICAL_JUNGLE) return 'asian_hindu';
  if (archStyle === 'sami' || biome === BiomeId.FROZEN_TUNDRA) return 'sami';
  if (biome === BiomeId.BLOSSOM_GROVE) return 'blossom';
  return 'medieval';
}

export interface PersonalityVoice {
  openers: string[];
  topicLeadIns: string[];
  kingdomAttitude: string[];
  poiReactions: Record<BiomePoiCategory, string[]>;
  personalMemories: string[];
  nudges: string[];
}

export const PERSONALITY_VOICES: Record<Language, Record<NpcPersonality, PersonalityVoice>> = {
  fr: {
    warm: {
      openers: [
        'Bien le bonjour, voyageur ! Prenez un instant pour reprendre votre souffle.',
        'Quelle joie de voir un nouveau visage par ici ! Soyez le bienvenu.',
        'Bonjour à vous, l’ami ! Vous avez fait bonne route jusqu’ici ?',
      ],
      topicLeadIns: [
        'Avec grand plaisir !',
        'Ah, vous faites bien de demander.',
        'Voyons voir, je vais vous raconter ça tranquillement.',
      ],
      kingdomAttitude: [
        'On s’entraide bien sous cette bannière, et les voyageurs trouvent toujours une porte ouverte.',
        'Les années passent doucement chez nous, et nos couleurs restent synonymes d’accueil.',
      ],
      poiReactions: {
        monument: ['Un endroit vraiment impressionnant — on s’y sent tout petit devant tant d’histoire.'],
        nature: ['J’adore y aller quand j’ai un moment libre, c’est si apaisant.'],
        camp: ['Les gens là-bas partagent volontiers une tasse chaude autour du feu.'],
        sacred: ['On y ressent une paix incroyable dès qu’on franchit les premières pierres.'],
        craft: ['De braves artisans y travaillent dur du matin au soir — saluez-les de ma part !'],
        ruin: ['C’est un peu mélancolique à voir, mais si beau sous la lumière du soir.'],
      },
      personalMemories: [
        'Je prépare toujours une petite réserve de provisions pour les marcheurs égarés.',
        'Je connais le prénom de presque chaque habitant et même celui des chiens de la place.',
        'Ma grand-mère disait toujours qu’un voyageur bien accueilli porte chance à tout le quartier.',
      ],
      nudges: [
        'Si le cœur vous en dit, n’hésitez pas à me demander des nouvelles des lieux voisins ou de la région.',
        'Restez autant que vous voulez — je peux aussi vous partager nos dernières rumeurs.',
      ],
    },
    proud: {
      openers: [
        'Salutations, marcheur ! Vous foulez une terre qui a du caractère.',
        'Soyez le bienvenu ! Peu d’endroits valent le nôtre à des lieues à la ronde.',
        'Tenez-vous droit, voyageur : vous entrez dans un lieu dont nous sommes fiers.',
      ],
      topicLeadIns: [
        'Écoutez bien, car cela mérite d’être connu.',
        'Je ne mâche pas mes mots : voici la vérité.',
        'Vous vous adressez à la bonne personne pour en parler.',
      ],
      kingdomAttitude: [
        'Nos étendards ne plient devant personne, et nos bâtisseurs n’ont aucun égal dans la région.',
        'Servir sous cette couronne est un honneur que nous transmettons de génération en génération.',
      ],
      poiReactions: {
        monument: ['Un chef-d’œuvre monumental ! Peu de royaumes peuvent se vanter d’un tel héritage.'],
        nature: ['Même la nature ici a de l’allure — allez voir ça de vos propres yeux.'],
        camp: ['Un avant-poste solide, tenu par des gens qui savent se débrouiller.'],
        sacred: ['Un lieu vénérable qui force le respect de quiconque s’en approche.'],
        craft: ['Du savoir-faire pur, transmis sans jamais céder à la facilité !'],
        ruin: ['Même en ruines, ces pierres prouvent la grandeur de ceux qui nous ont précédés.'],
      },
      personalMemories: [
        'Ma famille tient sa place ici depuis trois générations, sans jamais faillir.',
        'J’ai moi-même aidé à relever un pan de mur après le grand orage d’il y a dix ans.',
        'On reconnaît la qualité d’un lieu à la fierté dans le regard de ses habitants.',
      ],
      nudges: [
        'Demandez-moi plutôt ce qui fait la force de notre commerce local ou de notre royaume.',
        'Si vous voulez juger par vous-même, interrogez-moi sur les lieux voisins.',
      ],
    },
    weary: {
      openers: [
        'Ouf… bonjour, voyageur. Laissez-moi juste une seconde pour reposer mes épaules.',
        'Ah, un visage venu des chemins… Excusez ma mine fatiguée, la journée a commencé tôt.',
        'Doucement, l’ami. Les bottes pèsent lourd aujourd’hui, mais j’ai bien un moment pour parler.',
      ],
      topicLeadIns: [
        'Pff… si vous tenez à le savoir…',
        'Attendez que je rassemble mes idées.',
        'Bon, entre nous, voilà comment les choses tournent ici.',
      ],
      kingdomAttitude: [
        'Les belles devises royales, c’est joli sur les bannières, mais ce sont nos bras qui font tenir les murs.',
        'Le royaume est vaste et parfois lointain, mais au moins les routes restent calmes.',
      ],
      poiReactions: {
        monument: ['Trop de marches à grimper pour mes vieux genoux, mais la vue en vaut sans doute la peine.'],
        nature: ['Un bon coin pour s’asseoir à l’ombre et ne plus rien faire pendant une heure.'],
        camp: ['Au moins là-bas, on peut s’affaler près du feu sans chichis.'],
        sacred: ['C’est silencieux là-bas… rien que pour le calme, j’envie ceux qui y veillent.'],
        craft: ['Je les plains presque — ils travaillent encore plus dur que nous !'],
        ruin: ['Encore des vieilles pierres écroulées… au moins, personne ne nous demande de les réparer.'],
      },
      personalMemories: [
        'Debout avant le premier chant d’oiseau, couché quand les lanternes vacillent — c’est mon rythme.',
        'Je rêve parfois de poser mes outils et de partir voir l’océan, puis le lendemain je recommence.',
        'Une bonne soupe chaude le soir efface la moitié des courbatures de la journée.',
      ],
      nudges: [
        'Si vous avez encore de l’énergie dans les jambes, demandez-moi les lieux voisins.',
        'Allez, posez vos questions sur la région ou les dernières rumeurs pendant que je souffle.',
      ],
    },
    curious: {
      openers: [
        'Oh ! Vous venez de loin, ça se voit tout de suite à vos bottes ! Bonjour !',
        'Tiens, un explorateur ! J’ai mille questions… mais d’abord, bienvenue par ici !',
        'Bonjour ! Dites-moi, qu’avez-vous croisé derrière l’horizon avant d’arriver ?',
      ],
      topicLeadIns: [
        'Oh, j’adore ce sujet !',
        'Attendez, vous allez trouver ça fascinant !',
        'Justement, j’y réfléchissais encore ce matin !',
      ],
      kingdomAttitude: [
        'J’aimerais tant parcourir chaque province de notre royaume — et voir à quoi ressemblent nos voisins !',
        'Chaque fois qu’un messager royal passe, j’essaie d’apercevoir ses cartes par-dessus son épaule.',
      ],
      poiReactions: {
        monument: ['Si vous y allez, regardez bien les gravures ! Je parie qu’il y a des secrets cachés !'],
        nature: ['On dit que la lumière y change complètement selon l’heure du jour — racontez-moi si vous y passez !'],
        camp: ['Les voyageurs qui y font halte ont toujours des histoires incroyables venus d’autres biomes.'],
        sacred: ['Je me demande qui a posé la toute première pierre là-bas, et pourquoi exactement à cet endroit…'],
        craft: ['J’ai toujours voulu voir comment ils fabriquent tout ça de près !'],
        ruin: ['Oh, des ruines ! Vous imaginez ce qu’on pourrait y découvrir sous la mousse ou le sable ?'],
      },
      personalMemories: [
        'Je collectionne des petits cailloux et des feuilles séchées que les caravanes me rapportent.',
        'Je grimpe parfois sur un toit ou une colline juste pour voir où mènent les routes au loin.',
        'Un jour, j’économiserai assez pour m’offrir un planeur et survoler toute la région !',
      ],
      nudges: [
        'Vous voulez que je vous indique les lieux voisins les plus étonnants, ou les dernières rumeurs ?',
        'Parlons aussi de la région — il y a tant de choses à remarquer ici !',
      ],
    },
    scholarly: {
      openers: [
        'Paix sur vos pas, voyageur. L’observation attentive révèle bien des choses en ces lieux.',
        'Bienvenue. Rares sont les marcheurs qui prennent le temps d’écouter l’histoire d’une terre.',
        'Salutations. Si vous cherchez à comprendre cette région plutôt que de la traverser, parlons.',
      ],
      topicLeadIns: [
        'Selon nos chroniques locales…',
        'D’un point de vue historique et géographique,',
        'Permettez-moi d’être précis sur ce point.',
      ],
      kingdomAttitude: [
        'L’architecture, les routes et les armoiries de notre royaume témoignent d’un long équilibre entre provinces.',
        'Nos archives conservent la trace de chaque charte fondatrice et des anciens traités frontaliers.',
      ],
      poiReactions: {
        monument: ['Ses proportions et son orientation suggèrent un savoir-faire bien antérieur aux cités actuelles.'],
        nature: ['Un site remarquable pour étudier la flore locale et les variations du climat.'],
        camp: ['Un point de relais stratégique qui reflète les anciens axes de passage de la région.'],
        sacred: ['Les inscriptions et l’agencement des lieux relèvent d’une tradition spirituelle très ancienne.'],
        craft: ['L’ingéniosité technique qu’on y déploie mériterait à elle seule tout un traité.'],
        ruin: ['Ces vestiges mériteraient un relevé complet avant que le temps n’en efface les derniers reliefs.'],
      },
      personalMemories: [
        'Je tiens un carnet où je note les migrations d’oiseaux, les températures et les voyageurs célèbres.',
        'J’ai passé des hivers entiers à recopier de vieilles cartes jaunies à la lueur d’une lanterne.',
        'Chaque pierre taillée raconte quelque chose, pour peu qu’on prenne la peine de la lire.',
      ],
      nudges: [
        'Je peux détailler les particularités de la région, du royaume ou des lieux voisins.',
        'Souhaitez-vous consulter mes notes sur les lieux voisins ou les dernières rumeurs ?',
      ],
    },
    jovial: {
      openers: [
        'Ha ! Bienvenue, bienvenue ! Quelle belle journée pour croiser un aventurier !',
        'Ho, l’ami ! Ne restez pas planté là, venez donc discuter un brin !',
        'Magnifique temps pour user ses semelles, pas vrai ? Salut à vous !',
      ],
      topicLeadIns: [
        'Haha, excellente question !',
        'Oh, vous allez aimer celle-là !',
        'Alors écoutez bien ça !',
      ],
      kingdomAttitude: [
        'Tant qu’il y a des fêtes sur la place et du bon pain chaud, vive notre royaume, haha !',
        'Nos couleurs claquent au vent comme nulle part ailleurs — ça met de bonne humeur dès le matin !',
      ],
      poiReactions: {
        monument: ['Un sacré morceau d’architecture ! Ça vaut largement le détour, parole d’honneur !'],
        nature: ['L’endroit parfait pour un pique-nique au soleil !'],
        camp: ['L’ambiance y est toujours bonne autour du feu — allez donc y saluer tout le monde !'],
        sacred: ['Même un grand bavard comme moi y baisse la voix avec le sourire.'],
        craft: ['Ça bouge, ça résonne, ça vit ! J’adore passer les voir travailler.'],
        ruin: ['Bon, c’est un peu poussiéreux, mais quel décor pour une vraie aventure !'],
      },
      personalMemories: [
        'On dit que mon rire s’entend d’un bout à l’autre de la place quand la récolte est bonne !',
        'Bonne compagnie, repas chaud et ciel dégagé — je n’en demande pas plus à la vie.',
        'Je parie toujours une miche de pain avec les voisins sur la date de la prochaine caravane.',
      ],
      nudges: [
        'Allez, demandez-moi les dernières rumeurs ou les lieux voisins — j’en ai des bonnes !',
        'Et si vous voulez tout savoir sur notre coin, cliquez donc sur la région ou le commerce local !',
      ],
    },
    grumpy: {
      openers: [
        'Hmph. Encore un marcheur qui débarque sans prévenir. Bon… qu’est-ce que vous voulez ?',
        'Quoi ? Ah, bonjour. Ne piétinez pas devant ma porte et dites-moi ce que vous cherchez.',
        'Tss… tout le monde court les routes de nos jours. Enfin, puisque vous êtes là, parlez.',
      ],
      topicLeadIns: [
        'Bon, puisque vous insistez…',
        'Hmph. Je ne vais pas le répéter deux fois.',
        'Si vous voulez mon avis — même si personne ne le demande —',
      ],
      kingdomAttitude: [
        'La couronne a ses grands discours, moi je regarde si les routes sont entretenues. Pour l’instant, ça passe.',
        'Je râle beaucoup, oui, mais n’allez pas croire que je voudrais vivre sous une autre bannière.',
      ],
      poiReactions: {
        monument: ['Un tas de pierres géant qui attire les curieux. Prenez au moins de bonnes bottes.'],
        nature: ['De la verdure, de l’eau, du vent… oui bon, j’avoue, c’est plutôt joli.'],
        camp: ['Trop de fumée et pas assez de discipline, mais ils dépannent bien les voyageurs.'],
        sacred: ['Au moins, là-bas, les gens savent tenir leur langue. C’est reposant.'],
        craft: ['Ça fait du bruit dès l’aube, mais il faut reconnaître que leur ouvrage tient la route.'],
        ruin: ['N’allez pas vous casser une jambe dans ces vieux cailloux, je ne viendrai pas vous chercher !'],
      },
      personalMemories: [
        'Les gens me trouvent bourru, mais c’est surtout que je déteste le travail bâclé.',
        'J’ai réparé plus de charrettes et de toits que vous n’avez vu de bornes kilométriques.',
        'Ne le répétez à personne, mais je laisse toujours une écuelle d’eau pour les bêtes de passage.',
      ],
      nudges: [
        'Bon, vous voulez les lieux voisins ou les dernières rumeurs ? Dépêchez-vous, j’ai du travail.',
        'Si vous ne connaissez même pas la région, demandez-moi avant de vous perdre.',
      ],
    },
    mystical: {
      openers: [
        'Le vent vous a mené jusqu’ici au moment juste, voyageur… bienvenue.',
        'Ah… j’ai senti que quelqu’un viendrait par la route avant le soir. Salutations.',
        'Marchez doucement : chaque pierre et chaque nuage écoute ceux qui savent se taire.',
      ],
      topicLeadIns: [
        'Écoutez bien ce que murmure le lieu…',
        'Derrière les apparences, voici ce que l’on perçoit :',
        'Certains passent sans voir, mais vous, vous comprendrez.',
      ],
      kingdomAttitude: [
        'Les royaumes tracent des frontières sur le parchemin, mais la terre se souvient de bien plus loin.',
        'Sous la bannière du royaume sommeillent encore des légendes plus vieilles que la couronne.',
      ],
      poiReactions: {
        monument: ['On dit que l’écho y garde encore la voix des bâtisseurs d’autrefois.'],
        nature: ['L’air y vibre autrement — comme si le cœur même de la région battait là-bas.'],
        camp: ['Les flammes y rassemblent des âmes errantes le temps d’une nuit étoilée.'],
        sacred: ['Approchez avec respect : la lumière du crépuscule y révèle ce que midi dissimule.'],
        craft: ['Façonner le bois, le fer ou la pierre est aussi une forme de prière silencieuse.'],
        ruin: ['Les ruines ne sont jamais vraiment vides — écoutez les courants d’air entre les arches.'],
      },
      personalMemories: [
        'Je lis les changements de temps dans le vol des oiseaux et la couleur de l’horizon.',
        'La nuit, quand la place dort, j’écoute les bruits lointains portés par la brise.',
        'J’ai fait le même rêve trois fois cette saison : une lumière bleue brillant loin dans la région.',
      ],
      nudges: [
        'Interrogez-moi sur les dernières rumeurs ou la région… il y a des signes partout autour de nous.',
        'Les lieux voisins recèlent peut-être ce que vous cherchez sans encore le savoir.',
      ],
    },
    gossipy: {
      openers: [
        'Oh, approchez vite ! Vous tombez à pic, j’ai tellement de choses à raconter !',
        'Bonjour, bonjour ! Dites-moi tout — et en échange, je vous mets au parfum de tout ce qui se dit ici !',
        'Chut, venez par là ! Un voyageur frais émoulu, enfin quelqu’un qui ne connaît pas encore mes histoires !',
      ],
      topicLeadIns: [
        'Entre nous soit dit…',
        'Vous ne devinerez jamais, mais écoutez ça :',
        'Ne dites pas que ça vient de moi, hein, mais…',
      ],
      kingdomAttitude: [
        'À la capitale comme ici, tout le monde commente les décisions du royaume — et il y a toujours un petit potin croustillant !',
        'Les caravaniers nous rapportent tous les cancans des provinces voisines dès qu’ils dételent !',
      ],
      poiReactions: {
        monument: ['Tout le monde en parle sur le marché ! Certains jurent qu’on y entend des échos étranges.'],
        nature: ['C’est là que les jeunes du coin vont se retrouver en cachette à l’heure dorée !'],
        camp: ['Si vous voulez les nouvelles les plus fraîches, c’est autour de leur feu que les langues se délient !'],
        sacred: ['Chut… on raconte qu’un voyageur y a fait un vœu l’an dernier et qu’il a trouvé un trésor le lendemain !'],
        craft: ['Ils prétendent être trop occupés pour bavarder, mais ils savent tout ce qui passe sur la route !'],
        ruin: ['Mon cousin jure qu’il y a vu briller quelque chose au crépuscule — moi, je n’ose pas y mettre un pied seule !'],
      },
      personalMemories: [
        'Rien n’entre ni ne sort d’ici sans que j’en entende parler avant le dîner !',
        'J’adore discuter avec les marchands ambulants : c’est bien mieux que n’importe quelle chronique.',
        'Si vous cherchez quelqu’un qui connaît chaque recoin et chaque secret, ne cherchez plus.',
      ],
      nudges: [
        'Cliquez tout de suite sur les dernières rumeurs — j’en ai plusieurs en réserve !',
        'Demandez-moi aussi les lieux voisins, j’ai un avis sur absolument chacun d’eux !',
      ],
    },
    stoic: {
      openers: [
        'Salutations, voyageur. Route sûre à vous.',
        'Bonjour. Vous arrivez au bon moment, la journée est calme.',
        'Soyez le bienvenu. Posez vos questions, je vous répondrai franchement.',
      ],
      topicLeadIns: [
        'Voici les faits.',
        'En peu de mots :',
        'Ce qu’il faut retenir, c’est ceci.',
      ],
      kingdomAttitude: [
        'L’ordre, des routes praticables et des voisins fiables : voilà ce qui fait la valeur de notre royaume.',
        'Notre bannière tient bon parce que chacun accomplit sa tâche sans bruit.',
      ],
      poiReactions: {
        monument: ['Un repère fiable sur l’horizon, visible de loin par temps clair.'],
        nature: ['Un point de halte sûr pour se ravitailler et reprendre ses forces.'],
        camp: ['Bon abri si la nuit vous surprend loin des murs.'],
        sacred: ['Un endroit calme. Respectez le silence des pierres.'],
        craft: ['Des gens utiles qui fournissent le nécessaire à toute la contrée.'],
        ruin: ['Terrain irrégulier et pierres anciennes. Avancez avec prudence.'],
      },
      personalMemories: [
        'J’ai appris tôt qu’il vaut mieux observer longtemps avant de parler.',
        'Qu’il vente ou qu’il fasse grand soleil, la tâche du jour doit être faite.',
        'Les grandes paroles passent ; les ponts solides et les bons abris restent.',
      ],
      nudges: [
        'Si vous préparez votre itinéraire, consultez-moi sur les lieux voisins ou la région.',
        'Je connais les routes, le commerce local et quelques dernières rumeurs utiles.',
      ],
    },
  },
  en: {
    warm: {
      openers: [
        'Well met, traveler! Take a moment to catch your breath and rest your feet.',
        'What a joy to see a friendly new face around here! Make yourself welcome.',
        'Good day to you, friend! Has the road treated you kindly?',
      ],
      topicLeadIns: [
        'Gladly!',
        'Oh, I am so glad you asked.',
        'Let me tell you all about it.',
      ],
      kingdomAttitude: [
        'Folks look out for one another beneath our banner, and strangers always find an open door.',
        'Seasons roll by gently here, and our realm colors stand for hospitality.',
      ],
      poiReactions: {
        monument: ['A breathtaking sight—it makes you feel wonderfully small before all that history.'],
        nature: ['I love walking out there whenever I get a quiet afternoon; it calms the soul.'],
        camp: ['The folks out there are quick to share a warm mug by the fire.'],
        sacred: ['Such a gentle hush settles over you the moment you step near those stones.'],
        craft: ['Good, hardworking artisans out there from dawn till dusk—give them my regards!'],
        ruin: ['A touch bittersweet to behold, yet so lovely when the evening sun hits the stones.'],
      },
      personalMemories: [
        'I always keep a little extra bread and dried fruit aside for passing wanderers.',
        'I know nearly every resident by first name—and half the dogs in the square too.',
        'My grandmother always said a well-welcomed traveler brings good fortune to the whole town.',
      ],
      nudges: [
        'Feel free to ask about nearby places or this region whenever you like.',
        'Stay as long as you wish—I can also share the latest rumors.',
      ],
    },
    proud: {
      openers: [
        'Greetings, wayfarer! You stand upon land with true spirit and history.',
        'Welcome! You will travel far before finding a finer place than ours.',
        'Stand tall, traveler—you have reached a landmark we are proud to call home.',
      ],
      topicLeadIns: [
        'Listen closely, for this deserves to be remembered.',
        'I speak plainly and with pride:',
        'You asked the right person.',
      ],
      kingdomAttitude: [
        'Our standards never bend, and our builders have no equal across the provinces.',
        'Serving beneath this crown is an honor passed proudly down through our families.',
      ],
      poiReactions: {
        monument: ['A true monument of craftsmanship! Few realms can boast such heritage.'],
        nature: ['Even the wilds around here carry grandeur—go see it with your own eyes.'],
        camp: ['A sturdy outpost held by capable hands.'],
        sacred: ['A venerable ground that commands respect from every traveler.'],
        craft: ['Pure skill and grit, never cutting a single corner!'],
        ruin: ['Even weathered by centuries, those stones prove the greatness of our forebears.'],
      },
      personalMemories: [
        'My family has stood strong here for three generations without faltering.',
        'I helped raise timber and stone myself after the great gale ten years ago.',
        'You can measure a place by the pride in the eyes of its people.',
      ],
      nudges: [
        'Ask me about our local trade or our kingdom if you wish to understand our strength.',
        'If you want to judge the realm yourself, ask about nearby places.',
      ],
    },
    weary: {
      openers: [
        'Whew… hello, traveler. Give me half a second to ease my shoulders.',
        'Ah, another face from the road… forgive the tired eyes, my morning started before dawn.',
        'Easy there, friend. Boots feel heavy today, though I always have a moment to talk.',
      ],
      topicLeadIns: [
        'Sigh… well, if you really want to know…',
        'Give me a beat to gather my thoughts.',
        'Between you and me, here is how things go around here.',
      ],
      kingdomAttitude: [
        'Grand royal mottos look fine on banners, sure, though it is our backs that keep the stonework standing.',
        'The realm is vast and the crown feels far away sometimes, yet at least the roads stay peaceful.',
      ],
      poiReactions: {
        monument: ['Far too many steps for my aching knees, though I hear the view rewards the climb.'],
        nature: ['Sounds like the ideal spot to sit in the shade and do nothing for an hour.'],
        camp: ['At least out there nobody minds if you slump beside the fire with muddy boots.'],
        sacred: ['Quiet out there… honestly, I envy the peace of it.'],
        craft: ['I almost pity them—they work even longer hours than we do!'],
        ruin: ['More crumbled old stones… at least nobody asks us to mend them.'],
      },
      personalMemories: [
        'Up before the first bird, asleep after the lanterns dim—that has been my rhythm for years.',
        'Sometimes I dream of hanging up my tools and sailing off, then sunrise comes and I get back to work.',
        'A hot bowl of stew at dusk washes away half the day’s aches.',
      ],
      nudges: [
        'If you still have fresh legs for walking, ask me about nearby places.',
        'Go ahead—ask about this region or the latest rumors while I catch my breath.',
      ],
    },
    curious: {
      openers: [
        'Ooh! You have dust from distant roads on your boots—welcome, welcome!',
        'A real explorer! I have a hundred questions… though first, hello there!',
        'Hello! Tell me, what strange sights did you pass beyond the horizon?',
      ],
      topicLeadIns: [
        'Oh, I love talking about this!',
        'Wait until you hear this—you will find it fascinating!',
        'Funny enough, I was just thinking about that this morning!',
      ],
      kingdomAttitude: [
        'I long to travel every corner of our realm—and see what the neighboring kingdoms look like too!',
        'Whenever a royal courier rides through, I crane my neck trying to peek at their maps.',
      ],
      poiReactions: {
        monument: ['If you go, inspect the stonework closely! I bet there are hidden details!'],
        nature: ['People say the light transforms that place completely at golden hour—do go look!'],
        camp: ['Wanderers who pause there always trade amazing stories from other biomes.'],
        sacred: ['I often wonder who placed the very first stone there, and why that exact spot…'],
        craft: ['I have always wanted to watch how they make everything up close!'],
        ruin: ['Ooh, ancient ruins! Just imagine what secrets still rest beneath the moss or sand!'],
      },
      personalMemories: [
        'I keep a shelf of curious pebbles and pressed leaves brought to me by passing caravans.',
        'I sometimes climb the nearest hill just to trace where the distant roads disappear.',
        'One day I will save enough for a proper glider and soar right over the whole valley!',
      ],
      nudges: [
        'Want me to point out the most intriguing nearby places, or share the latest rumors?',
        'Ask about this region too—there is so much to notice once you look closely!',
      ],
    },
    scholarly: {
      openers: [
        'Peace upon your journey, traveler. Careful observation reveals much in these lands.',
        'Well met. Few passersby pause long enough to ask the deeper history of a place.',
        'Greetings. If you seek to understand this region rather than merely cross it, let us converse.',
      ],
      topicLeadIns: [
        'According to our local chronicles…',
        'From a historical and geographical perspective,',
        'Allow me to be precise on that subject.',
      ],
      kingdomAttitude: [
        'Our kingdom’s stonework, highways, and heraldry reflect generations of careful stewardship.',
        'Our archives still preserve the founding charters and old frontier agreements.',
      ],
      poiReactions: {
        monument: ['Its proportions and alignment suggest craftsmanship older than our present towns.'],
        nature: ['A remarkable site for studying local flora and microclimates.'],
        camp: ['A natural waypoint mirroring the oldest travel corridors of the province.'],
        sacred: ['The layout and carvings belong to a deeply rooted local spiritual tradition.'],
        craft: ['The practical ingenuity practiced there deserves a small monograph of its own.'],
        ruin: ['Those remnants deserve careful charting before time wears away their last reliefs.'],
      },
      personalMemories: [
        'I keep a field journal tracking seasonal winds, bird migrations, and notable visitors.',
        'I spent whole winters copying weathered maps by lantern light.',
        'Every carved stone tells a story to anyone patient enough to read it.',
      ],
      nudges: [
        'I can elaborate on this region, the kingdom, or notable nearby places.',
        'Would you like to hear my notes on nearby places or the latest rumors?',
      ],
    },
    jovial: {
      openers: [
        'Ha! Welcome, welcome! What a splendid day to bump into an adventurer!',
        'Ho there, friend! Don’t just stand on the doorstep—come chat a spell!',
        'Fine weather for wearing down your boots, eh? Good to see you!',
      ],
      topicLeadIns: [
        'Haha, now that is a grand question!',
        'Oh, you are going to enjoy this!',
        'Well now, pull up an ear and listen!',
      ],
      kingdomAttitude: [
        'Long as the square stays merry and the ovens stay hot, long live our realm, haha!',
        'Our colors snap brightly in the wind—lifts your spirits first thing in the morning!',
      ],
      poiReactions: {
        monument: ['A magnificent piece of work! Well worth the hike, mark my word!'],
        nature: ['Just the spot for a sunny picnic with a loaf of fresh bread!'],
        camp: ['Warm company around the fire out there—go say hello to the lot of them!'],
        sacred: ['Even a loud soul like me lowers his voice there with a grin.'],
        craft: ['Lively hammers, creaking beams, good honest bustle—I love visiting them!'],
        ruin: ['A bit dusty, sure, yet what a backdrop for a proper adventure!'],
      },
      personalMemories: [
        'Neighbors swear you can hear my laugh clear across the plaza on harvest evenings!',
        'Good company, warm broth, and an open sky—that is all I ever ask of life.',
        'I always wager a sweet bun on which caravan will roll through the gate first.',
      ],
      nudges: [
        'Go on, ask for the latest rumors or nearby places—I have good ones saved up!',
        'And if you want the full flavor of home, ask about this region or local trade!',
      ],
    },
    grumpy: {
      openers: [
        'Hmph. Another wanderer turning up unannounced. Well… what do you want?',
        'What is it? Oh, hello. Don’t block the path and tell me what you’re after.',
        'Tch… everybody’s roaming the roads these days. Still, since you’re here, speak up.',
      ],
      topicLeadIns: [
        'Well, since you insist…',
        'Hmph. I am not repeating myself twice.',
        'If you want my honest take—not that folks ask—',
      ],
      kingdomAttitude: [
        'The crown loves fancy speeches; I care whether the bridges hold. So far, they hold.',
        'Sure, I grumble plenty, yet don’t think I’d trade our banner for any other.',
      ],
      poiReactions: {
        monument: ['Big pile of old stone drawing gawkers. Wear sturdy boots if you go.'],
        nature: ['Trees, water, breeze… alright, fine, I admit it is peaceful out there.'],
        camp: ['Too much smoke and chatter, though they patch up stranded travelers well enough.'],
        sacred: ['At least folks know how to stay quiet out there. Refreshing.'],
        craft: ['Makes a racket at dawn, yet I cannot fault the sturdiness of their work.'],
        ruin: ['Don’t go twisting an ankle in those tumbled stones—I am not hauling you back!'],
      },
      personalMemories: [
        'Folks call me gruff, mostly because I have no patience for sloppy work.',
        'I have mended more roofs and wagon axles than you have passed milestones.',
        'Keep it to yourself, but I still set out fresh water for stray pack animals.',
      ],
      nudges: [
        'Well, do you want nearby places or the latest rumors? Quick now, I have chores.',
        'At least ask about this region before you wander off and get turned around.',
      ],
    },
    mystical: {
      openers: [
        'The wind guided your footsteps here at just the right hour, traveler… welcome.',
        'Ah… I felt someone approaching along the road before dusk. Greetings.',
        'Tread lightly: every stone and shifting cloud remembers those who listen.',
      ],
      topicLeadIns: [
        'Listen closely to what this land whispers…',
        'Beneath the surface of things, here is what stirs:',
        'Many pass without seeing, yet you will understand.',
      ],
      kingdomAttitude: [
        'Kingdoms draw borders in ink, yet the earth remembers older harmonies beneath them.',
        'Beneath our realm’s bright banners, legends older than the crown still breathe.',
      ],
      poiReactions: {
        monument: ['They say the air there still holds the echo of the builders’ voices.'],
        nature: ['The air hums differently there—as if the region’s own heart beats beneath it.'],
        camp: ['Campfire sparks gather wandering souls together for a fleeting night.'],
        sacred: ['Approach gently: twilight reveals there what bright noon conceals.'],
        craft: ['Shaping wood, stone, or iron with care is its own quiet ritual.'],
        ruin: ['Ruins are never truly empty—listen to the drafts singing through the arches.'],
      },
      personalMemories: [
        'I read shifting weather in the flight of birds and the tint of the evening sky.',
        'Late at night, when the square sleeps, I listen to distant echoes carried on the wind.',
        'Three times this season I dreamed of a pale blue glimmer calling from across the region.',
      ],
      nudges: [
        'Ask me of the latest rumors or this region… signs lie all around us.',
        'The nearby places may hold something you did not yet know you were seeking.',
      ],
    },
    gossipy: {
      openers: [
        'Oh, come closer! You arrived at the perfect moment—I have so much to tell you!',
        'Hello, hello! Tell me everything—and in return I will fill you in on all the local talk!',
        'Psst, over here! A fresh traveler—finally someone who hasn’t heard my stories yet!',
      ],
      topicLeadIns: [
        'Just between the two of us…',
        'You will never guess, listen to this:',
        'Don’t say you heard it from me, alright, but…',
      ],
      kingdomAttitude: [
        'From the capital to our little corner, everybody debates the crown’s latest news—never a dull week!',
        'Caravan drivers spill every juicy rumor from the neighboring realms the moment they unhitch!',
      ],
      poiReactions: {
        monument: ['Everybody at the market talks about it! Half of them swear you can hear strange echoes inside.'],
        nature: ['That is where young folks sneak off to meet at golden hour!'],
        camp: ['If you want the freshest gossip on the road, sit by their fire for ten minutes!'],
        sacred: ['Shh—word is a traveler made a wish there last year and stumbled onto a rare charm the very next day!'],
        craft: ['They act too busy to chat, yet they notice every single soul who passes by!'],
        ruin: ['My cousin swears something glinted in there at dusk—personally, I wouldn’t go alone!'],
      },
      personalMemories: [
        'Nothing enters or leaves this place without reaching my ears before supper!',
        'Chatting with traveling peddlers beats any dusty chronicle on earth.',
        'If you want someone who knows every corner and every whisper, look no further.',
      ],
      nudges: [
        'Ask about the latest rumors right away—I have several saved up!',
        'Ask me about nearby places too; I have an opinion on every single one of them!',
      ],
    },
    stoic: {
      openers: [
        'Greetings, traveler. Safe roads to you.',
        'Good day. You arrive at a steady hour.',
        'Welcome. Ask what you need and I will give you a straight answer.',
      ],
      topicLeadIns: [
        'Here are the facts.',
        'In brief:',
        'What matters most is this.',
      ],
      kingdomAttitude: [
        'Order, sound roads, and dependable neighbors—that is the true measure of our realm.',
        'Our banner endures because people do their duty without fuss.',
      ],
      poiReactions: {
        monument: ['A clear landmark on the horizon—useful for keeping your bearings.'],
        nature: ['A dependable spot to rest and refill your waterskin.'],
        camp: ['Solid shelter if dusk catches you far from the walls.'],
        sacred: ['Quiet ground. Respect the stillness of the place.'],
        craft: ['Dependable folk keeping the whole district supplied.'],
        ruin: ['Uneven ground and old masonry. Watch your footing.'],
      },
      personalMemories: [
        'I learned early that watching quietly teaches more than talking loud.',
        'Wind or clear sun, the day’s work still needs doing.',
        'Fine speeches fade; sturdy bridges and warm roofs endure.',
      ],
      nudges: [
        'If you are planning your route, ask about nearby places or this region.',
        'I know the local trade, the surrounding terrain, and a few practical latest rumors.',
      ],
    },
  },
};

export interface BiomeDialogueLore {
  greetingFlavor: string[];
  regionSummary: string[];
  dailyLifeNote: string;
  archDetail: string;
  weatherWarning: string;
}

export const BIOME_DIALOGUE_LORE: Record<Language, Record<BiomeId, BiomeDialogueLore>> = {
  fr: {
    [BiomeId.GOLDEN_DESERT]: {
      greetingFlavor: [
        'Restez à l’ombre un instant, le soleil des dunes tape fort aujourd’hui.',
        'Prenez de l’eau fraîche avant de repartir dans le sable doré.',
      ],
      regionSummary: [
        'Ici, le sable doré s’étend à perte de vue, sculpté par le vent chaud du désert. Nos murs d’ocre et nos coupoles gardent la fraîcheur quand le soleil culmine.',
        'Vivre au cœur des dunes demande de respecter la chaleur : on travaille tôt à l’aube, on se repose sous les arcades à midi, et les nuits étoilées sont d’une clarté saisissante.',
      ],
      dailyLifeNote: 'Les caravanes relient nos cités d’oasis en oasis en suivant les crêtes de grès.',
      archDetail: 'nos murs de grès ocre, nos moucharabiehs et nos minarets turquoise',
      weatherWarning: 'Le vent du désert soulève parfois des voiles de sable fin — gardez un repère élevé en vue.',
    },
    [BiomeId.TROPICAL_JUNGLE]: {
      greetingFlavor: [
        'L’air de la canopée est lourd et parfumé aujourd’hui, n’est-ce pas ?',
        'Écoutez les oiseaux tropicaux : la jungle ne dort jamais vraiment.',
      ],
      regionSummary: [
        'La jungle tropicale déborde de vie : lianes géantes, bambous qui claquent dans la brise chaude et fleurs éclatantes sous une voûte d’émeraude.',
        'Entre les averses tièdes et le chant des cigales, nos sanctuaires de grès rouge et nos pavillons sur pilotis s’intègrent au cœur de la verdure.',
      ],
      dailyLifeNote: 'Les sentiers serpentent entre racines géantes, bassins de lotus et temples envahis de mousse.',
      archDetail: 'nos temples de grès rouge sculpté et nos pavillons aux toits recourbés',
      weatherWarning: 'Sous l’épaisse canopée, on perd vite le nord — fiez-vous aux tours des temples qui percent les arbres.',
    },
    [BiomeId.FROZEN_TUNDRA]: {
      greetingFlavor: [
        'Approchez-vous des braseros, le vent polaire mord vite les joues !',
        'Rien de tel qu’un bon foyer dans la toundra quand la neige crisse sous les bottes.',
      ],
      regionSummary: [
        'Notre toundra gelée est un monde de neige cristalline, de lacs pris dans la glace et de vents sifflants, illuminé la nuit par des ciels d’une pureté glaciale.',
        'Le froid forge des gens solidaires : nos foyers de bois sombre et nos lavvus ornés de bleu et d’or protègent les éleveurs de rennes des rafales boréales.',
      ],
      dailyLifeNote: 'Les sources chaudes naturelles et les grands feux de camp sont de véritables bénédictions sur ces plaines blanches.',
      archDetail: 'nos longs foyers boréaux, nos goahtis et nos bannières sâmies',
      weatherWarning: 'Ne vous éloignez pas trop sans connaître le prochain abri quand le vent du nord se lève.',
    },
    [BiomeId.GRASSY_PLAINS]: {
      greetingFlavor: [
        'La brise court librement sur les prés aujourd’hui — quel bonheur !',
        'On voit à des kilomètres par ici quand le ciel est aussi dégagé.',
      ],
      regionSummary: [
        'Nos grandes plaines verdoyantes offrent des horizons immenses, des champs de blé doré qui ondulent au vent et des chemins bordés de fleurs sauvages.',
        'C’est le grenier paisible de la contrée : moulins à vent, vergers, ruchers et routes marchandes animent les collines douces du matin au soir.',
      ],
      dailyLifeNote: 'Les chariots de grain circulent sans relâche entre les fermes des environs et nos places de marché.',
      archDetail: 'nos maisons à colombages, nos moulins et nos places pavées',
      weatherWarning: 'Le terrain est facile, mais les distances sont vastes — profitez des routes royales.',
    },
    [BiomeId.DENSE_FOREST]: {
      greetingFlavor: [
        'Ça sent bon la mousse humide et le chêne frais sous la futaie !',
        'La forêt garde toujours une fraîcheur bienvenue même en plein midi.',
      ],
      regionSummary: [
        'Les grands bois denses nous entourent d’une cathédrale de chênes anciens, de fougères et de rayons de soleil filtrant entre les feuilles.',
        'Bûcherons, herboristes et gardes forestiers connaissent chaque clairière secrète et chaque sentier moussu de cette forêt profonde.',
      ],
      dailyLifeNote: 'Le bois de charpente et les herbes des sous-bois font vivre la moitié des familles du coin.',
      archDetail: 'nos charpentes de chêne massif et nos lanternes qui percent la pénombre des bois',
      weatherWarning: 'La nuit tombe plus vite sous les frondaisons ; gardez un œil sur les lanternes des chemins.',
    },
    [BiomeId.PINE_TAIGA]: {
      greetingFlavor: [
        'L’air résineux des sapins réveille mieux que n’importe quel café !',
        'Sentez cette odeur de pin coupé et de feu de bois frais.',
      ],
      regionSummary: [
        'La taïga murmurante mêle hauts conifères sombres, rochers moussus, brumes matinales et rivières d’eau glacée descendant des hauteurs.',
        'Trappeurs, scieurs et voyageurs apprécient la vigueur de cet air vif et la beauté sauvage des clairières de sapins.',
      ],
      dailyLifeNote: 'Les scieries débitent des troncs droits comme des mâts tandis que la fumée des cheminées parfume la vallée.',
      archDetail: 'nos chalets de rondins résineux et nos toits pentus taillés pour la neige',
      weatherWarning: 'Les brumes du matin cachent parfois les ravins rocheux — marchez d’un pas assuré.',
    },
    [BiomeId.AUTUMN_WOODS]: {
      greetingFlavor: [
        'Les feuilles d’ambre et de cuivre dansent dans le vent — quelle saison éternelle !',
        'Rien ne vaut l’odeur des pommes pressées et des feuilles sèches par ici.',
      ],
      regionSummary: [
        'Nos bois d’automne flamboient de mille teintes d’or, de rouille et de vermillon, où chaque brise fait pleuvoir des feuilles d’érable sur les chemins.',
        'C’est une terre de vendanges, de pressoirs à cidre, de lanternes chaleureuses et de vieux manoirs enfouis sous les feuilles mortes.',
      ],
      dailyLifeNote: 'Les granges regorgent de récoltes et les pavillons de thé invitent à admirer la forêt dorée.',
      archDetail: 'nos façades chaleureuses, nos toits d’ardoise et nos allées bordées d’érables rouges',
      weatherWarning: 'Les tapis de feuilles masquent parfois les vieilles dalles des ruines cachées dans les bois.',
    },
    [BiomeId.BLOSSOM_GROVE]: {
      greetingFlavor: [
        'Regardez les pétales roses dériver dans la brise… c’est toujours un enchantement.',
        'L’air embaume le cerisier en fleur par ici — prenez le temps d’en profiter.',
      ],
      regionSummary: [
        'Le bosquet des cerisiers est un havre d’une douceur rare : pétales rosés dans le vent, jardins zen ratissés, pagodes élancées et cloches paisibles.',
        'Poètes, artisans et pèlerins viennent de loin pour méditer sous les branches fleuries et écouter l’eau claire couler entre les terrasses.',
      ],
      dailyLifeNote: 'On prend soin de chaque jardin et de chaque lanterne comme d’une œuvre d’art vivante.',
      archDetail: 'nos boiseries délicates, nos portiques rouges et nos toits élégants',
      weatherWarning: 'Ici le seul danger est de s’attarder si longtemps à rêver qu’on oublie l’heure du départ !',
    },
    [BiomeId.SUNBAKED_SAVANNA]: {
      greetingFlavor: [
        'La brise chaude de la savane souffle sur les hautes herbes dorées aujourd’hui.',
        'Le ciel paraît deux fois plus grand au-dessus des acacias, pas vrai ?',
      ],
      regionSummary: [
        'La savane dorée s’étire sous un grand soleil généreux, ponctuée d’acacias en parasol, de baobabs millénaires et d’arches de pierre ocre.',
        'Les pistes poussiéreuses relient les points d’eau, les comptoirs marchands et les villages où les soirées prennent des teintes pourpres inoubliables.',
      ],
      dailyLifeNote: 'Tout le monde guette les grands baobabs et les points d’eau qui servent de repères dans l’immensité.',
      archDetail: 'nos bâtisses claires, nos auvents d’ombre et nos postes marchands animés',
      weatherWarning: 'La chaleur culmine à midi ; les marcheurs malins progressent à l’aube et à l’heure dorée.',
    },
    [BiomeId.ROCKY_MOUNTAINS]: {
      greetingFlavor: [
        'L’air des sommets est vif, mais quelle vue sur toute la vallée !',
        'Vous avez de bons mollets pour grimper jusqu’à nos crêtes rocheuses !',
      ],
      regionSummary: [
        'Nos montagnes rocheuses dressent leurs falaises grises, leurs cols venteux et leurs cimes enneigées bien au-dessus des nuages.',
        'Mineurs, forgerons d’altitude et moines des hauteurs y mènent une vie sobre et fière, rythmée par l’écho des pics et la clarté de l’air.',
      ],
      dailyLifeNote: 'Le minerai de fer et la belle pierre taillée descendent des cols par convois vers les plaines.',
      archDetail: 'nos bastions de pierre grise, nos forges robustes et nos feux de signalisation',
      weatherWarning: 'Les pentes sont raides, mais un planeur lancé depuis un col vous porte à des centaines de mètres !',
    },
    [BiomeId.COASTAL_SHORE]: {
      greetingFlavor: [
        'Sentez ces embruns salés ! La mer est belle aujourd’hui.',
        'Les mouettes tournent au-dessus de la baie — la marée est favorable.',
      ],
      regionSummary: [
        'Le littoral vit au rythme des vagues, des marées, des criques sableuses et des phares qui veillent sur les bateaux.',
        'Pêcheurs, charpentiers de marine et navigateurs scrutent l’horizon dès l’aube pour lire le vent sur les flots.',
      ],
      dailyLifeNote: 'Les barques glissent hors de la baie à la rame avant de hisser leur voile au grand large.',
      archDetail: 'nos jetées de bois patiné par le sel et nos toits tournés vers la baie',
      weatherWarning: 'Si vous prenez la mer, repérez nos phares côtiers pour retrouver le port au crépuscule.',
    },
    [BiomeId.OPEN_SEA]: {
      greetingFlavor: ['Le vent du large souffle jusqu’ici !'],
      regionSummary: ['Les eaux profondes s’étendent jusqu’aux îles lointaines et aux côtes d’autres royaumes.'],
      dailyLifeNote: 'Les navigateurs comptent sur les phares et les vents portants.',
      archDetail: 'nos quais solides face au grand large',
      weatherWarning: 'Gardez un œil sur la côte lorsque la brume marine se lève.',
    },
    [BiomeId.RIVER_VALLEY]: {
      greetingFlavor: [
        'L’eau claire de la rivière chante juste en contrebas — quel calme !',
        'Suivez les berges ombragées de saules si vous cherchez un chemin facile.',
      ],
      regionSummary: [
        'Notre vallée fluviale serpente entre roseaux, saules pleureurs et gués de galets où l’eau reste fraîche tout l’été.',
        'Moulins à eau, petits ponts de bois et barques légères relient les rives de cette vallée paisible.',
      ],
      dailyLifeNote: 'Les bateliers descendent le courant à la rame pendant que les herboristes cueillent des plantes le long des berges.',
      archDetail: 'nos ponts de pierre voûtés, nos moulins au bord de l’eau et nos quais de rivière',
      weatherWarning: 'L’eau peut être profonde au milieu du chenal, mais une barque vous y fera glisser sans effort.',
    },
    [BiomeId.ALPINE_PEAKS]: {
      greetingFlavor: [
        'Quel air pur sur nos sommets enneigés — on voit le monde entier d’ici !',
        'Couvrez-vous bien : le vent des cimes mord fort dès que le soleil baisse.',
      ],
      regionSummary: [
        'Les cimes enneigées percent les nuages de leurs arêtes blanches, dominant vallées, forêts et mers lointaines.',
        'Ici vivent guides de montagne, tailleurs de pierre et veilleurs qui connaissent chaque col et chaque bourrasque.',
      ],
      dailyLifeNote: 'On stocke du bois sec et du fromage d’alpage pour tenir durant les longues nuits claires en altitude.',
      archDetail: 'nos refuges de pierre épaisse, nos toits pentus et nos lanternes de col',
      weatherWarning: 'Les pentes sont vertigineuses, mais quel décollage fantastique pour un planeur par ciel dégagé !',
    },
    [BiomeId.CAVERN_DEPTHS]: {
      greetingFlavor: ['L’air souterrain est frais et silencieux…'],
      regionSummary: ['Des galeries minérales parsemées de mousse lumineuse courent sous les collines.'],
      dailyLifeNote: 'Seuls les mineurs et explorateurs téméraires s’aventurent loin sous la roche.',
      archDetail: 'nos galeries étayées de poutres solides',
      weatherWarning: 'Ne perdez pas le chemin du retour dans la pénombre.',
    },
  },
  en: {
    [BiomeId.GOLDEN_DESERT]: {
      greetingFlavor: [
        'Step into the shade a moment—the dune sun is fierce today.',
        'Fill your waterskin before heading back out across the golden sands.',
      ],
      regionSummary: [
        'Golden dunes roll out to the horizon here, sculpted endlessly by the warm desert wind. Our sandstone walls and turquoise domes hold the cool air when noon blazes.',
        'Living among the sands teaches patience: we rise with the cool dawn, shelter beneath shaded arches at midday, and cherish the crystal-clear starry nights.',
      ],
      dailyLifeNote: 'Caravans link our towns from oasis to oasis, steering by high sandstone ridges.',
      archDetail: 'our ochre sandstone walls, carved screens, and turquoise minarets',
      weatherWarning: 'Dry gusts sometimes lift veils of fine sand—keep a tall spire or pyramid in sight.',
    },
    [BiomeId.TROPICAL_JUNGLE]: {
      greetingFlavor: [
        'Warm, fragrant canopy air today, isn’t it?',
        'Listen to those bright canopy birds—the jungle never truly sleeps.',
      ],
      regionSummary: [
        'The tropical jungle overflows with life: towering banyans, clacking bamboo groves, lotus pools, and vivid blossoms beneath an emerald roof of leaves.',
        'Between warm showers and the hum of cicadas, our carved red-sandstone temples and curved pavilions blend right into the living greenery.',
      ],
      dailyLifeNote: 'Trails wind between ancient roots, tranquil pools, and moss-draped sanctuaries.',
      archDetail: 'our carved red-sandstone shrines and curved-eave pavilions',
      weatherWarning: 'Under the thick canopy it is easy to lose your bearings—watch for temple spires piercing the trees.',
    },
    [BiomeId.FROZEN_TUNDRA]: {
      greetingFlavor: [
        'Step closer to the brazier—the arctic breeze bites fast out here!',
        'Nothing beats a warm hearth when the tundra snow crunches underfoot.',
      ],
      regionSummary: [
        'Our frozen tundra is a land of crisp snow, wind-carved ice, and vast luminous skies that shimmer cold and bright after dusk.',
        'The chill binds neighbors close: our timber hearths and blue-and-gold Sámi lavvus shelter reindeer herders and travelers alike from the northern gales.',
      ],
      dailyLifeNote: 'Steaming hot springs and glowing campfires are true blessings across these white expanses.',
      archDetail: 'our warm timber longhouses, turf goahtis, and Sámi banners',
      weatherWarning: 'Know where the next shelter or hot spring lies before trekking far in the frost wind.',
    },
    [BiomeId.GRASSY_PLAINS]: {
      greetingFlavor: [
        'A fine open breeze across the meadows today!',
        'You can see for miles around here under a clear sky like this.',
      ],
      regionSummary: [
        'These rolling grassy plains open onto endless horizons, swaying golden wheat fields, and sunlit country lanes lined with wildflowers.',
        'It is the peaceful breadbasket of the realm—windmills, orchards, apiaries, and trade roads keep the gentle hills humming from dawn till dusk.',
      ],
      dailyLifeNote: 'Grain wagons roll steadily between neighboring homesteads and our market squares.',
      archDetail: 'our timber-framed cottages, turning windmills, and cobbled squares',
      weatherWarning: 'Easy walking ground, though distances are vast—follow the royal roads when heading far.',
    },
    [BiomeId.DENSE_FOREST]: {
      greetingFlavor: [
        'Smell that cool moss and fresh oak beneath the canopy!',
        'The deep woods always hold a welcome shade even at high noon.',
      ],
      regionSummary: [
        'Tall ancient oaks surround us like a living cathedral, filtering golden sunbeams down onto mossy trails and fern-filled glades.',
        'Woodcutters, herbalists, and forest rangers know every hidden clearing and quiet stream winding through these woods.',
      ],
      dailyLifeNote: 'Fine seasoned timber and woodland herbs sustain half the households around here.',
      archDetail: 'our heavy oak beams and warm porch lanterns glowing against the dark pines',
      weatherWarning: 'Twilight falls sooner beneath thick boughs—keep an eye on trail lanterns at dusk.',
    },
    [BiomeId.PINE_TAIGA]: {
      greetingFlavor: [
        'Crisp pine resin in the air wakes you up faster than strong tea!',
        'Nothing quite like the scent of split spruce and chimney woodsmoke.',
      ],
      regionSummary: [
        'The whispering taiga blends towering dark conifers, mossy boulders, morning mist, and cold mountain streams rushing through the valleys.',
        'Trappers, sawyers, and hardy wanderers love the brisk air and untamed quiet of these northern woods.',
      ],
      dailyLifeNote: 'Sawmills cut straight spruce beams while hearth smoke curls gently above the treetops.',
      archDetail: 'our sturdy log lodges and steep roofs pitched against heavy snow',
      weatherWarning: 'Morning mist can hide rocky drops—keep steady footing off the main tracks.',
    },
    [BiomeId.AUTUMN_WOODS]: {
      greetingFlavor: [
        'Amber and crimson leaves drifting on the breeze—an endless golden season!',
        'You can almost taste pressed apples and crisp autumn air around here.',
      ],
      regionSummary: [
        'Our autumn woods blaze in copper, gold, and vermilion, where every gust sends maple leaves swirling down across the paths.',
        'It is a land of cider presses, harvest barns, glowing lantern walks, and forgotten stone manors half-buried in fallen leaves.',
      ],
      dailyLifeNote: 'Barns overflow with harvest stores while hillside tea pavilions look out over the scarlet canopy.',
      archDetail: 'our warm stonework, slate roofs, and maple-lined avenues',
      weatherWarning: 'Deep drifts of fallen leaves hide old flagstones around the woodland ruins.',
    },
    [BiomeId.BLOSSOM_GROVE]: {
      greetingFlavor: [
        'Watch the pink petals drift on the breeze—it never stops feeling magical.',
        'The whole grove smells faintly of cherry blossoms today.',
      ],
      regionSummary: [
        'The blossom grove is a serene haven of drifting pink petals, raked zen gardens, graceful pagodas, and resonant temple bells.',
        'Poets, artisans, and pilgrims journey far just to rest beneath the flowering boughs and hear clear streams wind through the terraces.',
      ],
      dailyLifeNote: 'Locals tend every garden stone and paper lantern like a living work of art.',
      archDetail: 'our delicate timberwork, crimson torii gates, and curved eaves',
      weatherWarning: 'The only hazard here is lingering so long in daydreams that you forget the hour!',
    },
    [BiomeId.SUNBAKED_SAVANNA]: {
      greetingFlavor: [
        'Warm savanna wind rippling across the golden grass today.',
        'The sky feels twice as wide out here beneath the acacias, doesn’t it?',
      ],
      regionSummary: [
        'The sunbaked savanna stretches wide under generous skies, dotted with flat-topped acacias, ancient giant baobabs, and weathered red-stone arches.',
        'Dusty trade trails link watering holes, bustling trading posts, and villages bathed in unforgettable crimson sunsets.',
      ],
      dailyLifeNote: 'Travelers steer by towering baobabs and watering holes across the broad grasslands.',
      archDetail: 'our sun-washed plaster walls, shaded awnings, and busy trading posts',
      weatherWarning: 'Midday heat runs strong—seasoned travelers cover the longest miles at dawn and golden hour.',
    },
    [BiomeId.ROCKY_MOUNTAINS]: {
      greetingFlavor: [
        'Brisk highland air up here—and what a view across the valleys!',
        'You must have sturdy legs to climb up into our rocky ridges!',
      ],
      regionSummary: [
        'Our rocky mountains lift sheer grey crags, windswept passes, and snow-dusted peaks high into the clouds.',
        'Miners, highland smiths, and hilltop monks live a proud, grounded life shaped by clear mountain air and echoing valleys.',
      ],
      dailyLifeNote: 'Iron ore and dressed stone travel down from the passes by pack train to the lowlands.',
      archDetail: 'our thick grey-stone keeps, ringing highland forges, and ridge signal beacons',
      weatherWarning: 'Cliffs run steep, though leaping with a glider from a high pass carries you hundreds of meters!',
    },
    [BiomeId.COASTAL_SHORE]: {
      greetingFlavor: [
        'Breathe in that salt spray! The bay looks fine today.',
        'Gulls wheeling high over the tide—good sailing weather.',
      ],
      regionSummary: [
        'The coast moves to the rhythm of rolling waves, shifting tides, sandy coves, and bright lighthouses watching over the boats.',
        'Fishers, shipwrights, and sailors read the breeze off the water at first light.',
      ],
      dailyLifeNote: 'Skiffs row smoothly out of the cove before hoisting sail for the open sea.',
      archDetail: 'our salt-weathered timber piers and harbor roofs facing the tide',
      weatherWarning: 'If you sail out far, keep our coastal beacons in sight when twilight gathers.',
    },
    [BiomeId.OPEN_SEA]: {
      greetingFlavor: ['Fresh sea breeze blowing straight off the deep water!'],
      regionSummary: ['Deep blue waters stretch out toward distant shores and neighboring realms.'],
      dailyLifeNote: 'Sailors rely on sturdy hulls, steady sails, and coastal lighthouses.',
      archDetail: 'our timber piers facing the open waves',
      weatherWarning: 'Keep a landmark bearing in mind whenever sea mist rolls in.',
    },
    [BiomeId.RIVER_VALLEY]: {
      greetingFlavor: [
        'Listen to the clear river singing down along the banks—so peaceful!',
        'Follow the willow-shaded bends if you want an easy road through the valley.',
      ],
      regionSummary: [
        'Our river valley winds past swaying reeds, drooping willows, and pebble shallows where cool water runs all summer.',
        'Watermills, timber footbridges, and light skiffs knit both banks of this gentle valley together.',
      ],
      dailyLifeNote: 'Boaters row smoothly downcurrent while herbalists gather wild blooms and reeds along the banks.',
      archDetail: 'our arched stone bridges, riverside watermills, and low timber docks',
      weatherWarning: 'The center channel runs deep, though a small boat glides down it effortlessly.',
    },
    [BiomeId.ALPINE_PEAKS]: {
      greetingFlavor: [
        'Crisp mountain air up on the snowy peaks—you can see half the realm from here!',
        'Keep your cloak tight: the summit wind bites sharp once the sun dips.',
      ],
      regionSummary: [
        'White-mantled alpine ridges pierce the clouds here, looking far out across valleys, forests, and distant seas.',
        'Mountain guides, stonecutters, and high-pass watchmen know every gust and cairn along these heights.',
      ],
      dailyLifeNote: 'Folks stack dry timber and alpine stores for the long, star-bright nights above the treeline.',
      archDetail: 'our thick-walled stone refuges, steep pitched roofs, and high pass beacons',
      weatherWarning: 'The drops are steep, though launching a glider off a snowy peak on a clear day is unforgettable!',
    },
    [BiomeId.CAVERN_DEPTHS]: {
      greetingFlavor: ['Cool, quiet underground air down here…'],
      regionSummary: ['Mineral caverns glowing with pale moss wind beneath the hills.'],
      dailyLifeNote: 'Only bold miners and explorers venture deep beneath the stone.',
      archDetail: 'our timber-braced galleries',
      weatherWarning: 'Keep your return route marked in the dim light.',
    },
  },
};

export function getSettlementTierFlavor(
  tier: SettlementTier,
  lang: Language,
  personality: NpcPersonality
): string {
  if (lang === 'fr') {
    if (tier === 'capital') {
      return personality === 'weary' || personality === 'grumpy'
        ? 'C’est une capitale royale : toujours du bruit, des charrettes et des messagers qui courent dans tous les sens !'
        : 'Vous êtes dans une véritable capitale royale — grandes murailles, avenues animées et voyageurs venus de tout le royaume.';
    }
    if (tier === 'city') {
      return 'Notre cité fortifiée est un grand carrefour régional où artisans, marchands et caravanes se retrouvent chaque jour.';
    }
    if (tier === 'town') {
      return 'Notre bourg a juste la bonne taille : assez vivant pour un vrai marché, assez calme pour qu’on s’y connaisse tous.';
    }
    if (tier === 'hamlet') {
      return 'Ce n’est qu’un tout petit hameau paisible — on voit rarement des visages nouveaux par ici !';
    }
    if (tier === 'castle') {
      return 'Ici, tout tourne autour de la garnison, des remparts et de la surveillance des frontières.';
    }
    if (tier === 'farm') {
      return 'Notre domaine vit au rythme simple des récoltes, du vent dans le blé et des livraisons vers les villages voisins.';
    }
    return 'C’est un village tranquille où chaque cheminée fume au même rythme tranquille que la vallée.';
  }

  if (tier === 'capital') {
    return personality === 'weary' || personality === 'grumpy'
      ? 'This is a royal capital—nonstop carts, shouting couriers, and crowded avenues from dawn till dusk!'
      : 'You are standing in a grand royal capital—tall walls, lively boulevards, and travelers arriving from every province.';
  }
  if (tier === 'city') {
    return 'Our walled city serves as a proud regional hub where guild artisans, caravans, and ships cross paths daily.';
  }
  if (tier === 'town') {
    return 'Our market town is just the right size—lively enough for bustling stalls, small enough that neighbors still know each other.';
  }
  if (tier === 'hamlet') {
    return 'We are just a tiny, quiet hamlet tucked off the main track—we don’t see new travelers every day!';
  }
  if (tier === 'castle') {
    return 'Life here revolves around the garrison, the battlements, and keeping watch over the border roads.';
  }
  if (tier === 'farm') {
    return 'Our homestead moves to the simple rhythm of crops, turning wind, and flour wagons bound for nearby villages.';
  }
  return 'It is a peaceful village where every hearth and lane keeps time with the surrounding valley.';
}

export function getTimeOfDayGreetingNote(timeOfDay: number, lang: Language): string {
  // timeOfDay in [0, 1): ~0.22-0.30 dawn, 0.30-0.46 morning, 0.46-0.66 midday, 0.66-0.78 golden/dusk, else night
  if (lang === 'fr') {
    if (timeOfDay >= 0.21 && timeOfDay < 0.31) {
      return ' Vous êtes matinal — la rosée brille encore à peine levée.';
    }
    if (timeOfDay >= 0.67 && timeOfDay < 0.79) {
      return ' Quelle superbe lumière dorée en cette fin d’après-midi.';
    }
    if (timeOfDay >= 0.79 || timeOfDay < 0.21) {
      return ' Les lanternes éclairent doucement la nuit — marchez prudemment sous les étoiles.';
    }
    return '';
  }

  if (timeOfDay >= 0.21 && timeOfDay < 0.31) {
    return ' You are up early—the morning mist has barely lifted.';
  }
  if (timeOfDay >= 0.67 && timeOfDay < 0.79) {
    return ' Gorgeous golden-hour light settling across the roofs right now.';
  }
  if (timeOfDay >= 0.79 || timeOfDay < 0.21) {
    return ' The lanterns glow warmly tonight—walk safely beneath the stars.';
  }
  return '';
}
