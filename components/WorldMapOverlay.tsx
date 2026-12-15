import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Building2,
  Castle,
  CheckCircle2,
  Compass,
  Crosshair,
  Crown,
  Fish,
  Flag,
  Flame,
  Gem,
  Hammer,
  HelpCircle,
  Home,
  Landmark,
  Minus,
  Navigation2,
  Package,
  Plus,
  Shield,
  Sparkles,
  Star,
  Sun,
  Trees,
  Wheat,
  X,
} from 'lucide-react';
import {
  ECONOMY_SHORT_LABELS,
  Language,
  translateBiome,
  UI_STRINGS,
} from '../i18n';
import {
  BiomePoiCategory,
  EconomyType,
  MapOverlaySnapshot,
  ProjectedMapMarker,
  ProjectedQuestPin,
  SettlementTier,
} from '../types';
import { KingdomCrest } from './KingdomCrest';

interface WorldMapOverlayProps {
  lang: Language;
  snapshot: MapOverlaySnapshot;
  discoveredCount: number;
  onClose: () => void;
  onCenterPlayer: () => void;
  onPanTo: (x: number, z: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleBorders: () => void;
  onUiSound: (kind: 'open' | 'close' | 'tap', pitchMult?: number) => void;
}

function getTierIcon(
  tier: SettlementTier,
  economy: EconomyType,
  poiCategory?: BiomePoiCategory
): React.ComponentType<{ className?: string }> {
  if (tier === 'capital') return Crown;
  if (tier === 'city') {
    return economy === 'maritime_trade' || economy === 'maritime_fishing' ? Anchor : Building2;
  }
  if (tier === 'castle') return Castle;
  if (tier === 'farm') return Wheat;
  if (tier === 'lighthouse') return Flame;
  if (tier === 'observatory') return Sparkles;
  if (tier === 'shrine') return Trees;
  if (tier === 'stone_circle') return Sun;
  if (tier === 'ruins') return Landmark;
  if (tier === 'biome_poi') {
    switch (poiCategory) {
      case 'monument':
        return Landmark;
      case 'nature':
        return Trees;
      case 'camp':
        return Flame;
      case 'sacred':
        return Sparkles;
      case 'craft':
        return Hammer;
      case 'ruin':
      default:
        return Compass;
    }
  }
  if (economy === 'maritime_fishing' || economy === 'maritime_trade') return Anchor;
  return Home;
}

function getEconomyMeta(
  economy: EconomyType,
  lang: Language
): {
  icon: React.ComponentType<{ className?: string }>;
  shortLabel: string;
  textClass: string;
} {
  const shortLabel = ECONOMY_SHORT_LABELS[lang][economy];
  switch (economy) {
    case 'maritime_fishing':
      return { icon: Fish, shortLabel, textClass: 'text-[#2b7a9e]' };
    case 'maritime_trade':
      return { icon: Anchor, shortLabel, textClass: 'text-[#26748c]' };
    case 'breadbasket_grain':
      return { icon: Wheat, shortLabel, textClass: 'text-[#b56c18]' };
    case 'timber_craft':
      return { icon: Trees, shortLabel, textClass: 'text-[#347c50]' };
    case 'highland_forge':
      return { icon: Hammer, shortLabel, textClass: 'text-[#b35327]' };
    case 'royal_trade':
      return { icon: Crown, shortLabel, textClass: 'text-[#a36c11]' };
    case 'frontier_defense':
      return { icon: Shield, shortLabel, textClass: 'text-[#a63d4a]' };
    case 'coastal_beacon':
      return { icon: Flame, shortLabel, textClass: 'text-[#c96a21]' };
    case 'star_observatory':
      return { icon: Sparkles, shortLabel, textClass: 'text-[#5558a8]' };
    case 'sacred_grove':
      return { icon: Trees, shortLabel, textClass: 'text-[#b3495d]' };
    case 'megalith_mystery':
      return { icon: Sun, shortLabel, textClass: 'text-[#2b7a78]' };
    case 'biome_wonder':
      return { icon: Compass, shortLabel, textClass: 'text-[#b8621b]' };
    case 'ancient_relic':
    default:
      return { icon: Sparkles, shortLabel, textClass: 'text-[#2b7a78]' };
  }
}

const MarkerPin: React.FC<{
  lang: Language;
  marker: ProjectedMapMarker;
  isSelected: boolean;
  compact: boolean;
  onSelect: (marker: ProjectedMapMarker) => void;
}> = ({ lang, marker, isSelected, compact, onSelect }) => {
  const s = UI_STRINGS[lang];
  const TierIcon = getTierIcon(marker.tier, marker.economy, marker.poiCategory);
  const econ = getEconomyMeta(marker.economy, lang);
  const EconIcon = econ.icon;

  if (!marker.discovered) {
    return (
      <button
        type="button"
        onClick={() => onSelect(marker)}
        title={s.unexploredTooltip(marker.distanceFromPlayer)}
        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 group flex flex-col items-center focus:outline-none cursor-pointer"
        style={{
          left: `${marker.screenX}px`,
          top: `${marker.screenY}px`,
        }}
      >
        <span
          className="flex h-7 w-7 items-center justify-center rounded-full text-[#5c4d3c] shadow-md transition-transform group-hover:scale-110"
          style={{
            backgroundColor: 'rgba(250, 246, 236, 0.94)',
            border: '2px solid rgba(255, 255, 255, 0.95)',
          }}
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </span>
        <span className="ac-paper mt-1 rounded-lg px-2 py-0.5 text-[10px] font-medium text-[#5c4d3c] opacity-0 transition-opacity group-hover:opacity-100 whitespace-nowrap">
          {s.unexplored} · {marker.distanceFromPlayer}m
        </span>
      </button>
    );
  }

  const isCapital = marker.tier === 'capital';
  const isDiscoverySite =
    marker.kind === 'ruins' ||
    marker.kind === 'lighthouse' ||
    marker.kind === 'observatory' ||
    marker.kind === 'shrine' ||
    marker.kind === 'stone_circle' ||
    marker.kind === 'biome_poi';
  const accentColor =
    marker.kind === 'biome_poi'
      ? marker.poiCategory === 'nature'
        ? '#3b8c5a'
        : marker.poiCategory === 'sacred'
          ? '#a85586'
          : marker.poiCategory === 'camp'
            ? '#c96f28'
            : marker.poiCategory === 'craft'
              ? '#8f5d32'
              : '#c98a24'
      : marker.kind === 'lighthouse'
        ? '#d47c2a'
        : marker.kind === 'observatory'
          ? '#5b5ea8'
          : marker.kind === 'shrine'
            ? '#c4576a'
            : isDiscoverySite
              ? '#4a97b8'
              : marker.kingdomPrimaryHex;

  return (
    <button
      type="button"
      onClick={() => onSelect(marker)}
      title={s.markerTooltip(
        marker.name,
        marker.subtitle,
        marker.economyLabel,
        marker.distanceFromPlayer
      )}
      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 group flex flex-col items-center focus:outline-none cursor-pointer"
      style={{
        left: `${marker.screenX}px`,
        top: `${marker.screenY}px`,
      }}
    >
      <span
        className={`flex items-center gap-1.5 rounded-xl font-semibold text-[#3b2f23] shadow-md transition-transform group-hover:scale-105 whitespace-nowrap ${
          compact ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-1 text-[11px]'
        } ${
          isSelected
            ? 'ring-2 ring-[#4e9f6e]'
            : compact && isCapital
              ? 'ring-1 ring-[#e39638]/70'
              : ''
        }`}
        style={{
          backgroundColor: 'rgba(250, 246, 236, 0.96)',
          border: `1.5px solid ${accentColor}`,
        }}
      >
        {!isDiscoverySite && (
          <span
            className="h-2.5 w-1.5 rounded-sm shrink-0"
            style={{ backgroundColor: marker.kingdomPrimaryHex }}
            aria-hidden="true"
          />
        )}
        <TierIcon
          className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} shrink-0 ${
            isCapital
              ? 'text-[#c97a16]'
              : isDiscoverySite
                ? econ.textClass
                : 'text-[#5c4d3c]'
          }`}
        />
        <span>{marker.name}</span>
        {!compact && (
          <>
            <span className="text-[#b5a790]" aria-hidden="true">
              ·
            </span>
            <span className={`flex items-center gap-1 text-[10px] font-semibold ${econ.textClass}`}>
              <EconIcon className="h-3 w-3 shrink-0" />
              <span>{econ.shortLabel}</span>
            </span>
            <span className="font-mono-tabular text-[10px] font-normal text-[#766654]">
              {marker.distanceFromPlayer}m
            </span>
          </>
        )}
      </span>
      <span
        className="mt-0.5 h-2 w-0.5 rounded-full"
        style={{ backgroundColor: accentColor }}
        aria-hidden="true"
      />
    </button>
  );
};

export const WorldMapOverlay: React.FC<WorldMapOverlayProps> = ({
  lang,
  snapshot,
  discoveredCount,
  onClose,
  onCenterPlayer,
  onPanTo,
  onZoomIn,
  onZoomOut,
  onToggleBorders,
  onUiSound,
}) => {
  const s = UI_STRINGS[lang];
  const [selectedMarker, setSelectedMarker] = useState<ProjectedMapMarker | null>(null);
  const playerDeg = (snapshot.playerHeadingScreenRad * 180) / Math.PI + 90;

  const activeSelection = useMemo(() => {
    if (!selectedMarker) return null;
    const live = snapshot.markers.find((m) => m.id === selectedMarker.id);
    return live ?? selectedMarker;
  }, [selectedMarker, snapshot.markers]);

  const handleSelectMarker = (marker: ProjectedMapMarker) => {
    onUiSound('tap', marker.discovered ? 1.08 : 0.92);
    onPanTo(marker.worldX, marker.worldZ);
    if (marker.discovered) {
      setSelectedMarker(marker);
    } else {
      setSelectedMarker(null);
    }
  };

  const isKingdomScale = snapshot.zoomLevel < 35;
  const compactPins = snapshot.zoomLevel < 42;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none">
      {/* Projected Explored Kingdom Crests & Realm Titles */}
      {snapshot.kingdoms.map((k) => (
        <div
          key={k.crest.id}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center text-center"
          style={{
            left: `${k.screenX}px`,
            top: `${k.screenY}px`,
          }}
        >
          <div className="flex items-center gap-2">
            <KingdomCrest
              crest={k.crest}
              size={isKingdomScale ? 30 : 24}
              className="drop-shadow-md"
            />
            <span
              className={`font-display font-semibold tracking-wide text-[#fffdf7] whitespace-nowrap ${
                isKingdomScale ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
              }`}
              style={{
                textShadow: '0 2px 12px rgba(34, 26, 18, 0.85), 0 1px 3px rgba(34, 26, 18, 0.92)',
              }}
            >
              {k.crest.name}
            </span>
          </div>
          <div
            className="mt-0.5 text-[10px] font-medium tracking-wider text-[#fdf2d6] whitespace-nowrap"
            style={{
              textShadow: '0 1px 6px rgba(34, 26, 18, 0.9)',
            }}
          >
            {k.motto}
          </div>
        </div>
      ))}

      {/* Projected Procedural Region Names floating softly over 3D landscape */}
      {snapshot.regions.map((region) => (
        <div
          key={region.id}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-center"
          style={{
            left: `${region.screenX}px`,
            top: `${region.screenY}px`,
          }}
        >
          <div
            className="font-display text-base sm:text-lg font-medium tracking-wide text-[#fffdf7]/90 whitespace-nowrap"
            style={{
              textShadow: '0 2px 10px rgba(24, 20, 16, 0.85), 0 1px 3px rgba(24, 20, 16, 0.92)',
            }}
          >
            {region.name}
          </div>
          <div
            className="text-[10px] font-medium tracking-wider text-[#fdf2d6]/85 whitespace-nowrap"
            style={{
              textShadow: '0 1px 6px rgba(24, 20, 16, 0.88)',
            }}
          >
            {translateBiome(region.biome, lang)}
          </div>
        </div>
      ))}

      {/* Projected Discovered & Nearby Undiscovered Landmark Markers */}
      {snapshot.markers.map((marker) => (
        <MarkerPin
          key={marker.id}
          lang={lang}
          marker={marker}
          isSelected={activeSelection?.id === marker.id}
          compact={compactPins}
          onSelect={handleSelectMarker}
        />
      ))}

      {/* Projected Active Quest & Bounty Rumor Pins (visible even over Fog of War) */}
      {snapshot.questPins.map((pin: ProjectedQuestPin) => {
        const isReady = pin.status === 'ready_to_turn_in';
        const PinIcon = isReady ? CheckCircle2 : Package;
        const borderCol = isReady ? '#4e9f6e' : '#e39638';
        return (
          <button
            key={`qpin_${pin.questId}`}
            type="button"
            onClick={() => {
              onUiSound('tap', 1.12);
              onPanTo(pin.worldX, pin.worldZ);
            }}
            title={`${pin.title} · ${pin.objectiveLabel} · ${pin.distanceFromPlayer}m`}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full group flex flex-col items-center focus:outline-none cursor-pointer"
            style={{
              left: `${pin.screenX}px`,
              top: `${pin.screenY}px`,
              zIndex: pin.isPinned ? 14 : 12,
            }}
          >
            <span
              className="flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-semibold shadow-lg transition-transform group-hover:scale-105 whitespace-nowrap"
              style={{
                backgroundColor: isReady ? '#eef8f1' : '#fff8e8',
                color: '#3b2f23',
                border: `2px solid ${borderCol}`,
              }}
            >
              <PinIcon
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: borderCol }}
              />
              {pin.isPinned && (
                <Star className="h-3 w-3 shrink-0 fill-[#e39638] text-[#e39638]" />
              )}
              <span className="max-w-[150px] truncate">{pin.title}</span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-[10px] font-medium text-[#766654]">
                {pin.distanceFromPlayer}m
              </span>
            </span>
            <span
              className="mt-0.5 text-[10px] font-medium text-[#fffdf7] whitespace-nowrap"
              style={{
                textShadow: '0 1px 6px rgba(24, 20, 16, 0.95)',
              }}
            >
              {pin.objectiveLabel}
            </span>
            <span
              className="mt-0.5 h-2.5 w-0.5 rounded-full"
              style={{ backgroundColor: borderCol }}
              aria-hidden="true"
            />
          </button>
        );
      })}

      {/* Projected Traveler Position & Directional Arrow */}
      {snapshot.playerVisible && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
          style={{
            left: `${snapshot.playerScreenX}px`,
            top: `${snapshot.playerScreenY}px`,
          }}
        >
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full shadow-lg"
            style={{
              backgroundColor: '#e39638',
              border: '2.5px solid #fffdf7',
            }}
          >
            <Navigation2
              className="h-3.5 w-3.5 text-[#fffdf7] fill-[#fffdf7]"
              style={{ transform: `rotate(${playerDeg}deg)` }}
            />
          </div>
          <span className="ac-paper mt-1 rounded-lg px-2 py-0.5 text-[10px] font-semibold text-[#3b2f23] whitespace-nowrap">
            {s.youLabel}
          </span>
        </div>
      )}

      {/* Top Bar: Cozy Cream Atlas Header + Circular Close Button */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-4 sm:p-5">
        <div className="ac-paper ac-pop-in pointer-events-auto flex items-center gap-3.5 rounded-2xl px-4 py-3">
          {snapshot.centerKingdom && <KingdomCrest crest={snapshot.centerKingdom} size={34} />}
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#4e9f6e]">
              <Compass className="h-3.5 w-3.5" />
              <span>
                {snapshot.centerKingdom ? snapshot.centerKingdom.name : s.worldAtlasTitle}
              </span>
            </div>
            <div className="font-display mt-0.5 text-2xl font-semibold tracking-tight text-[#3b2f23]">
              {snapshot.centerRegionName}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[12px] text-[#766654]">
              <span>{translateBiome(snapshot.centerBiome, lang)}</span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular">
                {snapshot.centerWorldX}, {snapshot.centerWorldZ}
              </span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span className="font-medium text-[#b86d1f]">
                {s.placesDiscovered(discoveredCount)}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title={s.returnToWorldTitle}
          className="ac-icon-btn pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <X className="h-4 w-4 text-[#766654]" />
          <span>{s.closeMap}</span>
        </button>
      </div>

      {/* Selected Discovered Location Gazetteer Card */}
      {activeSelection && (
        <div className="pointer-events-none absolute bottom-20 left-5 max-w-sm">
          <div className="ac-paper ac-pop-up pointer-events-auto rounded-2xl px-4 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-[#4e9f6e]">
                  {activeSelection.kind !== 'ruins' && (
                    <span
                      className="h-2.5 w-1.5 rounded-sm shrink-0"
                      style={{ backgroundColor: activeSelection.kingdomPrimaryHex }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">
                    {activeSelection.kind === 'ruins'
                      ? s.ancientRuins
                      : activeSelection.kingdomName}
                  </span>
                </div>
                <div className="font-display mt-0.5 text-xl font-semibold tracking-tight text-[#3b2f23]">
                  {activeSelection.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onUiSound('close');
                  setSelectedMarker(null);
                }}
                aria-label={s.closeNoteAria}
                className="ac-pressable flex h-7 w-7 items-center justify-center rounded-full text-[#766654] hover:bg-[#efe6d2] hover:text-[#3b2f23] shrink-0 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#766654]">
              <span>{activeSelection.subtitle}</span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular">
                {s.distanceAway(activeSelection.distanceFromPlayer)}
              </span>
            </div>
            <p className="mt-2 border-t border-[#e8dfc9] pt-2 text-[12.5px] leading-relaxed text-[#5c4d3c]">
              {activeSelection.description}
            </p>
          </div>
        </div>
      )}

      {/* Bottom Bar: Cozy Cream Map Navigation Controls */}
      <div className="absolute inset-x-0 bottom-0 flex justify-center p-4 sm:p-5">
        <div className="ac-paper ac-pop-up pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-full px-4 py-2">
          <button
            type="button"
            onClick={() => {
              onUiSound('tap', 1.1);
              onCenterPlayer();
            }}
            className="ac-pressable flex items-center gap-1.5 rounded-full bg-[#4e9f6e] px-3.5 py-1.5 text-[12px] font-semibold text-[#fffdf7] hover:bg-[#3b8257] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crosshair className="ac-wiggle-hover h-3.5 w-3.5" />
            <span>{s.centerOnMe}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onUiSound('tap', snapshot.showBorders ? 0.92 : 1.06);
              onToggleBorders();
            }}
            className={`ac-pressable flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              snapshot.showBorders
                ? 'bg-[#e39638] text-[#fffdf7]'
                : 'bg-[#f2ead8] text-[#5c4d3c] hover:bg-[#e8dec7]'
            }`}
            title={s.toggleBordersTitle}
          >
            <Flag className="ac-wiggle-hover h-3.5 w-3.5" />
            <span>{s.borders}</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={snapshot.zoomLevel <= 0}
              onClick={() => {
                onUiSound('tap', 0.92);
                onZoomOut();
              }}
              title={s.zoomOut}
              className="ac-pressable flex h-7 w-7 items-center justify-center rounded-full bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7] disabled:opacity-40 disabled:cursor-default cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-tabular w-11 text-center text-[11px] font-medium text-[#5c4d3c]">
              {snapshot.zoomLevel}%
            </span>
            <button
              type="button"
              disabled={snapshot.zoomLevel >= 100}
              onClick={() => {
                onUiSound('tap', 1.08);
                onZoomIn();
              }}
              title={s.zoomIn}
              className="ac-pressable flex h-7 w-7 items-center justify-center rounded-full bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7] disabled:opacity-40 disabled:cursor-default cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="h-4 w-px bg-[#e4dac5] hidden sm:block" aria-hidden="true" />

          <div className="text-[11px] text-[#766654] whitespace-nowrap pr-1">
            {s.mapControlsHint}
          </div>
        </div>
      </div>
    </div>
  );
};
