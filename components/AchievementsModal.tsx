import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Coins, Lock, X } from 'lucide-react';
import {
  ACHIEVEMENT_CATALOG,
  getLocalizedAchievementDesc,
  getLocalizedAchievementHint,
  getLocalizedAchievementTitle,
} from '../engine/achievementCatalog';
import { Language, UI_STRINGS } from '../i18n';
import {
  AchievementCategory,
  AchievementDefinition,
  AchievementSnapshot,
  AchievementTier,
} from '../types';
import { AchievementBadgeEmblem } from './AchievementBadgeEmblem';

interface AchievementsModalProps {
  lang: Language;
  snapshot: AchievementSnapshot;
  onClose: () => void;
  onUiSound: (kind: 'open' | 'close' | 'tap', pitchMult?: number) => void;
}

type CategoryFilter = 'all' | AchievementCategory;

function getExplorerRankLabel(unlocked: number, lang: Language): string {
  const s = UI_STRINGS[lang];
  if (unlocked >= 11) return s.badgeRankLegend;
  if (unlocked >= 6) return s.badgeRankCartographer;
  if (unlocked >= 2) return s.badgeRankPathfinder;
  return s.badgeRankNovice;
}

function getTierLabel(tier: AchievementTier, lang: Language): string {
  const s = UI_STRINGS[lang];
  if (tier === 'gold') return s.badgeTierGold;
  if (tier === 'silver') return s.badgeTierSilver;
  return s.badgeTierBronze;
}

function getCategoryLabel(cat: AchievementCategory, lang: Language): string {
  const s = UI_STRINGS[lang];
  if (cat === 'alpine') return s.badgesAlpineTab;
  if (cat === 'caves') return s.badgesCavesTab;
  return s.badgesLandmarksTab;
}

export const AchievementsModal: React.FC<AchievementsModalProps> = ({
  lang,
  snapshot,
  onClose,
  onUiSound,
}) => {
  const s = UI_STRINGS[lang];
  const [filter, setFilter] = useState<CategoryFilter>('all');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        onUiSound('close');
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onUiSound]);

  const entryMap = useMemo(() => {
    const map = new Map(snapshot.entries.map((e) => [e.id, e]));
    return map;
  }, [snapshot.entries]);

  const filteredDefs = useMemo(() => {
    const base =
      filter === 'all'
        ? [...ACHIEVEMENT_CATALOG]
        : ACHIEVEMENT_CATALOG.filter((a) => a.category === filter);
    // Show unlocked achievements first within each view so newly earned medals shine immediately
    return base.sort((a, b) => {
      const ea = entryMap.get(a.id);
      const eb = entryMap.get(b.id);
      const ua = ea?.unlocked ? 1 : 0;
      const ub = eb?.unlocked ? 1 : 0;
      if (ua !== ub) return ub - ua;
      return 0;
    });
  }, [filter, entryMap]);

  const categoryCounts = useMemo(() => {
    const countCat = (cat: AchievementCategory) => {
      const items = ACHIEVEMENT_CATALOG.filter((a) => a.category === cat);
      const done = items.filter((a) => entryMap.get(a.id)?.unlocked).length;
      return { done, total: items.length };
    };
    return {
      alpine: countCat('alpine'),
      caves: countCat('caves'),
      landmarks: countCat('landmarks'),
    };
  }, [entryMap]);

  const overallPct =
    snapshot.totalCount > 0
      ? Math.round((snapshot.unlockedCount / snapshot.totalCount) * 100)
      : 0;
  const rankLabel = getExplorerRankLabel(snapshot.unlockedCount, lang);

  const renderBadgeCard = (def: AchievementDefinition) => {
    const entry = entryMap.get(def.id);
    const unlocked = Boolean(entry?.unlocked);
    const current = entry?.currentValue ?? 0;
    const target = def.targetValue;
    const pct = Math.max(0, Math.min(100, Math.round((current / Math.max(1, target)) * 100)));
    const unit = lang === 'fr' ? (def.unitFr ?? '') : (def.unitEn ?? '');
    const tierLabel = getTierLabel(def.tier, lang);
    const catLabel = getCategoryLabel(def.category, lang);

    const tierTextColor =
      def.tier === 'gold'
        ? 'text-[#a86910]'
        : def.tier === 'silver'
          ? 'text-[#4e657a]'
          : 'text-[#96582a]';

    return (
      <div
        key={def.id}
        className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors ${
          unlocked
            ? def.tier === 'gold'
              ? 'border-[#dfc48a] bg-[#fdf7e7]'
              : 'border-[#c8decb] bg-[#f4faf6]'
            : 'border-[#e8dfc9] bg-[#fffdf7]'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <AchievementBadgeEmblem
            emblem={def.emblem}
            category={def.category}
            tier={def.tier}
            unlocked={unlocked}
            size={54}
            className="shrink-0"
          />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] font-semibold">
              <span className={tierTextColor}>{tierLabel}</span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#766654]">{catLabel}</span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[#a86910]">
                <Coins className="h-3 w-3 text-[#d4911d]" />
                +{def.rewardGold}
              </span>
            </div>

            <h3 className="font-display mt-0.5 text-[18px] font-semibold leading-snug text-[#3b2f23]">
              {getLocalizedAchievementTitle(def, lang)}
            </h3>

            <p className="mt-1 text-[12.5px] leading-relaxed text-[#5c4d3c]">
              {getLocalizedAchievementDesc(def, lang)}
            </p>
          </div>
        </div>

        {/* Bottom Status or Live Progress Meter */}
        <div className="border-t border-[#ece3cf] pt-2.5">
          {unlocked ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#2f7a4f]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{s.badgeUnlockedLabel}</span>
              </span>
              {entry?.discoveredPlaceName && (
                <span className="truncate text-[11.5px] font-medium text-[#6b5c4a]">
                  {s.badgeDiscoveredAtLabel(entry.discoveredPlaceName)}
                </span>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="inline-flex items-center gap-1 font-medium text-[#8a7966]">
                  <Lock className="h-3 w-3 shrink-0" />
                  <span>{s.badgeLockedLabel}</span>
                </span>
                {target > 1 && (
                  <span className="font-mono-tabular font-semibold text-[#5c4d3c]">
                    {current}
                    {unit} / {target}
                    {unit}
                  </span>
                )}
              </div>
              {target > 1 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ece2cc]">
                  <div
                    className="h-full rounded-full bg-[#4e9f6e] transition-[width] duration-300"
                    style={{ width: `${Math.max(current > 0 ? 6 : 0, pct)}%` }}
                  />
                </div>
              )}
              <p className="text-[11.5px] leading-snug text-[#7c6c5a]">
                {getLocalizedAchievementHint(def, lang)}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  };

  const filterTabs: Array<{ id: CategoryFilter; label: string; count: string }> = [
    {
      id: 'all',
      label: s.badgesAllTab,
      count: `${snapshot.unlockedCount}/${snapshot.totalCount}`,
    },
    {
      id: 'alpine',
      label: s.badgesAlpineTab,
      count: `${categoryCounts.alpine.done}/${categoryCounts.alpine.total}`,
    },
    {
      id: 'caves',
      label: s.badgesCavesTab,
      count: `${categoryCounts.caves.done}/${categoryCounts.caves.total}`,
    },
    {
      id: 'landmarks',
      label: s.badgesLandmarksTab,
      count: `${categoryCounts.landmarks.done}/${categoryCounts.landmarks.total}`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(28, 22, 16, 0.44)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onUiSound('close');
          onClose();
        }
      }}
    >
      <div className="ac-paper ac-pop-up flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8dfc9] bg-[#f7f1e3] px-6 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#e3c283] bg-[#fbf2dc] text-[#b86d1f]">
              <Award className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-2xl font-semibold tracking-tight text-[#3b2f23]">
                {s.badgesTitle}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#766654]">
                <span className="font-semibold text-[#3b8257]">{rankLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular font-semibold text-[#3b2f23]">
                  {snapshot.unlockedCount} / {snapshot.totalCount}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{overallPct}%</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onUiSound('close');
              onClose();
            }}
            aria-label={s.closeMenuAria}
            className="ac-pressable flex h-8 w-8 items-center justify-center rounded-full bg-[#eae0ca] text-[#5c4d3c] hover:bg-[#dfd2b6] hover:text-[#3b2f23] shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Expedition Records + Category Filter Strip */}
        <div className="border-b border-[#eee5d2] bg-[#fcf8ee] px-6 py-3 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#6b5c4a]">
              <span>
                {s.badgeRecordPeakLabel}:{' '}
                <strong className="font-mono-tabular font-semibold text-[#3b2f23]">
                  {snapshot.stats.highestAltitude} m
                </strong>
              </span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span>
                {s.badgeRecordCaveLabel}:{' '}
                <strong className="font-mono-tabular font-semibold text-[#3b2f23]">
                  {snapshot.stats.deepestCaveDepth} m
                </strong>
              </span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span>
                {s.badgeRecordWondersLabel}:{' '}
                <strong className="font-mono-tabular font-semibold text-[#3b2f23]">
                  {snapshot.stats.biomeWondersDiscovered}
                </strong>
              </span>
            </div>

            <div className="h-2 w-28 overflow-hidden rounded-full bg-[#e8dec7] shrink-0">
              <div
                className="h-full rounded-full bg-[#d4911d] transition-[width] duration-300"
                style={{ width: `${overallPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#efe6d2] p-1">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    onUiSound('tap', active ? 0.96 : 1.06);
                    setFilter(tab.id);
                  }}
                  className={`ac-pressable flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#4e9f6e] text-[#fffdf7]'
                      : 'text-[#5c4d3c] hover:text-[#3b2f23]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      active ? 'text-[#e5f5eb]' : 'text-[#8c7b67]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Badge Medallions Grid */}
        <div className="ac-scroll flex-1 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {filteredDefs.map(renderBadgeCard)}
          </div>
        </div>

        {/* Quiet Footer Hint */}
        <div className="flex items-center justify-between gap-3 border-t border-[#e8dfc9] bg-[#f7f1e3] px-6 py-3 text-[12px] text-[#766654] shrink-0">
          <span>{s.badgeFooterHint}</span>
          <span className="font-mono-tabular text-[11.5px] font-semibold text-[#5c4d3c] whitespace-nowrap">
            {snapshot.unlockedCount} / {snapshot.totalCount}
          </span>
        </div>
      </div>
    </div>
  );
};
