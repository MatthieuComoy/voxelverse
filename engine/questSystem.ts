import { SEA_LEVEL } from '../constants';
import { bearingToCardinal, Language, translateBiome } from '../i18n';
import {
  BiomeId,
  InventoryItem,
  LandmarkDescriptor,
  LostItemVisualKind,
  NpcIdentity,
  NpcRole,
  QuestMarkerState,
  QuestProgressSnapshot,
  QuestRecord,
  ShopItemDefinition,
  ShopItemId,
} from '../types';
import { getBuildingFootprintBox, isPointInAnyDoorway } from './landmarks';
import {
  getLocalizedShopItemDesc,
  getLocalizedShopItemName,
  getShopItemDef,
  SHOP_CATALOG,
} from './shopCatalog';
import { WorldGenerator } from './worldGen';

export const MAX_ACTIVE_QUESTS = 5;
export const MAX_INVENTORY_SLOTS = 20;
export const SATCHEL_UPGRADE_BONUS_SLOTS = 10;
export const STARTING_GOLD = 25;

const VALID_SHOP_IDS = new Set<string>(SHOP_CATALOG.map((i) => i.id));

interface PersistedQuestState {
  activeQuests: QuestRecord[];
  pinnedQuestId: string | null;
  completedCount: number;
  completedNpcIds: string[];
  gold: number;
  inventory: InventoryItem[];
  ownedGear?: ShopItemId[];
}

interface FetchTemplate {
  visual: LostItemVisualKind;
  itemNameFr: string;
  itemNameEn: string;
  itemDescFr: string;
  itemDescEn: string;
  titleFr: string;
  titleEn: string;
  pitchFr: (dir: string, dist: number, village: string, biome: string) => string;
  pitchEn: (dir: string, dist: number, village: string, biome: string) => string;
  turnInFr: string;
  turnInEn: string;
  baseGold: number;
}

const ROLE_FETCH_TEMPLATES: Record<NpcRole, FetchTemplate[]> = {
  baker: [
    {
      visual: 'book',
      itemNameFr: 'Carnet de levain',
      itemNameEn: 'Sourdough Recipe Ledger',
      itemDescFr: 'Un vieux carnet taché de farine contenant les recettes secrètes du fournil.',
      itemDescEn: 'A flour-dusted notebook filled with generations of bakery recipes.',
      titleFr: 'Le carnet du fournil',
      titleEn: 'The Lost Recipe Ledger',
      pitchFr: (dir, dist, village) =>
        `En cueillant des herbes hors de ${village}, j’ai laissé tomber mon carnet de levain vers le ${dir}, à environ ${dist} mètres. Si vous me le rapportez, je vous récompenserai généreusement.`,
      pitchEn: (dir, dist, village) =>
        `I dropped my sourdough recipe ledger while gathering herbs outside ${village}, roughly ${dist} meters to the ${dir}. Bring it back to me and I will gladly pay you in gold.`,
      turnInFr: 'Mon carnet ! Toutes les recettes de ma grand-mère sont intactes. Tenez, voici vos pièces d’or !',
      turnInEn: 'My ledger! Every last recipe is still intact. Here are your gold coins, with all my thanks!',
      baseGold: 22,
    },
    {
      visual: 'basket',
      itemNameFr: 'Panier de blé doré',
      itemNameEn: 'Golden Grain Basket',
      itemDescFr: 'Un panier d’osier rempli d’épis fraîchement triés et recouvert d’un linge.',
      itemDescEn: 'A woven wicker basket brimming with carefully sorted golden grain.',
      titleFr: 'Le panier oublié',
      titleEn: 'The Forgotten Grain Basket',
      pitchFr: (dir, dist, village) =>
        `Un coup de vent a fait peur à mon mulet aux abords de ${village} et mon panier de blé doré est resté au ${dir}, à près de ${dist} m. Pourriez-vous aller le chercher pour moi ?`,
      pitchEn: (dir, dist, village) =>
        `My mule got spooked on the edge of ${village} and I left my basket of golden grain about ${dist}m to the ${dir}. Could you fetch it back for me?`,
      turnInFr: 'Ah, merveilleux ! La fournée de demain est sauvée. Prenez ces pièces d’or pour votre peine.',
      turnInEn: 'Splendid! Tomorrow’s bake is saved. Please take these gold coins for your trouble.',
      baseGold: 20,
    },
  ],
  blacksmith: [
    {
      visual: 'tool',
      itemNameFr: 'Marteau de forge gravé',
      itemNameEn: 'Engraved Forging Hammer',
      itemDescFr: 'Un marteau en fer trempé au manche de chêne poli par des années de travail.',
      itemDescEn: 'A tempered iron hammer with an oak handle worn smooth by years at the anvil.',
      titleFr: 'Le marteau égaré',
      titleEn: 'The Missing Forging Hammer',
      pitchFr: (dir, dist, village) =>
        `J’étais parti réparer une borne près de ${village} et j’ai égaré mon marteau de forge vers le ${dir}, à environ ${dist} mètres. Rapportez-le-moi et je vous paierai en or.`,
      pitchEn: (dir, dist, village) =>
        `I went out to mend a wagon wheel near ${village} and misplaced my best forging hammer about ${dist} meters ${dir}. Bring it back and the gold is yours.`,
      turnInFr: 'Par l’enclume, le voilà ! Aucun autre marteau n’a cet équilibre. Voici votre récompense en or.',
      turnInEn: 'By the anvil, you found it! No other hammer balances quite like this. Here is your gold.',
      baseGold: 26,
    },
    {
      visual: 'pouch',
      itemNameFr: 'Bourse de rivets en bronze',
      itemNameEn: 'Pouch of Bronze Rivets',
      itemDescFr: 'Une lourde sacoche en cuir remplie de rivets et de clous finement forgés.',
      itemDescEn: 'A heavy stitched leather pouch clinking with finely forged bronze rivets.',
      titleFr: 'Les rivets perdus',
      titleEn: 'Lost Bronze Rivets',
      pitchFr: (dir, dist) =>
        `Ma bourse de rivets en bronze s’est détachée de ma ceinture au ${dir}, à quelque ${dist} mètres d’ici. Si vous la retrouvez, rapportez-la-moi vite.`,
      pitchEn: (dir, dist) =>
        `My pouch of bronze rivets slipped off my belt roughly ${dist} meters to the ${dir}. If you spot it in the grass, bring it right back to me.`,
      turnInFr: 'Beau travail ! J’en avais grand besoin pour ferrer les chariots. Tenez, de bonnes pièces d’or.',
      turnInEn: 'Fine work! I needed these badly for the wagon rims. Take these gold coins.',
      baseGold: 24,
    },
  ],
  farmer: [
    {
      visual: 'tool',
      itemNameFr: 'Faucille en acier clair',
      itemNameEn: 'Brightsteel Sickle',
      itemDescFr: 'Une faucille bien affûtée utilisée pour moissonner le blé mûr.',
      itemDescEn: 'A sharply honed crescent sickle used for harvesting ripe wheat.',
      titleFr: 'La faucille dans les prés',
      titleEn: 'The Lost Harvest Sickle',
      pitchFr: (dir, dist, village) =>
        `En rentrant des champs autour de ${village}, j’ai posé ma faucille vers le ${dir}, à environ ${dist} mètres, et impossible de remettre la main dessus. Pouvez-vous me la rapporter ?`,
      pitchEn: (dir, dist, village) =>
        `Walking back from the fields outside ${village}, I set down my sickle about ${dist} meters to the ${dir} and lost sight of it. Could you bring it back to me?`,
      turnInFr: 'Ah, quel soulagement ! Je vais pouvoir reprendre la moisson dès l’aube. Voici votre or !',
      turnInEn: 'What a relief! Now I can get back to the harvest at dawn. Here is your gold!',
      baseGold: 18,
    },
    {
      visual: 'pouch',
      itemNameFr: 'Sac de semences rares',
      itemNameEn: 'Sack of Heirloom Seeds',
      itemDescFr: 'Un petit sac de toile noué d’une ficelle rouge contenant des graines de choix.',
      itemDescEn: 'A linen sack tied with crimson twine, holding prized heirloom seeds.',
      titleFr: 'Les semences égarées',
      titleEn: 'The Misplaced Seed Sack',
      pitchFr: (dir, dist) =>
        `Mon sac de semences rares est tombé de la charrette au ${dir}, à environ ${dist} mètres. Rapportez-le-moi avant que les oiseaux ne le trouvent !`,
      pitchEn: (dir, dist) =>
        `My sack of heirloom seeds tumbled off the cart about ${dist} meters to the ${dir}. Please fetch it back before the birds get to it!`,
      turnInFr: 'Pas une seule graine de perdue ! Vous avez l’œil vif, voyageur. Prenez ces pièces d’or.',
      turnInEn: 'Not a single seed spilled! You have sharp eyes, traveler. Take these gold coins.',
      baseGold: 21,
    },
  ],
  carpenter: [
    {
      visual: 'tool',
      itemNameFr: 'Ciseau à bois de maître',
      itemNameEn: 'Master Carving Chisel',
      itemDescFr: 'Un ciseau à bois au manche de noyer, précieux pour les charpentes fines.',
      itemDescEn: 'A walnut-handled wood chisel prized for fine timber joinery.',
      titleFr: 'Le ciseau du charpentier',
      titleEn: 'The Carpenter’s Chisel',
      pitchFr: (dir, dist, village) =>
        `En repérant de beaux troncs près de ${village}, j’ai oublié mon ciseau à bois au ${dir}, à près de ${dist} mètres. Rapportez-le-moi et je vous paierai bien.`,
      pitchEn: (dir, dist, village) =>
        `While scouting timber outside ${village}, I left my carving chisel roughly ${dist} meters to the ${dir}. Fetch it back for me and I will pay well.`,
      turnInFr: 'Exactement ce qu’il me manquait pour finir mes poutres ! Tenez, vos pièces d’or.',
      turnInEn: 'Just what I needed to finish my rafters! Here are your gold coins.',
      baseGold: 23,
    },
    {
      visual: 'book',
      itemNameFr: 'Plan de charpente roulé',
      itemNameEn: 'Rolled Timber Blueprint',
      itemDescFr: 'Un parchemin d’architecture soigneusement dessiné à l’encre brune.',
      itemDescEn: 'Carefully inked architectural joinery plans bound with a leather strap.',
      titleFr: 'Les plans envolés',
      titleEn: 'The Windblown Blueprints',
      pitchFr: (dir, dist) =>
        `Une rafale a emporté mes plans de charpente vers le ${dir}, à quelque ${dist} mètres hors du bourg. Pourriez-vous me les retrouver ?`,
      pitchEn: (dir, dist) =>
        `A gust of wind carried my timber blueprints roughly ${dist} meters to the ${dir}. Could you track them down and bring them back?`,
      turnInFr: 'Mes plans sont sains et saufs ! Merci mille fois, voici votre bourse d’or.',
      turnInEn: 'My plans are safe and sound! Thank you kindly—here is your pouch of gold.',
      baseGold: 25,
    },
  ],
  fishmonger: [
    {
      visual: 'lantern',
      itemNameFr: 'Lanterne de quai en laiton',
      itemNameEn: 'Brass Pier Lantern',
      itemDescFr: 'Une lanterne étanche en laiton qui guide les barques au petit matin.',
      itemDescEn: 'A sturdy stormproof brass lantern used to guide skiffs in the dawn mist.',
      titleFr: 'La lanterne du pêcheur',
      titleEn: 'The Fisherman’s Lantern',
      pitchFr: (dir, dist, village) =>
        `J’ai posé ma lanterne de quai en marchant hors de ${village}, vers le ${dir}, à environ ${dist} mètres. Sans elle, difficile de sortir à l’aube !`,
      pitchEn: (dir, dist, village) =>
        `I set my brass pier lantern down while walking outside ${village}, roughly ${dist} meters ${dir}. I cannot launch at dawn without it!`,
      turnInFr: 'Elle brille encore comme au premier jour ! Voici de l’or bien mérité.',
      turnInEn: 'Still shines like new! Here is some well-earned gold.',
      baseGold: 22,
    },
    {
      visual: 'basket',
      itemNameFr: 'Nasse et boîte d’appâts',
      itemNameEn: 'Wicker Tackle Basket',
      itemDescFr: 'Un petit panier contenant des hameçons en cuivre et des lignes tressées.',
      itemDescEn: 'A compact wicker basket stocked with copper hooks and braided lines.',
      titleFr: 'La boîte d’appâts perdue',
      titleEn: 'The Lost Tackle Basket',
      pitchFr: (dir, dist) =>
        `J’ai égaré ma boîte d’appâts au ${dir}, à environ ${dist} mètres. Si vous la ramassez et me la rapportez, je vous offre de l’or.`,
      pitchEn: (dir, dist) =>
        `I misplaced my wicker tackle basket about ${dist} meters to the ${dir}. Pick it up and bring it back, and I will pay you in gold.`,
      turnInFr: 'Parfait, mes meilleurs hameçons sont tous là ! Tenez, ces pièces sont à vous.',
      turnInEn: 'All my best hooks are still inside! Here, these gold coins are yours.',
      baseGold: 20,
    },
  ],
  priest: [
    {
      visual: 'book',
      itemNameFr: 'Psautier enluminé',
      itemNameEn: 'Illuminated Prayer Book',
      itemDescFr: 'Un recueil relié de cuir sombre orné d’un fermoir en laiton doré.',
      itemDescEn: 'A leather-bound prayer book clasped with gleaming brass fittings.',
      titleFr: 'Le psautier oublié',
      titleEn: 'The Lost Prayer Book',
      pitchFr: (dir, dist, village) =>
        `Lors de ma promenade de méditation près de ${village}, j’ai laissé mon psautier vers le ${dir}, à environ ${dist} mètres. Auriez-vous la bonté de me le rapporter ?`,
      pitchEn: (dir, dist, village) =>
        `During my morning walk outside ${village}, I left my prayer book roughly ${dist} meters to the ${dir}. Would you be so kind as to bring it back to me?`,
      turnInFr: 'Que votre route soit bénie, voyageur. Veuillez accepter cette offrande en pièces d’or.',
      turnInEn: 'Blessings upon your road, traveler. Please accept this gift of gold coins.',
      baseGold: 26,
    },
    {
      visual: 'locket',
      itemNameFr: 'Médaillon de la paroisse',
      itemNameEn: 'Parish Silver Locket',
      itemDescFr: 'Un coffret de velours renfermant un médaillon d’argent gravé d’un clocher.',
      itemDescEn: 'A velvet-lined box holding a silver locket engraved with a bell tower.',
      titleFr: 'Le médaillon du clocher',
      titleEn: 'The Bell-Tower Locket',
      pitchFr: (dir, dist) =>
        `Le petit coffret contenant notre médaillon de paroisse est tombé au ${dir}, à près de ${dist} mètres. Pourriez-vous le retrouver pour l’église ?`,
      pitchEn: (dir, dist) =>
        `The small box holding our parish locket fell out of my cloak about ${dist} meters ${dir}. Could you recover it for the church?`,
      turnInFr: 'Quel bonheur de le revoir entre nos mains ! Acceptez ces pièces d’or avec ma gratitude.',
      turnInEn: 'What joy to hold it safely again! Please take these gold coins with my gratitude.',
      baseGold: 28,
    },
  ],
  innkeeper: [
    {
      visual: 'key',
      itemNameFr: 'Clef de la cave en cuivre',
      itemNameEn: 'Brass Cellar Key',
      itemDescFr: 'Une grosse clef ouvragée attachée à un anneau de fer et un gland rouge.',
      itemDescEn: 'A hefty ornate brass key on an iron ring tied with a crimson tassel.',
      titleFr: 'La clef de la cave',
      titleEn: 'The Missing Cellar Key',
      pitchFr: (dir, dist, village) =>
        `Catastrophe ! J’ai perdu la clef de la cave de l’auberge en sortant de ${village}, vers le ${dir} à environ ${dist} mètres. Rapportez-la-moi vite !`,
      pitchEn: (dir, dist, village) =>
        `Disaster! I dropped the inn’s brass cellar key just outside ${village}, roughly ${dist} meters to the ${dir}. Please bring it back before evening!`,
      turnInFr: 'Vous sauvez la soirée à l’auberge ! Voici une belle poignée de pièces d’or.',
      turnInEn: 'You just saved tonight’s service at the inn! Here is a hearty handful of gold.',
      baseGold: 24,
    },
    {
      visual: 'basket',
      itemNameFr: 'Caisse d’épices parfumées',
      itemNameEn: 'Spiced Herb Basket',
      itemDescFr: 'Un panier tressé embaumant la cannelle, le thym et le miel sauvage.',
      itemDescEn: 'A woven basket fragrant with cinnamon, thyme, and wildflower honey.',
      titleFr: 'Les épices de l’auberge',
      titleEn: 'The Inn’s Spice Basket',
      pitchFr: (dir, dist) =>
        `Un fournisseur a laissé mon panier d’épices sur le bas-côté au ${dir}, à environ ${dist} mètres. Allez me le chercher et je vous récompenserai !`,
      pitchEn: (dir, dist) =>
        `A courier left my spice basket beside the trail roughly ${dist} meters to the ${dir}. Bring it here and I will reward you handsomely!`,
      turnInFr: 'Mmmh, cette odeur ! Le ragoût de ce soir sera inoubliable. Prenez ces pièces d’or.',
      turnInEn: 'Oh, that aroma! Tonight’s stew will be unforgettable. Take these gold coins.',
      baseGold: 22,
    },
  ],
  mayor: [
    {
      visual: 'locket',
      itemNameFr: 'Sceau municipal en or',
      itemNameEn: 'Gilded Town Signet',
      itemDescFr: 'L’écrin officiel renfermant le sceau gravé aux armes de la commune.',
      itemDescEn: 'An official velvet case containing the town’s engraved gilded signet.',
      titleFr: 'Le sceau du village',
      titleEn: 'The Lost Town Signet',
      pitchFr: (dir, dist, village) =>
        `C’est très embarrassant… j’ai égaré le sceau de ${village} lors d’une inspection au ${dir}, à quelque ${dist} mètres. Rapportez-le-moi discrètement contre de l’or.`,
      pitchEn: (dir, dist, village) =>
        `Rather embarrassing… I dropped the official signet of ${village} during a boundary walk about ${dist} meters ${dir}. Return it to me quietly and I will pay well.`,
      turnInFr: 'Remarquable discrétion et efficacité ! Voici votre récompense tirée du trésor communal.',
      turnInEn: 'Remarkable speed and discretion! Here is your reward from the town treasury.',
      baseGold: 32,
    },
    {
      visual: 'book',
      itemNameFr: 'Registre du cadastre',
      itemNameEn: 'Town Charter Ledger',
      itemDescFr: 'Un registre relié consignant les limites des champs et les noms des habitants.',
      itemDescEn: 'A bound civic ledger listing local borders, roads, and townsfolk.',
      titleFr: 'Le registre égaré',
      titleEn: 'The Missing Charter Ledger',
      pitchFr: (dir, dist) =>
        `Mon registre du cadastre a glissé de ma sacoche vers le ${dir}, à environ ${dist} mètres. Si vous me le rapportez, je vous offre une belle somme en or.`,
      pitchEn: (dir, dist) =>
        `My town charter ledger slipped from my satchel about ${dist} meters to the ${dir}. Bring it back to me and I will pay you in gold.`,
      turnInFr: 'Toutes les pages sont en ordre ! Merci pour votre aide, voici vos pièces d’or.',
      turnInEn: 'Every page is in order! Thank you for your service—here are your gold coins.',
      baseGold: 28,
    },
  ],
  merchant: [
    {
      visual: 'pouch',
      itemNameFr: 'Sacoche de marchandises',
      itemNameEn: 'Merchant Sample Satchel',
      itemDescFr: 'Une sacoche en cuir bouclée contenant des échantillons de soie et d’ambre.',
      itemDescEn: 'A buckled leather satchel packed with fine silk and amber trade samples.',
      titleFr: 'La sacoche du marchand',
      titleEn: 'The Merchant’s Satchel',
      pitchFr: (dir, dist, village) =>
        `En arrivant à ${village}, ma sacoche d’échantillons s’est décrochée vers le ${dir}, à environ ${dist} mètres. Rapportez-la-moi et je vous verse une prime en or !`,
      pitchEn: (dir, dist, village) =>
        `On my way into ${village}, my sample satchel came loose roughly ${dist} meters to the ${dir}. Bring it back and I will pay you a fine gold fee!`,
      turnInFr: 'Affaire conclue ! Rien ne manque à l’intérieur. Voici vos pièces d’or, rubis sur l’ongle.',
      turnInEn: 'Deal sealed! Not a single sample missing. Here is your gold in full.',
      baseGold: 28,
    },
    {
      visual: 'locket',
      itemNameFr: 'Coffret de balance en laiton',
      itemNameEn: 'Brass Assay Box',
      itemDescFr: 'Un coffret soigné renfermant les poids en laiton d’un négociant.',
      itemDescEn: 'A polished wooden case containing a trader’s precision brass weights.',
      titleFr: 'Les poids du négociant',
      titleEn: 'The Missing Assay Box',
      pitchFr: (dir, dist) =>
        `J’ai fait tomber mon coffret de balance au ${dir}, à près de ${dist} mètres. Sans lui, impossible de peser mes épices !`,
      pitchEn: (dir, dist) =>
        `I dropped my brass assay box about ${dist} meters to the ${dir}. I cannot weigh my goods without it!`,
      turnInFr: 'Vous êtes un voyageur précieux ! Tenez, voici votre récompense en or.',
      turnInEn: 'A dependable traveler indeed! Here is your gold reward.',
      baseGold: 26,
    },
  ],
  guard: [
    {
      visual: 'lantern',
      itemNameFr: 'Lanterne de ronde',
      itemNameEn: 'Watchman’s Patrol Lantern',
      itemDescFr: 'Une lanterne robuste en fer et laiton utilisée lors des rondes nocturnes.',
      itemDescEn: 'A rugged iron-and-brass lantern carried on evening perimeter patrols.',
      titleFr: 'La lanterne de garde',
      titleEn: 'The Patrol Lantern',
      pitchFr: (dir, dist, village) =>
        `Lors de ma ronde autour de ${village}, j’ai laissé ma lanterne de garde vers le ${dir}, à environ ${dist} mètres. Pouvez-vous aller la récupérer ?`,
      pitchEn: (dir, dist, village) =>
        `While patrolling the outskirts of ${village}, I left my watch lantern about ${dist} meters to the ${dir}. Could you retrieve it for me?`,
      turnInFr: 'Merci citoyen ! La ronde de cette nuit sera bien éclairée. Voici votre prime en or.',
      turnInEn: 'Thank you, traveler! Tonight’s watch will be well lit. Here is your gold.',
      baseGold: 24,
    },
    {
      visual: 'key',
      itemNameFr: 'Clef de la tour de guet',
      itemNameEn: 'Watchtower Gate Key',
      itemDescFr: 'Une lourde clef de fer ouvrant la réserve de la milice locale.',
      itemDescEn: 'A heavy iron key that unlocks the local watchtower supply room.',
      titleFr: 'La clef de la ronde',
      titleEn: 'The Watchtower Key',
      pitchFr: (dir, dist) =>
        `L’anneau de ma clef de guet a cédé vers le ${dir}, à environ ${dist} mètres. Si vous la retrouvez avant le capitaine, je vous donne de l’or !`,
      pitchEn: (dir, dist) =>
        `My watchtower key slipped off its ring roughly ${dist} meters ${dir}. Bring it back before the captain notices, and I’ll pay you in gold!`,
      turnInFr: 'Ouf, vous me sauvez la mise ! Tenez, prenez ces pièces d’or.',
      turnInEn: 'Phew, you saved my hide! Here, take these gold coins.',
      baseGold: 26,
    },
  ],
  explorer: [
    {
      visual: 'pouch',
      itemNameFr: 'Sacoche de boussole',
      itemNameEn: 'Surveyor’s Compass Pouch',
      itemDescFr: 'Une sacoche de cuir usée contenant une boussole et des croquis de relief.',
      itemDescEn: 'A weathered leather pouch holding a pocket compass and terrain sketches.',
      titleFr: 'La boussole égarée',
      titleEn: 'The Lost Compass Pouch',
      pitchFr: (dir, dist) =>
        `En cartographiant les alentours, j’ai perdu ma sacoche de boussole au ${dir}, à environ ${dist} mètres. Rapportez-la-moi et je partage mon or !`,
      pitchEn: (dir, dist) =>
        `While sketching the hills nearby, I lost my compass pouch about ${dist} meters to the ${dir}. Bring it back and I will share my gold!`,
      turnInFr: 'Ma fidèle boussole ! Bon vent sur les routes, voyageur, voici votre or.',
      turnInEn: 'My trusty compass! Fair roads ahead, traveler—here is your gold.',
      baseGold: 25,
    },
  ],
  villager: [
    {
      visual: 'locket',
      itemNameFr: 'Médaillon de famille',
      itemNameEn: 'Family Heirloom Locket',
      itemDescFr: 'Un petit coffret contenant un médaillon doré transmis de mère en fille.',
      itemDescEn: 'A small keepsake box holding a gilded locket cherished for generations.',
      titleFr: 'Le médaillon perdu',
      titleEn: 'The Lost Family Locket',
      pitchFr: (dir, dist, village) =>
        `J’ai perdu mon médaillon de famille en me promenant près de ${village}, vers le ${dir} à environ ${dist} mètres. Il compte énormément pour moi… pourriez-vous le retrouver ?`,
      pitchEn: (dir, dist, village) =>
        `I lost my family locket on a walk outside ${village}, about ${dist} meters to the ${dir}. It means the world to me—would you please look for it?`,
      turnInFr: 'Oh, merci infiniment ! Je pensais ne jamais le revoir. Acceptez ces pièces d’or de tout cœur.',
      turnInEn: 'Oh, thank you so much! I feared it was gone forever. Please take these gold coins with all my heart.',
      baseGold: 24,
    },
    {
      visual: 'basket',
      itemNameFr: 'Panier de pique-nique',
      itemNameEn: 'Wicker Picnic Basket',
      itemDescFr: 'Un joli panier en osier oublié lors d’une sortie champêtre.',
      itemDescEn: 'A charming woven wicker basket left behind after a countryside stroll.',
      titleFr: 'Le panier champêtre',
      titleEn: 'The Left-Behind Picnic Basket',
      pitchFr: (dir, dist, village) =>
        `Avec l’averse d’hier, j’ai couru rentrer à ${village} en oubliant mon panier en osier au ${dir}, à près de ${dist} mètres. Si vous me le rapportez, je vous offre de l’or !`,
      pitchEn: (dir, dist, village) =>
        `I hurried back to ${village} ahead of a cloudburst and left my wicker basket about ${dist} meters to the ${dir}. Bring it back and I will pay you in gold!`,
      turnInFr: 'Mon joli panier ! Vous êtes vraiment aimable. Voici vos pièces d’or !',
      turnInEn: 'My lovely basket! How kind of you. Here are your gold coins!',
      baseGold: 18,
    },
    {
      visual: 'lantern',
      itemNameFr: 'Petite lanterne de voyage',
      itemNameEn: 'Traveler’s Pocket Lantern',
      itemDescFr: 'Une petite lanterne en cuivre qui diffuse une douce lumière dorée.',
      itemDescEn: 'A compact copper lantern that casts a warm golden glow along dusk trails.',
      titleFr: 'La lanterne oubliée',
      titleEn: 'The Forgotten Lantern',
      pitchFr: (dir, dist) =>
        `J’ai posé ma petite lanterne en cueillant des baies au ${dir}, à environ ${dist} mètres d’ici. Pourriez-vous aller me la chercher ?`,
      pitchEn: (dir, dist) =>
        `I set down my little copper lantern while picking berries roughly ${dist} meters to the ${dir}. Could you go fetch it for me?`,
      turnInFr: 'Quelle chance que vous passiez par là ! Tenez, voici quelques pièces d’or.',
      turnInEn: 'How lucky you came by! Here, take these gold coins.',
      baseGold: 20,
    },
    {
      visual: 'key',
      itemNameFr: 'Clef du coffre de maison',
      itemNameEn: 'Cottage Chest Key',
      itemDescFr: 'Une clef en laiton patiné nouée à un ruban rouge.',
      itemDescEn: 'A weathered brass key tied to a bright red ribbon.',
      titleFr: 'La clef du coffre',
      titleEn: 'The Cottage Chest Key',
      pitchFr: (dir, dist) =>
        `J’ai fait tomber la clef de mon coffre en coupant à travers champ au ${dir}, à environ ${dist} mètres. Si vous la retrouvez, je vous récompense en or !`,
      pitchEn: (dir, dist) =>
        `I dropped my cottage chest key cutting across the meadow about ${dist} meters to the ${dir}. Find it for me and I’ll reward you with gold!`,
      turnInFr: 'Je vais enfin pouvoir rouvrir mon coffre ! Merci beaucoup, voici votre or.',
      turnInEn: 'Now I can finally open my chest again! Thank you kindly—here is your gold.',
      baseGold: 21,
    },
  ],
};

function hashString(seed: number, text: string): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function getCardinalFrenchWithArticle(cardinal: string): string {
  switch (cardinal) {
    case 'N':
      return 'nord';
    case 'NE':
      return 'nord-est';
    case 'E':
      return 'est';
    case 'SE':
      return 'sud-est';
    case 'S':
      return 'sud';
    case 'SO':
    case 'SW':
      return 'sud-ouest';
    case 'O':
    case 'W':
      return 'ouest';
    case 'NO':
    case 'NW':
      return 'nord-ouest';
    default:
      return cardinal.toLowerCase();
  }
}

function getCardinalEnglishWord(cardinal: string): string {
  switch (cardinal) {
    case 'N':
      return 'north';
    case 'NE':
      return 'northeast';
    case 'E':
      return 'east';
    case 'SE':
      return 'southeast';
    case 'S':
      return 'south';
    case 'SW':
      return 'southwest';
    case 'W':
      return 'west';
    case 'NW':
      return 'northwest';
    default:
      return cardinal.toLowerCase();
  }
}

/**
 * Picks a scenic, walkable dry ground spot NEAR the village (26m–96m from center,
 * cleanly outside buildings and steep cliffs) to place a villager's lost object.
 */
function findLostItemSpotNearVillage(
  lm: LandmarkDescriptor,
  worldGen: WorldGenerator,
  seedHash: number,
  avoidPoints: ReadonlyArray<{ x: number; z: number }>
): { x: number; y: number; z: number; biome: BiomeId } {
  const minR = Math.max(24, lm.radius + 12);
  const maxR = Math.min(98, Math.max(minR + 30, lm.radius + 52));
  const baseAngle = ((seedHash % 3600) / 3600) * Math.PI * 2;

  for (let attempt = 0; attempt < 40; attempt++) {
    const ang = baseAngle + attempt * 1.13;
    const rFrac = ((seedHash >> 4) + attempt * 7) % 11;
    const r = minR + (rFrac / 10) * (maxR - minR);
    const wx = Math.round(lm.centerX + Math.cos(ang) * r);
    const wz = Math.round(lm.centerZ + Math.sin(ang) * r);
    const px = wx + 0.5;
    const pz = wz + 0.5;

    const col = worldGen.sampleColumn(wx, wz);
    if (col.height <= SEA_LEVEL + 1) continue;

    // Ensure gentle accessible ground (no sheer cliff ledges or holes)
    const hN = worldGen.sampleColumn(wx, wz - 2).height;
    const hS = worldGen.sampleColumn(wx, wz + 2).height;
    const hE = worldGen.sampleColumn(wx + 2, wz).height;
    const hW = worldGen.sampleColumn(wx - 2, wz).height;
    const maxSlope = Math.max(
      Math.abs(hN - col.height),
      Math.abs(hS - col.height),
      Math.abs(hE - col.height),
      Math.abs(hW - col.height)
    );
    if (maxSlope > 2) continue;

    // Stay clear of village buildings & doorway corridors
    if (isPointInAnyDoorway(px, pz, lm.buildings, 1.8, 5.0)) continue;
    const hitsBuilding = lm.buildings.some((b) => {
      const foot = getBuildingFootprintBox(b, 3.0);
      return px >= foot.minX && px <= foot.maxX && pz >= foot.minZ && pz <= foot.maxZ;
    });
    if (hitsBuilding) continue;

    // Stay separated from other active lost items
    const tooClose = avoidPoints.some((p) => Math.hypot(px - p.x, pz - p.z) < 12);
    if (tooClose) continue;

    return {
      x: px,
      y: col.height + 1,
      z: pz,
      biome: col.biome,
    };
  }

  // Gentle fallback just outside the settlement radius
  for (let i = 0; i < 16; i++) {
    const ang = baseAngle + (i / 16) * Math.PI * 2;
    const wx = Math.round(lm.centerX + Math.cos(ang) * (lm.radius + 14));
    const wz = Math.round(lm.centerZ + Math.sin(ang) * (lm.radius + 14));
    const col = worldGen.sampleColumn(wx, wz);
    if (col.height > SEA_LEVEL + 1) {
      return { x: wx + 0.5, y: col.height + 1, z: wz + 0.5, biome: col.biome };
    }
  }

  const centerCol = worldGen.sampleColumn(lm.centerX, lm.centerZ);
  return {
    x: lm.centerX + 0.5,
    y: Math.max(SEA_LEVEL + 2, centerCol.height + 1),
    z: lm.centerZ + 0.5,
    biome: centerCol.biome,
  };
}

/**
 * Handcrafted offline Fetch Quest, Gold Purse & Basic Inventory system.
 * Designates 2 to 4 quest-giving villagers per 20 residents in every settlement,
 * places tangible lost objects near the village, tracks them in the player's inventory,
 * and pays out gold coins when physically returned to the villager.
 */
export class QuestSystem {
  private seed = 0;
  private activeQuests: QuestRecord[] = [];
  private pinnedQuestId: string | null = null;
  private completedCount = 0;
  private completedNpcIds = new Set<string>();
  private gold = STARTING_GOLD;
  private inventory: InventoryItem[] = [];
  private ownedGear = new Set<ShopItemId>();

  // Cache designated quest giver IDs per settlement landmarkId
  private readonly settlementGiversCache = new Map<string, Set<string>>();

  public loadForSeed(seed: number): void {
    this.seed = seed;
    this.activeQuests = [];
    this.pinnedQuestId = null;
    this.completedCount = 0;
    this.completedNpcIds = new Set<string>();
    this.gold = STARTING_GOLD;
    this.inventory = [];
    this.ownedGear = new Set<ShopItemId>();
    this.settlementGiversCache.clear();

    try {
      const raw = localStorage.getItem(this.storageKey(seed));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedQuestState>;
        if (Array.isArray(parsed.activeQuests)) {
          this.activeQuests = parsed.activeQuests
            .filter((q): q is QuestRecord => Boolean(q && q.taskType === 'fetch' && q.giverNpcId))
            .slice(0, MAX_ACTIVE_QUESTS);
        }
        if (typeof parsed.pinnedQuestId === 'string') {
          this.pinnedQuestId = parsed.pinnedQuestId;
        }
        if (typeof parsed.completedCount === 'number' && Number.isFinite(parsed.completedCount)) {
          this.completedCount = Math.max(0, Math.floor(parsed.completedCount));
        }
        if (Array.isArray(parsed.completedNpcIds)) {
          for (const id of parsed.completedNpcIds) {
            if (typeof id === 'string') this.completedNpcIds.add(id);
          }
        }
        if (Array.isArray(parsed.ownedGear)) {
          for (const g of parsed.ownedGear) {
            if (typeof g === 'string' && VALID_SHOP_IDS.has(g)) {
              this.ownedGear.add(g as ShopItemId);
            }
          }
        }
        if (typeof parsed.gold === 'number' && Number.isFinite(parsed.gold)) {
          this.gold = Math.max(0, Math.floor(parsed.gold));
        }
        if (Array.isArray(parsed.inventory)) {
          this.inventory = parsed.inventory.slice(0, this.getMaxInventorySlots());
        }
      }
    } catch {
      // Ignore storage access errors
    }

    // Ensure consistency: any active quest marked ready_to_turn_in must have its item in inventory
    for (const q of this.activeQuests) {
      const hasItem = this.hasQuestItemInInventory(q.id);
      if (q.itemCollected && !hasItem) {
        this.inventory.push(this.createInventoryItemForQuest(q));
      } else if (!q.itemCollected && hasItem) {
        q.itemCollected = true;
        q.status = 'ready_to_turn_in';
      }
    }

    this.ensureValidPin();
  }

  public getMaxInventorySlots(): number {
    return (
      MAX_INVENTORY_SLOTS +
      (this.ownedGear.has('satchel_upgrade') ? SATCHEL_UPGRADE_BONUS_SLOTS : 0)
    );
  }

  public hasGear(id: ShopItemId): boolean {
    return this.ownedGear.has(id);
  }

  public getOwnedGear(): ShopItemId[] {
    return Array.from(this.ownedGear);
  }

  public canAfford(amount: number): boolean {
    const cost = Math.max(0, Math.floor(amount));
    return this.gold >= cost;
  }

  public addGold(amount: number): number {
    const delta = Math.max(0, Math.floor(amount));
    if (delta > 0) {
      this.gold += delta;
      this.save();
    }
    return this.gold;
  }

  public spendGold(amount: number): boolean {
    const cost = Math.max(0, Math.floor(amount));
    if (this.gold < cost) return false;
    this.gold -= cost;
    this.save();
    return true;
  }

  public purchaseShopItem(
    itemId: ShopItemId,
    lang: Language
  ): {
    ok: boolean;
    reason?: 'already_owned' | 'insufficient_gold';
    item?: ShopItemDefinition;
    remainingGold: number;
  } {
    const def = getShopItemDef(itemId);
    if (this.ownedGear.has(itemId)) {
      return { ok: false, reason: 'already_owned', item: def, remainingGold: this.gold };
    }
    if (this.gold < def.priceGold) {
      return { ok: false, reason: 'insufficient_gold', item: def, remainingGold: this.gold };
    }

    this.gold -= def.priceGold;
    this.ownedGear.add(itemId);

    const gearInvId = `gear_${itemId}`;
    if (!this.inventory.some((i) => i.id === gearInvId)) {
      this.inventory.push({
        id: gearInvId,
        name: getLocalizedShopItemName(def, lang),
        description: getLocalizedShopItemDesc(def, lang),
        category: 'gear',
        visualKind: def.visualKind,
        quantity: 1,
        gearId: itemId,
        acquiredAt: Date.now(),
      });
    }

    this.save();
    return { ok: true, item: def, remainingGold: this.gold };
  }

  public relocalizeOwnedGear(lang: Language): void {
    let changed = false;
    for (const item of this.inventory) {
      if (item.category === 'gear' && item.gearId && VALID_SHOP_IDS.has(item.gearId)) {
        const def = getShopItemDef(item.gearId);
        const nextName = getLocalizedShopItemName(def, lang);
        const nextDesc = getLocalizedShopItemDesc(def, lang);
        if (item.name !== nextName || item.description !== nextDesc) {
          item.name = nextName;
          item.description = nextDesc;
          changed = true;
        }
      }
    }
    if (changed) this.save();
  }

  public getSnapshot(): QuestProgressSnapshot {
    return {
      activeQuests: this.activeQuests.map((q) => ({ ...q, target: { ...q.target } })),
      pinnedQuestId: this.pinnedQuestId,
      completedCount: this.completedCount,
      gold: this.gold,
      inventory: this.inventory.map((i) => ({ ...i })),
      maxInventorySlots: this.getMaxInventorySlots(),
      ownedGear: Array.from(this.ownedGear),
    };
  }

  public getActiveQuests(): readonly QuestRecord[] {
    return this.activeQuests;
  }

  public getPinnedQuestId(): string | null {
    return this.pinnedQuestId;
  }

  public getGold(): number {
    return this.gold;
  }

  public getInventory(): readonly InventoryItem[] {
    return this.inventory;
  }

  /**
   * Deterministically chooses between 2 and 4 quest givers per 20 villagers
   * in a settlement (scaled cleanly by total population, minimum 1 if inhabited).
   */
  public getSettlementQuestGiverIds(landmark: LandmarkDescriptor): Set<string> {
    const cached = this.settlementGiversCache.get(landmark.id);
    if (cached) return cached;

    const result = new Set<string>();
    const total = landmark.npcs.length;
    if (total === 0 || (landmark.kind !== 'village' && landmark.kind !== 'city' && landmark.kind !== 'farm' && landmark.kind !== 'castle')) {
      this.settlementGiversCache.set(landmark.id, result);
      return result;
    }

    const h = hashString(this.seed + 911, landmark.id);
    // Strictly 2, 3, or 4 quest givers per 20 villagers!
    const per20 = 2 + (h % 3);
    const minForPop = Math.max(1, Math.ceil((total * 2) / 20));
    const maxForPop = Math.max(minForPop, Math.min(total, Math.round((total * 4) / 20)));
    const targetCount = Math.min(
      total,
      Math.max(minForPop, Math.min(maxForPop, Math.round((total * per20) / 20)))
    );

    // Rank villagers deterministically; slightly deprioritize fishmongers so quest givers stay mostly ashore
    const candidates = landmark.npcs.map((spec, idx) => {
      const npcId = `${landmark.id}_npc_${idx}`;
      const scoreHash = hashString(this.seed + 2713, npcId) % 10000;
      const offshorePenalty = spec.role === 'fishmonger' ? 6000 : 0;
      return { npcId, score: scoreHash + offshorePenalty };
    });

    candidates.sort((a, b) => a.score - b.score);
    for (let i = 0; i < targetCount && i < candidates.length; i++) {
      result.add(candidates[i].npcId);
    }

    this.settlementGiversCache.set(landmark.id, result);
    return result;
  }

  /**
   * Returns the overhead 3D marker state (! or ?) for a given NPC.
   */
  public getNpcQuestMarker(npcId: string, landmark: LandmarkDescriptor): QuestMarkerState {
    const active = this.activeQuests.find((q) => q.giverNpcId === npcId);
    if (active) {
      if (active.itemCollected && this.hasQuestItemInInventory(active.id)) {
        return 'turn_in';
      }
      return 'in_progress';
    }

    if (this.completedNpcIds.has(npcId)) {
      return 'none';
    }

    const givers = this.getSettlementQuestGiverIds(landmark);
    if (givers.has(npcId)) {
      return 'available';
    }
    return 'none';
  }

  /**
   * Returns the active quest for this specific villager (either in_progress or ready_to_turn_in).
   */
  public getActiveQuestForNpc(npcId: string): QuestRecord | null {
    const found = this.activeQuests.find((q) => q.giverNpcId === npcId);
    return found ? { ...found, target: { ...found.target } } : null;
  }

  /**
   * Returns turn-in ready quests that belong STRICTLY to this specific NPC
   * AND whose lost item is genuinely in the player's inventory.
   */
  public getTurnInQuestsForNpc(npcId: string): QuestRecord[] {
    return this.activeQuests
      .filter(
        (q) =>
          q.giverNpcId === npcId &&
          q.status === 'ready_to_turn_in' &&
          q.itemCollected &&
          this.hasQuestItemInInventory(q.id)
      )
      .map((q) => ({ ...q, target: { ...q.target } }));
  }

  /**
   * Deterministically builds the handcrafted fetch quest offer for a designated quest-giver NPC.
   * Returns null if this villager is not a quest giver, already gave an active quest, or already completed theirs.
   */
  public getOfferForNpc(
    npc: NpcIdentity,
    landmark: LandmarkDescriptor,
    npcX: number,
    npcZ: number,
    worldGen: WorldGenerator,
    lang: Language
  ): QuestRecord | null {
    if (this.getNpcQuestMarker(npc.id, landmark) !== 'available') {
      return null;
    }

    const pool = ROLE_FETCH_TEMPLATES[npc.role] ?? ROLE_FETCH_TEMPLATES.villager;
    const h = hashString(this.seed + 4219, npc.id);
    const tpl = pool[h % pool.length];

    const avoid = this.activeQuests.map((q) => ({ x: q.target.x, z: q.target.z }));
    const spot = findLostItemSpotNearVillage(landmark, worldGen, h, avoid);

    const dist = Math.max(
      20,
      Math.round(Math.hypot(spot.x - landmark.centerX, spot.z - landmark.centerZ))
    );
    const deg =
      ((Math.atan2(spot.x - landmark.centerX, -(spot.z - landmark.centerZ)) * 180) / Math.PI +
        360) %
      360;
    const card = bearingToCardinal(deg, lang);
    const dirWord =
      lang === 'fr' ? getCardinalFrenchWithArticle(card) : getCardinalEnglishWord(card);
    const biomeLabel = translateBiome(spot.biome, lang);

    const itemName = lang === 'fr' ? tpl.itemNameFr : tpl.itemNameEn;
    const itemDescription = lang === 'fr' ? tpl.itemDescFr : tpl.itemDescEn;
    const title = lang === 'fr' ? tpl.titleFr : tpl.titleEn;
    const pitch =
      lang === 'fr'
        ? tpl.pitchFr(dirWord, dist, landmark.name, biomeLabel)
        : tpl.pitchEn(dirWord, dist, landmark.name, biomeLabel);
    const turnInText = lang === 'fr' ? tpl.turnInFr : tpl.turnInEn;
    const objectiveText =
      lang === 'fr'
        ? `Retrouver « ${itemName} » au ${dirWord} de ${landmark.name} (~${dist} m)`
        : `Find "${itemName}" ${dirWord} of ${landmark.name} (~${dist}m)`;

    // Scale gold reward gently with distance from village (18–45 gold)
    const distBonus = Math.round(Math.max(0, dist - 25) * 0.22);
    const rewardGold = Math.min(48, Math.max(15, tpl.baseGold + distBonus));

    return {
      id: `fetch_${npc.id}`,
      taskType: 'fetch',
      status: 'available',
      title,
      pitch,
      objectiveText,
      turnInText,
      itemName,
      itemDescription,
      itemVisual: tpl.visual,
      giverNpcId: npc.id,
      giverName: npc.name,
      giverRoleTitle: npc.roleTitle,
      giverSettlementId: landmark.id,
      giverSettlementName: landmark.name,
      giverX: Math.round(npcX * 10) / 10,
      giverZ: Math.round(npcZ * 10) / 10,
      target: {
        landmarkId: landmark.id,
        landmarkName: landmark.name,
        landmarkKind: landmark.kind,
        biome: spot.biome,
        x: spot.x,
        y: spot.y,
        z: spot.z,
      },
      itemCollected: false,
      rewardGold,
      createdAt: Date.now(),
    };
  }

  public acceptQuest(quest: QuestRecord): { ok: boolean; reason?: 'full' | 'duplicate' } {
    if (this.activeQuests.some((q) => q.id === quest.id || q.giverNpcId === quest.giverNpcId)) {
      return { ok: false, reason: 'duplicate' };
    }
    if (this.activeQuests.length >= MAX_ACTIVE_QUESTS) {
      return { ok: false, reason: 'full' };
    }
    const accepted: QuestRecord = {
      ...quest,
      status: 'active',
      itemCollected: false,
    };
    this.activeQuests.push(accepted);
    if (!this.pinnedQuestId) {
      this.pinnedQuestId = accepted.id;
    }
    this.save();
    return { ok: true };
  }

  public pinQuest(questId: string): void {
    if (this.activeQuests.some((q) => q.id === questId)) {
      this.pinnedQuestId = questId;
      this.save();
    }
  }

  public abandonQuest(questId: string): boolean {
    const idx = this.activeQuests.findIndex((q) => q.id === questId);
    if (idx === -1) return false;
    this.activeQuests.splice(idx, 1);
    // Remove the associated quest item from inventory if the player already picked it up
    this.inventory = this.inventory.filter((item) => item.questId !== questId);
    this.ensureValidPin();
    this.save();
    return true;
  }

  /**
   * Picks up a lost fetch quest object from the world and places it in the player's inventory.
   */
  public collectLostItem(questId: string): {
    ok: boolean;
    reason?: 'not_found' | 'already_collected' | 'inventory_full';
    quest?: QuestRecord;
    item?: InventoryItem;
  } {
    const q = this.activeQuests.find((item) => item.id === questId);
    if (!q) return { ok: false, reason: 'not_found' };
    if (q.itemCollected) return { ok: false, reason: 'already_collected' };
    if (this.inventory.length >= this.getMaxInventorySlots()) {
      return { ok: false, reason: 'inventory_full' };
    }

    const invItem = this.createInventoryItemForQuest(q);
    this.inventory.push(invItem);
    q.itemCollected = true;
    q.status = 'ready_to_turn_in';
    this.save();
    return { ok: true, quest: { ...q, target: { ...q.target } }, item: { ...invItem } };
  }

  /**
   * Turns in a fetch quest directly to its owning NPC:
   * verifies the lost item is in inventory, removes it, and awards gold coins!
   */
  public completeQuestWithNpc(
    questId: string,
    npcId: string
  ): { quest: QuestRecord; goldEarned: number; totalGold: number } | null {
    const idx = this.activeQuests.findIndex((q) => q.id === questId);
    if (idx === -1) return null;
    const quest = this.activeQuests[idx];
    if (quest.giverNpcId !== npcId) return null;
    if (!quest.itemCollected || !this.hasQuestItemInInventory(quest.id)) {
      return null;
    }

    // Physically hand over the lost item from the player's inventory
    this.inventory = this.inventory.filter((item) => item.questId !== quest.id);
    this.activeQuests.splice(idx, 1);

    quest.status = 'completed';
    quest.completedAt = Date.now();
    this.completedNpcIds.add(quest.giverNpcId);
    this.completedCount += 1;
    this.gold += quest.rewardGold;

    this.ensureValidPin();
    this.save();
    return {
      quest: { ...quest },
      goldEarned: quest.rewardGold,
      totalGold: this.gold,
    };
  }

  public addInventoryItem(item: Omit<InventoryItem, 'acquiredAt'>): boolean {
    if (item.category !== 'quest') {
      const existing = this.inventory.find(
        (i) => i.id === item.id && i.category === item.category
      );
      if (existing) {
        existing.quantity += Math.max(1, item.quantity);
        this.save();
        return true;
      }
    }
    if (this.inventory.length >= this.getMaxInventorySlots()) return false;
    this.inventory.push({
      ...item,
      quantity: Math.max(1, item.quantity),
      acquiredAt: Date.now(),
    });
    this.save();
    return true;
  }

  public removeInventoryItem(itemId: string, qty = 1): boolean {
    const idx = this.inventory.findIndex((i) => i.id === itemId);
    if (idx === -1) return false;
    const item = this.inventory[idx];
    if (item.category === 'quest') return false; // Quest items are removed via turn-in or abandon
    if (item.quantity > qty) {
      item.quantity -= qty;
    } else {
      this.inventory.splice(idx, 1);
    }
    this.save();
    return true;
  }

  public hasQuestItemInInventory(questId: string): boolean {
    return this.inventory.some((item) => item.questId === questId);
  }

  private createInventoryItemForQuest(q: QuestRecord): InventoryItem {
    return {
      id: `qitem_${q.id}`,
      name: q.itemName,
      description: q.itemDescription,
      category: 'quest',
      visualKind: q.itemVisual,
      quantity: 1,
      questId: q.id,
      ownerNpcId: q.giverNpcId,
      ownerName: q.giverName,
      ownerSettlementName: q.giverSettlementName,
      acquiredAt: Date.now(),
    };
  }

  private ensureValidPin(): void {
    if (
      this.pinnedQuestId &&
      this.activeQuests.some((q) => q.id === this.pinnedQuestId)
    ) {
      return;
    }
    this.pinnedQuestId = this.activeQuests[0]?.id ?? null;
  }

  private storageKey(seed: number): string {
    return `voxelverse_quests_v2_${seed}`;
  }

  private save(): void {
    try {
      const payload: PersistedQuestState = {
        activeQuests: this.activeQuests,
        pinnedQuestId: this.pinnedQuestId,
        completedCount: this.completedCount,
        completedNpcIds: Array.from(this.completedNpcIds),
        gold: this.gold,
        inventory: this.inventory,
        ownedGear: Array.from(this.ownedGear),
      };
      localStorage.setItem(this.storageKey(this.seed), JSON.stringify(payload));
    } catch {
      // Ignore storage access errors
    }
  }
}
