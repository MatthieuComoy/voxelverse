import * as THREE from 'three';
import { ENTITY_UNLOAD_RADIUS, SEA_LEVEL } from '../constants';
import { Language } from '../i18n';
import {
  BiomeId,
  CaravanDestination,
  CaravanPostPrompt,
  CaravanRideState,
  CaravanStationContext,
  KingdomCrestData,
  LandmarkDescriptor,
  RoadSegment,
  SettlementTier,
} from '../types';
import { getSettlementRingRoadSpec, sampleMeanderingRoadPoint } from './landmarks';
import {
  BV,
  MV,
  buildCamelRig,
  buildHumanoidRig,
  buildPackDonkeyRig,
  buildReindeerRig,
  buildVoxelLantern,
  compileVolumeMesh,
  getSharedMicroVoxelMaterial,
  hexToPal,
  HumanoidRig,
  safeDisposeObject3D,
  shadeHex,
  voxCylinderY,
  voxDiskX,
  voxEllipsoid,
  voxLine,
} from './microVoxelActors';
import { CustomPaletteEntry, VoxelVolume } from './voxelVolumeMesher';
import { hash2D } from './noise';
import { buildYakRig } from './wildlifeRigs';
import { WorldGenerator } from './worldGen';

/**
 * Caravan cruising speed in m/s:
 * Walking is 7.6 m/s, sprinting is 12.4 m/s -> 15.8 m/s feels noticeably faster
 * than going on foot while staying grounded and scenic for 3D exploration.
 */
export const CARAVAN_CRUISE_SPEED = 15.8;

const CARAVAN_POST_INTERACT_DIST = 7.8;
const WHEEL_RADIUS = 0.56;

const CARAVAN_MASTER_NAMES = [
  'Alden',
  'Bram',
  'Celine',
  'Dorian',
  'Elara',
  'Farid',
  'Gaspard',
  'Hilde',
  'Idris',
  'Jora',
  'Kaelen',
  'Lina',
  'Marek',
  'Nadia',
  'Orin',
  'Sabine',
  'Tariq',
  'Valen',
  'Yara',
  'Zoran',
];

type DraftAnimalKind = 'donkey' | 'camel' | 'reindeer' | 'yak';

interface WagonVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Group[];
  lanternMats: THREE.MeshStandardMaterial[];
  draftGroup: THREE.Group;
  draftLegs: THREE.Object3D[];
  draftTail?: THREE.Object3D;
  draftKind: DraftAnimalKind;
  driverRig: HumanoidRig;
  seatLocalPos: THREE.Vector3;
}

interface CaravanPostActor {
  landmark: LandmarkDescriptor;
  x: number;
  y: number;
  z: number;
  yaw: number;
  masterName: string;
  draftKind: DraftAnimalKind;
  root: THREE.Group;
  parkedWagon: WagonVisualRig;
  masterRig: HumanoidRig;
  masterBaseY: number;
  postLanternMats: THREE.MeshStandardMaterial[];
  masterX: number;
  masterZ: number;
}

interface ActiveCaravanRide {
  originLandmark: LandmarkDescriptor;
  destLandmark: LandmarkDescriptor;
  kingdomName: string;
  wagon: WagonVisualRig;
  points: THREE.Vector3[];
  cumDist: number[];
  totalDist: number;
  traveled: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  wheelAngle: number;
  stridePhase: number;
  hoofAudioAccum: number;
}

interface DustPuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

const _seatWorldOut = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpForward = new THREE.Vector3();

function hexToInt(hex: string, fallback = 0x3b6c9c): number {
  const n = parseInt(hex.replace('#', ''), 16);
  return Number.isFinite(n) ? n : fallback;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

/**
 * Computes the exact walkable/drivable top surface Y in VoxelVerse coordinates:
 * - Dry voxel at integer `h` spans [h, h+1] -> top face is `h + 1`
 * - Over water (`h <= SEA_LEVEL`), road bridges are built at `bridgeY = SEA_LEVEL + 1` -> deck top is `SEA_LEVEL + 2`
 */
function sampleDrivableSurfaceY(
  sampleHeight: (x: number, z: number) => number,
  x: number,
  z: number
): number {
  const h = sampleHeight(x, z);
  return h <= SEA_LEVEL ? SEA_LEVEL + 2 : h + 1;
}

interface RoadGraphNode {
  id: number;
  x: number;
  z: number;
  landmark: LandmarkDescriptor | null;
}

interface RoadGraphEdge {
  to: number;
  road: RoadSegment;
  forward: boolean;
  length: number;
  weight: number;
}

interface RoadPathHop {
  road: RoadSegment;
  forward: boolean;
  fromNode: RoadGraphNode;
  toNode: RoadGraphNode;
  length: number;
}

function isSettlementEligibleForCaravan(lm: LandmarkDescriptor): boolean {
  return lm.kind === 'city' || lm.kind === 'village';
}

function formatSettlementTierLabel(tier: SettlementTier, lang: Language): string {
  if (lang === 'fr') {
    switch (tier) {
      case 'capital':
        return 'Capitale royale';
      case 'city':
        return 'Cité fortifiée';
      case 'town':
        return 'Bourg marchand';
      case 'hamlet':
        return 'Hameau';
      default:
        return 'Village';
    }
  }
  switch (tier) {
    case 'capital':
      return 'Royal Capital';
    case 'city':
      return 'Walled City';
    case 'town':
      return 'Market Town';
    case 'hamlet':
      return 'Hamlet';
    default:
      return 'Village';
  }
}

function pickDraftAnimalKind(biome: BiomeId): DraftAnimalKind {
  if (biome === BiomeId.GOLDEN_DESERT || biome === BiomeId.SUNBAKED_SAVANNA) {
    return 'camel';
  }
  if (biome === BiomeId.FROZEN_TUNDRA || biome === BiomeId.ALPINE_PEAKS) {
    return 'reindeer';
  }
  if (biome === BiomeId.ROCKY_MOUNTAINS || biome === BiomeId.PINE_TAIGA) {
    return 'yak';
  }
  return 'donkey';
}

function getDraftAnimalLabel(kind: DraftAnimalKind, lang: Language): string {
  if (lang === 'fr') {
    switch (kind) {
      case 'camel':
        return 'Attelage de dromadaire';
      case 'reindeer':
        return 'Attelage de renne';
      case 'yak':
        return 'Attelage de yak';
      default:
        return 'Attelage de mulet de trait';
    }
  }
  switch (kind) {
    case 'camel':
      return 'Camel wagon team';
    case 'reindeer':
      return 'Reindeer wagon team';
    case 'yak':
      return 'Highland yak team';
    default:
      return 'Draft mule wagon';
  }
}

/**
 * Computes the gold coin fare for a caravan / carriage trip based on route distance
 * (with a slight overland surcharge when no paved highway links the settlements).
 */
export function computeCaravanFare(distanceMeters: number, hasRoyalRoad = true): number {
  const safeDist = Math.max(0, distanceMeters);
  const overlandSurcharge = hasRoyalRoad ? 0 : 3;
  return Math.max(6, Math.round(5 + safeDist / 72 + overlandSurcharge));
}

function pickCaravanMasterName(landmark: LandmarkDescriptor, seed: number): string {
  const idx = Math.floor(
    hash2D(landmark.centerX * 0.13, landmark.centerZ * 0.13, seed + 6103) *
      CARAVAN_MASTER_NAMES.length
  );
  return CARAVAN_MASTER_NAMES[Math.min(CARAVAN_MASTER_NAMES.length - 1, idx)];
}

/**
 * Computes a deterministic, unobstructed dry spot on the outskirts ("en bordure de ville")
 * of a settlement, ideally right beside the main road approaching the town or south gate.
 */
export function computeCaravanPostAnchor(
  landmark: LandmarkDescriptor,
  worldGen: WorldGenerator
): { x: number; y: number; z: number; yaw: number; biome: BiomeId } {
  const ringSpec = getSettlementRingRoadSpec(landmark);
  const wallHalf =
    landmark.cityWallHalf !== undefined && landmark.cityWallHalf > 0
      ? landmark.cityWallHalf
      : landmark.kind === 'city'
        ? Math.max(24, Math.floor(landmark.radius * 0.72))
        : 0;
  const isWalled = wallHalf > 0;
  // Square curtain walls extend to +-wallHalf (+4m for gatehouses/corner towers) and the caravan
  // pavilion + parked wagon + horse occupy ~8.5m radius -> keep center strictly outside wallHalf + 13.5m!
  const wallOuterExclusion = wallHalf + 13.5;
  // Place the relay right on the smooth outer shoulder of the settlement ring road so the
  // parked wagon sits 1.8m off the paved ring road edge and the pavilion rests on the graded berm.
  const ringPostRadius = ringSpec
    ? ringSpec.ringRadius + ringSpec.halfWidth + 4.8
    : isWalled
      ? wallOuterExclusion + 1.5
      : Math.max(22, landmark.radius + 9.5);

  // Prefer the angle of an outgoing highway connected to this settlement so the relay sits right by the junction
  let preferredAngle = 0; // default +Z (South gate)
  let foundRoadAngle = false;
  const roads = worldGen.landmarks.getNearbyRoads(landmark.centerX, landmark.centerZ);
  let bestRoadDist = Math.max(landmark.radius + 36, 90);
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const da = Math.hypot(r.ax - landmark.centerX, r.az - landmark.centerZ);
    const db = Math.hypot(r.bx - landmark.centerX, r.bz - landmark.centerZ);
    if (da < bestRoadDist) {
      bestRoadDist = da;
      preferredAngle = Math.atan2(r.bx - r.ax, r.bz - r.az);
      foundRoadAngle = true;
    }
    if (db < bestRoadDist) {
      bestRoadDist = db;
      preferredAngle = Math.atan2(r.ax - r.bx, r.az - r.bz);
      foundRoadAngle = true;
    }
  }

  // Offset slightly from the incoming highway junction along the ring road so the relay sits right beside the fork
  const baseAngles: number[] = foundRoadAngle
    ? [
        preferredAngle + 0.18,
        preferredAngle - 0.18,
        preferredAngle + 0.42,
        preferredAngle - 0.42,
        preferredAngle + 0.85,
        preferredAngle - 0.85,
        0.18,
        Math.PI * 0.5,
        Math.PI,
        -Math.PI * 0.5,
      ]
    : [0.16, -0.16, Math.PI * 0.5, -Math.PI * 0.5, Math.PI, 0.78, -0.78, 2.35, -2.35];

  let bestX = landmark.centerX;
  let bestZ = landmark.centerZ + Math.max(ringPostRadius, isWalled ? wallOuterExclusion + 2.5 : 24);
  let bestY = Math.max(SEA_LEVEL + 2, landmark.baseY + 1);
  let bestYaw = Math.PI * 0.5;
  let bestBiome = landmark.poiBiome ?? BiomeId.GRASSY_PLAINS;
  let bestScore = -Infinity;

  const extraOffsets = [0, 3.5, 8.5];
  for (let ri = 0; ri < extraOffsets.length; ri++) {
    const extraR = extraOffsets[ri];
    for (let ai = 0; ai < baseAngles.length; ai++) {
      const ang = baseAngles[ai];
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      const wallRayDist = isWalled
        ? (wallOuterExclusion + 1.0) / Math.max(Math.abs(sinA), Math.abs(cosA), 0.001)
        : 0;
      const rad = Math.max(ringPostRadius, wallRayDist) + extraR;
      const cx = Math.round(landmark.centerX + sinA * rad);
      const cz = Math.round(landmark.centerZ + cosA * rad);

      // Hard Chebyshev wall guard: never allow any part of the caravan relay to clip fortified city walls/towers
      if (
        isWalled &&
        Math.abs(cx - landmark.centerX) < wallOuterExclusion &&
        Math.abs(cz - landmark.centerZ) < wallOuterExclusion
      ) {
        continue;
      }

      const col = worldGen.sampleColumn(cx, cz);
      if (col.height <= SEA_LEVEL) continue;

      // Check local flatness across the wider 10x10 wagon + pavilion footprint
      const hN = worldGen.sampleColumn(cx, cz - 5).height;
      const hS = worldGen.sampleColumn(cx, cz + 5).height;
      const hE = worldGen.sampleColumn(cx + 5, cz).height;
      const hW = worldGen.sampleColumn(cx - 5, cz).height;
      const minH = Math.min(col.height, hN, hS, hE, hW);
      const maxH = Math.max(col.height, hN, hS, hE, hW);
      const slope = maxH - minH;

      // Avoid placing directly inside any building blueprint footprint
      let hitsBuilding = false;
      for (let bi = 0; bi < landmark.buildings.length; bi++) {
        const b = landmark.buildings[bi];
        const hw = b.width * 0.5 + 7.0;
        const hd = b.depth * 0.5 + 7.0;
        if (Math.abs(cx - b.x) < hw && Math.abs(cz - b.z) < hd) {
          hitsBuilding = true;
          break;
        }
      }
      if (hitsBuilding) continue;

      // Prefer spots right beside a paved dry section of the settlement ring road (without blocking the road itself)
      let adjacentPavedRing = false;
      if (ringSpec && !col.onRoad) {
        const rx = Math.round(landmark.centerX + sinA * ringSpec.ringRadius);
        const rz = Math.round(landmark.centerZ + cosA * ringSpec.ringRadius);
        const ringCol = worldGen.sampleColumn(rx, rz);
        adjacentPavedRing = ringCol.onRoad && ringCol.height > SEA_LEVEL;
      }

      const besideRoad = !col.onRoad && worldGen.landmarks.isNearRoad(cx, cz, 6.0);
      const score =
        (minH > SEA_LEVEL ? 34 : -40) -
        slope * 12 -
        ri * 6 -
        ai * 1.2 -
        Math.abs(col.height - landmark.baseY) * 1.1 +
        (adjacentPavedRing ? 20 : 0) +
        (besideRoad ? 12 : col.onRoad ? -18 : 0);

      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestZ = cz;
        bestY = col.height + 1;
        // Orient tangentially along the ring road so the parked wagon (+X) sits road-side
        // and the Caravan Relay Pavilion (-X) sits cleanly on the outer graded shoulder.
        bestYaw = ringSpec ? ang + Math.PI * 0.5 : ang;
        bestBiome = col.biome;
      }
    }
  }

  return { x: bestX, y: bestY, z: bestZ, yaw: bestYaw, biome: bestBiome };
}

let sharedWagonWheelGeo: THREE.BufferGeometry | null = null;

/**
 * Builds a crisp 6-spoked iron-tired oak wagon wheel sculpted at MV = 0.0625m
 * (radius ~0.56m, cached geometry shared across all caravan wheels).
 */
function buildSpokedWheel(): THREE.Group {
  const wheel = new THREE.Group();
  if (!sharedWagonWheelGeo) {
    const P: Record<number, CustomPaletteEntry> = {
      1: hexToPal(0x363b42, 0.02), // forged iron tire rim
      2: hexToPal(0x5a3b22, 0.03), // dark oak felloe & spokes
      3: hexToPal(0x7c5332, 0.025), // warm wood spoke highlight
      4: hexToPal(0xc99c46, 0.02), // brass axle hub & cap
    };
    const v = new VoxelVolume(4, 19, 19, MV);
    const c = 9;
    // Outer iron tire band
    voxDiskX(v, 1, 2, c, c, 9.1, 1, 8.1);
    // Inner oak wooden felloe ring
    voxDiskX(v, 1, 2, c, c, 8.1, 2, 6.9);
    // Central brass & oak hub
    voxDiskX(v, 0, 3, c, c, 2.2, 4);
    voxDiskX(v, 1, 2, c, c, 2.7, 2, 1.9);
    // 6 crisp wooden spokes so wheel rotation reads clearly in motion
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const dy = Math.cos(a) * 7.6;
      const dz = Math.sin(a) * 7.6;
      voxLine(v, 1, c, c, 1, c + dy, c + dz, 3, 0);
      voxLine(v, 2, c, c, 2, c + dy, c + dz, 2, 0);
    }
    const mesh = compileVolumeMesh(v, P, -2 * MV, -9.5 * MV, -9.5 * MV, {
      seed: 401,
      sharedGeometry: true,
    });
    sharedWagonWheelGeo = mesh.geometry;
    wheel.add(mesh);
  } else {
    const mesh = new THREE.Mesh(sharedWagonWheelGeo, getSharedMicroVoxelMaterial());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wheel.add(mesh);
  }
  return wheel;
}

/**
 * Builds a 100% micro-voxel open-top caravan wagon sculpted at MV = 0.0625m (1/16m)
 * with 4 spinning spoked wheels, slatted timber rails with kingdom livery, front driver seat,
 * cozy cushioned rear passenger bench, travel supplies, dusk lanterns, and a draft animal.
 * Pivot is bottom-center at minY = 0.00m.
 */
function buildCaravanWagonRig(
  draftKind: DraftAnimalKind,
  primaryHex: number,
  secondaryHex: number,
  accentHex: number,
  seed: number
): WagonVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x54361f, 0.025),                  // dark oak framing, chassis & tailgate
    2: hexToPal(0x8e643e, 0.03),                   // warm plank deck & handrails
    3: hexToPal(0x363b42, 0.02),                   // forged iron straps, step, stanchions & hoops
    4: hexToPal(0xc99c46, 0.02),                   // brass fittings
    5: hexToPal(primaryHex, 0.02),                 // kingdom primary livery & backrest pad
    6: hexToPal(secondaryHex, 0.02),               // kingdom secondary accent trim
    7: hexToPal(accentHex, 0.025),                 // plush passenger bench cushion
    8: hexToPal(0xa47849, 0.03),                   // travel luggage crate
    9: hexToPal(0xd4c09a, 0.03),                   // burlap supply sack
    10: hexToPal(0x3e2a1b, 0.02),                  // dark leather reins & straps
    11: hexToPal(shadeHex(0x8e643e, 0.82), 0.025), // barrel staves
  };

  // 1. Voxel Axles & 4 Spinning Micro-Voxel Spoked Wheels (axle at y = WHEEL_RADIUS so tires touch y = 0.00m)
  const wheels: THREE.Group[] = [];
  const wheelZOffsets = [-1.26, 1.08];
  const wheelXOffset = 1.08;
  {
    const axleVol = new VoxelVolume(38, 3, 42, MV);
    const acx = 19;
    const acz = 22;
    for (const wz of wheelZOffsets) {
      const vz = Math.round(wz / MV) + acz;
      axleVol.fillBox(1, 0, vz - 1, 36, 1, vz + 1, 1);
      axleVol.fillBox(0, 0, vz, 1, 1, vz, 3);
      axleVol.fillBox(36, 0, vz, 37, 1, vz, 3);
    }
    root.add(compileVolumeMesh(axleVol, P, -acx * MV, WHEEL_RADIUS - MV, -acz * MV, { seed: seed + 1 }));
  }
  for (let zi = 0; zi < wheelZOffsets.length; zi++) {
    const wz = wheelZOffsets[zi];
    for (const side of [-1, 1]) {
      const wheel = buildSpokedWheel();
      wheel.position.set(side * wheelXOffset, WHEEL_RADIUS, wz);
      root.add(wheel);
      wheels.push(wheel);
    }
  }

  // 2. Entire Open-Top Wagon Body, Benches, Cushions, Cargo, Shafts, Yoke & Reins (MV = 0.0625m)
  // X: 0..37 (cx = 19 -> ±1.1875m), Y: 0..31 (y0 = 0.50m .. 2.4375m), Z: 0..95 (cz = 35 -> -2.1875m .. +3.8125m)
  const bedY = WHEEL_RADIUS + 0.22; // 0.78m
  const rearSeatTopY = bedY + 0.50; // 1.28m
  const wy0 = 0.50;
  const wv = new VoxelVolume(38, 32, 96, MV);
  const cx = 19;
  const cz = 35;
  const toVy = (y: number) => Math.round((y - wy0) / MV);
  const toVz = (z: number) => Math.round(z / MV) + cz;

  const vyDeck = toVy(bedY); // ~4 (deck top at 0.875m)

  // Underside longitudinal chassis beams
  for (const sx of [-10, 10]) {
    wv.fillBox(cx + sx - 1, vyDeck - 3, toVz(-1.75), cx + sx + 1, vyDeck - 1, toVz(1.62), 1);
  }

  // Roomy plank wagon deck with alternating wood grain plank seams
  for (let x = cx - 15; x <= cx + 15; x++) {
    const mat = x % 4 === 0 ? 1 : 2;
    wv.fillBox(x, vyDeck - 1, toVz(-1.84), x, vyDeck + 1, toVz(1.70), mat);
  }

  // Open slatted wooden side rails, kingdom livery stripes & corner iron brackets (NO canopy cover!)
  for (const side of [-1, 1]) {
    const sx = cx + side * 15;
    // Lower solid oak side board
    wv.fillBox(sx, vyDeck + 2, toVz(-1.78), sx, vyDeck + 7, toVz(0.95), 1);
    // Kingdom primary & secondary livery stripes on outer flank
    wv.fillBox(sx + side, vyDeck + 4, toVz(-1.68), sx + side, vyDeck + 5, toVz(0.84), 5);
    wv.fillBox(sx + side, vyDeck + 3, toVz(-1.68), sx + side, vyDeck + 3, toVz(0.84), 6);
    // Upper open handrail
    wv.fillBox(sx, vyDeck + 10, toVz(-1.78), sx, vyDeck + 11, toVz(0.95), 2);
    // Vertical timber balusters
    for (const bz of [-1.72, -1.04, -0.36, 0.32, 0.90]) {
      const vz = toVz(bz);
      wv.fillBox(sx - (side > 0 ? 1 : 0), vyDeck + 2, vz - 1, sx + (side < 0 ? 1 : 0), vyDeck + 11, vz, 1);
    }
    // Corner forged-iron straps
    for (const bcz of [-1.76, 0.92]) {
      const vz = toVz(bcz);
      wv.fillBox(sx + side, vyDeck + 2, vz - 1, sx + side, vyDeck + 8, vz + 1, 3);
    }
  }

  // Rear tailgate & forged-iron boarding step
  wv.fillBox(cx - 15, vyDeck + 2, toVz(-1.82), cx + 15, vyDeck + 10, toVz(-1.76), 1);
  wv.fillBox(cx - 13, vyDeck + 4, toVz(-1.84), cx + 13, vyDeck + 5, toVz(-1.84), 5);
  wv.fillBox(cx - 9, vyDeck - 3, toVz(-2.10), cx + 9, vyDeck - 2, toVz(-1.84), 3);
  wv.fillBox(cx - 9, vyDeck - 2, toVz(-1.86), cx - 8, vyDeck, toVz(-1.82), 3);
  wv.fillBox(cx + 8, vyDeck - 2, toVz(-1.86), cx + 9, vyDeck, toVz(-1.82), 3);

  // Front Driver Box, Footboard, Dashboard & Elevated Driver Seat
  wv.fillBox(cx - 14, vyDeck + 2, toVz(1.12), cx + 14, vyDeck + 2, toVz(1.74), 1);
  wv.fillBox(cx - 15, vyDeck + 2, toVz(1.68), cx + 15, vyDeck + 8, toVz(1.76), 1);
  wv.fillBox(cx - 13, vyDeck + 5, toVz(1.77), cx + 13, vyDeck + 6, toVz(1.77), 5);
  wv.fillBox(cx - 14, vyDeck + 7, toVz(0.82), cx + 14, vyDeck + 8, toVz(1.26), 2);
  wv.fillBox(cx - 14, vyDeck + 2, toVz(0.84), cx - 12, vyDeck + 6, toVz(1.24), 1);
  wv.fillBox(cx + 12, vyDeck + 2, toVz(0.84), cx + 14, vyDeck + 6, toVz(1.24), 1);
  wv.fillBox(cx - 14, vyDeck + 9, toVz(0.74), cx + 14, vyDeck + 13, toVz(0.84), 1);

  // Open-Air Rear Passenger Bench with Plush Kingdom-Colored Cushion & Padded Backrest
  const vySeat = toVy(rearSeatTopY);
  wv.fillBox(cx - 13, vySeat - 2, toVz(-1.52), cx + 13, vySeat - 1, toVz(-0.96), 2);
  for (const sx of [-11, 11]) {
    wv.fillBox(cx + sx - 1, vyDeck + 2, toVz(-1.46), cx + sx + 1, vySeat - 3, toVz(-1.02), 1);
  }
  // Plush tufted seat cushion
  wv.fillBox(cx - 12, vySeat, toVz(-1.46), cx + 12, vySeat + 1, toVz(-1.00), 7);
  // Slatted wooden backrest + soft kingdom-colored backrest pad
  wv.fillBox(cx - 13, vySeat, toVz(-1.60), cx + 13, vySeat + 7, toVz(-1.52), 1);
  wv.fillBox(cx - 11, vySeat + 2, toVz(-1.50), cx + 11, vySeat + 6, toVz(-1.46), 5);

  // Compact Travel Luggage behind Driver Seat: iron-bound crate, hooped barrel, stuffed burlap sack
  // Crate (left)
  wv.fillBox(cx - 13, vyDeck + 2, toVz(0.08), cx - 5, vyDeck + 8, toVz(0.60), 8);
  wv.fillBox(cx - 13, vyDeck + 2, toVz(0.08), cx - 5, vyDeck + 2, toVz(0.60), 1);
  wv.fillBox(cx - 13, vyDeck + 8, toVz(0.08), cx - 5, vyDeck + 8, toVz(0.60), 1);
  wv.fillBox(cx - 13, vyDeck + 5, toVz(0.08), cx - 5, vyDeck + 5, toVz(0.60), 3);
  // Banded oak supply barrel (right)
  voxCylinderY(wv, cx + 9, toVz(0.36), vyDeck + 2, vyDeck + 9, 3.6, 11);
  voxCylinderY(wv, cx + 9, toVz(0.36), vyDeck + 3, vyDeck + 3, 3.8, 3, 2.8);
  voxCylinderY(wv, cx + 9, toVz(0.36), vyDeck + 8, vyDeck + 8, 3.8, 3, 2.8);
  // Stuffed burlap travel sack (center)
  voxEllipsoid(wv, cx, vyDeck + 4, toVz(0.38), 4.2, 2.6, 3.3, 9);
  wv.fillBox(cx - 1, vyDeck + 6, toVz(0.36), cx + 1, vyDeck + 7, toVz(0.40), 10); // sack tie cord

  // Twin Timber Hitch Shafts + Yoke extending forward to the draft animal
  for (const sx of [-9, 9]) {
    wv.fillBox(cx + sx, vyDeck, toVz(1.62), cx + sx + 1, vyDeck + 1, toVz(3.62), 1);
  }
  wv.fillBox(cx - 10, vyDeck + 1, toVz(3.48), cx + 10, vyDeck + 2, toVz(3.60), 1);
  wv.fillBox(cx - 1, vyDeck + 2, toVz(3.52), cx + 1, vyDeck + 3, toVz(3.56), 4); // brass yoke ring

  // Short forged-iron corner lantern stanchions (Front-Left & Rear-Right)
  wv.fillBox(cx - 15, vyDeck + 9, toVz(1.46), cx - 15, vyDeck + 19, toVz(1.46), 3);
  wv.fillBox(cx - 15, vyDeck + 19, toVz(1.46), cx - 15, vyDeck + 19, toVz(1.58), 3);
  wv.fillBox(cx + 15, vyDeck + 9, toVz(-1.72), cx + 15, vyDeck + 18, toVz(-1.72), 3);
  wv.fillBox(cx + 15, vyDeck + 18, toVz(-1.82), cx + 15, vyDeck + 18, toVz(-1.72), 3);

  // Leather reins from driver hands to draft animal collar
  voxLine(wv, cx - 6, vyDeck + 16, toVz(1.22), cx - 4, vyDeck + 14, toVz(3.26), 10, 0);
  voxLine(wv, cx - 2, vyDeck + 16, toVz(1.22), cx + 2, vyDeck + 14, toVz(3.26), 10, 0);

  bodyGroup.add(compileVolumeMesh(wv, P, -cx * MV, wy0, -cz * MV, { seed: seed + 13 }));

  // 3. Hanging Glowing Micro-Voxel Lanterns
  const lanternMats: THREE.MeshStandardMaterial[] = [];
  const frontLantern = buildVoxelLantern();
  frontLantern.group.position.set(-0.94, bedY + 1.12, 1.56);
  frontLantern.group.scale.setScalar(1.05);
  bodyGroup.add(frontLantern.group);
  lanternMats.push(frontLantern.glowMat);

  const rearLantern = buildVoxelLantern();
  rearLantern.group.position.set(0.94, bedY + 1.04, -1.80);
  rearLantern.group.scale.setScalar(1.0);
  bodyGroup.add(rearLantern.group);
  lanternMats.push(rearLantern.glowMat);

  // 4. Seated Caravan Driver on the front bench holding the reins
  const driverRig = buildHumanoidRig({
    kind: 'merchant',
    tunicHex: 0x6f553c,
    sleeveHex: 0x5c4430,
    pantsHex: 0x3b332c,
    cloakHex: primaryHex,
    hatHex: 0x4c3726,
    kPrimary: primaryHex,
    kSecondary: secondaryHex,
    kAccent: accentHex,
    seed: seed + 17,
  });
  driverRig.group.position.set(-0.28, bedY + 0.08, 1.04);
  driverRig.leftLeg.rotation.x = -1.32;
  driverRig.rightLeg.rotation.x = -1.32;
  driverRig.leftArm.rotation.x = -0.68;
  driverRig.rightArm.rotation.x = -0.68;
  bodyGroup.add(driverRig.group);

  // 5. Biome-appropriate Draft Animal hitched cleanly in front
  let draftGroup: THREE.Group;
  let draftLegs: THREE.Object3D[] = [];
  let draftTail: THREE.Object3D | undefined;

  if (draftKind === 'camel') {
    const rig = buildCamelRig(seed + 101);
    draftGroup = rig.group;
    draftLegs = rig.legs;
    draftTail = rig.tail;
    draftGroup.scale.setScalar(1.24);
    draftGroup.position.set(0, 0, 3.42);
  } else if (draftKind === 'reindeer') {
    const rig = buildReindeerRig(seed + 101);
    draftGroup = rig.group;
    draftLegs = rig.legs;
    draftTail = rig.tail;
    draftGroup.scale.setScalar(1.2);
    draftGroup.position.set(0, 0, 3.3);
  } else if (draftKind === 'yak') {
    const rig = buildYakRig(seed + 101);
    draftGroup = rig.group;
    draftLegs = rig.legs;
    draftTail = rig.tail;
    draftGroup.scale.setScalar(1.28);
    draftGroup.position.set(0, 0, 3.32);
  } else {
    const rig = buildPackDonkeyRig(primaryHex, secondaryHex, seed + 101);
    draftGroup = rig.group;
    draftLegs = rig.legs;
    draftTail = rig.tail;
    draftGroup.scale.setScalar(1.24);
    draftGroup.position.set(0, 0, 3.24);
  }
  root.add(draftGroup);

  const seatLocalPos = new THREE.Vector3(0, rearSeatTopY + 0.09, -1.16);

  return {
    root,
    bodyGroup,
    wheels,
    lanternMats,
    draftGroup,
    draftLegs,
    draftTail,
    draftKind,
    driverRig,
    seatLocalPos,
  };
}

/**
 * Builds a 100% micro-voxel frontier Caravan Relay Pavilion / Roadside Hut (~5.7m × 4.3m × 4.6m tall)
 * sculpted at BV = 0.125m with a deep coursed stone foundation plinth (extending to y = -2.8m),
 * elevated plank deck (top at y = +0.48m), front & side stairs, heavy timber pillars with stone collars
 * & knee braces, stepped pitched kingdom-striped pavilion roof, pennants, booking counter & open ledger,
 * waiting bench, hay bales, iron-bound chest, hooped barrel, dual lanterns, and multi-arm signpost.
 */
const SHELTER_DECK_TOP_Y = 0.48;

function buildCaravanShelterProp(
  primaryHex: number,
  secondaryHex: number,
  accentHex: number
): { group: THREE.Group; lanternMats: THREE.MeshStandardMaterial[] } {
  const group = new THREE.Group();

  const P: Record<number, CustomPaletteEntry> = {
    1: hexToPal(0x76726a, 0.03),  // coursed stone masonry foundation
    2: hexToPal(0x959086, 0.025), // cut stone trim, collars & coping
    3: hexToPal(0x523620, 0.025), // dark oak heavy pillars, beams & counter top
    4: hexToPal(0x8e643e, 0.03),  // warm plank paneling, bench & stairs
    5: hexToPal(0x785231, 0.025), // timber platform deck planks
    6: hexToPal(primaryHex, 0.02),   // kingdom primary pavilion roof band
    7: hexToPal(secondaryHex, 0.02), // kingdom secondary pavilion roof band
    8: hexToPal(accentHex, 0.02),    // gold pennants & roof crest
    9: hexToPal(0xd8b759, 0.035),    // golden hay bales
    10: hexToPal(0xb68a56, 0.025),   // carved signpost arms
    11: hexToPal(0x363b42, 0.02),    // iron chest straps & barrel hoops
    12: hexToPal(0xf4ebd4, 0.015),   // open route ledger parchment
    13: hexToPal(0x963026, 0.02),    // ledger wax seal / ribbon
  };

  // X: -3.5m..+4.25m (62v, cx=28), Y: -2.77m..+4.855m (62v, vyDeckTop=26 -> 0.48m), Z: -2.375m..+3.375m (46v, cz=19)
  const v = new VoxelVolume(62, 62, 46, BV);
  const cx = 28;
  const cz = 19;
  const vyDeck = 26; // voxel y = 26 top face sits at exact SHELTER_DECK_TOP_Y = 0.48m
  const yOrigin = SHELTER_DECK_TOP_Y - (vyDeck + 1) * BV; // -2.895m

  const toVx = (x: number) => Math.round(x / BV) + cx;
  const toVz = (z: number) => Math.round(z / BV) + cz;

  // 1. Deep Coursed Stone Masonry Plinth (y = -2.89m .. +0.355m)
  for (let y = 0; y < vyDeck; y++) {
    for (let z = cz - 17; z <= cz + 17; z++) {
      for (let x = cx - 22; x <= cx + 22; x++) {
        // Only paint stone trim courses on exterior faces; solid interior
        const isEdge = x === cx - 22 || x === cx + 22 || z === cz - 17 || z === cz + 17;
        const isTrim = isEdge && (y === vyDeck - 1 || ((x + z + y * 3) % 7 === 0));
        v.set(x, y, z, isTrim ? 2 : 1);
      }
    }
  }

  // Elevated Timber Platform Deck (overhangs stone plinth slightly)
  for (let x = cx - 23; x <= cx + 23; x++) {
    v.fillBox(x, vyDeck, cz - 17, x, vyDeck, cz + 17, x % 3 === 0 ? 4 : 5);
  }
  // Timber fascia border around deck rim
  v.fillBox(cx - 23, vyDeck, cz - 17, cx + 23, vyDeck, cz - 17, 3);
  v.fillBox(cx - 23, vyDeck, cz + 17, cx + 23, vyDeck, cz + 17, 3);
  v.fillBox(cx - 23, vyDeck, cz - 17, cx - 23, vyDeck, cz + 17, 3);
  v.fillBox(cx + 23, vyDeck, cz - 17, cx + 23, vyDeck, cz + 17, 3);

  // Wide Front Timber + Stone Entry Stairs & Wagon-Side Boarding Step extending deep into terrain
  v.fillBox(toVx(-0.5), 14, cz + 18, toVx(1.85), vyDeck - 2, cz + 21, 4);
  v.fillBox(toVx(-0.5), 6, cz + 22, toVx(1.85), vyDeck - 4, cz + 25, 2);
  v.fillBox(cx + 24, 10, toVz(-0.6), cx + 27, vyDeck - 2, toVz(1.3), 2);

  // 2. Five Heavy Timber Pillars with Stone Base Collars, Header Beams & Corner Knee Braces
  const pillarBaseVy = vyDeck + 1;
  const eaveVy = pillarBaseVy + 25; // +3.125m above deck (~3.60m total)
  const pillarXs = [-20, 0, 20];
  const pillarZs = [-15, 15];
  for (const px of pillarXs) {
    for (const pz of pillarZs) {
      if (px === 0 && pz > 0) continue; // open front entrance
      // Stone base collar
      v.fillBox(cx + px - 2, pillarBaseVy, cz + pz - 2, cx + px + 1, pillarBaseVy + 1, cz + pz + 1, 2);
      // Heavy 2×2 oak pillar
      v.fillBox(cx + px - 1, pillarBaseVy, cz + pz - 1, cx + px, eaveVy, cz + pz, 3);
    }
  }
  // Perimeter eave header beams
  v.fillBox(cx - 22, eaveVy, cz - 16, cx + 22, eaveVy + 1, cz - 14, 3);
  v.fillBox(cx - 22, eaveVy, cz + 14, cx + 22, eaveVy + 1, cz + 16, 3);
  v.fillBox(cx - 21, eaveVy, cz - 16, cx - 19, eaveVy + 1, cz + 16, 3);
  v.fillBox(cx + 19, eaveVy, cz - 16, cx + 21, eaveVy + 1, cz + 16, 3);
  // Diagonal corner knee braces
  voxLine(v, cx - 19, eaveVy - 5, cz + 15, cx - 14, eaveVy, cz + 15, 3, 0.4);
  voxLine(v, cx + 19, eaveVy - 5, cz + 15, cx + 14, eaveVy, cz + 15, 3, 0.4);
  voxLine(v, cx - 20, eaveVy - 5, cz + 14, cx - 20, eaveVy, cz + 9, 3, 0.4);
  voxLine(v, cx + 20, eaveVy - 5, cz + 14, cx + 20, eaveVy, cz + 9, 3, 0.4);

  // 3. Stepped Pitched Kingdom-Striped Pavilion Roof, Gable Infill & Scalloped Pennants
  const ridgeVy = eaveVy + 8;
  // Gable end plank walls
  for (const gx of [cx - 20, cx + 20]) {
    for (let z = cz - 15; z <= cz + 15; z++) {
      const topY = ridgeVy - Math.floor(Math.abs(z - cz) * 0.48);
      if (topY > eaveVy + 1) {
        v.fillBox(gx, eaveVy + 1, z, gx, topY, z, 4);
      }
    }
  }
  // Sloped stepped pavilion roof panels (7 alternating kingdom-colored awning bands)
  for (let z = cz - 18; z <= cz + 18; z++) {
    const dz = Math.abs(z - cz);
    const ry = Math.max(eaveVy, ridgeVy - Math.floor(dz * 0.45));
    for (let x = cx - 25; x <= cx + 25; x++) {
      const stripe = Math.floor((x - (cx - 25)) / 7) % 2;
      const mat = stripe === 0 ? 6 : 7;
      v.set(x, ry, z, mat);
      v.set(x, ry + 1, z, mat);
    }
  }
  // Overhanging dark oak ridge beam + gold finials
  v.fillBox(cx - 26, ridgeVy + 1, cz - 1, cx + 26, ridgeVy + 2, cz + 1, 3);
  v.fillBox(cx - 26, ridgeVy + 3, cz, cx - 25, ridgeVy + 3, cz, 8);
  v.fillBox(cx + 25, ridgeVy + 3, cz, cx + 26, ridgeVy + 3, cz, 8);

  // Hanging Kingdom Pennant Scallops under front eaves
  for (let x = cx - 20; x <= cx + 20; x++) {
    const idx = Math.floor((x - (cx - 20)) / 4);
    const inGap = (x - (cx - 20)) % 4 === 3;
    if (!inGap) {
      const mat = idx % 2 === 0 ? 8 : 6;
      v.fillBox(x, eaveVy - 3, cz + 16, x, eaveVy - 1, cz + 16, mat);
    }
  }

  // Low decorative timber balustrade railing along back & left deck edges
  v.fillBox(cx - 20, pillarBaseVy + 6, cz - 15, cx + 20, pillarBaseVy + 6, cz - 15, 4);
  for (let x = cx - 18; x <= cx + 18; x += 4) {
    v.fillBox(x, pillarBaseVy, cz - 15, x, pillarBaseVy + 5, cz - 15, 3);
  }
  v.fillBox(cx - 20, pillarBaseVy + 6, cz - 15, cx - 20, pillarBaseVy + 6, cz + 15, 4);
  for (let z = cz - 13; z <= cz + 13; z += 4) {
    v.fillBox(cx - 20, pillarBaseVy, z, cx - 20, pillarBaseVy + 5, z, 3);
  }

  // 4. Booking Counter, Open Ledger, Waiting Bench, Hay Bales, Travel Chest & Barrel
  // Counter (x = -2.05m .. +0.55m, z = -0.9m .. -0.2m)
  v.fillBox(toVx(-2.05), pillarBaseVy, toVz(-0.9), toVx(0.55), pillarBaseVy + 7, toVz(-0.2), 4);
  v.fillBox(toVx(-2.15), pillarBaseVy + 8, toVz(-1.0), toVx(0.65), pillarBaseVy + 8, toVz(-0.1), 3);
  // Open parchment ledger + red bookmark on counter
  v.fillBox(toVx(-0.65), pillarBaseVy + 9, toVz(-0.7), toVx(-0.05), pillarBaseVy + 9, toVz(-0.35), 12);
  v.set(toVx(-0.35), pillarBaseVy + 9, toVz(-0.5), 13);

  // Cozy Waiting Bench on right-back corner
  v.fillBox(toVx(0.8), pillarBaseVy + 3, toVz(-1.6), toVx(2.3), pillarBaseVy + 3, toVz(-1.1), 4);
  v.fillBox(toVx(0.9), pillarBaseVy, toVz(-1.55), toVx(1.0), pillarBaseVy + 2, toVz(-1.15), 3);
  v.fillBox(toVx(2.1), pillarBaseVy, toVz(-1.55), toVx(2.2), pillarBaseVy + 2, toVz(-1.15), 3);

  // Stacked golden hay bales with dark twine bindings (front-left)
  v.fillBox(toVx(-2.4), pillarBaseVy, toVz(0.55), toVx(-1.5), pillarBaseVy + 4, toVz(1.25), 9);
  v.fillBox(toVx(-2.1), pillarBaseVy, toVz(0.55), toVx(-2.1), pillarBaseVy + 4, toVz(1.25), 3);
  v.fillBox(toVx(-2.3), pillarBaseVy + 5, toVz(0.6), toVx(-1.55), pillarBaseVy + 8, toVz(1.2), 9);

  // Iron-banded wooden travel chest (back-left)
  v.fillBox(toVx(-2.2), pillarBaseVy, toVz(-1.55), toVx(-1.45), pillarBaseVy + 4, toVz(-1.0), 3);
  v.fillBox(toVx(-2.2), pillarBaseVy + 3, toVz(-1.55), toVx(-1.45), pillarBaseVy + 3, toVz(-1.0), 11);
  v.set(toVx(-1.85), pillarBaseVy + 3, toVz(-1.0), 8); // brass lock clasp

  // Iron-hooped wooden supply barrel (right side)
  voxCylinderY(v, toVx(2.05), toVz(-0.25), pillarBaseVy, pillarBaseVy + 5, 2.2, 4);
  voxCylinderY(v, toVx(2.05), toVz(-0.25), pillarBaseVy + 1, pillarBaseVy + 1, 2.3, 11, 1.5);
  voxCylinderY(v, toVx(2.05), toVz(-0.25), pillarBaseVy + 4, pillarBaseVy + 4, 2.3, 11, 1.5);

  // 5. Tall Multi-Arm Caravan Destination Signpost anchored at front-right corner
  const spX = toVx(2.85);
  const spZ = toVz(2.0);
  v.fillBox(spX, pillarBaseVy - 4, spZ, spX + 1, pillarBaseVy + 31, spZ + 1, 3);
  // Pointed wooden directional sign arms
  v.fillBox(spX + 1, pillarBaseVy + 27, spZ, Math.min(60, spX + 10), pillarBaseVy + 28, spZ + 1, 10);
  v.set(Math.min(61, spX + 11), pillarBaseVy + 27, spZ, 10);
  v.fillBox(spX - 9, pillarBaseVy + 24, spZ, spX, pillarBaseVy + 25, spZ + 1, 10);
  v.set(spX - 10, pillarBaseVy + 24, spZ, 10);
  v.fillBox(spX + 1, pillarBaseVy + 21, spZ, Math.min(59, spX + 9), pillarBaseVy + 22, spZ + 1, 10);

  group.add(compileVolumeMesh(v, P, -cx * BV, yOrigin, -cz * BV, { seed: 419 }));

  // 6. Dual Warm Hanging Micro-Voxel Lanterns flanking the pavilion entrance
  const lanternMats: THREE.MeshStandardMaterial[] = [];
  const eaveY = SHELTER_DECK_TOP_Y + 3.15;
  for (const lx of [-2.55, 2.55]) {
    const lantern = buildVoxelLantern();
    lantern.group.position.set(lx, eaveY - 0.52, 2.06);
    lantern.group.scale.setScalar(1.32);
    group.add(lantern.group);
    lanternMats.push(lantern.glowMat);
  }

  return { group, lanternMats };
}

/**
 * Manages Town-Edge Caravan Posts across all villages, cities, and capitals,
 * computes kingdom & capital travel routes, and runs live scenic 3D wagon rides
 * at a comfortable pace faster than walking.
 */
export class CaravanSystem {
  public readonly group = new THREE.Group();

  private readonly postsByLandmark = new Map<string, CaravanPostActor>();
  private activeRide: ActiveCaravanRide | null = null;
  private clock = 0;

  private readonly dustPool: DustPuff[] = [];
  private dustCursor = 0;
  private dustAccum = 0;
  private readonly dustGeo: THREE.BoxGeometry;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.dustGeo = new THREE.BoxGeometry(0.26, 0.22, 0.26);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xdccaa8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.dustPool.push({ mesh, mat, age: 10, life: 1, vx: 0, vy: 0, vz: 0 });
    }
  }

  public isRiding(): boolean {
    return this.activeRide !== null;
  }

  public getRideState(): CaravanRideState | null {
    const ride = this.activeRide;
    if (!ride) return null;
    const remaining = Math.max(0, ride.totalDist - ride.traveled);
    const estSec = Math.max(1, Math.round(remaining / CARAVAN_CRUISE_SPEED));
    return {
      originName: ride.originLandmark.name,
      destinationName: ride.destLandmark.name,
      destinationTier: ride.destLandmark.tier,
      kingdomName: ride.kingdomName,
      progress: ride.totalDist > 0 ? Math.min(1, ride.traveled / ride.totalDist) : 1,
      remainingMeters: Math.round(remaining),
      estimatedSeconds: estSec,
      speedMetersPerSec: Math.round(ride.speed * 10) / 10,
    };
  }

  public syncPosts(
    activeLandmarks: LandmarkDescriptor[],
    worldGen: WorldGenerator,
    playerPos: THREE.Vector3
  ): void {
    const keepIds = new Set<string>();

    for (let i = 0; i < activeLandmarks.length; i++) {
      const lm = activeLandmarks[i];
      if (!isSettlementEligibleForCaravan(lm)) continue;

      const dist = Math.hypot(lm.centerX - playerPos.x, lm.centerZ - playerPos.z);
      if (dist > ENTITY_UNLOAD_RADIUS + lm.radius + 35) continue;

      keepIds.add(lm.id);
      if (this.postsByLandmark.has(lm.id)) continue;

      const post = this.createCaravanPost(lm, worldGen);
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

  private createCaravanPost(
    landmark: LandmarkDescriptor,
    worldGen: WorldGenerator
  ): CaravanPostActor {
    const anchor = computeCaravanPostAnchor(landmark, worldGen);
    const kingdom = worldGen.kingdoms.getKingdomById(landmark.kingdomId);
    const primaryHex = kingdom ? hexToInt(kingdom.primaryHex, 0x3b6c9c) : 0x3b6c9c;
    const secondaryHex = kingdom ? hexToInt(kingdom.secondaryHex, 0xe8d5a8) : 0xe8d5a8;
    const accentHex = kingdom ? hexToInt(kingdom.accentHex, 0xc87228) : 0xc87228;
    const seed = worldGen.seed + landmark.seedOffset + 9041;
    const draftKind = pickDraftAnimalKind(anchor.biome);
    const masterName = pickCaravanMasterName(landmark, worldGen.seed);

    const root = new THREE.Group();
    root.position.set(anchor.x, anchor.y, anchor.z);
    root.rotation.y = anchor.yaw;

    const cosY = Math.cos(anchor.yaw);
    const sinY = Math.sin(anchor.yaw);
    const localToWorld = (lx: number, lz: number): { wx: number; wz: number } => ({
      wx: anchor.x + lx * cosY + lz * sinY,
      wz: anchor.z - lx * sinY + lz * cosY,
    });
    const sampleLocalGroundTopY = (lx: number, lz: number): number => {
      const { wx, wz } = localToWorld(lx, lz);
      const col = worldGen.sampleColumn(Math.round(wx), Math.round(wz));
      return col.height <= SEA_LEVEL ? SEA_LEVEL + 2 : col.height + 1;
    };

    // 1. Grand Caravan Relay Pavilion on the left side — sample all 9 footprint points so the deck
    // ALWAYS sits proudly above the highest ground voxel while the deep stone plinth absorbs slopes!
    const shelterLx = -3.85;
    const shelterLz = 0.0;
    let shelterGroundTopY = anchor.y;
    for (const dx of [-2.6, 0, 2.6]) {
      for (const dz of [-1.9, 0, 1.9]) {
        const gy = sampleLocalGroundTopY(shelterLx + dx, shelterLz + dz);
        if (gy > shelterGroundTopY) shelterGroundTopY = gy;
      }
    }
    const shelterLocalY = shelterGroundTopY - anchor.y;
    const shelter = buildCaravanShelterProp(primaryHex, secondaryHex, accentHex);
    shelter.group.position.set(shelterLx, shelterLocalY, shelterLz);
    root.add(shelter.group);

    // 2. Parked Open-Top Caravan Wagon ready for departure — grounded to exact wheel footprint height
    const wagonLx = 1.65;
    const wagonLz = 0.0;
    const wagonGroundTopY = Math.max(
      sampleLocalGroundTopY(wagonLx, wagonLz - 1.3),
      sampleLocalGroundTopY(wagonLx, wagonLz),
      sampleLocalGroundTopY(wagonLx, wagonLz + 1.15),
      sampleLocalGroundTopY(wagonLx, wagonLz + 2.95)
    );
    const parkedWagon = buildCaravanWagonRig(
      draftKind,
      primaryHex,
      secondaryHex,
      accentHex,
      seed
    );
    parkedWagon.root.position.set(wagonLx, wagonGroundTopY - anchor.y, wagonLz);
    root.add(parkedWagon.root);

    // 3. Caravan Master standing proudly ON TOP of the elevated pavilion deck beside the steps & counter
    // (100% impossible to sink into terrain slopes!)
    const masterRig = buildHumanoidRig({
      kind: 'merchant',
      tunicHex: 0x5c4738,
      sleeveHex: 0x4b3a2d,
      pantsHex: 0x342f2a,
      cloakHex: primaryHex,
      hatHex: 0x6b4b32,
      kPrimary: primaryHex,
      kSecondary: secondaryHex,
      kAccent: accentHex,
      seed: seed + 53,
    });
    const localMx = shelterLx + 0.65; // right in front of the booking counter & top of front steps
    const localMz = shelterLz + 1.15;
    const masterBaseY = shelterLocalY + SHELTER_DECK_TOP_Y;
    masterRig.group.position.set(localMx, masterBaseY, localMz);
    masterRig.group.rotation.y = 0.35;
    root.add(masterRig.group);

    // Compute world coordinates of the Caravan Master for accurate interaction range
    const masterWorld = localToWorld(localMx, localMz);

    return {
      landmark,
      x: anchor.x,
      y: anchor.y,
      z: anchor.z,
      yaw: anchor.yaw,
      masterName,
      draftKind,
      root,
      parkedWagon,
      masterRig,
      masterBaseY,
      postLanternMats: shelter.lanternMats,
      masterX: masterWorld.wx,
      masterZ: masterWorld.wz,
    };
  }

  public findNearestPost(
    playerPos: THREE.Vector3,
    worldGen: WorldGenerator,
    discoveredIds: ReadonlySet<string>,
    lang: Language,
    maxDist = CARAVAN_POST_INTERACT_DIST
  ): { post: CaravanPostActor; prompt: CaravanPostPrompt } | null {
    if (this.activeRide) return null;
    let best: CaravanPostActor | null = null;
    let bestDist = maxDist;

    for (const post of this.postsByLandmark.values()) {
      const dy = Math.abs(post.y - playerPos.y);
      if (dy > 5.0) continue;
      // Check distance to either the Caravan Master or the parked wagon center
      const dCenter = Math.hypot(post.x - playerPos.x, post.z - playerPos.z);
      const dMaster = Math.hypot(post.masterX - playerPos.x, post.masterZ - playerPos.z);
      const dist = Math.min(dCenter, dMaster);
      if (dist < bestDist) {
        bestDist = dist;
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
        masterName: best.masterName,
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
  ): CaravanStationContext | null {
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
      masterName: post.masterName,
      draftAnimalLabel: getDraftAnimalLabel(post.draftKind, lang),
      playerGold: Math.max(0, Math.floor(playerGold)),
      destinations,
    };
  }

  /**
   * Returns the exact distance-scaled gold coin fare for a caravan trip from originLandmarkId to destLandmarkId.
   */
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
   * Collects the kingdom's Capital (if not already at the capital) and nearby towns/villages
   * within the same kingdom, sorted cleanly with the Capital pinned first.
   */
  public computeDestinations(
    origin: LandmarkDescriptor,
    worldGen: WorldGenerator,
    discoveredIds: ReadonlySet<string>,
    lang: Language
  ): CaravanDestination[] {
    const byId = new Map<string, LandmarkDescriptor>();
    const addList = (list: LandmarkDescriptor[]) => {
      for (let i = 0; i < list.length; i++) {
        const lm = list[i];
        if (!isSettlementEligibleForCaravan(lm) || lm.id === origin.id) continue;
        if (!byId.has(lm.id)) byId.set(lm.id, lm);
      }
    };

    // 1. Scan around origin (3x3 sectors = 3,840m x 3,840m)
    addList(worldGen.landmarks.getNearbyLandmarks(origin.centerX, origin.centerZ, 1));

    // 2. Also scan around kingdom center so the kingdom's Capital is ALWAYS found even from a border village
    const kingdom = worldGen.kingdoms.getKingdomById(origin.kingdomId);
    if (kingdom) {
      addList(worldGen.landmarks.getNearbyLandmarks(kingdom.centerX, kingdom.centerZ, 1));
    }

    const sameKingdomList: LandmarkDescriptor[] = [];
    const neighborList: LandmarkDescriptor[] = [];
    let capitalLm: LandmarkDescriptor | null = null;

    for (const lm of byId.values()) {
      const sameKingdom = lm.kingdomId === origin.kingdomId;
      if (sameKingdom && lm.tier === 'capital') {
        capitalLm = lm;
      } else if (sameKingdom) {
        sameKingdomList.push(lm);
      } else {
        neighborList.push(lm);
      }
    }

    const distToOrigin = (lm: LandmarkDescriptor) =>
      Math.hypot(lm.centerX - origin.centerX, lm.centerZ - origin.centerZ);

    sameKingdomList.sort((a, b) => distToOrigin(a) - distToOrigin(b));
    neighborList.sort((a, b) => distToOrigin(a) - distToOrigin(b));

    // Precompute road-graph connectivity so caravans strictly travel along real roads & river bridges!
    const roadPathCache = new Map<string, RoadPathHop[] | null>();
    const getPath = (lm: LandmarkDescriptor): RoadPathHop[] | null => {
      if (roadPathCache.has(lm.id)) return roadPathCache.get(lm.id)!;
      const p = this.findRoadGraphPath(origin, lm, worldGen);
      roadPathCache.set(lm.id, p);
      return p;
    };

    const chosen: LandmarkDescriptor[] = [];
    const chosenIds = new Set<string>();
    const pushIfNew = (lm: LandmarkDescriptor) => {
      if (chosenIds.has(lm.id)) return;
      chosenIds.add(lm.id);
      chosen.push(lm);
    };

    // Pass 1: Road-connected destinations (Capital first, then same-kingdom towns/villages)
    if (capitalLm && origin.tier !== 'capital' && getPath(capitalLm)) {
      pushIfNew(capitalLm);
    }
    for (let i = 0; i < sameKingdomList.length && chosen.length < 8; i++) {
      if (getPath(sameKingdomList[i])) {
        pushIfNew(sameKingdomList[i]);
      }
    }
    // If fewer than 2 same-kingdom road-connected towns exist (e.g. border village), offer road-connected neighbors
    if (chosen.length < 2) {
      for (let i = 0; i < neighborList.length && chosen.length < 4; i++) {
        if (distToOrigin(neighborList[i]) <= 2400 && getPath(neighborList[i])) {
          pushIfNew(neighborList[i]);
        }
      }
    }

    // Pass 2 (isolated island fallback only): if literally no road-connected destination exists at all
    if (chosen.length === 0) {
      if (capitalLm && origin.tier !== 'capital') pushIfNew(capitalLm);
      for (let i = 0; i < sameKingdomList.length && chosen.length < 2; i++) {
        pushIfNew(sameKingdomList[i]);
      }
    }

    return chosen.map((lm) => {
      const dx = lm.centerX - origin.centerX;
      const dz = lm.centerZ - origin.centerZ;
      const straightDist = Math.hypot(dx, dz);
      const roadPath = getPath(lm);
      let estRouteDist = Math.round(straightDist * 1.12);
      if (roadPath && roadPath.length > 0) {
        let sum = 0;
        for (let hi = 0; hi < roadPath.length; hi++) sum += roadPath[hi].length;
        estRouteDist = Math.round(sum * 1.04);
      }
      const bearingDeg = Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360);
      const hasRoad = roadPath !== null && roadPath.length > 0;
      const fareGold = computeCaravanFare(estRouteDist, hasRoad);
      const col = worldGen.sampleColumn(Math.round(lm.centerX), Math.round(lm.centerZ));
      return {
        landmarkId: lm.id,
        name: lm.name,
        subtitle: formatSettlementTierLabel(lm.tier, lang),
        tier: lm.tier,
        biome: lm.poiBiome ?? col.biome,
        isCapital: lm.tier === 'capital' && lm.kingdomId === origin.kingdomId,
        sameKingdom: lm.kingdomId === origin.kingdomId,
        kingdomName: lm.kingdomName,
        distanceMeters: estRouteDist,
        estimatedSeconds: Math.max(8, Math.round(estRouteDist / CARAVAN_CRUISE_SPEED)),
        fareGold,
        bearingDeg,
        hasRoyalRoad: hasRoad,
        discovered: discoveredIds.has(lm.id),
        worldX: lm.centerX,
        worldZ: lm.centerZ,
      };
    });
  }

  /**
   * Collects all physical RoadSegments and Landmarks across origin, destination, and kingdom sectors,
   * constructs an undirected road graph, and runs Dijkstra's shortest-path algorithm so caravans
   * follow real connected roads & river bridges (including multi-hop journeys through intermediate towns!).
   */
  public findRoadGraphPath(
    origin: LandmarkDescriptor,
    dest: LandmarkDescriptor,
    worldGen: WorldGenerator
  ): RoadPathHop[] | null {
    const roadMap = new Map<string, RoadSegment>();
    const addRoads = (list: RoadSegment[]) => {
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        const k =
          r.ax < r.bx || (r.ax === r.bx && r.az < r.bz)
            ? `${r.ax},${r.az}_${r.bx},${r.bz}`
            : `${r.bx},${r.bz}_${r.ax},${r.az}`;
        const prev = roadMap.get(k);
        if (!prev || (prev.tier !== 'royal' && r.tier === 'royal')) {
          roadMap.set(k, r);
        }
      }
    };

    const landmarkMap = new Map<string, LandmarkDescriptor>();
    const addLandmarks = (list: LandmarkDescriptor[]) => {
      for (let i = 0; i < list.length; i++) {
        const l = list[i];
        if (!landmarkMap.has(l.id)) landmarkMap.set(l.id, l);
      }
    };

    addRoads(worldGen.landmarks.getNearbyRoads(origin.centerX, origin.centerZ));
    addRoads(worldGen.landmarks.getNearbyRoads(dest.centerX, dest.centerZ));
    addLandmarks(worldGen.landmarks.getNearbyLandmarks(origin.centerX, origin.centerZ, 1));
    addLandmarks(worldGen.landmarks.getNearbyLandmarks(dest.centerX, dest.centerZ, 1));

    const midX = (origin.centerX + dest.centerX) * 0.5;
    const midZ = (origin.centerZ + dest.centerZ) * 0.5;
    addRoads(worldGen.landmarks.getNearbyRoads(midX, midZ));
    addLandmarks(worldGen.landmarks.getNearbyLandmarks(midX, midZ, 1));

    const kingdom = worldGen.kingdoms.getKingdomById(origin.kingdomId);
    if (kingdom) {
      addRoads(worldGen.landmarks.getNearbyRoads(kingdom.centerX, kingdom.centerZ));
      addLandmarks(worldGen.landmarks.getNearbyLandmarks(kingdom.centerX, kingdom.centerZ, 1));
    }

    const allRoads = Array.from(roadMap.values());
    if (allRoads.length === 0) return null;
    const allLandmarks = Array.from(landmarkMap.values());

    // Snap road endpoints into shared graph nodes & associate each node with its settlement landmark
    const nodes: RoadGraphNode[] = [];
    const adj: RoadGraphEdge[][] = [];

    const findMatchingLandmark = (x: number, z: number): LandmarkDescriptor | null => {
      let best: LandmarkDescriptor | null = null;
      let bestDist = Infinity;
      for (let i = 0; i < allLandmarks.length; i++) {
        const lm = allLandmarks[i];
        const tol = Math.max(lm.radius + 30, 74);
        const d = Math.hypot(lm.centerX - x, lm.centerZ - z);
        if (d <= tol && d < bestDist) {
          bestDist = d;
          best = lm;
        }
      }
      return best;
    };

    const getOrCreateNode = (x: number, z: number): number => {
      for (let i = 0; i < nodes.length; i++) {
        if (Math.hypot(nodes[i].x - x, nodes[i].z - z) < 24) {
          return i;
        }
      }
      const id = nodes.length;
      nodes.push({
        id,
        x,
        z,
        landmark: findMatchingLandmark(x, z),
      });
      adj.push([]);
      return id;
    };

    for (let i = 0; i < allRoads.length; i++) {
      const r = allRoads[i];
      const u = getOrCreateNode(r.ax, r.az);
      const v = getOrCreateNode(r.bx, r.bz);
      if (u === v) continue;
      const length = r.totalLength ?? Math.hypot(r.bx - r.ax, r.bz - r.az);
      // Slight preference for wide paved Royal Highways over country lanes
      const weight = length * (r.tier === 'royal' ? 0.9 : 1.0);
      adj[u].push({ to: v, road: r, forward: true, length, weight });
      adj[v].push({ to: u, road: r, forward: false, length, weight });
    }

    const findNodeForLandmark = (lm: LandmarkDescriptor): number => {
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].landmark?.id === lm.id) return i;
      }
      const tol = Math.max(lm.radius + 36, 84);
      let bestIdx = -1;
      let bestDist = tol;
      for (let i = 0; i < nodes.length; i++) {
        const d = Math.hypot(nodes[i].x - lm.centerX, nodes[i].z - lm.centerZ);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const startIdx = findNodeForLandmark(origin);
    const endIdx = findNodeForLandmark(dest);
    if (startIdx < 0 || endIdx < 0 || startIdx === endIdx) return null;

    // Dijkstra shortest path over the real road network
    const n = nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prevNode = new Int32Array(n).fill(-1);
    const prevEdge: Array<RoadGraphEdge | null> = new Array(n).fill(null);
    const visited = new Uint8Array(n);

    dist[startIdx] = 0;
    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let bestD = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && dist[i] < bestD) {
          bestD = dist[i];
          u = i;
        }
      }
      if (u < 0 || u === endIdx) break;
      visited[u] = 1;

      const edges = adj[u];
      for (let ei = 0; ei < edges.length; ei++) {
        const e = edges[ei];
        if (visited[e.to]) continue;
        // Slight turn penalty at intermediate hubs so direct roads beat zigzag detours
        const hopPenalty = u === startIdx ? 0 : 45;
        const cand = dist[u] + e.weight + hopPenalty;
        if (cand < dist[e.to]) {
          dist[e.to] = cand;
          prevNode[e.to] = u;
          prevEdge[e.to] = e;
        }
      }
    }

    if (!Number.isFinite(dist[endIdx])) return null;

    const hops: RoadPathHop[] = [];
    let cur = endIdx;
    while (cur !== startIdx) {
      const p = prevNode[cur];
      const e = prevEdge[cur];
      if (p < 0 || !e) return null;
      hops.push({
        road: e.road,
        forward: e.forward,
        fromNode: nodes[p],
        toNode: nodes[cur],
        length: e.length,
      });
      cur = p;
    }
    hops.reverse();
    return hops;
  }

  private getSettlementPerimeterRadius(lm: LandmarkDescriptor | null): number {
    if (!lm) return 10;
    const ringSpec = getSettlementRingRoadSpec(lm);
    if (ringSpec) return ringSpec.ringRadius;
    if (lm.kind === 'castle') {
      return Math.max(20, lm.radius + 7.5);
    }
    return Math.max(12, lm.radius + 5);
  }

  /**
   * Appends a smooth perimeter transition right along the paved, terrain-smoothed Settlement Ring Road
   * (`rad = clearRadius`), merging cleanly from/to the outer relay bay within ~14m at the ends so the
   * wagon stays centered on the cobblestone/gravel beltway and avoids open coastal water.
   */
  private appendSettlementTransition(
    pts: THREE.Vector3[],
    cx: number,
    cz: number,
    clearRadius: number,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    worldGen: WorldGenerator
  ): void {
    const sampleY = (x: number, z: number) =>
      sampleDrivableSurfaceY(
        (qx, qz) => worldGen.sampleColumn(Math.round(qx), Math.round(qz)).height,
        x,
        z
      );

    const directDist = Math.hypot(toX - fromX, toZ - fromZ);
    if (directDist < 4) return;

    const a0 = Math.atan2(fromX - cx, fromZ - cz);
    const a1 = Math.atan2(toX - cx, toZ - cz);
    let shortAng = ((a1 - a0 + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (shortAng < -Math.PI) shortAng += Math.PI * 2;

    const r0 = Math.max(clearRadius, Math.hypot(fromX - cx, fromZ - cz));
    const r1 = Math.max(clearRadius, Math.hypot(toX - cx, toZ - cz));
    const smooth01 = (t: number) => {
      const c = Math.max(0, Math.min(1, t));
      return c * c * (3 - 2 * c);
    };

    const buildArc = (
      deltaAng: number
    ): { arcPts: THREE.Vector3[]; wetCount: number; offRoadCount: number } => {
      const arcLen = Math.max(directDist, Math.abs(deltaAng) * clearRadius);
      const steps = Math.max(4, Math.min(56, Math.ceil(arcLen / 4.5)));
      const blendSpan = Math.min(arcLen * 0.45, 14.0);
      const arcPts: THREE.Vector3[] = [];
      let wetCount = 0;
      let offRoadCount = 0;

      for (let s = 1; s < steps; s++) {
        const u = s / steps;
        const distFromStart = u * arcLen;
        const distFromEnd = (1 - u) * arcLen;
        const ang = a0 + deltaAng * u;

        // Smoothly merge onto the exact paved ring road centerline (`clearRadius`) within ~14m of ends!
        let rad = clearRadius;
        if (blendSpan > 0.1) {
          const startBlend = 1 - smooth01(distFromStart / blendSpan);
          const endBlend = 1 - smooth01(distFromEnd / blendSpan);
          rad = clearRadius + (r0 - clearRadius) * startBlend + (r1 - clearRadius) * endBlend;
        }

        const x = cx + Math.sin(ang) * rad;
        const z = cz + Math.cos(ang) * rad;
        const col = worldGen.sampleColumn(Math.round(x), Math.round(z));
        if (col.height <= SEA_LEVEL && !col.onRoad) wetCount++;
        if (!col.onRoad && Math.abs(rad - clearRadius) < 1.5) offRoadCount++;
        arcPts.push(new THREE.Vector3(x, sampleY(x, z), z));
      }
      return { arcPts, wetCount, offRoadCount };
    };

    const primary = buildArc(shortAng);
    if (primary.wetCount === 0 && primary.offRoadCount === 0) {
      for (let i = 0; i < primary.arcPts.length; i++) pts.push(primary.arcPts[i]);
      return;
    }
    if (Math.abs(shortAng) < 0.35 && primary.wetCount === 0) {
      for (let i = 0; i < primary.arcPts.length; i++) pts.push(primary.arcPts[i]);
      return;
    }

    // Coastal port safety: if the shorter bypass crosses open water/unpaved bay, take the paved dry ring arc!
    const altAng = shortAng > 0 ? shortAng - Math.PI * 2 : shortAng + Math.PI * 2;
    const alt = buildArc(altAng);
    const primaryBad = primary.wetCount * 4 + primary.offRoadCount;
    const altBad = alt.wetCount * 4 + alt.offRoadCount;
    const chosenArc = altBad < primaryBad ? alt.arcPts : primary.arcPts;
    for (let i = 0; i < chosenArc.length; i++) pts.push(chosenArc[i]);
  }

  /**
   * Builds a dense, centerline-accurate caravan route from origin post to destination post,
   * strictly following connected physical roads & river bridges (never cutting straight across wilderness!).
   */
  public buildRoutePolyline(
    origin: LandmarkDescriptor,
    dest: LandmarkDescriptor,
    startAnchor: { x: number; y: number; z: number },
    endAnchor: { x: number; y: number; z: number },
    worldGen: WorldGenerator
  ): { points: THREE.Vector3[]; cumDist: number[]; totalDist: number; usedRoadNetwork: boolean } {
    const sampleY = (x: number, z: number) =>
      sampleDrivableSurfaceY(
        (qx, qz) => worldGen.sampleColumn(Math.round(qx), Math.round(qz)).height,
        x,
        z
      );

    const roadHops = this.findRoadGraphPath(origin, dest, worldGen);
    let rawPts: THREE.Vector3[] = [];
    let usedRoadNetwork = false;

    if (roadHops && roadHops.length > 0) {
      usedRoadNetwork = true;
      rawPts.push(new THREE.Vector3(startAnchor.x, startAnchor.y, startAnchor.z));

      for (let hi = 0; hi < roadHops.length; hi++) {
        const hop = roadHops[hi];
        const roadLen = Math.max(10, hop.length);

        const fromLm = hi === 0 ? origin : hop.fromNode.landmark;
        const toLm = hi === roadHops.length - 1 ? dest : hop.toNode.landmark;
        const fromClearR = this.getSettlementPerimeterRadius(fromLm);
        const toClearR = this.getSettlementPerimeterRadius(toLm);

        const hubCx = fromLm ? fromLm.centerX : hop.fromNode.x;
        const hubCz = fromLm ? fromLm.centerZ : hop.fromNode.z;
        const toCx = toLm ? toLm.centerX : hop.toNode.x;
        const toCz = toLm ? toLm.centerZ : hop.toNode.z;

        let uStart = Math.min(0.35, Math.max(0.012, fromClearR / roadLen));
        let uEnd = 1 - Math.min(0.35, Math.max(0.012, toClearR / roadLen));

        // Walk uStart/uEnd along the actual curved/switchback road so we join right at the town perimeter
        const stepU = Math.min(0.015, 6.0 / roadLen);
        while (uStart < 0.44) {
          const p = sampleMeanderingRoadPoint(hop.road, hop.forward ? uStart : 1 - uStart);
          if (Math.hypot(p.x - hubCx, p.z - hubCz) >= fromClearR - 2.0) break;
          uStart += stepU;
        }
        while (uEnd > 0.56) {
          const p = sampleMeanderingRoadPoint(hop.road, hop.forward ? uEnd : 1 - uEnd);
          if (Math.hypot(p.x - toCx, p.z - toCz) >= toClearR - 2.0) break;
          uEnd -= stepU;
        }
        if (uStart >= uEnd - 0.04) {
          uStart = 0.45;
          uEnd = 0.55;
        }

        const tFirst = hop.forward ? uStart : 1 - uStart;
        const firstRoadPt = sampleMeanderingRoadPoint(hop.road, tFirst);
        const prevPt = rawPts[rawPts.length - 1];

        // Smoothly transition from caravan post or previous road around town outskirts onto this road's centerline
        this.appendSettlementTransition(
          rawPts,
          hubCx,
          hubCz,
          fromClearR,
          prevPt.x,
          prevPt.z,
          firstRoadPt.x,
          firstRoadPt.z,
          worldGen
        );

        // Trace the EXACT road, bridge & mountain switchback centerline (denser on zig-zag hairpins!)
        const activeRoadSpan = Math.max(6, (uEnd - uStart) * roadLen);
        const sampleSpacing = hop.road.hasSwitchbacks ? 3.2 : 4.8;
        const steps = Math.max(6, Math.ceil(activeRoadSpan / sampleSpacing));
        for (let s = 0; s <= steps; s++) {
          const u = uStart + (uEnd - uStart) * (s / steps);
          const t = hop.forward ? u : 1 - u;
          const p = sampleMeanderingRoadPoint(hop.road, t);
          rawPts.push(new THREE.Vector3(p.x, sampleY(p.x, p.z), p.z));
        }
      }

      // Smoothly exit the final road segment to the destination caravan post around the outskirts
      const lastRoadPt = rawPts[rawPts.length - 1];
      this.appendSettlementTransition(
        rawPts,
        dest.centerX,
        dest.centerZ,
        this.getSettlementPerimeterRadius(dest),
        lastRoadPt.x,
        lastRoadPt.z,
        endAnchor.x,
        endAnchor.z,
        worldGen
      );
      rawPts.push(new THREE.Vector3(endAnchor.x, endAnchor.y, endAnchor.z));
    } else {
      // Fallback ONLY when two settlements are separated by deep open sea with no physical land road
      const controlPts: THREE.Vector3[] = [
        new THREE.Vector3(startAnchor.x, startAnchor.y, startAnchor.z),
      ];
      const dx = endAnchor.x - startAnchor.x;
      const dz = endAnchor.z - startAnchor.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 1 ? dx / dist : 0;
      const dirZ = dist > 1 ? dz / dist : 1;
      const perpX = -dirZ;
      const perpZ = dirX;
      const steps = Math.max(8, Math.min(90, Math.round(dist / 24)));
      let prevLat = 0;

      for (let i = 1; i < steps; i++) {
        const frac = i / steps;
        const envelope = Math.sin(frac * Math.PI);
        const baseX = startAnchor.x + dx * frac;
        const baseZ = startAnchor.z + dz * frac;

        let bestX = baseX;
        let bestZ = baseZ;
        let bestH = SEA_LEVEL + 2;
        let bestLat = prevLat;
        let bestScore = -Infinity;

        const lateralOffsets = [0, -10, 10, -22, 22, -36, 36];
        for (let oi = 0; oi < lateralOffsets.length; oi++) {
          const lat = prevLat * 0.55 + lateralOffsets[oi] * 0.45 * envelope;
          const cx = baseX + perpX * lat;
          const cz = baseZ + perpZ * lat;
          const col = worldGen.sampleColumn(Math.round(cx), Math.round(cz));
          const isDry = col.height > SEA_LEVEL;
          const prevY = controlPts[controlPts.length - 1].y;
          const surfY = col.height <= SEA_LEVEL ? SEA_LEVEL + 2 : col.height + 1;
          const gradePenalty = Math.abs(surfY - prevY) * 1.4;
          const score =
            (isDry ? 40 : -35) +
            (col.onRoad ? 45 : 0) -
            gradePenalty -
            Math.abs(lateralOffsets[oi]) * 0.25;

          if (score > bestScore) {
            bestScore = score;
            bestX = cx;
            bestZ = cz;
            bestH = surfY;
            bestLat = lat;
          }
        }
        prevLat = bestLat;
        controlPts.push(new THREE.Vector3(bestX, bestH, bestZ));
      }

      controlPts.push(new THREE.Vector3(endAnchor.x, endAnchor.y, endAnchor.z));
      const curve = new THREE.CatmullRomCurve3(controlPts, false, 'centripetal', 0.45);
      const approxLen = curve.getLength();
      const divisions = Math.max(24, Math.min(420, Math.round(approxLen / 7)));
      rawPts = curve.getPoints(divisions);
    }

    // Deduplicate near-identical consecutive points & build cumulative arc-length table
    const cleanPts: THREE.Vector3[] = [rawPts[0]];
    const cumDist: number[] = [0];
    let total = 0;
    for (let i = 1; i < rawPts.length; i++) {
      const prev = cleanPts[cleanPts.length - 1];
      const d = Math.hypot(rawPts[i].x - prev.x, rawPts[i].z - prev.z);
      if (d < 0.75 && i < rawPts.length - 1) continue;
      total += d;
      cleanPts.push(rawPts[i]);
      cumDist.push(total);
    }

    return { points: cleanPts, cumDist, totalDist: total, usedRoadNetwork };
  }

  /**
   * Starts a live 3D caravan journey from an origin post to a selected destination landmark.
   */
  public startRide(
    originLandmarkId: string,
    destLandmarkId: string,
    worldGen: WorldGenerator
  ): {
    ok: boolean;
    originName?: string;
    destName?: string;
    destLandmark?: LandmarkDescriptor;
    initialYaw?: number;
  } {
    const post = this.postsByLandmark.get(originLandmarkId);
    if (!post) return { ok: false };

    const origin = post.landmark;
    const candidates = [
      ...worldGen.landmarks.getNearbyLandmarks(origin.centerX, origin.centerZ, 1),
    ];
    const kingdom = worldGen.kingdoms.getKingdomById(origin.kingdomId);
    if (kingdom) {
      candidates.push(...worldGen.landmarks.getNearbyLandmarks(kingdom.centerX, kingdom.centerZ, 1));
    }
    const dest = candidates.find((lm) => lm.id === destLandmarkId);
    if (!dest) return { ok: false };

    // Clean up any prior active ride just in case
    if (this.activeRide) {
      this.group.remove(this.activeRide.wagon.root);
      safeDisposeObject3D(this.activeRide.wagon.root);
      this.activeRide = null;
    }

    const startAnchor = { x: post.x, y: post.y, z: post.z };
    const endAnchor = computeCaravanPostAnchor(dest, worldGen);
    const route = this.buildRoutePolyline(origin, dest, startAnchor, endAnchor, worldGen);
    if (route.points.length < 2 || route.totalDist < 10) return { ok: false };

    const primaryHex = kingdom ? hexToInt(kingdom.primaryHex, 0x3b6c9c) : 0x3b6c9c;
    const secondaryHex = kingdom ? hexToInt(kingdom.secondaryHex, 0xe8d5a8) : 0xe8d5a8;
    const accentHex = kingdom ? hexToInt(kingdom.accentHex, 0xc87228) : 0xc87228;
    const wagon = buildCaravanWagonRig(
      post.draftKind,
      primaryHex,
      secondaryHex,
      accentHex,
      worldGen.seed + origin.seedOffset + 311
    );

    const p0 = route.points[0];
    const p1 = route.points[1];
    const initYaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);

    wagon.root.position.set(p0.x, p0.y, p0.z);
    wagon.root.rotation.set(0, initYaw, 0);
    this.group.add(wagon.root);

    // Hide the parked wagon at the origin post while this caravan is rolling out!
    post.parkedWagon.root.visible = false;

    this.activeRide = {
      originLandmark: origin,
      destLandmark: dest,
      kingdomName: kingdom?.name ?? origin.kingdomName,
      wagon,
      points: route.points,
      cumDist: route.cumDist,
      totalDist: route.totalDist,
      traveled: 0,
      speed: 2.5,
      x: p0.x,
      y: p0.y,
      z: p0.z,
      yaw: initYaw,
      pitch: 0,
      wheelAngle: 0,
      stridePhase: 0,
      hoofAudioAccum: 0,
    };

    return {
      ok: true,
      originName: origin.name,
      destName: dest.name,
      destLandmark: dest,
      initialYaw: initYaw,
    };
  }

  /**
   * Cleanly steps the traveler off the caravan onto dry ground beside the wagon.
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
    const ride = this.activeRide;
    if (!ride) return null;

    const arrived = ride.totalDist - ride.traveled < 18;
    const rightX = -Math.cos(ride.yaw);
    const rightZ = Math.sin(ride.yaw);

    // Try stepping off to the right side of the wagon, then left, then wagon center (supporting bridge decks too!)
    let landX = ride.x + rightX * 2.2;
    let landZ = ride.z + rightZ * 2.2;
    const rawRightH = sampleHeight(landX, landZ);
    let landY = rawRightH > SEA_LEVEL ? rawRightH + 1 : -1;
    if (landY < 0) {
      const altX = ride.x - rightX * 2.2;
      const altZ = ride.z - rightZ * 2.2;
      const rawLeftH = sampleHeight(altX, altZ);
      if (rawLeftH > SEA_LEVEL) {
        landX = altX;
        landZ = altZ;
        landY = rawLeftH + 1;
      } else {
        // Safely dismount directly onto the road or bridge deck centerline
        landX = ride.x;
        landZ = ride.z;
        landY = sampleDrivableSurfaceY(sampleHeight, ride.x, ride.z);
      }
    }

    // Restore parked wagon visibility at origin post if still loaded
    const originPost = this.postsByLandmark.get(ride.originLandmark.id);
    if (originPost) {
      originPost.parkedWagon.root.visible = true;
    }

    const result = {
      x: landX,
      y: landY + 0.08,
      z: landZ,
      yaw: ride.yaw,
      arrived,
      originName: ride.originLandmark.name,
      destName: ride.destLandmark.name,
      destLandmark: ride.destLandmark,
    };

    this.group.remove(ride.wagon.root);
    safeDisposeObject3D(ride.wagon.root);
    this.activeRide = null;

    return result;
  }

  private samplePolylineAt(ride: ActiveCaravanRide, dist: number, outPos: THREE.Vector3, outFwd: THREE.Vector3): void {
    const { points, cumDist, totalDist } = ride;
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
      outFwd.set(Math.sin(ride.yaw), 0, Math.cos(ride.yaw));
    } else {
      outFwd.normalize();
    }
  }

  private spawnDustPuff(x: number, y: number, z: number, yaw: number): void {
    const p = this.dustPool[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % this.dustPool.length;
    p.age = 0;
    p.life = 0.55 + Math.random() * 0.35;
    p.vx = -Math.sin(yaw) * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.8;
    p.vy = 0.45 + Math.random() * 0.55;
    p.vz = -Math.cos(yaw) * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.8;
    p.mesh.position.set(x, y + 0.18, z);
    p.mesh.scale.setScalar(0.55);
    p.mat.opacity = 0.38;
    p.mesh.visible = true;
  }

  /**
   * Advances parked caravan posts (gentle idle breathing, dusk lanterns) and the
   * active riding caravan (smooth spline motion, spinning wheels, draft animal gait, dust puffs).
   * Returns live seat world transform while riding, plus `arrived: true` on destination arrival.
   */
  public update(
    dt: number,
    playerPos: THREE.Vector3,
    sampleHeight: (x: number, z: number) => number,
    nightFactor: number,
    onHoofStep?: () => void
  ): {
    seatPos: THREE.Vector3;
    yaw: number;
    speed: number;
    arrived: boolean;
  } | null {
    const safeDt = Math.min(dt, 0.05);
    this.clock += safeDt;
    const lanternIntensity = 0.3 + nightFactor * 2.35;

    // 1. Animate parked town-edge caravan posts (subtle idle life & night lanterns)
    for (const post of this.postsByLandmark.values()) {
      const dist = Math.hypot(post.x - playerPos.x, post.z - playerPos.z);
      const visible = dist < ENTITY_UNLOAD_RADIUS + 20;
      post.root.visible = visible;
      if (!visible) continue;

      for (let li = 0; li < post.postLanternMats.length; li++) {
        post.postLanternMats[li].emissiveIntensity = lanternIntensity;
      }
      for (let li = 0; li < post.parkedWagon.lanternMats.length; li++) {
        post.parkedWagon.lanternMats[li].emissiveIntensity = lanternIntensity;
      }

      // Gentle idle head & arm sway on the Caravan Master (preserving elevated deck base Y!)
      const masterBob = Math.sin(this.clock * 1.9 + post.x) * 0.02;
      post.masterRig.group.position.y = post.masterBaseY + masterBob;
      post.masterRig.leftArm.rotation.x = Math.sin(this.clock * 1.3 + post.z) * 0.08;
      post.masterRig.rightArm.rotation.x = -Math.sin(this.clock * 1.3 + post.z) * 0.08;

      if (dist < 10) {
        const localTargetYaw =
          Math.atan2(playerPos.x - post.masterX, playerPos.z - post.masterZ) - post.yaw;
        post.masterRig.group.rotation.y = dampAngle(
          post.masterRig.group.rotation.y,
          localTargetYaw,
          4.5,
          safeDt
        );
      }

      // Subtle idle breathing / tail swish on the parked draft animal
      if (post.parkedWagon.draftTail) {
        post.parkedWagon.draftTail.rotation.z = Math.sin(this.clock * 2.4 + post.x) * 0.16;
      }
      post.parkedWagon.draftGroup.position.y = Math.sin(this.clock * 1.6 + post.z) * 0.012;
    }

    // 2. Update pooled dust puffs
    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (!p.mesh.visible) continue;
      p.age += safeDt;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const k = p.age / p.life;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;
      p.mesh.scale.setScalar(0.55 + k * 1.15);
      p.mat.opacity = 0.36 * (1 - k);
    }

    // 3. Advance Active Riding Caravan
    const ride = this.activeRide;
    if (!ride) return null;

    const remaining = Math.max(0, ride.totalDist - ride.traveled);
    // Smooth acceleration out of town, steady brisk cruise, smooth braking into destination post
    let targetSpeed = CARAVAN_CRUISE_SPEED;
    if (remaining < 26) {
      targetSpeed = Math.max(3.6, (remaining / 26) * CARAVAN_CRUISE_SPEED);
    }
    // Slight realistic modulation on steeper hills
    const slopeFactor = Math.max(0.84, Math.min(1.06, 1 - ride.pitch * 0.45));
    targetSpeed *= slopeFactor;

    ride.speed = THREE.MathUtils.damp(ride.speed, targetSpeed, 2.8, safeDt);
    const stepDist = ride.speed * safeDt;
    ride.traveled = Math.min(ride.totalDist, ride.traveled + stepDist);

    this.samplePolylineAt(ride, ride.traveled, _tmpVec, _tmpForward);
    ride.x = _tmpVec.x;
    ride.z = _tmpVec.z;

    const targetYaw = Math.atan2(_tmpForward.x, _tmpForward.z);
    ride.yaw = dampAngle(ride.yaw, targetYaw, 6.2, safeDt);

    // Track exact ground & bridge deck surface cleanly (dry voxel top = h + 1, bridge deck top = SEA_LEVEL + 2)
    const rawCenterH = sampleHeight(ride.x, ride.z);
    const groundAtCenter = rawCenterH <= SEA_LEVEL ? SEA_LEVEL + 2 : rawCenterH + 1;
    const aheadX = ride.x + Math.sin(ride.yaw) * 2.4;
    const aheadZ = ride.z + Math.cos(ride.yaw) * 2.4;
    const behindX = ride.x - Math.sin(ride.yaw) * 1.8;
    const behindZ = ride.z - Math.cos(ride.yaw) * 1.8;
    const groundAhead = sampleDrivableSurfaceY(sampleHeight, aheadX, aheadZ);
    const groundBehind = sampleDrivableSurfaceY(sampleHeight, behindX, behindZ);

    ride.y = THREE.MathUtils.damp(ride.y, groundAtCenter, 12.0, safeDt);
    const targetPitch = THREE.MathUtils.clamp(
      Math.atan2(groundAhead - groundBehind, 4.2),
      -0.26,
      0.26
    );
    ride.pitch = THREE.MathUtils.damp(ride.pitch, targetPitch, 7.0, safeDt);

    const wagon = ride.wagon;
    wagon.root.position.set(ride.x, ride.y, ride.z);
    wagon.root.rotation.order = 'YXZ';
    wagon.root.rotation.y = ride.yaw;
    wagon.root.rotation.x = -ride.pitch;

    // Spin all 4 spoked wheels accurately by traveled distance
    ride.wheelAngle += stepDist / WHEEL_RADIUS;
    for (let wi = 0; wi < wagon.wheels.length; wi++) {
      wagon.wheels[wi].rotation.x = ride.wheelAngle;
    }

    // Lively wooden suspension bounce + draft animal brisk trot
    ride.stridePhase += safeDt * (ride.speed * 0.72);
    const bounce = Math.abs(Math.sin(ride.stridePhase * 1.4)) * 0.045;
    wagon.bodyGroup.position.y = bounce;
    wagon.bodyGroup.rotation.z = Math.sin(ride.stridePhase * 0.7) * 0.022;

    // Animate draft animal legs & head bob
    const swing = Math.sin(ride.stridePhase) * 0.58;
    const legs = wagon.draftLegs;
    if (legs.length >= 4) {
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      legs[2].rotation.x = -swing * 0.9;
      legs[3].rotation.x = swing * 0.9;
    }
    wagon.draftGroup.position.y = Math.abs(Math.cos(ride.stridePhase)) * 0.065;
    if (wagon.draftTail) {
      wagon.draftTail.rotation.z = Math.sin(ride.stridePhase * 0.85) * 0.24;
    }

    // Update wagon lanterns for dusk/night warmth
    for (let li = 0; li < wagon.lanternMats.length; li++) {
      wagon.lanternMats[li].emissiveIntensity = lanternIntensity;
    }

    // Dust puffs behind rear wheels on dry ground (skipped over wooden/stone river bridges)
    if (rawCenterH > SEA_LEVEL && ride.speed > 4.5) {
      this.dustAccum += safeDt * (ride.speed * 0.42);
      if (this.dustAccum >= 1) {
        this.dustAccum = 0;
        const backX = ride.x - Math.sin(ride.yaw) * 1.35;
        const backZ = ride.z - Math.cos(ride.yaw) * 1.35;
        const sideSign = this.dustCursor % 2 === 0 ? 1 : -1;
        const px = backX + Math.cos(ride.yaw) * sideSign * 0.95;
        const pz = backZ - Math.sin(ride.yaw) * sideSign * 0.95;
        this.spawnDustPuff(px, ride.y, pz, ride.yaw);
      }
    }

    // Rhythmic wooden wheel & hoof cadence audio hook
    if (onHoofStep && ride.speed > 3.5) {
      ride.hoofAudioAccum += safeDt * (ride.speed * 0.24);
      if (ride.hoofAudioAccum >= 1) {
        ride.hoofAudioAccum = 0;
        onHoofStep();
      }
    }

    // Compute world-space passenger seat position for the seated traveler
    wagon.bodyGroup.updateMatrixWorld(true);
    _seatWorldOut.copy(wagon.seatLocalPos).applyMatrix4(wagon.bodyGroup.matrixWorld);

    const arrived = ride.traveled >= ride.totalDist - 1.2;
    return {
      seatPos: _seatWorldOut,
      yaw: ride.yaw,
      speed: ride.speed,
      arrived,
    };
  }

  public clearAll(): void {
    for (const post of this.postsByLandmark.values()) {
      this.group.remove(post.root);
      safeDisposeObject3D(post.root);
    }
    this.postsByLandmark.clear();

    if (this.activeRide) {
      this.group.remove(this.activeRide.wagon.root);
      safeDisposeObject3D(this.activeRide.wagon.root);
      this.activeRide = null;
    }

    for (let i = 0; i < this.dustPool.length; i++) {
      this.dustPool[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.clearAll();
    this.dustGeo.dispose();
    for (let i = 0; i < this.dustPool.length; i++) {
      this.dustPool[i].mat.dispose();
    }
  }
}
