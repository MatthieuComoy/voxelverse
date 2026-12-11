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
  | 'willow';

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
}

/**
 * Picks the appropriate tree species and local density threshold for a biome column.
 */
export function pickTreeForBiome(
  biome: BiomeId,
  wx: number,
  wz: number,
  height: number,
  riverFactor: number,
  seed: number
): TreeCandidate | null {
  const r = hash2D(wx + 31, wz - 17, seed + 613);

  if (biome === BiomeId.RIVER_VALLEY || riverFactor > 0.16) {
    if (riverFactor > 0.14 && riverFactor < 0.34) {
      return { species: r > 0.35 ? 'willow' : 'birch', densityThreshold: 0.986 };
    }
    return { species: r > 0.5 ? 'willow' : 'oak', densityThreshold: 0.991 };
  }

  if (biome === BiomeId.GRASSY_PLAINS) {
    // Wide open sunlit prairies punctuated by iconic lone oaks & occasional birch copses
    return {
      species: r < 0.72 ? 'oak' : r < 0.9 ? 'birch' : 'giant_oak',
      densityThreshold: 0.9945,
    };
  }

  if (biome === BiomeId.DENSE_FOREST) {
    // Lush layered woodland: oaks, silver birches, occasional towering cathedral oaks & pines
    if (r < 0.08) return { species: 'giant_oak', densityThreshold: 0.958 };
    if (r < 0.56) return { species: 'oak', densityThreshold: 0.954 };
    if (r < 0.84) return { species: 'birch', densityThreshold: 0.954 };
    return { species: 'pine', densityThreshold: 0.956 };
  }

  if (biome === BiomeId.PINE_TAIGA) {
    if (r < 0.84) return { species: 'pine', densityThreshold: 0.958 };
    if (r < 0.94) return { species: 'birch', densityThreshold: 0.962 };
    return { species: 'gnarled_pine', densityThreshold: 0.962 };
  }

  if (biome === BiomeId.AUTUMN_WOODS) {
    if (r < 0.68) return { species: 'autumn_maple', densityThreshold: 0.964 };
    if (r < 0.88) return { species: 'birch', densityThreshold: 0.966 };
    return { species: 'oak', densityThreshold: 0.968 };
  }

  if (biome === BiomeId.BLOSSOM_GROVE) {
    if (r < 0.76) return { species: 'sakura', densityThreshold: 0.972 };
    return { species: 'birch', densityThreshold: 0.975 };
  }

  if (biome === BiomeId.SUNBAKED_SAVANNA) {
    return { species: 'acacia', densityThreshold: 0.987 };
  }

  if (biome === BiomeId.ROCKY_MOUNTAINS) {
    if (height > 63) return null;
    return {
      species: r > 0.35 ? 'gnarled_pine' : 'pine',
      densityThreshold: height > 54 ? 0.991 : 0.984,
    };
  }

  if (biome === BiomeId.ALPINE_PEAKS) {
    if (height > 70) return null;
    return { species: 'gnarled_pine', densityThreshold: 0.994 };
  }

  return null;
}

/**
 * Stamps a procedurally varied tree (individual color tint, size, lean, branching & canopy lobes).
 */
export function stampVariedTree(
  tx: number,
  baseY: number,
  tz: number,
  species: TreeSpecies,
  seed: number,
  place: PlaceTintedVoxelFn
): void {
  const s1 = hash2D(tx * 3 + 11, tz * 5 - 7, seed + 101);
  const s2 = hash2D(tx * 7 - 19, tz * 3 + 23, seed + 211);
  const s3 = hash2D(tx * 13 + 5, tz * 11 - 3, seed + 307);
  const s4 = hash2D(tx * 17 - 9, tz * 19 + 13, seed + 409);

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

  if (species === 'oak' || species === 'autumn_maple') {
    const leafMat = species === 'autumn_maple' ? VoxelId.LEAVES_AUTUMN : VoxelId.LEAVES_OAK;
    const trunkH = 4 + Math.floor(s1 * 4.2); // 4..8 blocks tall
    const leanX = s2 > 0.72 ? 1 : s2 < 0.24 ? -1 : 0;
    const leanZ = s3 > 0.72 ? 1 : s3 < 0.24 ? -1 : 0;
    const leanStart = Math.max(2, Math.floor(trunkH * 0.55));

    // Flared base roots on larger trees
    if (trunkH >= 6) {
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

    // Main irregular canopy crown
    const rx = 2.0 + s3 * 1.15;
    const ry = 1.65 + s4 * 0.9;
    const rz = 2.0 + (1 - s3) * 1.15;
    stampBlob(topX, baseY + trunkH + 0.4, topZ, rx, ry, rz, leafMat);

    // 1..2 asymmetric side lobes + supporting wood branches for natural silhouettes!
    const lobeCount = trunkH >= 6 ? 2 : 1;
    for (let i = 0; i < lobeCount; i++) {
      const ang = s4 * Math.PI * 2 + i * (Math.PI * 0.95 + s2 * 0.8);
      const dist = 1.3 + s1 * 1.1;
      const lx = Math.round(topX + Math.cos(ang) * dist);
      const lz = Math.round(topZ + Math.sin(ang) * dist);
      const ly = baseY + trunkH - (i === 0 ? 0 : 1);
      // Branch stub
      place(
        Math.round((topX + lx) * 0.5),
        ly - 1,
        Math.round((topZ + lz) * 0.5),
        VoxelId.WOOD_OAK,
        barkTint
      );
      stampBlob(lx, ly + 0.5, lz, 1.55 + s2 * 0.55, 1.35 + s3 * 0.4, 1.55 + s4 * 0.55, leafMat);
    }
    return;
  }

  if (species === 'giant_oak') {
    const trunkH = 8 + Math.floor(s1 * 5); // 8..12 blocks tall cathedral oak!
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
    }

    // 4 spreading boughs + billowing multi-lobe crown
    stampBlob(tx + 0.5, baseY + trunkH + 1.5, tz + 0.5, 3.6 + s2 * 0.8, 2.5 + s3 * 0.6, 3.6 + s4 * 0.8, VoxelId.LEAVES_OAK);
    for (let i = 0; i < 4; i++) {
      const ang = s4 * Math.PI * 2 + (i * Math.PI) / 2 + (s1 - 0.5) * 0.4;
      const bLen = 2.6 + hash2D(tx + i, tz - i, seed) * 1.4;
      const bx = Math.round(tx + 0.5 + Math.cos(ang) * bLen);
      const bz = Math.round(tz + 0.5 + Math.sin(ang) * bLen);
      const by = baseY + trunkH - 1 + (i % 2);
      // Branch line
      for (let t = 1; t <= 2; t++) {
        place(
          Math.round(tx + 0.5 + Math.cos(ang) * (bLen * t * 0.4)),
          by - 1 + Math.floor(t * 0.5),
          Math.round(tz + 0.5 + Math.sin(ang) * (bLen * t * 0.4)),
          VoxelId.WOOD_OAK,
          barkTint
        );
      }
      stampBlob(bx, by + 0.6, bz, 2.2 + s3 * 0.5, 1.7 + s1 * 0.4, 2.2 + s2 * 0.5, VoxelId.LEAVES_OAK);
    }
    return;
  }

  if (species === 'birch') {
    const trunkH = 5 + Math.floor(s1 * 5); // 5..9 slender birch
    const leanX = s2 > 0.8 ? 1 : s2 < 0.2 ? -1 : 0;
    const topX = tx + leanX;

    for (let y = 0; y < trunkH; y++) {
      const ox = y >= Math.floor(trunkH * 0.65) ? leanX : 0;
      place(tx + ox, baseY + y, tz, VoxelId.WOOD_BIRCH, barkTint);
    }

    // Airy vertical oval crown (teardrop silhouette!)
    const crownH = 2.4 + s3 * 1.2;
    const crownR = 1.55 + s4 * 0.7;
    stampBlob(topX, baseY + trunkH - 0.2, tz, crownR, crownH, crownR, VoxelId.LEAVES_BIRCH);
    // High sun-catching crown tuft
    stampBlob(topX, baseY + trunkH + Math.round(crownH * 0.75), tz, crownR * 0.65, 1.15, crownR * 0.65, VoxelId.LEAVES_BIRCH);
    return;
  }

  if (species === 'pine') {
    // 3 conifer personalities: slender spire, classic tiered spruce, or tall redwood!
    const style = s2 < 0.34 ? 'spire' : s2 < 0.78 ? 'spruce' : 'redwood';
    const trunkH =
      style === 'redwood'
        ? 10 + Math.floor(s1 * 5)
        : style === 'spire'
          ? 7 + Math.floor(s1 * 5)
          : 6 + Math.floor(s1 * 4);

    for (let y = 0; y < trunkH; y++) {
      place(tx, baseY + y, tz, VoxelId.WOOD_PINE, barkTint);
    }
    // Root flare on tall redwoods
    if (style === 'redwood') {
      place(tx + 1, baseY, tz, VoxelId.WOOD_PINE, barkTint);
      place(tx - 1, baseY, tz, VoxelId.WOOD_PINE, barkTint);
      place(tx, baseY, tz + 1, VoxelId.WOOD_PINE, barkTint);
      place(tx, baseY, tz - 1, VoxelId.WOOD_PINE, barkTint);
    }

    const skirtStart = style === 'redwood' ? Math.max(3, Math.floor(trunkH * 0.32)) : 2;
    const maxR = style === 'spire' ? 1.85 : style === 'redwood' ? 3.2 : 2.5 + s3 * 0.7;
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
    if (style !== 'spruce') {
      place(tx, baseY + skirtStart + totalCrown + 2, tz, VoxelId.LEAVES_PINE, leafTint);
    }
    return;
  }

  if (species === 'gnarled_pine') {
    // Wind-sculpted rocky mountain pine: bent trunk + swept asymmetric foliage pads
    const trunkH = 4 + Math.floor(s1 * 3.5);
    const windDx = s2 > 0.5 ? 1 : -1;
    const windDz = s3 > 0.5 ? 1 : 0;

    let cx = tx;
    let cz = tz;
    for (let y = 0; y < trunkH; y++) {
      if (y === 2) cx += windDx;
      if (y === 4) {
        cx += windDx;
        cz += windDz;
      }
      place(cx, baseY + y, cz, VoxelId.WOOD_PINE, barkTint);
    }
    // Swept horizontal wind-beaten bough pads
    stampBlob(cx + windDx * 0.6, baseY + trunkH, cz + windDz * 0.4, 2.0 + s4 * 0.6, 1.0, 1.7 + s3 * 0.5, VoxelId.LEAVES_PINE);
    stampBlob(cx - windDx * 0.5, baseY + trunkH - 1.5, cz, 1.4, 0.9, 1.4, VoxelId.LEAVES_PINE);
    return;
  }

  if (species === 'sakura') {
    // Sweeping curving cherry blossom tree with layered cloud pads & petal tips
    const trunkH = 4 + Math.floor(s1 * 3.5);
    const curveDir = Math.floor(s2 * 4);
    const cdx = curveDir === 0 ? 1 : curveDir === 1 ? -1 : 0;
    const cdz = curveDir === 2 ? 1 : curveDir === 3 ? -1 : 0;

    let topX = tx;
    let topZ = tz;
    for (let y = 0; y < trunkH; y++) {
      if (y >= 2 && y % 2 === 0) {
        topX += cdx;
        topZ += cdz;
      }
      place(topX, baseY + y, topZ, VoxelId.WOOD_OAK, barkTint);
    }

    // Broad cloud-like cherry blossom layers
    stampBlob(topX, baseY + trunkH + 0.6, topZ, 2.8 + s3 * 0.9, 1.35 + s4 * 0.35, 2.8 + s4 * 0.9, VoxelId.LEAVES_SAKURA);
    stampBlob(topX + cdx * 2, baseY + trunkH - 0.3, topZ + cdz * 2, 1.9 + s1 * 0.6, 1.05, 1.9 + s2 * 0.6, VoxelId.LEAVES_SAKURA);
    // Occasional delicate hanging blossom tips
    for (let i = 0; i < 4; i++) {
      const ang = s3 * Math.PI * 2 + (i * Math.PI) / 2;
      const hx = Math.round(topX + Math.cos(ang) * 2.2);
      const hz = Math.round(topZ + Math.sin(ang) * 2.2);
      place(hx, baseY + trunkH - 1, hz, VoxelId.LEAVES_SAKURA, leafTint);
    }
    return;
  }

  if (species === 'acacia') {
    // Diagonal Y-forked savanna trunk + flat wide umbrella discs!
    const trunkH = 5 + Math.floor(s1 * 3);
    const forkAngle = s2 * Math.PI * 2;
    const f1x = Math.cos(forkAngle);
    const f1z = Math.sin(forkAngle);
    const f2x = Math.cos(forkAngle + 2.3 + s3 * 1.1);
    const f2z = Math.sin(forkAngle + 2.3 + s3 * 1.1);

    // Lower stem
    for (let y = 0; y < Math.floor(trunkH * 0.55); y++) {
      place(tx, baseY + y, tz, VoxelId.WOOD_ACACIA, barkTint);
    }

    const splitY = baseY + Math.floor(trunkH * 0.55);
    const b1Len = 2 + Math.floor(s3 * 2);
    const b2Len = 2 + Math.floor(s4 * 1.8);

    // Main angled branch + flat wide umbrella crown
    let e1x = tx;
    let e1z = tz;
    for (let i = 1; i <= b1Len; i++) {
      e1x = Math.round(tx + f1x * i);
      e1z = Math.round(tz + f1z * i);
      place(e1x, splitY + i - 1, e1z, VoxelId.WOOD_ACACIA, barkTint);
    }
    stampFlatDisc(e1x, splitY + b1Len, e1z, 2.7 + s1 * 1.0, VoxelId.LEAVES_ACACIA, leafTint, seed, place);

    // Secondary lower forked umbrella disc
    let e2x = tx;
    let e2z = tz;
    for (let i = 1; i <= b2Len; i++) {
      e2x = Math.round(tx + f2x * i);
      e2z = Math.round(tz + f2z * i);
      place(e2x, splitY + i - 1, e2z, VoxelId.WOOD_ACACIA, barkTint);
    }
    stampFlatDisc(e2x, splitY + b2Len, e2z, 1.9 + s4 * 0.7, VoxelId.LEAVES_ACACIA, leafTint, seed + 77, place);
    return;
  }

  // 'willow' — graceful riverside weeping willow with draping vine curtains!
  const trunkH = 4 + Math.floor(s1 * 3);
  for (let y = 0; y < trunkH; y++) {
    place(tx, baseY + y, tz, VoxelId.WOOD_OAK, barkTint);
  }
  place(tx + 1, baseY, tz, VoxelId.WOOD_OAK, barkTint);
  place(tx, baseY, tz + 1, VoxelId.WOOD_OAK, barkTint);

  const r = 2.6 + s2 * 0.8;
  stampBlob(tx, baseY + trunkH + 0.8, tz, r, 1.7 + s3 * 0.4, r, VoxelId.LEAVES_WILLOW);

  // Draping weeping willow curtains around the outer canopy rim
  const rimR = Math.round(r);
  for (let dx = -rimR; dx <= rimR; dx++) {
    for (let dz = -rimR; dz <= rimR; dz++) {
      const dist = Math.hypot(dx, dz);
      if (dist >= r - 0.75 && dist <= r + 0.35) {
        const drapeRoll = hash2D(tx + dx * 3, tz + dz * 3, seed + 919);
        if (drapeRoll > 0.32) {
          const dropLen = 2 + Math.floor(drapeRoll * 3.6);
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

  return null;
}
