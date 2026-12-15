import React from 'react';
import { AchievementCategory, AchievementEmblemKind, AchievementTier } from '../types';

interface AchievementBadgeEmblemProps {
  emblem: AchievementEmblemKind;
  category: AchievementCategory;
  tier: AchievementTier;
  unlocked: boolean;
  size?: number;
  className?: string;
}

const TIER_METALS: Record<
  AchievementTier,
  { rimOuter: string; rimInner: string; rimHighlight: string }
> = {
  bronze: {
    rimOuter: '#9b5c2e',
    rimInner: '#c9884e',
    rimHighlight: '#e8ba86',
  },
  silver: {
    rimOuter: '#667584',
    rimInner: '#a7b4c2',
    rimHighlight: '#e3ebf2',
  },
  gold: {
    rimOuter: '#a66d12',
    rimInner: '#dda02c',
    rimHighlight: '#fae091',
  },
};

const CATEGORY_ENAMEL: Record<
  AchievementCategory,
  { bg: string; inner: string; ink: string; accent: string }
> = {
  alpine: {
    bg: '#2c5878',
    inner: '#3a6f94',
    ink: '#f8fafc',
    accent: '#9bd8f5',
  },
  caves: {
    bg: '#284540',
    inner: '#355c55',
    ink: '#eefaf6',
    accent: '#63d6be',
  },
  landmarks: {
    bg: '#6d392b',
    inner: '#874837',
    ink: '#fff7e6',
    accent: '#f4c668',
  },
};

function renderMotif(emblem: AchievementEmblemKind, ink: string, accent: string): React.ReactNode {
  switch (emblem) {
    case 'peak_snow':
      return (
        <g>
          <path d="M12 37 L24 15 L36 37 Z" fill={ink} opacity="0.92" />
          <path d="M24 15 L29.5 25 L26 23.5 L24 26 L21.5 23.5 L18.5 25 Z" fill={accent} />
        </g>
      );
    case 'peak_cloud':
      return (
        <g>
          <path d="M10 37 L20 19 L27 31 L31 24 L38 37 Z" fill={ink} opacity="0.9" />
          <path
            d="M15 17 C15 14.8 17 13.5 19 14 C19.8 12.2 22.8 12.2 23.8 14 C25.6 13.8 27 15.1 27 16.8 C27 18.2 25.8 19 24.4 19 L17.2 19 C15.9 19 15 18.1 15 17 Z"
            fill={accent}
          />
        </g>
      );
    case 'peak_crown':
      return (
        <g>
          <path d="M11 37 L24 17 L37 37 Z" fill={ink} opacity="0.92" />
          <path d="M18 14 L20.5 9.5 L24 13 L27.5 9.5 L30 14 Z" fill={accent} />
          <circle cx="24" cy="24" r="2.2" fill={accent} />
        </g>
      );
    case 'waterfall':
      return (
        <g>
          <path d="M12 16 H27 V34 H12 Z" fill={ink} opacity="0.26" />
          <path
            d="M21 15 V33 M25.5 15 V33 M30 18 V33"
            stroke={ink}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M13 35 Q18.5 32.5 24 35 T35 35"
            fill="none"
            stroke={accent}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
      );
    case 'cave_arch':
      return (
        <g>
          <path
            d="M12 36 V25 C12 17.5 17.2 13 24 13 C30.8 13 36 17.5 36 25 V36 H29.5 V26 C29.5 22.4 27.1 20 24 20 C20.9 20 18.5 22.4 18.5 26 V36 Z"
            fill={ink}
            opacity="0.92"
          />
          <circle cx="24" cy="28" r="2.3" fill={accent} />
        </g>
      );
    case 'cave_depth':
      return (
        <g>
          <path d="M14 14 H34 L30 22 H18 Z" fill={ink} opacity="0.55" />
          <path d="M24 19 V35 M18.5 29.5 L24 35 L29.5 29.5" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="17" cy="24" r="1.6" fill={accent} />
          <circle cx="31" cy="24" r="1.6" fill={accent} />
        </g>
      );
    case 'cave_crystal':
      return (
        <g>
          <polygon points="24,11 29.5,21 26.5,36 21.5,36 18.5,21" fill={accent} />
          <polygon points="15.5,20 19,25 18,36 13.5,36 12.5,26" fill={ink} opacity="0.88" />
          <polygon points="32.5,20 35.5,26 34.5,36 30,36 29,25" fill={ink} opacity="0.88" />
        </g>
      );
    case 'cave_compass':
      return (
        <g>
          <circle cx="24" cy="24" r="11" fill="none" stroke={ink} strokeWidth="2.2" opacity="0.85" />
          <polygon points="24,14 27.5,24 24,22 20.5,24" fill={accent} />
          <polygon points="24,34 20.5,24 24,26 27.5,24" fill={ink} opacity="0.8" />
          <circle cx="24" cy="24" r="2" fill={ink} />
        </g>
      );
    case 'ruins':
      return (
        <g>
          <rect x="13" y="33" width="22" height="3" rx="1" fill={ink} />
          <rect x="15.5" y="18" width="4" height="15" rx="0.8" fill={ink} opacity="0.92" />
          <rect x="28.5" y="21" width="4" height="12" rx="0.8" fill={ink} opacity="0.92" />
          <path d="M13.5 18 L24 13 L29 16 L24 17.5 L13.5 19.5 Z" fill={accent} />
        </g>
      );
    case 'lighthouse':
      return (
        <g>
          <polygon points="20.5,19 27.5,19 29.5,36 18.5,36" fill={ink} opacity="0.94" />
          <rect x="21" y="14" width="6" height="5" fill={accent} />
          <polygon points="19.5,14 24,10 28.5,14" fill={ink} />
          <path d="M12 16.5 L19 16.5 M29 16.5 L36 16.5" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'observatory':
      return (
        <g>
          <path d="M14 26 C14 19 18.5 14.5 24 14.5 C29.5 14.5 34 19 34 26 Z" fill={ink} opacity="0.92" />
          <rect x="13" y="26" width="22" height="9.5" rx="1.5" fill={ink} opacity="0.78" />
          <path d="M25 19 L34 12" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="16.5" cy="13" r="1.5" fill={accent} />
        </g>
      );
    case 'megalith':
      return (
        <g>
          <rect x="14" y="19" width="5" height="16" rx="1" fill={ink} opacity="0.9" />
          <rect x="29" y="19" width="5" height="16" rx="1" fill={ink} opacity="0.9" />
          <rect x="12" y="14.5" width="24" height="4.8" rx="1.2" fill={accent} />
          <rect x="21.8" y="24" width="4.4" height="11" rx="0.8" fill={ink} opacity="0.58" />
        </g>
      );
    case 'wonder':
      return (
        <g>
          <polygon points="24,12 36,34 12,34" fill={ink} opacity="0.9" />
          <path d="M16.5 27 H31.5 M19.5 21.5 H28.5" stroke={accent} strokeWidth="2" />
          <circle cx="24" cy="11.5" r="2.2" fill={accent} />
        </g>
      );
    case 'chronicle':
      return (
        <g>
          <polygon
            points="24,11 27.2,18.6 35.5,19.3 29.2,24.7 31.1,32.8 24,28.5 16.9,32.8 18.8,24.7 12.5,19.3 20.8,18.6"
            fill={accent}
          />
          <circle cx="24" cy="23" r="3.4" fill={ink} />
        </g>
      );
  }
}

export const AchievementBadgeEmblem: React.FC<AchievementBadgeEmblemProps> = ({
  emblem,
  category,
  tier,
  unlocked,
  size = 52,
  className = '',
}) => {
  const metal = TIER_METALS[tier];
  const enamel = CATEGORY_ENAMEL[category];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Outer Octagonal Explorer Seal */}
      <polygon
        points="24,2 37.5,6.5 46,20 43.5,34.5 32,45 16,45 4.5,34.5 2,20 10.5,6.5"
        fill={unlocked ? metal.rimOuter : '#d9ceb8'}
      />
      <circle
        cx="24"
        cy="24"
        r="20.2"
        fill={unlocked ? metal.rimInner : '#e7dec9'}
        stroke={unlocked ? metal.rimHighlight : '#c9bda4'}
        strokeWidth="1.4"
      />
      {/* Enamel Inner Disc */}
      <circle
        cx="24"
        cy="24"
        r="16.4"
        fill={unlocked ? enamel.bg : '#efe7d6'}
      />
      <circle
        cx="24"
        cy="24"
        r="14.2"
        fill={unlocked ? enamel.inner : '#e8dec7'}
        stroke={unlocked ? metal.rimHighlight : '#d2c5ab'}
        strokeWidth="0.9"
        strokeDasharray={unlocked ? undefined : '2.2 2.2'}
      />
      {/* Center Hand-Crafted Motif */}
      {renderMotif(
        emblem,
        unlocked ? enamel.ink : '#aba08c',
        unlocked ? enamel.accent : '#c2b69e'
      )}
    </svg>
  );
};
