import React, { useEffect, useState } from 'react';
import {
  Anchor,
  Award,
  Backpack,
  BedDouble,
  BookOpen,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Coffee,
  Coins,
  Crosshair,
  Eye,
  Flame,
  Globe,
  Home,
  Keyboard,
  Lock,
  Map as MapIcon,
  MessageSquare,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Route,
  Settings,
  Ship,
  ShoppingBag,
  Sun,
  Sunrise,
  Sunset,
  User,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { getShopItemDef } from '../engine/shopCatalog';
import {
  bearingToCardinal,
  Language,
  translateBiome,
  translateCardinal,
  translateTimePhase,
  translateWeather,
  UI_STRINGS,
} from '../i18n';
import {
  AchievementCategory,
  AchievementEmblemKind,
  AchievementTier,
  HudSnapshot,
  KingdomCrestData,
  WeatherMode,
} from '../types';
import { AchievementBadgeEmblem } from './AchievementBadgeEmblem';
import { KingdomCrest } from './KingdomCrest';
import { getLostItemIcon } from './QuestJournalModal';

export interface DiscoveryBanner {
  name: string;
  subtitle: string;
  description?: string | null;
  kingdom?: KingdomCrestData | null;
  goldEarned?: number | null;
  achievement?: {
    emblem: AchievementEmblemKind;
    category: AchievementCategory;
    tier: AchievementTier;
  } | null;
}

interface WorldHudProps {
  lang: Language;
  hud: HudSnapshot;
  discovery: DiscoveryBanner | null;
  activeQuestCount: number;
  readyQuestCount: number;
  inventoryItemCount: number;
  unlockedBadgeCount: number;
  totalBadgeCount: number;
  gold: number;
  onChangeLanguage: (lang: Language) => void;
  onSetTimeOfDay: (t: number) => void;
  onTogglePauseCycle: () => void;
  onSetWeatherMode: (mode: WeatherMode) => void;
  onToggleGlider: () => void;
  onToggleSpyglass: () => void;
  onToggleMap: () => void;
  onToggleCamp: () => void;
  onBoatAction: () => void;
  onToggleBoatSail: () => void;
  onRestUntilMorning: () => void;
  onTalkNpc: () => void;
  onOpenJournal: () => void;
  onOpenInventory: () => void;
  onOpenShop: () => void;
  onOpenBadges: () => void;
  onOpenCaravanStation: () => void;
  onDismountCaravan: () => void;
  onOpenHarborStation: () => void;
  onDismountShip: () => void;
  onToggleSit: () => void;
  onCollectLostItem: () => void;
  onToggleAudio: () => void;
  onChangeVolume: (v: number) => void;
  onNewWorld: () => void;
  onOpenCharacterCreator: () => void;
  onOpenMainMenu: () => void;
  onLockPointer: () => void;
  onUiSound: (kind: 'open' | 'close' | 'tap', pitchMult?: number) => void;
}

function isTextTypingTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    const t = target.type.toLowerCase();
    return t !== 'range' && t !== 'checkbox' && t !== 'radio' && t !== 'button' && t !== 'submit';
  }
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return false;
}

export const WorldHud: React.FC<WorldHudProps> = ({
  lang,
  hud,
  discovery,
  activeQuestCount,
  readyQuestCount,
  inventoryItemCount,
  unlockedBadgeCount,
  totalBadgeCount,
  gold,
  onChangeLanguage,
  onSetTimeOfDay,
  onTogglePauseCycle,
  onSetWeatherMode,
  onToggleGlider,
  onToggleSpyglass,
  onToggleMap,
  onToggleCamp,
  onBoatAction,
  onToggleBoatSail,
  onRestUntilMorning,
  onTalkNpc,
  onOpenJournal,
  onOpenInventory,
  onOpenShop,
  onOpenBadges,
  onOpenCaravanStation,
  onDismountCaravan,
  onOpenHarborStation,
  onDismountShip,
  onToggleSit,
  onCollectLostItem,
  onToggleAudio,
  onChangeVolume,
  onNewWorld,
  onOpenCharacterCreator,
  onOpenMainMenu,
  onLockPointer,
  onUiSound,
}) => {
  const s = UI_STRINGS[lang];
  const [infoOpen, setInfoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keysExpanded, setKeysExpanded] = useState(false);

  const timePresets = [
    { key: 'dawn', label: s.presetDawn, t: 0.27, icon: Sunrise, pitch: 0.94 },
    { key: 'day', label: s.presetDay, t: 0.48, icon: Sun, pitch: 1.06 },
    { key: 'golden', label: s.presetGolden, t: 0.745, icon: Sunset, pitch: 1.0 },
    { key: 'night', label: s.presetNight, t: 0.94, icon: Moon, pitch: 0.86 },
  ];

  const weatherPresets: Array<{
    mode: WeatherMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    pitch: number;
  }> = [
    { mode: 'auto', label: s.weatherAuto, icon: CloudSun, pitch: 1.0 },
    { mode: 'clear', label: s.weatherClear, icon: Sun, pitch: 1.12 },
    { mode: 'rain', label: s.weatherRain, icon: CloudRain, pitch: 0.96 },
    { mode: 'thunderstorm', label: s.weatherStorm, icon: CloudLightning, pitch: 0.84 },
    { mode: 'snowstorm', label: s.weatherSnow, icon: CloudSnow, pitch: 1.05 },
  ];

  const toggleInfo = () => {
    setInfoOpen((prev) => {
      const next = !prev;
      onUiSound(next ? 'open' : 'close');
      return next;
    });
  };

  const toggleSettings = () => {
    setSettingsOpen((prev) => {
      const next = !prev;
      onUiSound(next ? 'open' : 'close');
      return next;
    });
  };

  // Gentle keyboard shortcuts: 'I' toggles Location card, 'H' toggles Settings, 'Escape' tucks open cards
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextTypingTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if ((key === 'i' || e.code === 'KeyI') && !e.repeat) {
        setInfoOpen((prev) => {
          const next = !prev;
          onUiSound(next ? 'open' : 'close');
          return next;
        });
      } else if ((key === 'h' || e.code === 'KeyH') && !e.repeat) {
        setSettingsOpen((prev) => {
          const next = !prev;
          onUiSound(next ? 'open' : 'close');
          return next;
        });
      } else if (e.code === 'Escape' && !e.repeat) {
        if (infoOpen || settingsOpen) {
          onUiSound('close');
          setInfoOpen(false);
          setSettingsOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [infoOpen, settingsOpen, onUiSound]);

  const localizedBiome = translateBiome(hud.biome, lang);
  const localizedPhase = translateTimePhase(hud.timePhase, lang);
  const localizedWeather = translateWeather(hud.weather, lang);
  const localizedCardinal = translateCardinal(hud.cardinal, lang);

  const hasSpyglass = hud.ownedGear.includes('spyglass');
  const hasGlider = hud.ownedGear.includes('glider');
  const hasBoat = hud.ownedGear.includes('boat');
  const spyglassPrice = getShopItemDef('spyglass').priceGold;
  const gliderPrice = getShopItemDef('glider').priceGold;
  const boatPrice = getShopItemDef('boat').priceGold;
  const spyglassKeyLabel = lang === 'fr' ? 'V' : 'Z';

  const ActiveWeatherIcon =
    hud.weather === 'thunderstorm'
      ? CloudLightning
      : hud.weather === 'snowstorm'
        ? CloudSnow
        : hud.weather === 'rain'
          ? CloudRain
          : Sun;

  return (
    <>
      {/* First-Person Brass Spyglass Optical Eyepiece Overlay */}
      {hud.isSpyglassActive && (
        <div
          className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between p-5"
          style={{
            background:
              'radial-gradient(circle at center, transparent 0%, transparent 33vmin, rgba(22, 17, 12, 0.35) 36.5vmin, rgba(14, 10, 7, 0.94) 41vmin, rgba(10, 8, 5, 0.98) 100%)',
          }}
        >
          {/* Brass Lens Ring & Subtle Reticle */}
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
            <div className="relative h-[74vmin] w-[74vmin] rounded-full border-[3px] border-[#d9b25f]/70 shadow-[inset_0_0_24px_rgba(0,0,0,0.55),0_0_0_1px_rgba(247,230,185,0.22)]">
              <div className="absolute inset-2 rounded-full border border-[#f5dfa8]/25" />
              {/* Ultra-fine center cross ticks */}
              <div className="absolute left-1/2 top-1/2 h-3 w-[1px] -translate-x-1/2 -translate-y-4 bg-[#f5dfa8]/55" />
              <div className="absolute left-1/2 top-1/2 h-3 w-[1px] -translate-x-1/2 translate-y-1 bg-[#f5dfa8]/55" />
              <div className="absolute left-1/2 top-1/2 h-[1px] w-3 -translate-x-4 -translate-y-1/2 bg-[#f5dfa8]/55" />
              <div className="absolute left-1/2 top-1/2 h-[1px] w-3 translate-x-1 -translate-y-1/2 bg-[#f5dfa8]/55" />
            </div>
          </div>

          {/* Top Magnification & Bearing Readout */}
          <div className="relative z-10 mt-1 flex items-center gap-3 rounded-full bg-[#1a140e]/75 px-4 py-1.5 font-mono-tabular text-[12px] font-semibold text-[#f7ebd2] backdrop-blur-sm border border-[#d9b25f]/35">
            <span className="inline-flex items-center gap-1.5 text-[#f0c76b]">
              <Crosshair className="h-3.5 w-3.5" />
              <span>{hud.spyglassZoom.toFixed(1)}×</span>
            </span>
            <span className="text-[#f7ebd2]/35" aria-hidden="true">
              ·
            </span>
            <span>
              {localizedCardinal} {hud.headingDeg}°
            </span>
            <span className="text-[#f7ebd2]/35" aria-hidden="true">
              ·
            </span>
            <span>{hud.altitude}m</span>
          </div>

          {/* Bottom Subtle Hint & Put Away Button */}
          <div className="relative z-10 pointer-events-auto flex items-center gap-3 rounded-full bg-[#1a140e]/80 px-4 py-1.5 text-[12px] text-[#f3e5c8] backdrop-blur-sm border border-[#d9b25f]/35">
            <span>{s.spyglassOverlayHint}</span>
            <button
              type="button"
              onClick={onToggleSpyglass}
              className="ac-pressable rounded-full bg-[#d9b25f] px-3 py-0.5 text-[11.5px] font-semibold text-[#23190f] hover:bg-[#e7c474] cursor-pointer whitespace-nowrap"
            >
              {s.spyglassExitLabel} ({spyglassKeyLabel})
            </button>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Corners: Pure Minimal Icon Triggers (Everything tucked away by default!) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Direct World Map Access + Journal, Inventory, Shop & Badges */}
        <div className="flex flex-col items-start gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setInfoOpen(false);
                setSettingsOpen(false);
                onToggleMap();
              }}
              aria-label={s.worldMap}
              title={lang === 'fr' ? s.worldMap : `${s.worldMap} (M)`}
              className="ac-icon-btn pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e]"
            >
              <MapIcon className="ac-wiggle-hover h-5 w-5 text-[#4a97b8]" />
            </button>

            <button
              type="button"
              onClick={() => {
                onUiSound('open');
                onOpenJournal();
              }}
              aria-label={s.journalAria}
              title={`${s.journalButtonLabel} (J)`}
              className="ac-icon-btn pointer-events-auto relative flex h-12 w-12 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e]"
            >
              <BookOpen className="ac-wiggle-hover h-5 w-5" />
              {(readyQuestCount > 0 || activeQuestCount > 0) && (
                <span
                  className="font-mono-tabular absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-[#fffdf7] shadow-sm"
                  style={{
                    backgroundColor: readyQuestCount > 0 ? '#4e9f6e' : '#e39638',
                  }}
                >
                  {readyQuestCount > 0 ? readyQuestCount : activeQuestCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onUiSound('open');
                onOpenInventory();
              }}
              aria-label={s.inventoryAria}
              title={`${s.inventoryButtonLabel} (Tab) · ${s.goldCoinsLabel(gold)}`}
              className="ac-icon-btn pointer-events-auto relative flex h-12 items-center gap-2 rounded-full px-3.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e]"
            >
              <Backpack className="ac-wiggle-hover h-5 w-5 shrink-0" />
              <span className="flex items-center gap-1 font-mono-tabular text-[12.5px] font-bold text-[#a86910]">
                <Coins className="h-3.5 w-3.5 text-[#d4911d] shrink-0" />
                <span>{gold}</span>
              </span>
              {inventoryItemCount > 0 && (
                <span className="font-mono-tabular absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#3b2f23] px-1 text-[10px] font-bold text-[#fffdf7] shadow-sm">
                  {inventoryItemCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onUiSound('open');
                onOpenShop();
              }}
              aria-label={s.shopAria}
              title={`${s.shopButtonLabel} (O)`}
              className="ac-icon-btn pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e]"
            >
              <ShoppingBag className="ac-wiggle-hover h-5 w-5 text-[#b86d1f]" />
            </button>

            <button
              type="button"
              onClick={() => {
                onUiSound('open');
                onOpenBadges();
              }}
              aria-label={s.badgesAria}
              title={`${s.badgesTitle} (U) · ${unlockedBadgeCount}/${totalBadgeCount}`}
              className="ac-icon-btn pointer-events-auto relative flex h-12 w-12 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e]"
            >
              <Award className="ac-wiggle-hover h-5 w-5 text-[#a86910]" />
              {unlockedBadgeCount > 0 && (
                <span className="font-mono-tabular absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c9841c] px-1 text-[10px] font-bold text-[#fffdf7] shadow-sm">
                  {unlockedBadgeCount}
                </span>
              )}
            </button>
          </div>

          {infoOpen && (
            <div className="ac-paper ac-pop-in pointer-events-auto w-80 max-w-[calc(100vw-2rem)] rounded-2xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {hud.kingdom && <KingdomCrest crest={hud.kingdom} size={30} className="shrink-0" />}
                  <div className="min-w-0">
                    <div className="font-display truncate text-xl font-semibold tracking-tight text-[#3b2f23]">
                      {hud.activeLandmarkName ?? hud.regionName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#766654]">
                      {hud.kingdom && (
                        <>
                          <span className="font-medium text-[#3b8257]">
                            {hud.kingdom.shortName}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{localizedBiome}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={toggleInfo}
                  aria-label={s.closeLocationAria}
                  className="ac-pressable flex h-7 w-7 items-center justify-center rounded-full text-[#766654] hover:bg-[#efe6d2] hover:text-[#3b2f23] shrink-0 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Clean unboxed clock, compass, altitude & active state */}
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#e8dfc9] pt-2.5 text-[12px] text-[#5e4f3f]">
                <span className="font-mono-tabular font-semibold text-[#3b2f23]">
                  {hud.timeFormatted}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span>{localizedPhase}</span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-[#4a6275]">
                  <ActiveWeatherIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>{localizedWeather}</span>
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-tabular">
                  {localizedCardinal} {hud.headingDeg}°
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-tabular">{hud.altitude}m</span>
              </div>

              {/* Active settlement economy OR nearest place bearing */}
              {(hud.activeLandmarkSubtitle ||
                hud.nearestLandmarkName ||
                hud.isGliding ||
                hud.isClimbing ||
                hud.isSailing ||
                hud.isRidingCaravan ||
                hud.isRidingShip) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#766654]">
                  {hud.activeLandmarkSubtitle && (
                    <span className="font-medium text-[#b86d1f]">{hud.activeLandmarkSubtitle}</span>
                  )}
                  {!hud.activeLandmarkName && hud.nearestLandmarkName && (
                    <span>
                      {s.nearestLabel}{' '}
                      <strong className="font-medium text-[#3b2f23]">{hud.nearestLandmarkName}</strong>{' '}
                      <span className="font-mono-tabular">
                        {hud.nearestLandmarkDist}m{' '}
                        {bearingToCardinal(hud.nearestLandmarkBearingDeg, lang)}
                      </span>
                    </span>
                  )}
                  {hud.isGliding && (
                    <>
                      <span className="text-[#b5a790]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#3b8257]">{s.glidingLabel}</span>
                    </>
                  )}
                  {hud.isClimbing && (
                    <>
                      <span className="text-[#b5a790]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#3b8257]">{s.climbingLabel}</span>
                    </>
                  )}
                  {hud.isSailing && (
                    <>
                      <span className="text-[#b5a790]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#2d7ea3]">
                        {hud.isSailDeployed ? s.underSailLabel : s.rowingLabel}
                      </span>
                    </>
                  )}
                  {hud.isRidingCaravan && (
                    <>
                      <span className="text-[#b5a790]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#b86d1f]">{s.caravanLabel}</span>
                    </>
                  )}
                  {hud.isRidingShip && (
                    <>
                      <span className="text-[#b5a790]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#24698a]">{s.shipVoyageLabel}</span>
                    </>
                  )}
                  {hud.isSitting && (
                    <>
                      <span className="text-[#b5a790]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#4e9f6e]">{s.sittingLabel}</span>
                    </>
                  )}
                </div>
              )}

              {hud.activeLandmarkDescription && (
                <p className="mt-2.5 border-t border-[#e8dfc9] pt-2.5 text-[12.5px] leading-relaxed text-[#5c4d3c]">
                  {hud.activeLandmarkDescription}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: Animated Settings Button + Hidden Controls & Settings Menu */}
        <div className="flex flex-col items-end gap-2.5">
          <button
            type="button"
            onClick={toggleSettings}
            data-active={settingsOpen ? 'true' : 'false'}
            aria-expanded={settingsOpen}
            aria-label={settingsOpen ? s.closeSettingsAria : s.openSettingsAria}
            title={settingsOpen ? s.closeSettingsTitle : s.openSettingsTitle}
            className="ac-icon-btn pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e]"
          >
            <Settings className="ac-gear-icon h-5 w-5" />
          </button>

          {settingsOpen && (
            <div className="ac-paper ac-pop-in ac-scroll pointer-events-auto max-h-[calc(100vh-6rem)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl p-4">
              {/* Menu Header */}
              <div className="flex items-center justify-between pb-3 border-b border-[#e8dfc9]">
                <div>
                  <div className="font-display text-lg font-semibold tracking-tight text-[#3b2f23]">
                    {s.menuTitle}
                  </div>
                  <div className="text-[11px] text-[#766654]">{s.menuSubtitle}</div>
                </div>
                <button
                  type="button"
                  onClick={toggleSettings}
                  aria-label={s.closeMenuAria}
                  className="ac-pressable flex h-7 w-7 items-center justify-center rounded-full text-[#766654] hover:bg-[#efe6d2] hover:text-[#3b2f23] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Section 1: Traveler Actions (Map, Glider, Camp, Free-Look) */}
              <div className="py-3.5 border-b border-[#e8dfc9]">
                <div className="mb-2 text-[11px] font-semibold tracking-wide text-[#766654]">
                  {s.quickTools}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onToggleMap();
                    }}
                    className="ac-pressable flex items-center gap-2 rounded-xl bg-[#f2ead8] px-3 py-2.5 text-[12.5px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] whitespace-nowrap cursor-pointer"
                  >
                    <MapIcon className="ac-wiggle-hover h-4 w-4 text-[#4a97b8] shrink-0" />
                    <span>{s.worldMap}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('open');
                      setSettingsOpen(false);
                      onOpenShop();
                    }}
                    className="ac-pressable flex items-center gap-2 rounded-xl bg-[#f9eed4] px-3 py-2.5 text-[12.5px] font-semibold text-[#8c5211] hover:bg-[#f3e2be] whitespace-nowrap cursor-pointer"
                  >
                    <ShoppingBag className="ac-wiggle-hover h-4 w-4 text-[#c87228] shrink-0" />
                    <span>{s.shopButtonLabel} (O)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!hasSpyglass) {
                        onUiSound('open');
                        setSettingsOpen(false);
                        onOpenShop();
                        return;
                      }
                      setSettingsOpen(false);
                      onToggleSpyglass();
                    }}
                    className={`ac-pressable flex items-center justify-between gap-1.5 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap cursor-pointer ${
                      hud.isSpyglassActive
                        ? 'bg-[#c87228] text-[#fffdf7]'
                        : hasSpyglass
                          ? 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7]'
                          : 'bg-[#f2ead8]/75 text-[#8a7966] hover:bg-[#ebe1cb]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Crosshair
                        className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                          hud.isSpyglassActive
                            ? 'text-[#fffdf7]'
                            : hasSpyglass
                              ? 'text-[#b86d1f]'
                              : 'text-[#a3927d]'
                        }`}
                      />
                      <span className="truncate">
                        {hud.isSpyglassActive
                          ? s.spyglassExitLabel
                          : `${s.spyglassLabel} (${spyglassKeyLabel})`}
                      </span>
                    </span>
                    {!hasSpyglass && (
                      <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[10.5px] font-semibold text-[#a86910] shrink-0">
                        <Lock className="h-3 w-3" />
                        {spyglassPrice}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!hasGlider) {
                        onUiSound('open');
                        setSettingsOpen(false);
                        onOpenShop();
                        return;
                      }
                      onUiSound('tap', hud.isGliding ? 0.9 : 1.12);
                      onToggleGlider();
                    }}
                    className={`ac-pressable flex items-center justify-between gap-1.5 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap cursor-pointer ${
                      hud.isGliding
                        ? 'bg-[#4e9f6e] text-[#fffdf7]'
                        : hasGlider
                          ? 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7]'
                          : 'bg-[#f2ead8]/75 text-[#8a7966] hover:bg-[#ebe1cb]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Wind
                        className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                          hud.isGliding
                            ? 'text-[#fffdf7]'
                            : hasGlider
                              ? 'text-[#4e9f6e]'
                              : 'text-[#a3927d]'
                        }`}
                      />
                      <span className="truncate">{hud.isGliding ? s.foldGlider : s.glider}</span>
                    </span>
                    {!hasGlider && (
                      <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[10.5px] font-semibold text-[#a86910] shrink-0">
                        <Lock className="h-3 w-3" />
                        {gliderPrice}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleCamp();
                    }}
                    className={`ac-pressable flex items-center gap-2 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap cursor-pointer ${
                      hud.canPackCamp
                        ? 'bg-[#e39638] text-[#fffdf7]'
                        : 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7]'
                    }`}
                  >
                    <Flame
                      className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                        hud.canPackCamp ? 'text-[#fffdf7]' : 'text-[#d97b29]'
                      }`}
                    />
                    <span>{hud.canPackCamp ? s.packCamp : s.pitchCamp}</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      hud.isSwimming ||
                      hud.isGliding ||
                      hud.isClimbing ||
                      hud.isSailing ||
                      hud.isRidingCaravan ||
                      hud.isRidingShip
                    }
                    onClick={() => {
                      setSettingsOpen(false);
                      onToggleSit();
                    }}
                    className={`ac-pressable flex items-center gap-2 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap ${
                      hud.isSitting
                        ? 'bg-[#4e9f6e] text-[#fffdf7] cursor-pointer'
                        : hud.isSwimming ||
                            hud.isGliding ||
                            hud.isClimbing ||
                            hud.isSailing ||
                            hud.isRidingCaravan ||
                            hud.isRidingShip
                          ? 'bg-[#f2ead8]/60 text-[#9c8e7c] cursor-not-allowed'
                          : 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7] cursor-pointer'
                    }`}
                  >
                    <Coffee
                      className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                        hud.isSitting ? 'text-[#fffdf7]' : 'text-[#4e9f6e]'
                      }`}
                    />
                    <span>{hud.isSitting ? s.standUpBtn : s.sitDownBtn} (X)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('tap', 1.05);
                      setSettingsOpen(false);
                      onLockPointer();
                    }}
                    className="ac-pressable flex items-center gap-2 rounded-xl bg-[#f2ead8] px-3 py-2.5 text-[12.5px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] whitespace-nowrap cursor-pointer"
                  >
                    <Eye className="ac-wiggle-hover h-4 w-4 text-[#766654] shrink-0" />
                    <span>{s.freeLook}</span>
                  </button>

                  <button
                    type="button"
                    disabled={hasBoat && !hud.isSailing && !hud.canLaunchBoat}
                    onClick={() => {
                      if (!hasBoat && !hud.isSailing) {
                        onUiSound('open');
                        setSettingsOpen(false);
                        onOpenShop();
                        return;
                      }
                      setSettingsOpen(false);
                      onBoatAction();
                    }}
                    className={`ac-pressable flex items-center justify-between gap-1.5 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap ${
                      hud.isSailing
                        ? 'bg-[#3e8fb5] text-[#fffdf7] cursor-pointer'
                        : !hasBoat
                          ? 'bg-[#f2ead8]/75 text-[#8a7966] hover:bg-[#ebe1cb] cursor-pointer'
                          : hud.canLaunchBoat
                            ? 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7] cursor-pointer'
                            : 'bg-[#f2ead8]/60 text-[#9c8e7c] cursor-not-allowed'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Anchor
                        className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                          hud.isSailing
                            ? 'text-[#fffdf7]'
                            : hasBoat && hud.canLaunchBoat
                              ? 'text-[#3e8fb5]'
                              : 'text-[#a3927d]'
                        }`}
                      />
                      <span className="truncate">{hud.isSailing ? s.leaveBoat : s.launchBoat}</span>
                    </span>
                    {!hasBoat && !hud.isSailing && (
                      <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[10.5px] font-semibold text-[#a86910] shrink-0">
                        <Lock className="h-3 w-3" />
                        {boatPrice}
                      </span>
                    )}
                  </button>

                  {hud.isSailing && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleBoatSail();
                      }}
                      className={`ac-pressable flex items-center gap-2 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap cursor-pointer ${
                        hud.isSailDeployed
                          ? 'bg-[#2d7ea3] text-[#fffdf7]'
                          : 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7]'
                      }`}
                    >
                      <Wind
                        className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                          hud.isSailDeployed ? 'text-[#fffdf7]' : 'text-[#3e8fb5]'
                        }`}
                      />
                      <span>{hud.isSailDeployed ? s.furlSailShort : s.hoistSailShort}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('open');
                      setSettingsOpen(false);
                      onOpenCharacterCreator();
                    }}
                    className="ac-pressable flex items-center gap-2 rounded-xl bg-[#f2ead8] px-3 py-2.5 text-[12.5px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] whitespace-nowrap cursor-pointer"
                  >
                    <User className="ac-wiggle-hover h-4 w-4 text-[#d97b29] shrink-0" />
                    <span>{s.customizeCharacter}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('open');
                      setSettingsOpen(false);
                      onOpenJournal();
                    }}
                    className="ac-pressable flex items-center gap-2 rounded-xl bg-[#f2ead8] px-3 py-2.5 text-[12.5px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] whitespace-nowrap cursor-pointer"
                  >
                    <BookOpen className="ac-wiggle-hover h-4 w-4 text-[#b86d1f] shrink-0" />
                    <span className="truncate">{s.journalButtonLabel} (J)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('open');
                      setSettingsOpen(false);
                      onOpenBadges();
                    }}
                    className="ac-pressable col-span-2 flex items-center justify-between gap-2 rounded-xl bg-[#f2ead8] px-3 py-2.5 text-[12.5px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] whitespace-nowrap cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Award className="ac-wiggle-hover h-4 w-4 text-[#b86d1f] shrink-0" />
                      <span className="truncate">{s.badgesTitle} (U)</span>
                    </span>
                    <span className="font-mono-tabular text-[11.5px] font-semibold text-[#766654] shrink-0">
                      {unlockedBadgeCount}/{totalBadgeCount}
                    </span>
                  </button>
                </div>
              </div>

              {/* Section 2: Time of Day */}
              <div className="py-3.5 border-b border-[#e8dfc9]">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold tracking-wide text-[#766654]">{s.timeOfDay}</span>
                  <span className="font-mono-tabular font-medium text-[#3b2f23]">
                    {hud.timeFormatted} · {localizedPhase}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {timePresets.map(({ key, label, t, icon: Icon, pitch }) => {
                    const isNear = Math.abs(hud.timeOfDay - t) < 0.06;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          onUiSound('tap', pitch);
                          onSetTimeOfDay(t);
                        }}
                        className={`ac-pressable flex flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-medium cursor-pointer ${
                          isNear
                            ? 'bg-[#4e9f6e] text-[#fffdf7]'
                            : 'bg-[#f2ead8] text-[#5e4f3f] hover:bg-[#e8dec7] hover:text-[#3b2f23]'
                        }`}
                      >
                        <Icon className="ac-wiggle-hover h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('tap', hud.isDayCyclePaused ? 1.1 : 0.9);
                      onTogglePauseCycle();
                    }}
                    title={hud.isDayCyclePaused ? s.resumeCycle : s.pauseCycle}
                    className="ac-pressable flex h-8 w-8 items-center justify-center rounded-full bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7] shrink-0 cursor-pointer"
                  >
                    {hud.isDayCyclePaused ? (
                      <Play className="h-3.5 w-3.5" />
                    ) : (
                      <Pause className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.002}
                    value={hud.timeOfDay}
                    onChange={(e) => onSetTimeOfDay(parseFloat(e.target.value))}
                    aria-label={s.timeOfDayAria}
                    className="voxel-slider flex-1"
                  />
                </div>
              </div>

              {/* Section 2b: Dynamic Weather Patterns */}
              <div className="py-3.5 border-b border-[#e8dfc9]">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold tracking-wide text-[#766654]">{s.weatherLabel}</span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#3b2f23]">
                    <ActiveWeatherIcon className="h-3.5 w-3.5 text-[#4a7b9d]" />
                    <span>{localizedWeather}</span>
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {weatherPresets.map(({ mode, label, icon: Icon, pitch }) => {
                    const isSelected = hud.weatherMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          onUiSound('tap', pitch);
                          onSetWeatherMode(mode);
                        }}
                        className={`ac-pressable flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10.5px] font-medium cursor-pointer ${
                          isSelected
                            ? 'bg-[#4e9f6e] text-[#fffdf7]'
                            : 'bg-[#f2ead8] text-[#5e4f3f] hover:bg-[#e8dec7] hover:text-[#3b2f23]'
                        }`}
                      >
                        <Icon className="ac-wiggle-hover h-3.5 w-3.5" />
                        <span className="truncate max-w-full">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section 3: Cozy Soundscape */}
              <div className="py-3.5 border-b border-[#e8dfc9]">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold tracking-wide text-[#766654]">{s.soundscape}</span>
                  <span className="font-mono-tabular text-[#766654]">
                    {hud.audioEnabled ? `${Math.round(hud.audioVolume * 100)}%` : s.muted}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const turningOn = !hud.audioEnabled;
                      onToggleAudio();
                      if (turningOn) onUiSound('tap', 1.12);
                    }}
                    title={hud.audioEnabled ? s.muteSound : s.enableSound}
                    className={`ac-pressable flex h-8 w-8 items-center justify-center rounded-full shrink-0 cursor-pointer ${
                      hud.audioEnabled
                        ? 'bg-[#4e9f6e] text-[#fffdf7]'
                        : 'bg-[#f2ead8] text-[#766654]'
                    }`}
                  >
                    {hud.audioEnabled ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={hud.audioEnabled ? hud.audioVolume : 0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!hud.audioEnabled && val > 0) onToggleAudio();
                      onChangeVolume(val);
                    }}
                    aria-label={s.soundVolumeAria}
                    className="voxel-slider flex-1"
                  />
                </div>
              </div>

              {/* Section 4: Language Switcher (English / Français) */}
              <div className="py-3.5 border-b border-[#e8dfc9]">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#766654]">
                  <Globe className="h-3.5 w-3.5 text-[#4e9f6e]" />
                  <span>{s.languageLabel}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (lang !== 'en') {
                        onUiSound('tap', 1.06);
                        onChangeLanguage('en');
                      }
                    }}
                    className={`ac-pressable rounded-xl px-3 py-2 text-[12.5px] font-semibold cursor-pointer ${
                      lang === 'en'
                        ? 'bg-[#4e9f6e] text-[#fffdf7]'
                        : 'bg-[#f2ead8] text-[#5c4d3c] hover:bg-[#e8dec7] hover:text-[#3b2f23]'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (lang !== 'fr') {
                        onUiSound('tap', 1.12);
                        onChangeLanguage('fr');
                      }
                    }}
                    className={`ac-pressable rounded-xl px-3 py-2 text-[12.5px] font-semibold cursor-pointer ${
                      lang === 'fr'
                        ? 'bg-[#4e9f6e] text-[#fffdf7]'
                        : 'bg-[#f2ead8] text-[#5c4d3c] hover:bg-[#e8dec7] hover:text-[#3b2f23]'
                    }`}
                  >
                    Français
                  </button>
                </div>
              </div>

              {/* Section 5: Controls Guide & New World */}
              <div className="pt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    onUiSound('tap', keysExpanded ? 0.92 : 1.06);
                    setKeysExpanded((v) => !v);
                  }}
                  className="ac-pressable flex w-full items-center justify-between rounded-xl bg-[#f2ead8] px-3 py-2 text-[12.5px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Keyboard className="h-4 w-4 text-[#766654]" />
                    <span>{s.controlsGuide}</span>
                  </span>
                  {keysExpanded ? (
                    <ChevronUp className="h-4 w-4 text-[#766654]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#766654]" />
                  )}
                </button>

                {keysExpanded && (
                  <div className="ac-pop-in rounded-xl bg-[#f5efe0] px-3 py-2.5 text-[11.5px] space-y-1.5 text-[#5c4d3c]">
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlMoveSprint}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlMoveSprintKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlJumpGlide}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlJumpGlideKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlClimb}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlClimbKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlTalk}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlTalkKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlCampSleep}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlCampSleepKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlBoat}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlBoatKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlBoatSail}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlBoatSailKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlCaravan}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlCaravanKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlHarbor}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlHarborKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlSitRest}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlSitRestKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlMap}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlMapKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlSpyglass}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlSpyglassKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlShop}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlShopKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlBadges}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlBadgesKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlJournal}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlJournalKeys}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>{s.ctrlInfoMenu}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlInfoMenuKeys}
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('open');
                      setSettingsOpen(false);
                      onNewWorld();
                    }}
                    title={`${s.currentSeedPrefix} ${hud.seed}`}
                    className="ac-pressable flex items-center justify-center gap-1.5 rounded-xl bg-[#f2ead8] px-2.5 py-2 text-[12px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="ac-wiggle-hover h-3.5 w-3.5 text-[#4e9f6e] shrink-0" />
                    <span className="truncate">{s.generateNewWorld}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUiSound('close');
                      setSettingsOpen(false);
                      onOpenMainMenu();
                    }}
                    className="ac-pressable flex items-center justify-center gap-1.5 rounded-xl bg-[#f2ead8] px-2.5 py-2 text-[12px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] whitespace-nowrap cursor-pointer"
                  >
                    <Home className="ac-wiggle-hover h-3.5 w-3.5 text-[#c87228] shrink-0" />
                    <span className="truncate">{lang === 'fr' ? 'Menu principal' : 'Main Menu'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top-Center Discovery Ribbon (Transient, Soft Storybook Cream) */}
      <div
        className={`pointer-events-none fixed left-1/2 top-5 -translate-x-1/2 text-center transition-all duration-500 ${
          discovery ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0'
        }`}
      >
        {discovery && (
          <div className="ac-paper flex items-center gap-3.5 rounded-2xl px-6 py-3">
            {discovery.achievement && (
              <AchievementBadgeEmblem
                emblem={discovery.achievement.emblem}
                category={discovery.achievement.category}
                tier={discovery.achievement.tier}
                unlocked={true}
                size={46}
                className="shrink-0"
              />
            )}
            {!discovery.achievement && discovery.kingdom && (
              <KingdomCrest crest={discovery.kingdom} size={34} className="shrink-0" />
            )}
            {!discovery.achievement &&
              !discovery.kingdom &&
              discovery.goldEarned &&
              discovery.goldEarned > 0 && (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#ebd2a7] bg-[#fbf2e2] text-[#c48215]">
                  <Coins className="h-5 w-5" />
                </div>
              )}
            <div
              className={
                discovery.achievement || discovery.kingdom || discovery.goldEarned
                  ? 'text-left'
                  : 'text-center'
              }
            >
              <div
                className="text-[11px] font-semibold tracking-wide"
                style={{
                  color: discovery.achievement || discovery.goldEarned ? '#a86910' : '#4e9f6e',
                }}
              >
                {discovery.subtitle}
              </div>
              <div className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#3b2f23]">
                {discovery.name}
              </div>
              {discovery.goldEarned && discovery.goldEarned > 0 && (
                <div className="mt-0.5 font-mono-tabular text-[12.5px] font-semibold text-[#a86910]">
                  +{s.goldCoinsLabel(discovery.goldEarned)}
                </div>
              )}
              {discovery.description && (
                <p className="mt-1 max-w-md text-[12px] leading-snug text-[#6b5c4a]">
                  {discovery.description}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Serene Dusk-to-Dawn Sleep Transition Overlay */}
      <div
        className={`pointer-events-none fixed inset-0 z-30 flex items-center justify-center transition-opacity duration-700 ${
          hud.sleepState?.active ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(circle at center, rgba(24, 34, 52, 0.90) 0%, rgba(12, 18, 30, 0.97) 100%)',
        }}
      >
        {hud.sleepState && (
          <div className="text-center px-6">
            <div className="text-[12px] font-medium tracking-wide text-[#f2cf8d]">
              {hud.sleepState.subtitle}
            </div>
            <div className="font-display mt-2 text-3xl sm:text-4xl font-normal tracking-tight text-[#faf6ec]">
              {hud.sleepState.title}
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Center: ONLY Contextual Prompts (Ship Voyage / Caravan Ride / Lost Item / Harbor / Caravan Post / NPC / Rest / Boat) */}
      <div className="pointer-events-none flex flex-col items-center pb-1">
        {hud.shipVoyage && !hud.sleepState?.active && (
          <div className="ac-paper ac-pop-up pointer-events-auto flex flex-col gap-2 rounded-2xl px-5 py-3 w-[min(92vw,480px)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Ship className="h-4 w-4 text-[#24698a] shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-semibold text-[#3b2f23]">
                    {s.harborEnRouteTo(hud.shipVoyage.destinationName)}
                    <span className="ml-2 text-[12px] font-normal text-[#6b5c4a]">
                      · {hud.shipVoyage.vesselName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[#6b5c4a] font-mono-tabular">
                    <span>{hud.shipVoyage.remainingMeters} m</span>
                    <span className="text-[#b5a790]" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      {hud.shipVoyage.estimatedSeconds < 60
                        ? `~${hud.shipVoyage.estimatedSeconds} s`
                        : `~${Math.floor(hud.shipVoyage.estimatedSeconds / 60)} min ${hud.shipVoyage.estimatedSeconds % 60} s`}
                    </span>
                    <span className="text-[#b5a790] hidden sm:inline" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-sans hidden sm:inline">{s.harborDisembarkHint}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onDismountShip();
                }}
                className="ac-pressable inline-flex items-center gap-2 rounded-full bg-[#24698a] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#fffdf7] hover:bg-[#1b5470] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{s.harborDisembarkBtn}</span>
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#fffdf7] font-mono-tabular text-[10.5px] font-bold text-[#24698a]">
                  E
                </span>
              </button>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#dde8f0]">
              <div
                className="h-full rounded-full bg-[#2d7ea3] transition-[width] duration-200"
                style={{ width: `${Math.max(3, Math.round(hud.shipVoyage.progress * 100))}%` }}
              />
            </div>
          </div>
        )}

        {hud.caravanRide && !hud.shipVoyage && !hud.sleepState?.active && (
          <div className="ac-paper ac-pop-up pointer-events-auto flex flex-col gap-2 rounded-2xl px-5 py-3 w-[min(92vw,460px)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Route className="h-4 w-4 text-[#c87228] shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-semibold text-[#3b2f23]">
                    {s.caravanEnRouteTo(hud.caravanRide.destinationName)}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[#6b5c4a] font-mono-tabular">
                    <span>{hud.caravanRide.remainingMeters} m</span>
                    <span className="text-[#b5a790]" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      {hud.caravanRide.estimatedSeconds < 60
                        ? `~${hud.caravanRide.estimatedSeconds} s`
                        : `~${Math.floor(hud.caravanRide.estimatedSeconds / 60)} min ${hud.caravanRide.estimatedSeconds % 60} s`}
                    </span>
                    <span className="text-[#b5a790] hidden sm:inline" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-sans hidden sm:inline">{s.caravanDismountHint}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onDismountCaravan();
                }}
                className="ac-pressable inline-flex items-center gap-2 rounded-full bg-[#c87228] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#fffdf7] hover:bg-[#b5631e] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{s.caravanDismountBtn}</span>
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#fffdf7] font-mono-tabular text-[10.5px] font-bold text-[#c87228]">
                  E
                </span>
              </button>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#eadfc8]">
              <div
                className="h-full rounded-full bg-[#c87228] transition-[width] duration-200"
                style={{ width: `${Math.max(3, Math.round(hud.caravanRide.progress * 100))}%` }}
              />
            </div>
          </div>
        )}

        {hud.isSitting && !hud.caravanRide && !hud.shipVoyage && !hud.sleepState?.active && (
          <div className="ac-pop-up pointer-events-auto mb-2">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSit();
              }}
              className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2 text-left whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Coffee className="h-4 w-4 text-[#4e9f6e] shrink-0" />
              <span className="text-[13px] font-semibold text-[#3b2f23]">{s.sittingLabel}</span>
              <span className="text-[#b5a790]" aria-hidden="true">
                ·
              </span>
              <span className="text-[12px] text-[#766654]">{s.sittingRestHint}</span>
              <span className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#4e9f6e] font-mono-tabular text-[11px] font-semibold text-[#fffdf7]">
                X
              </span>
            </button>
          </div>
        )}

        {!hud.caravanRide &&
          !hud.shipVoyage &&
          (hud.nearbyLostItem ||
            hud.nearbyHarborPost ||
            hud.nearbyCaravanPost ||
            hud.nearbyNpc ||
            hud.restPrompt ||
            hud.boatPrompt) &&
          !hud.sleepState?.active && (
          <div className="ac-pop-up pointer-events-auto flex flex-wrap items-center justify-center gap-2.5">
            {hud.nearbyLostItem && (
              <button
                type="button"
                onClick={onCollectLostItem}
                className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
              >
                {React.createElement(getLostItemIcon(hud.nearbyLostItem.itemVisual), {
                  className: 'ac-float-gentle h-4 w-4 text-[#c97a16] shrink-0',
                })}
                <span className="text-[13.5px] font-semibold text-[#3b2f23]">
                  {s.collectLostItemTitle(hud.nearbyLostItem.itemName)}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-[#766654]">
                  {s.collectLostItemSubtitle(hud.nearbyLostItem.ownerName)}
                </span>
                <span className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#e39638] font-mono-tabular text-[11px] font-semibold text-[#fffdf7]">
                  E
                </span>
              </button>
            )}

            {hud.nearbyHarborPost && (
              <button
                type="button"
                onClick={onOpenHarborStation}
                className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Ship className="ac-float-gentle h-4 w-4 text-[#24698a] shrink-0" />
                <span className="text-[13.5px] font-semibold text-[#3b2f23]">
                  {s.harborPostPromptTitle(hud.nearbyHarborPost.landmarkName)}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-[#766654]">
                  {s.harborPostPromptSubtitle(hud.nearbyHarborPost.destinationCount)}
                </span>
                <span className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#24698a] font-mono-tabular text-[11px] font-semibold text-[#fffdf7]">
                  E
                </span>
              </button>
            )}

            {hud.nearbyCaravanPost && (
              <button
                type="button"
                onClick={onOpenCaravanStation}
                className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Route className="ac-float-gentle h-4 w-4 text-[#c87228] shrink-0" />
                <span className="text-[13.5px] font-semibold text-[#3b2f23]">
                  {s.caravanPostPromptTitle(hud.nearbyCaravanPost.landmarkName)}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-[#766654]">
                  {s.caravanPostPromptSubtitle(hud.nearbyCaravanPost.destinationCount)}
                </span>
                <span className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#c87228] font-mono-tabular text-[11px] font-semibold text-[#fffdf7]">
                  E
                </span>
              </button>
            )}

            {hud.nearbyNpc && (
              <button
                type="button"
                onClick={onTalkNpc}
                className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
              >
                {hud.nearbyNpc.questMarker === 'available' ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#e39638] font-display text-[13px] font-bold text-[#fffdf7] shrink-0">
                    !
                  </span>
                ) : hud.nearbyNpc.questMarker === 'turn_in' ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#4e9f6e] font-display text-[13px] font-bold text-[#fffdf7] shrink-0">
                    ?
                  </span>
                ) : (
                  <MessageSquare className="ac-float-gentle h-4 w-4 text-[#4e9f6e] shrink-0" />
                )}
                <span className="text-[13.5px] font-semibold text-[#3b2f23]">
                  {s.talkToPrefix} {hud.nearbyNpc.name}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-[#766654]">
                  {hud.nearbyNpc.questMarker === 'turn_in'
                    ? s.npcQuestTurnInTag
                    : hud.nearbyNpc.questMarker === 'available'
                      ? s.npcQuestAvailableTag
                      : `${hud.nearbyNpc.roleTitle}${hud.nearbyNpc.activityLabel ? ` (${hud.nearbyNpc.activityLabel})` : ''}`}
                </span>
                <span className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#4e9f6e] font-mono-tabular text-[11px] font-semibold text-[#fffdf7]">
                  F
                </span>
              </button>
            )}

            {hud.restPrompt && (
              <button
                type="button"
                onClick={onRestUntilMorning}
                className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
              >
                {hud.restPrompt.kind === 'inn' ? (
                  <BedDouble className="ac-float-gentle h-4 w-4 text-[#d97b29] shrink-0" />
                ) : (
                  <Flame className="ac-float-gentle h-4 w-4 text-[#d97b29] shrink-0" />
                )}
                <span className="text-[13.5px] font-semibold text-[#3b2f23]">
                  {hud.restPrompt.title}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-[#766654]">{hud.restPrompt.subtitle}</span>
                <span className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#e39638] font-mono-tabular text-[11px] font-semibold text-[#fffdf7]">
                  E
                </span>
              </button>
            )}

            {hud.isSailing && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBoatSail();
                }}
                className={`ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer shadow-md border ${
                  hud.isSailDeployed
                    ? 'bg-[#2d7ea3] border-[#246888] text-[#fffdf7]'
                    : 'ac-paper border-transparent text-[#3b2f23]'
                }`}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`ac-float-gentle h-4 w-4 shrink-0 ${
                    hud.isSailDeployed ? 'text-[#fffdf7]' : 'text-[#2d7ea3]'
                  }`}
                >
                  <path d="M12 3v14" />
                  <path d="M12 4c4.5 2 7 6 7 11H12" />
                  <path d="M4 18h16l-2 3H6l-2-3Z" />
                </svg>
                <span className="text-[13.5px] font-semibold">
                  {hud.isSailDeployed ? s.furlSailTitle : s.hoistSailTitle}
                </span>
                <span
                  className={hud.isSailDeployed ? 'text-[#fffdf7]/60' : 'text-[#b5a790]'}
                  aria-hidden="true"
                >
                  ·
                </span>
                <span
                  className={`text-[12.5px] ${
                    hud.isSailDeployed ? 'text-[#eaf6fc]' : 'text-[#766654]'
                  }`}
                >
                  {hud.isSailDeployed ? s.furlSailSubtitle : s.hoistSailSubtitle}
                </span>
                <span
                  className={`ml-0.5 flex h-6 items-center justify-center rounded-full px-2 font-mono-tabular text-[11px] font-semibold ${
                    hud.isSailDeployed
                      ? 'bg-[#fffdf7] text-[#2d7ea3]'
                      : 'bg-[#2d7ea3] text-[#fffdf7]'
                  }`}
                >
                  {s.sailKeyLabel}
                </span>
              </button>
            )}

            {hud.boatPrompt && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onBoatAction();
                }}
                className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Anchor className="ac-float-gentle h-4 w-4 text-[#3e8fb5] shrink-0" />
                <span className="text-[13.5px] font-semibold text-[#3b2f23]">
                  {hud.boatPrompt.title}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-[#766654]">{hud.boatPrompt.subtitle}</span>
                <span className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#3e8fb5] font-mono-tabular text-[11px] font-semibold text-[#fffdf7]">
                  {hud.boatPrompt.keyLabel}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
    </>
  );
};
