import React, { useState } from 'react';
import {
  Compass,
  Play,
  RefreshCw,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Language, translateBiome } from '../i18n';
import { BiomeId } from '../types';

const LOGO_EMBLEM_URL = new URL(
  '../src/assets/images/voxelverse_logo_emblem_1797076992669.jpg',
  import.meta.url
).href;

interface MainMenuProps {
  lang: Language;
  seed: number;
  regionName: string;
  biome: BiomeId;
  audioEnabled: boolean;
  hasVisitedBefore: boolean;
  onPlay: () => void;
  onCustomizeCharacter: () => void;
  onNewWorld: () => void;
  onChangeLanguage: (lang: Language) => void;
  onToggleAudio: () => void;
  onUiSound: (kind: 'open' | 'close' | 'tap', pitchMult?: number) => void;
}

/** Crisp handcrafted SVG fallback emblem if the generated crest image ever fails to load */
const FallbackCrestSvg: React.FC = () => (
  <svg
    viewBox="0 0 120 120"
    className="h-full w-full"
    fill="none"
    aria-hidden="true"
  >
    <rect width="120" height="120" fill="#1e2b3c" />
    <circle cx="60" cy="60" r="52" stroke="#d8ad52" strokeWidth="4" fill="#22354a" />
    <polygon points="60,24 88,68 32,68" fill="#4e9f6e" />
    <polygon points="60,34 78,68 42,68" fill="#6bc088" />
    <rect x="52" y="42" width="16" height="26" fill="#e9dfc7" />
    <polygon points="50,42 60,28 70,42" fill="#c96b38" />
    <path d="M24 72 H96 L84 92 H36 Z" fill="#8b6f4e" />
    <path d="M62 68 H74 L70 92 H60 Z" fill="#47b8d8" />
  </svg>
);

export const MainMenu: React.FC<MainMenuProps> = ({
  lang,
  seed,
  regionName,
  biome,
  audioEnabled,
  hasVisitedBefore,
  onPlay,
  onCustomizeCharacter,
  onNewWorld,
  onChangeLanguage,
  onToggleAudio,
  onUiSound,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const isFr = lang === 'fr';

  const playLabel = hasVisitedBefore
    ? isFr
      ? 'Continuer'
      : 'Continue'
    : isFr
      ? 'Jouer'
      : 'Play';

  const subtitle = isFr
    ? 'Exploration libre en monde voxel'
    : 'Open-world voxel exploration';

  const biomeLabel = translateBiome(biome, lang);

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="VoxelVerse Explorer"
    >
      {/* Measured atmospheric vignette scrim over live 3D voxel panorama (no backdrop-filter over WebGL) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 72% 78% at 50% 48%, rgba(20, 31, 44, 0.56) 0%, rgba(16, 26, 38, 0.28) 62%, rgba(14, 22, 33, 0.44) 100%)',
        }}
      />

      {/* Top Bar: Quiet Language & Audio Controls */}
      <div className="relative z-10 flex items-center justify-end gap-3 px-6 pt-5 sm:px-8 sm:pt-6">
        <div
          className="ac-paper flex items-center gap-1 rounded-xl p-1"
          role="group"
          aria-label={isFr ? 'Langue' : 'Language'}
        >
          <button
            type="button"
            onClick={() => {
              onUiSound('tap', 1.04);
              onChangeLanguage('fr');
            }}
            className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lang === 'fr'
                ? 'bg-[#4e9f6e] text-[#fffdf7]'
                : 'text-[#5b4d3e] hover:bg-[#efe6d2]'
            }`}
          >
            FR
          </button>
          <button
            type="button"
            onClick={() => {
              onUiSound('tap', 1.04);
              onChangeLanguage('en');
            }}
            className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lang === 'en'
                ? 'bg-[#4e9f6e] text-[#fffdf7]'
                : 'text-[#5b4d3e] hover:bg-[#efe6d2]'
            }`}
          >
            EN
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onUiSound('tap', audioEnabled ? 0.92 : 1.08);
            onToggleAudio();
          }}
          aria-label={
            audioEnabled
              ? isFr
                ? 'Couper le son'
                : 'Mute sound'
              : isFr
                ? 'Activer le son'
                : 'Unmute sound'
          }
          title={
            audioEnabled
              ? isFr
                ? 'Couper le son'
                : 'Mute sound'
              : isFr
                ? 'Activer le son'
                : 'Unmute sound'
          }
          className="ac-icon-btn flex h-11 w-11 items-center justify-center rounded-full cursor-pointer shrink-0"
        >
          {audioEnabled ? (
            <Volume2 className="h-[18px] w-[18px] text-[#3b2f23]" />
          ) : (
            <VolumeX className="h-[18px] w-[18px] text-[#8a7966]" />
          )}
        </button>
      </div>

      {/* Center Hero Logo Lockup + Primary Action Stack */}
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-col items-center px-6 py-4 text-center">
        {/* Handcrafted Voxel Compass Medallion Logo */}
        <div
          className="ac-pop-in relative mb-5 h-32 w-32 sm:h-36 sm:w-36 rounded-full p-[4px]"
          style={{
            background:
              'linear-gradient(145deg, #f3d58d 0%, #c89438 48%, #8f621c 100%)',
            boxShadow:
              '0 18px 42px rgba(10, 18, 28, 0.48), 0 4px 12px rgba(10, 18, 28, 0.28)',
          }}
        >
          <div className="h-full w-full overflow-hidden rounded-full bg-[#1e2c3d]">
            {!imgFailed ? (
              <img
                src={LOGO_EMBLEM_URL}
                alt="VoxelVerse Explorer emblem"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full scale-[1.22] object-cover object-center"
              />
            ) : (
              <FallbackCrestSvg />
            )}
          </div>
        </div>

        {/* Semantic Brand Wordmark */}
        <div className="ac-pop-up flex flex-col items-center">
          <h1
            className="font-display font-semibold tracking-tight text-[#fffdf7]"
            style={{
              fontSize: 'clamp(2.4rem, 5.2vw, 3.65rem)',
              lineHeight: 1.04,
              textWrap: 'balance',
              textShadow:
                '0 4px 20px rgba(12, 20, 30, 0.58), 0 1px 3px rgba(12, 20, 30, 0.72)',
            }}
          >
            VoxelVerse
          </h1>

          <p
            className="mt-1.5 font-display text-lg font-normal tracking-[0.14em] text-[#f5e3b8] sm:text-xl"
            style={{
              textShadow: '0 2px 10px rgba(12, 20, 30, 0.65)',
            }}
          >
            {isFr ? 'Explorateur' : 'Explorer'}
          </p>

          <p
            className="mt-2.5 text-sm font-medium text-[#eef4fa]"
            style={{
              textShadow: '0 1px 8px rgba(12, 20, 30, 0.72)',
            }}
          >
            {subtitle}
          </p>
        </div>

        {/* Clean Storybook Action Card */}
        <div className="ac-paper ac-pop-up mt-7 w-full max-w-[330px] rounded-3xl p-5">
          <div className="flex flex-col gap-3">
            {/* Single Dominant Primary CTA */}
            <button
              type="button"
              onClick={() => {
                onUiSound('open', 1.06);
                onPlay();
              }}
              className="ac-pressable flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#4e9f6e] px-5 py-3 text-[15px] font-semibold text-[#fffdf7] shadow-[0_8px_20px_rgba(45,108,71,0.32)] hover:bg-[#3f8b5d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b8257] whitespace-nowrap cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current shrink-0" />
              <span>{playLabel}</span>
            </button>

            {/* Secondary Actions */}
            <button
              type="button"
              onClick={() => {
                onUiSound('open', 1.0);
                onCustomizeCharacter();
              }}
              className="ac-pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#f2ead8] px-4 py-2.5 text-[14px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b89b6a] whitespace-nowrap cursor-pointer"
            >
              <User className="h-4 w-4 text-[#c87228] shrink-0" />
              <span>
                {isFr ? 'Personnaliser le voyageur' : 'Customize Traveler'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onUiSound('tap', 0.96);
                onNewWorld();
              }}
              className="ac-pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#f2ead8] px-4 py-2.5 text-[14px] font-medium text-[#3b2f23] hover:bg-[#e8dec7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b89b6a] whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-4 w-4 text-[#4e9f6e] shrink-0" />
              <span>{isFr ? 'Nouveau monde' : 'New World'}</span>
            </button>
          </div>

          {/* Quiet Unboxed World Metadata (Zero Pills, Tabular Numerals) */}
          <div className="mt-4 flex items-center justify-center gap-2 border-t border-[#e4dac5] pt-3.5 text-xs text-[#6f5f4d]">
            <Compass className="h-3.5 w-3.5 text-[#4e9f6e] shrink-0" aria-hidden="true" />
            <span className="font-mono-tabular font-medium text-[#4a3c2d]">
              #{seed}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{regionName || biomeLabel}</span>
          </div>
        </div>
      </main>

      {/* Quiet Bottom Hint (No telemetry or status clutter) */}
      <footer className="relative z-10 px-6 pb-5 text-center">
        <p
          className="text-xs font-medium text-[#f2f6fa]/90"
          style={{ textShadow: '0 1px 6px rgba(12, 20, 30, 0.72)' }}
        >
          {isFr
            ? 'ZQSD / Flèches pour marcher · Souris pour regarder · M pour la carte'
            : 'WASD / Arrows to walk · Mouse to look · M for world map'}
        </p>
      </footer>
    </div>
  );
};
