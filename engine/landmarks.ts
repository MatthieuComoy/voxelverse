import {
  EXCLUSION_RADIUS_CAPITAL,
  EXCLUSION_RADIUS_CITY,
  EXCLUSION_RADIUS_POI,
  EXCLUSION_RADIUS_VILLAGE,
  KINGDOM_SECTOR_SIZE,
  SEA_LEVEL,
} from '../constants';
import {
  ArchitecturalStyle,
  BiomeId,
  BiomePoiProximityTier,
  BuildingBlueprint,
  BuildingRole,
  BuildingScaleTier,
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
  RoadBridgeSpan,
  RoadSegment,
  SettlementStreetSegment,
  SettlementTier,
  VoxelId,
  WindmillBlueprint,
} from '../types';
import { formatLandmarkSubtitle, Language, translateKingdomName } from '../i18n';
import {
  BiomePoiSpec,
  getBiomePoisForBiome,
  getPoiSettlementMargin,
} from './biomePoiCatalog';
import { selectBuildingPrefabProfile } from './buildingPrefabs';
import { KingdomRegistry } from './kingdoms';
import {
  buildMountainMinePlan,
  MountainMineSiteMatch,
  sampleMineForecourtBlend,
  snapCandidateToMountainFace,
} from './mineGenerator';
import { hash2D, smoothstep } from './noise';

export interface RawTerrainQuery {
  rawHeight: number;
  waterLevel?: number;
  waterfallTopY?: number;
  waterfallBottomY?: number;
  waterfallFactor?: number;
  alpineLakeFactor?: number;
  alpineWater?: boolean;
  riverFactor: number;
  seaFactor: number;
  coastFactor: number;
  mountainFactor: number;
  moisture: number;
  temperature: number;
  fertility: number;
  groveMask?: number;
  regionBiome: BiomeId;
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
  archStyle: ArchitecturalStyle;
  regionBiome: BiomeId;
}

function deriveArchStyle(regionBiome: BiomeId): ArchitecturalStyle {
  if (regionBiome === BiomeId.GOLDEN_DESERT) return 'arabic';
  if (regionBiome === BiomeId.TROPICAL_JUNGLE) return 'asian_hindu';
  if (regionBiome === BiomeId.FROZEN_TUNDRA) return 'sami';
  return 'medieval';
}

export function getLandmarkExclusionRadius(kind: LandmarkKind, tier: SettlementTier): number {
  if (kind === 'city') {
    return tier === 'capital' ? EXCLUSION_RADIUS_CAPITAL : EXCLUSION_RADIUS_CITY;
  }
  if (kind === 'village') {
    return EXCLUSION_RADIUS_VILLAGE;
  }
  return EXCLUSION_RADIUS_POI;
}

interface MajorHubSeed {
  kind: 'city';
  tier: 'capital' | 'city';
  exclusionR: number;
  site: CandidateSite;
  priority: number;
  tieKey: number;
  sectorX: number;
  sectorZ: number;
  index: number;
}

interface VillageSeed {
  kind: 'village';
  tier: 'town' | 'village' | 'hamlet';
  exclusionR: number;
  site: CandidateSite;
  priority: number;
  tieKey: number;
  sectorX: number;
  sectorZ: number;
  index: number;
}

interface CachedRoad extends RoadSegment {
  key: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface EvaluatedRoadRoute {
  points: Float32Array;
  cumDist: Float32Array;
  subBounds: Float32Array;
  bridges: RoadBridgeSpan[];
  totalLength: number;
  routeCost: number;
  maxBridgeSpan: number;
  hasSwitchbacks: boolean;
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

const DESERT_VILLAGE_NAMES = [
  'Al-Qasr',
  'Wadi-Noor',
  'Dar-el-Sands',
  'Ain-Shams',
  'Oasis Zafir',
  'Ksar-Miraj',
  'Safa-Dune',
  'Bahr-el-Rimal',
  'Al-Hambra',
  'Qasr-Sirocco',
];

const DESERT_CITY_NAMES = [
  'Qasr al-Shams',
  'Madinat Zafir',
  'Al-Zahra',
  'Sultaniya',
  'Dar al-Turquoise',
  'Miraj al-Dhahab',
  'Al-Mansura',
  'Bahr al-Noor',
];

const JUNGLE_VILLAGE_NAMES = [
  'Surya-Gram',
  'Padma-Vana',
  'Indra-Ghat',
  'Vana-Pura',
  'Kala-Mandir',
  'Tala-Bambu',
  'Deva-Nagar',
  'Champa-Vana',
  'Soma-Grove',
  'Rama-Tirtha',
];

const JUNGLE_CITY_NAMES = [
  'Maharaja-Pura',
  'Surya-Nagar',
  'Padmavati',
  'Indraprastha',
  'Vijaya-Mandir',
  'Champa-Kala',
  'Deva-Shikhara',
  'Amaravati',
];

const TUNDRA_VILLAGE_NAMES = [
  'Áltá-Siida',
  'Guovda-Goahti',
  'Káráš-Várri',
  'Inari-Njárga',
  'Utsjoki-Lavvu',
  'Sápmi-Fell',
  'Rovani-Siida',
  'Boreal-Goahti',
  'Ávži-Dálvi',
  'Skierri-Siida',
];

const TUNDRA_CITY_NAMES = [
  'Árkti-Siida',
  'Norr-Sápmi',
  'Aurora-Várri',
  'Kárášjávri',
  'Tundra-Kron',
  'Gákti-Fjord',
  'Sápmi-Vuodna',
  'Boreal-Áltá',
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

const LIGHTHOUSE_NAMES = [
  'Cap-Lumière Beacon',
  'Saltwind Lighthouse',
  'Gullcrest Lantern',
  'Tidebreak Spire',
  'Phare d’Écume',
  'Dawnshore Beacon',
  'Seastar Watch',
  'Horizon Headland Light',
];

const OBSERVATORY_NAMES = [
  'Starlight Observatory',
  'Celestia Dome',
  'Astrolabe Ridge',
  'Solstice Spire',
  'Observatoire Boréal',
  'Cloudpeak Orrery',
  'Skyglass Rotunda',
  'Aetherium Dome',
];

const SHRINE_NAMES = [
  'Whispering Blossom Shrine',
  'Mossbrook Wayshrine',
  'Sanctuaire de l’Aube',
  'Silverleaf Sanctuary',
  'Spiritpool Pavilion',
  'Fernhollow Torii',
  'Sunbeam Grove Shrine',
  'Tranquil Lotus Shrine',
];

const STONE_CIRCLE_NAMES = [
  'Solstice Standing Stones',
  'Elder Ring Megaliths',
  'Cercle des Brumes',
  'Sunstone Trilithons',
  'Whispering Menhirs',
  'Star-Aligned Stones',
  'Runestone Circle',
  'Dawnhenge Monoliths',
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
  coastal_beacon: 'Coastal Beacon',
  star_observatory: 'Celestial Observatory',
  sacred_grove: 'Sacred Wayshrine',
  megalith_mystery: 'Ancient Megaliths',
  biome_wonder: 'Regional Wonder',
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
  private readonly villageCache = new Map<string, VillageSeed[]>();
  private readonly sectorCache = new Map<string, SectorPlan>();
  private readonly roadRouteCache = new Map<string, EvaluatedRoadRoute | null>();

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
    // Reject underwater, steep ocean surf, alpine lakes/waterfalls, or high alpine snow peaks
    if (
      q.rawHeight < SEA_LEVEL + 1.8 ||
      q.seaFactor > 0.28 ||
      q.riverFactor > 0.30 ||
      q.alpineWater ||
      (q.waterfallFactor ?? 0) > 0.05 ||
      q.rawHeight > 74
    ) {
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

      if (
        sq.seaFactor > 0.25 ||
        (sq.rawHeight <= SEA_LEVEL &&
          this.queryRawTerrain(Math.round(x + dx * 62), Math.round(z + dz * 62)).seaFactor > 0.22)
      ) {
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

    const archStyle = deriveArchStyle(q.regionBiome);
    // Give Desert Oasis, Tropical Jungle, and Arctic Tundra hubs a fair livability baseline
    // so Arabic, Hindu, and Sámi settlements spawn reliably across their native biomes!
    const effectiveFertile =
      archStyle !== 'medieval' ? Math.max(fertileScore, 0.36 + flatness * 0.22) : fertileScore;

    const totalRichness =
      seaScore * 1.35 +
      riverScore * 1.1 +
      effectiveFertile * 1.2 +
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
      fertileScore: effectiveFertile,
      forestScore,
      mountainScore,
      defenseScore,
      borderFactor: kSample.borderFactor,
      kingdom: kSample.kingdom,
      totalRichness,
      archStyle,
      regionBiome: q.regionBiome,
    };
  }

  /**
   * Pass 1: Deterministically pick up to 1 Royal Capital (1000m sphere) and up to 2 Regional Cities
   * (800m sphere) inside this 2400m sector. Zero cross-sector recursion -> cycle-free!
   */
  private getRawMajorHubsInSector(sx: number, sz: number): MajorHubSeed[] {
    const key = `${sx},${sz}`;
    const existing = this.majorCache.get(key);
    if (existing) return existing;

    const baseX = sx * KINGDOM_SECTOR_SIZE;
    const baseZ = sz * KINGDOM_SECTOR_SIZE;
    const margin = 190;
    const span = KINGDOM_SECTOR_SIZE - margin * 2;
    const steps = 11;

    const candidates: CandidateSite[] = [];
    for (let ix = 0; ix < steps; ix++) {
      for (let iz = 0; iz < steps; iz++) {
        const jx = (hash2D(sx * 19 + ix, sz * 29 + iz, this.seed + 31) - 0.5) * 72;
        const jz = (hash2D(sx * 37 + ix, sz * 17 + iz, this.seed + 73) - 0.5) * 72;
        const wx = Math.round(baseX + margin + (ix / (steps - 1)) * span + jx);
        const wz = Math.round(baseZ + margin + (iz / (steps - 1)) * span + jz);
        const site = this.evaluateSite(wx, wz);
        if (site && site.slope <= 5.4 && site.baseY <= SEA_LEVEL + 22) {
          candidates.push(site);
        }
      }
    }

    const hubs: MajorHubSeed[] = [];
    if (candidates.length === 0) {
      this.majorCache.set(key, hubs);
      return hubs;
    }

    const nearOriginSector = Math.abs(sx) <= 1 && Math.abs(sz) <= 1;

    // Score for Royal Capital: favors sheltered maritime bays, river confluences & broad fertile plains!
    const scoreCapital = (s: CandidateSite): number => {
      const flatBonus = 1 - smoothstep(1.0, 5.2, s.slope);
      const interiorBonus = 1 - s.borderFactor * 0.45;
      return (
        s.seaScore * 1.9 +
        s.riverScore * 1.65 +
        s.fertileScore * 1.55 +
        flatBonus * 0.85 +
        interiorBonus * 0.5
      );
    };

    candidates.sort((a, b) => scoreCapital(b) - scoreCapital(a));
    for (const cand of candidates) {
      if (scoreCapital(cand) <= 1.32) break;
      // Keep origin (0,0) clear of Capital 1000m sphere so the guaranteed starter village never collides!
      if (nearOriginSector && Math.hypot(cand.x, cand.z) < EXCLUSION_RADIUS_CAPITAL + 180) {
        continue;
      }
      hubs.push({
        kind: 'city',
        tier: 'capital',
        exclusionR: EXCLUSION_RADIUS_CAPITAL,
        site: cand,
        priority: hash2D(sx * 43 + 7, sz * 59 + 11, this.seed + 901) + 2.0,
        tieKey: cand.x * 1000003 + cand.z,
        sectorX: sx,
        sectorZ: sz,
        index: 0,
      });
      break;
    }

    // Secondary Regional Cities / Maritime Ports (strictly >= 1000m from Capital, >= 800m from other Cities)
    const scoreRegionalCity = (s: CandidateSite): number => {
      const flatBonus = 1 - smoothstep(1.0, 5.4, s.slope);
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
    let cityIdx = 1;
    for (const cand of candidates) {
      if (hubs.length >= 3) break;
      if (scoreRegionalCity(cand) < 1.68) break;
      if (nearOriginSector && Math.hypot(cand.x, cand.z) < EXCLUSION_RADIUS_CITY + 180) {
        continue;
      }
      const tooClose = hubs.some(
        (h) =>
          Math.hypot(h.site.x - cand.x, h.site.z - cand.z) <
          Math.max(h.exclusionR, EXCLUSION_RADIUS_CITY)
      );
      if (tooClose) continue;
      hubs.push({
        kind: 'city',
        tier: 'city',
        exclusionR: EXCLUSION_RADIUS_CITY,
        site: cand,
        priority: hash2D(sx * 67 + cityIdx * 13, sz * 71 + cityIdx * 19, this.seed + 977) + 0.5,
        tieKey: cand.x * 1000003 + cand.z,
        sectorX: sx,
        sectorZ: sz,
        index: cityIdx,
      });
      cityIdx++;
    }

    this.majorCache.set(key, hubs);
    return hubs;
  }

  /**
   * Resolves cross-sector Pass-1 exclusion so NO two Capitals (1000m) or Cities (800m) EVER overlap
   * anywhere in the infinite world, including across sector boundaries!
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
        const minDist = Math.max(h.exclusionR, n.exclusionR);
        const d = Math.hypot(h.site.x - n.site.x, h.site.z - n.site.z);
        if (
          d < minDist &&
          (n.priority > h.priority || (n.priority === h.priority && n.tieKey > h.tieKey))
        ) {
          suppressed = true;
          break;
        }
      }
      if (!suppressed) ownHubs.push(h);
    }

    return { ownHubs, neighborHubs: neighborRaw };
  }

  /**
   * Pass 2: Deterministically pick Market Towns, Villages, and Hamlets (400m exclusion sphere),
   * strictly respecting every Pass-1 Capital (1000m) and City (800m) across all 3x3 neighboring sectors!
   */
  private getRawVillagesInSector(sx: number, sz: number): VillageSeed[] {
    const key = `${sx},${sz}`;
    const existing = this.villageCache.get(key);
    if (existing) return existing;

    // Collect all Pass-1 major hubs across 3x3 sectors (superset of resolved hubs -> airtight exclusion!)
    const allHubs: MajorHubSeed[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        allHubs.push(...this.getRawMajorHubsInSector(sx + dx, sz + dz));
      }
    }

    const villages: VillageSeed[] = [];
    const clearOfHubsAndVillages = (x: number, z: number): boolean => {
      for (let i = 0; i < allHubs.length; i++) {
        const h = allHubs[i];
        if (Math.hypot(x - h.site.x, z - h.site.z) < h.exclusionR) return false;
      }
      for (let i = 0; i < villages.length; i++) {
        const v = villages[i];
        if (Math.hypot(x - v.site.x, z - v.site.z) < EXCLUSION_RADIUS_VILLAGE) return false;
      }
      return true;
    };

    // Guaranteed scenic starter village near (0, 0) with top priority (999) so it is never suppressed!
    if (sx === 0 && sz === 0) {
      let bestStart: CandidateSite | null = null;
      let bestStartScore = -Infinity;
      for (let i = 0; i < 36; i++) {
        const ang = (i / 36) * Math.PI * 2;
        const rad = 24 + (i % 4) * 28;
        const wx = Math.round(Math.cos(ang) * rad);
        const wz = Math.round(Math.sin(ang) * rad);
        const s = this.evaluateSite(wx, wz);
        if (!s || s.slope > 5.8) continue;
        if (!clearOfHubsAndVillages(s.x, s.z)) continue;
        const sc = s.fertileScore * 1.4 + s.riverScore * 1.2 + s.seaScore * 1.5 - s.slope * 0.25;
        if (sc > bestStartScore) {
          bestStartScore = sc;
          bestStart = s;
        }
      }
      if (bestStart) {
        villages.push({
          kind: 'village',
          tier: 'town',
          exclusionR: EXCLUSION_RADIUS_VILLAGE,
          site: bestStart,
          priority: 999,
          tieKey: bestStart.x * 1000003 + bestStart.z,
          sectorX: sx,
          sectorZ: sz,
          index: 99,
        });
      }
    }

    const baseX = sx * KINGDOM_SECTOR_SIZE;
    const baseZ = sz * KINGDOM_SECTOR_SIZE;
    const pad = 110;
    const span = KINGDOM_SECTOR_SIZE - pad * 2;
    const gridN = 15;

    const candidates: CandidateSite[] = [];
    for (let ix = 0; ix < gridN; ix++) {
      for (let iz = 0; iz < gridN; iz++) {
        const jx = (hash2D(sx * 23 + ix * 3, sz * 31 + iz * 5, this.seed + 149) - 0.5) * 58;
        const jz = (hash2D(sx * 41 + ix * 7, sz * 13 + iz * 11, this.seed + 263) - 0.5) * 58;
        const wx = Math.round(baseX + pad + (ix / (gridN - 1)) * span + jx);
        const wz = Math.round(baseZ + pad + (iz / (gridN - 1)) * span + jz);
        const site = this.evaluateSite(wx, wz);
        if (site && site.slope <= 5.6 && site.baseY <= SEA_LEVEL + 24) {
          candidates.push(site);
        }
      }
    }

    candidates.sort((a, b) => {
      const sa =
        a.seaScore * 1.7 +
        a.riverScore * 1.35 +
        a.fertileScore * 1.3 +
        a.forestScore * 0.8 +
        a.mountainScore * 0.65;
      const sb =
        b.seaScore * 1.7 +
        b.riverScore * 1.35 +
        b.fertileScore * 1.3 +
        b.forestScore * 0.8 +
        b.mountainScore * 0.65;
      return sb - sa;
    });

    const nearOriginSector = Math.abs(sx) <= 1 && Math.abs(sz) <= 1;
    let villageIdx = 0;
    const maxVillages = 7;
    for (let i = 0; i < candidates.length && villageIdx < maxVillages; i++) {
      const c = candidates[i];
      // Keep neighboring sectors away from origin (0,0) starter village's 400m sphere!
      if (nearOriginSector && !(sx === 0 && sz === 0) && Math.hypot(c.x, c.z) < EXCLUSION_RADIUS_VILLAGE + 145) {
        continue;
      }
      if (!clearOfHubsAndVillages(c.x, c.z)) continue;

      const tier: 'town' | 'village' | 'hamlet' =
        c.totalRichness > 2.35 ? 'town' : c.totalRichness > 1.55 ? 'village' : 'hamlet';

      villages.push({
        kind: 'village',
        tier,
        exclusionR: EXCLUSION_RADIUS_VILLAGE,
        site: c,
        priority: hash2D(sx * 83 + villageIdx * 17, sz * 97 + villageIdx * 23, this.seed + 1103),
        tieKey: c.x * 1000003 + c.z,
        sectorX: sx,
        sectorZ: sz,
        index: villageIdx,
      });
      villageIdx++;
    }

    this.villageCache.set(key, villages);
    return villages;
  }

  /**
   * Resolves cross-sector Pass-2 village exclusion so NO two villages EVER spawn within 400m
   * of each other even across sector boundaries!
   */
  private getResolvedVillagesForSector(sx: number, sz: number): {
    ownVillages: VillageSeed[];
    neighborVillages: VillageSeed[];
  } {
    const ownRaw = this.getRawVillagesInSector(sx, sz);
    const neighborRaw: VillageSeed[] = [];

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        neighborRaw.push(...this.getRawVillagesInSector(sx + dx, sz + dz));
      }
    }

    const ownVillages: VillageSeed[] = [];
    for (const v of ownRaw) {
      let suppressed = false;
      for (const nv of neighborRaw) {
        const d = Math.hypot(v.site.x - nv.site.x, v.site.z - nv.site.z);
        if (
          d < EXCLUSION_RADIUS_VILLAGE &&
          (nv.priority > v.priority || (nv.priority === v.priority && nv.tieKey > v.tieKey))
        ) {
          suppressed = true;
          break;
        }
      }
      if (!suppressed) ownVillages.push(v);
    }

    return { ownVillages, neighborVillages: neighborRaw };
  }

  /**
   * Pass 3: Full Central-Place-Theory sector plan:
   *  - Strict Settlement <-> Settlement exclusion spheres (Pass 1 & Pass 2):
   *    Capital: 1000m | City: 800m | Village/Town/Hamlet: 400m.
   *  - Variable POI <-> Settlement proximity by POI tier (`footprintR + margin`):
   *    - 'close' (+65m => ~101-131m): Farms, Lighthouses, Caravanserais, Windmills, Lumber Camps, etc.
   *    - 'medium' (+150m => ~186-216m): Castles, Observatories, Shrines, Oases, Pavilions, etc.
   *    - 'wild' (+240m => ~276-306m): Ruins, Stone Circles, Pyramids, Ziggurats, Monoliths, etc.
   *  - POI <-> POI exclusion: 240m (with 130m edge inset => >= 260m across adjacent sectors!).
   *  - Spawns 5 to 8 biome-specific POIs per 2400m sector across all 10 land biomes.
   */
  private getSectorPlan(sx: number, sz: number): SectorPlan {
    const key = `${sx},${sz}`;
    const existing = this.sectorCache.get(key);
    if (existing) return existing;

    const { ownHubs, neighborHubs } = this.getResolvedMajorHubsForSector(sx, sz);
    const { ownVillages, neighborVillages } = this.getResolvedVillagesForSector(sx, sz);
    const landmarks: LandmarkDescriptor[] = [];

    // 1. Instantiate Royal Capital & Regional Cities from Pass 1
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

    // 2. Instantiate Market Towns, Villages & Hamlets from Pass 2
    for (const vil of ownVillages) {
      landmarks.push(
        this.buildVillageDescriptor(vil.sectorX, vil.sectorZ, vil.index, vil.site, vil.tier)
      );
    }

    // Build settlement footprint list covering ALL 3x3 Pass-1 hubs & Pass-2 villages
    // so POIs can spawn organically outside settlement walls without ever overlapping buildings!
    const blockingSettlements: Array<{ x: number; z: number; footprintR: number }> = [];
    for (const h of ownHubs) {
      blockingSettlements.push({
        x: h.site.x,
        z: h.site.z,
        footprintR: h.tier === 'capital' ? 66 : 52,
      });
    }
    for (const h of neighborHubs) {
      blockingSettlements.push({
        x: h.site.x,
        z: h.site.z,
        footprintR: h.tier === 'capital' ? 66 : 52,
      });
    }
    for (const v of ownVillages) {
      blockingSettlements.push({
        x: v.site.x,
        z: v.site.z,
        footprintR: v.tier === 'town' ? 40 : 34,
      });
    }
    for (const v of neighborVillages) {
      blockingSettlements.push({
        x: v.site.x,
        z: v.site.z,
        footprintR: v.tier === 'town' ? 40 : 34,
      });
    }

    const baseX = sx * KINGDOM_SECTOR_SIZE;
    const baseZ = sz * KINGDOM_SECTOR_SIZE;
    // 130m edge inset => any two POIs in adjacent sectors are ALWAYS >= 260m > 240m apart!
    const poiEdgeInset = 130;
    const minPoiX = baseX + poiEdgeInset;
    const maxPoiX = baseX + KINGDOM_SECTOR_SIZE - poiEdgeInset;
    const minPoiZ = baseZ + poiEdgeInset;
    const maxPoiZ = baseZ + KINGDOM_SECTOR_SIZE - poiEdgeInset;

    const nearestSettlementDist = (x: number, z: number): number => {
      let best = Infinity;
      for (let i = 0; i < blockingSettlements.length; i++) {
        const b = blockingSettlements[i];
        const d = Math.hypot(x - b.x, z - b.z);
        if (d < best) best = d;
      }
      return best;
    };

    const isClearForPoi = (
      x: number,
      z: number,
      proximityTier: BiomePoiProximityTier
    ): boolean => {
      if (x < minPoiX || x > maxPoiX || z < minPoiZ || z > maxPoiZ) return false;
      const margin = getPoiSettlementMargin(proximityTier);
      for (let i = 0; i < blockingSettlements.length; i++) {
        const b = blockingSettlements[i];
        if (Math.hypot(x - b.x, z - b.z) < b.footprintR + margin) {
          return false;
        }
      }
      for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        // Settlements already checked with variable tier margin above; enforce POI-to-POI sphere here
        if (lm.kind === 'city' || lm.kind === 'village') continue;
        if (Math.hypot(x - lm.centerX, z - lm.centerZ) < EXCLUSION_RADIUS_POI) {
          return false;
        }
      }
      return true;
    };

    // 3. Scan a rich 15x15 candidate grid strictly inside the POI-safe interior of this 2400m sector
    const span = KINGDOM_SECTOR_SIZE - poiEdgeInset * 2;
    const gridN = 15;
    const candidates: CandidateSite[] = [];
    for (let ix = 0; ix < gridN; ix++) {
      for (let iz = 0; iz < gridN; iz++) {
        const jx = (hash2D(sx * 29 + ix * 3, sz * 37 + iz * 5, this.seed + 353) - 0.5) * 64;
        const jz = (hash2D(sx * 43 + ix * 7, sz * 19 + iz * 11, this.seed + 467) - 0.5) * 64;
        const wx = Math.round(
          Math.max(minPoiX, Math.min(maxPoiX, minPoiX + (ix / (gridN - 1)) * span + jx))
        );
        const wz = Math.round(
          Math.max(minPoiZ, Math.min(maxPoiZ, minPoiZ + (iz / (gridN - 1)) * span + jz))
        );
        const site = this.evaluateSite(wx, wz);
        if (site) candidates.push(site);
      }
    }

    // 3b. Sample close-outskirt ring candidates right outside our settlements' walls
    //     so farms, lighthouses, caravanserais, windmills, and lumber camps spawn organically nearby!
    const ownSettlementCenters: Array<{ x: number; z: number; footprintR: number }> = [
      ...ownHubs.map((h) => ({
        x: h.site.x,
        z: h.site.z,
        footprintR: h.tier === 'capital' ? 66 : 52,
      })),
      ...ownVillages.map((v) => ({
        x: v.site.x,
        z: v.site.z,
        footprintR: v.tier === 'town' ? 40 : 34,
      })),
    ];
    for (let sIdx = 0; sIdx < ownSettlementCenters.length; sIdx++) {
      const sc = ownSettlementCenters[sIdx];
      const baseAngle = hash2D(sc.x + sIdx * 13, sc.z - sIdx * 17, this.seed + 1153) * Math.PI * 2;
      for (let k = 0; k < 8; k++) {
        const ang = baseAngle + (k / 8) * Math.PI * 2;
        const dist =
          sc.footprintR +
          78 +
          hash2D(sc.x + k * 19, sc.z + sIdx * 23, this.seed + 1181) * 58;
        const wx = Math.round(sc.x + Math.cos(ang) * dist);
        const wz = Math.round(sc.z + Math.sin(ang) * dist);
        if (wx < minPoiX || wx > maxPoiX || wz < minPoiZ || wz > maxPoiZ) continue;
        const site = this.evaluateSite(wx, wz);
        if (site) candidates.push(site);
      }
    }

    // 4. Frontier & Highland Castles (strategic ridges & kingdom borders — medium margin)
    const castleCandidates = candidates
      .filter((c) => c.baseY >= SEA_LEVEL + 9 && c.slope <= 7.5 && c.defenseScore > 0.42)
      .sort((a, b) => b.defenseScore - a.defenseScore);

    let castleCount = 0;
    for (let i = 0; i < castleCandidates.length && castleCount < 2; i++) {
      const c = castleCandidates[i];
      if (!isClearForPoi(c.x, c.z, 'medium')) continue;
      const tooCloseCastle = landmarks.some(
        (l) => l.kind === 'castle' && Math.hypot(l.centerX - c.x, l.centerZ - c.z) < 680
      );
      if (tooCloseCastle) continue;
      landmarks.push(this.buildCastleDescriptor(sx, sz, castleCount, c));
      castleCount++;
    }

    // 5. Fertile-Plain Homestead Farms (allowed close to villages, towns, cities & capitals!)
    const farmCandidates = candidates
      .filter((c) => c.fertileScore > 0.42 && c.slope <= 4.6 && c.seaScore < 0.35)
      .sort((a, b) => {
        const dA = nearestSettlementDist(a.x, a.z);
        const dB = nearestSettlementDist(b.x, b.z);
        const proxBonusA = dA < 420 ? 0.45 : dA < 750 ? 0.2 : 0;
        const proxBonusB = dB < 420 ? 0.45 : dB < 750 ? 0.2 : 0;
        return (
          b.fertileScore +
          b.riverScore * 0.45 +
          proxBonusB -
          (a.fertileScore + a.riverScore * 0.45 + proxBonusA)
        );
      });

    let farmCount = 0;
    for (let i = 0; i < farmCandidates.length && farmCount < 4; i++) {
      const c = farmCandidates[i];
      if (!isClearForPoi(c.x, c.z, 'close')) continue;
      const hasMarketParent = blockingSettlements.some(
        (b) => Math.hypot(b.x - c.x, b.z - c.z) < 950
      );
      if (!hasMarketParent && farmCount >= 1) continue;
      landmarks.push(this.buildFarmDescriptor(sx, sz, farmCount, c));
      farmCount++;
    }

    // 6. Remote Ancient Ruins (wilderness tier — well outside settlements)
    const ruinCandidates = candidates
      .filter((c) => c.mountainScore > 0.25 || c.forestScore > 0.52 || c.baseY > SEA_LEVEL + 13)
      .sort(
        (a, b) =>
          hash2D(b.x, b.z, this.seed + 719) - hash2D(a.x, a.z, this.seed + 719)
      );

    let ruinCount = 0;
    for (let i = 0; i < ruinCandidates.length && ruinCount < 2; i++) {
      const c = ruinCandidates[i];
      if (!isClearForPoi(c.x, c.z, 'wild')) continue;
      landmarks.push(this.buildRuinsDescriptor(sx, sz, ruinCount, c));
      ruinCount++;
    }

    // 7. Coastal Lighthouses perched on scenic headlands — allowed close to coastal cities/villages!
    const lighthouseCandidates = candidates
      .filter((c) => c.seaScore >= 0.34 && c.slope <= 6.5)
      .sort((a, b) => b.seaScore - a.seaScore);
    let lighthouseCount = 0;
    for (let i = 0; i < lighthouseCandidates.length && lighthouseCount < 2; i++) {
      const c = lighthouseCandidates[i];
      if (!isClearForPoi(c.x, c.z, 'close')) continue;
      landmarks.push(this.buildDiscoveryDescriptor('lighthouse', sx, sz, lighthouseCount, c));
      lighthouseCount++;
    }

    // 8. High-Altitude Starlight Observatories perched on mountain ridges (medium tier)
    const observatoryCandidates = candidates
      .filter((c) => (c.mountainScore >= 0.22 || c.baseY >= SEA_LEVEL + 13) && c.slope <= 7.5)
      .sort((a, b) => b.baseY + b.mountainScore * 18 - (a.baseY + a.mountainScore * 18));
    let observatoryCount = 0;
    for (let i = 0; i < observatoryCandidates.length && observatoryCount < 1; i++) {
      const c = observatoryCandidates[i];
      if (!isClearForPoi(c.x, c.z, 'medium')) continue;
      landmarks.push(this.buildDiscoveryDescriptor('observatory', sx, sz, observatoryCount, c));
      observatoryCount++;
    }

    // 9. Peaceful Forest / Blossom / River Valley Wayshrines (medium tier)
    const shrineCandidates = candidates
      .filter((c) => (c.forestScore >= 0.32 || c.riverScore >= 0.30) && c.slope <= 5.5)
      .sort(
        (a, b) =>
          b.forestScore + b.riverScore + hash2D(b.x, b.z, this.seed + 811) * 0.4 -
          (a.forestScore + a.riverScore + hash2D(a.x, a.z, this.seed + 811) * 0.4)
      );
    let shrineCount = 0;
    for (let i = 0; i < shrineCandidates.length && shrineCount < 1; i++) {
      const c = shrineCandidates[i];
      if (!isClearForPoi(c.x, c.z, 'medium')) continue;
      landmarks.push(this.buildDiscoveryDescriptor('shrine', sx, sz, shrineCount, c));
      shrineCount++;
    }

    // 10. Ancient Standing Stone Circles on sunlit hills & open plains (wilderness tier)
    const circleCandidates = candidates
      .filter((c) => (c.fertileScore >= 0.30 || c.defenseScore >= 0.30) && c.slope <= 5.2 && c.seaScore < 0.25)
      .sort(
        (a, b) =>
          hash2D(b.x * 3, b.z * 3, this.seed + 857) - hash2D(a.x * 3, a.z * 3, this.seed + 857)
      );
    let circleCount = 0;
    for (let i = 0; i < circleCandidates.length && circleCount < 1; i++) {
      const c = circleCandidates[i];
      if (!isClearForPoi(c.x, c.z, 'wild')) continue;
      landmarks.push(this.buildDiscoveryDescriptor('stone_circle', sx, sz, circleCount, c));
      circleCount++;
    }

    // 10b. Biome-Specific Points of Interest (5 to 8 unique regional wonders per 2400m sector!)
    //      Covers all 10 land biomes x 6 unique POIs = 60 handcrafted structures.
    const targetBiomePois =
      5 + Math.floor(hash2D(sx * 53 + 17, sz * 67 + 29, this.seed + 1423) * 4);
    const usedSubtypes = new Set<string>();
    const biomePoiCandidates = [...candidates].sort(
      (a, b) =>
        hash2D(b.x * 5 + 11, b.z * 7 - 13, this.seed + 1451) -
        hash2D(a.x * 5 + 11, a.z * 7 - 13, this.seed + 1451)
    );

    const pickSpecForCandidate = (
      c: CandidateSite,
      strictTerrain: boolean
    ): { spec: BiomePoiSpec; mineMatch?: MountainMineSiteMatch } | null => {
      const pool = getBiomePoisForBiome(c.regionBiome);
      if (pool.length === 0) return null;

      const dSettle = nearestSettlementDist(c.x, c.z);
      let bestSpec: BiomePoiSpec | null = null;
      let bestMineMatch: MountainMineSiteMatch | undefined = undefined;
      let bestScore = -Infinity;

      for (let j = 0; j < pool.length; j++) {
        const spec = pool[j];
        let mineMatch: MountainMineSiteMatch | undefined = undefined;

        if (spec.id === 'mountain_mine_entrance') {
          // Strictly require a genuine rising mountain cliff directly behind the portal!
          const match = snapCandidateToMountainFace(c.x, c.z, this.queryRawTerrain);
          if (!match) continue;
          if (!isClearForPoi(match.x, match.z, spec.proximityTier)) continue;
          mineMatch = match;
        } else {
          if (!isClearForPoi(c.x, c.z, spec.proximityTier)) continue;
          const maxSlope =
            spec.lodShape === 'pool' || spec.lodShape === 'barn' ? 5.2 : 7.5;
          if (strictTerrain && c.slope > maxSlope) continue;
        }

        let score = hash2D(c.x + j * 31, c.z - j * 37, this.seed + 1487) * 1.1;
        // Strongly prefer subtypes not yet placed in this sector for rich variety!
        if (!usedSubtypes.has(spec.id)) score += 3.0;
        // Match proximity tier naturally to distance from settlements
        if (spec.proximityTier === 'close' && dSettle < 340) score += 1.4;
        if (spec.proximityTier === 'medium' && dSettle >= 200 && dSettle < 650) score += 0.6;
        if (spec.proximityTier === 'wild' && dSettle >= 380) score += 0.7;
        // Elevation & terrain affinity derived from POI shape & category
        if (mineMatch) {
          score += 1.6 + Math.min(1.4, mineMatch.score / 55);
        } else if (spec.lodShape === 'tower' || spec.lodShape === 'citadel' || spec.lodShape === 'monolith') {
          score += c.baseY >= SEA_LEVEL + 12 ? 0.8 : -0.2;
        } else if (spec.lodShape === 'pool') {
          score += c.baseY <= SEA_LEVEL + 14 ? 0.7 : -0.2;
          score += c.riverScore * 0.7;
        }
        const maxSlope =
          spec.lodShape === 'pool' || spec.lodShape === 'barn' ? 5.2 : 7.5;
        if (c.slope <= maxSlope) score += 0.5;

        if (score > bestScore) {
          bestScore = score;
          bestSpec = spec;
          bestMineMatch = mineMatch;
        }
      }
      return bestSpec ? { spec: bestSpec, mineMatch: bestMineMatch } : null;
    };

    let biomePoiCount = 0;
    // Pass A: strict slope & terrain fit
    for (let i = 0; i < biomePoiCandidates.length && biomePoiCount < targetBiomePois; i++) {
      const c = biomePoiCandidates[i];
      const pick = pickSpecForCandidate(c, true);
      if (!pick) continue;
      landmarks.push(
        this.buildBiomePoiDescriptor(pick.spec, sx, sz, biomePoiCount, c, pick.mineMatch)
      );
      usedSubtypes.add(pick.spec.id);
      biomePoiCount++;
    }
    // Pass B: relaxed slope fallback if rugged terrain left us below targetBiomePois
    if (biomePoiCount < targetBiomePois) {
      for (let i = 0; i < biomePoiCandidates.length && biomePoiCount < targetBiomePois; i++) {
        const c = biomePoiCandidates[i];
        const pick = pickSpecForCandidate(c, false);
        if (!pick) continue;
        landmarks.push(
          this.buildBiomePoiDescriptor(pick.spec, sx, sz, biomePoiCount, c, pick.mineMatch)
        );
        usedSubtypes.add(pick.spec.id);
        biomePoiCount++;
      }
    }

    // 11. Synthesize Hierarchical Trade Road Network (Royal Highways + Country Lanes)
    const roads = this.buildSectorRoads(sx, sz, landmarks, neighborHubs, neighborVillages);

    const plan: SectorPlan = { sx, sz, landmarks, roads };
    this.sectorCache.set(key, plan);
    return plan;
  }

  /**
   * Measures the longest continuous water crossing (in meters) along a polyline at 2m resolution,
   * ignoring the flattened settlement footprints within 28m of the endpoints.
   * Returns `Infinity` if the route enters deep open sea (`seaFactor >= 0.415`).
   */
  private measurePolylineWaterSpan(pts: Array<{ x: number; z: number }>, ax: number, az: number, bx: number, bz: number): number {
    if (pts.length < 2) return Infinity;
    let maxSpan = 0;
    let curSpan = 0;
    const fineStepM = 2.0;

    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const segDx = p1.x - p0.x;
      const segDz = p1.z - p0.z;
      const segLen = Math.hypot(segDx, segDz);
      if (segLen < 0.01) continue;
      const invLen = 1 / segLen;
      const dirX = segDx * invLen;
      const dirZ = segDz * invLen;

      let dist = 1.0;
      while (dist < segLen) {
        const wx = p0.x + dirX * dist;
        const wz = p0.z + dirZ * dist;
        const daSq = (wx - ax) * (wx - ax) + (wz - az) * (wz - az);
        const dbSq = (wx - bx) * (wx - bx) + (wz - bz) * (wz - bz);
        if (daSq < 784 || dbSq < 784) {
          curSpan = 0;
          dist += 4.0;
          continue;
        }
        const q = this.queryRawTerrain(Math.round(wx), Math.round(wz));
        if (q.seaFactor >= 0.415 || q.rawHeight < SEA_LEVEL - 8.5 || q.alpineWater) {
          return Infinity;
        }
        if (q.rawHeight <= SEA_LEVEL + 0.55) {
          curSpan += fineStepM;
          if (curSpan > maxSpan) maxSpan = curSpan;
          if (curSpan > 48) return curSpan;
          dist += fineStepM;
        } else {
          curSpan = 0;
          // Adaptive stride: comfortably dry uplands advance at 6m; near shorelines stay at exact 2m
          dist += q.rawHeight > SEA_LEVEL + 3.8 && q.seaFactor < 0.22 ? 6.0 : fineStepM;
        }
      }
    }
    return maxSpan;
  }

  /**
   * Fast terrain-aware corridor A* pathfinder between (ax, az) and (bx, bz).
   * Steers around wide bays, lakes, and deep sea, picks narrow river crossings (<= maxWetRun),
   * and prefers natural valleys/passes while allowing steep mountain climbs (later turned into zig-zags).
   */
  private routeCorridorAStar(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    maxWetRun: number,
    stepOverride?: number
  ): Array<{ x: number; z: number }> | null {
    const dx = bx - ax;
    const dz = bz - az;
    const straightDist = Math.hypot(dx, dz);
    if (straightDist < 30) {
      return [
        { x: ax, z: az },
        { x: bx, z: bz },
      ];
    }

    const step =
      stepOverride ??
      (straightDist < 360 ? 22 : straightDist < 1200 ? 28 : 34);
    const cols = Math.max(4, Math.round(straightDist / step));
    const latHalf = Math.min(13, Math.max(6, Math.round((straightDist * 0.24) / step)));
    const rows = latHalf * 2 + 1;
    const totalNodes = (cols + 1) * rows;

    const ux = dx / straightDist;
    const uz = dz / straightDist;
    const px = -uz;
    const pz = ux;
    const colStep = straightDist / cols;

    // Lazy terrain cache per corridor grid node
    const hCache = new Float32Array(totalNodes).fill(NaN);
    const seaCache = new Float32Array(totalNodes);
    const alpineWaterCache = new Uint8Array(totalNodes);
    const wxCache = new Float32Array(totalNodes);
    const wzCache = new Float32Array(totalNodes);

    const sampleCell = (
      idx: number,
      c: number,
      r: number
    ): { h: number; sea: number; alpineWater: boolean; wx: number; wz: number } => {
      let h = hCache[idx];
      if (Number.isNaN(h)) {
        const lat = (r - latHalf) * step;
        const wx = ax + ux * (c * colStep) + px * lat;
        const wz = az + uz * (c * colStep) + pz * lat;
        const q = this.queryRawTerrain(Math.round(wx), Math.round(wz));
        h = q.rawHeight;
        hCache[idx] = h;
        seaCache[idx] = q.seaFactor;
        alpineWaterCache[idx] = q.alpineWater ? 1 : 0;
        wxCache[idx] = wx;
        wzCache[idx] = wz;
      }
      return {
        h,
        sea: seaCache[idx],
        alpineWater: alpineWaterCache[idx] === 1,
        wx: wxCache[idx],
        wz: wzCache[idx],
      };
    };

    const startIdx = latHalf; // c = 0, r = latHalf
    const goalIdx = cols * rows + latHalf; // c = cols, r = latHalf

    const gScore = new Float32Array(totalNodes).fill(Infinity);
    const wetRun = new Float32Array(totalNodes).fill(0);
    const parent = new Int32Array(totalNodes).fill(-1);
    const closed = new Uint8Array(totalNodes);

    // Lightweight inline binary min-heap on (fScore, nodeIdx)
    const heapNode: number[] = [];
    const heapF: number[] = [];
    const pushHeap = (node: number, f: number) => {
      let i = heapNode.length;
      heapNode.push(node);
      heapF.push(f);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= f) break;
        heapNode[i] = heapNode[p];
        heapF[i] = heapF[p];
        i = p;
      }
      heapNode[i] = node;
      heapF[i] = f;
    };
    const popHeap = (): number => {
      const top = heapNode[0];
      const lastN = heapNode.pop()!;
      const lastF = heapF.pop()!;
      const len = heapNode.length;
      if (len > 0) {
        let i = 0;
        while (true) {
          const l = (i << 1) + 1;
          const r = l + 1;
          let smallest = i;
          let smallF = lastF;
          if (l < len && heapF[l] < smallF) {
            smallest = l;
            smallF = heapF[l];
          }
          if (r < len && heapF[r] < smallF) {
            smallest = r;
          }
          if (smallest === i) break;
          heapNode[i] = heapNode[smallest];
          heapF[i] = heapF[smallest];
          i = smallest;
        }
        heapNode[i] = lastN;
        heapF[i] = lastF;
      }
      return top;
    };

    sampleCell(startIdx, 0, latHalf);
    gScore[startIdx] = 0;
    wetRun[startIdx] = 0;
    pushHeap(startIdx, straightDist);

    const DIRS: ReadonlyArray<[number, number]> = [
      [1, 0],
      [1, -1],
      [1, 1],
      [0, -1],
      [0, 1],
      [-1, -1],
      [-1, 1],
      [-1, 0],
    ];

    let expanded = 0;
    const maxExpand = Math.min(1200, totalNodes * 2);

    while (heapNode.length > 0 && expanded < maxExpand) {
      const u = popHeap();
      if (closed[u]) continue;
      if (u === goalIdx) break;
      closed[u] = 1;
      expanded++;

      const uc = Math.floor(u / rows);
      const ur = u - uc * rows;
      const uCell = sampleCell(u, uc, ur);
      const uG = gScore[u];
      const uWet = wetRun[u];

      for (let di = 0; di < DIRS.length; di++) {
        const nc = uc + DIRS[di][0];
        const nr = ur + DIRS[di][1];
        if (nc < 0 || nc > cols || nr < 0 || nr >= rows) continue;
        // Keep exact start/goal columns anchored to the settlements
        if ((nc === 0 || nc === cols) && nr !== latHalf) continue;
        const v = nc * rows + nr;
        if (closed[v]) continue;

        const vCell = sampleCell(v, nc, nr);
        // Reject blocked destination cells before spending any sub-sample terrain queries
        if (vCell.sea >= 0.415 || vCell.h < SEA_LEVEL - 8.0 || vCell.alpineWater) {
          continue;
        }

        const segLen = Math.hypot(vCell.wx - uCell.wx, vCell.wz - uCell.wz);
        // Lower-bound pruning: edgeCost is strictly >= segLen, so dominated transitions can skip sub-sampling!
        if (uG + segLen >= gScore[v]) continue;

        // Sub-sample along the transition to strictly enforce maxWetRun & open-sea avoidance!
        let curWet = uWet;
        let wetMeters = 0;
        let blocked = false;

        // Fast-path: when both endpoints are comfortably dry uplands, check the midpoint first
        const bothHighDry =
          uWet === 0 &&
          uCell.h > SEA_LEVEL + 4.0 &&
          vCell.h > SEA_LEVEL + 4.0 &&
          uCell.sea < 0.18 &&
          vCell.sea < 0.18 &&
          !uCell.alpineWater;

        let needsFullSubsample = true;
        if (bothHighDry) {
          const midX = (uCell.wx + vCell.wx) * 0.5;
          const midZ = (uCell.wz + vCell.wz) * 0.5;
          const mq = this.queryRawTerrain(Math.round(midX), Math.round(midZ));
          if (mq.rawHeight > SEA_LEVEL + 1.4 && mq.seaFactor < 0.3 && !mq.alpineWater) {
            needsFullSubsample = false;
          } else if (mq.seaFactor >= 0.415 || mq.rawHeight < SEA_LEVEL - 8.0 || mq.alpineWater) {
            blocked = true;
            needsFullSubsample = false;
          }
        }

        if (needsFullSubsample) {
          const subCount = 4;
          const subLen = segLen / subCount;
          for (let s = 1; s <= subCount; s++) {
            const frac = s / subCount;
            const sxp = uCell.wx + (vCell.wx - uCell.wx) * frac;
            const szp = uCell.wz + (vCell.wz - uCell.wz) * frac;
            const daSq = (sxp - ax) * (sxp - ax) + (szp - az) * (szp - az);
            const dbSq = (sxp - bx) * (sxp - bx) + (szp - bz) * (szp - bz);
            if (daSq < 784 || dbSq < 784) {
              curWet = 0;
              continue;
            }
            const sq =
              s === subCount
                ? { rawHeight: vCell.h, seaFactor: vCell.sea, alpineWater: vCell.alpineWater }
                : this.queryRawTerrain(Math.round(sxp), Math.round(szp));
            if (sq.seaFactor >= 0.415 || sq.rawHeight < SEA_LEVEL - 8.0 || sq.alpineWater) {
              blocked = true;
              break;
            }
            if (sq.rawHeight <= SEA_LEVEL + 0.55) {
              curWet += subLen;
              wetMeters += subLen;
              if (curWet > maxWetRun) {
                blocked = true;
                break;
              }
            } else {
              curWet = 0;
            }
          }
        }
        if (blocked) continue;

        const dh = Math.abs(vCell.h - uCell.h);
        const grade = dh / Math.max(1, segLen);

        let edgeCost = segLen;
        // Prefer dry land and short river bridges over long bridges
        if (wetMeters > 0) {
          edgeCost += wetMeters * 2.3 + (uWet === 0 ? 18 : 0);
        }
        // Prefer natural valleys/mountain passes, while still permitting mountain climbs (for switchbacks)
        if (grade > 0.30) {
          edgeCost += dh * 4.5 + (grade - 0.30) * segLen * 5.0;
        } else if (grade > 0.14) {
          edgeCost += dh * 2.0;
        } else {
          edgeCost += dh * 0.6;
        }
        if (vCell.h > SEA_LEVEL + 46) {
          edgeCost += (vCell.h - (SEA_LEVEL + 46)) * 0.45;
        }
        // Mild lateral centering tie-breaker on flat plains so routes stay direct & uncluttered
        edgeCost += Math.abs(nr - latHalf) * 0.32;

        const candG = uG + edgeCost;
        if (candG < gScore[v]) {
          gScore[v] = candG;
          wetRun[v] = curWet;
          parent[v] = u;
          const hRem = Math.hypot(bx - vCell.wx, bz - vCell.wz);
          pushHeap(v, candG + hRem);
        }
      }
    }

    if (parent[goalIdx] < 0) return null;

    // Reconstruct path from goal -> start
    const rawPath: Array<{ x: number; z: number }> = [];
    let cur = goalIdx;
    while (cur >= 0) {
      const c = Math.floor(cur / rows);
      const r = cur - c * rows;
      const cell = sampleCell(cur, c, r);
      rawPath.push({ x: cell.wx, z: cell.wz });
      if (cur === startIdx) break;
      cur = parent[cur];
    }
    rawPath.reverse();
    if (rawPath.length < 2) return null;
    rawPath[0] = { x: ax, z: az };
    rawPath[rawPath.length - 1] = { x: bx, z: bz };
    return rawPath;
  }

  /**
   * Resamples a polyline to roughly uniform spacing (spacingM).
   */
  private resamplePolyline(
    pts: Array<{ x: number; z: number }>,
    spacingM: number
  ): Array<{ x: number; z: number }> {
    if (pts.length <= 2) return pts.slice();
    const out: Array<{ x: number; z: number }> = [{ x: pts[0].x, z: pts[0].z }];
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      if (segLen < 0.01) continue;
      let cursor = spacingM - acc;
      while (cursor <= segLen) {
        const u = cursor / segLen;
        out.push({
          x: p0.x + (p1.x - p0.x) * u,
          z: p0.z + (p1.z - p0.z) * u,
        });
        cursor += spacingM;
      }
      acc = segLen - (cursor - spacingM);
    }
    const last = pts[pts.length - 1];
    const tail = out[out.length - 1];
    if (Math.hypot(last.x - tail.x, last.z - tail.z) > 2.5) {
      out.push({ x: last.x, z: last.z });
    } else {
      out[out.length - 1] = { x: last.x, z: last.z };
    }
    return out;
  }

  /**
   * Detects steep mountain climbs/descents along a resampled road spine and transforms them
   * into authentic serpentine zig-zag switchbacks with rounded hairpin turns so carriages and
   * players ascend rugged relief at comfortable grades instead of climbing straight up cliffs!
   */
  private injectMountainSwitchbacks(
    spine: Array<{ x: number; z: number }>,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    seed: number
  ): { pts: Array<{ x: number; z: number; pinned?: boolean }>; hasSwitchbacks: boolean } {
    const n = spine.length;
    if (n < 5) {
      return { pts: spine.map((p) => ({ x: p.x, z: p.z })), hasSwitchbacks: false };
    }

    const heights = new Float32Array(n);
    const seaFactors = new Float32Array(n);
    const cumLen = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const q = this.queryRawTerrain(Math.round(spine[i].x), Math.round(spine[i].z));
      heights[i] = q.rawHeight;
      seaFactors[i] = q.seaFactor;
      if (i > 0) {
        cumLen[i] =
          cumLen[i - 1] +
          Math.hypot(spine[i].x - spine[i - 1].x, spine[i].z - spine[i - 1].z);
      }
    }

    // Mark segments with steep terrain slope away from settlements and water crossings
    const segSteep = new Uint8Array(n - 1);
    const STEEP_GRADE = 0.20;
    for (let i = 0; i < n - 1; i++) {
      const segD = Math.max(1, cumLen[i + 1] - cumLen[i]);
      const midX = (spine[i].x + spine[i + 1].x) * 0.5;
      const midZ = (spine[i].z + spine[i + 1].z) * 0.5;
      if (Math.hypot(midX - ax, midZ - az) < 48 || Math.hypot(midX - bx, midZ - bz) < 48) {
        continue;
      }
      // Keep bridges and shorelines completely free of zig-zags
      if (
        heights[i] <= SEA_LEVEL + 3.0 ||
        heights[i + 1] <= SEA_LEVEL + 3.0 ||
        seaFactors[i] > 0.28 ||
        seaFactors[i + 1] > 0.28
      ) {
        continue;
      }
      const grade = Math.abs(heights[i + 1] - heights[i]) / segD;
      // Also detect sustained steep slope over a 2-segment window
      let wideGrade = grade;
      if (i + 2 < n && heights[i + 2] > SEA_LEVEL + 3.0) {
        wideGrade = Math.max(
          wideGrade,
          Math.abs(heights[i + 2] - heights[i]) / Math.max(1, cumLen[i + 2] - cumLen[i])
        );
      }
      if (grade >= STEEP_GRADE || wideGrade >= 0.21) {
        segSteep[i] = 1;
      }
    }

    // Merge close steep segments across tiny 1-2 segment plateaus on the same dry mountain slope
    for (let i = 1; i < n - 2; i++) {
      if (
        !segSteep[i] &&
        segSteep[i - 1] &&
        segSteep[i + 1] &&
        heights[i] > SEA_LEVEL + 3.5 &&
        heights[i + 1] > SEA_LEVEL + 3.5
      ) {
        segSteep[i] = 1;
      }
    }

    // Extract contiguous steep runs [sIdx, eIdx]
    const runs: Array<{ sIdx: number; eIdx: number }> = [];
    let idx = 0;
    while (idx < n - 1) {
      if (!segSteep[idx]) {
        idx++;
        continue;
      }
      const s = idx;
      while (idx < n - 1 && segSteep[idx]) idx++;
      const e = idx;
      runs.push({ sIdx: s, eIdx: e });
    }

    if (runs.length === 0) {
      return { pts: spine.map((p) => ({ x: p.x, z: p.z })), hasSwitchbacks: false };
    }

    const sampleAtDist = (targetD: number): { x: number; z: number; tx: number; tz: number; h: number } => {
      const clamped = Math.max(0, Math.min(cumLen[n - 1], targetD));
      let lo = 0;
      let hi = n - 2;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (cumLen[mid] <= clamped) lo = mid;
        else hi = mid - 1;
      }
      const segD = Math.max(0.001, cumLen[lo + 1] - cumLen[lo]);
      const u = (clamped - cumLen[lo]) / segD;
      const dx = spine[lo + 1].x - spine[lo].x;
      const dz = spine[lo + 1].z - spine[lo].z;
      const len = Math.max(0.001, Math.hypot(dx, dz));
      return {
        x: spine[lo].x + dx * u,
        z: spine[lo].z + dz * u,
        tx: dx / len,
        tz: dz / len,
        h: heights[lo] + (heights[lo + 1] - heights[lo]) * u,
      };
    };

    const out: Array<{ x: number; z: number; pinned?: boolean }> = [];
    let cursorIdx = 0;
    let hasSwitchbacks = false;
    let runCounter = 0;

    for (const run of runs) {
      let sIdx = run.sIdx;
      let eIdx = run.eIdx;
      if (sIdx < cursorIdx) sIdx = cursorIdx;
      if (eIdx <= sIdx) continue;

      let climbSum = 0;
      let minH = Infinity;
      let maxH = -Infinity;
      for (let k = sIdx; k <= eIdx; k++) {
        if (heights[k] < minH) minH = heights[k];
        if (heights[k] > maxH) maxH = heights[k];
        if (k < eIdx) climbSum += Math.abs(heights[k + 1] - heights[k]);
      }

      const elevSpan = maxH - minH;
      if (elevSpan < 5.0 || climbSum < 5.5) continue;

      // Expand very short steep cliff steps slightly on dry ground so switchbacks have clean horizontal room
      let dStart = cumLen[sIdx];
      let dEnd = cumLen[eIdx];
      if (dEnd - dStart < 42) {
        if (
          sIdx > cursorIdx &&
          heights[sIdx - 1] > SEA_LEVEL + 3.0 &&
          Math.hypot(spine[sIdx - 1].x - ax, spine[sIdx - 1].z - az) >= 44
        ) {
          sIdx--;
          dStart = cumLen[sIdx];
        }
        if (
          eIdx < n - 1 &&
          heights[eIdx + 1] > SEA_LEVEL + 3.0 &&
          Math.hypot(spine[eIdx + 1].x - bx, spine[eIdx + 1].z - bz) >= 44
        ) {
          eIdx++;
          dEnd = cumLen[eIdx];
        }
      }
      const runLen = dEnd - dStart;
      if (runLen < 28) continue;

      // Append straight/normal spine vertices before this switchback section
      for (let k = cursorIdx; k <= sIdx; k++) {
        out.push({ x: spine[k].x, z: spine[k].z });
      }

      // Compute serpentine switchback leg count & lateral amplitude to tame the slope to ~0.14 grade
      const TARGET_GRADE = 0.14;
      const neededStretch = Math.min(2.6, Math.max(1.5, climbSum / (runLen * TARGET_GRADE)));
      const numLegs = Math.max(2, Math.min(10, Math.round(runLen / 22)));
      const pitch = runLen / numLegs;
      const idealAmp = Math.min(
        34,
        Math.max(16, 0.5 * pitch * Math.sqrt(Math.max(0.8, neededStretch * neededStretch - 1)))
      );

      const initSide = ((seed ^ (runCounter * 97)) & 1) === 0 ? 1 : -1;
      runCounter++;

      const switchPts: Array<{ x: number; z: number; pinned?: boolean }> = [];
      let prevX = spine[sIdx].x;
      let prevZ = spine[sIdx].z;
      let validApexes = 0;

      for (let leg = 1; leg <= numLegs; leg++) {
        // Place each hairpin apex at (leg - 0.5) * pitch along the steep climb
        const apexD = dStart + (leg - 0.5) * pitch;
        const base = sampleAtDist(apexD);
        const perpX = -base.tz;
        const perpZ = base.tx;
        const desiredSide = leg % 2 === 1 ? initSide : -initSide;

        // Validate hairpin apex stays on dry land & reasonable mountainside elevation
        let chosenOff = 0;
        const scaleCandidates = [1.0, 0.78, 0.58, 0.4];
        for (let si = 0; si < scaleCandidates.length; si++) {
          const off = desiredSide * idealAmp * scaleCandidates[si];
          const cx = base.x + perpX * off;
          const cz = base.z + perpZ * off;
          const qApex = this.queryRawTerrain(Math.round(cx), Math.round(cz));
          if (qApex.rawHeight <= SEA_LEVEL + 2.2 || qApex.seaFactor > 0.34) continue;
          if (Math.abs(qApex.rawHeight - base.h) > 15) continue;
          // Also check midpoint from previous vertex doesn't dip into water
          const mx = (prevX + cx) * 0.5;
          const mz = (prevZ + cz) * 0.5;
          const qMid = this.queryRawTerrain(Math.round(mx), Math.round(mz));
          if (qMid.rawHeight <= SEA_LEVEL + 1.5 || qMid.seaFactor > 0.36) continue;
          chosenOff = off;
          break;
        }

        if (Math.abs(chosenOff) >= 8.5) {
          validApexes++;
          // Rounded 3-point hairpin bend (~5.5m turning shoulder) so wagons steer smoothly
          const bendSpread = Math.min(5.5, pitch * 0.23);
          const preBase = sampleAtDist(Math.max(dStart + 2, apexD - bendSpread));
          const postBase = sampleAtDist(Math.min(dEnd - 2, apexD + bendSpread));

          const pPreX = preBase.x + perpX * (chosenOff * 0.84);
          const pPreZ = preBase.z + perpZ * (chosenOff * 0.84);
          const pTipX = base.x + perpX * chosenOff;
          const pTipZ = base.z + perpZ * chosenOff;
          const pPostX = postBase.x + perpX * (chosenOff * 0.84);
          const pPostZ = postBase.z + perpZ * (chosenOff * 0.84);

          switchPts.push({ x: pPreX, z: pPreZ, pinned: true });
          switchPts.push({ x: pTipX, z: pTipZ, pinned: true });
          switchPts.push({ x: pPostX, z: pPostZ, pinned: true });
          prevX = pPostX;
          prevZ = pPostZ;
        } else {
          switchPts.push({ x: base.x, z: base.z, pinned: true });
          prevX = base.x;
          prevZ = base.z;
        }
      }

      if (validApexes >= 2) {
        // Pin entry & exit transitions around the switchback staircase
        if (out.length > 0) out[out.length - 1].pinned = true;
        for (let k = 0; k < switchPts.length; k++) out.push(switchPts[k]);
        out.push({ x: spine[eIdx].x, z: spine[eIdx].z, pinned: true });
        hasSwitchbacks = true;
        cursorIdx = eIdx + 1;
      } else {
        // Fallback: keep original spine if mountainside was hemmed in by water on both sides
        for (let k = sIdx + 1; k <= eIdx; k++) {
          out.push({ x: spine[k].x, z: spine[k].z });
        }
        cursorIdx = eIdx + 1;
      }
    }

    for (let k = cursorIdx; k < n; k++) {
      out.push({ x: spine[k].x, z: spine[k].z });
    }

    return { pts: out, hasSwitchbacks };
  }

  /**
   * Builds and caches a canonical terrain-aware road polyline between (ax, az) and (bx, bz):
   *  - Guarantees strict <= 46m centerline water span (so voxelized bridges stay strictly <= 50m!).
   *  - Routes around wide bays, lakes, and open sea via fast corridor A*.
   *  - Automatically carves serpentine zig-zag switchbacks on steep mountain climbs.
   *  - Precomputes cumulative arc lengths and 8-segment sub-block AABBs for O(1) culling.
   */
  private evaluateRoadCandidate(
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): EvaluatedRoadRoute | null {
    // Always canonicalize endpoints so both neighboring sectors get bitwise-identical geometry & cache hits
    const swap = bx < ax || (bx === ax && bz < az);
    const cax = swap ? bx : ax;
    const caz = swap ? bz : az;
    const cbx = swap ? ax : bx;
    const cbz = swap ? az : bz;
    const key = `${cax},${caz}_${cbx},${cbz}`;

    const cached = this.roadRouteCache.get(key);
    if (cached !== undefined) return cached;

    const straightDist = Math.hypot(cbx - cax, cbz - caz);
    if (straightDist < 36) {
      this.roadRouteCache.set(key, null);
      return null;
    }

    const canonicalSeed =
      ((cax * 73856093) ^ (caz * 19349663) ^ (cbx * 83492791) ^ (cbz * 297121507) ^ this.seed) | 0;

    // Quick straight-line terrain probe: if 100% dry, calm & gentle, skip A* for blazing speed!
    const quickSamples = Math.max(10, Math.min(36, Math.round(straightDist / 32)));
    let needsAStar = false;
    let prevH = this.queryRawTerrain(cax, caz).rawHeight;
    const sampleStepD = straightDist / quickSamples;

    for (let i = 1; i < quickSamples; i++) {
      const u = i / quickSamples;
      const sxp = cax + (cbx - cax) * u;
      const szp = caz + (cbz - caz) * u;
      const q = this.queryRawTerrain(Math.round(sxp), Math.round(szp));
      const dh = Math.abs(q.rawHeight - prevH);
      prevH = q.rawHeight;
      if (
        q.seaFactor >= 0.28 ||
        q.rawHeight <= SEA_LEVEL + 1.8 ||
        dh / Math.max(1, sampleStepD) >= 0.20
      ) {
        needsAStar = true;
        break;
      }
    }

    const MAX_BRIDGE_HARD = 43.0; // Leaves room for high bank-to-bank abutments while staying strictly <= 50m total!
    let basePath: Array<{ x: number; z: number }> | null = null;

    if (!needsAStar) {
      // Gentle dry rolling plain: build subtle organic meander right along the corridor
      const segs = Math.max(6, Math.min(28, Math.round(straightDist / 48)));
      const perpX = -(cbz - caz) / straightDist;
      const perpZ = (cbx - cax) / straightDist;
      const amp = Math.min(16, straightDist * 0.032);
      const phase = (canonicalSeed & 255) * 0.05;
      const meanderPts: Array<{ x: number; z: number }> = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const offset = Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 2 + phase) * amp;
        meanderPts.push({
          x: cax + (cbx - cax) * u + perpX * offset,
          z: caz + (cbz - caz) * u + perpZ * offset,
        });
      }
      const span = this.measurePolylineWaterSpan(meanderPts, cax, caz, cbx, cbz);
      if (span <= MAX_BRIDGE_HARD) {
        basePath = meanderPts;
      } else {
        needsAStar = true;
      }
    }

    if (needsAStar) {
      // Pass 1: standard corridor A* with 44m max continuous water run
      basePath = this.routeCorridorAStar(cax, caz, cbx, cbz, 44.0);
      if (basePath) {
        const span = this.measurePolylineWaterSpan(basePath, cax, caz, cbx, cbz);
        if (span > MAX_BRIDGE_HARD) {
          // Pass 2: finer grid + stricter 34m wet budget to hug shorelines / narrow river fords
          const strictStep = Math.max(18, Math.min(24, Math.round(straightDist / 38)));
          const refined = this.routeCorridorAStar(cax, caz, cbx, cbz, 34.0, strictStep);
          if (refined && this.measurePolylineWaterSpan(refined, cax, caz, cbx, cbz) <= MAX_BRIDGE_HARD) {
            basePath = refined;
          } else {
            basePath = null;
          }
        }
      }
    }

    if (!basePath || basePath.length < 2) {
      this.roadRouteCache.set(key, null);
      return null;
    }

    // Resample uniformly & inject mountain zig-zag switchbacks where relief is steep!
    const uniformSpine = this.resamplePolyline(basePath, 13.0);
    const { pts: withSwitchbacks, hasSwitchbacks } = this.injectMountainSwitchbacks(
      uniformSpine,
      cax,
      caz,
      cbx,
      cbz,
      canonicalSeed
    );

    // Light smoothing on non-switchback gentle corners while keeping bridges & hairpins crisp
    const smoothed: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < withSwitchbacks.length; i++) {
      const curr = withSwitchbacks[i];
      if (i === 0 || i === withSwitchbacks.length - 1 || curr.pinned) {
        smoothed.push({ x: curr.x, z: curr.z });
        continue;
      }
      const prev = withSwitchbacks[i - 1];
      const next = withSwitchbacks[i + 1];
      const qCurr = this.queryRawTerrain(Math.round(curr.x), Math.round(curr.z));
      // Keep water-crossing bridge approaches unsmoothed so bridges stay short & perpendicular
      if (qCurr.rawHeight <= SEA_LEVEL + 2.5) {
        smoothed.push({ x: curr.x, z: curr.z });
        continue;
      }
      smoothed.push({
        x: prev.x * 0.22 + curr.x * 0.56 + next.x * 0.22,
        z: prev.z * 0.22 + curr.z * 0.56 + next.z * 0.22,
      });
    }

    // Final strict dense-2m validation after switchbacks & smoothing: NEVER allow any bridge > 45m centerline (<= 50m voxelized)!
    let finalPts = smoothed;
    let maxBridgeSpan = this.measurePolylineWaterSpan(finalPts, cax, caz, cbx, cbz);
    if (maxBridgeSpan > MAX_BRIDGE_HARD) {
      // Fallback to un-switchbacked A* spine if a switchback/smoothing nudge grazed a bay
      const rawSpan = this.measurePolylineWaterSpan(uniformSpine, cax, caz, cbx, cbz);
      if (rawSpan <= MAX_BRIDGE_HARD) {
        finalPts = uniformSpine;
        maxBridgeSpan = rawSpan;
      } else {
        this.roadRouteCache.set(key, null);
        return null;
      }
    }

    // Compact redundant near-collinear points (keeping switchbacks and curves accurate within 0.65m)
    const compact: Array<{ x: number; z: number }> = [finalPts[0]];
    for (let i = 1; i < finalPts.length - 1; i++) {
      const a = compact[compact.length - 1];
      const b = finalPts[i];
      const c = finalPts[i + 1];
      const dSeg = Math.hypot(b.x - a.x, b.z - a.z);
      if (dSeg < 2.2) continue;
      const acLen = Math.hypot(c.x - a.x, c.z - a.z);
      if (acLen > 0.1 && acLen < 42) {
        const cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / acLen;
        if (cross < 0.45) continue;
      }
      compact.push(b);
    }
    compact.push(finalPts[finalPts.length - 1]);

    // Pack into typed arrays + precompute 8-segment sub-block AABBs for fast distance queries
    const vCount = compact.length;
    const points = new Float32Array(vCount * 2);
    const cumDist = new Float32Array(vCount);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let totalLength = 0;
    let totalClimb = 0;
    let prevElev = this.queryRawTerrain(Math.round(compact[0].x), Math.round(compact[0].z)).rawHeight;

    for (let i = 0; i < vCount; i++) {
      const px = compact[i].x;
      const pz = compact[i].z;
      points[i * 2] = px;
      points[i * 2 + 1] = pz;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
      if (i > 0) {
        totalLength += Math.hypot(px - compact[i - 1].x, pz - compact[i - 1].z);
        const elev = this.queryRawTerrain(Math.round(px), Math.round(pz)).rawHeight;
        totalClimb += Math.abs(elev - prevElev);
        prevElev = elev;
      }
      cumDist[i] = totalLength;
    }

    const numSegs = vCount - 1;
    const BLOCK = 8;
    const numBlocks = Math.ceil(numSegs / BLOCK);
    const subBounds = new Float32Array(numBlocks * 4);
    for (let b = 0; b < numBlocks; b++) {
      const s0 = b * BLOCK;
      const s1 = Math.min(numSegs, s0 + BLOCK);
      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinZ = Infinity;
      let bMaxZ = -Infinity;
      for (let vi = s0; vi <= s1; vi++) {
        const vx = points[vi * 2];
        const vz = points[vi * 2 + 1];
        if (vx < bMinX) bMinX = vx;
        if (vx > bMaxX) bMaxX = vx;
        if (vz < bMinZ) bMinZ = vz;
        if (vz > bMaxZ) bMaxZ = vz;
      }
      subBounds[b * 4] = bMinX;
      subBounds[b * 4 + 1] = bMaxX;
      subBounds[b * 4 + 2] = bMinZ;
      subBounds[b * 4 + 3] = bMaxZ;
    }

    // Compute elevated bank-to-bank bridges connecting high riverbank crests across water & river gorges (strictly <= 50m!)
    const bridges = this.computeElevatedBridges(points, cumDist, totalLength, cax, caz, cbx, cbz);
    let maxElevatedSpan = maxBridgeSpan;
    for (let bi = 0; bi < bridges.length; bi++) {
      const span = bridges[bi].endDist - bridges[bi].startDist;
      if (span > maxElevatedSpan) maxElevatedSpan = span;
    }

    const pad = 10;
    const routeCost = totalLength + totalClimb * 1.8 + maxElevatedSpan * 2.5;
    const result: EvaluatedRoadRoute = {
      points,
      cumDist,
      subBounds,
      bridges,
      totalLength,
      routeCost,
      maxBridgeSpan: maxElevatedSpan,
      hasSwitchbacks: hasSwitchbacks && finalPts === smoothed,
      minX: minX - pad,
      maxX: maxX + pad,
      minZ: minZ - pad,
      maxZ: maxZ + pad,
    };

    this.roadRouteCache.set(key, result);
    return result;
  }

  /**
   * Finds every river / water crossing along a finalized road polyline and anchors an elevated
   * bank-to-bank bridge between the two highest nearby riverbank crests (strictly <= 49m abutment-to-abutment),
   * eliminating sudden drops down to water level and steep climbs back up!
   */
  private computeElevatedBridges(
    points: Float32Array,
    cumDist: Float32Array,
    totalLength: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): RoadBridgeSpan[] {
    if (totalLength < 40 || cumDist.length < 2) return [];
    const stepM = 2.0;
    const m = Math.max(4, Math.ceil(totalLength / stepM));
    const ds = totalLength / m;

    const H = new Float32Array(m + 1);
    const isDip = new Uint8Array(m + 1);

    for (let i = 0; i <= m; i++) {
      const d = i * ds;
      const [wx, wz] = evalPolylineAtDist(points, cumDist, d);
      const q = this.queryRawTerrain(Math.round(wx), Math.round(wz));
      H[i] = q.rawHeight;
      // Ignore flattened settlement plazas within 28m of endpoints
      if (Math.hypot(wx - ax, wz - az) < 28 || Math.hypot(wx - bx, wz - bz) < 28) {
        isDip[i] = 0;
        continue;
      }
      if (q.rawHeight <= SEA_LEVEL + 0.55 || (q.rawHeight <= SEA_LEVEL + 1.8 && q.riverFactor >= 0.24)) {
        isDip[i] = 1;
      }
    }

    // Collect contiguous water/river-channel runs
    const rawRuns: Array<{ s: number; e: number }> = [];
    let i = 0;
    while (i <= m) {
      if (!isDip[i]) {
        i++;
        continue;
      }
      const s = i;
      while (i <= m && isDip[i]) i++;
      rawRuns.push({ s, e: i - 1 });
    }
    if (rawRuns.length === 0) return [];

    // Merge split braided-river channels separated by < 14m if combined span fits cleanly under 44m
    const runs: Array<{ s: number; e: number }> = [rawRuns[0]];
    for (let k = 1; k < rawRuns.length; k++) {
      const prev = runs[runs.length - 1];
      const curr = rawRuns[k];
      const gapM = (curr.s - prev.e) * ds;
      const mergedM = (curr.e - prev.s) * ds;
      if (gapM <= 14 && mergedM <= 44) {
        prev.e = curr.e;
      } else {
        runs.push(curr);
      }
    }

    const MAX_BRIDGE_LEN = 49.0; // Strictly <= 50m abutment-to-abutment!
    const MAX_BANK_SEARCH_STEPS = Math.round(24 / ds);
    const bridges: RoadBridgeSpan[] = [];

    for (let r = 0; r < runs.length; r++) {
      const { s: wStart, e: wEnd } = runs[r];
      const prevEndD = bridges.length > 0 ? bridges[bridges.length - 1].endDist + 4 : 28;
      const nextStopD = totalLength - 28;

      // Walk backward up the left riverbank to find the high crest / plateau shoulder
      let leftIdx = Math.max(0, wStart - 1);
      let bestLeftH = H[leftIdx];
      let flatStepsL = 0;
      const minLeftIdx = Math.max(0, wStart - MAX_BANK_SEARCH_STEPS);
      for (let l = leftIdx - 1; l >= minLeftIdx; l--) {
        if (l * ds < prevEndD || isDip[l]) break;
        const hl = H[l];
        if (hl > bestLeftH + 0.25) {
          bestLeftH = hl;
          leftIdx = l;
          flatStepsL = 0;
        } else if (bestLeftH > SEA_LEVEL + 2.4) {
          flatStepsL++;
          if (hl < bestLeftH - 1.2 || flatStepsL >= 3) break;
        }
      }

      // Walk forward up the right riverbank to find the opposite high crest / plateau shoulder
      let rightIdx = Math.min(m, wEnd + 1);
      let bestRightH = H[rightIdx];
      let flatStepsR = 0;
      const maxRightIdx = Math.min(m, wEnd + MAX_BANK_SEARCH_STEPS);
      for (let ri = rightIdx + 1; ri <= maxRightIdx; ri++) {
        if (ri * ds > nextStopD || isDip[ri]) break;
        const hr = H[ri];
        if (hr > bestRightH + 0.25) {
          bestRightH = hr;
          rightIdx = ri;
          flatStepsR = 0;
        } else if (bestRightH > SEA_LEVEL + 2.4) {
          flatStepsR++;
          if (hr < bestRightH - 1.2 || flatStepsR >= 3) break;
        }
      }

      // Enforce hard <= 49m total abutment-to-abutment span!
      while ((rightIdx - leftIdx) * ds > MAX_BRIDGE_LEN) {
        const leftMargin = wStart - leftIdx;
        const rightMargin = rightIdx - wEnd;
        if (leftMargin > 1 || rightMargin > 1) {
          if (leftMargin >= rightMargin && leftMargin > 1) {
            leftIdx++;
          } else if (rightMargin > 1) {
            rightIdx--;
          } else {
            leftIdx++;
          }
        } else if (rightIdx - leftIdx > 2) {
          if (H[leftIdx] >= H[rightIdx]) {
            leftIdx++;
          } else {
            rightIdx--;
          }
        } else {
          break;
        }
      }

      const startDist = leftIdx * ds;
      const endDist = rightIdx * ds;
      const span = endDist - startDist;
      if (span < 4) continue;

      let startY = Math.max(SEA_LEVEL + 2, Math.round(H[leftIdx]));
      let endY = Math.max(SEA_LEVEL + 2, Math.round(H[rightIdx]));

      // Keep bridge longitudinal grade gentle & wagon-friendly (<= 0.22): if one bluff is much taller,
      // notch the higher abutment cleanly into the bluff face so the road enters level!
      const maxDiff = Math.max(2, Math.floor(span * 0.22));
      if (startY - endY > maxDiff) {
        startY = Math.max(SEA_LEVEL + 2, endY + maxDiff);
      } else if (endY - startY > maxDiff) {
        endY = Math.max(SEA_LEVEL + 2, startY + maxDiff);
      }

      const archRise = span >= 16 ? Math.min(2.2, 0.7 + span * 0.03) : 0.65;
      bridges.push({
        startDist,
        endDist,
        startY,
        endY,
        archRise,
      });
    }

    return bridges;
  }

  /**
   * Builds a minimal, efficient, non-duplicated hierarchical road network for sector (sx, sz):
   *  1. Unifies all active cities & villages across the 3x3 neighborhood into one deterministic graph.
   *  2. Computes an exact terrain-weighted Kruskal Minimum Spanning Tree (100% land connectivity,
   *     shortest total path length, zero redundant parallel roads, zero cross-sector duplicates).
   *  3. Adds at most 2 sparse loop-closing shortcuts ONLY when the MST detour exceeds 1.9x and
   *     angular/spatial clearance is wide and clean.
   *  4. Links each local castle & farm with 1 minimal connection and promotes city-to-city spines to Royal Highways.
   */
  private buildSectorRoads(
    _sx: number,
    _sz: number,
    landmarks: LandmarkDescriptor[],
    neighborHubs: MajorHubSeed[],
    neighborVillages: VillageSeed[]
  ): CachedRoad[] {
    interface GraphNode {
      idx: number;
      key: string;
      x: number;
      z: number;
      isLocal: boolean;
      isCity: boolean;
      kingdomPaletteIdx: number;
    }

    const nodes: GraphNode[] = [];
    const nodeByKey = new Map<string, number>();

    const addNode = (
      x: number,
      z: number,
      isLocal: boolean,
      isCity: boolean,
      paletteIdx: number
    ): number => {
      const k = `${x},${z}`;
      const existing = nodeByKey.get(k);
      if (existing !== undefined) return existing;
      const idx = nodes.length;
      nodes.push({ idx, key: k, x, z, isLocal, isCity, kingdomPaletteIdx: paletteIdx });
      nodeByKey.set(k, idx);
      return idx;
    };

    // 1. Collect all local cities & villages
    const localCities = landmarks.filter((l) => l.kind === 'city');
    const localVillages = landmarks.filter((l) => l.kind === 'village');
    const localCastles = landmarks.filter((l) => l.kind === 'castle');
    const localFarms = landmarks.filter((l) => l.kind === 'farm');

    for (let i = 0; i < localCities.length; i++) {
      const c = localCities[i];
      addNode(c.centerX, c.centerZ, true, true, c.kingdomPaletteIdx);
    }
    for (let i = 0; i < localVillages.length; i++) {
      const v = localVillages[i];
      addNode(v.centerX, v.centerZ, true, false, v.kingdomPaletteIdx);
    }

    // 2. Collect mutually-resolved active neighbor cities & villages (zero suppressed ghosts!)
    const activeNeighborCities: MajorHubSeed[] = [];
    for (let i = 0; i < neighborHubs.length; i++) {
      const nh = neighborHubs[i];
      let suppressed = false;
      for (let j = 0; j < localCities.length; j++) {
        const lc = localCities[j];
        const minD = Math.max(nh.exclusionR, lc.tier === 'capital' ? EXCLUSION_RADIUS_CAPITAL : EXCLUSION_RADIUS_CITY);
        if (Math.hypot(nh.site.x - lc.centerX, nh.site.z - lc.centerZ) < minD) {
          suppressed = true;
          break;
        }
      }
      if (suppressed) continue;
      for (let j = 0; j < neighborHubs.length; j++) {
        if (i === j) continue;
        const o = neighborHubs[j];
        const minD = Math.max(nh.exclusionR, o.exclusionR);
        if (
          Math.hypot(nh.site.x - o.site.x, nh.site.z - o.site.z) < minD &&
          (o.priority > nh.priority || (o.priority === nh.priority && o.tieKey > nh.tieKey))
        ) {
          suppressed = true;
          break;
        }
      }
      if (!suppressed) {
        activeNeighborCities.push(nh);
        const kp = this.kingdoms.getKingdomAt(nh.site.x, nh.site.z).paletteIdx;
        addNode(nh.site.x, nh.site.z, false, true, kp);
      }
    }

    for (let i = 0; i < neighborVillages.length; i++) {
      const nv = neighborVillages[i];
      let suppressed = false;
      for (let j = 0; j < localCities.length; j++) {
        const lc = localCities[j];
        const minD = lc.tier === 'capital' ? EXCLUSION_RADIUS_CAPITAL : EXCLUSION_RADIUS_CITY;
        if (Math.hypot(nv.site.x - lc.centerX, nv.site.z - lc.centerZ) < minD) {
          suppressed = true;
          break;
        }
      }
      if (suppressed) continue;
      for (let j = 0; j < activeNeighborCities.length; j++) {
        const ac = activeNeighborCities[j];
        if (Math.hypot(nv.site.x - ac.site.x, nv.site.z - ac.site.z) < ac.exclusionR) {
          suppressed = true;
          break;
        }
      }
      if (suppressed) continue;
      for (let j = 0; j < localVillages.length; j++) {
        const lv = localVillages[j];
        if (Math.hypot(nv.site.x - lv.centerX, nv.site.z - lv.centerZ) < EXCLUSION_RADIUS_VILLAGE) {
          suppressed = true;
          break;
        }
      }
      if (suppressed) continue;
      for (let j = 0; j < neighborVillages.length; j++) {
        if (i === j) continue;
        const o = neighborVillages[j];
        if (
          Math.hypot(nv.site.x - o.site.x, nv.site.z - o.site.z) < EXCLUSION_RADIUS_VILLAGE &&
          (o.priority > nv.priority || (o.priority === nv.priority && o.tieKey > nv.tieKey))
        ) {
          suppressed = true;
          break;
        }
      }
      if (!suppressed) {
        const kp = this.kingdoms.getKingdomAt(nv.site.x, nv.site.z).paletteIdx;
        addNode(nv.site.x, nv.site.z, false, false, kp);
      }
    }

    const nodeCount = nodes.length;
    if (nodeCount === 0) return [];

    // 3. Generate sparse candidate edge pool (K nearest neighbors per hub + city-to-city corridors)
    interface CandidateEdge {
      u: number;
      v: number;
      straightDist: number;
      route: EvaluatedRoadRoute;
      mstCost: number;
    }

    const pairTried = new Set<string>();
    const rawPairs: Array<{ u: number; v: number; d: number }> = [];

    const pushPair = (u: number, v: number, d: number) => {
      const a = u < v ? u : v;
      const b = u < v ? v : u;
      const k = `${a}_${b}`;
      if (pairTried.has(k)) return;
      pairTried.add(k);
      rawPairs.push({ u: a, v: b, d });
    };

    for (let i = 0; i < nodeCount; i++) {
      const ni = nodes[i];
      const dists: Array<{ j: number; d: number; isCity: boolean }> = [];
      for (let j = 0; j < nodeCount; j++) {
        if (i === j) continue;
        const nj = nodes[j];
        const d = Math.hypot(ni.x - nj.x, ni.z - nj.z);
        if (d < 2450) {
          dists.push({ j, d, isCity: nj.isCity });
        }
      }
      dists.sort((a, b) => a.d - b.d);
      // 5 nearest hubs for every settlement (guarantees all MST edges + clean detour options)
      const kLimit = ni.isLocal ? 6 : 4;
      for (let k = 0; k < Math.min(kLimit, dists.length); k++) {
        pushPair(i, dists[k].j, dists[k].d);
      }
      // Also evaluate nearest 2 cities for any city node
      if (ni.isCity) {
        let cityAdded = 0;
        for (let k = 0; k < dists.length && cityAdded < 2; k++) {
          if (dists[k].isCity) {
            pushPair(i, dists[k].j, dists[k].d);
            cityAdded++;
          }
        }
      }
    }

    const validCandidates: CandidateEdge[] = [];
    for (let i = 0; i < rawPairs.length; i++) {
      const p = rawPairs[i];
      const a = nodes[p.u];
      const b = nodes[p.v];
      const route = this.evaluateRoadCandidate(a.x, a.z, b.x, b.z);
      if (!route) continue;
      const royalBias = a.isCity && b.isCity ? 0.93 : 1.0;
      validCandidates.push({
        u: p.u,
        v: p.v,
        straightDist: p.d,
        route,
        mstCost: route.routeCost * royalBias,
      });
    }

    // 4. Kruskal's Minimum Spanning Tree (minimum total road length, zero redundant edges!)
    validCandidates.sort((a, b) => a.mstCost - b.mstCost);
    const ufParent = new Int32Array(nodeCount);
    for (let i = 0; i < nodeCount; i++) ufParent[i] = i;
    const ufFind = (i: number): number => {
      while (ufParent[i] !== i) {
        ufParent[i] = ufParent[ufParent[i]];
        i = ufParent[i];
      }
      return i;
    };
    const ufUnite = (a: number, b: number) => {
      const ra = ufFind(a);
      const rb = ufFind(b);
      if (ra !== rb) ufParent[ra] = rb;
    };

    const selectedEdges: CandidateEdge[] = [];
    const selectedSet = new Set<string>();
    const adj: Array<Array<{ to: number; len: number; edgeIdx: number }>> = Array.from(
      { length: nodeCount },
      () => []
    );

    const commitEdge = (e: CandidateEdge) => {
      const ek = `${e.u}_${e.v}`;
      if (selectedSet.has(ek)) return;
      selectedSet.add(ek);
      const edgeIdx = selectedEdges.length;
      selectedEdges.push(e);
      adj[e.u].push({ to: e.v, len: e.route.totalLength, edgeIdx });
      adj[e.v].push({ to: e.u, len: e.route.totalLength, edgeIdx });
      ufUnite(e.u, e.v);
    };

    for (let i = 0; i < validCandidates.length; i++) {
      const e = validCandidates[i];
      if (ufFind(e.u) !== ufFind(e.v)) {
        commitEdge(e);
      }
    }

    // 4b. Connectivity Rescue: if any local hub sits in a separate component, try longer untried land routes up to 2600m!
    const localIndices = nodes.filter((n) => n.isLocal).map((n) => n.idx);
    if (localIndices.length > 0) {
      const extraPairs: Array<{ u: number; v: number; d: number }> = [];
      for (let li = 0; li < localIndices.length; li++) {
        const u = localIndices[li];
        for (let v = 0; v < nodeCount; v++) {
          if (ufFind(u) === ufFind(v)) continue;
          const a = u < v ? u : v;
          const b = u < v ? v : u;
          const k = `${a}_${b}`;
          if (pairTried.has(k)) continue;
          const d = Math.hypot(nodes[u].x - nodes[v].x, nodes[u].z - nodes[v].z);
          if (d < 2650) {
            extraPairs.push({ u: a, v: b, d });
          }
        }
      }
      extraPairs.sort((a, b) => a.d - b.d);
      for (let i = 0; i < extraPairs.length; i++) {
        const p = extraPairs[i];
        if (ufFind(p.u) === ufFind(p.v)) continue;
        const k = `${p.u}_${p.v}`;
        if (pairTried.has(k)) continue;
        pairTried.add(k);
        const route = this.evaluateRoadCandidate(
          nodes[p.u].x,
          nodes[p.u].z,
          nodes[p.v].x,
          nodes[p.v].z
        );
        if (route) {
          commitEdge({
            u: p.u,
            v: p.v,
            straightDist: p.d,
            route,
            mstCost: route.routeCost,
          });
        }
      }
    }

    // Helper: tiny Dijkstra shortest path distance in current selected graph
    const graphShortestPath = (src: number, dst: number): { dist: number; edgeIndices: number[] } => {
      const dist = new Float64Array(nodeCount).fill(Infinity);
      const prevN = new Int32Array(nodeCount).fill(-1);
      const prevE = new Int32Array(nodeCount).fill(-1);
      const vis = new Uint8Array(nodeCount);
      dist[src] = 0;
      for (let iter = 0; iter < nodeCount; iter++) {
        let best = -1;
        let bestD = Infinity;
        for (let i = 0; i < nodeCount; i++) {
          if (!vis[i] && dist[i] < bestD) {
            bestD = dist[i];
            best = i;
          }
        }
        if (best < 0 || best === dst) break;
        vis[best] = 1;
        const nbrs = adj[best];
        for (let k = 0; k < nbrs.length; k++) {
          const nb = nbrs[k];
          if (vis[nb.to]) continue;
          const nd = bestD + nb.len;
          if (nd < dist[nb.to]) {
            dist[nb.to] = nd;
            prevN[nb.to] = best;
            prevE[nb.to] = nb.edgeIdx;
          }
        }
      }
      if (!Number.isFinite(dist[dst])) return { dist: Infinity, edgeIndices: [] };
      const edgeIndices: number[] = [];
      let cur = dst;
      while (cur !== src && prevE[cur] >= 0) {
        edgeIndices.push(prevE[cur]);
        cur = prevN[cur];
      }
      return { dist: dist[dst], edgeIndices };
    };

    // Helper: 2D strict segment intersection test (prevents messy X-crossings on shortcut edges)
    const chordsIntersect = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      cx: number,
      cz: number,
      dx: number,
      dz: number
    ): boolean => {
      const ccw = (p1x: number, p1z: number, p2x: number, p2z: number, p3x: number, p3z: number) =>
        (p3z - p1z) * (p2x - p1x) > (p2z - p1z) * (p3x - p1x);
      return (
        ccw(ax, az, cx, cz, dx, dz) !== ccw(bx, bz, cx, cz, dx, dz) &&
        ccw(ax, az, bx, bz, cx, cz) !== ccw(ax, az, bx, bz, dx, dz)
      );
    };

    // 5. Ultra-Sparse Detour-Shortcut Pass: add at most 2 shortcuts ONLY when MST detour > 1.92x,
    //    angle to every incident road >= 34 deg, >= 120m from non-incident roads, and zero X-crossings!
    const COS_MIN_ANGLE = Math.cos((34 * Math.PI) / 180);
    let shortcutsAdded = 0;
    for (let i = 0; i < validCandidates.length && shortcutsAdded < 2; i++) {
      const e = validCandidates[i];
      if (selectedSet.has(`${e.u}_${e.v}`)) continue;
      if (!nodes[e.u].isLocal && !nodes[e.v].isLocal) continue;
      if (e.route.totalLength > 1550) continue;

      const sp = graphShortestPath(e.u, e.v);
      if (sp.dist <= e.route.totalLength * 1.92) continue;

      const nu = nodes[e.u];
      const nv = nodes[e.v];
      const dux = nv.x - nu.x;
      const duz = nv.z - nu.z;
      const duLen = Math.max(1, Math.hypot(dux, duz));

      // Check angular separation at both endpoints (prevents parallel / acute V-fork duplicate tracks)
      let tooAcute = false;
      for (let k = 0; k < adj[e.u].length; k++) {
        const nb = nodes[adj[e.u][k].to];
        const vx = nb.x - nu.x;
        const vz = nb.z - nu.z;
        const vLen = Math.max(1, Math.hypot(vx, vz));
        if ((dux * vx + duz * vz) / (duLen * vLen) > COS_MIN_ANGLE) {
          tooAcute = true;
          break;
        }
      }
      if (tooAcute) continue;
      for (let k = 0; k < adj[e.v].length; k++) {
        const nb = nodes[adj[e.v][k].to];
        const vx = nb.x - nv.x;
        const vz = nb.z - nv.z;
        const vLen = Math.max(1, Math.hypot(vx, vz));
        if ((-dux * vx - duz * vz) / (duLen * vLen) > COS_MIN_ANGLE) {
          tooAcute = true;
          break;
        }
      }
      if (tooAcute) continue;

      // Check zero X-crossings and clean spatial clearance from non-incident existing roads
      let overlaps = false;
      const pts = e.route.points;
      const vLenPts = pts.length >> 1;
      const probeIndices = [
        Math.floor(vLenPts * 0.25),
        Math.floor(vLenPts * 0.5),
        Math.floor(vLenPts * 0.75),
      ];
      for (let si = 0; si < selectedEdges.length; si++) {
        const se = selectedEdges[si];
        if (se.u === e.u || se.u === e.v || se.v === e.u || se.v === e.v) continue;
        const sa = nodes[se.u];
        const sb = nodes[se.v];
        if (chordsIntersect(nu.x, nu.z, nv.x, nv.z, sa.x, sa.z, sb.x, sb.z)) {
          overlaps = true;
          break;
        }
        const dummyRoad: RoadSegment = {
          ax: sa.x,
          az: sa.z,
          bx: sb.x,
          bz: sb.z,
          seed: 0,
          tier: 'country',
          kingdomPaletteIdx: 0,
          points: se.route.points,
          cumDist: se.route.cumDist,
          subBounds: se.route.subBounds,
          totalLength: se.route.totalLength,
        };
        for (let pi = 0; pi < probeIndices.length; pi++) {
          const idxP = probeIndices[pi];
          if (distanceToMeanderingRoad(pts[idxP * 2], pts[idxP * 2 + 1], dummyRoad) < 120) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) break;
      }
      if (overlaps) continue;

      commitEdge(e);
      shortcutsAdded++;
    }

    // 6. Promote city-to-city shortest-path spines to Royal Highways!
    const royalEdgeSet = new Set<number>();
    const cityIndices = nodes.filter((n) => n.isCity).map((n) => n.idx);
    for (let i = 0; i < cityIndices.length; i++) {
      for (let j = i + 1; j < cityIndices.length; j++) {
        const ci = cityIndices[i];
        const cj = cityIndices[j];
        if (!nodes[ci].isLocal && !nodes[cj].isLocal) continue;
        if (Math.hypot(nodes[ci].x - nodes[cj].x, nodes[ci].z - nodes[cj].z) > 2650) continue;
        const sp = graphShortestPath(ci, cj);
        if (sp.edgeIndices.length > 0 && sp.edgeIndices.length <= 4) {
          for (let k = 0; k < sp.edgeIndices.length; k++) {
            royalEdgeSet.add(sp.edgeIndices[k]);
          }
        }
      }
    }

    // 7. Build final CachedRoad[] list (only edges touching at least one local settlement in this sector)
    const roads: CachedRoad[] = [];
    const emittedKeys = new Set<string>();

    const emitRoad = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      tier: 'royal' | 'country',
      paletteIdx: number,
      route: EvaluatedRoadRoute
    ) => {
      const swap = bx < ax || (bx === ax && bz < az);
      const cax = swap ? bx : ax;
      const caz = swap ? bz : az;
      const cbx = swap ? ax : bx;
      const cbz = swap ? az : bz;
      const key = `${cax},${caz}_${cbx},${cbz}`;
      if (emittedKeys.has(key)) return;
      emittedKeys.add(key);

      const canonicalSeed =
        ((cax * 73856093) ^ (caz * 19349663) ^ (cbx * 83492791) ^ (cbz * 297121507) ^ this.seed) |
        0;
      roads.push({
        key,
        ax: cax,
        az: caz,
        bx: cbx,
        bz: cbz,
        tier,
        kingdomPaletteIdx: paletteIdx,
        seed: canonicalSeed,
        points: route.points,
        cumDist: route.cumDist,
        subBounds: route.subBounds,
        bridges: route.bridges,
        totalLength: route.totalLength,
        maxBridgeSpan: route.maxBridgeSpan,
        hasSwitchbacks: route.hasSwitchbacks,
        minX: route.minX,
        maxX: route.maxX,
        minZ: route.minZ,
        maxZ: route.maxZ,
      });
    };

    for (let ei = 0; ei < selectedEdges.length; ei++) {
      const e = selectedEdges[ei];
      const a = nodes[e.u];
      const b = nodes[e.v];
      if (!a.isLocal && !b.isLocal) continue;
      const tier: 'royal' | 'country' =
        royalEdgeSet.has(ei) || (a.isCity && b.isCity) ? 'royal' : 'country';
      const pal = a.isLocal ? a.kingdomPaletteIdx : b.kingdomPaletteIdx;
      emitRoad(a.x, a.z, b.x, b.z, tier, pal, e.route);
    }

    // 8. Attach each local Castle with 1 shortest valid road to the city/village backbone
    for (let i = 0; i < localCastles.length; i++) {
      const castle = localCastles[i];
      const ranked = nodes
        .map((n) => ({
          n,
          score:
            Math.hypot(n.x - castle.centerX, n.z - castle.centerZ) + (n.isCity ? -130 : 0),
          d: Math.hypot(n.x - castle.centerX, n.z - castle.centerZ),
        }))
        .filter((item) => item.d > 40 && item.d < 1950)
        .sort((a, b) => a.score - b.score);

      for (let k = 0; k < ranked.length; k++) {
        const target = ranked[k].n;
        const route = this.evaluateRoadCandidate(
          castle.centerX,
          castle.centerZ,
          target.x,
          target.z
        );
        if (route) {
          emitRoad(
            castle.centerX,
            castle.centerZ,
            target.x,
            target.z,
            target.isCity ? 'royal' : 'country',
            castle.kingdomPaletteIdx,
            route
          );
          break;
        }
      }
    }

    // 9. Attach each local Farm with 1 single shortest valid country lane to its nearest settlement
    for (let i = 0; i < localFarms.length; i++) {
      const farm = localFarms[i];
      const ranked = nodes
        .map((n) => ({
          n,
          d: Math.hypot(n.x - farm.centerX, n.z - farm.centerZ),
        }))
        .filter((item) => item.d > 35 && item.d < 1450)
        .sort((a, b) => a.d - b.d);

      for (let k = 0; k < ranked.length; k++) {
        const target = ranked[k].n;
        const route = this.evaluateRoadCandidate(
          farm.centerX,
          farm.centerZ,
          target.x,
          target.z
        );
        if (route) {
          emitRoad(
            farm.centerX,
            farm.centerZ,
            target.x,
            target.z,
            'country',
            farm.kingdomPaletteIdx,
            route
          );
          break;
        }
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
    const seen = new Set<string>();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        for (let i = 0; i < plan.roads.length; i++) {
          const r = plan.roads[i];
          if (seen.has(r.key)) continue;
          seen.add(r.key);
          list.push(r);
        }
      }
    }
    return list;
  }

  public isSectorLoaded(sx: number, sz: number): boolean {
    return this.sectorCache.has(`${sx},${sz}`);
  }

  /**
   * Incrementally warms a cold sector in small ~2-4ms slices (1 neighbor major-hub or village scan per call)
   * before finalizing the sector plan, avoiding multi-sector freezes during smooth map panning.
   */
  public stepWarmSector(sx: number, sz: number): 'already_loaded' | 'stepped' | 'completed' {
    if (this.sectorCache.has(`${sx},${sz}`)) {
      return 'already_loaded';
    }
    // Pass 1: warm major hubs across 5x5 needed by 3x3 village scans (only 1 cold sector per call!)
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const nx = sx + dx;
        const nz = sz + dz;
        if (!this.majorCache.has(`${nx},${nz}`)) {
          this.getRawMajorHubsInSector(nx, nz);
          return 'stepped';
        }
      }
    }
    // Pass 2: warm villages across 3x3 (1 cold sector per call!)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const nx = sx + dx;
        const nz = sz + dz;
        if (!this.villageCache.has(`${nx},${nz}`)) {
          this.getRawVillagesInSector(nx, nz);
          return 'stepped';
        }
      }
    }
    this.getSectorPlan(sx, sz);
    return 'completed';
  }

  /**
   * Non-blocking variant of getNearbyLandmarks: reads only already-cached sectors so map panning
   * never triggers synchronous multi-sector generation stalls.
   */
  public getLoadedLandmarksNear(
    worldX: number,
    worldZ: number,
    sectorRadius = 1
  ): LandmarkDescriptor[] {
    const sx = Math.floor(worldX / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(worldZ / KINGDOM_SECTOR_SIZE);
    const r = Math.min(1, Math.max(0, sectorRadius));
    const list: LandmarkDescriptor[] = [];
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const plan = this.sectorCache.get(`${sx + dx},${sz + dz}`);
        if (!plan) continue;
        for (let i = 0; i < plan.landmarks.length; i++) {
          list.push(plan.landmarks[i]);
        }
      }
    }
    return list;
  }

  /**
   * Returns only the 0..2 already-loaded landmarks whose terrain-flattening radius overlaps [minX..maxX, minZ..maxZ].
   */
  public getLoadedLandmarksInBounds(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number
  ): LandmarkDescriptor[] {
    const sx0 = Math.floor(minX / KINGDOM_SECTOR_SIZE) - 1;
    const sx1 = Math.floor(maxX / KINGDOM_SECTOR_SIZE) + 1;
    const sz0 = Math.floor(minZ / KINGDOM_SECTOR_SIZE) - 1;
    const sz1 = Math.floor(maxZ / KINGDOM_SECTOR_SIZE) + 1;
    const list: LandmarkDescriptor[] = [];
    for (let sx = sx0; sx <= sx1; sx++) {
      for (let sz = sz0; sz <= sz1; sz++) {
        const plan = this.sectorCache.get(`${sx},${sz}`);
        if (!plan) continue;
        const lms = plan.landmarks;
        for (let i = 0; i < lms.length; i++) {
          const l = lms[i];
          const wallHalf = l.cityWallHalf ?? 38;
          const baseOuterR = l.kind === 'city' ? wallHalf + 22 : l.radius + 18;
          const ringSpec = getSettlementRingRoadSpec(l);
          const outerR = ringSpec
            ? Math.max(baseOuterR, ringSpec.ringRadius + ringSpec.gradeOuterMargin + 4)
            : baseOuterR;
          if (
            l.centerX + outerR < minX ||
            l.centerX - outerR > maxX ||
            l.centerZ + outerR < minZ ||
            l.centerZ - outerR > maxZ
          ) {
            continue;
          }
          list.push(l);
        }
      }
    }
    return list;
  }

  /**
   * Returns only the already-loaded roads whose AABB overlaps [minX..maxX, minZ..maxZ] (padded).
   */
  public getLoadedRoadsInBounds(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    padding = 6
  ): RoadSegment[] {
    const sx0 = Math.floor(minX / KINGDOM_SECTOR_SIZE) - 1;
    const sx1 = Math.floor(maxX / KINGDOM_SECTOR_SIZE) + 1;
    const sz0 = Math.floor(minZ / KINGDOM_SECTOR_SIZE) - 1;
    const sz1 = Math.floor(maxZ / KINGDOM_SECTOR_SIZE) + 1;
    const list: RoadSegment[] = [];
    const seen = new Set<string>();
    for (let sx = sx0; sx <= sx1; sx++) {
      for (let sz = sz0; sz <= sz1; sz++) {
        const plan = this.sectorCache.get(`${sx},${sz}`);
        if (!plan) continue;
        const roads = plan.roads;
        for (let i = 0; i < roads.length; i++) {
          const r = roads[i];
          if (seen.has(r.key)) continue;
          if (
            r.maxX + padding < minX ||
            r.minX - padding > maxX ||
            r.maxZ + padding < minZ ||
            r.minZ - padding > maxZ
          ) {
            continue;
          }
          seen.add(r.key);
          list.push(r);
        }
      }
    }
    return list;
  }

  public sampleRoadAt(x: number, z: number): {
    onRoad: boolean;
    tier: 'royal' | 'country' | null;
    centerX: number;
    centerZ: number;
    dist: number;
    halfWidth: number;
    bridgeY: number | null;
    bridgeLocalDist: number;
    bridgeSpanLen: number;
  } {
    const sx = Math.floor(x / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(z / KINGDOM_SECTOR_SIZE);
    let bestTier: 'royal' | 'country' | null = null;
    let bestDist = Infinity;
    let bestCx = x;
    let bestCz = z;
    let bestHalfW = COUNTRY_ROAD_HALF_WIDTH;
    let bestRoad: CachedRoad | null = null;
    let bestArcDist = 0;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        const roads = plan.roads;
        for (let i = 0; i < roads.length; i++) {
          const r = roads[i];
          if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
          const halfW = r.tier === 'royal' ? ROYAL_ROAD_HALF_WIDTH : COUNTRY_ROAD_HALF_WIDTH;
          const hit = closestPointOnRoad(x, z, r, halfW);
          if (hit.dist < halfW) {
            const isUpgrade =
              bestTier === null ||
              (r.tier === 'royal' && bestTier !== 'royal') ||
              (r.tier === bestTier && hit.dist < bestDist);
            if (isUpgrade) {
              bestTier = r.tier;
              bestDist = hit.dist;
              bestCx = hit.cx;
              bestCz = hit.cz;
              bestHalfW = halfW;
              bestRoad = r;
              bestArcDist = hit.arcDist;
            }
          }
        }
      }
    }
    if (bestTier !== null && bestRoad !== null) {
      const bSample = sampleBridgeDeckAtDist(bestRoad, bestArcDist);
      return {
        onRoad: true,
        tier: bestTier,
        centerX: bestCx,
        centerZ: bestCz,
        dist: bestDist,
        halfWidth: bestHalfW,
        bridgeY: bSample ? bSample.deckY : null,
        bridgeLocalDist: bSample ? bSample.localDist : 0,
        bridgeSpanLen: bSample ? bSample.spanLen : 0,
      };
    }
    return {
      onRoad: false,
      tier: null,
      centerX: x,
      centerZ: z,
      dist: Infinity,
      halfWidth: 0,
      bridgeY: null,
      bridgeLocalDist: 0,
      bridgeSpanLen: 0,
    };
  }

  private readonly ringRoadCache = new Map<string, CachedRingRoadProfile>();

  private getOrBuildRingProfile(lm: LandmarkDescriptor, spec: SettlementRingRoadSpec): CachedRingRoadProfile {
    const cached = this.ringRoadCache.get(lm.id);
    if (cached) return cached;

    const N = RING_ROAD_SAMPLES;
    const heights = new Float32Array(N);
    const flags = new Uint8Array(N); // 0 = dry land, 1 = river bridge, 2 = open sea / harbor pier
    const dryWeights = new Float32Array(N);
    const bridgeLocalDist = new Float32Array(N);
    const bridgeSpanLen = new Float32Array(N);
    const arcStep = (Math.PI * 2 * spec.ringRadius) / N;

    for (let i = 0; i < N; i++) {
      const ang = (i / N) * Math.PI * 2;
      const rx = lm.centerX + Math.sin(ang) * spec.ringRadius;
      const rz = lm.centerZ + Math.cos(ang) * spec.ringRadius;
      const raw = this.queryRawTerrain(rx, rz);

      let hitsPier = false;
      if (lm.piers && lm.piers.length > 0) {
        for (let pi = 0; pi < lm.piers.length; pi++) {
          const pier = lm.piers[pi];
          const px1 = pier.startX + pier.dirX * pier.length;
          const pz1 = pier.startZ + pier.dirZ * pier.length;
          if (pointToSegmentDist2D(rx, rz, pier.startX, pier.startZ, px1, pz1) < 6.5) {
            hitsPier = true;
            break;
          }
        }
      }

      const isSubmerged = raw.rawHeight <= SEA_LEVEL + 0.5;
      const isSea =
        hitsPier ||
        (isSubmerged &&
          (raw.seaFactor >= 0.42 ||
            (raw.rawHeight <= SEA_LEVEL - 1.2 && raw.riverFactor < 0.22)));
      const isRiver = !isSea && isSubmerged;

      if (isSea) {
        flags[i] = 2;
        heights[i] = raw.rawHeight;
      } else if (isRiver) {
        flags[i] = 1;
        heights[i] = Math.max(SEA_LEVEL + 2.5, lm.baseY);
      } else {
        flags[i] = 0;
        const blended = lm.baseY * 0.52 + raw.rawHeight * 0.48;
        heights[i] = Math.max(
          SEA_LEVEL + 2.0,
          Math.max(lm.baseY - 8.0, Math.min(lm.baseY + 8.0, blended))
        );
      }
    }

    // Resolve river crossings along the ring into clean bank-to-bank bridge spans (max 50m; wider -> coastal bay)
    const visited = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (flags[i] !== 1 || visited[i]) continue;
      // Walk backward to start of contiguous river run
      let start = i;
      for (let step = 0; step < N; step++) {
        const prev = (start - 1 + N) % N;
        if (flags[prev] === 1) start = prev;
        else break;
      }
      const run: number[] = [];
      let cur = start;
      while (run.length < N && flags[cur] === 1) {
        visited[cur] = 1;
        run.push(cur);
        cur = (cur + 1) % N;
      }
      const leftIdx = (start - 1 + N) % N;
      const rightIdx = cur;
      const spanLen = (run.length + 1) * arcStep;

      if (flags[leftIdx] !== 0 || flags[rightIdx] !== 0 || spanLen > 52) {
        // Borders open sea or exceeds max 50m bridge span -> leave as natural coast/bay
        for (let k = 0; k < run.length; k++) {
          flags[run[k]] = 2;
        }
      } else {
        const hL = heights[leftIdx];
        const hR = heights[rightIdx];
        const archRise = Math.min(2.0, spanLen * 0.06);
        for (let k = 0; k < run.length; k++) {
          const u = (k + 1) / (run.length + 1);
          const idx = run[k];
          heights[idx] = Math.max(
            SEA_LEVEL + 2.5,
            hL + (hR - hL) * u + Math.sin(u * Math.PI) * archRise
          );
          bridgeLocalDist[idx] = (k + 1) * arcStep;
          bridgeSpanLen[idx] = spanLen;
        }
      }
    }

    // 6 passes of circular low-pass smoothing + gentle carriage grade clamp on dry segments
    const tmp = new Float32Array(N);
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < N; i++) {
        if (flags[i] !== 0) {
          tmp[i] = heights[i];
          continue;
        }
        const prev = (i - 1 + N) % N;
        const next = (i + 1) % N;
        let sum = heights[i] * 2;
        let w = 2;
        if (flags[prev] !== 2) {
          sum += heights[prev];
          w += 1;
        }
        if (flags[next] !== 2) {
          sum += heights[next];
          w += 1;
        }
        tmp[i] = Math.max(SEA_LEVEL + 2.0, sum / w);
      }
      heights.set(tmp);
    }

    // Re-anchor river bridge endpoints after smoothing so abutments meet banks seamlessly
    for (let i = 0; i < N; i++) {
      if (flags[i] !== 1) continue;
      if (bridgeSpanLen[i] <= 0) continue;
      const u = Math.max(0, Math.min(1, bridgeLocalDist[i] / bridgeSpanLen[i]));
      const spanSteps = Math.max(1, Math.round(bridgeSpanLen[i] / arcStep) - 1);
      const stepOffset = Math.max(1, Math.round(bridgeLocalDist[i] / arcStep));
      const leftIdx = (i - stepOffset + N * 4) % N;
      const rightIdx = (leftIdx + spanSteps + 1) % N;
      const hL = heights[leftIdx];
      const hR = heights[rightIdx];
      const archRise = Math.min(2.0, bridgeSpanLen[i] * 0.06);
      heights[i] = Math.max(
        SEA_LEVEL + 2.5,
        hL + (hR - hL) * u + Math.sin(u * Math.PI) * archRise
      );
    }

    // Smooth coastal fade weights so ring roads terminate naturally at beaches instead of sharp sea cliffs
    for (let i = 0; i < N; i++) {
      if (flags[i] === 2) {
        dryWeights[i] = 0;
      } else {
        const prevSea = flags[(i - 1 + N) % N] === 2;
        const nextSea = flags[(i + 1) % N] === 2;
        dryWeights[i] = prevSea && nextSea ? 0 : prevSea || nextSea ? 0.45 : 1.0;
      }
    }

    const profile: CachedRingRoadProfile = {
      spec,
      heights,
      flags,
      dryWeights,
      bridgeLocalDist,
      bridgeSpanLen,
    };
    this.ringRoadCache.set(lm.id, profile);
    return profile;
  }

  private evaluateRingRoadOnList(
    x: number,
    z: number,
    landmarks: readonly LandmarkDescriptor[]
  ): RingRoadSample {
    let bestOnRoad = false;
    let bestTier: 'royal' | 'country' | null = null;
    let bestGradeBlend = 0;
    let bestTargetY = 0;
    let bestDist = Infinity;
    let bestHalfWidth = 0;
    let bestBridgeY: number | null = null;
    let bestBridgeLocalDist = 0;
    let bestBridgeSpanLen = 0;

    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const spec = getSettlementRingRoadSpec(lm);
      if (!spec) continue;

      const maxR = spec.ringRadius + spec.gradeOuterMargin;
      const dx = x - lm.centerX;
      const dz = z - lm.centerZ;
      if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue;

      const d = Math.hypot(dx, dz);
      const ringDist = Math.abs(d - spec.ringRadius);
      if (ringDist >= spec.gradeOuterMargin) continue;

      const profile = this.getOrBuildRingProfile(lm, spec);
      const N = RING_ROAD_SAMPLES;
      let ang = Math.atan2(dx, dz);
      if (ang < 0) ang += Math.PI * 2;
      const fIdx = (ang / (Math.PI * 2)) * N;
      const i0 = Math.floor(fIdx) % N;
      const i1 = (i0 + 1) % N;
      const frac = fIdx - Math.floor(fIdx);

      const dryW = profile.dryWeights[i0] * (1 - frac) + profile.dryWeights[i1] * frac;
      if (dryW <= 0.02) continue;

      const targetY = profile.heights[i0] * (1 - frac) + profile.heights[i1] * frac;
      const rawGrade =
        ringDist <= spec.gradeFlatMargin
          ? 1.0
          : 1.0 - smoothstep(spec.gradeFlatMargin, spec.gradeOuterMargin, ringDist);
      const gradeBlend = rawGrade * dryW;

      const nearIdx = frac < 0.5 ? i0 : i1;
      const isBridgeSample = profile.flags[nearIdx] === 1 && profile.bridgeSpanLen[nearIdx] > 0;
      const onThisRoad = ringDist < spec.halfWidth && dryW >= 0.72;

      if (gradeBlend > bestGradeBlend || (onThisRoad && !bestOnRoad)) {
        if (gradeBlend > bestGradeBlend) {
          bestGradeBlend = gradeBlend;
          bestTargetY = targetY;
        }
        if (onThisRoad) {
          bestOnRoad = true;
          bestTier = spec.tier;
          bestDist = ringDist;
          bestHalfWidth = spec.halfWidth;
          if (isBridgeSample) {
            bestBridgeY = Math.max(SEA_LEVEL + 2, Math.round(targetY));
            bestBridgeLocalDist = profile.bridgeLocalDist[nearIdx];
            bestBridgeSpanLen = profile.bridgeSpanLen[nearIdx];
          } else {
            bestBridgeY = null;
            bestBridgeLocalDist = 0;
            bestBridgeSpanLen = 0;
          }
        }
      }
    }

    return {
      onRingRoad: bestOnRoad,
      tier: bestTier,
      gradeBlend: bestGradeBlend,
      targetY: bestTargetY,
      dist: bestDist,
      halfWidth: bestHalfWidth,
      bridgeY: bestBridgeY,
      bridgeLocalDist: bestBridgeLocalDist,
      bridgeSpanLen: bestBridgeSpanLen,
    };
  }

  public sampleRingRoadForLandmarks(
    x: number,
    z: number,
    landmarks: readonly LandmarkDescriptor[]
  ): RingRoadSample {
    if (landmarks.length === 0) return EMPTY_RING_ROAD_SAMPLE;
    return this.evaluateRingRoadOnList(x, z, landmarks);
  }

  public sampleRingRoadAt(x: number, z: number): RingRoadSample {
    const sx = Math.floor(x / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(z / KINGDOM_SECTOR_SIZE);
    let best: RingRoadSample = EMPTY_RING_ROAD_SAMPLE;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        if (plan.landmarks.length === 0) continue;
        const cand = this.evaluateRingRoadOnList(x, z, plan.landmarks);
        if (
          cand.gradeBlend > best.gradeBlend ||
          (cand.onRingRoad && !best.onRingRoad)
        ) {
          best = cand;
        }
      }
    }
    return best;
  }

  public isPointOnRoad(x: number, z: number): boolean {
    return this.sampleRoadAt(x, z).onRoad || this.sampleRingRoadAt(x, z).onRingRoad;
  }

  /**
   * Returns true if (x, z) lies on a road (inter-town highway or settlement ring road)
   * or within `extraMargin` meters of a road edge.
   * Used by world generation to keep tree trunks, canopies, fallen logs, and roadside flora
   * completely clear of carriage highways, town beltways, and river bridges!
   */
  public isNearRoad(x: number, z: number, extraMargin: number): boolean {
    const sx = Math.floor(x / KINGDOM_SECTOR_SIZE);
    const sz = Math.floor(z / KINGDOM_SECTOR_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const plan = this.getSectorPlan(sx + dx, sz + dz);
        const roads = plan.roads;
        for (let i = 0; i < roads.length; i++) {
          const r = roads[i];
          if (
            x < r.minX - extraMargin ||
            x > r.maxX + extraMargin ||
            z < r.minZ - extraMargin ||
            z > r.maxZ + extraMargin
          ) {
            continue;
          }
          const halfW =
            (r.tier === 'royal' ? ROYAL_ROAD_HALF_WIDTH : COUNTRY_ROAD_HALF_WIDTH) + extraMargin;
          if (distanceToMeanderingRoad(x, z, r) < halfW) {
            return true;
          }
        }

        // Also keep trees & flora clear of every paved Settlement Ring Road!
        const lms = plan.landmarks;
        for (let i = 0; i < lms.length; i++) {
          const lm = lms[i];
          const spec = getSettlementRingRoadSpec(lm);
          if (!spec) continue;
          const clearance = spec.halfWidth + extraMargin;
          const maxR = spec.ringRadius + clearance;
          const ldx = x - lm.centerX;
          const ldz = z - lm.centerZ;
          if (Math.abs(ldx) > maxR || Math.abs(ldz) > maxR) continue;
          const d = Math.hypot(ldx, ldz);
          if (Math.abs(d - spec.ringRadius) < clearance) {
            const profile = this.getOrBuildRingProfile(lm, spec);
            let ang = Math.atan2(ldx, ldz);
            if (ang < 0) ang += Math.PI * 2;
            const idx = Math.floor((ang / (Math.PI * 2)) * RING_ROAD_SAMPLES) % RING_ROAD_SAMPLES;
            if (profile.dryWeights[idx] > 0.3) {
              return true;
            }
          }
        }
      }
    }
    return false;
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
          if (l.mineLayout) {
            // Directional forecourt-only flattening so the real mountain cliff rises untouched behind the portal!
            const b = sampleMineForecourtBlend(x, z, l);
            if (b > bestBlend) {
              bestBlend = b;
              bestLandmark = l;
            }
            continue;
          }
          const wallHalf = l.cityWallHalf ?? 38;
          const outerR = l.kind === 'city' ? wallHalf + 22 : l.radius + 18;
          const adx = Math.abs(x - l.centerX);
          const adz = Math.abs(z - l.centerZ);
          if (adx > outerR || adz > outerR) continue;
          const dist =
            l.kind === 'city'
              ? Math.max(adx, adz)
              : Math.hypot(adx, adz);
          if (dist < outerR) {
            const innerFlat = l.kind === 'city' ? wallHalf + 4 : l.radius * 0.82;
            const b = 1 - smoothstep(innerFlat, outerR, dist);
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
   * over shallow sea/bay waters — and expands major port cities & harbor towns with a wide
   * Grand Ship Quay reaching deep navigable sea plus flanking piers!
   */
  private buildHarborPiers(
    site: CandidateSite,
    radius: number,
    count: number,
    isMajorPort = false
  ): HarborPierBlueprint[] {
    if (site.seaScore < 0.32) return [];

    // Find cardinal direction with deepest nearby sea water
    const dirs: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let bestDir: [number, number] = [1, 0];
    let bestWaterScore = -Infinity;
    let bestWaterHits = 0;

    for (const [dx, dz] of dirs) {
      let waterHits = 0;
      for (let step = radius - 4; step <= radius + 48; step += 6) {
        const q = this.queryRawTerrain(site.x + dx * step, site.z + dz * step);
        if (q.rawHeight <= SEA_LEVEL) {
          waterHits += 1 + q.seaFactor + (q.rawHeight <= SEA_LEVEL - 2 ? 0.5 : 0);
        }
      }
      const align = dx * site.seaDirX + dz * site.seaDirZ;
      const score = waterHits + align * 2.5;
      if (score > bestWaterScore) {
        bestWaterScore = score;
        bestWaterHits = waterHits;
        bestDir = [dx, dz];
      }
    }

    // Require genuine sea water along bestDir (never allow alignment bonus alone to build piers on dry hills)
    if (bestWaterHits < 1.5 || bestWaterScore < 1.8) return [];

    const piers: HarborPierBlueprint[] = [];
    const perpX = -bestDir[1];
    const perpZ = bestDir[0];

    if (isMajorPort) {
      // Measure shoreline distance along bestDir so the Grand Ship Quay always reaches deep water
      const startDist = radius - 6;
      const baseStartX = site.x + bestDir[0] * startDist;
      const baseStartZ = site.z + bestDir[1] * startDist;

      let shoreEndStep = 6;
      for (let s = 4; s <= 28; s += 2) {
        const q = this.queryRawTerrain(baseStartX + bestDir[0] * s, baseStartZ + bestDir[1] * s);
        if (q.rawHeight > SEA_LEVEL - 1) {
          shoreEndStep = s;
        }
      }
      const isCityPort = count >= 3;
      const grandLen = Math.min(48, Math.max(isCityPort ? 36 : 30, shoreEndStep + (isCityPort ? 22 : 18)));
      const grandWidth = isCityPort ? 9 : 7;

      // Verify the Grand Quay actually reaches open water at its berth & seaward tip
      const grandTipQ = this.queryRawTerrain(
        baseStartX + bestDir[0] * grandLen,
        baseStartZ + bestDir[1] * grandLen
      );
      if (grandTipQ.rawHeight > SEA_LEVEL - 0.3) return [];

      // 1. Central Grand Ship Quay (deep-water packet ship berth)
      piers.push({
        startX: baseStartX,
        startZ: baseStartZ,
        dirX: bestDir[0],
        dirZ: bestDir[1],
        length: grandLen,
        width: grandWidth,
        baseY: SEA_LEVEL + 1,
        isGrandQuay: true,
      });

      // 2. Flanking Secondary Timber Piers for skiffs, fishing craft, and cargo unloading
      const flankOffset = isCityPort ? 17 : 14;
      const flankLen = Math.max(24, grandLen - 10);
      for (const side of [-1, 1]) {
        const fx = baseStartX + perpX * flankOffset * side;
        const fz = baseStartZ + perpZ * flankOffset * side;
        // Verify flanking pier reaches water too
        const tipQ = this.queryRawTerrain(fx + bestDir[0] * flankLen, fz + bestDir[1] * flankLen);
        if (tipQ.rawHeight <= SEA_LEVEL) {
          piers.push({
            startX: fx,
            startZ: fz,
            dirX: bestDir[0],
            dirZ: bestDir[1],
            length: flankLen,
            width: isCityPort ? 5 : 4,
            baseY: SEA_LEVEL + 1,
            isGrandQuay: false,
          });
        }
      }

      return piers;
    }

    for (let i = 0; i < count; i++) {
      const lateral = count === 1 ? 0 : i === 0 ? -7 : 7;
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
        isGrandQuay: false,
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

    let name: string;
    if (site.archStyle === 'arabic') {
      const idxN = Math.floor(hash2D(site.x + 91, site.z + 17, this.seed) * DESERT_VILLAGE_NAMES.length);
      name = DESERT_VILLAGE_NAMES[idxN];
    } else if (site.archStyle === 'asian_hindu') {
      const idxN = Math.floor(hash2D(site.x + 91, site.z + 17, this.seed) * JUNGLE_VILLAGE_NAMES.length);
      name = JUNGLE_VILLAGE_NAMES[idxN];
    } else if (site.archStyle === 'sami') {
      const idxN = Math.floor(hash2D(site.x + 91, site.z + 17, this.seed) * TUNDRA_VILLAGE_NAMES.length);
      name = TUNDRA_VILLAGE_NAMES[idxN];
    } else {
      const preList = isCoastal ? COASTAL_PRE : VILLAGE_PRE;
      const sufList = isCoastal ? COASTAL_SUF : VILLAGE_SUF;
      const pIdx = Math.floor(hash2D(site.x + 91, site.z + 17, this.seed) * preList.length);
      const sIdx = Math.floor(hash2D(site.x + 37, site.z + 53, this.seed) * sufList.length);
      name = `${preList[pIdx]}${sufList[sIdx]}`;
    }

    const radius = tier === 'hamlet' ? 35 : tier === 'village' ? 45 : 56;
    const plazaRadius = tier === 'hamlet' ? 9.5 : 10.8;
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
    const flagPoles: FlagPoleBlueprint[] = [];
    const waypoints: Array<[number, number]> = [
      [site.x + 6, site.z],
      [site.x - 6, site.z],
      [site.x, site.z + 6],
      [site.x, site.z - 6],
    ];

    const angleOffset = hash2D(site.x * 0.05, site.z * 0.09, this.seed + 202) * Math.PI * 2;
    const kingdom = site.kingdom;

    // 4 clean radial village lanes radiating from the central square so cottages & shops face logical roads
    const streets: SettlementStreetSegment[] = [];
    const laneCount = tier === 'hamlet' ? 3 : 4;
    for (let k = 0; k < laneCount; k++) {
      const laneAng = angleOffset + 0.42 + (k * Math.PI * 2) / laneCount;
      const laneLen = radius - 5;
      streets.push({
        ax: site.x,
        az: site.z,
        bx: Math.round(site.x + Math.cos(laneAng) * laneLen),
        bz: Math.round(site.z + Math.sin(laneAng) * laneLen),
        halfWidth: 2.0,
        tier: 'main',
      });
    }

    const wellBox: AxisBox2D = {
      minX: site.x - 2.2,
      maxX: site.x + 3.2,
      minZ: site.z - 2.2,
      maxZ: site.z + 3.2,
    };

    const nearestStreetTarget = (bx: number, bz: number): [number, number] => {
      let bestX = site.x;
      let bestZ = site.z;
      let bestDist = Math.hypot(bx - site.x, bz - site.z);
      for (const st of streets) {
        const vx = st.bx - st.ax;
        const vz = st.bz - st.az;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1) continue;
        const t = Math.max(0, Math.min(1, ((bx - st.ax) * vx + (bz - st.az) * vz) / lenSq));
        const px = st.ax + vx * t;
        const pz = st.az + vz * t;
        const d = Math.hypot(bx - px, bz - pz);
        if (d < bestDist) {
          bestDist = d;
          bestX = px;
          bestZ = pz;
        }
      }
      return [bestX, bestZ];
    };

    const canPlaceBuilding = (b: BuildingBlueprint, minGap = 4.5, allowCloseToPlaza = false): boolean => {
      // Do not stamp buildings into deep sea water on coastal sites
      if (this.queryRawTerrain(b.x, b.z).rawHeight <= SEA_LEVEL - 1) return false;
      const hw = Math.floor(b.width / 2);
      const hd = Math.floor(b.depth / 2);
      const distCenter = Math.hypot(b.x - site.x, b.z - site.z);
      if (!allowCloseToPlaza && distCenter < plazaRadius + Math.max(hw, hd) + 1.2) return false;

      const newFoot = getBuildingFootprintBox(b, 0.5);
      const newDoor = getBuildingDoorwayBox(b, 4.6, 0.75);

      // Keep the central plaza well and its benches completely unobstructed
      if (boxesOverlap2D(newFoot, wellBox) || boxesOverlap2D(newDoor, wellBox)) return false;

      // Do not place regular buildings directly straddling a radial village lane centerline
      if (!allowCloseToPlaza) {
        for (const st of streets) {
          if (st.tier !== 'main') continue;
          const dLane = pointToSegmentDist2D(b.x + 0.5, b.z + 0.5, st.ax, st.az, st.bx, st.bz);
          if (dLane < Math.max(hw, hd) + 1.35) return false;
        }
      }

      for (const other of buildings) {
        const ohw = Math.floor(other.width / 2);
        const ohd = Math.floor(other.depth / 2);
        if (
          Math.abs(b.x - other.x) < hw + ohw + minGap &&
          Math.abs(b.z - other.z) < hd + ohd + minGap
        ) {
          return false;
        }
        const otherFoot = getBuildingFootprintBox(other, 0.6);
        const otherDoor = getBuildingDoorwayBox(other, 4.6, 0.75);
        // Guarantee neither building blocks the other's entrance corridor!
        if (boxesOverlap2D(newDoor, otherFoot)) return false;
        if (boxesOverlap2D(otherDoor, newFoot)) return false;
        if (boxesOverlap2D(newDoor, otherDoor)) return false;
      }
      return true;
    };

    const canPlacePlot = (px: number, pz: number, w: number, d: number, minGap = 3): boolean => {
      if (this.queryRawTerrain(px, pz).rawHeight <= SEA_LEVEL - 1) return false;
      const hw = Math.floor(w / 2);
      const hd = Math.floor(d / 2);
      const plotBox: AxisBox2D = {
        minX: px - hw - 1,
        maxX: px + hw + 2,
        minZ: pz - hd - 1,
        maxZ: pz + hd + 2,
      };
      for (const other of buildings) {
        const ohw = Math.floor(other.width / 2);
        const ohd = Math.floor(other.depth / 2);
        if (
          Math.abs(px - other.x) < hw + ohw + minGap &&
          Math.abs(pz - other.z) < hd + ohd + minGap
        ) {
          return false;
        }
        if (boxesOverlap2D(plotBox, getBuildingDoorwayBox(other, 4.6, 0.75))) return false;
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

      // Connect each building's doorway smoothly to the nearest street or plaza center
      if (b.role !== 'market_stall' && b.role !== 'fish_stall') {
        const [tx, tz] = nearestStreetTarget(frontX, frontZ);
        if (Math.hypot(frontX - tx, frontZ - tz) > 2.0) {
          streets.push({
            ax: frontX,
            az: frontZ,
            bx: Math.round(tx),
            bz: Math.round(tz),
            halfWidth: 1.35,
            tier: 'secondary',
          });
        }
      }

      if (b.role === 'church') {
        npcs.push({
          role: 'priest',
          x: frontX,
          z: frontZ,
          baseY: site.baseY,
          homeWaypoints: [
            [frontX, frontZ],
            [site.x, site.z + 5],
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
            [site.x, site.z - 5],
            [site.x + 5, site.z],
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
            [site.x + 3, site.z + 3],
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
            [site.x - 4, site.z + 4],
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
            [site.x - 3, site.z + 3],
          ],
        });
      }
    };

    const villageScaleTier: BuildingScaleTier = tier === 'town' ? 'town' : 'village';

    // 1. Village Church (ÉGLISE) — Undisputed tallest skyline silhouette framing the square!
    let spirePos: [number, number, number] | null = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const churchAngle = angleOffset + attempt * 0.35;
      const churchDist = 23 + (attempt % 2) * 3;
      const churchX = Math.round(site.x + Math.cos(churchAngle) * churchDist);
      const churchZ = Math.round(site.z + Math.sin(churchAngle) * churchDist);
      const church = createBuildingBlueprint(
        'church',
        churchX,
        churchZ,
        site.baseY,
        facingToward(churchX, churchZ, site.x, site.z),
        kingdom,
        this.seed + 101,
        villageScaleTier,
        site.archStyle
      );
      if (canPlaceBuilding(church, 5, false) || attempt === 7) {
        registerBuilding(church);
        spirePos = [church.x, site.baseY, church.z];
        break;
      }
    }

    // 2. Village / Town Hall across the square from the Church!
    for (let attempt = 0; attempt < 8; attempt++) {
      const hallAngle = angleOffset + Math.PI + attempt * 0.32;
      const hallDist = 23 + (attempt % 2) * 3;
      const hallX = Math.round(site.x + Math.cos(hallAngle) * hallDist);
      const hallZ = Math.round(site.z + Math.sin(hallAngle) * hallDist);
      const hall = createBuildingBlueprint(
        'village_hall',
        hallX,
        hallZ,
        site.baseY,
        facingToward(hallX, hallZ, site.x, site.z),
        kingdom,
        this.seed + 202,
        villageScaleTier,
        site.archStyle
      );
      if (canPlaceBuilding(hall, 5, false)) {
        registerBuilding(hall);
        break;
      }
    }

    // 3. Central Market Square Stalls — roomy arc around the plaza facing inward toward the well
    const stallCount = tier === 'hamlet' ? 2 : tier === 'village' ? 3 : 4;
    for (let i = 0; i < stallCount; i++) {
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
      for (let attempt = 0; attempt < 6; attempt++) {
        const ang = angleOffset + 0.85 + (i * Math.PI * 2) / stallCount + attempt * 0.28;
        const sx0 = Math.round(site.x + Math.cos(ang) * (plazaRadius + 0.4));
        const sz0 = Math.round(site.z + Math.sin(ang) * (plazaRadius + 0.4));
        const facing = facingToward(sx0, sz0, site.x, site.z);
        const b = createBuildingBlueprint(
          stallRole,
          sx0,
          sz0,
          site.baseY,
          facing,
          kingdom,
          this.seed + i * 37 + attempt,
          villageScaleTier,
          site.archStyle
        );
        if (canPlaceBuilding(b, 3.2, true)) {
          registerBuilding(b);
          break;
        }
      }
    }

    // 4. Economy-Driven Specialty Shops + Welcoming Travelers' Inn with generous breathing room!
    const shopQueue: BuildingRole[] = ['inn'];
    if (economy === 'maritime_fishing' || economy === 'maritime_trade') {
      shopQueue.push('fish_stall', 'carpenter');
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
      for (let attempt = 0; attempt < 24; attempt++) {
        const ang = angleOffset + Math.PI * 0.42 + sIdx2 * 1.18 + attempt * 0.36;
        const dist = 22 + (attempt % 4) * 3.2;
        const bx = Math.round(site.x + Math.cos(ang) * dist);
        const bz = Math.round(site.z + Math.sin(ang) * dist);
        const [tx, tz] = nearestStreetTarget(bx, bz);
        const b = createBuildingBlueprint(
          role,
          bx,
          bz,
          site.baseY,
          facingToward(bx, bz, tx, tz),
          kingdom,
          this.seed + sIdx2 * 71 + attempt,
          villageScaleTier,
          site.archStyle
        );
        if (canPlaceBuilding(b, 4.5, false)) {
          registerBuilding(b);
          break;
        }
      }
    });

    // 5. Residential Cottages & Townhouses spaced comfortably along outer lanes & gardens
    const houseTarget = tier === 'hamlet' ? 3 : tier === 'village' ? 6 : 10;
    let housesPlaced = 0;
    for (let i = 0; i < houseTarget * 6 && housesPlaced < houseTarget; i++) {
      const ring = housesPlaced < 4 ? 0 : 1;
      const ang = angleOffset + 0.25 + i * 0.68 + hash2D(site.x + i, site.z - i, this.seed + 555) * 0.24;
      const dist =
        ring === 0
          ? 24 + hash2D(i * 3, site.x, this.seed) * 7
          : 33 + hash2D(i * 5, site.z, this.seed + 19) * Math.max(4, radius - 39);
      const bx = Math.round(site.x + Math.cos(ang) * dist);
      const bz = Math.round(site.z + Math.sin(ang) * dist);
      const [tx, tz] = nearestStreetTarget(bx, bz);
      const role: BuildingRole = tier === 'town' && housesPlaced % 3 === 0 ? 'townhouse' : 'cottage';
      const b = createBuildingBlueprint(
        role,
        bx,
        bz,
        site.baseY,
        facingToward(bx, bz, tx, tz),
        kingdom,
        this.seed + 400 + i * 31,
        villageScaleTier,
        site.archStyle
      );
      if (canPlaceBuilding(b, 4.5, false)) {
        registerBuilding(b);
        housesPlaced++;
      }
    }

    // Verified unobstructed plaza flagpole & campfire positions!
    const isPlazaSpotFree = (px: number, pz: number, clearR: number): boolean => {
      if (Math.hypot(px - site.x, pz - site.z) < 4.2) return false;
      if (isPointInAnyDoorway(px + 0.5, pz + 0.5, buildings, clearR, 4.6)) return false;
      for (const b of buildings) {
        const foot = getBuildingFootprintBox(b, clearR);
        if (px + 0.5 >= foot.minX && px + 0.5 <= foot.maxX && pz + 0.5 >= foot.minZ && pz + 0.5 <= foot.maxZ) {
          return false;
        }
      }
      return true;
    };

    const flagCandidates: Array<[number, number]> = [
      [-6, -6], [6, -6], [-6, 6], [6, 6], [0, -7], [0, 7], [-7, 0], [7, 0],
    ];
    for (const [fx, fz] of flagCandidates) {
      if (isPlazaSpotFree(site.x + fx, site.z + fz, 1.5)) {
        flagPoles.push({
          x: site.x + fx,
          z: site.z + fz,
          baseY: site.baseY,
          height: 9,
          dirX: 1,
          dirZ: 0,
        });
        break;
      }
    }

    let campfirePos: [number, number] | null = null;
    const fireCandidates: Array<[number, number]> = [
      [5, -4], [-5, 4], [5, 4], [-5, -4], [6, 0], [-6, 0], [0, 6], [0, -6],
    ];
    for (const [cx0, cz0] of fireCandidates) {
      const fx = site.x + cx0;
      const fz = site.z + cz0;
      const hitsFlag = flagPoles.some((fp) => Math.hypot(fp.x - fx, fp.z - fz) < 3.5);
      if (!hitsFlag && isPlazaSpotFree(fx, fz, 2.0)) {
        campfirePos = [fx, fz];
        break;
      }
    }

    // 6. Coastal Harbor Piers (Major Harbor Towns receive a Grand Ship Quay + flanking piers!)
    const piers = isCoastal
      ? this.buildHarborPiers(site, radius, tier === 'town' ? 2 : 1, tier === 'town')
      : [];
    for (const pier of piers) {
      flagPoles.push({
        x: pier.startX + pier.dirX * (pier.length - 1),
        z: pier.startZ + pier.dirZ * (pier.length - 1),
        baseY: pier.baseY,
        height: pier.isGrandQuay ? 10 : 8,
        dirX: -pier.dirZ,
        dirZ: pier.dirX,
      });
      if (pier.isGrandQuay) {
        const perpX = -pier.dirZ;
        const perpZ = pier.dirX;
        const edgeOff = Math.floor(pier.width / 2) - 1;
        lanterns.push(
          {
            x: pier.startX + pier.dirX * Math.floor(pier.length * 0.35) - perpX * edgeOff,
            y: pier.baseY + 4,
            z: pier.startZ + pier.dirZ * Math.floor(pier.length * 0.35) - perpZ * edgeOff,
          },
          {
            x: pier.startX + pier.dirX * (pier.length - 2) - perpX * edgeOff,
            y: pier.baseY + 5,
            z: pier.startZ + pier.dirZ * (pier.length - 2) - perpZ * edgeOff,
          }
        );
      }
      waypoints.push([
        pier.startX + pier.dirX * Math.floor(pier.length * 0.5),
        pier.startZ + pier.dirZ * Math.floor(pier.length * 0.5),
      ]);
    }

    // 7. Wheat Crop Fields for agricultural & pastoral villages
    const fieldCount = economy === 'breadbasket_grain' ? 2 : isCoastal ? 0 : 1;
    for (let f = 0; f < fieldCount; f++) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const fieldAng = angleOffset + 2.3 + f * 1.45 + attempt * 0.35;
        const fx = site.x + Math.round(Math.cos(fieldAng) * (radius - 7));
        const fz = site.z + Math.round(Math.sin(fieldAng) * (radius - 7));
        if (canPlacePlot(fx, fz, 9, 9, 3)) {
          cropFields.push({ x: fx, z: fz, width: 7, depth: 7, baseY: site.baseY });
          break;
        }
      }
    }

    // 8. Kingdom-garbed Villagers, Guards & Economy Workers
    const villagerCount = tier === 'hamlet' ? 2 : tier === 'village' ? 3 : 5;
    for (let i = 0; i < villagerCount; i++) {
      const ang = (i / villagerCount) * Math.PI * 2;
      npcs.push({
        role:
          economy === 'breadbasket_grain' && i < Math.min(2, villagerCount)
            ? 'farmer'
            : (economy === 'maritime_fishing' || economy === 'maritime_trade') && i === 0
              ? 'fishmonger'
              : 'villager',
        x: Math.round(site.x + Math.cos(ang) * 5.0),
        z: Math.round(site.z + Math.sin(ang) * 5.0),
        baseY: site.baseY,
        homeWaypoints: waypoints,
      });
    }

    // Ensure every maritime/fishing settlement has active boat & pier fishermen!
    if (economy === 'maritime_fishing' || economy === 'maritime_trade' || piers.length > 0) {
      const existingFishers = npcs.filter((n) => n.role === 'fishmonger').length;
      const desiredFishers =
        economy === 'maritime_fishing' ? 2 : piers.length >= 2 ? 2 : 1;
      for (let f = existingFishers; f < desiredFishers; f++) {
        const pier = piers[f % Math.max(1, piers.length)];
        const fx = pier
          ? Math.round(pier.startX + pier.dirX * Math.min(2, pier.length * 0.35))
          : site.x + 6 + f * 2;
        const fz = pier
          ? Math.round(pier.startZ + pier.dirZ * Math.min(2, pier.length * 0.35))
          : site.z - 5;
        npcs.push({
          role: 'fishmonger',
          x: fx,
          z: fz,
          baseY: pier ? pier.baseY : site.baseY,
          homeWaypoints: waypoints,
        });
      }
    }

    // Ensure settlements with wheat fields have dedicated farmers harvesting rows!
    if (cropFields.length > 0) {
      const existingFarmers = npcs.filter((n) => n.role === 'farmer').length;
      const desiredFarmers = economy === 'breadbasket_grain' ? Math.max(2, cropFields.length) : 1;
      for (let f = existingFarmers; f < desiredFarmers; f++) {
        const field = cropFields[f % cropFields.length];
        npcs.push({
          role: 'farmer',
          x: Math.round(field.x),
          z: Math.round(field.z),
          baseY: field.baseY,
          homeWaypoints: waypoints,
        });
      }
    }

    // Ensure timber & forge hamlets always have their craftsperson working!
    if (economy === 'timber_craft' && !npcs.some((n) => n.role === 'carpenter')) {
      npcs.push({
        role: 'carpenter',
        x: site.x - 6,
        z: site.z + 5,
        baseY: site.baseY,
        homeWaypoints: waypoints,
      });
    }
    if (economy === 'highland_forge' && !npcs.some((n) => n.role === 'blacksmith')) {
      npcs.push({
        role: 'blacksmith',
        x: site.x + 6,
        z: site.z - 5,
        baseY: site.baseY,
        homeWaypoints: waypoints,
      });
    }

    if (tier === 'town') {
      npcs.push({
        role: 'guard',
        x: site.x + 7,
        z: site.z - 7,
        baseY: site.baseY,
        homeWaypoints: [
          [site.x + 7, site.z - 7],
          [site.x - 7, site.z - 7],
          [site.x - 7, site.z + 7],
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
      plazaRadius,
      streets,
      campfirePos,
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
      archStyle: site.archStyle,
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
    const isPort =
      economy === 'maritime_trade' || economy === 'maritime_fishing' || site.seaScore >= 0.42;
    const kingdom = site.kingdom;
    const seedOffset = Math.floor(hash2D(site.x * 0.11, site.z * 0.19, this.seed + idx * 71) * 100000);

    const namePool =
      site.archStyle === 'arabic'
        ? DESERT_CITY_NAMES
        : site.archStyle === 'asian_hindu'
          ? JUNGLE_CITY_NAMES
          : site.archStyle === 'sami'
            ? TUNDRA_CITY_NAMES
            : isPort
              ? PORT_CITY_NAMES
              : CITY_NAMES;
    const nIdx = Math.floor(hash2D(sx * 19 + idx * 7, sz * 29 + 13, this.seed + 41) * namePool.length);
    const name =
      tier === 'capital' && site.archStyle === 'medieval'
        ? `${kingdom.shortName} ${isPort ? 'Port' : 'Crown'}`
        : namePool[nIdx];

    const subtitle =
      tier === 'capital'
        ? isPort
          ? `Royal Maritime Capital · ${economyLabel}`
          : `Royal Capital · ${economyLabel}`
        : isPort
          ? `Grand Port City · ${economyLabel}`
          : `Walled Regional City · ${economyLabel}`;

    const isCapital = tier === 'capital';
    const cityScaleTier: BuildingScaleTier = isCapital ? 'capital' : 'city';
    const cityWallHalf = isCapital ? 54 : 44;
    const ringOffset = isCapital ? 31 : 26;
    const plazaRadius = isCapital ? 12.5 : 11.0;
    const mainHalfWidth = isCapital ? 4.0 : 3.5;
    const radius = cityWallHalf + 10;

    // 2-tier urban street hierarchy:
    //  1) Wide Main Boulevards (7-8m) linking all 4 City Gatehouses to the Grand Central Fountain Square
    //  2) Secondary Cobblestone Ring Avenue (4m) circling the 4 inner blocks & serving outer artisan/residential quarters!
    const streets: SettlementStreetSegment[] = [
      // Main Boulevards
      {
        ax: site.x,
        az: site.z - cityWallHalf,
        bx: site.x,
        bz: site.z + cityWallHalf,
        halfWidth: mainHalfWidth,
        tier: 'main',
      },
      {
        ax: site.x - cityWallHalf,
        az: site.z,
        bx: site.x + cityWallHalf,
        bz: site.z,
        halfWidth: mainHalfWidth,
        tier: 'main',
      },
      // Secondary Ring Streets (North, South, West, East)
      {
        ax: site.x - ringOffset,
        az: site.z - ringOffset,
        bx: site.x + ringOffset,
        bz: site.z - ringOffset,
        halfWidth: 2.0,
        tier: 'secondary',
      },
      {
        ax: site.x - ringOffset,
        az: site.z + ringOffset,
        bx: site.x + ringOffset,
        bz: site.z + ringOffset,
        halfWidth: 2.0,
        tier: 'secondary',
      },
      {
        ax: site.x - ringOffset,
        az: site.z - ringOffset,
        bx: site.x - ringOffset,
        bz: site.z + ringOffset,
        halfWidth: 2.0,
        tier: 'secondary',
      },
      {
        ax: site.x + ringOffset,
        az: site.z - ringOffset,
        bx: site.x + ringOffset,
        bz: site.z + ringOffset,
        halfWidth: 2.0,
        tier: 'secondary',
      },
    ];

    const buildings: BuildingBlueprint[] = [];
    const lanterns: LanternAnchor[] = [];
    const chimneys: ChimneyAnchor[] = [];
    const npcs: NpcSpawnBlueprint[] = [];
    const waypoints: Array<[number, number]> = [
      // Central Plaza loop
      [site.x + 8, site.z],
      [site.x - 8, site.z],
      [site.x, site.z + 8],
      [site.x, site.z - 8],
      // Main Boulevards & Secondary Ring Intersections
      [site.x, site.z - ringOffset],
      [site.x, site.z + ringOffset],
      [site.x - ringOffset, site.z],
      [site.x + ringOffset, site.z],
      // Secondary Ring Corner Pocket Squares
      [site.x - ringOffset, site.z - ringOffset],
      [site.x + ringOffset, site.z - ringOffset],
      [site.x - ringOffset, site.z + ringOffset],
      [site.x + ringOffset, site.z + ringOffset],
    ];

    const stallLeft: BuildingRole = isPort ? 'fish_stall' : 'market_stall';
    const stallRight: BuildingRole = isPort || site.riverScore > 0.3 ? 'fish_stall' : 'market_stall';
    const primaryGuildShop: BuildingRole =
      economy === 'timber_craft' ? 'carpenter' : economy === 'highland_forge' ? 'armory' : 'bakery';
    const secondaryGuildShop: BuildingRole =
      economy === 'breadbasket_grain' ? 'bakery' : economy === 'highland_forge' ? 'bakery' : 'armory';

    const innerCoord = isCapital ? 18 : 15;
    const churchInnerX = isCapital ? -17 : -15;
    const outerCoord = isCapital ? 42 : 35;
    const outerLat = isCapital ? 17 : 15;

    // Every single city building faces cleanly onto either a Main Boulevard (inner civic blocks)
    // or a Secondary Ring Street (outer artisan & residential blocks), leaving all 4 gate avenues 100% open!
    const cityPlacements: Array<{ role: BuildingRole; dx: number; dz: number; facing: 0 | 1 | 2 | 3 }> = [
      // ---- 4 Grand Inner Civic & Guild Blocks (facing Main Boulevards) ----
      { role: 'church', dx: churchInnerX, dz: -innerCoord, facing: 2 }, // Cathedral NW facing East onto North Main Ave!
      { role: 'village_hall', dx: innerCoord, dz: -innerCoord, facing: 3 }, // Royal Guildhall NE facing West onto North Main Ave!
      { role: 'inn', dx: -innerCoord, dz: innerCoord, facing: 2 }, // Grand Tavern SW facing East onto South Main Ave!
      { role: primaryGuildShop, dx: innerCoord, dz: innerCoord, facing: 3 }, // Primary Guild SE facing West onto South Main Ave!

      // ---- 8 Outer Ring Quarter Blocks (facing inward onto Secondary Ring Streets) ----
      { role: 'townhouse', dx: -outerLat, dz: -outerCoord, facing: 0 }, // North-West Ring facing South onto North Secondary St
      { role: secondaryGuildShop, dx: outerLat, dz: -outerCoord, facing: 0 }, // North-East Ring facing South onto North Secondary St
      { role: 'carpenter', dx: -outerLat, dz: outerCoord, facing: 1 }, // South-West Ring facing North onto South Secondary St
      { role: 'townhouse', dx: outerLat, dz: outerCoord, facing: 1 }, // South-East Ring facing North onto South Secondary St
      { role: stallLeft, dx: -outerCoord, dz: -outerLat, facing: 2 }, // West-North Market facing East onto West Secondary St
      { role: 'cottage', dx: -outerCoord, dz: outerLat, facing: 2 }, // West-South Home facing East onto West Secondary St
      { role: stallRight, dx: outerCoord, dz: -outerLat, facing: 3 }, // East-North Market facing West onto East Secondary St
      { role: 'townhouse', dx: outerCoord, dz: outerLat, facing: 3 }, // East-South Townhouse facing West onto East Secondary St
    ];

    if (isCapital) {
      // Extra grand outer quarter residences in Royal Capitals facing the Secondary Ring Streets
      cityPlacements.push(
        { role: 'townhouse', dx: -34, dz: -outerCoord, facing: 0 },
        { role: 'townhouse', dx: 34, dz: -outerCoord, facing: 0 },
        { role: 'cottage', dx: -34, dz: outerCoord, facing: 1 },
        { role: 'townhouse', dx: 34, dz: outerCoord, facing: 1 }
      );
    }

    const fountainBox: AxisBox2D = {
      minX: site.x - 5.5,
      maxX: site.x + 6.5,
      minZ: site.z - 5.5,
      maxZ: site.z + 6.5,
    };

    const canPlaceCityBuilding = (b: BuildingBlueprint): boolean => {
      const hw = Math.floor(b.width / 2);
      const hd = Math.floor(b.depth / 2);
      const overhangMargin = b.jettySteps ?? 0;
      // Stay cleanly inside the curtain walls with a walkway + overhang buffer
      if (
        Math.abs(b.x - site.x) + hw + overhangMargin > cityWallHalf - 3 ||
        Math.abs(b.z - site.z) + hd + overhangMargin > cityWallHalf - 3
      ) {
        return false;
      }
      const foot = getBuildingFootprintBox(b, 0.5);
      const door = getBuildingDoorwayBox(b, 4.4, 0.6);
      if (boxesOverlap2D(foot, fountainBox) || boxesOverlap2D(door, fountainBox)) return false;

      for (const other of buildings) {
        const ohw = Math.floor(other.width / 2);
        const ohd = Math.floor(other.depth / 2);
        const extraGap = 4 + Math.max(b.jettySteps ?? 0, other.jettySteps ?? 0);
        if (
          Math.abs(b.x - other.x) < hw + ohw + extraGap &&
          Math.abs(b.z - other.z) < hd + ohd + extraGap
        ) {
          return false;
        }
        const oFoot = getBuildingFootprintBox(other, 0.5);
        const oDoor = getBuildingDoorwayBox(other, 4.4, 0.6);
        if (boxesOverlap2D(door, oFoot) || boxesOverlap2D(oDoor, foot) || boxesOverlap2D(door, oDoor)) {
          return false;
        }
      }
      return true;
    };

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
        this.seed + i * 97,
        cityScaleTier,
        site.archStyle
      );
      if (!canPlaceCityBuilding(b)) return;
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
        npcs.push({ role: 'priest', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x, site.z - 8]] });
      } else if (p.role === 'bakery') {
        npcs.push({ role: 'baker', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + 8, site.z + 8]] });
      } else if (p.role === 'armory') {
        npcs.push({ role: 'blacksmith', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + 8, site.z - ringOffset]] });
      } else if (p.role === 'carpenter') {
        npcs.push({ role: 'carpenter', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x - 8, site.z + ringOffset]] });
      } else if (p.role === 'fish_stall') {
        npcs.push({ role: 'fishmonger', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + ringOffset, site.z - 6]] });
      } else if (p.role === 'inn') {
        npcs.push({ role: 'innkeeper', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x - 4, site.z + 12]] });
      } else if (p.role === 'village_hall') {
        npcs.push({ role: 'mayor', x: frontX, z: frontZ, baseY: site.baseY, homeWaypoints: [[frontX, frontZ], [site.x + 4, site.z - 8]] });
      }
    });

    // Grand Kingdom Flagpoles flanking the Central Fountain Plaza & South Main Gatehouse
    const flagPoles: FlagPoleBlueprint[] = [
      { x: site.x - 8, z: site.z - 8, baseY: site.baseY, height: 11, dirX: 1, dirZ: 0 },
      { x: site.x + 8, z: site.z - 8, baseY: site.baseY, height: 11, dirX: 1, dirZ: 0 },
      { x: site.x - 5, z: site.z + cityWallHalf, baseY: site.baseY, height: 10, dirX: 1, dirZ: 0 },
      { x: site.x + 5, z: site.z + cityWallHalf, baseY: site.baseY, height: 10, dirX: 1, dirZ: 0 },
    ];

    const piers = isPort ? this.buildHarborPiers(site, cityWallHalf + 3, 3, true) : [];
    for (const pier of piers) {
      flagPoles.push({
        x: pier.startX + pier.dirX * (pier.length - 1),
        z: pier.startZ + pier.dirZ * (pier.length - 1),
        baseY: pier.baseY,
        height: pier.isGrandQuay ? 12 : 9,
        dirX: -pier.dirZ,
        dirZ: pier.dirX,
      });
      if (pier.isGrandQuay) {
        const perpX = -pier.dirZ;
        const perpZ = pier.dirX;
        const edgeOff = Math.floor(pier.width / 2) - 1;
        lanterns.push(
          {
            x: pier.startX + pier.dirX * 8 - perpX * edgeOff,
            y: pier.baseY + 4,
            z: pier.startZ + pier.dirZ * 8 - perpZ * edgeOff,
          },
          {
            x: pier.startX + pier.dirX * Math.floor(pier.length * 0.55) - perpX * edgeOff,
            y: pier.baseY + 4,
            z: pier.startZ + pier.dirZ * Math.floor(pier.length * 0.55) - perpZ * edgeOff,
          },
          {
            x: pier.startX + pier.dirX * (pier.length - 2) - perpX * edgeOff,
            y: pier.baseY + 6,
            z: pier.startZ + pier.dirZ * (pier.length - 2) - perpZ * edgeOff,
          }
        );
      }
    }

    const gateGuardOffset = cityWallHalf - 2;
    npcs.push(
      { role: 'guard', x: site.x + 3, z: site.z + gateGuardOffset, baseY: site.baseY, homeWaypoints: [[site.x + 3, site.z + gateGuardOffset], [site.x - 3, site.z + gateGuardOffset]] },
      { role: 'guard', x: site.x + gateGuardOffset, z: site.z - 3, baseY: site.baseY, homeWaypoints: [[site.x + gateGuardOffset, site.z - 3], [site.x + gateGuardOffset, site.z + 3]] },
      { role: 'guard', x: site.x - gateGuardOffset, z: site.z + 3, baseY: site.baseY, homeWaypoints: [[site.x - gateGuardOffset, site.z + 3], [site.x - gateGuardOffset, site.z - 3]] },
      { role: 'villager', x: site.x - 7, z: site.z + 2, baseY: site.baseY, homeWaypoints: waypoints },
      { role: 'villager', x: site.x + 7, z: site.z - 2, baseY: site.baseY, homeWaypoints: waypoints },
      { role: 'villager', x: site.x, z: site.z + 11, baseY: site.baseY, homeWaypoints: waypoints },
      { role: 'villager', x: site.x + ringOffset, z: site.z + ringOffset, baseY: site.baseY, homeWaypoints: waypoints }
    );

    if (piers.length > 0) {
      const existingFishers = npcs.filter((n) => n.role === 'fishmonger').length;
      const desiredCityFishers = Math.min(3, piers.length + 1);
      for (let f = existingFishers; f < desiredCityFishers; f++) {
        const pier = piers[f % piers.length];
        npcs.push({
          role: 'fishmonger',
          x: Math.round(pier.startX + pier.dirX * Math.min(2, pier.length * 0.3)),
          z: Math.round(pier.startZ + pier.dirZ * Math.min(2, pier.length * 0.3)),
          baseY: pier.baseY,
          homeWaypoints: waypoints,
        });
      }
    }

    // Streetlamps lining the Central Square, Main Boulevard crossroads & Gate approaches
    const lanternOffsets: Array<[number, number]> = [
      [7, 7], [-7, 7], [7, -7], [-7, -7],
      [4, ringOffset - 3], [-4, ringOffset - 3],
      [4, -(ringOffset - 3)], [-4, -(ringOffset - 3)],
      [ringOffset - 3, 4], [ringOffset - 3, -4],
      [-(ringOffset - 3), 4], [-(ringOffset - 3), -4],
      [4, cityWallHalf - 3], [-4, cityWallHalf - 3],
      [4, -(cityWallHalf - 3)], [-4, -(cityWallHalf - 3)],
    ];
    for (const [lx, lz] of lanternOffsets) {
      if (!isPointInAnyDoorway(site.x + lx + 0.5, site.z + lz + 0.5, buildings, 0.9, 4.2)) {
        lanterns.push({ x: site.x + lx, y: site.baseY + 4, z: site.z + lz });
      }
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
      cityWallHalf,
      cityRingOffset: ringOffset,
      plazaRadius,
      streets,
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
      archStyle: site.archStyle,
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
      archStyle: site.archStyle,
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

    const farmhouse = createBuildingBlueprint('cottage', site.x - 8, site.z - 6, site.baseY, 0, kingdom, this.seed + 31, 'village', site.archStyle);
    const barn = createBuildingBlueprint('barn', site.x + 9, site.z - 5, site.baseY, 3, kingdom, this.seed + 67, 'village', site.archStyle);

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
      archStyle: site.archStyle,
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

  private buildDiscoveryDescriptor(
    kind: 'lighthouse' | 'observatory' | 'shrine' | 'stone_circle',
    sx: number,
    sz: number,
    idx: number,
    site: CandidateSite
  ): LandmarkDescriptor {
    const pool =
      kind === 'lighthouse'
        ? LIGHTHOUSE_NAMES
        : kind === 'observatory'
          ? OBSERVATORY_NAMES
          : kind === 'shrine'
            ? SHRINE_NAMES
            : STONE_CIRCLE_NAMES;
    const nIdx = Math.floor(hash2D(site.x + 53, site.z + 89, this.seed + kind.length * 17) * pool.length);
    const name = pool[nIdx];
    const kingdom = site.kingdom;
    const seedOffset = Math.floor(hash2D(site.x, site.z, this.seed + 911 + kind.length * 31) * 100000);

    const economy: EconomyType =
      kind === 'lighthouse'
        ? 'coastal_beacon'
        : kind === 'observatory'
          ? 'star_observatory'
          : kind === 'shrine'
            ? 'sacred_grove'
            : 'megalith_mystery';

    const subtitleEn =
      kind === 'lighthouse'
        ? 'Coastal Lighthouse · Sea Beacon'
        : kind === 'observatory'
          ? 'Starlight Observatory · Mountain Dome'
          : kind === 'shrine'
            ? 'Sacred Forest Wayshrine'
            : 'Ancient Standing Stones';

    const subtitleFr = formatLandmarkSubtitle(kind, kind, economy, kingdom.shortName, false, 'fr');
    const description = generateLocationDescription({
      kind,
      tier: kind,
      economy,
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
      kind,
      tier: kind,
      economy,
      name,
      kingdom,
      site,
      hasPiers: false,
      hasCropFields: false,
      buildingCount: 0,
      seed: this.seed + seedOffset,
      lang: 'fr',
    });

    const radius =
      kind === 'stone_circle' ? 16 : kind === 'observatory' ? 14 : kind === 'shrine' ? 14 : 13;

    return {
      id: `${kind}_${sx}_${sz}_${idx}`,
      kind,
      tier: kind,
      economy,
      economyLabel: ECONOMY_LABELS[economy],
      kingdomId: kingdom.id,
      kingdomName: kingdom.name,
      kingdomPaletteIdx: kingdom.paletteIdx,
      name,
      subtitle: subtitleEn,
      subtitleFr,
      description,
      descriptionFr,
      centerX: site.x,
      centerZ: site.z,
      baseY: site.baseY,
      radius,
      spirePos: kind === 'lighthouse' ? [site.x, site.baseY + 23, site.z] : null,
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

  private buildBiomePoiDescriptor(
    spec: BiomePoiSpec,
    sx: number,
    sz: number,
    idx: number,
    site: CandidateSite,
    mineMatch?: MountainMineSiteMatch
  ): LandmarkDescriptor {
    const seedOffset = Math.floor(
      hash2D(sx * 43 + idx * 11, sz * 59 + idx * 17, this.seed + 1511) * 100000
    );
    const centerX = mineMatch ? mineMatch.x : site.x;
    const centerZ = mineMatch ? mineMatch.z : site.z;
    const baseY = mineMatch ? mineMatch.baseY : site.baseY;
    const kingdom = this.kingdoms.getKingdomAt(centerX, centerZ);
    const nameIdx = Math.floor(
      hash2D(centerX * 3 + idx * 7, centerZ * 5 - idx * 13, this.seed + 1531) * spec.namesFr.length
    );
    const name = spec.namesFr[nameIdx % spec.namesFr.length];

    const lanterns: LanternAnchor[] = [];
    let mineLayout = undefined;
    if (spec.id === 'mountain_mine_entrance' && mineMatch) {
      const plan = buildMountainMinePlan(
        centerX,
        baseY,
        centerZ,
        mineMatch.dirX,
        mineMatch.dirZ,
        this.seed + seedOffset,
        this.queryRawTerrain
      );
      mineLayout = plan.layout;
      for (const l of plan.lanterns) lanterns.push(l);
    } else if (spec.category === 'sacred' || spec.category === 'camp' || spec.category === 'craft') {
      const r = Math.max(4, Math.round(spec.radius * 0.52));
      lanterns.push(
        { x: centerX - r, y: baseY + 4, z: centerZ - r },
        { x: centerX + r, y: baseY + 4, z: centerZ + r }
      );
    }

    const campfirePos: [number, number] | undefined = spec.hasCampfire
      ? [centerX + 2, centerZ + 2]
      : undefined;

    return {
      id: `bpoi_${spec.id}_${sx}_${sz}_${idx}`,
      kind: 'biome_poi',
      tier: 'biome_poi',
      poiSubtype: spec.id,
      poiCategory: spec.category,
      poiBiome: spec.biome,
      economy: 'biome_wonder',
      economyLabel: ECONOMY_LABELS.biome_wonder,
      kingdomId: kingdom.id,
      kingdomName: kingdom.name,
      kingdomPaletteIdx: kingdom.paletteIdx,
      name,
      subtitle: spec.subtitleEn,
      subtitleFr: spec.subtitleFr,
      description: spec.descriptionEn,
      descriptionFr: spec.descriptionFr,
      centerX,
      centerZ,
      baseY,
      radius: spec.radius,
      mineLayout,
      spirePos:
        spec.lodHeight >= 15 ? [centerX, baseY + spec.lodHeight, centerZ] : null,
      campfirePos,
      buildings: [],
      piers: [],
      flagPoles: [],
      windmill: null,
      cropFields: [],
      lanterns,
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

    if (kind === 'lighthouse') {
      return `Un haut phare rayé surplombant les flots, ${settingPhrase}, dont la lanterne dorée guide les barques et navires marchands de ${kingdom.shortName} à travers la brume nocturne.`;
    }
    if (kind === 'observatory') {
      return `Un élégant observatoire de marbre blanc surmonté d’une coupole céleste, ${settingPhrase}, abritant un grand télescope de laiton pointé vers les constellations.`;
    }
    if (kind === 'shrine') {
      return `Un sanctuaire paisible entouré d’un bassin miroitant et de lanternes de pierre, ${settingPhrase}, où le vent fait doucement chanter les feuilles autour d’un cristal lumineux.`;
    }
    if (kind === 'stone_circle') {
      return `Un cercle ancien de grands mégalithes sculptés et de trilithes moussus, ${settingPhrase}, aligné sur les solstices et baigné d’une douce lueur minérale au crépuscule.`;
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
        site.archStyle === 'arabic'
          ? 'Ses remparts de grès doré, ses moucharabiehs et les minarets turquoise de sa grande mosquée dominent les routes caravanières.'
          : site.archStyle === 'asian_hindu'
            ? 'Ses temples hindous sculptés en grès rouge, leurs tours shikhara et ses pavillons à toits recourbés surplombent la canopée tropicale.'
            : site.archStyle === 'sami'
              ? 'Ses longs foyers de bois boréal, son grand sanctuaire lavvu et ses bannières sâmies bleu et or brillent au cœur de la toundra.'
              : economy === 'maritime_trade' || economy === 'maritime_fishing'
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
    if (site.archStyle === 'arabic') {
      economyTail =
        'Des riads de grès ocre, des coupoles turquoise et le minaret élancé de la mosquée offrent ombre et fraîcheur aux caravanes du désert.';
    } else if (site.archStyle === 'asian_hindu') {
      economyTail =
        'Des pavillons à toits recourbés et un temple hindou en grès rouge ciselé veillent sur les clairières luxuriantes de la jungle.';
    } else if (site.archStyle === 'sami') {
      economyTail =
        'Des goahtis coiffés de tourbe et un grand sanctuaire lavvu orné de couleurs sâmies accueillent les éleveurs de rennes de la toundra.';
    } else if (economy === 'maritime_fishing' || economy === 'maritime_trade') {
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

  if (kind === 'lighthouse') {
    return `A tall striped beacon tower rising ${settingPhrase}, casting a warm golden beam across the sea swells to guide the boats and harbors of ${kingdom.shortName}.`;
  }
  if (kind === 'observatory') {
    return `A white-marble mountain observatory crowned with a celestial dome ${settingPhrase}, housing a gleaming brass telescope aimed toward distant constellations.`;
  }
  if (kind === 'shrine') {
    return `A tranquil ceremonial wayshrine ringed by a shallow reflection pool and stone lanterns ${settingPhrase}, sheltering a softly glowing crystal beneath swept eaves.`;
  }
  if (kind === 'stone_circle') {
    return `An ancient ring of towering carved monoliths and mossy trilithon arches ${settingPhrase}, aligned with the solstice sun and humming with quiet wildflower stillness.`;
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
      site.archStyle === 'arabic'
        ? 'Sandstone battlements, carved mashrabiya balconies, and the turquoise dome and soaring minarets of its grand mosque watch over desert trade routes.'
        : site.archStyle === 'asian_hindu'
          ? 'Red-sandstone Hindu temples, tiered shikhara spires, and upturned pavilion roofs rise proudly above the emerald jungle canopy.'
          : site.archStyle === 'sami'
            ? 'Warm Nordic timber halls, turf-roofed goahtis, and a towering Sámi grand lavvu sanctuary glow with cobalt and gold beneath the arctic sky.'
            : economy === 'maritime_trade' || economy === 'maritime_fishing'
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
  if (site.archStyle === 'arabic') {
    economyTail =
      'Sun-warmed sandstone riads, turquoise domes, and a graceful mosque minaret welcome desert caravans to the oasis square.';
  } else if (site.archStyle === 'asian_hindu') {
    economyTail =
      'Swept-eave pavilions and a carved red-sandstone Hindu temple spire anchor bustling spice and craft stalls amid the jungle.';
  } else if (site.archStyle === 'sami') {
    economyTail =
      'Turf-crowned goahtis, birch timber lodges, and a sacred Sámi lavvu hall shelter reindeer herders across the frozen tundra.';
  } else if (economy === 'maritime_fishing' || economy === 'maritime_trade') {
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
  seed: number,
  scaleTier: BuildingScaleTier = 'village',
  archStyle: ArchitecturalStyle = 'medieval'
): BuildingBlueprint {
  const theme = kingdom.theme;
  const profile = selectBuildingPrefabProfile(role, scaleTier, facing, x, z, seed, archStyle);

  let roofVoxel = theme.primaryRoof;
  let wallVoxel = theme.wallPlaster;
  let masonryVoxel = theme.masonry;
  let trimVoxel = theme.trimWood;
  let hasChimney = true;

  if (archStyle === 'arabic') {
    masonryVoxel = VoxelId.SANDSTONE_BRICK;
    wallVoxel = hash2D(x * 3, z * 5, seed + 19) > 0.45 ? VoxelId.PLASTER : VoxelId.SANDSTONE_BRICK;
    roofVoxel =
      role === 'church' || role === 'village_hall' || hash2D(x, z, seed + 41) > 0.35
        ? VoxelId.TEAL_GLAZE_TILE
        : VoxelId.SANDSTONE_BRICK;
    trimVoxel = VoxelId.WOOD_ACACIA;
    hasChimney = false;
  } else if (archStyle === 'asian_hindu') {
    masonryVoxel = VoxelId.RED_SANDSTONE;
    wallVoxel = role === 'church' || role === 'armory' ? VoxelId.RED_SANDSTONE : VoxelId.PLASTER;
    roofVoxel =
      role === 'church' || role === 'village_hall' || role === 'inn'
        ? VoxelId.ROOF_TERRACOTTA
        : VoxelId.ROOF_EMERALD;
    trimVoxel = VoxelId.WOOD_JUNGLE;
    hasChimney = role === 'bakery' || role === 'armory';
  } else if (archStyle === 'sami') {
    masonryVoxel = VoxelId.COBBLE;
    wallVoxel = VoxelId.WOOD_PINE;
    roofVoxel = role === 'church' ? VoxelId.SAMI_BLUE : VoxelId.TURF_ROOF;
    trimVoxel = VoxelId.WOOD_BIRCH;
    hasChimney = role !== 'market_stall' && role !== 'fish_stall' && role !== 'barn';
  } else if (role === 'church') {
    roofVoxel =
      theme.primaryRoof === VoxelId.ROOF_ROYAL_BLUE || theme.primaryRoof === VoxelId.ROOF_EMERALD
        ? theme.primaryRoof
        : VoxelId.DARK_SLATE;
    wallVoxel = theme.wallPlaster;
    hasChimney = false;
  } else if (role === 'village_hall' || role === 'inn') {
    roofVoxel = theme.primaryRoof;
    hasChimney = true;
  } else if (role === 'bakery') {
    roofVoxel = theme.primaryRoof;
    hasChimney = true;
  } else if (role === 'armory') {
    roofVoxel = VoxelId.DARK_SLATE;
    wallVoxel = theme.masonry;
    hasChimney = true;
  } else if (role === 'carpenter') {
    roofVoxel = theme.secondaryRoof;
    hasChimney = scaleTier === 'city' || scaleTier === 'capital';
  } else if (role === 'fish_stall') {
    roofVoxel = VoxelId.AWNING_BLUE;
    hasChimney = false;
  } else if (role === 'townhouse') {
    roofVoxel = hash2D(x, z, seed) > 0.35 ? theme.primaryRoof : theme.secondaryRoof;
    hasChimney = true;
  } else if (role === 'barn') {
    roofVoxel = theme.primaryRoof;
    wallVoxel = VoxelId.ROOF_TERRACOTTA;
    hasChimney = false;
  } else if (role === 'market_stall') {
    roofVoxel = VoxelId.AWNING_STRIPE;
    hasChimney = false;
  } else {
    roofVoxel = hash2D(x, z, seed + 89) > 0.32 ? theme.primaryRoof : theme.secondaryRoof;
    hasChimney = scaleTier !== 'village' || hash2D(x - 3, z + 8, seed + 55) > 0.3;
  }

  if (role === 'fish_stall') {
    roofVoxel = VoxelId.AWNING_BLUE;
    hasChimney = false;
  } else if (role === 'market_stall') {
    roofVoxel = archStyle === 'arabic' ? VoxelId.TEAL_GLAZE_TILE : archStyle === 'sami' ? VoxelId.SAMI_BLUE : VoxelId.AWNING_STRIPE;
    hasChimney = false;
  } else if (role === 'church') {
    hasChimney = false;
  }

  const halfW = Math.floor(profile.width / 2);
  const halfD = Math.floor(profile.depth / 2);
  const chimX = x + halfW - 1;
  const chimZ = z - halfD + 1;
  const chimY =
    baseY + profile.wallHeight + Math.ceil(Math.min(profile.width, profile.depth) / 2) + 2;

  return {
    role,
    x,
    z,
    baseY,
    width: profile.width,
    depth: profile.depth,
    wallHeight: profile.wallHeight,
    stories: profile.stories,
    scaleTier: profile.scaleTier,
    shape: profile.shape,
    roofStyle: profile.roofStyle,
    jettySteps: profile.jettySteps,
    hasTurret: profile.hasTurret,
    hasDormers: profile.hasDormers,
    hasOriel: profile.hasOriel,
    hasPortico: profile.hasPortico,
    hasSideLeanTo: profile.hasSideLeanTo,
    variantSeed: profile.variantSeed,
    archStyle,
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

export interface AxisBox2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function getBuildingFootprintBox(b: BuildingBlueprint, pad = 0): AxisBox2D {
  const halfW = Math.floor(b.width / 2);
  const halfD = Math.floor(b.depth / 2);
  return {
    minX: b.x - halfW - pad,
    maxX: b.x + halfW + 1 + pad,
    minZ: b.z - halfD - pad,
    maxZ: b.z + halfD + 1 + pad,
  };
}

export function getBuildingDoorwayBox(
  b: BuildingBlueprint,
  corridorDepth = 4.6,
  extraHalfWidth = 0.85
): AxisBox2D & { doorX: number; doorZ: number } {
  const cx = b.x + 0.5;
  const cz = b.z + 0.5;
  const halfW = Math.floor(b.width / 2) + 0.5;
  const halfD = Math.floor(b.depth / 2) + 0.5;
  const wide =
    b.role === 'village_hall' ||
    b.role === 'inn' ||
    b.role === 'barn' ||
    b.role === 'armory' ||
    b.role === 'carpenter' ||
    b.role === 'church';
  const doorHalfW = (wide ? 1.85 : 1.35) + extraHalfWidth;

  if (b.facing === 0) {
    return {
      minX: cx - doorHalfW,
      maxX: cx + doorHalfW,
      minZ: cz + halfD,
      maxZ: cz + halfD + corridorDepth,
      doorX: cx,
      doorZ: cz + halfD + 1.5,
    };
  }
  if (b.facing === 1) {
    return {
      minX: cx - doorHalfW,
      maxX: cx + doorHalfW,
      minZ: cz - halfD - corridorDepth,
      maxZ: cz - halfD,
      doorX: cx,
      doorZ: cz - halfD - 1.5,
    };
  }
  if (b.facing === 2) {
    return {
      minX: cx + halfW,
      maxX: cx + halfW + corridorDepth,
      minZ: cz - doorHalfW,
      maxZ: cz + doorHalfW,
      doorX: cx + halfW + 1.5,
      doorZ: cz,
    };
  }
  return {
    minX: cx - halfW - corridorDepth,
    maxX: cx - halfW,
    minZ: cz - doorHalfW,
    maxZ: cz + doorHalfW,
    doorX: cx - halfW - 1.5,
    doorZ: cz,
  };
}

export function boxesOverlap2D(a: AxisBox2D, b: AxisBox2D): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

export function isPointInAnyDoorway(
  x: number,
  z: number,
  buildings: readonly BuildingBlueprint[],
  pointRadius = 0.65,
  corridorDepth = 4.6
): boolean {
  for (let i = 0; i < buildings.length; i++) {
    const box = getBuildingDoorwayBox(buildings[i], corridorDepth, 0.75);
    if (
      x + pointRadius > box.minX &&
      x - pointRadius < box.maxX &&
      z + pointRadius > box.minZ &&
      z - pointRadius < box.maxZ
    ) {
      return true;
    }
  }
  return false;
}

export function pointToSegmentDist2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 0.001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export const ROYAL_ROAD_HALF_WIDTH = 4.2; // ~8.4m wide Royal Highway & wide stone bridges
export const COUNTRY_ROAD_HALF_WIDTH = 3.2; // ~6.4m wide caravan-friendly country road & wooden bridges

const RING_ROAD_SAMPLES = 72;

export interface SettlementRingRoadSpec {
  ringRadius: number;
  halfWidth: number;
  tier: 'royal' | 'country';
  gradeFlatMargin: number;
  gradeOuterMargin: number;
}

export interface RingRoadSample {
  onRingRoad: boolean;
  tier: 'royal' | 'country' | null;
  gradeBlend: number;
  targetY: number;
  dist: number;
  halfWidth: number;
  bridgeY: number | null;
  bridgeLocalDist: number;
  bridgeSpanLen: number;
}

interface CachedRingRoadProfile {
  spec: SettlementRingRoadSpec;
  heights: Float32Array;
  flags: Uint8Array;
  dryWeights: Float32Array;
  bridgeLocalDist: Float32Array;
  bridgeSpanLen: Float32Array;
}

const EMPTY_RING_ROAD_SAMPLE: RingRoadSample = {
  onRingRoad: false,
  tier: null,
  gradeBlend: 0,
  targetY: 0,
  dist: Infinity,
  halfWidth: 0,
  bridgeY: null,
  bridgeLocalDist: 0,
  bridgeSpanLen: 0,
};

/**
 * Authoritative Settlement Perimeter Ring Road specification shared by terrain smoothing,
 * voxel road paving, 3D World Map rendering, and caravan departure/arrival routing.
 */
export function getSettlementRingRoadSpec(lm: LandmarkDescriptor): SettlementRingRoadSpec | null {
  if (lm.kind === 'city') {
    const wallHalf =
      lm.cityWallHalf !== undefined && lm.cityWallHalf > 0
        ? lm.cityWallHalf
        : Math.max(24, Math.floor(lm.radius * 0.72));
    return {
      // Clears square curtain wall corners & corner bastion towers with a generous outer shoulder
      ringRadius: Math.ceil(wallHalf * Math.SQRT2) + 10,
      halfWidth: ROYAL_ROAD_HALF_WIDTH,
      tier: 'royal',
      gradeFlatMargin: ROYAL_ROAD_HALF_WIDTH + 2.2,
      gradeOuterMargin: ROYAL_ROAD_HALF_WIDTH + 14.5,
    };
  }
  if (lm.kind === 'village') {
    return {
      ringRadius: Math.max(22, Math.ceil(lm.radius) + 8),
      halfWidth: COUNTRY_ROAD_HALF_WIDTH,
      tier: 'country',
      gradeFlatMargin: COUNTRY_ROAD_HALF_WIDTH + 2.0,
      gradeOuterMargin: COUNTRY_ROAD_HALF_WIDTH + 13.0,
    };
  }
  return null;
}

function evalPolylineAtDist(
  pts: Float32Array,
  cum: Float32Array,
  dist: number
): [number, number] {
  const n = cum.length;
  const clamped = Math.max(0, Math.min(cum[n - 1], dist));
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= clamped) lo = mid;
    else hi = mid - 1;
  }
  const segLen = Math.max(0.0001, cum[lo + 1] - cum[lo]);
  const frac = (clamped - cum[lo]) / segLen;
  const i0 = lo * 2;
  const i1 = (lo + 1) * 2;
  return [
    pts[i0] + (pts[i1] - pts[i0]) * frac,
    pts[i0 + 1] + (pts[i1 + 1] - pts[i0 + 1]) * frac,
  ];
}

export function sampleMeanderingRoadPoint(
  r: RoadSegment,
  t: number
): { x: number; z: number; dx: number; dz: number; length: number } {
  if (r.points && r.cumDist && r.totalLength && r.points.length >= 4) {
    const len = Math.max(1, r.totalLength);
    const tc = Math.max(0.004, Math.min(0.996, t));
    const targetD = tc * len;
    const [x, z] = evalPolylineAtDist(r.points, r.cumDist, targetD);
    // Smooth tangent across a tiny +-3.5m arc window so carriages turn gracefully through zig-zag hairpins
    const [x0, z0] = evalPolylineAtDist(r.points, r.cumDist, Math.max(0, targetD - 3.5));
    const [x1, z1] = evalPolylineAtDist(r.points, r.cumDist, Math.min(len, targetD + 3.5));
    const tdx = x1 - x0;
    const tdz = z1 - z0;
    const tLen = Math.max(0.0001, Math.hypot(tdx, tdz));
    return { x, z, dx: tdx / tLen, dz: tdz / tLen, length: len };
  }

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

  const tc = Math.max(0.015, Math.min(0.985, t));
  const [x, z] = evalAt(tc);
  const eps = 0.004;
  const [x2, z2] = evalAt(Math.min(0.992, tc + eps));
  const tdx = x2 - x;
  const tdz = z2 - z;
  const tLen = Math.max(0.0001, Math.hypot(tdx, tdz));
  return { x, z, dx: tdx / tLen, dz: tdz / tLen, length: len };
}

export function sampleBridgeDeckAtDist(
  r: RoadSegment,
  arcDist: number
): { deckY: number; localDist: number; spanLen: number } | null {
  const bridges = r.bridges;
  if (!bridges || bridges.length === 0) return null;
  for (let i = 0; i < bridges.length; i++) {
    const b = bridges[i];
    if (arcDist >= b.startDist && arcDist <= b.endDist) {
      const spanLen = Math.max(1, b.endDist - b.startDist);
      const localDist = arcDist - b.startDist;
      const u = localDist / spanLen;
      const deckY = Math.max(
        SEA_LEVEL + 2,
        Math.round(b.startY + (b.endY - b.startY) * u + Math.sin(u * Math.PI) * b.archRise)
      );
      return { deckY, localDist, spanLen };
    }
  }
  return null;
}

export function closestPointOnRoad(
  px: number,
  pz: number,
  r: RoadSegment,
  maxCheckDist = Infinity
): { dist: number; cx: number; cz: number; arcDist: number } {
  const pts = r.points;
  const cum = r.cumDist;
  if (pts && pts.length >= 4) {
    const numSegs = (pts.length >> 1) - 1;
    const sub = r.subBounds;
    let bestDistSq = maxCheckDist < Infinity ? maxCheckDist * maxCheckDist : Infinity;
    let bestDist = maxCheckDist;
    let bestCx = px;
    let bestCz = pz;
    let bestSeg = 0;
    let bestU = 0;

    if (sub && sub.length >= 4) {
      const BLOCK = 8;
      const numBlocks = sub.length >> 2;
      for (let b = 0; b < numBlocks; b++) {
        const bi = b * 4;
        if (
          px < sub[bi] - bestDist ||
          px > sub[bi + 1] + bestDist ||
          pz < sub[bi + 2] - bestDist ||
          pz > sub[bi + 3] + bestDist
        ) {
          continue;
        }
        const s0 = b * BLOCK;
        const s1 = Math.min(numSegs, s0 + BLOCK);
        for (let s = s0; s < s1; s++) {
          const i0 = s * 2;
          const ax = pts[i0];
          const az = pts[i0 + 1];
          const vx = pts[i0 + 2] - ax;
          const vz = pts[i0 + 3] - az;
          const lenSq = vx * vx + vz * vz;
          let cx = ax;
          let cz = az;
          let u = 0;
          if (lenSq > 0.0001) {
            u = ((px - ax) * vx + (pz - az) * vz) / lenSq;
            if (u < 0) u = 0;
            else if (u > 1) u = 1;
            cx = ax + vx * u;
            cz = az + vz * u;
          }
          const dx = px - cx;
          const dz = pz - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestDist = Math.sqrt(dSq);
            bestCx = cx;
            bestCz = cz;
            bestSeg = s;
            bestU = u;
          }
        }
      }
    } else {
      for (let s = 0; s < numSegs; s++) {
        const i0 = s * 2;
        const ax = pts[i0];
        const az = pts[i0 + 1];
        const vx = pts[i0 + 2] - ax;
        const vz = pts[i0 + 3] - az;
        const lenSq = vx * vx + vz * vz;
        let cx = ax;
        let cz = az;
        let u = 0;
        if (lenSq > 0.0001) {
          u = ((px - ax) * vx + (pz - az) * vz) / lenSq;
          if (u < 0) u = 0;
          else if (u > 1) u = 1;
          cx = ax + vx * u;
          cz = az + vz * u;
        }
        const dx = px - cx;
        const dz = pz - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestDist = Math.sqrt(dSq);
          bestCx = cx;
          bestCz = cz;
          bestSeg = s;
          bestU = u;
        }
      }
    }

    let arcDist = 0;
    if (bestDistSq < Infinity && cum && bestSeg + 1 < cum.length) {
      arcDist = cum[bestSeg] + (cum[bestSeg + 1] - cum[bestSeg]) * bestU;
    }
    return {
      dist: bestDistSq < Infinity ? bestDist : Infinity,
      cx: bestCx,
      cz: bestCz,
      arcDist,
    };
  }

  const vx = r.bx - r.ax;
  const vz = r.bz - r.az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1) return { dist: Infinity, cx: px, cz: pz, arcDist: 0 };
  const tRaw = ((px - r.ax) * vx + (pz - r.az) * vz) / lenSq;
  if (tRaw < 0.015 || tRaw > 0.985) return { dist: Infinity, cx: px, cz: pz, arcDist: 0 };

  const len = Math.sqrt(lenSq);
  const perpX = -vz / len;
  const perpZ = vx / len;
  const waveAmp = (r.tier === 'royal' ? 14.0 : 18.0) * Math.sin(tRaw * Math.PI);
  const phase = (r.seed & 255) * 0.05;
  const offset = Math.sin(tRaw * Math.PI * 2 + phase) * waveAmp;

  const cx = r.ax + vx * tRaw + perpX * offset;
  const cz = r.az + vz * tRaw + perpZ * offset;
  return { dist: Math.hypot(px - cx, pz - cz), cx, cz, arcDist: tRaw * len };
}

export function distanceToMeanderingRoad(px: number, pz: number, r: RoadSegment): number {
  const pts = r.points;
  if (pts && pts.length >= 4) {
    const numSegs = (pts.length >> 1) - 1;
    const sub = r.subBounds;
    let bestDistSq = Infinity;
    let bestDist = Infinity;

    if (sub && sub.length >= 4) {
      const BLOCK = 8;
      const numBlocks = sub.length >> 2;
      for (let b = 0; b < numBlocks; b++) {
        const bi = b * 4;
        if (
          px < sub[bi] - bestDist ||
          px > sub[bi + 1] + bestDist ||
          pz < sub[bi + 2] - bestDist ||
          pz > sub[bi + 3] + bestDist
        ) {
          continue;
        }
        const s0 = b * BLOCK;
        const s1 = Math.min(numSegs, s0 + BLOCK);
        for (let s = s0; s < s1; s++) {
          const i0 = s * 2;
          const ax = pts[i0];
          const az = pts[i0 + 1];
          const vx = pts[i0 + 2] - ax;
          const vz = pts[i0 + 3] - az;
          const lenSq = vx * vx + vz * vz;
          let cx = ax;
          let cz = az;
          if (lenSq > 0.0001) {
            let u = ((px - ax) * vx + (pz - az) * vz) / lenSq;
            if (u < 0) u = 0;
            else if (u > 1) u = 1;
            cx = ax + vx * u;
            cz = az + vz * u;
          }
          const dx = px - cx;
          const dz = pz - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestDist = Math.sqrt(dSq);
          }
        }
      }
      return bestDist;
    }

    for (let s = 0; s < numSegs; s++) {
      const i0 = s * 2;
      const ax = pts[i0];
      const az = pts[i0 + 1];
      const vx = pts[i0 + 2] - ax;
      const vz = pts[i0 + 3] - az;
      const lenSq = vx * vx + vz * vz;
      let cx = ax;
      let cz = az;
      if (lenSq > 0.0001) {
        let u = ((px - ax) * vx + (pz - az) * vz) / lenSq;
        if (u < 0) u = 0;
        else if (u > 1) u = 1;
        cx = ax + vx * u;
        cz = az + vz * u;
      }
      const dx = px - cx;
      const dz = pz - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
      }
    }
    return Math.sqrt(bestDistSq);
  }

  const vx = r.bx - r.ax;
  const vz = r.bz - r.az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1) return Infinity;
  const tRaw = ((px - r.ax) * vx + (pz - r.az) * vz) / lenSq;
  if (tRaw < 0.015 || tRaw > 0.985) return Infinity;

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
