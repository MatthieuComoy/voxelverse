import { BiomeId } from '../types';

export type WildlifeKind =
  // Herbivores (16)
  | 'sheep'
  | 'cow'
  | 'deer'
  | 'sakura_deer'
  | 'rabbit'
  | 'boar'
  | 'goat'
  | 'crab'
  | 'tortoise'
  | 'gazelle'
  | 'camel'
  | 'parrot'
  | 'monkey'
  | 'reindeer'
  | 'zebra'
  | 'yak'
  | 'panda'
  // Carnivores (12)
  | 'fox'
  | 'arctic_fox'
  | 'fennec_fox'
  | 'wolf'
  | 'tiger'
  | 'polar_bear'
  | 'brown_bear'
  | 'lion'
  | 'hyena'
  | 'jackal'
  | 'lynx'
  | 'jaguar'
  | 'snow_leopard'
  | 'crocodile';

export type WildlifeDiet = 'herbivore' | 'carnivore';
export type WildlifeFoodType = 'grass' | 'fruit' | 'meat';

export interface WildlifeSpeciesProfile {
  kind: WildlifeKind;
  diet: WildlifeDiet;
  foodType: WildlifeFoodType;
  /** Scale multiplier calibrated against the 1.985m player for realistic relative proportions */
  scale: number;
  baseSpeed: number;
  sprintMult: number;
  radius: number;
  /** Approximate standing height (m) after scale, used for Zzz particle anchor */
  bodyHeight: number;
  /** Downward body offset (m) when curled up sleeping */
  sleepDrop: number;
  /** Relative size/power tier (1..10): predators hunt prey <= strength + 1 and yield to larger predators */
  strength: number;
  herdRange: [number, number];
  skittish: boolean;
}

/**
 * Authoritative proportions & ecological profiles for every wildlife species,
 * rigorously calibrated against the 1.985m traveler and across all species.
 */
export const WILDLIFE_SPECIES: Record<WildlifeKind, WildlifeSpeciesProfile> = {
  // --- HERBIVORES ---
  camel: {
    kind: 'camel',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.3, // ~2.84m towering desert dromedary (hump ~2.20m)
    baseSpeed: 1.75,
    sprintMult: 1.45,
    radius: 1.08,
    bodyHeight: 2.84,
    sleepDrop: 0.62,
    strength: 8,
    herdRange: [2, 3],
    skittish: false,
  },
  reindeer: {
    kind: 'reindeer',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.24, // ~2.64m with antlers (back ~1.40m)
    baseSpeed: 2.25,
    sprintMult: 1.6,
    radius: 0.88,
    bodyHeight: 2.64,
    sleepDrop: 0.5,
    strength: 6,
    herdRange: [2, 4],
    skittish: true,
  },
  deer: {
    kind: 'deer',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.2, // ~2.48m with antlers (back ~1.28m)
    baseSpeed: 2.35,
    sprintMult: 1.65,
    radius: 0.82,
    bodyHeight: 2.48,
    sleepDrop: 0.48,
    strength: 5,
    herdRange: [2, 3],
    skittish: true,
  },
  sakura_deer: {
    kind: 'sakura_deer',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 1.2, // ~2.48m with blossom antlers
    baseSpeed: 2.25,
    sprintMult: 1.6,
    radius: 0.82,
    bodyHeight: 2.48,
    sleepDrop: 0.48,
    strength: 5,
    herdRange: [2, 3],
    skittish: true,
  },
  yak: {
    kind: 'yak',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.34, // ~2.05m shaggy highland beast (hump ~1.85m)
    baseSpeed: 1.55,
    sprintMult: 1.4,
    radius: 1.08,
    bodyHeight: 2.05,
    sleepDrop: 0.48,
    strength: 8,
    herdRange: [2, 3],
    skittish: false,
  },
  gazelle: {
    kind: 'gazelle',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.08, // ~2.06m slender antelope with tall horns (back ~1.12m)
    baseSpeed: 2.95,
    sprintMult: 1.72,
    radius: 0.68,
    bodyHeight: 2.06,
    sleepDrop: 0.42,
    strength: 4,
    herdRange: [2, 4],
    skittish: true,
  },
  zebra: {
    kind: 'zebra',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.24, // ~2.25m horse-sized zebra (withers ~1.48m)
    baseSpeed: 2.55,
    sprintMult: 1.65,
    radius: 0.95,
    bodyHeight: 2.25,
    sleepDrop: 0.46,
    strength: 6,
    herdRange: [2, 4],
    skittish: true,
  },
  cow: {
    kind: 'cow',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.28, // ~1.92m broad meadow cow (back ~1.50m)
    baseSpeed: 1.45,
    sprintMult: 1.45,
    radius: 0.98,
    bodyHeight: 1.92,
    sleepDrop: 0.44,
    strength: 6,
    herdRange: [2, 4],
    skittish: false,
  },
  panda: {
    kind: 'panda',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 1.3, // ~1.75m plump blossom bear
    baseSpeed: 1.4,
    sprintMult: 1.38,
    radius: 0.94,
    bodyHeight: 1.75,
    sleepDrop: 0.4,
    strength: 6,
    herdRange: [1, 2],
    skittish: false,
  },
  goat: {
    kind: 'goat',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.14, // ~1.67m mountain goat (back ~1.10m)
    baseSpeed: 1.95,
    sprintMult: 1.55,
    radius: 0.7,
    bodyHeight: 1.67,
    sleepDrop: 0.36,
    strength: 4,
    herdRange: [2, 3],
    skittish: true,
  },
  sheep: {
    kind: 'sheep',
    diet: 'herbivore',
    foodType: 'grass',
    scale: 1.34, // ~1.30m full-sized fluffy sheep (back ~1.10m)
    baseSpeed: 1.45,
    sprintMult: 1.5,
    radius: 0.76,
    bodyHeight: 1.3,
    sleepDrop: 0.3,
    strength: 3,
    herdRange: [2, 4],
    skittish: true,
  },
  boar: {
    kind: 'boar',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 1.48, // ~1.25m stocky wild boar
    baseSpeed: 1.95,
    sprintMult: 1.55,
    radius: 0.8,
    bodyHeight: 1.25,
    sleepDrop: 0.3,
    strength: 5,
    herdRange: [2, 3],
    skittish: false,
  },
  monkey: {
    kind: 'monkey',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 1.18, // ~1.25m agile jungle monkey
    baseSpeed: 2.55,
    sprintMult: 1.62,
    radius: 0.54,
    bodyHeight: 1.25,
    sleepDrop: 0.26,
    strength: 3,
    herdRange: [2, 4],
    skittish: true,
  },
  parrot: {
    kind: 'parrot',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 1.22, // ~0.76m vivid jungle macaw
    baseSpeed: 3.1,
    sprintMult: 1.45,
    radius: 0.45,
    bodyHeight: 0.76,
    sleepDrop: 0.0,
    strength: 1,
    herdRange: [2, 3],
    skittish: true,
  },
  tortoise: {
    kind: 'tortoise',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 1.62, // ~0.76m giant cozy land tortoise
    baseSpeed: 0.72,
    sprintMult: 1.25,
    radius: 0.72,
    bodyHeight: 0.76,
    sleepDrop: 0.15,
    strength: 4,
    herdRange: [2, 3],
    skittish: false,
  },
  rabbit: {
    kind: 'rabbit',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 0.92, // ~0.69m nimble hare (with tall ears)
    baseSpeed: 2.45,
    sprintMult: 1.7,
    radius: 0.38,
    bodyHeight: 0.69,
    sleepDrop: 0.15,
    strength: 1,
    herdRange: [2, 4],
    skittish: true,
  },
  crab: {
    kind: 'crab',
    diet: 'herbivore',
    foodType: 'fruit',
    scale: 1.36, // ~0.60m giant coastal crab
    baseSpeed: 1.4,
    sprintMult: 1.5,
    radius: 0.5,
    bodyHeight: 0.6,
    sleepDrop: 0.11,
    strength: 1,
    herdRange: [2, 4],
    skittish: true,
  },

  // --- CARNIVORES ---
  polar_bear: {
    kind: 'polar_bear',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.66, // ~2.13m massive arctic apex bear on all fours!
    baseSpeed: 2.15,
    sprintMult: 1.58,
    radius: 1.26,
    bodyHeight: 2.13,
    sleepDrop: 0.5,
    strength: 10,
    herdRange: [1, 1],
    skittish: false,
  },
  brown_bear: {
    kind: 'brown_bear',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.54, // ~2.12m massive forest/mountain grizzly!
    baseSpeed: 2.1,
    sprintMult: 1.56,
    radius: 1.18,
    bodyHeight: 2.12,
    sleepDrop: 0.46,
    strength: 9,
    herdRange: [1, 1],
    skittish: false,
  },
  lion: {
    kind: 'lion',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.4, // ~1.93m regal savanna apex cat (shoulder ~1.50m)
    baseSpeed: 2.55,
    sprintMult: 1.68,
    radius: 1.05,
    bodyHeight: 1.93,
    sleepDrop: 0.42,
    strength: 9,
    herdRange: [1, 2],
    skittish: false,
  },
  tiger: {
    kind: 'tiger',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.46, // ~1.69m powerful jungle tiger (L ~2.75m)
    baseSpeed: 2.75,
    sprintMult: 1.68,
    radius: 1.04,
    bodyHeight: 1.69,
    sleepDrop: 0.42,
    strength: 9,
    herdRange: [1, 1],
    skittish: false,
  },
  jaguar: {
    kind: 'jaguar',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.32, // ~1.53m sleek spotted jungle predator
    baseSpeed: 2.8,
    sprintMult: 1.7,
    radius: 0.94,
    bodyHeight: 1.53,
    sleepDrop: 0.36,
    strength: 7,
    herdRange: [1, 1],
    skittish: false,
  },
  snow_leopard: {
    kind: 'snow_leopard',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.28, // ~1.48m agile alpine predator
    baseSpeed: 2.85,
    sprintMult: 1.72,
    radius: 0.88,
    bodyHeight: 1.48,
    sleepDrop: 0.34,
    strength: 7,
    herdRange: [1, 1],
    skittish: false,
  },
  wolf: {
    kind: 'wolf',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.28, // ~1.44m strong timber wolf (shoulder ~1.05m)
    baseSpeed: 2.75,
    sprintMult: 1.68,
    radius: 0.76,
    bodyHeight: 1.44,
    sleepDrop: 0.34,
    strength: 6,
    herdRange: [1, 2],
    skittish: false,
  },
  hyena: {
    kind: 'hyena',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.14, // ~1.39m savanna pack hunter
    baseSpeed: 2.65,
    sprintMult: 1.62,
    radius: 0.7,
    bodyHeight: 1.39,
    sleepDrop: 0.3,
    strength: 5,
    herdRange: [1, 2],
    skittish: false,
  },
  lynx: {
    kind: 'lynx',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.1, // ~1.27m forest wildcat
    baseSpeed: 2.8,
    sprintMult: 1.68,
    radius: 0.6,
    bodyHeight: 1.27,
    sleepDrop: 0.28,
    strength: 5,
    herdRange: [1, 1],
    skittish: false,
  },
  jackal: {
    kind: 'jackal',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.2, // ~1.28m sleek desert canid
    baseSpeed: 2.85,
    sprintMult: 1.66,
    radius: 0.6,
    bodyHeight: 1.28,
    sleepDrop: 0.28,
    strength: 4,
    herdRange: [1, 2],
    skittish: false,
  },
  fox: {
    kind: 'fox',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.16, // ~1.05m woodland fox
    baseSpeed: 2.7,
    sprintMult: 1.65,
    radius: 0.55,
    bodyHeight: 1.05,
    sleepDrop: 0.25,
    strength: 3,
    herdRange: [1, 2],
    skittish: false,
  },
  arctic_fox: {
    kind: 'arctic_fox',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.16, // ~1.05m arctic fox
    baseSpeed: 2.75,
    sprintMult: 1.65,
    radius: 0.55,
    bodyHeight: 1.05,
    sleepDrop: 0.25,
    strength: 3,
    herdRange: [1, 2],
    skittish: false,
  },
  fennec_fox: {
    kind: 'fennec_fox',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 0.94, // ~0.97m smaller big-eared desert fox
    baseSpeed: 2.9,
    sprintMult: 1.65,
    radius: 0.46,
    bodyHeight: 0.97,
    sleepDrop: 0.2,
    strength: 2,
    herdRange: [1, 2],
    skittish: false,
  },
  crocodile: {
    kind: 'crocodile',
    diet: 'carnivore',
    foodType: 'meat',
    scale: 1.36, // ~0.72m tall, ~3.06m long armored reptile
    baseSpeed: 1.65,
    sprintMult: 1.78,
    radius: 1.08,
    bodyHeight: 0.72,
    sleepDrop: 0.14,
    strength: 8,
    herdRange: [1, 1],
    skittish: false,
  },
};

export interface BiomeWildlifeRoster {
  herbivores: WildlifeKind[];
  carnivores: WildlifeKind[];
}

/**
 * Every surface biome features 2 to 4 distinct herbivores AND 2 to 3 distinct carnivores
 * so every region sustains a lively, balanced predator-prey ecosystem.
 */
export const BIOME_WILDLIFE_ROSTER: Record<BiomeId, BiomeWildlifeRoster> = {
  [BiomeId.GRASSY_PLAINS]: {
    herbivores: ['sheep', 'cow', 'rabbit'],
    carnivores: ['fox', 'wolf'],
  },
  [BiomeId.DENSE_FOREST]: {
    herbivores: ['deer', 'boar', 'rabbit'],
    carnivores: ['wolf', 'fox', 'brown_bear'],
  },
  [BiomeId.AUTUMN_WOODS]: {
    herbivores: ['deer', 'boar', 'rabbit'],
    carnivores: ['fox', 'lynx', 'brown_bear'],
  },
  [BiomeId.PINE_TAIGA]: {
    herbivores: ['reindeer', 'deer', 'rabbit'],
    carnivores: ['wolf', 'lynx', 'brown_bear'],
  },
  [BiomeId.BLOSSOM_GROVE]: {
    herbivores: ['sakura_deer', 'panda', 'rabbit'],
    carnivores: ['fox', 'lynx'],
  },
  [BiomeId.SUNBAKED_SAVANNA]: {
    herbivores: ['gazelle', 'zebra', 'tortoise'],
    carnivores: ['lion', 'hyena', 'jackal'],
  },
  [BiomeId.GOLDEN_DESERT]: {
    herbivores: ['camel', 'gazelle', 'tortoise'],
    carnivores: ['fennec_fox', 'jackal', 'hyena'],
  },
  [BiomeId.TROPICAL_JUNGLE]: {
    herbivores: ['monkey', 'parrot', 'tortoise'],
    carnivores: ['tiger', 'jaguar', 'crocodile'],
  },
  [BiomeId.FROZEN_TUNDRA]: {
    herbivores: ['reindeer', 'yak', 'rabbit'],
    carnivores: ['polar_bear', 'wolf', 'arctic_fox'],
  },
  [BiomeId.RIVER_VALLEY]: {
    herbivores: ['deer', 'cow', 'tortoise', 'rabbit'],
    carnivores: ['crocodile', 'fox'],
  },
  [BiomeId.ROCKY_MOUNTAINS]: {
    herbivores: ['goat', 'yak'],
    carnivores: ['snow_leopard', 'wolf', 'brown_bear'],
  },
  [BiomeId.ALPINE_PEAKS]: {
    herbivores: ['goat', 'yak', 'rabbit'],
    carnivores: ['snow_leopard', 'arctic_fox', 'wolf'],
  },
  [BiomeId.COASTAL_SHORE]: {
    herbivores: ['crab', 'tortoise'],
    carnivores: ['fox', 'crocodile'],
  },
  [BiomeId.OPEN_SEA]: {
    herbivores: ['crab', 'tortoise'],
    carnivores: ['fox', 'crocodile'],
  },
  [BiomeId.CAVERN_DEPTHS]: {
    herbivores: ['rabbit', 'boar'],
    carnivores: ['fox', 'wolf'],
  },
};

export function canPredatorHuntPrey(predator: WildlifeKind, prey: WildlifeKind): boolean {
  const p = WILDLIFE_SPECIES[predator];
  const q = WILDLIFE_SPECIES[prey];
  if (p.diet !== 'carnivore' || q.diet !== 'herbivore') return false;
  // Flying parrots are safe from grounded heavy bears/crocs, caught mainly by nimble cats/foxes
  if (prey === 'parrot' && p.strength >= 8 && predator !== 'tiger') return false;
  // Predators only hunt prey within realistic size reach
  return q.strength <= p.strength + 1;
}
