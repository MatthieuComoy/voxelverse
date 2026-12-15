import {
  ArchitecturalStyle,
  BuildingBlueprint,
  BuildingRole,
  BuildingRoofStyle,
  BuildingScaleTier,
  BuildingShapeKind,
  KingdomDescriptor,
  VoxelId,
} from '../types';
import { hash2D } from './noise';
import { VoxelVolume } from './voxelVolumeMesher';

const HV = 0.5;

export interface BuildingPrefabProfile {
  width: number;
  depth: number;
  wallHeight: number;
  stories: 1 | 2 | 3;
  scaleTier: BuildingScaleTier;
  shape: BuildingShapeKind;
  roofStyle: BuildingRoofStyle;
  jettySteps: 0 | 1 | 2;
  hasTurret: boolean;
  hasDormers: boolean;
  hasOriel: boolean;
  hasPortico: boolean;
  hasSideLeanTo: boolean;
  variantSeed: number;
}

interface Rect2D {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

function pickWeighted<T>(items: readonly T[], r: number): T {
  const idx = Math.min(items.length - 1, Math.floor(Math.max(0, r) * items.length));
  return items[idx];
}

/**
 * Deterministically selects a modular procedural building prefab profile whose footprint,
 * height, story count, silhouette shape, roof style, upper-floor overhangs (jetties),
 * and architectural add-ons scale unmistakably from Village -> Town -> City -> Royal Capital.
 */
export function selectBuildingPrefabProfile(
  role: BuildingRole,
  scaleTier: BuildingScaleTier,
  facing: 0 | 1 | 2 | 3,
  x: number,
  z: number,
  seed: number,
  archStyle: ArchitecturalStyle = 'medieval'
): BuildingPrefabProfile {
  const ns = facing === 0 || facing === 1;
  const r1 = hash2D(x * 0.31 + 7, z * 0.29 - 11, seed + 17);
  const r2 = hash2D(x * 0.53 - 13, z * 0.47 + 19, seed + 53);
  const r3 = hash2D(x * 0.71 + 23, z * 0.67 - 29, seed + 97);
  const r4 = hash2D(x * 0.89 - 31, z * 0.83 + 37, seed + 149);
  const variantSeed = Math.floor(r1 * 100000) + Math.floor(r2 * 1000);

  // Local canonical dimensions before facing swap: facadeW (u-axis) x planD (v-axis)
  let facadeW = 7;
  let planD = 7;
  let wallHeight = 4;
  let stories: 1 | 2 | 3 = 1;
  let shape: BuildingShapeKind = 'compact_gable';
  let roofStyle: BuildingRoofStyle = 'gable';
  let jettySteps: 0 | 1 | 2 = 0;
  let hasTurret = false;
  let hasDormers = false;
  let hasOriel = false;
  let hasPortico = false;
  let hasSideLeanTo = false;

  if (role === 'market_stall' || role === 'fish_stall') {
    facadeW = 5;
    planD = 3;
    wallHeight = 3;
    stories = 1;
    shape = 'compact_gable';
    roofStyle = 'gable';
  } else if (role === 'barn') {
    facadeW = 9;
    planD = 11;
    wallHeight = 5;
    stories = 1;
    shape = 'compact_gable';
    roofStyle = 'gable';
    hasSideLeanTo = true;
  } else if (role === 'church') {
    if (scaleTier === 'capital') {
      facadeW = 13;
      planD = 19;
      wallHeight = 9;
      stories = 3;
      shape = 't_manor';
      roofStyle = 'cross_gable';
      hasPortico = true;
    } else if (scaleTier === 'city') {
      facadeW = 11;
      planD = 15;
      wallHeight = 7;
      stories = 2;
      shape = 't_manor';
      roofStyle = 'cross_gable';
      hasPortico = true;
    } else {
      facadeW = 9;
      planD = 13;
      wallHeight = 6;
      stories = 2;
      shape = 'compact_gable';
      roofStyle = 'gable';
    }
  } else if (role === 'village_hall' || role === 'inn') {
    const isHall = role === 'village_hall';
    if (scaleTier === 'village') {
      facadeW = r1 > 0.45 ? 11 : 9;
      planD = 9;
      wallHeight = 6;
      stories = 2;
      shape = r2 > 0.55 ? 'l_wing' : 'compact_gable';
      roofStyle = shape === 'l_wing' ? 'cross_gable' : r3 > 0.5 ? 'gable' : 'hipped';
      jettySteps = 0;
      hasDormers = r3 > 0.45;
      hasPortico = isHall && r4 > 0.45;
    } else if (scaleTier === 'town') {
      facadeW = 11;
      planD = 9;
      wallHeight = 6;
      stories = 2;
      shape = pickWeighted(['l_wing', 't_manor', 'stepped_guildhall'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'l_wing' || shape === 't_manor'
            ? 'cross_gable'
            : 'gable';
      jettySteps = r3 > 0.35 ? 1 : 0;
      hasDormers = r4 > 0.3;
      hasOriel = r3 > 0.55;
      hasPortico = isHall || r4 > 0.5;
    } else if (scaleTier === 'city') {
      facadeW = 13;
      planD = 11;
      wallHeight = 8;
      stories = r1 > 0.45 ? 3 : 2;
      shape = isHall
        ? pickWeighted(['courtyard_u', 't_manor', 'tower_house'] as const, r2)
        : pickWeighted(['t_manor', 'l_wing', 'jettied_capital', 'stepped_guildhall'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'courtyard_u' || shape === 't_manor' || shape === 'l_wing'
            ? 'cross_gable'
            : r3 > 0.4
              ? 'mansard'
              : 'gable';
      jettySteps = stories === 3 ? 2 : 1;
      hasTurret = shape === 'tower_house' || (isHall && r3 > 0.45);
      hasDormers = true;
      hasOriel = r4 > 0.35;
      hasPortico = shape !== 'courtyard_u';
    } else {
      // Royal Capital: Monumental 3-story palaces, guildhalls, and grand cantilevered inns!
      facadeW = isHall ? 15 : 13;
      planD = 11;
      wallHeight = 10;
      stories = 3;
      shape = isHall
        ? pickWeighted(['courtyard_u', 't_manor', 'tower_house'] as const, r2)
        : pickWeighted(['jettied_capital', 't_manor', 'courtyard_u', 'tower_house'] as const, r2);
      roofStyle =
        shape === 'courtyard_u' || shape === 't_manor'
          ? 'cross_gable'
          : r3 > 0.35
            ? 'mansard'
            : 'stepped_gable';
      jettySteps = 2; // Wider overhanging 2nd and 3rd floors!
      hasTurret = true;
      hasDormers = true;
      hasOriel = true;
      hasPortico = shape !== 'courtyard_u';
    }
  } else if (role === 'bakery' || role === 'armory' || role === 'carpenter') {
    if (scaleTier === 'village') {
      facadeW = r1 > 0.4 ? 9 : 7;
      planD = 7;
      wallHeight = 4;
      stories = 1;
      shape = facadeW >= 9 && r2 > 0.55 ? 'l_wing' : 'compact_gable';
      roofStyle = shape === 'l_wing' ? 'cross_gable' : 'gable';
      jettySteps = 0;
      hasSideLeanTo = role === 'carpenter' || role === 'armory' || r3 > 0.65;
      hasDormers = r4 > 0.65;
    } else if (scaleTier === 'town') {
      facadeW = 9;
      planD = r1 > 0.5 ? 9 : 7;
      wallHeight = 6;
      stories = 2;
      shape = pickWeighted(['compact_gable', 'l_wing', 'stepped_guildhall'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'l_wing'
            ? 'cross_gable'
            : r3 > 0.55
              ? 'mansard'
              : 'gable';
      jettySteps = r3 > 0.45 ? 1 : 0;
      hasDormers = r4 > 0.4;
      hasSideLeanTo = (role === 'carpenter' || role === 'armory') && shape === 'compact_gable';
    } else if (scaleTier === 'city') {
      facadeW = 11;
      planD = 9;
      wallHeight = r1 > 0.5 ? 8 : 7;
      stories = 2;
      shape = pickWeighted(['stepped_guildhall', 'l_wing', 'jettied_capital', 'tower_house'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'l_wing'
            ? 'cross_gable'
            : r3 > 0.45
              ? 'mansard'
              : 'gable';
      jettySteps = 1;
      hasTurret = shape === 'tower_house';
      hasDormers = r4 > 0.3;
      hasOriel = r3 > 0.45;
      hasPortico = r4 > 0.65;
    } else {
      // Royal Capital Guildhouses: 3-story workshops with wide overhanging upper floors!
      facadeW = r1 > 0.45 ? 13 : 11;
      planD = r2 > 0.5 ? 11 : 9;
      wallHeight = 9;
      stories = 3;
      shape = pickWeighted(['jettied_capital', 'stepped_guildhall', 't_manor', 'tower_house'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 't_manor'
            ? 'cross_gable'
            : 'mansard';
      jettySteps = 2;
      hasTurret = shape === 'tower_house' || r3 > 0.65;
      hasDormers = true;
      hasOriel = r4 > 0.3;
      hasPortico = r3 > 0.45;
    }
  } else if (role === 'townhouse') {
    if (scaleTier === 'village') {
      facadeW = 7;
      planD = 7;
      wallHeight = 6;
      stories = 2;
      shape = r2 > 0.5 ? 'compact_gable' : 'stepped_guildhall';
      roofStyle = shape === 'stepped_guildhall' ? 'stepped_gable' : 'gable';
      jettySteps = 0;
      hasDormers = r3 > 0.5;
    } else if (scaleTier === 'town') {
      facadeW = r1 > 0.45 ? 9 : 7;
      planD = 7;
      wallHeight = 6;
      stories = 2;
      shape = pickWeighted(['compact_gable', 'l_wing', 'stepped_guildhall', 'jettied_capital'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'l_wing'
            ? 'cross_gable'
            : r3 > 0.5
              ? 'mansard'
              : 'gable';
      jettySteps = shape === 'jettied_capital' || r3 > 0.45 ? 1 : 0;
      hasDormers = r4 > 0.4;
      hasOriel = r3 > 0.6;
    } else if (scaleTier === 'city') {
      facadeW = r1 > 0.45 ? 11 : 9;
      planD = 9;
      wallHeight = r2 > 0.5 ? 8 : 7;
      stories = r2 > 0.5 ? 3 : 2;
      shape = pickWeighted(['jettied_capital', 'l_wing', 'tower_house', 'stepped_guildhall', 't_manor'] as const, r3);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'l_wing' || shape === 't_manor'
            ? 'cross_gable'
            : r4 > 0.35
              ? 'mansard'
              : 'gable';
      jettySteps = stories === 3 ? 2 : 1;
      hasTurret = shape === 'tower_house' || r4 > 0.68;
      hasDormers = true;
      hasOriel = r3 > 0.35;
      hasPortico = r4 > 0.6;
    } else {
      // Royal Capital Noble Townhouses: broad 3-story cantilevered silhouettes!
      facadeW = r1 > 0.45 ? 13 : 11;
      planD = r2 > 0.45 ? 11 : 9;
      wallHeight = r3 > 0.5 ? 10 : 9;
      stories = 3;
      shape = pickWeighted(['jettied_capital', 'tower_house', 't_manor', 'courtyard_u', 'stepped_guildhall'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 't_manor' || shape === 'courtyard_u'
            ? 'cross_gable'
            : 'mansard';
      jettySteps = 2; // Distinct wider 2nd and 3rd stories!
      hasTurret = shape === 'tower_house' || r4 > 0.52;
      hasDormers = true;
      hasOriel = r3 > 0.25;
      hasPortico = shape !== 'courtyard_u' && r4 > 0.4;
    }
  } else {
    // 'cottage' (Residential homes scaling naturally from tiny hamlet huts to Capital multi-story townhouses!)
    if (scaleTier === 'village') {
      facadeW = r1 > 0.45 ? 7 : 5;
      planD = r2 > 0.55 ? 7 : 5;
      wallHeight = 4;
      stories = 1;
      shape = facadeW >= 7 && planD >= 7 && r3 > 0.55 ? 'l_wing' : 'compact_gable';
      roofStyle = shape === 'l_wing' ? 'cross_gable' : r4 > 0.72 ? 'hipped' : 'gable';
      jettySteps = 0;
      hasSideLeanTo = shape === 'compact_gable' && r3 > 0.58;
      hasDormers = r4 > 0.75;
    } else if (scaleTier === 'town') {
      facadeW = r1 > 0.4 ? 9 : 7;
      planD = 7;
      stories = r2 > 0.52 ? 2 : 1;
      wallHeight = stories === 2 ? 6 : 4;
      shape =
        stories === 2
          ? pickWeighted(['compact_gable', 'l_wing', 'jettied_capital'] as const, r3)
          : facadeW >= 9 && r3 > 0.45
            ? 'l_wing'
            : 'compact_gable';
      roofStyle = shape === 'l_wing' ? 'cross_gable' : r4 > 0.6 ? 'hipped' : 'gable';
      jettySteps = stories === 2 && (shape === 'jettied_capital' || r4 > 0.45) ? 1 : 0;
      hasDormers = r3 > 0.5;
      hasSideLeanTo = stories === 1 && shape === 'compact_gable' && r4 > 0.5;
    } else if (scaleTier === 'city') {
      facadeW = 9;
      planD = r1 > 0.45 ? 9 : 7;
      wallHeight = 7;
      stories = 2;
      shape = pickWeighted(['jettied_capital', 'l_wing', 'stepped_guildhall', 'tower_house'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'l_wing'
            ? 'cross_gable'
            : r3 > 0.45
              ? 'mansard'
              : 'gable';
      jettySteps = 1;
      hasTurret = shape === 'tower_house';
      hasDormers = r4 > 0.35;
      hasOriel = r3 > 0.48;
    } else {
      // Royal Capital Residences: tall 3-story cantilevered houses with wide upper floors!
      facadeW = 11;
      planD = r1 > 0.5 ? 11 : 9;
      wallHeight = 9;
      stories = 3;
      shape = pickWeighted(['jettied_capital', 'l_wing', 'tower_house', 'stepped_guildhall'] as const, r2);
      roofStyle =
        shape === 'stepped_guildhall'
          ? 'stepped_gable'
          : shape === 'l_wing'
            ? 'cross_gable'
            : 'mansard';
      jettySteps = 2;
      hasTurret = shape === 'tower_house' || r4 > 0.65;
      hasDormers = true;
      hasOriel = r3 > 0.35;
    }
  }

  if (role !== 'market_stall' && role !== 'fish_stall' && role !== 'church') {
    if (archStyle === 'arabic') {
      roofStyle = 'flat_dome';
      hasDormers = false;
      hasSideLeanTo = false;
    } else if (archStyle === 'asian_hindu') {
      roofStyle = 'pagoda_eave';
      hasDormers = false;
    } else if (archStyle === 'sami') {
      roofStyle =
        role === 'village_hall' || role === 'inn' || r3 > 0.48
          ? 'lavvu_cone'
          : 'goahti_dome';
      hasDormers = false;
      hasSideLeanTo = false;
    }
  }

  return {
    width: ns ? facadeW : planD,
    depth: ns ? planD : facadeW,
    wallHeight,
    stories,
    scaleTier,
    shape,
    roofStyle,
    jettySteps,
    hasTurret,
    hasDormers,
    hasOriel,
    hasPortico,
    hasSideLeanTo,
    variantSeed,
  };
}

/**
 * Helper to create a canonical local coordinate adapter over a VoxelVolume where:
 *  - u ∈ [0..uSpan-1]: left-to-right along the facade
 *  - v ∈ [0..vSpan-1]: back (0) to front doorway (vSpan-1)
 *  - vy: vertical half-voxel height (0 = ground floor slab)
 */
interface LocalVolumeAdapter {
  vol: VoxelVolume;
  uSpan: number;
  vSpan: number;
  uMax: number;
  vMax: number;
  uMid: number;
  vMid: number;
  set: (u: number, vy: number, v: number, id: VoxelId, tint?: number) => void;
  get: (u: number, vy: number, v: number) => VoxelId;
  fillBox: (u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, id: VoxelId, tint?: number) => void;
}

function createLocalAdapter(
  vol: VoxelVolume,
  facing: 0 | 1 | 2 | 3,
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number
): LocalVolumeAdapter {
  const wHalf = xMax - xMin + 1;
  const dHalf = zMax - zMin + 1;
  const ns = facing === 0 || facing === 1;
  const uSpan = ns ? wHalf : dHalf;
  const vSpan = ns ? dHalf : wHalf;

  const toVol = (u: number, v: number): [number, number] => {
    if (facing === 0) return [xMin + u, zMin + v];
    if (facing === 1) return [xMax - u, zMax - v];
    if (facing === 2) return [xMin + v, zMax - u];
    return [xMax - v, zMin + u];
  };

  const set = (u: number, vy: number, v: number, id: VoxelId, tint = 0) => {
    const [vx, vz] = toVol(u, v);
    vol.set(vx, vy, vz, id, tint);
  };

  const get = (u: number, vy: number, v: number): VoxelId => {
    const [vx, vz] = toVol(u, v);
    return vol.get(vx, vy, vz);
  };

  const fillBox = (
    u0: number,
    y0: number,
    v0: number,
    u1: number,
    y1: number,
    v1: number,
    id: VoxelId,
    tint = 0
  ) => {
    const minU = Math.min(u0, u1);
    const maxU = Math.max(u0, u1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    const minV = Math.min(v0, v1);
    const maxV = Math.max(v0, v1);
    for (let y = minY; y <= maxY; y++) {
      for (let u = minU; u <= maxU; u++) {
        for (let v = minV; v <= maxV; v++) {
          set(u, y, v, id, tint);
        }
      }
    }
  };

  return {
    vol,
    uSpan,
    vSpan,
    uMax: uSpan - 1,
    vMax: vSpan - 1,
    uMid: Math.floor((uSpan - 1) / 2),
    vMid: Math.floor((vSpan - 1) / 2),
    set,
    get,
    fillBox,
  };
}

function isInRects(rects: readonly Rect2D[], u: number, v: number): boolean {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1) return true;
  }
  return false;
}

function getRectsBounds(rects: readonly Rect2D[]): Rect2D {
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.u0 < u0) u0 = r.u0;
    if (r.u1 > u1) u1 = r.u1;
    if (r.v0 < v0) v0 = r.v0;
    if (r.v1 > v1) v1 = r.v1;
  }
  return { u0, u1, v0, v1 };
}

/**
 * Expands a multi-rect footprint outward on all exterior faces by `amount` half-voxels
 * while preserving the interior court notch on U-shaped buildings so courtyards stay open!
 */
function expandPlanRects(
  baseRects: readonly Rect2D[],
  expandSide: number,
  expandFrontBack: number,
  shape: BuildingShapeKind
): Rect2D[] {
  if (expandSide === 0 && expandFrontBack === 0) {
    return baseRects.map((r) => ({ ...r }));
  }
  const b = getRectsBounds(baseRects);
  return baseRects.map((r, idx) => {
    const outLeft = r.u0 === b.u0 ? expandSide : shape === 'courtyard_u' ? 0 : Math.min(1, expandSide);
    const outRight = r.u1 === b.u1 ? expandSide : shape === 'courtyard_u' ? 0 : Math.min(1, expandSide);
    const outBack = r.v0 === b.v0 ? expandFrontBack : 0;
    const outFront = r.v1 === b.v1 ? expandFrontBack : shape === 'courtyard_u' && idx === 0 ? 0 : 0;
    return {
      u0: r.u0 - outLeft,
      u1: r.u1 + outRight,
      v0: r.v0 - outBack,
      v1: r.v1 + outFront,
    };
  });
}

/**
 * Builds the canonical ground-floor rectangle decomposition for a building's procedural shape.
 * Every shape guarantees full interior clearance for back-wall furniture and an unobstructed
 * doorway centerline at u = uMid!
 */
function computeGroundPlan(
  shape: BuildingShapeKind,
  uMax: number,
  vMax: number,
  uMid: number,
  vMid: number,
  variantSeed: number
): { rects: Rect2D[]; doorV: number; flipWing: boolean } {
  const flipWing = (variantSeed & 1) === 1;

  if (shape === 'l_wing' && uMax >= 13 && vMax >= 13) {
    // Full-width main hall in rear/mid + projecting front entrance wing covering uMid!
    const rearFrontV = Math.min(vMax - 4, vMid + 2);
    const wingMin = Math.max(0, uMid - 4);
    const wingMax = Math.min(uMax, uMid + 4);
    const wingRect: Rect2D = flipWing
      ? { u0: wingMin, u1: uMax, v0: 0, v1: vMax }
      : { u0: 0, u1: wingMax, v0: 0, v1: vMax };
    return {
      rects: [{ u0: 0, u1: uMax, v0: 0, v1: rearFrontV }, wingRect],
      doorV: vMax,
      flipWing,
    };
  }

  if (shape === 't_manor' && uMax >= 17 && vMax >= 13) {
    // Broad main hall + central projecting front entrance pavilion!
    const rearFrontV = Math.min(vMax - 4, vMid + 1);
    const pavHalf = Math.max(4, Math.min(6, Math.floor((uMax + 1) * 0.25)));
    return {
      rects: [
        { u0: 0, u1: uMax, v0: 0, v1: rearFrontV },
        { u0: uMid - pavHalf, u1: uMid + pavHalf, v0: 0, v1: vMax },
      ],
      doorV: vMax,
      flipWing,
    };
  }

  if (shape === 'courtyard_u' && uMax >= 21 && vMax >= 17) {
    // Broad rear grand hall + twin projecting left & right wings framing an open front courtyard!
    const rearFrontV = Math.min(vMax - 6, vMid + 1);
    const wingSpan = Math.max(5, Math.min(7, Math.floor((uMax + 1) * 0.26)));
    return {
      rects: [
        { u0: 0, u1: uMax, v0: 0, v1: rearFrontV },
        { u0: 0, u1: wingSpan, v0: 0, v1: vMax },
        { u0: uMax - wingSpan, u1: uMax, v0: 0, v1: vMax },
      ],
      doorV: rearFrontV,
      flipWing,
    };
  }

  // Default rectangular base (compact_gable, tower_house, stepped_guildhall, jettied_capital)
  return {
    rects: [{ u0: 0, u1: uMax, v0: 0, v1: vMax }],
    doorV: vMax,
    flipWing,
  };
}

/**
 * Stamps a single story's hollow perimeter walls, corner timber framing, half-timber cross-bracing,
 * recessed mullioned windows with sills & kingdom shutters, and solid floor slab.
 */
function stampStoryShell(
  loc: LocalVolumeAdapter,
  rects: readonly Rect2D[],
  yStart: number,
  yEnd: number,
  storyIdx: number,
  b: BuildingBlueprint,
  kTint: number,
  lowerRects: readonly Rect2D[] | null
): void {
  const bounds = getRectsBounds(rects);
  const archStyle: ArchitecturalStyle = b.archStyle ?? 'medieval';
  const floorMat =
    archStyle === 'arabic'
      ? VoxelId.SANDSTONE_BRICK
      : archStyle === 'asian_hindu'
        ? VoxelId.RED_SANDSTONE
        : storyIdx === 0 && (b.role === 'armory' || b.role === 'barn')
          ? VoxelId.COBBLE
          : VoxelId.PLANK;
  const isCapitalStyle = b.scaleTier === 'capital' || b.scaleTier === 'city';
  const useTimberBracing =
    archStyle === 'medieval' && (storyIdx >= 1 || b.shape === 'jettied_capital' || isCapitalStyle);

  // 1. Floor deck & overhang underside beams/corbels
  for (let u = bounds.u0; u <= bounds.u1; u++) {
    for (let v = bounds.v0; v <= bounds.v1; v++) {
      if (!isInRects(rects, u, v)) continue;
      const outL = !isInRects(rects, u - 1, v);
      const outR = !isInRects(rects, u + 1, v);
      const outB = !isInRects(rects, u, v - 1);
      const outF = !isInRects(rects, u, v + 1);
      const isEdge = outL || outR || outB || outF;

      if (storyIdx === 0) {
        loc.set(u, 0, v, isEdge ? b.masonryVoxel : floorMat);
      } else {
        // Upper floor overhangs: close underside solidly with planks/stone & fascia rim!
        const isOverhang = lowerRects !== null && !isInRects(lowerRects, u, v);
        if (isOverhang || isEdge) {
          const fasciaMat =
            archStyle === 'arabic'
              ? VoxelId.WOOD_ACACIA
              : archStyle === 'asian_hindu'
                ? VoxelId.RED_SANDSTONE
                : archStyle === 'sami'
                  ? VoxelId.SAMI_BLUE
                  : b.trimVoxel;
          loc.set(u, yStart, v, isEdge ? fasciaMat : floorMat);
        }

        // Sculpted cantilevered corbel brackets underneath protruding wider upper floors!
        if (isOverhang && lowerRects !== null) {
          const isCorner = (outL || outR) && (outB || outF);
          const onBracketLine =
            (u - bounds.u0) % 3 === 0 || (v - bounds.v0) % 3 === 0 || isCorner;
          if (onBracketLine) {
            const adjLower =
              isInRects(lowerRects, u - 1, v) ||
              isInRects(lowerRects, u + 1, v) ||
              isInRects(lowerRects, u, v - 1) ||
              isInRects(lowerRects, u, v + 1);
            const corbelMat =
              archStyle === 'asian_hindu' ? VoxelId.RED_SANDSTONE : b.trimVoxel;
            if (isEdge || adjLower) {
              loc.set(u, yStart - 1, v, corbelMat);
            }
            // Stepped lower diagonal corbel hugging the lower wall for deep Capital overhangs!
            if (adjLower) {
              loc.set(u, yStart - 2, v, corbelMat);
            }
          }
        }
      }
    }
  }

  // 2. Perimeter walls for vy ∈ [wallStart..yEnd]
  const wallStart = storyIdx === 0 ? 1 : yStart + 1;
  const winY0 = storyIdx === 0 ? 3 : wallStart + 1;
  const winY1 = Math.min(yEnd - 1, winY0 + 2);

  for (let u = bounds.u0; u <= bounds.u1; u++) {
    for (let v = bounds.v0; v <= bounds.v1; v++) {
      if (!isInRects(rects, u, v)) continue;
      const outL = !isInRects(rects, u - 1, v);
      const outR = !isInRects(rects, u + 1, v);
      const outB = !isInRects(rects, u, v - 1);
      const outF = !isInRects(rects, u, v + 1);
      const outCount = (outL ? 1 : 0) + (outR ? 1 : 0) + (outB ? 1 : 0) + (outF ? 1 : 0);
      const isConcaveCorner =
        outCount === 0 &&
        (!isInRects(rects, u - 1, v - 1) ||
          !isInRects(rects, u + 1, v - 1) ||
          !isInRects(rects, u - 1, v + 1) ||
          !isInRects(rects, u + 1, v + 1));

      if (outCount === 0 && !isConcaveCorner) continue;

      const isCorner = outCount >= 2 || isConcaveCorner;
      // Vertical half-timber studs every 4 half-voxels on medieval upper stories & Capital facades
      const isStud =
        useTimberBracing &&
        !isCorner &&
        (((outF || outB) && (u - bounds.u0) % 4 === 0) ||
          ((outL || outR) && (v - bounds.v0) % 4 === 0));

      // Cultural pilaster spacing for Asian/Hindu & Arabic arches
      const isPilaster =
        !isCorner &&
        archStyle === 'asian_hindu' &&
        (((outF || outB) && (u - bounds.u0) % 4 === 0) ||
          ((outL || outR) && (v - bounds.v0) % 4 === 0));

      for (let vy = wallStart; vy <= yEnd; vy++) {
        let mat = b.wallVoxel;
        if (archStyle === 'arabic') {
          if (vy === yEnd) {
            // Glazed turquoise ceramic frieze crowning each story!
            mat = (u + v) % 2 === 0 ? VoxelId.TEAL_GLAZE_TILE : VoxelId.SANDSTONE_BRICK;
          } else if (isCorner || (storyIdx === 0 && vy <= 2)) {
            mat = VoxelId.SANDSTONE_BRICK;
          } else if (storyIdx >= 1 && vy === wallStart) {
            mat = VoxelId.WOOD_ACACIA; // Carved cedar mashrabiya sill band
          } else {
            mat = storyIdx === 0 && vy === 3 ? VoxelId.SANDSTONE_BRICK : b.wallVoxel;
          }
        } else if (archStyle === 'asian_hindu') {
          if (storyIdx === 0 && vy <= 2) {
            mat = VoxelId.RED_SANDSTONE; // Carved temple plinth skirt
          } else if (isCorner || isPilaster) {
            mat = VoxelId.RED_SANDSTONE;
          } else if (vy === yEnd) {
            mat = (u + v) % 3 === 0 ? VoxelId.BANNER_GOLD : VoxelId.RED_SANDSTONE;
          } else if (storyIdx >= 1 && vy === wallStart) {
            mat = VoxelId.WOOD_JUNGLE;
          } else {
            mat = b.wallVoxel;
          }
        } else if (archStyle === 'sami') {
          if (storyIdx === 0 && vy === 1) {
            mat = b.masonryVoxel;
          } else if (isCorner) {
            mat = VoxelId.WOOD_PINE;
          } else if (vy === yEnd) {
            // Vibrant Sámi Gákti woven cobalt, crimson & gold frieze band!
            const p = Math.abs(u + v) % 4;
            mat = p === 0 ? VoxelId.BANNER_GOLD : p === 2 ? VoxelId.BANNER_CRIMSON : VoxelId.SAMI_BLUE;
          } else if (vy === yEnd - 1 && storyIdx === 0) {
            mat = VoxelId.SAMI_BLUE;
          } else {
            // Horizontal Nordic log course texture
            mat = vy % 2 === 0 ? b.wallVoxel : VoxelId.WOOD_PINE;
          }
        } else {
          // Medieval European half-timber & stone masonry
          if (isCorner) {
            mat = storyIdx === 0 && vy <= 2 ? b.masonryVoxel : b.trimVoxel;
          } else if (storyIdx === 0 && vy <= 2) {
            mat = b.masonryVoxel;
          } else if (vy === yEnd) {
            mat = b.trimVoxel;
          } else if (isStud) {
            mat = b.trimVoxel;
          } else if (
            useTimberBracing &&
            storyIdx >= 1 &&
            vy === wallStart &&
            b.scaleTier === 'capital'
          ) {
            mat = b.trimVoxel;
          }
        }
        loc.set(u, vy, v, mat);
      }

      // 3. Recessed Glowing Windows with cultural sills & trim on flat straight wall spans!
      if (outCount === 1 && winY1 >= winY0) {
        const horizFace = outF || outB;
        const coord = horizFace ? u : v;
        const nOut = horizFace ? (outF ? 1 : -1) : outR ? 1 : -1;

        const hasPrev = horizFace
          ? isInRects(rects, u - 1, v) && !isInRects(rects, u - 1, v + nOut)
          : isInRects(rects, u, v - 1) && !isInRects(rects, u + nOut, v - 1);
        const hasNext = horizFace
          ? isInRects(rects, u + 1, v) && !isInRects(rects, u + 1, v + nOut)
          : isInRects(rects, u, v + 1) && !isInRects(rects, u + nOut, v + 1);
        const hasPrev2 = horizFace
          ? isInRects(rects, u - 2, v) && !isInRects(rects, u - 2, v + nOut)
          : isInRects(rects, u, v - 2) && !isInRects(rects, u + nOut, v - 2);
        const hasNext2 = horizFace
          ? isInRects(rects, u + 2, v) && !isInRects(rects, u + 2, v + nOut)
          : isInRects(rects, u, v + 2) && !isInRects(rects, u + nOut, v + 2);

        const baseCoord = horizFace ? bounds.u0 : bounds.v0;
        const phase = ((coord - baseCoord) % 6 + 6) % 6;
        const isWinCell = (phase === 2 || phase === 3) && hasPrev && hasNext && (hasPrev2 || hasNext2);

        if (isWinCell) {
          for (let wy = winY0; wy <= winY1; wy++) {
            loc.set(u, wy, v, VoxelId.WINDOW_LIT);
          }

          const sillMat =
            archStyle === 'arabic'
              ? VoxelId.TEAL_GLAZE_TILE
              : archStyle === 'asian_hindu'
                ? VoxelId.RED_SANDSTONE
                : archStyle === 'sami'
                  ? VoxelId.WOOD_BIRCH
                  : b.trimVoxel;
          const shutterMat =
            archStyle === 'arabic'
              ? VoxelId.WOOD_ACACIA
              : archStyle === 'asian_hindu'
                ? VoxelId.RED_SANDSTONE
                : archStyle === 'sami'
                  ? VoxelId.SAMI_BLUE
                  : VoxelId.BANNER_PRIMARY;
          const shutterTint = archStyle === 'medieval' ? kTint : 0;

          if (horizFace) {
            loc.set(u, winY0 - 1, v + nOut, sillMat);
            if (archStyle === 'arabic' && storyIdx >= 1) {
              // Protruding carved cedar mashrabiya screen!
              loc.set(u, winY0, v + nOut, VoxelId.WOOD_ACACIA);
              loc.set(u, winY1 + 1, v + nOut, VoxelId.TEAL_GLAZE_TILE);
            } else if (archStyle === 'asian_hindu') {
              // Upturned red-sandstone jharokha window hood
              loc.set(u, winY1 + 1, v + nOut, VoxelId.ROOF_TERRACOTTA);
            }
            if (phase === 2 && hasPrev2) {
              for (let wy = winY0; wy <= winY1; wy++) {
                loc.set(u - 1, wy, v + nOut, shutterMat, shutterTint);
              }
            }
            if (phase === 3 && hasNext2) {
              for (let wy = winY0; wy <= winY1; wy++) {
                loc.set(u + 1, wy, v + nOut, shutterMat, shutterTint);
              }
            }
          } else {
            loc.set(u + nOut, winY0 - 1, v, sillMat);
            if (archStyle === 'arabic' && storyIdx >= 1) {
              loc.set(u + nOut, winY0, v, VoxelId.WOOD_ACACIA);
              loc.set(u + nOut, winY1 + 1, v, VoxelId.TEAL_GLAZE_TILE);
            } else if (archStyle === 'asian_hindu') {
              loc.set(u + nOut, winY1 + 1, v, VoxelId.ROOF_TERRACOTTA);
            }
            if (phase === 2 && hasPrev2) {
              for (let wy = winY0; wy <= winY1; wy++) {
                loc.set(u + nOut, wy, v - 1, shutterMat, shutterTint);
              }
            }
            if (phase === 3 && hasNext2) {
              for (let wy = winY0; wy <= winY1; wy++) {
                loc.set(u + nOut, wy, v + 1, shutterMat, shutterTint);
              }
            }
          }
        }
      }
    }
  }
}

/**
 * Stamps a pitched Gable roof (with optional Flemish stepped stone gable ends) over a rectangle.
 * `ridgeAlongU = true` puts gable walls at u0/u1; `false` puts gable walls at v0/v1.
 */
function stampGableRoofRect(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  roofBaseY: number,
  ridgeAlongU: boolean,
  steppedGable: boolean,
  b: BuildingBlueprint,
  eaveOverhang = 1
): number {
  const halfSpan = ridgeAlongU ? (r.v1 - r.v0) / 2 : (r.u1 - r.u0) / 2;
  const centerCross = ridgeAlongU ? (r.v0 + r.v1) / 2 : (r.u0 + r.u1) / 2;
  const peakRise = Math.ceil(halfSpan) + 1;

  for (let layer = 0; layer <= peakRise; layer++) {
    const vy = roofBaseY + layer;
    const span = halfSpan + eaveOverhang - layer;
    if (span < -0.25) break;

    if (ridgeAlongU) {
      const vLow = Math.round(centerCross - span);
      const vHigh = Math.round(centerCross + span);
      for (let u = r.u0 - eaveOverhang; u <= r.u1 + eaveOverhang; u++) {
        const isGableEnd = u === r.u0 || u === r.u1;
        const isEaveEnd = u === r.u0 - eaveOverhang || u === r.u1 + eaveOverhang;
        for (let v = vLow; v <= vHigh; v++) {
          const isSlope = v === vLow || v === vHigh || layer === peakRise;
          if (isSlope) {
            if (steppedGable && isGableEnd) {
              loc.set(u, vy, v, b.masonryVoxel);
              loc.set(u, vy + 1, v, b.masonryVoxel);
              if (layer % 2 === 0) loc.set(u, vy + 2, v, b.masonryVoxel);
            } else {
              const mat = isEaveEnd || layer === peakRise ? b.trimVoxel : b.roofVoxel;
              loc.set(u, vy, v, mat);
            }
          } else if (isGableEnd && v > r.v0 && v < r.v1) {
            const isAtticWin =
              layer >= 2 &&
              layer <= 3 &&
              Math.abs(v - centerCross) <= 0.6 &&
              !steppedGable;
            const mat = isAtticWin
              ? VoxelId.WINDOW_LIT
              : steppedGable
                ? b.masonryVoxel
                : Math.abs(v - centerCross) <= 0.6
                  ? b.trimVoxel
                  : b.wallVoxel;
            loc.set(u, vy, v, mat);
          }
        }
      }
    } else {
      const uLow = Math.round(centerCross - span);
      const uHigh = Math.round(centerCross + span);
      for (let v = r.v0 - eaveOverhang; v <= r.v1 + eaveOverhang; v++) {
        const isGableEnd = v === r.v0 || v === r.v1;
        const isEaveEnd = v === r.v0 - eaveOverhang || v === r.v1 + eaveOverhang;
        for (let u = uLow; u <= uHigh; u++) {
          const isSlope = u === uLow || u === uHigh || layer === peakRise;
          if (isSlope) {
            if (steppedGable && isGableEnd) {
              loc.set(u, vy, v, b.masonryVoxel);
              loc.set(u, vy + 1, v, b.masonryVoxel);
              if (layer % 2 === 0) loc.set(u, vy + 2, v, b.masonryVoxel);
            } else {
              const mat = isEaveEnd || layer === peakRise ? b.trimVoxel : b.roofVoxel;
              loc.set(u, vy, v, mat);
            }
          } else if (isGableEnd && u > r.u0 && u < r.u1) {
            const isAtticWin =
              layer >= 2 &&
              layer <= 3 &&
              Math.abs(u - centerCross) <= 0.6 &&
              !steppedGable;
            const mat = isAtticWin
              ? VoxelId.WINDOW_LIT
              : steppedGable
                ? b.masonryVoxel
                : Math.abs(u - centerCross) <= 0.6
                  ? b.trimVoxel
                  : b.wallVoxel;
            loc.set(u, vy, v, mat);
          }
        }
      }
    }
  }

  // Finial stone/timber spire atop stepped gable apexes!
  if (steppedGable) {
    const apexY = roofBaseY + peakRise + 1;
    if (ridgeAlongU) {
      const vc = Math.round(centerCross);
      loc.set(r.u0, apexY, vc, b.masonryVoxel);
      loc.set(r.u0, apexY + 1, vc, VoxelId.BANNER_GOLD);
      loc.set(r.u1, apexY, vc, b.masonryVoxel);
      loc.set(r.u1, apexY + 1, vc, VoxelId.BANNER_GOLD);
    } else {
      const uc = Math.round(centerCross);
      loc.set(uc, apexY, r.v0, b.masonryVoxel);
      loc.set(uc, apexY + 1, r.v0, VoxelId.BANNER_GOLD);
      loc.set(uc, apexY, r.v1, b.masonryVoxel);
      loc.set(uc, apexY + 1, r.v1, VoxelId.BANNER_GOLD);
    }
  }

  return roofBaseY + peakRise;
}

/**
 * Stamps an elegant 4-sided Hipped roof over a rectangle.
 */
function stampHippedRoofRect(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  roofBaseY: number,
  b: BuildingBlueprint
): number {
  const minHalf = Math.min(r.u1 - r.u0, r.v1 - r.v0) / 2;
  const peakRise = Math.ceil(minHalf) + 1;

  for (let layer = 0; layer <= peakRise; layer++) {
    const vy = roofBaseY + layer;
    const u0 = r.u0 - 1 + layer;
    const u1 = r.u1 + 1 - layer;
    const v0 = r.v0 - 1 + layer;
    const v1 = r.v1 + 1 - layer;
    if (u0 > u1 || v0 > v1) break;

    for (let u = u0; u <= u1; u++) {
      for (let v = v0; v <= v1; v++) {
        const isEdge = u === u0 || u === u1 || v === v0 || v === v1 || layer === peakRise;
        if (!isEdge) continue;
        const isCorner = (u === u0 || u === u1) && (v === v0 || v === v1);
        loc.set(u, vy, v, isCorner || layer === peakRise ? b.trimVoxel : b.roofVoxel);
      }
    }
  }

  return roofBaseY + peakRise;
}

/**
 * Stamps a regal French Mansard Roof (steep lower slope + gentle upper deck + decorative iron/gold cresting!),
 * iconic for Cities & Royal Capitals.
 */
function stampMansardRoofRect(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  roofBaseY: number,
  b: BuildingBlueprint
): number {
  const lowerH = 6; // 3.0m steep mansard wall (steps inward 1 half-voxel every 2 vertical layers!)
  // Bottom protruding eaves cornice
  for (let u = r.u0 - 1; u <= r.u1 + 1; u++) {
    for (let v = r.v0 - 1; v <= r.v1 + 1; v++) {
      if (u === r.u0 - 1 || u === r.u1 + 1 || v === r.v0 - 1 || v === r.v1 + 1) {
        loc.set(u, roofBaseY, v, b.trimVoxel);
      }
    }
  }

  for (let h = 0; h < lowerH; h++) {
    const inset = Math.floor(h / 2);
    const u0 = r.u0 + inset;
    const u1 = r.u1 - inset;
    const v0 = r.v0 + inset;
    const v1 = r.v1 - inset;
    if (u0 >= u1 || v0 >= v1) break;
    const vy = roofBaseY + 1 + h;

    for (let u = u0; u <= u1; u++) {
      for (let v = v0; v <= v1; v++) {
        const onPerim = u === u0 || u === u1 || v === v0 || v === v1;
        if (!onPerim) continue;
        const isCorner = (u === u0 || u === u1) && (v === v0 || v === v1);
        loc.set(u, vy, v, isCorner ? b.trimVoxel : b.roofVoxel);
      }
    }
  }

  // Gentle upper cap & ornate gilded cresting ridge
  const capInset = Math.floor((lowerH - 1) / 2);
  let curY = roofBaseY + 1 + lowerH;
  for (let step = 0; step < 3; step++) {
    const u0 = r.u0 + capInset + step;
    const u1 = r.u1 - capInset - step;
    const v0 = r.v0 + capInset + step;
    const v1 = r.v1 - capInset - step;
    if (u0 > u1 || v0 > v1) break;

    for (let u = u0; u <= u1; u++) {
      for (let v = v0; v <= v1; v++) {
        const onPerim = u === u0 || u === u1 || v === v0 || v === v1;
        if (step === 2) {
          loc.set(u, curY, v, onPerim ? b.trimVoxel : b.roofVoxel);
        } else if (onPerim) {
          loc.set(u, curY, v, step === 0 ? b.trimVoxel : b.roofVoxel);
        }
      }
    }
    if (step === 2) {
      // Corner & central golden roof finials
      loc.set(u0, curY + 1, v0, VoxelId.BANNER_GOLD);
      loc.set(u1, curY + 1, v0, VoxelId.BANNER_GOLD);
      loc.set(u0, curY + 1, v1, VoxelId.BANNER_GOLD);
      loc.set(u1, curY + 1, v1, VoxelId.BANNER_GOLD);
    }
    curY++;
  }

  return curY;
}

/**
 * Stamps a sculpted ribbed hemisphere/onion dome centered at (cu, baseY, cv) with radius `rad`!
 */
function stampRibbedDome(
  loc: LocalVolumeAdapter,
  cu: number,
  baseY: number,
  cv: number,
  rad: number,
  domeMat: VoxelId,
  ribMat: VoxelId,
  crescentFinial = true
): number {
  const height = Math.max(3, Math.round(rad * 1.15));
  for (let dy = 0; dy <= height; dy++) {
    const t = dy / height;
    const rLayer = rad * Math.cos(t * Math.PI * 0.48);
    const ri = Math.ceil(rLayer);
    for (let du = -ri; du <= ri; du++) {
      for (let dv = -ri; dv <= ri; dv++) {
        const d = Math.hypot(du, dv);
        if (d > rLayer + 0.35) continue;
        if (dy < height && d < rLayer - 1.05) continue; // hollow dome shell
        const isRib = du === 0 || dv === 0 || Math.abs(du) === Math.abs(dv);
        loc.set(cu + du, baseY + dy, cv + dv, isRib ? ribMat : domeMat);
      }
    }
  }
  const apexY = baseY + height + 1;
  loc.set(cu, apexY, cv, VoxelId.BANNER_GOLD);
  loc.set(cu, apexY + 1, cv, VoxelId.BANNER_GOLD);
  if (crescentFinial) {
    loc.set(cu - 1, apexY + 2, cv, VoxelId.BANNER_GOLD);
    loc.set(cu + 1, apexY + 2, cv, VoxelId.BANNER_GOLD);
    loc.set(cu, apexY + 2, cv, VoxelId.BANNER_GOLD);
    return apexY + 2;
  }
  return apexY + 1;
}

/**
 * Arabic / Moorish Desert Roof: flat terraced sandstone roof with stepped merlon crenellations,
 * turquoise frieze, and an optional ribbed turquoise/white cupola dome!
 */
function stampArabicRoofRect(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  roofBaseY: number,
  b: BuildingBlueprint,
  addDome: boolean
): number {
  // Flat sandstone roof slab + protruding cornice
  for (let u = r.u0; u <= r.u1; u++) {
    for (let v = r.v0; v <= r.v1; v++) {
      const isEdge = u === r.u0 || u === r.u1 || v === r.v0 || v === r.v1;
      loc.set(u, roofBaseY, v, isEdge ? VoxelId.SANDSTONE_BRICK : VoxelId.PLASTER);
      if (isEdge) {
        loc.set(u, roofBaseY + 1, v, VoxelId.SANDSTONE_BRICK);
        // Classic stepped Arabian parapet merlons!
        const isCorner = (u === r.u0 || u === r.u1) && (v === r.v0 || v === r.v1);
        if (isCorner || (u + v) % 2 === 0) {
          loc.set(u, roofBaseY + 2, v, isCorner ? VoxelId.TEAL_GLAZE_TILE : VoxelId.SANDSTONE_BRICK);
        }
      }
    }
  }

  let peakY = roofBaseY + 2;
  if (addDome && r.u1 - r.u0 >= 8 && r.v1 - r.v0 >= 8) {
    const cu = Math.floor((r.u0 + r.u1) / 2);
    const cv = Math.floor((r.v0 + r.v1) / 2);
    const rad = Math.min(4, Math.max(2, Math.floor(Math.min(r.u1 - r.u0, r.v1 - r.v0) * 0.28)));
    // Short octagonal drum with tiny clerestory lights
    for (let du = -rad; du <= rad; du++) {
      for (let dv = -rad; dv <= rad; dv++) {
        const d = Math.hypot(du, dv);
        if (d > rad + 0.3 || d < rad - 1.0) continue;
        loc.set(cu + du, roofBaseY + 1, cv + dv, VoxelId.PLASTER);
        loc.set(cu + du, roofBaseY + 2, cv + dv, du === 0 || dv === 0 ? VoxelId.WINDOW_LIT : VoxelId.TEAL_GLAZE_TILE);
      }
    }
    const useTeal = b.role === 'village_hall' || b.role === 'inn' || b.scaleTier === 'capital';
    peakY = stampRibbedDome(
      loc,
      cu,
      roofBaseY + 3,
      cv,
      rad,
      useTeal ? VoxelId.TEAL_GLAZE_TILE : VoxelId.PLASTER,
      useTeal ? VoxelId.SANDSTONE_BRICK : VoxelId.TEAL_GLAZE_TILE,
      true
    );
  }
  return peakY;
}

/**
 * Central & South Asian / Hindu Sweeping Upturned Pagoda-Eave Roof!
 * Broad overhanging eaves whose 4 corners flare gracefully upward with terracotta/emerald tiles & gold finials.
 */
function stampAsianPagodaRoofRect(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  roofBaseY: number,
  b: BuildingBlueprint,
  doubleTier: boolean
): number {
  const stampTier = (tr: Rect2D, baseY: number, overhang: number, layers: number): number => {
    let topY = baseY;
    for (let l = 0; l < layers; l++) {
      const u0 = tr.u0 - overhang + l;
      const u1 = tr.u1 + overhang - l;
      const v0 = tr.v0 - overhang + l;
      const v1 = tr.v1 + overhang - l;
      if (u0 > u1 || v0 > v1) break;
      const vy = baseY + l;
      topY = vy;
      for (let u = u0; u <= u1; u++) {
        for (let v = v0; v <= v1; v++) {
          const isEdge = u === u0 || u === u1 || v === v0 || v === v1 || l === layers - 1;
          if (!isEdge) continue;
          const isCorner = (u === u0 || u === u1) && (v === v0 || v === v1);
          const isNearCorner =
            (Math.abs(u - u0) <= 1 || Math.abs(u - u1) <= 1) &&
            (Math.abs(v - v0) <= 1 || Math.abs(v - v1) <= 1);
          // Graceful sweeping upturned corner flare on bottom eave layers!
          const lift = l === 0 && isCorner ? 2 : l === 0 && isNearCorner ? 1 : l === 1 && isCorner ? 1 : 0;
          const mat =
            isCorner
              ? VoxelId.BANNER_GOLD
              : l === 0
                ? VoxelId.RED_SANDSTONE
                : b.roofVoxel;
          loc.set(u, vy + lift, v, mat);
        }
      }
    }
    return topY;
  };

  const minHalf = Math.min(r.u1 - r.u0, r.v1 - r.v0) / 2;
  if (doubleTier && minHalf >= 5) {
    // Broad lower sweeping eave skirt + recessed upper timber lantern clerestory + sweeping top pagoda crown!
    stampTier(r, roofBaseY, 2, 3);
    const inR: Rect2D = { u0: r.u0 + 2, u1: r.u1 - 2, v0: r.v0 + 2, v1: r.v1 - 2 };
    for (let vy = roofBaseY + 2; vy <= roofBaseY + 4; vy++) {
      for (let u = inR.u0; u <= inR.u1; u++) {
        for (let v = inR.v0; v <= inR.v1; v++) {
          const isEdge = u === inR.u0 || u === inR.u1 || v === inR.v0 || v === inR.v1;
          if (!isEdge) continue;
          const isWin = vy === roofBaseY + 3 && (u + v) % 2 === 0;
          loc.set(u, vy, v, isWin ? VoxelId.WINDOW_LIT : VoxelId.RED_SANDSTONE);
        }
      }
    }
    const upperLayers = Math.max(4, Math.min(7, Math.ceil((Math.min(inR.u1 - inR.u0, inR.v1 - inR.v0) / 2) + 1)));
    const topY = stampTier(inR, roofBaseY + 5, 2, upperLayers);
    // Gilded Kalasha roof ridge finials!
    const cu = Math.floor((r.u0 + r.u1) / 2);
    const cv = Math.floor((r.v0 + r.v1) / 2);
    loc.set(cu, topY + 1, cv, VoxelId.BANNER_GOLD);
    loc.set(cu, topY + 2, cv, VoxelId.BANNER_GOLD);
    return topY + 2;
  }

  const layers = Math.max(4, Math.min(8, Math.ceil(minHalf) + 1));
  const topY = stampTier(r, roofBaseY, 2, layers);
  const cu = Math.floor((r.u0 + r.u1) / 2);
  const cv = Math.floor((r.v0 + r.v1) / 2);
  loc.set(cu, topY + 1, cv, VoxelId.BANNER_GOLD);
  return topY + 1;
}

/**
 * Sámi Arctic Architecture Roofs:
 *  - Conical Lavvu timber-and-turf pyramid with crossed birch smoke-hole poles poking out the top!
 *  - Curved insulated Goahti turf-and-snow roof with snow drifts & crossed birch gable finials!
 */
function stampSamiRoofRect(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  roofBaseY: number,
  b: BuildingBlueprint,
  useLavvuCone: boolean
): number {
  const cu = Math.floor((r.u0 + r.u1) / 2);
  const cv = Math.floor((r.v0 + r.v1) / 2);

  if (useLavvuCone) {
    // Tall conical/octagonal Sámi Lavvu roof with dark birch ribs, turf/canvas slopes, snow dusting & crossed apex poles!
    const radMax = Math.max(3, Math.ceil(Math.min(r.u1 - r.u0, r.v1 - r.v0) / 2) + 1);
    const coneH = radMax * 2 + 2;
    for (let h = 0; h < coneH; h++) {
      const t = h / coneH;
      const rad = Math.max(1, Math.round(radMax * (1 - t * 0.88)));
      const vy = roofBaseY + h;
      for (let du = -rad; du <= rad; du++) {
        for (let dv = -rad; dv <= rad; dv++) {
          const d = Math.hypot(du, dv);
          if (d > rad + 0.35 || d < rad - 1.05) continue;
          const isRib = du === 0 || dv === 0 || Math.abs(du) === Math.abs(dv);
          const mat =
            isRib
              ? VoxelId.WOOD_BIRCH
              : h === 0
                ? VoxelId.SAMI_BLUE
                : t > 0.55
                  ? VoxelId.SNOW
                  : VoxelId.TURF_ROOF;
          loc.set(cu + du, vy, cv + dv, mat);
        }
      }
    }
    // Signature crossed birch Lavvu tent poles poking skyward out the smoke crown!
    const apexY = roofBaseY + coneH;
    for (let p = 0; p < 4; p++) {
      loc.set(cu - 1 + Math.floor(p / 2), apexY + p, cv - 1 + Math.floor(p / 2), VoxelId.WOOD_BIRCH);
      loc.set(cu + 1 - Math.floor(p / 2), apexY + p, cv + 1 - Math.floor(p / 2), VoxelId.WOOD_BIRCH);
      loc.set(cu - 1 + Math.floor(p / 2), apexY + p, cv + 1 - Math.floor(p / 2), VoxelId.WOOD_BIRCH);
      loc.set(cu + 1 - Math.floor(p / 2), apexY + p, cv - 1 + Math.floor(p / 2), VoxelId.WOOD_BIRCH);
    }
    return apexY + 3;
  }

  // Curved insulated Goahti turf-and-snow gable roof!
  const ridgeAlongU = r.u1 - r.u0 >= r.v1 - r.v0;
  const halfSpan = ridgeAlongU ? (r.v1 - r.v0) / 2 : (r.u1 - r.u0) / 2;
  const centerCross = ridgeAlongU ? (r.v0 + r.v1) / 2 : (r.u0 + r.u1) / 2;
  const peakRise = Math.ceil(halfSpan) + 2;

  for (let layer = 0; layer <= peakRise; layer++) {
    const vy = roofBaseY + layer;
    // Slight curved Goahti bow profile (steeper at eaves, rounded toward ridge)
    const prog = layer / Math.max(1, peakRise);
    const span = (halfSpan + 1.2) * (1 - prog * prog * 0.25 - prog * 0.75);
    if (span < -0.25) break;

    if (ridgeAlongU) {
      const vLow = Math.round(centerCross - span);
      const vHigh = Math.round(centerCross + span);
      for (let u = r.u0 - 1; u <= r.u1 + 1; u++) {
        const isGableEnd = u === r.u0 || u === r.u1;
        const isEaveEnd = u === r.u0 - 1 || u === r.u1 + 1;
        for (let v = vLow; v <= vHigh; v++) {
          const isSlope = v === vLow || v === vHigh || layer === peakRise;
          if (isSlope) {
            const mat =
              isEaveEnd
                ? VoxelId.WOOD_BIRCH
                : layer === peakRise
                  ? VoxelId.SNOW
                  : prog > 0.45 && (u + v) % 3 !== 0
                    ? VoxelId.SNOW
                    : VoxelId.TURF_ROOF;
            loc.set(u, vy, v, mat);
          } else if (isGableEnd && v > r.v0 && v < r.v1) {
            const mat =
              layer === 2 && Math.abs(v - centerCross) <= 0.6
                ? VoxelId.WINDOW_LIT
                : layer === 1
                  ? VoxelId.SAMI_BLUE
                  : b.wallVoxel;
            loc.set(u, vy, v, mat);
          }
        }
      }
    } else {
      const uLow = Math.round(centerCross - span);
      const uHigh = Math.round(centerCross + span);
      for (let v = r.v0 - 1; v <= r.v1 + 1; v++) {
        const isGableEnd = v === r.v0 || v === r.v1;
        const isEaveEnd = v === r.v0 - 1 || v === r.v1 + 1;
        for (let u = uLow; u <= uHigh; u++) {
          const isSlope = u === uLow || u === uHigh || layer === peakRise;
          if (isSlope) {
            const mat =
              isEaveEnd
                ? VoxelId.WOOD_BIRCH
                : layer === peakRise
                  ? VoxelId.SNOW
                  : prog > 0.45 && (u + v) % 3 !== 0
                    ? VoxelId.SNOW
                    : VoxelId.TURF_ROOF;
            loc.set(u, vy, v, mat);
          } else if (isGableEnd && u > r.u0 && u < r.u1) {
            const mat =
              layer === 2 && Math.abs(u - centerCross) <= 0.6
                ? VoxelId.WINDOW_LIT
                : layer === 1
                  ? VoxelId.SAMI_BLUE
                  : b.wallVoxel;
            loc.set(u, vy, v, mat);
          }
        }
      }
    }
  }

  // Crossed Sámi birch antler/pole finials at both gable peaks!
  const apexY = roofBaseY + peakRise + 1;
  if (ridgeAlongU) {
    const vc = Math.round(centerCross);
    for (const endU of [r.u0 - 1, r.u1 + 1]) {
      loc.set(endU, apexY, vc - 1, VoxelId.WOOD_BIRCH);
      loc.set(endU, apexY, vc + 1, VoxelId.WOOD_BIRCH);
      loc.set(endU, apexY + 1, vc - 1, VoxelId.BANNER_GOLD);
      loc.set(endU, apexY + 1, vc + 1, VoxelId.BANNER_GOLD);
    }
  } else {
    const uc = Math.round(centerCross);
    for (const endV of [r.v0 - 1, r.v1 + 1]) {
      loc.set(uc - 1, apexY, endV, VoxelId.WOOD_BIRCH);
      loc.set(uc + 1, apexY, endV, VoxelId.WOOD_BIRCH);
      loc.set(uc - 1, apexY + 1, endV, VoxelId.BANNER_GOLD);
      loc.set(uc + 1, apexY + 1, endV, VoxelId.BANNER_GOLD);
    }
  }
  return apexY + 1;
}

/**
 * Prefab Add-On: Peaked attic Roof Dormer Windows protruding cleanly from gable & mansard slopes!
 */
function stampRoofDormers(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  roofBaseY: number,
  isMansard: boolean,
  b: BuildingBlueprint
): void {
  const spanU = r.u1 - r.u0;
  if (spanU < 10) return;

  const uMid = Math.floor((r.u0 + r.u1) / 2);
  const centers: number[] =
    spanU >= 20 ? [r.u0 + 5, uMid, r.u1 - 5] : spanU >= 14 ? [r.u0 + 4, r.u1 - 4] : [uMid];

  const vFront = isMansard ? r.v1 + 1 : r.v1;
  const vBack = isMansard ? r.v0 - 1 : r.v0;
  const baseY = roofBaseY + (isMansard ? 2 : 2);

  for (const dc of centers) {
    for (const [vFace, vIn] of [
      [vFront, vFront - 2],
      [vBack, vBack + 2],
    ]) {
      const vMin = Math.min(vFace, vIn);
      const vMax = Math.max(vFace, vIn);
      // Timber dormer side cheeks & top mini-gable rooflet
      for (let v = vMin; v <= vMax; v++) {
        loc.set(dc - 1, baseY, v, b.trimVoxel);
        loc.set(dc - 1, baseY + 1, v, b.trimVoxel);
        loc.set(dc + 1, baseY, v, b.trimVoxel);
        loc.set(dc + 1, baseY + 1, v, b.trimVoxel);
        loc.set(dc - 1, baseY + 2, v, b.roofVoxel);
        loc.set(dc + 1, baseY + 2, v, b.roofVoxel);
        loc.set(dc, baseY + 3, v, b.trimVoxel);
        // Clear interior behind pane
        if (v !== vFace) {
          loc.set(dc, baseY, v, VoxelId.AIR);
          loc.set(dc, baseY + 1, v, VoxelId.AIR);
        }
      }
      // Glowing dormer window pane + sill + gable cap
      loc.set(dc, baseY - 1, vFace, b.trimVoxel);
      loc.set(dc, baseY, vFace, VoxelId.WINDOW_LIT);
      loc.set(dc, baseY + 1, vFace, VoxelId.WINDOW_LIT);
      loc.set(dc, baseY + 2, vFace, b.wallVoxel);
    }
  }
}

/**
 * Prefab Add-On: Cantilevered glowing 2nd-story Oriel / Bay Window protruding outward on timber corbels!
 */
function stampOrielBayWindow(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  storyStartY: number,
  b: BuildingBlueprint
): void {
  const uMid = Math.floor((r.u0 + r.u1) / 2);
  if (r.u1 - r.u0 < 12) return;

  const vOut1 = r.v1 + 1;
  const vOut2 = r.v1 + 2;
  const y0 = storyStartY + 1;

  // Sculpted corbel brackets beneath the bay window
  loc.set(uMid - 2, y0 - 2, vOut1, b.trimVoxel);
  loc.set(uMid, y0 - 2, vOut1, b.trimVoxel);
  loc.set(uMid + 2, y0 - 2, vOut1, b.trimVoxel);
  loc.fillBox(uMid - 2, y0 - 1, vOut1, uMid + 2, y0 - 1, vOut2, b.trimVoxel);

  // 3-sided bay window walls & glowing glass mullions
  for (let vy = y0; vy <= y0 + 2; vy++) {
    loc.set(uMid - 2, vy, vOut1, b.trimVoxel);
    loc.set(uMid + 2, vy, vOut1, b.trimVoxel);
    loc.set(uMid - 2, vy, vOut2, b.trimVoxel);
    loc.set(uMid + 2, vy, vOut2, b.trimVoxel);
    loc.set(uMid - 1, vy, vOut2, VoxelId.WINDOW_LIT);
    loc.set(uMid, vy, vOut2, vy === y0 + 1 ? b.trimVoxel : VoxelId.WINDOW_LIT);
    loc.set(uMid + 1, vy, vOut2, VoxelId.WINDOW_LIT);
    // Side glazing
    if (vy === y0 + 1) {
      loc.set(uMid - 2, vy, vOut1, VoxelId.WINDOW_LIT);
      loc.set(uMid + 2, vy, vOut1, VoxelId.WINDOW_LIT);
    }
  }

  // Mini hipped rooflet crowning the oriel window
  loc.fillBox(uMid - 2, y0 + 3, vOut1, uMid + 2, y0 + 3, vOut2, b.roofVoxel);
  loc.fillBox(uMid - 1, y0 + 4, vOut1, uMid + 1, y0 + 4, vOut1, b.trimVoxel);
}

/**
 * Prefab Add-On: Integrated Chamfered Corner Spire Turret soaring above the roofline!
 */
function stampCornerTurret(
  loc: LocalVolumeAdapter,
  cornerU: number,
  cornerV: number,
  turretTopY: number,
  b: BuildingBlueprint,
  kTint: number
): void {
  const archStyle: ArchitecturalStyle = b.archStyle ?? 'medieval';
  const r = 2; // 5×5 half-voxel chamfered turret (2.5m diameter)
  for (let vy = 0; vy <= turretTopY; vy++) {
    for (let du = -r; du <= r; du++) {
      for (let dv = -r; dv <= r; dv++) {
        if (Math.abs(du) === r && Math.abs(dv) === r) continue;
        const isShell = Math.abs(du) === r || Math.abs(dv) === r || Math.abs(du) + Math.abs(dv) === r * 2 - 1;
        if (!isShell && vy > 0) continue;

        let mat = vy <= 4 ? b.masonryVoxel : b.wallVoxel;
        if (archStyle === 'arabic') {
          mat = vy % 5 === 0 ? VoxelId.TEAL_GLAZE_TILE : vy <= 4 ? VoxelId.SANDSTONE_BRICK : VoxelId.PLASTER;
        } else if (archStyle === 'asian_hindu') {
          mat = vy % 4 === 0 ? VoxelId.BANNER_GOLD : VoxelId.RED_SANDSTONE;
        } else if (archStyle === 'sami') {
          mat = vy % 6 === 0 ? VoxelId.SAMI_BLUE : VoxelId.WOOD_PINE;
        } else {
          if (vy === 0) mat = b.masonryVoxel;
          else if (vy % 6 === 0) mat = b.trimVoxel;
        }
        if (
          (vy === turretTopY - 2 || vy === turretTopY - 3 || vy === 9 || vy === 10) &&
          (du === 0 || dv === 0)
        ) {
          mat = VoxelId.WINDOW_LIT;
        }
        loc.set(cornerU + du, vy, cornerV + dv, mat);
      }
    }
  }

  const spireBase = turretTopY + 1;
  if (archStyle === 'arabic') {
    // Open arched Arabian belvedere lantern topped with a turquoise ribbed dome & crescent!
    for (let du = -r; du <= r; du++) {
      for (let dv = -r; dv <= r; dv++) {
        if (Math.abs(du) === r && Math.abs(dv) === r) continue;
        loc.set(cornerU + du, spireBase, cornerV + dv, VoxelId.SANDSTONE_BRICK);
      }
    }
    stampRibbedDome(loc, cornerU, spireBase + 1, cornerV, r, VoxelId.TEAL_GLAZE_TILE, VoxelId.SANDSTONE_BRICK, true);
    return;
  }

  if (archStyle === 'asian_hindu') {
    // Open pillared Chhatri kiosk with upturned terracotta eave & golden lotus dome!
    for (let vy = spireBase; vy <= spireBase + 2; vy++) {
      loc.set(cornerU - 1, vy, cornerV - 1, VoxelId.RED_SANDSTONE);
      loc.set(cornerU + 1, vy, cornerV - 1, VoxelId.RED_SANDSTONE);
      loc.set(cornerU - 1, vy, cornerV + 1, VoxelId.RED_SANDSTONE);
      loc.set(cornerU + 1, vy, cornerV + 1, VoxelId.RED_SANDSTONE);
    }
    loc.set(cornerU, spireBase + 1, cornerV, VoxelId.LANTERN);
    for (let du = -r; du <= r; du++) {
      for (let dv = -r; dv <= r; dv++) {
        const isCorner = Math.abs(du) === r && Math.abs(dv) === r;
        loc.set(cornerU + du, spireBase + 3 + (isCorner ? 1 : 0), cornerV + dv, isCorner ? VoxelId.BANNER_GOLD : b.roofVoxel);
      }
    }
    stampRibbedDome(loc, cornerU, spireBase + 4, cornerV, r - 1, VoxelId.SANDSTONE_BRICK, VoxelId.BANNER_GOLD, false);
    return;
  }

  if (archStyle === 'sami') {
    // Conical snow-dusted Sámi Lavvu watch-crown with crossed birch poles!
    const coneH = 7;
    for (let s = 0; s < coneH; s++) {
      const rad = Math.max(0, r - Math.floor(s / 2.2));
      for (let du = -rad; du <= rad; du++) {
        for (let dv = -rad; dv <= rad; dv++) {
          if (rad >= 2 && Math.abs(du) === rad && Math.abs(dv) === rad) continue;
          const isRib = du === 0 || dv === 0;
          loc.set(
            cornerU + du,
            spireBase + s,
            cornerV + dv,
            isRib ? VoxelId.WOOD_BIRCH : s >= 4 ? VoxelId.SNOW : VoxelId.TURF_ROOF
          );
        }
      }
    }
    loc.set(cornerU, spireBase + coneH, cornerV, VoxelId.WOOD_BIRCH);
    loc.set(cornerU, spireBase + coneH + 1, cornerV, VoxelId.SAMI_BLUE);
    return;
  }

  // Medieval corbelled timber cornice + steep conical kingdom spire roof + golden finial!
  for (let du = -r; du <= r; du++) {
    for (let dv = -r; dv <= r; dv++) {
      if (Math.abs(du) === r && Math.abs(dv) === r) continue;
      loc.set(cornerU + du, spireBase, cornerV + dv, b.trimVoxel);
    }
  }
  const spireH = 9;
  for (let s = 0; s < spireH; s++) {
    const rad = Math.max(0, r - Math.floor(s / 2.2));
    for (let du = -rad; du <= rad; du++) {
      for (let dv = -rad; dv <= rad; dv++) {
        if (rad >= 2 && Math.abs(du) === rad && Math.abs(dv) === rad) continue;
        loc.set(cornerU + du, spireBase + 1 + s, cornerV + dv, b.roofVoxel);
      }
    }
  }
  loc.set(cornerU, spireBase + 1 + spireH, cornerV, VoxelId.BANNER_GOLD);
  loc.set(cornerU, spireBase + 2 + spireH, cornerV, VoxelId.BANNER_PRIMARY, kTint);
}

/**
 * Prefab Add-On: Pillared Entrance Portico framing grand doorways without obstructing the center path!
 */
function stampEntrancePortico(
  loc: LocalVolumeAdapter,
  uMid: number,
  doorV: number,
  b: BuildingBlueprint
): void {
  const vCol = doorV + 2;
  // Wide stone platform under portico
  loc.fillBox(uMid - 3, 0, doorV + 1, uMid + 3, 0, vCol, b.masonryVoxel);
  // Twin flanking pillars (center uMid-2..uMid+2 stays 100% open & walkable!)
  for (let vy = 1; vy <= 5; vy++) {
    loc.set(uMid - 3, vy, vCol, vy === 1 ? b.masonryVoxel : b.trimVoxel);
    loc.set(uMid + 3, vy, vCol, vy === 1 ? b.masonryVoxel : b.trimVoxel);
  }
  // Carved timber canopy / mini-balcony above doorway
  loc.fillBox(uMid - 3, 6, doorV + 1, uMid + 3, 6, vCol, b.trimVoxel);
  loc.fillBox(uMid - 2, 7, doorV + 1, uMid + 2, 7, doorV + 1, b.roofVoxel);
  // Twin hanging portico lanterns
  loc.set(uMid - 2, 5, vCol, VoxelId.LANTERN);
  loc.set(uMid + 2, 5, vCol, VoxelId.LANTERN);
}

/**
 * Prefab Add-On: Cozy sloped-roof side workshop Lean-To awning on village cottages & craft shops!
 */
function stampSideLeanTo(
  loc: LocalVolumeAdapter,
  r: Rect2D,
  onRight: boolean,
  b: BuildingBlueprint
): void {
  if (r.v1 - r.v0 < 8) return;
  const vStart = r.v0 + 2;
  const vEnd = r.v1 - 2;
  const sign = onRight ? 1 : -1;
  const uWall = onRight ? r.u1 : r.u0;
  const uOuter = uWall + sign * 3;
  const uMin = Math.min(uWall + sign, uOuter);
  const uMax = Math.max(uWall + sign, uOuter);

  // Cobble floor strip & corner timber posts
  loc.fillBox(uMin, 0, vStart, uMax, 0, vEnd, VoxelId.COBBLE);
  for (let vy = 1; vy <= 4; vy++) {
    loc.set(uOuter, vy, vStart, b.trimVoxel);
    loc.set(uOuter, vy, vEnd, b.trimVoxel);
  }
  // Sloped lean-to timber roof
  for (let v = vStart; v <= vEnd; v++) {
    loc.set(uWall + sign, 6, v, b.roofVoxel);
    loc.set(uWall + sign * 2, 5, v, b.roofVoxel);
    loc.set(uOuter, 4, v, b.trimVoxel);
  }
  // Cozy firewood / crate stack tucked underneath
  loc.fillBox(uWall + sign, 1, vStart + 1, uWall + sign, 2, vEnd - 1, VoxelId.LOG_STACK);
}

/**
 * Builds any standard procedural building at 0.5m architectural voxel resolution using the
 * modular prefab library: supports varied footprints (compact, L-wing, T-manor, U-courtyard,
 * tower house, stepped guildhall, jettied capital), 1-to-3 stories, visibly wider overhanging
 * upper floors on sculpted corbels (especially in the Royal Capital!), diverse roof styles
 * (gable, hipped, mansard, stepped gable, cross gable), and composable architectural add-ons.
 */
export function buildProceduralBuildingHalfVoxel(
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

  const shape: BuildingShapeKind = b.shape ?? 'compact_gable';
  const roofStyle: BuildingRoofStyle = b.roofStyle ?? 'gable';
  const jettySteps: 0 | 1 | 2 = b.jettySteps ?? 0;
  const variantSeed = b.variantSeed ?? (Math.abs(b.x * 37 + b.z * 73) & 0xffff);
  const hasTurret = Boolean(b.hasTurret);
  const hasDormers = Boolean(b.hasDormers);
  const hasOriel = Boolean(b.hasOriel);
  const hasPortico = Boolean(b.hasPortico);
  const hasSideLeanTo = Boolean(b.hasSideLeanTo);

  // Generous dynamic horizontal padding so wide Capital overhanging floors (+3 HV!),
  // eaves, corbels, turrets, oriels, and side lean-tos NEVER clip VoxelVolume bounds!
  const dynPad = 5 + jettySteps * 2 + (hasTurret ? 2 : 0) + (hasSideLeanTo ? 2 : 0);

  const maxSpan = Math.max(wHalf, dHalf) + jettySteps * 4 + 6;
  const maxRoofH = Math.ceil(maxSpan / 2) + 8;
  const turretExtra = hasTurret ? 14 : 6;
  const chimneyTopLocal = b.hasChimney
    ? Math.max(wallH2 + maxRoofH + 2, Math.ceil((b.chimneyPos[1] - b.baseY) * 2) + 4)
    : wallH2 + maxRoofH + 2;

  const sizeX = wHalf + dynPad * 2;
  const sizeZ = dHalf + dynPad * 2;
  const sizeY = Math.min(72, Math.max(wallH2 + maxRoofH + turretExtra, chimneyTopLocal + 2));

  const originX = b.x - halfW - dynPad * HV;
  const originZ = b.z - halfD - dynPad * HV;
  const originY = b.baseY + 1.0; // Sits flush atop 1.0m terrain foundation pad

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const kTint = kingdom.paletteIdx + 1;

  const xMin = dynPad;
  const xMax = dynPad + wHalf - 1;
  const zMin = dynPad;
  const zMax = dynPad + dHalf - 1;

  const loc = createLocalAdapter(vol, b.facing, xMin, xMax, zMin, zMax);
  const { rects: groundRects, doorV, flipWing } = computeGroundPlan(
    shape,
    loc.uMax,
    loc.vMax,
    loc.uMid,
    loc.vMid,
    variantSeed
  );

  // ---- 1. Story Elevations & Overhanging Upper-Floor Footprints ("étages plus larges") ----
  const stories = b.stories ?? 1;
  const s1Start = stories >= 2 ? Math.min(7, Math.max(6, Math.floor(wallH2 / stories))) : wallH2 + 1;
  const s2Start = stories === 3 ? Math.min(13, s1Start + 6) : wallH2 + 1;

  // Compute overhanging expansion per upper floor:
  //  - jettySteps = 1 -> 2nd floor widens by +1 HV (+0.5m on every side = +1.0m wider!)
  //  - jettySteps = 2 (Capital!) -> 2nd floor widens by +1 HV (+1.0m wider),
  //    AND 3rd floor widens by +2 HV (+2.0m wider!) — or +3 HV on sides for 'jettied_capital'!
  const expand1Side = jettySteps >= 1 ? (shape === 'jettied_capital' && stories === 2 ? 2 : 1) : 0;
  const expand1FB = jettySteps >= 1 ? 1 : 0;
  const expand2Side =
    jettySteps >= 2
      ? shape === 'jettied_capital'
        ? 3
        : 2
      : expand1Side;
  const expand2FB = jettySteps >= 2 ? 2 : expand1FB;

  const story1Rects = stories >= 2 ? expandPlanRects(groundRects, expand1Side, expand1FB, shape) : groundRects;
  const story2Rects = stories === 3 ? expandPlanRects(groundRects, expand2Side, expand2FB, shape) : story1Rects;

  // Stamp Ground Floor (Story 0)
  stampStoryShell(
    loc,
    groundRects,
    0,
    stories >= 2 ? s1Start - 1 : wallH2,
    0,
    b,
    kTint,
    null
  );

  // Stamp 2nd Floor (Story 1) — visibly wider when jettySteps >= 1!
  if (stories >= 2) {
    stampStoryShell(
      loc,
      story1Rects,
      s1Start,
      stories === 3 ? s2Start - 1 : wallH2,
      1,
      b,
      kTint,
      groundRects
    );
  }

  // Stamp 3rd Floor (Story 2) — dramatically wider cantilevered Capital upper story when jettySteps === 2!
  if (stories === 3) {
    stampStoryShell(
      loc,
      story2Rects,
      s2Start,
      wallH2,
      2,
      b,
      kTint,
      story1Rects
    );
  }

  const archStyle: ArchitecturalStyle = b.archStyle ?? 'medieval';

  // ---- 2. Paved Front Courtyard (for U-shaped mansions / Riad Oasis Courts) & Corner Terrace (for L-wing) ----
  if (shape === 'courtyard_u' && groundRects.length === 3) {
    const courtU0 = groundRects[1].u1 + 1;
    const courtU1 = groundRects[2].u0 - 1;
    const midCourtU = Math.floor((courtU0 + courtU1) / 2);
    const midCourtV = Math.floor((doorV + 1 + loc.vMax) / 2);
    for (let u = courtU0; u <= courtU1; u++) {
      for (let v = doorV + 1; v <= loc.vMax; v++) {
        const isBasin =
          archStyle === 'arabic' &&
          Math.abs(u - midCourtU) <= 1 &&
          Math.abs(v - midCourtV) <= 1 &&
          courtU1 - courtU0 >= 5;
        const mat = isBasin
          ? VoxelId.WATER
          : archStyle === 'arabic' && (u + v) % 2 === 0
            ? VoxelId.TEAL_GLAZE_TILE
            : (u + v) % 2 === 0
              ? b.masonryVoxel
              : VoxelId.COBBLE;
        loc.set(u, 0, v, mat);
      }
    }
    // Decorative low entrance piers framing the front court!
    const pierMat = archStyle === 'asian_hindu' ? VoxelId.RED_SANDSTONE : b.masonryVoxel;
    loc.fillBox(courtU0, 1, loc.vMax, courtU0, 3, loc.vMax, pierMat);
    loc.set(courtU0, 4, loc.vMax, VoxelId.LANTERN);
    loc.fillBox(courtU1, 1, loc.vMax, courtU1, 3, loc.vMax, pierMat);
    loc.set(courtU1, 4, loc.vMax, VoxelId.LANTERN);
  } else if (shape === 'l_wing' && groundRects.length === 2) {
    const rearV = groundRects[0].v1;
    const wing = groundRects[1];
    const patioU0 = flipWing ? 0 : wing.u1 + 1;
    const patioU1 = flipWing ? wing.u0 - 1 : loc.uMax;
    if (patioU1 >= patioU0) {
      for (let u = patioU0; u <= patioU1; u++) {
        for (let v = rearV + 1; v <= loc.vMax; v++) {
          loc.set(u, 0, v, archStyle === 'arabic' ? VoxelId.SANDSTONE_BRICK : VoxelId.COBBLE);
          if (v === loc.vMax && (u - patioU0) % 2 === 0) {
            loc.set(u, 1, v, archStyle === 'arabic' ? VoxelId.SANDSTONE_BRICK : VoxelId.FENCE_WOOD);
          }
        }
      }
    }
  }

  // ---- 3. Front Doorway, Cultural Arch Frame, Doorsteps & Porch Lantern ----
  const wideDoor =
    b.role === 'village_hall' ||
    b.role === 'inn' ||
    b.role === 'barn' ||
    b.role === 'armory' ||
    b.role === 'carpenter' ||
    b.scaleTier === 'capital';
  const doorLeft = loc.uMid - (wideDoor ? 1 : 0);
  const doorRight = loc.uMid + 1;
  const doorTop = wideDoor ? 5 : 4;

  // Clear doorway opening (plus outer space so nothing ever blocks the entrance!)
  for (let u = doorLeft; u <= doorRight; u++) {
    for (let vy = 1; vy <= doorTop; vy++) {
      loc.set(u, vy, doorV, VoxelId.AIR);
      loc.set(u, vy, doorV + 1, VoxelId.AIR);
    }
  }
  const frameMat =
    archStyle === 'arabic'
      ? VoxelId.TEAL_GLAZE_TILE
      : archStyle === 'asian_hindu'
        ? VoxelId.RED_SANDSTONE
        : archStyle === 'sami'
          ? VoxelId.SAMI_BLUE
          : b.trimVoxel;
  const lintelMat =
    archStyle === 'arabic'
      ? VoxelId.TEAL_GLAZE_TILE
      : archStyle === 'asian_hindu'
        ? VoxelId.BANNER_GOLD
        : archStyle === 'sami'
          ? VoxelId.BANNER_CRIMSON
          : b.trimVoxel;
  for (let vy = 1; vy <= doorTop + 1; vy++) {
    loc.set(doorLeft - 1, vy, doorV, frameMat);
    loc.set(doorRight + 1, vy, doorV, frameMat);
  }
  for (let u = doorLeft - 1; u <= doorRight + 1; u++) {
    loc.set(u, doorTop + 1, doorV, lintelMat);
  }
  // Stepped horseshoe arch shoulders for Arabic entrances!
  if (archStyle === 'arabic') {
    loc.set(doorLeft, doorTop, doorV, VoxelId.SANDSTONE_BRICK);
    loc.set(doorRight, doorTop, doorV, VoxelId.SANDSTONE_BRICK);
  }
  // Stone front doorstep & warm porch lantern
  for (let u = doorLeft - 1; u <= doorRight + 1; u++) {
    loc.set(u, 0, doorV + 1, b.masonryVoxel);
  }
  loc.set(loc.uMid, doorTop + 1, doorV + 1, VoxelId.LANTERN);

  // ---- 4. Walkable Interior Loft & 0.5m Staircase (Inns, Halls & Large Multi-Story Homes) ----
  let hasLoft = false;
  const loftFloorY = originY + (s1Start + 1) * HV;
  const rearHall = groundRects[0];
  const hallSpanU = rearHall.u1 - rearHall.u0 + 1;
  const hallSpanV = rearHall.v1 - rearHall.v0 + 1;

  if (
    stories >= 2 &&
    (b.role === 'inn' || b.role === 'village_hall' || b.role === 'townhouse') &&
    hallSpanU >= 14 &&
    hallSpanV >= 10
  ) {
    hasLoft = true;
    const stairU0 = rearHall.u1 - 2;
    const stairU1 = rearHall.u1 - 1;
    const loftV1 = Math.min(rearHall.v1 - 2, rearHall.v0 + Math.floor(hallSpanV * 0.58));

    for (let u = rearHall.u0 + 1; u <= rearHall.u1 - 1; u++) {
      for (let v = rearHall.v0 + 1; v <= loftV1; v++) {
        if (u >= stairU0 && u <= stairU1 && v >= rearHall.v0 + 2 && v <= rearHall.v0 + 2 + s1Start) {
          continue;
        }
        loc.set(u, s1Start, v, VoxelId.PLANK);
      }
    }
    for (let u = rearHall.u0 + 2; u <= stairU0 - 1; u++) {
      if ((u - rearHall.u0) % 2 === 0) {
        loc.set(u, s1Start + 1, loftV1, b.trimVoxel);
      }
      loc.set(u, s1Start + 2, loftV1, b.trimVoxel);
    }
    for (let step = 0; step < s1Start; step++) {
      const sv = Math.min(rearHall.v1 - 2, rearHall.v0 + 2 + step);
      loc.set(stairU0, 1 + step, sv, VoxelId.PLANK);
      loc.set(stairU1, 1 + step, sv, VoxelId.PLANK);
      for (let fy = 1; fy < 1 + step; fy++) {
        loc.set(stairU1, fy, sv, b.trimVoxel);
      }
    }
  }

  // ---- 5. Modular Procedural Roofs over Top-Story Footprint (Culturally Adapted!) ----
  const topRects = stories === 3 ? story2Rects : stories === 2 ? story1Rects : groundRects;
  const roofBaseY = wallH2 + 1;
  let roofApexY = roofBaseY + 4;

  if (archStyle === 'arabic') {
    // Arabian flat crenellated roofs + ribbed turquoise/white domes!
    for (let i = 0; i < topRects.length; i++) {
      const wantDome =
        i === 0 &&
        (b.role === 'village_hall' ||
          b.role === 'inn' ||
          b.scaleTier === 'capital' ||
          b.scaleTier === 'city' ||
          (variantSeed & 1) === 0);
      const tTop = stampArabicRoofRect(loc, topRects[i], roofBaseY, b, wantDome);
      if (tTop > roofApexY) roofApexY = tTop;
    }
  } else if (archStyle === 'asian_hindu') {
    // Central/South Asian sweeping upturned pagoda eaves!
    for (let i = 0; i < topRects.length; i++) {
      const doubleTier =
        i === 0 && (b.role === 'village_hall' || b.role === 'inn' || b.scaleTier === 'capital' || b.scaleTier === 'city');
      const tTop = stampAsianPagodaRoofRect(loc, topRects[i], roofBaseY, b, doubleTier);
      if (tTop > roofApexY) roofApexY = tTop;
    }
  } else if (archStyle === 'sami') {
    // Sámi conical Lavvu huts & curved snow-dusted turf Goahti roofs!
    for (let i = 0; i < topRects.length; i++) {
      const useLavvu =
        topRects.length === 1 &&
        stories === 1 &&
        b.role === 'cottage' &&
        (variantSeed % 3 !== 0);
      const tTop = stampSamiRoofRect(loc, topRects[i], roofBaseY, b, useLavvu);
      if (tTop > roofApexY) roofApexY = tTop;
    }
  } else if (topRects.length > 1) {
    // Medieval multi-wing building (L-wing, T-manor, Courtyard-U): intersecting Cross-Gable roofs!
    const mainRect = topRects[0];
    roofApexY = stampGableRoofRect(
      loc,
      mainRect,
      roofBaseY,
      true,
      roofStyle === 'stepped_gable',
      b,
      1
    );
    for (let i = 1; i < topRects.length; i++) {
      const wing = topRects[i];
      const mergedWing: Rect2D = {
        u0: wing.u0,
        u1: wing.u1,
        v0: Math.min(wing.v0, Math.floor((mainRect.v0 + mainRect.v1) / 2)),
        v1: wing.v1,
      };
      const wingTop = stampGableRoofRect(
        loc,
        mergedWing,
        roofBaseY,
        false,
        roofStyle === 'stepped_gable',
        b,
        1
      );
      if (wingTop > roofApexY) roofApexY = wingTop;
    }
  } else {
    const mainR = topRects[0];
    if (roofStyle === 'mansard') {
      roofApexY = stampMansardRoofRect(loc, mainR, roofBaseY, b);
    } else if (roofStyle === 'hipped') {
      roofApexY = stampHippedRoofRect(loc, mainR, roofBaseY, b);
    } else {
      const ridgeAlongU = mainR.u1 - mainR.u0 >= mainR.v1 - mainR.v0;
      roofApexY = stampGableRoofRect(
        loc,
        mainR,
        roofBaseY,
        ridgeAlongU,
        roofStyle === 'stepped_gable',
        b,
        1
      );
    }
  }

  // ---- 6. Composable Architectural Prefab Add-Ons ----
  const topMain = topRects[0];

  // A. Roof Dormer Windows (medieval roofs only)
  if (
    archStyle === 'medieval' &&
    hasDormers &&
    (roofStyle === 'mansard' || roofStyle === 'gable' || roofStyle === 'cross_gable')
  ) {
    stampRoofDormers(loc, topMain, roofBaseY, roofStyle === 'mansard', b);
  }

  // B. Cantilevered 2nd-story Oriel / Bay Window
  if (hasOriel && stories >= 2 && shape !== 'courtyard_u') {
    const orielRect = story1Rects.length > 1 ? story1Rects[1] : story1Rects[0];
    stampOrielBayWindow(loc, orielRect, s1Start, b);
  }

  // C. Integrated Corner Spire / Domed Tower / Chhatri / Lavvu Turret
  if (hasTurret) {
    const topBounds = getRectsBounds(topRects);
    const tU = flipWing ? topBounds.u1 : topBounds.u0;
    const tV = shape === 'courtyard_u' ? topBounds.v1 : topBounds.v0;
    stampCornerTurret(loc, tU, tV, Math.max(wallH2 + 5, roofApexY - 1), b, kTint);
  }

  // D. Pillared Entrance Portico (ground floor framing grand doors)
  if (hasPortico && shape !== 'courtyard_u') {
    stampEntrancePortico(loc, loc.uMid, doorV, b);
  }

  // E. Cozy Workshop Side Lean-To (for village cottages, carpenters, armories, barns)
  if (hasSideLeanTo && stories === 1 && groundRects.length === 1 && archStyle !== 'arabic') {
    stampSideLeanTo(loc, groundRects[0], !flipWing, b);
  }

  // F. Hanging Heraldic / Cultural Banners on Inns, Halls & Capital Buildings
  if (b.role === 'village_hall' || b.role === 'inn' || b.scaleTier === 'capital') {
    const bannerRect = stories >= 2 ? story1Rects[0] : groundRects[0];
    const bV = bannerRect.v1 + 1;
    const bYTop = stories >= 2 ? s1Start + 4 : wallH2 - 1;
    const offsets = [-3, 3];
    for (const off of offsets) {
      const bu = loc.uMid + off;
      if (bu <= bannerRect.u0 + 1 || bu >= bannerRect.u1 - 1) continue;
      for (let by = bYTop - 3; by <= bYTop; by++) {
        if (by <= 3) continue;
        if (archStyle === 'arabic') {
          loc.set(bu, by, bV, by % 2 === 0 ? VoxelId.TEAL_GLAZE_TILE : VoxelId.BANNER_GOLD);
        } else if (archStyle === 'asian_hindu') {
          loc.set(bu, by, bV, by % 2 === 0 ? VoxelId.BANNER_CRIMSON : VoxelId.BANNER_GOLD);
        } else if (archStyle === 'sami') {
          loc.set(bu, by, bV, by % 2 === 0 ? VoxelId.SAMI_BLUE : VoxelId.BANNER_CRIMSON);
        } else {
          loc.set(bu, by, bV, by % 2 === 0 ? VoxelId.BANNER_PRIMARY : VoxelId.BANNER_SECONDARY, kTint);
        }
      }
    }
  }

  // G. Crisp Brick/Stone Chimney Stack rising cleanly above the roof!
  if (b.hasChimney && archStyle !== 'arabic') {
    const cU = topMain.u1 - 3;
    const cV = topMain.v0 + 3;
    const chimTop = Math.min(sizeY - 2, roofApexY + 4);
    const chimMat = archStyle === 'sami' ? VoxelId.COBBLE : VoxelId.BRICK_CHIMNEY;
    for (let vy = Math.max(2, wallH2 - 2); vy <= chimTop; vy++) {
      loc.set(cU, vy, cV, chimMat);
      loc.set(cU + 1, vy, cV, chimMat);
      loc.set(cU, vy, cV + 1, chimMat);
      loc.set(cU + 1, vy, cV + 1, chimMat);
    }
    loc.set(cU, chimTop + 1, cV, b.masonryVoxel);
    loc.set(cU + 1, chimTop + 1, cV + 1, b.masonryVoxel);
  }

  return { volume: vol, hasLoft, loftFloorY };
}

/**
 * Builds a Golden Desert Grand Mosque (Mosquée) replacing the church in Arabic settlements:
 *  - Sandstone & white-plaster prayer hall with turquoise geometric tile frieze & horseshoe-arch iwan portal
 *  - Ribbed turquoise central dome crowned with a golden crescent finial
 *  - Soaring slender Minarets with cantilevered muezzin balconies (1 in Villages -> 2 in Cities -> 4 in Capitals!)
 */
function buildMosqueHalfVoxel(b: BuildingBlueprint): VoxelVolume {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const wHalf = (halfW * 2 + 1) * 2;
  const dHalf = (halfD * 2 + 1) * 2;
  const wallH2 = b.wallHeight * 2;

  const tier = b.scaleTier ?? 'village';
  const isCapital = tier === 'capital';
  const isCity = tier === 'city' || isCapital;
  const dynPad = 6;
  const minaretH = isCapital ? wallH2 + 26 : isCity ? wallH2 + 22 : wallH2 + 18;

  const sizeX = wHalf + dynPad * 2;
  const sizeZ = dHalf + dynPad * 2;
  const sizeY = Math.min(72, minaretH + 10);

  const originX = b.x - halfW - dynPad * HV;
  const originZ = b.z - halfD - dynPad * HV;
  const originY = b.baseY + 1.0;

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const loc = createLocalAdapter(vol, b.facing, dynPad, dynPad + wHalf - 1, dynPad, dynPad + dHalf - 1);

  // 1. Checkered Sandstone & Turquoise Prayer Floor + Grand Entrance Steps
  for (let u = 0; u <= loc.uMax; u++) {
    for (let v = 0; v <= loc.vMax; v++) {
      const isEdge = u === 0 || u === loc.uMax || v === 0 || v === loc.vMax;
      const isCarpet = u >= 2 && u <= loc.uMax - 2 && v >= 2 && v <= loc.vMax - 2;
      loc.set(
        u,
        0,
        v,
        isEdge
          ? VoxelId.SANDSTONE_BRICK
          : isCarpet
            ? (u + v) % 3 === 0
              ? VoxelId.TEAL_GLAZE_TILE
              : VoxelId.CARPET_RED
            : VoxelId.PLASTER
      );
    }
  }

  // 2. Sandstone & Plaster Prayer Hall Walls with Turquoise Frieze, Merlons & Arched Clerestory Windows
  for (let u = 0; u <= loc.uMax; u++) {
    for (let v = 0; v <= loc.vMax; v++) {
      const isEdge = u === 0 || u === loc.uMax || v === 0 || v === loc.vMax;
      if (!isEdge) continue;
      const isCorner = (u === 0 || u === loc.uMax) && (v === 0 || v === loc.vMax);
      for (let vy = 1; vy <= wallH2; vy++) {
        let mat = VoxelId.PLASTER;
        if (vy <= 3 || isCorner) mat = VoxelId.SANDSTONE_BRICK;
        else if (vy === wallH2 - 1) mat = (u + v) % 2 === 0 ? VoxelId.TEAL_GLAZE_TILE : VoxelId.BANNER_GOLD;
        else if (vy === wallH2) mat = VoxelId.SANDSTONE_BRICK;
        loc.set(u, vy, v, mat);
      }
      // Roofline parapet & stepped merlons
      loc.set(u, wallH2 + 1, v, VoxelId.SANDSTONE_BRICK);
      if (isCorner || (u + v) % 2 === 0) {
        loc.set(u, wallH2 + 2, v, isCorner ? VoxelId.TEAL_GLAZE_TILE : VoxelId.SANDSTONE_BRICK);
      }
      // Arched glowing stained-glass windows along sides
      const onSide = (u === 0 || u === loc.uMax) && v >= 4 && v <= loc.vMax - 4 && v % 4 === 0;
      const onBack = v === 0 && u >= 4 && u <= loc.uMax - 4 && u % 4 === 0;
      if (onSide || onBack) {
        for (let wy = 4; wy <= Math.min(wallH2 - 3, 9); wy++) {
          loc.set(u, wy, v, VoxelId.STAINED_GLASS);
        }
      }
    }
  }
  // Flat Roof Slab
  for (let u = 1; u < loc.uMax; u++) {
    for (let v = 1; v < loc.vMax; v++) {
      loc.set(u, wallH2, v, VoxelId.SANDSTONE_BRICK);
    }
  }

  // 3. Grand Projecting Horseshoe-Arch Iwan Entrance Portal!
  const pHalf = isCapital ? 3 : 2;
  const pTop = isCapital ? 8 : 6;
  for (let u = loc.uMid - pHalf - 1; u <= loc.uMid + pHalf + 1; u++) {
    for (let vy = 1; vy <= pTop + 3; vy++) {
      loc.set(u, vy, loc.vMax + 1, vy === pTop + 3 ? VoxelId.TEAL_GLAZE_TILE : VoxelId.SANDSTONE_BRICK);
    }
    loc.set(u, 0, loc.vMax + 1, VoxelId.SANDSTONE_BRICK);
    loc.set(u, 0, loc.vMax + 2, VoxelId.SANDSTONE_BRICK);
  }
  for (let u = loc.uMid - pHalf; u <= loc.uMid + pHalf; u++) {
    const d = Math.abs(u - loc.uMid);
    const archH = d === pHalf ? pTop - 2 : d === pHalf - 1 ? pTop - 1 : pTop;
    for (let vy = 1; vy <= archH; vy++) {
      loc.set(u, vy, loc.vMax, VoxelId.AIR);
      loc.set(u, vy, loc.vMax + 1, VoxelId.AIR);
    }
  }
  loc.set(loc.uMid - pHalf - 1, pTop, loc.vMax + 2, VoxelId.LANTERN);
  loc.set(loc.uMid + pHalf + 1, pTop, loc.vMax + 2, VoxelId.LANTERN);

  // 4. Monumental Central Ribbed Turquoise Dome over Octagonal Drum + Golden Crescent!
  const domeR = isCapital ? 7 : isCity ? 6 : 5;
  const drumH = isCapital ? 5 : 4;
  for (let dy = 1; dy <= drumH; dy++) {
    for (let du = -domeR; du <= domeR; du++) {
      for (let dv = -domeR; dv <= domeR; dv++) {
        const dist = Math.hypot(du, dv);
        if (dist > domeR + 0.35 || dist < domeR - 1.0) continue;
        const isWin = dy >= 2 && dy <= drumH - 1 && (du === 0 || dv === 0 || Math.abs(du) === Math.abs(dv));
        loc.set(
          loc.uMid + du,
          wallH2 + dy,
          loc.vMid + dv,
          isWin ? VoxelId.WINDOW_LIT : dy === drumH ? VoxelId.TEAL_GLAZE_TILE : VoxelId.SANDSTONE_BRICK
        );
      }
    }
  }
  stampRibbedDome(
    loc,
    loc.uMid,
    wallH2 + drumH + 1,
    loc.vMid,
    domeR,
    VoxelId.TEAL_GLAZE_TILE,
    VoxelId.BANNER_GOLD,
    true
  );

  // Flanking secondary domes on Cities & Capitals!
  if (isCity) {
    const subR = isCapital ? 3 : 2;
    const offsets: Array<[number, number]> = isCapital
      ? [
          [loc.uMid, loc.vMax - 5],
          [loc.uMid, 5],
          [5, loc.vMid],
          [loc.uMax - 5, loc.vMid],
        ]
      : [
          [loc.uMid, loc.vMax - 4],
          [loc.uMid, 4],
        ];
    for (const [su, sv] of offsets) {
      stampRibbedDome(loc, su, wallH2 + 1, sv, subR, VoxelId.PLASTER, VoxelId.TEAL_GLAZE_TILE, false);
    }
  }

  // 5. Soaring Slender Minarets with Cantilevered Viewing Balconies (Sherefe) & Golden Crescents!
  const stampMinaret = (mu: number, mv: number, topY: number) => {
    const r = 2;
    for (let vy = 0; vy <= topY; vy++) {
      const isBalcony1 = vy === Math.floor(topY * 0.62);
      const isBalcony2 = vy === topY - 4;
      const curR = isBalcony1 || isBalcony2 ? r + 1 : r;
      for (let du = -curR; du <= curR; du++) {
        for (let dv = -curR; dv <= curR; dv++) {
          if (Math.abs(du) === curR && Math.abs(dv) === curR) continue;
          const isEdge = Math.abs(du) === curR || Math.abs(dv) === curR;
          if (!isEdge && vy > 0 && !isBalcony1 && !isBalcony2) continue;
          let mat = vy % 6 === 0 ? VoxelId.TEAL_GLAZE_TILE : vy <= 6 ? VoxelId.SANDSTONE_BRICK : VoxelId.PLASTER;
          if (isBalcony1 || isBalcony2) mat = VoxelId.SANDSTONE_BRICK;
          if (vy === topY - 2 && (du === 0 || dv === 0)) mat = VoxelId.LANTERN;
          loc.set(mu + du, vy, mv + dv, mat);
        }
      }
      if (isBalcony1 || isBalcony2) {
        // Low ornate balcony parapet
        for (let du = -curR; du <= curR; du++) {
          for (let dv = -curR; dv <= curR; dv++) {
            if (Math.abs(du) === curR && Math.abs(dv) === curR) continue;
            if (Math.abs(du) === curR || Math.abs(dv) === curR) {
              loc.set(mu + du, vy + 1, mv + dv, VoxelId.TEAL_GLAZE_TILE);
            }
          }
        }
      }
    }
    stampRibbedDome(loc, mu, topY + 1, mv, r, VoxelId.TEAL_GLAZE_TILE, VoxelId.BANNER_GOLD, true);
  };

  if (isCapital) {
    // 4 Monumental Corner Minarets!
    stampMinaret(0, loc.vMax, minaretH);
    stampMinaret(loc.uMax, loc.vMax, minaretH);
    stampMinaret(0, 0, minaretH - 2);
    stampMinaret(loc.uMax, 0, minaretH - 2);
  } else if (isCity) {
    // 2 Twin Front Minarets!
    stampMinaret(0, loc.vMax, minaretH);
    stampMinaret(loc.uMax, loc.vMax, minaretH);
  } else {
    // Classic Village Mosque single front Minaret!
    stampMinaret(loc.uMax, loc.vMax, minaretH);
  }

  return vol;
}

/**
 * Builds a Tropical Jungle Central/South Asian Hindu Temple (Temple Hindou / Mandir) replacing the church:
 *  - Stepped carved red-sandstone Jagati platform with ceremonial front stairs
 *  - Pillared Mandapa front pavilion with warm oil lanterns & crimson/gold banners
 *  - Monumental stepped pyramidal Shikhara / Gopuram spire towers crowned by golden Amalaka & Kalasha finials!
 *    (1 Shikhara in Villages -> Broad Mandapa + Grand Shikhara in Cities -> 5-Tower Pancharatna Complex in Capitals!)
 */
function buildHinduTempleHalfVoxel(b: BuildingBlueprint): VoxelVolume {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const wHalf = (halfW * 2 + 1) * 2;
  const dHalf = (halfD * 2 + 1) * 2;
  const wallH2 = b.wallHeight * 2;

  const tier = b.scaleTier ?? 'village';
  const isCapital = tier === 'capital';
  const isCity = tier === 'city' || isCapital;
  const dynPad = 6;
  const spireH = isCapital ? 28 : isCity ? 23 : 18;

  const sizeX = wHalf + dynPad * 2;
  const sizeZ = dHalf + dynPad * 2;
  const sizeY = Math.min(72, wallH2 + spireH + 8);

  const originX = b.x - halfW - dynPad * HV;
  const originZ = b.z - halfD - dynPad * HV;
  const originY = b.baseY + 1.0;

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const loc = createLocalAdapter(vol, b.facing, dynPad, dynPad + wHalf - 1, dynPad, dynPad + dHalf - 1);

  // 1. Stepped Carved Red-Sandstone Jagati Platform (vy = 0..2) with wide Ceremonial Stairs
  loc.fillBox(-2, 0, -2, loc.uMax + 2, 0, loc.vMax + 2, VoxelId.RED_SANDSTONE);
  loc.fillBox(-1, 1, -1, loc.uMax + 1, 1, loc.vMax + 1, VoxelId.SANDSTONE_BRICK);
  loc.fillBox(0, 2, 0, loc.uMax, 2, loc.vMax, VoxelId.RED_SANDSTONE);
  // Central red-and-gold temple sanctum floor
  for (let u = 2; u <= loc.uMax - 2; u++) {
    for (let v = 2; v <= loc.vMax - 2; v++) {
      loc.set(u, 2, v, (u + v) % 2 === 0 ? VoxelId.SANDSTONE_BRICK : VoxelId.RED_SANDSTONE);
    }
  }
  // Ceremonial Front Entrance Steps rising onto the Jagati plinth!
  const stairHalf = isCapital ? 4 : 3;
  loc.fillBox(loc.uMid - stairHalf, 0, loc.vMax + 3, loc.uMid + stairHalf, 0, loc.vMax + 4, VoxelId.RED_SANDSTONE);
  loc.fillBox(loc.uMid - stairHalf + 1, 1, loc.vMax + 2, loc.uMid + stairHalf - 1, 1, loc.vMax + 3, VoxelId.SANDSTONE_BRICK);
  loc.fillBox(loc.uMid - stairHalf + 1, 2, loc.vMax + 1, loc.uMid + stairHalf - 1, 2, loc.vMax + 1, VoxelId.RED_SANDSTONE);
  // Flanking glowing temple plinth lanterns
  loc.set(loc.uMid - stairHalf, 1, loc.vMax + 3, VoxelId.RED_SANDSTONE);
  loc.set(loc.uMid - stairHalf, 2, loc.vMax + 3, VoxelId.LANTERN);
  loc.set(loc.uMid + stairHalf, 1, loc.vMax + 3, VoxelId.RED_SANDSTONE);
  loc.set(loc.uMid + stairHalf, 2, loc.vMax + 3, VoxelId.LANTERN);

  // 2. Front Open Pillared Mandapa Porch + Rear Carved Sanctum (Garbhagriha)
  const sanctumFrontV = Math.floor(loc.vMax * 0.62);
  const mandapaTopY = Math.min(wallH2, 11);

  // Rear Garbhagriha carved stone walls
  for (let u = 0; u <= loc.uMax; u++) {
    for (let v = 0; v <= sanctumFrontV; v++) {
      const isEdge = u === 0 || u === loc.uMax || v === 0 || v === sanctumFrontV;
      if (!isEdge) continue;
      const isCorner = (u === 0 || u === loc.uMax) && (v === 0 || v === sanctumFrontV);
      const isRathaRib = Math.abs(u - loc.uMid) <= 2 || Math.abs(v - Math.floor(sanctumFrontV / 2)) <= 2;
      for (let vy = 3; vy <= wallH2; vy++) {
        let mat = VoxelId.RED_SANDSTONE;
        if (vy % 4 === 0) mat = VoxelId.SANDSTONE_BRICK;
        else if (vy === wallH2 - 1 && (u + v) % 2 === 0) mat = VoxelId.BANNER_GOLD;
        else if (isCorner) mat = VoxelId.RED_SANDSTONE;
        else if (!isRathaRib && vy >= 5 && vy <= wallH2 - 3 && (u + v) % 4 === 0) mat = VoxelId.WINDOW_LIT;
        loc.set(u, vy, v, mat);
      }
    }
  }
  // Open archway from Mandapa into inner Sanctum!
  for (let u = loc.uMid - 2; u <= loc.uMid + 2; u++) {
    for (let vy = 3; vy <= 8; vy++) {
      loc.set(u, vy, sanctumFrontV, VoxelId.AIR);
    }
  }
  // Inner sanctum golden altar & glowing lamps
  loc.fillBox(loc.uMid - 1, 3, 3, loc.uMid + 1, 4, 5, VoxelId.SANDSTONE_BRICK);
  loc.set(loc.uMid, 5, 4, VoxelId.BANNER_GOLD);
  loc.set(loc.uMid - 2, 4, 4, VoxelId.LANTERN);
  loc.set(loc.uMid + 2, 4, 4, VoxelId.LANTERN);

  // Open Pillared Mandapa Porch (v = sanctumFrontV+1 .. loc.vMax)
  for (let u = 1; u <= loc.uMax - 1; u += 4) {
    for (let vy = 3; vy <= mandapaTopY - 1; vy++) {
      loc.set(u, vy, loc.vMax, vy === 3 || vy === mandapaTopY - 1 ? VoxelId.SANDSTONE_BRICK : VoxelId.RED_SANDSTONE);
    }
  }
  for (let v = sanctumFrontV + 3; v < loc.vMax; v += 4) {
    for (let vy = 3; vy <= mandapaTopY - 1; vy++) {
      loc.set(1, vy, v, VoxelId.RED_SANDSTONE);
      loc.set(loc.uMax - 1, vy, v, VoxelId.RED_SANDSTONE);
    }
  }
  // Sweeping Mandapa stepped canopy roof!
  stampAsianPagodaRoofRect(
    loc,
    { u0: 0, u1: loc.uMax, v0: sanctumFrontV, v1: loc.vMax },
    mandapaTopY,
    b,
    false
  );

  // 3. Helper to stamp an ornate stepped pyramidal Shikhara / Gopuram spire with carved horizontal tiers,
  //    projecting ratha cardinal ribs, fluted Amalaka disc & gilded Kalasha finial!
  const stampShikhara = (cu: number, cv: number, baseY: number, radU: number, radV: number, height: number) => {
    for (let dy = 0; dy < height; dy++) {
      const t = dy / height;
      // Classic curved Nagara Shikhara profile (convex tapering upward!)
      const taper = 1 - Math.pow(t, 1.35) * 0.82;
      const ru = Math.max(1, Math.round(radU * taper));
      const rv = Math.max(1, Math.round(radV * taper));
      const vy = baseY + dy;
      const isBand = dy % 3 === 0;

      for (let du = -ru; du <= ru; du++) {
        for (let dv = -rv; dv <= rv; dv++) {
          const isEdge = Math.abs(du) === ru || Math.abs(dv) === rv;
          if (!isEdge && dy < height - 1) continue;
          const isCorner = Math.abs(du) === ru && Math.abs(dv) === rv;
          const isCenterRib = Math.abs(du) <= 1 || Math.abs(dv) <= 1;
          let mat = VoxelId.RED_SANDSTONE;
          if (isBand) mat = isCorner ? VoxelId.BANNER_GOLD : VoxelId.SANDSTONE_BRICK;
          else if (isCenterRib) mat = dy % 2 === 0 ? VoxelId.ROOF_TERRACOTTA : VoxelId.RED_SANDSTONE;
          else if (dy % 5 === 2 && (Math.abs(du) === 2 || Math.abs(dv) === 2)) mat = VoxelId.WINDOW_LIT;
          loc.set(cu + du, vy, cv + dv, mat);
        }
      }
      // Mini corner pinnacle turrets (Urushringa) on stepped ledges!
      if (isBand && ru >= 3 && rv >= 3 && dy > 0 && dy < height - 4) {
        loc.set(cu - ru, vy + 1, cv - rv, VoxelId.BANNER_GOLD);
        loc.set(cu + ru, vy + 1, cv - rv, VoxelId.BANNER_GOLD);
        loc.set(cu - ru, vy + 1, cv + rv, VoxelId.BANNER_GOLD);
        loc.set(cu + ru, vy + 1, cv + rv, VoxelId.BANNER_GOLD);
      }
    }

    // Fluted Golden Amalaka Wheel Disc + Soaring Kalasha Finial!
    const topY = baseY + height;
    const discR = Math.max(1, Math.min(2, Math.floor(Math.min(radU, radV) * 0.35)));
    for (let du = -discR; du <= discR; du++) {
      for (let dv = -discR; dv <= discR; dv++) {
        if (Math.abs(du) === discR && Math.abs(dv) === discR && discR >= 2) continue;
        loc.set(cu + du, topY, cv + dv, VoxelId.BANNER_GOLD);
      }
    }
    loc.set(cu, topY + 1, cv, VoxelId.BANNER_GOLD);
    loc.set(cu, topY + 2, cv, VoxelId.BANNER_GOLD);
    loc.set(cu, topY + 3, cv, VoxelId.BANNER_CRIMSON);
  };

  // Main towering Shikhara rising over the Garbhagriha sanctum!
  const sanctumCenterV = Math.floor(sanctumFrontV / 2);
  const mainRadU = Math.max(4, Math.floor(loc.uMax / 2) - 1);
  const mainRadV = Math.max(4, Math.floor(sanctumFrontV / 2) - 1);
  stampShikhara(loc.uMid, sanctumCenterV, wallH2 + 1, mainRadU, mainRadV, spireH);

  // Flanking Corner Gopuram / Pancharatna Miniature Shikhara Towers!
  if (isCapital) {
    // 5-Tower Pancharatna Royal Hindu Temple Complex!
    const subH = Math.floor(spireH * 0.62);
    stampShikhara(2, 2, wallH2 - 2, 3, 3, subH);
    stampShikhara(loc.uMax - 2, 2, wallH2 - 2, 3, 3, subH);
    stampShikhara(2, loc.vMax - 2, mandapaTopY, 2, 2, subH - 4);
    stampShikhara(loc.uMax - 2, loc.vMax - 2, mandapaTopY, 2, 2, subH - 4);
  } else if (isCity) {
    const subH = Math.floor(spireH * 0.56);
    stampShikhara(2, 2, wallH2 - 2, 2, 2, subH);
    stampShikhara(loc.uMax - 2, 2, wallH2 - 2, 2, 2, subH);
  }

  // Crimson & Gold Temple Banners framing the front Mandapa entrance!
  for (const off of [-3, 3]) {
    for (let by = 5; by <= 9; by++) {
      loc.set(loc.uMid + off, by, loc.vMax + 1, by % 2 === 0 ? VoxelId.BANNER_CRIMSON : VoxelId.BANNER_GOLD);
    }
  }

  return vol;
}

/**
 * Builds a Frozen Tundra Sacred Sámi Grand Lavvu / Arctic Crown Hall replacing the church:
 *  - Standing Sieidi rune monoliths flanking the entrance
 *  - Arctic pine & silver-birch sanctuary banded in vibrant Sámi Gákti cobalt, crimson & gold
 *  - Multi-tiered soaring conical Lavvu & snow-dusted turf roof crowned by crossed birch poles & a gilded Sun-Wheel!
 */
function buildSamiSanctuaryHalfVoxel(b: BuildingBlueprint): VoxelVolume {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const wHalf = (halfW * 2 + 1) * 2;
  const dHalf = (halfD * 2 + 1) * 2;
  const wallH2 = b.wallHeight * 2;

  const tier = b.scaleTier ?? 'village';
  const isCapital = tier === 'capital';
  const isCity = tier === 'city' || isCapital;
  const dynPad = 6;
  const spireH = isCapital ? 26 : isCity ? 21 : 16;

  const sizeX = wHalf + dynPad * 2;
  const sizeZ = dHalf + dynPad * 2;
  const sizeY = Math.min(72, wallH2 + spireH + 10);

  const originX = b.x - halfW - dynPad * HV;
  const originZ = b.z - halfD - dynPad * HV;
  const originY = b.baseY + 1.0;

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const loc = createLocalAdapter(vol, b.facing, dynPad, dynPad + wHalf - 1, dynPad, dynPad + dHalf - 1);

  // 1. Stone & Plank Arctic Floor + Central Sacred Hearth Fire!
  for (let u = 0; u <= loc.uMax; u++) {
    for (let v = 0; v <= loc.vMax; v++) {
      const isEdge = u === 0 || u === loc.uMax || v === 0 || v === loc.vMax;
      const distCenter = Math.hypot(u - loc.uMid, v - loc.vMid);
      loc.set(
        u,
        0,
        v,
        isEdge
          ? VoxelId.COBBLE
          : distCenter <= 2.2
            ? VoxelId.COBBLE
            : Math.abs(u - loc.uMid) <= 2
              ? VoxelId.SAMI_BLUE
              : VoxelId.PLANK
      );
    }
  }
  // Glowing sacred central hearth embers!
  loc.set(loc.uMid, 1, loc.vMid, VoxelId.LANTERN);
  loc.set(loc.uMid - 1, 1, loc.vMid, VoxelId.COBBLE);
  loc.set(loc.uMid + 1, 1, loc.vMid, VoxelId.COBBLE);
  loc.set(loc.uMid, 1, loc.vMid - 1, VoxelId.COBBLE);
  loc.set(loc.uMid, 1, loc.vMid + 1, VoxelId.COBBLE);

  // 2. Timber-and-Birch Arctic Walls with Vibrant Sámi Gákti Bands & Aurora Stained Glass!
  const lowWallH = Math.min(wallH2, isCapital ? 12 : 10);
  for (let u = 0; u <= loc.uMax; u++) {
    for (let v = 0; v <= loc.vMax; v++) {
      const isEdge = u === 0 || u === loc.uMax || v === 0 || v === loc.vMax;
      if (!isEdge) continue;
      const isCorner = (u === 0 || u === loc.uMax) && (v === 0 || v === loc.vMax);
      for (let vy = 1; vy <= lowWallH; vy++) {
        let mat = vy % 2 === 0 ? VoxelId.WOOD_PINE : VoxelId.TIMBER_DARK;
        if (vy <= 2) mat = VoxelId.COBBLE;
        else if (isCorner) mat = VoxelId.WOOD_BIRCH;
        else if (vy === lowWallH) {
          const p = (u + v) % 4;
          mat = p === 0 ? VoxelId.BANNER_GOLD : p === 2 ? VoxelId.BANNER_CRIMSON : VoxelId.SAMI_BLUE;
        } else if (vy === lowWallH - 1) {
          mat = VoxelId.SAMI_BLUE;
        }
        loc.set(u, vy, v, mat);
      }
      // Tall aurora stained-glass lancets along the flanks
      if ((u === 0 || u === loc.uMax) && v >= 4 && v <= loc.vMax - 4 && v % 4 === 0) {
        for (let wy = 4; wy <= lowWallH - 2; wy++) {
          loc.set(u, wy, v, VoxelId.STAINED_GLASS);
        }
      }
    }
  }

  // 3. Framed Sámi Timber Portal & Standing Sieidi Monolith Stones flanking the Entrance!
  const doorHalf = isCapital ? 2 : 1;
  for (let u = loc.uMid - doorHalf; u <= loc.uMid + doorHalf; u++) {
    for (let vy = 1; vy <= 6; vy++) {
      loc.set(u, vy, loc.vMax, VoxelId.AIR);
    }
    loc.set(u, 0, loc.vMax + 1, VoxelId.COBBLE);
    loc.set(u, 0, loc.vMax + 2, VoxelId.COBBLE);
    loc.set(u, 7, loc.vMax, VoxelId.BANNER_CRIMSON);
  }
  for (let vy = 1; vy <= 7; vy++) {
    loc.set(loc.uMid - doorHalf - 1, vy, loc.vMax, VoxelId.WOOD_BIRCH);
    loc.set(loc.uMid + doorHalf + 1, vy, loc.vMax, VoxelId.WOOD_BIRCH);
  }
  loc.set(loc.uMid, 7, loc.vMax + 1, VoxelId.LANTERN);

  // Standing Sieidi Sacred Stones flanking the front approach!
  for (const sOff of [-(doorHalf + 3), doorHalf + 3]) {
    const su = loc.uMid + sOff;
    loc.fillBox(su, 0, loc.vMax + 2, su, 5, loc.vMax + 2, VoxelId.STONE);
    loc.set(su, 3, loc.vMax + 3, VoxelId.SAMI_BLUE);
    loc.set(su, 6, loc.vMax + 2, VoxelId.LANTERN);
  }

  // 4. Lower Curved Snow-Dusted Goahti Roof Skirt
  stampSamiRoofRect(loc, { u0: 0, u1: loc.uMax, v0: 0, v1: loc.vMax }, lowWallH + 1, b, false);

  // 5. Soaring Multi-Tiered Ceremonial Grand Lavvu Spire Crown rising through the center!
  const stampCeremonialLavvu = (cu: number, cv: number, baseY: number, baseRad: number, height: number) => {
    for (let h = 0; h < height; h++) {
      const t = h / height;
      const rad = Math.max(1, Math.round(baseRad * (1 - t * 0.86)));
      const vy = baseY + h;
      const isTierBand = h === Math.floor(height * 0.35) || h === Math.floor(height * 0.68);
      for (let du = -rad; du <= rad; du++) {
        for (let dv = -rad; dv <= rad; dv++) {
          const dist = Math.hypot(du, dv);
          if (dist > rad + 0.35 || dist < rad - 1.05) continue;
          const isRib = du === 0 || dv === 0 || Math.abs(du) === Math.abs(dv);
          let mat = t > 0.5 ? VoxelId.SNOW : VoxelId.TURF_ROOF;
          if (isRib) mat = VoxelId.WOOD_BIRCH;
          else if (isTierBand) mat = (du + dv) % 2 === 0 ? VoxelId.SAMI_BLUE : VoxelId.BANNER_CRIMSON;
          else if (h === Math.floor(height * 0.42) && (du === 0 || dv === 0)) mat = VoxelId.STAINED_GLASS;
          loc.set(cu + du, vy, cv + dv, mat);
        }
      }
    }
    // Crossed Silver-Birch Tent Poles + Gilded Sámi Sun-Wheel Finial!
    const apexY = baseY + height;
    for (let p = 0; p < 5; p++) {
      const d = p < 2 ? 1 : 2;
      loc.set(cu - d + Math.floor(p / 2), apexY + p, cv, VoxelId.WOOD_BIRCH);
      loc.set(cu + d - Math.floor(p / 2), apexY + p, cv, VoxelId.WOOD_BIRCH);
      loc.set(cu, apexY + p, cv - d + Math.floor(p / 2), VoxelId.WOOD_BIRCH);
      loc.set(cu, apexY + p, cv + d - Math.floor(p / 2), VoxelId.WOOD_BIRCH);
    }
    // Gilded Sun-Wheel Crown
    loc.set(cu, apexY + 4, cv, VoxelId.BANNER_GOLD);
    loc.set(cu - 1, apexY + 5, cv, VoxelId.BANNER_GOLD);
    loc.set(cu + 1, apexY + 5, cv, VoxelId.BANNER_GOLD);
    loc.set(cu, apexY + 6, cv, VoxelId.BANNER_GOLD);
    loc.set(cu, apexY + 5, cv, VoxelId.LANTERN);
  };

  const mainRad = isCapital ? 8 : isCity ? 7 : 5;
  stampCeremonialLavvu(loc.uMid, loc.vMid, lowWallH + 2, mainRad, spireH);

  // Twin flanking Ceremonial Lavvu Towers in Cities & Capitals!
  if (isCity) {
    const subH = Math.floor(spireH * 0.58);
    stampCeremonialLavvu(2, loc.vMax - 2, lowWallH + 1, 3, subH);
    stampCeremonialLavvu(loc.uMax - 2, loc.vMax - 2, lowWallH + 1, 3, subH);
  }

  return vol;
}

/**
 * Builds a progressively scaled 0.5m Sacred Centerpiece, culturally adapted to each biome:
 *  - Medieval: Parish Church -> Collegiate Church -> Twin-Spire Cruciform Royal Cathedral
 *  - Arabic (Golden Desert): Desert Mosque -> Twin-Minaret City Mosque -> 4-Minaret Grand Capital Mosque
 *  - Asian/Hindu (Tropical Jungle): Shikhara Mandir -> Pillared Grand Temple -> 5-Tower Pancharatna Complex
 *  - Sámi (Frozen Tundra): Ceremonial Grand Lavvu -> Twin-Spire Arctic Sanctuary -> Multi-Tiered Sámi Crown Hall
 */
export function buildProceduralChurchHalfVoxel(
  b: BuildingBlueprint,
  kingdom: KingdomDescriptor
): VoxelVolume {
  const archStyle: ArchitecturalStyle = b.archStyle ?? 'medieval';
  if (archStyle === 'arabic') {
    return buildMosqueHalfVoxel(b);
  }
  if (archStyle === 'asian_hindu') {
    return buildHinduTempleHalfVoxel(b);
  }
  if (archStyle === 'sami') {
    return buildSamiSanctuaryHalfVoxel(b);
  }

  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  const spanW = halfW * 2 + 1;
  const spanD = halfD * 2 + 1;
  const wHalf = spanW * 2;
  const dHalf = spanD * 2;

  const tier = b.scaleTier ?? 'village';
  const isCapital = tier === 'capital';
  const isCity = tier === 'city' || isCapital;
  const isTown = tier === 'town';

  // Elevated ecclesiastical nave height (taller & grander than houses!)
  const wallH2 = isCapital ? 20 : isCity ? 16 : 14;
  const transeptProj = isCapital ? 6 : isCity ? 4 : isTown ? 3 : 2;
  const apseDepth = isCapital ? 6 : isCity ? 5 : 4;
  const dynPad = Math.max(7, transeptProj + 3, apseDepth + 3);

  // Monumental belfry tower & octagonal needle spire heights in 0.5m half-voxels:
  //   Village/Town: tower shaft 19m (38 hv) + spire 11.5m (23 hv) + cross -> ~33m tall!
  //   City:         tower shaft 22m (44 hv) + spire 13.0m (26 hv) + cross -> ~37.5m tall!
  //   Capital:      twin towers 23m (46 hv) + spires 12.5m (25 hv) + cross -> ~38m tall!
  const towerBaseH = isCapital ? 46 : isCity ? 44 : 38;
  const spireH = isCapital ? 25 : isCity ? 26 : 23;
  const sizeX = wHalf + dynPad * 2;
  const sizeZ = dHalf + dynPad * 2;
  const sizeY = towerBaseH + spireH + 10;

  const originX = b.x - halfW - dynPad * HV;
  const originZ = b.z - halfD - dynPad * HV;
  const originY = b.baseY + 1.0;

  const vol = new VoxelVolume(sizeX, sizeY, sizeZ, HV, originX, originY, originZ);
  const kTint = kingdom.paletteIdx + 1;

  const xMin = dynPad;
  const xMax = dynPad + wHalf - 1;
  const zMin = dynPad;
  const zMax = dynPad + dHalf - 1;

  const loc = createLocalAdapter(vol, b.facing, xMin, xMax, zMin, zMax);
  // True ecclesiastical cut-stone masonry (never cottage plaster!)
  const masonry = b.masonryVoxel;
  const stoneTrim = masonry === VoxelId.STONE_BRICK ? VoxelId.STONE : VoxelId.COBBLE;
  const roofMat = b.roofVoxel;

  // 1. Cruciform Plan (Main Nave + Transept Wings + Projecting Polygonal Choir Apse!)
  const planRects: Rect2D[] = [{ u0: 0, u1: loc.uMax, v0: 0, v1: loc.vMax }];
  const tV0 = Math.max(3, loc.vMid - (isCapital ? 5 : isCity ? 4 : 3));
  const tV1 = Math.min(loc.vMax - 8, loc.vMid + (isCapital ? 3 : 2));
  if (tV1 > tV0 + 2) {
    planRects.push({
      u0: -transeptProj,
      u1: loc.uMax + transeptProj,
      v0: tV0,
      v1: tV1,
    });
  }
  // Stepped polygonal rear choir apse behind the altar (v < 0)
  const apseInset1 = Math.max(2, Math.floor(loc.uMax * 0.16));
  const apseInset2 = Math.max(4, Math.floor(loc.uMax * 0.3));
  planRects.push({
    u0: apseInset1,
    u1: loc.uMax - apseInset1,
    v0: -Math.max(2, Math.floor(apseDepth * 0.55)),
    v1: 0,
  });
  planRects.push({
    u0: apseInset2,
    u1: loc.uMax - apseInset2,
    v0: -apseDepth,
    v1: -Math.max(2, Math.floor(apseDepth * 0.55)),
  });
  const bounds = getRectsBounds(planRects);

  // 2. Sanctuary Floor, Dressed Stone Nave Walls, Stepped/Flying Buttresses & Pointed Lancets
  for (let u = bounds.u0; u <= bounds.u1; u++) {
    for (let v = bounds.v0; v <= bounds.v1; v++) {
      if (!isInRects(planRects, u, v)) continue;
      const outL = !isInRects(planRects, u - 1, v);
      const outR = !isInRects(planRects, u + 1, v);
      const outB = !isInRects(planRects, u, v - 1);
      const outF = !isInRects(planRects, u, v + 1);
      const outCount = (outL ? 1 : 0) + (outR ? 1 : 0) + (outB ? 1 : 0) + (outF ? 1 : 0);

      const isAisle = Math.abs(u - loc.uMid) <= 2 && v > -apseDepth + 1 && v < loc.vMax;
      const isApseZone = v < 0;
      const floorMat =
        outCount > 0
          ? masonry
          : isAisle
            ? VoxelId.CARPET_RED
            : (u + v) % 2 === 0
              ? VoxelId.COBBLE
              : VoxelId.STONE;
      loc.set(u, 0, v, floorMat);
      if (outCount === 0) continue;

      const localWallH = isApseZone ? wallH2 - 2 : wallH2;
      const isCorner = outCount >= 2;
      const isSideButtress =
        !isCorner && !isApseZone && (outL || outR) && ((v - bounds.v0) % 4 === 0);
      const isEndButtress =
        !isCorner && (outF || outB) && !isApseZone && Math.abs(u - loc.uMid) === 4;

      for (let vy = 1; vy <= localWallH; vy++) {
        let mat = masonry;
        if (vy <= 2 || vy === localWallH || vy === 7 || isCorner) {
          mat = stoneTrim;
        }
        loc.set(u, vy, v, mat);
      }

      // Stepped Exterior Stone Buttresses (plus Flying Buttress Piers on Cities & Capitals!)
      if (isSideButtress) {
        const sign = outR ? 1 : -1;
        for (let vy = 0; vy <= localWallH - 1; vy++) {
          loc.set(u + sign, vy, v, vy <= 2 || vy === localWallH - 1 ? stoneTrim : masonry);
          if (vy <= Math.floor(localWallH * 0.52)) {
            loc.set(u + sign * 2, vy, v, vy <= 2 ? stoneTrim : masonry);
          }
        }
        // Small stone pinnacle cap on each buttress
        loc.set(u + sign, localWallH, v, stoneTrim);
        if (isCity) {
          // Outer flying buttress pier & stone arch strut
          for (let vy = 0; vy <= localWallH - 2; vy++) {
            loc.set(u + sign * 2, vy, v, vy % 4 === 0 ? stoneTrim : masonry);
          }
          loc.set(u + sign * 2, localWallH - 1, v, stoneTrim);
          loc.set(u + sign, localWallH - 1, v, masonry);
          if (isCapital) {
            for (let vy = 0; vy <= localWallH - 5; vy++) {
              loc.set(u + sign * 3, vy, v, masonry);
            }
            loc.set(u + sign * 3, localWallH - 4, v, stoneTrim);
            loc.set(u + sign * 2, localWallH - 3, v, stoneTrim);
          }
        }
      } else if (isEndButtress && outF) {
        for (let vy = 0; vy <= localWallH - 2; vy++) {
          loc.set(u, vy, v + 1, vy <= 2 ? stoneTrim : masonry);
        }
      }

      // Tall Pointed Gothic Stained-Glass Lancet Windows along Nave Flanks & Choir Apse!
      const isSideLancet =
        outCount === 1 && !isSideButtress && !isApseZone && (outL || outR) && ((v - bounds.v0) % 4 === 2);
      const isApseLancet =
        isApseZone &&
        outCount === 1 &&
        ((outB && Math.abs(u - loc.uMid) <= 2 && Math.abs(u - loc.uMid) % 2 === 0) ||
          ((outL || outR) && v === -Math.max(1, Math.floor(apseDepth * 0.5))));

      if (isSideLancet || isApseLancet) {
        const winTop = localWallH - 2;
        for (let wy = 4; wy <= winTop; wy++) {
          loc.set(u, wy, v, VoxelId.STAINED_GLASS);
        }
        loc.set(u, 3, v, stoneTrim); // carved window sill
      }
    }
  }

  // 3. Steep Gothic Slate Nave Roof, Transept Roofs & Stepped Polygonal Apse Roof
  const stampStoneGothicGable = (rect: Rect2D, baseY: number, ridgeAlongU: boolean): number => {
    const halfSpan = ridgeAlongU ? (rect.v1 - rect.v0) / 2 : (rect.u1 - rect.u0) / 2;
    const centerCross = ridgeAlongU ? (rect.v0 + rect.v1) / 2 : (rect.u0 + rect.u1) / 2;
    // Steep Gothic 55-degree pitch (rises ~1.25 hv per 1 hv horizontal step!)
    const peakRise = Math.ceil(halfSpan * 1.25) + 1;

    for (let layer = 0; layer <= peakRise; layer++) {
      const vy = baseY + layer;
      const span = halfSpan + 1 - layer / 1.25;
      if (span < -0.15) break;

      if (ridgeAlongU) {
        const vLow = Math.round(centerCross - span);
        const vHigh = Math.round(centerCross + span);
        for (let u = rect.u0 - 1; u <= rect.u1 + 1; u++) {
          const isGableEnd = u === rect.u0 || u === rect.u1;
          const isEaveCap = u === rect.u0 - 1 || u === rect.u1 + 1;
          for (let v = vLow; v <= vHigh; v++) {
            const isSlope = v === vLow || v === vHigh || span <= 0.65;
            if (isSlope) {
              if (isGableEnd) {
                // Raised stone gable coping parapet framing the slate roof!
                loc.set(u, vy, v, stoneTrim);
                loc.set(u, vy + 1, v, stoneTrim);
              } else if (!isEaveCap || layer === 0) {
                loc.set(u, vy, v, roofMat);
              }
            } else if (isGableEnd && v > rect.v0 && v < rect.v1) {
              // Stone gable wall with stained-glass rose/lancet accent
              const isGableGlass = layer >= 2 && layer <= 5 && Math.abs(v - centerCross) <= 0.8;
              loc.set(u, vy, v, isGableGlass ? VoxelId.STAINED_GLASS : masonry);
            }
          }
        }
      } else {
        const uLow = Math.round(centerCross - span);
        const uHigh = Math.round(centerCross + span);
        for (let v = rect.v0 - 1; v <= rect.v1 + 1; v++) {
          const isGableEnd = v === rect.v0 || v === rect.v1;
          const isEaveCap = v === rect.v0 - 1 || v === rect.v1 + 1;
          for (let u = uLow; u <= uHigh; u++) {
            const isSlope = u === uLow || u === uHigh || span <= 0.65;
            if (isSlope) {
              if (isGableEnd) {
                loc.set(u, vy, v, stoneTrim);
                loc.set(u, vy + 1, v, stoneTrim);
              } else if (!isEaveCap || layer === 0) {
                loc.set(u, vy, v, roofMat);
              }
            } else if (isGableEnd && u > rect.u0 && u < rect.u1) {
              loc.set(u, vy, v, masonry);
            }
          }
        }
      }
    }
    return baseY + peakRise;
  };

  const naveRoofTop = stampStoneGothicGable(planRects[0], wallH2 + 1, false);
  if (planRects.length > 1 && tV1 > tV0 + 2) {
    stampStoneGothicGable(planRects[1], wallH2 + 1, true);
  }

  // Stepped Conical Slate Roof capping the Rear Polygonal Choir Apse
  const apseRoofBase = wallH2 - 1;
  const apseRoofLayers = Math.max(5, Math.floor(loc.uMax * 0.35));
  for (let layer = 0; layer <= apseRoofLayers; layer++) {
    const t = layer / Math.max(1, apseRoofLayers);
    const radU = Math.max(0, Math.round((loc.uMax * 0.5 - apseInset1) * (1 - t)));
    const depthV = Math.max(0, Math.round(apseDepth * (1 - t)));
    for (let u = loc.uMid - radU; u <= loc.uMid + radU; u++) {
      for (let v = -depthV; v <= 0; v++) {
        const isOuter =
          v === -depthV ||
          Math.abs(u - loc.uMid) === radU ||
          layer === apseRoofLayers;
        if (isOuter) {
          loc.set(u, apseRoofBase + layer, v, roofMat);
        }
      }
    }
  }
  // Small gilded altar-ridge cross at rear gable peak!
  loc.set(loc.uMid, naveRoofTop + 1, 0, VoxelId.BANNER_GOLD);
  loc.set(loc.uMid, naveRoofTop + 2, 0, VoxelId.BANNER_GOLD);
  loc.set(loc.uMid, naveRoofTop + 3, 0, VoxelId.BANNER_GOLD);
  loc.set(loc.uMid - 1, naveRoofTop + 2, 0, VoxelId.BANNER_GOLD);
  loc.set(loc.uMid + 1, naveRoofTop + 2, 0, VoxelId.BANNER_GOLD);

  // 4. Monumental Ground-to-Sky Stone Belfry Tower(s) & Soaring Octagonal Needle Spires!
  const buildGroundUpSpireTower = (
    cu: number,
    cv: number,
    halfR: number,
    topY: number,
    coneH: number,
    hasGroundPortal: boolean,
    hasClockFace: boolean
  ) => {
    const belfryBot = topY - 10;
    const belfryTop = topY - 2;
    const clockY = belfryBot - 4;
    const midCorniceY = Math.max(wallH2 + 2, belfryBot - 8);

    // Clear nave roof voxels inside tower footprint so the stone tower rises cleanly straight through!
    for (let vy = 1; vy <= topY; vy++) {
      for (let du = -halfR + 1; du <= halfR - 1; du++) {
        for (let dv = -halfR + 1; dv <= halfR - 1; dv++) {
          loc.set(cu + du, vy, cv + dv, VoxelId.AIR);
        }
      }
    }

    // Solid stone floor under the tower porch
    for (let du = -halfR; du <= halfR; du++) {
      for (let dv = -halfR; dv <= halfR; dv++) {
        loc.set(cu + du, 0, cv + dv, Math.abs(du) <= 2 ? VoxelId.CARPET_RED : VoxelId.COBBLE);
      }
    }

    // Stone Tower Shaft from Ground (vy = 1) to Parapet (vy = topY)
    for (let vy = 1; vy <= topY; vy++) {
      for (let du = -halfR; du <= halfR; du++) {
        for (let dv = -halfR; dv <= halfR; dv++) {
          const isEdge = Math.abs(du) === halfR || Math.abs(dv) === halfR;
          if (!isEdge) continue;
          const isCorner = Math.abs(du) === halfR && Math.abs(dv) === halfR;

          // Tall double-arched open belfry lancets on all 4 faces!
          const inBelfry = vy >= belfryBot && vy <= belfryTop && !isCorner;
          const isBelfryOpening =
            inBelfry &&
            ((Math.abs(du) === halfR && Math.abs(dv) <= Math.max(1, halfR - 2) && (halfR >= 5 ? dv !== 0 : true)) ||
              (Math.abs(dv) === halfR && Math.abs(du) <= Math.max(1, halfR - 2) && (halfR >= 5 ? du !== 0 : true)));
          const isBelfryArchCorner =
            vy === belfryTop &&
            ((Math.abs(du) === halfR && Math.abs(dv) === Math.max(1, halfR - 2)) ||
              (Math.abs(dv) === halfR && Math.abs(du) === Math.max(1, halfR - 2)));

          // Glowing Framed Tower Clock Face on all 4 faces!
          const isClock =
            hasClockFace &&
            !isCorner &&
            Math.abs(vy - clockY) <= 1 &&
            ((Math.abs(du) === halfR && Math.abs(dv) <= 1) ||
              (Math.abs(dv) === halfR && Math.abs(du) <= 1));

          // Narrow vertical slit windows in mid shaft
          const isSlit =
            !isCorner &&
            vy >= wallH2 + 2 &&
            vy <= midCorniceY - 2 &&
            ((Math.abs(du) === halfR && dv === 0) || (Math.abs(dv) === halfR && du === 0));

          if (isBelfryOpening && !isBelfryArchCorner) {
            loc.set(cu + du, vy, cv + dv, VoxelId.AIR);
          } else if (isClock) {
            const isClockCenter = vy === clockY && (du === 0 || dv === 0);
            loc.set(cu + du, vy, cv + dv, isClockCenter ? VoxelId.BANNER_GOLD : VoxelId.WINDOW_LIT);
          } else if (isSlit) {
            loc.set(cu + du, vy, cv + dv, VoxelId.STAINED_GLASS);
          } else {
            const isCourse =
              vy <= 3 ||
              vy === midCorniceY ||
              vy === belfryBot - 1 ||
              vy === topY ||
              isCorner;
            loc.set(cu + du, vy, cv + dv, isCourse ? stoneTrim : masonry);
          }
        }
      }

      // Corner stepped buttress pilasters framing the bell tower all the way up!
      if (vy <= belfryBot) {
        for (const su of [-1, 1]) {
          for (const sv of [-1, 1]) {
            loc.set(cu + su * (halfR + 1), vy, cv + sv * halfR, stoneTrim);
            loc.set(cu + su * halfR, vy, cv + sv * (halfR + 1), stoneTrim);
            if (vy <= Math.floor(wallH2 * 0.75)) {
              loc.set(cu + su * (halfR + 1), vy, cv + sv * (halfR + 1), masonry);
            }
          }
        }
      }
    }

    // Projecting Stone Corbel Cornice + Parapet + 4 Corner Stone Pinnacles!
    for (let du = -halfR - 1; du <= halfR + 1; du++) {
      for (let dv = -halfR - 1; dv <= halfR + 1; dv++) {
        const onOuter = Math.abs(du) === halfR + 1 || Math.abs(dv) === halfR + 1;
        if (!onOuter) continue;
        loc.set(cu + du, topY, cv + dv, stoneTrim);
        if ((du + dv) % 2 === 0 || (Math.abs(du) === halfR + 1 && Math.abs(dv) === halfR + 1)) {
          loc.set(cu + du, topY + 1, cv + dv, masonry);
        }
      }
    }
    // 4 Tall Gothic Corner Pinnacles (Crockets) rising at the spire base!
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const pu = cu + su * halfR;
        const pv = cv + sv * halfR;
        for (let py = 1; py <= 5; py++) {
          loc.set(pu, topY + py, pv, py === 5 ? VoxelId.BANNER_GOLD : stoneTrim);
        }
      }
    }

    // Open Belfry Floor, Dark Timber Bell-Frame Yoke & Hanging Golden Bronze Church Bell!
    for (let du = -halfR + 1; du <= halfR - 1; du++) {
      for (let dv = -halfR + 1; dv <= halfR - 1; dv++) {
        loc.set(cu + du, belfryBot - 1, cv + dv, VoxelId.PLANK);
      }
    }
    for (let du = -halfR + 1; du <= halfR - 1; du++) {
      loc.set(cu + du, belfryTop, cv, VoxelId.TIMBER_DARK);
    }
    // 3D Bronze Bell suspended cleanly inside the open belfry!
    loc.set(cu, belfryTop - 1, cv, VoxelId.TIMBER_DARK);
    for (let du = -1; du <= 1; du++) {
      for (let dv = -1; dv <= 1; dv++) {
        if (Math.abs(du) === 1 && Math.abs(dv) === 1) continue;
        loc.set(cu + du, belfryTop - 2, cv + dv, VoxelId.BANNER_GOLD);
      }
    }
    for (let du = -1; du <= 1; du++) {
      for (let dv = -1; dv <= 1; dv++) {
        loc.set(cu + du, belfryTop - 3, cv + dv, VoxelId.BANNER_GOLD);
        loc.set(cu + du, belfryTop - 4, cv + dv, VoxelId.BANNER_GOLD);
      }
    }
    loc.set(cu, belfryTop - 5, cv, VoxelId.LANTERN); // warm clapper glow visible at dusk!

    // Hanging Kingdom Heraldic Banners on the Tower Facade
    for (let by = wallH2 + 1; by <= Math.min(clockY - 3, wallH2 + 7); by++) {
      loc.set(cu - 2, by, cv + halfR + 1, by % 2 === 0 ? VoxelId.BANNER_PRIMARY : VoxelId.BANNER_SECONDARY, kTint);
      loc.set(cu + 2, by, cv + halfR + 1, by % 2 === 0 ? VoxelId.BANNER_PRIMARY : VoxelId.BANNER_SECONDARY, kTint);
    }

    // Ground-Floor Grand Pointed Gothic Portal & Open Inner Porch Archway into Nave!
    if (hasGroundPortal) {
      const pHalf = 2;
      const pTop = 8;
      // Carve front portal through tower front wall + deep stone archivolt surround
      for (let du = -pHalf - 1; du <= pHalf + 1; du++) {
        for (let vy = 1; vy <= pTop + 2; vy++) {
          const archDrop = Math.abs(du) === pHalf + 1 ? 3 : Math.abs(du) === pHalf ? 1 : 0;
          if (Math.abs(du) <= pHalf && vy <= pTop - archDrop) {
            loc.set(cu + du, vy, cv + halfR, VoxelId.AIR);
            loc.set(cu + du, vy, cv + halfR + 1, VoxelId.AIR);
          } else if (vy <= pTop + 2 - archDrop) {
            loc.set(cu + du, vy, cv + halfR + 1, stoneTrim);
          }
        }
        // Entrance stone steps
        loc.set(cu + du, 0, cv + halfR + 1, stoneTrim);
        loc.set(cu + du, 0, cv + halfR + 2, stoneTrim);
      }
      // Steep stone gable pediment crowning the portal + warm portal lantern
      for (let g = 0; g <= pHalf + 1; g++) {
        loc.set(cu - (pHalf + 1 - g), pTop + 2 + g, cv + halfR + 1, stoneTrim);
        loc.set(cu + (pHalf + 1 - g), pTop + 2 + g, cv + halfR + 1, stoneTrim);
      }
      loc.set(cu, pTop + 1, cv + halfR + 2, VoxelId.LANTERN);

      // Carve wide interior archway through the rear of the tower so the nave is open & walkable!
      for (let du = -pHalf; du <= pHalf; du++) {
        const innerH = Math.abs(du) === pHalf ? pTop - 1 : pTop;
        for (let vy = 1; vy <= innerH; vy++) {
          loc.set(cu + du, vy, cv - halfR, VoxelId.AIR);
        }
      }

      // Glowing Stained-Glass Rose Window above the portal on the front of the tower!
      const roseY = Math.min(midCorniceY - 2, pTop + 6);
      for (let du = -2; du <= 2; du++) {
        for (let dy = -2; dy <= 2; dy++) {
          const r2 = du * du + dy * dy;
          if (r2 <= 4) {
            const isTracery = du === 0 && dy === 0;
            loc.set(cu + du, roseY + dy, cv + halfR, isTracery ? stoneTrim : VoxelId.STAINED_GLASS);
          }
        }
      }
    }

    // Soaring Tapered Octagonal Slate Needle Spire!
    for (let s = 0; s < coneH; s++) {
      const t = s / Math.max(1, coneH - 1);
      const rad = Math.max(0, Math.round((halfR - 0.35) * (1 - t)));
      for (let du = -rad; du <= rad; du++) {
        for (let dv = -rad; dv <= rad; dv++) {
          // Chamfer corners on wider lower tiers for a sleek octagonal spire silhouette!
          if (rad >= 2 && Math.abs(du) === rad && Math.abs(dv) === rad) continue;
          if (rad >= 2 && Math.abs(du) < rad && Math.abs(dv) < rad) continue;
          loc.set(cu + du, topY + 1 + s, cv + dv, roofMat);
        }
      }
      // 4 Tiny Spire Dormer Lucarnes near the base of the needle spire
      if (s >= 2 && s <= 4 && rad >= 2) {
        const mat = s === 4 ? stoneTrim : VoxelId.WINDOW_LIT;
        loc.set(cu, topY + 1 + s, cv + rad + 1, mat);
        loc.set(cu, topY + 1 + s, cv - rad - 1, mat);
        loc.set(cu + rad + 1, topY + 1 + s, cv, mat);
        loc.set(cu - rad - 1, topY + 1 + s, cv, mat);
      }
    }

    // Tall Gilded Cross Finial crowning the Needle Spire!
    const crossBase = topY + 1 + coneH;
    for (let fy = 0; fy <= 4; fy++) {
      loc.set(cu, crossBase + fy, cv, VoxelId.BANNER_GOLD);
    }
    loc.set(cu - 1, crossBase + 3, cv, VoxelId.BANNER_GOLD);
    loc.set(cu + 1, crossBase + 3, cv, VoxelId.BANNER_GOLD);
    loc.set(cu, crossBase + 3, cv - 1, VoxelId.BANNER_GOLD);
    loc.set(cu, crossBase + 3, cv + 1, VoxelId.BANNER_GOLD);
  };

  // Slender Crossing Flèche Spirelet helper (used on City & Capital Cathedrals)
  const buildCrossingFleche = (height: number) => {
    const flecheBase = Math.max(naveRoofTop - 1, wallH2 + 8);
    for (let s = 0; s < height; s++) {
      const r = s < 5 ? 1 : 0;
      for (let du = -r; du <= r; du++) {
        for (let dv = -r; dv <= r; dv++) {
          const isOpenLantern = s >= 2 && s <= 3 && (du === 0 || dv === 0) && !(du === 0 && dv === 0);
          const mat = isOpenLantern ? VoxelId.WINDOW_LIT : s < 5 ? stoneTrim : roofMat;
          loc.set(loc.uMid + du, flecheBase + s, loc.vMid + dv, mat);
        }
      }
    }
    loc.set(loc.uMid, flecheBase + height, loc.vMid, VoxelId.BANNER_GOLD);
    loc.set(loc.uMid, flecheBase + height + 1, loc.vMid, VoxelId.BANNER_GOLD);
    loc.set(loc.uMid, flecheBase + height + 2, loc.vMid, VoxelId.BANNER_GOLD);
    loc.set(loc.uMid - 1, flecheBase + height + 1, loc.vMid, VoxelId.BANNER_GOLD);
    loc.set(loc.uMid + 1, flecheBase + height + 1, loc.vMid, VoxelId.BANNER_GOLD);
  };

  if (isCapital) {
    // ROYAL CAPITAL CATHEDRAL: Grand Central Portal + Massive Rose Window flanked by TWIN Belfry Spires!
    const towerR = 4;
    const leftU = 3;
    const rightU = loc.uMax - 3;
    const frontV = loc.vMax - 2;
    buildGroundUpSpireTower(leftU, frontV, towerR, towerBaseH, spireH, false, true);
    buildGroundUpSpireTower(rightU, frontV, towerR, towerBaseH, spireH, false, true);

    // Grand Central Recessed Cathedral Portal & Monumental Rose Window between the twin towers!
    const portalHalf = 3;
    const portalTop = 9;
    for (let u = loc.uMid - portalHalf; u <= loc.uMid + portalHalf; u++) {
      const drop = Math.abs(u - loc.uMid) === portalHalf ? 2 : Math.abs(u - loc.uMid) === portalHalf - 1 ? 1 : 0;
      for (let vy = 1; vy <= portalTop - drop; vy++) {
        loc.set(u, vy, loc.vMax, VoxelId.AIR);
        loc.set(u, vy, loc.vMax + 1, VoxelId.AIR);
      }
      loc.set(u, 0, loc.vMax + 1, stoneTrim);
      loc.set(u, 0, loc.vMax + 2, stoneTrim);
      loc.set(u, 0, loc.vMax + 3, stoneTrim);
    }
    loc.set(loc.uMid, portalTop + 1, loc.vMax + 2, VoxelId.LANTERN);

    const roseY = Math.min(wallH2 - 3, portalTop + 5);
    const roseR = 3;
    for (let du = -roseR; du <= roseR; du++) {
      for (let dy = -roseR; dy <= roseR; dy++) {
        if (du * du + dy * dy <= roseR * roseR + 1) {
          const isSpoke = du === 0 || dy === 0;
          loc.set(
            loc.uMid + du,
            roseY + dy,
            loc.vMax,
            isSpoke && Math.abs(du) + Math.abs(dy) === 0 ? stoneTrim : VoxelId.STAINED_GLASS
          );
        }
      }
    }

    // Soaring Central Crossing Flèche above the Transept!
    buildCrossingFleche(18);
  } else {
    // VILLAGE, TOWN & CITY CHURCH: Unmistakable Ground-to-Sky Front Westwork Bell Tower (Clocher-Porche)!
    const towerR = isCity ? 5 : 4;
    const towerCenterV = loc.vMax - towerR + 1; // projects cleanly 1 hv proud of the front nave facade!
    buildGroundUpSpireTower(loc.uMid, towerCenterV, towerR, towerBaseH, spireH, true, true);

    if (isCity) {
      buildCrossingFleche(14);
    }
  }

  return vol;
}
