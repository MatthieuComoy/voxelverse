import * as THREE from 'three';
import {
  BuildingBlueprint,
  KingdomDescriptor,
  LandmarkDescriptor,
  VoxelId,
} from '../types';
import { appendFurniturePrefab, FurniturePrefabId } from './furniturePrefabs';
import { VoxelMeshAccumulator, VoxelVolume } from './voxelVolumeMesher';
import { WorldGenerator } from './worldGen';

const HV = 0.5; // Phase 1 architectural voxel resolution (2x terrain detail!)
const PAD = 3; // 1.5m horizontal margin for eaves, front steps, shutters & porch lanterns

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
 * Builds a single 0.5m (2x) half-voxel standard building (Cottage, Inn, Village Hall,
 * Bakery, Armory, Carpenter, or Barn) with thin 0.5m walls, recessed mullioned windows,
 * protruding sills & kingdom shutters, 0.5m front doorsteps, smooth 45° gable roofs,
 * chimneys, and walkable 0.5m interior staircases on two-story inns/halls!
 */
function buildStandardBuildingHalfVoxel(
  b: BuildingBlueprint,
  kingdom: KingdomDescriptor
): { volume: VoxelVolume; hasLoft: boolean; loftFloorY: number } {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const spanW = halfW * 2 + 1;
  const spanD = halfD * 2 + 1;
  const wHalf = spanW * 2;
  const dHalf = spanD * 2;
  const wallH2 = b.wallHeight * 2;
  const ridgeAlongX = b.width >= b.depth;
  const roofRise = (ridgeAlongX ? halfD : halfW) * 2 + 4;
  const chimneyTopLocal = b.hasChimney
    ? Math.max(wallH2 + roofRise + 3, Math.ceil((b.chimneyPos[1] - b.baseY) * 2) + 2)
    : wallH2 + roofRise + 3;

  const sizeX = wHalf + PAD * 2;
  const sizeZ = dHalf + PAD * 2;
  const sizeY = Math.max(wallH2 + roofRise + 4, chimneyTopLocal + 2);

  const originX = b.x - halfW - PAD * HV;
  const originZ = b.z - halfD - PAD * HV;
  const originY = b.baseY + 1.0; // Sits flush atop 1.0m terrain foundation pad!

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const kTint = kingdom.paletteIdx + 1;

  const xMin = PAD;
  const xMax = PAD + wHalf - 1;
  const zMin = PAD;
  const zMax = PAD + dHalf - 1;
  const midX = Math.floor((xMin + xMax) / 2);
  const midZ = Math.floor((zMin + zMax) / 2);

  const floorMat = b.role === 'armory' || b.role === 'barn' ? VoxelId.COBBLE : VoxelId.PLANK;
  const masonry = b.masonryVoxel;
  const wallMat = b.wallVoxel;
  const trim = b.trimVoxel;
  const roofMat = b.roofVoxel;

  // 1. 0.5m Raised Stone Plinth & Interior Plank/Cobble Floor (vy = 0)
  vol.fillBox(xMin, 0, zMin, xMax, 0, zMax, floorMat);
  for (let x = xMin; x <= xMax; x++) {
    vol.set(x, 0, zMin, masonry);
    vol.set(x, 0, zMax, masonry);
  }
  for (let z = zMin; z <= zMax; z++) {
    vol.set(xMin, 0, z, masonry);
    vol.set(xMax, 0, z, masonry);
  }

  // Wide or standard doorway width in half-voxels (1.5m to 2.5m clear opening!)
  const wideDoor =
    b.role === 'village_hall' ||
    b.role === 'inn' ||
    b.role === 'barn' ||
    b.role === 'armory' ||
    b.role === 'carpenter';
  const doorHalfSpan = wideDoor ? 2 : 1; // 5 half-voxels (2.5m) or 3 half-voxels (1.5m)
  const doorHeight = b.role === 'barn' ? 6 : 5; // 2.5m..3.0m clear headroom

  // 2. Crisp 0.5m Stone Front Doorstep extending 1.0m outside the doorway!
  if (b.facing === 0) {
    vol.fillBox(midX - doorHalfSpan - 1, 0, zMax + 1, midX + doorHalfSpan + 1, 0, zMax + 2, masonry);
  } else if (b.facing === 1) {
    vol.fillBox(midX - doorHalfSpan - 1, 0, zMin - 2, midX + doorHalfSpan + 1, 0, zMin - 1, masonry);
  } else if (b.facing === 2) {
    vol.fillBox(xMax + 1, 0, midZ - doorHalfSpan - 1, xMax + 2, 0, midZ + doorHalfSpan + 1, masonry);
  } else {
    vol.fillBox(xMin - 2, 0, midZ - doorHalfSpan - 1, xMin - 1, 0, midZ + doorHalfSpan + 1, masonry);
  }

  // 3. Thin 0.5m Half-Timber & Masonry Walls (vy = 1..wallH2)
  const isTwoStory = b.stories === 2 && wallH2 >= 12;
  const secondFloorY = 7;

  for (let y = 1; y <= wallH2; y++) {
    for (let x = xMin; x <= xMax; x++) {
      for (let z = zMin; z <= zMax; z++) {
        const isXEdge = x === xMin || x === xMax;
        const isZEdge = z === zMin || z === zMax;
        if (!isXEdge && !isZEdge) continue;

        const isCorner = isXEdge && isZEdge;
        const isDoorOpening =
          ((b.facing === 0 && z === zMax && Math.abs(x - midX) <= doorHalfSpan) ||
            (b.facing === 1 && z === zMin && Math.abs(x - midX) <= doorHalfSpan) ||
            (b.facing === 2 && x === xMax && Math.abs(z - midZ) <= doorHalfSpan) ||
            (b.facing === 3 && x === xMin && Math.abs(z - midZ) <= doorHalfSpan)) &&
          y <= doorHeight;

        if (isDoorOpening) continue;

        // Timber doorframe jambs & lintel
        const isDoorFrame =
          ((b.facing === 0 && z === zMax && Math.abs(x - midX) === doorHalfSpan + 1 && y <= doorHeight + 1) ||
            (b.facing === 1 && z === zMin && Math.abs(x - midX) === doorHalfSpan + 1 && y <= doorHeight + 1) ||
            (b.facing === 2 && x === xMax && Math.abs(z - midZ) === doorHalfSpan + 1 && y <= doorHeight + 1) ||
            (b.facing === 3 && x === xMin && Math.abs(z - midZ) === doorHalfSpan + 1 && y <= doorHeight + 1) ||
            (y === doorHeight + 1 &&
              ((b.facing === 0 && z === zMax && Math.abs(x - midX) <= doorHalfSpan) ||
                (b.facing === 1 && z === zMin && Math.abs(x - midX) <= doorHalfSpan) ||
                (b.facing === 2 && x === xMax && Math.abs(z - midZ) <= doorHalfSpan) ||
                (b.facing === 3 && x === xMin && Math.abs(z - midZ) <= doorHalfSpan))));

        const isHalfTimberStud =
          (isZEdge && (x - xMin) % 4 === 0) || (isXEdge && (z - zMin) % 4 === 0);

        if (isCorner || isDoorFrame || y === wallH2 || (isTwoStory && y === secondFloorY)) {
          vol.set(x, y, z, trim);
        } else if (y === 1 || (y === 2 && (b.role === 'village_hall' || b.role === 'inn' || b.role === 'armory'))) {
          vol.set(x, y, z, masonry);
        } else if (isHalfTimberStud && y >= 2) {
          vol.set(x, y, z, trim);
        } else {
          vol.set(x, y, z, wallMat);
        }
      }
    }
  }

  // 4. Protruding Doorway Rain-Hood Awning & Glowing Warm Porch Lantern!
  const addDoorPorchAccent = () => {
    const hoodY = doorHeight + 1;
    if (b.facing === 0) {
      vol.fillBox(midX - doorHalfSpan - 1, hoodY, zMax + 1, midX + doorHalfSpan + 1, hoodY, zMax + 1, trim);
      vol.set(midX + doorHalfSpan + 1, doorHeight, zMax + 1, trim);
      vol.set(midX + doorHalfSpan + 1, doorHeight - 1, zMax + 1, VoxelId.LANTERN);
      if (b.role === 'inn') vol.set(midX - doorHalfSpan - 1, doorHeight - 1, zMax + 1, VoxelId.INN_SIGN);
    } else if (b.facing === 1) {
      vol.fillBox(midX - doorHalfSpan - 1, hoodY, zMin - 1, midX + doorHalfSpan + 1, hoodY, zMin - 1, trim);
      vol.set(midX - doorHalfSpan - 1, doorHeight, zMin - 1, trim);
      vol.set(midX - doorHalfSpan - 1, doorHeight - 1, zMin - 1, VoxelId.LANTERN);
      if (b.role === 'inn') vol.set(midX + doorHalfSpan + 1, doorHeight - 1, zMin - 1, VoxelId.INN_SIGN);
    } else if (b.facing === 2) {
      vol.fillBox(xMax + 1, hoodY, midZ - doorHalfSpan - 1, xMax + 1, hoodY, midZ + doorHalfSpan + 1, trim);
      vol.set(xMax + 1, doorHeight, midZ - doorHalfSpan - 1, trim);
      vol.set(xMax + 1, doorHeight - 1, midZ - doorHalfSpan - 1, VoxelId.LANTERN);
      if (b.role === 'inn') vol.set(xMax + 1, doorHeight - 1, midZ + doorHalfSpan + 1, VoxelId.INN_SIGN);
    } else {
      vol.fillBox(xMin - 1, hoodY, midZ - doorHalfSpan - 1, xMin - 1, hoodY, midZ + doorHalfSpan + 1, trim);
      vol.set(xMin - 1, doorHeight, midZ + doorHalfSpan + 1, trim);
      vol.set(xMin - 1, doorHeight - 1, midZ + doorHalfSpan + 1, VoxelId.LANTERN);
      if (b.role === 'inn') vol.set(xMin - 1, doorHeight - 1, midZ - doorHalfSpan - 1, VoxelId.INN_SIGN);
    }
  };
  addDoorPorchAccent();

  // 5. Recessed Mullioned Glowing Windows with Protruding Sills & Kingdom-Tinted Shutters!
  if (b.role !== 'barn') {
    const windowRows = isTwoStory ? [3, 9] : [3];
    const carveWindowZ = (zWall: number, outDirZ: number, cx: number, wy: number) => {
      if (cx - 2 <= xMin || cx + 2 >= xMax) return;
      // Glowing recessed window pane (2x2 half-voxels = 1.0m x 1.0m)
      vol.fillBox(cx, wy, zWall, cx + 1, wy + 1, zWall, VoxelId.WINDOW_LIT);
      // Protruding timber sill below & lintel above
      vol.fillBox(cx - 1, wy - 1, zWall + outDirZ, cx + 2, wy - 1, zWall + outDirZ, trim);
      vol.fillBox(cx, wy + 2, zWall + outDirZ, cx + 1, wy + 2, zWall + outDirZ, trim);
      // Flanking open kingdom-colored wooden shutters!
      vol.fillBox(cx - 1, wy, zWall + outDirZ, cx - 1, wy + 1, zWall + outDirZ, VoxelId.BANNER_PRIMARY, kTint);
      vol.fillBox(cx + 2, wy, zWall + outDirZ, cx + 2, wy + 1, zWall + outDirZ, VoxelId.BANNER_PRIMARY, kTint);
    };

    const carveWindowX = (xWall: number, outDirX: number, cz: number, wy: number) => {
      if (cz - 2 <= zMin || cz + 2 >= zMax) return;
      vol.fillBox(xWall, wy, cz, xWall, wy + 1, cz + 1, VoxelId.WINDOW_LIT);
      vol.fillBox(xWall + outDirX, wy - 1, cz - 1, xWall + outDirX, wy - 1, cz + 2, trim);
      vol.fillBox(xWall + outDirX, wy + 2, cz, xWall + outDirX, wy + 2, cz + 1, trim);
      vol.fillBox(xWall + outDirX, wy, cz - 1, xWall + outDirX, wy + 1, cz - 1, VoxelId.BANNER_PRIMARY, kTint);
      vol.fillBox(xWall + outDirX, wy, cz + 2, xWall + outDirX, wy + 1, cz + 2, VoxelId.BANNER_PRIMARY, kTint);
    };

    const xOffsets = wHalf >= 18 ? [midX - 5, midX + 3] : [midX - 1];
    const zOffsets = dHalf >= 18 ? [midZ - 5, midZ + 3] : [midZ - 1];

    for (const wy of windowRows) {
      if (wy + 2 >= wallH2) continue;
      // +Z wall
      if (b.facing !== 0 || wy >= 8) {
        for (const cx of xOffsets) carveWindowZ(zMax, 1, cx, wy);
      } else if (wHalf >= 16) {
        carveWindowZ(zMax, 1, xMin + 2, wy);
        carveWindowZ(zMax, 1, xMax - 3, wy);
      }
      // -Z wall
      if (b.facing !== 1 || wy >= 8) {
        for (const cx of xOffsets) carveWindowZ(zMin, -1, cx, wy);
      } else if (wHalf >= 16) {
        carveWindowZ(zMin, -1, xMin + 2, wy);
        carveWindowZ(zMin, -1, xMax - 3, wy);
      }
      // +X wall
      if (b.facing !== 2 || wy >= 8) {
        for (const cz of zOffsets) carveWindowX(xMax, 1, cz, wy);
      } else if (dHalf >= 16) {
        carveWindowX(xMax, 1, zMin + 2, wy);
        carveWindowX(xMax, 1, zMax - 3, wy);
      }
      // -X wall
      if (b.facing !== 3 || wy >= 8) {
        for (const cz of zOffsets) carveWindowX(xMin, -1, cz, wy);
      } else if (dHalf >= 16) {
        carveWindowX(xMin, -1, zMin + 2, wy);
        carveWindowX(xMin, -1, zMax - 3, wy);
      }
    }
  }

  // 6. Two-Story Interior Wooden Loft & Walkable 0.5m Staircase (Inns & Village Halls!)
  let hasLoft = false;
  const loftFloorY = originY + (secondFloorY + 1) * HV;
  if (isTwoStory && wHalf >= 14 && dHalf >= 14 && (b.role === 'inn' || b.role === 'village_hall')) {
    hasLoft = true;
    const basis = getFacingBasis(b.facing);
    // Loft occupies the back half (away from doorway), leaving a soaring front foyer + stair well
    const backZ0 = b.facing === 0 ? zMin + 1 : b.facing === 1 ? midZ + 1 : zMin + 1;
    const backZ1 = b.facing === 0 ? midZ - 1 : b.facing === 1 ? zMax - 1 : zMax - 1;
    const backX0 = b.facing === 2 ? xMin + 1 : b.facing === 3 ? midX + 1 : xMin + 1;
    const backX1 = b.facing === 2 ? midX - 1 : b.facing === 3 ? xMax - 1 : xMax - 1;

    vol.fillBox(backX0, secondFloorY, backZ0, backX1, secondFloorY, backZ1, VoxelId.PLANK);

    // Timber balcony railing along the open overlook edge
    if (b.facing === 0) {
      vol.fillBox(xMin + 1, secondFloorY + 1, midZ - 1, xMax - 4, secondFloorY + 1, midZ - 1, trim);
    } else if (b.facing === 1) {
      vol.fillBox(xMin + 4, secondFloorY + 1, midZ + 1, xMax - 1, secondFloorY + 1, midZ + 1, trim);
    } else if (b.facing === 2) {
      vol.fillBox(midX - 1, secondFloorY + 1, zMin + 4, midX - 1, secondFloorY + 1, zMax - 1, trim);
    } else {
      vol.fillBox(midX + 1, secondFloorY + 1, zMin + 1, midX + 1, secondFloorY + 1, zMax - 4, trim);
    }

    // Walkable 0.5m-per-step wooden staircase hugging the right interior wall (width = 2 half-voxels = 1.0m!)
    for (let step = 1; step <= secondFloorY; step++) {
      // Advance 1 half-voxel toward back wall per 0.5m step up
      const progress = step - 1;
      if (b.facing === 0) {
        const sz = midZ + (secondFloorY - 1) - progress;
        if (sz < zMax) {
          vol.fillBox(xMax - 2, step, sz, xMax - 1, step, sz, VoxelId.PLANK);
          if (step > 1) vol.fillBox(xMax - 2, step - 1, sz, xMax - 1, step - 1, sz, trim);
        }
      } else if (b.facing === 1) {
        const sz = midZ - (secondFloorY - 1) + progress;
        if (sz > zMin) {
          vol.fillBox(xMin + 1, step, sz, xMin + 2, step, sz, VoxelId.PLANK);
          if (step > 1) vol.fillBox(xMin + 1, step - 1, sz, xMin + 2, step - 1, sz, trim);
        }
      } else if (b.facing === 2) {
        const sx = midX + (secondFloorY - 1) - progress;
        if (sx < xMax) {
          vol.fillBox(sx, step, zMin + 1, sx, step, zMin + 2, VoxelId.PLANK);
          if (step > 1) vol.fillBox(sx, step - 1, zMin + 1, sx, step - 1, zMin + 2, trim);
        }
      } else {
        const sx = midX - (secondFloorY - 1) + progress;
        if (sx > xMin) {
          vol.fillBox(sx, step, zMax - 2, sx, step, zMax - 1, VoxelId.PLANK);
          if (step > 1) vol.fillBox(sx, step - 1, zMax - 2, sx, step - 1, zMax - 1, trim);
        }
      }
    }
    void basis;
  }

  // 7. Exposed Interior Ceiling Beams + Hanging Warm Chandelier Lantern
  vol.set(midX, wallH2 - 1, midZ, trim);
  vol.set(midX, wallH2 - 2, midZ, VoxelId.LANTERN);

  // 8. Smooth 45° 0.5m Stepped Pitched Gable Roof with Overhanging Eaves & Timber Ridge!
  const overhang = 2; // 1.0m overhanging eaves!
  if (ridgeAlongX) {
    const startZ0 = zMin - overhang;
    const startZ1 = zMax + overhang;
    const maxLayers = Math.ceil((startZ1 - startZ0) / 2) + 1;
    for (let layer = 0; layer <= maxLayers; layer++) {
      const ry = wallH2 + layer;
      if (ry >= sizeY - 1) break;
      const lz0 = startZ0 + layer;
      const lz1 = startZ1 - layer;
      if (lz0 > lz1) break;

      const isRidge = lz1 - lz0 <= 1;
      for (let x = xMin - overhang; x <= xMax + overhang; x++) {
        const isBargeboard = x === xMin - overhang || x === xMax + overhang;
        const slopeMat = isRidge ? trim : isBargeboard ? trim : roofMat;
        vol.set(x, ry, lz0, slopeMat);
        vol.set(x, ry, lz1, slopeMat);
        // Solid gable triangles at wall ends
        if ((x === xMin || x === xMax) && !isRidge) {
          for (let z = lz0 + 1; z < lz1; z++) {
            const isGableStud = (z - midZ) % 3 === 0;
            vol.set(x, ry, z, isGableStud ? trim : wallMat);
          }
        }
      }
    }
  } else {
    const startX0 = xMin - overhang;
    const startX1 = xMax + overhang;
    const maxLayers = Math.ceil((startX1 - startX0) / 2) + 1;
    for (let layer = 0; layer <= maxLayers; layer++) {
      const ry = wallH2 + layer;
      if (ry >= sizeY - 1) break;
      const lx0 = startX0 + layer;
      const lx1 = startX1 - layer;
      if (lx0 > lx1) break;

      const isRidge = lx1 - lx0 <= 1;
      for (let z = zMin - overhang; z <= zMax + overhang; z++) {
        const isBargeboard = z === zMin - overhang || z === zMax + overhang;
        const slopeMat = isRidge ? trim : isBargeboard ? trim : roofMat;
        vol.set(lx0, ry, z, slopeMat);
        vol.set(lx1, ry, z, slopeMat);
        if ((z === zMin || z === zMax) && !isRidge) {
          for (let x = lx0 + 1; x < lx1; x++) {
            const isGableStud = (x - midX) % 3 === 0;
            vol.set(x, ry, z, isGableStud ? trim : wallMat);
          }
        }
      }
    }
  }

  // 9. Detailed 2x2 Half-Voxel Brick Chimney Stack with Stepped Crown!
  if (b.hasChimney) {
    const chX = Math.floor((b.chimneyPos[0] - originX) / HV);
    const chZ = Math.floor((b.chimneyPos[2] - originZ) / HV);
    const chTop = Math.min(sizeY - 2, Math.max(wallH2 + 6, Math.floor((b.chimneyPos[1] - originY) / HV)));
    vol.fillBox(chX, 1, chZ, chX + 1, chTop, chZ + 1, VoxelId.BRICK_CHIMNEY);
    // Decorative stepped stone/brick crown cap
    vol.fillBox(chX, chTop + 1, chZ, chX + 1, chTop + 1, chZ + 1, masonry);
  }

  // 10. Exterior Kingdom Wall Banners flanking Village Hall, Inn & Armory entrances
  if (b.role === 'village_hall' || b.role === 'inn' || b.role === 'armory') {
    const banY0 = Math.max(3, doorHeight - 2);
    const banY1 = doorHeight;
    if (b.facing === 0) {
      vol.fillBox(midX - doorHalfSpan - 2, banY0, zMax + 1, midX - doorHalfSpan - 2, banY1, zMax + 1, VoxelId.BANNER_PRIMARY, kTint);
      vol.set(midX - doorHalfSpan - 2, banY0, zMax + 1, VoxelId.BANNER_SECONDARY, kTint);
    } else if (b.facing === 1) {
      vol.fillBox(midX + doorHalfSpan + 2, banY0, zMin - 1, midX + doorHalfSpan + 2, banY1, zMin - 1, VoxelId.BANNER_PRIMARY, kTint);
      vol.set(midX + doorHalfSpan + 2, banY0, zMin - 1, VoxelId.BANNER_SECONDARY, kTint);
    } else if (b.facing === 2) {
      vol.fillBox(xMax + 1, banY0, midZ + doorHalfSpan + 2, xMax + 1, banY1, midZ + doorHalfSpan + 2, VoxelId.BANNER_PRIMARY, kTint);
      vol.set(xMax + 1, banY0, midZ + doorHalfSpan + 2, VoxelId.BANNER_SECONDARY, kTint);
    } else {
      vol.fillBox(xMin - 1, banY0, midZ - doorHalfSpan - 2, xMin - 1, banY1, midZ - doorHalfSpan - 2, VoxelId.BANNER_PRIMARY, kTint);
      vol.set(xMin - 1, banY0, midZ - doorHalfSpan - 2, VoxelId.BANNER_SECONDARY, kTint);
    }
  }

  return { volume: vol, hasLoft, loftFloorY };
}

/**
 * Builds a soaring 0.5m (2x) French countryside stone Church (Église) with exterior buttresses,
 * recessed stained-glass lancets, rose window, wide stone steps, arched belfry with golden bell,
 * and finely tapered 0.5m spire!
 */
function buildChurchHalfVoxel(b: BuildingBlueprint, kingdom: KingdomDescriptor): VoxelVolume {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const wHalf = (halfW * 2 + 1) * 2;
  const dHalf = (halfD * 2 + 1) * 2;
  const wallH2 = b.wallHeight * 2;
  const ns = b.facing === 0 || b.facing === 1;

  const sizeX = wHalf + PAD * 2;
  const sizeZ = dHalf + PAD * 2;
  const sizeY = 58; // 29m soaring steeple!

  const originX = b.x - halfW - PAD * HV;
  const originZ = b.z - halfD - PAD * HV;
  const originY = b.baseY + 1.0;

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const masonry = kingdom.theme.masonry;
  const plaster = kingdom.theme.wallPlaster;
  const spireMat = b.roofVoxel;
  const trim = kingdom.theme.trimWood;

  const xMin = PAD;
  const xMax = PAD + wHalf - 1;
  const zMin = PAD;
  const zMax = PAD + dHalf - 1;
  const midX = Math.floor((xMin + xMax) / 2);
  const midZ = Math.floor((zMin + zMax) / 2);

  // 1. 0.5m Checkered Stone & Cobble Nave Floor + Wide Front Entrance Steps
  for (let x = xMin; x <= xMax; x++) {
    for (let z = zMin; z <= zMax; z++) {
      const check = ((x >> 1) + (z >> 1)) % 2 === 0;
      vol.set(x, 0, z, check ? VoxelId.COBBLE : masonry);
    }
  }
  if (b.facing === 0) vol.fillBox(midX - 3, 0, zMax + 1, midX + 3, 0, zMax + 2, masonry);
  else if (b.facing === 1) vol.fillBox(midX - 3, 0, zMin - 2, midX + 3, 0, zMin - 1, masonry);
  else if (b.facing === 2) vol.fillBox(xMax + 1, 0, midZ - 3, xMax + 2, 0, midZ + 3, masonry);
  else vol.fillBox(xMin - 2, 0, midZ - 3, xMin - 1, 0, midZ + 3, masonry);

  // 2. Stone Nave Walls with Recessed Arched Doorway, Stained-Glass Lancets & Rose Window
  for (let y = 1; y <= wallH2; y++) {
    for (let x = xMin; x <= xMax; x++) {
      for (let z = zMin; z <= zMax; z++) {
        const isXEdge = x === xMin || x === xMax;
        const isZEdge = z === zMin || z === zMax;
        if (!isXEdge && !isZEdge) continue;
        const isCorner = isXEdge && isZEdge;

        const doorDelta = ns ? Math.abs(x - midX) : Math.abs(z - midZ);
        const isDoorWall =
          (b.facing === 0 && z === zMax) ||
          (b.facing === 1 && z === zMin) ||
          (b.facing === 2 && x === xMax) ||
          (b.facing === 3 && x === xMin);

        if (isDoorWall && ((doorDelta <= 2 && y <= 6) || (doorDelta <= 1 && y === 7))) {
          continue;
        }

        const isSideLancet =
          y >= 3 &&
          y <= wallH2 - 2 &&
          !isCorner &&
          !isDoorWall &&
          (ns
            ? isXEdge && Math.abs(z - midZ) <= 8 && (z - zMin) % 5 >= 2 && (z - zMin) % 5 <= 3
            : isZEdge && Math.abs(x - midX) <= 8 && (x - xMin) % 5 >= 2 && (x - xMin) % 5 <= 3);

        const isRoseWindow =
          !isDoorWall &&
          y >= 5 &&
          y <= 8 &&
          (ns ? isZEdge && Math.abs(x - midX) <= 1 : isXEdge && Math.abs(z - midZ) <= 1);

        if (isSideLancet || isRoseWindow) {
          vol.set(x, y, z, VoxelId.STAINED_GLASS);
        } else if (isCorner || y <= 2 || y === wallH2) {
          vol.set(x, y, z, masonry);
        } else {
          vol.set(x, y, z, plaster);
        }
      }
    }
  }

  // Exterior 0.5m Stone Buttresses along Nave flanks for unmistakable medieval depth!
  if (ns) {
    for (let z = zMin + 1; z <= zMax - 1; z += 5) {
      vol.fillBox(xMin - 1, 0, z, xMin - 1, wallH2 - 3, z, masonry);
      vol.fillBox(xMax + 1, 0, z, xMax + 1, wallH2 - 3, z, masonry);
    }
  } else {
    for (let x = xMin + 1; x <= xMax - 1; x += 5) {
      vol.fillBox(x, 0, zMin - 1, x, wallH2 - 3, zMin - 1, masonry);
      vol.fillBox(x, 0, zMax + 1, x, wallH2 - 3, zMax + 1, masonry);
    }
  }

  // 3. Smooth 45° 0.5m Pitched Nave Roof
  const overhang = 2;
  if (ns) {
    const startX0 = xMin - overhang;
    const startX1 = xMax + overhang;
    const maxL = Math.ceil((startX1 - startX0) / 2) + 1;
    for (let layer = 0; layer <= maxL; layer++) {
      const ry = wallH2 + layer;
      const lx0 = startX0 + layer;
      const lx1 = startX1 - layer;
      if (lx0 > lx1) break;
      for (let z = zMin - overhang; z <= zMax + overhang; z++) {
        vol.set(lx0, ry, z, spireMat);
        vol.set(lx1, ry, z, spireMat);
        if ((z === zMin || z === zMax) && lx1 - lx0 > 1) {
          for (let x = lx0 + 1; x < lx1; x++) vol.set(x, ry, z, masonry);
        }
      }
    }
  } else {
    const startZ0 = zMin - overhang;
    const startZ1 = zMax + overhang;
    const maxL = Math.ceil((startZ1 - startZ0) / 2) + 1;
    for (let layer = 0; layer <= maxL; layer++) {
      const ry = wallH2 + layer;
      const lz0 = startZ0 + layer;
      const lz1 = startZ1 - layer;
      if (lz0 > lz1) break;
      for (let x = xMin - overhang; x <= xMax + overhang; x++) {
        vol.set(x, ry, lz0, spireMat);
        vol.set(x, ry, lz1, spireMat);
        if ((x === xMin || x === xMax) && lz1 - lz0 > 1) {
          for (let z = lz0 + 1; z < lz1; z++) vol.set(x, ry, z, masonry);
        }
      }
    }
  }

  // 4. Soaring 0.5m Bell Tower (Clocher) with Clock Faces, Arched Belfry, Bronze Bell & Tapered Spire!
  const towerOff = 6; // 3m forward toward entrance
  const tx = midX + (b.facing === 2 ? towerOff : b.facing === 3 ? -towerOff : 0);
  const tz = midZ + (b.facing === 0 ? towerOff : b.facing === 1 ? -towerOff : 0);
  const tHalf = 4; // 4.5m square stone bell tower

  for (let ty = wallH2 + 1; ty <= 34; ty++) {
    for (let dx = -tHalf; dx <= tHalf; dx++) {
      for (let dz = -tHalf; dz <= tHalf; dz++) {
        const isEdge = Math.abs(dx) === tHalf || Math.abs(dz) === tHalf;
        const isCorner = Math.abs(dx) === tHalf && Math.abs(dz) === tHalf;
        if (!isEdge) {
          vol.set(tx + dx, ty, tz + dz, VoxelId.AIR);
          continue;
        }
        const isBelfry =
          ty >= 26 &&
          ty <= 31 &&
          !isCorner &&
          (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) &&
          !(ty === 31 && (Math.abs(dx) === 1 || Math.abs(dz) === 1));
        const isClock = ty >= 21 && ty <= 22 && !isCorner && (Math.abs(dx) <= 1 || Math.abs(dz) <= 1);
        if (isBelfry) continue;
        if (isClock) {
          vol.set(tx + dx, ty, tz + dz, VoxelId.WINDOW_LIT);
        } else {
          vol.set(tx + dx, ty, tz + dz, isCorner || ty === 34 || ty === 24 ? masonry : plaster);
        }
      }
    }
  }

  // Hanging Golden Bronze Bell inside the open belfry!
  vol.fillBox(tx - 1, 32, tz, tx + 1, 32, tz, trim);
  vol.fillBox(tx - 1, 28, tz - 1, tx + 1, 30, tz + 1, VoxelId.BANNER_GOLD);
  vol.set(tx, 31, tz, VoxelId.BANNER_GOLD);

  // Finely Tapered 0.5m Octagonal Spire (ty = 35..52) + Golden Cross Crown!
  for (let sy = 0; sy < 17; sy++) {
    const ty = 35 + sy;
    const rad = Math.max(0, 4 - Math.floor(sy / 4));
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        if (rad >= 2 && Math.abs(dx) === rad && Math.abs(dz) === rad) continue;
        vol.set(tx + dx, ty, tz + dz, spireMat);
      }
    }
  }
  vol.fillBox(tx, 52, tz, tx, 56, tz, VoxelId.BANNER_GOLD);
  vol.fillBox(tx - 1, 54, tz, tx + 1, 54, tz, VoxelId.BANNER_GOLD);

  // Hanging interior nave chandelier
  vol.set(midX, wallH2 - 1, midZ, trim);
  vol.set(midX, wallH2 - 2, midZ, VoxelId.LANTERN);

  return vol;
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
  // Top timber crossbeam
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
        vol.set(x, 5, z, mat, tint); // Cute scalloped cloth fringe!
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

  if (b.role === 'inn') {
    // Grand cozy tavern downstairs
    place('hearth_fireplace', -1.4, halfBack - 0.55, basis.frontRot);
    place('bookshelf', 1.4, halfBack - 0.4, basis.frontRot);
    place('woven_rug', 0, 0.2, basis.frontRot);
    place('tavern_table', -1.65, -0.3, basis.frontRot);
    place('bench', -1.65, -1.25, basis.frontRot);
    place('bench', -1.65, 0.65, basis.backRot);
    place('barrel_cluster', -halfRight + 0.75, halfBack - 0.85, basis.frontRot);
    // Exterior flower planters flanking the inn porch!
    place('flower_planter', -2.2, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
    place('flower_planter', 2.2, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);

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
    place('woven_rug', 0, 0.1, basis.frontRot);
    place('tavern_table', -0.4, 0.2, basis.frontRot);
    place('chair', -0.4, 1.2, basis.frontRot);
    place('bench', -0.4, -0.85, basis.backRot);
    place('bookshelf', -halfRight + 0.55, 0.4, basis.rightRot);
    if (hasLoft) {
      place('bookshelf', -1.2, halfBack - 0.45, basis.frontRot, loftFloorY);
      place('dining_table', 0.2, halfBack - 1.4, basis.frontRot, loftFloorY);
    }
    return;
  }

  if (b.role === 'bakery') {
    place('bakery_oven', 0, halfBack - 0.8, basis.frontRot);
    place('bread_rack', -halfRight + 0.85, 0.4, basis.rightRot);
    place('dining_table', halfRight - 1.05, 0.2, basis.frontRot);
    place('barrel_cluster', -halfRight + 0.8, -halfBack + 1.1, basis.frontRot);
    place('flower_planter', -1.7, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
    return;
  }

  if (b.role === 'armory') {
    place('blacksmith_forge', 0, halfBack - 0.85, basis.frontRot);
    place('anvil_station', -0.8, -0.2, basis.frontRot);
    place('barrel_cluster', halfRight - 0.8, halfBack - 0.8, basis.frontRot);
    place('carpenter_bench', halfRight - 0.9, -0.8, basis.leftRot);
    return;
  }

  if (b.role === 'carpenter') {
    place('carpenter_bench', 0, halfBack - 1.1, basis.frontRot);
    place('barrel_cluster', -halfRight + 0.8, halfBack - 0.8, basis.frontRot);
    place('chair', halfRight - 0.9, -0.3, basis.leftRot);
    place('barrel_cluster', halfRight - 0.8, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
    return;
  }

  if (b.role === 'barn') {
    place('barrel_cluster', -halfRight + 0.9, halfBack - 0.9, basis.frontRot);
    place('barrel_cluster', halfRight - 0.9, halfBack - 0.9, basis.frontRot);
    place('carpenter_bench', 0, halfBack - 1.0, basis.frontRot);
    return;
  }

  // Standard cozy Cottage (NPC Home!)
  place('woven_rug', 0, 0.1, basis.frontRot);
  place('hearth_fireplace', 0, halfBack - 0.55, basis.frontRot);
  place('bed', -halfRight + 1.0, halfBack - 1.2, basis.frontRot);
  place('dining_table', halfRight - 1.1, 0.0, basis.frontRot);
  place('chair', halfRight - 1.1, -0.85, basis.backRot);
  if (halfRight >= 2.2) {
    place('bookshelf', -halfRight + 0.55, -0.4, basis.rightRot);
  }
  place('flower_planter', -1.5, -halfBack - 0.95, basis.frontRot, b.baseY + 1.0);
}

/**
 * Manages all active settlements' 0.5m (2x) detailed buildings and 0.25m (4x) micro-voxel furniture,
 * merging each settlement into 1 opaque + 1 emissive mesh while providing O(1) 0.5m collision!
 */
export class DetailedSettlementSystem {
  public readonly group = new THREE.Group();

  private readonly opaqueMaterial: THREE.MeshStandardMaterial;
  private readonly emissiveMaterial: THREE.MeshStandardMaterial;
  private readonly isSoftwareGl: boolean;
  private readonly entries = new Map<string, SettlementVisualEntry>();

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

  public syncLandmarks(activeLandmarks: LandmarkDescriptor[], worldGen: WorldGenerator): void {
    const activeIds = new Set<string>();

    for (const lm of activeLandmarks) {
      if (lm.buildings.length === 0) continue;
      activeIds.add(lm.id);
      if (this.entries.has(lm.id)) continue;

      const kingdom =
        worldGen.kingdoms.getKingdomById(lm.kingdomId) ??
        worldGen.kingdoms.getKingdomAt(lm.centerX, lm.centerZ);
      const entry = this.buildSettlementEntry(lm, kingdom, worldGen.seed);
      this.entries.set(lm.id, entry);
      this.group.add(entry.group);
    }

    // Dispose settlements that streamed out of chunk range cleanly
    for (const [id, entry] of this.entries.entries()) {
      if (!activeIds.has(id)) {
        this.disposeEntry(entry);
        this.entries.delete(id);
      }
    }
  }

  private buildSettlementEntry(
    lm: LandmarkDescriptor,
    kingdom: KingdomDescriptor,
    worldSeed: number
  ): SettlementVisualEntry {
    const acc = new VoxelMeshAccumulator();
    const colliders: BuildingCollider[] = [];
    const kIdx = kingdom.paletteIdx;

    for (let i = 0; i < lm.buildings.length; i++) {
      const b = lm.buildings[i];
      const seed = worldSeed + lm.seedOffset + i * 97;
      let vol: VoxelVolume;
      let hasLoft = false;
      let loftFloorY = b.baseY + 5.0;

      if (b.role === 'church') {
        vol = buildChurchHalfVoxel(b, kingdom);
      } else if (b.role === 'market_stall' || b.role === 'fish_stall') {
        vol = buildStallHalfVoxel(b, kingdom);
      } else {
        const built = buildStandardBuildingHalfVoxel(b, kingdom);
        vol = built.volume;
        hasLoft = built.hasLoft;
        loftFloorY = built.loftFloorY;
      }

      acc.appendVolume(vol, {
        kingdomPaletteIdx: kIdx,
        seed,
        cullBottomAtZero: true,
      });

      populateBuildingFurniture(acc, b, kingdom, hasLoft, loftFloorY, seed + 31);

      colliders.push({
        minX: vol.originX,
        maxX: vol.originX + vol.sizeX * vol.voxelSize,
        minY: vol.originY,
        maxY: vol.originY + vol.sizeY * vol.voxelSize,
        minZ: vol.originZ,
        maxZ: vol.originZ + vol.sizeZ * vol.voxelSize,
        floorY: b.role === 'market_stall' || b.role === 'fish_stall' ? b.baseY + 1.0 : b.baseY + 1.5,
        volume: vol,
      });
    }

    // Cozy 0.25m Plaza Stone Well & Timber Benches in Villages, or Fountain Benches & Planters in Cities!
    if (lm.kind === 'village') {
      const wellX = lm.centerX + 0.5;
      const wellZ = lm.centerZ + 0.5;
      const clearOfBuildings = !colliders.some(
        (c) => wellX >= c.minX - 1.5 && wellX <= c.maxX + 1.5 && wellZ >= c.minZ - 1.5 && wellZ <= c.maxZ + 1.5
      );
      if (clearOfBuildings) {
        appendFurniturePrefab(acc, 'stone_well', wellX, lm.baseY + 1.0, wellZ, 0, kIdx, worldSeed + lm.seedOffset);
        appendFurniturePrefab(acc, 'bench', wellX - 2.6, lm.baseY + 1.0, wellZ, 3, kIdx, worldSeed + 7);
        appendFurniturePrefab(acc, 'bench', wellX + 2.6, lm.baseY + 1.0, wellZ, 1, kIdx, worldSeed + 13);
      }
    } else if (lm.kind === 'city') {
      const fx = lm.centerX + 0.5;
      const fz = lm.centerZ + 0.5;
      appendFurniturePrefab(acc, 'bench', fx, lm.baseY + 1.0, fz + 4.8, 0, kIdx, worldSeed + 17);
      appendFurniturePrefab(acc, 'bench', fx, lm.baseY + 1.0, fz - 4.8, 2, kIdx, worldSeed + 23);
      appendFurniturePrefab(acc, 'bench', fx + 4.8, lm.baseY + 1.0, fz, 3, kIdx, worldSeed + 29);
      appendFurniturePrefab(acc, 'bench', fx - 4.8, lm.baseY + 1.0, fz, 1, kIdx, worldSeed + 37);
      appendFurniturePrefab(acc, 'flower_planter', fx + 3.8, lm.baseY + 1.0, fz + 3.8, 0, kIdx, worldSeed + 41);
      appendFurniturePrefab(acc, 'flower_planter', fx - 3.8, lm.baseY + 1.0, fz - 3.8, 2, kIdx, worldSeed + 43);
    }

    const { opaqueGeometry, emissiveGeometry } = acc.build();
    const group = new THREE.Group();

    let opaqueMesh: THREE.Mesh | null = null;
    if (opaqueGeometry) {
      opaqueMesh = new THREE.Mesh(opaqueGeometry, this.opaqueMaterial);
      opaqueMesh.castShadow = !this.isSoftwareGl;
      opaqueMesh.receiveShadow = !this.isSoftwareGl;
      group.add(opaqueMesh);
    }

    let emissiveMesh: THREE.Mesh | null = null;
    if (emissiveGeometry) {
      emissiveMesh = new THREE.Mesh(emissiveGeometry, this.emissiveMaterial);
      emissiveMesh.castShadow = false;
      emissiveMesh.receiveShadow = false;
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
  }

  public dispose(): void {
    this.clearAll();
  }
}
