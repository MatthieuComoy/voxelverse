import * as THREE from 'three';
import {
  BiomeId,
  HarborPierBlueprint,
  HarborPostPrompt,
  HarborStationContext,
  KingdomCrestData,
  LandmarkDescriptor,
  SettlementTier,
  ShipDestination,
  ShipVoyageState,
} from '../types';
import { Language } from '../i18n';
import { ENTITY_UNLOAD_RADIUS, SEA_LEVEL } from '../constants';
import { hash2D } from './noise';
import { WorldGenerator } from './worldGen';
import {
  BV,
  MV,
  buildHumanoidRig,
  buildVoxelLantern,
  compileVolumeMesh,
  compileVolumeWithEmissive,
  hexToPal,
  HumanoidRig,
  safeDisposeObject3D,
  shadeHex,
  voxCylinderY,
  voxDiskZ,
  voxLine,
} from './microVoxelActors';
import { CustomPaletteEntry, VoxelVolume } from './voxelVolumeMesher';

export const SHIP_CRUISE_SPEED = 20.5; // m/s — brisk maritime sailing over open water
export const HARBOR_POST_INTERACT_DIST = 9.5;
const SHIP_WATERLINE_Y = SEA_LEVEL + 0.84;

const HARBOR_MASTER_NAMES = [
  'Capitaine Renaud',
  'Amirale Solène',
  'Maître Corin',
  'Capitaine Maren',
  'Timonier Bastien',
  'Capitaine Isolde',
  'Maître Thibault',
  'Amirale Oriane',
  'Capitaine Dorian',
  'Maître Ysaline',
  'Capitaine Gawain',
  'Amirale Céleste',
];

const VESSEL_NAMES_FR = [
  'L’Étoile des Vents',
  'Le Courrier Royal',
  'La Mouette d’Or',
  'L’Horizon d’Azur',
  'Le Trident du Nord',
  'La Brise d’Écume',
  'Le Soleil Levant',
  'La Caravelle d’Ambre',
  'L’Albatros Vaillant',
  'La Perle des Flots',
];

const VESSEL_NAMES_EN = [
  'Star of the Winds',
  'The Royal Packet',
  'Golden Gull',
  'Azure Horizon',
  'Northern Trident',
  'Seafoam Breeze',
  'Rising Sun',
  'Amber Caravel',
  'Valiant Albatross',
  'Pearl of the Tides',
];

interface ShipVisualRig {
  root: THREE.Group;
  hullGroup: THREE.Group;
  sails: THREE.Mesh[];
  pennant: THREE.Mesh;
  rudder: THREE.Mesh;
  helmWheel: THREE.Group;
  lanternMats: THREE.MeshStandardMaterial[];
  captainRig: HumanoidRig;
  lookoutLocalPos: THREE.Vector3;
}

export interface HarborBerthAnchor {
  pier: HarborPierBlueprint;
  sideSign: 1 | -1;
  /** Walkable point on the Grand Quay deck where the Harbor Master & boarding booth sit */
  quayX: number;
  quayY: number;
  quayZ: number;
  quayYaw: number;
  /** Deep-water mooring point alongside the Grand Quay for the packet ship */
  berthX: number;
  berthZ: number;
  berthYaw: number;
  /** Open-water channel buoy seaward of the harbor entrance */
  channelX: number;
  channelZ: number;
  /** True if the harbor has verified open deep water ahead of the berth */
  hasOpenWater: boolean;
}

interface HarborPostActor {
  landmark: LandmarkDescriptor;
  anchor: HarborBerthAnchor;
  harborMasterName: string;
  vesselName: string;
  root: THREE.Group;
  boothGroup: THREE.Group;
  gangplank: THREE.Group;
  mooredShip: ShipVisualRig;
  masterRig: HumanoidRig;
  masterBaseY: number;
  postLanternMats: THREE.MeshStandardMaterial[];
}

interface SeaRoutePlan {
  points: THREE.Vector3[];
  cumDist: number[];
  totalDist: number;
}

interface ActiveShipVoyage {
  originLandmark: LandmarkDescriptor;
  destLandmark: LandmarkDescriptor;
  destAnchor: HarborBerthAnchor;
  kingdomName: string;
  vesselName: string;
  ship: ShipVisualRig;
  points: THREE.Vector3[];
  cumDist: number[];
  totalDist: number;
  traveled: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  pitch: number;
  waveAudioAccum: number;
}

interface WakePuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

const _tmpVec = new THREE.Vector3();
const _tmpForward = new THREE.Vector3();
const _seatWorldOut = new THREE.Vector3();

function hexToInt(hex: string | undefined, fallback: number): number {
  if (!hex) return fallback;
  const clean = hex.replace('#', '');
  const parsed = parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return current + diff * (1 - Math.exp(-lambda * dt));
}



/**
 * Returns true if a landmark is a major port settlement eligible for grand maritime ship lines
 * (port capitals, port cities, or coastal harbor towns with harbor piers).
 */
export function isGrandPortCity(lm: LandmarkDescriptor): boolean {
  if (!lm.piers || lm.piers.length === 0) return false;
  return lm.kind === 'city' || lm.tier === 'capital' || lm.tier === 'town';
}

/**
 * Distance-scaled gold coin fare for maritime packet ship crossings.
 * Long open-sea voyages between distant port cities cost proportionally more gold.
 */
export function computeShipFare(distanceMeters: number): number {
  const safeDist = Math.max(0, distanceMeters);
  return Math.max(10, Math.round(8 + safeDist / 85));
}

function pickHarborMasterName(landmark: LandmarkDescriptor, seed: number): string {
  const idx = Math.floor(
    hash2D(landmark.centerX * 0.17, landmark.centerZ * 0.19, seed + 8209) *
      HARBOR_MASTER_NAMES.length
  );
  return HARBOR_MASTER_NAMES[Math.min(HARBOR_MASTER_NAMES.length - 1, idx)];
}

function pickVesselName(landmark: LandmarkDescriptor, seed: number, lang: Language): string {
  const pool = lang === 'fr' ? VESSEL_NAMES_FR : VESSEL_NAMES_EN;
  const idx = Math.floor(
    hash2D(landmark.centerX * 0.11, landmark.centerZ * 0.23, seed + 4417) * pool.length
  );
  return pool[Math.min(pool.length - 1, idx)];
}

function getVesselClassLabel(tier: SettlementTier, lang: Language): string {
  if (tier === 'capital') {
    return lang === 'fr' ? 'Galion royal de ligne' : 'Royal Line Galleon';
  }
  if (tier === 'city') {
    return lang === 'fr' ? 'Grande caravelle marchande' : 'Grand Merchant Caravel';
  }
  return lang === 'fr' ? 'Brick côtier de liaison' : 'Coastal Packet Brig';
}

function formatPortTierLabel(tier: SettlementTier, lang: Language): string {
  if (lang === 'fr') {
    if (tier === 'capital') return 'Capitale portuaire';
    if (tier === 'city') return 'Cité portuaire';
    return 'Bourg portuaire';
  }
  if (tier === 'capital') return 'Maritime Capital';
  if (tier === 'city') return 'Port City';
  return 'Harbor Town';
}

/**
 * Checks whether a world XZ coordinate has enough navigable water depth & hull clearance
 * for a grand sailing ship (~4.5m beam).
 */
function isShipWaterNavigable(
  worldGen: WorldGenerator,
  wx: number,
  wz: number,
  clearanceRadius = 4.5,
  minDepthBelowSea = 0.9
): boolean {
  const center = worldGen.sampleBaseTerrain(wx, wz);
  if (center.rawHeight > SEA_LEVEL - minDepthBelowSea) return false;
  if (clearanceRadius <= 0) return true;
  const offsets: Array<[number, number]> = [
    [clearanceRadius, 0],
    [-clearanceRadius, 0],
    [0, clearanceRadius],
    [0, -clearanceRadius],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const q = worldGen.sampleBaseTerrain(wx + offsets[i][0], wz + offsets[i][1]);
    if (q.rawHeight > SEA_LEVEL - 0.5) return false;
  }
  return true;
}

/**
 * Computes the deterministic Harbor Master booth spot on the Grand Quay, deep-water ship berth
 * alongside the quay, and open-water departure buoy for a port city.
 */
export function computeHarborBerthAnchor(
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator
): HarborBerthAnchor | null {
  if (!landmark.piers || landmark.piers.length === 0) return null;
  const pier = landmark.piers.find((p) => p.isGrandQuay) ?? landmark.piers[0];
  const perpX = -pier.dirZ;
  const perpZ = pier.dirX;
  const halfW = pier.width * 0.5;
  const berthYaw = Math.atan2(pier.dirX, pier.dirZ);

  // Evaluate starboard (+1, preferred) vs port (-1) deep-water berth beside the outer half of the Grand Quay
  const alongBerth = Math.max(10, pier.length - 8.5);
  const lateralBerth = halfW + 3.6;

  let chosenSide: 1 | -1 = 1;
  let bestSideScore = -Infinity;
  for (const side of [1, -1] as const) {
    const bx = pier.startX + pier.dirX * alongBerth + perpX * lateralBerth * side;
    const bz = pier.startZ + pier.dirZ * alongBerth + perpZ * lateralBerth * side;
    let score = side === 1 ? 4 : 0; // slight preference for starboard so small skiffs stay on port (-1)
    for (const dAlong of [-5, 0, 5, 11]) {
      const sx = bx + pier.dirX * dAlong;
      const sz = bz + pier.dirZ * dAlong;
      const q = worldGen.sampleBaseTerrain(sx, sz);
      if (q.rawHeight <= SEA_LEVEL - 1.5) score += 6;
      else if (q.rawHeight <= SEA_LEVEL - 0.6) score += 2;
      else score -= 18;
    }
    if (score > bestSideScore) {
      bestSideScore = score;
      chosenSide = side;
    }
  }

  const berthX = pier.startX + pier.dirX * alongBerth + perpX * lateralBerth * chosenSide;
  const berthZ = pier.startZ + pier.dirZ * alongBerth + perpZ * lateralBerth * chosenSide;

  // Walkable spot on the Grand Quay right beside the boarding gangplank
  const quayAlong = Math.max(8, alongBerth - 1.5);
  const quayLat = (Math.max(1, Math.floor(halfW) - 1.2)) * chosenSide;
  const quayX = pier.startX + pier.dirX * quayAlong + perpX * quayLat;
  const quayZ = pier.startZ + pier.dirZ * quayAlong + perpZ * quayLat;
  const quayY = pier.baseY + 1;
  // Face toward the boarding gangplank / ship side
  const quayYaw = Math.atan2(perpX * chosenSide, perpZ * chosenSide);

  // Locate a verified open-water departure buoy seaward of the harbor quay with a clear water chord from berth
  let channelX = berthX + pier.dirX * 24;
  let channelZ = berthZ + pier.dirZ * 24;
  let hasOpenWater = false;

  const berthQ = worldGen.sampleBaseTerrain(berthX, berthZ);
  const berthWaterOk = berthQ.rawHeight <= SEA_LEVEL - 0.25;

  const forwardSteps = [18, 30, 46, 66, 92, 124, 160];
  const lateralFans = [0, chosenSide * 14, -chosenSide * 14, chosenSide * 30, -chosenSide * 30, chosenSide * 50, -chosenSide * 50];
  if (berthWaterOk) {
    outer: for (let fi = 0; fi < forwardSteps.length; fi++) {
      for (let li = 0; li < lateralFans.length; li++) {
        const cx = berthX + pier.dirX * forwardSteps[fi] + perpX * lateralFans[li];
        const cz = berthZ + pier.dirZ * forwardSteps[fi] + perpZ * lateralFans[li];
        if (
          isShipWaterNavigable(worldGen, cx, cz, 5.5, 1.05) &&
          isStraightSeaChordClear(worldGen, berthX, berthZ, cx, cz, 7, 2.2, 0.35)
        ) {
          channelX = cx;
          channelZ = cz;
          hasOpenWater = true;
          break outer;
        }
      }
    }

    // Fallback gentler depth check for sheltered coastal coves & fjords (still strictly water-only chord!)
    if (!hasOpenWater) {
      outer2: for (let fi = 0; fi < forwardSteps.length; fi++) {
        for (let li = 0; li < lateralFans.length; li++) {
          const cx = berthX + pier.dirX * forwardSteps[fi] + perpX * lateralFans[li];
          const cz = berthZ + pier.dirZ * forwardSteps[fi] + perpZ * lateralFans[li];
          if (
            isShipWaterNavigable(worldGen, cx, cz, 3.2, 0.5) &&
            isStraightSeaChordClear(worldGen, berthX, berthZ, cx, cz, 6, 1.5, 0.25)
          ) {
            channelX = cx;
            channelZ = cz;
            hasOpenWater = true;
            break outer2;
          }
        }
      }
    }
  }

  return {
    pier,
    sideSign: chosenSide,
    quayX,
    quayY,
    quayZ,
    quayYaw,
    berthX,
    berthZ,
    berthYaw,
    channelX,
    channelZ,
    hasOpenWater,
  };
}

/**
 * Builds a grand 100% micro-voxel sailing packet ship (~13.8m long, ~4.6m beam, ~11.8m mainmast)
 * sculpted at BV = 0.125m (curved clinker hull, decks, stern castle, masts, crow's nests, rigging,
 * billowing kingdom-striped sails) and MV = 0.0625m (helm wheel, rudder, heraldic pennant, brass lanterns).
 * Pivot is at waterline y = 0.00m.
 */
function buildPacketShipRig(
  primaryHex: number,
  secondaryHex: number,
  accentHex: number,
  seed: number,
  isGalleon: boolean
): ShipVisualRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x462b18, 0.025),                  // deep oak keel, trim & gunwale
    2: hexToPal(0x6e472a, 0.03),                   // warm oak hull planking
    3: hexToPal(0x9a6f44, 0.025),                  // sunlit deck planks
    4: hexToPal(0x7c5431, 0.025),                  // masts, spars & barrels
    5: hexToPal(primaryHex, 0.02),                 // kingdom primary livery
    6: hexToPal(secondaryHex, 0.02),               // kingdom secondary livery
    7: hexToPal(accentHex, 0.018),                 // gilded brass & gold trim
    8: hexToPal(0x2c313a, 0.02),                   // forged iron anchor, hoops & brackets
    9: hexToPal(0xbfa478, 0.025),                  // hemp rigging shrouds & stays
    10: hexToPal(0xf7efe0, 0.015),                 // cream woven sailcloth
    11: hexToPal(shadeHex(0xf7efe0, 0.90), 0.015), // sail hem & fold shadow
    12: hexToPal(0xa97e4e, 0.03),                  // cargo crate pine
    13: hexToPal(0xd6c29d, 0.03),                  // burlap supply sack
    14: hexToPal(0xffdf96, 0.015, 1),              // warm emissive cabin glass
  };

  const cabinWindowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0xffa83c,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  const lanternMats: THREE.MeshStandardMaterial[] = [cabinWindowMat];

  // Preserve exact deck elevation heights relative to waterline y = 0.0m
  const wy0 = 8; // vy = 8 is waterline y = 0.0m (keel goes down to -1.0m)
  const vyMain = wy0 + 13;                      // 1.625m (main deck)
  const vyFore = wy0 + 19;                      // 2.375m (forecastle deck)
  const vyQuarter = wy0 + (isGalleon ? 25 : 24); // 3.125m / 3.000m (quarterdeck)
  const mainDeckY = (vyMain - wy0) * BV;
  const foreDeckY = (vyFore - wy0) * BV;
  const quarterDeckY = (vyQuarter - wy0) * BV;

  // ==========================================================================
  // 1. SCULPTED CURVED VOXEL HULL, DECKS, STERN CASTLE, CARGO & ANCHOR (0.125m)
  // ==========================================================================
  // X: 0..41 (cx = 21 -> ±2.625m), Y: 0..49 (y = -1.0m..+5.125m), Z: 0..119 (cz = 52 -> -6.5m..+8.375m)
  const hullVol = new VoxelVolume(42, 50, 120, BV);
  const cx = 21;
  const cz = 52;

  for (let vz = 2; vz <= 112; vz++) {
    const z = (vz - cz) * BV;
    // Graceful maritime hull beam curve: wide midship, rounded stern, sharp cutwater prow
    let beamFrac = 1.0;
    if (z > 2.4) {
      const t = Math.min(1, (z - 2.4) / 5.1);
      beamFrac = Math.pow(1 - t * t, 0.62);
    } else if (z < -2.6) {
      const t = Math.min(1, (-2.6 - z) / 3.85);
      beamFrac = Math.max(0.58, 1 - t * t * 0.42);
    }

    const isStern = z <= -2.1;
    const isFore = z >= 3.6;
    const sheerV = z > 4.0 ? Math.min(3, Math.round(((z - 4.0) / 3.5) * 3)) : 0;

    const topHullVy = isStern
      ? vyQuarter + 7
      : isFore
        ? vyFore + 5 + Math.min(2, sheerV)
        : vyMain + 7;

    const bottomVy =
      z > 4.8
        ? wy0 - 6 + Math.round(((z - 4.8) / 2.7) * 10)
        : z < -4.8
          ? wy0 - 6 + Math.round(((-4.8 - z) / 1.5) * 4)
          : wy0 - 7;

    for (let vy = Math.max(1, bottomVy); vy <= Math.min(48, topHullVy); vy++) {
      let vertFrac = 1.0;
      if (vy < vyMain) {
        const u = Math.max(0, (vy - bottomVy) / Math.max(1, vyMain - bottomVy));
        vertFrac = 0.24 + 0.76 * Math.pow(u, 0.5);
      } else if (vy > vyMain + 2) {
        vertFrac = Math.max(0.86, 1.0 - (vy - (vyMain + 2)) * 0.01);
      }

      const halfW = Math.max(0, Math.round(18 * beamFrac * vertFrac));
      if (halfW === 0 && vy < vyMain) continue;

      let sideMat = 2;
      if (vy <= bottomVy + 1 || vy === topHullVy) sideMat = 1;
      else if (vy === wy0 + 1 || vy === wy0 + 2) sideMat = 1;
      else if (vy === vyMain - 3 || vy === vyMain - 2) sideMat = 5; // kingdom sheer band
      else if (vy === vyMain - 4) sideMat = 7; // gilded sheer pinstripe
      else if (isStern && vy >= vyQuarter + 2 && vy <= vyQuarter + 4) sideMat = 5;
      else if (vy % 4 === 0) sideMat = 1; // horizontal strake seam

      if (vy < vyMain) {
        hullVol.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, sideMat);
      } else if (vy === vyMain) {
        hullVol.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, 3);
        hullVol.set(cx - halfW, vy, vz, sideMat);
        hullVol.set(cx + halfW, vy, vz, sideMat);
      } else if (isFore && vy === vyFore) {
        hullVol.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, 3);
        hullVol.set(cx - halfW, vy, vz, 1);
        hullVol.set(cx + halfW, vy, vz, 1);
      } else if (isStern && vy === vyQuarter) {
        hullVol.fillBox(cx - halfW, vy, vz, cx + halfW, vy, vz, 3);
        hullVol.set(cx - halfW, vy, vz, 1);
        hullVol.set(cx + halfW, vy, vz, 1);
      } else {
        // Bulwark side walls & carved quarterdeck balustrade openings
        const thick = vy <= vyMain + 6 ? 2 : 1;
        for (let t = 0; t < thick && t <= halfW; t++) {
          hullVol.set(cx - halfW + t, vy, vz, t === 0 ? sideMat : 1);
          hullVol.set(cx + halfW - t, vy, vz, t === 0 ? sideMat : 1);
        }
        // Baluster cutouts on quarterdeck upper rail
        if (isStern && vy > vyQuarter + 4 && vy < vyQuarter + 7 && vz % 5 !== 0) {
          hullVol.set(cx - halfW, vy, vz, 0);
          hullVol.set(cx + halfW, vy, vz, 0);
        }
        // Enclosed captain's cabin front/back walls below quarterdeck
        if (isStern && vy > vyMain && vy < vyQuarter) {
          if (vz <= 5 || (vz >= 34 && vz <= 35)) {
            hullVol.fillBox(cx - halfW + 1, vy, vz, cx + halfW - 1, vy, vz, 2);
          }
        }
        // Forecastle aft bulkhead below foredeck
        if (isFore && vy > vyMain && vy < vyFore && vz >= 80 && vz <= 81) {
          hullVol.fillBox(cx - halfW + 1, vy, vz, cx + halfW - 1, vy, vz, 1);
        }
      }
    }
  }

  // Carved prow cutwater stempost & gilded figurehead beak
  voxLine(hullVol, cx, wy0 - 2, 106, cx, vyFore + 6, 117, 1, 1);
  hullVol.fillBox(cx - 1, vyFore + 3, 113, cx + 1, vyFore + 6, 118, 7);

  // 4 Brass-rimmed hull portholes per flank with glowing cabin light
  for (const pzWorld of [-2.4, -0.6, 1.2, 3.0]) {
    const pvz = Math.round(pzWorld / BV) + cz;
    const pvy = wy0 + 7;
    for (const side of [-1, 1]) {
      let outerX = cx + side * 17;
      for (let x = 20; x >= 4; x--) {
        if (hullVol.get(cx + side * x, pvy, pvz) !== 0) {
          outerX = cx + side * x;
          break;
        }
      }
      hullVol.fillBox(outerX, pvy - 1, pvz - 1, outerX, pvy + 1, pvz + 1, 7);
      hullVol.set(outerX, pvy, pvz, 14);
    }
  }

  // Stern transom glowing windows, gilded gallery ledge & kingdom crest above quarterdeck
  const sternZ = 3;
  hullVol.fillBox(cx - 16, vyMain + 1, sternZ - 2, cx + 16, vyMain + 2, sternZ + 1, 7);
  for (const wx of [-9, 0, 9]) {
    hullVol.fillBox(cx + wx - 3, vyMain + 3, sternZ - 1, cx + wx + 3, vyQuarter - 2, sternZ + 1, 1);
    hullVol.fillBox(cx + wx - 2, vyMain + 4, sternZ - 1, cx + wx + 2, vyQuarter - 3, sternZ, 14);
    hullVol.fillBox(cx + wx, vyMain + 4, sternZ - 1, cx + wx, vyQuarter - 3, sternZ - 1, 7);
  }
  hullVol.fillBox(cx - 13, vyQuarter + 1, sternZ, cx + 13, vyQuarter + 7, sternZ + 1, 1);
  hullVol.fillBox(cx - 12, vyQuarter + 2, sternZ, cx + 12, vyQuarter + 6, sternZ, 5);
  hullVol.fillBox(cx - 3, vyQuarter + 2, sternZ - 1, cx + 3, vyQuarter + 6, sternZ, 7);
  hullVol.fillBox(cx - 2, vyQuarter + 3, sternZ - 1, cx + 2, vyQuarter + 5, sternZ - 1, 6);

  // Forward quarterdeck overlook railing (open center sightline for passenger vista)
  const overZ = cz - 17;
  hullVol.fillBox(cx - 10, vyQuarter + 6, overZ, cx + 10, vyQuarter + 7, overZ, 1);
  for (const fx of [-10, -5, 0, 5, 10]) {
    hullVol.fillBox(cx + fx, vyQuarter + 1, overZ, cx + fx, vyQuarter + 6, overZ, 1);
  }

  // Twin side wooden stairs ascending from main deck to quarterdeck
  for (const side of [-1, 1]) {
    const sx0 = side < 0 ? cx - 14 : cx + 10;
    const stairSteps = Math.floor((vyQuarter - vyMain) / 2);
    for (let s = 0; s < stairSteps; s++) {
      hullVol.fillBox(
        sx0,
        vyMain + 1 + s * 2,
        overZ + 1 + (stairSteps - 1 - s) * 2,
        sx0 + 4,
        vyMain + 2 + s * 2,
        overZ + 2 + (stairSteps - 1 - s) * 2,
        3
      );
    }
  }

  // Captain's cabin doorway facing main deck
  hullVol.fillBox(cx - 3, vyMain + 1, 35, cx + 3, vyMain + 9, 35, 1);
  hullVol.fillBox(cx - 2, vyMain + 2, 36, cx + 2, vyMain + 8, 36, 4);
  hullVol.set(cx + 1, vyMain + 5, 36, 7);

  // Quarterdeck helm binnacle pedestal
  hullVol.fillBox(cx - 2, vyQuarter + 1, cz - 36, cx + 2, vyQuarter + 8, cz - 34, 1);
  hullVol.fillBox(cx - 1, vyQuarter + 9, cz - 36, cx + 1, vyQuarter + 9, cz - 34, 7);

  // Main deck slatted cargo hatch
  hullVol.fillBox(cx - 7, vyMain + 1, cz + 4, cx + 7, vyMain + 2, cz + 19, 1);
  for (let gx = -5; gx <= 5; gx += 2) {
    hullVol.fillBox(cx + gx, vyMain + 2, cz + 5, cx + gx, vyMain + 2, cz + 18, 4);
  }
  for (let gz = 6; gz <= 17; gz += 3) {
    hullVol.fillBox(cx - 6, vyMain + 2, cz + gz, cx + 6, vyMain + 2, cz + gz, 4);
  }

  // Stacked voxel cargo crates, burlap sack & iron-hooped rum barrels
  hullVol.fillBox(cx - 13, vyMain + 1, cz + 1, cx - 8, vyMain + 5, cz + 6, 12);
  hullVol.fillBox(cx - 13, vyMain + 1, cz + 1, cx - 8, vyMain + 1, cz + 6, 1);
  hullVol.fillBox(cx - 13, vyMain + 5, cz + 1, cx - 8, vyMain + 5, cz + 6, 1);
  hullVol.fillBox(cx - 12, vyMain + 6, cz + 2, cx - 9, vyMain + 9, cz + 5, 13);
  for (const bz of [-4, 1]) {
    voxCylinderY(hullVol, cx + 11, cz + bz, vyMain + 1, vyMain + 6, 2.2, 4);
    voxCylinderY(hullVol, cx + 11, cz + bz, vyMain + 2, vyMain + 2, 2.3, 8, 1.6);
    voxCylinderY(hullVol, cx + 11, cz + bz, vyMain + 5, vyMain + 5, 2.3, 8, 1.6);
  }

  // Heavy forged iron anchor stowed at starboard bow
  const ancX = cx + 14;
  const ancZ = cz + 42;
  hullVol.fillBox(ancX, vyMain - 4, ancZ, ancX + 1, vyMain + 5, ancZ + 1, 8);
  hullVol.fillBox(ancX, vyMain + 4, ancZ - 2, ancX + 1, vyMain + 4, ancZ + 3, 1);
  voxLine(hullVol, ancX + 1, vyMain - 4, ancZ, ancX + 1, vyMain - 2, ancZ - 3, 8, 0);
  voxLine(hullVol, ancX + 1, vyMain - 4, ancZ, ancX + 1, vyMain - 2, ancZ + 4, 8, 0);

  // Stern lantern iron stanchions
  for (const lx of [-14, 14]) {
    hullVol.fillBox(cx + lx, vyQuarter + 7, 3, cx + lx, vyQuarter + 12, 3, 8);
  }

  const hullCompiled = compileVolumeWithEmissive(
    hullVol,
    P,
    -cx * BV,
    -wy0 * BV,
    -cz * BV,
    {
      seed: seed + 11,
      emissiveMaterial: cabinWindowMat,
    }
  );
  hullGroup.add(hullCompiled.group);

  // ==========================================================================
  // 2. MASTS, CROW'S NESTS, YARDARMS, BOWSPRIT & RIGGING SHROUDS (0.125m)
  // ==========================================================================
  const mainMastH = isGalleon ? 10.75 : 9.75;
  const mainMastZ = -0.375;
  const foreMastH = isGalleon ? 8.375 : 7.625;
  const foreMastZ = 3.75;

  const rigVol = new VoxelVolume(52, 92, 126, BV);
  const rcx = 26;
  const rcz = 44; // z = (vz - 44) * BV -> -5.5m to +10.25m
  const rigY0 = mainDeckY;
  const toRVz = (z: number) => Math.round(z / BV) + rcz;
  const toRVy = (y: number) => Math.round((y - rigY0) / BV);

  const buildVoxelMast = (zWorld: number, heightM: number, baseR: number, hasNest: boolean) => {
    const mz = toRVz(zWorld);
    const hV = Math.round(heightM / BV);
    for (let vy = 0; vy <= hV; vy++) {
      const r = Math.max(0.75, baseR * (1 - (vy / hV) * 0.44));
      voxCylinderY(rigVol, rcx, mz, vy, vy, r, 4);
    }
    rigVol.fillBox(rcx - 1, hV + 1, mz - 1, rcx + 1, hV + 2, mz + 1, 7);
    if (hasNest) {
      const ny = Math.round((heightM - 2.35) / BV);
      voxCylinderY(rigVol, rcx, mz, ny, ny + 1, 4.4, 1);
      voxCylinderY(rigVol, rcx, mz, ny + 2, ny + 5, 4.8, 1, 3.4);
      voxCylinderY(rigVol, rcx, mz, ny + 3, ny + 4, 4.9, 5, 4.0);
    }
  };

  buildVoxelMast(mainMastZ, mainMastH, 1.9, true);
  buildVoxelMast(foreMastZ, foreMastH, 1.6, isGalleon);

  // Horizontal yardarms with iron lashing collars
  const yardSpecs = [
    { z: mainMastZ + 0.25, y: mainDeckY + 5.75, halfW: 3.0 },
    { z: mainMastZ + 0.25, y: mainDeckY + mainMastH - 1.25, halfW: 2.125 },
    { z: foreMastZ + 0.25, y: mainDeckY + 5.125, halfW: 2.375 },
  ];
  for (const ys of yardSpecs) {
    const yv = toRVy(ys.y);
    const zv = toRVz(ys.z);
    const hw = Math.min(rcx - 1, Math.round(ys.halfW / BV));
    rigVol.fillBox(rcx - hw, yv, zv, rcx + hw, yv + 1, zv + 1, 4);
    rigVol.fillBox(rcx - 1, yv - 1, zv - 1, rcx + 1, yv + 1, zv + 1, 8);
  }

  // Slanted Bowsprit timber beam extending forward from the forecastle
  voxLine(rigVol, rcx, toRVy(foreDeckY + 0.35), toRVz(6.0), rcx, toRVy(foreDeckY + 1.85), toRVz(9.85), 4, 0.9);
  rigVol.fillBox(rcx - 1, toRVy(foreDeckY + 1.85), toRVz(9.8), rcx + 1, toRVy(foreDeckY + 1.95), toRVz(9.95), 7);

  // Rigging shrouds, forestay & mainstay rasterized crisply on the BV voxel grid
  for (const side of [-1, 1]) {
    for (const zOff of [-0.6, 0.0, 0.6]) {
      voxLine(
        rigVol,
        rcx + side * 16,
        toRVy(mainDeckY + 0.8),
        toRVz(mainMastZ + zOff),
        rcx + side * 2,
        toRVy(mainDeckY + mainMastH - 2.35),
        toRVz(mainMastZ),
        9,
        0
      );
    }
    for (const zOff of [-0.4, 0.4]) {
      voxLine(
        rigVol,
        rcx + side * 14,
        toRVy(foreDeckY + 0.5),
        toRVz(foreMastZ + zOff),
        rcx + side * 2,
        toRVy(mainDeckY + foreMastH - 1.5),
        toRVz(foreMastZ),
        9,
        0
      );
    }
  }
  voxLine(
    rigVol,
    rcx,
    toRVy(mainDeckY + foreMastH - 0.6),
    toRVz(foreMastZ),
    rcx,
    toRVy(foreDeckY + 1.8),
    toRVz(9.75),
    9,
    0
  );
  voxLine(
    rigVol,
    rcx,
    toRVy(mainDeckY + mainMastH - 1.2),
    toRVz(mainMastZ),
    rcx,
    toRVy(mainDeckY + foreMastH - 1.6),
    toRVz(foreMastZ),
    9,
    0
  );

  hullGroup.add(compileVolumeMesh(rigVol, P, -rcx * BV, rigY0, -rcz * BV, { seed: seed + 23 }));

  // ==========================================================================
  // 3. ANIMATED BILLOWING VOXEL SAILS (0.125m curved voxel sheets with stripes)
  // ==========================================================================
  const sails: THREE.Mesh[] = [];

  const buildBillowingVoxelSail = (
    widthM: number,
    heightM: number,
    yCenter: number,
    zPos: number,
    withHeraldicBand: boolean,
    sailSeed: number
  ) => {
    const sw = Math.max(8, Math.round(widthM / BV));
    const sh = Math.max(8, Math.round(heightM / BV));
    const bellyM = 0.72;
    const sd = Math.ceil(bellyM / BV) + 3;
    const v = new VoxelVolume(sw, sh, sd, BV);

    for (let y = 0; y < sh; y++) {
      const ny = (y / Math.max(1, sh - 1)) * 2 - 1;
      const isEdgeY = y === 0 || y === sh - 1;
      for (let x = 0; x < sw; x++) {
        const nx = (x / Math.max(1, sw - 1)) * 2 - 1;
        const isEdgeX = x === 0 || x === sw - 1;
        const belly = Math.max(0, (1 - nx * nx * 0.45) * (1 - ny * ny * 0.65)) * bellyM;
        const vz = Math.min(sd - 2, Math.max(0, Math.round(belly / BV)));
        const inHeraldicBand = withHeraldicBand && Math.abs(nx) < 0.28 && !isEdgeY;
        const inTrimBorder = withHeraldicBand && Math.abs(nx) >= 0.28 && Math.abs(nx) < 0.34 && !isEdgeY;
        const mat = isEdgeX || isEdgeY ? 11 : inHeraldicBand ? 5 : inTrimBorder ? 6 : 10;
        v.set(x, y, vz, mat);
        if (vz + 1 < sd && (isEdgeY || Math.abs(nx) < 0.65)) {
          v.set(x, y, vz + 1, mat);
        }
      }
    }

    const sailMesh = compileVolumeMesh(v, P, -(sw * 0.5) * BV, -(sh * 0.5) * BV, 0, {
      seed: sailSeed,
    });
    sailMesh.position.set(0, yCenter, zPos + 0.24);
    hullGroup.add(sailMesh);
    sails.push(sailMesh);
  };

  buildBillowingVoxelSail(5.5, 3.375, mainDeckY + 4.15, mainMastZ, true, seed + 31);
  buildBillowingVoxelSail(3.875, 2.0, mainDeckY + mainMastH - 2.32, mainMastZ, false, seed + 32);
  buildBillowingVoxelSail(4.25, 2.875, mainDeckY + 3.75, foreMastZ, true, seed + 33);

  // Sculpted Triangular Jib Sail along bowsprit forestay
  {
    const jibLenV = Math.round(5.4 / BV);
    const jibHeightV = Math.round(4.2 / BV);
    const jv = new VoxelVolume(6, jibHeightV, jibLenV, BV);
    for (let z = 0; z < jibLenV; z++) {
      const zt = z / Math.max(1, jibLenV - 1);
      const topY = Math.round((1 - zt) * (jibHeightV - 1));
      const botY = Math.round(zt * 3);
      for (let y = botY; y <= topY; y++) {
        const yt = (y - botY) / Math.max(1, topY - botY);
        const bulgeX = Math.round(Math.sin(zt * Math.PI) * Math.sin(yt * Math.PI) * 2.1);
        const mat = zt > 0.34 && zt < 0.56 ? 5 : 10;
        jv.set(2 + bulgeX, y, z, mat);
        jv.set(3 + bulgeX, y, z, mat);
      }
    }
    const jibMesh = compileVolumeMesh(jv, P, -2.5 * BV, 0, 0, { seed: seed + 34 });
    jibMesh.position.set(0, foreDeckY + 1.05, foreMastZ + 0.45);
    hullGroup.add(jibMesh);
    sails.push(jibMesh);
  }

  // ==========================================================================
  // 4. ANIMATED PENNANT, ARTICULATED RUDDER & SPOKED HELM WHEEL (MV = 0.0625m)
  // ==========================================================================
  const penVol = new VoxelVolume(2, 9, 36, MV);
  for (let z = 0; z < 36; z++) {
    const taper = Math.floor((z / 36) * 2.5);
    const isNotch = z > 29;
    for (let y = taper; y < 9 - taper; y++) {
      if (isNotch && y >= 3 && y <= 5) continue;
      const mat = y === 4 ? 6 : y === taper || y === 8 - taper ? 7 : 5;
      penVol.set(0, y, 35 - z, mat);
      penVol.set(1, y, 35 - z, mat);
    }
  }
  const pennant = compileVolumeMesh(penVol, P, -MV, -4.5 * MV, -36 * MV, { seed: seed + 41 });
  pennant.position.set(0, mainDeckY + mainMastH - 0.12, mainMastZ - 0.05);
  hullGroup.add(pennant);

  // Articulated stern oak & forged-iron rudder (THREE.Mesh matching ShipVisualRig)
  const rudVol = new VoxelVolume(4, 28, 17, MV);
  for (let y = 0; y < 28; y++) {
    const bladeLen = y < 16 ? 16 : Math.max(6, 16 - Math.round((y - 16) * 0.7));
    const isStrap = y === 4 || y === 14 || y === 23;
    rudVol.fillBox(1, y, 16 - bladeLen, 2, y, 16, isStrap ? 8 : 1);
  }
  const rudder = compileVolumeMesh(rudVol, P, -2 * MV, -14 * MV, -16 * MV, { seed: seed + 42 });
  rudder.position.set(0, 0.05, -6.28);
  hullGroup.add(rudder);

  // Articulated 8-spoked micro-voxel ship's helm wheel
  const helmWheel = new THREE.Group();
  helmWheel.position.set(0, quarterDeckY + 1.08, -4.22);
  const wheelVol = new VoxelVolume(21, 21, 5, MV);
  const wc = 10;
  voxDiskZ(wheelVol, wc, wc, 1, 3, 7.6, 7, 5.6); // gilded brass rim
  voxDiskZ(wheelVol, wc, wc, 0, 4, 2.2, 7);      // central brass hub
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    voxLine(wheelVol, wc, wc, 2, wc + dx * 9.5, wc + dy * 9.5, 2, 4, 0);
    wheelVol.set(Math.round(wc + dx * 9.6), Math.round(wc + dy * 9.6), 2, 7);
  }
  helmWheel.add(compileVolumeMesh(wheelVol, P, -wc * MV, -wc * MV, -2.5 * MV, { seed: seed + 43 }));
  hullGroup.add(helmWheel);

  // ==========================================================================
  // 5. WARM BRASS VOXEL SHIP LANTERNS & CAPTAIN RIG
  // ==========================================================================
  for (const lx of [-1.72, 1.72]) {
    const lantern = buildVoxelLantern();
    lantern.group.position.set(lx, quarterDeckY + 1.48, -6.2);
    lantern.group.scale.setScalar(1.22);
    hullGroup.add(lantern.group);
    lanternMats.push(lantern.glowMat);
  }
  const bowLantern = buildVoxelLantern();
  bowLantern.group.position.set(0, foreDeckY + 0.98, 6.22);
  bowLantern.group.scale.setScalar(1.1);
  hullGroup.add(bowLantern.group);
  lanternMats.push(bowLantern.glowMat);

  const captainRig = buildHumanoidRig({
    kind: 'merchant',
    tunicHex: primaryHex,
    sleeveHex: 0x303b4d,
    pantsHex: 0x2a2d36,
    cloakHex: primaryHex,
    hatHex: 0x262932,
    kPrimary: primaryHex,
    kSecondary: secondaryHex,
    kAccent: accentHex,
    seed: seed + 73,
  });
  captainRig.group.position.set(0, quarterDeckY + 0.08, -4.98);
  captainRig.leftArm.rotation.x = -0.82;
  captainRig.rightArm.rotation.x = -0.82;
  hullGroup.add(captainRig.group);

  const lookoutLocalPos = new THREE.Vector3(0, quarterDeckY + 0.08, -2.85);

  return {
    root,
    hullGroup,
    sails,
    pennant,
    rudder,
    helmWheel,
    lanternMats,
    captainRig,
    lookoutLocalPos,
  };
}

/**
 * Builds the 100% micro-voxel Harbor Master Wharf Hut/Booth & Wooden Boarding Gangplank (MV = 0.0625m).
 */
function buildHarborMasterBooth(
  primaryHex: number,
  secondaryHex: number,
  accentHex: number
): {
  boothGroup: THREE.Group;
  gangplank: THREE.Group;
  lanternMats: THREE.MeshStandardMaterial[];
} {
  const boothGroup = new THREE.Group();
  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x4b311d, 0.025),    // dark oak pillars, trim & counter top
    2: hexToPal(0x8d633d, 0.03),     // warm oak plank paneling
    3: hexToPal(primaryHex, 0.02),   // kingdom primary awning stripe
    4: hexToPal(secondaryHex, 0.02), // kingdom secondary awning stripe
    5: hexToPal(accentHex, 0.02),    // brass ship's bell & trim
    6: hexToPal(0xc2a87b, 0.03),     // coiled hemp mooring rope
    7: hexToPal(0xf4ead3, 0.015),    // maritime logbook & sea-chart parchment
    8: hexToPal(0x942f26, 0.02),     // red wax seal / bookmark ribbon
    9: hexToPal(0x2d323b, 0.02),     // forged iron bell hanger & brackets
  };

  // --- Harbor Master Wharf Booth / Hut (58 × 56 × 42 voxels @ MV = 0.0625m -> 3.625m × 3.5m × 2.625m) ---
  const bv = new VoxelVolume(58, 56, 42, MV);
  const bcx = 29;
  const bcz = 21;

  // Low timber floor sill
  bv.fillBox(bcx - 24, 0, bcz - 16, bcx + 24, 1, bcz + 16, 1);

  // Paneled oak ticket & manifest counter centered near z = -0.42m (vz = bcz - 7)
  bv.fillBox(bcx - 18, 2, bcz - 12, bcx + 18, 16, bcz - 2, 2);
  for (let x = bcx - 18; x <= bcx + 18; x += 9) {
    bv.fillBox(x, 2, bcz - 2, x + 1, 16, bcz - 2, 1);
  }
  bv.fillBox(bcx - 20, 16, bcz - 13, bcx + 20, 17, bcz - 1, 1);

  // Open maritime logbook & sculpted brass ship's bell on the counter
  bv.fillBox(bcx - 9, 18, bcz - 9, bcx - 1, 19, bcz - 4, 7);
  bv.fillBox(bcx - 5, 19, bcz - 9, bcx - 5, 19, bcz - 4, 8);
  voxCylinderY(bv, bcx + 12, bcz - 7, 18, 18, 2.5, 5);
  voxCylinderY(bv, bcx + 12, bcz - 7, 19, 20, 1.9, 5);
  voxCylinderY(bv, bcx + 12, bcz - 7, 21, 22, 1.1, 5);
  bv.set(bcx + 12, 23, bcz - 7, 9);

  // Half-height back weatherboard wall with pinned coastal chart
  bv.fillBox(bcx - 23, 2, bcz - 15, bcx + 23, 26, bcz - 14, 2);
  bv.fillBox(bcx - 23, 26, bcz - 15, bcx + 23, 27, bcz - 14, 1);
  bv.fillBox(bcx - 11, 17, bcz - 13, bcx + 9, 24, bcz - 13, 7);
  bv.set(bcx - 10, 23, bcz - 13, 8);
  bv.set(bcx + 8, 23, bcz - 13, 8);

  // 4 Timber corner pillars (px = ±1.45m -> ±23v, pz = ±0.92m -> ±15v) + eave ring & knee braces
  for (const px of [bcx - 23, bcx + 23]) {
    for (const pz of [bcz - 15, bcz + 15]) {
      bv.fillBox(px - 1, 0, pz - 1, px + 1, 45, pz + 1, 1);
    }
  }
  bv.fillBox(bcx - 24, 44, bcz - 16, bcx + 24, 46, bcz - 14, 1);
  bv.fillBox(bcx - 24, 44, bcz + 14, bcx + 24, 46, bcz + 16, 1);
  bv.fillBox(bcx - 24, 44, bcz - 16, bcx - 22, 46, bcz + 16, 1);
  bv.fillBox(bcx + 22, 44, bcz - 16, bcx + 24, 46, bcz + 16, 1);
  voxLine(bv, bcx - 22, 38, bcz + 15, bcx - 16, 44, bcz + 15, 1, 0.5);
  voxLine(bv, bcx + 22, 38, bcz + 15, bcx + 16, 44, bcz + 15, 1, 0.5);

  // Stepped kingdom-striped sloped harbor awning roof + scalloped front valance
  for (let z = 1; z <= 40; z++) {
    const ry = Math.max(44, Math.min(53, Math.round(52 - (z / 40) * 6)));
    for (let x = 2; x <= 55; x++) {
      const stripe = Math.floor((x - 2) / 9) % 2;
      const mat = stripe === 0 ? 3 : 4;
      bv.set(x, ry, z, mat);
      bv.set(x, ry + 1, z, mat);
    }
  }
  // Front scalloped pennant trim
  for (let x = 3; x <= 54; x++) {
    const drop = (x - 3) % 8 < 4 ? 3 : 2;
    const mat = Math.floor((x - 3) / 8) % 2 === 0 ? 5 : 3;
    bv.fillBox(x, 45 - drop, 40, x, 44, 40, mat);
  }

  // Sculpted coiled hemp mooring rope resting at front-left of kiosk
  voxCylinderY(bv, bcx - 18, bcz + 10, 0, 2, 4.4, 6, 1.8);
  voxCylinderY(bv, bcx - 18, bcz + 10, 3, 3, 3.8, 6, 2.3);

  boothGroup.add(compileVolumeMesh(bv, P, -bcx * MV, 0, -bcz * MV, { seed: 307 }));

  // Hanging brass wharf lantern at front-right pillar
  const lanternMats: THREE.MeshStandardMaterial[] = [];
  const lantern = buildVoxelLantern();
  lantern.group.position.set(1.45, 2.48, 1.02);
  lantern.group.scale.setScalar(1.2);
  boothGroup.add(lantern.group);
  lanternMats.push(lantern.glowMat);

  // --- 100% Micro-Voxel Wooden Boarding Gangplank (MV = 0.0625m) ---
  const gangplank = new THREE.Group();
  const gv = new VoxelVolume(24, 24, 58, MV);
  const gcx = 12;
  for (let z = 0; z < 56; z++) {
    const yFloor = Math.round(1 + (z / 56) * 5.5);
    gv.fillBox(gcx - 10, yFloor, z, gcx + 10, yFloor + 1, z, 2);
    gv.fillBox(gcx - 10, yFloor, z, gcx - 9, yFloor + 1, z, 1);
    gv.fillBox(gcx + 9, yFloor, z, gcx + 10, yFloor + 1, z, 1);
    if (z % 5 === 2) {
      gv.fillBox(gcx - 8, yFloor + 2, z, gcx + 8, yFloor + 2, z, 1);
    }
  }
  const postZs = [3, 27, 52];
  for (const sx of [-10, 10]) {
    for (const pz of postZs) {
      const yBase = Math.round(1 + (pz / 56) * 5.5);
      gv.fillBox(gcx + sx, yBase + 1, pz, gcx + sx, yBase + 15, pz + 1, 1);
    }
    for (let seg = 0; seg < 2; seg++) {
      const zA = postZs[seg];
      const zB = postZs[seg + 1];
      for (let z = zA; z <= zB; z++) {
        const t = (z - zA) / (zB - zA);
        const yRamp = 1 + (z / 56) * 5.5;
        const sag = Math.sin(t * Math.PI) * 1.4;
        gv.set(gcx + sx, Math.round(yRamp + 14 - sag), z, 6);
      }
    }
  }
  gangplank.add(compileVolumeMesh(gv, P, -gcx * MV, -MV, 0, { seed: 311 }));

  return { boothGroup, gangplank, lanternMats };
}

/**
 * Min-heap for fast A* maritime sea-lane pathfinding over open ocean & coastal bays.
 */
class SeaMinHeap {
  private readonly keys: number[] = [];
  private readonly scores: number[] = [];

  public get size(): number {
    return this.keys.length;
  }

  public push(key: number, score: number): void {
    this.keys.push(key);
    this.scores.push(score);
    let idx = this.keys.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.scores[parent] <= this.scores[idx]) break;
      const tk = this.keys[parent];
      this.keys[parent] = this.keys[idx];
      this.keys[idx] = tk;
      const ts = this.scores[parent];
      this.scores[parent] = this.scores[idx];
      this.scores[idx] = ts;
      idx = parent;
    }
  }

  public pop(): number {
    const top = this.keys[0];
    const lastK = this.keys.pop()!;
    const lastS = this.scores.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = lastK;
      this.scores[0] = lastS;
      let idx = 0;
      const n = this.keys.length;
      while (true) {
        const l = idx * 2 + 1;
        const r = l + 1;
        let smallest = idx;
        if (l < n && this.scores[l] < this.scores[smallest]) smallest = l;
        if (r < n && this.scores[r] < this.scores[smallest]) smallest = r;
        if (smallest === idx) break;
        const tk = this.keys[smallest];
        this.keys[smallest] = this.keys[idx];
        this.keys[idx] = tk;
        const ts = this.scores[smallest];
        this.scores[smallest] = this.scores[idx];
        this.scores[idx] = ts;
        idx = smallest;
      }
    }
    return top;
  }
}

/**
 * Verifies that a straight sea segment between two XZ points stays strictly over navigable water.
 */
function isStraightSeaChordClear(
  worldGen: WorldGenerator,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  stepMeters = 10,
  clearanceRadius = 4.5,
  minDepthBelowSea = 0.85
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(dist / stepMeters));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const wx = ax + (bx - ax) * t;
    const wz = az + (bz - az) * t;
    if (!isShipWaterNavigable(worldGen, wx, wz, clearanceRadius, minDepthBelowSea)) return false;
  }
  return true;
}

/**
 * Computes a verified water-only sea lane between two port cities using coarse-grid A*
 * over open ocean/coastal channels, followed by line-of-sight string pulling and smooth
 * water-verified Catmull-Rom curve subdivision so ships never clip headlands or islands!
 */
export function computeSeaLaneRoute(
  originAnchor: HarborBerthAnchor,
  destAnchor: HarborBerthAnchor,
  worldGen: WorldGenerator
): SeaRoutePlan | null {
  if (!originAnchor.hasOpenWater || !destAnchor.hasOpenWater) return null;

  const startX = originAnchor.channelX;
  const startZ = originAnchor.channelZ;
  const goalX = destAnchor.channelX;
  const goalZ = destAnchor.channelZ;
  const straightDist = Math.hypot(goalX - startX, goalZ - startZ);
  if (straightDist < 40 || straightDist > 6800) return null;

  const GRID_STEP = 34;

  // Pick the nearest water-valid grid cell around a channel buoy (with clear water chord to buoy)
  const snapToWaterGrid = (wx: number, wz: number): [number, number] | null => {
    const baseGx = Math.round(wx / GRID_STEP);
    const baseGz = Math.round(wz / GRID_STEP);
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const gx = baseGx + dx;
        const gz = baseGz + dz;
        const cx = gx * GRID_STEP;
        const cz = gz * GRID_STEP;
        const d = Math.hypot(cx - wx, cz - wz);
        if (d >= bestD) continue;
        if (
          isShipWaterNavigable(worldGen, cx, cz, 3.5, 0.55) &&
          isStraightSeaChordClear(worldGen, wx, wz, cx, cz, 6, 2.0, 0.3)
        ) {
          bestD = d;
          best = [gx, gz];
        }
      }
    }
    return best;
  };

  // Fast direct open-water check first (avoids running A* on clear straight bays!)
  let rawSeaNodes: Array<[number, number]> | null = null;
  if (straightDist <= 3400 && isStraightSeaChordClear(worldGen, startX, startZ, goalX, goalZ, 10, 4.0, 0.7)) {
    rawSeaNodes = [
      [startX, startZ],
      [(startX + goalX) * 0.5, (startZ + goalZ) * 0.5],
      [goalX, goalZ],
    ];
  } else {
    const startSnap = snapToWaterGrid(startX, startZ);
    const goalSnap = snapToWaterGrid(goalX, goalZ);
    if (!startSnap || !goalSnap) return null;

    const [gx0, gz0] = startSnap;
    const [gx1, gz1] = goalSnap;

    // Bounding box around start & goal with generous sea detour margin around capes/peninsulas
    const padCells = Math.max(28, Math.min(72, Math.ceil(straightDist / GRID_STEP) + 22));
    const minGx = Math.min(gx0, gx1) - padCells;
    const maxGx = Math.max(gx0, gx1) + padCells;
    const minGz = Math.min(gz0, gz1) - padCells;
    const maxGz = Math.max(gz0, gz1) + padCells;
    const spanX = maxGx - minGx + 1;

    const toKey = (gx: number, gz: number) => (gz - minGz) * spanX + (gx - minGx);
    const navCache = new Map<number, number>(); // -1 = blocked, >=0 = coastal penalty

    const evalCell = (gx: number, gz: number): number => {
      if (gx < minGx || gx > maxGx || gz < minGz || gz > maxGz) return -1;
      const key = toKey(gx, gz);
      const cached = navCache.get(key);
      if (cached !== undefined) return cached;

      const wx = gx * GRID_STEP;
      const wz = gz * GRID_STEP;
      const q = worldGen.sampleBaseTerrain(wx, wz);
      if (q.rawHeight > SEA_LEVEL - 0.65) {
        navCache.set(key, -1);
        return -1;
      }

      // Hull clearance check at +-4m (allows navigating fjords & straits while staying strictly off land)
      let coastalPenalty = 0;
      const nearOffsets: Array<[number, number]> = [
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4],
      ];
      for (let i = 0; i < nearOffsets.length; i++) {
        const nq = worldGen.sampleBaseTerrain(wx + nearOffsets[i][0], wz + nearOffsets[i][1]);
        if (nq.rawHeight > SEA_LEVEL - 0.35) {
          navCache.set(key, -1);
          return -1;
        }
        if (nq.rawHeight > SEA_LEVEL - 2.0) {
          coastalPenalty += 4.5;
        }
      }

      // Prefer deeper open sea over shallow hugging coastlines for smooth maritime sailing arcs
      if (q.rawHeight > SEA_LEVEL - 2.2) coastalPenalty += 9;
      if (q.seaFactor < 0.22) coastalPenalty += 7;

      navCache.set(key, coastalPenalty);
      return coastalPenalty;
    };

    const startKey = toKey(gx0, gz0);
    const goalKey = toKey(gx1, gz1);
    navCache.set(startKey, 0);
    navCache.set(goalKey, 0);

    const open = new SeaMinHeap();
    const gScore = new Map<number, number>();
    const cameFrom = new Map<number, number>();
    const closed = new Set<number>();

    gScore.set(startKey, 0);
    open.push(startKey, Math.hypot(gx1 - gx0, gz1 - gz0) * GRID_STEP);

    const dirs: Array<[number, number, number]> = [
      [1, 0, GRID_STEP],
      [-1, 0, GRID_STEP],
      [0, 1, GRID_STEP],
      [0, -1, GRID_STEP],
      [1, 1, GRID_STEP * 1.4142],
      [1, -1, GRID_STEP * 1.4142],
      [-1, 1, GRID_STEP * 1.4142],
      [-1, -1, GRID_STEP * 1.4142],
    ];

    const MAX_EXPANDED = 12500;
    let expanded = 0;
    let found = false;

    while (open.size > 0 && expanded < MAX_EXPANDED) {
      const currKey = open.pop();
      if (closed.has(currKey)) continue;
      if (currKey === goalKey) {
        found = true;
        break;
      }
      closed.add(currKey);
      expanded++;

      const cz = Math.floor(currKey / spanX) + minGz;
      const cx = currKey - (cz - minGz) * spanX + minGx;
      const currG = gScore.get(currKey) ?? Infinity;

      for (let di = 0; di < dirs.length; di++) {
        const dx = dirs[di][0];
        const dz = dirs[di][1];
        const stepCost = dirs[di][2];
        const nx = cx + dx;
        const nz = cz + dz;
        const nKey = toKey(nx, nz);
        if (closed.has(nKey)) continue;

        const penalty = evalCell(nx, nz);
        if (penalty < 0) continue;

        // Prevent cutting diagonally across a narrow land peninsula!
        if (dx !== 0 && dz !== 0) {
          if (evalCell(cx + dx, cz) < 0 || evalCell(cx, cz + dz) < 0) continue;
        }

        // Verify edge midpoint is strictly navigable water so A* never hops over a thin sandbar or islet
        const midWx = (cx + nx) * 0.5 * GRID_STEP;
        const midWz = (cz + nz) * 0.5 * GRID_STEP;
        const midQ = worldGen.sampleBaseTerrain(midWx, midWz);
        if (midQ.rawHeight > SEA_LEVEL - 0.5) continue;

        const tentativeG = currG + stepCost + penalty;
        const prevG = gScore.get(nKey);
        if (prevG === undefined || tentativeG < prevG) {
          cameFrom.set(nKey, currKey);
          gScore.set(nKey, tentativeG);
          const h = Math.hypot(gx1 - nx, gz1 - nz) * GRID_STEP * 1.08;
          open.push(nKey, tentativeG + h);
        }
      }
    }

    if (!found) return null;

    // Reconstruct grid path (keeping exact channel buoys at both ends)
    const reversed: Array<[number, number]> = [];
    let walk: number | undefined = goalKey;
    while (walk !== undefined) {
      const gz = Math.floor(walk / spanX) + minGz;
      const gx = walk - (gz - minGz) * spanX + minGx;
      reversed.push([gx * GRID_STEP, gz * GRID_STEP]);
      walk = cameFrom.get(walk);
    }
    reversed.reverse();
    const withEndpoints: Array<[number, number]> = [
      [startX, startZ],
      ...reversed,
      [goalX, goalZ],
    ];

    // String-pulling line-of-sight simplification to turn grid steps into sweeping ocean headings
    const pulled: Array<[number, number]> = [withEndpoints[0]];
    let anchorIdx = 0;
    while (anchorIdx < withEndpoints.length - 1) {
      let farthest = anchorIdx + 1;
      const maxLook = Math.min(withEndpoints.length - 1, anchorIdx + 18);
      for (let testIdx = maxLook; testIdx > anchorIdx + 1; testIdx--) {
        if (
          isStraightSeaChordClear(
            worldGen,
            withEndpoints[anchorIdx][0],
            withEndpoints[anchorIdx][1],
            withEndpoints[testIdx][0],
            withEndpoints[testIdx][1],
            10,
            4.0,
            0.7
          )
        ) {
          farthest = testIdx;
          break;
        }
      }
      pulled.push(withEndpoints[farthest]);
      anchorIdx = farthest;
    }
    rawSeaNodes = pulled;
  }

  // Assemble full harbor-to-harbor control points:
  // [originBerth -> optional originLeadOut -> ...open-sea channel nodes... -> optional destLeadIn -> destBerth]
  const controlPts: THREE.Vector3[] = [];
  controlPts.push(new THREE.Vector3(originAnchor.berthX, SHIP_WATERLINE_Y, originAnchor.berthZ));

  const originLeadX = originAnchor.berthX + originAnchor.pier.dirX * 12;
  const originLeadZ = originAnchor.berthZ + originAnchor.pier.dirZ * 12;
  if (
    isShipWaterNavigable(worldGen, originLeadX, originLeadZ, 2.2, 0.35) &&
    isStraightSeaChordClear(worldGen, originLeadX, originLeadZ, startX, startZ, 7, 2.0, 0.3)
  ) {
    controlPts.push(new THREE.Vector3(originLeadX, SHIP_WATERLINE_Y, originLeadZ));
  }

  for (let i = 0; i < rawSeaNodes.length; i++) {
    const [nx, nz] = rawSeaNodes[i];
    const prev = controlPts[controlPts.length - 1];
    if (Math.hypot(nx - prev.x, nz - prev.z) > 6) {
      controlPts.push(new THREE.Vector3(nx, SHIP_WATERLINE_Y, nz));
    }
  }

  const destLeadX = destAnchor.berthX + destAnchor.pier.dirX * 12;
  const destLeadZ = destAnchor.berthZ + destAnchor.pier.dirZ * 12;
  const lastBeforeDest = controlPts[controlPts.length - 1];
  if (
    Math.hypot(destLeadX - lastBeforeDest.x, destLeadZ - lastBeforeDest.z) > 6 &&
    isShipWaterNavigable(worldGen, destLeadX, destLeadZ, 2.2, 0.35) &&
    isStraightSeaChordClear(worldGen, goalX, goalZ, destLeadX, destLeadZ, 7, 2.0, 0.3)
  ) {
    controlPts.push(new THREE.Vector3(destLeadX, SHIP_WATERLINE_Y, destLeadZ));
  }
  controlPts.push(new THREE.Vector3(destAnchor.berthX, SHIP_WATERLINE_Y, destAnchor.berthZ));

  // Subdivide smoothly with Catmull-Rom, safeguarding every point against terrain overshoot
  const curve = new THREE.CatmullRomCurve3(controlPts, false, 'centripetal', 0.45);
  const approxLen = curve.getLength();
  const divisions = Math.max(28, Math.min(540, Math.round(approxLen / 8)));
  const sampled = curve.getPoints(divisions);

  const hasDryClip = (pts: THREE.Vector3[]): boolean => {
    for (let i = 1; i < pts.length - 1; i++) {
      const q = worldGen.sampleBaseTerrain(pts[i].x, pts[i].z);
      if (q.rawHeight > SEA_LEVEL - 0.15) {
        return true;
      }
    }
    return false;
  };

  let finalPts: THREE.Vector3[];
  if (!hasDryClip(sampled)) {
    finalPts = sampled;
  } else {
    // Subdivide straight water-verified chords linearly
    finalPts = [];
    for (let i = 0; i < controlPts.length - 1; i++) {
      const a = controlPts[i];
      const b = controlPts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const subSteps = Math.max(2, Math.ceil(segLen / 7));
      for (let s = 0; s < subSteps; s++) {
        const t = s / subSteps;
        finalPts.push(
          new THREE.Vector3(a.x + (b.x - a.x) * t, SHIP_WATERLINE_Y, a.z + (b.z - a.z) * t)
        );
      }
    }
    finalPts.push(controlPts[controlPts.length - 1].clone());

    // Final hard guarantee: if even linear chords clip dry terrain, this pair is NOT sea-accessible!
    if (hasDryClip(finalPts)) {
      return null;
    }
  }

  // Deduplicate and build cumulative arc-length lookup
  const cleanPts: THREE.Vector3[] = [finalPts[0]];
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < finalPts.length; i++) {
    const prev = cleanPts[cleanPts.length - 1];
    const d = Math.hypot(finalPts[i].x - prev.x, finalPts[i].z - prev.z);
    if (d < 0.75 && i < finalPts.length - 1) continue;
    total += d;
    cleanPts.push(finalPts[i]);
    cumDist.push(total);
  }

  if (cleanPts.length < 2 || total < 30) return null;
  return { points: cleanPts, cumDist, totalDist: total };
}

/**
 * Manages Grand Port City Harbor Posts, moored tall packet ships, verified water-only
 * sea-lane pathfinding between port cities, and live scenic 3D maritime voyages!
 */
export class ShipTravelSystem {
  public readonly group = new THREE.Group();

  private readonly postsByLandmark = new Map<string, HarborPostActor>();
  private readonly anchorCache = new Map<string, HarborBerthAnchor | null>();
  private readonly seaRouteCache = new Map<string, SeaRoutePlan | null>();
  private activeVoyage: ActiveShipVoyage | null = null;
  private clock = 0;

  private readonly wakePool: WakePuff[] = [];
  private wakeCursor = 0;
  private wakeAccum = 0;
  private readonly wakeGeo: THREE.BoxGeometry;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.wakeGeo = new THREE.BoxGeometry(0.65, 0.14, 0.65);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf0f8ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.wakeGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.wakePool.push({ mesh, mat, age: 10, life: 1, vx: 0, vy: 0, vz: 0 });
    }
  }

  public isRiding(): boolean {
    return this.activeVoyage !== null;
  }

  public getVoyageState(): ShipVoyageState | null {
    const v = this.activeVoyage;
    if (!v) return null;
    const remaining = Math.max(0, v.totalDist - v.traveled);
    const estSec = Math.max(1, Math.round(remaining / SHIP_CRUISE_SPEED));
    return {
      originName: v.originLandmark.name,
      destinationName: v.destLandmark.name,
      destinationTier: v.destLandmark.tier,
      kingdomName: v.kingdomName,
      vesselName: v.vesselName,
      progress: v.totalDist > 0 ? Math.min(1, v.traveled / v.totalDist) : 1,
      remainingMeters: Math.round(remaining),
      estimatedSeconds: estSec,
      speedMetersPerSec: Math.round(v.speed * 10) / 10,
    };
  }

  private getOrComputeAnchor(
    lm: LandmarkDescriptor,
    worldGen: WorldGenerator
  ): HarborBerthAnchor | null {
    if (this.anchorCache.has(lm.id)) return this.anchorCache.get(lm.id)!;
    const anchor = computeHarborBerthAnchor(lm, worldGen);
    this.anchorCache.set(lm.id, anchor);
    return anchor;
  }

  private getOrComputeSeaRoute(
    origin: LandmarkDescriptor,
    dest: LandmarkDescriptor,
    worldGen: WorldGenerator
  ): SeaRoutePlan | null {
    const key = `${origin.id}__${dest.id}`;
    if (this.seaRouteCache.has(key)) return this.seaRouteCache.get(key)!;

    const originAnchor = this.getOrComputeAnchor(origin, worldGen);
    const destAnchor = this.getOrComputeAnchor(dest, worldGen);
    if (!originAnchor || !destAnchor) {
      this.seaRouteCache.set(key, null);
      return null;
    }

    const plan = computeSeaLaneRoute(originAnchor, destAnchor, worldGen);
    this.seaRouteCache.set(key, plan);
    return plan;
  }

  /**
   * Spawns/unloads moored grand sailing ships and Harbor Master booths on Grand Quays
   * of nearby port cities & coastal harbor towns.
   */
  public syncHarborPosts(
    activeLandmarks: LandmarkDescriptor[],
    worldGen: WorldGenerator,
    playerPos: THREE.Vector3,
    lang: Language
  ): void {
    const keepIds = new Set<string>();

    for (let i = 0; i < activeLandmarks.length; i++) {
      const lm = activeLandmarks[i];
      if (!isGrandPortCity(lm)) continue;

      const dist = Math.hypot(lm.centerX - playerPos.x, lm.centerZ - playerPos.z);
      if (dist > ENTITY_UNLOAD_RADIUS + lm.radius + 70) continue;

      keepIds.add(lm.id);
      if (this.postsByLandmark.has(lm.id)) continue;

      const post = this.createHarborPost(lm, worldGen, lang);
      if (!post) continue;
      this.postsByLandmark.set(lm.id, post);
      this.group.add(post.root);
    }

    for (const [id, post] of this.postsByLandmark.entries()) {
      if (!keepIds.has(id)) {
        this.group.remove(post.root);
        safeDisposeObject3D(post.root);
        this.postsByLandmark.delete(id);
      }
    }
  }

  private createHarborPost(
    landmark: LandmarkDescriptor,
    worldGen: WorldGenerator,
    lang: Language
  ): HarborPostActor | null {
    const anchor = this.getOrComputeAnchor(landmark, worldGen);
    if (!anchor) return null;

    const kingdom = worldGen.kingdoms.getKingdomById(landmark.kingdomId);
    const primaryHex = kingdom ? hexToInt(kingdom.primaryHex, 0x2b5d8c) : 0x2b5d8c;
    const secondaryHex = kingdom ? hexToInt(kingdom.secondaryHex, 0xf2e4c4) : 0xf2e4c4;
    const accentHex = kingdom ? hexToInt(kingdom.accentHex, 0xd49c36) : 0xd49c36;
    const seed = worldGen.seed + landmark.seedOffset + 5519;

    const harborMasterName = pickHarborMasterName(landmark, worldGen.seed);
    const vesselName = pickVesselName(landmark, worldGen.seed, lang);
    const isGalleon = landmark.tier === 'capital' || landmark.tier === 'city';

    const root = new THREE.Group();

    // 1. Harbor Master Booth & Boarding Gangplank on the Grand Quay deck
    const { boothGroup, gangplank, lanternMats } = buildHarborMasterBooth(
      primaryHex,
      secondaryHex,
      accentHex
    );
    // Position booth slightly back from the boarding edge so the walkway stays open
    const perpX = -anchor.pier.dirZ;
    const perpZ = anchor.pier.dirX;
    const boothOffsetBack = -1.65 * anchor.sideSign;
    boothGroup.position.set(
      anchor.quayX + perpX * boothOffsetBack - anchor.pier.dirX * 1.6,
      anchor.quayY,
      anchor.quayZ + perpZ * boothOffsetBack - anchor.pier.dirZ * 1.6
    );
    boothGroup.rotation.y = anchor.quayYaw;
    root.add(boothGroup);

    // Boarding gangplank spanning from the Grand Quay edge right onto the moored ship waist deck
    const edgeX =
      anchor.pier.startX +
      anchor.pier.dirX * Math.max(10, anchor.pier.length - 8.5) +
      perpX * (anchor.pier.width * 0.5) * anchor.sideSign;
    const edgeZ =
      anchor.pier.startZ +
      anchor.pier.dirZ * Math.max(10, anchor.pier.length - 8.5) +
      perpZ * (anchor.pier.width * 0.5) * anchor.sideSign;
    gangplank.position.set(edgeX, anchor.quayY, edgeZ);
    gangplank.rotation.y = anchor.quayYaw;
    root.add(gangplank);

    // 2. Harbor Master NPC standing proudly beside the booth & gangplank
    const masterRig = buildHumanoidRig({
      kind: 'merchant',
      tunicHex: 0x2c4663,
      sleeveHex: 0x21364d,
      pantsHex: 0x242830,
      cloakHex: primaryHex,
      hatHex: 0x242b38,
      kPrimary: primaryHex,
      kSecondary: secondaryHex,
      kAccent: accentHex,
      seed: seed + 31,
    });
    const masterBaseY = anchor.quayY;
    masterRig.group.position.set(anchor.quayX, masterBaseY, anchor.quayZ);
    masterRig.group.rotation.y = anchor.quayYaw + Math.PI;
    root.add(masterRig.group);

    // 3. Moored Grand Sailing Packet Ship floating peacefully in the deep-water berth!
    const mooredShip = buildPacketShipRig(
      primaryHex,
      secondaryHex,
      accentHex,
      seed + 109,
      isGalleon
    );
    mooredShip.root.position.set(anchor.berthX, SHIP_WATERLINE_Y, anchor.berthZ);
    mooredShip.root.rotation.y = anchor.berthYaw;
    // Partially furl sails neatly while moored in port
    for (let si = 0; si < mooredShip.sails.length; si++) {
      mooredShip.sails[si].scale.set(1, 0.36, 0.45);
    }
    root.add(mooredShip.root);

    return {
      landmark,
      anchor,
      harborMasterName,
      vesselName,
      root,
      boothGroup,
      gangplank,
      mooredShip,
      masterRig,
      masterBaseY,
      postLanternMats: lanternMats,
    };
  }

  /**
   * Collects all water-accessible major port cities reachable by verified navigable sea lanes
   * from `origin`, pinning Maritime Capitals first and sorting by sea distance.
   */
  public computeDestinations(
    origin: LandmarkDescriptor,
    worldGen: WorldGenerator,
    discoveredIds: ReadonlySet<string>,
    lang: Language
  ): ShipDestination[] {
    if (!isGrandPortCity(origin)) return [];

    const byId = new Map<string, LandmarkDescriptor>();
    const addList = (list: LandmarkDescriptor[]) => {
      for (let i = 0; i < list.length; i++) {
        const lm = list[i];
        if (!isGrandPortCity(lm) || lm.id === origin.id) continue;
        if (!byId.has(lm.id)) byId.set(lm.id, lm);
      }
    };

    // Scan a wide 7x7 sector maritime expanse so coastal port cities across oceans & bays connect!
    addList(worldGen.landmarks.getNearbyLandmarks(origin.centerX, origin.centerZ, 3));

    const candidates = Array.from(byId.values()).sort((a, b) => {
      const tierRank = (t: SettlementTier) => (t === 'capital' ? 0 : t === 'city' ? 1 : 2);
      const da = Math.hypot(a.centerX - origin.centerX, a.centerZ - origin.centerZ);
      const db = Math.hypot(b.centerX - origin.centerX, b.centerZ - origin.centerZ);
      // Prioritize closer reachable major ports, with slight boost for capitals/cities
      return da + tierRank(a.tier) * 280 - (db + tierRank(b.tier) * 280);
    });

    const results: ShipDestination[] = [];
    const maxEvaluate = Math.min(candidates.length, 18);

    for (let i = 0; i < maxEvaluate && results.length < 8; i++) {
      const dest = candidates[i];
      const route = this.getOrComputeSeaRoute(origin, dest, worldGen);
      if (!route) continue;

      const dx = dest.centerX - origin.centerX;
      const dz = dest.centerZ - origin.centerZ;
      const bearingDeg = Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360);
      const routeDist = Math.round(route.totalDist);
      const fareGold = computeShipFare(routeDist);
      const col = worldGen.sampleColumn(Math.round(dest.centerX), Math.round(dest.centerZ));

      results.push({
        landmarkId: dest.id,
        name: dest.name,
        subtitle: formatPortTierLabel(dest.tier, lang),
        tier: dest.tier,
        biome: dest.poiBiome ?? col.biome,
        isCapital: dest.tier === 'capital',
        sameKingdom: dest.kingdomId === origin.kingdomId,
        kingdomName: dest.kingdomName,
        distanceMeters: routeDist,
        estimatedSeconds: Math.max(8, Math.round(routeDist / SHIP_CRUISE_SPEED)),
        fareGold,
        bearingDeg,
        discovered: discoveredIds.has(dest.id),
        worldX: dest.centerX,
        worldZ: dest.centerZ,
      });
    }

    // Sort cleanly: Maritime Capitals first, then Port Cities / Harbor Towns by sea distance
    results.sort((a, b) => {
      if (a.isCapital !== b.isCapital) return a.isCapital ? -1 : 1;
      return a.distanceMeters - b.distanceMeters;
    });

    return results;
  }

  public findNearestPost(
    playerPos: THREE.Vector3,
    worldGen: WorldGenerator,
    discoveredIds: ReadonlySet<string>,
    lang: Language,
    maxDist = HARBOR_POST_INTERACT_DIST
  ): { post: HarborPostActor; prompt: HarborPostPrompt } | null {
    if (this.activeVoyage) return null;

    let best: HarborPostActor | null = null;
    let bestDist = maxDist;

    for (const post of this.postsByLandmark.values()) {
      const dy = Math.abs(post.anchor.quayY - playerPos.y);
      if (dy > 5.5) continue;
      const dQuay = Math.hypot(post.anchor.quayX - playerPos.x, post.anchor.quayZ - playerPos.z);
      const dBerth = Math.hypot(
        post.anchor.berthX - playerPos.x,
        post.anchor.berthZ - playerPos.z
      );
      const dist = Math.min(dQuay, dBerth - 2.0);
      if (dist < bestDist) {
        bestDist = Math.max(0.5, dist);
        best = post;
      }
    }

    if (!best) return null;
    const destinations = this.computeDestinations(best.landmark, worldGen, discoveredIds, lang);
    if (destinations.length === 0) return null;

    return {
      post: best,
      prompt: {
        landmarkId: best.landmark.id,
        landmarkName: best.landmark.name,
        harborMasterName: best.harborMasterName,
        vesselName: pickVesselName(best.landmark, worldGen.seed, lang),
        destinationCount: destinations.length,
        distance: Math.round(bestDist * 10) / 10,
      },
    };
  }

  public buildStationContext(
    landmarkId: string,
    worldGen: WorldGenerator,
    discoveredIds: ReadonlySet<string>,
    lang: Language,
    playerGold = 0
  ): HarborStationContext | null {
    const post = this.postsByLandmark.get(landmarkId);
    if (!post) return null;

    const kingdomDesc =
      worldGen.kingdoms.getKingdomById(post.landmark.kingdomId) ??
      worldGen.kingdoms.getKingdomAt(post.landmark.centerX, post.landmark.centerZ);

    const crest: KingdomCrestData = {
      id: kingdomDesc.id,
      name: kingdomDesc.name,
      shortName: kingdomDesc.shortName,
      paletteIdx: kingdomDesc.paletteIdx,
      primaryHex: kingdomDesc.primaryHex,
      secondaryHex: kingdomDesc.secondaryHex,
      accentHex: kingdomDesc.accentHex,
      pattern: kingdomDesc.pattern,
      emblem: kingdomDesc.emblem,
    };

    const destinations = this.computeDestinations(post.landmark, worldGen, discoveredIds, lang);
    return {
      originLandmarkId: post.landmark.id,
      originName: post.landmark.name,
      originTier: post.landmark.tier,
      kingdom: crest,
      harborMasterName: post.harborMasterName,
      vesselName: pickVesselName(post.landmark, worldGen.seed, lang),
      vesselClassLabel: getVesselClassLabel(post.landmark.tier, lang),
      playerGold: Math.max(0, Math.floor(playerGold)),
      destinations,
    };
  }

  public getDestinationFare(
    originLandmarkId: string,
    destLandmarkId: string,
    worldGen: WorldGenerator,
    discoveredIds: ReadonlySet<string>,
    lang: Language
  ): number | null {
    const post = this.postsByLandmark.get(originLandmarkId);
    if (!post) return null;
    const destinations = this.computeDestinations(post.landmark, worldGen, discoveredIds, lang);
    const match = destinations.find((d) => d.landmarkId === destLandmarkId);
    return match ? match.fareGold : null;
  }

  /**
   * Launches a live scenic 3D maritime voyage aboard the Grand Packet Ship along the
   * verified water-only sea lane to the selected port city!
   */
  public startVoyage(
    originLandmarkId: string,
    destLandmarkId: string,
    worldGen: WorldGenerator,
    lang: Language
  ): {
    ok: boolean;
    originName?: string;
    destName?: string;
    vesselName?: string;
    destLandmark?: LandmarkDescriptor;
    initialYaw?: number;
  } {
    const post = this.postsByLandmark.get(originLandmarkId);
    if (!post) return { ok: false };

    const origin = post.landmark;
    const candidates = worldGen.landmarks.getNearbyLandmarks(origin.centerX, origin.centerZ, 3);
    const dest = candidates.find((lm) => lm.id === destLandmarkId && isGrandPortCity(lm));
    if (!dest) return { ok: false };

    const route = this.getOrComputeSeaRoute(origin, dest, worldGen);
    const destAnchor = this.getOrComputeAnchor(dest, worldGen);
    if (!route || !destAnchor || route.points.length < 2) return { ok: false };

    if (this.activeVoyage) {
      this.group.remove(this.activeVoyage.ship.root);
      safeDisposeObject3D(this.activeVoyage.ship.root);
      this.activeVoyage = null;
    }

    const kingdom = worldGen.kingdoms.getKingdomById(origin.kingdomId);
    const primaryHex = kingdom ? hexToInt(kingdom.primaryHex, 0x2b5d8c) : 0x2b5d8c;
    const secondaryHex = kingdom ? hexToInt(kingdom.secondaryHex, 0xf2e4c4) : 0xf2e4c4;
    const accentHex = kingdom ? hexToInt(kingdom.accentHex, 0xd49c36) : 0xd49c36;
    const isGalleon = origin.tier === 'capital' || origin.tier === 'city';
    const vesselName = pickVesselName(origin, worldGen.seed, lang);

    const ship = buildPacketShipRig(
      primaryHex,
      secondaryHex,
      accentHex,
      worldGen.seed + origin.seedOffset + 773,
      isGalleon
    );

    const p0 = route.points[0];
    const p1 = route.points[1];
    const initYaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);

    ship.root.position.set(p0.x, SHIP_WATERLINE_Y, p0.z);
    ship.root.rotation.set(0, initYaw, 0);
    this.group.add(ship.root);

    // Hide the moored packet ship & gangplank at the origin quay while we sail out!
    post.mooredShip.root.visible = false;
    post.gangplank.visible = false;

    this.activeVoyage = {
      originLandmark: origin,
      destLandmark: dest,
      destAnchor,
      kingdomName: kingdom?.name ?? origin.kingdomName,
      vesselName,
      ship,
      points: route.points,
      cumDist: route.cumDist,
      totalDist: route.totalDist,
      traveled: 0,
      speed: 3.2,
      x: p0.x,
      y: SHIP_WATERLINE_Y,
      z: p0.z,
      yaw: initYaw,
      roll: 0,
      pitch: 0,
      waveAudioAccum: 0,
    };

    return {
      ok: true,
      originName: origin.name,
      destName: dest.name,
      vesselName,
      destLandmark: dest,
      initialYaw: initYaw,
    };
  }

  /**
   * Cleanly disembarks the traveler onto the destination Grand Quay on arrival, or
   * safely onto a nearby dry shoreline / sea surface if stepping off early mid-voyage.
   */
  public dismount(
    sampleHeight: (x: number, z: number) => number
  ): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    arrived: boolean;
    originName: string;
    destName: string;
    destLandmark: LandmarkDescriptor;
  } | null {
    const v = this.activeVoyage;
    if (!v) return null;

    const arrived = v.totalDist - v.traveled < 26;
    let landX = v.x;
    let landY = SHIP_WATERLINE_Y + 0.6;
    let landZ = v.z;
    let landYaw = v.yaw;

    if (arrived) {
      // Step cleanly right onto the destination Grand Quay deck beside the Harbor Master!
      landX = v.destAnchor.quayX;
      landY = v.destAnchor.quayY + 0.12;
      landZ = v.destAnchor.quayZ;
      landYaw = v.destAnchor.quayYaw + Math.PI;
    } else {
      // Check for nearby dry shore within 18m so mid-voyage disembarking lands ashore when close to coast
      let foundShore = false;
      for (const rad of [6, 11, 16]) {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const sx = v.x + Math.cos(ang) * rad;
          const sz = v.z + Math.sin(ang) * rad;
          const h = sampleHeight(sx, sz);
          if (h > SEA_LEVEL) {
            landX = sx;
            landY = h + 1.1;
            landZ = sz;
            foundShore = true;
            break;
          }
        }
        if (foundShore) break;
      }
      if (!foundShore) {
        // Out on the open sea: step into the water cleanly beside the ship's starboard flank
        const rightX = -Math.cos(v.yaw);
        const rightZ = Math.sin(v.yaw);
        landX = v.x + rightX * 3.4;
        landZ = v.z + rightZ * 3.4;
        landY = SHIP_WATERLINE_Y + 0.15;
      }
    }

    // Restore origin moored ship & gangplank if still loaded
    const originPost = this.postsByLandmark.get(v.originLandmark.id);
    if (originPost) {
      originPost.mooredShip.root.visible = true;
      originPost.gangplank.visible = true;
    }

    const result = {
      x: landX,
      y: landY,
      z: landZ,
      yaw: landYaw,
      arrived,
      originName: v.originLandmark.name,
      destName: v.destLandmark.name,
      destLandmark: v.destLandmark,
    };

    this.group.remove(v.ship.root);
    safeDisposeObject3D(v.ship.root);
    this.activeVoyage = null;

    return result;
  }

  private samplePolylineAt(
    v: ActiveShipVoyage,
    dist: number,
    outPos: THREE.Vector3,
    outFwd: THREE.Vector3
  ): void {
    const { points, cumDist, totalDist } = v;
    const clamped = Math.max(0, Math.min(totalDist, dist));
    let lo = 0;
    let hi = cumDist.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cumDist[mid] <= clamped) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(0.0001, cumDist[hi] - cumDist[lo]);
    const t = (clamped - cumDist[lo]) / segLen;
    outPos.lerpVectors(points[lo], points[hi], t);
    outFwd.subVectors(points[hi], points[lo]);
    outFwd.y = 0;
    if (outFwd.lengthSq() < 0.0001) {
      outFwd.set(Math.sin(v.yaw), 0, Math.cos(v.yaw));
    } else {
      outFwd.normalize();
    }
  }

  private spawnWakePuff(x: number, y: number, z: number, yaw: number, lateralSign: number): void {
    const p = this.wakePool[this.wakeCursor];
    this.wakeCursor = (this.wakeCursor + 1) % this.wakePool.length;
    p.age = 0;
    p.life = 1.05 + Math.random() * 0.45;
    const sideX = Math.cos(yaw) * lateralSign;
    const sideZ = -Math.sin(yaw) * lateralSign;
    p.vx = sideX * (0.9 + Math.random() * 0.6) - Math.sin(yaw) * 0.8;
    p.vy = 0.05;
    p.vz = sideZ * (0.9 + Math.random() * 0.6) - Math.cos(yaw) * 0.8;
    p.mesh.position.set(x, y + 0.05, z);
    p.mesh.scale.set(1.1, 0.7, 1.4);
    p.mat.opacity = 0.52;
    p.mesh.visible = true;
  }

  /**
   * Animates moored harbor tall ships (gentle tide bob, fluttering pennants, dusk lanterns)
   * and advances any active maritime ship voyage with ocean swell pitch/roll, billowing sails,
   * foam stern wake, and sea wave audio triggers.
   */
  public update(
    dt: number,
    playerPos: THREE.Vector3,
    nightFactor: number,
    onWaveWash?: () => void
  ): {
    lookoutPos: THREE.Vector3;
    yaw: number;
    speed: number;
    arrived: boolean;
  } | null {
    const safeDt = Math.min(dt, 0.05);
    this.clock += safeDt;
    const lanternIntensity = 0.32 + nightFactor * 2.45;

    // 1. Animate moored harbor posts & tall ships
    for (const post of this.postsByLandmark.values()) {
      const dist = Math.hypot(post.anchor.quayX - playerPos.x, post.anchor.quayZ - playerPos.z);
      const visible = dist < ENTITY_UNLOAD_RADIUS + 65;
      post.root.visible = visible;
      if (!visible) continue;

      for (let li = 0; li < post.postLanternMats.length; li++) {
        post.postLanternMats[li].emissiveIntensity = lanternIntensity;
      }

      // Gentle harbor swell bobbing on the moored packet ship
      const phase = this.clock * 1.45 + post.anchor.berthX * 0.07;
      post.mooredShip.hullGroup.position.y = Math.sin(phase) * 0.14;
      post.mooredShip.hullGroup.rotation.z = Math.sin(phase * 0.78) * 0.035;
      post.mooredShip.hullGroup.rotation.x = Math.cos(phase * 0.62) * 0.018;
      post.mooredShip.pennant.rotation.y = Math.sin(this.clock * 3.8 + post.anchor.berthZ) * 0.22;

      for (let li = 0; li < post.mooredShip.lanternMats.length; li++) {
        post.mooredShip.lanternMats[li].emissiveIntensity = lanternIntensity;
      }

      // Idle Harbor Master motion & friendly greeting turn toward player
      post.masterRig.group.position.y =
        post.masterBaseY + Math.sin(this.clock * 1.8 + post.anchor.quayX) * 0.018;
      post.masterRig.leftArm.rotation.x = Math.sin(this.clock * 1.2 + post.anchor.quayZ) * 0.07;
      post.masterRig.rightArm.rotation.x = -Math.sin(this.clock * 1.2 + post.anchor.quayZ) * 0.07;

      if (dist < 11) {
        const targetYaw = Math.atan2(
          playerPos.x - post.anchor.quayX,
          playerPos.z - post.anchor.quayZ
        );
        post.masterRig.group.rotation.y = dampAngle(
          post.masterRig.group.rotation.y,
          targetYaw,
          4.5,
          safeDt
        );
      }
    }

    // 2. Update pooled foam wake puffs
    for (let i = 0; i < this.wakePool.length; i++) {
      const p = this.wakePool[i];
      if (!p.mesh.visible) continue;
      p.age += safeDt;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const k = p.age / p.life;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.z += p.vz * safeDt;
      const spread = 1 + k * 2.6;
      p.mesh.scale.set(spread, 0.55, spread);
      p.mat.opacity = 0.48 * (1 - k);
    }

    // 3. Advance active sailing voyage
    const v = this.activeVoyage;
    if (!v) return null;

    const remaining = Math.max(0, v.totalDist - v.traveled);
    let targetSpeed = SHIP_CRUISE_SPEED;
    if (v.traveled < 36) {
      targetSpeed = Math.max(5.5, (v.traveled / 36) * SHIP_CRUISE_SPEED);
    }
    if (remaining < 42) {
      targetSpeed = Math.min(targetSpeed, Math.max(4.0, (remaining / 42) * SHIP_CRUISE_SPEED));
    }

    v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, 2.2, safeDt);
    const stepDist = v.speed * safeDt;
    v.traveled = Math.min(v.totalDist, v.traveled + stepDist);

    this.samplePolylineAt(v, v.traveled, _tmpVec, _tmpForward);
    v.x = _tmpVec.x;
    v.z = _tmpVec.z;

    const prevYaw = v.yaw;
    const targetYaw = Math.atan2(_tmpForward.x, _tmpForward.z);
    v.yaw = dampAngle(v.yaw, targetYaw, 3.8, safeDt);
    const turnRate = ((v.yaw - prevYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

    // Ocean swell heave, pitch, and gentle wind heel/bank while turning
    const swellPhase = this.clock * 1.9;
    const heave = Math.sin(swellPhase) * 0.22 + Math.sin(swellPhase * 0.55 + 1.1) * 0.1;
    const targetPitch = Math.cos(swellPhase * 0.9) * 0.036 - (v.speed / SHIP_CRUISE_SPEED) * 0.018;
    const targetRoll =
      Math.sin(swellPhase * 0.72) * 0.045 + THREE.MathUtils.clamp(-turnRate * 3.4, -0.14, 0.14);

    v.pitch = THREE.MathUtils.damp(v.pitch, targetPitch, 5.0, safeDt);
    v.roll = THREE.MathUtils.damp(v.roll, targetRoll, 5.0, safeDt);
    v.y = SHIP_WATERLINE_Y + heave;

    const ship = v.ship;
    ship.root.position.set(v.x, v.y, v.z);
    ship.root.rotation.order = 'YXZ';
    ship.root.rotation.y = v.yaw;
    ship.hullGroup.rotation.x = v.pitch;
    ship.hullGroup.rotation.z = v.roll;

    // Billow sails smoothly with sailing speed & flutter the mainmast pennant
    const sailRatio = 0.52 + 0.48 * Math.min(1, v.speed / (SHIP_CRUISE_SPEED * 0.7));
    const gust = Math.sin(this.clock * 2.8) * 0.06;
    for (let si = 0; si < ship.sails.length; si++) {
      ship.sails[si].scale.set(1, 0.65 + sailRatio * 0.35, sailRatio + gust);
    }
    ship.pennant.rotation.y = Math.sin(this.clock * 6.5) * 0.26;
    ship.rudder.rotation.y = THREE.MathUtils.clamp(-turnRate * 9.0, -0.5, 0.5);
    ship.helmWheel.rotation.z = THREE.MathUtils.clamp(turnRate * 16.0, -1.2, 1.2);

    for (let li = 0; li < ship.lanternMats.length; li++) {
      ship.lanternMats[li].emissiveIntensity = lanternIntensity;
    }

    // Twin V-shaped foam wake trailing behind the stern & bow spray
    if (v.speed > 4.0) {
      this.wakeAccum += safeDt * (v.speed * 0.62);
      if (this.wakeAccum >= 1) {
        this.wakeAccum = 0;
        const sternX = v.x - Math.sin(v.yaw) * 5.8;
        const sternZ = v.z - Math.cos(v.yaw) * 5.8;
        const sideSign = this.wakeCursor % 2 === 0 ? 1 : -1;
        const px = sternX + Math.cos(v.yaw) * sideSign * 1.45;
        const pz = sternZ - Math.sin(v.yaw) * sideSign * 1.45;
        this.spawnWakePuff(px, SHIP_WATERLINE_Y, pz, v.yaw, sideSign);
      }
    }

    // Gentle hull wave wash audio pulse while under full sail
    if (onWaveWash && v.speed > 5.0) {
      v.waveAudioAccum += safeDt * (0.28 + (v.speed / SHIP_CRUISE_SPEED) * 0.24);
      if (v.waveAudioAccum >= 1) {
        v.waveAudioAccum = 0;
        onWaveWash();
      }
    }

    // Compute world-space quarterdeck passenger lookout transform
    ship.hullGroup.updateMatrixWorld(true);
    _seatWorldOut.copy(ship.lookoutLocalPos).applyMatrix4(ship.hullGroup.matrixWorld);

    const arrived = v.traveled >= v.totalDist - 1.5;
    return {
      lookoutPos: _seatWorldOut,
      yaw: v.yaw,
      speed: v.speed,
      arrived,
    };
  }

  public clearAll(): void {
    for (const post of this.postsByLandmark.values()) {
      this.group.remove(post.root);
      safeDisposeObject3D(post.root);
    }
    this.postsByLandmark.clear();
    this.anchorCache.clear();
    this.seaRouteCache.clear();

    if (this.activeVoyage) {
      this.group.remove(this.activeVoyage.ship.root);
      safeDisposeObject3D(this.activeVoyage.ship.root);
      this.activeVoyage = null;
    }

    for (let i = 0; i < this.wakePool.length; i++) {
      this.wakePool[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.clearAll();
    this.wakeGeo.dispose();
    for (let i = 0; i < this.wakePool.length; i++) {
      this.wakePool[i].mat.dispose();
    }
  }
}
