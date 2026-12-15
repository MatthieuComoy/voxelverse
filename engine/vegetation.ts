import { SEA_LEVEL } from '../constants';
import { BiomeId, VoxelId } from '../types';
import { hash2D, hash3D } from './noise';

export type TreeSpecies =
  | 'oak'
  | 'giant_oak'
  | 'birch'
  | 'pine'
  | 'gnarled_pine'
  | 'autumn_maple'
  | 'sakura'
  | 'acacia'
  | 'willow'
  | 'palm'
  | 'cactus'
  | 'jungle_giant'
  | 'bamboo'
  | 'dwarf_birch'
  | 'frost_pine';

export type PlaceTintedVoxelFn = (
  wx: number,
  y: number,
  wz: number,
  id: VoxelId,
  tintByte?: number
) => void;

/**
 * Encodes a subtle per-tree / per-plant hue-warmth + brightness shift into 1 byte (1..255).
 * Byte 0 means neutral / untinted.
 */
export function encodeTreeTint(warmthNorm: number, valueNorm: number): number {
  // warmthNorm in [-1, 1], valueNorm in [-1, 1]
  const w = Math.max(0, Math.min(15, Math.round((warmthNorm * 0.5 + 0.5) * 15)));
  const v = Math.max(0, Math.min(15, Math.round((valueNorm * 0.5 + 0.5) * 15)));
  const packed = (v << 4) | w;
  return packed === 0 ? 1 : packed;
}

/**
 * Decodes a 1-byte tint into RGB sRGB channel offsets for foliage & bark individuality.
 */
export function decodeTreeTint(
  tintByte: number,
  isLeaf: boolean
): [number, number, number] {
  if (tintByte === 0) return [0, 0, 0];
  const w = ((tintByte & 0x0f) / 15) * 2 - 1; // -1 (cooler/teal) .. +1 (warmer/golden/red)
  const v = (((tintByte >> 4) & 0x0f) / 15) * 2 - 1; // -1 (deeper) .. +1 (brighter)

  if (isLeaf) {
    // Rich visible botanical variation without breaking palette harmony
    const dr = w * 0.11 + v * 0.085;
    const dg = w * 0.025 + v * 0.095;
    const db = -w * 0.085 + v * 0.05;
    return [dr, dg, db];
  }

  // Subtle bark tone variation (warmer/redder vs cooler/greyer bark)
  const dr = w * 0.045 + v * 0.05;
  const dg = w * 0.02 + v * 0.045;
  const db = -w * 0.02 + v * 0.035;
  return [dr, dg, db];
}

export interface TreeCandidate {
  species: TreeSpecies;
  densityThreshold: number;
  /** Minimum trunk-to-trunk spacing in open glades vs tight bosquets */
  minSpacing: number;
}

/**
 * Picks the appropriate tree species and local density threshold for a biome column.
 * `groveFactor` in [0, 1] comes from multi-scale 2D grove/clearing noise:
 * - low values (0..0.35) create airy, sun-dappled clearings with widely spaced trees
 * - high values (0.65..1.0) create lush, tightly clustered bosquets/copses
 */
export function pickTreeForBiome(
  biome: BiomeId,
  wx: number,
  wz: number,
  height: number,
  riverFactor: number,
  seed: number,
  groveFactor = 0.5
): TreeCandidate | null {
  const r = hash2D(wx + 31, wz - 17, seed + 613);

  // Convert groveFactor [0..1] into a smooth density multiplier:
  // clearing (0.0) -> ~0.22x density (widely spaced), balanced (0.5) -> ~0.85x, bosquet (1.0) -> ~2.15x density
  const gClamped = Math.max(0, Math.min(1, groveFactor));
  const groveCluster = gClamped * gClamped * (3 - 2 * gClamped); // smoothstep
  const densityMult = 0.22 + groveCluster * 1.92;
  const openSpacing = groveCluster < 0.35 ? 4 : groveCluster < 0.65 ? 3 : 2;

  const modulate = (baseThreshold: number, clearingSuppression = 1.0): number => {
    const baseProb = Math.max(0.0005, 1 - baseThreshold);
    const effectiveMult =
      groveCluster < 0.38
        ? densityMult * clearingSuppression
        : densityMult;
    const adjustedProb = Math.min(0.072, baseProb * effectiveMult);
    return 1 - adjustedProb;
  };

  if (biome === BiomeId.RIVER_VALLEY || riverFactor > 0.16) {
    if (riverFactor > 0.14 && riverFactor < 0.34) {
      return {
        species: r > 0.35 ? 'willow' : 'birch',
        densityThreshold: modulate(0.987, 0.75),
        minSpacing: openSpacing,
      };
    }
    return {
      species: r > 0.5 ? 'willow' : 'oak',
      densityThreshold: modulate(0.992, 0.7),
      minSpacing: openSpacing,
    };
  }

  if (biome === BiomeId.GRASSY_PLAINS) {
    // Wide open sunlit prairies with lone landmarks & distinct cozy oak/birch bosquets
    const plainsMult = groveCluster > 0.68 ? 2.6 : groveCluster < 0.42 ? 0.35 : 0.8;
    const plainsProb = Math.min(0.036, 0.0052 * plainsMult);
    return {
      species: r < 0.7 ? 'oak' : r < 0.89 ? 'birch' : 'giant_oak',
      densityThreshold: 1 - plainsProb,
      minSpacing: groveCluster > 0.68 ? 2 : 5,
    };
  }

  if (biome === BiomeId.DENSE_FOREST) {
    // Organic woodland alternating between sunlit mossy glades and dense multi-story bosquets
    const species: TreeSpecies =
      r < 0.09 ? 'giant_oak' : r < 0.55 ? 'oak' : r < 0.83 ? 'birch' : 'pine';
    const base = species === 'giant_oak' ? 0.964 : 0.960;
    return {
      species,
      densityThreshold: modulate(base, 0.55),
      minSpacing: species === 'giant_oak' ? Math.max(3, openSpacing) : openSpacing,
    };
  }

  if (biome === BiomeId.PINE_TAIGA) {
    const species: TreeSpecies = r < 0.82 ? 'pine' : r < 0.93 ? 'birch' : 'gnarled_pine';
    const base = species === 'pine' ? 0.963 : 0.967;
    return {
      species,
      densityThreshold: modulate(base, 0.52),
      minSpacing: openSpacing,
    };
  }

  if (biome === BiomeId.AUTUMN_WOODS) {
    const species: TreeSpecies = r < 0.68 ? 'autumn_maple' : r < 0.88 ? 'birch' : 'oak';
    const base = species === 'autumn_maple' ? 0.969 : 0.972;
    return {
      species,
      densityThreshold: modulate(base, 0.5),
      minSpacing: openSpacing,
    };
  }

  if (biome === BiomeId.BLOSSOM_GROVE) {
    const species: TreeSpecies = r < 0.76 ? 'sakura' : 'birch';
    return {
      species,
      densityThreshold: modulate(species === 'sakura' ? 0.975 : 0.978, 0.45),
      minSpacing: groveCluster > 0.65 ? 2 : 4,
    };
  }

  if (biome === BiomeId.SUNBAKED_SAVANNA) {
    // Open golden grasslands with scattered umbrella acacias & occasional acacia copses
    const savMult = groveCluster > 0.68 ? 2.4 : groveCluster < 0.45 ? 0.42 : 0.85;
    return {
      species: 'acacia',
      densityThreshold: 1 - Math.min(0.032, 0.011 * savMult),
      minSpacing: groveCluster > 0.68 ? 3 : 5,
    };
  }

  if (biome === BiomeId.GOLDEN_DESERT) {
    // Oasis date palm groves near rivers/lowlands and spaced saguaro cacti on golden dunes
    if (riverFactor > 0.08 || height <= SEA_LEVEL + 5) {
      return {
        species: r > 0.25 ? 'palm' : 'cactus',
        densityThreshold: modulate(0.983, 0.65),
        minSpacing: groveCluster > 0.6 ? 2 : 4,
      };
    }
    return {
      species: r > 0.84 ? 'palm' : 'cactus',
      densityThreshold: modulate(0.992, 0.75),
      minSpacing: 4,
    };
  }

  if (biome === BiomeId.TROPICAL_JUNGLE) {
    // Multi-layered rainforest: dense bamboo/palm thickets & soaring emergent giants with sunlit gaps
    const species: TreeSpecies =
      r < 0.34 ? 'jungle_giant' : r < 0.72 ? 'bamboo' : r < 0.90 ? 'palm' : 'giant_oak';
    const base =
      species === 'bamboo' ? 0.954 : species === 'jungle_giant' ? 0.960 : 0.962;
    return {
      species,
      densityThreshold: modulate(base, 0.62),
      minSpacing: species === 'jungle_giant' || species === 'giant_oak' ? Math.max(3, openSpacing) : openSpacing,
    };
  }

  if (biome === BiomeId.FROZEN_TUNDRA) {
    const species: TreeSpecies = r < 0.62 ? 'dwarf_birch' : 'frost_pine';
    return {
      species,
      densityThreshold: modulate(species === 'dwarf_birch' ? 0.988 : 0.990, 0.55),
      minSpacing: groveCluster > 0.68 ? 2 : 4,
    };
  }

  if (biome === BiomeId.ROCKY_MOUNTAINS) {
    if (height > 63) return null;
    return {
      species: r > 0.35 ? 'gnarled_pine' : 'pine',
      densityThreshold: modulate(height > 54 ? 0.992 : 0.985, 0.6),
      minSpacing: openSpacing,
    };
  }

  if (biome === BiomeId.ALPINE_PEAKS) {
    if (height > 70) return null;
    return {
      species: 'gnarled_pine',
      densityThreshold: modulate(0.994, 0.7),
      minSpacing: 4,
    };
  }

  return null;
}

/**
 * Stamps a procedurally varied tree (individual color tint, wide vertical height variation,
 * lean, branching & canopy lobes).
 */
export function stampVariedTree(
  tx: number,
  baseY: number,
  tz: number,
  species: TreeSpecies,
  seed: number,
  place: PlaceTintedVoxelFn,
  groveFactor = 0.5
): void {
  const s1 = hash2D(tx * 3 + 11, tz * 5 - 7, seed + 101);
  const s2 = hash2D(tx * 7 - 19, tz * 3 + 23, seed + 211);
  const s3 = hash2D(tx * 13 + 5, tz * 11 - 3, seed + 307);
  const s4 = hash2D(tx * 17 - 9, tz * 19 + 13, seed + 409);
  const s5 = hash2D(tx * 23 + 31, tz * 29 - 17, seed + 523);

  // Expressive vertical stature factor [0..1] combining individual genetics (s5 + s1)
  // with a subtle boost inside mature bosquets so canopies form natural multi-story skylines!
  const rawHeight = s5 * 0.72 + s1 * 0.28;
  // Slightly widen extremes (young slender saplings AND towering veteran emergents)
  const heightNorm = Math.max(
    0,
    Math.min(1, rawHeight * 0.88 + (rawHeight * rawHeight) * 0.22 + (groveFactor - 0.5) * 0.14)
  );

  // Per-tree unique color personality!
  // Autumn maples & sakura enjoy slightly wider artistic warmth/value spread
  const warmSpread = species === 'autumn_maple' ? 1.0 : species === 'sakura' ? 0.85 : 0.78;
  const valSpread = species === 'pine' || species === 'gnarled_pine' ? 0.72 : 0.82;
  const leafTint = encodeTreeTint((s1 * 2 - 1) * warmSpread, (s2 * 2 - 1) * valSpread);
  const barkTint = encodeTreeTint((s3 * 2 - 1) * 0.6, (s4 * 2 - 1) * 0.6);

  const stampBlob = (
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    mat: VoxelId
  ) => {
    const minX = Math.floor(cx - rx - 0.5);
    const maxX = Math.ceil(cx + rx + 0.5);
    const minY = Math.floor(cy - ry - 0.5);
    const maxY = Math.ceil(cy + ry + 0.5);
    const minZ = Math.floor(cz - rz - 0.5);
    const maxZ = Math.ceil(cz + rz + 0.5);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const dz = (z - cz) / rz;
          const d2 = dx * dx + dy * dy + dz * dz;
          const edgeNoise = (hash3D(x, y, z, seed + 881) - 0.5) * 0.32;
          if (d2 + edgeNoise <= 1.0) {
            place(x, y, z, mat, leafTint);
          }
        }
      }
    }
  };

  if (species === 'cactus') {
    // Sculpted Desert Saguaro Cactus with 1..2 curving ribbed arms (2..8 blocks tall)!
    const h = 2 + Math.floor(heightNorm * 6.4);
    for (let y = 0; y < h; y++) {
      place(tx, baseY + y, tz, VoxelId.CACTUS, leafTint);
    }
    const alongX = s2 > 0.5;
    if (h >= 4) {
      const arm1Y = 1 + Math.floor(s3 * Math.max(1, h - 3));
      const ax1 = alongX ? 1 : 0;
      const az1 = alongX ? 0 : 1;
      place(tx + ax1, baseY + arm1Y, tz + az1, VoxelId.CACTUS, leafTint);
      place(tx + ax1, baseY + arm1Y + 1, tz + az1, VoxelId.CACTUS, leafTint);
      if (s4 > 0.35 && arm1Y + 2 < h) {
        place(tx + ax1, baseY + arm1Y + 2, tz + az1, VoxelId.CACTUS, leafTint);
      }
      if (s2 > 0.35 && h >= 5) {
        const arm2Y = Math.max(2, Math.floor(h * 0.45));
        place(tx - ax1, baseY + arm2Y, tz - az1, VoxelId.CACTUS, leafTint);
        place(tx - ax1, baseY + arm2Y + 1, tz - az1, VoxelId.CACTUS, leafTint);
      }
    }
    // Occasional golden cactus blossom at top
    if (s4 > 0.68) {
      place(tx, baseY + h, tz, VoxelId.FLOWER_GOLD);
    }
    return;
  }

  if (species === 'palm') {
    // Graceful curved Oasis / Tropical Date Palm with wide vertical variation (5..14 blocks tall)!
    const h = 5 + Math.floor(heightNorm * 9.4);
    const leanDirX = s2 > 0.65 ? 1 : s2 < 0.35 ? -1 : 0;
    const leanDirZ = leanDirX === 0 ? (s3 > 0.5 ? 1 : -1) : s3 > 0.7 ? 1 : 0;
    let cx = tx;
    let cz = tz;
    const bendStep = Math.max(3, Math.floor(h * 0.34));
    for (let y = 0; y < h; y++) {
      if (y === bendStep || y === bendStep * 2) {
        cx += leanDirX;
        cz += leanDirZ;
      }
      place(cx, baseY + y, cz, VoxelId.WOOD_PALM, barkTint);
    }
    const topY = baseY + h;
    place(cx, topY, cz, VoxelId.LEAVES_PALM, leafTint);
    const frondDirs: Array<[number, number]> = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [-1, 1], [1, -1], [-1, -1],
    ];
    for (let i = 0; i < frondDirs.length; i++) {
      const [dx, dz] = frondDirs[i];
      const diag = i >= 4;
      const len = diag ? 2 : 3;
      for (let step = 1; step <= len; step++) {
        const dy = step === 1 ? 0 : step === 2 ? (diag ? -1 : 0) : -1;
        place(cx + dx * step, topY + dy, cz + dz * step, VoxelId.LEAVES_PALM, leafTint);
      }
    }
    return;
  }

  if (species === 'bamboo') {
    // Cluster of 2..4 emerald segmented bamboo stalks with varied vertical heights (4..16 blocks tall)!
    const stalks = 2 + Math.floor(s1 * 3);
    for (let i = 0; i < stalks; i++) {
      const ox = i === 0 ? 0 : Math.round((hash2D(tx + i * 7, tz - i * 3, seed + 511) - 0.5) * 3);
      const oz = i === 0 ? 0 : Math.round((hash2D(tx - i * 5, tz + i * 11, seed + 613) - 0.5) * 3);
      const stalkRoll = hash2D(tx + ox, tz + oz, seed + 719);
      const bh = 4 + Math.floor((stalkRoll * 0.65 + heightNorm * 0.35) * 12.2);
      for (let y = 0; y < bh; y++) {
        place(tx + ox, baseY + y, tz + oz, VoxelId.BAMBOO, leafTint);
      }
      place(tx + ox, baseY + bh, tz + oz, VoxelId.LEAVES_JUNGLE, leafTint);
      place(tx + ox + 1, baseY + bh - 1, tz + oz, VoxelId.LEAVES_JUNGLE, leafTint);
      place(tx + ox - 1, baseY + bh - 1, tz + oz, VoxelId.LEAVES_JUNGLE, leafTint);
      place(tx + ox, baseY + bh - 1, tz + oz + 1, VoxelId.LEAVES_JUNGLE, leafTint);
    }
    return;
  }

  if (species === 'jungle_giant') {
    // Towering Rainforest Mahogany / Kapok Giant (9..21m) with buttressed roots, tiered crown & hanging vines!
    const trunkH = 9 + Math.floor(heightNorm * 12.2);
    for (let y = 0; y < trunkH; y++) {
      place(tx, baseY + y, tz, VoxelId.WOOD_JUNGLE, barkTint);
      place(tx + 1, baseY + y, tz, VoxelId.WOOD_JUNGLE, barkTint);
      place(tx, baseY + y, tz + 1, VoxelId.WOOD_JUNGLE, barkTint);
      place(tx + 1, baseY + y, tz + 1, VoxelId.WOOD_JUNGLE, barkTint);
    }
    // Wide rainforest buttress roots
    for (const [rx, rz] of [[-1, 0], [2, 1], [0, -1], [1, 2]]) {
      place(tx + rx, baseY, tz + rz, VoxelId.WOOD_JUNGLE, barkTint);
      place(tx + rx, baseY + 1, tz + rz, VoxelId.WOOD_JUNGLE, barkTint);
      if (trunkH >= 15) {
        place(tx + rx, baseY + 2, tz + rz, VoxelId.WOOD_JUNGLE, barkTint);
      }
    }
    // Broad layered umbrella canopy + optional mid-height sub-canopy on emergent giants!
    const topY = baseY + trunkH;
    const crownR = 4.2 + s2 * 1.1 + heightNorm * 0.7;
    if (trunkH >= 15) {
      stampFlatDisc(tx + 0.5, topY - 4, tz + 0.5, crownR * 0.72, VoxelId.LEAVES_JUNGLE, leafTint, seed + 41, place);
    }
    stampFlatDisc(tx + 0.5, topY, tz + 0.5, crownR, VoxelId.LEAVES_JUNGLE, leafTint, seed, place);
    stampFlatDisc(tx + 0.5, topY + 2, tz + 0.5, 2.8 + s3 * 0.8 + heightNorm * 0.4, VoxelId.LEAVES_JUNGLE, leafTint, seed + 19, place);
    // Hanging jungle vines around the canopy rim
    for (let v = 0; v < 6; v++) {
      const ang = (v / 6) * Math.PI * 2 + s4 * 2;
      const vx = Math.round(tx + 0.5 + Math.cos(ang) * (crownR - 0.6));
      const vz = Math.round(tz + 0.5 + Math.sin(ang) * (crownR - 0.6));
      const vLen = 3 + Math.floor(hash2D(vx, vz, seed + 821) * (4 + heightNorm * 3));
      for (let vy = 1; vy <= vLen; vy++) {
        place(vx, topY - vy, vz, VoxelId.LEAVES_JUNGLE, leafTint);
      }
    }
    return;
  }

  if (species === 'dwarf_birch') {
    // Low wind-swept Sub-Arctic Dwarf Birch (2..6 blocks tall) with snow-white bark & golden-frost foliage!
    const trunkH = 2 + Math.floor(heightNorm * 4.2);
    const leanX = s2 > 0.55 ? 1 : -1;
    for (let y = 0; y < trunkH; y++) {
      place(tx + (y >= 2 ? leanX : 0), baseY + y, tz, VoxelId.WOOD_BIRCH, barkTint);
    }
    const cx = tx + (trunkH >= 3 ? leanX : 0);
    const leafMat = s3 > 0.48 ? VoxelId.LEAVES_AUTUMN : VoxelId.LEAVES_BIRCH;
    stampBlob(cx, baseY + trunkH + 0.3, tz, 1.7 + s4 * 0.5, 1.15 + heightNorm * 0.65, 1.7 + s3 * 0.5, leafMat);
    if (s4 > 0.4) {
      place(cx, baseY + trunkH + 2, tz, VoxelId.SNOW);
    }
    return;
  }

  if (species === 'frost_pine') {
    // Snow-capped Sub-Arctic Tundra Spruce with broad vertical stature (4..13 blocks tall)!
    const trunkH = 4 + Math.floor(heightNorm * 9.2);
    for (let y = 0; y < trunkH; y++) {
      place(tx, baseY + y, tz, VoxelId.WOOD_PINE, barkTint);
    }
    const skirtStart = trunkH >= 9 ? 3 : 2;
    const crownSlope = Math.min(0.45, 2.8 / Math.max(4, trunkH));
    for (let y = skirtStart; y <= trunkH + 2; y++) {
      const rad = Math.max(0, Math.round((trunkH + 2 - y) * crownSlope));
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > rad + 1) continue;
          if (dx === 0 && dz === 0 && y < trunkH) continue;
          place(tx + dx, baseY + y, tz + dz, VoxelId.LEAVES_PINE, leafTint);
          if (y >= trunkH - 1 || (Math.abs(dx) === rad && hash2D(tx + dx, tz + dz, seed + y) > 0.45)) {
            place(tx + dx, baseY + y + 1, tz + dz, VoxelId.SNOW);
          }
        }
      }
    }
    place(tx, baseY + trunkH + 3, tz, VoxelId.SNOW);
    return;
  }

  if (species === 'oak' || species === 'autumn_maple') {
    const leafMat = species === 'autumn_maple' ? VoxelId.LEAVES_AUTUMN : VoxelId.LEAVES_OAK;
    // Wide vertical variation: from young 3-block stout saplings to soaring 12-block veteran oaks!
    const trunkH = 3 + Math.floor(heightNorm * 9.2);
    const leanX = s2 > 0.72 ? 1 : s2 < 0.24 ? -1 : 0;
    const leanZ = s3 > 0.72 ? 1 : s3 < 0.24 ? -1 : 0;
    const leanStart = Math.max(2, Math.floor(trunkH * 0.55));

    // Flared base roots on taller mature trees
    if (trunkH >= 7) {
      const rootDir = Math.floor(s4 * 4);
      const rdx = rootDir === 0 ? 1 : rootDir === 1 ? -1 : 0;
      const rdz = rootDir === 2 ? 1 : rootDir === 3 ? -1 : 0;
      place(tx + rdx, baseY, tz + rdz, VoxelId.WOOD_OAK, barkTint);
      place(tx - rdz, baseY, tz + rdx, VoxelId.WOOD_OAK, barkTint);
    }

    let topX = tx;
    let topZ = tz;
    for (let y = 0; y < trunkH; y++) {
      const ox = y >= leanStart ? leanX : 0;
      const oz = y >= leanStart ? leanZ : 0;
      topX = tx + ox;
      topZ = tz + oz;
      place(topX, baseY + y, topZ, VoxelId.WOOD_OAK, barkTint);
    }

    // Main irregular canopy crown scaled naturally with tree stature
    const sizeScale = 0.8 + heightNorm * 0.48;
    const rx = (1.85 + s3 * 0.95) * sizeScale;
    const ry = (1.45 + s4 * 0.85) * (0.85 + heightNorm * 0.5);
    const rz = (1.85 + (1 - s3) * 0.95) * sizeScale;
    stampBlob(topX, baseY + trunkH + 0.4 + heightNorm * 0.4, topZ, rx, ry, rz, leafMat);

    // 1..3 asymmetric tiered side lobes + supporting wood branches for natural vertical silhouettes
    const lobeCount = trunkH >= 9 ? 3 : trunkH >= 6 ? 2 : 1;
    for (let i = 0; i < lobeCount; i++) {
      const ang = s4 * Math.PI * 2 + i * ((Math.PI * 2) / Math.max(2, lobeCount) + (s2 - 0.5) * 0.6);
      const dist = (1.15 + s1 * 1.1) * sizeScale;
      const lx = Math.round(topX + Math.cos(ang) * dist);
      const lz = Math.round(topZ + Math.sin(ang) * dist);
      const ly = baseY + trunkH - (i === 0 ? 0 : i === 1 ? 1 : 2);
      place(
        Math.round((topX + lx) * 0.5),
        ly - 1,
        Math.round((topZ + lz) * 0.5),
        VoxelId.WOOD_OAK,
        barkTint
      );
      stampBlob(
        lx,
        ly + 0.5,
        lz,
        (1.4 + s2 * 0.5) * sizeScale,
        (1.25 + s3 * 0.45) * sizeScale,
        (1.4 + s4 * 0.5) * sizeScale,
        leafMat
      );
    }
    return;
  }

  if (species === 'giant_oak') {
    // Cathedral oaks ranging from sturdy 8-block ancients to soaring 17-block canopy monarchs!
    const trunkH = 8 + Math.floor(heightNorm * 9.2);
    // 2x2 sturdy trunk with root buttresses
    for (let y = 0; y < trunkH; y++) {
      place(tx, baseY + y, tz, VoxelId.WOOD_OAK, barkTint);
      place(tx + 1, baseY + y, tz, VoxelId.WOOD_OAK, barkTint);
      place(tx, baseY + y, tz + 1, VoxelId.WOOD_OAK, barkTint);
      place(tx + 1, baseY + y, tz + 1, VoxelId.WOOD_OAK, barkTint);
    }
    // Root flares
    const roots: Array<[number, number]> = [[-1, 0], [2, 1], [0, -1], [1, 2]];
    for (const [rx, rz] of roots) {
      place(tx + rx, baseY, tz + rz, VoxelId.WOOD_OAK, barkTint);
      if (s2 > 0.35) place(tx + rx, baseY + 1, tz + rz, VoxelId.WOOD_OAK, barkTint);
      if (trunkH >= 13) place(tx + rx, baseY + 2, tz + rz, VoxelId.WOOD_OAK, barkTint);
    }

    // 4 spreading boughs + billowing multi-tier vertical crown
    const crownRY = 2.4 + s3 * 0.6 + heightNorm * 1.1;
    stampBlob(tx + 0.5, baseY + trunkH + 1.5, tz + 0.5, 3.5 + s2 * 0.8 + heightNorm * 0.5, crownRY, 3.5 + s4 * 0.8 + heightNorm * 0.5, VoxelId.LEAVES_OAK);
    if (trunkH >= 13) {
      stampBlob(tx + 0.5, baseY + trunkH + 3.4, tz + 0.5, 2.5 + s1 * 0.6, 1.8 + s2 * 0.4, 2.5 + s3 * 0.6, VoxelId.LEAVES_OAK);
    }
    for (let i = 0; i < 4; i++) {
      const ang = s4 * Math.PI * 2 + (i * Math.PI) / 2 + (s1 - 0.5) * 0.4;
      const bLen = 2.5 + hash2D(tx + i, tz - i, seed) * 1.4;
      const bx = Math.round(tx + 0.5 + Math.cos(ang) * bLen);
      const bz = Math.round(tz + 0.5 + Math.sin(ang) * bLen);
      const by = baseY + trunkH - 2 + (i % 3);
      for (let t = 1; t <= 2; t++) {
        place(
          Math.round(tx + 0.5 + Math.cos(ang) * (bLen * t * 0.4)),
          by - 1 + Math.floor(t * 0.5),
          Math.round(tz + 0.5 + Math.sin(ang) * (bLen * t * 0.4)),
          VoxelId.WOOD_OAK,
          barkTint
        );
      }
      stampBlob(bx, by + 0.6, bz, 2.1 + s3 * 0.5, 1.65 + s1 * 0.45, 2.1 + s2 * 0.5, VoxelId.LEAVES_OAK);
    }
    return;
  }

  if (species === 'birch') {
    // Slender silver birches spanning 4..14 blocks tall with graceful airy vertical crowns!
    const trunkH = 4 + Math.floor(heightNorm * 10.2);
    const leanX = s2 > 0.8 ? 1 : s2 < 0.2 ? -1 : 0;
    const topX = tx + leanX;

    for (let y = 0; y < trunkH; y++) {
      const ox = y >= Math.floor(trunkH * 0.65) ? leanX : 0;
      place(tx + ox, baseY + y, tz, VoxelId.WOOD_BIRCH, barkTint);
    }

    // Airy vertical oval crown (teardrop silhouette stretched gracefully on tall birches!)
    const crownH = 2.0 + s3 * 1.0 + heightNorm * 1.6;
    const crownR = 1.35 + s4 * 0.55 + heightNorm * 0.35;
    stampBlob(topX, baseY + trunkH - 0.2, tz, crownR, crownH, crownR, VoxelId.LEAVES_BIRCH);
    stampBlob(topX, baseY + trunkH + Math.round(crownH * 0.78), tz, crownR * 0.65, 1.2 + heightNorm * 0.45, crownR * 0.65, VoxelId.LEAVES_BIRCH);
    return;
  }

  if (species === 'pine') {
    // 3 conifer personalities with dramatic vertical silhouette diversity:
    // spruce (5..14), slender alpine spire (7..17), towering redwood (11..22)!
    const style = s2 < 0.34 ? 'spire' : s2 < 0.76 ? 'spruce' : 'redwood';
    const trunkH =
      style === 'redwood'
        ? 11 + Math.floor(heightNorm * 11.2)
        : style === 'spire'
          ? 7 + Math.floor(heightNorm * 10.2)
          : 5 + Math.floor(heightNorm * 9.2);

    for (let y = 0; y < trunkH; y++) {
      place(tx, baseY + y, tz, VoxelId.WOOD_PINE, barkTint);
    }
    // Root flare on tall redwoods
    if (style === 'redwood' || trunkH >= 15) {
      place(tx + 1, baseY, tz, VoxelId.WOOD_PINE, barkTint);
      place(tx - 1, baseY, tz, VoxelId.WOOD_PINE, barkTint);
      place(tx, baseY, tz + 1, VoxelId.WOOD_PINE, barkTint);
      place(tx, baseY, tz - 1, VoxelId.WOOD_PINE, barkTint);
    }

    const skirtStart =
      style === 'redwood'
        ? Math.max(3, Math.floor(trunkH * 0.34))
        : Math.max(2, Math.floor(trunkH * 0.22));
    const maxR =
      style === 'spire'
        ? 1.7 + heightNorm * 0.55
        : style === 'redwood'
          ? 2.8 + heightNorm * 0.9
          : 2.1 + s3 * 0.6 + heightNorm * 0.6;
    const totalCrown = trunkH - skirtStart + 3;

    for (let i = 0; i <= totalCrown; i++) {
      const y = baseY + skirtStart + i;
      const progress = i / Math.max(1, totalCrown);
      // Alternating wider & narrower tiers like real conifer whorls!
      const tierWave = style === 'spruce' && i % 2 === 1 ? 0.68 : 1.0;
      const r = Math.max(0, (1 - progress) * maxR * tierWave);
      const ir = Math.ceil(r);

      for (let dx = -ir; dx <= ir; dx++) {
        for (let dz = -ir; dz <= ir; dz++) {
          if (dx === 0 && dz === 0 && y < baseY + trunkH) continue;
          const dist = Math.hypot(dx, dz);
          const jitter = (hash3D(tx + dx, y, tz + dz, seed + 517) - 0.5) * 0.55;
          if (dist <= r + jitter) {
            place(tx + dx, y, tz + dz, VoxelId.LEAVES_PINE, leafTint);
          }
        }
      }
    }
    // Sharp spire tip
    place(tx, baseY + skirtStart + totalCrown + 1, tz, VoxelId.LEAVES_PINE, leafTint);
    if (style !== 'spruce' || heightNorm > 0.6) {
      place(tx, baseY + skirtStart + totalCrown + 2, tz, VoxelId.LEAVES_PINE, leafTint);
    }
    return;
  }

  if (species === 'gnarled_pine') {
    // Wind-sculpted rocky mountain pine (3..10 blocks tall): bent trunk + swept asymmetric foliage pads
    const trunkH = 3 + Math.floor(heightNorm * 7.2);
    const windDx = s2 > 0.5 ? 1 : -1;
    const windDz = s3 > 0.5 ? 1 : 0;

    let cx = tx;
    let cz = tz;
    const bend1 = Math.max(2, Math.floor(trunkH * 0.35));
    const bend2 = Math.max(bend1 + 2, Math.floor(trunkH * 0.7));
    for (let y = 0; y < trunkH; y++) {
      if (y === bend1) cx += windDx;
      if (y === bend2) {
        cx += windDx;
        cz += windDz;
      }
      place(cx, baseY + y, cz, VoxelId.WOOD_PINE, barkTint);
    }
    // Swept horizontal wind-beaten bough pads
    stampBlob(cx + windDx * 0.6, baseY + trunkH, cz + windDz * 0.4, 1.8 + s4 * 0.6 + heightNorm * 0.4, 0.95 + heightNorm * 0.35, 1.6 + s3 * 0.5, VoxelId.LEAVES_PINE);
    stampBlob(cx - windDx * 0.5, baseY + trunkH - 1.5, cz, 1.35 + heightNorm * 0.3, 0.9, 1.35 + heightNorm * 0.3, VoxelId.LEAVES_PINE);
    return;
  }

  if (species === 'sakura') {
    // Sweeping curving cherry blossom tree (3..11 blocks tall) with layered cloud pads & petal tips
    const trunkH = 3 + Math.floor(heightNorm * 8.2);
    const curveDir = Math.floor(s2 * 4);
    const cdx = curveDir === 0 ? 1 : curveDir === 1 ? -1 : 0;
    const cdz = curveDir === 2 ? 1 : curveDir === 3 ? -1 : 0;

    let topX = tx;
    let topZ = tz;
    const bendStep = Math.max(2, Math.floor(trunkH * 0.36));
    for (let y = 0; y < trunkH; y++) {
      if (y === bendStep || y === bendStep * 2) {
        topX += cdx;
        topZ += cdz;
      }
      place(topX, baseY + y, topZ, VoxelId.WOOD_OAK, barkTint);
    }

    const scale = 0.85 + heightNorm * 0.42;
    stampBlob(topX, baseY + trunkH + 0.6, topZ, (2.5 + s3 * 0.8) * scale, (1.25 + s4 * 0.35) * scale, (2.5 + s4 * 0.8) * scale, VoxelId.LEAVES_SAKURA);
    stampBlob(topX + cdx * 2, baseY + trunkH - 0.3, topZ + cdz * 2, (1.75 + s1 * 0.55) * scale, 1.05 * scale, (1.75 + s2 * 0.55) * scale, VoxelId.LEAVES_SAKURA);
    if (trunkH >= 8) {
      stampBlob(topX - cdx, baseY + trunkH + 1.8, topZ - cdz, 1.6 * scale, 0.95 * scale, 1.6 * scale, VoxelId.LEAVES_SAKURA);
    }
    for (let i = 0; i < 4; i++) {
      const ang = s3 * Math.PI * 2 + (i * Math.PI) / 2;
      const hx = Math.round(topX + Math.cos(ang) * 2.2 * scale);
      const hz = Math.round(topZ + Math.sin(ang) * 2.2 * scale);
      place(hx, baseY + trunkH - 1, hz, VoxelId.LEAVES_SAKURA, leafTint);
    }
    return;
  }

  if (species === 'acacia') {
    // Diagonal Y-forked savanna trunk (4..11 blocks tall) + flat wide umbrella discs!
    const trunkH = 4 + Math.floor(heightNorm * 7.2);
    const forkAngle = s2 * Math.PI * 2;
    const f1x = Math.cos(forkAngle);
    const f1z = Math.sin(forkAngle);
    const f2x = Math.cos(forkAngle + 2.3 + s3 * 1.1);
    const f2z = Math.sin(forkAngle + 2.3 + s3 * 1.1);

    const lowerStem = Math.max(2, Math.floor(trunkH * 0.54));
    for (let y = 0; y < lowerStem; y++) {
      place(tx, baseY + y, tz, VoxelId.WOOD_ACACIA, barkTint);
    }

    const splitY = baseY + lowerStem;
    const b1Len = Math.max(2, trunkH - lowerStem);
    const b2Len = Math.max(2, Math.floor(b1Len * (0.65 + s4 * 0.3)));

    let e1x = tx;
    let e1z = tz;
    for (let i = 1; i <= b1Len; i++) {
      e1x = Math.round(tx + f1x * Math.min(i, 3));
      e1z = Math.round(tz + f1z * Math.min(i, 3));
      place(e1x, splitY + i - 1, e1z, VoxelId.WOOD_ACACIA, barkTint);
    }
    stampFlatDisc(e1x, splitY + b1Len, e1z, 2.5 + s1 * 1.0 + heightNorm * 0.5, VoxelId.LEAVES_ACACIA, leafTint, seed, place);

    let e2x = tx;
    let e2z = tz;
    for (let i = 1; i <= b2Len; i++) {
      e2x = Math.round(tx + f2x * Math.min(i, 3));
      e2z = Math.round(tz + f2z * Math.min(i, 3));
      place(e2x, splitY + i - 1, e2z, VoxelId.WOOD_ACACIA, barkTint);
    }
    stampFlatDisc(e2x, splitY + b2Len, e2z, 1.85 + s4 * 0.7 + heightNorm * 0.35, VoxelId.LEAVES_ACACIA, leafTint, seed + 77, place);
    return;
  }

  // 'willow' — graceful riverside weeping willow (3..10 blocks tall) with draping vine curtains!
  const trunkH = 3 + Math.floor(heightNorm * 7.2);
  for (let y = 0; y < trunkH; y++) {
    place(tx, baseY + y, tz, VoxelId.WOOD_OAK, barkTint);
  }
  place(tx + 1, baseY, tz, VoxelId.WOOD_OAK, barkTint);
  place(tx, baseY, tz + 1, VoxelId.WOOD_OAK, barkTint);

  const r = 2.3 + s2 * 0.8 + heightNorm * 0.7;
  stampBlob(tx, baseY + trunkH + 0.8, tz, r, 1.55 + s3 * 0.4 + heightNorm * 0.6, r, VoxelId.LEAVES_WILLOW);

  const rimR = Math.round(r);
  for (let dx = -rimR; dx <= rimR; dx++) {
    for (let dz = -rimR; dz <= rimR; dz++) {
      const dist = Math.hypot(dx, dz);
      if (dist >= r - 0.75 && dist <= r + 0.35) {
        const drapeRoll = hash2D(tx + dx * 3, tz + dz * 3, seed + 919);
        if (drapeRoll > 0.32) {
          const dropLen = 2 + Math.floor(drapeRoll * (2.6 + heightNorm * 3.8));
          for (let d = 0; d < dropLen; d++) {
            const vy = baseY + trunkH - d;
            if (vy > baseY) {
              place(tx + dx, vy, tz + dz, VoxelId.LEAVES_WILLOW, leafTint);
            }
          }
        }
      }
    }
  }
}

function stampFlatDisc(
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  mat: VoxelId,
  tint: number,
  seed: number,
  place: PlaceTintedVoxelFn
): void {
  const ir = Math.ceil(radius);
  for (let dx = -ir; dx <= ir; dx++) {
    for (let dz = -ir; dz <= ir; dz++) {
      const d = Math.hypot(dx, dz);
      const jitter = (hash2D(cx + dx, cz + dz, seed + 33) - 0.5) * 0.65;
      if (d <= radius + jitter) {
        place(cx + dx, cy, cz + dz, mat, tint);
        // Slightly mounded inner umbrella top
        if (d <= radius * 0.56) {
          place(cx + dx, cy + 1, cz + dz, mat, tint);
        }
      }
    }
  }
}

/**
 * Stamps an occasional fallen mossy woodland log in Dense Forests & Taiga.
 */
export function stampFallenLog(
  lx: number,
  baseY: number,
  lz: number,
  isPine: boolean,
  seed: number,
  place: PlaceTintedVoxelFn
): void {
  const r1 = hash2D(lx, lz, seed + 661);
  const alongX = r1 > 0.5;
  const len = 3 + Math.floor(hash2D(lx + 7, lz - 3, seed + 773) * 3);
  const wood = isPine ? VoxelId.WOOD_PINE : VoxelId.WOOD_OAK;
  const tint = encodeTreeTint((r1 * 2 - 1) * 0.5, -0.35);

  for (let i = 0; i < len; i++) {
    const wx = lx + (alongX ? i : 0);
    const wz = lz + (alongX ? 0 : i);
    place(wx, baseY, wz, wood, tint);
    if (hash2D(wx * 5, wz * 3, seed + 887) > 0.68) {
      place(wx, baseY + 1, wz, VoxelId.MUSHROOM);
    }
  }
}

/**
 * Picks biome-tailored ground vegetation (tall grass, ferns, shrubs, berry bushes,
 * river reeds, woodland mushrooms, 4 wildflower types, and scree rock clusters) with
 * natural patch clustering so every biome feels organically dressed.
 */
export function pickGroundPlantForColumn(
  biome: BiomeId,
  surface: VoxelId,
  wx: number,
  wz: number,
  riverFactor: number,
  patchNoise: number,
  seed: number
): VoxelId | null {
  const r1 = hash2D(wx * 3 + 19, wz * 5 - 11, seed + 707);
  const r2 = hash2D(wx * 7 - 13, wz * 11 + 29, seed + 809);

  // Riverbank reeds & smooth river pebbles right beside water
  if (biome === BiomeId.RIVER_VALLEY || riverFactor > 0.16) {
    if (surface === VoxelId.SAND && r1 > 0.87) {
      return r2 > 0.3 ? VoxelId.REED : VoxelId.ROCK_CLUSTER;
    }
    if (
      (surface === VoxelId.GRASS || surface === VoxelId.MEADOW_GRASS) &&
      r1 > 0.78
    ) {
      if (r2 < 0.45) return VoxelId.REED;
      if (r2 < 0.78) return VoxelId.TALL_GRASS;
      return r2 < 0.9 ? VoxelId.FLOWER_SKY : VoxelId.FLOWER_GOLD;
    }
    return null;
  }

  // Rocky Mountains: scattered scree boulders, hardy alpine shrubs & sparse grass tufts
  if (biome === BiomeId.ROCKY_MOUNTAINS || biome === BiomeId.ALPINE_PEAKS) {
    if (surface === VoxelId.STONE || surface === VoxelId.CLIFF_STONE || surface === VoxelId.ROCKY_SCREE) {
      if (r1 > 0.925) return VoxelId.ROCK_CLUSTER;
      if (biome === BiomeId.ROCKY_MOUNTAINS && r1 > 0.905) return VoxelId.SHRUB;
      return null;
    }
    if (surface === VoxelId.GRASS || surface === VoxelId.MEADOW_GRASS) {
      if (r1 > 0.88) return r2 > 0.55 ? VoxelId.SHRUB : VoxelId.ROCK_CLUSTER;
      if (r1 > 0.81) return VoxelId.TALL_GRASS;
    }
    return null;
  }

  // Grassy Plains: lush waving tall grass carpets + clustered wildflower meadows + occasional bushes
  if (biome === BiomeId.GRASSY_PLAINS) {
    if (surface !== VoxelId.GRASS && surface !== VoxelId.MEADOW_GRASS) return null;
    // Patchy flower meadows!
    if (patchNoise > 0.25 && r1 > 0.84) {
      if (r2 < 0.36) return VoxelId.FLOWER_GOLD;
      if (r2 < 0.62) return VoxelId.FLOWER_CORAL;
      if (r2 < 0.84) return VoxelId.FLOWER_SKY;
      return VoxelId.FLOWER_LAVENDER;
    }
    if (r1 > 0.72) return VoxelId.TALL_GRASS;
    if (r1 < 0.012) return r2 > 0.5 ? VoxelId.SHRUB : VoxelId.ROCK_CLUSTER;
    return null;
  }

  // Dense Forest: rich fern carpets, berry bushes, toadstools, shrubs & tall grass
  if (biome === BiomeId.DENSE_FOREST) {
    if (surface !== VoxelId.GRASS && surface !== VoxelId.FOREST_MOSS && surface !== VoxelId.MEADOW_GRASS) {
      return null;
    }
    if (r1 > 0.77) return VoxelId.FERN;
    if (r1 > 0.70) return VoxelId.TALL_GRASS;
    if (r1 < 0.026) return r2 > 0.55 ? VoxelId.BERRY_BUSH : VoxelId.SHRUB;
    if (r1 < 0.044) return VoxelId.MUSHROOM;
    if (r1 < 0.056) return VoxelId.ROCK_CLUSTER;
    return null;
  }

  // Whispering Taiga: deep ferns, berry thickets, mossy rocks & mushrooms
  if (biome === BiomeId.PINE_TAIGA) {
    if (surface !== VoxelId.GRASS && surface !== VoxelId.FOREST_MOSS) return null;
    if (r1 > 0.81) return VoxelId.FERN;
    if (r1 < 0.025) return r2 > 0.45 ? VoxelId.BERRY_BUSH : VoxelId.SHRUB;
    if (r1 < 0.042) return VoxelId.MUSHROOM;
    if (r1 < 0.062) return VoxelId.ROCK_CLUSTER;
    return null;
  }

  // Autumn Woods: golden grass, red-cap mushrooms, shrubs & warm blooms
  if (biome === BiomeId.AUTUMN_WOODS) {
    if (surface !== VoxelId.GRASS && surface !== VoxelId.MEADOW_GRASS && surface !== VoxelId.FOREST_MOSS) {
      return null;
    }
    if (r1 > 0.79) return VoxelId.TALL_GRASS;
    if (r1 > 0.74) return VoxelId.FERN;
    if (r1 < 0.024) return VoxelId.MUSHROOM;
    if (r1 < 0.042) return r2 > 0.4 ? VoxelId.FLOWER_GOLD : VoxelId.FLOWER_CORAL;
    if (r1 < 0.055) return VoxelId.SHRUB;
    return null;
  }

  // Blossom Grove: dreamy lavender, sky & coral blossoms + soft grass
  if (biome === BiomeId.BLOSSOM_GROVE) {
    if (surface !== VoxelId.GRASS && surface !== VoxelId.MEADOW_GRASS) return null;
    if (r1 > 0.82) {
      if (r2 < 0.45) return VoxelId.FLOWER_LAVENDER;
      if (r2 < 0.78) return VoxelId.FLOWER_SKY;
      return VoxelId.FLOWER_CORAL;
    }
    if (r1 > 0.72) return VoxelId.TALL_GRASS;
    if (r1 < 0.015) return VoxelId.SHRUB;
    return null;
  }

  // Golden Savanna: dry golden tall grass tufts, thorny shrubs & warm boulders
  if (biome === BiomeId.SUNBAKED_SAVANNA) {
    if (surface !== VoxelId.SAVANNA_GRASS && surface !== VoxelId.GRASS) return null;
    if (r1 > 0.79) return VoxelId.TALL_GRASS;
    if (r1 < 0.02) return VoxelId.SHRUB;
    if (r1 < 0.035) return VoxelId.ROCK_CLUSTER;
    return null;
  }

  // Golden Desert: sparse hardy desert scrub & sandstone boulder clusters
  if (biome === BiomeId.GOLDEN_DESERT) {
    if (surface !== VoxelId.SAND && surface !== VoxelId.RED_SANDSTONE && surface !== VoxelId.SANDSTONE_BRICK) {
      return null;
    }
    if (r1 < 0.014) return VoxelId.SHRUB;
    if (r1 < 0.026) return VoxelId.ROCK_CLUSTER;
    return null;
  }

  // Tropical Jungle: dense lush ferns, vivid coral/gold/lavender orchids, berry shrubs & mushrooms!
  if (biome === BiomeId.TROPICAL_JUNGLE) {
    if (surface !== VoxelId.JUNGLE_GRASS && surface !== VoxelId.FOREST_MOSS && surface !== VoxelId.GRASS) {
      return null;
    }
    if (r1 > 0.68) return VoxelId.FERN;
    if (r1 > 0.58) return VoxelId.TALL_GRASS;
    if (r1 < 0.035) return r2 < 0.45 ? VoxelId.FLOWER_CORAL : r2 < 0.8 ? VoxelId.FLOWER_GOLD : VoxelId.FLOWER_LAVENDER;
    if (r1 < 0.062) return r2 > 0.5 ? VoxelId.BERRY_BUSH : VoxelId.SHRUB;
    if (r1 < 0.08) return VoxelId.MUSHROOM;
    return null;
  }

  // Frozen Tundra: hardy arctic berry shrubs, frost boulders & sparse lichen grass
  if (biome === BiomeId.FROZEN_TUNDRA) {
    if (surface === VoxelId.TUNDRA_MOSS || surface === VoxelId.ROCKY_SCREE) {
      if (r1 > 0.88) return VoxelId.TALL_GRASS;
      if (r1 < 0.022) return VoxelId.BERRY_BUSH;
      if (r1 < 0.042) return VoxelId.SHRUB;
      if (r1 < 0.068) return VoxelId.ROCK_CLUSTER;
    } else if (surface === VoxelId.SNOW && r1 < 0.015) {
      return VoxelId.ROCK_CLUSTER;
    }
    return null;
  }

  return null;
}
