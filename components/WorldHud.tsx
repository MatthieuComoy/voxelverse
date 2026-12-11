import React, { useEffect, useState } from 'react';
import {
  Anchor,
  BedDouble,
  ChevronDown,
  ChevronUp,
  Eye,
  Flame,
  Globe,
  Keyboard,
  Map as MapIcon,
  MessageSquare,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  bearingToCardinal,
  Language,
  translateBiome,
  translateCardinal,
  translateTimePhase,
  UI_STRINGS,
} from '../i18n';
import { HudSnapshot, KingdomCrestData } from '../types';
import { KingdomCrest } from './KingdomCrest';

export interface DiscoveryBanner {
  name: string;
  subtitle: string;
  description?: string | null;
  kingdom?: KingdomCrestData | null;
}

interface WorldHudProps {
  lang: Language;
  hud: HudSnapshot;
  discovery: DiscoveryBanner | null;
  onChangeLanguage: (lang: Language) => void;
  onSetTimeOfDay: (t: number) => void;
  onTogglePauseCycle: () => void;
  onToggleGlider: () => void;
  onToggleMap: () => void;
  onToggleCamp: () => void;
  onBoatAction: () => void;
  onRestUntilMorning: () => void;
  onTalkNpc: () => void;
  onToggleAudio: () => void;
  onChangeVolume: (v: number) => void;
  onNewWorld: () => void;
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

/** Custom animated compass dial whose needle smoothly rotates to the traveler's live heading */
const AnimatedCompassIcon: React.FC<{ headingDeg: number; active: boolean }> = ({
  headingDeg,
  active,
}) => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className="ac-wiggle-hover"
  >
    <circle
      cx="12"
      cy="12"
      r="9.5"
      stroke="currentColor"
      strokeWidth="1.8"
      opacity={active ? 0.95 : 0.82}
    />
    <circle cx="12" cy="4.2" r="0.9" fill="currentColor" opacity="0.6" />
    <circle cx="12" cy="19.8" r="0.9" fill="currentColor" opacity="0.4" />
    <circle cx="19.8" cy="12" r="0.9" fill="currentColor" opacity="0.4" />
    <circle cx="4.2" cy="12" r="0.9" fill="currentColor" opacity="0.4" />
    <g
      style={{
        transform: `rotate(${-headingDeg}deg)`,
        transformOrigin: '12px 12px',
        transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <polygon
        points="12,5.6 14.3,12 12,11.1 9.7,12"
        fill={active ? '#FFFDF7' : '#D96B43'}
      />
      <polygon
        points="12,18.4 9.7,12 12,12.9 14.3,12"
        fill={active ? 'rgba(255,253,247,0.55)' : '#766654'}
      />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    </g>
  </svg>
);

export const WorldHud: React.FC<WorldHudProps> = ({
  lang,
  hud,
  discovery,
  onChangeLanguage,
  onSetTimeOfDay,
  onTogglePauseCycle,
  onToggleGlider,
  onToggleMap,
  onToggleCamp,
  onBoatAction,
  onRestUntilMorning,
  onTalkNpc,
  onToggleAudio,
  onChangeVolume,
  onNewWorld,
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
  const localizedCardinal = translateCardinal(hud.cardinal, lang);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Corners: Pure Minimal Icon Triggers (Everything tucked away by default!) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Live Animated Compass Button + On-Demand Location Pocket Card */}
        <div className="flex flex-col items-start gap-2.5">
          <button
            type="button"
            onClick={toggleInfo}
            data-active={infoOpen ? 'true' : 'false'}
            aria-expanded={infoOpen}
            aria-label={infoOpen ? s.hideLocationAria : s.showLocationAria}
            title={infoOpen ? s.hideLocationTitle : s.showLocationTitle}
            className="ac-icon-btn pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4e9f6e]"
          >
            <AnimatedCompassIcon headingDeg={hud.headingDeg} active={infoOpen} />
          </button>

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
                hud.isSailing) && (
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
                      <span className="font-medium text-[#2d7ea3]">{s.sailingLabel}</span>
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
                      onUiSound('tap', hud.isGliding ? 0.9 : 1.12);
                      onToggleGlider();
                    }}
                    className={`ac-pressable flex items-center gap-2 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap cursor-pointer ${
                      hud.isGliding
                        ? 'bg-[#4e9f6e] text-[#fffdf7]'
                        : 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7]'
                    }`}
                  >
                    <Wind
                      className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                        hud.isGliding ? 'text-[#fffdf7]' : 'text-[#4e9f6e]'
                      }`}
                    />
                    <span>{hud.isGliding ? s.foldGlider : s.glider}</span>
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
                    disabled={!hud.isSailing && !hud.canLaunchBoat}
                    onClick={() => {
                      setSettingsOpen(false);
                      onBoatAction();
                    }}
                    className={`ac-pressable col-span-2 flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap ${
                      hud.isSailing
                        ? 'bg-[#3e8fb5] text-[#fffdf7] cursor-pointer'
                        : hud.canLaunchBoat
                          ? 'bg-[#f2ead8] text-[#3b2f23] hover:bg-[#e8dec7] cursor-pointer'
                          : 'bg-[#f2ead8]/60 text-[#9c8e7c] cursor-not-allowed'
                    }`}
                  >
                    <Anchor
                      className={`ac-wiggle-hover h-4 w-4 shrink-0 ${
                        hud.isSailing
                          ? 'text-[#fffdf7]'
                          : hud.canLaunchBoat
                            ? 'text-[#3e8fb5]'
                            : 'text-[#b5a790]'
                      }`}
                    />
                    <span>{hud.isSailing ? s.leaveBoat : s.launchBoat}</span>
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
                      <span>{s.ctrlMap}</span>
                      <span className="font-mono-tabular font-medium text-[#3b2f23] whitespace-nowrap">
                        {s.ctrlMapKeys}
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

                <button
                  type="button"
                  onClick={() => {
                    onUiSound('open');
                    setSettingsOpen(false);
                    onNewWorld();
                  }}
                  title={`${s.currentSeedPrefix} ${hud.seed}`}
                  className="ac-pressable flex w-full items-center justify-center gap-2 rounded-xl bg-[#f2ead8] px-3 py-2 text-[12.5px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] cursor-pointer"
                >
                  <RefreshCw className="ac-wiggle-hover h-3.5 w-3.5 text-[#4e9f6e]" />
                  <span>{s.generateNewWorld}</span>
                </button>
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
            {discovery.kingdom && <KingdomCrest crest={discovery.kingdom} size={34} className="shrink-0" />}
            <div className={discovery.kingdom ? 'text-left' : 'text-center'}>
              <div className="text-[11px] font-semibold tracking-wide text-[#4e9f6e]">
                {discovery.subtitle}
              </div>
              <div className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#3b2f23]">
                {discovery.name}
              </div>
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

      {/* Bottom-Center: ONLY Contextual Prompts (Talk to NPC / Rest at Inn or Camp / Boat) */}
      <div className="pointer-events-none flex flex-col items-center pb-1">
        {(hud.nearbyNpc || hud.restPrompt || hud.boatPrompt) && !hud.sleepState?.active && (
          <div className="ac-pop-up pointer-events-auto flex flex-wrap items-center justify-center gap-2.5">
            {hud.nearbyNpc && (
              <button
                type="button"
                onClick={onTalkNpc}
                className="ac-paper ac-pressable flex items-center gap-2.5 rounded-full px-5 py-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquare className="ac-float-gentle h-4 w-4 text-[#4e9f6e] shrink-0" />
                <span className="text-[13.5px] font-semibold text-[#3b2f23]">
                  {s.talkToPrefix} {hud.nearbyNpc.name}
                </span>
                <span className="text-[#b5a790]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-[#766654]">
                  {hud.nearbyNpc.roleTitle}
                  {hud.nearbyNpc.activityLabel ? ` (${hud.nearbyNpc.activityLabel})` : ''}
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

            {hud.boatPrompt && (
              <button
                type="button"
                onClick={onBoatAction}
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
  );
};
