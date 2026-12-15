import { CustomPaletteEntry, VoxelVolume } from './voxelVolumeMesher';

export interface CharacterAppearance {
  headStyle: number;      // 0..29 (30 distinct head silhouettes)
  hairStyle: number;      // 0..29 (30 distinct 3D micro-voxel hairstyles)
  eyeStyle: number;       // 0..29 (30 distinct eye / brow / eyewear designs)
  noseStyle: number;      // 0..29 (30 distinct nose / freckle / bridge designs)
  skinToneIdx: number;    // 0..11
  hairColorIdx: number;   // 0..15
  eyeColorIdx: number;    // 0..11
  outfitColorIdx: number; // 0..11
  scarfColorIdx: number;  // 0..9
}

export interface StyleOptionMeta {
  id: number;
  en: string;
  fr: string;
}

export const APPEARANCE_STORAGE_KEY = 'voxelverse_player_appearance_v1';

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  headStyle: 0,
  hairStyle: 0,
  eyeStyle: 0,
  noseStyle: 0,
  skinToneIdx: 2,
  hairColorIdx: 1,
  eyeColorIdx: 0,
  outfitColorIdx: 0,
  scarfColorIdx: 0,
};

export const SKIN_PALETTE: ReadonlyArray<{ hex: number; en: string; fr: string }> = [
  { hex: 0xfde2cd, en: 'Porcelain', fr: 'Porcelaine' },
  { hex: 0xf6d5b8, en: 'Ivory', fr: 'Ivoire' },
  { hex: 0xf2c8a0, en: 'Warm Peach', fr: 'Pêche dorée' },
  { hex: 0xebc098, en: 'Sunlit Sand', fr: 'Sable clair' },
  { hex: 0xe2b388, en: 'Honey', fr: 'Miel' },
  { hex: 0xd69f72, en: 'Amber Tan', fr: 'Hâlé ambré' },
  { hex: 0xc68e62, en: 'Caramel', fr: 'Caramel' },
  { hex: 0xb0764d, en: 'Cinnamon', fr: 'Cannelle' },
  { hex: 0x99613d, en: 'Bronze', fr: 'Bronze' },
  { hex: 0x7e4d30, en: 'Chestnut', fr: 'Châtaigne' },
  { hex: 0x623b24, en: 'Espresso', fr: 'Expresso' },
  { hex: 0x4b2c1b, en: 'Deep Umber', fr: 'Terre d’ombre' },
];

export const HAIR_PALETTE: ReadonlyArray<{ hex: number; en: string; fr: string }> = [
  { hex: 0x1e1a1a, en: 'Raven Black', fr: 'Noir corbeau' },
  { hex: 0x3f2718, en: 'Chestnut', fr: 'Châtain' },
  { hex: 0x5c3c24, en: 'Warm Brown', fr: 'Brun chaud' },
  { hex: 0x7c5a3c, en: 'Hazel', fr: 'Noisette' },
  { hex: 0x9c4824, en: 'Auburn', fr: 'Auburn' },
  { hex: 0xc45e29, en: 'Bright Ginger', fr: 'Roux vif' },
  { hex: 0xc9964c, en: 'Honey Blonde', fr: 'Blond miel' },
  { hex: 0xe6c87a, en: 'Sunlit Blonde', fr: 'Blond doré' },
  { hex: 0xeae4d8, en: 'Moonlight White', fr: 'Blanc lunaire' },
  { hex: 0xb8b2a6, en: 'Silver Mist', fr: 'Gris argenté' },
  { hex: 0x6a707a, en: 'Slate Ash', fr: 'Cendre ardoise' },
  { hex: 0x9e3a48, en: 'Berry Wine', fr: 'Bordeaux' },
  { hex: 0xd9849e, en: 'Sakura Pink', fr: 'Rose sakura' },
  { hex: 0x3b6e8c, en: 'Ocean Blue', fr: 'Bleu océan' },
  { hex: 0x3c7d5e, en: 'Forest Moss', fr: 'Vert mousse' },
  { hex: 0x6b528c, en: 'Twilight Plum', fr: 'Prune crépuscule' },
];

export const EYE_PALETTE: ReadonlyArray<{ hex: number; en: string; fr: string }> = [
  { hex: 0x181f2b, en: 'Midnight Ink', fr: 'Encre de nuit' },
  { hex: 0x3d281a, en: 'Warm Cocoa', fr: 'Cacao chaud' },
  { hex: 0x6b4724, en: 'Golden Hazel', fr: 'Noisette doré' },
  { hex: 0x2a5c3f, en: 'Forest Emerald', fr: 'Émeraude' },
  { hex: 0x2a567a, en: 'Deep Sapphire', fr: 'Saphir' },
  { hex: 0x4585b0, en: 'Sky Azure', fr: 'Azur clair' },
  { hex: 0x4f606e, en: 'Storm Gray', fr: 'Gris orage' },
  { hex: 0x6b4785, en: 'Amethyst', fr: 'Améthyste' },
  { hex: 0xa66524, en: 'Warm Amber', fr: 'Ambre' },
  { hex: 0x8f3440, en: 'Ruby Garnet', fr: 'Grenat' },
  { hex: 0x2a7a78, en: 'Sea Teal', fr: 'Sarcelle' },
  { hex: 0x5c7338, en: 'Olive Meadow', fr: 'Olive' },
];

export const OUTFIT_PALETTE: ReadonlyArray<{ hex: number; en: string; fr: string }> = [
  { hex: 0x257191, en: 'Explorer Teal', fr: 'Sarcelle voyageur' },
  { hex: 0x3d734f, en: 'Meadow Sage', fr: 'Sauge des prés' },
  { hex: 0xa64438, en: 'Autumn Terracotta', fr: 'Terre cuite' },
  { hex: 0x3f5e8c, en: 'Royal Cobalt', fr: 'Cobalt royal' },
  { hex: 0xb88635, en: 'Harvest Ochre', fr: 'Ocre moisson' },
  { hex: 0x6d527d, en: 'Heather Plum', fr: 'Prune bruyère' },
  { hex: 0x785a40, en: 'Woodland Bark', fr: 'Écorce forestière' },
  { hex: 0x4a5563, en: 'Alpine Slate', fr: 'Ardoise alpine' },
  { hex: 0xb86d7a, en: 'Blossom Rose', fr: 'Rose floraison' },
  { hex: 0x2f6e6b, en: 'Harbor Pine', fr: 'Pin marin' },
  { hex: 0xd4c3a3, en: 'Linen Cream', fr: 'Lin crème' },
  { hex: 0x5e7041, en: 'Mossy Olive', fr: 'Olive mousse' },
];

export const SCARF_PALETTE: ReadonlyArray<{ hex: number; en: string; fr: string }> = [
  { hex: 0xde4d33, en: 'Crimson', fr: 'Carmin' },
  { hex: 0xe3b14d, en: 'Marigold', fr: 'Souci doré' },
  { hex: 0x4c9a72, en: 'Clover', fr: 'Trèfle' },
  { hex: 0x4b87b8, en: 'Cornflower', fr: 'Bleuet' },
  { hex: 0xd9849e, en: 'Blossom', fr: 'Fleur de cerisier' },
  { hex: 0xf0e6d2, en: 'Cream Wool', fr: 'Laine crème' },
  { hex: 0x8b62a6, en: 'Lavender', fr: 'Lavande' },
  { hex: 0xd47a38, en: 'Cinnamon', fr: 'Cannelle' },
  { hex: 0x35404f, en: 'Charcoal', fr: 'Anthracite' },
  { hex: 0x2f8a88, en: 'Lagoon', fr: 'Lagon' },
];

// ============================================================================
// 30 DISTINCT HEAD SHAPES (0..29)
// ============================================================================
export const HEAD_STYLES: ReadonlyArray<StyleOptionMeta> = [
  { id: 0, en: 'Classic Balanced', fr: 'Classique équilibré' },
  { id: 1, en: 'Soft Round', fr: 'Rond doux' },
  { id: 2, en: 'Heroic Square', fr: 'Carré héroïque' },
  { id: 3, en: 'Graceful Oval', fr: 'Ovale gracieux' },
  { id: 4, en: 'Cozy Chubby', fr: 'Joues rondes' },
  { id: 5, en: 'Sharp V-Chin', fr: 'Menton en V' },
  { id: 6, en: 'Broad Jaw', fr: 'Mâchoire large' },
  { id: 7, en: 'Tall Slender', fr: 'Long élancé' },
  { id: 8, en: 'Petite Chibi', fr: 'Petit mignon' },
  { id: 9, en: 'Woodland Elf', fr: 'Elfe des bois' },
  { id: 10, en: 'High Elf Ears', fr: 'Grandes oreilles elfes' },
  { id: 11, en: 'Heart-Shaped', fr: 'Visage en cœur' },
  { id: 12, en: 'Diamond Cut', fr: 'Visage losange' },
  { id: 13, en: 'High Cheekbones', fr: 'Pommettes hautes' },
  { id: 14, en: 'Cleft Chin', fr: 'Menton à fossette' },
  { id: 15, en: 'Strong Brow', fr: 'Arcade marquée' },
  { id: 16, en: 'Fae Pointed', fr: 'Oreilles féeriques' },
  { id: 17, en: 'Rosy Youth', fr: 'Joues rosées' },
  { id: 18, en: 'Noble Narrow', fr: 'Fin et noble' },
  { id: 19, en: 'Sturdy Hearth', fr: 'Robuste et chaleureux' },
  { id: 20, en: 'Button Ears', fr: 'Petites oreilles' },
  { id: 21, en: 'Cheerful Ears', fr: 'Grandes oreilles' },
  { id: 22, en: 'Pear Soft', fr: 'Douceur poire' },
  { id: 23, en: 'Sculpted Jaw', fr: 'Mâchoire sculptée' },
  { id: 24, en: 'Sun-Freckled', fr: 'Taches de rousseur' },
  { id: 25, en: 'Tall Crown', fr: 'Front haut' },
  { id: 26, en: 'Compact Cozy', fr: 'Compact douillet' },
  { id: 27, en: 'Broad Smile Jaw', fr: 'Sourire large' },
  { id: 28, en: 'Angular Ranger', fr: 'Anguleux rôdeur' },
  { id: 29, en: 'Blushed Dimples', fr: 'Fossettes rosées' },
];

// ============================================================================
// 30 DISTINCT 3D MICRO-VOXEL HAIRSTYLES (0..29)
// ============================================================================
export const HAIR_STYLES: ReadonlyArray<StyleOptionMeta> = [
  { id: 0, en: 'Tousled Explorer', fr: 'Explorateur ébouriffé' },
  { id: 1, en: 'Neat Short Crop', fr: 'Coupe courte nette' },
  { id: 2, en: 'Side-Swept Fringe', fr: 'Mèche de côté' },
  { id: 3, en: 'Long Flowing Waves', fr: 'Longues vagues' },
  { id: 4, en: 'Twin Ribbon Braids', fr: 'Doubles tresses' },
  { id: 5, en: 'High Top Bun', fr: 'Chignon haut' },
  { id: 6, en: 'Classic Nape Chignon', fr: 'Chignon bas' },
  { id: 7, en: 'Curly Afro Puff', fr: 'Afro bouclé' },
  { id: 8, en: 'Spiky Adventurer', fr: 'Pointes aventurier' },
  { id: 9, en: 'Classic Bob', fr: 'Carré classique' },
  { id: 10, en: 'Asymmetric Bob', fr: 'Carré asymétrique' },
  { id: 11, en: 'High Ponytail', fr: 'Queue de cheval haute' },
  { id: 12, en: 'Twin Space Buns', fr: 'Doubles macarons' },
  { id: 13, en: 'Fluffy Twin Pigtails', fr: 'Couettes bouffantes' },
  { id: 14, en: 'Mohawk Crest', fr: 'Crête mohawk' },
  { id: 15, en: 'Undercut Quiff', fr: 'Banane undercut' },
  { id: 16, en: 'Curtain Middle Part', fr: 'Raie au milieu' },
  { id: 17, en: 'Curly Mop', fr: 'Boucles tombantes' },
  { id: 18, en: 'Long Straight Veil', fr: 'Long lisse' },
  { id: 19, en: 'Side Shoulder Braid', fr: 'Tresse sur l’épaule' },
  { id: 20, en: 'Pompadour Wave', fr: 'Vague pompadour' },
  { id: 21, en: 'Close Buzz Cut', fr: 'Coupe rasée' },
  { id: 22, en: 'Smooth Bald', fr: 'Crâne lisse' },
  { id: 23, en: 'Half-Up Topknot', fr: 'Demi-chignon' },
  { id: 24, en: 'Wild Forest Mane', fr: 'Crinière sauvage' },
  { id: 25, en: 'Layered Mullet', fr: 'Coupe mulet' },
  { id: 26, en: 'Braided Locs', fr: 'Locks tressées' },
  { id: 27, en: 'Crown Halo Braid', fr: 'Tresse couronne' },
  { id: 28, en: 'Messy Bedhead', fr: 'Ébouriffé matinal' },
  { id: 29, en: 'Flipped Sailor Bob', fr: 'Carré pointes relevées' },
];

// ============================================================================
// 30 DISTINCT EYE STYLES (0..29)
// ============================================================================
export const EYE_STYLES: ReadonlyArray<StyleOptionMeta> = [
  { id: 0, en: 'Classic Sparkle', fr: 'Éclat classique' },
  { id: 1, en: 'Gentle Soft', fr: 'Regard doux' },
  { id: 2, en: 'Wide Curious', fr: 'Grands yeux curieux' },
  { id: 3, en: 'Sleepy Relaxed', fr: 'Paupières calmes' },
  { id: 4, en: 'Determined Focus', fr: 'Regard déterminé' },
  { id: 5, en: 'Happy Smile Arc', fr: 'Yeux rieurs' },
  { id: 6, en: 'Playful Left Wink', fr: 'Clin d’œil gauche' },
  { id: 7, en: 'Playful Right Wink', fr: 'Clin d’œil droit' },
  { id: 8, en: 'Starry Shimmer', fr: 'Yeux étoilés' },
  { id: 9, en: 'Noble Almond', fr: 'Yeux en amande' },
  { id: 10, en: 'Bushy Warm Brows', fr: 'Sourcils broussailleux' },
  { id: 11, en: 'Arched Expressive', fr: 'Sourcils arqués' },
  { id: 12, en: 'Winged Lashes', fr: 'Cils recourbés' },
  { id: 13, en: 'Cute Tiny Dots', fr: 'Petits points mignons' },
  { id: 14, en: 'Shy Glance Left', fr: 'Regard timide gauche' },
  { id: 15, en: 'Sly Glance Right', fr: 'Regard malicieux droit' },
  { id: 16, en: 'Round Brass Glasses', fr: 'Lunettes rondes' },
  { id: 17, en: 'Scholar Square Glasses', fr: 'Lunettes carrées' },
  { id: 18, en: 'Golden Monocle', fr: 'Monocle doré' },
  { id: 19, en: 'Explorer Goggles', fr: 'Lunettes d’aviateur' },
  { id: 20, en: 'Ranger Eyepatch', fr: 'Cache-œil rôdeur' },
  { id: 21, en: 'Two-Tone Heterochromia', fr: 'Yeux vairons' },
  { id: 22, en: 'Serene Closed', fr: 'Yeux clos sereins' },
  { id: 23, en: 'Wide Surprised', fr: 'Regard étonné' },
  { id: 24, en: 'Cat-Eye Flick', fr: 'Œil de chat' },
  { id: 25, en: 'Sweet Downcast', fr: 'Regard tendre' },
  { id: 26, en: 'Knight Shadowed', fr: 'Regard de chevalier' },
  { id: 27, en: 'Rosy Gleam', fr: 'Éclat rosé' },
  { id: 28, en: 'Joyful Half-Moon', fr: 'Croissants joyeux' },
  { id: 29, en: 'Luminous Twin-Star', fr: 'Double étincelle' },
];

// ============================================================================
// 30 DISTINCT NOSE STYLES (0..29)
// ============================================================================
export const NOSE_STYLES: ReadonlyArray<StyleOptionMeta> = [
  { id: 0, en: 'Button Cute', fr: 'Petit bouton' },
  { id: 1, en: 'Classic Straight', fr: 'Droit classique' },
  { id: 2, en: 'Minimal Dot', fr: 'Point discret' },
  { id: 3, en: 'Broad Warm', fr: 'Large chaleureux' },
  { id: 4, en: 'Upturned Pixie', fr: 'En trompette' },
  { id: 5, en: 'Long Noble', fr: 'Long et noble' },
  { id: 6, en: 'Aquiline Curve', fr: 'Aquilin' },
  { id: 7, en: 'Pert Snub', fr: 'Court relevé' },
  { id: 8, en: 'Soft Flush', fr: 'Doux discret' },
  { id: 9, en: 'Plump Cozy', fr: 'Rond dodu' },
  { id: 10, en: 'Slender Ridge', fr: 'Arête fine' },
  { id: 11, en: 'Freckled Bridge', fr: 'Pont tacheté' },
  { id: 12, en: 'Rosy Sun-Kissed', fr: 'Bout rosé' },
  { id: 13, en: 'Bold Roman', fr: 'Romain prononcé' },
  { id: 14, en: 'Jovial Bulbous', fr: 'Rond jovial' },
  { id: 15, en: 'Sharp Pointed', fr: 'Pointu net' },
  { id: 16, en: 'Bandaged Explorer', fr: 'Pansement d’aventurier' },
  { id: 17, en: 'Ski-Slope', fr: 'Courbé doux' },
  { id: 18, en: 'Sculpted Nostrils', fr: 'Narines sculptées' },
  { id: 19, en: 'High Bridge', fr: 'Arête haute' },
  { id: 20, en: 'Low Chibi Button', fr: 'Bouton bas' },
  { id: 21, en: 'Triangle Wedge', fr: 'Triangulaire' },
  { id: 22, en: 'Twin Freckles', fr: 'Doubles taches' },
  { id: 23, en: 'Blush Bridge', fr: 'Rougeur douce' },
  { id: 24, en: 'Charming Tilt', fr: 'Légèrement incliné' },
  { id: 25, en: 'Regal Thin', fr: 'Fin royal' },
  { id: 26, en: 'Soft Cleft Tip', fr: 'Bout délicat' },
  { id: 27, en: 'Winter Frosty', fr: 'Nez rougi par l’hiver' },
  { id: 28, en: 'T-Bridge Brow', fr: 'Arête en T' },
  { id: 29, en: 'Feather Shadow', fr: 'Ombre légère' },
];

export function clampAppearance(raw: Partial<CharacterAppearance> | null | undefined): CharacterAppearance {
  const clamp = (v: unknown, max: number, fallback: number): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : fallback;
    return ((n % max) + max) % max;
  };
  return {
    headStyle: clamp(raw?.headStyle, HEAD_STYLES.length, DEFAULT_APPEARANCE.headStyle),
    hairStyle: clamp(raw?.hairStyle, HAIR_STYLES.length, DEFAULT_APPEARANCE.hairStyle),
    eyeStyle: clamp(raw?.eyeStyle, EYE_STYLES.length, DEFAULT_APPEARANCE.eyeStyle),
    noseStyle: clamp(raw?.noseStyle, NOSE_STYLES.length, DEFAULT_APPEARANCE.noseStyle),
    skinToneIdx: clamp(raw?.skinToneIdx, SKIN_PALETTE.length, DEFAULT_APPEARANCE.skinToneIdx),
    hairColorIdx: clamp(raw?.hairColorIdx, HAIR_PALETTE.length, DEFAULT_APPEARANCE.hairColorIdx),
    eyeColorIdx: clamp(raw?.eyeColorIdx, EYE_PALETTE.length, DEFAULT_APPEARANCE.eyeColorIdx),
    outfitColorIdx: clamp(raw?.outfitColorIdx, OUTFIT_PALETTE.length, DEFAULT_APPEARANCE.outfitColorIdx),
    scarfColorIdx: clamp(raw?.scarfColorIdx, SCARF_PALETTE.length, DEFAULT_APPEARANCE.scarfColorIdx),
  };
}

export function loadSavedAppearance(): { appearance: CharacterAppearance; hasSaved: boolean } {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CharacterAppearance>;
      return { appearance: clampAppearance(parsed), hasSaved: true };
    }
  } catch {
    // Ignore storage access errors
  }
  return { appearance: { ...DEFAULT_APPEARANCE }, hasSaved: false };
}

export function saveAppearance(appearance: CharacterAppearance): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(clampAppearance(appearance)));
  } catch {
    // Ignore storage access errors
  }
}

function seededPick(seed: number, salt: number, mod: number): number {
  const h = Math.imul((seed ^ (salt * 374761393)) >>> 0, 668265263);
  return ((h ^ (h >>> 13)) >>> 0) % mod;
}

export function generateRandomAppearance(seed: number, naturalHairOnly = false): CharacterAppearance {
  return {
    headStyle: seededPick(seed, 101, HEAD_STYLES.length),
    hairStyle: seededPick(seed, 102, HAIR_STYLES.length),
    eyeStyle: seededPick(seed, 103, EYE_STYLES.length),
    noseStyle: seededPick(seed, 104, NOSE_STYLES.length),
    skinToneIdx: seededPick(seed, 105, SKIN_PALETTE.length),
    hairColorIdx: seededPick(seed, 106, naturalHairOnly ? 11 : HAIR_PALETTE.length),
    eyeColorIdx: seededPick(seed, 107, EYE_PALETTE.length),
    outfitColorIdx: seededPick(seed, 108, OUTFIT_PALETTE.length),
    scarfColorIdx: seededPick(seed, 109, SCARF_PALETTE.length),
  };
}

export interface HeadPaletteSlots {
  skin: number;
  skinShade: number;
  skinNose: number;
  hair: number;
  hairHighlight: number;
  eye: number;
  eyeHighlight: number;
  eyeAlt: number;
  blush: number;
  accent: number;
  brass: number;
  darkFrame: number;
  cream: number;
}

/**
 * Sculpts a complete 16×16×16 micro-voxel character head with 30 distinct head silhouettes,
 * 30 distinct 3D hairstyles, 30 distinct eye/brow/eyewear styles, and 30 distinct nose styles.
 *
 * Coordinate convention inside the 16×16×16 volume (each voxel = MV = 0.0625m):
 *  - Center X = 7.5 (voxels 4..11 form standard 8-wide face; 3..12 for broader heads)
 *  - Base Y = 1 (allows chin/long hair to dip cleanly down to y = 0; top of skull at y = 8..9; hair crests up to y = 14)
 *  - Center Z = 7.5 (standard skull z = 4..11; front face surface at z = 11; protruding nose/brows/glasses at z = 12..13)
 */
export function sculptCharacterHead(
  hv: VoxelVolume,
  appearance: {
    headStyle: number;
    hairStyle: number;
    eyeStyle: number;
    noseStyle: number;
  },
  slots: HeadPaletteSlots,
  options?: {
    hasHatCoveringTop?: boolean;
    facialHair?: 'none' | 'mustache' | 'beard';
  }
): void {
  const hs = ((appearance.headStyle % 30) + 30) % 30;
  const hair = ((appearance.hairStyle % 30) + 30) % 30;
  const eye = ((appearance.eyeStyle % 30) + 30) % 30;
  const nose = ((appearance.noseStyle % 30) + 30) % 30;
  const {
    skin,
    skinShade,
    skinNose,
    hair: hairCol,
    hairHighlight,
    eye: eyeCol,
    eyeHighlight,
    eyeAlt,
    blush,
    accent,
    brass,
    darkFrame,
    cream,
  } = slots;

  // =========================================================================
  // 1. 30 DISTINCT HEAD SILHOUETTES (Jawline, Cheekbones, Forehead, Ears)
  // =========================================================================
  let x0 = 4;
  let x1 = 11;
  let y0 = 1;
  let y1 = 8;
  let z0 = 4;
  let z1 = 11;

  // Adjust core cranium proportions by headStyle
  if (hs === 7 || hs === 18 || hs === 25) {
    // Tall Slender / Noble Narrow / Tall Crown
    y1 = 9;
    if (hs === 18) {
      x0 = 5;
      x1 = 10;
    }
  } else if (hs === 8 || hs === 26) {
    // Petite Chibi / Compact Cozy
    y0 = 2;
    y1 = 8;
  } else if (hs === 6 || hs === 19 || hs === 27) {
    // Broad Jaw / Sturdy Hearth / Broad Smile
    x0 = 3;
    x1 = 12;
    y0 = 1;
    y1 = 8;
  } else if (hs === 4) {
    // Cozy Chubby
    x0 = 3;
    x1 = 12;
  }

  // Base cranium fill
  hv.fillBox(x0, y0, z0, x1, y1, z1, skin);

  // Sculpt head-specific silhouette carvings & cheek/chin contours
  switch (hs) {
    case 1: // Soft Round (chamfered all 4 front corners)
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      hv.set(x0, y1, z1, 0);
      hv.set(x1, y1, z1, 0);
      hv.set(x0, y0, z0, 0);
      hv.set(x1, y0, z0, 0);
      break;
    case 2: // Heroic Square (strong angular jaw + brow bevel)
      hv.fillBox(x0, y0, z1, x1, y0 + 1, z1, skin);
      hv.fillBox(x0, y0, z1, x0, y0, z1, skinShade);
      hv.fillBox(x1, y0, z1, x1, y0, z1, skinShade);
      break;
    case 3: // Graceful Oval (tapered chin & forehead)
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      hv.set(x0, y0, z0, 0);
      hv.set(x1, y0, z0, 0);
      hv.fillBox(x0 + 1, y0 - 1, z0 + 2, x1 - 1, y0 - 1, z1 - 1, skin);
      break;
    case 4: // Cozy Chubby (plump lower cheeks, softer temples)
      hv.fillBox(x0, y1 - 1, z0, x0, y1, z1, 0);
      hv.fillBox(x1, y1 - 1, z0, x1, y1, z1, 0);
      hv.set(x0 + 1, y0 + 1, z1, blush);
      hv.set(x1 - 1, y0 + 1, z1, blush);
      break;
    case 5: // Sharp V-Chin
      hv.fillBox(x0, y0, z0, x0, y0 + 1, z1, 0);
      hv.fillBox(x1, y0, z0, x1, y0 + 1, z1, 0);
      hv.fillBox(x0 + 1, y0, z1, x0 + 1, y0, z1, 0);
      hv.fillBox(x1 - 1, y0, z1, x1 - 1, y0, z1, 0);
      hv.fillBox(7, y0 - 1, z1 - 1, 8, y0 - 1, z1, skin);
      break;
    case 6: // Broad Jaw (tapered upper temples, sturdy lower jaw)
      hv.fillBox(x0, y0 + 3, z0, x0, y1, z1, 0);
      hv.fillBox(x1, y0 + 3, z0, x1, y1, z1, 0);
      break;
    case 8: // Petite Chibi (extra-cute compact rounded cheeks)
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      hv.set(x0 + 1, y0 + 1, z1, blush);
      hv.set(x1 - 1, y0 + 1, z1, blush);
      break;
    case 11: // Heart-Shaped (wide cheekbones, pointed delicate chin)
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      hv.set(x0, y0 + 1, z1, 0);
      hv.set(x1, y0 + 1, z1, 0);
      hv.fillBox(x0 - 1, y0 + 3, z0 + 2, x0 - 1, y0 + 5, z1 - 1, skin);
      hv.fillBox(x1 + 1, y0 + 3, z0 + 2, x1 + 1, y0 + 5, z1 - 1, skin);
      break;
    case 12: // Diamond Cut
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      hv.set(x0, y1, z1, 0);
      hv.set(x1, y1, z1, 0);
      hv.fillBox(x0 - 1, y0 + 2, z0 + 3, x0 - 1, y0 + 4, z1 - 1, skin);
      hv.fillBox(x1 + 1, y0 + 2, z0 + 3, x1 + 1, y0 + 4, z1 - 1, skin);
      break;
    case 13: // High Cheekbones
      hv.set(x0, y0 + 2, z1 + 1, skin);
      hv.set(x1, y0 + 2, z1 + 1, skin);
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      break;
    case 14: // Cleft Chin
      hv.fillBox(6, y0 - 1, z1 - 1, 9, y0 - 1, z1, skin);
      hv.set(7, y0, z1, skinShade);
      break;
    case 15: // Strong Brow
      hv.fillBox(x0 + 1, y0 + 5, z1 + 1, x1 - 1, y0 + 5, z1 + 1, skin);
      break;
    case 17: // Rosy Youth
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      hv.fillBox(x0 + 1, y0 + 1, z1, x0 + 2, y0 + 2, z1, blush);
      hv.fillBox(x1 - 2, y0 + 1, z1, x1 - 1, y0 + 2, z1, blush);
      break;
    case 19: // Sturdy Hearth (deep chin + warm round cheeks)
      hv.fillBox(x0 + 1, y0 - 1, z0 + 1, x1 - 1, y0 - 1, z1, skin);
      break;
    case 22: // Pear Soft (narrow upper, fuller lower jaw)
      hv.fillBox(x0, y1 - 2, z0, x0, y1, z1, 0);
      hv.fillBox(x1, y1 - 2, z0, x1, y1, z1, 0);
      hv.fillBox(x0 + 1, y1 - 2, z0, x1 - 1, y1, z1, skin);
      break;
    case 23: // Sculpted Jaw (defined side hollow + sharp chin)
      hv.set(x0, y0 + 1, z1, skinShade);
      hv.set(x1, y0 + 1, z1, skinShade);
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      break;
    case 24: // Sun-Freckled
      hv.set(x0 + 1, y0 + 2, z1, skinShade);
      hv.set(x0 + 2, y0 + 1, z1, skinShade);
      hv.set(x1 - 1, y0 + 2, z1, skinShade);
      hv.set(x1 - 2, y0 + 1, z1, skinShade);
      break;
    case 27: // Broad Smile Jaw
      hv.set(x0, y1, z1, 0);
      hv.set(x1, y1, z1, 0);
      hv.fillBox(6, y0 + 1, z1, 9, y0 + 1, z1, skinShade);
      break;
    case 28: // Angular Ranger
      hv.set(x0, y0, z1, 0);
      hv.set(x1, y0, z1, 0);
      hv.fillBox(x0 + 1, y0 + 5, z1 + 1, x0 + 2, y0 + 5, z1 + 1, skin);
      hv.fillBox(x1 - 2, y0 + 5, z1 + 1, x1 - 1, y0 + 5, z1 + 1, skin);
      break;
    case 29: // Blushed Dimples
      hv.set(x0 + 1, y0 + 2, z1, blush);
      hv.set(x1 - 1, y0 + 2, z1, blush);
      hv.set(x0 + 2, y0 + 1, z1, skinShade);
      hv.set(x1 - 2, y0 + 1, z1, skinShade);
      break;
    default:
      break;
  }

  // Sculpt Ears according to headStyle!
  const earL = Math.max(0, x0 - 1);
  const earR = Math.min(15, x1 + 1);
  const earY = y0 + 2;
  if (hs === 9) {
    // Woodland Elf pointed ears
    hv.fillBox(earL, earY, 7, earL, earY + 2, 8, skinShade);
    hv.set(Math.max(0, earL - 1), earY + 2, 7, skin);
    hv.fillBox(earR, earY, 7, earR, earY + 2, 8, skinShade);
    hv.set(Math.min(15, earR + 1), earY + 2, 7, skin);
  } else if (hs === 10) {
    // High Elf long swept ears!
    hv.fillBox(earL, earY + 1, 7, earL, earY + 2, 8, skinShade);
    hv.fillBox(Math.max(0, earL - 2), earY + 2, 6, Math.max(0, earL - 1), earY + 3, 7, skin);
    hv.fillBox(earR, earY + 1, 7, earR, earY + 2, 8, skinShade);
    hv.fillBox(Math.min(15, earR + 1), earY + 2, 6, Math.min(15, earR + 2), earY + 3, 7, skin);
  } else if (hs === 16) {
    // Fae angled upward ears
    hv.fillBox(earL, earY + 1, 7, earL, earY + 3, 8, skin);
    hv.set(Math.max(0, earL - 1), earY + 3, 7, blush);
    hv.fillBox(earR, earY + 1, 7, earR, earY + 3, 8, skin);
    hv.set(Math.min(15, earR + 1), earY + 3, 7, blush);
  } else if (hs === 20) {
    // Tiny Button Ears
    hv.set(earL, earY + 1, 7, skinShade);
    hv.set(earR, earY + 1, 7, skinShade);
  } else if (hs === 21) {
    // Cheerful Big Ears
    hv.fillBox(earL, earY, 6, earL, earY + 3, 8, skinShade);
    hv.set(earL, earY + 1, 8, blush);
    hv.fillBox(earR, earY, 6, earR, earY + 3, 8, skinShade);
    hv.set(earR, earY + 1, 8, blush);
  } else {
    // Standard cozy voxel ears
    hv.fillBox(earL, earY, 7, earL, earY + 2, 8, skinShade);
    hv.fillBox(earR, earY, 7, earR, earY + 2, 8, skinShade);
  }

  // Subtle cozy mouth pixel on select expressions (stays clean & timeless)
  const faceZ = z1;
  const eyeY = y0 + 3; // y = 4 (standard) or 5 (chibi)

  // =========================================================================
  // 2. 30 DISTINCT EYE STYLES (0..29)
  // =========================================================================
  const lx = 5; // left eye outer X (5..6)
  const rx = 9; // right eye inner X (9..10)

  const paintClassicEye = (ex: number, ey: number, col: number, sparkleLeft = true) => {
    hv.fillBox(ex, ey, faceZ, ex + 1, ey + 1, faceZ, col);
    hv.set(sparkleLeft ? ex : ex + 1, ey + 1, faceZ, eyeHighlight);
  };

  const paintBrows = (by: number, col: number, style: 'flat' | 'arch' | 'angry' | 'sad' | 'thick') => {
    if (style === 'flat') {
      hv.fillBox(lx, by, faceZ, lx + 1, by, faceZ, col);
      hv.fillBox(rx, by, faceZ, rx + 1, by, faceZ, col);
    } else if (style === 'thick') {
      hv.fillBox(lx, by, faceZ + 1, lx + 1, by, faceZ + 1, col);
      hv.fillBox(rx, by, faceZ + 1, rx + 1, by, faceZ + 1, col);
    } else if (style === 'arch') {
      hv.set(lx, by, faceZ, col);
      hv.set(lx + 1, by + 1, faceZ, col);
      hv.set(rx, by + 1, faceZ, col);
      hv.set(rx + 1, by, faceZ, col);
    } else if (style === 'angry') {
      hv.set(lx, by + 1, faceZ, col);
      hv.set(lx + 1, by, faceZ, col);
      hv.set(rx, by, faceZ, col);
      hv.set(rx + 1, by + 1, faceZ, col);
    } else {
      hv.set(lx, by, faceZ, col);
      hv.set(lx + 1, by + 1, faceZ, col);
      hv.set(rx, by + 1, faceZ, col);
      hv.set(rx + 1, by, faceZ, col);
    }
  };

  switch (eye) {
    case 0: // Classic Sparkle
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      paintBrows(eyeY + 2, hairCol, 'flat');
      break;
    case 1: // Gentle Soft (lower sparkle + soft shade)
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(lx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.set(rx, eyeY + 1, faceZ, eyeHighlight);
      hv.set(lx, eyeY + 1, faceZ, skinShade);
      hv.set(rx + 1, eyeY + 1, faceZ, skinShade);
      break;
    case 2: // Wide Curious (tall eyes with white sclera!)
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(lx, eyeY, faceZ, eyeHighlight);
      hv.set(rx + 1, eyeY, faceZ, eyeHighlight);
      hv.set(lx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.set(rx, eyeY + 1, faceZ, eyeHighlight);
      paintBrows(eyeY + 2, hairCol, 'arch');
      break;
    case 3: // Sleepy Relaxed (half-lidded)
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY, faceZ, eyeCol);
      hv.fillBox(lx, eyeY + 1, faceZ, lx + 1, eyeY + 1, faceZ, skinShade);
      hv.fillBox(rx, eyeY + 1, faceZ, rx + 1, eyeY + 1, faceZ, skinShade);
      paintBrows(eyeY + 2, hairCol, 'flat');
      break;
    case 4: // Determined Focus
      paintClassicEye(lx, eyeY, eyeCol, false);
      paintClassicEye(rx, eyeY, eyeCol, true);
      paintBrows(eyeY + 2, hairCol, 'angry');
      break;
    case 5: // Happy Smile Arc (^ ^)
      hv.set(lx, eyeY, faceZ, eyeCol);
      hv.set(lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(rx, eyeY + 1, faceZ, eyeCol);
      hv.set(rx + 1, eyeY, faceZ, eyeCol);
      hv.set(lx - 1, eyeY - 1, faceZ, blush);
      hv.set(rx + 2, eyeY - 1, faceZ, blush);
      break;
    case 6: // Playful Left Wink
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY, faceZ, eyeCol);
      hv.set(lx, eyeY + 1, faceZ, skinShade);
      paintClassicEye(rx, eyeY, eyeCol, true);
      paintBrows(eyeY + 2, hairCol, 'arch');
      break;
    case 7: // Playful Right Wink
      paintClassicEye(lx, eyeY, eyeCol, true);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY, faceZ, eyeCol);
      hv.set(rx + 1, eyeY + 1, faceZ, skinShade);
      paintBrows(eyeY + 2, hairCol, 'arch');
      break;
    case 8: // Starry Shimmer (big expressive sparkle)
      hv.fillBox(lx - 1, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 2, eyeY + 1, faceZ, eyeCol);
      hv.set(lx - 1, eyeY + 1, faceZ, eyeHighlight);
      hv.set(lx + 1, eyeY, faceZ, eyeHighlight);
      hv.set(rx, eyeY + 1, faceZ, eyeHighlight);
      hv.set(rx + 2, eyeY, faceZ, eyeHighlight);
      break;
    case 9: // Noble Almond (wide-set sleek)
      hv.fillBox(lx - 1, eyeY, faceZ, lx + 1, eyeY, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 2, eyeY, faceZ, eyeCol);
      hv.set(lx, eyeY, faceZ, eyeHighlight);
      hv.set(rx + 1, eyeY, faceZ, eyeHighlight);
      paintBrows(eyeY + 2, hairCol, 'flat');
      break;
    case 10: // Bushy Warm Brows (protruding 3D brows!)
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      paintBrows(eyeY + 2, hairCol, 'thick');
      break;
    case 11: // Arched Expressive
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      paintBrows(eyeY + 2, hairCol, 'arch');
      break;
    case 12: // Winged Lashes
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      hv.set(lx - 1, eyeY + 1, faceZ, darkFrame);
      hv.set(rx + 2, eyeY + 1, faceZ, darkFrame);
      paintBrows(eyeY + 2, hairCol, 'arch');
      break;
    case 13: // Cute Tiny Dots
      hv.set(lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(rx, eyeY + 1, faceZ, eyeCol);
      hv.set(lx, eyeY, faceZ, blush);
      hv.set(rx + 1, eyeY, faceZ, blush);
      break;
    case 14: // Shy Glance Left
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.fillBox(lx, eyeY, faceZ, lx, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx, eyeY + 1, faceZ, eyeCol);
      paintBrows(eyeY + 2, hairCol, 'sad');
      break;
    case 15: // Sly Glance Right
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.fillBox(lx + 1, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx + 1, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeCol);
      paintBrows(eyeY + 2, hairCol, 'flat');
      break;
    case 16: // Round Brass Glasses
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      hv.fillBox(lx - 1, eyeY, faceZ + 1, lx + 1, eyeY, faceZ + 1, brass);
      hv.fillBox(rx, eyeY, faceZ + 1, rx + 2, eyeY, faceZ + 1, brass);
      hv.fillBox(lx + 2, eyeY + 1, faceZ + 1, rx - 1, eyeY + 1, faceZ + 1, brass);
      hv.set(lx - 1, eyeY + 1, faceZ + 1, brass);
      hv.set(rx + 2, eyeY + 1, faceZ + 1, brass);
      break;
    case 17: // Scholar Square Glasses
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      hv.fillBox(lx - 1, eyeY - 1, faceZ + 1, lx + 1, eyeY - 1, faceZ + 1, darkFrame);
      hv.fillBox(lx - 1, eyeY + 2, faceZ + 1, lx + 1, eyeY + 2, faceZ + 1, darkFrame);
      hv.fillBox(lx - 1, eyeY, faceZ + 1, lx - 1, eyeY + 1, faceZ + 1, darkFrame);
      hv.fillBox(rx, eyeY - 1, faceZ + 1, rx + 2, eyeY - 1, faceZ + 1, darkFrame);
      hv.fillBox(rx, eyeY + 2, faceZ + 1, rx + 2, eyeY + 2, faceZ + 1, darkFrame);
      hv.fillBox(rx + 2, eyeY, faceZ + 1, rx + 2, eyeY + 1, faceZ + 1, darkFrame);
      hv.fillBox(lx + 2, eyeY + 1, faceZ + 1, rx - 1, eyeY + 1, faceZ + 1, darkFrame);
      break;
    case 18: // Golden Monocle (on right eye)
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      hv.fillBox(rx - 1, eyeY - 1, faceZ + 1, rx + 2, eyeY - 1, faceZ + 1, brass);
      hv.fillBox(rx - 1, eyeY + 2, faceZ + 1, rx + 2, eyeY + 2, faceZ + 1, brass);
      hv.fillBox(rx - 1, eyeY, faceZ + 1, rx - 1, eyeY + 1, faceZ + 1, brass);
      hv.fillBox(rx + 2, eyeY, faceZ + 1, rx + 2, eyeY + 1, faceZ + 1, brass);
      hv.set(rx + 2, eyeY - 2, faceZ + 1, brass); // hanging monocle chain!
      break;
    case 19: // Explorer Goggles perched on brow + bright eyes!
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      hv.fillBox(x0, eyeY + 2, faceZ + 1, x1, eyeY + 3, faceZ + 1, darkFrame);
      hv.fillBox(lx, eyeY + 2, faceZ + 1, lx + 1, eyeY + 3, faceZ + 1, brass);
      hv.fillBox(rx, eyeY + 2, faceZ + 1, rx + 1, eyeY + 3, faceZ + 1, brass);
      hv.set(lx, eyeY + 3, faceZ + 1, eyeHighlight);
      hv.set(rx, eyeY + 3, faceZ + 1, eyeHighlight);
      break;
    case 20: // Ranger Eyepatch (left eye covered with diagonal strap)
      hv.fillBox(lx - 1, eyeY, faceZ + 1, lx + 1, eyeY + 1, faceZ + 1, darkFrame);
      hv.set(lx - 1, eyeY + 2, faceZ + 1, darkFrame);
      hv.set(lx + 2, eyeY + 2, faceZ, darkFrame);
      paintClassicEye(rx, eyeY, eyeCol, true);
      paintBrows(eyeY + 2, hairCol, 'angry');
      break;
    case 21: // Two-Tone Heterochromia (distinct left & right iris colors!)
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeAlt, true);
      paintBrows(eyeY + 2, hairCol, 'flat');
      break;
    case 22: // Serene Closed
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY, faceZ, eyeCol);
      paintBrows(eyeY + 2, hairCol, 'sad');
      break;
    case 23: // Wide Surprised
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.set(lx + 1, eyeY, faceZ, eyeCol);
      hv.set(rx, eyeY, faceZ, eyeCol);
      paintBrows(eyeY + 3, hairCol, 'arch');
      break;
    case 24: // Cat-Eye Flick
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(lx - 1, eyeY + 1, faceZ, eyeCol);
      hv.set(rx + 2, eyeY + 1, faceZ, eyeCol);
      hv.set(lx + 1, eyeY + 1, faceZ, eyeHighlight);
      hv.set(rx, eyeY + 1, faceZ, eyeHighlight);
      break;
    case 25: // Sweet Downcast
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(lx, eyeY, faceZ, eyeHighlight);
      hv.set(rx + 1, eyeY, faceZ, eyeHighlight);
      paintBrows(eyeY + 2, hairCol, 'sad');
      break;
    case 26: // Knight Shadowed (deep brow shadow)
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY, faceZ, eyeCol);
      hv.fillBox(lx - 1, eyeY + 1, faceZ, lx + 1, eyeY + 1, faceZ, skinShade);
      hv.fillBox(rx, eyeY + 1, faceZ, rx + 2, eyeY + 1, faceZ, skinShade);
      paintBrows(eyeY + 2, hairCol, 'thick');
      break;
    case 27: // Rosy Gleam
      paintClassicEye(lx, eyeY, eyeCol, true);
      paintClassicEye(rx, eyeY, eyeCol, true);
      hv.fillBox(lx - 1, eyeY - 1, faceZ, lx, eyeY - 1, faceZ, blush);
      hv.fillBox(rx + 1, eyeY - 1, faceZ, rx + 2, eyeY - 1, faceZ, blush);
      break;
    case 28: // Joyful Half-Moon
      hv.fillBox(lx, eyeY + 1, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(lx - 1, eyeY, faceZ, eyeCol);
      hv.fillBox(rx, eyeY + 1, faceZ, rx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(rx + 2, eyeY, faceZ, eyeCol);
      break;
    case 29: // Luminous Twin-Star
    default:
      hv.fillBox(lx, eyeY, faceZ, lx + 1, eyeY + 1, faceZ, eyeCol);
      hv.fillBox(rx, eyeY, faceZ, rx + 1, eyeY + 1, faceZ, eyeCol);
      hv.set(lx, eyeY + 1, faceZ, eyeHighlight);
      hv.set(lx + 1, eyeY, faceZ, eyeAlt);
      hv.set(rx, eyeY + 1, faceZ, eyeHighlight);
      hv.set(rx + 1, eyeY, faceZ, eyeAlt);
      paintBrows(eyeY + 2, hairCol, 'flat');
      break;
  }

  // =========================================================================
  // 3. 30 DISTINCT NOSE STYLES (0..29)
  // =========================================================================
  const ny = eyeY - 1; // y = 3 standard
  switch (nose) {
    case 0: // Button Cute
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 1, skinNose);
      break;
    case 1: // Classic Straight
      hv.fillBox(7, ny, faceZ + 1, 8, ny + 1, faceZ + 1, skinNose);
      break;
    case 2: // Minimal Dot
      hv.set(7, ny, faceZ + 1, skinNose);
      break;
    case 3: // Broad Warm
      hv.fillBox(6, ny, faceZ + 1, 9, ny, faceZ + 1, skinNose);
      break;
    case 4: // Upturned Pixie
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 1, skin);
      hv.set(7, ny + 1, faceZ + 1, skinNose);
      hv.set(8, ny + 1, faceZ + 1, skinNose);
      hv.set(7, ny, faceZ + 2, skinNose);
      break;
    case 5: // Long Noble
      hv.fillBox(7, ny - 1, faceZ + 1, 8, ny + 1, faceZ + 1, skinNose);
      break;
    case 6: // Aquiline Curve
      hv.fillBox(7, ny + 1, faceZ + 1, 8, ny + 2, faceZ + 1, skin);
      hv.fillBox(7, ny, faceZ + 2, 8, ny + 1, faceZ + 2, skinNose);
      hv.fillBox(7, ny - 1, faceZ + 1, 8, ny - 1, faceZ + 1, skinShade);
      break;
    case 7: // Pert Snub
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 2, skin);
      hv.set(7, ny, faceZ + 2, skinNose);
      hv.set(8, ny, faceZ + 2, skinNose);
      break;
    case 8: // Soft Flush (flush shaded)
      hv.fillBox(7, ny, faceZ, 8, ny + 1, faceZ, skinNose);
      break;
    case 9: // Plump Cozy (2x2 projecting)
      hv.fillBox(7, ny - 1, faceZ + 1, 8, ny, faceZ + 1, skin);
      hv.fillBox(7, ny, faceZ + 2, 8, ny, faceZ + 2, skinNose);
      break;
    case 10: // Slender Ridge
      hv.fillBox(7, ny, faceZ + 1, 7, ny + 2, faceZ + 1, skinNose);
      break;
    case 11: // Freckled Bridge
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 1, skinNose);
      hv.set(6, ny, faceZ, skinShade);
      hv.set(9, ny, faceZ, skinShade);
      hv.set(5, ny - 1, faceZ, skinShade);
      hv.set(10, ny - 1, faceZ, skinShade);
      break;
    case 12: // Rosy Sun-Kissed
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 1, blush);
      break;
    case 13: // Bold Roman (tall & projecting)
      hv.fillBox(7, ny, faceZ + 1, 8, ny + 2, faceZ + 1, skin);
      hv.fillBox(7, ny, faceZ + 2, 8, ny + 1, faceZ + 2, skinNose);
      break;
    case 14: // Jovial Bulbous
      hv.fillBox(6, ny - 1, faceZ + 1, 9, ny, faceZ + 1, skinNose);
      hv.fillBox(7, ny - 1, faceZ + 2, 8, ny, faceZ + 2, blush);
      break;
    case 15: // Sharp Pointed
      hv.set(7, ny, faceZ + 1, skin);
      hv.set(8, ny, faceZ + 1, skin);
      hv.set(7, ny, faceZ + 2, skinNose);
      break;
    case 16: // Bandaged Explorer (cute cream nose plaster!)
      hv.fillBox(6, ny, faceZ + 1, 9, ny, faceZ + 1, cream);
      hv.fillBox(7, ny, faceZ + 2, 8, ny, faceZ + 2, cream);
      break;
    case 17: // Ski-Slope
      hv.fillBox(7, ny + 1, faceZ + 1, 8, ny + 1, faceZ + 1, skinShade);
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 2, skin);
      break;
    case 18: // Sculpted Nostrils
      hv.fillBox(7, ny, faceZ + 1, 8, ny + 1, faceZ + 1, skin);
      hv.set(6, ny, faceZ + 1, skinShade);
      hv.set(9, ny, faceZ + 1, skinShade);
      break;
    case 19: // High Bridge
      hv.fillBox(7, ny + 1, faceZ + 1, 8, ny + 2, faceZ + 1, skinNose);
      break;
    case 20: // Low Chibi Button
      hv.fillBox(7, ny - 1, faceZ + 1, 8, ny - 1, faceZ + 1, skinNose);
      break;
    case 21: // Triangle Wedge
      hv.fillBox(6, ny, faceZ + 1, 9, ny, faceZ + 1, skin);
      hv.fillBox(7, ny + 1, faceZ + 1, 8, ny + 1, faceZ + 1, skinNose);
      break;
    case 22: // Twin Freckles
      hv.set(7, ny, faceZ, skinNose);
      hv.set(8, ny, faceZ, skinNose);
      hv.set(5, ny, faceZ, skinShade);
      hv.set(10, ny, faceZ, skinShade);
      break;
    case 23: // Blush Bridge (cozy sun-blush across nose & cheeks)
      hv.fillBox(5, ny, faceZ, 10, ny, faceZ, blush);
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 1, blush);
      break;
    case 24: // Charming Tilt
      hv.set(7, ny + 1, faceZ + 1, skinNose);
      hv.set(8, ny, faceZ + 1, skinNose);
      break;
    case 25: // Regal Thin
      hv.fillBox(7, ny - 1, faceZ + 1, 7, ny + 1, faceZ + 1, skin);
      hv.set(7, ny - 1, faceZ + 1, skinNose);
      break;
    case 26: // Soft Cleft Tip
      hv.fillBox(7, ny, faceZ + 1, 8, ny, faceZ + 1, skin);
      hv.set(7, ny - 1, faceZ, skinShade);
      hv.set(8, ny - 1, faceZ, skinShade);
      break;
    case 27: // Winter Frosty
      hv.fillBox(7, ny, faceZ + 1, 8, ny + 1, faceZ + 1, blush);
      hv.set(5, ny - 1, faceZ, blush);
      hv.set(10, ny - 1, faceZ, blush);
      break;
    case 28: // T-Bridge Brow
      hv.fillBox(7, ny, faceZ + 1, 8, ny + 2, faceZ + 1, skinNose);
      hv.fillBox(6, ny + 2, faceZ + 1, 9, ny + 2, faceZ + 1, skin);
      break;
    case 29: // Feather Shadow
    default:
      hv.set(7, ny, faceZ, skinShade);
      hv.set(8, ny, faceZ, skinShade);
      break;
  }

  // Optional NPC facial hair (beard / mustache)
  if (options?.facialHair === 'beard') {
    hv.fillBox(x0, y0, z1 - 1, x1, y0 + 1, z1 + 1, hairCol);
    hv.fillBox(x0 + 1, Math.max(0, y0 - 1), z1, x1 - 1, Math.max(0, y0 - 1), z1 + 1, hairCol);
  } else if (options?.facialHair === 'mustache') {
    hv.fillBox(5, y0 + 1, faceZ + 1, 10, y0 + 1, faceZ + 1, hairCol);
  }

  // =========================================================================
  // 4. 30 DISTINCT 3D MICRO-VOXEL HAIRSTYLES (0..29)
  // =========================================================================
  const topY = y1;
  const skipTop = Boolean(options?.hasHatCoveringTop);

  // Helper: standard base hair cap + back coverage
  const paintBaseCap = (backBottom = 3) => {
    if (!skipTop) {
      hv.fillBox(x0, topY, z0, x1, topY + 1, z1, hairCol);
    }
    hv.fillBox(x0, backBottom, z0 - 1, x1, topY, z0, hairCol);
    hv.fillBox(x0 - 1, Math.max(y0 + 3, 4), z0, x0 - 1, topY, z0 + 4, hairCol);
    hv.fillBox(x1 + 1, Math.max(y0 + 3, 4), z0, x1 + 1, topY, z0 + 4, hairCol);
  };

  switch (hair) {
    case 0: // Tousled Explorer
      paintBaseCap(2);
      if (!skipTop) {
        hv.fillBox(x0 + 1, topY + 2, z0 + 1, x1 - 1, topY + 2, z1 - 1, hairCol);
        hv.fillBox(6, topY + 2, 7, 9, topY + 2, 9, hairHighlight);
      }
      hv.fillBox(x0, topY - 1, faceZ, x1, topY + 1, faceZ + 1, hairCol);
      hv.fillBox(x0, topY - 2, faceZ, x0 + 2, topY - 1, faceZ + 1, hairCol);
      hv.fillBox(8, topY - 1, faceZ + 1, 10, topY, faceZ + 1, hairHighlight);
      hv.set(7, topY - 2, faceZ + 1, hairCol);
      break;

    case 1: // Neat Short Crop
      paintBaseCap(4);
      hv.fillBox(x0, topY, faceZ, x1, topY + 1, faceZ, hairCol);
      hv.fillBox(x0 + 1, topY - 1, faceZ + 1, x1 - 1, topY, faceZ + 1, hairCol);
      break;

    case 2: // Side-Swept Fringe
      paintBaseCap(3);
      hv.fillBox(x0, topY - 1, faceZ, x1 - 1, topY + 1, faceZ + 1, hairCol);
      hv.fillBox(x0, topY - 3, faceZ, x0 + 2, topY - 1, faceZ + 1, hairCol);
      hv.fillBox(x0 + 3, topY - 2, faceZ + 1, x0 + 4, topY - 1, faceZ + 1, hairHighlight);
      break;

    case 3: // Long Flowing Waves
      paintBaseCap(0);
      hv.fillBox(x0 - 1, 0, z0 - 1, x1 + 1, topY - 1, z0 + 1, hairCol);
      hv.fillBox(x0 - 1, 0, z0 + 2, x0 - 1, topY, z1 - 1, hairCol);
      hv.fillBox(x1 + 1, 0, z0 + 2, x1 + 1, topY, z1 - 1, hairCol);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY + 1, faceZ + 1, hairCol);
      hv.fillBox(x0, 1, z0 - 1, x1, 2, z0 - 1, hairHighlight);
      break;

    case 4: // Twin Ribbon Braids
      paintBaseCap(3);
      hv.fillBox(x0 - 2, 0, 6, x0 - 1, topY - 1, 8, hairCol);
      hv.fillBox(x1 + 1, 0, 6, x1 + 2, topY - 1, 8, hairCol);
      // Colorful ribbon ties!
      hv.fillBox(x0 - 2, 2, 6, x0 - 1, 2, 8, accent);
      hv.fillBox(x1 + 1, 2, 6, x1 + 2, 2, 8, accent);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 5: // High Top Bun
      paintBaseCap(4);
      if (!skipTop) {
        hv.fillBox(6, topY + 2, 5, 9, topY + 4, 8, hairCol);
        hv.fillBox(6, topY + 2, 5, 9, topY + 2, 8, accent); // bun ribbon
        hv.fillBox(7, topY + 4, 6, 8, topY + 4, 7, hairHighlight);
      }
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 6: // Classic Nape Chignon
      paintBaseCap(3);
      hv.fillBox(5, 2, z0 - 3, 10, 5, z0 - 1, hairCol);
      hv.fillBox(6, 4, z0 - 2, 9, 4, z0 - 2, accent);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 7: // Curly Afro Puff
      if (!skipTop) {
        hv.fillBox(x0 - 2, topY - 2, z0 - 2, x1 + 2, topY + 3, z1 + 1, hairCol);
        hv.fillBox(x0 - 1, topY + 4, z0 - 1, x1 + 1, topY + 4, z1, hairCol);
        hv.set(5, topY + 4, 8, hairHighlight);
        hv.set(10, topY + 3, 10, hairHighlight);
      } else {
        paintBaseCap(2);
      }
      hv.fillBox(x0 - 2, 3, z0 - 2, x1 + 2, topY - 1, z0 + 2, hairCol);
      break;

    case 8: // Spiky Adventurer
      paintBaseCap(3);
      if (!skipTop) {
        // Bold sculpted 3D hair spikes!
        hv.fillBox(4, topY + 2, 9, 5, topY + 4, 11, hairCol);
        hv.fillBox(7, topY + 2, 10, 8, topY + 5, 12, hairHighlight);
        hv.fillBox(10, topY + 2, 9, 11, topY + 4, 11, hairCol);
        hv.fillBox(5, topY + 2, 5, 7, topY + 4, 7, hairCol);
        hv.fillBox(9, topY + 2, 5, 10, topY + 4, 7, hairCol);
        hv.fillBox(6, topY + 1, 2, 9, topY + 3, 4, hairCol);
      }
      hv.fillBox(x0, topY - 1, faceZ + 1, x1, topY, faceZ + 1, hairCol);
      break;

    case 9: // Classic Bob
      paintBaseCap(2);
      hv.fillBox(x0 - 1, 2, z0, x0 - 1, topY, z1, hairCol);
      hv.fillBox(x1 + 1, 2, z0, x1 + 1, topY, z1, hairCol);
      hv.fillBox(x0, 2, z0 - 1, x1, topY, z0, hairCol);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY + 1, faceZ + 1, hairCol);
      break;

    case 10: // Asymmetric Bob
      paintBaseCap(2);
      hv.fillBox(x0 - 1, 0, z0, x0 - 1, topY, z1 + 1, hairCol); // long left side
      hv.fillBox(x1 + 1, 4, z0, x1 + 1, topY, z1 - 1, hairCol); // tucked right side
      hv.fillBox(x0, topY - 2, faceZ + 1, x0 + 4, topY, faceZ + 1, hairCol);
      hv.fillBox(x0 + 5, topY - 1, faceZ + 1, x1, topY, faceZ + 1, hairHighlight);
      break;

    case 11: // High Ponytail
      paintBaseCap(4);
      hv.fillBox(6, topY - 1, z0 - 2, 9, topY + 1, z0 - 1, accent); // hair tie
      hv.fillBox(6, 1, z0 - 4, 9, topY, z0 - 2, hairCol);
      hv.fillBox(7, 0, z0 - 4, 8, 2, z0 - 3, hairHighlight);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 12: // Twin Space Buns
      paintBaseCap(4);
      if (!skipTop) {
        hv.fillBox(x0 - 2, topY + 1, 5, x0 + 1, topY + 4, 8, hairCol);
        hv.fillBox(x1 - 1, topY + 1, 5, x1 + 2, topY + 4, 8, hairCol);
        hv.fillBox(x0 - 1, topY + 1, 6, x0, topY + 1, 7, accent);
        hv.fillBox(x1, topY + 1, 6, x1 + 1, topY + 1, 7, accent);
      }
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 13: // Fluffy Twin Pigtails
      paintBaseCap(4);
      hv.fillBox(x0 - 2, topY - 1, 6, x0 - 1, topY, 7, accent);
      hv.fillBox(x1 + 1, topY - 1, 6, x1 + 2, topY, 7, accent);
      hv.fillBox(x0 - 3, 1, 5, x0 - 1, topY - 2, 8, hairCol);
      hv.fillBox(x1 + 1, 1, 5, x1 + 3, topY - 2, 8, hairCol);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 14: // Mohawk Crest
      if (!skipTop) {
        hv.fillBox(6, topY, z0 - 1, 9, topY + 4, z1 + 1, hairCol);
        hv.fillBox(7, topY + 4, z0, 8, topY + 5, z1, hairHighlight);
      }
      hv.fillBox(6, 3, z0 - 1, 9, topY, z0, hairCol);
      break;

    case 15: // Undercut Quiff
      if (!skipTop) {
        hv.fillBox(x0 + 1, topY, z0 + 1, x1 - 1, topY + 2, z1 + 1, hairCol);
        hv.fillBox(x0 + 2, topY + 2, z1 - 1, x1 - 1, topY + 3, z1 + 2, hairHighlight);
      }
      hv.fillBox(x0, 4, z0, x1, topY, z0, hairCol);
      break;

    case 16: // Curtain Middle Part
      paintBaseCap(3);
      hv.fillBox(x0 - 1, topY - 3, faceZ, 6, topY + 1, faceZ + 1, hairCol);
      hv.fillBox(9, topY - 3, faceZ, x1 + 1, topY + 1, faceZ + 1, hairCol);
      hv.set(6, topY - 1, faceZ + 1, hairHighlight);
      hv.set(9, topY - 1, faceZ + 1, hairHighlight);
      break;

    case 17: // Curly Mop
      paintBaseCap(2);
      if (!skipTop) {
        hv.fillBox(x0 - 1, topY, z0 - 1, x1 + 1, topY + 2, z1 + 1, hairCol);
        hv.fillBox(x0, topY + 3, z0, x1, topY + 3, z1, hairHighlight);
      }
      hv.fillBox(x0 - 1, topY - 2, faceZ, x1 + 1, topY, faceZ + 1, hairCol);
      hv.set(x0, topY - 3, faceZ + 1, hairCol);
      hv.set(7, topY - 3, faceZ + 1, hairCol);
      hv.set(x1, topY - 3, faceZ + 1, hairCol);
      break;

    case 18: // Long Straight Veil
      paintBaseCap(0);
      hv.fillBox(x0, 0, z0 - 2, x1, topY, z0, hairCol);
      hv.fillBox(x0 - 1, 0, z0, x0 - 1, topY, z1 - 2, hairCol);
      hv.fillBox(x1 + 1, 0, z0, x1 + 1, topY, z1 - 2, hairCol);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY + 1, faceZ + 1, hairCol);
      break;

    case 19: // Side Shoulder Braid (thick draped braid on left!)
      paintBaseCap(3);
      hv.fillBox(x0 - 2, 0, z1 - 3, x0, topY - 1, z1, hairCol);
      hv.fillBox(x0 - 2, 1, z1 - 2, x0 - 1, 1, z1 - 1, accent);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 20: // Pompadour Wave
      paintBaseCap(4);
      if (!skipTop) {
        hv.fillBox(x0 + 1, topY + 1, z0 + 1, x1 - 1, topY + 3, z1 + 2, hairCol);
        hv.fillBox(x0 + 2, topY + 3, z1 - 1, x1 - 2, topY + 4, z1 + 3, hairHighlight);
      }
      break;

    case 21: // Close Buzz Cut
      hv.fillBox(x0, topY, z0, x1, topY, z1, hairCol);
      hv.fillBox(x0, 4, z0, x1, topY, z0, hairCol);
      hv.fillBox(x0, 5, z0, x0, topY, z0 + 4, hairCol);
      hv.fillBox(x1, 5, z0, x1, topY, z0 + 4, hairCol);
      break;

    case 22: // Smooth Bald (glossy sunlit highlight on crown!)
      if (!skipTop) {
        hv.set(6, topY, 9, eyeHighlight);
        hv.set(7, topY, 9, eyeHighlight);
      }
      break;

    case 23: // Half-Up Topknot
      paintBaseCap(0);
      hv.fillBox(x0, 0, z0 - 1, x1, topY - 1, z0, hairCol);
      if (!skipTop) {
        hv.fillBox(6, topY + 2, 4, 9, topY + 4, 7, hairCol);
        hv.fillBox(6, topY + 2, 4, 9, topY + 2, 7, accent);
      }
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 24: // Wild Forest Mane
      paintBaseCap(0);
      if (!skipTop) {
        hv.fillBox(x0 - 2, topY - 1, z0 - 2, x1 + 2, topY + 3, z1 + 1, hairCol);
        hv.fillBox(x0 - 1, topY + 3, z0 - 1, x1 + 1, topY + 4, z1, hairHighlight);
      }
      hv.fillBox(x0 - 2, 0, z0 - 2, x1 + 2, topY - 1, z0 + 2, hairCol);
      hv.fillBox(x0 - 2, 1, z0 + 2, x0 - 1, topY - 1, z1 - 1, hairCol);
      hv.fillBox(x1 + 1, 1, z0 + 2, x1 + 2, topY - 1, z1 - 1, hairCol);
      hv.fillBox(x0, topY - 2, faceZ + 1, x1, topY, faceZ + 1, hairCol);
      break;

    case 25: // Layered Mullet
      paintBaseCap(0);
      hv.fillBox(x0 - 1, 0, z0 - 2, x1 + 1, 4, z0, hairCol);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY + 1, faceZ + 1, hairCol);
      if (!skipTop) {
        hv.fillBox(x0 + 1, topY + 2, z0 + 2, x1 - 1, topY + 2, z1, hairHighlight);
      }
      break;

    case 26: // Braided Locs (textured spaced hanging strands)
      paintBaseCap(3);
      for (let lx2 = x0 - 1; lx2 <= x1 + 1; lx2 += 2) {
        hv.fillBox(lx2, 0, z0 - 1, lx2, topY, z0, hairCol);
        hv.set(lx2, 1, z0 - 1, accent);
      }
      hv.fillBox(x0 - 1, 1, z0 + 3, x0 - 1, topY, z0 + 4, hairCol);
      hv.fillBox(x1 + 1, 1, z0 + 3, x1 + 1, topY, z0 + 4, hairCol);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY + 1, faceZ + 1, hairCol);
      break;

    case 27: // Crown Halo Braid (wrapped woven halo around head!)
      paintBaseCap(2);
      if (!skipTop) {
        hv.fillBox(x0 - 1, topY + 1, z0 - 1, x1 + 1, topY + 2, z1 + 1, hairCol);
        // Ribbon & highlight woven around halo
        hv.set(x0, topY + 2, faceZ + 1, accent);
        hv.set(7, topY + 2, faceZ + 1, hairHighlight);
        hv.set(x1, topY + 2, faceZ + 1, accent);
      }
      hv.fillBox(x0, topY - 1, faceZ, x1, topY, faceZ + 1, hairCol);
      break;

    case 28: // Messy Bedhead (adorable protruding ahoge cowlick + side tufts!)
      paintBaseCap(2);
      if (!skipTop) {
        hv.fillBox(x0, topY + 1, z0, x1, topY + 2, z1, hairCol);
        hv.fillBox(7, topY + 3, 7, 8, topY + 5, 8, hairHighlight); // tall ahoge!
        hv.set(9, topY + 5, 8, hairHighlight);
      }
      hv.fillBox(x0 - 2, topY - 2, 6, x0 - 1, topY - 1, 8, hairCol);
      hv.fillBox(x1 + 1, topY - 2, 6, x1 + 2, topY - 1, 8, hairCol);
      hv.fillBox(x0, topY - 2, faceZ + 1, x0 + 2, topY, faceZ + 1, hairCol);
      hv.fillBox(x1 - 2, topY - 2, faceZ + 1, x1, topY, faceZ + 1, hairCol);
      break;

    case 29: // Flipped Sailor Bob (outward-curled bottom tips!)
    default:
      paintBaseCap(2);
      hv.fillBox(x0 - 1, 2, z0, x0 - 1, topY, z1 - 1, hairCol);
      hv.fillBox(x1 + 1, 2, z0, x1 + 1, topY, z1 - 1, hairCol);
      // Outward flicked ends
      hv.fillBox(x0 - 2, 1, z0 - 1, x0 - 1, 2, z1 - 1, hairHighlight);
      hv.fillBox(x1 + 1, 1, z0 - 1, x1 + 2, 2, z1 - 1, hairHighlight);
      hv.fillBox(x0, 1, z0 - 2, x1, 2, z0 - 1, hairCol);
      hv.fillBox(x0, topY - 1, faceZ, x1, topY + 1, faceZ + 1, hairCol);
      break;
  }
}

export function buildCharacterHeadPalette(
  appearance: CharacterAppearance,
  hexToPalFn: (hex: number, jitter?: number, isEmissive?: number) => CustomPaletteEntry,
  shadeHexFn: (hex: number, factor: number) => number
): { palette: Record<number, CustomPaletteEntry>; slots: HeadPaletteSlots } {
  const skinHex = SKIN_PALETTE[appearance.skinToneIdx % SKIN_PALETTE.length].hex;
  const hairHex = HAIR_PALETTE[appearance.hairColorIdx % HAIR_PALETTE.length].hex;
  const eyeHex = EYE_PALETTE[appearance.eyeColorIdx % EYE_PALETTE.length].hex;
  const altEyeHex = EYE_PALETTE[(appearance.eyeColorIdx + 5) % EYE_PALETTE.length].hex;
  const accentHex = SCARF_PALETTE[appearance.scarfColorIdx % SCARF_PALETTE.length].hex;

  const palette: Record<number, CustomPaletteEntry> = {
    1: hexToPalFn(skinHex, 0.015),
    2: hexToPalFn(shadeHexFn(skinHex, 0.88), 0.015),
    3: hexToPalFn(shadeHexFn(skinHex, 0.92), 0.015),
    4: hexToPalFn(hairHex, 0.03),
    5: hexToPalFn(shadeHexFn(hairHex, 1.18), 0.025),
    6: hexToPalFn(eyeHex, 0.01),
    7: hexToPalFn(0xffffff, 0.0),
    8: hexToPalFn(altEyeHex, 0.01),
    9: hexToPalFn(0xe08d85, 0.015),
    10: hexToPalFn(accentHex, 0.025),
    11: hexToPalFn(0xdca84c, 0.02),
    12: hexToPalFn(0x282d36, 0.02),
    13: hexToPalFn(0xf5efe2, 0.02),
  };

  return {
    palette,
    slots: {
      skin: 1,
      skinShade: 2,
      skinNose: 3,
      hair: 4,
      hairHighlight: 5,
      eye: 6,
      eyeHighlight: 7,
      eyeAlt: 8,
      blush: 9,
      accent: 10,
      brass: 11,
      darkFrame: 12,
      cream: 13,
    },
  };
}
