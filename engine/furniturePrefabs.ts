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
  | 'woven_rug';

const PROP_VOXEL_SIZE = 0.25;

// Extra furniture-specific micro-voxel colors stored in high unused byte slots (120+)
// while standard architectural/kingdom cloth voxels still use VoxelId!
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
} as const;

const prefabCache = new Map<FurniturePrefabId, VoxelVolume>();

function buildPrefab(id: FurniturePrefabId): VoxelVolume {
  switch (id) {
    case 'bed': {
      // 6 x 5 x 8 at 0.25m = 1.5m wide x 1.25m tall headboard x 2.0m long
      const v = new VoxelVolume(6, 5, 8, PROP_VOXEL_SIZE);
      // Four carved dark-oak corner legs + tall headboard + footboard
      v.fillBox(0, 0, 0, 0, 4, 0, M.DARK_WOOD);
      v.fillBox(5, 0, 0, 5, 4, 0, M.DARK_WOOD);
      v.fillBox(1, 1, 0, 4, 3, 0, M.OAK);
      v.fillBox(0, 0, 7, 0, 2, 7, M.DARK_WOOD);
      v.fillBox(5, 0, 7, 5, 2, 7, M.DARK_WOOD);
      v.fillBox(1, 1, 7, 4, 2, 7, M.OAK);
      // Side rails
      v.fillBox(0, 1, 1, 5, 1, 6, M.OAK);
      // Crisp white linen mattress + plump pillow at head (z=1..2)
      v.fillBox(1, 2, 1, 4, 2, 6, M.LINEN);
      v.fillBox(1, 3, 1, 4, 3, 2, M.LINEN);
      // Kingdom-colored quilt blanket folded over lower bed (z=3..6) with secondary trim!
      v.fillBox(1, 2, 3, 4, 3, 6, M.QUILT);
      v.fillBox(1, 3, 3, 4, 3, 3, M.CLOTH_SECONDARY);
      return v;
    }

    case 'dining_table': {
      // 6 x 4 x 4 at 0.25m = 1.5m x 1.0m (including cup/loaf) x 1.0m
      const v = new VoxelVolume(6, 4, 4, PROP_VOXEL_SIZE);
      // 4 sturdy corner legs
      v.fillBox(0, 0, 0, 0, 1, 0, M.DARK_WOOD);
      v.fillBox(5, 0, 0, 5, 1, 0, M.DARK_WOOD);
      v.fillBox(0, 0, 3, 0, 1, 3, M.DARK_WOOD);
      v.fillBox(5, 0, 3, 5, 1, 3, M.DARK_WOOD);
      // Warm plank tabletop at y=2 (0.5m..0.75m)
      v.fillBox(0, 2, 0, 5, 2, 3, M.OAK);
      // Kingdom-tinted table runner across center
      v.fillBox(2, 2, 0, 3, 2, 3, M.CLOTH_PRIMARY);
      // Golden crusty loaf + wooden plate + warm candle mug on top
      v.fillBox(1, 3, 1, 2, 3, 2, M.BREAD);
      v.set(4, 3, 2, M.GOLD);
      return v;
    }

    case 'tavern_table': {
      // 8 x 5 x 5 at 0.25m = 2.0m x 1.25m x 1.25m
      const v = new VoxelVolume(8, 5, 5, PROP_VOXEL_SIZE);
      // Trestle beam legs & cross stretcher
      v.fillBox(1, 0, 0, 1, 1, 4, M.DARK_WOOD);
      v.fillBox(6, 0, 0, 6, 1, 4, M.DARK_WOOD);
      v.fillBox(2, 0, 2, 5, 0, 2, M.DARK_WOOD);
      // Wide heavy oak plank top
      v.fillBox(0, 2, 0, 7, 2, 4, M.OAK);
      v.fillBox(3, 2, 0, 4, 2, 4, M.CLOTH_PRIMARY);
      // Glowing tavern candle lantern in center + ale tankards & bread platter
      v.set(3, 3, 2, M.IRON);
      v.set(3, 4, 2, M.LANTERN);
      v.set(1, 3, 1, M.GOLD);
      v.set(6, 3, 3, M.GOLD);
      v.fillBox(5, 3, 1, 6, 3, 1, M.BREAD);
      return v;
    }

    case 'chair': {
      // 3 x 4 x 3 at 0.25m = 0.75m x 1.0m x 0.75m (faces +Z)
      const v = new VoxelVolume(3, 4, 3, PROP_VOXEL_SIZE);
      v.set(0, 0, 0, M.DARK_WOOD);
      v.set(2, 0, 0, M.DARK_WOOD);
      v.set(0, 0, 2, M.DARK_WOOD);
      v.set(2, 0, 2, M.DARK_WOOD);
      v.fillBox(0, 1, 0, 2, 1, 2, M.OAK);
      // Slatted backrest on -Z edge
      v.fillBox(0, 2, 0, 0, 3, 0, M.DARK_WOOD);
      v.fillBox(2, 2, 0, 2, 3, 0, M.DARK_WOOD);
      v.set(1, 3, 0, M.OAK);
      return v;
    }

    case 'bench': {
      // 6 x 2 x 2 at 0.25m = 1.5m x 0.5m x 0.5m
      const v = new VoxelVolume(6, 2, 2, PROP_VOXEL_SIZE);
      v.fillBox(1, 0, 0, 1, 0, 1, M.DARK_WOOD);
      v.fillBox(4, 0, 0, 4, 0, 1, M.DARK_WOOD);
      v.fillBox(0, 1, 0, 5, 1, 1, M.OAK);
      return v;
    }

    case 'bookshelf': {
      // 6 x 7 x 2 at 0.25m = 1.5m wide x 1.75m tall x 0.5m deep (faces +Z)
      const v = new VoxelVolume(6, 7, 2, PROP_VOXEL_SIZE);
      // Outer oak cabinet back, sides, top & shelves
      v.fillBox(0, 0, 0, 5, 6, 0, M.DARK_WOOD);
      v.fillBox(0, 0, 1, 0, 6, 1, M.DARK_WOOD);
      v.fillBox(5, 0, 1, 5, 6, 1, M.DARK_WOOD);
      v.fillBox(0, 0, 1, 5, 0, 1, M.DARK_WOOD);
      v.fillBox(0, 2, 1, 5, 2, 1, M.OAK);
      v.fillBox(0, 4, 1, 5, 4, 1, M.OAK);
      v.fillBox(0, 6, 1, 5, 6, 1, M.DARK_WOOD);
      // Colorful leather-bound volumes & parchment scrolls on 3 shelves
      const shelf1 = [M.BOOK_RED, M.BOOK_BLUE, M.LINEN, M.BOOK_GREEN];
      const shelf2 = [M.BOOK_GREEN, M.GOLD, M.BOOK_RED, M.BOOK_BLUE];
      const shelf3 = [M.BOOK_BLUE, M.BOOK_RED, M.BOOK_GREEN, M.LINEN];
      for (let i = 0; i < 4; i++) {
        v.set(1 + i, 1, 1, shelf1[i]);
        v.set(1 + i, 3, 1, shelf2[i]);
        v.set(1 + i, 5, 1, shelf3[i]);
      }
      return v;
    }

    case 'hearth_fireplace': {
      // 6 x 8 x 3 at 0.25m = 1.5m wide x 2.0m tall x 0.75m deep (faces +Z)
      const v = new VoxelVolume(6, 8, 3, PROP_VOXEL_SIZE);
      // Stone hearth base slab
      v.fillBox(0, 0, 0, 5, 0, 2, M.COBBLE);
      // Back stone wall & firebox cheeks
      v.fillBox(0, 1, 0, 5, 7, 0, M.STONE);
      v.fillBox(0, 1, 1, 0, 5, 2, M.STONE);
      v.fillBox(5, 1, 1, 5, 5, 2, M.STONE);
      // Timber mantle beam at y=5
      v.fillBox(0, 5, 1, 5, 5, 2, M.DARK_WOOD);
      // Tapered stone chimney breast above mantle
      v.fillBox(1, 6, 1, 4, 7, 1, M.BRICK);
      // Stacked dark logs & glowing orange-gold hearth embers!
      v.fillBox(1, 1, 1, 4, 1, 1, M.LOG);
      v.fillBox(2, 2, 1, 3, 2, 1, M.FIRE);
      v.set(2, 3, 1, M.FIRE);
      // Brass candlestick & pewter plate on mantle
      v.set(1, 6, 2, M.LANTERN);
      v.set(4, 6, 2, M.GOLD);
      return v;
    }

    case 'bakery_oven': {
      // 6 x 7 x 5 at 0.25m = 1.5m x 1.75m x 1.25m (faces +Z)
      const v = new VoxelVolume(6, 7, 5, PROP_VOXEL_SIZE);
      // Stone base plinth with firewood cubby
      v.fillBox(0, 0, 0, 5, 2, 4, M.STONE);
      v.fillBox(1, 0, 3, 4, 1, 4, 0);
      v.fillBox(1, 0, 3, 4, 0, 3, M.LOG);
      // Domed terracotta brick oven vault
      v.fillBox(0, 3, 0, 5, 4, 4, M.BRICK);
      v.fillBox(1, 5, 1, 4, 5, 3, M.BRICK);
      // Flue pipe rising at back
      v.fillBox(2, 6, 1, 3, 6, 2, M.BRICK);
      // Arched glowing baking chamber mouth on +Z
      v.fillBox(2, 3, 3, 3, 4, 4, 0);
      v.fillBox(2, 3, 2, 3, 3, 2, M.FIRE);
      v.set(2, 3, 3, M.BREAD);
      v.set(3, 3, 3, M.BREAD);
      return v;
    }

    case 'bread_rack': {
      // 5 x 6 x 3 at 0.25m = 1.25m x 1.5m x 0.75m (faces +Z)
      const v = new VoxelVolume(5, 6, 3, PROP_VOXEL_SIZE);
      // Corner timber posts
      v.fillBox(0, 0, 0, 0, 5, 0, M.DARK_WOOD);
      v.fillBox(4, 0, 0, 4, 5, 0, M.DARK_WOOD);
      v.fillBox(0, 0, 2, 0, 5, 2, M.DARK_WOOD);
      v.fillBox(4, 0, 2, 4, 5, 2, M.DARK_WOOD);
      // 3 wooden display shelves + flour sack below
      v.fillBox(0, 1, 0, 4, 1, 2, M.OAK);
      v.fillBox(0, 3, 0, 4, 3, 2, M.OAK);
      v.fillBox(0, 5, 0, 4, 5, 2, M.OAK);
      v.fillBox(1, 0, 1, 2, 0, 1, M.LINEN);
      // Warm golden loaves arranged on shelves
      v.fillBox(1, 2, 1, 3, 2, 1, M.BREAD);
      v.fillBox(1, 4, 1, 3, 4, 1, M.BREAD);
      return v;
    }

    case 'blacksmith_forge': {
      // 7 x 6 x 5 at 0.25m = 1.75m x 1.5m x 1.25m
      const v = new VoxelVolume(7, 6, 5, PROP_VOXEL_SIZE);
      // Heavy stone hearth pit
      v.fillBox(0, 0, 0, 6, 2, 4, M.COBBLE);
      // Glowing bed of forge coals recessed inside top!
      v.fillBox(1, 2, 1, 5, 2, 3, M.FIRE);
      v.fillBox(2, 3, 2, 4, 3, 2, M.FIRE);
      // Back stone chimney hood base
      v.fillBox(0, 3, 0, 6, 5, 1, M.STONE);
      v.fillBox(1, 5, 2, 5, 5, 2, M.SLATE);
      // Iron tongs resting on forge rim
      v.fillBox(5, 3, 3, 6, 3, 4, M.IRON);
      return v;
    }

    case 'anvil_station': {
      // 5 x 4 x 4 at 0.25m = 1.25m x 1.0m x 1.0m
      const v = new VoxelVolume(5, 4, 4, PROP_VOXEL_SIZE);
      // Solid oak chopping block stump on left
      v.fillBox(0, 0, 1, 2, 1, 2, M.LOG);
      // Crisp shaped dark-iron horn anvil atop stump
      v.fillBox(1, 2, 1, 2, 2, 2, M.IRON);
      v.fillBox(0, 3, 1, 3, 3, 2, M.IRON);
      // Quench water barrel tucked beside it on right
      v.fillBox(3, 0, 2, 4, 2, 3, M.DARK_WOOD);
      v.fillBox(3, 2, 2, 4, 2, 3, M.WATER);
      return v;
    }

    case 'carpenter_bench': {
      // 8 x 4 x 4 at 0.25m = 2.0m x 1.0m x 1.0m
      const v = new VoxelVolume(8, 4, 4, PROP_VOXEL_SIZE);
      // Sturdy sawhorse legs + lower plank shelf
      v.fillBox(0, 0, 0, 0, 1, 3, M.DARK_WOOD);
      v.fillBox(7, 0, 0, 7, 1, 3, M.DARK_WOOD);
      v.fillBox(1, 0, 1, 6, 0, 2, M.OAK);
      // Heavy joiner tabletop
      v.fillBox(0, 2, 0, 7, 2, 3, M.OAK);
      // Freshly planed lumber stack + iron hand-saw & mallet
      v.fillBox(1, 3, 1, 5, 3, 2, M.BREAD);
      v.set(6, 3, 1, M.IRON);
      v.set(6, 3, 2, M.DARK_WOOD);
      return v;
    }

    case 'fish_counter': {
      // 7 x 4 x 4 at 0.25m = 1.75m x 1.0m x 1.0m
      const v = new VoxelVolume(7, 4, 4, PROP_VOXEL_SIZE);
      // Plank crate counter base
      v.fillBox(0, 0, 0, 5, 2, 3, M.OAK);
      v.fillBox(0, 0, 0, 0, 2, 0, M.DARK_WOOD);
      v.fillBox(5, 0, 0, 5, 2, 0, M.DARK_WOOD);
      v.fillBox(0, 0, 3, 0, 2, 3, M.DARK_WOOD);
      v.fillBox(5, 0, 3, 5, 2, 3, M.DARK_WOOD);
      // Chilled crushed ice tray & glistening coastal fish on top!
      v.fillBox(1, 2, 1, 4, 2, 2, M.ICE);
      v.set(1, 3, 1, M.SLATE);
      v.set(2, 3, 1, M.ICE);
      v.set(3, 3, 2, M.SLATE);
      v.set(4, 3, 2, M.ICE);
      // Wooden salt barrel right beside the stall
      v.fillBox(6, 0, 1, 6, 2, 2, M.DARK_WOOD);
      return v;
    }

    case 'church_altar': {
      // 8 x 5 x 4 at 0.25m = 2.0m x 1.25m x 1.0m
      const v = new VoxelVolume(8, 5, 4, PROP_VOXEL_SIZE);
      // Carved stone altar block
      v.fillBox(0, 0, 0, 7, 2, 3, M.STONE);
      // Embroidered kingdom altar cloth draped across top & front
      v.fillBox(1, 2, 0, 6, 2, 3, M.CLOTH_PRIMARY);
      v.fillBox(2, 1, 3, 5, 2, 3, M.CLOTH_PRIMARY);
      v.fillBox(3, 2, 3, 4, 2, 3, M.GOLD);
      // Golden chalice/cross centerpiece + twin glowing altar candles!
      v.fillBox(3, 3, 1, 4, 4, 1, M.GOLD);
      v.set(1, 3, 1, M.LINEN);
      v.set(1, 4, 1, M.LANTERN);
      v.set(6, 3, 1, M.LINEN);
      v.set(6, 4, 1, M.LANTERN);
      return v;
    }

    case 'barrel_cluster': {
      // 4 x 4 x 4 at 0.25m = 1.0m x 1.0m x 1.0m
      const v = new VoxelVolume(4, 4, 4, PROP_VOXEL_SIZE);
      // Staved oak barrel with dark iron hoops
      v.fillBox(0, 0, 0, 1, 3, 1, M.OAK);
      v.fillBox(0, 1, 0, 1, 1, 1, M.IRON);
      v.fillBox(0, 3, 0, 1, 3, 1, M.DARK_WOOD);
      // Smaller supply crate beside it
      v.fillBox(2, 0, 1, 3, 1, 3, M.OAK);
      v.fillBox(2, 0, 1, 3, 0, 3, M.DARK_WOOD);
      // Golden apples / grain peeking out
      v.set(2, 2, 2, M.BREAD);
      return v;
    }

    case 'flower_planter': {
      // 4 x 3 x 2 at 0.25m = 1.0m x 0.75m x 0.5m
      const v = new VoxelVolume(4, 3, 2, PROP_VOXEL_SIZE);
      // Dark timber planter box
      v.fillBox(0, 0, 0, 3, 1, 1, M.DARK_WOOD);
      v.fillBox(1, 1, 0, 2, 1, 1, M.SOIL);
      // Leafy greens & vibrant blossoms
      v.set(0, 2, 0, M.LEAF);
      v.set(1, 2, 1, M.FLOWER_B);
      v.set(2, 2, 0, M.FLOWER_A);
      v.set(3, 2, 1, M.LEAF);
      return v;
    }

    case 'stone_well': {
      // 8 x 10 x 8 at 0.25m = 2.0m x 2.5m x 2.0m
      const v = new VoxelVolume(8, 10, 8, PROP_VOXEL_SIZE);
      // Octagonal cobble well curb
      v.fillBox(1, 0, 1, 6, 2, 6, M.COBBLE);
      v.fillBox(2, 0, 0, 5, 2, 7, M.COBBLE);
      v.fillBox(0, 0, 2, 7, 2, 5, M.COBBLE);
      // Shimmering water inside the well
      v.fillBox(2, 1, 2, 5, 2, 5, 0);
      v.fillBox(2, 1, 2, 5, 1, 5, M.WATER);
      // Two tall timber posts supporting a pitched shingle rooflet
      v.fillBox(1, 3, 3, 1, 7, 4, M.DARK_WOOD);
      v.fillBox(6, 3, 3, 6, 7, 4, M.DARK_WOOD);
      // Crossbar & hanging oak bucket
      v.fillBox(2, 6, 3, 5, 6, 3, M.OAK);
      v.fillBox(3, 4, 3, 4, 5, 4, M.DARK_WOOD);
      // Pitched kingdom-accent rooflet
      v.fillBox(0, 7, 1, 7, 7, 6, M.CLOTH_PRIMARY);
      v.fillBox(0, 8, 2, 7, 8, 5, M.CLOTH_PRIMARY);
      v.fillBox(0, 9, 3, 7, 9, 4, M.DARK_WOOD);
      return v;
    }

    case 'woven_rug': {
      // 8 x 1 x 6 at 0.25m (thin decorative woven carpet with kingdom border)
      const v = new VoxelVolume(8, 1, 6, PROP_VOXEL_SIZE);
      v.fillBox(0, 0, 0, 7, 0, 5, M.CLOTH_PRIMARY);
      v.fillBox(1, 0, 1, 6, 0, 4, M.CLOTH_SECONDARY);
      v.fillBox(2, 0, 2, 5, 0, 3, M.CLOTH_PRIMARY);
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
 * Stamps a 0.25m micro-voxel furniture prefab centered horizontally at (centerX, centerZ)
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

  // Offset woven rugs down slightly (0.18m) so they read as crisp thin woven carpets on the floor!
  const yOffset = id === 'woven_rug' ? floorY - 0.18 : floorY;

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
