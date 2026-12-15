import { VoxelId } from '../types';
import { VoxelMeshAccumulator, VoxelVolume } from './voxelVolumeMesher';

export type FurniturePrefabId =
  | 'bed'
  | 'dining_table'
  | 'tavern_table'
  | 'chair'
  | 'bench'
  | 'bookshelf'
  | 'hearth_fireplace'
  | 'bakery_oven'
  | 'bread_rack'
  | 'blacksmith_forge'
  | 'anvil_station'
  | 'carpenter_bench'
  | 'fish_counter'
  | 'church_altar'
  | 'barrel_cluster'
  | 'flower_planter'
  | 'stone_well'
  | 'woven_rug'
  | 'royal_throne'
  | 'stone_brazier'
  | 'crystal_pedestal'
  | 'telescope_desk'
  | 'shrine_lantern'
  | 'sign_bakery'
  | 'sign_armory'
  | 'sign_carpenter'
  | 'sign_inn'
  | 'sign_fish'
  | 'sign_hall'
  | 'wooden_cart'
  | 'crate_stack'
  | 'firewood_rack'
  | 'water_trough'
  | 'signpost'
  | 'hedgerow_planter'
  | 'market_baskets'
  | 'stone_bollard'
  | 'street_lamp'
  | 'flower_cart';

// Fine 1/8m (0.125m) micro-voxel scale for rich handcrafted furniture, carts, signs & props
// while preserving exact world-space bounding boxes for every interior & street placement.
const PROP_VOXEL_SIZE = 0.125;

const M = {
  OAK: VoxelId.PLANK,
  DARK_WOOD: VoxelId.TIMBER_DARK,
  LOG: VoxelId.WOOD_OAK,
  STONE: VoxelId.STONE_BRICK,
  COBBLE: VoxelId.COBBLE,
  BRICK: VoxelId.BRICK_CHIMNEY,
  IRON: VoxelId.ANVIL_IRON,
  FIRE: VoxelId.FORGE_FIRE,
  LANTERN: VoxelId.LANTERN,
  CLOTH_PRIMARY: VoxelId.BANNER_PRIMARY,
  CLOTH_SECONDARY: VoxelId.BANNER_SECONDARY,
  QUILT: VoxelId.BED_QUILT,
  LINEN: VoxelId.PLASTER,
  GOLD: VoxelId.BANNER_GOLD,
  BREAD: VoxelId.BREAD_SHELF,
  ICE: VoxelId.FISH_CRATE,
  WATER: VoxelId.WATER,
  SOIL: VoxelId.FARMLAND,
  LEAF: VoxelId.LEAVES_OAK,
  FLOWER_A: VoxelId.FLOWER_GOLD,
  FLOWER_B: VoxelId.FLOWER_CORAL,
  FLOWER_C: VoxelId.FLOWER_SKY,
  FLOWER_D: VoxelId.FLOWER_LAVENDER,
  BOOK_RED: VoxelId.BANNER_CRIMSON,
  BOOK_BLUE: VoxelId.ROOF_ROYAL_BLUE,
  BOOK_GREEN: VoxelId.ROOF_EMERALD,
  HAY: VoxelId.HAY,
  SLATE: VoxelId.DARK_SLATE,
  MOSS_STONE: VoxelId.MOSSY_BRICK,
  CRYSTAL: VoxelId.CRYSTAL,
  GLOW_MOSS: VoxelId.GLOW_MOSS,
  MARBLE: VoxelId.WHITE_MARBLE,
} as const;

const prefabCache = new Map<FurniturePrefabId, VoxelVolume>();

/** Sculpts a spoked cart wheel lying in the YZ plane at fixed X. */
function drawSpokedWheelX(
  v: VoxelVolume,
  x: number,
  cy: number,
  cz: number,
  radius: number,
  rimMat: number,
  spokeMat: number,
  hubMat: number
): void {
  const rOut = radius + 0.35;
  const rIn = Math.max(0.75, radius - 0.9);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const dist = Math.hypot(dy, dz);
      if (dist <= rOut && dist >= rIn) {
        v.set(x, cy + dy, cz + dz, rimMat);
      } else if (dist < rIn) {
        if (dy === 0 || dz === 0 || (radius >= 3 && Math.abs(dy) === Math.abs(dz))) {
          v.set(x, cy + dy, cz + dz, spokeMat);
        }
      }
    }
  }
  v.set(x, cy, cz, hubMat);
}

/** Sculpts a spoked cart wheel lying in the XY plane at fixed Z. */
function drawSpokedWheelZ(
  v: VoxelVolume,
  cx: number,
  cy: number,
  z: number,
  radius: number,
  rimMat: number,
  spokeMat: number,
  hubMat: number
): void {
  const rOut = radius + 0.35;
  const rIn = Math.max(0.75, radius - 0.9);
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) {
      const dist = Math.hypot(dx, dy);
      if (dist <= rOut && dist >= rIn) {
        v.set(cx + dx, cy + dy, z, rimMat);
      } else if (dist < rIn && (dx === 0 || dy === 0)) {
        v.set(cx + dx, cy + dy, z, spokeMat);
      }
    }
  }
  v.set(cx, cy, z, hubMat);
}

/** Sculpts a rounded staved oak barrel with dark iron hoops and recessed top lid. */
function drawRoundedBarrel(
  v: VoxelVolume,
  x0: number,
  y0: number,
  z0: number,
  height: number,
  staveMat: number,
  hoopMat: number,
  lidMat: number
): void {
  for (let dy = 0; dy < height; dy++) {
    const isEnd = dy === 0 || dy === height - 1;
    const isHoop = dy === 1 || dy === height - 2;
    const mat = isHoop ? hoopMat : staveMat;
    for (let dx = 0; dx < 4; dx++) {
      for (let dz = 0; dz < 4; dz++) {
        const isCorner = (dx === 0 || dx === 3) && (dz === 0 || dz === 3);
        if (isCorner && isEnd) continue;
        v.set(x0 + dx, y0 + dy, z0 + dz, mat);
      }
    }
  }
  v.fillBox(x0 + 1, y0 + height - 1, z0 + 1, x0 + 2, y0 + height - 1, z0 + 2, lidMat);
}

/** Sculpts a wrought-iron hanging shop sign post with stone plinth, scroll brace & chains. */
function drawSignFrame(
  v: VoxelVolume,
  postTopY: number,
  baseMat: number,
  postMat: number,
  bracketMat: number,
  finialMat: number
): void {
  v.fillBox(0, 0, 0, 3, 1, 3, baseMat);
  v.fillBox(0, 2, 1, 2, 2, 2, baseMat);
  v.fillBox(0, 3, 1, 1, postTopY - 1, 2, postMat);
  v.fillBox(0, postTopY, 1, 1, postTopY, 2, finialMat);
  const armY = postTopY - 3;
  v.fillBox(2, armY, 1, 9, armY, 2, bracketMat);
  v.fillBox(2, armY - 1, 1, 3, armY - 1, 2, bracketMat);
  v.fillBox(2, armY - 2, 1, 2, armY - 2, 2, bracketMat);
  v.set(4, armY - 1, 1, bracketMat);
  v.set(9, armY + 1, 1, finialMat);
  v.set(3, armY - 1, 1, M.IRON);
  v.set(3, armY - 2, 1, M.IRON);
  v.set(7, armY - 1, 1, M.IRON);
  v.set(7, armY - 2, 1, M.IRON);
}

function buildPrefab(id: FurniturePrefabId): VoxelVolume {
  switch (id) {
    case 'bed': {
      // 12 x 10 x 16 at 0.125m = 1.5m wide x 1.25m tall headboard x 2.0m long
      const v = new VoxelVolume(12, 10, 16, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 1, 8, 1, M.DARK_WOOD);
      v.fillBox(10, 0, 0, 11, 8, 1, M.DARK_WOOD);
      v.set(0, 9, 0, M.GOLD);
      v.set(11, 9, 0, M.GOLD);
      v.fillBox(0, 0, 14, 1, 5, 15, M.DARK_WOOD);
      v.fillBox(10, 0, 14, 11, 5, 15, M.DARK_WOOD);
      v.set(0, 6, 15, M.OAK);
      v.set(11, 6, 15, M.OAK);
      v.fillBox(2, 2, 0, 9, 7, 1, M.OAK);
      v.fillBox(3, 8, 0, 8, 8, 0, M.DARK_WOOD);
      v.fillBox(2, 7, 0, 9, 7, 0, M.DARK_WOOD);
      v.fillBox(2, 2, 14, 9, 4, 15, M.OAK);
      v.fillBox(2, 5, 15, 9, 5, 15, M.DARK_WOOD);
      v.fillBox(0, 2, 2, 11, 3, 13, M.OAK);
      v.fillBox(0, 2, 2, 0, 3, 13, M.DARK_WOOD);
      v.fillBox(11, 2, 2, 11, 3, 13, M.DARK_WOOD);
      v.fillBox(1, 4, 2, 10, 5, 13, M.LINEN);
      v.fillBox(2, 6, 2, 5, 6, 4, M.LINEN);
      v.fillBox(6, 6, 2, 9, 6, 4, M.LINEN);
      v.set(5, 6, 2, 0);
      v.set(6, 6, 2, 0);
      v.fillBox(1, 5, 6, 10, 6, 13, M.QUILT);
      v.fillBox(1, 4, 7, 1, 5, 13, M.QUILT);
      v.fillBox(10, 4, 7, 10, 5, 13, M.QUILT);
      v.fillBox(1, 6, 6, 10, 6, 7, M.CLOTH_SECONDARY);
      v.fillBox(2, 6, 11, 9, 6, 11, M.CLOTH_SECONDARY);
      return v;
    }

    case 'dining_table': {
      // 12 x 8 x 8 at 0.125m = 1.5m x 1.0m x 1.0m
      const v = new VoxelVolume(12, 8, 8, PROP_VOXEL_SIZE);
      for (const lx of [1, 10]) {
        for (const lz of [1, 6]) {
          v.fillBox(lx, 0, lz, lx, 4, lz, M.DARK_WOOD);
        }
      }
      v.fillBox(1, 1, 2, 1, 1, 5, M.DARK_WOOD);
      v.fillBox(10, 1, 2, 10, 1, 5, M.DARK_WOOD);
      v.fillBox(2, 1, 3, 9, 1, 4, M.DARK_WOOD);
      v.fillBox(1, 4, 1, 10, 4, 6, M.DARK_WOOD);
      v.fillBox(2, 4, 2, 9, 4, 5, 0);
      v.fillBox(0, 5, 0, 11, 5, 7, M.OAK);
      v.fillBox(5, 5, 0, 6, 5, 7, M.CLOTH_PRIMARY);
      v.fillBox(5, 4, 0, 6, 4, 0, M.CLOTH_PRIMARY);
      v.fillBox(5, 4, 7, 6, 4, 7, M.CLOTH_PRIMARY);
      v.fillBox(2, 6, 2, 4, 6, 4, M.DARK_WOOD);
      v.fillBox(2, 6, 3, 4, 7, 3, M.BREAD);
      v.set(3, 7, 2, M.BREAD);
      v.set(8, 6, 5, M.GOLD);
      v.set(8, 7, 5, M.GOLD);
      v.set(5, 6, 3, M.GOLD);
      v.set(5, 7, 3, M.LANTERN);
      return v;
    }

    case 'tavern_table': {
      // 16 x 10 x 10 at 0.125m = 2.0m x 1.25m x 1.25m
      const v = new VoxelVolume(16, 10, 10, PROP_VOXEL_SIZE);
      for (const tx of [2, 13]) {
        v.fillBox(tx, 0, 1, tx, 0, 8, M.DARK_WOOD);
        v.fillBox(tx, 1, 2, tx, 4, 7, M.DARK_WOOD);
        v.fillBox(tx, 2, 4, tx, 3, 5, 0);
      }
      v.fillBox(1, 1, 4, 14, 2, 5, M.DARK_WOOD);
      v.fillBox(0, 5, 0, 15, 5, 9, M.OAK);
      v.fillBox(0, 5, 0, 15, 5, 0, M.DARK_WOOD);
      v.fillBox(0, 5, 9, 15, 5, 9, M.DARK_WOOD);
      v.fillBox(7, 5, 0, 8, 5, 9, M.CLOTH_PRIMARY);
      v.fillBox(7, 4, 0, 8, 4, 0, M.GOLD);
      v.fillBox(7, 4, 9, 8, 4, 9, M.GOLD);
      v.fillBox(7, 6, 4, 8, 6, 5, M.IRON);
      v.fillBox(7, 7, 4, 8, 8, 5, M.LANTERN);
      v.fillBox(7, 9, 4, 8, 9, 5, M.IRON);
      v.set(2, 6, 2, M.GOLD);
      v.set(2, 7, 2, M.LINEN);
      v.set(13, 6, 7, M.GOLD);
      v.set(13, 7, 7, M.LINEN);
      v.set(4, 6, 7, M.GOLD);
      v.fillBox(10, 6, 2, 13, 6, 4, M.DARK_WOOD);
      v.fillBox(11, 7, 2, 12, 7, 4, M.BREAD);
      return v;
    }

    case 'chair': {
      // 6 x 8 x 6 at 0.125m = 0.75m x 1.0m x 0.75m (faces +Z)
      const v = new VoxelVolume(6, 8, 6, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 1, 1, 2, 1, M.DARK_WOOD);
      v.fillBox(4, 0, 1, 4, 2, 1, M.DARK_WOOD);
      v.fillBox(1, 0, 4, 1, 2, 4, M.DARK_WOOD);
      v.fillBox(4, 0, 4, 4, 2, 4, M.DARK_WOOD);
      v.fillBox(2, 1, 1, 3, 1, 1, M.DARK_WOOD);
      v.fillBox(1, 1, 2, 1, 1, 3, M.DARK_WOOD);
      v.fillBox(4, 1, 2, 4, 1, 3, M.DARK_WOOD);
      v.fillBox(0, 3, 1, 5, 3, 5, M.OAK);
      v.fillBox(1, 3, 2, 4, 3, 4, M.CLOTH_PRIMARY);
      v.fillBox(1, 4, 1, 1, 7, 1, M.DARK_WOOD);
      v.fillBox(4, 4, 1, 4, 7, 1, M.DARK_WOOD);
      v.fillBox(2, 5, 1, 3, 5, 1, M.OAK);
      v.fillBox(1, 7, 1, 4, 7, 1, M.DARK_WOOD);
      v.fillBox(2, 6, 1, 3, 6, 1, M.OAK);
      return v;
    }

    case 'bench': {
      // 12 x 4 x 4 at 0.125m = 1.5m x 0.5m x 0.5m
      const v = new VoxelVolume(12, 4, 4, PROP_VOXEL_SIZE);
      v.fillBox(2, 0, 0, 2, 2, 3, M.DARK_WOOD);
      v.fillBox(2, 0, 1, 2, 1, 2, 0);
      v.fillBox(9, 0, 0, 9, 2, 3, M.DARK_WOOD);
      v.fillBox(9, 0, 1, 9, 1, 2, 0);
      v.fillBox(3, 1, 1, 8, 1, 2, M.DARK_WOOD);
      v.fillBox(0, 3, 0, 11, 3, 3, M.OAK);
      v.set(0, 3, 0, 0);
      v.set(11, 3, 0, 0);
      v.set(0, 3, 3, 0);
      v.set(11, 3, 3, 0);
      return v;
    }

    case 'bookshelf': {
      // 12 x 14 x 4 at 0.125m = 1.5m wide x 1.75m tall x 0.5m deep (faces +Z)
      const v = new VoxelVolume(12, 14, 4, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 11, 13, 0, M.DARK_WOOD);
      v.fillBox(0, 0, 1, 0, 13, 3, M.DARK_WOOD);
      v.fillBox(11, 0, 1, 11, 13, 3, M.DARK_WOOD);
      v.fillBox(0, 0, 1, 11, 1, 3, M.DARK_WOOD);
      v.fillBox(0, 13, 0, 11, 13, 3, M.DARK_WOOD);
      v.fillBox(1, 4, 1, 10, 4, 2, M.OAK);
      v.fillBox(1, 8, 1, 10, 8, 2, M.OAK);
      v.fillBox(1, 12, 1, 10, 12, 2, M.OAK);
      const row1 = [M.BOOK_RED, M.BOOK_RED, M.BOOK_BLUE, M.GOLD, M.BOOK_GREEN, M.LINEN, M.BOOK_RED, M.BOOK_BLUE, M.BOOK_GREEN, M.BOOK_RED];
      const h1 = [2, 2, 2, 1, 2, 1, 2, 2, 2, 1];
      for (let i = 0; i < 10; i++) {
        v.fillBox(1 + i, 2, 1, 1 + i, 1 + h1[i], 2, row1[i]);
      }
      const row2 = [M.BOOK_BLUE, M.BOOK_GREEN, M.BOOK_RED, M.BOOK_RED, M.LINEN, M.BOOK_BLUE, M.BOOK_GREEN, M.GOLD, M.BOOK_RED, M.BOOK_BLUE];
      const h2 = [3, 2, 3, 2, 2, 3, 2, 1, 3, 2];
      for (let i = 0; i < 10; i++) {
        v.fillBox(1 + i, 5, 1, 1 + i, 4 + h2[i], 2, row2[i]);
      }
      v.set(8, 6, 2, M.LANTERN);
      const row3 = [M.BOOK_GREEN, M.BOOK_BLUE, M.BOOK_BLUE, M.LINEN, M.LINEN, M.BOOK_RED, M.GOLD, M.BOOK_GREEN, M.BOOK_RED, M.BOOK_BLUE];
      const h3 = [3, 3, 2, 1, 1, 3, 2, 3, 2, 3];
      for (let i = 0; i < 10; i++) {
        v.fillBox(1 + i, 9, 1, 1 + i, 8 + h3[i], 2, row3[i]);
      }
      return v;
    }

    case 'hearth_fireplace': {
      // 12 x 16 x 6 at 0.125m = 1.5m wide x 2.0m tall x 0.75m deep (faces +Z)
      const v = new VoxelVolume(12, 16, 6, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 11, 1, 5, M.COBBLE);
      v.fillBox(0, 2, 0, 11, 15, 1, M.STONE);
      v.fillBox(0, 2, 2, 2, 9, 4, M.STONE);
      v.fillBox(9, 2, 2, 11, 9, 4, M.STONE);
      v.fillBox(3, 8, 2, 8, 9, 4, M.BRICK);
      v.fillBox(3, 7, 2, 3, 7, 4, M.STONE);
      v.fillBox(8, 7, 2, 8, 7, 4, M.STONE);
      v.fillBox(5, 8, 4, 6, 9, 4, M.COBBLE);
      v.fillBox(0, 10, 1, 11, 11, 5, M.DARK_WOOD);
      v.set(1, 9, 5, M.DARK_WOOD);
      v.set(10, 9, 5, M.DARK_WOOD);
      v.fillBox(1, 12, 2, 10, 13, 3, M.BRICK);
      v.fillBox(2, 14, 2, 9, 15, 3, M.BRICK);
      v.fillBox(3, 2, 3, 3, 3, 4, M.IRON);
      v.fillBox(8, 2, 3, 8, 3, 4, M.IRON);
      v.fillBox(3, 2, 2, 8, 2, 3, M.LOG);
      v.fillBox(4, 3, 2, 7, 3, 3, M.FIRE);
      v.fillBox(5, 4, 2, 6, 5, 3, M.FIRE);
      v.set(5, 6, 2, M.FIRE);
      v.set(2, 12, 4, M.GOLD);
      v.set(2, 13, 4, M.LANTERN);
      v.fillBox(5, 12, 4, 6, 13, 4, M.CLOTH_PRIMARY);
      v.set(9, 12, 4, M.GOLD);
      return v;
    }

    case 'bakery_oven': {
      // 12 x 14 x 10 at 0.125m = 1.5m x 1.75m x 1.25m (faces +Z)
      const v = new VoxelVolume(12, 14, 10, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 11, 5, 8, M.STONE);
      v.fillBox(0, 5, 0, 11, 5, 9, M.COBBLE);
      v.fillBox(2, 0, 5, 9, 3, 8, 0);
      v.fillBox(3, 4, 5, 8, 4, 8, 0);
      v.fillBox(2, 0, 5, 9, 2, 7, M.LOG);
      v.set(3, 1, 7, M.OAK);
      v.set(6, 0, 7, M.OAK);
      v.set(8, 2, 7, M.OAK);
      v.fillBox(0, 6, 0, 11, 8, 8, M.BRICK);
      v.fillBox(1, 9, 1, 10, 10, 7, M.BRICK);
      v.fillBox(2, 11, 2, 9, 11, 6, M.BRICK);
      v.fillBox(4, 11, 1, 7, 13, 4, M.BRICK);
      v.fillBox(5, 13, 2, 6, 13, 3, 0);
      v.fillBox(4, 6, 6, 7, 8, 8, 0);
      v.fillBox(5, 9, 6, 6, 9, 8, 0);
      v.fillBox(4, 6, 4, 7, 6, 5, M.FIRE);
      v.fillBox(5, 7, 4, 6, 7, 4, M.FIRE);
      v.fillBox(4, 6, 6, 5, 6, 7, M.BREAD);
      v.fillBox(7, 6, 6, 7, 6, 7, M.BREAD);
      v.fillBox(1, 6, 9, 3, 6, 9, M.BREAD);
      v.fillBox(10, 6, 9, 10, 9, 9, M.OAK);
      return v;
    }

    case 'bread_rack': {
      // 10 x 12 x 6 at 0.125m = 1.25m x 1.5m x 0.75m (faces +Z)
      const v = new VoxelVolume(10, 12, 6, PROP_VOXEL_SIZE);
      for (const px of [0, 9]) {
        for (const pz of [0, 5]) {
          v.fillBox(px, 0, pz, px, 11, pz, M.DARK_WOOD);
        }
        v.fillBox(px, 2, 1, px, 2, 4, M.DARK_WOOD);
        v.fillBox(px, 6, 1, px, 6, 4, M.DARK_WOOD);
        v.fillBox(px, 10, 1, px, 10, 4, M.DARK_WOOD);
      }
      v.fillBox(0, 3, 0, 9, 3, 5, M.OAK);
      v.fillBox(0, 7, 0, 9, 7, 5, M.OAK);
      v.fillBox(0, 11, 0, 9, 11, 5, M.OAK);
      v.fillBox(0, 11, 0, 9, 11, 0, M.DARK_WOOD);
      v.fillBox(1, 0, 1, 4, 2, 4, M.LINEN);
      v.fillBox(5, 0, 1, 8, 1, 4, M.LINEN);
      v.fillBox(1, 4, 1, 3, 5, 4, M.BREAD);
      v.fillBox(5, 4, 1, 8, 5, 3, M.BREAD);
      v.fillBox(1, 8, 1, 4, 9, 3, M.BREAD);
      v.fillBox(6, 8, 2, 8, 9, 4, M.BREAD);
      v.fillBox(2, 11, 2, 7, 11, 3, M.HAY);
      return v;
    }

    case 'blacksmith_forge': {
      // 14 x 12 x 10 at 0.125m = 1.75m x 1.5m x 1.25m
      const v = new VoxelVolume(14, 12, 10, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 13, 4, 9, M.COBBLE);
      v.fillBox(4, 0, 7, 9, 2, 9, 0);
      v.fillBox(5, 0, 6, 8, 1, 7, M.SLATE);
      v.fillBox(0, 5, 0, 13, 5, 9, M.STONE);
      v.fillBox(2, 5, 2, 11, 5, 7, 0);
      v.fillBox(2, 4, 2, 11, 5, 7, M.FIRE);
      v.fillBox(4, 6, 3, 9, 6, 6, M.FIRE);
      v.fillBox(6, 7, 4, 7, 7, 5, M.FIRE);
      v.fillBox(0, 6, 0, 13, 11, 2, M.STONE);
      v.fillBox(1, 9, 3, 12, 9, 5, M.SLATE);
      v.fillBox(2, 10, 3, 11, 10, 4, M.SLATE);
      v.fillBox(3, 11, 3, 10, 11, 3, M.SLATE);
      v.fillBox(0, 6, 4, 1, 7, 7, M.DARK_WOOD);
      v.fillBox(1, 6, 5, 2, 6, 6, M.IRON);
      v.fillBox(10, 6, 7, 13, 6, 9, M.IRON);
      return v;
    }

    case 'anvil_station': {
      // 10 x 8 x 8 at 0.125m = 1.25m x 1.0m x 1.0m
      const v = new VoxelVolume(10, 8, 8, PROP_VOXEL_SIZE);
      for (let y = 0; y <= 3; y++) {
        for (let x = 0; x <= 4; x++) {
          for (let z = 1; z <= 5; z++) {
            const corner = (x === 0 || x === 4) && (z === 1 || z === 5);
            if (corner) continue;
            v.set(x, y, z, y === 2 ? M.IRON : M.LOG);
          }
        }
      }
      v.fillBox(1, 3, 2, 3, 3, 4, M.OAK);
      v.fillBox(1, 4, 2, 4, 4, 4, M.IRON);
      v.fillBox(2, 5, 2, 3, 5, 4, M.IRON);
      v.fillBox(0, 6, 2, 5, 7, 4, M.IRON);
      v.fillBox(0, 6, 2, 0, 6, 4, 0);
      v.set(0, 7, 2, 0);
      v.set(0, 7, 4, 0);
      v.set(5, 6, 2, 0);
      v.set(5, 6, 4, 0);
      drawRoundedBarrel(v, 6, 0, 3, 5, M.DARK_WOOD, M.IRON, M.WATER);
      return v;
    }

    case 'carpenter_bench': {
      // 16 x 8 x 8 at 0.125m = 2.0m x 1.0m x 1.0m
      const v = new VoxelVolume(16, 8, 8, PROP_VOXEL_SIZE);
      for (const lx of [1, 14]) {
        for (const lz of [1, 6]) {
          v.fillBox(lx, 0, lz, lx, 4, lz, M.DARK_WOOD);
        }
        v.fillBox(lx, 1, 2, lx, 1, 5, M.DARK_WOOD);
      }
      v.fillBox(2, 1, 1, 13, 1, 6, M.OAK);
      v.fillBox(3, 2, 2, 11, 2, 4, M.BREAD);
      v.fillBox(0, 5, 0, 15, 5, 7, M.OAK);
      v.fillBox(0, 5, 0, 15, 5, 0, M.DARK_WOOD);
      v.fillBox(1, 4, 7, 4, 5, 7, M.DARK_WOOD);
      v.set(2, 4, 7, M.IRON);
      v.fillBox(2, 6, 2, 10, 6, 4, M.BREAD);
      v.fillBox(11, 6, 2, 14, 6, 2, M.IRON);
      v.set(14, 6, 3, M.DARK_WOOD);
      v.fillBox(12, 6, 5, 13, 7, 5, M.DARK_WOOD);
      v.fillBox(12, 6, 6, 12, 6, 6, M.OAK);
      return v;
    }

    case 'fish_counter': {
      // 14 x 8 x 8 at 0.125m = 1.75m x 1.0m x 1.0m
      const v = new VoxelVolume(14, 8, 8, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 9, 4, 7, M.OAK);
      for (const cx of [0, 9]) {
        for (const cz of [0, 7]) {
          v.fillBox(cx, 0, cz, cx, 5, cz, M.DARK_WOOD);
        }
      }
      v.fillBox(0, 5, 0, 9, 5, 7, M.DARK_WOOD);
      v.fillBox(1, 5, 1, 8, 5, 6, M.ICE);
      v.fillBox(2, 6, 2, 4, 6, 2, M.SLATE);
      v.set(5, 6, 2, M.ICE);
      v.fillBox(2, 6, 4, 4, 6, 4, M.SLATE);
      v.set(5, 6, 4, M.ICE);
      v.fillBox(6, 6, 3, 7, 6, 5, M.SLATE);
      v.set(7, 6, 2, M.FLOWER_B);
      drawRoundedBarrel(v, 10, 0, 2, 6, M.DARK_WOOD, M.IRON, M.OAK);
      return v;
    }

    case 'church_altar': {
      // 16 x 10 x 8 at 0.125m = 2.0m x 1.25m x 1.0m
      const v = new VoxelVolume(16, 10, 8, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 15, 0, 7, M.STONE);
      v.fillBox(1, 1, 1, 14, 4, 6, M.STONE);
      v.fillBox(0, 5, 0, 15, 5, 7, M.MARBLE);
      v.fillBox(3, 5, 0, 12, 5, 7, M.CLOTH_PRIMARY);
      v.fillBox(4, 2, 7, 11, 5, 7, M.CLOTH_PRIMARY);
      v.fillBox(5, 3, 7, 10, 4, 7, M.GOLD);
      v.fillBox(6, 4, 7, 9, 4, 7, M.CLOTH_PRIMARY);
      v.fillBox(7, 6, 2, 8, 6, 3, M.GOLD);
      v.fillBox(7, 7, 2, 8, 9, 2, M.GOLD);
      v.fillBox(6, 8, 2, 9, 8, 2, M.GOLD);
      for (const cx of [2, 13]) {
        v.fillBox(cx, 6, 2, cx, 6, 3, M.GOLD);
        v.fillBox(cx, 7, 2, cx, 8, 2, M.LINEN);
        v.set(cx, 9, 2, M.LANTERN);
      }
      return v;
    }

    case 'barrel_cluster': {
      // 8 x 8 x 8 at 0.125m = 1.0m x 1.0m x 1.0m
      const v = new VoxelVolume(8, 8, 8, PROP_VOXEL_SIZE);
      drawRoundedBarrel(v, 0, 0, 0, 7, M.OAK, M.IRON, M.DARK_WOOD);
      v.fillBox(4, 0, 3, 7, 3, 7, M.OAK);
      v.fillBox(4, 0, 3, 7, 0, 7, M.DARK_WOOD);
      v.fillBox(4, 3, 3, 7, 3, 7, M.DARK_WOOD);
      v.fillBox(5, 3, 4, 6, 3, 6, M.OAK);
      v.fillBox(1, 0, 4, 3, 2, 7, M.LINEN);
      v.set(5, 4, 5, M.BREAD);
      v.set(6, 4, 4, M.FLOWER_B);
      return v;
    }

    case 'flower_planter': {
      // 8 x 6 x 4 at 0.125m = 1.0m x 0.75m x 0.5m
      const v = new VoxelVolume(8, 6, 4, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 1, 0, 3, M.DARK_WOOD);
      v.fillBox(6, 0, 0, 7, 0, 3, M.DARK_WOOD);
      v.fillBox(0, 1, 0, 7, 2, 3, M.OAK);
      v.fillBox(0, 3, 0, 7, 3, 3, M.DARK_WOOD);
      v.fillBox(1, 3, 1, 6, 3, 2, M.SOIL);
      v.fillBox(1, 4, 1, 6, 4, 2, M.LEAF);
      v.set(0, 4, 1, M.LEAF);
      v.set(7, 4, 2, M.LEAF);
      v.set(1, 5, 1, M.FLOWER_B);
      v.set(3, 5, 2, M.FLOWER_A);
      v.set(5, 5, 1, M.FLOWER_C);
      v.set(6, 5, 2, M.FLOWER_D);
      v.set(4, 5, 1, M.LEAF);
      return v;
    }

    case 'stone_well': {
      // 16 x 20 x 16 at 0.125m = 2.0m x 2.5m x 2.0m
      const v = new VoxelVolume(16, 20, 16, PROP_VOXEL_SIZE);
      for (let x = 0; x < 16; x++) {
        for (let z = 0; z < 16; z++) {
          const dist = Math.hypot(x - 7.5, z - 7.5);
          if (dist <= 7.2 && dist >= 4.4) {
            for (let y = 0; y <= 5; y++) {
              const mossy = ((x * 7 + z * 13 + y * 5) & 7) === 0;
              v.set(x, y, z, y === 5 ? M.STONE : mossy ? M.MOSS_STONE : M.COBBLE);
            }
          } else if (dist < 4.4) {
            v.set(x, 0, z, M.COBBLE);
            v.set(x, 1, z, M.WATER);
            v.set(x, 2, z, M.WATER);
          }
        }
      }
      for (let x = 0; x < 16; x++) {
        for (let z = 0; z < 16; z++) {
          const dist = Math.hypot(x - 7.5, z - 7.5);
          if (dist <= 7.6 && dist >= 4.1) {
            v.set(x, 5, z, M.STONE);
          }
        }
      }
      v.fillBox(1, 6, 7, 2, 14, 8, M.DARK_WOOD);
      v.fillBox(13, 6, 7, 14, 14, 8, M.DARK_WOOD);
      v.set(3, 13, 7, M.DARK_WOOD);
      v.set(3, 13, 8, M.DARK_WOOD);
      v.set(12, 13, 7, M.DARK_WOOD);
      v.set(12, 13, 8, M.DARK_WOOD);
      v.fillBox(3, 12, 7, 12, 12, 8, M.OAK);
      v.fillBox(15, 11, 7, 15, 12, 7, M.IRON);
      v.fillBox(7, 9, 7, 7, 11, 7, M.HAY);
      v.fillBox(6, 7, 6, 9, 9, 9, M.DARK_WOOD);
      v.fillBox(7, 8, 7, 8, 9, 8, M.WATER);
      v.fillBox(6, 8, 6, 9, 8, 9, M.IRON);
      for (let step = 0; step <= 4; step++) {
        const y = 14 + step;
        const zMin = 1 + step;
        const zMax = 14 - step;
        const mat = step === 4 ? M.DARK_WOOD : step % 2 === 0 ? M.CLOTH_PRIMARY : M.CLOTH_SECONDARY;
        v.fillBox(0, y, zMin, 15, y, zMax, mat);
        if (step >= 1 && step <= 3) {
          v.fillBox(1, y, zMin + 1, 14, y, zMax - 1, 0);
        }
      }
      v.fillBox(0, 19, 7, 15, 19, 8, M.DARK_WOOD);
      return v;
    }

    case 'woven_rug': {
      // 16 x 1 x 12 at 0.125m = 2.0m x 0.125m x 1.5m intricate woven tapestry carpet
      const v = new VoxelVolume(16, 1, 12, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 0, 14, 0, 11, M.CLOTH_PRIMARY);
      v.fillBox(2, 0, 1, 13, 0, 10, M.CLOTH_SECONDARY);
      v.fillBox(3, 0, 2, 12, 0, 9, M.CLOTH_PRIMARY);
      v.fillBox(6, 0, 4, 9, 0, 7, M.GOLD);
      v.fillBox(7, 0, 5, 8, 0, 6, M.CLOTH_SECONDARY);
      v.set(7, 0, 3, M.GOLD);
      v.set(8, 0, 3, M.GOLD);
      v.set(7, 0, 8, M.GOLD);
      v.set(8, 0, 8, M.GOLD);
      v.set(5, 0, 5, M.GOLD);
      v.set(5, 0, 6, M.GOLD);
      v.set(10, 0, 5, M.GOLD);
      v.set(10, 0, 6, M.GOLD);
      for (let z = 1; z <= 10; z += 2) {
        v.set(0, 0, z, M.LINEN);
        v.set(15, 0, z, M.LINEN);
      }
      return v;
    }

    case 'royal_throne': {
      // 12 x 18 x 10 at 0.125m = 1.5m wide x 2.25m tall sculpted throne
      const v = new VoxelVolume(12, 18, 10, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 11, 1, 9, M.STONE);
      v.fillBox(1, 1, 1, 10, 1, 8, M.MARBLE);
      v.fillBox(3, 1, 7, 8, 1, 9, M.CLOTH_PRIMARY);
      v.fillBox(2, 2, 2, 9, 5, 7, M.DARK_WOOD);
      v.fillBox(2, 6, 2, 3, 8, 8, M.DARK_WOOD);
      v.fillBox(8, 6, 2, 9, 8, 8, M.DARK_WOOD);
      v.fillBox(2, 8, 7, 3, 9, 8, M.GOLD);
      v.fillBox(8, 8, 7, 9, 9, 8, M.GOLD);
      v.fillBox(4, 5, 3, 7, 6, 7, M.CLOTH_PRIMARY);
      v.fillBox(2, 2, 1, 9, 14, 2, M.DARK_WOOD);
      v.fillBox(4, 7, 2, 7, 13, 2, M.CLOTH_PRIMARY);
      v.fillBox(5, 9, 2, 6, 11, 2, M.GOLD);
      v.fillBox(2, 15, 1, 3, 16, 2, M.GOLD);
      v.fillBox(8, 15, 1, 9, 16, 2, M.GOLD);
      v.fillBox(4, 15, 1, 7, 16, 2, M.GOLD);
      v.fillBox(5, 17, 1, 6, 17, 2, M.GOLD);
      return v;
    }

    case 'stone_brazier': {
      // 8 x 10 x 8 at 0.125m = 1.0m x 1.25m glowing carved pedestal brazier
      const v = new VoxelVolume(8, 10, 8, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 0, 6, 1, 7, M.STONE);
      v.fillBox(0, 0, 1, 7, 1, 6, M.STONE);
      v.fillBox(2, 2, 2, 5, 5, 5, M.STONE);
      v.fillBox(3, 2, 1, 4, 5, 6, M.COBBLE);
      v.fillBox(1, 2, 3, 6, 5, 4, M.COBBLE);
      v.fillBox(1, 6, 1, 6, 7, 6, M.IRON);
      v.fillBox(0, 7, 2, 7, 7, 5, M.IRON);
      v.fillBox(2, 7, 0, 5, 7, 7, M.IRON);
      v.fillBox(2, 7, 2, 5, 7, 5, 0);
      v.fillBox(2, 7, 2, 5, 8, 5, M.FIRE);
      v.fillBox(3, 9, 3, 4, 9, 4, M.FIRE);
      v.set(1, 8, 1, M.IRON);
      v.set(6, 8, 1, M.IRON);
      v.set(1, 8, 6, M.IRON);
      v.set(6, 8, 6, M.IRON);
      return v;
    }

    case 'crystal_pedestal': {
      // 12 x 16 x 12 at 0.125m = 1.5m x 2.0m ancient glowing crystal relic plinth
      const v = new VoxelVolume(12, 16, 12, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 0, 10, 1, 11, M.MOSS_STONE);
      v.fillBox(0, 0, 1, 11, 1, 10, M.MOSS_STONE);
      v.fillBox(2, 2, 2, 9, 3, 9, M.STONE);
      v.fillBox(4, 4, 4, 7, 7, 7, M.MOSS_STONE);
      v.fillBox(2, 8, 2, 9, 9, 9, M.STONE);
      v.fillBox(3, 9, 3, 8, 9, 8, M.MARBLE);
      v.set(1, 2, 1, M.GLOW_MOSS);
      v.set(10, 2, 10, M.GLOW_MOSS);
      v.set(10, 2, 1, M.GLOW_MOSS);
      v.set(2, 4, 9, M.GLOW_MOSS);
      v.fillBox(5, 10, 5, 6, 14, 6, M.CRYSTAL);
      v.set(5, 15, 5, M.CRYSTAL);
      v.set(6, 15, 6, M.CRYSTAL);
      v.fillBox(3, 10, 5, 4, 12, 6, M.CRYSTAL);
      v.fillBox(7, 10, 6, 8, 11, 7, M.CRYSTAL);
      v.fillBox(5, 10, 3, 6, 11, 4, M.CRYSTAL);
      return v;
    }

    case 'telescope_desk': {
      // 12 x 10 x 8 at 0.125m = astronomer chart table with angled brass spyglass & lantern
      const v = new VoxelVolume(12, 10, 8, PROP_VOXEL_SIZE);
      for (const lx of [1, 10]) {
        for (const lz of [1, 6]) {
          v.fillBox(lx, 0, lz, lx, 4, lz, M.DARK_WOOD);
        }
      }
      v.fillBox(1, 3, 1, 10, 4, 6, M.DARK_WOOD);
      v.set(3, 4, 6, M.GOLD);
      v.set(8, 4, 6, M.GOLD);
      v.fillBox(0, 5, 0, 11, 5, 7, M.OAK);
      v.fillBox(1, 6, 2, 6, 6, 5, M.LINEN);
      v.fillBox(1, 6, 2, 2, 6, 5, M.BOOK_BLUE);
      v.set(4, 6, 3, M.GOLD);
      v.set(8, 6, 2, M.IRON);
      v.set(10, 6, 2, M.IRON);
      v.set(9, 6, 4, M.IRON);
      v.set(9, 7, 3, M.GOLD);
      v.fillBox(8, 7, 3, 8, 7, 3, M.GOLD);
      v.fillBox(9, 8, 3, 10, 8, 3, M.GOLD);
      v.set(11, 9, 3, M.GOLD);
      v.set(10, 6, 6, M.IRON);
      v.set(10, 7, 6, M.LANTERN);
      v.set(10, 8, 6, M.IRON);
      return v;
    }

    case 'shrine_lantern': {
      // 8 x 14 x 8 at 0.125m = 1.0m x 1.75m carved stone garden/wayshrine lantern
      const v = new VoxelVolume(8, 14, 8, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 0, 6, 1, 7, M.MOSS_STONE);
      v.fillBox(0, 0, 1, 7, 1, 6, M.MOSS_STONE);
      v.fillBox(3, 2, 3, 4, 6, 4, M.STONE);
      v.fillBox(2, 2, 3, 5, 2, 4, M.STONE);
      v.fillBox(3, 2, 2, 4, 2, 5, M.STONE);
      v.fillBox(1, 7, 1, 6, 7, 6, M.STONE);
      v.fillBox(2, 8, 2, 5, 10, 5, M.LANTERN);
      v.fillBox(2, 8, 2, 2, 10, 2, M.STONE);
      v.fillBox(5, 8, 2, 5, 10, 2, M.STONE);
      v.fillBox(2, 8, 5, 2, 10, 5, M.STONE);
      v.fillBox(5, 8, 5, 5, 10, 5, M.STONE);
      v.fillBox(0, 11, 0, 7, 11, 7, M.MOSS_STONE);
      v.set(0, 12, 0, M.STONE);
      v.set(7, 12, 0, M.STONE);
      v.set(0, 12, 7, M.STONE);
      v.set(7, 12, 7, M.STONE);
      v.fillBox(2, 12, 2, 5, 12, 5, M.STONE);
      v.fillBox(3, 13, 3, 4, 13, 4, M.STONE);
      return v;
    }

    // ---- Shop & Civic Hanging Trade Signs (0.125m micro-voxel, crisp emblems on both sides) ----
    case 'sign_bakery': {
      // 10 x 20 x 4 = 1.25m wide x 2.5m tall hanging bakery sign with sculpted golden loaf
      const v = new VoxelVolume(10, 20, 4, PROP_VOXEL_SIZE);
      drawSignFrame(v, 19, M.STONE, M.DARK_WOOD, M.IRON, M.GOLD);
      v.fillBox(2, 8, 1, 8, 14, 2, M.DARK_WOOD);
      v.fillBox(3, 9, 1, 7, 13, 2, M.LINEN);
      v.fillBox(4, 10, 0, 6, 11, 3, M.BREAD);
      v.set(5, 12, 0, M.GOLD);
      v.set(5, 12, 3, M.GOLD);
      return v;
    }

    case 'sign_armory': {
      // 10 x 20 x 4 = wrought-iron forge & smithy sign with horned anvil & glowing ember
      const v = new VoxelVolume(10, 20, 4, PROP_VOXEL_SIZE);
      drawSignFrame(v, 19, M.COBBLE, M.IRON, M.IRON, M.FIRE);
      v.fillBox(2, 8, 1, 8, 14, 2, M.IRON);
      v.fillBox(3, 9, 1, 7, 13, 2, M.SLATE);
      for (const z of [0, 3]) {
        v.fillBox(4, 9, z, 6, 9, z, M.IRON);
        v.set(5, 10, z, M.IRON);
        v.fillBox(3, 11, z, 7, 11, z, M.IRON);
        v.set(5, 12, z, M.FIRE);
      }
      return v;
    }

    case 'sign_carpenter': {
      // 10 x 20 x 4 = joiner's hanging timber sign with hand-saw & mallet emblem
      const v = new VoxelVolume(10, 20, 4, PROP_VOXEL_SIZE);
      drawSignFrame(v, 19, M.LOG, M.DARK_WOOD, M.OAK, M.OAK);
      v.fillBox(2, 8, 1, 8, 14, 2, M.OAK);
      v.fillBox(3, 9, 1, 7, 13, 2, M.DARK_WOOD);
      for (const z of [0, 3]) {
        v.fillBox(3, 10, z, 6, 10, z, M.IRON);
        v.set(7, 10, z, M.OAK);
        v.fillBox(4, 12, z, 6, 12, z, M.OAK);
        v.set(5, 11, z, M.OAK);
      }
      return v;
    }

    case 'sign_inn': {
      // 10 x 22 x 4 = welcoming tavern & inn post with heraldic shield & glowing lantern
      const v = new VoxelVolume(10, 22, 4, PROP_VOXEL_SIZE);
      drawSignFrame(v, 21, M.STONE, M.DARK_WOOD, M.IRON, M.GOLD);
      v.set(9, 17, 1, M.IRON);
      v.fillBox(8, 14, 1, 9, 16, 2, M.LANTERN);
      v.fillBox(8, 13, 1, 9, 13, 2, M.IRON);
      v.fillBox(8, 17, 1, 9, 17, 2, M.IRON);
      v.fillBox(2, 9, 1, 6, 16, 2, M.DARK_WOOD);
      v.fillBox(3, 10, 1, 5, 15, 2, M.CLOTH_PRIMARY);
      v.set(2, 9, 1, 0);
      v.set(2, 9, 2, 0);
      v.set(6, 9, 1, 0);
      v.set(6, 9, 2, 0);
      v.fillBox(4, 11, 0, 4, 14, 3, M.GOLD);
      v.set(3, 13, 0, M.GOLD);
      v.set(5, 13, 3, M.GOLD);
      return v;
    }

    case 'sign_fish': {
      // 10 x 20 x 4 = coastal fishmonger sign with deep sea-blue board & silver fish relief
      const v = new VoxelVolume(10, 20, 4, PROP_VOXEL_SIZE);
      drawSignFrame(v, 19, M.COBBLE, M.OAK, M.DARK_WOOD, M.GOLD);
      v.fillBox(2, 8, 1, 8, 14, 2, M.DARK_WOOD);
      v.fillBox(3, 9, 1, 7, 13, 2, M.BOOK_BLUE);
      for (const z of [0, 3]) {
        v.fillBox(4, 11, z, 6, 11, z, M.ICE);
        v.set(5, 12, z, M.ICE);
        v.set(7, 10, z, M.LINEN);
        v.set(7, 12, z, M.LINEN);
        v.set(3, 11, z, M.LINEN);
      }
      return v;
    }

    case 'sign_hall': {
      // 10 x 22 x 4 = civic heraldic guild/town hall standard post with gilded finial & banner
      const v = new VoxelVolume(10, 22, 4, PROP_VOXEL_SIZE);
      drawSignFrame(v, 21, M.STONE, M.DARK_WOOD, M.GOLD, M.GOLD);
      v.fillBox(2, 9, 1, 8, 17, 2, M.CLOTH_PRIMARY);
      v.fillBox(4, 9, 1, 6, 10, 2, 0);
      v.fillBox(3, 11, 1, 7, 16, 2, M.CLOTH_SECONDARY);
      v.fillBox(4, 12, 0, 6, 15, 3, M.GOLD);
      v.set(5, 13, 0, M.CLOTH_PRIMARY);
      v.set(5, 13, 3, M.CLOTH_PRIMARY);
      return v;
    }

    // ---- Urban & Village Street Dressing Props (0.125m micro-voxel) ----
    case 'wooden_cart': {
      // 12 x 10 x 18 at 0.125m = 1.5m wide x 1.25m tall x 2.25m long two-wheeled merchant handcart
      const v = new VoxelVolume(12, 10, 18, PROP_VOXEL_SIZE);
      drawSpokedWheelX(v, 0, 3, 8, 3, M.IRON, M.DARK_WOOD, M.GOLD);
      drawSpokedWheelX(v, 11, 3, 8, 3, M.IRON, M.DARK_WOOD, M.GOLD);
      v.fillBox(1, 3, 8, 10, 3, 8, M.IRON);
      v.fillBox(2, 0, 13, 2, 2, 13, M.DARK_WOOD);
      v.fillBox(9, 0, 13, 9, 2, 13, M.DARK_WOOD);
      v.fillBox(2, 3, 12, 2, 3, 17, M.OAK);
      v.fillBox(9, 3, 12, 9, 3, 17, M.OAK);
      v.fillBox(2, 3, 2, 9, 3, 12, M.OAK);
      for (const sx of [2, 9]) {
        v.fillBox(sx, 4, 2, sx, 7, 2, M.DARK_WOOD);
        v.fillBox(sx, 4, 7, sx, 7, 7, M.DARK_WOOD);
        v.fillBox(sx, 4, 12, sx, 7, 12, M.DARK_WOOD);
        v.fillBox(sx, 5, 2, sx, 5, 12, M.OAK);
        v.fillBox(sx, 7, 2, sx, 7, 12, M.DARK_WOOD);
      }
      v.fillBox(2, 4, 2, 9, 7, 2, M.DARK_WOOD);
      v.fillBox(3, 5, 2, 8, 6, 2, M.OAK);
      v.fillBox(2, 4, 12, 9, 5, 12, M.DARK_WOOD);
      drawRoundedBarrel(v, 3, 4, 3, 5, M.OAK, M.IRON, M.DARK_WOOD);
      v.fillBox(6, 4, 4, 8, 6, 7, M.LINEN);
      v.fillBox(3, 4, 8, 8, 6, 11, M.HAY);
      v.fillBox(4, 7, 8, 6, 7, 10, M.BREAD);
      v.set(7, 7, 9, M.FLOWER_B);
      v.set(8, 7, 10, M.FLOWER_B);
      return v;
    }

    case 'crate_stack': {
      // 10 x 10 x 10 at 0.125m = 1.25m x 1.25m x 1.25m framed shipping crates & grain sacks
      const v = new VoxelVolume(10, 10, 10, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 5, 5, 5, M.OAK);
      for (const y of [0, 5]) v.fillBox(0, y, 0, 5, y, 5, M.DARK_WOOD);
      for (const x of [0, 5]) {
        for (const z of [0, 5]) v.fillBox(x, 0, z, x, 5, z, M.DARK_WOOD);
      }
      v.fillBox(1, 5, 1, 4, 5, 4, M.OAK);
      v.fillBox(6, 0, 2, 9, 3, 6, M.OAK);
      v.fillBox(6, 0, 2, 9, 0, 6, M.DARK_WOOD);
      v.fillBox(6, 3, 2, 9, 3, 6, M.DARK_WOOD);
      v.fillBox(7, 3, 3, 8, 3, 5, M.OAK);
      v.fillBox(2, 6, 1, 5, 9, 4, M.OAK);
      v.fillBox(2, 6, 1, 5, 6, 4, M.DARK_WOOD);
      v.fillBox(2, 9, 1, 5, 9, 4, M.DARK_WOOD);
      v.fillBox(0, 0, 6, 4, 3, 9, M.LINEN);
      v.fillBox(1, 4, 7, 3, 4, 8, M.LINEN);
      v.set(2, 5, 7, M.HAY);
      return v;
    }

    case 'firewood_rack': {
      // 12 x 10 x 8 at 0.125m = 1.5m wide x 1.25m tall roofed firewood rack + chopping block & axe
      const v = new VoxelVolume(12, 10, 8, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 0, 7, 0, M.DARK_WOOD);
      v.fillBox(0, 0, 5, 0, 6, 5, M.DARK_WOOD);
      v.fillBox(7, 0, 0, 7, 7, 0, M.DARK_WOOD);
      v.fillBox(7, 0, 5, 7, 6, 5, M.DARK_WOOD);
      v.fillBox(0, 0, 1, 7, 0, 4, M.DARK_WOOD);
      v.fillBox(1, 1, 0, 6, 5, 5, M.LOG);
      for (let x = 1; x <= 6; x++) {
        for (let y = 1; y <= 5; y++) {
          if ((x + y) % 2 === 0) {
            v.set(x, y, 5, M.OAK);
            v.set(x, y, 0, M.OAK);
          }
        }
      }
      v.fillBox(0, 8, 0, 7, 8, 2, M.SLATE);
      v.fillBox(0, 7, 3, 7, 7, 5, M.SLATE);
      v.fillBox(0, 6, 6, 7, 6, 6, M.SLATE);
      for (let y = 0; y <= 3; y++) {
        for (let x = 8; x <= 11; x++) {
          for (let z = 2; z <= 5; z++) {
            const corner = (x === 8 || x === 11) && (z === 2 || z === 5);
            if (!corner) v.set(x, y, z, M.LOG);
          }
        }
      }
      v.fillBox(9, 3, 3, 10, 3, 4, M.OAK);
      v.fillBox(9, 4, 3, 10, 5, 3, M.IRON);
      v.set(10, 5, 4, M.OAK);
      v.set(10, 6, 5, M.OAK);
      v.set(10, 7, 6, M.OAK);
      return v;
    }

    case 'water_trough': {
      // 14 x 6 x 8 at 0.125m = 1.75m x 0.75m x 1.0m carved stone horse watering trough
      const v = new VoxelVolume(14, 6, 8, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 1, 3, 1, 6, M.COBBLE);
      v.fillBox(10, 0, 1, 12, 1, 6, M.COBBLE);
      v.fillBox(0, 2, 0, 13, 5, 7, M.STONE);
      v.fillBox(1, 3, 1, 12, 5, 6, 0);
      v.fillBox(1, 3, 1, 12, 4, 6, M.WATER);
      v.set(0, 3, 0, M.MOSS_STONE);
      v.set(0, 4, 1, M.MOSS_STONE);
      v.set(13, 3, 7, M.MOSS_STONE);
      v.fillBox(0, 4, 3, 0, 4, 4, M.IRON);
      v.fillBox(13, 4, 3, 13, 4, 4, M.IRON);
      return v;
    }

    case 'signpost': {
      // 10 x 20 x 10 at 0.125m = 1.25m x 2.5m town crossroads directional signpost
      const v = new VoxelVolume(10, 20, 10, PROP_VOXEL_SIZE);
      v.fillBox(3, 0, 2, 6, 1, 7, M.COBBLE);
      v.fillBox(2, 0, 3, 7, 1, 6, M.COBBLE);
      v.fillBox(4, 2, 4, 5, 18, 5, M.DARK_WOOD);
      v.fillBox(4, 19, 4, 5, 19, 5, M.IRON);
      v.fillBox(5, 15, 4, 8, 17, 5, M.OAK);
      v.fillBox(9, 16, 4, 9, 16, 5, M.BREAD);
      v.fillBox(4, 12, 1, 5, 14, 4, M.OAK);
      v.fillBox(4, 13, 0, 5, 13, 0, M.BREAD);
      v.fillBox(1, 10, 4, 4, 11, 5, M.OAK);
      v.fillBox(0, 10, 4, 0, 10, 5, M.BREAD);
      return v;
    }

    case 'hedgerow_planter': {
      // 12 x 8 x 6 at 0.125m = 1.5m x 1.0m x 0.75m carved stone boulevard planter & trimmed hedge
      const v = new VoxelVolume(12, 8, 6, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 11, 0, 5, M.COBBLE);
      v.fillBox(1, 1, 1, 10, 2, 4, M.STONE);
      v.fillBox(0, 3, 0, 11, 3, 5, M.STONE);
      v.fillBox(1, 3, 1, 10, 3, 4, M.SOIL);
      v.fillBox(1, 4, 1, 10, 6, 4, M.LEAF);
      v.fillBox(2, 7, 2, 9, 7, 3, M.LEAF);
      v.set(0, 5, 2, M.LEAF);
      v.set(11, 5, 3, M.LEAF);
      v.set(2, 6, 1, M.FLOWER_A);
      v.set(5, 7, 2, M.FLOWER_B);
      v.set(8, 6, 4, M.FLOWER_C);
      v.set(9, 7, 3, M.FLOWER_D);
      v.set(3, 7, 3, M.FLOWER_A);
      return v;
    }

    case 'market_baskets': {
      // 10 x 6 x 8 at 0.125m = 1.25m x 0.75m x 1.0m trio of woven wicker vendor baskets
      const v = new VoxelVolume(10, 6, 8, PROP_VOXEL_SIZE);
      drawRoundedBarrel(v, 0, 0, 0, 4, M.OAK, M.DARK_WOOD, M.FLOWER_B);
      v.fillBox(1, 4, 1, 2, 4, 2, M.FLOWER_B);
      drawRoundedBarrel(v, 5, 0, 1, 5, M.DARK_WOOD, M.OAK, M.BREAD);
      v.fillBox(6, 5, 2, 7, 5, 3, M.BREAD);
      v.fillBox(1, 0, 4, 4, 2, 7, M.OAK);
      v.fillBox(2, 3, 5, 3, 3, 6, M.FLOWER_D);
      v.fillBox(5, 0, 5, 9, 1, 7, M.CLOTH_PRIMARY);
      v.fillBox(6, 2, 6, 9, 2, 7, M.CLOTH_SECONDARY);
      return v;
    }

    case 'stone_bollard': {
      // 6 x 8 x 6 at 0.125m = 0.75m x 1.0m carved octagonal avenue & wharf bollard
      const v = new VoxelVolume(6, 8, 6, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 0, 4, 1, 5, M.COBBLE);
      v.fillBox(0, 0, 1, 5, 1, 4, M.COBBLE);
      v.fillBox(2, 2, 1, 3, 5, 4, M.STONE);
      v.fillBox(1, 2, 2, 4, 5, 3, M.STONE);
      v.fillBox(1, 5, 2, 4, 5, 3, M.IRON);
      v.fillBox(2, 5, 1, 3, 5, 4, M.IRON);
      v.fillBox(2, 6, 2, 3, 7, 3, M.MARBLE);
      return v;
    }

    case 'street_lamp': {
      // 8 x 26 x 8 at 0.125m = 1.0m x 3.25m tall fluted wrought-iron street lamppost
      const v = new VoxelVolume(8, 26, 8, PROP_VOXEL_SIZE);
      v.fillBox(2, 0, 2, 5, 1, 5, M.STONE);
      v.fillBox(3, 2, 3, 4, 4, 4, M.IRON);
      v.fillBox(3, 5, 3, 3, 23, 3, M.IRON);
      v.set(3, 24, 3, M.GOLD);
      v.set(3, 25, 3, M.GOLD);
      v.fillBox(3, 23, 3, 3, 23, 6, M.IRON);
      v.set(3, 22, 4, M.IRON);
      v.set(3, 21, 4, M.IRON);
      v.set(3, 22, 6, M.IRON);
      v.fillBox(2, 21, 5, 4, 21, 7, M.IRON);
      v.fillBox(2, 18, 5, 4, 20, 7, M.LANTERN);
      v.fillBox(2, 18, 5, 2, 20, 5, M.IRON);
      v.fillBox(4, 18, 5, 4, 20, 5, M.IRON);
      v.fillBox(2, 18, 7, 2, 20, 7, M.IRON);
      v.fillBox(4, 18, 7, 4, 20, 7, M.IRON);
      v.fillBox(2, 17, 5, 4, 17, 7, M.IRON);
      v.set(3, 16, 6, M.IRON);
      return v;
    }

    case 'flower_cart': {
      // 12 x 12 x 10 at 0.125m = 1.5m x 1.5m x 1.25m flower vendor cart with spoked wheels & striped awning
      const v = new VoxelVolume(12, 12, 10, PROP_VOXEL_SIZE);
      drawSpokedWheelZ(v, 3, 2, 0, 2, M.IRON, M.DARK_WOOD, M.GOLD);
      drawSpokedWheelZ(v, 8, 2, 0, 2, M.IRON, M.DARK_WOOD, M.GOLD);
      drawSpokedWheelZ(v, 3, 2, 9, 2, M.IRON, M.DARK_WOOD, M.GOLD);
      drawSpokedWheelZ(v, 8, 2, 9, 2, M.IRON, M.DARK_WOOD, M.GOLD);
      v.fillBox(3, 2, 1, 3, 2, 8, M.IRON);
      v.fillBox(8, 2, 1, 8, 2, 8, M.IRON);
      v.fillBox(0, 4, 2, 1, 4, 2, M.DARK_WOOD);
      v.fillBox(0, 4, 7, 1, 4, 7, M.DARK_WOOD);
      v.fillBox(0, 4, 2, 0, 4, 7, M.OAK);
      v.fillBox(1, 3, 1, 10, 5, 8, M.OAK);
      v.fillBox(1, 5, 1, 10, 5, 8, M.DARK_WOOD);
      v.fillBox(2, 5, 2, 9, 5, 7, M.SOIL);
      v.fillBox(2, 6, 2, 9, 6, 7, M.LEAF);
      v.fillBox(3, 7, 3, 8, 7, 6, M.LEAF);
      v.set(2, 7, 2, M.FLOWER_A);
      v.set(4, 8, 3, M.FLOWER_B);
      v.set(6, 8, 4, M.FLOWER_C);
      v.set(8, 7, 6, M.FLOWER_D);
      v.set(3, 8, 6, M.FLOWER_A);
      v.set(7, 8, 2, M.FLOWER_B);
      v.set(5, 7, 7, M.FLOWER_C);
      v.fillBox(1, 6, 1, 1, 10, 1, M.DARK_WOOD);
      v.fillBox(10, 6, 1, 10, 10, 1, M.DARK_WOOD);
      v.fillBox(1, 6, 8, 1, 10, 8, M.DARK_WOOD);
      v.fillBox(10, 6, 8, 10, 10, 8, M.DARK_WOOD);
      for (let x = 0; x <= 11; x++) {
        const stripe = Math.floor(x / 2) % 2 === 0 ? M.CLOTH_PRIMARY : M.CLOTH_SECONDARY;
        v.fillBox(x, 10, 0, x, 10, 9, stripe);
        v.fillBox(x, 11, 2, x, 11, 7, stripe);
        if (x % 2 === 0) {
          v.set(x, 9, 0, stripe);
          v.set(x, 9, 9, stripe);
        }
      }
      return v;
    }
  }
}

export function getFurniturePrefab(id: FurniturePrefabId): VoxelVolume {
  let vol = prefabCache.get(id);
  if (!vol) {
    vol = buildPrefab(id);
    prefabCache.set(id, vol);
  }
  return vol;
}

/**
 * Stamps a 0.125m micro-voxel furniture prefab centered horizontally at (centerX, centerZ)
 * resting flush on floorY, rotated cleanly in 90° increments!
 */
export function appendFurniturePrefab(
  acc: VoxelMeshAccumulator,
  id: FurniturePrefabId,
  centerX: number,
  floorY: number,
  centerZ: number,
  rot90: 0 | 1 | 2 | 3,
  kingdomPaletteIdx: number,
  seed: number
): void {
  const vol = getFurniturePrefab(id);
  const rotSizeX = rot90 === 1 || rot90 === 3 ? vol.sizeZ : vol.sizeX;
  const rotSizeZ = rot90 === 1 || rot90 === 3 ? vol.sizeX : vol.sizeZ;

  // Offset woven rugs down slightly (0.085m) so they read as crisp 4cm thin woven carpets on the floor!
  const yOffset = id === 'woven_rug' ? floorY - 0.085 : floorY;

  acc.appendVolume(vol, {
    worldX: centerX - rotSizeX * 0.5 * vol.voxelSize,
    worldY: yOffset,
    worldZ: centerZ - rotSizeZ * 0.5 * vol.voxelSize,
    rot90,
    kingdomPaletteIdx,
    seed,
    cullBottomAtZero: true,
  });
}
