import { CHUNK_HEIGHT, SEA_LEVEL } from '../constants';
import { BiomeId, WaterfallMistAnchor } from '../types';
import { hash2D, smoothstep } from './noise';

export interface BaseTerrainSample {
  rawHeight: number;
  seaFactor: number;
  riverFactor: number;
  mountainFactor: number;
  regionBiome: BiomeId;
}

export interface AlpineHydroSample {
  /** Adjusted terrain surface height after carving lake basins, building natural stone rims, and cutting waterfall chutes */
  height: number;
  /** Elevated water surface Y (0 if no alpine lake / plunge pool at this column) */
  waterLevel: number;
  /** Top voxel Y of an active falling waterfall column (0 if none) */
  waterfallTopY: number;
  /** Bottom voxel Y of an active falling waterfall column (0 if none) */
  waterfallBottomY: number;
  /** 0..1 intensity of aerated waterfall cascade or foaming plunge pool */
  waterfallFactor: number;
  /** 0..1 intensity of glacial alpine lake / tarn or plunge pool */
  alpineLakeFactor: number;
  /** True when this column sits inside or immediately bordering elevated alpine water (used to keep settlements/roads clear) */
  alpineWater: boolean;
}

interface AlpineLakeDesc {
  centerX: number;
  centerZ: number;
  radius: number;
  waterY: number;
  depth: number;
  amp2: number;
  ph2: number;
  amp3: number;
  ph3: number;
  /** Optional outflow spillway azimuth angle in radians (null if closed glacial tarn) */
  spillAngle: number | null;
  spillHalfArc: number;
}

interface WaterfallChuteDesc {
  topX: number;
  topZ: number;
  botX: number;
  botZ: number;
  dirX: number;
  dirZ: number;
  length: number;
  topWaterY: number;
  botWaterY: number;
  halfWidth: number;
  wobblePhase: number;
  hasMidLedge: boolean;
  plungeX: number;
  plungeZ: number;
  plungeRadius: number;
  plungeDepth: number;
}

interface AlpineHydroFeature {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  lake: AlpineLakeDesc;
  waterfall: WaterfallChuteDesc | null;
}

const HYDRO_CELL_SIZE = 190;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function lakeContourRadius(lake: AlpineLakeDesc, angle: number): number {
  return (
    lake.radius *
    (1 +
      lake.amp2 * Math.sin(2 * angle + lake.ph2) +
      lake.amp3 * Math.cos(3 * angle + lake.ph3))
  );
}

function waterfallDropCurve(u: number, hasMidLedge: boolean): number {
  const s = smoothstep(0.05, 0.95, u);
  if (!hasMidLedge) return s;
  // Subtle natural rock ledge terrace mid-way down tall cascades
  const ledge = Math.sin(s * Math.PI * 2) * 0.055;
  return clamp(s - ledge, 0, 1);
}

/**
 * Deterministic cell-hashed generator for High-Altitude Glacial Lakes (Tarns),
 * Mountain Cliff-Spring Cascades, and Foaming Plunge Pools.
 *
 * Every elevated lake builds a waterproof natural stone rim on all non-spillway edges so
 * high-altitude water never floats in midair, while outflow chutes carve crisp rock cliffs
 * with continuous overlapping vertical water curtains down to foaming plunge pools.
 */
export class AlpineHydrologySystem {
  private readonly seed: number;
  private readonly sampleBase: (x: number, z: number) => BaseTerrainSample;
  private readonly cellCache = new Map<string, AlpineHydroFeature[]>();

  constructor(seed: number, sampleBase: (x: number, z: number) => BaseTerrainSample) {
    this.seed = (seed ^ 0x2c9277b5) >>> 0;
    this.sampleBase = sampleBase;
  }

  private getCellFeatures(gx: number, gz: number): AlpineHydroFeature[] {
    const key = `${gx},${gz}`;
    const cached = this.cellCache.get(key);
    if (cached) return cached;

    const features: AlpineHydroFeature[] = [];
    const baseX = gx * HYDRO_CELL_SIZE;
    const baseZ = gz * HYDRO_CELL_SIZE;

    // 1. Try placing a scenic High-Altitude Glacial Lake (Tarn) + Downhill Waterfall in elevated terrain
    let bestTarn: {
      cx: number;
      cz: number;
      base: BaseTerrainSample;
      score: number;
      salt: number;
    } | null = null;

    for (let attempt = 0; attempt < 4; attempt++) {
      const h1 = hash2D(gx * 7 + attempt * 13, gz * 7 - attempt * 17, this.seed + 101);
      const h2 = hash2D(gx * 11 - attempt * 19, gz * 11 + attempt * 23, this.seed + 211);
      const cx = Math.round(baseX + (0.16 + h1 * 0.68) * HYDRO_CELL_SIZE);
      const cz = Math.round(baseZ + (0.16 + h2 * 0.68) * HYDRO_CELL_SIZE);

      // Keep clear of spawn origin plaza so spawn views stay uncluttered
      if (Math.hypot(cx, cz) < 110) continue;

      const b = this.sampleBase(cx, cz);
      if (b.seaFactor > 0.03 || b.riverFactor > 0.14) continue;
      if (b.rawHeight < 46 || b.rawHeight > 118) continue;

      const isMountainBiome =
        b.regionBiome === BiomeId.ROCKY_MOUNTAINS ||
        b.regionBiome === BiomeId.ALPINE_PEAKS ||
        b.regionBiome === BiomeId.PINE_TAIGA ||
        b.regionBiome === BiomeId.TROPICAL_JUNGLE;
      if (!isMountainBiome && b.mountainFactor < 0.16 && b.rawHeight < 58) continue;

      // Measure local bench flatness at r=16m so lakes sit in natural mountain bowls / cirques
      const hN = this.sampleBase(cx, cz - 16).rawHeight;
      const hS = this.sampleBase(cx, cz + 16).rawHeight;
      const hE = this.sampleBase(cx + 16, cz).rawHeight;
      const hW = this.sampleBase(cx - 16, cz).rawHeight;
      const spread = Math.max(
        Math.abs(hN - b.rawHeight),
        Math.abs(hS - b.rawHeight),
        Math.abs(hE - b.rawHeight),
        Math.abs(hW - b.rawHeight)
      );
      if (spread > 18) continue;

      // Check surrounding drop at r=42m — rewarding benches that overlook a steep cliff for a waterfall!
      let maxDrop = 0;
      for (let d = 0; d < 8; d++) {
        const ang = (d / 8) * Math.PI * 2;
        const far = this.sampleBase(
          Math.round(cx + Math.cos(ang) * 44),
          Math.round(cz + Math.sin(ang) * 44)
        );
        if (far.seaFactor < 0.25) {
          maxDrop = Math.max(maxDrop, b.rawHeight - far.rawHeight);
        }
      }

      const benchBonus = 1 - spread / 22;
      const altBonus = smoothstep(46, 92, b.rawHeight) * 0.9;
      const cascadeBonus = smoothstep(12, 34, maxDrop) * 1.15;
      const score = benchBonus + altBonus + cascadeBonus + b.mountainFactor * 0.6;

      if (!bestTarn || score > bestTarn.score) {
        bestTarn = { cx, cz, base: b, score, salt: attempt };
      }
    }

    if (bestTarn) {
      const feature = this.buildTarnFeature(
        bestTarn.cx,
        bestTarn.cz,
        bestTarn.base,
        gx,
        gz,
        bestTarn.salt
      );
      if (feature) {
        features.push(feature);
      }
    }

    // 2. If no tarn+waterfall was placed (or to enrich rugged cliffs), try placing a dramatic Cliff-Spring Waterfall!
    const hasWaterfallAlready = features.some((f) => f.waterfall !== null);
    if (!hasWaterfallAlready) {
      const springFeature = this.tryBuildCliffSpringWaterfall(gx, gz, baseX, baseZ, features);
      if (springFeature) {
        features.push(springFeature);
      }
    }

    this.cellCache.set(key, features);
    return features;
  }

  private buildTarnFeature(
    cx: number,
    cz: number,
    centerBase: BaseTerrainSample,
    gx: number,
    gz: number,
    salt: number
  ): AlpineHydroFeature | null {
    const hR = hash2D(gx + salt * 31, gz - salt * 19, this.seed + 307);
    const hD = hash2D(gx - salt * 17, gz + salt * 29, this.seed + 409);
    const hP1 = hash2D(gx * 3 + 5, gz * 3 - 7, this.seed + 503);
    const hP2 = hash2D(gx * 5 - 11, gz * 5 + 13, this.seed + 601);

    const radius = 12.5 + hR * 10.5; // 12.5..23m glacial tarn
    const depth = 4.2 + hD * 3.8; // 4.2..8.0m clear alpine depth
    const amp2 = 0.11 + hP1 * 0.08;
    const ph2 = hP1 * Math.PI * 2;
    const amp3 = 0.05 + hP2 * 0.06;
    const ph3 = hP2 * Math.PI * 2;

    const lake: AlpineLakeDesc = {
      centerX: cx,
      centerZ: cz,
      radius,
      waterY: Math.round(centerBase.rawHeight),
      depth,
      amp2,
      ph2,
      amp3,
      ph3,
      spillAngle: null,
      spillHalfArc: 0.24,
    };

    // Sample 16 perimeter points to set waterY naturally nestled inside the mountain relief
    let minRimH = Infinity;
    let sumRimH = 0;
    const rimSamples = 16;
    for (let i = 0; i < rimSamples; i++) {
      const ang = (i / rimSamples) * Math.PI * 2;
      const rEdge = lakeContourRadius(lake, ang) * 1.18;
      const rx = Math.round(cx + Math.cos(ang) * rEdge);
      const rz = Math.round(cz + Math.sin(ang) * rEdge);
      const rb = this.sampleBase(rx, rz);
      if (rb.seaFactor > 0.12) return null;
      if (rb.rawHeight < minRimH) minRimH = rb.rawHeight;
      sumRimH += rb.rawHeight;
    }

    const avgRimH = sumRimH / rimSamples;
    const targetWaterY = Math.round(
      clamp(
        Math.min(avgRimH - 0.5, minRimH + 4.5),
        Math.max(46, centerBase.rawHeight - 5),
        Math.min(CHUNK_HEIGHT - 24, centerBase.rawHeight + 2.5)
      )
    );
    if (targetWaterY < 45) return null;
    lake.waterY = targetWaterY;

    // Scan 16 radial directions for the steepest cliff drop to carve a breathtaking outflow waterfall!
    const waterfall = this.findOutflowWaterfall(lake, gx, gz, salt);
    if (waterfall) {
      lake.spillAngle = Math.atan2(waterfall.dirZ, waterfall.dirX);
      lake.spillHalfArc = Math.min(0.42, (waterfall.halfWidth + 2.2) / Math.max(8, lake.radius));
    }

    const rimPad = lake.radius * (1 + amp2 + amp3) + 12;
    let minX = cx - rimPad;
    let maxX = cx + rimPad;
    let minZ = cz - rimPad;
    let maxZ = cz + rimPad;

    if (waterfall) {
      const pPad = waterfall.plungeRadius + 11;
      minX = Math.min(minX, waterfall.plungeX - pPad, waterfall.topX - 8);
      maxX = Math.max(maxX, waterfall.plungeX + pPad, waterfall.topX + 8);
      minZ = Math.min(minZ, waterfall.plungeZ - pPad, waterfall.topZ - 8);
      maxZ = Math.max(maxZ, waterfall.plungeZ + pPad, waterfall.topZ + 8);
    }

    return { minX, maxX, minZ, maxZ, lake, waterfall };
  }

  private tryBuildCliffSpringWaterfall(
    gx: number,
    gz: number,
    baseX: number,
    baseZ: number,
    existing: AlpineHydroFeature[]
  ): AlpineHydroFeature | null {
    for (let attempt = 0; attempt < 5; attempt++) {
      const h1 = hash2D(gx * 13 + attempt * 29, gz * 13 - attempt * 37, this.seed + 709);
      const h2 = hash2D(gx * 17 - attempt * 41, gz * 17 + attempt * 43, this.seed + 821);
      const cx = Math.round(baseX + (0.15 + h1 * 0.7) * HYDRO_CELL_SIZE);
      const cz = Math.round(baseZ + (0.15 + h2 * 0.7) * HYDRO_CELL_SIZE);

      if (Math.hypot(cx, cz) < 110) continue;
      if (existing.some((f) => Math.hypot(cx - f.lake.centerX, cz - f.lake.centerZ) < 55)) {
        continue;
      }

      const b = this.sampleBase(cx, cz);
      if (b.seaFactor > 0.03 || b.riverFactor > 0.18) continue;
      if (b.rawHeight < 44 || b.rawHeight > 126) continue;
      if (b.mountainFactor < 0.12 && b.rawHeight < 52) continue;

      const springLake: AlpineLakeDesc = {
        centerX: cx,
        centerZ: cz,
        radius: 5.0 + hash2D(gx + attempt, gz - attempt, this.seed + 911) * 2.4,
        waterY: Math.round(clamp(b.rawHeight - 1, 43, CHUNK_HEIGHT - 22)),
        depth: 3.0,
        amp2: 0.1,
        ph2: h1 * Math.PI * 2,
        amp3: 0.06,
        ph3: h2 * Math.PI * 2,
        spillAngle: null,
        spillHalfArc: 0.45,
      };

      const waterfall = this.findOutflowWaterfall(springLake, gx, gz, attempt + 10);
      if (!waterfall) continue;

      springLake.spillAngle = Math.atan2(waterfall.dirZ, waterfall.dirX);
      springLake.spillHalfArc = Math.min(0.55, (waterfall.halfWidth + 2.0) / Math.max(4.5, springLake.radius));

      const rimPad = springLake.radius * 1.25 + 9;
      const pPad = waterfall.plungeRadius + 11;
      return {
        minX: Math.min(cx - rimPad, waterfall.plungeX - pPad, waterfall.topX - 8),
        maxX: Math.max(cx + rimPad, waterfall.plungeX + pPad, waterfall.topX + 8),
        minZ: Math.min(cz - rimPad, waterfall.plungeZ - pPad, waterfall.topZ - 8),
        maxZ: Math.max(cz + rimPad, waterfall.plungeZ + pPad, waterfall.topZ + 8),
        lake: springLake,
        waterfall,
      };
    }
    return null;
  }

  private findOutflowWaterfall(
    lake: AlpineLakeDesc,
    gx: number,
    gz: number,
    salt: number
  ): WaterfallChuteDesc | null {
    let best: {
      ang: number;
      dirX: number;
      dirZ: number;
      topDist: number;
      botDist: number;
      botY: number;
      drop: number;
      score: number;
    } | null = null;

    const dirs = 16;
    for (let i = 0; i < dirs; i++) {
      const ang = (i / dirs) * Math.PI * 2;
      const dirX = Math.cos(ang);
      const dirZ = Math.sin(ang);
      const edgeR = lakeContourRadius(lake, ang);
      const topDist = Math.max(2, edgeR - 1.5);

      // Walk downhill from the lake edge searching for a steep rocky drop >= 13m
      let prevH = lake.waterY;
      let lowestH = lake.waterY;
      let lowestDist = topDist;
      let climbedTooMuch = false;

      for (let d = edgeR + 4; d <= edgeR + 46; d += 3.5) {
        const sx = Math.round(lake.centerX + dirX * d);
        const sz = Math.round(lake.centerZ + dirZ * d);
        const sb = this.sampleBase(sx, sz);

        // Do not spill over a tall intervening mountain ridge
        if (sb.rawHeight > lake.waterY + 7.5 && d < edgeR + 14) {
          climbedTooMuch = true;
          break;
        }
        if (sb.rawHeight < lowestH) {
          lowestH = sb.rawHeight;
          lowestDist = d;
        }
        // Stop cleanly once we hit sea level / valley floor or slope flattens after a good plunge
        const stepDrop = prevH - sb.rawHeight;
        prevH = sb.rawHeight;
        if (sb.rawHeight <= SEA_LEVEL + 1.5) {
          lowestH = Math.max(SEA_LEVEL, sb.rawHeight);
          lowestDist = d;
          break;
        }
        if (lake.waterY - lowestH >= 15 && stepDrop < 0.55 && d - edgeR >= 14) {
          break;
        }
      }

      if (climbedTooMuch) continue;
      const botWaterY = Math.max(SEA_LEVEL, Math.round(lowestH + 0.5));
      const drop = lake.waterY - botWaterY;
      const runLen = lowestDist - topDist;
      if (drop < 13 || runLen < 8 || runLen > 48) continue;

      const steepness = drop / Math.max(8, runLen);
      if (steepness < 0.42) continue;

      // Favor tall, dramatic, steep cliff plunges!
      const score = drop * 1.1 + steepness * 18;
      if (!best || score > best.score) {
        best = {
          ang,
          dirX,
          dirZ,
          topDist,
          botDist: lowestDist,
          botY: botWaterY,
          drop,
          score,
        };
      }
    }

    if (!best) return null;

    const hW = hash2D(gx * 19 + salt, gz * 23 - salt, this.seed + 1009);
    const hP = hash2D(gx * 29 - salt, gz * 31 + salt, this.seed + 1103);

    const topX = lake.centerX + best.dirX * best.topDist;
    const topZ = lake.centerZ + best.dirZ * best.topDist;
    const botX = lake.centerX + best.dirX * best.botDist;
    const botZ = lake.centerZ + best.dirZ * best.botDist;
    const length = Math.hypot(botX - topX, botZ - topZ);

    return {
      topX,
      topZ,
      botX,
      botZ,
      dirX: best.dirX,
      dirZ: best.dirZ,
      length,
      topWaterY: lake.waterY,
      botWaterY: best.botY,
      halfWidth: 1.85 + hW * 1.35 + smoothstep(22, 46, best.drop) * 0.65,
      wobblePhase: hP * Math.PI * 2,
      hasMidLedge: best.drop >= 26 && hW > 0.42,
      plungeX: botX + best.dirX * 1.5,
      plungeZ: botZ + best.dirZ * 1.5,
      plungeRadius: 5.4 + hP * 2.9 + smoothstep(20, 48, best.drop) * 1.5,
      plungeDepth: 3.4 + hW * 1.6,
    };
  }

  /**
   * Evaluates alpine lake carving, rim sealing, waterfall cliff cutting, and elevated water columns at (x, z).
   */
  public sampleAt(x: number, z: number, baseH: number): AlpineHydroSample {
    const gx0 = Math.floor(x / HYDRO_CELL_SIZE);
    const gz0 = Math.floor(z / HYDRO_CELL_SIZE);

    let height = baseH;
    let waterLevel = 0;
    let waterfallTopY = 0;
    let waterfallBottomY = 0;
    let waterfallFactor = 0;
    let alpineLakeFactor = 0;
    let alpineWater = false;

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.getCellFeatures(gx0 + dx, gz0 + dz);
        for (let i = 0; i < list.length; i++) {
          const feat = list[i];
          if (x < feat.minX || x > feat.maxX || z < feat.minZ || z > feat.maxZ) continue;

          // --- A. High-Altitude Glacial Lake (Tarn) Basin + Waterproof Natural Stone Rim ---
          const lake = feat.lake;
          const ldx = x - lake.centerX;
          const ldz = z - lake.centerZ;
          const dist = Math.hypot(ldx, ldz);
          const ang = Math.atan2(ldz, ldx);
          const localR = lakeContourRadius(lake, ang);

          const isSpillwaySector =
            lake.spillAngle !== null && wrapAngleDiff(ang, lake.spillAngle) < lake.spillHalfArc;

          if (dist < localR + 10.0) {
            if (dist < localR) {
              // Inside lake basin: smooth littoral shelf sloping into deep glacial bowl
              const norm = dist / Math.max(1, localR);
              const bowlProfile = Math.pow(1 - norm * norm, 0.72);
              const bedY = lake.waterY - 1.35 - bowlProfile * (lake.depth - 1.35);
              if (bedY < height) {
                height = bedY;
              }
              if (lake.waterY > waterLevel) {
                waterLevel = lake.waterY;
              }
              const lakeFade = 1 - smoothstep(localR - 2.2, localR + 0.4, dist);
              if (lakeFade > alpineLakeFactor) alpineLakeFactor = lakeFade;
              alpineWater = true;
            } else if (!isSpillwaySector) {
              // Natural waterproof stone/moss rim wall enclosing the glacial tarn so water NEVER floats!
              const rimDist = dist - localR;
              const rimLift = 1 - smoothstep(2.4, 9.5, rimDist);
              const minRimHeight = lake.waterY + 1.85 * rimLift - (1 - rimLift) * 4.0;
              if (rimDist < 3.6) {
                // Guarantee shoreline rim is at least waterY + 1.5 blocks high
                const sealedTarget = lake.waterY + 1.65;
                if (height < sealedTarget) {
                  height = Math.max(height, sealedTarget * rimLift + height * (1 - rimLift));
                  if (rimDist < 2.2 && height < lake.waterY + 1.25) {
                    height = lake.waterY + 1.25;
                  }
                }
              } else if (minRimHeight > height) {
                height = height * (1 - rimLift) + Math.max(height, lake.waterY + 1.4) * rimLift;
              }
              if (rimDist < 4.5) {
                alpineWater = true;
              }
            } else if (dist < localR + 2.5) {
              // Spillway lip notch smoothly feeding the waterfall crest
              const notchY = lake.waterY - 1.3;
              if (notchY < height) height = notchY;
              if (lake.waterY > waterLevel) waterLevel = lake.waterY;
              alpineWater = true;
            }
          }

          // --- B. Cascading Mountain Waterfall Chute & Foaming Plunge Pool ---
          const wf = feat.waterfall;
          if (wf) {
            // 1. Plunge Pool at waterfall base
            const pdx = x - wf.plungeX;
            const pdz = z - wf.plungeZ;
            const pDist = Math.hypot(pdx, pdz);
            if (pDist < wf.plungeRadius + 8.5) {
              if (pDist < wf.plungeRadius) {
                const pNorm = pDist / Math.max(1, wf.plungeRadius);
                const pBowl = Math.pow(1 - pNorm * pNorm, 0.78);
                const pBed = wf.botWaterY - 1.2 - pBowl * (wf.plungeDepth - 1.2);
                if (pBed < height) height = pBed;
                if (wf.botWaterY > waterLevel) waterLevel = wf.botWaterY;
                const foamAmt = 0.45 + 0.55 * (1 - smoothstep(0, wf.plungeRadius * 0.85, pDist));
                if (foamAmt > waterfallFactor) waterfallFactor = foamAmt;
                alpineLakeFactor = Math.max(alpineLakeFactor, 0.85);
                alpineWater = true;
              } else {
                // Seal plunge pool rim so elevated terrace plunge pools never float!
                const pRimDist = pDist - wf.plungeRadius;
                const isBehindCascade =
                  pdx * wf.dirX + pdz * wf.dirZ < -wf.plungeRadius * 0.25;
                if (!isBehindCascade) {
                  const pLift = 1 - smoothstep(2.0, 8.2, pRimDist);
                  if (pRimDist < 2.4 && height < wf.botWaterY + 1.2) {
                    height = wf.botWaterY + 1.2;
                  } else if (pLift > 0.01 && height < wf.botWaterY + 1.3) {
                    height = height * (1 - pLift) + (wf.botWaterY + 1.3) * pLift;
                  }
                }
                if (pRimDist < 3.5) alpineWater = true;
              }
            }

            // 2. Waterfall Chute (continuous vertical water curtain hugging sculpted rock cliff)
            const rx = x - wf.topX;
            const rz = z - wf.topZ;
            const along = rx * wf.dirX + rz * wf.dirZ;
            const u = along / Math.max(1, wf.length);

            if (u >= -0.06 && u <= 1.04) {
              const clampedU = clamp(u, 0, 1);
              const perpRaw = -rx * wf.dirZ + rz * wf.dirX;
              const wobble = Math.sin(clampedU * Math.PI * 2 + wf.wobblePhase) * 1.15 * Math.sin(clampedU * Math.PI);
              const perp = Math.abs(perpRaw - wobble);
              const hw = wf.halfWidth * (0.85 + clampedU * 0.42);

              if (perp <= hw + 5.0) {
                const cNow = waterfallDropCurve(clampedU, wf.hasMidLedge);
                const uNext = clamp(clampedU + 1.65 / Math.max(4, wf.length), 0, 1);
                const cNext = waterfallDropCurve(uNext, wf.hasMidLedge);

                const exactTopY = wf.topWaterY * (1 - cNow) + wf.botWaterY * cNow;
                const exactNextY = wf.topWaterY * (1 - cNext) + wf.botWaterY * cNext;

                const colTopY = Math.ceil(exactTopY);
                const colBotY = Math.max(wf.botWaterY, Math.floor(exactNextY) - 1);

                // Sculpt recessed rock backing wall so waterfall sits cleanly against the cliff face
                const rockWallY = Math.min(exactTopY - 1.35, colBotY - 0.6);

                if (perp <= hw) {
                  // Inside the active waterfall ribbon!
                  if (rockWallY < height) {
                    height = rockWallY;
                  } else if (height < rockWallY - 1.5 && clampedU > 0.08 && clampedU < 0.92) {
                    // Build solid rock cliff backing behind the falling water sheet if natural terrain dips away
                    height = Math.max(height, colBotY - 1.4);
                  }

                  if (colTopY > waterfallTopY) {
                    waterfallTopY = colTopY;
                    waterfallBottomY =
                      waterfallBottomY === 0 ? colBotY : Math.min(waterfallBottomY, colBotY);
                  } else if (waterfallTopY > 0) {
                    waterfallBottomY = Math.min(waterfallBottomY, colBotY);
                  }

                  const edgeSoft = 1 - smoothstep(hw * 0.65, hw + 0.1, perp);
                  waterfallFactor = Math.max(waterfallFactor, 0.72 + edgeSoft * 0.28);
                  alpineWater = true;
                } else {
                  // Framing canyon cliff shoulders flanking the waterfall ribbon
                  const bankBlend = 1 - smoothstep(hw, hw + 5.0, perp);
                  const shoulderTarget = exactTopY + 2.4;
                  if (height < shoulderTarget && clampedU > 0.04 && clampedU < 0.94) {
                    height = height * (1 - bankBlend * 0.65) + shoulderTarget * (bankBlend * 0.65);
                  }
                  if (perp <= hw + 2.0) alpineWater = true;
                }
              }
            }
          }
        }
      }
    }

    return {
      height: clamp(height, 5, CHUNK_HEIGHT - 12),
      waterLevel,
      waterfallTopY,
      waterfallBottomY,
      waterfallFactor,
      alpineLakeFactor,
      alpineWater,
    };
  }

  /**
   * Returns all waterfall plunge-pool mist & audio anchors overlapping a world bounding box.
   */
  public getWaterfallsInBounds(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number
  ): WaterfallMistAnchor[] {
    const gxMin = Math.floor((minX - 60) / HYDRO_CELL_SIZE);
    const gxMax = Math.floor((maxX + 60) / HYDRO_CELL_SIZE);
    const gzMin = Math.floor((minZ - 60) / HYDRO_CELL_SIZE);
    const gzMax = Math.floor((maxZ + 60) / HYDRO_CELL_SIZE);

    const out: WaterfallMistAnchor[] = [];
    for (let gz = gzMin; gz <= gzMax; gz++) {
      for (let gx = gxMin; gx <= gxMax; gx++) {
        const list = this.getCellFeatures(gx, gz);
        for (let i = 0; i < list.length; i++) {
          const wf = list[i].waterfall;
          if (!wf) continue;
          if (
            wf.plungeX >= minX &&
            wf.plungeX < maxX &&
            wf.plungeZ >= minZ &&
            wf.plungeZ < maxZ
          ) {
            const drop = Math.max(12, wf.topWaterY - wf.botWaterY);
            out.push({
              x: wf.plungeX,
              y: wf.botWaterY + 0.6,
              z: wf.plungeZ,
              topY: wf.topWaterY,
              radius: wf.plungeRadius,
              intensity: clamp((drop - 10) / 34, 0.35, 1.0),
            });
          }
        }
      }
    }
    return out;
  }
}
