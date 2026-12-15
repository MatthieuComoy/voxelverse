import { Language } from '../i18n';
import { ShopItemDefinition, ShopItemId } from '../types';

export const SHOP_CATALOG: readonly ShopItemDefinition[] = [
  {
    id: 'spyglass',
    group: 'exploration',
    priceGold: 30,
    visualKind: 'spyglass',
    hotkey: 'Z',
    nameEn: 'Brass Spyglass',
    nameFr: 'Longue-vue en laiton',
    perkEn: 'Optical zoom 2.2×–6× · Key Z',
    perkFr: 'Zoom optique 2,2× à 6× · Touche V',
    descriptionEn:
      'A telescoping brass lens to scout distant peaks, alpine waterfalls, and faraway towns on the horizon.',
    descriptionFr:
      'Une longue-vue télescopique en laiton pour observer les sommets, cascades et villages lointains à l’horizon.',
  },
  {
    id: 'glider',
    group: 'exploration',
    priceGold: 55,
    visualKind: 'glider',
    hotkey: 'G',
    nameEn: 'Canvas Hang Glider',
    nameFr: 'Planeur en toile',
    perkEn: 'Soar off ridges & cliffs · Key G',
    perkFr: 'Vol plané depuis les hauteurs · Touche G',
    descriptionEn:
      'A sturdy timber-framed wing that catches mountain updrafts so you can glide across entire valleys.',
    descriptionFr:
      'Une aile légère à armature de bois qui capte les courants ascendants pour survoler vallées et falaises.',
  },
  {
    id: 'boat',
    group: 'exploration',
    priceGold: 75,
    visualKind: 'boat',
    hotkey: 'B',
    nameEn: 'Folding Travel Skiff',
    nameFr: 'Barque de voyage',
    perkEn: 'Launch on any river, lake, or sea · Key B',
    perkFr: 'Mise à l’eau sur rivière, lac ou mer · Touche B',
    descriptionEn:
      'Your own collapsible wooden sailboat with oars and canvas sail, ready to launch from any shore.',
    descriptionFr:
      'Votre propre barque en bois avec rames et voile, prête à être mise à l’eau depuis n’importe quel rivage.',
  },
  {
    id: 'lantern_charm',
    group: 'upgrades',
    priceGold: 40,
    visualKind: 'lantern',
    nameEn: 'Wayfarer Lantern',
    nameFr: 'Lanterne de voyageur',
    perkEn: 'Warm light at night & in caves',
    perkFr: 'Halo chaleureux la nuit et en grotte',
    descriptionEn:
      'A windproof brass belt-lantern that automatically casts a warm golden halo through dark nights, storms, and caverns.',
    descriptionFr:
      'Une lanterne de ceinture à l’abri du vent qui éclaire automatiquement vos pas la nuit, sous l’orage et dans les grottes.',
  },
  {
    id: 'satchel_upgrade',
    group: 'upgrades',
    priceGold: 45,
    visualKind: 'satchel',
    nameEn: 'Reinforced Satchel',
    nameFr: 'Besace renforcée',
    perkEn: '+10 inventory slots (30 total)',
    perkFr: '+10 emplacements d’inventaire (30 au total)',
    descriptionEn:
      'Stitched saddle-leather compartments that expand your pack capacity for long expeditions and quests.',
    descriptionFr:
      'Une besace en cuir cousu main qui augmente la capacité de votre sac pour vos longues expéditions.',
  },
  {
    id: 'map_compass',
    group: 'upgrades',
    priceGold: 50,
    visualKind: 'compass',
    nameEn: "Cartographer's Compass",
    nameFr: 'Boussole de cartographe',
    perkEn: '+45% 3D atlas reveal radius',
    perkFr: '+45 % de rayon de découverte sur la carte 3D',
    descriptionEn:
      'A precision brass sighting compass that surveys a far wider stretch of terrain onto your 3D World Atlas as you roam.',
    descriptionFr:
      'Une boussole de visée de précision qui dévoile une bien plus grande étendue sur votre Atlas 3D à chaque pas.',
  },
  {
    id: 'swift_boots',
    group: 'upgrades',
    priceGold: 65,
    visualKind: 'boots',
    nameEn: 'Swift Wayfarer Boots',
    nameFr: 'Bottes de voyageur',
    perkEn: '+18% walking & sprinting speed',
    perkFr: '+18 % de vitesse de marche et de course',
    descriptionEn:
      'Supple, trail-softened leather boots built for covering country highways and mountain passes effortlessly.',
    descriptionFr:
      'Des bottes souples en cuir taillées pour parcourir les grandes routes et les cols de montagne sans effort.',
  },
];

export function getShopItemDef(id: ShopItemId): ShopItemDefinition {
  const found = SHOP_CATALOG.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Unknown shop item: ${id}`);
  }
  return found;
}

export function getLocalizedShopItemName(def: ShopItemDefinition, lang: Language): string {
  return lang === 'fr' ? def.nameFr : def.nameEn;
}

export function getLocalizedShopItemPerk(def: ShopItemDefinition, lang: Language): string {
  return lang === 'fr' ? def.perkFr : def.perkEn;
}

export function getLocalizedShopItemDesc(def: ShopItemDefinition, lang: Language): string {
  return lang === 'fr' ? def.descriptionFr : def.descriptionEn;
}
