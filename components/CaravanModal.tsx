import React, { useEffect } from 'react';
import {
  ArrowRight,
  Clock,
  Coins,
  Compass,
  Crown,
  MapPin,
  Route,
  X,
} from 'lucide-react';
import { Language, translateBiome, translateCardinal, UI_STRINGS } from '../i18n';
import { CaravanDestination, CaravanStationContext } from '../types';
import { KingdomCrest } from './KingdomCrest';

interface CaravanModalProps {
  lang: Language;
  context: CaravanStationContext;
  playerGold?: number;
  onStartJourney: (originLandmarkId: string, destLandmarkId: string) => void;
  onClose: () => void;
  onUiSound: (kind: 'open' | 'close' | 'tap', pitchMult?: number) => void;
}

function bearingToCardinalCode(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function formatDuration(seconds: number, lang: Language): string {
  if (seconds < 60) {
    return `~${seconds} s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (secs < 5) {
    return lang === 'fr' ? `~${mins} min` : `~${mins}m`;
  }
  return lang === 'fr' ? `~${mins} min ${secs} s` : `~${mins}m ${secs}s`;
}

export const CaravanModal: React.FC<CaravanModalProps> = ({
  lang,
  context,
  playerGold,
  onStartJourney,
  onClose,
  onUiSound,
}) => {
  const s = UI_STRINGS[lang];
  const effectiveGold = playerGold ?? context.playerGold;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const capitalDest = context.destinations.find((d) => d.isCapital) ?? null;
  const townDests = context.destinations.filter((d) => !d.isCapital);

  const renderDestinationRow = (dest: CaravanDestination, highlightCapital: boolean) => {
    const cardinal = translateCardinal(bearingToCardinalCode(dest.bearingDeg), lang);
    const biomeLabel = translateBiome(dest.biome, lang);
    const canAfford = effectiveGold >= dest.fareGold;
    return (
      <div
        key={dest.landmarkId}
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 transition-colors ${
          highlightCapital
            ? 'border-[#dfc896] bg-[#faf2df]'
            : 'border-[#e8dfc9] bg-[#fffdf7] hover:bg-[#faf5e8]'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            {highlightCapital ? (
              <Crown className="h-4 w-4 shrink-0 text-[#c47a1c]" />
            ) : (
              <MapPin className="h-4 w-4 shrink-0 text-[#4e9f6e]" />
            )}
            <h4 className="font-display truncate text-lg font-semibold tracking-tight text-[#3b2f23]">
              {dest.name}
            </h4>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#6b5c4a]">
            <span className={highlightCapital ? 'font-semibold text-[#a86214]' : 'font-medium text-[#3b8257]'}>
              {dest.subtitle}
            </span>
            <span className="text-[#b5a790]" aria-hidden="true">
              ·
            </span>
            <span>{biomeLabel}</span>
            <span className="text-[#b5a790]" aria-hidden="true">
              ·
            </span>
            <span>{dest.hasRoyalRoad ? s.caravanRoyalRoad : s.caravanOverlandTrail}</span>
            <span className="text-[#b5a790]" aria-hidden="true">
              ·
            </span>
            <span className={dest.discovered ? 'text-[#5b6f5e]' : 'text-[#8c7a66]'}>
              {dest.discovered ? s.caravanDiscovered : s.caravanUncharted}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 text-[12px] text-[#5c4d3c] font-mono-tabular">
            <span className="inline-flex items-center gap-1">
              <Compass className="h-3.5 w-3.5 text-[#8c7a66]" />
              {dest.distanceMeters} m {cardinal}
            </span>
            <span className="text-[#b5a790]" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[#3b2f23]">
              <Clock className="h-3.5 w-3.5 text-[#c47a1c]" />
              {formatDuration(dest.estimatedSeconds, lang)}
            </span>
            <span className="text-[#b5a790]" aria-hidden="true">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                canAfford ? 'text-[#a86910]' : 'text-[#b54d32]'
              }`}
            >
              <Coins
                className={`h-3.5 w-3.5 ${canAfford ? 'text-[#d4911d]' : 'text-[#b54d32]'}`}
              />
              {s.caravanFareLabel(dest.fareGold)}
            </span>
          </div>

          <button
            type="button"
            disabled={!canAfford}
            onClick={() => {
              if (!canAfford) return;
              onUiSound('tap', 1.08);
              onStartJourney(context.originLandmarkId, dest.landmarkId);
            }}
            className={`ac-pressable inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e] ${
              !canAfford
                ? 'bg-[#e7decb] text-[#8d7d69] cursor-not-allowed'
                : highlightCapital
                  ? 'bg-[#c87228] text-[#fffdf7] hover:bg-[#b5631e] cursor-pointer'
                  : 'bg-[#4e9f6e] text-[#fffdf7] hover:bg-[#3f8b5d] cursor-pointer'
            }`}
          >
            <span>{canAfford ? s.caravanBoardBtn : s.caravanNotEnoughGold}</span>
            {canAfford && <ArrowRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(28, 22, 16, 0.44)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ac-paper ac-pop-up flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl">
        {/* Header: Kingdom Crest & Town Outskirts Station */}
        <div className="flex items-center justify-between gap-4 border-b border-[#e8dfc9] bg-[#f7f1e3] px-6 py-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <KingdomCrest crest={context.kingdom} size={36} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-[#b86d1f]">
                <Route className="h-3.5 w-3.5 shrink-0" />
                <span>{s.caravanStationSubtitle}</span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#3b8257]">{context.kingdom.name}</span>
              </div>
              <h2 className="font-display truncate text-2xl sm:text-3xl font-semibold tracking-tight text-[#3b2f23]">
                {context.originName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5 font-mono-tabular text-[13px] font-semibold text-[#a86910]">
              <Coins className="h-4 w-4 text-[#d4911d]" />
              <span>{s.goldCoinsLabel(effectiveGold)}</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={s.closeMenuAria}
              className="ac-pressable flex h-9 w-9 items-center justify-center rounded-full text-[#766654] hover:bg-[#e8dec7] hover:text-[#3b2f23] shrink-0 cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Quiet Metadata Line (Master & Draft Animal + Pace & Fare Info) */}
        <div className="border-b border-[#eee5d2] bg-[#fcf8ee] px-6 py-2.5 text-[12.5px] text-[#6b5c4a] shrink-0">
          <div className="font-medium text-[#3b2f23]">
            {s.caravanMasterLine(context.masterName, context.draftAnimalLabel)}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#7c6c5a]">
            <span>{s.caravanPaceNote}</span>
            <span className="text-[#b5a790]" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-[#a86910]">{s.caravanFareHint}</span>
          </div>
        </div>

        {/* Destinations List */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {context.destinations.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#766654]">{s.caravanNoRoutes}</p>
          ) : (
            <>
              {capitalDest && (
                <section className="space-y-2.5">
                  <h3 className="text-[12px] font-semibold tracking-wide text-[#a86214]">
                    {s.caravanCapitalSection}
                  </h3>
                  {renderDestinationRow(capitalDest, true)}
                </section>
              )}

              {townDests.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-[12px] font-semibold tracking-wide text-[#5c4d3c]">
                    {s.caravanNearbySection}
                  </h3>
                  <div className="space-y-2.5">
                    {townDests.map((dest) => renderDestinationRow(dest, false))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
