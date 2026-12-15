import { CHUNK_HEIGHT, CHUNK_SIZE, SEA_LEVEL } from '../constants';
import {
  LandmarkDescriptor,
  LanternAnchor,
  MineChamberDescriptor,
  MineLayoutDescriptor,
  MineTunnelSegment,
  VoxelId,
} from '../types';
import { hash2D, hash3D } from './noise';

export interface MineTerrainSample {
  rawHeight: number;
  seaFactor: number;
  riverFactor: number;
  alpineWater?: boolean;
}

export type MineRawTerrainQuery = (x: number, z: number) => MineTerrainSample;

export interface MountainMineSiteMatch {
  x: number;
  z: number;
  baseY: number;
  dirX: number;
  dirZ: number;
  score: number;
}

const CARDINAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [1, 0],
  [-1, 0],
];

/**
 * Evaluates whether (x, z) sits at the foot of a genuine rising mountainside facing into (dirX, dirZ)
 * with an open, dry, accessible forecourt directly in front (-dirX, -dirZ).
 */
export function evaluateMountainMinePortal(
  x: number,
  z: number,
  queryRaw: MineRawTerrainQuery
): MountainMineSiteMatch | null {
  const center = queryRaw(x, z);
  if (center.seaFactor >= 0.16 || center.riverFactor >= 0.32 || center.alpineWater) return null;
  const baseY = Math.round(center.rawHeight);
  if (baseY < SEA_LEVEL + 6 || baseY > CHUNK_HEIGHT - 36) return null;

  let best: MountainMineSiteMatch | null = null;

  for (let d = 0; d < CARDINAL_DIRS.length; d++) {
    const dirX = CARDINAL_DIRS[d][0];
    const dirZ = CARDINAL_DIRS[d][1];
    const perpX = -dirZ;
    const perpZ = dirX;

    // 1. Verify an accessible, dry forecourt in front of the portal (-dir)
    const f6 = queryRaw(x - dirX * 6, z - dirZ * 6);
    const f11 = queryRaw(x - dirX * 11, z - dirZ * 11);
    const fL = queryRaw(x - dirX * 7 - perpX * 5, z - dirZ * 7 - perpZ * 5);
    const fR = queryRaw(x - dirX * 7 + perpX * 5, z - dirZ * 7 + perpZ * 5);
    if (
      f6.seaFactor >= 0.2 ||
      f11.seaFactor >= 0.25 ||
      f6.alpineWater ||
      f11.alpineWater ||
      f6.rawHeight < SEA_LEVEL + 2 ||
      f11.rawHeight < SEA_LEVEL + 1.5
    ) {
      continue;
    }
    // Portal must open outward into lower/level ground — never facing into another cliff wall!
    if (f6.rawHeight > baseY + 3.5 || f11.rawHeight > baseY + 5.5) continue;
    // Also avoid a sheer abyss right outside the portal step
    if (f6.rawHeight < baseY - 6.5 || f11.rawHeight < baseY - 10.5) continue;

    // 2. Verify a massive, continuous natural mountain slope rising immediately behind (+dir)
    const in10 = queryRaw(x + dirX * 10, z + dirZ * 10);
    const in18 = queryRaw(x + dirX * 18, z + dirZ * 18);
    const in28 = queryRaw(x + dirX * 28, z + dirZ * 28);
    const in42 = queryRaw(x + dirX * 42, z + dirZ * 42);
    const in58 = queryRaw(x + dirX * 58, z + dirZ * 58);

    const rise10 = in10.rawHeight - baseY;
    const rise18 = in18.rawHeight - baseY;
    const rise28 = in28.rawHeight - baseY;
    const rise42 = in42.rawHeight - baseY;
    const rise58 = in58.rawHeight - baseY;

    if (rise10 < 3.8 || rise18 < 7.8 || rise28 < 11.5 || rise42 < 12.5) {
      continue;
    }

    // 3. Check lateral shoulders behind the portal so the mine enters a broad mountain face, not a thin spire
    const s18L = queryRaw(x + dirX * 18 - perpX * 7, z + dirZ * 18 - perpZ * 7);
    const s18R = queryRaw(x + dirX * 18 + perpX * 7, z + dirZ * 18 + perpZ * 7);
    const s32L = queryRaw(x + dirX * 32 - perpX * 12, z + dirZ * 32 - perpZ * 12);
    const s32R = queryRaw(x + dirX * 32 + perpX * 12, z + dirZ * 32 + perpZ * 12);
    if (s18L.rawHeight < baseY + 5.5 || s18R.rawHeight < baseY + 5.5) continue;
    if (s32L.rawHeight < baseY + 7.5 || s32R.rawHeight < baseY + 7.5) continue;

    // Avoid alpine lakes perched directly over the shallow entry roof
    if (in10.alpineWater || in18.alpineWater) continue;

    // Score favors crisp steep cliff face right behind the portal + massive mountain depth + gentle forecourt
    const forecourtFlatness =
      Math.max(0, 1 - Math.abs(f6.rawHeight - baseY) / 5) +
      Math.max(0, 1 - Math.abs(fL.rawHeight - fR.rawHeight) / 6);
    const cliffStrength =
      Math.min(18, rise10) * 1.4 +
      Math.min(28, rise18) * 1.1 +
      Math.min(38, rise28) * 0.8 +
      Math.min(44, rise42) * 0.6 +
      Math.min(44, Math.max(0, rise58)) * 0.45;
    const score = cliffStrength + forecourtFlatness * 6;

    if (!best || score > best.score) {
      best = { x, z, baseY, dirX, dirZ, score };
    }
  }

  return best;
}

/**
 * Searches a compact neighborhood around a mountain candidate to snap the mine portal
 * cleanly onto the exact foot of a rising mountainside cliff.
 */
export function snapCandidateToMountainFace(
  cx: number,
  cz: number,
  queryRaw: MineRawTerrainQuery
): MountainMineSiteMatch | null {
  let best = evaluateMountainMinePortal(cx, cz, queryRaw);

  const offsets = [-26, -16, -8, 8, 16, 26];
  for (let i = 0; i < offsets.length; i++) {
    const ox = offsets[i];
    const m1 = evaluateMountainMinePortal(cx + ox, cz, queryRaw);
    if (m1 && (!best || m1.score > best.score)) best = m1;
    const m2 = evaluateMountainMinePortal(cx, cz + ox, queryRaw);
    if (m2 && (!best || m2.score > best.score)) best = m2;
  }
  const diags = [
    [-18, -18],
    [18, -18],
    [-18, 18],
    [18, 18],
  ];
  for (let i = 0; i < diags.length; i++) {
    const m = evaluateMountainMinePortal(cx + diags[i][0], cz + diags[i][1], queryRaw);
    if (m && (!best || m.score > best.score)) best = m;
  }

  return best;
}

/**
 * Computes directional forecourt-only terrain flattening for a mountain-backed mine:
 * flattens ONLY the open workyard in front of the portal while leaving the natural
 * mountain cliff behind (into > 1) 100% untouched!
 */
export function sampleMineForecourtBlend(
  x: number,
  z: number,
  lm: LandmarkDescriptor
): number {
  const layout = lm.mineLayout;
  if (!layout) return 0;

  const dx = x - lm.centerX;
  const dz = z - lm.centerZ;
  const into = dx * layout.dirX + dz * layout.dirZ;
  const lat = Math.abs(-dx * layout.dirZ + dz * layout.dirX);

  // Never flatten the mountain rising behind the portal!
  if (into > 2.2 || into < -22 || lat > 18) return 0;

  // Forecourt yard centered at into = -6.5 (open terrace leading up to the mine mouth at into = 0)
  const yardCenterInto = -6.5;
  const distFromYard = Math.hypot((into - yardCenterInto) * 0.9, lat * 0.95);
  if (distFromYard >= 15.5) return 0;

  let b = 1 - smoothstepLocal(7.5, 15.5, distFromYard);
  // Crisp transition at the rock face (into = -1 -> +2) so the mountain cliff rises immediately behind the portal
  if (into > -1.2) {
    b *= 1 - smoothstepLocal(-1.2, 2.0, into);
  }
  return b;
}

function smoothstepLocal(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates a deep, multi-branch, walkable underground mine network embedded inside
 * the real mountain behind (centerX, baseY, centerZ), complete with rail galleries,
 * timbered junction hall, side ore drifts, ore vaults, and a natural cavern breach!
 */
export function buildMountainMinePlan(
  centerX: number,
  baseY: number,
  centerZ: number,
  dirX: number,
  dirZ: number,
  seed: number,
  queryRaw: MineRawTerrainQuery
): { layout: MineLayoutDescriptor; lanterns: LanternAnchor[] } {
  const perpX = -dirZ;
  const perpZ = dirX;

  const tunnels: MineTunnelSegment[] = [];
  const chambers: MineChamberDescriptor[] = [];
  const mineCarts: Array<{ x: number; y: number; z: number }> = [];
  const lanterns: LanternAnchor[] = [];

  const toWorld = (into: number, lat: number): [number, number] => [
    Math.round(centerX + dirX * into + perpX * lat),
    Math.round(centerZ + dirZ * into + perpZ * lat),
  ];

  const MIN_MINE_FLOOR_Y = SEA_LEVEL + 2;

  // Checks that the real mountain rock roof stays safely above a gallery point
  const hasRockCover = (wx: number, wz: number, floorY: number, minCover = 7): boolean => {
    if (floorY < MIN_MINE_FLOOR_Y) return false;
    const q = queryRaw(wx, wz);
    if (q.seaFactor >= 0.35 || q.alpineWater) return false;
    return q.rawHeight >= floorY + minCover;
  };

  // Determine how far straight into the mountain solid rock cover holds
  const measureSafeRun = (
    startX: number,
    startZ: number,
    stepDirX: number,
    stepDirZ: number,
    startY: number,
    dropPerStep: number,
    maxDist: number,
    minCover = 7
  ): number => {
    let safe = 0;
    for (let d = 4; d <= maxDist; d += 4) {
      const wx = Math.round(startX + stepDirX * d);
      const wz = Math.round(startZ + stepDirZ * d);
      const fy = Math.max(MIN_MINE_FLOOR_Y, Math.round(startY - d * dropPerStep));
      if (!hasRockCover(wx, wz, fy, minCover)) break;
      safe = d;
    }
    return safe;
  };

  // 1. Exterior Forecourt Spur -> Grand Main Adit -> Central Junction Hall
  const r1 = hash2D(centerX * 3, centerZ * 5, seed + 6101);
  const r2 = hash2D(centerX * 7, centerZ * 11, seed + 6131);
  const r3 = hash2D(centerX * 13, centerZ * 17, seed + 6163);

  const maxMainSafe = measureSafeRun(centerX, centerZ, dirX, dirZ, baseY, 0.14, 78, 7);
  const junctionDist = Math.max(24, Math.min(36, Math.round(maxMainSafe * 0.52)));
  const levelLeadDist = 12; // Flat 12m entry hall before the gentle rail ramp begins
  const junctionDrop = Math.min(
    Math.max(2, Math.floor((junctionDist - levelLeadDist) / 4)),
    Math.max(0, baseY - (MIN_MINE_FLOOR_Y + 4))
  );
  const junctionY = Math.max(MIN_MINE_FLOOR_Y, baseY - junctionDrop);
  const [juncX, juncZ] = toWorld(junctionDist, 0);

  // Exterior forecourt spur + level portal entry (into = -9 -> levelLeadDist)
  const [extX, extZ] = toWorld(-9, 0);
  const [leadX, leadZ] = toWorld(levelLeadDist, 0);
  tunnels.push({
    ax: extX,
    ay: baseY,
    az: extZ,
    bx: leadX,
    by: baseY,
    bz: leadZ,
    halfWidth: 2,
    height: 5,
    hasRails: true,
    hasSupports: true,
    isMainAdit: true,
  });

  // Gently descending main haulage ramp (levelLeadDist -> junctionDist)
  tunnels.push({
    ax: leadX,
    ay: baseY,
    az: leadZ,
    bx: juncX,
    by: junctionY,
    bz: juncZ,
    halfWidth: 2,
    height: 5,
    hasRails: true,
    hasSupports: true,
    isMainAdit: true,
  });

  // Portal & forecourt lanterns + exterior loaded ore minecart
  const [pLanLX, pLanLZ] = toWorld(-1, -2);
  const [pLanRX, pLanRZ] = toWorld(-1, 2);
  lanterns.push(
    { x: pLanLX, y: baseY + 4, z: pLanLZ, kind: 'lantern' },
    { x: pLanRX, y: baseY + 4, z: pLanRZ, kind: 'lantern' }
  );
  // Warm ambient wall torch sconces greeting explorers right inside the mountain mouth
  const [entTorchLX, entTorchLZ] = toWorld(1, -1);
  const [entTorchRX, entTorchRZ] = toWorld(1, 1);
  lanterns.push(
    { x: entTorchLX, y: baseY + 3, z: entTorchLZ, kind: 'torch' },
    { x: entTorchRX, y: baseY + 3, z: entTorchRZ, kind: 'torch' }
  );
  const [extCartX, extCartZ] = toWorld(-7, 0);
  mineCarts.push({ x: extCartX, y: baseY + 1, z: extCartZ });

  // Helper: register evenly spaced flickering torch sconce point-light anchors along an interior tunnel
  const registerTunnelTorchAnchors = (seg: MineTunnelSegment) => {
    const sdx = seg.bx - seg.ax;
    const sdz = seg.bz - seg.az;
    const steps = Math.max(Math.abs(sdx), Math.abs(sdz));
    if (steps < 6) return;
    const stepX = Math.sign(sdx);
    const stepZ = Math.sign(sdz);
    const tPerpX = -stepZ;
    const tPerpZ = stepX;
    for (let s = 5; s < steps - 2; s += 10) {
      const tx = seg.ax + stepX * s;
      const tz = seg.az + stepZ * s;
      const sliceInto = (tx - centerX) * dirX + (tz - centerZ) * dirZ;
      if (seg.isMainAdit && sliceInto < 2) continue;
      const ty = Math.round(seg.ay + ((seg.by - seg.ay) * s) / steps);
      const side = ((s / 5) & 1) === 0 ? -1 : 1;
      lanterns.push({
        x: tx + tPerpX * (side * (seg.halfWidth - 1)),
        y: ty + 3,
        z: tz + tPerpZ * (side * (seg.halfWidth - 1)),
        kind: 'torch',
      });
    }
  };

  registerTunnelTorchAnchors(tunnels[0]);
  registerTunnelTorchAnchors(tunnels[1]);

  // Central Timbered Junction Hall
  chambers.push({
    x: juncX,
    y: junctionY,
    z: juncZ,
    rx: 6,
    ry: 5,
    rz: 6,
    kind: 'junction',
  });
  lanterns.push(
    { x: juncX, y: junctionY + 5, z: juncZ, kind: 'lantern' },
    { x: juncX - 2, y: junctionY + 3, z: juncZ - 3, kind: 'torch' },
    { x: juncX + 2, y: junctionY + 3, z: juncZ + 3, kind: 'torch' }
  );

  // 2. Deep Main Haulage Continuation -> Natural Subterranean Crystal Cavern Breach!
  const remainingFwd = Math.max(
    18,
    Math.min(34, measureSafeRun(juncX, juncZ, dirX, dirZ, junctionY, 0.16, 38, 7))
  );
  const deepDrop = Math.min(
    Math.max(3, Math.floor(remainingFwd / 4)),
    Math.max(0, junctionY - (MIN_MINE_FLOOR_Y + 2))
  );
  const deepY = Math.max(MIN_MINE_FLOOR_Y, junctionY - deepDrop);
  const [cavX, cavZ] = toWorld(junctionDist + remainingFwd, 0);

  const deepSeg: MineTunnelSegment = {
    ax: juncX,
    ay: junctionY,
    az: juncZ,
    bx: cavX,
    by: deepY,
    bz: cavZ,
    halfWidth: 2,
    height: 5,
    hasRails: true,
    hasSupports: true,
  };
  tunnels.push(deepSeg);
  registerTunnelTorchAnchors(deepSeg);

  // Dramatic Natural Cavern Breach at the end of the deep drift!
  const cavRx = 10 + Math.floor(r1 * 4);
  const cavRy = 7 + Math.floor(r2 * 3);
  const cavRz = 10 + Math.floor(r3 * 4);
  const cavCenterX = cavX + dirX * 5;
  const cavCenterY = Math.max(MIN_MINE_FLOOR_Y, deepY - 1);
  const cavCenterZ = cavZ + dirZ * 5;
  chambers.push({
    x: cavCenterX,
    y: cavCenterY,
    z: cavCenterZ,
    rx: cavRx,
    ry: cavRy,
    rz: cavRz,
    kind: 'natural_cavern_breach',
  });
  // Twin bioluminescent crystal glow anchors (azure & amethyst) bathing the cavern breach!
  lanterns.push(
    {
      x: cavCenterX + perpX * Math.round(cavRx * 0.45),
      y: cavCenterY + 3,
      z: cavCenterZ + perpZ * Math.round(cavRz * 0.45),
      kind: 'crystal_cyan',
    },
    {
      x: cavCenterX - perpX * Math.round(cavRx * 0.45) + dirX * 3,
      y: cavCenterY + 3,
      z: cavCenterZ - perpZ * Math.round(cavRz * 0.45) + dirZ * 3,
      kind: 'crystal_amethyst',
    }
  );

  // 3. Left & Right Side Ore Galleries (branching off the Junction Hall)
  for (const side of [-1, 1] as const) {
    const sDirX = perpX * side;
    const sDirZ = perpZ * side;
    const safeLat = measureSafeRun(juncX, juncZ, sDirX, sDirZ, junctionY, 0.08, 30, 7);
    const branchLen = Math.max(14, Math.min(28, safeLat));
    if (branchLen < 12) continue;

    const bDrop = Math.min(Math.floor(branchLen / 7), Math.max(0, junctionY - (MIN_MINE_FLOOR_Y + 1)));
    const elbowY = Math.max(MIN_MINE_FLOOR_Y, junctionY - bDrop);
    const elbowX = Math.round(juncX + sDirX * branchLen);
    const elbowZ = Math.round(juncZ + sDirZ * branchLen);

    const sideSeg: MineTunnelSegment = {
      ax: juncX,
      ay: junctionY,
      az: juncZ,
      bx: elbowX,
      by: elbowY,
      bz: elbowZ,
      halfWidth: 2,
      height: 4,
      hasRails: true,
      hasSupports: true,
    };
    tunnels.push(sideSeg);
    registerTunnelTorchAnchors(sideSeg);

    // Park a minecart partway down the side drift or at the elbow
    mineCarts.push({
      x: Math.round(elbowX - sDirX * 3),
      y: elbowY + 1,
      z: Math.round(elbowZ - sDirZ * 3),
    });

    // Secondary L-turn deeper into the mountain to an Ore Vault (or second cavern breach!)
    const turnSafe = measureSafeRun(elbowX, elbowZ, dirX, dirZ, elbowY, 0.12, 24, 7);
    if (turnSafe >= 12) {
      const turnLen = Math.min(22, turnSafe);
      const endDrop = Math.min(Math.floor(turnLen / 5), Math.max(0, elbowY - MIN_MINE_FLOOR_Y));
      const endY = Math.max(MIN_MINE_FLOOR_Y, elbowY - endDrop);
      const endX = Math.round(elbowX + dirX * turnLen);
      const endZ = Math.round(elbowZ + dirZ * turnLen);

      const turnSeg: MineTunnelSegment = {
        ax: elbowX,
        ay: elbowY,
        az: elbowZ,
        bx: endX,
        by: endY,
        bz: endZ,
        halfWidth: 2,
        height: 4,
        hasRails: true,
        hasSupports: true,
      };
      tunnels.push(turnSeg);
      registerTunnelTorchAnchors(turnSeg);

      const isSecondCavern = side === 1 && r2 > 0.42 && endY <= baseY - 4;
      chambers.push({
        x: endX + dirX * 2,
        y: isSecondCavern ? Math.max(MIN_MINE_FLOOR_Y, endY - 1) : endY,
        z: endZ + dirZ * 2,
        rx: isSecondCavern ? 8 : 5,
        ry: isSecondCavern ? 7 : 4,
        rz: isSecondCavern ? 8 : 5,
        kind: isSecondCavern ? 'natural_cavern_breach' : 'ore_vault',
      });
      if (isSecondCavern) {
        lanterns.push(
          { x: endX + dirX * 2, y: endY + 2, z: endZ + dirZ * 2, kind: 'crystal_amethyst' },
          { x: endX - dirX * 2, y: endY + 3, z: endZ - dirZ * 2, kind: 'torch' }
        );
      } else {
        lanterns.push(
          { x: endX, y: endY + 3, z: endZ, kind: 'torch' },
          {
            x: endX - 2,
            y: endY + 2,
            z: endZ - 2,
            kind: side < 0 ? 'crystal_cyan' : 'crystal_amethyst',
          }
        );
      }
    } else {
      // Terminate the side drift directly in a rich gleaming Ore Vault
      chambers.push({
        x: elbowX,
        y: elbowY,
        z: elbowZ,
        rx: 5,
        ry: 4,
        rz: 5,
        kind: 'ore_vault',
      });
      lanterns.push(
        { x: elbowX, y: elbowY + 3, z: elbowZ, kind: 'torch' },
        {
          x: elbowX - 2,
          y: elbowY + 2,
          z: elbowZ - 2,
          kind: side < 0 ? 'crystal_cyan' : 'crystal_amethyst',
        }
      );
    }
  }

  // 4. Compute exact horizontal bounding box + minY for fast chunk culling & natural cave linking
  let minX = centerX - 18;
  let maxX = centerX + 18;
  let minZ = centerZ - 18;
  let maxZ = centerZ + 18;
  let minY = baseY;

  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    const pad = t.halfWidth + 4;
    if (t.ax - pad < minX) minX = t.ax - pad;
    if (t.ax + pad > maxX) maxX = t.ax + pad;
    if (t.bx - pad < minX) minX = t.bx - pad;
    if (t.bx + pad > maxX) maxX = t.bx + pad;
    if (t.az - pad < minZ) minZ = t.az - pad;
    if (t.az + pad > maxZ) maxZ = t.az + pad;
    if (t.bz - pad < minZ) minZ = t.bz - pad;
    if (t.bz + pad > maxZ) maxZ = t.bz + pad;
    if (t.ay < minY) minY = t.ay;
    if (t.by < minY) minY = t.by;
  }
  for (let i = 0; i < chambers.length; i++) {
    const ch = chambers[i];
    if (ch.x - ch.rx - 4 < minX) minX = ch.x - ch.rx - 4;
    if (ch.x + ch.rx + 4 > maxX) maxX = ch.x + ch.rx + 4;
    if (ch.z - ch.rz - 4 < minZ) minZ = ch.z - ch.rz - 4;
    if (ch.z + ch.rz + 4 > maxZ) maxZ = ch.z + ch.rz + 4;
    if (ch.y - 3 < minY) minY = ch.y - 3;
  }

  return {
    layout: {
      dirX,
      dirZ,
      minX: Math.floor(minX),
      maxX: Math.ceil(maxX),
      minZ: Math.floor(minZ),
      maxZ: Math.ceil(maxZ),
      minY,
      tunnels,
      chambers,
      mineCarts,
    },
    lanterns,
  };
}

/**
 * Stamps the mountain-backed portal, forecourt workyard, vaulted underground galleries,
 * timber shoring frames, continuous iron rails, trestle bridges over natural caves,
 * ore vaults, parked ore minecarts, and natural cavern breaches into a terrain chunk!
 */
export function stampMountainMineIntoChunk(
  lm: LandmarkDescriptor,
  chunkBaseX: number,
  chunkBaseZ: number,
  seed: number,
  place: (wx: number, y: number, wz: number, id: VoxelId, tintByte?: number) => void,
  getExisting?: (wx: number, y: number, wz: number) => VoxelId
): void {
  const layout = lm.mineLayout;
  if (!layout) return;

  const chunkMaxX = chunkBaseX + CHUNK_SIZE - 1;
  const chunkMaxZ = chunkBaseZ + CHUNK_SIZE - 1;
  if (
    layout.maxX < chunkBaseX ||
    layout.minX > chunkMaxX ||
    layout.maxZ < chunkBaseZ ||
    layout.minZ > chunkMaxZ
  ) {
    return;
  }

  const cx = lm.centerX;
  const cz = lm.centerZ;
  const y0 = lm.baseY;
  const dirX = layout.dirX;
  const dirZ = layout.dirZ;
  const perpX = -dirZ;
  const perpZ = dirX;

  const inChunk = (wx: number, wz: number): boolean =>
    wx >= chunkBaseX && wx <= chunkMaxX && wz >= chunkBaseZ && wz <= chunkMaxZ;

  const setW = (wx: number, y: number, wz: number, id: VoxelId, tint = 0) => {
    if (y < 1 || y >= CHUNK_HEIGHT - 1 || !inChunk(wx, wz)) return;
    place(wx, y, wz, id, tint);
  };

  const setLocal = (into: number, dy: number, lat: number, id: VoxelId, tint = 0) => {
    const wx = cx + dirX * into + perpX * lat;
    const wz = cz + dirZ * into + perpZ * lat;
    setW(wx, y0 + dy, wz, id, tint);
  };

  const readExisting = (wx: number, y: number, wz: number): VoxelId => {
    if (!getExisting || y < 1 || y >= CHUNK_HEIGHT - 1 || !inChunk(wx, wz)) {
      return VoxelId.STONE;
    }
    return getExisting(wx, y, wz);
  };

  // Helper: place solid floor — automatically constructs a plank trestle bridge with timber stilts
  // whenever a mine gallery crosses right over an intersecting natural cave chasm!
  const placeWalkableFloor = (wx: number, floorY: number, wz: number, isRailCenter: boolean) => {
    if (!inChunk(wx, wz) || floorY < 2) return;
    const below1 = readExisting(wx, floorY - 1, wz);
    const below2 = readExisting(wx, floorY - 2, wz);
    const overCaveChasm = below1 === VoxelId.AIR || below2 === VoxelId.AIR;

    if (overCaveChasm) {
      setW(wx, floorY, wz, VoxelId.PLANK);
      // Periodic dark timber trestle stilts descending down into the natural cave floor below!
      if ((((wx + wz) & 3) === 0) && !isRailCenter) {
        for (let py = floorY - 1; py >= Math.max(2, floorY - 14); py--) {
          const cur = readExisting(wx, py, wz);
          if (cur !== VoxelId.AIR && cur !== VoxelId.WATER) break;
          setW(wx, py, wz, VoxelId.TIMBER_DARK);
        }
      }
    } else {
      const r = hash2D(wx, wz, seed + 6401);
      setW(
        wx,
        floorY,
        wz,
        isRailCenter
          ? r > 0.45
            ? VoxelId.PATH_GRAVEL
            : VoxelId.COBBLE
          : r > 0.65
            ? VoxelId.COBBLE
            : r > 0.3
              ? VoxelId.ROCKY_SCREE
              : VoxelId.STONE
      );
    }
  };

  // =========================================================================
  // PASS 1: Forecourt Terrace & Retaining Portal Buttresses (only around mouth)
  // =========================================================================
  const forecourtNear =
    cx + 16 >= chunkBaseX &&
    cx - 16 <= chunkMaxX &&
    cz + 16 >= chunkBaseZ &&
    cz - 16 <= chunkMaxZ;

  if (forecourtNear) {
    // 1a. Walkable rocky forecourt terrace in front of portal (into = -11..-1, lat = -8..8)
    for (let into = -11; into <= -1; into++) {
      for (let lat = -8; lat <= 8; lat++) {
        const distYard = Math.hypot((into + 6) * 0.85, lat * 0.95);
        if (distYard > 8.6) continue;
        const wx = cx + dirX * into + perpX * lat;
        const wz = cz + dirZ * into + perpZ * lat;
        if (!inChunk(wx, wz)) continue;

        // Solid retaining base down 5 blocks so the yard never floats on steep slopes
        for (let dy = -5; dy <= -1; dy++) {
          setW(wx, y0 + dy, wz, dy === -1 ? VoxelId.CLIFF_STONE : VoxelId.STONE);
        }
        const h = hash2D(wx, wz, seed + 6211);
        const topVox =
          Math.abs(lat) <= 1
            ? VoxelId.PATH_GRAVEL
            : h > 0.58
              ? VoxelId.ROCKY_SCREE
              : h > 0.25
                ? VoxelId.COBBLE
                : VoxelId.STONE;
        setW(wx, y0, wz, topVox);

        // Clear air above the open forecourt terrace (not into the cliff!)
        for (let dy = 1; dy <= 11; dy++) {
          setW(wx, y0 + dy, wz, VoxelId.AIR);
        }
      }
    }

    // 1b. Stone-brick & cliff-stone retaining portal headwall seamlessly embedded into the mountain face
    for (let into = -1; into <= 3; into++) {
      for (let lat = -5; lat <= 5; lat++) {
        const absLat = Math.abs(lat);
        const maxWallH =
          absLat <= 3
            ? into <= 0
              ? 7
              : 8
            : absLat === 4
              ? 6
              : 4;
        for (let dy = -3; dy <= maxWallH; dy++) {
          // Leave the 5x5 portal tunnel mouth clear for Pass 2
          if (absLat <= 2 && dy >= 1 && dy <= 5) continue;
          const isTrim =
            into === -1 &&
            ((absLat === 3 && dy >= 0 && dy <= 6) || (absLat <= 3 && dy === 6));
          setLocal(
            into,
            dy,
            lat,
            isTrim ? VoxelId.STONE_BRICK : dy >= 6 ? VoxelId.CLIFF_STONE : VoxelId.STONE
          );
        }
      }
    }

    // 1c. Exterior Workyard Details: Ore Loading Chute, Log Stacks, Anvil, Lantern Posts, Rail Bumper
    // Left side timber supply stack & miner's shelter posts
    for (let into = -6; into <= -4; into++) {
      for (let lat = -6; lat <= -4; lat++) {
        setLocal(into, 1, lat, VoxelId.LOG_STACK);
      }
    }
    setLocal(-5, 2, -5, VoxelId.LOG_STACK);
    // Right side smithy anvil, ore stockpile & tool bench
    setLocal(-4, 1, 4, VoxelId.ANVIL_IRON);
    setLocal(-5, 1, 5, VoxelId.ORE_IRON);
    setLocal(-6, 1, 5, VoxelId.ORE_GOLD);
    setLocal(-5, 2, 5, VoxelId.ORE_IRON);
    setLocal(-5, 1, 4, VoxelId.TABLE_WOOD);

    // Twin tall forecourt lantern posts framing the approach
    for (const side of [-1, 1] as const) {
      for (let dy = 1; dy <= 4; dy++) {
        setLocal(-8, dy, side * 3, VoxelId.TIMBER_DARK);
      }
      setLocal(-8, 5, side * 3, VoxelId.LANTERN);
    }

    // Heavy timber end-of-track rail bumper at the outer end of the forecourt rail spur (into = -10)
    setLocal(-10, 1, -1, VoxelId.TIMBER_DARK);
    setLocal(-10, 1, 0, VoxelId.TIMBER_DARK);
    setLocal(-10, 1, 1, VoxelId.TIMBER_DARK);
  }

  // =========================================================================
  // PASS 2: Carve All Underground Chambers (Junction, Ore Vaults & Natural Cavern Breaches)
  // =========================================================================
  for (let i = 0; i < layout.chambers.length; i++) {
    const ch = layout.chambers[i];
    if (
      ch.x + ch.rx + 3 < chunkBaseX ||
      ch.x - ch.rx - 3 > chunkMaxX ||
      ch.z + ch.rz + 3 < chunkBaseZ ||
      ch.z - ch.rz - 3 > chunkMaxZ
    ) {
      continue;
    }

    const minWX = Math.max(chunkBaseX, ch.x - ch.rx - 2);
    const maxWX = Math.min(chunkMaxX, ch.x + ch.rx + 2);
    const minWZ = Math.max(chunkBaseZ, ch.z - ch.rz - 2);
    const maxWZ = Math.min(chunkMaxZ, ch.z + ch.rz + 2);

    if (ch.kind === 'natural_cavern_breach') {
      // Organic irregular subterranean crystal grotto with stalactites, glowing moss & underground spring pool!
      const poolY = Math.max(6, ch.y - 1);
      for (let wx = minWX; wx <= maxWX; wx++) {
        for (let wz = minWZ; wz <= maxWZ; wz++) {
          const ndx = (wx - ch.x) / ch.rx;
          const ndz = (wz - ch.z) / ch.rz;
          const rHorizSq = ndx * ndx + ndz * ndz;
          const wallPerturb = (hash2D(wx * 2, wz * 2, seed + 6511) - 0.5) * 0.24;
          if (rHorizSq > 1.12 + wallPerturb) continue;

          const domeFrac = Math.sqrt(Math.max(0, 1.05 + wallPerturb - rHorizSq));
          const ceilY = Math.min(CHUNK_HEIGHT - 8, ch.y + Math.max(3, Math.round(domeFrac * ch.ry)));
          const floorDip = rHorizSq < 0.45 ? -2 : rHorizSq < 0.72 ? -1 : 0;
          const floorY = Math.max(5, ch.y + floorDip);

          // Solid cavern basin floor (keeps underground spring water neatly contained)
          setW(wx, floorY - 1, wz, VoxelId.DARK_SLATE);
          setW(wx, floorY, wz, floorDip < 0 ? VoxelId.DARK_SLATE : VoxelId.STONE);

          // Carve spacious irregular cavern dome
          for (let y = floorY + 1; y <= ceilY; y++) {
            setW(wx, y, wz, y <= poolY && floorDip < 0 ? VoxelId.WATER : VoxelId.AIR);
          }

          // Coherent spatial crystal vein hue selector (azure cyan + mystical amethyst clusters!)
          const crystHueWave = Math.sin(wx * 0.21 + wz * 0.18 + (seed & 1023));
          const crystalMat = crystHueWave > 0.12 ? VoxelId.CRYSTAL_AMETHYST : VoxelId.CRYSTAL;

          // Stalactites & hanging glowing crystal formations descending from upper cavern ceiling
          const colRoll = hash2D(wx + 19, wz - 23, seed + 6553);
          if (rHorizSq < 0.82 && ceilY - floorY >= 5) {
            if (colRoll > 0.925 && ceilY - floorY >= 6) {
              const stalLen = 1 + Math.floor((colRoll - 0.925) * 36);
              for (let s = 0; s < stalLen && ceilY - s > floorY + 3; s++) {
                setW(wx, ceilY - s, wz, VoxelId.CLIFF_STONE);
              }
            } else if (colRoll > 0.875 && colRoll <= 0.925) {
              // Hanging glowing crystal stalactite cluster on cavern roof!
              setW(wx, ceilY, wz, crystalMat);
            }
          }

          // Glowing moss, multi-shard azure/amethyst crystal clusters & spires around the cavern rim!
          if (floorDip >= 0 && rHorizSq > 0.24 && rHorizSq < 0.96) {
            const decoRoll = hash3D(wx, floorY, wz, seed + 6581);
            if (decoRoll > 0.91) {
              setW(wx, floorY + 1, wz, crystalMat);
              if (decoRoll > 0.962 && ceilY - floorY >= 4) {
                setW(wx, floorY + 2, wz, crystalMat);
              }
            } else if (decoRoll > 0.82) {
              setW(wx, floorY, wz, VoxelId.GLOW_MOSS);
            } else if (decoRoll < 0.04) {
              setW(wx, floorY + 1, wz, VoxelId.CLIFF_STONE);
              setW(wx, floorY + 2, wz, VoxelId.CLIFF_STONE);
            }
          }

          // Wall-protruding crystal spurs inside the cavern perimeter + rich gold/iron ore seams in outer rock
          if (rHorizSq >= 0.76 && rHorizSq <= 0.94) {
            const wallCrystY = floorY + 2 + Math.floor(hash2D(wx - 7, wz + 13, seed + 6599) * Math.max(1, ceilY - floorY - 3));
            if (wallCrystY < ceilY && hash3D(wx, wallCrystY, wz, seed + 6601) > 0.90) {
              setW(wx, wallCrystY, wz, crystalMat);
            }
          }
          if (rHorizSq >= 0.86 && rHorizSq <= 1.12 + wallPerturb) {
            for (let y = floorY + 1; y <= ceilY - 1; y++) {
              const oreRoll = hash3D(wx, y, wz, seed + 6607);
              if (oreRoll > 0.90) setW(wx, y, wz, VoxelId.ORE_GOLD);
              else if (oreRoll > 0.83) setW(wx, y, wz, VoxelId.ORE_IRON);
            }
          }
        }
      }
    } else {
      // Structured Timbered Junction Hall or Gleaming Ore Vault
      const rx = ch.rx;
      const rz = ch.rz;
      const ry = ch.ry;
      for (let wx = minWX; wx <= maxWX; wx++) {
        for (let wz = minWZ; wz <= maxWZ; wz++) {
          const adx = Math.abs(wx - ch.x);
          const adz = Math.abs(wz - ch.z);
          if (adx > rx + 1 || adz > rz + 1) continue;

          // Chamfer outer corners for an octagonal rock-hewn hall
          const isOuterWall = adx === rx + 1 || adz === rz + 1 || adx + adz > rx + rz - 1;
          if (isOuterWall) {
            if (adx + adz <= rx + rz + 1) {
              for (let dy = 1; dy <= ry; dy++) {
                const oreRoll = hash3D(wx, ch.y + dy, wz, seed + 6659);
                if (ch.kind === 'ore_vault') {
                  if (oreRoll > 0.84) setW(wx, ch.y + dy, wz, VoxelId.ORE_GOLD);
                  else if (oreRoll > 0.68) setW(wx, ch.y + dy, wz, VoxelId.ORE_IRON);
                } else if (oreRoll > 0.93) {
                  setW(wx, ch.y + dy, wz, VoxelId.ORE_IRON);
                }
              }
            }
            continue;
          }

          placeWalkableFloor(wx, ch.y, wz, adx === 0 || adz === 0);
          const localCeil = adx === rx || adz === rz ? ry - 1 : ry;
          for (let dy = 1; dy <= localCeil; dy++) {
            setW(wx, ch.y + dy, wz, VoxelId.AIR);
          }

          // Structural timber pillars & crossbeams in the Junction Hall
          if (ch.kind === 'junction') {
            if (adx === 3 && adz === 3) {
              for (let dy = 1; dy <= ry; dy++) {
                setW(wx, ch.y + dy, wz, VoxelId.TIMBER_DARK);
              }
            } else if ((adx === 3 && adz <= 3) || (adz === 3 && adx <= 3)) {
              setW(wx, ch.y + ry, wz, VoxelId.TIMBER_DARK);
            }
          }
        }
      }

      // Junction furnishings: workbench, anvil, ore crates, pillar wall torch sconces & center lantern
      if (ch.kind === 'junction') {
        setW(ch.x + 4, ch.y + 1, ch.z + 2, VoxelId.ANVIL_IRON);
        setW(ch.x + 4, ch.y + 1, ch.z - 2, VoxelId.LOG_STACK);
        setW(ch.x - 4, ch.y + 1, ch.z + 2, VoxelId.TABLE_WOOD);
        setW(ch.x - 4, ch.y + 1, ch.z - 2, VoxelId.ORE_GOLD);
        setW(ch.x, ch.y + ry, ch.z, VoxelId.TIMBER_DARK);
        setW(ch.x, ch.y + ry - 1, ch.z, VoxelId.LANTERN);
        // Ambient wrought-iron torch sconces mounted on the inner face of all 4 timber pillars!
        setW(ch.x - 2, ch.y + 3, ch.z - 3, VoxelId.TORCH_SCONCE);
        setW(ch.x + 2, ch.y + 3, ch.z - 3, VoxelId.TORCH_SCONCE);
        setW(ch.x - 2, ch.y + 3, ch.z + 3, VoxelId.TORCH_SCONCE);
        setW(ch.x + 2, ch.y + 3, ch.z + 3, VoxelId.TORCH_SCONCE);
        // Subtle glowing moss & corner crystal accent in deep junction alcove
        setW(ch.x + 4, ch.y + 1, ch.z + 3, VoxelId.CRYSTAL);
        setW(ch.x - 4, ch.y, ch.z - 3, VoxelId.GLOW_MOSS);
      } else if (ch.kind === 'ore_vault') {
        // Rich ore piles, sculpted glowing crystal spires & warm wall torch sconces in the vault!
        setW(ch.x + 2, ch.y + 1, ch.z + 2, VoxelId.ORE_GOLD);
        setW(ch.x - 2, ch.y + 1, ch.z - 2, VoxelId.CRYSTAL);
        setW(ch.x - 2, ch.y + 2, ch.z - 2, VoxelId.CRYSTAL);
        setW(ch.x + 2, ch.y + 1, ch.z - 2, VoxelId.CRYSTAL_AMETHYST);
        setW(ch.x - 2, ch.y, ch.z + 2, VoxelId.GLOW_MOSS);
        setW(ch.x, ch.y + ry, ch.z, VoxelId.TIMBER_DARK);
        setW(ch.x, ch.y + ry - 1, ch.z, VoxelId.LANTERN);
        // Wall-mounted torch sconces gripping the vault sidewalls
        setW(ch.x - rx, ch.y + 3, ch.z - 1, VoxelId.TORCH_SCONCE);
        setW(ch.x + rx, ch.y + 3, ch.z + 1, VoxelId.TORCH_SCONCE);
      }
    }
  }

  // =========================================================================
  // PASS 3: Carve Spacious Vaulted Rail Galleries, Timber Arches & Ore Veins
  // =========================================================================
  for (let i = 0; i < layout.tunnels.length; i++) {
    const seg = layout.tunnels[i];
    const segMinX = Math.min(seg.ax, seg.bx) - seg.halfWidth - 2;
    const segMaxX = Math.max(seg.ax, seg.bx) + seg.halfWidth + 2;
    const segMinZ = Math.min(seg.az, seg.bz) - seg.halfWidth - 2;
    const segMaxZ = Math.max(seg.az, seg.bz) + seg.halfWidth + 2;
    if (
      segMaxX < chunkBaseX ||
      segMinX > chunkMaxX ||
      segMaxZ < chunkBaseZ ||
      segMinZ > chunkMaxZ
    ) {
      continue;
    }

    const sdx = seg.bx - seg.ax;
    const sdz = seg.bz - seg.az;
    const steps = Math.max(Math.abs(sdx), Math.abs(sdz));
    if (steps === 0) continue;

    const stepX = Math.sign(sdx);
    const stepZ = Math.sign(sdz);
    const tPerpX = -stepZ;
    const tPerpZ = stepX;
    const hw = seg.halfWidth;
    const h = seg.height;

    for (let s = 0; s <= steps; s++) {
      const frac = s / steps;
      const tx = seg.ax + stepX * s;
      const tz = seg.az + stepZ * s;
      const ty = Math.round(seg.ay + (seg.by - seg.ay) * frac);

      // Quick per-slice chunk cull
      if (
        tx + hw + 2 < chunkBaseX ||
        tx - hw - 2 > chunkMaxX ||
        tz + hw + 2 < chunkBaseZ ||
        tz - hw - 2 > chunkMaxZ
      ) {
        continue;
      }

      // Check whether this slice is on the open exterior forecourt (don't place roof beams out in the open air!)
      const sliceInto = (tx - cx) * dirX + (tz - cz) * dirZ;
      const isExteriorForecourt = Boolean(seg.isMainAdit) && sliceInto < 0;

      // 3a. Carve vaulted gallery cross-section + embed ore veins in rock sidewalls
      for (let lat = -hw - 1; lat <= hw + 1; lat++) {
        const wx = tx + tPerpX * lat;
        const wz = tz + tPerpZ * lat;
        if (!inChunk(wx, wz)) continue;

        const absLat = Math.abs(lat);
        if (absLat === hw + 1) {
          // Rock sidewalls: embed occasional sparkling iron and gold ore veins!
          if (!isExteriorForecourt) {
            for (let dy = 1; dy <= h - 1; dy++) {
              const cur = readExisting(wx, ty + dy, wz);
              if (cur === VoxelId.AIR || cur === VoxelId.WATER) continue;
              const oreRoll = hash3D(wx, ty + dy, wz, seed + 6703);
              if (oreRoll > 0.935) setW(wx, ty + dy, wz, VoxelId.ORE_GOLD);
              else if (oreRoll > 0.875) setW(wx, ty + dy, wz, VoxelId.ORE_IRON);
            }
          }
          continue;
        }

        // Solid walkable floor (or wooden trestle bridge over natural cave chasm!)
        placeWalkableFloor(wx, ty, wz, lat === 0);

        // Vaulted headroom: chamfer top outer corners (absLat === hw && dy === h) for arched rock tunnel
        const clearTop = absLat === hw && !isExteriorForecourt ? h - 1 : h;
        for (let dy = 1; dy <= clearTop; dy++) {
          setW(wx, ty + dy, wz, VoxelId.AIR);
        }
        // Extra 1 block headroom on sloped steps so tall player/camera never snags on ceiling steps
        if (seg.by !== seg.ay && absLat < hw) {
          setW(wx, ty + h + 1, wz, VoxelId.AIR);
        }
      }

      // 3b. Heavy Timber Support Arches, Ambient Wall Torch Sconces & Glowing Wall Crystal Spurs!
      if (seg.hasSupports && !isExteriorForecourt) {
        const isPortalArch = Boolean(seg.isMainAdit) && (sliceInto === 0 || sliceInto === 1);
        const isSupportRing = isPortalArch || (s > 1 && s < steps - 1 && s % 5 === 0);
        if (isSupportRing) {
          for (const side of [-1, 1] as const) {
            const px = tx + tPerpX * (side * hw);
            const pz = tz + tPerpZ * (side * hw);
            for (let dy = 1; dy <= h - 1; dy++) {
              setW(px, ty + dy, pz, VoxelId.TIMBER_DARK);
            }
            // Diagonal upper shoulder knee brace
            setW(
              tx + tPerpX * (side * (hw - 1)),
              ty + h - 1,
              tz + tPerpZ * (side * (hw - 1)),
              VoxelId.TIMBER_DARK
            );
          }
          // Overhead horizontal lintel crossbeam
          for (let lat = -hw; lat <= hw; lat++) {
            setW(tx + tPerpX * lat, ty + h, tz + tPerpZ * lat, VoxelId.TIMBER_DARK);
          }

          // Portal lanterns on mouth + warm ambient wall torch sconces along every timber arch!
          if (isPortalArch && sliceInto === 0) {
            setW(tx + tPerpX * -(hw - 1), ty + 4, tz + tPerpZ * -(hw - 1), VoxelId.LANTERN);
            setW(tx + tPerpX * (hw - 1), ty + 4, tz + tPerpZ * (hw - 1), VoxelId.LANTERN);
          } else if (isPortalArch && sliceInto === 1) {
            setW(tx + tPerpX * -(hw - 1), ty + 3, tz + tPerpZ * -(hw - 1), VoxelId.TORCH_SCONCE);
            setW(tx + tPerpX * (hw - 1), ty + 3, tz + tPerpZ * (hw - 1), VoxelId.TORCH_SCONCE);
          } else if (!isPortalArch && s % 5 === 0) {
            const side = ((s / 5) & 1) === 0 ? -1 : 1;
            setW(
              tx + tPerpX * (side * (hw - 1)),
              ty + 3,
              tz + tPerpZ * (side * (hw - 1)),
              VoxelId.TORCH_SCONCE
            );
          }
        } else if (s > 3 && s < steps - 2 && sliceInto >= 6) {
          // Occasional bioluminescent crystal spurs protruding from rock gallery shoulders between timber arches!
          for (const side of [-1, 1] as const) {
            const wx = tx + tPerpX * (side * hw);
            const wz = tz + tPerpZ * (side * hw);
            if (!inChunk(wx, wz)) continue;
            const cRoll = hash3D(wx, ty + 2, wz, seed + 6763);
            if (cRoll > 0.945) {
              const cy = cRoll > 0.975 ? ty + 3 : ty + 2;
              const isAmethyst = hash2D(wx, wz, seed + 6779) > 0.52;
              setW(wx, cy, wz, isAmethyst ? VoxelId.CRYSTAL_AMETHYST : VoxelId.CRYSTAL);
            } else if (cRoll < 0.032) {
              // Subtle glowing moss patch tucked along damp tunnel drainage edge
              setW(wx, ty, wz, VoxelId.GLOW_MOSS);
            }
          }
        }
      }
    }
  }

  // =========================================================================
  // PASS 4: Lay Continuous Auto-Connecting Iron Mine Rails & Parked Ore Carts!
  // (Placed in a final pass so rails never get erased by intersecting tunnel carvings!)
  // =========================================================================
  for (let i = 0; i < layout.tunnels.length; i++) {
    const seg = layout.tunnels[i];
    if (!seg.hasRails) continue;
    const sdx = seg.bx - seg.ax;
    const sdz = seg.bz - seg.az;
    const steps = Math.max(Math.abs(sdx), Math.abs(sdz));
    if (steps === 0) continue;

    const stepX = Math.sign(sdx);
    const stepZ = Math.sign(sdz);
    for (let s = 0; s <= steps; s++) {
      const frac = s / steps;
      const tx = seg.ax + stepX * s;
      const tz = seg.az + stepZ * s;
      if (!inChunk(tx, tz)) continue;
      const ty = Math.round(seg.ay + (seg.by - seg.ay) * frac);
      // Ensure walkable floor beneath rail & clear air right above rail
      placeWalkableFloor(tx, ty, tz, true);
      setW(tx, ty + 1, tz, VoxelId.MINE_RAIL);
      setW(tx, ty + 2, tz, VoxelId.AIR);
      setW(tx, ty + 3, tz, VoxelId.AIR);
    }
  }

  // Parked ore-laden minecarts resting along the yard spur and side drifts
  for (let i = 0; i < layout.mineCarts.length; i++) {
    const cart = layout.mineCarts[i];
    if (!inChunk(cart.x, cart.z)) continue;
    setW(cart.x, cart.y, cart.z, VoxelId.MINE_CART);
  }
}
