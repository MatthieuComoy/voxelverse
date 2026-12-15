import { SEA_LEVEL } from '../constants';
import {
  AchievementId,
  AchievementProgressEntry,
  AchievementSnapshot,
  AchievementUnlockEvent,
  BiomeId,
  LandmarkDescriptor,
} from '../types';
import { ACHIEVEMENT_CATALOG, getAchievementDef } from './achievementCatalog';

interface PersistedAchievementState {
  version: 1;
  unlocked: Partial<Record<AchievementId, { at: number; placeName?: string | null }>>;
  highestAltitude: number;
  deepestCaveDepth: number;
  lowestCaveY: number | null;
  caveSectors: string[];
  biomeWonders: string[];
  legendaryClasses: string[];
  alpineWaterFound: boolean;
}

export interface ExplorerPositionSample {
  x: number;
  y: number;
  z: number;
  surfaceY: number;
  biome: BiomeId;
  isInCave: boolean;
  alpineLakeFactor: number;
  waterfallFactor: number;
}

type LegendaryClass =
  | 'ruins'
  | 'shrine'
  | 'lighthouse'
  | 'observatory'
  | 'stone_circle'
  | 'capital'
  | 'castle'
  | 'biome_poi';

const STORAGE_PREFIX = 'voxelverse_achievements_v1_';

function createEmptyState(): PersistedAchievementState {
  return {
    version: 1,
    unlocked: {},
    highestAltitude: 0,
    deepestCaveDepth: 0,
    lowestCaveY: null,
    caveSectors: [],
    biomeWonders: [],
    legendaryClasses: [],
    alpineWaterFound: false,
  };
}

function classifyLegendaryLandmark(lm: LandmarkDescriptor): LegendaryClass | null {
  if (lm.kind === 'ruins') return 'ruins';
  if (lm.kind === 'shrine') return 'shrine';
  if (lm.kind === 'lighthouse') return 'lighthouse';
  if (lm.kind === 'observatory') return 'observatory';
  if (lm.kind === 'stone_circle') return 'stone_circle';
  if (lm.kind === 'castle') return 'castle';
  if (lm.kind === 'biome_poi') return 'biome_poi';
  if (lm.kind === 'city' && lm.tier === 'capital') return 'capital';
  return null;
}

export class AchievementSystem {
  private seed: number;
  private state: PersistedAchievementState = createEmptyState();

  constructor(seed: number) {
    this.seed = seed;
    this.loadForSeed(seed);
  }

  private getStorageKey(seed: number): string {
    return `${STORAGE_PREFIX}${seed}`;
  }

  public loadForSeed(seed: number): void {
    this.seed = seed;
    this.state = createEmptyState();
    try {
      const raw = localStorage.getItem(this.getStorageKey(seed));
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedAchievementState>;
      if (!parsed || typeof parsed !== 'object') return;
      this.state = {
        version: 1,
        unlocked: parsed.unlocked && typeof parsed.unlocked === 'object' ? parsed.unlocked : {},
        highestAltitude:
          typeof parsed.highestAltitude === 'number' && Number.isFinite(parsed.highestAltitude)
            ? parsed.highestAltitude
            : 0,
        deepestCaveDepth:
          typeof parsed.deepestCaveDepth === 'number' && Number.isFinite(parsed.deepestCaveDepth)
            ? parsed.deepestCaveDepth
            : 0,
        lowestCaveY:
          typeof parsed.lowestCaveY === 'number' && Number.isFinite(parsed.lowestCaveY)
            ? parsed.lowestCaveY
            : null,
        caveSectors: Array.isArray(parsed.caveSectors)
          ? parsed.caveSectors.filter((s): s is string => typeof s === 'string')
          : [],
        biomeWonders: Array.isArray(parsed.biomeWonders)
          ? parsed.biomeWonders.filter((s): s is string => typeof s === 'string')
          : [],
        legendaryClasses: Array.isArray(parsed.legendaryClasses)
          ? parsed.legendaryClasses.filter((s): s is string => typeof s === 'string')
          : [],
        alpineWaterFound: Boolean(parsed.alpineWaterFound),
      };
    } catch {
      // Ignore storage access errors
    }
  }

  private save(): void {
    try {
      localStorage.setItem(this.getStorageKey(this.seed), JSON.stringify(this.state));
    } catch {
      // Ignore storage access errors
    }
  }

  public isUnlocked(id: AchievementId): boolean {
    return Boolean(this.state.unlocked[id]);
  }

  private tryUnlock(
    id: AchievementId,
    events: AchievementUnlockEvent[],
    discoveredPlaceName?: string | null
  ): boolean {
    if (this.state.unlocked[id]) return false;
    const def = getAchievementDef(id);
    this.state.unlocked[id] = {
      at: Date.now(),
      placeName: discoveredPlaceName ?? null,
    };
    events.push({
      definition: def,
      discoveredPlaceName: discoveredPlaceName ?? null,
      rewardGold: def.rewardGold,
    });
    return true;
  }

  /**
   * Evaluate explorer position for Alpine Peaks & Deep Caves achievements.
   * Returns any newly unlocked badges (empty array when nothing changed).
   */
  public recordPosition(sample: ExplorerPositionSample): AchievementUnlockEvent[] {
    const events: AchievementUnlockEvent[] = [];
    let dirty = false;

    const altitude = Math.max(0, Math.round(sample.y));
    if (altitude > this.state.highestAltitude) {
      this.state.highestAltitude = altitude;
      dirty = true;
    }

    // Alpine peaks thresholds
    if (sample.biome === BiomeId.ALPINE_PEAKS || altitude >= 84) {
      if (altitude >= 84 && this.tryUnlock('snowline_climber', events)) dirty = true;
      if (altitude >= 112 && this.tryUnlock('cloudpiercer_summit', events)) dirty = true;
      if (altitude >= 130 && this.tryUnlock('roof_of_the_world', events)) dirty = true;
    }

    // High-altitude alpine lake or cascading mountain waterfall
    const nearAlpineHydro =
      (sample.alpineLakeFactor >= 0.16 && sample.y >= SEA_LEVEL + 16) ||
      (sample.waterfallFactor >= 0.14 && sample.y >= SEA_LEVEL + 10);
    if (nearAlpineHydro && !this.state.alpineWaterFound) {
      this.state.alpineWaterFound = true;
      dirty = true;
      if (this.tryUnlock('glacial_waters', events)) dirty = true;
    }

    // Deep cave exploration thresholds
    if (sample.isInCave) {
      if (this.tryUnlock('first_grotto', events)) dirty = true;

      const depth = Math.max(0, Math.round(sample.surfaceY - sample.y));
      if (depth > this.state.deepestCaveDepth) {
        this.state.deepestCaveDepth = depth;
        dirty = true;
      }
      if (this.state.lowestCaveY === null || altitude < this.state.lowestCaveY) {
        this.state.lowestCaveY = altitude;
        dirty = true;
      }

      if (depth >= 18 && this.tryUnlock('subterranean_delver', events)) {
        dirty = true;
      }
      if (depth >= 22 && sample.y <= SEA_LEVEL - 4) {
        if (this.tryUnlock('abyssal_heart', events)) dirty = true;
      }

      // Quantize cave locations to 80m sectors so each distinct cave system counts once
      const sectorKey = `${Math.floor(sample.x / 80)}_${Math.floor(sample.z / 80)}`;
      if (!this.state.caveSectors.includes(sectorKey)) {
        this.state.caveSectors.push(sectorKey);
        dirty = true;
        if (this.state.caveSectors.length >= 3) {
          this.tryUnlock('cavern_cartographer', events);
        }
      }
    }

    if (dirty) {
      this.save();
    }
    return events;
  }

  /**
   * Evaluate a newly discovered landmark for Legendary World Landmark badges.
   */
  public recordLandmark(lm: LandmarkDescriptor): AchievementUnlockEvent[] {
    const events: AchievementUnlockEvent[] = [];
    let dirty = false;

    const legClass = classifyLegendaryLandmark(lm);
    if (legClass && !this.state.legendaryClasses.includes(legClass)) {
      this.state.legendaryClasses.push(legClass);
      dirty = true;
    }

    if (lm.kind === 'ruins' || lm.kind === 'shrine') {
      if (this.tryUnlock('ancient_seeker', events, lm.name)) dirty = true;
    }
    if (lm.kind === 'lighthouse') {
      if (this.tryUnlock('beacon_watcher', events, lm.name)) dirty = true;
    }
    if (lm.kind === 'observatory') {
      if (this.tryUnlock('star_gazer', events, lm.name)) dirty = true;
    }
    if (lm.kind === 'stone_circle') {
      if (this.tryUnlock('megalith_walker', events, lm.name)) dirty = true;
    }

    if (lm.kind === 'biome_poi') {
      const wonderKey = lm.poiSubtype ? `${lm.poiSubtype}:${lm.id}` : lm.id;
      if (!this.state.biomeWonders.includes(wonderKey)) {
        this.state.biomeWonders.push(wonderKey);
        dirty = true;
      }
      if (this.state.biomeWonders.length >= 4) {
        if (this.tryUnlock('biome_wonder_collector', events, lm.name)) dirty = true;
      }
    }

    if (this.state.legendaryClasses.length >= 4) {
      if (this.tryUnlock('legendary_chronicler', events, lm.name)) dirty = true;
    }

    if (dirty) {
      this.save();
    }
    return events;
  }

  private getCurrentValueFor(id: AchievementId): number {
    switch (id) {
      case 'snowline_climber':
      case 'cloudpiercer_summit':
      case 'roof_of_the_world':
        return this.state.highestAltitude;
      case 'glacial_waters':
        return this.state.alpineWaterFound ? 1 : 0;
      case 'first_grotto':
        return this.state.caveSectors.length > 0 || this.isUnlocked('first_grotto') ? 1 : 0;
      case 'subterranean_delver':
      case 'abyssal_heart':
        return this.state.deepestCaveDepth;
      case 'cavern_cartographer':
        return this.state.caveSectors.length;
      case 'ancient_seeker':
        return this.isUnlocked('ancient_seeker') ? 1 : 0;
      case 'beacon_watcher':
        return this.isUnlocked('beacon_watcher') ? 1 : 0;
      case 'star_gazer':
        return this.isUnlocked('star_gazer') ? 1 : 0;
      case 'megalith_walker':
        return this.isUnlocked('megalith_walker') ? 1 : 0;
      case 'biome_wonder_collector':
        return this.state.biomeWonders.length;
      case 'legendary_chronicler':
        return this.state.legendaryClasses.length;
    }
  }

  public getSnapshot(): AchievementSnapshot {
    const entries: AchievementProgressEntry[] = ACHIEVEMENT_CATALOG.map((def) => {
      const unlockedMeta = this.state.unlocked[def.id];
      const unlocked = Boolean(unlockedMeta);
      const rawCurrent = this.getCurrentValueFor(def.id);
      return {
        id: def.id,
        unlocked,
        unlockedAt: unlockedMeta?.at ?? null,
        currentValue: unlocked ? Math.max(def.targetValue, rawCurrent) : Math.min(def.targetValue, rawCurrent),
        targetValue: def.targetValue,
        discoveredPlaceName: unlockedMeta?.placeName ?? null,
      };
    });

    const unlockedCount = entries.filter((e) => e.unlocked).length;
    return {
      entries,
      unlockedCount,
      totalCount: entries.length,
      stats: {
        highestAltitude: this.state.highestAltitude,
        deepestCaveDepth: this.state.deepestCaveDepth,
        lowestCaveY: this.state.lowestCaveY,
        caveSectorsVisited: this.state.caveSectors.length,
        biomeWondersDiscovered: this.state.biomeWonders.length,
        legendaryClassesDiscovered: this.state.legendaryClasses.length,
      },
    };
  }
}
