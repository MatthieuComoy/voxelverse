import { CHUNK_SIZE, SEA_LEVEL } from '../constants';
import {
  BuildingBlueprint,
  CropFieldBlueprint,
  FlagPoleBlueprint,
  HarborPierBlueprint,
  KingdomDescriptor,
  LandmarkDescriptor,
  VoxelId,
  WindmillBlueprint,
} from '../types';
import { stampBiomePoiIntoChunk } from './biomePoiStamper';
import { sampleFlagVoxel } from './kingdoms';
import { hash2D, hash3D } from './noise';

export type PlaceVoxelFn = (
  wx: number,
  y: number,
  wz: number,
  id: VoxelId,
  tintByte?: number
) => void;
export type SampleHeightFn = (wx: number, wz: number) => number;

export function stampLandmarkIntoChunk(
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlaceVoxelFn,
  sampleHeight: SampleHeightFn,
  getExisting?: (wx: number, y: number, wz: number) => VoxelId
): void {
  const kTint = kingdom.paletteIdx + 1;

  if (lm.kind === 'castle') {
    stampCastle(lm, kingdom, chunkBaseX, chunkBaseZ, seed, place);
    for (const fp of lm.flagPoles) {
      stampFlagPole(fp, kingdom, chunkBaseX, chunkBaseZ, place);
    }
    return;
  }
  if (lm.kind === 'ruins') {
    stampRuins(lm, chunkBaseX, chunkBaseZ, seed, place);
    return;
  }
  if (lm.kind === 'biome_poi') {
    stampBiomePoiIntoChunk(lm, kingdom, chunkBaseX, chunkBaseZ, seed, place, getExisting);
    return;
  }
  if (
    lm.kind === 'lighthouse' ||
    lm.kind === 'observatory' ||
    lm.kind === 'shrine' ||
    lm.kind === 'stone_circle'
  ) {
    stampDiscoveryFoundationPad(lm, kingdom, chunkBaseX, chunkBaseZ, seed, place);
    for (const fp of lm.flagPoles) {
      stampFlagPole(fp, kingdom, chunkBaseX, chunkBaseZ, place);
    }
    return;
  }

  // 1. Ground paving (Village plaza & paths, City boulevards & wall footing, or Farm courtyard)
  if (lm.kind === 'village') {
    stampVillageGroundAndPlaza(lm, kingdom, chunkBaseX, chunkBaseZ, seed, place, sampleHeight);
  } else if (lm.kind === 'city') {
    stampCityWallsAndBoulevards(lm, kingdom, chunkBaseX, chunkBaseZ, seed, place);
  } else if (lm.kind === 'farm') {
    stampFarmYard(lm, chunkBaseX, chunkBaseZ, seed, place, sampleHeight);
  }

  // 2. Coastal Wooden Harbor Piers (Maritime fishing & port trade towns!)
  for (const pier of lm.piers) {
    stampHarborPier(pier, kTint, chunkBaseX, chunkBaseZ, place, sampleHeight);
  }

  // 3. Golden wheat crop fields
  for (const field of lm.cropFields) {
    stampCropField(field, chunkBaseX, chunkBaseZ, place);
  }

  // 4. Flat 1.0m terrain foundation pads & vegetation clearance for 0.5m detailed buildings!
  for (const b of lm.buildings) {
    stampBuildingFoundationPad(b, chunkBaseX, chunkBaseZ, place);
  }

  // 5. Windmill 1.0m stone foundation pad (tower itself rendered at 0.5m in DetailedSettlementSystem!)
  if (lm.windmill) {
    stampWindmillTower(lm.windmill, kingdom, chunkBaseX, chunkBaseZ, place);
  }

  // 6. Tall fluttering 3D Voxel Kingdom Flagpoles!
  for (const fp of lm.flagPoles) {
    stampFlagPole(fp, kingdom, chunkBaseX, chunkBaseZ, place);
  }
}

/**
 * Stamps a tall heraldic Kingdom flagpole with a fluttering 4×3 voxel banner
 * showing the realm's exact procedural flag pattern & colors!
 */
function stampFlagPole(
  fp: FlagPoleBlueprint,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  place: PlaceVoxelFn
): void {
  if (
    fp.x + 6 < chunkBaseX ||
    fp.x - 6 >= chunkBaseX + CHUNK_SIZE ||
    fp.z + 6 < chunkBaseZ ||
    fp.z - 6 >= chunkBaseZ + CHUNK_SIZE
  ) {
    return;
  }

  const kTint = kingdom.paletteIdx + 1;
  const y0 = fp.baseY;

  // Stone plinth & tall timber mast
  place(fp.x, y0 + 1, fp.z, kingdom.theme.masonry);
  for (let py = 2; py <= fp.height; py++) {
    place(fp.x, y0 + py, fp.z, VoxelId.TIMBER_DARK);
  }
  place(fp.x, y0 + fp.height + 1, fp.z, VoxelId.BANNER_GOLD);

  // 4-wide × 3-tall waving voxel flag carrying the kingdom's procedural pattern!
  const flagW = 4;
  const flagH = 3;
  const topY = y0 + fp.height;
  for (let fx = 1; fx <= flagW; fx++) {
    // Gentle breeze ripple along the trailing edge
    const waveY = fx >= 3 ? -1 : 0;
    for (let fy = 0; fy < flagH; fy++) {
      const u = (fx - 0.5) / flagW;
      const v = (fy + 0.5) / flagH;
      const band = sampleFlagVoxel(kingdom.pattern, u, v);
      const vox =
        band === 'accent'
          ? VoxelId.BANNER_GOLD
          : band === 'secondary'
            ? VoxelId.BANNER_SECONDARY
            : VoxelId.BANNER_PRIMARY;
      place(
        fp.x + fp.dirX * fx,
        topY - fy + waveY,
        fp.z + fp.dirZ * fx,
        vox,
        band === 'accent' ? 0 : kTint
      );
    }
  }
}

/**
 * Stamps a weathered timber coastal harbor pier extending out over shallow sea/bay water,
 * or — when `pier.isGrandQuay` is true — a grand stone-and-timber port city quay with
 * waterfront embankment promenade, heavy masonry pilings, wooden cargo crane, mooring
 * bollards, stacked maritime cargo, and a seaward harbor beacon lantern!
 */
function stampHarborPier(
  pier: HarborPierBlueprint,
  kTint: number,
  chunkBaseX: number,
  chunkBaseZ: number,
  place: PlaceVoxelFn,
  sampleHeight: SampleHeightFn
): void {
  const isGrand = Boolean(pier.isGrandQuay);
  const pad = isGrand ? pier.width + 18 : pier.width + 2;
  const endX = pier.startX + pier.dirX * pier.length;
  const endZ = pier.startZ + pier.dirZ * pier.length;
  const minX = Math.min(pier.startX, endX) - pad;
  const maxX = Math.max(pier.startX, endX) + pad;
  const minZ = Math.min(pier.startZ, endZ) - pad;
  const maxZ = Math.max(pier.startZ, endZ) + pad;

  if (
    maxX < chunkBaseX ||
    minX >= chunkBaseX + CHUNK_SIZE ||
    maxZ < chunkBaseZ ||
    minZ >= chunkBaseZ + CHUNK_SIZE
  ) {
    return;
  }

  const perpX = -pier.dirZ;
  const perpZ = pier.dirX;
  const halfW = Math.floor(pier.width / 2);
  const deckY = pier.baseY;

  if (isGrand) {
    // 1. Stone Waterfront Embankment Promenade connecting the Grand Quay across the harbor front
    const apronHalfSpan = halfW + 14;
    for (let step = -2; step <= 6; step++) {
      for (let lat = -apronHalfSpan; lat <= apronHalfSpan; lat++) {
        const wx = pier.startX + pier.dirX * step + perpX * lat;
        const wz = pier.startZ + pier.dirZ * step + perpZ * lat;
        for (let cy = deckY + 1; cy <= deckY + 6; cy++) {
          place(wx, cy, wz, VoxelId.AIR);
        }
        const isEdge = step === 6 || Math.abs(lat) === apronHalfSpan;
        place(wx, deckY, wz, isEdge ? VoxelId.STONE_BRICK : VoxelId.COBBLE);
        const bedY = Math.min(deckY - 1, sampleHeight(wx, wz));
        for (let py = Math.max(8, bedY - 1); py < deckY; py++) {
          place(wx, py, wz, py === deckY - 1 ? VoxelId.STONE_BRICK : VoxelId.STONE);
        }
        // Waterfront harbor bollards along the sea-wall promenade
        if (step === 6 && Math.abs(lat) > halfW + 1 && Math.abs(lat) % 5 === 0) {
          place(wx, deckY + 1, wz, VoxelId.TIMBER_DARK);
        }
      }
    }

    // 2. Grand Stone-and-Timber Main Ship Quay extending into deep sea
    for (let step = 0; step <= pier.length; step++) {
      for (let lat = -halfW; lat <= halfW; lat++) {
        const wx = pier.startX + pier.dirX * step + perpX * lat;
        const wz = pier.startZ + pier.dirZ * step + perpZ * lat;
        const isEdge = Math.abs(lat) === halfW;
        const isTip = step === pier.length;

        for (let cy = deckY + 1; cy <= deckY + 8; cy++) {
          place(wx, cy, wz, VoxelId.AIR);
        }

        // Handsome stone-brick coping along edges & tip, heavy plank roadway down the center
        const deckVoxel =
          isEdge || isTip
            ? step % 5 === 0
              ? VoxelId.TIMBER_DARK
              : VoxelId.STONE_BRICK
            : Math.abs(lat) <= 1
              ? VoxelId.COBBLE
              : VoxelId.PIER_WOOD;
        place(wx, deckY, wz, deckVoxel);

        // Deep stone-brick foundation piers every 5m & heavy timber under-beams
        if (isEdge && (step % 5 === 0 || isTip)) {
          const bedY = Math.min(deckY - 1, sampleHeight(wx, wz));
          for (let py = Math.max(5, bedY - 1); py < deckY; py++) {
            place(wx, py, wz, VoxelId.STONE_BRICK);
          }
          // Mooring bollards on both quay edges (clear boarding gap around ship gangplank mid-outer quay)
          if (step > 4 && step < pier.length - 1) {
            place(wx, deckY + 1, wz, VoxelId.TIMBER_DARK);
          }
        } else if (step % 5 === 0) {
          // Cross timber substructure beam beneath the wide quay
          place(wx, deckY - 1, wz, VoxelId.TIMBER_DARK);
        }

        // Stacked maritime trade cargo on the inner (-halfW + 1) cargo strip, keeping center & +halfW boarding side wide open!
        if (lat === -halfW + 1 && step >= 9 && step <= pier.length - 8) {
          if (step % 7 === 2) {
            place(wx, deckY + 1, wz, VoxelId.FISH_CRATE);
            place(wx, deckY + 2, wz, VoxelId.FISH_CRATE);
          } else if (step % 7 === 3) {
            place(wx, deckY + 1, wz, VoxelId.LOG_STACK);
          }
        }

        // Harbor lamp standards along the inner quay edge
        if (lat === -halfW + 1 && (step === 8 || step === Math.floor(pier.length * 0.55))) {
          place(wx, deckY + 1, wz, VoxelId.STONE_BRICK);
          place(wx, deckY + 2, wz, VoxelId.TIMBER_DARK);
          place(wx, deckY + 3, wz, VoxelId.TIMBER_DARK);
          place(wx, deckY + 4, wz, VoxelId.LANTERN);
        }
      }
    }

    // 3. Wooden Wharf Cargo Crane on the inner edge of the Grand Quay
    const craneStep = Math.floor(pier.length * 0.42);
    const craneLat = -halfW + 1;
    const craneX = pier.startX + pier.dirX * craneStep + perpX * craneLat;
    const craneZ = pier.startZ + pier.dirZ * craneStep + perpZ * craneLat;
    place(craneX, deckY + 1, craneZ, VoxelId.STONE_BRICK);
    for (let cy = 2; cy <= 6; cy++) {
      place(craneX, deckY + cy, craneZ, VoxelId.TIMBER_DARK);
    }
    // Crane jib extending out over the inner cargo basin
    for (let j = 1; j <= 3; j++) {
      const jx = craneX - perpX * j;
      const jz = craneZ - perpZ * j;
      place(jx, deckY + 5 + Math.min(1, j - 1), jz, VoxelId.WOOD_OAK);
    }
    // Hanging rope & cargo crate beneath crane tip
    const hangX = craneX - perpX * 3;
    const hangZ = craneZ - perpZ * 3;
    place(hangX, deckY + 5, hangZ, VoxelId.FENCE_WOOD);
    place(hangX, deckY + 4, hangZ, VoxelId.FENCE_WOOD);
    place(hangX, deckY + 3, hangZ, VoxelId.FISH_CRATE);

    // 4. Seaward Harbor Beacon Pillar at the tip of the Grand Quay (guiding tall ships home at night!)
    const beaconX = pier.startX + pier.dirX * (pier.length - 2) - perpX * (halfW - 1);
    const beaconZ = pier.startZ + pier.dirZ * (pier.length - 2) - perpZ * (halfW - 1);
    place(beaconX, deckY + 1, beaconZ, VoxelId.STONE_BRICK);
    place(beaconX, deckY + 2, beaconZ, VoxelId.STONE_BRICK);
    place(beaconX, deckY + 3, beaconZ, VoxelId.TIMBER_DARK);
    place(beaconX, deckY + 4, beaconZ, VoxelId.TIMBER_DARK);
    place(beaconX, deckY + 5, beaconZ, VoxelId.LANTERN);
    place(beaconX, deckY + 6, beaconZ, VoxelId.LANTERN);
    place(beaconX, deckY + 7, beaconZ, VoxelId.BANNER_GOLD);
    // Kingdom heraldic banner beside the harbor entrance
    const bannerX = pier.startX + pier.dirX * (pier.length - 2) + perpX * (halfW - 1);
    const bannerZ = pier.startZ + pier.dirZ * (pier.length - 2) + perpZ * (halfW - 1);
    place(bannerX, deckY + 1, bannerZ, VoxelId.STONE_BRICK);
    place(bannerX, deckY + 2, bannerZ, VoxelId.BANNER_PRIMARY, kTint);
    return;
  }

  for (let step = 0; step <= pier.length; step++) {
    for (let lat = -halfW; lat <= halfW; lat++) {
      const wx = pier.startX + pier.dirX * step + perpX * lat;
      const wz = pier.startZ + pier.dirZ * step + perpZ * lat;
      const isEdge = Math.abs(lat) === halfW;

      // Clear air above the pier deck
      for (let cy = deckY + 1; cy <= deckY + 5; cy++) {
        place(wx, cy, wz, VoxelId.AIR);
      }

      // Pier wooden plank decking
      place(wx, deckY, wz, step % 4 === 0 && isEdge ? VoxelId.WOOD_OAK : VoxelId.PIER_WOOD);

      // Sturdy submerged timber pilings every 4 blocks along the outer edges!
      if (isEdge && step % 4 === 0) {
        const bedY = Math.min(deckY - 1, sampleHeight(wx, wz));
        for (let py = Math.max(6, bedY - 1); py < deckY; py++) {
          place(wx, py, wz, VoxelId.TIMBER_DARK);
        }
        // Mooring bollard post on deck
        place(wx, deckY + 1, wz, VoxelId.TIMBER_DARK);
      }

      // Fresh fish crates & barrels stacked along the maritime pier!
      if (lat === -halfW && step > 4 && step < pier.length - 3 && step % 6 === 2) {
        place(wx, deckY + 1, wz, VoxelId.FISH_CRATE);
      }
      if (step === pier.length - 2 && lat === 0) {
        place(wx, deckY + 1, wz, VoxelId.BANNER_PRIMARY, kTint);
      }
    }
  }
}

function stampVillageGroundAndPlaza(
  v: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlaceVoxelFn,
  sampleHeight: SampleHeightFn
): void {
  const y0 = v.baseY;
  const plazaR = v.plazaRadius ?? 9.5;
  const streets = v.streets ?? [];
  const archStyle = v.archStyle ?? 'medieval';
  const plazaPrimary =
    archStyle === 'arabic'
      ? VoxelId.SANDSTONE_BRICK
      : archStyle === 'asian_hindu'
        ? VoxelId.RED_SANDSTONE
        : VoxelId.COBBLE;
  const plazaAccent =
    archStyle === 'arabic'
      ? VoxelId.PLASTER
      : archStyle === 'asian_hindu'
        ? VoxelId.SANDSTONE_BRICK
        : kingdom.theme.masonry;
  const laneSecondary = archStyle === 'arabic' ? VoxelId.SAND : VoxelId.PATH_GRAVEL;

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = chunkBaseX + lx;
      const wz = chunkBaseZ + lz;
      const dist = Math.hypot(wx - v.centerX, wz - v.centerZ);

      if (dist <= plazaR) {
        const isRim = dist > plazaR - 1.7;
        const surface = isRim
          ? hash2D(wx, wz, seed + 31) > 0.42
            ? plazaPrimary
            : laneSecondary
          : (wx + wz) % 3 === 0 && hash2D(wx, wz, seed + 17) > 0.65
            ? plazaAccent
            : plazaPrimary;
        place(wx, y0, wz, surface);
        for (let cy = y0 + 1; cy <= y0 + 7; cy++) {
          place(wx, cy, wz, VoxelId.AIR);
        }
      } else if (dist <= v.radius - 1) {
        let onMainLane = false;
        let onSecondaryPath = false;
        if (streets.length > 0) {
          for (let i = 0; i < streets.length; i++) {
            const st = streets[i];
            const d = pointToSegmentDist(wx, wz, st.ax, st.az, st.bx, st.bz);
            if (d <= st.halfWidth) {
              if (st.tier === 'main') {
                onMainLane = true;
                break;
              }
              onSecondaryPath = true;
            }
          }
        } else {
          for (const wp of v.waypoints) {
            if (pointToSegmentDist(wx, wz, v.centerX, v.centerZ, wp[0], wp[1]) < 1.85) {
              onSecondaryPath = true;
              break;
            }
          }
        }

        if (onMainLane || onSecondaryPath) {
          const h = sampleHeight(wx, wz);
          if (h > SEA_LEVEL) {
            const mat = onMainLane
              ? hash2D(wx, wz, seed + 71) > 0.45
                ? plazaPrimary
                : laneSecondary
              : hash2D(wx, wz, seed + 79) > 0.28
                ? laneSecondary
                : plazaPrimary;
            place(wx, h, wz, mat);
            for (let cy = h + 1; cy <= h + 5; cy++) {
              place(wx, cy, wz, VoxelId.AIR);
            }
          }
        }
      }
    }
  }

  // Central village square stone well & street props are rendered at 0.25m (4x) micro-voxel resolution
  // by DetailedSettlementSystem!

  // Cozy crackling plaza campfire pit at a verified unobstructed spot
  if (v.campfirePos) {
    const [fx, fz] = v.campfirePos;
    place(fx, y0 + 1, fz, VoxelId.CAMPFIRE_EMBER);
    place(fx + 1, y0 + 1, fz, VoxelId.COBBLE);
    place(fx - 1, y0 + 1, fz, VoxelId.COBBLE);
    place(fx, y0 + 1, fz + 1, VoxelId.COBBLE);
    place(fx, y0 + 1, fz - 1, VoxelId.COBBLE);
  }
}

function stampCityWallsAndBoulevards(
  c: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlaceVoxelFn
): void {
  const y0 = c.baseY;
  const wallHalf = c.cityWallHalf ?? 44;
  const plazaR = c.plazaRadius ?? 11.0;
  const ringOffset = c.cityRingOffset ?? (c.tier === 'capital' ? 31 : 26);
  const mainHalfW = c.tier === 'capital' ? 4.0 : 3.5;
  const archStyle = c.archStyle ?? 'medieval';
  const masonry =
    archStyle === 'arabic'
      ? VoxelId.SANDSTONE_BRICK
      : archStyle === 'asian_hindu'
        ? VoxelId.RED_SANDSTONE
        : kingdom.theme.masonry;
  const cobbleMat =
    archStyle === 'arabic'
      ? VoxelId.SANDSTONE_BRICK
      : archStyle === 'asian_hindu'
        ? VoxelId.SANDSTONE_BRICK
        : VoxelId.COBBLE;
  const yardMat =
    archStyle === 'arabic'
      ? VoxelId.SAND
      : archStyle === 'asian_hindu'
        ? VoxelId.JUNGLE_GRASS
        : archStyle === 'sami'
          ? VoxelId.TUNDRA_MOSS
          : VoxelId.GRASS;
  const gravelMat = archStyle === 'arabic' ? VoxelId.SAND : VoxelId.PATH_GRAVEL;
  const streets = c.streets ?? [];

  // Stamp flat 1.0m city main boulevards, secondary cobblestone ring streets, pocket squares,
  // and stone curtain-wall footings.
  // The 0.5m curtain walls, corner spire towers, arched gatehouses, grand fountain, and 0.25m street
  // furniture/props are rendered in DetailedSettlementSystem!
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = chunkBaseX + lx;
      const wz = chunkBaseZ + lz;
      const dx = wx - c.centerX;
      const dz = wz - c.centerZ;
      const adx = Math.abs(dx);
      const adz = Math.abs(dz);

      if (adx <= wallHalf + 3 && adz <= wallHalf + 3) {
        const isWallFootprint =
          (adx >= wallHalf - 2 && adx <= wallHalf + 2 && adz <= wallHalf + 2) ||
          (adz >= wallHalf - 2 && adz <= wallHalf + 2 && adx <= wallHalf + 2);

        if (isWallFootprint) {
          for (let fy = y0 - 5; fy <= y0; fy++) {
            place(wx, fy, wz, masonry);
          }
          for (let cy = y0 + 1; cy <= y0 + 15; cy++) place(wx, cy, wz, VoxelId.AIR);
        } else if (adx <= wallHalf && adz <= wallHalf) {
          const distCenter = Math.hypot(dx, dz);
          const isCentralPlaza = distCenter <= plazaR;
          let isMainStreet = adx <= mainHalfW || adz <= mainHalfW;
          let isMainCurb = !isMainStreet && (adx <= mainHalfW + 1.0 || adz <= mainHalfW + 1.0);
          let isSecondaryStreet = false;

          if (!isMainStreet && streets.length > 0) {
            for (let i = 0; i < streets.length; i++) {
              const st = streets[i];
              const d = pointToSegmentDist(wx, wz, st.ax, st.az, st.bx, st.bz);
              if (st.tier === 'main' && d <= st.halfWidth) {
                isMainStreet = true;
                break;
              }
              if (st.tier === 'secondary' && d <= st.halfWidth) {
                isSecondaryStreet = true;
              }
            }
          }

          // Charming circular cobblestone pocket squares at the 4 Secondary Ring corners (±ringOffset, ±ringOffset)
          const isPocketSquare =
            Math.hypot(adx - ringOffset, adz - ringOffset) <= 4.3;

          // Clear stone walkway just inside the curtain wall perimeter
          const isRampartLane = adx >= wallHalf - 3.2 || adz >= wallHalf - 3.2;

          if (isCentralPlaza) {
            const isRim = distCenter > plazaR - 1.4;
            const mat = isRim
              ? cobbleMat
              : (wx + wz) % 2 === 0
                ? masonry
                : cobbleMat;
            place(wx, y0, wz, mat);
            for (let cy = y0 + 1; cy <= y0 + 12; cy++) place(wx, cy, wz, VoxelId.AIR);
          } else if (isMainStreet) {
            // Wide royal stone boulevard with subtle central runner strip
            const onCenterLine = adx <= 0.6 || adz <= 0.6;
            const mat = onCenterLine
              ? masonry
              : (wx + wz) % 2 === 0 && hash2D(wx, wz, seed) > 0.32
                ? cobbleMat
                : masonry;
            place(wx, y0, wz, mat);
            for (let cy = y0 + 1; cy <= y0 + 12; cy++) place(wx, cy, wz, VoxelId.AIR);
          } else if (isMainCurb) {
            place(wx, y0, wz, cobbleMat);
            for (let cy = y0 + 1; cy <= y0 + 10; cy++) place(wx, cy, wz, VoxelId.AIR);
          } else if (isPocketSquare || isSecondaryStreet) {
            // Secondary cobblestone streets & corner pocket squares
            const mat =
              hash2D(wx, wz, seed + 41) > 0.32
                ? cobbleMat
                : gravelMat;
            place(wx, y0, wz, mat);
            for (let cy = y0 + 1; cy <= y0 + 10; cy++) place(wx, cy, wz, VoxelId.AIR);
          } else if (isRampartLane) {
            place(wx, y0, wz, hash2D(wx, wz, seed + 19) > 0.4 ? gravelMat : cobbleMat);
            for (let cy = y0 + 1; cy <= y0 + 10; cy++) place(wx, cy, wz, VoxelId.AIR);
          } else {
            // Breathable native city garden yards & courtyards between blocks
            place(wx, y0, wz, hash2D(wx, wz, seed + 5) > 0.78 ? gravelMat : yardMat);
            for (let cy = y0 + 1; cy <= y0 + 9; cy++) place(wx, cy, wz, VoxelId.AIR);
          }
        }
      }
    }
  }
}

function stampFarmYard(
  f: LandmarkDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlaceVoxelFn,
  sampleHeight: SampleHeightFn
): void {
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = chunkBaseX + lx;
      const wz = chunkBaseZ + lz;
      const dist = Math.hypot(wx - f.centerX, wz - f.centerZ);
      if (dist <= 5.5) {
        const h = sampleHeight(wx, wz);
        place(wx, h, wz, hash2D(wx, wz, seed + 12) > 0.35 ? VoxelId.PATH_GRAVEL : VoxelId.DIRT);
      }
    }
  }
}

function stampCropField(
  field: CropFieldBlueprint,
  chunkBaseX: number,
  chunkBaseZ: number,
  place: PlaceVoxelFn
): void {
  const halfW = Math.floor(field.width / 2);
  const halfD = Math.floor(field.depth / 2);

  if (
    field.x + halfW + 2 < chunkBaseX ||
    field.x - halfW - 2 >= chunkBaseX + CHUNK_SIZE ||
    field.z + halfD + 2 < chunkBaseZ ||
    field.z - halfD - 2 >= chunkBaseZ + CHUNK_SIZE
  ) {
    return;
  }

  const y0 = field.baseY;
  for (let dx = -halfW - 1; dx <= halfW + 1; dx++) {
    for (let dz = -halfD - 1; dz <= halfD + 1; dz++) {
      const wx = field.x + dx;
      const wz = field.z + dz;
      const isFence = Math.abs(dx) === halfW + 1 || Math.abs(dz) === halfD + 1;

      if (isFence) {
        if (dx === 0 || dz === 0) continue;
        place(wx, y0, wz, VoxelId.GRASS);
        place(wx, y0 + 1, wz, VoxelId.FENCE_WOOD);
        continue;
      }

      for (let fy = y0 - 3; fy < y0; fy++) {
        place(wx, fy, wz, VoxelId.DIRT);
      }
      if (dx === 0) {
        place(wx, y0, wz, VoxelId.WATER);
        place(wx, y0 + 1, wz, VoxelId.AIR);
      } else {
        place(wx, y0, wz, VoxelId.FARMLAND);
        place(wx, y0 + 1, wz, VoxelId.WHEAT_CROP);
      }
    }
  }
}

/**
 * Stamps the solid 1.0m stone/cobble terrain foundation pad beneath a 0.5m detailed building
 * (supporting sloped hillsides seamlessly) and clears natural trees/grass above its footprint.
 */
function stampBuildingFoundationPad(
  b: BuildingBlueprint,
  chunkBaseX: number,
  chunkBaseZ: number,
  place: PlaceVoxelFn
): void {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);

  if (
    b.x + halfW + 3 < chunkBaseX ||
    b.x - halfW - 3 >= chunkBaseX + CHUNK_SIZE ||
    b.z + halfD + 3 < chunkBaseZ ||
    b.z - halfD - 3 >= chunkBaseZ + CHUNK_SIZE
  ) {
    return;
  }

  const clearTopY = b.baseY + (b.role === 'church' ? 48 : b.wallHeight + 16);
  const padExtra =
    b.role === 'market_stall' || b.role === 'fish_stall'
      ? 0
      : Math.max(1, (b.jettySteps ?? 0) + (b.hasSideLeanTo || b.hasTurret ? 1 : 0));

  for (let dx = -halfW - padExtra; dx <= halfW + padExtra; dx++) {
    for (let dz = -halfD - padExtra; dz <= halfD + padExtra; dz++) {
      const wx = b.x + dx;
      const wz = b.z + dz;
      const inFootprint = Math.abs(dx) <= halfW && Math.abs(dz) <= halfD;
      const isStepZone =
        (b.facing === 0 && dz === halfD + 1 && Math.abs(dx) <= 2) ||
        (b.facing === 1 && dz === -halfD - 1 && Math.abs(dx) <= 2) ||
        (b.facing === 2 && dx === halfW + 1 && Math.abs(dz) <= 2) ||
        (b.facing === 3 && dx === -halfW - 1 && Math.abs(dz) <= 2);

      if (inFootprint || isStepZone) {
        const capMat =
          b.role === 'market_stall' || b.role === 'fish_stall' || isStepZone
            ? VoxelId.COBBLE
            : b.masonryVoxel;
        for (let fy = b.baseY - 4; fy <= b.baseY; fy++) {
          place(wx, fy, wz, fy === b.baseY ? capMat : b.masonryVoxel);
        }
      }

      // Clear natural grass, flowers, or stray trees inside the building envelope
      for (let cy = b.baseY + 1; cy <= clearTopY; cy++) {
        place(wx, cy, wz, VoxelId.AIR);
      }
    }
  }
}

function stampFurnishedBuilding(
  b: BuildingBlueprint,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  place: PlaceVoxelFn
): void {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);

  if (
    b.x + halfW + 3 < chunkBaseX ||
    b.x - halfW - 3 >= chunkBaseX + CHUNK_SIZE ||
    b.z + halfD + 3 < chunkBaseZ ||
    b.z - halfD - 3 >= chunkBaseZ + CHUNK_SIZE
  ) {
    return;
  }

  const kTint = kingdom.paletteIdx + 1;

  if (b.role === 'church') {
    stampChurch(b, kingdom, place);
    return;
  }

  // Market Stall & Coastal Fish Stall: Kingdom-colored striped awning or ocean-blue maritime awning!
  if (b.role === 'market_stall' || b.role === 'fish_stall') {
    const isFish = b.role === 'fish_stall';
    const awningMat = isFish ? VoxelId.AWNING_BLUE : VoxelId.AWNING_STRIPE;
    const awningTint = isFish ? 0 : kTint;
    const altMat = isFish ? VoxelId.PLASTER : VoxelId.BANNER_SECONDARY;
    const altTint = isFish ? 0 : kTint;

    for (let dx = -halfW; dx <= halfW; dx++) {
      for (let dz = -halfD; dz <= halfD; dz++) {
        place(b.x + dx, b.baseY, b.z + dz, VoxelId.COBBLE);
        const isCorner = Math.abs(dx) === halfW && Math.abs(dz) === halfD;
        if (isCorner) {
          place(b.x + dx, b.baseY + 1, b.z + dz, b.trimVoxel);
          place(b.x + dx, b.baseY + 2, b.z + dz, b.trimVoxel);
        }
        if (dz === 0 && Math.abs(dx) < halfW) {
          if (isFish) {
            place(b.x + dx, b.baseY + 1, b.z + dz, dx === -1 ? VoxelId.WATER : VoxelId.FISH_CRATE);
          } else {
            place(b.x + dx, b.baseY + 1, b.z + dz, dx === 0 ? VoxelId.BREAD_SHELF : VoxelId.TABLE_WOOD);
          }
        }
        const stripeEven = (dx + halfW) % 2 === 0;
        place(
          b.x + dx,
          b.baseY + 3,
          b.z + dz,
          stripeEven ? awningMat : altMat,
          stripeEven ? awningTint : altTint
        );
      }
    }
    place(b.x, b.baseY + 2, b.z, VoxelId.LANTERN);
    return;
  }

  // 1. Foundation & floor
  const floorMat = b.role === 'armory' ? VoxelId.COBBLE : VoxelId.PLANK;
  for (let dx = -halfW; dx <= halfW; dx++) {
    for (let dz = -halfD; dz <= halfD; dz++) {
      for (let fy = b.baseY - 4; fy <= b.baseY; fy++) {
        place(b.x + dx, fy, b.z + dz, fy === b.baseY ? floorMat : b.masonryVoxel);
      }
    }
  }

  // 2. Kingdom-styled Walls (masonry, plaster, timber framing)
  const wallBaseMat = b.wallVoxel;

  for (let wy = 1; wy <= b.wallHeight; wy++) {
    for (let dx = -halfW; dx <= halfW; dx++) {
      for (let dz = -halfD; dz <= halfD; dz++) {
        const isXEdge = Math.abs(dx) === halfW;
        const isZEdge = Math.abs(dz) === halfD;

        if (!isXEdge && !isZEdge) {
          place(b.x + dx, b.baseY + wy, b.z + dz, VoxelId.AIR);
          continue;
        }

        const isCorner = isXEdge && isZEdge;
        const wideDoor =
          b.role === 'village_hall' ||
          b.role === 'inn' ||
          b.role === 'barn' ||
          b.role === 'armory' ||
          b.role === 'carpenter';
        const doorSpan = wideDoor ? 1 : 0;

        const isDoorFace =
          (b.facing === 0 && dz === halfD && Math.abs(dx) <= doorSpan) ||
          (b.facing === 1 && dz === -halfD && Math.abs(dx) <= doorSpan) ||
          (b.facing === 2 && dx === halfW && Math.abs(dz) <= doorSpan) ||
          (b.facing === 3 && dx === -halfW && Math.abs(dz) <= doorSpan);

        if (isDoorFace && wy <= (b.role === 'barn' ? 3 : 2)) {
          place(b.x + dx, b.baseY + wy, b.z + dz, VoxelId.AIR);
          continue;
        }

        const isWindow =
          (wy === 2 || (b.stories === 2 && wy === 5)) &&
          !isCorner &&
          !isDoorFace &&
          ((isZEdge && Math.abs(dx) <= 1 && dx % 2 === 0) ||
            (isXEdge && Math.abs(dz) <= 1 && dz % 2 === 0));

        if (isCorner || wy === b.wallHeight || (b.stories === 2 && wy === 4)) {
          place(b.x + dx, b.baseY + wy, b.z + dz, b.trimVoxel);
        } else if (isWindow && b.role !== 'barn') {
          place(b.x + dx, b.baseY + wy, b.z + dz, VoxelId.WINDOW_LIT);
        } else if (wy === 1 && (b.role === 'village_hall' || b.role === 'inn')) {
          place(b.x + dx, b.baseY + wy, b.z + dz, b.masonryVoxel);
        } else {
          place(b.x + dx, b.baseY + wy, b.z + dz, wallBaseMat);
        }
      }
    }
  }

  // 3. Pitched Voxel Gable Roof in Kingdom's signature roof material!
  const ridgeAlongX = b.width >= b.depth;
  const spanHalf = ridgeAlongX ? halfD : halfW;
  const roofLayers = spanHalf + 2;

  for (let layer = 0; layer <= roofLayers; layer++) {
    const ry = b.baseY + b.wallHeight + layer;
    const inset = layer - 1;
    if (ridgeAlongX) {
      const zSpan = halfD + 1 - layer;
      if (zSpan < 0) break;
      for (let dx = -halfW - 1; dx <= halfW + 1; dx++) {
        for (let dz = -zSpan; dz <= zSpan; dz++) {
          const isOuterSlope = Math.abs(dz) === zSpan || layer === roofLayers;
          const isGableEnd = Math.abs(dx) === halfW && Math.abs(dz) < zSpan && inset >= 0;
          if (isOuterSlope) {
            place(b.x + dx, ry, b.z + dz, b.roofVoxel);
          } else if (isGableEnd) {
            place(b.x + dx, ry, b.z + dz, wallBaseMat);
          }
        }
      }
    } else {
      const xSpan = halfW + 1 - layer;
      if (xSpan < 0) break;
      for (let dz = -halfD - 1; dz <= halfD + 1; dz++) {
        for (let dx = -xSpan; dx <= xSpan; dx++) {
          const isOuterSlope = Math.abs(dx) === xSpan || layer === roofLayers;
          const isGableEnd = Math.abs(dz) === halfD && Math.abs(dx) < xSpan && inset >= 0;
          if (isOuterSlope) {
            place(b.x + dx, ry, b.z + dz, b.roofVoxel);
          } else if (isGableEnd) {
            place(b.x + dx, ry, b.z + dz, wallBaseMat);
          }
        }
      }
    }
  }

  // 4. Brick Chimney
  if (b.hasChimney) {
    const cx = Math.floor(b.chimneyPos[0]);
    const cz = Math.floor(b.chimneyPos[2]);
    const topY = Math.floor(b.chimneyPos[1]);
    for (let cy = b.baseY + 1; cy <= topY; cy++) {
      place(cx, cy, cz, VoxelId.BRICK_CHIMNEY);
    }
  }

  // 5. Furnished Interiors & Kingdom Banners
  stampBuildingInterior(b, kTint, place);
}

function stampBuildingInterior(
  b: BuildingBlueprint,
  kTint: number,
  place: PlaceVoxelFn
): void {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const y1 = b.baseY + 1;

  place(b.x, b.baseY + b.wallHeight - 1, b.z, VoxelId.LANTERN);

  if (b.role === 'village_hall') {
    for (let dx = -halfW + 2; dx <= halfW - 2; dx++) {
      for (let dz = -halfD + 2; dz <= halfD - 2; dz++) {
        if (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) {
          place(b.x + dx, y1, b.z + dz, VoxelId.CARPET_RED);
        }
      }
    }
    for (let dx = -1; dx <= 1; dx++) {
      place(b.x + dx, y1, b.z, VoxelId.TABLE_WOOD);
    }
    for (let dx = -halfW + 1; dx <= halfW - 1; dx += 2) {
      place(b.x + dx, y1, b.z - halfD + 1, VoxelId.BOOKSHELF);
      place(b.x + dx, y1 + 1, b.z - halfD + 1, VoxelId.BOOKSHELF);
    }
    // Kingdom heraldic dual-tone banners flanking the Hall doorway!
    const fx = b.facing === 2 ? halfW + 1 : b.facing === 3 ? -halfW - 1 : 0;
    const fz = b.facing === 0 ? halfD + 1 : b.facing === 1 ? -halfD - 1 : 0;
    const sx = b.facing < 2 ? 2 : 0;
    const sz = b.facing >= 2 ? 2 : 0;
    place(b.x + fx + sx, y1 + 1, b.z + fz + sz, VoxelId.BANNER_SECONDARY, kTint);
    place(b.x + fx + sx, y1 + 2, b.z + fz + sz, VoxelId.BANNER_PRIMARY, kTint);
    place(b.x + fx + sx, y1 + 3, b.z + fz + sz, VoxelId.BANNER_PRIMARY, kTint);
    place(b.x + fx - sx, y1 + 1, b.z + fz - sz, VoxelId.BANNER_SECONDARY, kTint);
    place(b.x + fx - sx, y1 + 2, b.z + fz - sz, VoxelId.BANNER_PRIMARY, kTint);
    place(b.x + fx - sx, y1 + 3, b.z + fz - sz, VoxelId.BANNER_PRIMARY, kTint);
    return;
  }

  if (b.role === 'inn') {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        place(b.x + dx, y1, b.z + dz, VoxelId.CARPET_RED);
      }
    }

    const hearthX = b.x + halfW - 1;
    const hearthZ = b.z - halfD + 1;
    place(hearthX, y1, hearthZ, VoxelId.FORGE_FIRE);
    place(hearthX, y1 + 1, hearthZ, VoxelId.BRICK_CHIMNEY);
    place(hearthX, y1 + 2, hearthZ, VoxelId.BRICK_CHIMNEY);

    place(b.x - halfW + 1, y1, b.z - halfD + 1, VoxelId.PLASTER);
    place(b.x - halfW + 1, y1, b.z - halfD + 2, VoxelId.BED_QUILT);
    place(b.x - halfW + 3, y1, b.z - halfD + 1, VoxelId.PLASTER);
    place(b.x - halfW + 3, y1, b.z - halfD + 2, VoxelId.BED_QUILT);

    place(b.x + 1, y1, b.z + halfD - 2, VoxelId.TABLE_WOOD);
    place(b.x + 2, y1, b.z + halfD - 2, VoxelId.BREAD_SHELF);
    place(b.x - halfW + 1, y1, b.z + halfD - 1, VoxelId.BOOKSHELF);
    place(b.x - halfW + 1, y1 + 1, b.z + halfD - 1, VoxelId.BOOKSHELF);

    const outX = b.facing === 2 ? halfW + 1 : b.facing === 3 ? -halfW - 1 : 0;
    const outZ = b.facing === 0 ? halfD + 1 : b.facing === 1 ? -halfD - 1 : 0;
    const outX2 = b.facing === 2 ? halfW + 2 : b.facing === 3 ? -halfW - 2 : 0;
    const outZ2 = b.facing === 0 ? halfD + 2 : b.facing === 1 ? -halfD - 2 : 0;
    const sideX = b.facing < 2 ? 2 : 0;
    const sideZ = b.facing >= 2 ? 2 : 0;

    place(b.x + outX + sideX, y1 + 3, b.z + outZ + sideZ, VoxelId.TIMBER_DARK);
    place(b.x + outX2 + sideX, y1 + 3, b.z + outZ2 + sideZ, VoxelId.TIMBER_DARK);
    place(b.x + outX2 + sideX, y1 + 2, b.z + outZ2 + sideZ, VoxelId.INN_SIGN);
    place(b.x + outX - sideX, y1 + 2, b.z + outZ - sideZ, VoxelId.LANTERN);
    return;
  }

  if (b.role === 'bakery') {
    place(b.x, y1, b.z, VoxelId.CARPET_BLUE);
    place(b.x - 1, y1, b.z, VoxelId.CARPET_BLUE);
    place(b.x + 1, y1, b.z, VoxelId.CARPET_BLUE);

    const backX = b.x + (b.facing === 2 ? -halfW + 1 : b.facing === 3 ? halfW - 1 : halfW - 1);
    const backZ = b.z + (b.facing === 0 ? -halfD + 1 : b.facing === 1 ? halfD - 1 : -halfD + 1);
    place(backX, y1, backZ, VoxelId.FORGE_FIRE);
    place(backX, y1 + 1, backZ, VoxelId.BRICK_CHIMNEY);
    place(backX, y1 + 2, backZ, VoxelId.BRICK_CHIMNEY);

    place(b.x - 1, y1, b.z - halfD + 1, VoxelId.TABLE_WOOD);
    place(b.x, y1, b.z - halfD + 1, VoxelId.BREAD_SHELF);
    place(b.x + 1, y1, b.z - halfD + 1, VoxelId.BREAD_SHELF);
    place(b.x - halfW + 1, y1, b.z + halfD - 1, VoxelId.HAY);
    return;
  }

  if (b.role === 'armory') {
    const forgeX = b.x + halfW - 1;
    const forgeZ = b.z - halfD + 1;
    place(forgeX, y1, forgeZ, VoxelId.FORGE_FIRE);
    place(forgeX, y1 + 1, forgeZ, b.masonryVoxel);
    place(forgeX - 1, y1, forgeZ, VoxelId.COBBLE);

    place(b.x, y1, b.z, VoxelId.ANVIL_IRON);
    place(b.x - 2, y1, b.z - 1, VoxelId.COBBLE);
    place(b.x - 1, y1, b.z - 1, VoxelId.WATER);
    place(b.x - halfW + 1, y1, b.z + 1, VoxelId.ANVIL_IRON);
    place(b.x - halfW + 1, y1 + 1, b.z + 1, VoxelId.TIMBER_DARK);
    place(b.x + halfW - 1, y1, b.z + 1, VoxelId.TABLE_WOOD);
    return;
  }

  if (b.role === 'carpenter') {
    place(b.x, y1, b.z, VoxelId.TABLE_WOOD);
    place(b.x + 1, y1, b.z, VoxelId.TABLE_WOOD);
    place(b.x - halfW + 1, y1, b.z - halfD + 1, VoxelId.LOG_STACK);
    place(b.x - halfW + 1, y1 + 1, b.z - halfD + 1, VoxelId.LOG_STACK);
    place(b.x - halfW + 2, y1, b.z - halfD + 1, VoxelId.LOG_STACK);
    place(b.x + halfW - 1, y1, b.z - halfD + 1, VoxelId.PLANK);
    place(b.x + halfW - 1, y1 + 1, b.z - halfD + 1, VoxelId.PLANK);
    place(b.x + halfW + 1, y1, b.z, VoxelId.LOG_STACK);
    place(b.x + halfW + 1, y1, b.z - 1, VoxelId.LOG_STACK);
    place(b.x + halfW + 1, y1 + 1, b.z, VoxelId.LOG_STACK);
    return;
  }

  if (b.role === 'barn') {
    for (let dx = -halfW + 1; dx <= -halfW + 2; dx++) {
      for (let dz = -halfD + 1; dz <= halfD - 2; dz++) {
        place(b.x + dx, y1, b.z + dz, VoxelId.HAY);
        if ((dx + dz) % 2 === 0) place(b.x + dx, y1 + 1, b.z + dz, VoxelId.HAY);
      }
    }
    for (let dz = -halfD + 2; dz <= halfD - 2; dz += 2) {
      place(b.x + halfW - 2, y1, b.z + dz, VoxelId.FENCE_WOOD);
    }
    return;
  }

  place(b.x, y1, b.z, b.x % 2 === 0 ? VoxelId.CARPET_RED : VoxelId.CARPET_BLUE);
  place(b.x - halfW + 1, y1, b.z - halfD + 1, VoxelId.TABLE_WOOD);
  place(b.x + halfW - 1, y1, b.z - halfD + 1, VoxelId.BOOKSHELF);
  place(b.x - halfW - 1, y1, b.z + halfD, VoxelId.HAY);
}

/**
 * Stamps a classic French countryside stone Church (Église) harmonized with the owning
 * Kingdom's limestone/sandstone/marble masonry and slate/emerald/royal spire!
 */
function stampChurch(
  b: BuildingBlueprint,
  kingdom: KingdomDescriptor,
  place: PlaceVoxelFn
): void {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const y0 = b.baseY;
  const ns = b.facing === 0 || b.facing === 1;
  const wallH = b.wallHeight;
  const masonry = kingdom.theme.masonry;
  const plaster = kingdom.theme.wallPlaster;
  const spireMat = b.roofVoxel;

  for (let dx = -halfW; dx <= halfW; dx++) {
    for (let dz = -halfD; dz <= halfD; dz++) {
      for (let fy = y0 - 5; fy <= y0; fy++) {
        place(
          b.x + dx,
          fy,
          b.z + dz,
          fy === y0 && (Math.abs(dx) + Math.abs(dz)) % 2 === 0 ? VoxelId.COBBLE : masonry
        );
      }
      for (let cy = y0 + 1; cy <= y0 + wallH + 6; cy++) {
        place(b.x + dx, cy, b.z + dz, VoxelId.AIR);
      }
    }
  }

  for (let wy = 1; wy <= wallH; wy++) {
    for (let dx = -halfW; dx <= halfW; dx++) {
      for (let dz = -halfD; dz <= halfD; dz++) {
        const isXEdge = Math.abs(dx) === halfW;
        const isZEdge = Math.abs(dz) === halfD;
        if (!isXEdge && !isZEdge) continue;

        const isCorner = isXEdge && isZEdge;
        const isDoorFace =
          (b.facing === 0 && dz === halfD && Math.abs(dx) <= 1) ||
          (b.facing === 1 && dz === -halfD && Math.abs(dx) <= 1) ||
          (b.facing === 2 && dx === halfW && Math.abs(dz) <= 1) ||
          (b.facing === 3 && dx === -halfW && Math.abs(dz) <= 1);

        if (isDoorFace && (wy <= 3 || (wy === 4 && (ns ? dx === 0 : dz === 0)))) {
          place(b.x + dx, y0 + wy, b.z + dz, VoxelId.AIR);
          continue;
        }

        const isSideLancet =
          wy >= 2 &&
          wy <= 4 &&
          !isCorner &&
          !isDoorFace &&
          (ns ? isXEdge && Math.abs(dz) <= 4 && dz % 3 === 0 : isZEdge && Math.abs(dx) <= 4 && dx % 3 === 0);
        const isRoseWindow =
          wy >= 3 &&
          wy <= 4 &&
          !isDoorFace &&
          (ns ? isZEdge && Math.abs(dx) <= 1 : isXEdge && Math.abs(dz) <= 1);

        if (isSideLancet || isRoseWindow) {
          place(b.x + dx, y0 + wy, b.z + dz, VoxelId.STAINED_GLASS);
        } else if (isCorner || wy === 1 || wy === wallH) {
          place(b.x + dx, y0 + wy, b.z + dz, masonry);
        } else {
          place(b.x + dx, y0 + wy, b.z + dz, plaster);
        }
      }
    }
  }

  const spanHalf = ns ? halfW : halfD;
  for (let layer = 0; layer <= spanHalf + 1; layer++) {
    const ry = y0 + wallH + layer;
    const span = spanHalf + 1 - layer;
    if (span < 0) break;

    if (ns) {
      for (let dz = -halfD - 1; dz <= halfD + 1; dz++) {
        for (let dx = -span; dx <= span; dx++) {
          const isOuter = Math.abs(dx) === span || span === 0;
          const isGable = Math.abs(dz) === halfD && Math.abs(dx) < span && layer > 0;
          if (isOuter) place(b.x + dx, ry, b.z + dz, spireMat);
          else if (isGable) place(b.x + dx, ry, b.z + dz, masonry);
        }
      }
    } else {
      for (let dx = -halfW - 1; dx <= halfW + 1; dx++) {
        for (let dz = -span; dz <= span; dz++) {
          const isOuter = Math.abs(dz) === span || span === 0;
          const isGable = Math.abs(dx) === halfW && Math.abs(dz) < span && layer > 0;
          if (isOuter) place(b.x + dx, ry, b.z + dz, spireMat);
          else if (isGable) place(b.x + dx, ry, b.z + dz, masonry);
        }
      }
    }
  }

  // Soaring Bell Tower (Clocher) & Tapered Spire — 27 blocks high!
  const towerOff = 3;
  const tx = b.x + (b.facing === 2 ? towerOff : b.facing === 3 ? -towerOff : 0);
  const tz = b.z + (b.facing === 0 ? towerOff : b.facing === 1 ? -towerOff : 0);

  for (let ty = wallH + 1; ty <= 17; ty++) {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const isEdge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        const isCorner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
        if (!isEdge) {
          place(tx + dx, y0 + ty, tz + dz, VoxelId.AIR);
          continue;
        }
        const isBelfryArch = ty >= 13 && ty <= 15 && !isCorner && (dx === 0 || dz === 0);
        const isClockFace = ty === 11 && !isCorner && (dx === 0 || dz === 0);
        if (isBelfryArch) {
          place(tx + dx, y0 + ty, tz + dz, VoxelId.AIR);
        } else if (isClockFace) {
          place(tx + dx, y0 + ty, tz + dz, VoxelId.WINDOW_LIT);
        } else {
          place(tx + dx, y0 + ty, tz + dz, isCorner || ty === 17 ? masonry : plaster);
        }
      }
    }
  }

  place(tx, y0 + 16, tz, VoxelId.TIMBER_DARK);
  place(tx, y0 + 15, tz, VoxelId.BANNER_GOLD);
  place(tx, y0 + 14, tz, VoxelId.BANNER_GOLD);

  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      place(tx + dx, y0 + 18, tz + dz, spireMat);
    }
  }
  for (let sy = 19; sy <= 21; sy++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (sy === 21 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
        place(tx + dx, y0 + sy, tz + dz, spireMat);
      }
    }
  }
  for (let sy = 22; sy <= 25; sy++) {
    place(tx, y0 + sy, tz, spireMat);
  }
  place(tx, y0 + 26, tz, VoxelId.BANNER_GOLD);
  place(tx, y0 + 27, tz, VoxelId.BANNER_GOLD);

  const y1 = y0 + 1;
  if (ns) {
    const altarZ = b.facing === 0 ? b.z - halfD + 2 : b.z + halfD - 2;
    for (let dz = -halfD + 2; dz <= halfD - 1; dz++) {
      place(b.x, y1, b.z + dz, VoxelId.CARPET_RED);
    }
    for (let dz = -halfD + 4; dz <= halfD - 3; dz += 2) {
      place(b.x - 2, y1, b.z + dz, VoxelId.TABLE_WOOD);
      place(b.x - 3, y1, b.z + dz, VoxelId.TABLE_WOOD);
      place(b.x + 2, y1, b.z + dz, VoxelId.TABLE_WOOD);
      place(b.x + 3, y1, b.z + dz, VoxelId.TABLE_WOOD);
    }
    for (let dx = -1; dx <= 1; dx++) {
      place(b.x + dx, y1, altarZ, masonry);
    }
    place(b.x, y1 + 1, altarZ, VoxelId.BANNER_GOLD);
    place(b.x - 1, y1 + 1, altarZ, VoxelId.LANTERN);
    place(b.x + 1, y1 + 1, altarZ, VoxelId.LANTERN);
  } else {
    const altarX = b.facing === 2 ? b.x - halfW + 2 : b.x + halfW - 2;
    for (let dx = -halfW + 2; dx <= halfW - 1; dx++) {
      place(b.x + dx, y1, b.z, VoxelId.CARPET_RED);
    }
    for (let dx = -halfW + 4; dx <= halfW - 3; dx += 2) {
      place(b.x + dx, y1, b.z - 2, VoxelId.TABLE_WOOD);
      place(b.x + dx, y1, b.z - 3, VoxelId.TABLE_WOOD);
      place(b.x + dx, y1, b.z + 2, VoxelId.TABLE_WOOD);
      place(b.x + dx, y1, b.z + 3, VoxelId.TABLE_WOOD);
    }
    for (let dz = -1; dz <= 1; dz++) {
      place(altarX, y1, b.z + dz, masonry);
    }
    place(altarX, y1 + 1, b.z, VoxelId.BANNER_GOLD);
    place(altarX, y1 + 1, b.z - 1, VoxelId.LANTERN);
    place(altarX, y1 + 1, b.z + 1, VoxelId.LANTERN);
  }

  place(b.x, y0 + wallH - 1, b.z, VoxelId.LANTERN);
}

function stampWindmillTower(
  wm: WindmillBlueprint,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  place: PlaceVoxelFn
): void {
  if (
    wm.x + 5 < chunkBaseX ||
    wm.x - 5 >= chunkBaseX + CHUNK_SIZE ||
    wm.z + 5 < chunkBaseZ ||
    wm.z - 5 >= chunkBaseZ + CHUNK_SIZE
  ) {
    return;
  }

  // Flat 1.0m stone foundation pad & air clearance for the 0.5m octagonal windmill tower!
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      if (Math.abs(dx) === 3 && Math.abs(dz) === 3) continue;
      for (let fy = -5; fy <= 0; fy++) {
        place(
          wm.x + dx,
          wm.baseY + fy,
          wm.z + dz,
          fy === 0 && Math.abs(dx) <= 2 && Math.abs(dz) <= 2 ? kingdom.theme.masonry : VoxelId.COBBLE
        );
      }
      for (let cy = 1; cy <= wm.height + 5; cy++) {
        place(wm.x + dx, wm.baseY + cy, wm.z + dz, VoxelId.AIR);
      }
    }
  }
}

function stampCastle(
  castle: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlaceVoxelFn
): void {
  const y0 = castle.baseY;
  const cx = castle.centerX;
  const cz = castle.centerZ;
  const wallR = 16;
  const masonry = kingdom.theme.masonry;

  // Stamp ONLY the flat 1.0m stone fortress terrace & cobblestone bailey courtyard,
  // clearing trees/terrain above. All crenellated walls, corner spire turrets, arched gatehouse,
  // 2-story Great Keep, stairs & royal furnishings are built at 0.5m/0.25m in DetailedSettlementSystem!
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = chunkBaseX + lx;
      const wz = chunkBaseZ + lz;
      const dx = wx - cx;
      const dz = wz - cz;
      const adx = Math.abs(dx);
      const adz = Math.abs(dz);

      if (adx > wallR + 2 || adz > wallR + 2) continue;

      for (let fy = y0 - 8; fy <= y0; fy++) {
        place(
          wx,
          fy,
          wz,
          fy === y0 && adx < wallR && adz < wallR && hash2D(wx, wz, seed) > 0.35
            ? VoxelId.COBBLE
            : masonry
        );
      }
      for (let cy = y0 + 1; cy <= y0 + 22; cy++) {
        place(wx, cy, wz, VoxelId.AIR);
      }
    }
  }
}

function stampRuins(
  ruins: LandmarkDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlaceVoxelFn
): void {
  const cx = ruins.centerX;
  const cz = ruins.centerZ;
  const y0 = ruins.baseY;
  const half = 11;

  // Stamp weathered mossy flagstones at baseY & clear trees above;
  // all fluted broken columns, collapsed stone arches, tower corner & crystal pedestal render at 0.5m/0.25m!
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = chunkBaseX + lx;
      const wz = chunkBaseZ + lz;
      const dx = wx - cx;
      const dz = wz - cz;
      const adx = Math.abs(dx);
      const adz = Math.abs(dz);
      if (adx > half + 1 || adz > half + 1) continue;

      const dist = Math.hypot(dx, dz);
      if (dist <= half + 0.8) {
        for (let fy = y0 - 5; fy <= y0; fy++) {
          const surface =
            fy === y0
              ? hash2D(wx, wz, seed + 41) > 0.48
                ? VoxelId.MOSSY_BRICK
                : hash2D(wx, wz, seed + 17) > 0.35
                  ? VoxelId.COBBLE
                  : VoxelId.FOREST_MOSS
              : VoxelId.STONE;
          place(wx, fy, wz, surface);
        }
        for (let cy = y0 + 1; cy <= y0 + 16; cy++) {
          place(wx, cy, wz, VoxelId.AIR);
        }
      }
    }
  }
}

function stampDiscoveryFoundationPad(
  lm: LandmarkDescriptor,
  kingdom: KingdomDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: PlaceVoxelFn
): void {
  const cx = lm.centerX;
  const cz = lm.centerZ;
  const y0 = lm.baseY;
  const padR =
    lm.kind === 'stone_circle'
      ? 12
      : lm.kind === 'observatory'
        ? 10
        : lm.kind === 'shrine'
          ? 9
          : 8; // lighthouse

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = chunkBaseX + lx;
      const wz = chunkBaseZ + lz;
      const dx = wx - cx;
      const dz = wz - cz;
      const dist = Math.hypot(dx, dz);
      if (dist > padR + 1.5) continue;

      const isInner = dist <= padR;
      if (!isInner) continue;

      let topMat: VoxelId = VoxelId.COBBLE;
      if (lm.kind === 'lighthouse') {
        topMat = dist <= 5.5 ? kingdom.theme.masonry : VoxelId.COASTAL_ROCK;
      } else if (lm.kind === 'observatory') {
        topMat = dist <= 6.8 ? VoxelId.WHITE_MARBLE : VoxelId.STONE_BRICK;
      } else if (lm.kind === 'shrine') {
        topMat =
          dist <= 4.2
            ? VoxelId.MOSSY_BRICK
            : hash2D(wx, wz, seed + 23) > 0.5
              ? VoxelId.FOREST_MOSS
              : VoxelId.MEADOW_GRASS;
      } else {
        // stone_circle
        topMat =
          dist <= 2.4
            ? VoxelId.MOSSY_BRICK
            : hash2D(wx, wz, seed + 61) > 0.65
              ? VoxelId.PATH_GRAVEL
              : VoxelId.MEADOW_GRASS;
      }

      for (let fy = y0 - 7; fy <= y0; fy++) {
        place(wx, fy, wz, fy === y0 ? topMat : VoxelId.STONE);
      }
      for (let cy = y0 + 1; cy <= y0 + 24; cy++) {
        place(wx, cy, wz, VoxelId.AIR);
      }
    }
  }
}

function pointToSegmentDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 0.001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}
