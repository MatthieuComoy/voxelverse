import * as THREE from 'three';
import {
  ArchitecturalStyle,
  BuildingBlueprint,
  KingdomDescriptor,
  LandmarkDescriptor,
  VoxelId,
  WindmillBlueprint,
} from '../types';
import {
  buildProceduralBuildingHalfVoxel,
  buildProceduralChurchHalfVoxel,
} from './buildingPrefabs';
import { appendFurniturePrefab, FurniturePrefabId } from './furniturePrefabs';
import {
  getBuildingFootprintBox,
  isPointInAnyDoorway,
  pointToSegmentDist2D,
} from './landmarks';
import { hash2D } from './noise';
import { VoxelMeshAccumulator, VoxelVolume } from './voxelVolumeMesher';
import { WorldGenerator } from './worldGen';

const HV = 0.5; // Phase 1 architectural voxel resolution (2x terrain detail!)

interface FacingBasis {
  // Outward normal pointing out the front door
  outX: number;
  outZ: number;
  // Right vector when standing outside facing the door (or looking inward)
  rightX: number;
  rightZ: number;
  // rot90 that orients a prefab whose front faces +Z to face the same direction as the building's front door!
  frontRot: 0 | 1 | 2 | 3;
  // rot90 facing opposite (toward back wall)
  backRot: 0 | 1 | 2 | 3;
  // rot90 facing right / left interior walls
  rightRot: 0 | 1 | 2 | 3;
  leftRot: 0 | 1 | 2 | 3;
}

function getFacingBasis(facing: 0 | 1 | 2 | 3): FacingBasis {
  // Prefab front is +Z at rot90 = 0.
  // In voxelVolumeMesher: rot90=1 maps (0, +1) -> (-1, 0), rot90=2 -> (0, -1), rot90=3 -> (+1, 0)
  if (facing === 0) {
    // Door faces +Z
    return { outX: 0, outZ: 1, rightX: 1, rightZ: 0, frontRot: 0, backRot: 2, rightRot: 3, leftRot: 1 };
  }
  if (facing === 1) {
    // Door faces -Z
    return { outX: 0, outZ: -1, rightX: -1, rightZ: 0, frontRot: 2, backRot: 0, rightRot: 1, leftRot: 3 };
  }
  if (facing === 2) {
    // Door faces +X
    return { outX: 1, outZ: 0, rightX: 0, rightZ: -1, frontRot: 3, backRot: 1, rightRot: 2, leftRot: 0 };
  }
  // facing === 3: Door faces -X
  return { outX: -1, outZ: 0, rightX: 0, rightZ: 1, frontRot: 1, backRot: 3, rightRot: 0, leftRot: 2 };
}

interface BuildingCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  volume: VoxelVolume;
}

interface SettlementVisualEntry {
  landmarkId: string;
  centerX: number;
  centerZ: number;
  radius: number;
  group: THREE.Group;
  opaqueMesh: THREE.Mesh | null;
  emissiveMesh: THREE.Mesh | null;
  colliders: BuildingCollider[];
}

/**
 * Builds an airy 0.5m (2x) Market Stall or Maritime Fish Stall with slim corner posts,
 * sloped striped canopy awning, scalloped fringe, and warm hanging lantern!
 */
function buildStallHalfVoxel(b: BuildingBlueprint, kingdom: KingdomDescriptor): VoxelVolume {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const wHalf = (halfW * 2 + 1) * 2;
  const dHalf = (halfD * 2 + 1) * 2;
  const sizeX = wHalf + 4;
  const sizeZ = dHalf + 4;
  const sizeY = 10;

  const originX = b.x - halfW - 1.0;
  const originZ = b.z - halfD - 1.0;
  const originY = b.baseY + 1.0;

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const kTint = kingdom.paletteIdx + 1;
  const isFish = b.role === 'fish_stall';
  const stripeA = isFish ? VoxelId.AWNING_BLUE : VoxelId.AWNING_STRIPE;
  const tintA = isFish ? 0 : kTint;
  const stripeB = isFish ? VoxelId.PLASTER : VoxelId.BANNER_SECONDARY;
  const tintB = isFish ? 0 : kTint;

  const xMin = 2;
  const xMax = 2 + wHalf - 1;
  const zMin = 2;
  const zMax = 2 + dHalf - 1;
  const midX = Math.floor((xMin + xMax) / 2);
  const midZ = Math.floor((zMin + zMax) / 2);

  // Slim 0.5m corner timber posts
  vol.fillBox(xMin, 0, zMin, xMin, 5, zMin, b.trimVoxel);
  vol.fillBox(xMax, 0, zMin, xMax, 5, zMin, b.trimVoxel);
  vol.fillBox(xMin, 0, zMax, xMin, 5, zMax, b.trimVoxel);
  vol.fillBox(xMax, 0, zMax, xMax, 5, zMax, b.trimVoxel);

  const ridgeAlongX = wHalf >= dHalf;
  if (ridgeAlongX) {
    // Top timber crossbeam along X
    vol.fillBox(xMin, 5, midZ, xMax, 5, midZ, b.trimVoxel);
    // Sloped striped fabric canopy awning with 0.5m overhanging scalloped valance!
    for (let x = xMin - 1; x <= xMax + 1; x++) {
      const even = Math.floor((x - xMin + 2) / 2) % 2 === 0;
      const mat = even ? stripeA : stripeB;
      const tint = even ? tintA : tintB;
      for (let z = zMin - 1; z <= zMax + 1; z++) {
        const distCenter = Math.abs(z - midZ);
        const ay = distCenter <= 1 ? 7 : 6;
        vol.set(x, ay, z, mat, tint);
        if ((z === zMin - 1 || z === zMax + 1) && (x - xMin) % 2 === 0) {
          vol.set(x, 5, z, mat, tint);
        }
      }
    }
  } else {
    // Top timber crossbeam along Z (for East/West-facing stalls)
    vol.fillBox(midX, 5, zMin, midX, 5, zMax, b.trimVoxel);
    for (let z = zMin - 1; z <= zMax + 1; z++) {
      const even = Math.floor((z - zMin + 2) / 2) % 2 === 0;
      const mat = even ? stripeA : stripeB;
      const tint = even ? tintA : tintB;
      for (let x = xMin - 1; x <= xMax + 1; x++) {
        const distCenter = Math.abs(x - midX);
        const ay = distCenter <= 1 ? 7 : 6;
        vol.set(x, ay, z, mat, tint);
        if ((x === xMin - 1 || x === xMax + 1) && (z - zMin) % 2 === 0) {
          vol.set(x, 5, z, mat, tint);
        }
      }
    }
  }

  // Hanging lantern under canopy beam
  vol.set(midX, 4, midZ, VoxelId.LANTERN);

  return vol;
}

/**
 * Populates a 0.5m building interior & porch with handcrafted 0.25m (4x) micro-voxel furniture
 * aligned cleanly against the back/side walls so doorways and staircases stay 100% clear!
 */
function populateBuildingFurniture(
  acc: VoxelMeshAccumulator,
  b: BuildingBlueprint,
  kingdom: KingdomDescriptor,
  hasLoft: boolean,
  loftFloorY: number,
  seed: number
): void {
  const basis = getFacingBasis(b.facing);
  const cx = b.x + 0.5;
  const cz = b.z + 0.5;
  const floorY = b.baseY + 1.5; // Flush on top of the 0.5m raised building floor!
  const kIdx = kingdom.paletteIdx;

  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const ns = b.facing === 0 || b.facing === 1;
  // Interior half-spans in meters (walls are only 0.5m thick so interiors are roomy!)
  const halfRight = (ns ? halfW : halfD) - 0.1;
  const halfBack = (ns ? halfD : halfW) - 0.1;

  // Convert local building offsets (rightMeters, backMeters) to world (wx, wz)
  const toWorld = (rightM: number, backM: number): [number, number] => [
    cx + basis.rightX * rightM - basis.outX * backM,
    cz + basis.rightZ * rightM - basis.outZ * backM,
  ];

  const place = (
    id: FurniturePrefabId,
    rightM: number,
    backM: number,
    rot: 0 | 1 | 2 | 3,
    yOverride = floorY
  ) => {
    const [wx, wz] = toWorld(rightM, backM);
    appendFurniturePrefab(acc, id, wx, yOverride, wz, rot, kIdx, seed);
  };

  // Market & Fish Stalls sit directly on the plaza cobble (b.baseY + 1.0)
  if (b.role === 'market_stall' || b.role === 'fish_stall') {
    const stallY = b.baseY + 1.0;
    if (b.role === 'fish_stall') {
      place('fish_counter', -0.45, 0.1, basis.frontRot, stallY);
      place('barrel_cluster', 1.25, 0.2, basis.frontRot, stallY);
    } else {
      place('bread_rack', -0.75, 0.15, basis.frontRot, stallY);
      place('dining_table', 0.85, 0.15, basis.frontRot, stallY);
      place('barrel_cluster', -1.85, 0.3, basis.frontRot, stallY);
    }
    return;
  }

  if (b.role === 'church') {
    // Central woven red/kingdom nave aisle carpet, wooden pews, and glowing stone altar!
    place('church_altar', 0, halfBack - 1.1, basis.frontRot);
    for (let row = -halfBack + 2.6; row <= halfBack - 2.6; row += 1.65) {
      place('bench', -2.1, row, basis.frontRot);
      place('bench', 2.1, row, basis.frontRot);
      place('woven_rug', 0, row, basis.frontRot);
    }
    return;
  }

  const allowFrontPlanters =
    !b.hasPortico &&
    b.shape !== 'courtyard_u' &&
    b.shape !== 'l_wing' &&
    b.shape !== 't_manor';
  const courtBackShift = b.shape === 'courtyard_u' ? 1.4 : 0;

  if (b.role === 'inn') {
    // Grand cozy tavern downstairs
    place('hearth_fireplace', -1.4, halfBack - 0.55, basis.frontRot);
    place('bookshelf', 1.4, halfBack - 0.4, basis.frontRot);
    place('woven_rug', 0, 0.2 + courtBackShift, basis.frontRot);
    place('tavern_table', -1.65, -0.3 + courtBackShift, basis.frontRot);
    place('bench', -1.65, -1.25 + courtBackShift, basis.frontRot);
    place('bench', -1.65, 0.65 + courtBackShift, basis.backRot);
    place('barrel_cluster', -halfRight + 0.75, halfBack - 0.85, basis.frontRot);
    if (allowFrontPlanters) {
      place('flower_planter', -3.1, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
      place('flower_planter', 3.1, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
    }

    // Upstairs inn loft bedrooms reachable via the walkable 0.5m staircase!
    if (hasLoft) {
      place('bed', -halfRight + 1.15, halfBack - 1.25, basis.frontRot, loftFloorY);
      place('bed', 0.4, halfBack - 1.25, basis.frontRot, loftFloorY);
      place('woven_rug', -0.6, halfBack - 2.2, basis.frontRot, loftFloorY);
    }
    return;
  }

  if (b.role === 'village_hall') {
    place('hearth_fireplace', 0, halfBack - 0.55, basis.frontRot);
    place('woven_rug', 0, 0.1 + courtBackShift, basis.frontRot);
    place('tavern_table', -0.4, 0.2 + courtBackShift, basis.frontRot);
    place('chair', -0.4, 1.2 + courtBackShift, basis.frontRot);
    place('bench', -0.4, -0.85 + courtBackShift, basis.backRot);
    place('bookshelf', -halfRight + 0.55, 0.4 + courtBackShift, basis.rightRot);
    if (hasLoft) {
      place('bookshelf', -1.2, halfBack - 0.45, basis.frontRot, loftFloorY);
      place('dining_table', 0.2, halfBack - 1.4, basis.frontRot, loftFloorY);
    }
    return;
  }

  if (b.role === 'bakery') {
    place('bakery_oven', 0, halfBack - 0.8, basis.frontRot);
    place('bread_rack', -halfRight + 0.85, 0.4 + courtBackShift, basis.rightRot);
    place('dining_table', halfRight - 1.05, 0.2 + courtBackShift, basis.frontRot);
    place('barrel_cluster', -halfRight + 0.8, halfBack - 1.5, basis.frontRot);
    if (allowFrontPlanters && halfRight >= 2.7) {
      place('flower_planter', -2.6, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
    }
    return;
  }

  if (b.role === 'armory') {
    place('blacksmith_forge', 0, halfBack - 0.85, basis.frontRot);
    place('anvil_station', -0.8, -0.2 + courtBackShift, basis.frontRot);
    place('barrel_cluster', halfRight - 0.8, halfBack - 0.8, basis.frontRot);
    place('carpenter_bench', halfRight - 0.9, -0.8 + courtBackShift, basis.leftRot);
    return;
  }

  if (b.role === 'carpenter') {
    place('carpenter_bench', 0, halfBack - 1.1, basis.frontRot);
    place('barrel_cluster', -halfRight + 0.8, halfBack - 0.8, basis.frontRot);
    place('chair', halfRight - 0.9, -0.3 + courtBackShift, basis.leftRot);
    if (allowFrontPlanters && halfRight >= 3.2) {
      place('barrel_cluster', halfRight - 0.65, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
    }
    return;
  }

  if (b.role === 'barn') {
    place('barrel_cluster', -halfRight + 0.9, halfBack - 0.9, basis.frontRot);
    place('barrel_cluster', halfRight - 0.9, halfBack - 0.9, basis.frontRot);
    place('carpenter_bench', 0, halfBack - 1.0, basis.frontRot);
    return;
  }

  // Standard cozy Cottage / Townhouse (NPC Home!)
  place('woven_rug', 0, 0.1 + courtBackShift, basis.frontRot);
  place('hearth_fireplace', 0, halfBack - 0.55, basis.frontRot);
  place('bed', -halfRight + 1.0, halfBack - 1.2, basis.frontRot);
  place('dining_table', halfRight - 1.1, 0.0 + courtBackShift, basis.frontRot);
  place('chair', halfRight - 1.1, -0.85 + courtBackShift, basis.backRot);
  if (halfRight >= 2.2) {
    place('bookshelf', -halfRight + 0.55, -0.4 + courtBackShift, basis.rightRot);
    if (allowFrontPlanters) {
      place('flower_planter', -2.35, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
    }
  }
}

/**
 * Helper to append a 0.5m VoxelVolume to both the mesh accumulator and collider list cleanly.
 */
function commitHalfVolume(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  vol: VoxelVolume,
  kingdomPaletteIdx: number,
  seed: number,
  floorY: number
): void {
  acc.appendVolume(vol, {
    kingdomPaletteIdx,
    seed,
    cullBottomAtZero: true,
  });
  colliders.push({
    minX: vol.originX,
    maxX: vol.originX + vol.sizeX * vol.voxelSize,
    minY: vol.originY,
    maxY: vol.originY + vol.sizeY * vol.voxelSize,
    minZ: vol.originZ,
    maxZ: vol.originZ + vol.sizeZ * vol.voxelSize,
    floorY,
    volume: vol,
  });
}

/**
 * Builds a crisp 0.5m (2x) Castle Corner Spire Turret (used by Castles & Fortified Cities).
 */
function buildCornerSpireTower(
  centerX: number,
  baseY: number,
  centerZ: number,
  towerH: number, // in half-voxels (e.g. 24 = 12m)
  kingdom: KingdomDescriptor,
  archStyle: ArchitecturalStyle = 'medieval'
): VoxelVolume {
  const halfSpan = 5; // 11x11 half-voxels = 5.5m wide square/chamfered tower
  const sizeX = halfSpan * 2 + 1;
  const sizeZ = halfSpan * 2 + 1;
  const spireH = 12;
  const sizeY = towerH + spireH + 4;
  const vol = new VoxelVolume(
    sizeX,
    sizeY,
    sizeZ,
    HV,
    centerX - (halfSpan + 0.5) * HV,
    baseY + 1.0,
    centerZ - (halfSpan + 0.5) * HV
  );
  const cx = halfSpan;
  const cz = halfSpan;
  const masonry =
    archStyle === 'arabic'
      ? VoxelId.SANDSTONE_BRICK
      : archStyle === 'asian_hindu'
        ? VoxelId.RED_SANDSTONE
        : archStyle === 'sami'
          ? VoxelId.WOOD_PINE
          : kingdom.theme.masonry;
  const trim =
    archStyle === 'arabic'
      ? VoxelId.TEAL_GLAZE_TILE
      : archStyle === 'asian_hindu'
        ? VoxelId.BANNER_GOLD
        : archStyle === 'sami'
          ? VoxelId.SAMI_BLUE
          : kingdom.theme.trimWood;
  const roof =
    archStyle === 'arabic'
      ? VoxelId.TEAL_GLAZE_TILE
      : archStyle === 'asian_hindu'
        ? VoxelId.ROOF_TERRACOTTA
        : archStyle === 'sami'
          ? VoxelId.TURF_ROOF
          : kingdom.theme.primaryRoof;
  const kTint = kingdom.paletteIdx + 1;

  // 1. Flared stone base plinth (y=0..3) & main shaft (y=4..towerH-3)
  for (let y = 0; y < towerH - 2; y++) {
    const r = y <= 2 ? 4 : 3;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const adx = Math.abs(dx);
        const adz = Math.abs(dz);
        if (y > 2 && adx === r && adz === r) continue; // Chamfered octagonal silhouette!
        const isEdge = adx === r || adz === r || (y > 2 && adx + adz === r * 2 - 1);
        if (!isEdge && y > 0) continue;
        // Glowing vertical arrow-slit windows midway up the tower
        const isSlit =
          (y === Math.floor(towerH * 0.45) || y === Math.floor(towerH * 0.45) + 1 || y === Math.floor(towerH * 0.7)) &&
          ((dx === 0 && adz === r) || (dz === 0 && adx === r));
        const isBand = archStyle !== 'medieval' && y === towerH - 5;
        vol.set(cx + dx, y, cz + dz, isSlit ? VoxelId.WINDOW_LIT : isBand ? trim : masonry);
      }
    }
  }

  // 2. Overhanging machicolation gallery & crenellated parapet (y = towerH-2 .. towerH+1)
  for (let y = towerH - 2; y <= towerH; y++) {
    const r = 4;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const adx = Math.abs(dx);
        const adz = Math.abs(dz);
        if (adx === r && adz === r) continue;
        const isRim = adx === r || adz === r || adx + adz >= r * 2 - 1;
        if (y === towerH - 2) {
          // Corbel brackets every other half-voxel
          if (isRim && (dx + dz) % 2 === 0) vol.set(cx + dx, y, cz + dz, trim);
          else if (adx <= 3 && adz <= 3) vol.set(cx + dx, y, cz + dz, masonry);
        } else if (y === towerH - 1) {
          vol.set(cx + dx, y, cz + dz, masonry);
        } else {
          // Crenellated merlons around the gallery rim
          if (isRim && (Math.abs(dx) + Math.abs(dz)) % 2 === 0) {
            vol.set(cx + dx, y, cz + dz, masonry);
          }
        }
      }
    }
  }

  // 3. Cultural Crown: Turquoise Ribbed Dome (Arabic), Stepped Shikhara Cap (Hindu), Conical Lavvu/Spire (Sámi/Medieval)
  if (archStyle === 'arabic') {
    for (let s = 0; s < 7; s++) {
      const t = s / 6;
      const rad = Math.max(0, Math.round(3.6 * Math.cos(t * Math.PI * 0.46)));
      const y = towerH + 1 + s;
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (Math.hypot(dx, dz) <= rad + 0.35) {
            vol.set(cx + dx, y, cz + dz, s === 0 ? VoxelId.BANNER_GOLD : roof);
          }
        }
      }
    }
    vol.set(cx, towerH + 8, cz, VoxelId.BANNER_GOLD);
    vol.set(cx, towerH + 9, cz, VoxelId.BANNER_GOLD);
    return vol;
  }

  for (let s = 0; s < spireH; s++) {
    const rad = Math.max(0, 4 - Math.floor((s * 4.2) / spireH));
    const y = towerH + 1 + s;
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        if (rad >= 2 && Math.abs(dx) === rad && Math.abs(dz) === rad) continue;
        vol.set(cx + dx, y, cz + dz, s === 0 ? trim : roof);
      }
    }
  }
  const topY = towerH + 1 + spireH;
  vol.set(cx, topY, cz, VoxelId.BANNER_GOLD);
  vol.set(cx, topY + 1, cz, VoxelId.BANNER_PRIMARY, kTint);
  vol.set(cx + 1, topY + 1, cz, VoxelId.BANNER_SECONDARY, kTint);
  return vol;
}

/**
 * Builds a complete 0.5m (2x) Fortress Castle:
 *  - 4 crenellated outer curtain wall strips with walkway & machicolations
 *  - Grand South arched Gatehouse with raised iron portcullis teeth & heraldic banners
 *  - 4 tall corner spire turrets
 *  - 2-story Great Keep with walkable 0.5m interior staircase, upper gallery, stained glass,
 *    and rich 0.25m furnishings (royal throne, banquet tables, hearth, bookshelves, braziers, well)!
 */
function buildCastleMonument(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const baseY = lm.baseY;
  const wallR = 16; // in meters from center
  const archStyle = lm.archStyle ?? 'medieval';
  const masonry =
    archStyle === 'arabic'
      ? VoxelId.SANDSTONE_BRICK
      : archStyle === 'asian_hindu'
        ? VoxelId.RED_SANDSTONE
        : kingdom.theme.masonry;
  const roof =
    archStyle === 'arabic'
      ? VoxelId.TEAL_GLAZE_TILE
      : archStyle === 'asian_hindu'
        ? VoxelId.ROOF_TERRACOTTA
        : kingdom.theme.primaryRoof;
  const trim =
    archStyle === 'arabic'
      ? VoxelId.TEAL_GLAZE_TILE
      : archStyle === 'sami'
        ? VoxelId.SAMI_BLUE
        : kingdom.theme.trimWood;
  const kIdx = kingdom.paletteIdx;
  const kTint = kIdx + 1;

  // 1. Four Corner Spire Turrets
  const corners: Array<[number, number]> = [
    [cx - wallR, cz - wallR],
    [cx + wallR, cz - wallR],
    [cx - wallR, cz + wallR],
    [cx + wallR, cz + wallR],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [tx, tz] = corners[i];
    const turret = buildCornerSpireTower(tx, baseY, tz, 24, kingdom, archStyle);
    commitHalfVolume(acc, colliders, turret, kIdx, seed + 11 + i * 19, baseY + 1.0);
  }

  // 2. Outer Curtain Wall Strips (North, South with Gatehouse, West, East)
  const buildWallStrip = (alongX: boolean, sign: -1 | 1, hasGatehouse: boolean, salt: number) => {
    const spanMeters = wallR * 2 - 4; // connects cleanly between corner turrets
    const spanHV = spanMeters * 2;
    const thickHV = 6; // 3.0m total depth (outer face, walkway, inner buttresses/gatehouse)
    const wallH = 14; // 7.0m tall curtain wall + merlons
    const maxY = hasGatehouse ? 24 : wallH + 4;

    const sizeX = alongX ? spanHV : thickHV;
    const sizeZ = alongX ? thickHV : spanHV;
    const originX = alongX ? cx - spanMeters * 0.5 : cx + sign * wallR - thickHV * 0.5 * HV;
    const originZ = alongX ? cz + sign * wallR - thickHV * 0.5 * HV : cz - spanMeters * 0.5;

    const vol = new VoxelVolume(sizeX, maxY, sizeZ, HV, originX, baseY + 1.0, originZ);
    const midL = Math.floor(spanHV / 2);

    for (let l = 0; l < spanHV; l++) {
      const distMid = Math.abs(l - midL);
      const isGateSpan = hasGatehouse && distMid <= 5;
      const isGateTower = hasGatehouse && distMid >= 6 && distMid <= 10;

      for (let t = 0; t < thickHV; t++) {
        const isOuterFace = sign > 0 ? t === thickHV - 1 : t === 0;
        const isInnerFace = sign > 0 ? t === 0 : t === thickHV - 1;
        const isWallCore = t >= 1 && t <= thickHV - 2;

        const setV = (yy: number, id: VoxelId, tint = 0) => {
          if (alongX) vol.set(l, yy, t, id, tint);
          else vol.set(t, yy, l, id, tint);
        };

        if (isGateSpan) {
          // Arched grand gatehouse opening (5.0m wide × 4.5m high arch!)
          const archHeight = distMid <= 2 ? 9 : distMid <= 4 ? 8 : 7;
          // Raised iron portcullis spikes hanging just beneath the arch
          if (t === Math.floor(thickHV / 2) && distMid <= 4 && distMid % 2 === 0) {
            setV(archHeight - 1, VoxelId.ANVIL_IRON);
          }
          // Upper gatehouse bridge & machicolated battlements above arch
          for (let y = archHeight; y <= 18; y++) {
            if (y === 18 && (isOuterFace || isInnerFace) && l % 2 !== 0) continue;
            if (isOuterFace && y === 13 && distMid === 0) {
              setV(y, VoxelId.BANNER_GOLD);
            } else if (isOuterFace && y >= 11 && y <= 15 && distMid <= 1) {
              setV(y, y % 2 === 0 ? VoxelId.BANNER_SECONDARY : VoxelId.BANNER_PRIMARY, kTint);
            } else {
              setV(y, y === 16 && (isOuterFace || isInnerFace) ? trim : masonry);
            }
          }
          // Hanging warm archway lantern
          if (distMid === 0 && (t === 1 || t === thickHV - 2)) {
            setV(archHeight - 1, VoxelId.LANTERN);
          }
          continue;
        }

        if (isGateTower) {
          // Flanking twin gatehouse barbican piers rising above the curtain wall
          for (let y = 0; y <= 21; y++) {
            if (y === 21 && (isOuterFace || isInnerFace) && l % 2 !== 0) continue;
            const isSlit = y >= 11 && y <= 13 && distMid === 8 && isOuterFace;
            if (y >= 19 && !isOuterFace && !isInnerFace && t > 1 && t < thickHV - 2) continue;
            setV(y, isSlit ? VoxelId.WINDOW_LIT : y === 19 ? roof : masonry);
          }
          continue;
        }

        // Standard curtain wall + stone battlement walkway + protruding outer buttresses every 8 half-voxels
        const isButtress = l % 8 === 0;
        if (isWallCore) {
          for (let y = 0; y <= wallH - 3; y++) {
            setV(y, masonry);
          }
          // Stone parapet walk floor
          setV(wallH - 2, VoxelId.COBBLE);
        }
        if (isOuterFace) {
          for (let y = 0; y <= wallH; y++) {
            if (y <= 1 || isButtress || y >= wallH - 3) {
              if (y === wallH && l % 2 !== 0) continue; // Crisp crenellations!
              setV(y, y === wallH - 3 && isButtress ? trim : masonry);
            }
          }
        }
        if (isInnerFace && isButtress) {
          for (let y = 0; y <= wallH - 3; y++) setV(y, masonry);
        }
      }
    }
    commitHalfVolume(acc, colliders, vol, kIdx, seed + salt, baseY + 1.0);
  };

  buildWallStrip(true, -1, false, 101);  // North Curtain Wall
  buildWallStrip(true, 1, true, 102);    // South Curtain Wall + Grand Gatehouse
  buildWallStrip(false, -1, false, 103); // West Curtain Wall
  buildWallStrip(false, 1, false, 104);  // East Curtain Wall

  // 3. Central 2-Story Great Keep (15m × 15m -> 30×30 half-voxels, 15m tall!)
  const keepSpan = 30;
  const keepH = 26;
  const kv = new VoxelVolume(
    keepSpan,
    keepH + 6,
    keepSpan,
    HV,
    cx - keepSpan * 0.5 * HV,
    baseY + 1.0,
    cz - keepSpan * 0.5 * HV
  );
  const kMin = 2;
  const kMax = keepSpan - 3;
  const kMid = Math.floor(keepSpan / 2);

  // Raised stone floor & front stairs into Great Keep
  kv.fillBox(kMin, 0, kMin, kMax, 0, kMax, VoxelId.COBBLE);
  kv.fillBox(kMid - 3, 0, kMax + 1, kMid + 3, 0, kMax + 2, masonry);
  // Royal carpet runner down the Great Hall
  kv.fillBox(kMid - 2, 0, kMin + 4, kMid + 2, 0, kMax - 1, VoxelId.CARPET_RED);

  // Outer Keep Walls (2-story with buttresses, stained-glass lancets & arched South portal)
  for (let y = 1; y <= keepH; y++) {
    for (let x = kMin; x <= kMax; x++) {
      for (let z = kMin; z <= kMax; z++) {
        const isX = x === kMin || x === kMax;
        const isZ = z === kMin || z === kMax;
        if (!isX && !isZ) continue;

        // Grand arched South doorway (z === kMax)
        const distMidX = Math.abs(x - kMid);
        const distMidZ = Math.abs(z - kMid);
        if (z === kMax && distMidX <= 3) {
          const doorTop = distMidX <= 1 ? 8 : distMidX === 2 ? 7 : 6;
          if (y <= doorTop) continue;
        }

        // Tall arched stained-glass lancet windows on lower & upper stories
        const isLowerWindow =
          y >= 4 &&
          y <= 8 &&
          ((isZ && z === kMin && (distMidX === 0 || distMidX === 6)) ||
            (isX && (distMidZ === 0 || distMidZ === 6)));
        const isUpperWindow =
          y >= 15 &&
          y <= 19 &&
          ((isZ && (distMidX === 0 || distMidX === 6)) ||
            (isX && (distMidZ === 0 || distMidZ === 6)));

        if (isLowerWindow || isUpperWindow) {
          kv.set(x, y, z, VoxelId.STAINED_GLASS);
          continue;
        }

        const isCorner = isX && isZ;
        const isBand = y === 12 || y === keepH - 2;
        kv.set(x, y, z, isCorner || isBand ? trim : masonry);
      }
    }
  }

  // Corner Keep Turret Buttresses protruding 1 half-voxel outside corners + royal banners
  for (const bx of [kMin - 1, kMax + 1]) {
    for (const bz of [kMin - 1, kMax + 1]) {
      for (let y = 0; y <= keepH + 4; y++) {
        kv.set(bx, y, bz, y >= keepH + 2 ? roof : masonry);
      }
      kv.set(bx, keepH + 5, bz, VoxelId.BANNER_GOLD);
    }
  }

  // South Portal Heraldic Tapestry & Porch Lanterns
  for (let y = 10; y <= 14; y++) {
    kv.set(kMid, y, kMax + 1, y % 2 === 0 ? VoxelId.BANNER_PRIMARY : VoxelId.BANNER_SECONDARY, kTint);
  }
  kv.set(kMid - 4, 6, kMax + 1, VoxelId.LANTERN);
  kv.set(kMid + 4, 6, kMax + 1, VoxelId.LANTERN);

  // Second-Floor Timber Gallery Ring (y = 12) leaving grand double-height center atrium open!
  for (let x = kMin + 1; x <= kMax - 1; x++) {
    for (let z = kMin + 1; z <= kMax - 1; z++) {
      const onGallery =
        x <= kMin + 5 || x >= kMax - 5 || z <= kMin + 5 || z >= kMax - 5;
      if (onGallery) {
        kv.set(x, 12, z, VoxelId.PLANK);
        const onBalustrade =
          x === kMin + 5 || x === kMax - 5 || z === kMin + 5 || z === kMax - 5;
        if (onBalustrade && (x + z) % 2 === 0) {
          kv.set(x, 13, z, trim);
        }
      }
    }
  }

  // Walkable 0.5m Interior Stone Staircase ascending along the West interior wall (y = 1..12)!
  for (let step = 0; step < 12; step++) {
    const sy = 1 + step;
    const sz = kMax - 3 - step;
    kv.fillBox(kMin + 1, sy, sz, kMin + 4, sy, sz, masonry);
    // Clear headroom above stair steps in the 2nd floor gallery
    kv.fillBox(kMin + 1, 12, sz, kMin + 4, 13, sz, VoxelId.AIR);
  }

  // Pitched Slate/Kingdom Roof Cap & Battlemented Parapet around Keep Roof (y = keepH .. keepH+3)
  kv.fillBox(kMin, keepH, kMin, kMax, keepH, kMax, roof);
  for (let x = kMin; x <= kMax; x++) {
    if (x % 2 === 0) {
      kv.set(x, keepH + 1, kMin, masonry);
      kv.set(x, keepH + 1, kMax, masonry);
    }
  }
  for (let z = kMin; z <= kMax; z++) {
    if (z % 2 === 0) {
      kv.set(kMin, keepH + 1, z, masonry);
      kv.set(kMax, keepH + 1, z, masonry);
    }
  }
  // Hanging Grand Chandelier in Great Hall Atrium
  kv.fillBox(kMid, 16, kMid, kMid, keepH - 1, kMid, VoxelId.ANVIL_IRON);
  kv.fillBox(kMid - 2, 16, kMid, kMid + 2, 16, kMid, trim);
  kv.fillBox(kMid, 16, kMid - 2, kMid, 16, kMid + 2, trim);
  kv.set(kMid - 2, 17, kMid, VoxelId.LANTERN);
  kv.set(kMid + 2, 17, kMid, VoxelId.LANTERN);
  kv.set(kMid, 17, kMid - 2, VoxelId.LANTERN);
  kv.set(kMid, 17, kMid + 2, VoxelId.LANTERN);

  commitHalfVolume(acc, colliders, kv, kIdx, seed + 201, baseY + 1.5);

  // 4. Rich 0.25m Micro-Voxel Castle Interior & Courtyard Furnishings!
  const hallFloorY = baseY + 1.5;
  const upperFloorY = baseY + 1.0 + 13 * HV;
  const yardFloorY = baseY + 1.0;

  // Royal Throne on North Dais facing South (+Z)
  appendFurniturePrefab(acc, 'royal_throne', cx, hallFloorY, cz - 4.4, 0, kIdx, seed + 301);
  appendFurniturePrefab(acc, 'stone_brazier', cx - 2.3, hallFloorY, cz - 4.2, 0, kIdx, seed + 302);
  appendFurniturePrefab(acc, 'stone_brazier', cx + 2.3, hallFloorY, cz - 4.2, 0, kIdx, seed + 303);
  // Banquet Tables & Benches on East Flank of Great Hall
  appendFurniturePrefab(acc, 'tavern_table', cx + 4.1, hallFloorY, cz - 1.2, 1, kIdx, seed + 304);
  appendFurniturePrefab(acc, 'tavern_table', cx + 4.1, hallFloorY, cz + 1.8, 1, kIdx, seed + 305);
  appendFurniturePrefab(acc, 'bench', cx + 2.9, hallFloorY, cz - 1.2, 3, kIdx, seed + 306);
  appendFurniturePrefab(acc, 'bench', cx + 2.9, hallFloorY, cz + 1.8, 3, kIdx, seed + 307);
  // Royal Archive Bookshelves along North-East & North-West Alcoves
  appendFurniturePrefab(acc, 'bookshelf', cx + 4.6, hallFloorY, cz - 5.4, 0, kIdx, seed + 308);
  appendFurniturePrefab(acc, 'bookshelf', cx - 4.6, hallFloorY, cz - 5.4, 0, kIdx, seed + 309);
  // Upper Gallery Royal Study & War Table
  appendFurniturePrefab(acc, 'telescope_desk', cx, upperFloorY, cz - 5.1, 0, kIdx, seed + 310);
  appendFurniturePrefab(acc, 'bookshelf', cx + 5.1, upperFloorY, cz, 1, kIdx, seed + 311);
  // Bailey Courtyard Braziers, Stone Well, Garrison Forge Anvil & Supply Barrels!
  appendFurniturePrefab(acc, 'stone_brazier', cx - 4.5, yardFloorY, cz + 11.0, 0, kIdx, seed + 312);
  appendFurniturePrefab(acc, 'stone_brazier', cx + 4.5, yardFloorY, cz + 11.0, 0, kIdx, seed + 313);
  appendFurniturePrefab(acc, 'stone_well', cx - 10.5, yardFloorY, cz + 6.5, 0, kIdx, seed + 314);
  appendFurniturePrefab(acc, 'anvil_station', cx + 10.5, yardFloorY, cz + 7.5, 1, kIdx, seed + 315);
  appendFurniturePrefab(acc, 'barrel_cluster', cx + 11.5, yardFloorY, cz + 4.5, 0, kIdx, seed + 316);
  appendFurniturePrefab(acc, 'barrel_cluster', cx - 11.5, yardFloorY, cz - 6.5, 2, kIdx, seed + 317);
}

/**
 * Builds crisp 0.5m (2x) Fortified City Curtain Walls, 4 Arched Gatehouses, 4 Corner Spire Towers,
 * Grand Tiered Central Fountain, and Slim Wrought City Streetlamps!
 */
function buildCityWallsAndFountain(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const baseY = lm.baseY;
  const wallHalf = lm.cityWallHalf ?? 38;
  const archStyle = lm.archStyle ?? 'medieval';
  const masonry =
    archStyle === 'arabic'
      ? VoxelId.SANDSTONE_BRICK
      : archStyle === 'asian_hindu'
        ? VoxelId.RED_SANDSTONE
        : archStyle === 'sami'
          ? VoxelId.WOOD_PINE
          : kingdom.theme.masonry;
  const trim =
    archStyle === 'arabic'
      ? VoxelId.TEAL_GLAZE_TILE
      : archStyle === 'asian_hindu'
        ? VoxelId.BANNER_GOLD
        : archStyle === 'sami'
          ? VoxelId.SAMI_BLUE
          : kingdom.theme.trimWood;
  const kIdx = kingdom.paletteIdx;
  const kTint = kIdx + 1;

  // 1. 4 Corner Spire Towers
  const corners: Array<[number, number]> = [
    [cx - wallHalf, cz - wallHalf],
    [cx + wallHalf, cz - wallHalf],
    [cx - wallHalf, cz + wallHalf],
    [cx + wallHalf, cz + wallHalf],
  ];
  for (let i = 0; i < corners.length; i++) {
    const tower = buildCornerSpireTower(corners[i][0], baseY, corners[i][1], 20, kingdom, archStyle);
    commitHalfVolume(acc, colliders, tower, kIdx, seed + 401 + i * 13, baseY + 1.0);
  }

  // 2. 4 Crenellated Curtain Wall Strips (each with a wide arched boulevard gatehouse!)
  const buildCityWallSide = (alongX: boolean, sign: -1 | 1, salt: number) => {
    const spanMeters = wallHalf * 2 - 4;
    const spanHV = spanMeters * 2;
    const thickHV = 4; // 2.0m crisp city wall
    const wallH = 12; // 6.0m tall wall
    const maxY = 18;

    const sizeX = alongX ? spanHV : thickHV;
    const sizeZ = alongX ? thickHV : spanHV;
    const originX = alongX ? cx - spanMeters * 0.5 : cx + sign * wallHalf - thickHV * 0.5 * HV;
    const originZ = alongX ? cz + sign * wallHalf - thickHV * 0.5 * HV : cz - spanMeters * 0.5;

    const vol = new VoxelVolume(sizeX, maxY, sizeZ, HV, originX, baseY + 1.0, originZ);
    const midL = Math.floor(spanHV / 2);

    for (let l = 0; l < spanHV; l++) {
      const distMid = Math.abs(l - midL);
      const isGateOpening = distMid <= 6; // 6.5m wide grand boulevard archway!
      const isGatePier = distMid >= 7 && distMid <= 9;

      for (let t = 0; t < thickHV; t++) {
        const isOuter = sign > 0 ? t === thickHV - 1 : t === 0;
        const isInner = sign > 0 ? t === 0 : t === thickHV - 1;
        const setV = (yy: number, id: VoxelId, tint = 0) => {
          if (alongX) vol.set(l, yy, t, id, tint);
          else vol.set(t, yy, l, id, tint);
        };

        if (isGateOpening) {
          const archY = distMid <= 3 ? 9 : distMid <= 5 ? 8 : 7;
          for (let y = archY; y <= 15; y++) {
            if (y === 15 && (isOuter || isInner) && l % 2 !== 0) continue;
            if (isOuter && distMid <= 1 && y >= 10 && y <= 13) {
              setV(y, y % 2 === 0 ? VoxelId.BANNER_PRIMARY : VoxelId.BANNER_SECONDARY, kTint);
            } else {
              setV(y, y === 13 && (isOuter || isInner) ? trim : masonry);
            }
          }
          if (distMid === 0 && (t === 1 || t === thickHV - 2)) {
            setV(archY - 1, VoxelId.LANTERN);
          }
          continue;
        }

        if (isGatePier) {
          for (let y = 0; y <= 17; y++) {
            if (y === 17 && (isOuter || isInner) && l % 2 !== 0) continue;
            setV(y, y === 15 ? trim : masonry);
          }
          continue;
        }

        // Crisp crenellated curtain wall
        const isButtress = l % 10 === 0;
        for (let y = 0; y <= wallH; y++) {
          if (y === wallH && (!isOuter || l % 2 !== 0)) continue;
          if (y === wallH - 1 && !isOuter && !isInner) {
            setV(y, VoxelId.COBBLE);
            continue;
          }
          if ((isOuter || isInner) && y < wallH - 1 && !isButtress && (t === 0 || t === thickHV - 1)) {
            setV(y, masonry);
          } else if (t >= 1 && t <= thickHV - 2 && y <= wallH - 2) {
            setV(y, masonry);
          } else if (isButtress || y >= wallH - 2) {
            setV(y, y === wallH - 2 && isButtress ? trim : masonry);
          }
        }
      }
    }
    commitHalfVolume(acc, colliders, vol, kIdx, seed + salt, baseY + 1.0);
  };

  buildCityWallSide(true, -1, 421);
  buildCityWallSide(true, 1, 422);
  buildCityWallSide(false, -1, 423);
  buildCityWallSide(false, 1, 424);

  // 3. Grand Tiered 0.5m Central City Fountain (16×14×16 half-voxels = 8m × 7m × 8m)
  const fv = new VoxelVolume(16, 14, 16, HV, cx - 8 * HV, baseY + 1.0, cz - 8 * HV);
  const basinCurb = archStyle === 'arabic' ? VoxelId.TEAL_GLAZE_TILE : archStyle === 'sami' ? VoxelId.COBBLE : masonry;
  const basinLip = archStyle === 'sami' ? VoxelId.SAMI_BLUE : masonry;
  for (let x = 1; x <= 14; x++) {
    for (let z = 1; z <= 14; z++) {
      const dx = x - 7.5;
      const dz = z - 7.5;
      const dist = Math.hypot(dx, dz);
      if (dist <= 6.8 && dist >= 5.3) {
        // Carved stone fountain curb + cultural lip
        fv.set(x, 0, z, masonry);
        fv.set(x, 1, z, basinCurb);
      } else if (dist < 5.3) {
        fv.set(x, 0, z, archStyle === 'arabic' ? VoxelId.TEAL_GLAZE_TILE : VoxelId.COBBLE);
        fv.set(x, 1, z, VoxelId.WATER);
      }
    }
  }
  // Central sculpted tiered spire with splashing crystal/water jets & kingdom lantern finial
  fv.fillBox(6, 0, 6, 9, 3, 9, basinLip);
  fv.fillBox(5, 4, 5, 10, 4, 10, basinCurb);
  fv.fillBox(6, 5, 6, 9, 5, 9, VoxelId.WATER);
  fv.fillBox(7, 5, 7, 8, 8, 8, masonry);
  fv.fillBox(7, 9, 7, 8, 9, 8, archStyle === 'arabic' ? VoxelId.TEAL_GLAZE_TILE : archStyle === 'sami' ? VoxelId.SAMI_BLUE : VoxelId.BANNER_PRIMARY, archStyle === 'medieval' ? kTint : 0);
  fv.fillBox(7, 10, 7, 8, 10, 8, VoxelId.LANTERN);
  fv.set(7, 11, 7, VoxelId.BANNER_GOLD);
  fv.set(8, 11, 8, VoxelId.BANNER_GOLD);
  commitHalfVolume(acc, colliders, fv, kIdx, seed + 440, baseY + 1.0);

  // 4. Slim 0.5m Wrought-Iron & Timber City Streetlamps (replaces bulky 1m posts!)
  for (let i = 0; i < lm.lanterns.length; i++) {
    const l = lm.lanterns[i];
    const lv = new VoxelVolume(3, 10, 3, HV, l.x + 0.5 - 1.5 * HV, baseY + 1.0, l.z + 0.5 - 1.5 * HV);
    lv.fillBox(0, 0, 0, 2, 0, 2, masonry);
    lv.fillBox(1, 1, 1, 1, 7, 1, VoxelId.ANVIL_IRON);
    lv.set(1, 8, 1, VoxelId.LANTERN);
    lv.set(2, 8, 1, VoxelId.ANVIL_IRON);
    lv.set(1, 9, 1, VoxelId.ANVIL_IRON);
    acc.appendVolume(lv, { kingdomPaletteIdx: kIdx, seed: seed + 460 + i, cullBottomAtZero: true });
  }
}

/**
 * Builds a crisp 0.5m (2x) Octagonal Tapered Farm Windmill Tower aligned with wm.hubPos!
 */
function buildWindmillHalfVoxel(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  wm: WindmillBlueprint,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = wm.x + 0.5;
  const cz = wm.z + 0.5;
  const baseY = wm.baseY;
  const masonry = kingdom.theme.masonry;
  const plaster = kingdom.theme.wallPlaster;
  const trim = kingdom.theme.trimWood;
  const roof = kingdom.theme.primaryRoof;
  const kIdx = kingdom.paletteIdx;

  // 16×30×16 half-voxels (8m × 15m × 8m)
  const vol = new VoxelVolume(16, 30, 16, HV, cx - 8 * HV, baseY + 1.0, cz - 8 * HV);
  const mid = 7.5;
  const topWallY = wm.height * 2; // 22 half-voxels = 11m

  for (let y = 0; y <= topWallY; y++) {
    // Taper smoothly from octagonal stone base (r=5.2) to slender upper mill cap (r=3.4)
    const r = y < 6 ? 5.2 : y < 14 ? 4.4 : 3.6;
    for (let x = 1; x <= 14; x++) {
      for (let z = 1; z <= 14; z++) {
        const dx = x - mid;
        const dz = z - mid;
        const dist = Math.hypot(dx, dz);
        if (dist > r) continue;
        const isShell = dist >= r - 1.15 || y === 0;
        if (!isShell) continue;

        // Arched miller doorway facing -Z (toward farm courtyard)
        if (dz < -2.2 && Math.abs(dx) <= 1.2 && y >= 1 && y <= 5) continue;

        let mat: VoxelId = plaster;
        if (y <= 5) mat = masonry;
        else if (y === 6 || y === 14 || y === topWallY) mat = trim;
        else if (
          (y === 10 || y === 11) &&
          ((Math.abs(dx) <= 0.8 && Math.abs(dz) > 2.4) || (Math.abs(dz) <= 0.8 && Math.abs(dx) > 2.4))
        ) {
          mat = VoxelId.WINDOW_LIT;
        } else if (Math.abs(Math.abs(dx) - Math.abs(dz)) < 0.7 && y % 2 === 0) {
          mat = trim;
        }
        vol.set(x, y, z, mat);
      }
    }
  }

  // Conical pitched mill cap roof (y = topWallY+1 .. topWallY+6)
  for (let s = 0; s < 6; s++) {
    const r = Math.max(0.8, 4.3 - s * 0.7);
    const y = topWallY + 1 + s;
    for (let x = 2; x <= 13; x++) {
      for (let z = 2; z <= 13; z++) {
        if (Math.hypot(x - mid, z - mid) <= r) {
          vol.set(x, y, z, s === 0 ? trim : roof);
        }
      }
    }
  }
  vol.set(7, topWallY + 7, 7, VoxelId.BANNER_GOLD);
  vol.set(8, topWallY + 7, 8, VoxelId.BANNER_GOLD);

  // Protruding wooden wind-shaft axle on +X face matching wm.hubPos (y = baseY + 9.5 -> vy = 16..17)
  vol.fillBox(11, 16, 7, 14, 17, 8, trim);
  vol.set(14, 16, 7, VoxelId.ANVIL_IRON);
  vol.set(14, 17, 8, VoxelId.ANVIL_IRON);

  // Warm porch lantern beside miller's door
  vol.set(5, 5, 2, VoxelId.LANTERN);

  commitHalfVolume(acc, colliders, vol, kIdx, seed + 501, baseY + 1.5);
  appendFurniturePrefab(acc, 'barrel_cluster', cx + 3.2, baseY + 1.0, cz - 2.6, 0, kIdx, seed + 505);
}

/**
 * Builds crisp 0.5m (2x) Ancient Overgrown Ruins with fluted broken columns, collapsed stone arches,
 * a crumbling mossy corner tower, and a radiant 0.25m crystal relic pedestal!
 */
function buildRuinsHalfVoxel(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const baseY = lm.baseY;
  const kIdx = kingdom.paletteIdx;

  // 44×24×44 half-voxels (22m × 12m × 22m)
  const size = 44;
  const vol = new VoxelVolume(size, 24, size, HV, cx - size * 0.5 * HV, baseY + 1.0, cz - size * 0.5 * HV);
  const mid = size / 2;

  // 1. Ring of Fluted Broken Columns & Partial Arch Lintels
  const pillarCoords: Array<[number, number]> = [
    [6, 6], [14, 6], [22, 6], [30, 6], [38, 6],
    [6, 38], [14, 38], [22, 38], [30, 38], [38, 38],
    [6, 14], [6, 22], [6, 30],
    [38, 14], [38, 22], [38, 30],
  ];

  const pillarHeights = new Map<string, number>();
  for (let i = 0; i < pillarCoords.length; i++) {
    const [px, pz] = pillarCoords[i];
    const hRoll = hash2D(px + lm.centerX, pz + lm.centerZ, seed + 611);
    const h = 5 + Math.floor(hRoll * 11); // 2.5m..8.0m broken heights
    pillarHeights.set(`${px},${pz}`, h);

    // Carved 3×3 plinth base
    vol.fillBox(px - 1, 0, pz - 1, px + 1, 1, pz + 1, VoxelId.MOSSY_BRICK);
    // Fluted 2×2 column shaft
    for (let y = 2; y <= h; y++) {
      const m = hash2D(px * 3 + y, pz * 5, seed + 613) > 0.45 ? VoxelId.MOSSY_BRICK : VoxelId.STONE_BRICK;
      vol.fillBox(px, y, pz, px + 1, y, pz + 1, m);
    }
    // Intact capital & creeping mossy vine on tall columns
    if (h >= 12) {
      vol.fillBox(px - 1, h, pz - 1, px + 1, h, pz + 1, VoxelId.STONE_BRICK);
      vol.set(px - 1, h + 1, pz, VoxelId.LEAVES_OAK);
      vol.set(px + 1, h + 1, pz + 1, VoxelId.LEAVES_OAK);
    }
  }

  // Dramatic stone arch spanning between two surviving North columns!
  vol.fillBox(14, 12, 6, 30, 13, 7, VoxelId.STONE_BRICK);
  vol.fillBox(16, 11, 6, 17, 11, 7, VoxelId.MOSSY_BRICK);
  vol.fillBox(27, 11, 6, 28, 11, 7, VoxelId.MOSSY_BRICK);
  vol.fillBox(18, 14, 6, 25, 14, 7, VoxelId.LEAVES_OAK);

  // 2. Crumbling North-West Watchtower Corner with Jagged Broken Battlements & Mossy Steps
  for (let x = 4; x <= 13; x++) {
    for (let z = 4; z <= 13; z++) {
      const isEdge = x === 4 || x === 13 || z === 4 || z === 13;
      if (!isEdge) continue;
      const decay = hash2D(x * 7, z * 11, seed + 641);
      const maxH = x <= 8 && z <= 8 ? 14 + Math.floor(decay * 6) : 6 + Math.floor(decay * 7);
      for (let y = 0; y <= maxH; y++) {
        if (z === 13 && x >= 7 && x <= 10 && y <= 5) continue; // Broken tower doorway
        const mat = (x + y + z) % 3 === 0 ? VoxelId.MOSSY_BRICK : VoxelId.STONE_BRICK;
        vol.set(x, y, z, mat);
      }
      if (maxH >= 15) {
        vol.set(x, maxH + 1, z, VoxelId.LEAVES_OAK);
      }
    }
  }

  // 3. Central Sunken Stepped Sanctum Dais
  vol.fillBox(mid - 4, 0, mid - 4, mid + 3, 0, mid + 3, VoxelId.MOSSY_BRICK);
  vol.fillBox(mid - 2, 1, mid - 2, mid + 1, 1, mid + 1, VoxelId.STONE_BRICK);

  commitHalfVolume(acc, colliders, vol, kIdx, seed + 601, baseY + 1.0);

  // Radiant 0.25m Crystal Relic Pedestal + Ancient Mossy Lanterns!
  appendFurniturePrefab(acc, 'crystal_pedestal', cx, baseY + 2.0, cz, 0, kIdx, seed + 620);
  appendFurniturePrefab(acc, 'shrine_lantern', cx - 3.2, baseY + 1.0, cz + 3.2, 0, kIdx, seed + 621);
  appendFurniturePrefab(acc, 'shrine_lantern', cx + 3.2, baseY + 1.0, cz + 3.2, 0, kIdx, seed + 622);
}

/**
 * NEW EXPLORATION DISCOVERY #1: Coastal Lighthouse (0.5m striped beacon tower + glowing lantern room!)
 */
function buildLighthouseHalfVoxel(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const baseY = lm.baseY;
  const masonry = kingdom.theme.masonry;
  const stripeMat = kingdom.theme.primaryRoof;
  const trim = kingdom.theme.trimWood;
  const kIdx = kingdom.paletteIdx;

  // 18×46×18 half-voxels (9m wide × 23m tall!)
  const vol = new VoxelVolume(18, 46, 18, HV, cx - 9 * HV, baseY + 1.0, cz - 9 * HV);
  const mid = 8.5;

  // 1. Tapered Octagonal Striped Lighthouse Shaft (y = 0..33)
  for (let y = 0; y <= 33; y++) {
    const r = y < 5 ? 6.2 : y < 14 ? 5.2 : y < 24 ? 4.4 : 3.8;
    const isBand = y >= 6 && Math.floor((y - 6) / 6) % 2 === 1;
    for (let x = 1; x <= 16; x++) {
      for (let z = 1; z <= 16; z++) {
        const dx = x - mid;
        const dz = z - mid;
        const dist = Math.hypot(dx, dz);
        if (dist > r) continue;
        const isShell = dist >= r - 1.15 || y === 0;
        if (!isShell) continue;

        // Arched keeper's doorway on +Z face
        if (dz > 2.5 && Math.abs(dx) <= 1.2 && y >= 1 && y <= 5) continue;

        // Spiral narrow glowing porthole windows rising up the lighthouse!
        const winSlot = (y === 10 && dx > 3) || (y === 17 && dz < -3) || (y === 24 && dx < -3);
        let mat: VoxelId = isBand ? stripeMat : VoxelId.WHITE_MARBLE;
        if (y <= 4) mat = masonry;
        else if (winSlot && (Math.abs(dx) <= 0.8 || Math.abs(dz) <= 0.8)) mat = VoxelId.WINDOW_LIT;
        vol.set(x, y, z, mat);
      }
    }
  }

  // Front stone doorstep & porch lantern
  vol.fillBox(7, 0, 14, 10, 0, 16, masonry);
  vol.set(11, 5, 14, VoxelId.LANTERN);

  // 2. Overhanging Stone Observation Balcony & Iron Railing (y = 33..35)
  for (let x = 2; x <= 15; x++) {
    for (let z = 2; z <= 15; z++) {
      const dist = Math.hypot(x - mid, z - mid);
      if (dist <= 5.6) {
        vol.set(x, 33, z, masonry);
        if (dist >= 4.7 && (x + z) % 2 === 0) {
          vol.set(x, 34, z, VoxelId.ANVIL_IRON);
          vol.set(x, 35, z, VoxelId.ANVIL_IRON);
        }
      }
    }
  }

  // 3. Radiant Beacon Lantern Room (y = 34..39)
  for (let y = 34; y <= 39; y++) {
    for (let x = 5; x <= 12; x++) {
      for (let z = 5; z <= 12; z++) {
        const dist = Math.hypot(x - mid, z - mid);
        if (dist <= 2.3) {
          vol.set(x, y, z, y >= 35 && y <= 38 ? VoxelId.LANTERN : VoxelId.BANNER_GOLD);
        } else if (dist <= 3.3 && (x === 6 || x === 11) && (z === 6 || z === 11)) {
          vol.set(x, y, z, VoxelId.ANVIL_IRON);
        }
      }
    }
  }

  // 4. Conical Roof Dome & Brass Weathervane Finial (y = 40..45)
  for (let s = 0; s < 5; s++) {
    const r = Math.max(0.8, 4.0 - s * 0.75);
    for (let x = 4; x <= 13; x++) {
      for (let z = 4; z <= 13; z++) {
        if (Math.hypot(x - mid, z - mid) <= r) {
          vol.set(x, 40 + s, z, s === 0 ? trim : stripeMat);
        }
      }
    }
  }
  vol.set(8, 45, 8, VoxelId.BANNER_GOLD);
  vol.set(9, 45, 9, VoxelId.BANNER_GOLD);

  commitHalfVolume(acc, colliders, vol, kIdx, seed + 701, baseY + 1.5);
  appendFurniturePrefab(acc, 'barrel_cluster', cx - 3.6, baseY + 1.0, cz + 2.8, 0, kIdx, seed + 705);
  appendFurniturePrefab(acc, 'bench', cx + 3.6, baseY + 1.0, cz + 3.2, 2, kIdx, seed + 706);
}

/**
 * NEW EXPLORATION DISCOVERY #2: Starlight Observatory (0.5m marble dome + sky-aimed brass telescope!)
 */
function buildObservatoryHalfVoxel(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const baseY = lm.baseY;
  const kIdx = kingdom.paletteIdx;

  // 26×36×26 half-voxels (13m wide × 18m tall!)
  const vol = new VoxelVolume(26, 36, 26, HV, cx - 13 * HV, baseY + 1.0, cz - 13 * HV);
  const mid = 12.5;

  // 1. Stepped White Marble Terrace & Rotunda Chamber (y = 0..15)
  for (let y = 0; y <= 15; y++) {
    const r = y === 0 ? 10.5 : 8.5;
    for (let x = 1; x <= 24; x++) {
      for (let z = 1; z <= 24; z++) {
        const dx = x - mid;
        const dz = z - mid;
        const dist = Math.hypot(dx, dz);
        if (dist > r) continue;
        if (y === 0) {
          vol.set(x, 0, z, dist > 8.6 ? VoxelId.STONE_BRICK : VoxelId.WHITE_MARBLE);
          continue;
        }
        const isShell = dist >= r - 1.15;
        if (!isShell) continue;

        // Grand arched entrance facing +Z
        if (dz > 5.0 && Math.abs(dx) <= 2.0 && y <= 6) continue;
        // Arched observatory lancet windows on E, W, N
        const isLancet =
          y >= 5 &&
          y <= 9 &&
          ((Math.abs(dx) <= 0.8 && dz < -5) || (Math.abs(dz) <= 0.8 && Math.abs(dx) > 5));
        if (isLancet) {
          vol.set(x, y, z, VoxelId.STAINED_GLASS);
          continue;
        }
        vol.set(x, y, z, y === 1 || y === 14 || y === 15 ? VoxelId.STONE_BRICK : VoxelId.WHITE_MARBLE);
      }
    }
  }

  // Viewing Balcony Railings around Terrace Perimeter
  for (let x = 2; x <= 23; x++) {
    for (let z = 2; z <= 23; z++) {
      const dist = Math.hypot(x - mid, z - mid);
      if (dist >= 9.6 && dist <= 10.4 && !(z > 19 && Math.abs(x - mid) <= 2.5)) {
        if ((x + z) % 2 === 0) vol.set(x, 1, z, VoxelId.WHITE_MARBLE);
      }
    }
  }

  // 2. Hemispherical Celestial Dome (Dark Slate + Gold Ribbing) with Open Viewing Slit (+X/+Y)!
  const domeR = 8.4;
  for (let y = 16; y <= 26; y++) {
    const dy = y - 15.5;
    const layerR = Math.sqrt(Math.max(0, domeR * domeR - dy * dy));
    if (layerR < 0.8) continue;
    for (let x = 3; x <= 22; x++) {
      for (let z = 3; z <= 22; z++) {
        const dx = x - mid;
        const dz = z - mid;
        const dist = Math.hypot(dx, dz);
        if (dist > layerR || dist < layerR - 1.25) continue;
        // Leave open celestial viewing slit facing +X!
        if (dx > 0.5 && Math.abs(dz) <= 1.8 && y >= 18) continue;
        const isRib = Math.abs(dx) <= 0.6 || Math.abs(dz) <= 0.6;
        vol.set(x, y, z, isRib ? VoxelId.BANNER_GOLD : VoxelId.ROOF_ROYAL_BLUE);
      }
    }
  }

  // 3. Protruding Angled Brass & Iron Great Telescope aiming up through the dome slit!
  for (let t = 0; t <= 12; t++) {
    const tx = Math.round(mid + t * 0.85);
    const ty = Math.round(16 + t * 1.05);
    if (tx >= 25 || ty >= 34) break;
    vol.fillBox(tx, ty, 12, tx + 1, ty + 1, 13, t % 4 === 0 ? VoxelId.BANNER_GOLD : VoxelId.ANVIL_IRON);
  }
  // Glowing lens crystal tip
  vol.set(22, 29, 12, VoxelId.CRYSTAL);
  vol.set(22, 29, 13, VoxelId.CRYSTAL);

  commitHalfVolume(acc, colliders, vol, kIdx, seed + 721, baseY + 1.5);

  // Cozy Astronomer Interior Furnishings!
  appendFurniturePrefab(acc, 'woven_rug', cx, baseY + 1.5, cz, 0, kIdx, seed + 725);
  appendFurniturePrefab(acc, 'telescope_desk', cx - 1.5, baseY + 1.5, cz - 1.2, 0, kIdx, seed + 726);
  appendFurniturePrefab(acc, 'bookshelf', cx - 2.8, baseY + 1.5, cz - 2.6, 0, kIdx, seed + 727);
  appendFurniturePrefab(acc, 'bookshelf', cx + 2.6, baseY + 1.5, cz - 2.6, 0, kIdx, seed + 728);
  appendFurniturePrefab(acc, 'shrine_lantern', cx - 2.6, baseY + 1.0, cz + 5.8, 0, kIdx, seed + 729);
  appendFurniturePrefab(acc, 'shrine_lantern', cx + 2.6, baseY + 1.0, cz + 5.8, 0, kIdx, seed + 730);
}

/**
 * NEW EXPLORATION DISCOVERY #3: Sacred Forest / Blossom Wayshrine (0.5m ceremonial gate & pavilion!)
 */
function buildShrineHalfVoxel(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const baseY = lm.baseY;
  const trim = kingdom.theme.trimWood;
  const roof = kingdom.theme.primaryRoof;
  const kIdx = kingdom.paletteIdx;
  const kTint = kIdx + 1;

  // 26×22×26 half-voxels (13m × 11m × 13m)
  const vol = new VoxelVolume(26, 22, 26, HV, cx - 13 * HV, baseY + 1.0, cz - 13 * HV);

  // 1. Stepped Mossy Sanctuary Platform + Shallow Shimmering Reflection Pool Border
  vol.fillBox(5, 0, 5, 20, 0, 20, VoxelId.MOSSY_BRICK);
  vol.fillBox(7, 0, 7, 18, 0, 18, VoxelId.WATER);
  vol.fillBox(9, 0, 9, 16, 1, 16, VoxelId.STONE_BRICK);
  // Stepping stone bridge entering from +Z
  vol.fillBox(11, 0, 17, 14, 0, 22, VoxelId.STONE_BRICK);

  // 2. Sculpted Ceremonial Entry Archway Gate (Torii-inspired timber & vermilion/kingdom beam at z = 21)
  vol.fillBox(8, 0, 21, 9, 11, 22, VoxelId.BANNER_CRIMSON);
  vol.fillBox(16, 0, 21, 17, 11, 22, VoxelId.BANNER_CRIMSON);
  vol.fillBox(8, 0, 21, 9, 1, 22, VoxelId.DARK_SLATE);
  vol.fillBox(16, 0, 21, 17, 1, 22, VoxelId.DARK_SLATE);
  // Lower tie beam + wide curved upper lintel with upturned eaves
  vol.fillBox(7, 9, 21, 18, 9, 22, VoxelId.BANNER_CRIMSON);
  vol.fillBox(5, 11, 20, 20, 12, 23, trim);
  vol.fillBox(4, 12, 20, 5, 13, 23, trim);
  vol.fillBox(20, 12, 20, 21, 13, 23, trim);
  vol.fillBox(12, 10, 21, 13, 10, 22, VoxelId.BANNER_GOLD);

  // 3. Four Carved Pavilion Pillars & Swept Pagoda Sanctuary Canopy over Central Dais
  const posts: Array<[number, number]> = [
    [9, 9], [16, 9], [9, 16], [16, 16],
  ];
  for (const [px, pz] of posts) {
    vol.fillBox(px, 2, pz, px, 10, pz, trim);
  }
  // Tiered overhanging pavilion roof
  vol.fillBox(6, 11, 6, 19, 11, 19, trim);
  vol.fillBox(7, 12, 7, 18, 12, 18, roof);
  vol.fillBox(9, 13, 9, 16, 13, 16, roof);
  vol.fillBox(11, 14, 11, 14, 14, 14, roof);
  vol.fillBox(12, 15, 12, 13, 16, 13, VoxelId.BANNER_GOLD);
  // Hanging silk talisman banners & warm corner eaves lanterns
  vol.set(12, 10, 16, VoxelId.BANNER_PRIMARY, kTint);
  vol.set(13, 10, 16, VoxelId.BANNER_SECONDARY, kTint);
  vol.set(7, 10, 7, VoxelId.LANTERN);
  vol.set(18, 10, 7, VoxelId.LANTERN);
  vol.set(7, 10, 18, VoxelId.LANTERN);
  vol.set(18, 10, 18, VoxelId.LANTERN);

  commitHalfVolume(acc, colliders, vol, kIdx, seed + 741, baseY + 1.0);

  // Glowing Crystal Sanctuary Centerpiece, Stone Garden Lanterns, Planters & Meditation Benches!
  appendFurniturePrefab(acc, 'crystal_pedestal', cx, baseY + 2.0, cz, 0, kIdx, seed + 745);
  appendFurniturePrefab(acc, 'shrine_lantern', cx - 3.6, baseY + 1.0, cz + 6.4, 0, kIdx, seed + 746);
  appendFurniturePrefab(acc, 'shrine_lantern', cx + 3.6, baseY + 1.0, cz + 6.4, 0, kIdx, seed + 747);
  appendFurniturePrefab(acc, 'flower_planter', cx - 5.2, baseY + 1.0, cz, 1, kIdx, seed + 748);
  appendFurniturePrefab(acc, 'flower_planter', cx + 5.2, baseY + 1.0, cz, 3, kIdx, seed + 749);
  appendFurniturePrefab(acc, 'bench', cx - 5.8, baseY + 1.0, cz + 3.5, 3, kIdx, seed + 750);
  appendFurniturePrefab(acc, 'bench', cx + 5.8, baseY + 1.0, cz + 3.5, 1, kIdx, seed + 751);
}

/**
 * NEW EXPLORATION DISCOVERY #4: Ancient Standing Stones (0.5m sculpted megalith & trilithon ring!)
 */
function buildStoneCircleHalfVoxel(
  acc: VoxelMeshAccumulator,
  colliders: BuildingCollider[],
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  seed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const baseY = lm.baseY;
  const kIdx = kingdom.paletteIdx;

  // 42×22×42 half-voxels (21m diameter megalith sanctuary!)
  const size = 42;
  const vol = new VoxelVolume(size, 22, size, HV, cx - size * 0.5 * HV, baseY + 1.0, cz - size * 0.5 * HV);
  const mid = size / 2;

  // 1. Ring of 8 Towering Carved Monoliths + 4 Spanning Trilithon Lintels!
  const ringR = 16.0; // 8m radius in half-voxels
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const mx = Math.round(mid + Math.cos(ang) * ringR);
    const mz = Math.round(mid + Math.sin(ang) * ringR);
    const tall = i % 2 === 0 ? 14 : 11 + Math.floor(hash2D(i * 13, lm.centerX, seed + 761) * 4);

    // Sculpted tapered standing monolith (3×tall×3) with glowing rune veins!
    for (let y = 0; y < tall; y++) {
      const shrink = y >= tall - 2 ? 0 : 1;
      for (let dx = -shrink; dx <= shrink; dx++) {
        for (let dz = -shrink; dz <= shrink; dz++) {
          if (shrink === 1 && Math.abs(dx) === 1 && Math.abs(dz) === 1 && y > 3) continue;
          const isRune = y === 5 || y === 7 ? dx === 0 && dz === 0 : false;
          const mat = isRune
            ? VoxelId.GLOW_MOSS
            : hash2D(mx + dx + y, mz + dz, seed + 763) > 0.52
              ? VoxelId.MOSSY_BRICK
              : VoxelId.CLIFF_STONE;
          vol.set(mx + dx, y, mz + dz, mat);
        }
      }
    }

    // Spanning carved stone trilithon lintel bridge across pairs (0-1, 2-3, 4-5)
    if (i === 0 || i === 2 || i === 4) {
      const nextAng = ((i + 1) / 8) * Math.PI * 2;
      const nx = Math.round(mid + Math.cos(nextAng) * ringR);
      const nz = Math.round(mid + Math.sin(nextAng) * ringR);
      const lintelY = 12;
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const lx = Math.round(mx + (nx - mx) * t);
        const lz = Math.round(mz + (nz - mz) * t);
        vol.fillBox(lx - 1, lintelY, lz - 1, lx + 1, lintelY + 1, lz + 1, VoxelId.STONE_BRICK);
        if (s % 4 === 0) vol.set(lx, lintelY + 2, lz, VoxelId.MOSSY_BRICK);
      }
    }
  }

  // 2. Central Mossy Stepped Altar Stone Ring
  vol.fillBox(mid - 3, 0, mid - 3, mid + 2, 0, mid + 2, VoxelId.MOSSY_BRICK);
  vol.fillBox(mid - 2, 1, mid - 2, mid + 1, 1, mid + 1, VoxelId.STONE_BRICK);

  commitHalfVolume(acc, colliders, vol, kIdx, seed + 760, baseY + 1.0);

  // Radiant Ancient Crystal Altar + Flanking Braziers + Traveling Explorer Supply Crate!
  appendFurniturePrefab(acc, 'crystal_pedestal', cx, baseY + 2.0, cz, 0, kIdx, seed + 770);
  appendFurniturePrefab(acc, 'stone_brazier', cx - 3.0, baseY + 1.0, cz + 2.6, 0, kIdx, seed + 771);
  appendFurniturePrefab(acc, 'stone_brazier', cx + 3.0, baseY + 1.0, cz + 2.6, 0, kIdx, seed + 772);
  appendFurniturePrefab(acc, 'barrel_cluster', cx + 5.2, baseY + 1.0, cz - 3.8, 1, kIdx, seed + 773);
  appendFurniturePrefab(acc, 'bench', cx - 4.6, baseY + 1.0, cz - 3.8, 2, kIdx, seed + 774);
}

/**
 * Populates cities and villages with rich, deterministically randomized 0.25m micro-voxel street
 * props — role-specific hanging shop signs, neighborhood stone wells, barrels, crates, handcarts,
 * firewood racks, water troughs, crossroads signposts, hedgerow planters, market baskets, flower
 * carts, benches, stone bollards, and wrought streetlamps — while strictly excluding every building
 * footprint, every doorway entrance corridor, and every street's central walking lane!
 */
function populateSettlementStreetProps(
  acc: VoxelMeshAccumulator,
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  colliders: BuildingCollider[],
  baseSeed: number
): void {
  const cx = lm.centerX + 0.5;
  const cz = lm.centerZ + 0.5;
  const floorY = lm.baseY + 1.0;
  const kIdx = kingdom.paletteIdx;
  const isCity = lm.kind === 'city';
  const wallHalf = lm.cityWallHalf ?? 44;
  const ringOffset = lm.cityRingOffset ?? (lm.tier === 'capital' ? 31 : 26);
  const streets = lm.streets ?? [];

  const placed: Array<{ x: number; z: number; r: number }> = [];

  const isSpotClear = (
    wx: number,
    wz: number,
    r: number,
    opts?: { allowPlazaCore?: boolean; allowCurbOverlap?: boolean }
  ): boolean => {
    // 1. Stay comfortably within settlement boundaries
    if (isCity) {
      if (Math.abs(wx - cx) > wallHalf - 3.6 || Math.abs(wz - cz) > wallHalf - 3.6) return false;
    } else {
      if (Math.hypot(wx - cx, wz - cz) > lm.radius - 4.0) return false;
    }

    // 2. Keep central fountain/well center clear unless explicitly placing the plaza centerpiece
    if (!opts?.allowPlazaCore) {
      const centerClear = isCity ? 4.4 : 2.3;
      if (Math.hypot(wx - cx, wz - cz) < centerClear + r) return false;
    }

    // 3. NEVER obstruct ANY building doorway entrance corridor!
    if (isPointInAnyDoorway(wx, wz, lm.buildings, r + 0.45, 4.7)) return false;

    // 4. Stay clear of all building ground footprints
    for (let i = 0; i < lm.buildings.length; i++) {
      const foot = getBuildingFootprintBox(lm.buildings[i], r + 0.35);
      if (wx >= foot.minX && wx <= foot.maxX && wz >= foot.minZ && wz <= foot.maxZ) {
        return false;
      }
    }

    // 5. Stay clear of actual solid 0.5m voxels (walls, steps, towers, gatehouses, central fountain)
    //    without being falsely blocked by empty roof-eaves padding boxes!
    const sampleSpan = Math.min(1.0, r + 0.25);
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (wx < c.minX - sampleSpan || wx > c.maxX + sampleSpan || wz < c.minZ - sampleSpan || wz > c.maxZ + sampleSpan) {
        continue;
      }
      for (const ox of [-sampleSpan, 0, sampleSpan]) {
        for (const oz of [-sampleSpan, 0, sampleSpan]) {
          if (
            c.volume.isSolidAtWorld(wx + ox, floorY + 0.25, wz + oz) ||
            c.volume.isSolidAtWorld(wx + ox, floorY + 1.25, wz + oz)
          ) {
            return false;
          }
        }
      }
    }

    // 6. Stay clear of flagpoles, village campfire, lanterns, and crop fields
    for (let i = 0; i < lm.flagPoles.length; i++) {
      if (Math.hypot(wx - (lm.flagPoles[i].x + 0.5), wz - (lm.flagPoles[i].z + 0.5)) < r + 1.55) {
        return false;
      }
    }
    if (lm.campfirePos) {
      if (Math.hypot(wx - (lm.campfirePos[0] + 0.5), wz - (lm.campfirePos[1] + 0.5)) < r + 2.4) {
        return false;
      }
    }
    for (let i = 0; i < lm.lanterns.length; i++) {
      if (Math.hypot(wx - (lm.lanterns[i].x + 0.5), wz - (lm.lanterns[i].z + 0.5)) < r + 1.2) {
        return false;
      }
    }
    for (let i = 0; i < lm.cropFields.length; i++) {
      const f = lm.cropFields[i];
      if (
        Math.abs(wx - (f.x + 0.5)) < f.width * 0.5 + r + 1.6 &&
        Math.abs(wz - (f.z + 0.5)) < f.depth * 0.5 + r + 1.6
      ) {
        return false;
      }
    }

    // 7. Keep the walking centerline of Main & Secondary streets clear!
    if (!opts?.allowCurbOverlap) {
      for (let i = 0; i < streets.length; i++) {
        const st = streets[i];
        const minWalkClear = st.tier === 'main' ? Math.max(2.1, st.halfWidth - 0.7) : Math.max(1.45, st.halfWidth - 0.45);
        const d = pointToSegmentDist2D(wx, wz, st.ax + 0.5, st.az + 0.5, st.bx + 0.5, st.bz + 0.5);
        if (d < minWalkClear + r * 0.55) return false;
      }
    }

    // 8. Avoid overlapping already-placed street props
    for (let i = 0; i < placed.length; i++) {
      if (Math.hypot(wx - placed[i].x, wz - placed[i].z) < r + placed[i].r + 0.65) {
        return false;
      }
    }

    return true;
  };

  const tryPlace = (
    id: FurniturePrefabId,
    wx: number,
    wz: number,
    rot90: 0 | 1 | 2 | 3,
    r: number,
    salt: number,
    opts?: { allowPlazaCore?: boolean; allowCurbOverlap?: boolean }
  ): boolean => {
    if (!isSpotClear(wx, wz, r, opts)) return false;
    placed.push({ x: wx, z: wz, r });
    appendFurniturePrefab(acc, id, wx, floorY, wz, rot90, kIdx, baseSeed + salt);
    return true;
  };

  // ---- A. Plaza Centerpieces ----
  if (!isCity) {
    // Village central stone well + flanking benches + crossroads signpost
    if (tryPlace('stone_well', cx, cz, 0, 1.3, 1, { allowPlazaCore: true, allowCurbOverlap: true })) {
      tryPlace('bench', cx - 2.7, cz, 3, 0.85, 7, { allowPlazaCore: true, allowCurbOverlap: true });
      tryPlace('bench', cx + 2.7, cz, 1, 0.85, 13, { allowPlazaCore: true, allowCurbOverlap: true });
    }
    const signAngles = [0.6, 2.2, 3.8, 5.2];
    for (let i = 0; i < signAngles.length; i++) {
      const a = signAngles[i];
      if (tryPlace('signpost', cx + Math.cos(a) * 6.8, cz + Math.sin(a) * 6.8, (i % 4) as 0 | 1 | 2 | 3, 0.8, 21 + i)) {
        break;
      }
    }
  } else {
    // City central fountain benches & boulevard-facing hedgerow planters
    tryPlace('bench', cx, cz + 5.25, 0, 0.85, 17, { allowCurbOverlap: true });
    tryPlace('bench', cx, cz - 5.25, 2, 0.85, 23, { allowCurbOverlap: true });
    tryPlace('bench', cx + 5.25, cz, 3, 0.85, 29, { allowCurbOverlap: true });
    tryPlace('bench', cx - 5.25, cz, 1, 0.85, 37, { allowCurbOverlap: true });
    tryPlace('hedgerow_planter', cx + 5.0, cz + 5.0, 0, 0.85, 41, { allowCurbOverlap: true });
    tryPlace('hedgerow_planter', cx - 5.0, cz - 5.0, 2, 0.85, 43, { allowCurbOverlap: true });
    tryPlace('hedgerow_planter', cx + 5.0, cz - 5.0, 1, 0.85, 47, { allowCurbOverlap: true });
    tryPlace('hedgerow_planter', cx - 5.0, cz + 5.0, 3, 0.85, 53, { allowCurbOverlap: true });
  }

  // ---- B. Role-Specific Hanging Shop Signs & Contextual Building Flank Props ----
  const shopSignMap: Partial<Record<BuildingBlueprint['role'], FurniturePrefabId>> = {
    bakery: 'sign_bakery',
    armory: 'sign_armory',
    carpenter: 'sign_carpenter',
    inn: 'sign_inn',
    fish_stall: 'sign_fish',
    village_hall: 'sign_hall',
  };

  for (let i = 0; i < lm.buildings.length; i++) {
    const b = lm.buildings[i];
    const basis = getFacingBasis(b.facing);
    const bcx = b.x + 0.5;
    const bcz = b.z + 0.5;
    const halfW = Math.floor(b.width / 2);
    const halfD = Math.floor(b.depth / 2);
    const ns = b.facing === 0 || b.facing === 1;
    const halfRight = (ns ? halfW : halfD) + 0.5;
    const halfFront = (ns ? halfD : halfW) + 0.5;

    const toLocalWorld = (rightM: number, forwardM: number): [number, number] => [
      bcx + basis.rightX * rightM + basis.outX * forwardM,
      bcz + basis.rightZ * rightM + basis.outZ * forwardM,
    ];

    // 1) Hanging Shop / Civic Sign positioned neatly beside the front facade (outside the doorway corridor!)
    const signId = shopSignMap[b.role];
    if (signId) {
      const sideDist = Math.max(halfRight + 1.05, 3.6);
      const fwdDist = halfFront + 0.95;
      const [sx1, sz1] = toLocalWorld(sideDist, fwdDist);
      const [sx2, sz2] = toLocalWorld(-sideDist, fwdDist);
      if (!tryPlace(signId, sx1, sz1, basis.frontRot, 0.55, 100 + i * 11, { allowCurbOverlap: true })) {
        tryPlace(signId, sx2, sz2, basis.frontRot, 0.55, 101 + i * 11, { allowCurbOverlap: true });
      }
    }

    // 2) Contextual Flank Props tucked beside workshops, inns, market stalls, and cottages!
    const sidePick = hash2D(b.x * 0.7, b.z * 0.7, baseSeed + 200 + i) > 0.5 ? 1 : -1;
    const [flankX, flankZ] = toLocalWorld(sidePick * (halfRight + 1.75), 0.4);
    const [flank2X, flank2Z] = toLocalWorld(-sidePick * (halfRight + 1.75), -0.8);

    if (b.role === 'bakery') {
      tryPlace('crate_stack', flankX, flankZ, basis.frontRot, 0.85, 220 + i);
      tryPlace('firewood_rack', flank2X, flank2Z, basis.rightRot, 0.9, 221 + i);
    } else if (b.role === 'armory') {
      tryPlace('barrel_cluster', flankX, flankZ, basis.frontRot, 0.8, 230 + i);
      tryPlace('water_trough', flank2X, flank2Z, basis.rightRot, 1.0, 231 + i);
    } else if (b.role === 'carpenter') {
      tryPlace('firewood_rack', flankX, flankZ, basis.frontRot, 0.9, 240 + i);
      tryPlace('wooden_cart', flank2X, flank2Z, basis.rightRot, 1.25, 241 + i);
    } else if (b.role === 'inn') {
      tryPlace('water_trough', flankX, flankZ, basis.rightRot, 1.0, 250 + i);
      tryPlace('barrel_cluster', flank2X, flank2Z, basis.frontRot, 0.8, 251 + i);
    } else if (b.role === 'market_stall' || b.role === 'fish_stall') {
      tryPlace('market_baskets', flankX, flankZ, basis.frontRot, 0.75, 260 + i);
      tryPlace('barrel_cluster', flank2X, flank2Z, basis.frontRot, 0.75, 261 + i);
    } else if (b.role === 'cottage' || b.role === 'townhouse') {
      const roll = hash2D(b.x, b.z, baseSeed + 270 + i);
      if (roll < 0.36) {
        tryPlace('firewood_rack', flankX, flankZ, basis.rightRot, 0.9, 270 + i);
      } else if (roll < 0.7) {
        tryPlace('barrel_cluster', flankX, flankZ, basis.frontRot, 0.75, 271 + i);
      } else {
        tryPlace('bench', flankX, flankZ, basis.rightRot, 0.85, 272 + i);
      }
    }
  }

  // ---- C. City Boulevard Dressing, Secondary Ring Pocket Squares & Rich Urban Scatter ----
  if (isCity) {
    // 1) Secondary Ring Corner Pocket Squares (±ringOffset, ±ringOffset):
    //    2 diagonal corners get Neighborhood Stone Wells + Benches,
    //    2 diagonal corners get Crossroads Signposts + Flower Carts!
    const ringCorners: Array<[number, number, boolean]> = [
      [-ringOffset, -ringOffset, true],
      [ringOffset, ringOffset, true],
      [ringOffset, -ringOffset, false],
      [-ringOffset, ringOffset, false],
    ];
    ringCorners.forEach(([ox, oz, hasWell], idx) => {
      const px = cx + ox;
      const pz = cz + oz;
      if (hasWell) {
        tryPlace('stone_well', px, pz, (idx % 4) as 0 | 1 | 2 | 3, 1.25, 310 + idx, { allowCurbOverlap: true });
        tryPlace('bench', px + (ox > 0 ? 2.6 : -2.6), pz, ox > 0 ? 1 : 3, 0.8, 315 + idx, { allowCurbOverlap: true });
        tryPlace('water_trough', px, pz + (oz > 0 ? 2.8 : -2.8), 0, 0.95, 320 + idx, { allowCurbOverlap: true });
      } else {
        tryPlace('signpost', px, pz, (idx % 4) as 0 | 1 | 2 | 3, 0.75, 330 + idx, { allowCurbOverlap: true });
        tryPlace('flower_cart', px + (ox > 0 ? 2.5 : -2.5), pz, (idx % 4) as 0 | 1 | 2 | 3, 1.0, 335 + idx, { allowCurbOverlap: true });
        tryPlace('bench', px, pz + (oz > 0 ? 2.6 : -2.6), oz > 0 ? 2 : 0, 0.8, 340 + idx, { allowCurbOverlap: true });
      }
    });

    // 2) Main Boulevard Curbs: hedgerow planters, stone bollards & benches along the 4 Grand Avenues!
    const curbSteps = lm.tier === 'capital' ? [14, 21, 37, 45] : [13, 19, 32, 38];
    const mainCurbDist = lm.tier === 'capital' ? 5.1 : 4.6;
    for (let s = 0; s < curbSteps.length; s++) {
      const d = curbSteps[s];
      const propId: FurniturePrefabId = s % 2 === 0 ? 'hedgerow_planter' : 'stone_bollard';
      const propR = propId === 'stone_bollard' ? 0.55 : 0.85;
      // Along North & South Main Boulevards
      tryPlace(propId, cx + mainCurbDist, cz - d, 1, propR, 400 + s * 4, { allowCurbOverlap: true });
      tryPlace(propId, cx - mainCurbDist, cz - d, 3, propR, 401 + s * 4, { allowCurbOverlap: true });
      tryPlace(propId, cx + mainCurbDist, cz + d, 1, propR, 402 + s * 4, { allowCurbOverlap: true });
      tryPlace(propId, cx - mainCurbDist, cz + d, 3, propR, 403 + s * 4, { allowCurbOverlap: true });
      // Along East & West Main Boulevards
      tryPlace(propId, cx + d, cz + mainCurbDist, 0, propR, 420 + s * 4, { allowCurbOverlap: true });
      tryPlace(propId, cx + d, cz - mainCurbDist, 2, propR, 421 + s * 4, { allowCurbOverlap: true });
      tryPlace(propId, cx - d, cz + mainCurbDist, 0, propR, 422 + s * 4, { allowCurbOverlap: true });
      tryPlace(propId, cx - d, cz - mainCurbDist, 2, propR, 423 + s * 4, { allowCurbOverlap: true });
    }

    // 3) Secondary Ring Streetlamps at mid-block intervals for warm atmospheric night walks!
    const ringLampLat = lm.tier === 'capital' ? [-18, 18] : [-15, 15];
    const ringInnerEdge = ringOffset - 2.6;
    for (let i = 0; i < ringLampLat.length; i++) {
      const lat = ringLampLat[i];
      tryPlace('street_lamp', cx + lat, cz - ringInnerEdge, 2, 0.65, 460 + i * 4, { allowCurbOverlap: true });
      tryPlace('street_lamp', cx + lat, cz + ringInnerEdge, 0, 0.65, 461 + i * 4, { allowCurbOverlap: true });
      tryPlace('street_lamp', cx - ringInnerEdge, cz + lat, 1, 0.65, 462 + i * 4, { allowCurbOverlap: true });
      tryPlace('street_lamp', cx + ringInnerEdge, cz + lat, 3, 0.65, 463 + i * 4, { allowCurbOverlap: true });
    }

    // 4) Randomized Urban Prop Library Scatter across city blocks, secondary street edges & courtyards
    const urbanPropPool: Array<{ id: FurniturePrefabId; r: number }> = [
      { id: 'barrel_cluster', r: 0.8 },
      { id: 'crate_stack', r: 0.9 },
      { id: 'wooden_cart', r: 1.3 },
      { id: 'firewood_rack', r: 0.95 },
      { id: 'water_trough', r: 1.0 },
      { id: 'market_baskets', r: 0.8 },
      { id: 'flower_planter', r: 0.75 },
      { id: 'hedgerow_planter', r: 0.9 },
      { id: 'bench', r: 0.85 },
      { id: 'flower_cart', r: 1.05 },
      { id: 'stone_bollard', r: 0.6 },
    ];

    const scatterTarget = lm.tier === 'capital' ? 42 : 32;
    let scattered = 0;
    for (let attempt = 0; attempt < scatterTarget * 6 && scattered < scatterTarget; attempt++) {
      const rx = (hash2D(attempt * 13.7, lm.centerX, baseSeed + 511) * 2 - 1) * (wallHalf - 4.5);
      const rz = (hash2D(attempt * 19.3, lm.centerZ, baseSeed + 617) * 2 - 1) * (wallHalf - 4.5);
      const pickIdx = Math.floor(hash2D(attempt * 7.1, rx + rz, baseSeed + 719) * urbanPropPool.length);
      const rot = Math.floor(hash2D(attempt * 3.3, rz - rx, baseSeed + 823) * 4) as 0 | 1 | 2 | 3;
      const spec = urbanPropPool[pickIdx];
      if (tryPlace(spec.id, cx + rx, cz + rz, rot, spec.r, 900 + attempt)) {
        scattered++;
      }
    }
  } else {
    // ---- D. Village Cozy Lane-Side & Countryside Prop Scatter ----
    const villagePropPool: Array<{ id: FurniturePrefabId; r: number }> = [
      { id: 'barrel_cluster', r: 0.8 },
      { id: 'crate_stack', r: 0.9 },
      { id: 'wooden_cart', r: 1.3 },
      { id: 'firewood_rack', r: 0.95 },
      { id: 'water_trough', r: 1.0 },
      { id: 'market_baskets', r: 0.8 },
      { id: 'flower_planter', r: 0.75 },
      { id: 'bench', r: 0.85 },
      { id: 'flower_cart', r: 1.05 },
      { id: 'street_lamp', r: 0.7 },
    ];

    const villageTarget = lm.tier === 'town' ? 24 : lm.tier === 'village' ? 16 : 10;
    let scattered = 0;
    for (let attempt = 0; attempt < villageTarget * 7 && scattered < villageTarget; attempt++) {
      const ang = hash2D(attempt * 11.3, lm.centerX, baseSeed + 1011) * Math.PI * 2;
      const dist = 7.5 + hash2D(attempt * 17.9, lm.centerZ, baseSeed + 1117) * Math.max(8, lm.radius - 13);
      const wx = cx + Math.cos(ang) * dist;
      const wz = cz + Math.sin(ang) * dist;
      const pickIdx = Math.floor(hash2D(attempt * 5.7, wx + wz, baseSeed + 1219) * villagePropPool.length);
      const rot = Math.floor(hash2D(attempt * 2.9, wz - wx, baseSeed + 1321) * 4) as 0 | 1 | 2 | 3;
      const spec = villagePropPool[pickIdx];
      if (tryPlace(spec.id, wx, wz, rot, spec.r, 1400 + attempt)) {
        scattered++;
      }
    }
  }
}

/**
 * Manages all active settlements & monumental discoveries at 0.5m (2x) architectural resolution
 * and 0.25m (4x) micro-voxel furniture, merging each landmark into 1 opaque + 1 emissive mesh
 * while providing fast O(1)-filtered 0.5m collision!
 */
export class DetailedSettlementSystem {
  public readonly group = new THREE.Group();

  private readonly opaqueMaterial: THREE.MeshStandardMaterial;
  private readonly emissiveMaterial: THREE.MeshStandardMaterial;
  private readonly isSoftwareGl: boolean;
  private readonly entries = new Map<string, SettlementVisualEntry>();
  private readonly pendingMap = new Map<string, LandmarkDescriptor>();

  constructor(
    scene: THREE.Scene,
    opaqueMaterial: THREE.MeshStandardMaterial,
    emissiveMaterial: THREE.MeshStandardMaterial,
    isSoftwareGl: boolean
  ) {
    this.opaqueMaterial = opaqueMaterial;
    this.emissiveMaterial = emissiveMaterial;
    this.isSoftwareGl = isSoftwareGl;
    scene.add(this.group);
  }

  public syncLandmarks(
    activeLandmarks: LandmarkDescriptor[],
    worldGen: WorldGenerator,
    focusX = 0,
    focusZ = 0,
    maxBuildNow = Infinity
  ): boolean {
    const activeIds = new Set<string>();
    let changed = false;

    for (let i = 0; i < activeLandmarks.length; i++) {
      const lm = activeLandmarks[i];
      activeIds.add(lm.id);
      if (!this.entries.has(lm.id)) {
        this.pendingMap.set(lm.id, lm);
      }
    }

    // Cancel any queued landmarks that moved back out of range
    for (const id of this.pendingMap.keys()) {
      if (!activeIds.has(id)) {
        this.pendingMap.delete(id);
      }
    }

    // Dispose settlements that streamed out of chunk range cleanly
    for (const [id, entry] of this.entries.entries()) {
      if (!activeIds.has(id)) {
        this.disposeEntry(entry);
        this.entries.delete(id);
        changed = true;
      }
    }

    if (maxBuildNow > 0 && this.pendingMap.size > 0) {
      if (this.stepPending(worldGen, focusX, focusZ, maxBuildNow)) {
        changed = true;
      }
    }

    return changed;
  }

  /**
   * Time-sliced settlement mesh builder: builds up to `maxBuild` pending settlements per frame,
   * prioritizing the closest landmark to the player to eliminate frame spikes when approaching cities.
   */
  public stepPending(
    worldGen: WorldGenerator,
    focusX: number,
    focusZ: number,
    maxBuild = 1
  ): boolean {
    if (this.pendingMap.size === 0 || maxBuild <= 0) return false;
    let builtCount = 0;

    while (builtCount < maxBuild && this.pendingMap.size > 0) {
      let bestLm: LandmarkDescriptor | null = null;
      let bestDistSq = Infinity;
      for (const lm of this.pendingMap.values()) {
        const dx = lm.centerX - focusX;
        const dz = lm.centerZ - focusZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestLm = lm;
        }
      }
      if (!bestLm) break;
      this.pendingMap.delete(bestLm.id);
      if (this.entries.has(bestLm.id)) continue;

      const kingdom =
        worldGen.kingdoms.getKingdomById(bestLm.kingdomId) ??
        worldGen.kingdoms.getKingdomAt(bestLm.centerX, bestLm.centerZ);
      const entry = this.buildSettlementEntry(bestLm, kingdom, worldGen.seed);
      this.entries.set(bestLm.id, entry);
      this.group.add(entry.group);
      builtCount++;
    }

    return builtCount > 0;
  }

  public hasPending(): boolean {
    return this.pendingMap.size > 0;
  }

  public getLoadedLandmarkIds(): Set<string> {
    return new Set(this.entries.keys());
  }

  private buildSettlementEntry(
    lm: LandmarkDescriptor,
    kingdom: KingdomDescriptor,
    worldSeed: number
  ): SettlementVisualEntry {
    const acc = new VoxelMeshAccumulator();
    const colliders: BuildingCollider[] = [];
    const kIdx = kingdom.paletteIdx;
    const baseSeed = worldSeed + lm.seedOffset;

    // 1. Standard settlement buildings (villages, cities, farms)
    for (let i = 0; i < lm.buildings.length; i++) {
      const b = lm.buildings[i];
      const seed = baseSeed + i * 97;
      let vol: VoxelVolume;
      let hasLoft = false;
      let loftFloorY = b.baseY + 5.0;

      if (b.role === 'church') {
        vol = buildProceduralChurchHalfVoxel(b, kingdom);
      } else if (b.role === 'market_stall' || b.role === 'fish_stall') {
        vol = buildStallHalfVoxel(b, kingdom);
      } else {
        const built = buildProceduralBuildingHalfVoxel(b, kingdom);
        vol = built.volume;
        hasLoft = built.hasLoft;
        loftFloorY = built.loftFloorY;
      }

      commitHalfVolume(
        acc,
        colliders,
        vol,
        kIdx,
        seed,
        b.role === 'market_stall' || b.role === 'fish_stall' ? b.baseY + 1.0 : b.baseY + 1.5
      );

      populateBuildingFurniture(acc, b, kingdom, hasLoft, loftFloorY, seed + 31);
    }

    // 2. Monumental 0.5m structures (Castles, City Curtain Walls/Fountain/Lamps, Windmills, Ruins & 4 New Discoveries!)
    if (lm.kind === 'castle') {
      buildCastleMonument(acc, colliders, lm, kingdom, baseSeed);
    } else if (lm.kind === 'ruins') {
      buildRuinsHalfVoxel(acc, colliders, lm, kingdom, baseSeed);
    } else if (lm.kind === 'lighthouse') {
      buildLighthouseHalfVoxel(acc, colliders, lm, kingdom, baseSeed);
    } else if (lm.kind === 'observatory') {
      buildObservatoryHalfVoxel(acc, colliders, lm, kingdom, baseSeed);
    } else if (lm.kind === 'shrine') {
      buildShrineHalfVoxel(acc, colliders, lm, kingdom, baseSeed);
    } else if (lm.kind === 'stone_circle') {
      buildStoneCircleHalfVoxel(acc, colliders, lm, kingdom, baseSeed);
    } else if (lm.kind === 'city') {
      buildCityWallsAndFountain(acc, colliders, lm, kingdom, baseSeed);
    }

    if (lm.windmill) {
      buildWindmillHalfVoxel(acc, colliders, lm.windmill, kingdom, baseSeed + 511);
    }

    // 3. Rich 0.25m Urban & Village Street Props (Shop Signs, Wells, Barrels, Crates, Carts,
    //    Benches, Signposts, Streetlamps, Troughs & Planters — strictly outside doorway corridors!)
    if (lm.kind === 'village' || lm.kind === 'city') {
      populateSettlementStreetProps(acc, lm, kingdom, colliders, baseSeed);
    }

    const { opaqueGeometry, emissiveGeometry } = acc.build();
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.updateMatrix();

    let opaqueMesh: THREE.Mesh | null = null;
    if (opaqueGeometry) {
      opaqueMesh = new THREE.Mesh(opaqueGeometry, this.opaqueMaterial);
      opaqueMesh.castShadow = !this.isSoftwareGl;
      opaqueMesh.receiveShadow = !this.isSoftwareGl;
      opaqueMesh.matrixAutoUpdate = false;
      opaqueMesh.updateMatrix();
      group.add(opaqueMesh);
    }

    let emissiveMesh: THREE.Mesh | null = null;
    if (emissiveGeometry) {
      emissiveMesh = new THREE.Mesh(emissiveGeometry, this.emissiveMaterial);
      emissiveMesh.castShadow = false;
      emissiveMesh.receiveShadow = false;
      emissiveMesh.matrixAutoUpdate = false;
      emissiveMesh.updateMatrix();
      group.add(emissiveMesh);
    }

    return {
      landmarkId: lm.id,
      centerX: lm.centerX,
      centerZ: lm.centerZ,
      radius: lm.radius + 16,
      group,
      opaqueMesh,
      emissiveMesh,
      colliders,
    };
  }

  /**
   * Fast O(1)-filtered 0.5m sub-voxel solid query for player collision, stairs & camera occlusion!
   */
  public isSolidAt(wx: number, wy: number, wz: number): boolean {
    for (const entry of this.entries.values()) {
      const dx = wx - entry.centerX;
      const dz = wz - entry.centerZ;
      if (dx * dx + dz * dz > entry.radius * entry.radius) continue;
      for (const c of entry.colliders) {
        if (
          wx >= c.minX &&
          wx < c.maxX &&
          wy >= c.minY &&
          wy < c.maxY &&
          wz >= c.minZ &&
          wz < c.maxZ
        ) {
          if (c.volume.isSolidAtWorld(wx, wy, wz)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Returns the 0.5m architectural VoxelId at (wx, wy, wz), or VoxelId.AIR if empty.
   */
  public getVoxelAt(wx: number, wy: number, wz: number): VoxelId {
    for (const entry of this.entries.values()) {
      const dx = wx - entry.centerX;
      const dz = wz - entry.centerZ;
      if (dx * dx + dz * dz > entry.radius * entry.radius) continue;
      for (const c of entry.colliders) {
        if (
          wx >= c.minX &&
          wx < c.maxX &&
          wy >= c.minY &&
          wy < c.maxY &&
          wz >= c.minZ &&
          wz < c.maxZ
        ) {
          const id = c.volume.getVoxelAtWorld(wx, wy, wz);
          if (id !== VoxelId.AIR) return id as VoxelId;
        }
      }
    }
    return VoxelId.AIR;
  }

  /**
   * Returns elevated building floor/doorstep top surface Y (in world meters) for NPCs stepping inside homes.
   */
  public getWalkableFloorY(wx: number, wz: number, groundSurfaceY: number): number {
    let bestY = groundSurfaceY;
    for (const entry of this.entries.values()) {
      const dx = wx - entry.centerX;
      const dz = wz - entry.centerZ;
      if (dx * dx + dz * dz > entry.radius * entry.radius) continue;
      for (const c of entry.colliders) {
        if (wx >= c.minX && wx < c.maxX && wz >= c.minZ && wz < c.maxZ) {
          // Sample at vy=0 (0.5m floor/doorstep level) so NPCs step smoothly up onto porches & floors
          if (c.volume.isSolidAtWorld(wx, c.minY + 0.25, wz)) {
            if (c.minY + HV > bestY) bestY = c.minY + HV;
          }
        }
      }
    }
    return bestY;
  }

  private disposeEntry(entry: SettlementVisualEntry): void {
    this.group.remove(entry.group);
    if (entry.opaqueMesh) entry.opaqueMesh.geometry.dispose();
    if (entry.emissiveMesh) entry.emissiveMesh.geometry.dispose();
  }

  public clearAll(): void {
    for (const entry of this.entries.values()) {
      this.disposeEntry(entry);
    }
    this.entries.clear();
    this.pendingMap.clear();
  }

  public dispose(): void {
    this.clearAll();
  }
}
