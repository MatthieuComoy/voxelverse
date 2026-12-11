import { KINGDOM_SECTOR_SIZE, SEA_LEVEL } from '../constants';
import {
  BuildingBlueprint,
  BuildingRole,
  ChimneyAnchor,
  CropFieldBlueprint,
  EconomyType,
  FlagPoleBlueprint,
  HarborPierBlueprint,
  KingdomDescriptor,
  LandmarkDescriptor,
  LandmarkKind,
  LanternAnchor,
  NpcSpawnBlueprint,
  RoadSegment,
  SettlementTier,
  VoxelId,
  WindmillBlueprint,
} from '../types';
import { formatLandmarkSubtitle, Language, translateKingdomName } from '../i18n';
import { KingdomRegistry } from './kingdoms';
import { hash2D, smoothstep } from './noise';

export interface RawTerrainQuery {
  rawHeight: number;
  riverFactor: number;
  seaFactor: number;
  coastFactor: number;
  mountainFactor: number;
  moisture: number;
  temperature: number;
  fertility: number;
}

interface CandidateSite {
  x: number;
  z: number;
  baseY: number;
  slope: number;
  seaScore: number;
  seaDirX: number;
  seaDirZ: number;
  riverScore: number;
  fertileScore: number;
  forestScore: number;
  mountainScore: number;
  defenseScore: number;
  borderFactor: number;
  kingdom: KingdomDescriptor;
  totalRichness: number;
}

interface MajorHubSeed {
  kind: 'city';
  tier: 'capital' | 'city';
  site: CandidateSite;
  priority: number;
  sectorX: number;
  sectorZ: number;
  index: number;
}

interface CachedRoad extends RoadSegment {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface SectorPlan {
  sx: number;
  sz: number;
  landmarks: LandmarkDescriptor[];
  roads: CachedRoad[];
}

const VILLAGE_PRE = [
  'Saint-',
  'Mont',
  'Val',
  'Beau',
  'Clair',
  'Roque',
  'Fleur',
  'Vieux-',
  'Chêne',
  'Briar',
  'Lark',
  'Willow',
  'Port-',
  'Cap-',
  'Bourg-',
];

const VILLAGE_SUF = [
  'claire',
  'val',
  'bourg',
  'sur-Lys',
  'ford',
  'haven',
  'combe',
  'field',
  'brook',
  'mont',
  'mer',
  'bay',
];

const COASTAL_PRE = ['Port-', 'Cap-', 'Havre-', 'Saint-Malo-', 'Anse-', 'Mar', 'Sal', 'Tide'];
const COASTAL_SUF = ['mer', 'bay', 'haven', 'cove', 'port', 'sur-Mer', 'shore', 'cliff'];

const CITY_NAMES = [
  'Silvercrest',
  'Goldspire',
  'Hauteville',
  'Sunhold',
  'Valoria',
  'Brightwater',
  'Crownford',
  'Beaumont',
  'Dawnwatch',
  'Starbridge',
  'Aurelian',
  'Montroyal',
  'Solharbor',
  'Veridian',
];

const PORT_CITY_NAMES = [
  'Port Aurelia',
  'Grand-Havre',
  'Saltspire Port',
  'Merhaven',
  'Cap-d’Or',
  'Azureport',
  'Windward Harbor',
  'Bayside Crown',
];

const CASTLE_NAMES = [
  'Ironcrest Keep',
  'Stormwatch Citadel',
  'Highrock Bastion',
  'Crownspeak Keep',
  'Eaglepeak Watch',
  'Château Montfort',
  'Gilded Bastion',
  'Skyridge Fortress',
  'Frontier Keep',
  'Marchegarde',
];

const FARM_NAMES = [
  'Golden Acre Farm',
  'Clover Homestead',
  'Briar Fields',
  'Willow Barnstead',
  'Honeywheat Farm',
  'Sunmeadow Croft',
  'Barleybrook Farm',
  'Amber Orchards',
];

const RUIN_NAMES = [
  'Sunken Watch Ruins',
  'Oldstone Sanctum',
  'Mosskeep Relics',
  'Whispering Arches',
  'Elder Spire Ruins',
  'Forgotten Cloister',
  'Moonstone Ruins',
  'Ashen Pillars',
];

export const ECONOMY_LABELS: Record<EconomyType, string> = {
  maritime_fishing: 'Fishing & Harbor',
  maritime_trade: 'Maritime Trade',
  breadbasket_grain: 'Grain & Bakery',
  timber_craft: 'Timber & Craft',
  highland_forge: 'Stone & Forge',
  royal_trade: 'Royal Market',
  frontier_defense: 'Border Garrison',
  ancient_relic: 'Ancient Relics',
};

/**
 * Geographically grounded, Central-Place-Theory procedural settlement planner.
 * Operates in deterministic 1280m macro sectors (matching vast multi-region Kingdoms):
 *  - Pass 1 resolves Royal Capitals & Regional Cities with strict ~820–1050m peer exclusion.
 *  - Pass 2 populates Market Towns, Villages, Hamlets, Fertile-Valley Farms, Frontier Border
 *    Castles, and Ancient Ruins based on real-world site factors (sea bays, rivers, arable soil,
 *    timberlands, mineral hills, and kingdom borders), scaling size & shops to local resources.
 *  - Synthesizes a hierarchical Road Network (Royal Cobble Highways + Country Gravel Lanes)
 *    that respects open ocean barriers.
 */
export class LandmarkRegistry {
  private readonly seed: number;
  private readonly queryRawTerrain: (x: number, z: number) => RawTerrainQuery;
  private readonly kingdoms: KingdomRegistry;

  private readonly majorCache = new Map<string, MajorHubSeed[]>();
  private readonly sectorCache = new Map<string, SectorPlan>();

  constructor(
    seed: number,
    queryRawTerrain: (x: number, z: number) => RawTerrainQuery,
    kingdoms: KingdomRegistry
  ) {
    this.seed = seed >>> 0;
    this.queryRawTerrain = queryRawTerrain;
    this.kingdoms = kingdoms;
  }

  /**
   * Evaluates a geographic candidate site for real-world medieval settlement factors:
   * sheltered coastal access, freshwater rivers, arable flat plains, forest timber,
   * rocky foothills, and defensible border heights.
   */
  private evaluateSite(x: number, z: number): CandidateSite | null {
    const q = this.queryRawTerrain(x, z);
    // Reject underwater, steep ocean surf, or alpine snow peaks
    if (q.rawHeight < SEA_LEVEL + 1.8 || q.seaFactor > 0.28 || q.riverFactor > 0.30 || q.rawHeight > 66) {
      return null;
    }

    const hE = this.queryRawTerrain(x + 14, z).rawHeight;
    const hW = this.queryRawTerrain(x - 14, z).rawHeight;
    const hS = this.queryRawTerrain(x, z + 14).rawHeight;
    const hN = this.queryRawTerrain(x, z - 14).rawHeight;
    const slope = Math.max(
      Math.abs(hE - q.rawHeight),
      Math.abs(hW - q.rawHeight),
      Math.abs(hS - q.rawHeight),
      Math.abs(hN - q.rawHeight)
    );
    if (slope > 11.5) return null;

    // Sample a ring 34m away (8 directions) to measure surrounding resources & find bay/river directions
    let seaSamples = 0;
    let riverMax = q.riverFactor;
    let seaDirX = 0;
    let seaDirZ = 0;
    let avgMoist = q.moisture;
    let maxMount = q.mountainFactor;
    let avgFertile = q.fertility;

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const sq = this.queryRawTerrain(Math.round(x + dx * 38), Math.round(z + dz * 38));
      const sqFar = this.queryRawTerrain(Math.round(x + dx * 62), Math.round(z + dz * 62));

      if (sq.seaFactor > 0.25 || (sq.rawHeight <= SEA_LEVEL && sqFar.seaFactor > 0.22)) {
        seaSamples++;
        seaDirX += dx;
        seaDirZ += dz;
      }
      if (sq.riverFactor > riverMax) riverMax = sq.riverFactor;
      if (sq.mountainFactor > maxMount) maxMount = sq.mountainFactor;
      avgMoist += sq.moisture;
      avgFertile += sq.fertility;
    }

    avgMoist /= 9;
    avgFertile /= 9;

    // Ideal harbor: 2..5 sea samples (sheltered bay/coast, not a tiny submerged rock!)
    let seaScore = 0;
    if (seaSamples >= 1 && seaSamples <= 5 && q.rawHeight <= SEA_LEVEL + 9.5) {
      const dirLen = Math.hypot(seaDirX, seaDirZ) || 1;
      seaDirX /= dirLen;
      seaDirZ /= dirLen;
      seaScore = Math.min(1, 0.38 + seaSamples * 0.16 + q.coastFactor * 0.25);
    }

    // Freshwater river proximity (fords, mills, river trade)
    const riverScore = Math.min(1, riverMax * 2.35);

    // Arable fertile plain (flat, moderate lowland elevation, rich soil)
    const flatness = 1 - smoothstep(1.2, 7.5, slope);
    const lowlandSweet = 1 - Math.abs(q.rawHeight - (SEA_LEVEL + 7.5)) / 18;
    const fertileScore = Math.max(
      0,
      Math.min(1, avgFertile * 0.65 + flatness * 0.35 + Math.max(0, lowlandSweet) * 0.25 - maxMount * 0.6)
    );

    // Woodland / timber resource score
    const forestScore = Math.max(
      0,
      Math.min(1, smoothstep(-0.04, 0.26, avgMoist) * (1 - maxMount * 0.5) * (q.rawHeight < 48 ? 1 : 0.3))
    );

    // Rocky mineral foothills score
    const mountainScore = Math.max(
      0,
      Math.min(1, maxMount * 1.45 + smoothstep(SEA_LEVEL + 12, SEA_LEVEL + 26, q.rawHeight) * 0.4)
    );

    const kSample = this.kingdoms.sampleKingdomAt(x, z);

    // Defensible castle hilltop + strategic kingdom border weighting!
    const heightAdvantage = smoothstep(SEA_LEVEL + 9, SEA_LEVEL + 26, q.rawHeight);
    const defenseScore = Math.max(
      0,
      Math.min(1, heightAdvantage * 0.62 + kSample.borderFactor * 0.55 + (1 - smoothstep(4, 10, slope)) * 0.2)
    );

    const totalRichness =
      seaScore * 1.35 +
      riverScore * 1.1 +
      fertileScore * 1.2 +
      forestScore * 0.65 +
      mountainScore * 0.55;

    return {
      x,
      z,
      baseY: Math.round(q.rawHeight),
      slope,
      seaScore,
      seaDirX,
      seaDirZ,
      riverScore,
      fertileScore,
      forestScore,
      mountainScore,
      defenseScore,
      borderFactor: kSample.borderFactor,
      kingdom: kSample.kingdom,
      totalRichness,
    };
  }

  /**
   * Pass 1: Deterministically pick up to 1 Royal Capital and 1 Regional City/Port in this sector.
   * No recursive calls to other sectors -> guaranteed cycle-free and fast!
   */
  private getRawMajorHubsInSector(sx: number, sz: number): MajorHubSeed[] {
    const key = `${sx},${sz}`;
    const existing = this.majorCache.get(key);
    if (existing) return existing;

    const baseX = sx * KINGDOM_SECTOR_SIZE;
    const baseZ = sz * KINGDOM_SECTOR_SIZE;
    const margin = 135;
    const span = KINGDOM_SECTOR_SIZE - margin * 2;
    const steps = 11;

    const candidates: CandidateSite[] = [];
    for (let ix = 0; ix < steps; ix++) {
      for (let iz = 0; iz < steps; iz++) {
        const jx = (hash2D(sx * 19 + ix, sz * 29 + iz, this.seed + 31) - 0.5) * 44;
        const jz = (hash2D(sx * 37 + ix, sz * 17 + iz, this.seed + 73) - 0.5) * 44;
        const wx = Math.round(baseX + margin + (ix / (steps - 1)) * span + jx);
        const wz = Math.round(baseZ + margin + (iz / (steps - 1)) * span + jz);
        const site = this.evaluateSite(wx, wz);
        if (site && site.slope <= 5.2 && site.baseY <= SEA_LEVEL + 20) {
          candidates.push(site);
        }
      }
    }

    const hubs: MajorHubSeed[] = [];
    if (candidates.length === 0) {
      this.majorCache.set(key, hubs);
      return hubs;
    }

    // Score for Royal Capital: strongly favors sheltered maritime bays, river confluences & broad fertile plains!
    const scoreCapital = (s: CandidateSite): number => {
      const flatBonus = 1 - smoothstep(1.0, 5.0, s.slope);
      const interiorBonus = 1 - s.borderFactor * 0.45;
      // Keep origin (0,0) clear for a cozy starter village so player journeys out to discover the Capital!
      const originAvoid = sx === 0 && sz === 0 && Math.hypot(s.x, s.z) < 280 ? -3.0 : 0;
      return (
        s.seaScore * 1.9 +
        s.riverScore * 1.65 +
        s.fertileScore * 1.55 +
        flatBonus * 0.85 +
        interiorBonus * 0.5 +
        originAvoid
      );
    };

    candidates.sort((a, b) => scoreCapital(b) - scoreCapital(a));
    const capSite = candidates[0];
    if (capSite && scoreCapital(capSite) > 1.35) {
      hubs.push({
        kind: 'city',
        tier: 'capital',
        site: capSite,
        priority: hash2D(sx * 43 + 7, sz * 59 + 11, this.seed + 901) + 2.0,
        sectorX: sx,
        sectorZ: sz,
        index: 0,
      });
    }

    // Optional Secondary Regional City / Maritime Port (must be >= 760m from the Capital!)
    const scoreRegionalCity = (s: CandidateSite): number => {
      const flatBonus = 1 - smoothstep(1.0, 5.2, s.slope);
      // Strongly prefer coastal ports or distinct resource hubs far from the Capital!
      return (
        s.seaScore * 2.25 +
        s.riverScore * 1.4 +
        s.fertileScore * 1.15 +
        s.mountainScore * 0.75 +
        s.forestScore * 0.65 +
        flatBonus * 0.6
      );
    };

    candidates.sort((a, b) => scoreRegionalCity(b) - scoreRegionalCity(a));
    for (const cand of candidates) {
      if (hubs.length >= 2) break;
      if (scoreRegionalCity(cand) < 1.75) break;
      const tooClose = hubs.some((h) => Math.hypot(h.site.x - cand.x, h.site.z - cand.z) < 760);
      if (tooClose) continue;
      if (sx === 0 && sz === 0 && Math.hypot(cand.x, cand.z) < 300) continue;
      hubs.push({
        kind: 'city',
        tier: 'city',
        site: cand,
        priority: hash2D(sx * 67 + 13, sz * 71 + 19, this.seed + 977) + 0.5,
        sectorX: sx,
        sectorZ: sz,
        index: 1,
      });
    }

    this.majorCache.set(key, hubs);
    return hubs;
  }

  /**
   * Resolves cross-sector exclusion so no two Capitals or Major Cities EVER spawn close to each other
   * even across Kingdom / sector boundaries!
   */
  private getResolvedMajorHubsForSector(sx: number, sz: number): {
    ownHubs: MajorHubSeed[];
    neighborHubs: MajorHubSeed[];
  } {
    const ownRaw = this.getRawMajorHubsInSector(sx, sz);
    const neighborRaw: MajorHubSeed[] = [];

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        neighborRaw.push(...this.getRawMajorHubsInSector(sx + dx, sz + dz));
      }
    }

    const ownHubs: MajorHubSeed[] = [];
    for (const h of ownRaw) {
      let suppressed = false;
      for (const n of neighborRaw) {
        const minDist = h.tier === 'capital' && n.tier === 'capital' ? 880 : 800;
        const d = Math.hypot(h.site.x - n.site.x, h.site.z - n.site.z);
        if (d < minDist && n.priority > h.priority) {
          suppressed = true;
          break;
        }
      }
      if (!suppressed) ownHubs.push(h);
    }

    return { ownHubs, neighborHubs: neighborRaw };
  }

  /**
   * Pass 2: Full Central-Place-Theory sector plan placing Cities, Market Towns, Villages,
   * Hamlets, Fertile-Valley Farms, Frontier Border Castles, Ancient Ruins, and Hierarchical Roads!
   */
  private getSectorPlan(sx: number, sz: number): SectorPlan {
    const key = `${sx},${sz}`;
    const existing = this.sectorCache.get(key);
    if (existing) return existing;

    const { ownHubs, neighborHubs } = this.getResolvedMajorHubsForSector(sx, sz);
    const landmarks: LandmarkDescriptor[] = [];

    // Helper: check size-scaled exclusion against already-placed sites & neighboring major hubs
    const isClearOf = (
      x: number,
      z: number,
      minCityDist: number,
      minTownDist: number,
      minAnyDist: number
    ): boolean => {
      for (const nh of neighborHubs) {
        if (Math.hypot(x - nh.site.x, z - nh.site.z) < minCityDist) return false;
      }
      for (const lm of landmarks) {
        const d = Math.hypot(x - lm.centerX, z - lm.centerZ);
        if (lm.kind === 'city' && d < minCityDist) return false;
        if (lm.kind === 'village' && d < minTownDist) return false;
        if (d < minAnyDist) return false;
      }
      return true;
    };

    // 1. Build Royal Capital & Regional Cities from Pass 1
    for (const hub of ownHubs) {
      landmarks.push(
        this.buildCityDescriptor(
          hub.sectorX,
          hub.sectorZ,
          hub.index,
          hub.tier,
          hub.site
        )
      );
    }

    // 2. Scan a rich 15x15 candidate grid inside this sector for secondary & rural settlements
    const baseX = sx * KINGDOM_SECTOR_SIZE;
    const baseZ = sz * KINGDOM_SECTOR_SIZE;
    const pad = 68;
    const span = KINGDOM_SECTOR_SIZE - pad * 2;
    const gridN = 15;

    const candidates: CandidateSite[] = [];
    for (let ix = 0; ix < gridN; ix++) {
      for (let iz = 0; iz < gridN; iz++) {
        const jx = (hash2D(sx * 23 + ix * 3, sz * 31 + iz * 5, this.seed + 149) - 0.5) * 34;
        const jz = (hash2D(sx * 41 + ix * 7, sz * 13 + iz * 11, this.seed + 263) - 0.5) * 34;
        const wx = Math.round(baseX + pad + (ix / (gridN - 1)) * span + jx);
        const wz = Math.round(baseZ + pad + (iz / (gridN - 1)) * span + jz);
        const site = this.evaluateSite(wx, wz);
        if (site) candidates.push(site);
      }
    }

    // 3. Guaranteed Scenic Starter Village near (0, 0) + Horizon Neighbor Village (~380m away)
    if (sx === 0 && sz === 0) {
      let bestStart: CandidateSite | null = null;
      let bestStartScore = -Infinity;
      for (let i = 0; i < 36; i++) {
        const ang = (i / 36) * Math.PI * 2;
        const rad = 24 + (i % 4) * 28;
        const wx = Math.round(Math.cos(ang) * rad);
        const wz = Math.round(Math.sin(ang) * rad);
        const s = this.evaluateSite(wx, wz);
        if (!s || s.slope > 5.5) continue;
        const sc = s.fertileScore * 1.4 + s.riverScore * 1.2 + s.seaScore * 1.5 - s.slope * 0.25;
        if (sc > bestStartScore) {
          bestStartScore = sc;
          bestStart = s;
        }
      }
      if (bestStart) {
        landmarks.push(this.buildVillageDescriptor(sx, sz, 99, bestStart, 'town'));
      }
    }

    // 4. Market Towns, Villages & Specialized Hamlets (spaced ~360-480m apart so 1-2 steeples peek over hills!)
    const townCandidates = candidates
      .filter((c) => c.slope <= 5.6 && c.baseY <= SEA_LEVEL + 22)
      .sort((a, b) => {
        const sa = a.seaScore * 1.7 + a.riverScore * 1.35 + a.fertileScore * 1.3 + a.forestScore * 0.8 + a.mountainScore * 0.65;
        const sb = b.seaScore * 1.7 + b.riverScore * 1.35 + b.fertileScore * 1.3 + b.forestScore * 0.8 + b.mountainScore * 0.65;
        return sb - sa;
      });

    let villageCount = 0;
    const maxVillages = 5;
    for (let i = 0; i < townCandidates.length && villageCount < maxVillages; i++) {
      const c = townCandidates[i];
      // Size-scaled spacing: larger villages demand wider hinterlands!
      const tier: 'town' | 'village' | 'hamlet' =
        c.totalRichness > 2.35 ? 'town' : c.totalRichness > 1.55 ? 'village' : 'hamlet';
      const minCityDist = tier === 'town' ? 430 : 350;
      const minTownDist = tier === 'town' ? 410 : tier === 'village' ? 350 : 290;

      if (!isClearOf(c.x, c.z, minCityDist, minTownDist, 240)) continue;
      landmarks.push(this.buildVillageDescriptor(sx, sz, villageCount, c, tier));
      villageCount++;
    }

    // 5. Frontier & Highland Castles (placed logically on Kingdom Borders or elevated strategic ridges!)
    const castleCandidates = candidates
      .filter((c) => c.baseY >= SEA_LEVEL + 9 && c.slope <= 7.5 && c.defenseScore > 0.42)
      .sort((a, b) => b.defenseScore - a.defenseScore);

    let castleCount = 0;
    for (let i = 0; i < castleCandidates.length && castleCount < 2; i++) {
      const c = castleCandidates[i];
      if (!isClearOf(c.x, c.z, 310, 240, 210)) continue;
      const tooCloseCastle = landmarks.some(
        (l) => l.kind === 'castle' && Math.hypot(l.centerX - c.x, l.centerZ - c.z) < 420
      );
      if (tooCloseCastle) continue;
      landmarks.push(this.buildCastleDescriptor(sx, sz, castleCount, c));
      castleCount++;
    }

    // 6. Fertile-Plain Homestead Farms (clustered organically in the agricultural hinterland of cities & villages!)
    const farmCandidates = candidates
      .filter((c) => c.fertileScore > 0.44 && c.slope <= 4.2 && c.seaScore < 0.35)
      .sort((a, b) => b.fertileScore + b.riverScore * 0.5 - (a.fertileScore + a.riverScore * 0.5));

    let farmCount = 0;
    for (let i = 0; i < farmCandidates.length && farmCount < 4; i++) {
      const c = farmCandidates[i];
      if (!isClearOf(c.x, c.z, 195, 165, 145)) continue;
      // Farms thrive within 165m..440m of a market settlement!
      const hasMarketParent = landmarks.some(
        (l) =>
          (l.kind === 'city' || l.kind === 'village') &&
          Math.hypot(l.centerX - c.x, l.centerZ - c.z) < 450
      );
      if (!hasMarketParent && farmCount >= 1) continue;
      landmarks.push(this.buildFarmDescriptor(sx, sz, farmCount, c));
      farmCount++;
    }

    // 7. Remote Ancient Ruins (tucked into rugged hills, deep woods, or coastal cliffs!)
    const ruinCandidates = candidates
      .filter((c) => c.mountainScore > 0.25 || c.forestScore > 0.55 || c.baseY > SEA_LEVEL + 13)
      .sort(
        (a, b) =>
          hash2D(b.x, b.z, this.seed + 719) - hash2D(a.x, a.z, this.seed + 719)
      );

    let ruinCount = 0;
    for (let i = 0; i < ruinCandidates.length && ruinCount < 2; i++) {
      const c = ruinCandidates[i];
      if (!isClearOf(c.x, c.z, 260, 210, 185)) continue;
      landmarks.push(this.buildRuinsDescriptor(sx, sz, ruinCount, c));
      ruinCount++;
    }

    // 8. Synthesize Hierarchical Trade Road Network (Royal Highways + Country Lanes)
    const roads = this.buildSectorRoads(sx, sz, landmarks, neighborHubs);

    const plan: SectorPlan = { sx, sz, landmarks, roads };
    this.sectorCache.set(key, plan);
    return plan;
  }

  /**
   * Checks whether a straight/meandering road corridor stays over dry land or fordable rivers
   * (never drawing stone roads across deep open ocean water!).
   */
  private isLandRoute(ax: number, az: number, bx: number, bz: number): boolean {
    const samples = 9;
    for (let i = 1; i < samples; i++) {
      const t = i / samples;
      const x = Math.round(ax + (bx - ax) * t);
      const z = Math.round(az + (bz - az) * t);
      const q = this.queryRawTerrain(x, z);
      if (q.seaFactor > 0.34 || q.rawHeight < SEA_LEVEL - 4.8) {
        return false;
      }
    }
    return true;
  }

  private buildSectorRoads(
    sx: number,
    sz: number,
    landmarks: LandmarkDescriptor[],
    neighborHubs: MajorHubSeed[]
  ): CachedRoad[] {
    const roads: CachedRoad[] = [];
    const seenPairs = new Set<string>();

    const addRoad = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      tier: 'royal' | 'country',
      paletteIdx: number,
      seedSalt: number
    ) => {
      const key =
        ax < bx || (ax === bx && az < bz)
          ? `${ax},${az}_${bx},${bz}`
          : `${bx},${bz}_${ax},${az}`;
      if (seenPairs.has(key)) return;
      if (!this.isLandRoute(ax, az, bx, bz)) return;
      seenPairs.add(key);

      const pad = 26;
      roads.push({
        ax,
        az,
        bx,
        bz,
        tier,
        kingdomPaletteIdx: paletteIdx,
        seed: (sx * 73856093) ^ (sz * 19349663) ^ seedSalt ^ this.seed,
        minX: Math.min(ax, bx) - pad,
        maxX: Math.max(ax, bx) + pad,
        minZ: Math.min(az, bz) - pad,
        maxZ: Math.max(az, bz) + pad,
      });
    };

    const settlements = landmarks.filter((l) => l.kind !== 'ruins');
    const majorOnes = settlements.filter((l) => l.kind === 'city' || l.kind === 'castle');

    // A. Royal Highways connecting Capitals, Cities, and Border Castles within & across Kingdom borders!
    for (let i = 0; i < majorOnes.length; i++) {
      const a = majorOnes[i];
      for (let j = i + 1; j < majorOnes.length; j++) {
        const b = majorOnes[j];
        if (Math.hypot(a.centerX - b.centerX, a.centerZ - b.centerZ) < 1150) {
          addRoad(
            a.centerX,
            a.centerZ,
            b.centerX,
            b.centerZ,
            'royal',
            a.kingdomPaletteIdx,
            i * 31 + j * 17
          );
        }
      }
      // Link to nearest neighboring sector's Capital / City to form grand inter-kingdom trade routes
      let nearestNeighbor: MajorHubSeed | null = null;
      let nearestDist = 1480;
      for (const nh of neighborHubs) {
        const d = Math.hypot(a.centerX - nh.site.x, a.centerZ - nh.site.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestNeighbor = nh;
        }
      }
      if (nearestNeighbor && a.kind === 'city') {
        addRoad(
          a.centerX,
          a.centerZ,
          nearestNeighbor.site.x,
          nearestNeighbor.site.z,
          'royal',
          a.kingdomPaletteIdx,
          i * 97 + 503
        );
      }
    }

    // B. Country Lanes linking each Village, Hamlet, and Farm to its 1–2 nearest hubs!
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      if (s.kind === 'city') continue;

      const others = settlements
        .filter((o) => o.id !== s.id)
        .map((o) => ({
          o,
          d: Math.hypot(o.centerX - s.centerX, o.centerZ - s.centerZ),
        }))
        .filter((item) => item.d < 680)
        .sort((a, b) => {
          // Prefer connecting toward larger market towns/cities (Central Place hierarchy!)
          const rankA = a.o.kind === 'city' ? -120 : a.o.kind === 'village' ? -45 : 0;
          const rankB = b.o.kind === 'city' ? -120 : b.o.kind === 'village' ? -45 : 0;
          return a.d + rankA - (b.d + rankB);
        });

      const targetLinks = s.kind === 'farm' ? 1 : 2;
      let linked = 0;
      for (const item of others) {
        if (linked >= targetLinks) break;
        const isRoyalLink = s.kind === 'castle' && item.o.kind === 'city';
        addRoad(
          s.centerX,
          s.centerZ,
          item.o.centerX,
          item.o.centerZ,
          isRoyalLink ? 'royal' : 'country',
          s.kingdomPaletteIdx,
          i * 53 + linked * 19
        );
        linked++;
      }
    }

    return roads;
  }

  public getNearbyLandmarks(
    worldX: number,
    worldZ: number,
    sectorRadius = 1
  ): LandmarkDescriptor[] {
    const sx = Math.floor(worldX / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(worldZ / KINGDOM_SECTOR_SIZE);
    // Clamp sectorRadius safely (1 sector = 1280m => 3x3 covers 3,840m × 3,840m!)
    const r = Math.min(1, Math.max(0, sectorRadius));
    const list: LandmarkDescriptor[] = [];
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        for (let i = 0; i < plan.landmarks.length; i++) {
          list.push(plan.landmarks[i]);
        }
      }
    }
    return list;
  }

  public getNearbyRoads(worldX: number, worldZ: number): RoadSegment[] {
    const sx = Math.floor(worldX / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(worldZ / KINGDOM_SECTOR_SIZE);
    const list: RoadSegment[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        for (let i = 0; i < plan.roads.length; i++) {
          list.push(plan.roads[i]);
        }
      }
    }
    return list;
  }

  public sampleRoadAt(x: number, z: number): { onRoad: boolean; tier: 'royal' | 'country' | null } {
    const sx = Math.floor(x / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(z / KINGDOM_SECTOR_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        const roads = plan.roads;
        for (let i = 0; i < roads.length; i++) {
          const r = roads[i];
          if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
          const halfW = r.tier === 'royal' ? 2.85 : 2.1;
          if (distanceToMeanderingRoad(x, z, r) < halfW) {
            return { onRoad: true, tier: r.tier };
          }
        }
      }
    }
    return { onRoad: false, tier: null };
  }

  public isPointOnRoad(x: number, z: number): boolean {
    return this.sampleRoadAt(x, z).onRoad;
  }

  public sampleLandmarkInfluence(
    x: number,
    z: number
  ): { blend: number; landmark: LandmarkDescriptor | null } {
    const sx = Math.floor(x / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(z / KINGDOM_SECTOR_SIZE);

    let bestBlend = 0;
    let bestLandmark: LandmarkDescriptor | null = null;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        const list = plan.landmarks;
        for (let i = 0; i < list.length; i++) {
          const l = list[i];
          const outerR = l.radius + 18;
          if (Math.abs(x - l.centerX) > outerR || Math.abs(z - l.centerZ) > outerR) continue;
          const dist = Math.hypot(x - l.centerX, z - l.centerZ);
          if (dist < outerR) {
            const b = 1 - smoothstep(l.radius * 0.76, outerR, dist);
            if (b > bestBlend) {
              bestBlend = b;
              bestLandmark = l;
            }
          }
        }
      }
    }

    return { blend: bestBlend, landmark: bestLandmark };
  }

  /**
   * Determines the primary economic engine of a settlement strictly from its surrounding geography.
   */
  private determineEconomy(site: CandidateSite, tier: SettlementTier): EconomyType {
    if (site.seaScore >= 0.42) {
      return tier === 'capital' || tier === 'city' ? 'maritime_trade' : 'maritime_fishing';
    }
    if (tier === 'capital') {
      return 'royal_trade';
    }
    const scores: Array<[EconomyType, number]> = [
      ['maritime_fishing', site.seaScore * 1.4 + (site.riverScore > 0.55 ? 0.52 : 0)],
      ['breadbasket_grain', site.fertileScore * 1.2 + site.riverScore * 0.35],
      ['timber_craft', site.forestScore * 1.25],
      ['highland_forge', site.mountainScore * 1.35],
    ];
    scores.sort((a, b) => b[1] - a[1]);
    if (scores[0][1] < 0.38) return 'royal_trade';
    return scores[0][0];
  }

  /**
   * Scans outward from a coastal settlement to build wooden harbor piers extending cleanly
   * over shallow sea/bay waters!
   */
  private buildHarborPiers(site: CandidateSite, radius: number, count: number): HarborPierBlueprint[] {
    if (site.seaScore < 0.35) return [];

    // Find cardinal direction with deepest nearby sea water
    const dirs: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let bestDir: [number, number] = [1, 0];
    let bestWaterScore = -Infinity;

    for (const [dx, dz] of dirs) {
      let waterHits = 0;
      for (let step = radius - 4; step <= radius + 34; step += 6) {
        const q = this.queryRawTerrain(site.x + dx * step, site.z + dz * step);
        if (q.rawHeight <= SEA_LEVEL) waterHits += 1 + q.seaFactor;
      }
      const align = dx * site.seaDirX + dz * site.seaDirZ;
      const score = waterHits + align * 2.5;
      if (score > bestWaterScore) {
        bestWaterScore = score;
        bestDir = [dx, dz];
      }
    }

    if (bestWaterScore < 1.2) return [];

    const piers: HarborPierBlueprint[] = [];
    const perpX = -bestDir[1];
    const perpZ = bestDir[0];

    for (let i = 0; i < count; i++) {
      const lateral = count === 1 ? 0 : (i === 0 ? -7 : 7);
      const startX = site.x + bestDir[0] * (radius - 6) + perpX * lateral;
      const startZ = site.z + bestDir[1] * (radius - 6) + perpZ * lateral;
      piers.push({
        startX,
        startZ,
        dirX: bestDir[0],
        dirZ: bestDir[1],
        length: count > 1 ? 26 : 22,
        width: count > 1 ? 4 : 3,
        baseY: SEA_LEVEL + 1,
      });
    }
    return piers;
  }

  private buildVillageDescriptor(
    sx: number,
    sz: number,
    idx: number,
    site: CandidateSite,
    tier: 'town' | 'village' | 'hamlet'
  ): LandmarkDescriptor {
    const economy = this.determineEconomy(site, tier);
    const economyLabel = ECONOMY_LABELS[economy];
    const isCoastal = economy === 'maritime_fishing' || economy === 'maritime_trade';
    const seedOffset = Math.floor(hash2D(site.x * 0.13, site.z * 0.17, this.seed + idx * 41) * 100000);

    const preList = isCoastal ? COASTAL_PRE : VILLAGE_PRE;
    const sufList = isCoastal ? COASTAL_SUF : VILLAGE_SUF;
    const pIdx = Math.floor(hash2D(site.x + 91, site.z + 17, this.seed) * preList.length);
    const sIdx = Math.floor(hash2D(site.x + 37, site.z + 53, this.seed) * sufList.length);
    const name = `${preList[pIdx]}${sufList[sIdx]}`;

    const radius = tier === 'hamlet' ? 28 : tier === 'village' ? 35 : 43;
    const tierWord =
      isCoastal
        ? tier === 'hamlet'
          ? 'Fishing Cove'
          : tier === 'village'
            ? 'Fishing Village'
            : 'Harbor Town'
        : tier === 'hamlet'
          ? 'Countryside Hamlet'
          : tier === 'village'
            ? 'Pastoral Village'
            : 'Market Town';
    const subtitle = `${tierWord} · ${economyLabel}`;

    const buildings: BuildingBlueprint[] = [];
    const lanterns: LanternAnchor[] = [];
    const chimneys: ChimneyAnchor[] = [];
    const cropFields: CropFieldBlueprint[] = [];
    const npcs: NpcSpawnBlueprint[] = [];
    const flagPoles: FlagPoleBlueprint[] = [
      {
        x: site.x - 5,
        z: site.z - 5,
        baseY: site.baseY,
        height: 9,
        dirX: 1,
        dirZ: 0,
      },
    ];
    const waypoints: Array<[number, number]> = [
      [site.x + 5, site.z],
      [site.x - 5, site.z],
      [site.x, site.z + 5],
      [site.x, site.z - 5],
    ];

    const angleOffset = hash2D(site.x * 0.05, site.z * 0.09, this.seed + 202) * Math.PI * 2;
    const kingdom = site.kingdom;

    const canPlace = (bx: number, bz: number, w: number, d: number, minGap = 3): boolean => {
      const hw = Math.floor(w / 2);
      const hd = Math.floor(d / 2);
      // Do not stamp buildings into deep sea water on coastal sites
      if (this.queryRawTerrain(bx, bz).rawHeight <= SEA_LEVEL - 1) return false;
      for (const other of buildings) {
        const ohw = Math.floor(other.width / 2);
        const ohd = Math.floor(other.depth / 2);
        if (
          Math.abs(bx - other.x) < hw + ohw + minGap &&
          Math.abs(bz - other.z) < hd + ohd + minGap
        ) {
          return false;
        }
      }
      return true;
    };

    const registerBuilding = (b: BuildingBlueprint) => {
      buildings.push(b);
      if (b.hasChimney) {
        chimneys.push({ x: b.chimneyPos[0], y: b.chimneyPos[1], z: b.chimneyPos[2] });
      }
      const frontDist =
        (b.facing < 2 ? Math.floor(b.depth / 2) : Math.floor(b.width / 2)) + 2;
      const frontX = b.x + dirX(b.facing) * frontDist;
      const frontZ = b.z + dirZ(b.facing) * frontDist;
      waypoints.push([frontX, frontZ]);

      if (b.role === 'church') {
        npcs.push({
          role: 'priest',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [site.x, site.z + 4],
            [frontX + 2, frontZ],
          ],
        });
      } else if (b.role === 'village_hall') {
        npcs.push({
          role: 'mayor',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [site.x, site.z - 4],
            [site.x + 4, site.z],
          ],
        });
      } else if (b.role === 'bakery') {
        npcs.push({
          role: 'baker',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [site.x + 2, site.z + 2],
          ],
        });
      } else if (b.role === 'armory') {
        npcs.push({
          role: 'blacksmith',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [frontX + 2, frontZ - 1],
          ],
        });
      } else if (b.role === 'carpenter') {
        npcs.push({
          role: 'carpenter',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [frontX - 2, frontZ + 1],
          ],
        });
      } else if (b.role === 'fish_stall') {
        npcs.push({
          role: 'fishmonger',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [site.x - 3, site.z + 3],
          ],
        });
      } else if (b.role === 'inn') {
        npcs.push({
          role: 'innkeeper',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [frontX + 2, frontZ],
            [site.x - 2, site.z + 2],
          ],
        });
      }
    };

    // 1. Central Market Square Stalls — directly shaped by local economy!
    // Maritime fishing towns sell predominantly fish across multiple stalls!
    const stallCount = tier === 'hamlet' ? 2 : tier === 'village' ? 3 : 4;
    for (let i = 0; i < stallCount; i++) {
      const ang = angleOffset + 0.55 + (i * Math.PI * 2) / stallCount;
      const sx0 = Math.round(site.x + Math.cos(ang) * 8.5);
      const sz0 = Math.round(site.z + Math.sin(ang) * 8.5);
      const facing = facingToward(sx0, sz0, site.x, site.z);
      const stallRole: BuildingRole =
        economy === 'maritime_fishing'
          ? i < stallCount - 1
            ? 'fish_stall'
            : 'market_stall'
          : economy === 'maritime_trade' && i < 2
            ? 'fish_stall'
            : site.riverScore > 0.35 && i === 0
              ? 'fish_stall'
              : 'market_stall';
      const b = createBuildingBlueprint(
        stallRole,
        sx0,
        sz0,
        site.baseY,
        facing,
        kingdom,
        this.seed + i * 37
      );
      if (canPlace(b.x, b.z, b.width, b.depth, 1)) {
        registerBuilding(b);
      }
    }

    // 2. Village Church (ÉGLISE) — Undisputed tallest skyline silhouette on the horizon!
    const churchAngle = angleOffset;
    const churchX = Math.round(site.x + Math.cos(churchAngle) * 18);
    const churchZ = Math.round(site.z + Math.sin(churchAngle) * 18);
    const church = createBuildingBlueprint(
      'church',
      churchX,
      churchZ,
      site.baseY,
      facingToward(churchX, churchZ, site.x, site.z),
      kingdom,
      this.seed + 101
    );
    registerBuilding(church);
    const spirePos: [number, number, number] = [church.x, site.baseY, church.z];

    // 3. Village / Town Hall across the square from the Church!
    const hallAngle = angleOffset + Math.PI;
    const hallX = Math.round(site.x + Math.cos(hallAngle) * 18);
    const hallZ = Math.round(site.z + Math.sin(hallAngle) * 18);
    const hall = createBuildingBlueprint(
      'village_hall',
      hallX,
      hallZ,
      site.baseY,
      facingToward(hallX, hallZ, site.x, site.z),
      kingdom,
      this.seed + 202
    );
    if (canPlace(hall.x, hall.z, hall.width, hall.depth, 2)) {
      registerBuilding(hall);
    }

    // 4. Economy-Driven Specialty Shops + Welcoming Travelers' Inn!
    const shopQueue: BuildingRole[] = ['inn'];
    if (economy === 'maritime_fishing' || economy === 'maritime_trade') {
      shopQueue.push('fish_stall', 'carpenter'); // Boatwright / carpenter + fresh fish market!
      if (tier === 'town') shopQueue.push('bakery', 'fish_stall');
    } else if (economy === 'breadbasket_grain') {
      shopQueue.push('bakery', 'barn');
      if (tier !== 'hamlet') shopQueue.push('carpenter');
    } else if (economy === 'timber_craft') {
      shopQueue.push('carpenter', 'bakery');
      if (tier === 'town') shopQueue.push('carpenter', 'armory');
    } else if (economy === 'highland_forge') {
      shopQueue.push('armory', 'bakery');
      if (tier === 'town') shopQueue.push('armory', 'carpenter');
    } else {
      shopQueue.push('bakery');
      if (tier !== 'hamlet') shopQueue.push('carpenter', 'armory');
    }

    shopQueue.forEach((role, sIdx2) => {
      for (let attempt = 0; attempt < 16; attempt++) {
        const ang = angleOffset + Math.PI * 0.42 + sIdx2 * 1.12 + attempt * 0.44;
        const dist = 17 + (attempt % 3) * 2.5;
        const bx = Math.round(site.x + Math.cos(ang) * dist);
        const bz = Math.round(site.z + Math.sin(ang) * dist);
        const b = createBuildingBlueprint(
          role,
          bx,
          bz,
          site.baseY,
          facingToward(bx, bz, site.x, site.z),
          kingdom,
          this.seed + sIdx2 * 71 + attempt
        );
        if (canPlace(b.x, b.z, b.width, b.depth, 2)) {
          registerBuilding(b);
          break;
        }
      }
    });

    // 5. Residential Cottages & Townhouses scaled to local resource prosperity
    const houseTarget = tier === 'hamlet' ? 3 : tier === 'village' ? 6 : 11;
    let housesPlaced = 0;
    for (let i = 0; i < houseTarget * 4 && housesPlaced < houseTarget; i++) {
      const ring = housesPlaced < 4 ? 0 : 1;
      const ang = angleOffset + 0.3 + i * 0.72 + hash2D(site.x + i, site.z - i, this.seed + 555) * 0.25;
      const dist =
        ring === 0
          ? 18 + hash2D(i * 3, site.x, this.seed) * 6
          : 26 + hash2D(i * 5, site.z, this.seed + 19) * (radius - 31);
      const bx = Math.round(site.x + Math.cos(ang) * dist);
      const bz = Math.round(site.z + Math.sin(ang) * dist);
      const role: BuildingRole = tier === 'town' && housesPlaced % 4 === 0 ? 'townhouse' : 'cottage';
      const b = createBuildingBlueprint(
        role,
        bx,
        bz,
        site.baseY,
        facingToward(bx, bz, site.x, site.z),
        kingdom,
        this.seed + 400 + i * 31
      );
      if (canPlace(b.x, b.z, b.width, b.depth, 2)) {
        registerBuilding(b);
        housesPlaced++;
      }
    }

    // 6. Coastal Harbor Piers for maritime towns & fishing villages!
    const piers = isCoastal ? this.buildHarborPiers(site, radius, tier === 'town' ? 2 : 1) : [];
    for (const pier of piers) {
      // Harbor master flagpole at pier tip + harbor lantern!
      flagPoles.push({
        x: pier.startX + pier.dirX * (pier.length - 1),
        z: pier.startZ + pier.dirZ * (pier.length - 1),
        baseY: pier.baseY,
        height: 8,
        dirX: -pier.dirZ,
        dirZ: pier.dirX,
      });
      waypoints.push([
        pier.startX + pier.dirX * Math.floor(pier.length * 0.5),
        pier.startZ + pier.dirZ * Math.floor(pier.length * 0.5),
      ]);
    }

    // 7. Wheat Crop Fields for agricultural & pastoral villages
    const fieldCount = economy === 'breadbasket_grain' ? 2 : isCoastal ? 0 : 1;
    for (let f = 0; f < fieldCount; f++) {
      const fieldAng = angleOffset + 2.3 + f * 1.4;
      const fx = site.x + Math.round(Math.cos(fieldAng) * (radius - 7));
      const fz = site.z + Math.round(Math.sin(fieldAng) * (radius - 7));
      if (canPlace(fx, fz, 9, 9, 2)) {
        cropFields.push({ x: fx, z: fz, width: 7, depth: 7, baseY: site.baseY });
      }
    }

    // 8. Kingdom-garbed Villagers, Guards & Economy Workers
    const villagerCount = tier === 'hamlet' ? 2 : tier === 'village' ? 3 : 5;
    for (let i = 0; i < villagerCount; i++) {
      const ang = (i / villagerCount) * Math.PI * 2;
      npcs.push({
        role: economy === 'breadbasket_grain' && i === 0 ? 'farmer' : 'villager',
        x: Math.round(site.x + Math.cos(ang) * 4.5),
        z: Math.round(site.z + Math.sin(ang) * 4.5),
        baseY: site.baseY,
        homeWaypoints: waypoints,
      });
    }
    if (tier === 'town') {
      npcs.push({
        role: 'guard',
        x: site.x + 6,
        z: site.z - 6,
        baseY: site.baseY,
        homeWaypoints: [
          [site.x + 6, site.z - 6],
          [site.x - 6, site.z - 6],
          [site.x - 6, site.z + 6],
        ],
      });
    }

    const description = generateLocationDescription({
      kind: 'village',
      tier,
      economy,
      name,
      kingdom,
      site,
      hasPiers: piers.length > 0,
      hasCropFields: cropFields.length > 0,
      buildingCount: buildings.length,
      seed: this.seed + seedOffset,
      lang: 'en',
    });
    const descriptionFr = generateLocationDescription({
      kind: 'village',
      tier,
      economy,
      name,
      kingdom,
      site,
      hasPiers: piers.length > 0,
      hasCropFields: cropFields.length > 0,
      buildingCount: buildings.length,
      seed: this.seed + seedOffset,
      lang: 'fr',
    });
    const subtitleFr = formatLandmarkSubtitle('village', tier, economy, kingdom.shortName, false, 'fr');

    return {
      id: `village_${sx}_${sz}_${idx}`,
      kind: 'village',
      tier,
      economy,
      economyLabel,
      kingdomId: kingdom.id,
      kingdomName: kingdom.name,
      kingdomPaletteIdx: kingdom.paletteIdx,
      name,
      subtitle,
      subtitleFr,
      description,
      descriptionFr,
      centerX: site.x,
      centerZ: site.z,
      baseY: site.baseY,
      radius,
      spirePos,
      buildings,
      piers,
      flagPoles,
      windmill: null,
      cropFields,
      lanterns,
      chimneys,
      waypoints,
      npcs,
      seedOffset,
    };
  }

  private buildCityDescriptor(
    sx: number,
    sz: number,
    idx: number,
    tier: 'capital' | 'city',
    site: CandidateSite
  ): LandmarkDescriptor {
    const economy = this.determineEconomy(site, tier);
    const economyLabel = ECONOMY_LABELS[economy];
    const isPort = economy === 'maritime_trade' || economy === 'maritime_fishing';
    const kingdom = site.kingdom;
    const seedOffset = Math.floor(hash2D(site.x * 0.11, site.z * 0.19, this.seed + idx * 71) * 100000);

    const namePool = isPort ? PORT_CITY_NAMES : CITY_NAMES;
    const nIdx = Math.floor(hash2D(sx * 19 + idx * 7, sz * 29 + 13, this.seed + 41) * namePool.length);
    const name = tier === 'capital' ? `${kingdom.shortName} ${isPort ? 'Port' : 'Crown'}` : namePool[nIdx];

    const subtitle =
      tier === 'capital'
        ? isPort
          ? `Royal Maritime Capital · ${economyLabel}`
          : `Royal Capital · ${economyLabel}`
        : isPort
          ? `Grand Port City · ${economyLabel}`
          : `Walled Regional City · ${economyLabel}`;

    const radius = tier === 'capital' ? 44 : 39;
    const buildings: BuildingBlueprint[] = [];
    const lanterns: LanternAnchor[] = [];
    const chimneys: ChimneyAnchor[] = [];
    const npcs: NpcSpawnBlueprint[] = [];
    const waypoints: Array<[number, number]> = [
      [site.x + 7, site.z],
      [site.x - 7, site.z],
      [site.x, site.z + 7],
      [site.x, site.z - 7],
      [site.x + 16, site.z],
      [site.x - 16, site.z],
      [site.x, site.z + 16],
      [site.x, site.z - 16],
    ];

    // City shops & markets directly match its economy!
    const stallLeft: BuildingRole = isPort ? 'fish_stall' : 'market_stall';
    const stallRight: BuildingRole = isPort || site.riverScore > 0.3 ? 'fish_stall' : 'market_stall';
    const eastShop: BuildingRole = economy === 'timber_craft' ? 'carpenter' : 'bakery';
    const southEastShop: BuildingRole = economy === 'breadbasket_grain' ? 'bakery' : 'armory';

    const cityPlacements: Array<{ role: BuildingRole; dx: number; dz: number; facing: 0 | 1 | 2 | 3 }> = [
      { role: 'church', dx: 0, dz: -18, facing: 0 }, // Grand Cathedral Church North (tallest spire!)
      { role: 'village_hall', dx: -16, dz: -15, facing: 2 },
      { role: eastShop, dx: 15, dz: -15, facing: 3 },
      { role: southEastShop, dx: 16, dz: 13, facing: 3 },
      { role: 'carpenter', dx: -16, dz: 13, facing: 2 },
      { role: 'inn', dx: 13, dz: 23, facing: 1 },
      { role: 'townhouse', dx: -13, dz: 23, facing: 1 },
      { role: stallLeft, dx: -8, dz: 7, facing: 2 },
      { role: stallRight, dx: 8, dz: 7, facing: 3 },
    ];

    let spirePos: [number, number, number] | null = null;
    cityPlacements.forEach((p, i) => {
      const bx = site.x + p.dx;
      const bz = site.z + p.dz;
      const b = createBuildingBlueprint(
        p.role,
        bx,
        bz,
        site.baseY,
        p.facing,
        kingdom,
        this.seed + i * 97
      );
      buildings.push(b);
      if (p.role === 'church') {
        spirePos = [bx, site.baseY, bz];
      }
      if (b.hasChimney) {
        chimneys.push({ x: b.chimneyPos[0], y: b.chimneyPos[1], z: b.chimneyPos[2] });
      }
      const frontDist = (p.facing < 2 ? Math.floor(b.depth / 2) : Math.floor(b.width / 2)) + 2;
      const frontX = bx + dirX(p.facing) * frontDist;
      const frontZ = bz + dirZ(p.facing) * frontDist;
      waypoints.push([frontX, frontZ]);

      if (p.role === 'church') {
        npcs.push({ role: 'priest', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x, site.z - 6]] });
      } else if (p.role === 'bakery') {
        npcs.push({ role: 'baker', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + 6, site.z - 6]] });
      } else if (p.role === 'armory') {
        npcs.push({ role: 'blacksmith', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + 6, site.z + 6]] });
      } else if (p.role === 'carpenter') {
        npcs.push({ role: 'carpenter', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x - 6, site.z + 6]] });
      } else if (p.role === 'fish_stall') {
        npcs.push({ role: 'fishmonger', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + 5, site.z + 5]] });
      } else if (p.role === 'inn') {
        npcs.push({ role: 'innkeeper', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + 8, site.z + 14]] });
      } else if (p.role === 'village_hall') {
        npcs.push({ role: 'mayor', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x - 6, site.z - 6]] });
      }
    });

    // Grand Kingdom Flagpoles flanking the central plaza & city gates
    const flagPoles: FlagPoleBlueprint[] = [
      { x: site.x - 7, z: site.z - 7, baseY: site.baseY, height: 11, dirX: 1, dirZ: 0 },
      { x: site.x + 7, z: site.z - 7, baseY: site.baseY, height: 11, dirX: 1, dirZ: 0 },
      { x: site.x - 5, z: site.z + 29, baseY: site.baseY, height: 10, dirX: 1, dirZ: 0 },
      { x: site.x + 5, z: site.z + 29, baseY: site.baseY, height: 10, dirX: 1, dirZ: 0 },
    ];

    const piers = isPort ? this.buildHarborPiers(site, 31, 2) : [];
    for (const pier of piers) {
      flagPoles.push({
        x: pier.startX + pier.dirX * (pier.length - 1),
        z: pier.startZ + pier.dirZ * (pier.length - 1),
        baseY: pier.baseY,
        height: 9,
        dirX: -pier.dirZ,
        dirZ: pier.dirX,
      });
    }

    npcs.push(
      { role: 'guard', x: site.x + 3, z: site.z + 28, baseY: site.baseY, homeWaypoints: [[site.x + 3, site.z + 28], [site.x - 3, site.z + 28]] },
      { role: 'guard', x: site.x + 28, z: site.z - 3, baseY: site.baseY, homeWaypoints: [[site.x + 28, site.z - 3], [site.x + 28, site.z + 3]] },
      { role: 'guard', x: site.x - 28, z: site.z + 3, baseY: site.baseY, homeWaypoints: [[site.x - 28, site.z + 3], [site.x - 28, site.z - 3]] },
      { role: 'villager', x: site.x - 6, z: site.z + 2, baseY: site.baseY, homeWaypoints: waypoints },
      { role: 'villager', x: site.x + 6, z: site.z - 2, baseY: site.baseY, homeWaypoints: waypoints },
      { role: 'villager', x: site.x, z: site.z + 10, baseY: site.baseY, homeWaypoints: waypoints }
    );

    // Curated streetlamps reserved exclusively for walled cities (central square & south gate)
    const lanternOffsets: Array<[number, number]> = [
      [6, 6], [-6, 6], [6, -6], [-6, -6],
      [4, 29], [-4, 29],
    ];
    for (const [lx, lz] of lanternOffsets) {
      lanterns.push({ x: site.x + lx, y: site.baseY + 4, z: site.z + lz });
    }

    const description = generateLocationDescription({
      kind: 'city',
      tier,
      economy,
      name,
      kingdom,
      site,
      hasPiers: piers.length > 0,
      hasCropFields: false,
      buildingCount: buildings.length,
      seed: this.seed + seedOffset,
      lang: 'en',
    });
    const descriptionFr = generateLocationDescription({
      kind: 'city',
      tier,
      economy,
      name,
      kingdom,
      site,
      hasPiers: piers.length > 0,
      hasCropFields: false,
      buildingCount: buildings.length,
      seed: this.seed + seedOffset,
      lang: 'fr',
    });
    const subtitleFr = formatLandmarkSubtitle('city', tier, economy, kingdom.shortName, false, 'fr');

    return {
      id: `city_${sx}_${sz}_${idx}`,
      kind: 'city',
      tier,
      economy,
      economyLabel,
      kingdomId: kingdom.id,
      kingdomName: kingdom.name,
      kingdomPaletteIdx: kingdom.paletteIdx,
      name,
      subtitle,
      subtitleFr,
      description,
      descriptionFr,
      centerX: site.x,
      centerZ: site.z,
      baseY: site.baseY,
      radius,
      spirePos,
      buildings,
      piers,
      flagPoles,
      windmill: null,
      cropFields: [],
      lanterns,
      chimneys,
      waypoints,
      npcs,
      seedOffset,
    };
  }

  private buildCastleDescriptor(
    sx: number,
    sz: number,
    idx: number,
    site: CandidateSite
  ): LandmarkDescriptor {
    const nIdx = Math.floor(hash2D(site.x + 71, site.z + 19, this.seed) * CASTLE_NAMES.length);
    const name = CASTLE_NAMES[nIdx];
    const kingdom = site.kingdom;
    const isFrontier = site.borderFactor > 0.38;
    const radius = 26;

    const waypoints: Array<[number, number]> = [
      [site.x - 8, site.z + 10],
      [site.x + 8, site.z + 10],
      [site.x, site.z + 14],
      [site.x - 8, site.z - 6],
      [site.x + 8, site.z - 6],
    ];

    const lanterns: LanternAnchor[] = [];

    const flagPoles: FlagPoleBlueprint[] = [
      { x: site.x, z: site.z, baseY: site.baseY + 12, height: 11, dirX: 1, dirZ: 0 },
      { x: site.x - 5, z: site.z + 16, baseY: site.baseY + 7, height: 8, dirX: 1, dirZ: 0 },
      { x: site.x + 5, z: site.z + 16, baseY: site.baseY + 7, height: 8, dirX: 1, dirZ: 0 },
    ];

    const npcs: NpcSpawnBlueprint[] = [
      { role: 'guard', x: site.x - 3, z: site.z + 14, baseY: site.baseY, homeWaypoints: [[site.x - 3, site.z + 14], [site.x - 8, site.z + 10]] },
      { role: 'guard', x: site.x + 3, z: site.z + 14, baseY: site.baseY, homeWaypoints: [[site.x + 3, site.z + 14], [site.x + 8, site.z + 10]] },
      { role: 'mayor', x: site.x, z: site.z - 2, baseY: site.baseY, homeWaypoints: [[site.x, site.z - 2], [site.x, site.z + 4]] },
    ];

    const seedOffset = Math.floor(hash2D(site.x, site.z, this.seed + 313) * 100000);
    const description = generateLocationDescription({
      kind: 'castle',
      tier: 'castle',
      economy: 'frontier_defense',
      name,
      kingdom,
      site,
      hasPiers: false,
      hasCropFields: false,
      buildingCount: 0,
      seed: this.seed + seedOffset,
      lang: 'en',
    });
    const descriptionFr = generateLocationDescription({
      kind: 'castle',
      tier: 'castle',
      economy: 'frontier_defense',
      name,
      kingdom,
      site,
      hasPiers: false,
      hasCropFields: false,
      buildingCount: 0,
      seed: this.seed + seedOffset,
      lang: 'fr',
    });
    const subtitleFr = formatLandmarkSubtitle(
      'castle',
      'castle',
      'frontier_defense',
      kingdom.shortName,
      isFrontier,
      'fr'
    );

    return {
      id: `castle_${sx}_${sz}_${idx}`,
      kind: 'castle',
      tier: 'castle',
      economy: 'frontier_defense',
      economyLabel: ECONOMY_LABELS.frontier_defense,
      kingdomId: kingdom.id,
      kingdomName: kingdom.name,
      kingdomPaletteIdx: kingdom.paletteIdx,
      name,
      subtitle: isFrontier
        ? `Frontier Border Keep · ${kingdom.shortName}`
        : `Highland Citadel · ${kingdom.shortName}`,
      subtitleFr,
      description,
      descriptionFr,
      centerX: site.x,
      centerZ: site.z,
      baseY: site.baseY,
      radius,
      spirePos: [site.x, site.baseY, site.z],
      buildings: [],
      piers: [],
      flagPoles,
      windmill: null,
      cropFields: [],
      lanterns,
      chimneys: [{ x: site.x + 5.5, y: site.baseY + 15.5, z: site.z - 5.5 }],
      waypoints,
      npcs,
      seedOffset,
    };
  }

  private buildFarmDescriptor(
    sx: number,
    sz: number,
    idx: number,
    site: CandidateSite
  ): LandmarkDescriptor {
    const nIdx = Math.floor(hash2D(site.x + 43, site.z + 83, this.seed) * FARM_NAMES.length);
    const name = FARM_NAMES[nIdx];
    const kingdom = site.kingdom;
    const radius = 24;

    const farmhouse = createBuildingBlueprint('cottage', site.x - 8, site.z - 6, site.baseY, 0, kingdom, this.seed + 31);
    const barn = createBuildingBlueprint('barn', site.x + 9, site.z - 5, site.baseY, 3, kingdom, this.seed + 67);

    const windmill: WindmillBlueprint = {
      x: site.x - 11,
      z: site.z + 9,
      baseY: site.baseY,
      height: 11,
      facing: 2,
      hubPos: [site.x - 11 + 3.7, site.baseY + 9.5, site.z + 9.5],
    };

    const cropFields: CropFieldBlueprint[] = [
      { x: site.x + 4, z: site.z + 10, width: 13, depth: 9, baseY: site.baseY },
      { x: site.x - 1, z: site.z - 14, width: 11, depth: 7, baseY: site.baseY },
    ];

    const waypoints: Array<[number, number]> = [
      [site.x, site.z],
      [site.x - 6, site.z + 1],
      [site.x + 4, site.z + 3],
      [site.x - 3, site.z + 10],
    ];

    const npcs: NpcSpawnBlueprint[] = [
      { role: 'farmer', x: site.x, z: site.z + 3, baseY: site.baseY, homeWaypoints: waypoints },
      { role: 'farmer', x: site.x + 4, z: site.z + 1, baseY: site.baseY, homeWaypoints: waypoints },
    ];

    const seedOffset = Math.floor(hash2D(site.x, site.z, this.seed + 521) * 100000);
    const description = generateLocationDescription({
      kind: 'farm',
      tier: 'farm',
      economy: 'breadbasket_grain',
      name,
      kingdom,
      site,
      hasPiers: false,
      hasCropFields: true,
      buildingCount: 2,
      seed: this.seed + seedOffset,
      lang: 'en',
    });
    const descriptionFr = generateLocationDescription({
      kind: 'farm',
      tier: 'farm',
      economy: 'breadbasket_grain',
      name,
      kingdom,
      site,
      hasPiers: false,
      hasCropFields: true,
      buildingCount: 2,
      seed: this.seed + seedOffset,
      lang: 'fr',
    });
    const subtitleFr = formatLandmarkSubtitle(
      'farm',
      'farm',
      'breadbasket_grain',
      kingdom.shortName,
      false,
      'fr'
    );

    return {
      id: `farm_${sx}_${sz}_${idx}`,
      kind: 'farm',
      tier: 'farm',
      economy: 'breadbasket_grain',
      economyLabel: ECONOMY_LABELS.breadbasket_grain,
      kingdomId: kingdom.id,
      kingdomName: kingdom.name,
      kingdomPaletteIdx: kingdom.paletteIdx,
      name,
      subtitle: 'Fertile Valley Homestead · Grain & Flour',
      subtitleFr,
      description,
      descriptionFr,
      centerX: site.x,
      centerZ: site.z,
      baseY: site.baseY,
      radius,
      spirePos: null,
      buildings: [farmhouse, barn],
      piers: [],
      flagPoles: [],
      windmill,
      cropFields,
      lanterns: [],
      chimneys: farmhouse.hasChimney
        ? [{ x: farmhouse.chimneyPos[0], y: farmhouse.chimneyPos[1], z: farmhouse.chimneyPos[2] }]
        : [],
      waypoints,
      npcs,
      seedOffset,
    };
  }

  private buildRuinsDescriptor(
    sx: number,
    sz: number,
    idx: number,
    site: CandidateSite
  ): LandmarkDescriptor {
    const nIdx = Math.floor(hash2D(site.x + 29, site.z + 61, this.seed) * RUIN_NAMES.length);
    const name = RUIN_NAMES[nIdx];
    const kingdom = site.kingdom;
    const seedOffset = Math.floor(hash2D(site.x, site.z, this.seed + 773) * 100000);
    const description = generateLocationDescription({
      kind: 'ruins',
      tier: 'ruins',
      economy: 'ancient_relic',
      name,
      kingdom,
      site,
      hasPiers: false,
      hasCropFields: false,
      buildingCount: 0,
      seed: this.seed + seedOffset,
      lang: 'en',
    });
    const descriptionFr = generateLocationDescription({
      kind: 'ruins',
      tier: 'ruins',
      economy: 'ancient_relic',
      name,
      kingdom,
      site,
      hasPiers: false,
      hasCropFields: false,
      buildingCount: 0,
      seed: this.seed + seedOffset,
      lang: 'fr',
    });
    const subtitleFr = formatLandmarkSubtitle(
      'ruins',
      'ruins',
      'ancient_relic',
      kingdom.shortName,
      false,
      'fr'
    );

    return {
      id: `ruins_${sx}_${sz}_${idx}`,
      kind: 'ruins',
      tier: 'ruins',
      economy: 'ancient_relic',
      economyLabel: ECONOMY_LABELS.ancient_relic,
      kingdomId: kingdom.id,
      kingdomName: kingdom.name,
      kingdomPaletteIdx: kingdom.paletteIdx,
      name,
      subtitle: 'Ancient Overgrown Ruins',
      subtitleFr,
      description,
      descriptionFr,
      centerX: site.x,
      centerZ: site.z,
      baseY: site.baseY,
      radius: 17,
      spirePos: null,
      buildings: [],
      piers: [],
      flagPoles: [],
      windmill: null,
      cropFields: [],
      lanterns: [],
      chimneys: [],
      waypoints: [],
      npcs: [],
      seedOffset,
    };
  }
}

function generateLocationDescription(params: {
  kind: LandmarkKind;
  tier: SettlementTier;
  economy: EconomyType;
  name: string;
  kingdom: KingdomDescriptor;
  site: CandidateSite;
  hasPiers: boolean;
  hasCropFields: boolean;
  buildingCount: number;
  seed: number;
  lang: Language;
}): string {
  const { kind, tier, economy, kingdom, site, hasPiers, hasCropFields, seed, lang } = params;
  const pick = <T,>(arr: readonly T[], salt: number): T =>
    arr[Math.floor(hash2D(site.x + salt * 17, site.z - salt * 13, seed) * arr.length)];

  if (lang === 'fr') {
    const kName = translateKingdomName(kingdom.name, 'fr');
    const settingPhrase =
      site.seaScore > 0.35
        ? pick(
            [
              'perché au bord d’une baie aux parfums d’embruns',
              'blotti contre une anse abritée de la grande mer',
              'surplombant les hauts-fonds et la brise marine',
            ],
            1
          )
        : site.riverScore > 0.35
          ? pick(
              [
                'niché dans un méandre d’une rivière limpide',
                'établi près de berges fertiles et de gués moussus',
                'bâti là où des eaux calmes nourrissent le fond de la vallée',
              ],
              2
            )
          : site.mountainScore > 0.38
            ? pick(
                [
                  'taillé sur les contreforts balayés par les vents',
                  'dressé sous les crêtes pierreuses et l’air vif des montagnes',
                  'adossé à des pentes rocheuses riches en minerai de fer',
                ],
                3
              )
            : site.forestScore > 0.38
              ? pick(
                  [
                    'abrité dans une clairière parfumée de grands arbres',
                    'entouré de bois denses et de sous-bois moussus',
                    'posé là où les chemins forestiers rejoignent les prés',
                  ],
                  4
                )
              : pick(
                  [
                    'reposant au cœur de prairies vallonnées et ensoleillées',
                    'entouré de vastes plaines pastorales et de haies bocagères',
                    'établi doucement parmi les collines de la campagne',
                  ],
                  5
                );

    if (kind === 'ruins') {
      const origin = pick(
        [
          'Des colonnes usées et des arches effondrées',
          'Des socles couverts de mousse et des remparts brisés',
          'Des monolithes gravés et des dalles enfouies',
          'Des voûtes envahies de lierre et des marches oubliées',
        ],
        11
      );
      const tail = pick(
        [
          'sont tout ce qu’il reste d’un ancien domaine antérieur aux couronnes actuelles.',
          'marquent un sanctuaire disparu dont les bâtisseurs n’ont laissé aucune chronique.',
          'demeurent ici en silence, attirant les voyageurs curieux à la tombée du jour.',
          'reposent dans le calme, leurs pierres reprises par les fleurs sauvages et la mousse.',
        ],
        12
      );
      return `${origin}, ${settingPhrase}, ${tail}`;
    }

    if (kind === 'farm') {
      const farmLead = pick(
        [
          'Une ferme laborieuse de la campagne',
          'Un domaine familial baigné de soleil',
          'Une belle métairie céréalière',
        ],
        21
      );
      const farmDetail = pick(
        [
          `dont le moulin à vent moud le blé doré pour les marchés de ${kingdom.shortName}.`,
          `cultivant des parcelles de blé mûr et des granges de bois sous la bannière de ${kingdom.shortName}.`,
          `fournissant aux boulangeries voisines une farine fraîchement moulue en toute saison.`,
        ],
        22
      );
      return `${farmLead}, ${settingPhrase}, ${farmDetail}`;
    }

    if (kind === 'castle') {
      const isFrontier = site.borderFactor > 0.38;
      const keepType = isFrontier
        ? pick(
            [
              `Une forteresse frontalière du ${kName}`,
              `Un bastion frontalier vigilant aux couleurs de ${kingdom.shortName}`,
            ],
            31
          )
        : pick(
            [
              `Une citadelle de pierre du ${kName}`,
              `Un haut bastion fidèle au ${kName}`,
            ],
            32
          );
      const keepRole = isFrontier
        ? pick(
            [
              'surveillant les routes des marches et échangeant des signaux avec les garnisons voisines.',
              'gardant les cols frontaliers et offrant un abri sûr aux patrouilles et voyageurs.',
            ],
            33
          )
        : pick(
            [
              'dominant les vallées alentour depuis ses remparts crénelés.',
              'veillant sur les routes marchandes et les villages paisibles en contrebas.',
            ],
            34
          );
      return `${keepType}, ${settingPhrase}, ${keepRole}`;
    }

    if (kind === 'city') {
      const cityLead =
        tier === 'capital'
          ? hasPiers
            ? `Capitale maritime royale (${kName}), ${settingPhrase}`
            : `Capitale royale (${kName}), ${settingPhrase}`
          : hasPiers
            ? `Cité portuaire fortifiée (${kName}), ${settingPhrase}`
            : `Fière cité régionale fortifiée (${kName}), ${settingPhrase}`;
      const cityDetail =
        economy === 'maritime_trade' || economy === 'maritime_fishing'
          ? 'Ses jetées en bois avancent sur la marée entre avenues éclairées de lanternes, étals de poisson et haute flèche de cathédrale.'
          : economy === 'highland_forge'
            ? 'Le chant des enclumes résonne sous les remparts de pierre, le clocher et les larges avenues pavées.'
            : 'Places pavées, ateliers d’artisans et haut clocher de cathédrale rythment les grandes routes royales.';
      return `${cityLead}. ${cityDetail}`;
    }

    const sizeLead =
      tier === 'town'
        ? `Un bourg ${economy === 'maritime_fishing' || economy === 'maritime_trade' ? 'portuaire animé' : 'marchand prospère'} de ${kingdom.shortName}`
        : tier === 'village'
          ? `Un paisible village ${economy === 'maritime_fishing' ? 'de pêcheurs' : 'paroissial'} de ${kingdom.shortName}`
          : `Un calme hameau ${economy === 'maritime_fishing' ? 'côtier' : 'champêtre'} de ${kingdom.shortName}`;

    let economyTail: string;
    if (economy === 'maritime_fishing' || economy === 'maritime_trade') {
      economyTail = hasPiers
        ? 'Des jetées patinées, des étals de poisson frais et un haut clocher accueillent les barques au retour de la marée.'
        : 'Les filets sèchent près des chaumières tandis que les poissonniers vendent la pêche du matin sous le clocher.';
    } else if (economy === 'breadbasket_grain') {
      economyTail = hasCropFields
        ? 'Des champs de blé doré entourent les maisons, emplissant la place d’une douce odeur de pain chaud.'
        : 'Des terres fertiles nourrissent sa boulangerie, son auberge accueillante et sa place ensoleillée.';
    } else if (economy === 'timber_craft') {
      economyTail =
        'Des piles de bois de charpente et les ateliers des menuisiers bordent la place au pied du clocher.';
    } else if (economy === 'highland_forge') {
      economyTail =
        'La fumée de la forge s’élève doucement, transformant le minerai des collines en outils solides et ferrures.';
    } else {
      economyTail =
        'Une auberge chaleureuse, des étals en bois et un clocher visible de loin au-dessus des collines rythment la vie locale.';
    }

    return `${sizeLead}, ${settingPhrase}. ${economyTail}`;
  }

  const settingPhrase =
    site.seaScore > 0.35
      ? pick(
          [
            'perched along a salt-scented bay',
            'tucked beside a sheltered cove of the open sea',
            'overlooking the tidal shallows and sea breeze',
          ],
          1
        )
      : site.riverScore > 0.35
        ? pick(
            [
              'nestled along a clear winding river bend',
              'settled beside fertile riverbanks and mossy stone fords',
              'built where calm river waters nourish the valley floor',
            ],
            2
          )
        : site.mountainScore > 0.38
          ? pick(
              [
                'carved into the wind-swept highland foothills',
                'standing beneath stony ridges and crisp mountain air',
                'anchored against rocky slopes rich with ironstone',
              ],
              3
            )
          : site.forestScore > 0.38
            ? pick(
                [
                  'sheltered inside a fragrant clearing of tall timber',
                  'ringed by dense woodland and quiet mossy glades',
                  'set where forest logging tracks meet the meadow',
                ],
                4
              )
            : pick(
                [
                  'resting amid sun-drenched rolling meadows',
                  'surrounded by wide pastoral plains and hedgerows',
                  'set gently in the open countryside hills',
                ],
                5
              );

  if (kind === 'ruins') {
    const origin = pick(
      [
        'Weathered stone columns and collapsed arches',
        'Moss-draped plinths and shattered watch-walls',
        'Silent carved monoliths and sunken flagstone courts',
        'Overgrown vaults and vine-wrapped temple steps',
      ],
      11
    );
    const tail = pick(
      [
        'are all that remain of an older realm forgotten before the current crowns.',
        'mark a vanished sanctuary whose builders left neither banners nor chronicles.',
        'linger quietly here, drawing curious wanderers and whispering stories at dusk.',
        'rest in stillness, their cracked masonry reclaimed by wildflowers and moss.',
      ],
      12
    );
    return `${origin} ${settingPhrase} ${tail}`;
  }

  if (kind === 'farm') {
    const farmLead = pick(
      [
        'A hardworking countryside homestead',
        'A sunlit family steading',
        'A tidy grain-growing estate',
      ],
      21
    );
    const farmDetail = pick(
      [
        `whose creaking windmill grinds golden wheat for the markets of ${kingdom.shortName}.`,
        `tending terraced rows of ripe grain and red-timber barns under the banner of ${kingdom.shortName}.`,
        `keeping the neighboring parish bakeries stocked with fresh-milled flour through every season.`,
      ],
      22
    );
    return `${farmLead} ${settingPhrase}, ${farmDetail}`;
  }

  if (kind === 'castle') {
    const isFrontier = site.borderFactor > 0.38;
    const keepType = isFrontier
      ? pick(
          [
            `A fortified frontier keep of ${kingdom.name}`,
            `A vigilant border stronghold flying the colors of ${kingdom.shortName}`,
          ],
          31
        )
      : pick(
          [
            `A storied stone citadel of ${kingdom.name}`,
            `A lofty highland bastion sworn to ${kingdom.name}`,
          ],
          32
        );
    const keepRole = isFrontier
      ? pick(
          [
            'watching the marchland roads and signaling distant garrisons along the border.',
            'guarding the boundary passes and offering shelter to patrols and passing wayfarers.',
          ],
          33
        )
      : pick(
          [
            'commanding the surrounding valleys from high crenellated battlements.',
            'keeping watch over trade highways and valley villages far below its towers.',
          ],
          34
        );
    return `${keepType} ${settingPhrase}, ${keepRole}`;
  }

  if (kind === 'city') {
    const cityLead =
      tier === 'capital'
        ? hasPiers
          ? `The royal maritime capital of ${kingdom.name}, ${settingPhrase}`
          : `The crowned royal capital of ${kingdom.name}, ${settingPhrase}`
        : hasPiers
          ? `A bustling walled port city of ${kingdom.name}, ${settingPhrase}`
          : `A proud walled regional city of ${kingdom.name}, ${settingPhrase}`;
    const cityDetail =
      economy === 'maritime_trade' || economy === 'maritime_fishing'
        ? 'Timber piers jut into the tide alongside lantern-lit boulevards, fishmongers, and a towering cathedral spire.'
        : economy === 'highland_forge'
          ? 'The ring of guild anvils echoes beneath stone ramparts, tall church bells, and broad paved avenues.'
          : 'Cobblestone squares, lively guild workshops, and a lofty cathedral steeple anchor the realm’s royal highways.';
    return `${cityLead}. ${cityDetail}`;
  }

  // Villages, market towns & hamlets
  const sizeLead =
    tier === 'town'
      ? `A thriving ${economy === 'maritime_fishing' || economy === 'maritime_trade' ? 'harbor market town' : 'countryside market town'} of ${kingdom.shortName}`
      : tier === 'village'
        ? `A peaceful ${economy === 'maritime_fishing' ? 'fishing village' : 'parish village'} of ${kingdom.shortName}`
        : `A quiet ${economy === 'maritime_fishing' ? 'coastal cove hamlet' : 'rural hamlet'} of ${kingdom.shortName}`;

  let economyTail: string;
  if (economy === 'maritime_fishing' || economy === 'maritime_trade') {
    economyTail = hasPiers
      ? 'Weathered piers, salt-air fish stalls, and a tall parish steeple greet boats returning with the morning catch.'
      : 'Nets dry beside the cottages while fishmongers trade the day’s haul beneath the church bell tower.';
  } else if (economy === 'breadbasket_grain') {
    economyTail = hasCropFields
      ? 'Golden wheat plots frame the cottages, filling the square with the scent of warm hearth-baked bread.'
      : 'Fertile soils sustain its lively bakery, travelers’ inn, and sunlit parish square.';
  } else if (economy === 'timber_craft') {
    economyTail = 'Stacked lumber and busy carpenters’ benches line the square beneath its unmistakable church spire.';
  } else if (economy === 'highland_forge') {
    economyTail = 'Coal smoke curls from the village smithy, turning highland ore into sturdy tools and horseshoes.';
  } else {
    economyTail = 'A welcoming inn, timber market stalls, and a tall church steeple visible across the hills anchor daily life.';
  }

  return `${sizeLead} ${settingPhrase}. ${economyTail}`;
}

function createBuildingBlueprint(
  role: BuildingRole,
  x: number,
  z: number,
  baseY: number,
  facing: 0 | 1 | 2 | 3,
  kingdom: KingdomDescriptor,
  seed: number
): BuildingBlueprint {
  const theme = kingdom.theme;
  let width = 7;
  let depth = 7;
  let wallHeight = 4;
  let stories: 1 | 2 = 1;
  let roofVoxel = theme.primaryRoof;
  let wallVoxel = theme.wallPlaster;
  const masonryVoxel = theme.masonry;
  const trimVoxel = theme.trimWood;
  let hasChimney = true;

  if (role === 'church') {
    const ns = facing === 0 || facing === 1;
    width = ns ? 9 : 13;
    depth = ns ? 13 : 9;
    wallHeight = 6;
    stories = 2;
    // Churches use dignified dark slate or kingdom blue-slate for unmistakable spire contrast
    roofVoxel =
      theme.primaryRoof === VoxelId.ROOF_ROYAL_BLUE || theme.primaryRoof === VoxelId.ROOF_EMERALD
        ? theme.primaryRoof
        : VoxelId.DARK_SLATE;
    wallVoxel = theme.wallPlaster;
    hasChimney = false;
  } else if (role === 'village_hall') {
    width = 11;
    depth = 9;
    wallHeight = 6;
    stories = 2;
    roofVoxel = theme.primaryRoof;
    hasChimney = true;
  } else if (role === 'inn') {
    width = 11;
    depth = 9;
    wallHeight = 6;
    stories = 2;
    roofVoxel = theme.primaryRoof;
    hasChimney = true;
  } else if (role === 'bakery') {
    width = 9;
    depth = 7;
    wallHeight = 4;
    roofVoxel = theme.primaryRoof;
    hasChimney = true;
  } else if (role === 'armory') {
    width = 9;
    depth = 7;
    wallHeight = 4;
    roofVoxel = VoxelId.DARK_SLATE;
    wallVoxel = theme.masonry;
    hasChimney = true;
  } else if (role === 'carpenter') {
    width = 9;
    depth = 7;
    wallHeight = 4;
    roofVoxel = theme.secondaryRoof;
    hasChimney = false;
  } else if (role === 'fish_stall') {
    width = 5;
    depth = 3;
    wallHeight = 3;
    roofVoxel = VoxelId.AWNING_BLUE;
    hasChimney = false;
  } else if (role === 'townhouse') {
    width = 7;
    depth = 7;
    wallHeight = 6;
    stories = 2;
    roofVoxel = hash2D(x, z, seed) > 0.35 ? theme.primaryRoof : theme.secondaryRoof;
    hasChimney = true;
  } else if (role === 'barn') {
    width = 9;
    depth = 11;
    wallHeight = 5;
    roofVoxel = theme.primaryRoof;
    wallVoxel = VoxelId.ROOF_TERRACOTTA;
    hasChimney = false;
  } else if (role === 'market_stall') {
    width = 5;
    depth = 3;
    wallHeight = 3;
    roofVoxel = VoxelId.AWNING_STRIPE;
    hasChimney = false;
  } else {
    // Cozy Kingdom-styled cottage (low roofline so church towers above!)
    width = hash2D(x, z, seed + 11) > 0.45 ? 7 : 5;
    depth = hash2D(x + 3, z - 5, seed + 23) > 0.45 ? 7 : 5;
    wallHeight = 4;
    roofVoxel = hash2D(x, z, seed + 89) > 0.32 ? theme.primaryRoof : theme.secondaryRoof;
    hasChimney = hash2D(x - 3, z + 8, seed + 55) > 0.3;
  }

  const halfW = Math.floor(width / 2);
  const halfD = Math.floor(depth / 2);
  const chimX = x + halfW - 1;
  const chimZ = z - halfD + 1;
  const chimY = baseY + wallHeight + Math.ceil(Math.min(width, depth) / 2) + 2;

  return {
    role,
    x,
    z,
    baseY,
    width,
    depth,
    wallHeight,
    stories,
    roofVoxel,
    wallVoxel,
    masonryVoxel,
    trimVoxel,
    kingdomPaletteIdx: kingdom.paletteIdx,
    facing,
    hasChimney,
    chimneyPos: [chimX + 0.5, chimY + 0.6, chimZ + 0.5],
  };
}

function facingToward(bx: number, bz: number, tx: number, tz: number): 0 | 1 | 2 | 3 {
  const dx = tx - bx;
  const dz = tz - bz;
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 2 : 3;
  return dz > 0 ? 0 : 1;
}

function dirX(facing: 0 | 1 | 2 | 3): number {
  return facing === 2 ? 1 : facing === 3 ? -1 : 0;
}

function dirZ(facing: 0 | 1 | 2 | 3): number {
  return facing === 0 ? 1 : facing === 1 ? -1 : 0;
}

export function sampleMeanderingRoadPoint(
  r: RoadSegment,
  t: number
): { x: number; z: number; dx: number; dz: number; length: number } {
  const vx = r.bx - r.ax;
  const vz = r.bz - r.az;
  const len = Math.max(1, Math.hypot(vx, vz));
  const perpX = -vz / len;
  const perpZ = vx / len;
  const ampBase = r.tier === 'royal' ? 14.0 : 18.0;
  const phase = (r.seed & 255) * 0.05;

  const evalAt = (u: number): [number, number] => {
    const waveAmp = ampBase * Math.sin(u * Math.PI);
    const offset = Math.sin(u * Math.PI * 2 + phase) * waveAmp;
    return [r.ax + vx * u + perpX * offset, r.az + vz * u + perpZ * offset];
  };

  const tc = Math.max(0.02, Math.min(0.98, t));
  const [x, z] = evalAt(tc);
  const eps = 0.004;
  const [x2, z2] = evalAt(Math.min(0.99, tc + eps));
  const tdx = x2 - x;
  const tdz = z2 - z;
  const tLen = Math.max(0.0001, Math.hypot(tdx, tdz));
  return { x, z, dx: tdx / tLen, dz: tdz / tLen, length: len };
}

export function distanceToMeanderingRoad(px: number, pz: number, r: RoadSegment): number {
  const vx = r.bx - r.ax;
  const vz = r.bz - r.az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1) return Infinity;
  const tRaw = ((px - r.ax) * vx + (pz - r.az) * vz) / lenSq;
  if (tRaw < 0.025 || tRaw > 0.975) return Infinity;

  const len = Math.sqrt(lenSq);
  const perpX = -vz / len;
  const perpZ = vx / len;
  const waveAmp = (r.tier === 'royal' ? 14.0 : 18.0) * Math.sin(tRaw * Math.PI);
  const phase = (r.seed & 255) * 0.05;
  const offset = Math.sin(tRaw * Math.PI * 2 + phase) * waveAmp;

  const cx = r.ax + vx * tRaw + perpX * offset;
  const cz = r.az + vz * tRaw + perpZ * offset;
  return Math.hypot(px - cx, pz - cz);
}
