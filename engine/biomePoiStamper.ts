import { CHUNK_SIZE } from '../constants';
import { BiomePoiId, KingdomDescriptor, LandmarkDescriptor, VoxelId } from '../types';
import { stampMountainMineIntoChunk } from './mineGenerator';
import { hash2D } from './noise';

export type PlacePoiVoxelFn = (
  wx: number,
  y: number,
  wz: number,
  id: VoxelId,
  tintByte?: number
) => void;

/**
 * Stamps any of the 60 bespoke Biome Points of Interest directly into a 16×112×16 terrain chunk.
 * Uses fast chunk-AABB culling so unrelated chunks exit immediately, and deterministic local helpers
 * so every POI looks iconic, walkable, and richly lit day and night.
 */
export function stampBiomePoiIntoChunk(
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlacePoiVoxelFn,
  getExisting?: (wx: number, y: number, wz: number) => VoxelId
): void {
  const subtype = lm.poiSubtype;
  if (!subtype) return;

  // Deep mountain-backed mines span multiple chunks via their dedicated multi-branch tunnel stamper
  if (subtype === 'mountain_mine_entrance' && lm.mineLayout) {
    stampMountainMineIntoChunk(lm, chunkBaseX, chunkBaseZ, seed, place, getExisting);
    return;
  }

  const cx = lm.centerX;
  const cz = lm.centerZ;
  const y0 = lm.baseY;
  const R = Math.max(12, lm.radius);
  const kTint = kingdom.paletteIdx + 1;

  if (
    cx + R + 3 < chunkBaseX ||
    cx - R - 3 >= chunkBaseX + CHUNK_SIZE ||
    cz + R + 3 < chunkBaseZ ||
    cz - R - 3 >= chunkBaseZ + CHUNK_SIZE
  ) {
    return;
  }

  const set = (dx: number, dy: number, dz: number, vox: VoxelId, tint = 0) => {
    const wx = cx + dx;
    const wz = cz + dz;
    if (wx < chunkBaseX || wx >= chunkBaseX + CHUNK_SIZE || wz < chunkBaseZ || wz >= chunkBaseZ + CHUNK_SIZE) {
      return;
    }
    place(wx, y0 + dy, wz, vox, tint);
  };

  const box = (
    x0: number,
    dy0: number,
    z0: number,
    x1: number,
    dy1: number,
    z1: number,
    vox: VoxelId,
    tint = 0
  ) => {
    const minX = Math.max(cx + x0, chunkBaseX);
    const maxX = Math.min(cx + x1, chunkBaseX + CHUNK_SIZE - 1);
    const minZ = Math.max(cz + z0, chunkBaseZ);
    const maxZ = Math.min(cz + z1, chunkBaseZ + CHUNK_SIZE - 1);
    if (minX > maxX || minZ > maxZ) return;
    for (let wx = minX; wx <= maxX; wx++) {
      for (let wz = minZ; wz <= maxZ; wz++) {
        for (let dy = dy0; dy <= dy1; dy++) {
          place(wx, y0 + dy, wz, vox, tint);
        }
      }
    }
  };

  const clear = (x0: number, dy0: number, z0: number, x1: number, dy1: number, z1: number) =>
    box(x0, dy0, z0, x1, dy1, z1, VoxelId.AIR);

  const circlePad = (rad: number, topVox: VoxelId, subVox: VoxelId, clearH = 18) => {
    const minX = Math.max(cx - rad, chunkBaseX);
    const maxX = Math.min(cx + rad, chunkBaseX + CHUNK_SIZE - 1);
    const minZ = Math.max(cz - rad, chunkBaseZ);
    const maxZ = Math.min(cz + rad, chunkBaseZ + CHUNK_SIZE - 1);
    if (minX > maxX || minZ > maxZ) return;
    for (let wx = minX; wx <= maxX; wx++) {
      for (let wz = minZ; wz <= maxZ; wz++) {
        const d = Math.hypot(wx - cx, wz - cz);
        if (d > rad + 0.35) continue;
        for (let dy = -3; dy <= -1; dy++) place(wx, y0 + dy, wz, subVox);
        place(wx, y0, wz, topVox);
        for (let dy = 1; dy <= clearH; dy++) place(wx, y0 + dy, wz, VoxelId.AIR);
      }
    }
  };

  const lanternPost = (dx: number, dz: number, h: number, postVox: VoxelId) => {
    for (let dy = 1; dy <= h; dy++) set(dx, dy, dz, postVox);
    set(dx, h + 1, dz, VoxelId.LANTERN);
  };

  const campfire = (dx: number, dz: number) => {
    set(dx, 0, dz, VoxelId.COBBLE);
    set(dx, 1, dz, VoxelId.CAMPFIRE_EMBER);
    set(dx - 1, 1, dz, VoxelId.LOG_STACK);
    set(dx + 1, 1, dz, VoxelId.LOG_STACK);
    set(dx, 1, dz - 1, VoxelId.ROCK_CLUSTER);
    set(dx, 1, dz + 1, VoxelId.ROCK_CLUSTER);
  };

  const treeMini = (
    dx: number,
    dz: number,
    trunkH: number,
    trunkVox: VoxelId,
    leafVox: VoxelId,
    crownR = 2,
    palm = false
  ) => {
    for (let dy = 1; dy <= trunkH; dy++) {
      const lean = palm && dy > trunkH / 2 ? 1 : 0;
      set(dx + lean, dy, dz, trunkVox);
    }
    const topX = dx + (palm ? 1 : 0);
    if (palm) {
      set(topX, trunkH + 1, dz, leafVox);
      for (let s = 1; s <= 3; s++) {
        const drop = s === 3 ? -1 : 0;
        set(topX + s, trunkH + 1 + drop, dz, leafVox);
        set(topX - s, trunkH + 1 + drop, dz, leafVox);
        set(topX, trunkH + 1 + drop, dz + s, leafVox);
        set(topX, trunkH + 1 + drop, dz - s, leafVox);
      }
      set(topX + 2, trunkH, dz + 2, leafVox);
      set(topX - 2, trunkH, dz - 2, leafVox);
      set(topX + 2, trunkH, dz - 2, leafVox);
      set(topX - 2, trunkH, dz + 2, leafVox);
    } else {
      for (let lx = -crownR; lx <= crownR; lx++) {
        for (let lz = -crownR; lz <= crownR; lz++) {
          for (let ly = 0; ly <= crownR; ly++) {
            const dist = Math.hypot(lx, lz) + ly * 0.7;
            if (dist <= crownR + 0.45) {
              set(topX + lx, trunkH + ly, dz + lz, leafVox);
            }
          }
        }
      }
    }
  };

  const pavilion = (
    halfW: number,
    halfD: number,
    wallH: number,
    floorVox: VoxelId,
    postVox: VoxelId,
    roofVox: VoxelId,
    roofAccent: VoxelId,
    tint = 0
  ) => {
    box(-halfW, 0, -halfD, halfW, 0, halfD, floorVox);
    for (const sx of [-halfW, halfW]) {
      for (const sz of [-halfD, halfD]) {
        box(sx, 1, sz, sx, wallH, sz, postVox);
      }
    }
    box(-halfW - 1, wallH + 1, -halfD - 1, halfW + 1, wallH + 1, halfD + 1, roofVox, tint);
    box(-halfW + 1, wallH + 2, -halfD + 1, halfW - 1, wallH + 2, halfD - 1, roofVox, tint);
    box(-Math.max(0, halfW - 2), wallH + 3, -Math.max(0, halfD - 2), Math.max(0, halfW - 2), wallH + 3, Math.max(0, halfD - 2), roofAccent);
    set(0, wallH, 0, VoxelId.LANTERN);
  };

  const cabin = (
    halfW: number,
    halfD: number,
    wallH: number,
    wallVox: VoxelId,
    cornerVox: VoxelId,
    roofVox: VoxelId,
    floorVox: VoxelId
  ) => {
    box(-halfW, 0, -halfD, halfW, 0, halfD, floorVox);
    box(-halfW, 1, -halfD, halfW, wallH, halfD, wallVox);
    clear(-halfW + 1, 1, -halfD + 1, halfW - 1, wallH, halfD - 1);
    for (const sx of [-halfW, halfW]) {
      for (const sz of [-halfD, halfD]) {
        box(sx, 1, sz, sx, wallH, sz, cornerVox);
      }
    }
    // Front doorway (+Z) & glowing windows
    clear(-1, 1, halfD, 1, 3, halfD);
    set(-halfW, 2, 0, VoxelId.WINDOW_LIT);
    set(halfW, 2, 0, VoxelId.WINDOW_LIT);
    set(0, 2, -halfD, VoxelId.WINDOW_LIT);
    // Pitched gable roof
    for (let step = 0; step <= halfW + 1; step++) {
      const rw = halfW + 1 - step;
      if (rw < 0) break;
      box(-rw, wallH + 1 + step, -halfD - 1, rw, wallH + 1 + step, halfD + 1, roofVox);
    }
    // Cozy interior table & lantern
    set(0, 1, -1, VoxelId.TABLE_WOOD);
    set(0, wallH, 0, VoxelId.LANTERN);
  };

  const stampWaterBasin = (
    rad: number,
    rimVox: VoxelId,
    groundVox: VoxelId,
    subVox: VoxelId,
    depth = 2
  ) => {
    circlePad(rad + 4, groundVox, subVox, 16);
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        const d = Math.hypot(dx, dz);
        if (d <= rad - 0.5) {
          for (let dy = -depth; dy <= -1; dy++) set(dx, dy, dz, VoxelId.WATER);
          set(dx, 0, dz, VoxelId.WATER);
          set(dx, -depth - 1, dz, subVox);
        } else if (d <= rad + 0.9) {
          set(dx, 0, dz, rimVox);
        }
      }
    }
  };

  const stampPoi = (id: BiomePoiId) => {
    switch (id) {
      // =====================================================================
      // 1. GOLDEN DESERT (6)
      // =====================================================================
      case 'desert_pyramid': {
        circlePad(15, VoxelId.SAND, VoxelId.SANDSTONE_BRICK, 22);
        // 23x23 stepped golden sandstone pyramid rising 14 blocks + golden capstone!
        for (let step = 0; step <= 11; step++) {
          const r = 11 - step;
          box(-r, 1 + step, -r, r, 1 + step, r, VoxelId.SANDSTONE_BRICK);
          if (r >= 2 && step % 3 === 1) {
            box(-r, 1 + step, -r, r, 1 + step, -r, VoxelId.RED_SANDSTONE);
            box(-r, 1 + step, r, r, 1 + step, r, VoxelId.RED_SANDSTONE);
          }
        }
        // Golden pyramidion capstone
        box(-1, 13, -1, 1, 14, 1, VoxelId.BANNER_GOLD);
        set(0, 15, 0, VoxelId.BANNER_GOLD);
        // Grand arched tomb entrance (+Z) & torch-lit burial chamber inside!
        box(-2, 1, 10, 2, 5, 12, VoxelId.RED_SANDSTONE);
        clear(-1, 1, 4, 1, 4, 12);
        clear(-4, 1, -4, 4, 5, 4);
        box(-4, 0, -4, 4, 0, 4, VoxelId.SANDSTONE_BRICK);
        // Sarcophagus & glowing treasure crystal
        box(-1, 1, -2, 1, 2, 1, VoxelId.BANNER_GOLD);
        set(0, 3, -1, VoxelId.CRYSTAL);
        set(-3, 2, -3, VoxelId.LANTERN);
        set(3, 2, -3, VoxelId.LANTERN);
        set(-3, 2, 3, VoxelId.LANTERN);
        set(3, 2, 3, VoxelId.LANTERN);
        lanternPost(-3, 13, 3, VoxelId.SANDSTONE_BRICK);
        lanternPost(3, 13, 3, VoxelId.SANDSTONE_BRICK);
        break;
      }

      case 'desert_oasis': {
        stampWaterBasin(6, VoxelId.GRASS, VoxelId.SAND, VoxelId.SANDSTONE_BRICK, 2);
        // Lush emerald grass & reed fringe around the clear desert spring
        for (let dx = -9; dx <= 9; dx++) {
          for (let dz = -9; dz <= 9; dz++) {
            const d = Math.hypot(dx, dz);
            if (d > 5.8 && d <= 9.2) {
              set(dx, 0, dz, d < 7.8 ? VoxelId.MEADOW_GRASS : VoxelId.GRASS);
              if (d < 7.0 && hash2D(cx + dx, cz + dz, seed + 19) > 0.62) {
                set(dx, 1, dz, VoxelId.REED);
              } else if (hash2D(cx + dx, cz + dz, seed + 37) > 0.82) {
                set(dx, 1, dz, VoxelId.FLOWER_GOLD);
              }
            }
          }
        }
        // 4 date palms leaning over the turquoise water
        treeMini(-7, -5, 7, VoxelId.WOOD_PALM, VoxelId.LEAVES_PALM, 2, true);
        treeMini(7, -6, 8, VoxelId.WOOD_PALM, VoxelId.LEAVES_PALM, 2, true);
        treeMini(-6, 7, 6, VoxelId.WOOD_PALM, VoxelId.LEAVES_PALM, 2, true);
        treeMini(7, 6, 7, VoxelId.WOOD_PALM, VoxelId.LEAVES_PALM, 2, true);
        // Small shaded desert traveler pavilion & campfire on south bank
        box(-2, 0, 8, 2, 0, 12, VoxelId.SANDSTONE_BRICK);
        for (const sx of [-2, 2]) {
          for (const sz of [8, 12]) box(sx, 1, sz, sx, 3, sz, VoxelId.SANDSTONE_BRICK);
        }
        box(-2, 4, 8, 2, 4, 12, VoxelId.TEAL_GLAZE_TILE);
        set(0, 5, 10, VoxelId.BANNER_GOLD);
        set(0, 3, 10, VoxelId.LANTERN);
        campfire(5, 9);
        break;
      }

      case 'desert_obelisk_ruins': {
        circlePad(13, VoxelId.SAND, VoxelId.SANDSTONE_BRICK, 20);
        box(-9, 0, -9, 9, 0, 9, VoxelId.SANDSTONE_BRICK);
        // Twin tall sandstone obelisks tipped with gold & teal glaze
        for (const ox of [-5, 5]) {
          box(ox - 1, 1, -2, ox + 1, 13, 0, VoxelId.SANDSTONE_BRICK);
          box(ox - 1, 5, -2, ox + 1, 5, 0, VoxelId.TEAL_GLAZE_TILE);
          box(ox - 1, 10, -2, ox + 1, 10, 0, VoxelId.TEAL_GLAZE_TILE);
          set(ox, 14, -1, VoxelId.BANNER_GOLD);
          set(ox, 15, -1, VoxelId.BANNER_GOLD);
        }
        // Broken colonnade & sunken altar
        const pillars: Array<[number, number, number]> = [
          [-8, -7, 7], [-4, -7, 5], [4, -7, 8], [8, -7, 4],
          [-8, 6, 6], [8, 6, 5], [-3, 7, 3], [3, 7, 4],
        ];
        for (const [px, pz, ph] of pillars) {
          box(px, 1, pz, px + 1, ph, pz + 1, VoxelId.SANDSTONE_BRICK);
        }
        box(-2, 1, 2, 2, 2, 4, VoxelId.RED_SANDSTONE);
        set(0, 3, 3, VoxelId.CRYSTAL);
        lanternPost(-2, 5, 2, VoxelId.SANDSTONE_BRICK);
        lanternPost(2, 5, 2, VoxelId.SANDSTONE_BRICK);
        break;
      }

      case 'desert_caravanserai': {
        circlePad(14, VoxelId.SAND, VoxelId.SANDSTONE_BRICK, 16);
        // Walled sandstone courtyard with battlements & teal domed gatehouse
        box(-10, 0, -10, 10, 0, 10, VoxelId.SANDSTONE_BRICK);
        box(-10, 1, -10, 10, 5, 10, VoxelId.SANDSTONE_BRICK);
        clear(-8, 1, -8, 8, 6, 8);
        // Battlements
        for (let i = -10; i <= 10; i += 2) {
          set(i, 6, -10, VoxelId.SANDSTONE_BRICK);
          set(i, 6, 10, VoxelId.SANDSTONE_BRICK);
          set(-10, 6, i, VoxelId.SANDSTONE_BRICK);
          set(10, 6, i, VoxelId.SANDSTONE_BRICK);
        }
        // Front arched gatehouse (+Z) with turquoise dome
        clear(-2, 1, 8, 2, 4, 11);
        box(-3, 5, 8, 3, 7, 11, VoxelId.SANDSTONE_BRICK);
        box(-2, 8, 9, 2, 9, 10, VoxelId.TEAL_GLAZE_TILE);
        set(0, 10, 9, VoxelId.BANNER_GOLD);
        // Shaded bazaar stalls along courtyard walls
        box(-7, 1, -7, -3, 3, -5, VoxelId.TEAL_GLAZE_TILE);
        clear(-6, 1, -6, -4, 2, -5);
        box(3, 1, -7, 7, 3, -5, VoxelId.AWNING_STRIPE, kTint);
        clear(4, 1, -6, 6, 2, -5);
        // Central well & campfire
        box(-1, 1, -1, 1, 1, 1, VoxelId.WHITE_MARBLE);
        set(0, 1, 0, VoxelId.WATER);
        campfire(0, 4);
        lanternPost(-4, 9, 3, VoxelId.SANDSTONE_BRICK);
        lanternPost(4, 9, 3, VoxelId.SANDSTONE_BRICK);
        break;
      }

      case 'desert_sundial': {
        circlePad(12, VoxelId.WHITE_MARBLE, VoxelId.SANDSTONE_BRICK, 18);
        // Concentric inlaid golden & turquoise astronomical dial rings
        for (let dx = -10; dx <= 10; dx++) {
          for (let dz = -10; dz <= 10; dz++) {
            const d = Math.hypot(dx, dz);
            if (d > 9.3 && d <= 10.4) set(dx, 0, dz, VoxelId.TEAL_GLAZE_TILE);
            else if (d > 5.4 && d <= 6.2) set(dx, 0, dz, VoxelId.BANNER_GOLD);
          }
        }
        // 12 hour marker plinths
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const mx = Math.round(Math.cos(ang) * 9);
          const mz = Math.round(Math.sin(ang) * 9);
          set(mx, 1, mz, VoxelId.SANDSTONE_BRICK);
          set(mx, 2, mz, i % 3 === 0 ? VoxelId.LANTERN : VoxelId.BANNER_GOLD);
        }
        // Soaring slanted gilded gnomon needle
        box(-2, 1, -2, 2, 2, 2, VoxelId.WHITE_MARBLE);
        for (let h = 1; h <= 11; h++) {
          const shift = Math.floor(h * 0.45);
          box(-1, 2 + h, -shift, 1, 2 + h, -shift + 1, h % 3 === 0 ? VoxelId.BANNER_GOLD : VoxelId.WHITE_MARBLE);
        }
        set(0, 14, -5, VoxelId.LANTERN);
        break;
      }

      case 'desert_colossus': {
        circlePad(13, VoxelId.SAND, VoxelId.RED_SANDSTONE, 22);
        // Stepped plinth
        box(-6, 1, -5, 6, 3, 5, VoxelId.SANDSTONE_BRICK);
        box(-5, 4, -4, 5, 4, 4, VoxelId.RED_SANDSTONE);
        // Seated red-sandstone guardian colossus (legs, torso, arms, crowned head)
        box(-4, 5, 0, -2, 9, 4, VoxelId.RED_SANDSTONE);
        box(2, 5, 0, 4, 9, 4, VoxelId.RED_SANDSTONE);
        box(-4, 5, -3, 4, 13, 1, VoxelId.RED_SANDSTONE);
        box(-4, 10, -2, 4, 10, 2, VoxelId.BANNER_GOLD); // royal belt
        box(-5, 9, -2, -4, 13, 2, VoxelId.RED_SANDSTONE); // arms
        box(4, 9, -2, 5, 13, 2, VoxelId.RED_SANDSTONE);
        box(-2, 14, -2, 2, 17, 2, VoxelId.RED_SANDSTONE); // head
        set(-1, 16, 2, VoxelId.CRYSTAL); // glowing eyes
        set(1, 16, 2, VoxelId.CRYSTAL);
        box(-3, 18, -3, 3, 19, 3, VoxelId.BANNER_GOLD); // golden crown
        set(0, 20, 0, VoxelId.TEAL_GLAZE_TILE);
        lanternPost(-5, 6, 3, VoxelId.RED_SANDSTONE);
        lanternPost(5, 6, 3, VoxelId.RED_SANDSTONE);
        break;
      }

      // =====================================================================
      // 2. TROPICAL JUNGLE (6)
      // =====================================================================
      case 'jungle_ziggurat': {
        circlePad(15, VoxelId.JUNGLE_GRASS, VoxelId.RED_SANDSTONE, 22);
        // 5 terraced tiers with mossy weathering & cardinal stairs
        const tiers: Array<[number, number, number]> = [
          [11, 1, 3],
          [8, 4, 6],
          [6, 7, 9],
          [4, 10, 12],
          [2, 13, 15],
        ];
        for (const [r, yA, yB] of tiers) {
          box(-r, yA, -r, r, yB, r, VoxelId.RED_SANDSTONE);
          // Mossy patches & hanging jungle leaves on edges
          for (let i = -r; i <= r; i += 2) {
            if (hash2D(cx + i, cz + r, seed + yA) > 0.45) {
              set(i, yB, r, VoxelId.MOSSY_BRICK);
              set(i, yA, -r, VoxelId.LEAVES_JUNGLE);
            }
          }
        }
        // Grand front staircase (+Z)
        for (let s = 0; s < 12; s++) {
          box(-1, 1 + s, 12 - s, 1, 1 + s, 12 - s, VoxelId.SANDSTONE_BRICK);
        }
        // Golden summit sanctum
        box(-2, 16, -2, 2, 18, 2, VoxelId.ROOF_OCHRE);
        clear(-1, 16, -1, 1, 17, 2);
        set(0, 16, 0, VoxelId.CRYSTAL);
        set(0, 19, 0, VoxelId.BANNER_GOLD);
        lanternPost(-3, 13, 2, VoxelId.RED_SANDSTONE);
        lanternPost(3, 13, 2, VoxelId.RED_SANDSTONE);
        break;
      }

      case 'jungle_lotus_pool': {
        circlePad(14, VoxelId.JUNGLE_GRASS, VoxelId.RED_SANDSTONE, 16);
        // Stepped square Indian kund (stepwell) descending to a glowing turquoise lotus pool
        box(-9, 0, -9, 9, 0, 9, VoxelId.RED_SANDSTONE);
        box(-7, -1, -7, 7, 0, 7, VoxelId.SANDSTONE_BRICK);
        box(-5, -2, -5, 5, -1, 5, VoxelId.WATER);
        clear(-5, 0, -5, 5, 4, 5);
        // Central lotus pedestal
        box(-1, -2, -1, 1, 0, 1, VoxelId.RED_SANDSTONE);
        set(0, 1, 0, VoxelId.FLOWER_CORAL);
        set(-1, 0, 0, VoxelId.GLOW_MOSS);
        set(1, 0, 0, VoxelId.GLOW_MOSS);
        set(0, 0, -1, VoxelId.GLOW_MOSS);
        set(0, 0, 1, VoxelId.GLOW_MOSS);
        // Four carved sandstone corner lantern pavilions
        for (const sx of [-8, 8]) {
          for (const sz of [-8, 8]) {
            box(sx - 1, 1, sz - 1, sx + 1, 1, sz + 1, VoxelId.RED_SANDSTONE);
            box(sx, 2, sz, sx, 5, sz, VoxelId.RED_SANDSTONE);
            set(sx, 6, sz, VoxelId.LANTERN);
            set(sx, 7, sz, VoxelId.ROOF_OCHRE);
          }
        }
        break;
      }

      case 'jungle_bamboo_sanctuary': {
        circlePad(12, VoxelId.JUNGLE_GRASS, VoxelId.DIRT, 18);
        // Elevated wooden sanctuary pavilion
        box(-4, 1, -4, 4, 1, 4, VoxelId.PLANK);
        pavilion(4, 4, 5, VoxelId.PLANK, VoxelId.WOOD_JUNGLE, VoxelId.ROOF_OCHRE, VoxelId.BANNER_GOLD);
        set(0, 2, 0, VoxelId.TABLE_WOOD);
        set(0, 3, 0, VoxelId.LANTERN);
        // Dense ring of towering bamboo stalks around the pavilion
        for (let i = 0; i < 20; i++) {
          const ang = (i / 20) * Math.PI * 2;
          const rad = 7 + (i % 3);
          const bx = Math.round(Math.cos(ang) * rad);
          const bz = Math.round(Math.sin(ang) * rad);
          if (Math.abs(bx) <= 2 && bz > 5) continue; // entrance gap
          const bh = 7 + (i % 5) * 2;
          for (let dy = 1; dy <= bh; dy++) set(bx, dy, bz, VoxelId.BAMBOO);
          set(bx, bh + 1, bz, VoxelId.LEAVES_JUNGLE);
        }
        lanternPost(-2, 7, 3, VoxelId.BAMBOO);
        lanternPost(2, 7, 3, VoxelId.BAMBOO);
        break;
      }

      case 'jungle_giant_banyan': {
        circlePad(13, VoxelId.JUNGLE_GRASS, VoxelId.DIRT, 22);
        // 4 massive braided root buttresses arching into a central canopy cathedral!
        const roots: Array<[number, number]> = [[-5, -5], [5, -5], [-5, 5], [5, 5]];
        for (const [rx, rz] of roots) {
          for (let h = 1; h <= 10; h++) {
            const t = h / 10;
            const px = Math.round(rx * (1 - t * 0.65));
            const pz = Math.round(rz * (1 - t * 0.65));
            box(px - 1, h, pz - 1, px + 1, h, pz + 1, VoxelId.WOOD_JUNGLE);
          }
        }
        // Massive upper trunk & wide umbrella jungle canopy
        box(-2, 9, -2, 2, 14, 2, VoxelId.WOOD_JUNGLE);
        for (let dx = -9; dx <= 9; dx++) {
          for (let dz = -9; dz <= 9; dz++) {
            const d = Math.hypot(dx, dz);
            if (d <= 9.2) {
              const topH = 14 + Math.round((1 - d / 10) * 5);
              box(dx, 13, dz, dx, topH, dz, VoxelId.LEAVES_JUNGLE);
              // Hanging aerial vines & glow moss beneath canopy
              if (d > 4.5 && hash2D(cx + dx, cz + dz, seed + 511) > 0.78) {
                for (let vy = 8; vy <= 12; vy++) set(dx, vy, dz, VoxelId.LEAVES_JUNGLE);
                set(dx, 7, dz, VoxelId.GLOW_MOSS);
              }
            }
          }
        }
        // Walkable lantern-lit shrine beneath the root arch
        box(-2, 0, -2, 2, 0, 2, VoxelId.MOSSY_BRICK);
        set(0, 1, 0, VoxelId.RED_SANDSTONE);
        set(0, 2, 0, VoxelId.LANTERN);
        break;
      }

      case 'jungle_deity_statue': {
        circlePad(12, VoxelId.JUNGLE_GRASS, VoxelId.RED_SANDSTONE, 20);
        // Tiered offering dais
        box(-6, 1, -6, 6, 1, 6, VoxelId.MOSSY_BRICK);
        box(-4, 2, -4, 4, 3, 4, VoxelId.RED_SANDSTONE);
        // Sculpted golden-crowned deity idol with outstretched lotus arms
        box(-2, 4, -2, 2, 11, 2, VoxelId.RED_SANDSTONE);
        box(-5, 7, -1, -2, 9, 1, VoxelId.RED_SANDSTONE);
        box(2, 7, -1, 5, 9, 1, VoxelId.RED_SANDSTONE);
        set(-5, 10, 0, VoxelId.LANTERN);
        set(5, 10, 0, VoxelId.LANTERN);
        box(-1, 12, -1, 1, 14, 1, VoxelId.BANNER_GOLD);
        set(0, 15, 0, VoxelId.CRYSTAL);
        // Glowing moss & coral flowers around stairs
        for (const sx of [-4, 4]) {
          lanternPost(sx, 5, 3, VoxelId.RED_SANDSTONE);
        }
        set(-2, 2, 5, VoxelId.FLOWER_CORAL);
        set(2, 2, 5, VoxelId.FLOWER_CORAL);
        break;
      }

      case 'jungle_canopy_tower': {
        circlePad(11, VoxelId.JUNGLE_GRASS, VoxelId.DIRT, 24);
        // Lofty stilted rainforest watchtower rising above the canopy
        for (const sx of [-3, 3]) {
          for (const sz of [-3, 3]) {
            box(sx, 1, sz, sx, 16, sz, VoxelId.WOOD_JUNGLE);
          }
        }
        // Mid platform & upper observation deck
        box(-4, 8, -4, 4, 8, 4, VoxelId.PLANK);
        box(-4, 14, -4, 4, 14, 4, VoxelId.PLANK);
        // Bamboo railings on observation deck
        for (let i = -4; i <= 4; i++) {
          set(i, 15, -4, VoxelId.FENCE_WOOD);
          set(i, 15, 4, VoxelId.FENCE_WOOD);
          set(-4, 15, i, VoxelId.FENCE_WOOD);
          set(4, 15, i, VoxelId.FENCE_WOOD);
        }
        // Thatched pyramidal roof & signal lanterns
        box(-5, 18, -5, 5, 18, 5, VoxelId.ROOF_THATCH);
        box(-3, 19, -3, 3, 19, 3, VoxelId.ROOF_THATCH);
        box(-1, 20, -1, 1, 20, 1, VoxelId.ROOF_THATCH);
        set(0, 17, 0, VoxelId.LANTERN);
        set(-4, 16, 4, VoxelId.LANTERN);
        set(4, 16, -4, VoxelId.LANTERN);
        // Central climbable ladder column
        box(0, 1, -2, 0, 14, -2, VoxelId.WOOD_JUNGLE);
        break;
      }

      // =====================================================================
      // 3. FROZEN TUNDRA (6)
      // =====================================================================
      case 'tundra_aurora_monolith': {
        circlePad(13, VoxelId.SNOW, VoxelId.CLIFF_STONE, 18);
        // Ring of 8 frost-carved crystal monoliths around an aurora spire
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const mx = Math.round(Math.cos(ang) * 8);
          const mz = Math.round(Math.sin(ang) * 8);
          const mh = 6 + (i % 3) * 2;
          box(mx, 1, mz, mx, mh, mz, VoxelId.CLIFF_STONE);
          set(mx, mh + 1, mz, VoxelId.CRYSTAL);
        }
        // Central crystalline aurora obelisk
        box(-2, 1, -2, 2, 2, 2, VoxelId.STONE_BRICK);
        box(-1, 3, -1, 1, 11, 1, VoxelId.CRYSTAL);
        set(0, 12, 0, VoxelId.CRYSTAL);
        set(0, 13, 0, VoxelId.LANTERN);
        break;
      }

      case 'tundra_reindeer_camp': {
        circlePad(14, VoxelId.SNOW, VoxelId.TUNDRA_MOSS, 14);
        // Twin conical Sámi lavvu tents trimmed in royal Sámi blue
        const stampLavvu = (lx: number, lz: number, rad: number) => {
          for (let h = 0; h <= rad * 2; h++) {
            const curR = Math.max(0, rad - Math.floor(h / 2));
            for (let dx = -curR; dx <= curR; dx++) {
              for (let dz = -curR; dz <= curR; dz++) {
                const d = Math.hypot(dx, dz);
                if (d >= curR - 0.8 && d <= curR + 0.45) {
                  const vox =
                    h === 2 || h === 5
                      ? VoxelId.SAMI_BLUE
                      : h === 0
                        ? VoxelId.WOOD_PINE
                        : VoxelId.PLASTER;
                  set(lx + dx, 1 + h, lz + dz, vox);
                }
              }
            }
          }
          // Doorway facing center
          clear(lx - 1, 1, lz + rad - 1, lx + 1, 3, lz + rad + 1);
          set(lx, 1, lz, VoxelId.CARPET_RED);
          set(lx, 3, lz, VoxelId.LANTERN);
        };
        stampLavvu(-5, -4, 4);
        stampLavvu(5, -4, 3);
        // Timber reindeer corral fence on south side
        for (let i = -7; i <= 7; i++) {
          set(i, 1, 9, VoxelId.FENCE_WOOD);
          if (Math.abs(i) >= 2) set(i, 1, 3, VoxelId.FENCE_WOOD);
        }
        for (let z = 3; z <= 9; z++) {
          set(-7, 1, z, VoxelId.FENCE_WOOD);
          set(7, 1, z, VoxelId.FENCE_WOOD);
        }
        box(-5, 1, 6, -4, 1, 7, VoxelId.HAY);
        campfire(0, 0);
        break;
      }

      case 'tundra_ice_citadel': {
        circlePad(15, VoxelId.SNOW, VoxelId.CLIFF_STONE, 22);
        // Square frost-stone outer rampart with 4 crystal-capped corner turrets
        box(-9, 1, -9, 9, 6, 9, VoxelId.WHITE_MARBLE);
        clear(-7, 1, -7, 7, 7, 7);
        clear(-2, 1, 7, 2, 4, 10);
        for (const sx of [-9, 9]) {
          for (const sz of [-9, 9]) {
            box(sx - 2, 1, sz - 2, sx + 2, 11, sz + 2, VoxelId.WHITE_MARBLE);
            box(sx - 1, 12, sz - 1, sx + 1, 14, sz + 1, VoxelId.CRYSTAL);
          }
        }
        // Central frozen spire keep
        box(-4, 1, -4, 4, 14, 4, VoxelId.STONE_BRICK);
        clear(-2, 1, -2, 2, 11, 2);
        clear(-1, 1, 2, 1, 4, 5);
        box(-3, 15, -3, 3, 17, 3, VoxelId.CRYSTAL);
        set(0, 18, 0, VoxelId.SAMI_BLUE);
        set(0, 2, 0, VoxelId.LANTERN);
        break;
      }

      case 'tundra_wind_totem': {
        circlePad(10, VoxelId.SNOW, VoxelId.CLIFF_STONE, 18);
        // Stacked snow-dusted boulder cairn
        box(-4, 1, -4, 4, 2, 4, VoxelId.CLIFF_STONE);
        box(-2, 3, -2, 2, 4, 2, VoxelId.STONE);
        // Tall carved pine totem banded in Sámi blue & gold
        for (let h = 5; h <= 15; h++) {
          const vox =
            h % 4 === 0 ? VoxelId.SAMI_BLUE : h % 4 === 2 ? VoxelId.BANNER_GOLD : VoxelId.WOOD_PINE;
          set(0, h, 0, vox);
        }
        // Horizontal carved spirit wings
        box(-3, 10, 0, 3, 10, 0, VoxelId.WOOD_PINE);
        box(-2, 13, 0, 2, 13, 0, VoxelId.SAMI_BLUE);
        set(-3, 9, 0, VoxelId.LANTERN);
        set(3, 9, 0, VoxelId.LANTERN);
        set(0, 16, 0, VoxelId.CRYSTAL);
        campfire(0, 5);
        break;
      }

      case 'tundra_hot_spring': {
        stampWaterBasin(6, VoxelId.TUNDRA_MOSS, VoxelId.SNOW, VoxelId.CLIFF_STONE, 2);
        // Volcanic boulders & warm mossy rim around steaming turquoise pool
        const rocks: Array<[number, number, number]> = [
          [-6, -4, 3], [6, -5, 4], [-7, 2, 2], [7, 3, 3], [0, -7, 4],
        ];
        for (const [rx, rz, rh] of rocks) {
          box(rx - 1, 1, rz - 1, rx + 1, rh, rz + 1, VoxelId.CLIFF_STONE);
          set(rx, rh + 1, rz, VoxelId.SNOW);
        }
        // Wooden soaking pier on south side
        box(-2, 0, 4, 2, 0, 9, VoxelId.PLANK);
        lanternPost(-2, 8, 3, VoxelId.WOOD_PINE);
        lanternPost(2, 8, 3, VoxelId.WOOD_PINE);
        // Glowing geothermal crystals under the water
        set(0, -2, 0, VoxelId.GLOW_MOSS);
        set(-2, -2, 1, VoxelId.CRYSTAL);
        set(2, -2, -1, VoxelId.CRYSTAL);
        campfire(5, 7);
        break;
      }

      case 'tundra_frozen_longship': {
        circlePad(13, VoxelId.SNOW, VoxelId.CLIFF_STONE, 14);
        // 19-block curved Nordic drakkar hull resting in snowdrifts
        for (let dz = -9; dz <= 9; dz++) {
          const halfW = Math.max(0, Math.round(3.6 * Math.cos((dz / 10) * (Math.PI * 0.5))));
          const bowLift = Math.abs(dz) > 6 ? Math.abs(dz) - 6 : 0;
          box(-halfW, 1 + bowLift, dz, halfW, 1 + bowLift, dz, VoxelId.PLANK);
          if (halfW >= 1) {
            set(-halfW, 2 + bowLift, dz, VoxelId.WOOD_PINE);
            set(halfW, 2 + bowLift, dz, VoxelId.WOOD_PINE);
            set(-halfW, 3 + bowLift, dz, dz % 2 === 0 ? VoxelId.BANNER_CRIMSON : VoxelId.SAMI_BLUE);
            set(halfW, 3 + bowLift, dz, dz % 2 === 0 ? VoxelId.SAMI_BLUE : VoxelId.BANNER_CRIMSON);
          }
        }
        // Dragon prow & sternpost
        box(0, 4, -9, 0, 8, -9, VoxelId.TIMBER_DARK);
        set(0, 8, -10, VoxelId.BANNER_GOLD);
        box(0, 4, 9, 0, 7, 9, VoxelId.TIMBER_DARK);
        // Broken mast & glowing explorer lantern inside hull
        box(0, 2, 0, 0, 9, 0, VoxelId.WOOD_PINE);
        box(-3, 7, 0, 3, 7, 0, VoxelId.TIMBER_DARK);
        set(0, 3, 2, VoxelId.LANTERN);
        break;
      }

      // =====================================================================
      // 4. GRASSY PLAINS (6)
      // =====================================================================
      case 'plains_windmill': {
        circlePad(13, VoxelId.MEADOW_GRASS, VoxelId.DIRT, 20);
        // Round stone base + tapered plaster mill tower + terracotta cap + 4 sails
        box(-3, 1, -3, 3, 5, 3, VoxelId.COBBLE);
        box(-2, 6, -2, 2, 12, 2, VoxelId.PLASTER);
        clear(-1, 1, -1, 1, 10, 1);
        clear(0, 1, 2, 0, 3, 4);
        box(-3, 13, -3, 3, 14, 3, VoxelId.ROOF_TERRACOTTA);
        box(-1, 15, -1, 1, 16, 1, VoxelId.ROOF_TERRACOTTA);
        // Iconic 4 timber & cloth windmill sails facing +Z
        set(0, 11, 3, VoxelId.TIMBER_DARK);
        for (let s = 1; s <= 6; s++) {
          set(0, 11 + s, 4, VoxelId.TIMBER_DARK);
          set(1, 11 + s, 4, VoxelId.PLASTER);
          set(0, 11 - s, 4, VoxelId.TIMBER_DARK);
          set(-1, 11 - s, 4, VoxelId.PLASTER);
          set(s, 11, 4, VoxelId.TIMBER_DARK);
          set(s, 10, 4, VoxelId.PLASTER);
          set(-s, 11, 4, VoxelId.TIMBER_DARK);
          set(-s, 12, 4, VoxelId.PLASTER);
        }
        // Wheat plots & hay bales
        box(-9, 0, -4, -5, 0, 4, VoxelId.FARMLAND);
        box(-9, 1, -4, -5, 1, 4, VoxelId.WHEAT_CROP);
        box(5, 1, -3, 7, 2, -1, VoxelId.HAY);
        lanternPost(3, 5, 3, VoxelId.TIMBER_DARK);
        break;
      }

      case 'plains_apiary_orchard': {
        circlePad(12, VoxelId.MEADOW_GRASS, VoxelId.DIRT, 14);
        // Fenced sunlit flower meadow
        for (let i = -9; i <= 9; i++) {
          if (Math.abs(i) >= 2) set(i, 1, 9, VoxelId.FENCE_WOOD);
          set(i, 1, -9, VoxelId.FENCE_WOOD);
          set(-9, 1, i, VoxelId.FENCE_WOOD);
          set(9, 1, i, VoxelId.FENCE_WOOD);
        }
        // Wooden honeybee hives & flower rows
        for (const hx of [-5, -2, 2, 5]) {
          set(hx, 1, -5, VoxelId.PLANK);
          set(hx, 2, -5, VoxelId.HAY);
          set(hx, 1, -2, VoxelId.FLOWER_GOLD);
          set(hx, 1, 1, VoxelId.FLOWER_LAVENDER);
        }
        // Cozy honey-harvesting shed & flowering apple trees
        cabin(3, 2, 3, VoxelId.PLANK, VoxelId.WOOD_OAK, VoxelId.ROOF_THATCH, VoxelId.COBBLE);
        treeMini(-6, 4, 4, VoxelId.WOOD_OAK, VoxelId.LEAVES_SAKURA, 2);
        treeMini(6, 4, 4, VoxelId.WOOD_OAK, VoxelId.LEAVES_OAK, 2);
        lanternPost(-2, 9, 2, VoxelId.WOOD_OAK);
        lanternPost(2, 9, 2, VoxelId.WOOD_OAK);
        break;
      }

      case 'plains_watchtower': {
        circlePad(11, VoxelId.GRASS, VoxelId.COBBLE, 24);
        // Crenellated stone border watchtower
        box(-3, 1, -3, 3, 15, 3, VoxelId.STONE_BRICK);
        clear(-2, 1, -2, 2, 14, 2);
        clear(0, 1, 2, 0, 3, 4);
        // Overhanging stone machicolation & battlements
        box(-4, 15, -4, 4, 16, 4, VoxelId.STONE_BRICK);
        clear(-3, 16, -3, 3, 17, 3);
        for (let i = -4; i <= 4; i += 2) {
          set(i, 17, -4, VoxelId.STONE_BRICK);
          set(i, 17, 4, VoxelId.STONE_BRICK);
          set(-4, 17, i, VoxelId.STONE_BRICK);
          set(4, 17, i, VoxelId.STONE_BRICK);
        }
        // Kingdom flagpole & lantern beacon on top
        box(0, 16, 0, 0, 21, 0, VoxelId.TIMBER_DARK);
        box(1, 19, 0, 3, 21, 0, VoxelId.BANNER_PRIMARY, kTint);
        set(-3, 17, 3, VoxelId.LANTERN);
        set(3, 17, -3, VoxelId.LANTERN);
        break;
      }

      case 'plains_traveler_camp': {
        circlePad(12, VoxelId.MEADOW_GRASS, VoxelId.DIRT, 14);
        box(-6, 0, -6, 6, 0, 6, VoxelId.PATH_GRAVEL);
        // Two colorful striped merchant tents + campfire + cargo crates
        const tent = (tx: number, tz: number, clothVox: VoxelId, tint: number) => {
          box(tx - 3, 1, tz - 2, tx + 3, 1, tz + 2, VoxelId.PLANK);
          for (let h = 0; h <= 2; h++) {
            box(tx - 3 + h, 2 + h, tz - 2, tx + 3 - h, 2 + h, tz + 2, clothVox, tint);
          }
          clear(tx - 2, 2, tz - 1, tx + 2, 3, tz + 2);
          set(tx, 2, tz - 1, VoxelId.BED_QUILT);
        };
        tent(-5, -4, VoxelId.AWNING_STRIPE, kTint);
        tent(5, -4, VoxelId.AWNING_BLUE, 0);
        box(-6, 1, 3, -4, 2, 5, VoxelId.LOG_STACK);
        box(4, 1, 3, 6, 2, 4, VoxelId.HAY);
        campfire(0, 1);
        lanternPost(-3, 6, 3, VoxelId.WOOD_OAK);
        lanternPost(3, 6, 3, VoxelId.WOOD_OAK);
        break;
      }

      case 'plains_wishing_well': {
        circlePad(10, VoxelId.MEADOW_GRASS, VoxelId.DIRT, 14);
        // Cobbled floral plaza
        circlePad(6, VoxelId.COBBLE, VoxelId.STONE, 12);
        // Stone circular wishing well with blue tiled canopy
        box(-2, 1, -2, 2, 2, 2, VoxelId.STONE_BRICK);
        box(-1, -1, -1, 1, 1, 1, VoxelId.WATER);
        clear(-1, 2, -1, 1, 5, 1);
        box(-2, 3, -2, -2, 5, -2, VoxelId.TIMBER_DARK);
        box(2, 3, 2, 2, 5, 2, VoxelId.TIMBER_DARK);
        box(-2, 3, 2, -2, 5, 2, VoxelId.TIMBER_DARK);
        box(2, 3, -2, 2, 5, -2, VoxelId.TIMBER_DARK);
        box(-3, 6, -3, 3, 6, 3, VoxelId.ROOF_ROYAL_BLUE);
        box(-2, 7, -2, 2, 7, 2, VoxelId.ROOF_ROYAL_BLUE);
        set(0, 8, 0, VoxelId.BANNER_GOLD);
        set(0, 5, 0, VoxelId.LANTERN);
        // Lavender ring
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          set(Math.round(Math.cos(ang) * 7), 1, Math.round(Math.sin(ang) * 7), VoxelId.FLOWER_LAVENDER);
        }
        break;
      }

      case 'plains_joust_arena': {
        circlePad(15, VoxelId.MEADOW_GRASS, VoxelId.DIRT, 16);
        // Rectangular gravel tilting lists + central wooden jousting barrier
        box(-12, 0, -6, 12, 0, 6, VoxelId.PATH_GRAVEL);
        for (let x = -12; x <= 12; x++) {
          set(x, 1, -6, VoxelId.FENCE_WOOD);
          set(x, 1, 6, VoxelId.FENCE_WOOD);
        }
        for (let z = -6; z <= 6; z++) {
          if (Math.abs(z) >= 2) {
            set(-12, 1, z, VoxelId.FENCE_WOOD);
            set(12, 1, z, VoxelId.FENCE_WOOD);
          }
        }
        // Central tilting barrier
        box(-8, 1, 0, 8, 2, 0, VoxelId.TIMBER_DARK);
        // Royal viewing dais on north side (-Z)
        box(-5, 1, -11, 5, 2, -7, VoxelId.PLANK);
        box(-5, 3, -11, 5, 3, -7, VoxelId.CARPET_RED);
        for (const sx of [-5, 0, 5]) {
          box(sx, 3, -11, sx, 7, -11, VoxelId.TIMBER_DARK);
          box(sx, 3, -7, sx, 7, -7, VoxelId.TIMBER_DARK);
        }
        box(-6, 8, -12, 6, 8, -6, VoxelId.BANNER_PRIMARY, kTint);
        box(-4, 9, -10, 4, 9, -8, VoxelId.BANNER_GOLD);
        lanternPost(-12, -6, 4, VoxelId.TIMBER_DARK);
        lanternPost(12, -6, 4, VoxelId.TIMBER_DARK);
        lanternPost(-12, 6, 4, VoxelId.TIMBER_DARK);
        lanternPost(12, 6, 4, VoxelId.TIMBER_DARK);
        break;
      }

      // =====================================================================
      // 5. DENSE FOREST (6)
      // =====================================================================
      case 'forest_lumber_camp': {
        circlePad(12, VoxelId.FOREST_MOSS, VoxelId.DIRT, 16);
        cabin(4, 3, 4, VoxelId.WOOD_OAK, VoxelId.TIMBER_DARK, VoxelId.ROOF_THATCH, VoxelId.PLANK);
        // Stacked oak log piles & chopping stump
        box(-9, 1, -2, -6, 3, 2, VoxelId.LOG_STACK);
        box(6, 1, -4, 9, 2, -1, VoxelId.LOG_STACK);
        set(6, 1, 3, VoxelId.WOOD_OAK);
        campfire(0, 7);
        lanternPost(-5, 6, 3, VoxelId.TIMBER_DARK);
        break;
      }

      case 'forest_elder_tree': {
        circlePad(14, VoxelId.FOREST_MOSS, VoxelId.DIRT, 24);
        // Massive hollow ancient oak trunk (9x9) with arched glowing sanctuary inside!
        for (let dy = 1; dy <= 13; dy++) {
          const r = dy <= 3 ? 4 : dy <= 9 ? 3 : 2;
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              const d = Math.hypot(dx, dz);
              if (d <= r + 0.35 && d >= (dy <= 6 ? r - 1.3 : 0)) {
                set(dx, dy, dz, VoxelId.WOOD_OAK);
              }
            }
          }
        }
        // Hollow doorway facing +Z & glowing moss crystal shrine inside
        clear(-1, 1, 2, 1, 4, 5);
        box(-2, 0, -2, 2, 0, 2, VoxelId.GLOW_MOSS);
        set(0, 1, 0, VoxelId.STONE_BRICK);
        set(0, 2, 0, VoxelId.CRYSTAL);
        // Gigantic lush oak crown
        for (let dx = -9; dx <= 9; dx++) {
          for (let dz = -9; dz <= 9; dz++) {
            for (let dy = 11; dy <= 20; dy++) {
              const dist = Math.hypot(dx, dz, (dy - 15) * 1.45);
              if (dist <= 8.6) {
                set(dx, dy, dz, VoxelId.LEAVES_OAK);
              }
            }
          }
        }
        lanternPost(-3, 6, 2, VoxelId.WOOD_OAK);
        lanternPost(3, 6, 2, VoxelId.WOOD_OAK);
        break;
      }

      case 'forest_mushroom_ring': {
        circlePad(12, VoxelId.FOREST_MOSS, VoxelId.DIRT, 16);
        // Enchanted ring of 6 giant red-capped mushrooms
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const mx = Math.round(Math.cos(ang) * 7);
          const mz = Math.round(Math.sin(ang) * 7);
          const stemH = 5 + (i % 3);
          box(mx, 1, mz, mx, stemH, mz, VoxelId.WHITE_MARBLE);
          box(mx - 2, stemH + 1, mz - 2, mx + 2, stemH + 1, mz + 2, VoxelId.MUSHROOM);
          box(mx - 1, stemH + 2, mz - 1, mx + 1, stemH + 2, mz + 1, VoxelId.MUSHROOM);
          set(mx, stemH + 2, mz, VoxelId.WHITE_MARBLE); // mushroom spot
        }
        // Glowing moss & crystal fairy circle center
        box(-3, 0, -3, 3, 0, 3, VoxelId.GLOW_MOSS);
        set(0, 1, 0, VoxelId.CRYSTAL);
        set(-2, 1, 2, VoxelId.MUSHROOM);
        set(2, 1, -2, VoxelId.MUSHROOM);
        break;
      }

      case 'forest_moss_chapel': {
        circlePad(13, VoxelId.FOREST_MOSS, VoxelId.DIRT, 18);
        box(-6, 0, -8, 6, 0, 8, VoxelId.MOSSY_BRICK);
        // Crumbling mossy nave walls & 3 Gothic stone arches
        for (const az of [-6, 0, 6]) {
          box(-6, 1, az, -5, 8, az, VoxelId.MOSSY_BRICK);
          box(5, 1, az, 6, 8, az, VoxelId.MOSSY_BRICK);
          box(-5, 9, az, -2, 10, az, VoxelId.MOSSY_BRICK);
          box(2, 9, az, 5, 10, az, VoxelId.MOSSY_BRICK);
          if (az !== 0) box(-2, 11, az, 2, 11, az, VoxelId.MOSSY_BRICK);
        }
        // Back altar wall with glowing stained glass rose window
        box(-6, 1, -8, 6, 10, -8, VoxelId.MOSSY_BRICK);
        box(-2, 4, -8, 2, 8, -8, VoxelId.STAINED_GLASS);
        box(-2, 1, -6, 2, 2, -5, VoxelId.STONE_BRICK);
        set(0, 3, -6, VoxelId.LANTERN);
        break;
      }

      case 'forest_ranger_tower': {
        circlePad(11, VoxelId.FOREST_MOSS, VoxelId.DIRT, 22);
        // Elevated timber ranger lookout with emerald shingle roof
        for (const sx of [-3, 3]) {
          for (const sz of [-3, 3]) {
            box(sx, 1, sz, sx, 13, sz, VoxelId.TIMBER_DARK);
          }
        }
        box(-4, 10, -4, 4, 10, 4, VoxelId.PLANK);
        box(-4, 11, -4, 4, 13, 4, VoxelId.PLANK);
        clear(-3, 11, -3, 3, 13, 3);
        // Panoramic lookout windows on all 4 sides
        clear(-2, 12, 4, 2, 12, 4);
        clear(-2, 12, -4, 2, 12, -4);
        clear(4, 12, -2, 4, 12, 2);
        clear(-4, 12, -2, -4, 12, 2);
        box(-5, 14, -5, 5, 14, 5, VoxelId.ROOF_EMERALD);
        box(-3, 15, -3, 3, 15, 3, VoxelId.ROOF_EMERALD);
        box(-1, 16, -1, 1, 16, 1, VoxelId.ROOF_EMERALD);
        set(0, 13, 0, VoxelId.LANTERN);
        box(0, 1, 3, 0, 10, 3, VoxelId.WOOD_OAK);
        break;
      }

      case 'forest_herbalist_hut': {
        circlePad(11, VoxelId.FOREST_MOSS, VoxelId.DIRT, 14);
        cabin(3, 3, 4, VoxelId.PLASTER, VoxelId.WOOD_OAK, VoxelId.ROOF_EMERALD, VoxelId.PLANK);
        // Stone chimney
        box(3, 1, -2, 4, 8, -1, VoxelId.BRICK_CHIMNEY);
        // Raised botanical herb & flower beds
        box(-8, 1, -3, -5, 1, 3, VoxelId.FARMLAND);
        for (let dz = -3; dz <= 3; dz++) {
          set(-7, 2, dz, dz % 2 === 0 ? VoxelId.FLOWER_LAVENDER : VoxelId.FERN);
          set(-6, 2, dz, dz % 2 === 0 ? VoxelId.FLOWER_SKY : VoxelId.GLOW_MOSS);
        }
        campfire(0, 6);
        break;
      }

      // =====================================================================
      // 6. WHISPERING TAIGA (6)
      // =====================================================================
      case 'taiga_sawmill': {
        circlePad(13, VoxelId.GRASS, VoxelId.DIRT, 16);
        cabin(5, 3, 4, VoxelId.WOOD_PINE, VoxelId.TIMBER_DARK, VoxelId.ROOF_SLATE, VoxelId.COBBLE);
        box(5, 1, -2, 6, 9, -1, VoxelId.BRICK_CHIMNEY);
        // Log stacks & sawn plank racks
        box(-9, 1, -4, -6, 3, 1, VoxelId.LOG_STACK);
        box(-9, 1, 3, -6, 2, 6, VoxelId.PLANK);
        box(6, 1, 3, 9, 2, 5, VoxelId.LOG_STACK);
        lanternPost(-4, 6, 3, VoxelId.WOOD_PINE);
        lanternPost(4, 6, 3, VoxelId.WOOD_PINE);
        break;
      }

      case 'taiga_hunter_cairn': {
        circlePad(11, VoxelId.GRASS, VoxelId.CLIFF_STONE, 16);
        // Tall stacked-boulder memorial cairn
        box(-3, 1, -3, 3, 3, 3, VoxelId.CLIFF_STONE);
        box(-2, 4, -2, 2, 7, 2, VoxelId.STONE);
        box(-1, 8, -1, 1, 11, 1, VoxelId.CLIFF_STONE);
        set(0, 12, 0, VoxelId.LANTERN);
        // Lean-to pine shelter & eternal trailblazer campfire
        box(-7, 1, -2, -7, 4, 2, VoxelId.WOOD_PINE);
        box(-7, 4, -2, -5, 4, 2, VoxelId.WOOD_PINE);
        box(-5, 3, -2, -4, 3, 2, VoxelId.WOOD_PINE);
        campfire(0, 5);
        break;
      }

      case 'taiga_trapper_lodge': {
        circlePad(12, VoxelId.GRASS, VoxelId.DIRT, 16);
        cabin(4, 3, 4, VoxelId.WOOD_PINE, VoxelId.TIMBER_DARK, VoxelId.ROOF_SLATE, VoxelId.PLANK);
        // Snow dusting along ridge & chimney
        box(-1, 9, -4, 1, 9, 4, VoxelId.SNOW);
        box(-4, 1, -2, -4, 8, -1, VoxelId.BRICK_CHIMNEY);
        box(5, 1, -2, 7, 2, 2, VoxelId.LOG_STACK);
        campfire(0, 6);
        break;
      }

      case 'taiga_runestone_glade': {
        circlePad(12, VoxelId.GRASS, VoxelId.DARK_SLATE, 16);
        // 6 tall dark-slate carved runestones inlaid with glowing cyan crystals
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const rx = Math.round(Math.cos(ang) * 7);
          const rz = Math.round(Math.sin(ang) * 7);
          box(rx, 1, rz, rx + 1, 7 + (i % 3), rz, VoxelId.DARK_SLATE);
          set(rx, 4, rz, VoxelId.CRYSTAL);
          set(rx + 1, 6, rz, VoxelId.CRYSTAL);
        }
        // Central wolf-rune offering stone
        box(-2, 1, -1, 2, 2, 1, VoxelId.DARK_SLATE);
        set(0, 3, 0, VoxelId.CRYSTAL);
        set(-2, 3, 0, VoxelId.LANTERN);
        set(2, 3, 0, VoxelId.LANTERN);
        break;
      }

      case 'taiga_timber_bastion': {
        circlePad(13, VoxelId.GRASS, VoxelId.DIRT, 20);
        // Sharpened pine palisade perimeter
        for (let i = -9; i <= 9; i++) {
          if (Math.abs(i) >= 2) box(i, 1, 9, i, 4, 9, VoxelId.WOOD_PINE);
          box(i, 1, -9, i, 4, -9, VoxelId.WOOD_PINE);
          box(-9, 1, i, -9, 4, i, VoxelId.WOOD_PINE);
          box(9, 1, i, 9, 4, i, VoxelId.WOOD_PINE);
        }
        // Central two-story pine log blockhouse keep
        box(-4, 1, -4, 4, 10, 4, VoxelId.WOOD_PINE);
        clear(-3, 1, -3, 3, 9, 3);
        clear(-1, 1, 3, 1, 3, 5);
        box(-5, 11, -5, 5, 12, 5, VoxelId.ROOF_SLATE);
        box(-3, 13, -3, 3, 13, 3, VoxelId.ROOF_SLATE);
        box(0, 14, 0, 0, 18, 0, VoxelId.TIMBER_DARK);
        box(1, 16, 0, 3, 18, 0, VoxelId.BANNER_PRIMARY, kTint);
        lanternPost(-2, 9, 5, VoxelId.WOOD_PINE);
        lanternPost(2, 9, 5, VoxelId.WOOD_PINE);
        break;
      }

      case 'taiga_crystal_spring': {
        stampWaterBasin(6, VoxelId.COBBLE, VoxelId.GRASS, VoxelId.STONE, 2);
        // Arched wooden footbridge spanning the clear pine pond
        for (let dx = -7; dx <= 7; dx++) {
          const archY = Math.max(1, Math.round(2.6 * Math.cos((dx / 7.5) * (Math.PI * 0.5))));
          box(dx, archY, -1, dx, archY, 1, VoxelId.PLANK);
          if (Math.abs(dx) % 3 === 0) {
            set(dx, archY + 1, -1, VoxelId.FENCE_WOOD);
            set(dx, archY + 1, 1, VoxelId.FENCE_WOOD);
          }
        }
        // Glowing sky-blue crystal spires emerging beside the bridge
        box(-2, -1, -4, -1, 4, -3, VoxelId.CRYSTAL);
        box(2, -1, 3, 3, 3, 4, VoxelId.CRYSTAL);
        lanternPost(-7, -2, 3, VoxelId.WOOD_PINE);
        lanternPost(7, 2, 3, VoxelId.WOOD_PINE);
        break;
      }

      // =====================================================================
      // 7. AUTUMN WOODS (6)
      // =====================================================================
      case 'autumn_cider_press': {
        circlePad(12, VoxelId.GRASS, VoxelId.DIRT, 16);
        pavilion(4, 4, 4, VoxelId.COBBLE, VoxelId.WOOD_OAK, VoxelId.ROOF_TERRACOTTA, VoxelId.TIMBER_DARK);
        // Central wooden cider press screw & oak barrels
        box(-1, 1, -1, 1, 2, 1, VoxelId.PLANK);
        box(0, 3, 0, 0, 4, 0, VoxelId.TIMBER_DARK);
        box(-3, 1, -3, -2, 2, -2, VoxelId.LOG_STACK);
        box(2, 1, 2, 3, 2, 3, VoxelId.HAY);
        // Fiery autumn orchard trees
        treeMini(-7, -5, 5, VoxelId.WOOD_OAK, VoxelId.LEAVES_AUTUMN, 2);
        treeMini(7, -5, 5, VoxelId.WOOD_OAK, VoxelId.LEAVES_AUTUMN, 2);
        treeMini(-7, 6, 4, VoxelId.WOOD_OAK, VoxelId.LEAVES_AUTUMN, 2);
        treeMini(7, 6, 4, VoxelId.WOOD_OAK, VoxelId.LEAVES_AUTUMN, 2);
        break;
      }

      case 'autumn_tea_pavilion': {
        circlePad(11, VoxelId.GRASS, VoxelId.DIRT, 16);
        pavilion(4, 4, 5, VoxelId.PLANK, VoxelId.TIMBER_DARK, VoxelId.ROOF_TERRACOTTA, VoxelId.BANNER_GOLD);
        box(-3, 1, -3, 3, 1, 3, VoxelId.CARPET_RED);
        set(0, 2, 0, VoxelId.TABLE_WOOD);
        lanternPost(-5, 5, 3, VoxelId.TIMBER_DARK);
        lanternPost(5, 5, 3, VoxelId.TIMBER_DARK);
        lanternPost(-5, -5, 3, VoxelId.TIMBER_DARK);
        lanternPost(5, -5, 3, VoxelId.TIMBER_DARK);
        break;
      }

      case 'autumn_harvest_barn': {
        circlePad(13, VoxelId.GRASS, VoxelId.DIRT, 16);
        cabin(5, 4, 5, VoxelId.WOOD_OAK, VoxelId.TIMBER_DARK, VoxelId.ROOF_TERRACOTTA, VoxelId.COBBLE);
        // Golden haystacks & autumn wheat patch
        box(-9, 1, -3, -7, 3, 2, VoxelId.HAY);
        box(7, 1, -2, 9, 2, 3, VoxelId.HAY);
        box(-4, 0, 6, 4, 0, 9, VoxelId.FARMLAND);
        box(-4, 1, 6, 4, 1, 9, VoxelId.WHEAT_CROP);
        lanternPost(-3, 5, 3, VoxelId.TIMBER_DARK);
        lanternPost(3, 5, 3, VoxelId.TIMBER_DARK);
        break;
      }

      case 'autumn_lantern_walk': {
        circlePad(13, VoxelId.GRASS, VoxelId.DIRT, 16);
        // Stone-paved ceremonial promenade lined with glowing lantern pillars & autumn maples
        box(-3, 0, -10, 3, 0, 10, VoxelId.STONE_BRICK);
        for (const lz of [-8, -4, 0, 4, 8]) {
          lanternPost(-4, lz, 4, VoxelId.STONE_BRICK);
          lanternPost(4, lz, 4, VoxelId.STONE_BRICK);
        }
        // Central stone archway & fiery maples
        box(-4, 5, 0, 4, 6, 0, VoxelId.TIMBER_DARK);
        set(0, 7, 0, VoxelId.LANTERN);
        treeMini(-8, -5, 6, VoxelId.WOOD_OAK, VoxelId.LEAVES_AUTUMN, 3);
        treeMini(8, 5, 6, VoxelId.WOOD_OAK, VoxelId.LEAVES_AUTUMN, 3);
        break;
      }

      case 'autumn_maple_shrine': {
        circlePad(13, VoxelId.GRASS, VoxelId.DIRT, 22);
        // Monumental fiery-orange giant maple over a mossy stone shrine
        box(-2, 1, -2, 2, 11, 2, VoxelId.WOOD_OAK);
        for (let dx = -8; dx <= 8; dx++) {
          for (let dz = -8; dz <= 8; dz++) {
            for (let dy = 10; dy <= 19; dy++) {
              const d = Math.hypot(dx, dz, (dy - 14) * 1.4);
              if (d <= 8.2) set(dx, dy, dz, VoxelId.LEAVES_AUTUMN);
            }
          }
        }
        // Stone offering altar at base + fallen golden leaf carpet
        box(-4, 0, 3, 4, 0, 7, VoxelId.STONE_BRICK);
        box(-1, 1, 4, 1, 2, 5, VoxelId.MOSSY_BRICK);
        set(0, 3, 4, VoxelId.BANNER_GOLD);
        lanternPost(-3, 6, 3, VoxelId.STONE_BRICK);
        lanternPost(3, 6, 3, VoxelId.STONE_BRICK);
        break;
      }

      case 'autumn_manor_ruins': {
        circlePad(14, VoxelId.GRASS, VoxelId.COBBLE, 18);
        box(-9, 0, -7, 9, 0, 7, VoxelId.COBBLE);
        // Crumbled manor walls
        box(-9, 1, -7, 9, 4, -7, VoxelId.MOSSY_BRICK);
        box(-9, 1, -7, -9, 5, 4, VoxelId.MOSSY_BRICK);
        box(9, 1, -7, 9, 3, 6, VoxelId.MOSSY_BRICK);
        // Twin tall brick chimneys standing proud
        box(-8, 1, -6, -6, 13, -4, VoxelId.BRICK_CHIMNEY);
        box(6, 1, -6, 8, 11, -4, VoxelId.BRICK_CHIMNEY);
        set(-7, 1, -4, VoxelId.CAMPFIRE_EMBER);
        // Fallen autumn trees growing inside the ruined courtyard
        treeMini(0, -1, 5, VoxelId.WOOD_OAK, VoxelId.LEAVES_AUTUMN, 3);
        lanternPost(-2, 6, 2, VoxelId.MOSSY_BRICK);
        lanternPost(2, 6, 2, VoxelId.MOSSY_BRICK);
        break;
      }

      // =====================================================================
      // 8. BLOSSOM GROVE (6)
      // =====================================================================
      case 'blossom_pagoda': {
        circlePad(13, VoxelId.MEADOW_GRASS, VoxelId.WHITE_MARBLE, 24);
        box(-6, 0, -6, 6, 0, 6, VoxelId.WHITE_MARBLE);
        // 4-tiered curved-eave sakura pagoda
        const tiers: Array<[number, number, number]> = [
          [4, 1, 5],
          [3, 6, 10],
          [2, 11, 14],
          [1, 15, 18],
        ];
        for (const [r, yA, yB] of tiers) {
          box(-r, yA, -r, r, yB - 1, r, VoxelId.WHITE_MARBLE);
          if (r >= 2) clear(-r + 1, yA, -r + 1, r - 1, yB - 1, r - 1);
          box(-r - 1, yB, -r - 1, r + 1, yB, r + 1, VoxelId.ROOF_TERRACOTTA);
          // Corner upturned eaves
          for (const sx of [-r - 1, r + 1]) {
            for (const sz of [-r - 1, r + 1]) set(sx, yB + 1, sz, VoxelId.ROOF_TERRACOTTA);
          }
        }
        clear(-1, 1, 3, 1, 3, 5);
        set(0, 1, 0, VoxelId.LANTERN);
        box(0, 19, 0, 0, 21, 0, VoxelId.BANNER_GOLD);
        treeMini(-8, -6, 5, VoxelId.WOOD_BIRCH, VoxelId.LEAVES_SAKURA, 2);
        treeMini(8, 6, 5, VoxelId.WOOD_BIRCH, VoxelId.LEAVES_SAKURA, 2);
        break;
      }

      case 'blossom_zen_garden': {
        stampWaterBasin(6, VoxelId.WHITE_MARBLE, VoxelId.MEADOW_GRASS, VoxelId.STONE, 2);
        // Graceful arched crimson-railed wooden bridge across the koi reflecting pond
        for (let dx = -7; dx <= 7; dx++) {
          const archY = Math.max(1, Math.round(2.8 * Math.cos((dx / 7.5) * (Math.PI * 0.5))));
          box(dx, archY, -1, dx, archY, 1, VoxelId.PLANK);
          if (Math.abs(dx) % 2 === 0) {
            set(dx, archY + 1, -1, VoxelId.BANNER_CRIMSON);
            set(dx, archY + 1, 1, VoxelId.BANNER_CRIMSON);
          }
        }
        treeMini(-7, -6, 5, VoxelId.WOOD_BIRCH, VoxelId.LEAVES_SAKURA, 3);
        treeMini(7, 6, 5, VoxelId.WOOD_BIRCH, VoxelId.LEAVES_SAKURA, 3);
        lanternPost(-7, 3, 3, VoxelId.WHITE_MARBLE);
        lanternPost(7, -3, 3, VoxelId.WHITE_MARBLE);
        break;
      }

      case 'blossom_torii_gate': {
        circlePad(12, VoxelId.MEADOW_GRASS, VoxelId.WHITE_MARBLE, 18);
        box(-3, 0, -9, 3, 0, 9, VoxelId.WHITE_MARBLE);
        // Twin monumental vermilion Torii gates
        for (const tz of [6, -1]) {
          box(-4, 1, tz, -4, 10, tz, VoxelId.BANNER_CRIMSON);
          box(4, 1, tz, 4, 10, tz, VoxelId.BANNER_CRIMSON);
          box(-5, 8, tz, 5, 8, tz, VoxelId.BANNER_CRIMSON);
          box(-6, 11, tz, 6, 11, tz, VoxelId.BANNER_CRIMSON);
          box(-7, 12, tz, 7, 12, tz, VoxelId.DARK_SLATE);
          set(0, 9, tz, VoxelId.BANNER_GOLD);
          set(0, 10, tz, VoxelId.BANNER_GOLD);
        }
        // Crystal lantern shrine at end of path
        box(-2, 1, -8, 2, 2, -6, VoxelId.WHITE_MARBLE);
        set(0, 3, -7, VoxelId.CRYSTAL);
        lanternPost(-3, -6, 3, VoxelId.WHITE_MARBLE);
        lanternPost(3, -6, 3, VoxelId.WHITE_MARBLE);
        break;
      }

      case 'blossom_gazebo': {
        circlePad(11, VoxelId.MEADOW_GRASS, VoxelId.WHITE_MARBLE, 16);
        pavilion(4, 4, 5, VoxelId.WHITE_MARBLE, VoxelId.WHITE_MARBLE, VoxelId.ROOF_TERRACOTTA, VoxelId.BANNER_GOLD);
        // Lush flower border of coral, lavender & sky blossoms
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          const fx = Math.round(Math.cos(ang) * 7);
          const fz = Math.round(Math.sin(ang) * 7);
          const fl = i % 3 === 0 ? VoxelId.FLOWER_LAVENDER : i % 3 === 1 ? VoxelId.FLOWER_CORAL : VoxelId.FLOWER_SKY;
          set(fx, 1, fz, fl);
        }
        break;
      }

      case 'blossom_terraced_garden': {
        circlePad(13, VoxelId.MEADOW_GRASS, VoxelId.WHITE_MARBLE, 14);
        // 3 concentric stepped marble flower terraces + central fountain
        for (let dx = -10; dx <= 10; dx++) {
          for (let dz = -10; dz <= 10; dz++) {
            const d = Math.hypot(dx, dz);
            if (d <= 3.5) {
              set(dx, 2, dz, d <= 2.3 ? VoxelId.WATER : VoxelId.WHITE_MARBLE);
              set(dx, 1, dz, VoxelId.WHITE_MARBLE);
            } else if (d <= 6.8) {
              set(dx, 1, dz, d > 5.8 ? VoxelId.WHITE_MARBLE : VoxelId.GRASS);
              if (d <= 5.6 && (dx + dz) % 2 === 0) set(dx, 2, dz, VoxelId.FLOWER_LAVENDER);
            } else if (d <= 10.2) {
              set(dx, 0, dz, d > 9.2 ? VoxelId.WHITE_MARBLE : VoxelId.MEADOW_GRASS);
              if (d <= 9.0 && (dx + dz) % 2 === 0) {
                set(dx, 1, dz, (dx * dz) % 2 === 0 ? VoxelId.FLOWER_CORAL : VoxelId.FLOWER_GOLD);
              }
            }
          }
        }
        box(0, 2, 0, 0, 5, 0, VoxelId.WHITE_MARBLE);
        set(0, 6, 0, VoxelId.LANTERN);
        break;
      }

      case 'blossom_bell_tower': {
        circlePad(11, VoxelId.MEADOW_GRASS, VoxelId.WHITE_MARBLE, 20);
        // Stone plinth + open dark-timber belfry housing a golden temple bell
        box(-4, 1, -4, 4, 3, 4, VoxelId.STONE_BRICK);
        for (const sx of [-3, 3]) {
          for (const sz of [-3, 3]) {
            box(sx, 4, sz, sx, 11, sz, VoxelId.TIMBER_DARK);
          }
        }
        box(-5, 12, -5, 5, 12, 5, VoxelId.ROOF_SLATE);
        box(-3, 13, -3, 3, 13, 3, VoxelId.ROOF_SLATE);
        box(-1, 14, -1, 1, 14, 1, VoxelId.BANNER_GOLD);
        // Suspended golden temple bell
        box(0, 10, 0, 0, 11, 0, VoxelId.TIMBER_DARK);
        box(-1, 7, -1, 1, 9, 1, VoxelId.BANNER_GOLD);
        lanternPost(-4, 5, 3, VoxelId.TIMBER_DARK);
        lanternPost(4, 5, 3, VoxelId.TIMBER_DARK);
        break;
      }

      // =====================================================================
      // 9. SUNBAKED SAVANNA (6)
      // =====================================================================
      case 'savanna_giant_baobab': {
        circlePad(13, VoxelId.SAVANNA_GRASS, VoxelId.DIRT, 22);
        // Colossal thick bottle-shaped baobab trunk
        for (let dy = 1; dy <= 11; dy++) {
          const r = dy <= 3 ? 4 : 3;
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              if (Math.hypot(dx, dz) <= r + 0.35) set(dx, dy, dz, VoxelId.WOOD_ACACIA);
            }
          }
        }
        // Wide flat savanna crown radiating on 4 thick branches
        for (const [bx, bz] of [[-5, 0], [5, 0], [0, -5], [0, 5]]) {
          box(Math.min(0, bx), 11, Math.min(0, bz), Math.max(0, bx), 12, Math.max(0, bz), VoxelId.WOOD_ACACIA);
          box(bx - 3, 13, bz - 3, bx + 3, 15, bz + 3, VoxelId.LEAVES_ACACIA);
        }
        box(-4, 14, -4, 4, 16, 4, VoxelId.LEAVES_ACACIA);
        set(-5, 10, 0, VoxelId.LANTERN);
        set(5, 10, 0, VoxelId.LANTERN);
        set(0, 10, 5, VoxelId.LANTERN);
        break;
      }

      case 'savanna_watering_hole': {
        stampWaterBasin(6, VoxelId.SAND, VoxelId.SAVANNA_GRASS, VoxelId.SANDSTONE_BRICK, 2);
        for (let dx = -8; dx <= 8; dx++) {
          for (let dz = -8; dz <= 8; dz++) {
            const d = Math.hypot(dx, dz);
            if (d > 5.7 && d < 7.2 && hash2D(cx + dx, cz + dz, seed + 613) > 0.65) {
              set(dx, 1, dz, VoxelId.REED);
            }
          }
        }
        treeMini(-7, -5, 6, VoxelId.WOOD_ACACIA, VoxelId.LEAVES_ACACIA, 3);
        treeMini(7, 5, 6, VoxelId.WOOD_ACACIA, VoxelId.LEAVES_ACACIA, 3);
        box(6, 1, -6, 8, 3, -4, VoxelId.RED_SANDSTONE);
        lanternPost(-6, 6, 3, VoxelId.WOOD_ACACIA);
        break;
      }

      case 'savanna_kraal_camp': {
        circlePad(14, VoxelId.SAVANNA_GRASS, VoxelId.DIRT, 14);
        // Circular wooden kraal palisade
        for (let i = 0; i < 40; i++) {
          const ang = (i / 40) * Math.PI * 2;
          const fx = Math.round(Math.cos(ang) * 10);
          const fz = Math.round(Math.sin(ang) * 10);
          if (Math.abs(fx) <= 2 && fz > 7) continue; // entrance gap
          set(fx, 1, fz, VoxelId.FENCE_WOOD);
          if (i % 4 === 0) set(fx, 2, fz, VoxelId.WOOD_ACACIA);
        }
        // Two round thatched savanna huts
        const roundHut = (hx: number, hz: number) => {
          for (let dx = -3; dx <= 3; dx++) {
            for (let dz = -3; dz <= 3; dz++) {
              const d = Math.hypot(dx, dz);
              if (d <= 3.1 && d >= 2.0) box(hx + dx, 1, hz + dz, hx + dx, 3, hz + dz, VoxelId.SANDSTONE_BRICK);
              if (d <= 3.6) set(hx + dx, 4, hz + dz, VoxelId.ROOF_THATCH);
              if (d <= 2.3) set(hx + dx, 5, hz + dz, VoxelId.ROOF_THATCH);
              if (d <= 1.1) set(hx + dx, 6, hz + dz, VoxelId.ROOF_THATCH);
            }
          }
          clear(hx, 1, hz + 2, hx, 2, hz + 4);
          set(hx, 3, hz, VoxelId.LANTERN);
        };
        roundHut(-5, -4);
        roundHut(5, -4);
        campfire(0, 2);
        break;
      }

      case 'savanna_stone_arch': {
        circlePad(13, VoxelId.SAVANNA_GRASS, VoxelId.RED_SANDSTONE, 20);
        // Dramatic wind-carved natural red-sandstone arch soaring 15 blocks high
        box(-9, 1, -2, -6, 10, 2, VoxelId.RED_SANDSTONE);
        box(6, 1, -2, 9, 10, 2, VoxelId.RED_SANDSTONE);
        box(-7, 10, -2, -3, 13, 2, VoxelId.RED_SANDSTONE);
        box(3, 10, -2, 7, 13, 2, VoxelId.RED_SANDSTONE);
        box(-4, 13, -2, 4, 15, 2, VoxelId.RED_SANDSTONE);
        box(-3, 14, -1, 3, 14, 1, VoxelId.SANDSTONE_BRICK);
        campfire(0, 0);
        lanternPost(-5, 3, 2, VoxelId.RED_SANDSTONE);
        lanternPost(5, 3, 2, VoxelId.RED_SANDSTONE);
        break;
      }

      case 'savanna_sun_monolith': {
        circlePad(12, VoxelId.SAVANNA_GRASS, VoxelId.SANDSTONE_BRICK, 20);
        box(-4, 1, -4, 4, 2, 4, VoxelId.SANDSTONE_BRICK);
        // Soaring ochre & gold solar pillar
        box(-1, 3, -1, 1, 15, 1, VoxelId.ROOF_OCHRE);
        box(-2, 7, -2, 2, 7, 2, VoxelId.BANNER_GOLD);
        box(-2, 12, -2, 2, 12, 2, VoxelId.BANNER_GOLD);
        set(0, 16, 0, VoxelId.BANNER_GOLD);
        set(0, 17, 0, VoxelId.LANTERN);
        // Four cardinal offering braziers
        for (const [bx, bz] of [[-6, 0], [6, 0], [0, -6], [0, 6]]) {
          box(bx, 1, bz, bx, 2, bz, VoxelId.RED_SANDSTONE);
          set(bx, 3, bz, VoxelId.CAMPFIRE_EMBER);
        }
        break;
      }

      case 'savanna_trading_post': {
        circlePad(12, VoxelId.SAVANNA_GRASS, VoxelId.DIRT, 14);
        box(-8, 0, -6, 8, 0, 6, VoxelId.PATH_GRAVEL);
        pavilion(5, 3, 4, VoxelId.SANDSTONE_BRICK, VoxelId.WOOD_ACACIA, VoxelId.ROOF_OCHRE, VoxelId.BANNER_GOLD);
        box(-4, 1, -2, -2, 2, -1, VoxelId.FISH_CRATE);
        box(2, 1, -2, 4, 2, -1, VoxelId.HAY);
        box(0, 1, -2, 1, 1, -2, VoxelId.TABLE_WOOD);
        // Tall trade banner flagpole
        box(7, 1, 4, 7, 9, 4, VoxelId.WOOD_ACACIA);
        box(8, 7, 4, 10, 9, 4, VoxelId.BANNER_PRIMARY, kTint);
        lanternPost(-6, 4, 3, VoxelId.WOOD_ACACIA);
        break;
      }

      // =====================================================================
      // 10. ROCKY MOUNTAINS (6)
      // =====================================================================
      case 'mountain_mine_entrance': {
        circlePad(12, VoxelId.ROCKY_SCREE, VoxelId.CLIFF_STONE, 16);
        // Rocky cliff outcrop behind the mine portal (-Z)
        box(-8, 1, -8, 8, 10, -2, VoxelId.CLIFF_STONE);
        box(-6, 11, -7, 6, 12, -3, VoxelId.STONE);
        // Timber-shored mine tunnel entrance carved into the outcrop
        clear(-2, 1, -6, 2, 4, -1);
        for (const tz of [-2, -4, -6]) {
          box(-2, 1, tz, -2, 4, tz, VoxelId.TIMBER_DARK);
          box(2, 1, tz, 2, 4, tz, VoxelId.TIMBER_DARK);
          box(-2, 4, tz, 2, 4, tz, VoxelId.TIMBER_DARK);
        }
        // Glowing azure crystal vein inside mine + lanterns + anvil & ore cart outside
        set(0, 2, -7, VoxelId.CRYSTAL);
        set(-1, 3, -7, VoxelId.CRYSTAL);
        set(-1, 3, -2, VoxelId.LANTERN);
        set(1, 3, -2, VoxelId.LANTERN);
        box(-6, 1, 2, -4, 2, 4, VoxelId.LOG_STACK);
        set(5, 1, 2, VoxelId.ANVIL_IRON);
        lanternPost(4, 5, 3, VoxelId.TIMBER_DARK);
        break;
      }

      case 'mountain_monastery': {
        circlePad(14, VoxelId.STONE, VoxelId.CLIFF_STONE, 22);
        // Stone-brick cloister hall + high slate bell spire
        box(-7, 1, -5, 7, 6, 5, VoxelId.STONE_BRICK);
        clear(-6, 1, -4, 6, 5, 4);
        clear(-1, 1, 4, 1, 4, 6);
        box(-8, 7, -6, 8, 8, 6, VoxelId.ROOF_SLATE);
        box(-6, 9, -4, 6, 9, 4, VoxelId.ROOF_SLATE);
        // Bell tower rising from west end
        box(-7, 7, -3, -3, 15, 1, VoxelId.STONE_BRICK);
        box(-6, 16, -2, -4, 18, 0, VoxelId.ROOF_SLATE);
        set(-5, 19, -1, VoxelId.BANNER_GOLD);
        // Glowing stained glass & interior sanctuary
        box(-1, 3, -5, 1, 5, -5, VoxelId.STAINED_GLASS);
        box(-2, 1, -3, 2, 1, 3, VoxelId.CARPET_BLUE);
        set(0, 4, 0, VoxelId.LANTERN);
        lanternPost(-3, 7, 3, VoxelId.STONE_BRICK);
        lanternPost(3, 7, 3, VoxelId.STONE_BRICK);
        break;
      }

      case 'mountain_highland_forge': {
        circlePad(11, VoxelId.ROCKY_SCREE, VoxelId.CLIFF_STONE, 16);
        pavilion(4, 4, 5, VoxelId.COBBLE, VoxelId.CLIFF_STONE, VoxelId.ROOF_SLATE, VoxelId.DARK_SLATE);
        // Blazing mountain forge hearth & chimney on north side
        box(-2, 1, -4, 2, 4, -2, VoxelId.CLIFF_STONE);
        box(-1, 5, -4, 1, 11, -3, VoxelId.BRICK_CHIMNEY);
        box(-1, 2, -3, 1, 2, -2, VoxelId.FORGE_FIRE);
        // Twin iron anvils & water quenching trough
        set(-2, 1, 1, VoxelId.ANVIL_IRON);
        set(2, 1, 1, VoxelId.ANVIL_IRON);
        box(3, 1, -1, 4, 1, 0, VoxelId.STONE_BRICK);
        set(3, 2, -1, VoxelId.WATER);
        break;
      }

      case 'mountain_signal_beacon': {
        circlePad(11, VoxelId.ROCKY_SCREE, VoxelId.CLIFF_STONE, 24);
        // Stout granite fire-signal tower
        box(-4, 1, -4, 4, 5, 4, VoxelId.CLIFF_STONE);
        box(-3, 6, -3, 3, 14, 3, VoxelId.STONE_BRICK);
        box(-4, 15, -4, 4, 16, 4, VoxelId.CLIFF_STONE);
        clear(-3, 16, -3, 3, 17, 3);
        // Roaring signal pyre on top!
        box(-2, 16, -2, 2, 17, 2, VoxelId.LOG_STACK);
        box(-2, 18, -2, 2, 19, 2, VoxelId.CAMPFIRE_EMBER);
        set(0, 20, 0, VoxelId.FORGE_FIRE);
        lanternPost(-4, 5, 3, VoxelId.STONE_BRICK);
        lanternPost(4, 5, 3, VoxelId.STONE_BRICK);
        break;
      }

      case 'mountain_stone_archway': {
        circlePad(13, VoxelId.ROCKY_SCREE, VoxelId.CLIFF_STONE, 20);
        // Monumental granite pass archway
        box(-8, 1, -2, -5, 11, 2, VoxelId.STONE_BRICK);
        box(5, 1, -2, 8, 11, 2, VoxelId.STONE_BRICK);
        box(-8, 12, -2, 8, 15, 2, VoxelId.STONE_BRICK);
        box(-9, 16, -3, 9, 16, 3, VoxelId.CLIFF_STONE);
        set(0, 14, 2, VoxelId.BANNER_GOLD);
        set(0, 14, -2, VoxelId.BANNER_GOLD);
        // Stone pass road & heraldic banners
        box(-4, 0, -8, 4, 0, 8, VoxelId.COBBLE);
        lanternPost(-5, 4, 4, VoxelId.STONE_BRICK);
        lanternPost(5, 4, 4, VoxelId.STONE_BRICK);
        break;
      }

      case 'mountain_crystal_alcove': {
        circlePad(12, VoxelId.ROCKY_SCREE, VoxelId.CLIFF_STONE, 20);
        // Horseshoe cliff amphitheater cradling giant glowing azure crystal spires
        for (let i = 0; i < 24; i++) {
          const ang = Math.PI * 0.25 + (i / 23) * Math.PI * 1.5;
          const rx = Math.round(Math.cos(ang) * 8);
          const rz = Math.round(Math.sin(ang) * 8);
          const rh = 6 + Math.round(Math.sin((i / 23) * Math.PI) * 7);
          box(rx - 1, 1, rz - 1, rx + 1, rh, rz + 1, VoxelId.CLIFF_STONE);
        }
        // Towering glowing azure crystal cluster
        box(-1, 1, -1, 1, 12, 1, VoxelId.CRYSTAL);
        box(-4, 1, -2, -3, 8, -1, VoxelId.CRYSTAL);
        box(3, 1, -2, 4, 9, -1, VoxelId.CRYSTAL);
        box(-2, 1, 3, -1, 5, 4, VoxelId.CRYSTAL);
        box(2, 1, 2, 3, 6, 3, VoxelId.CRYSTAL);
        set(0, 13, 0, VoxelId.LANTERN);
        break;
      }
    }
  };

  stampPoi(subtype);
}
