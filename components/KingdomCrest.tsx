import React, { useId } from 'react';
import { FlagEmblem, FlagPattern, KingdomCrestData } from '../types';

interface KingdomCrestProps {
  crest: KingdomCrestData;
  size?: number;
  className?: string;
}

const SHIELD_PATH = 'M16 2 L29 6.5 V17.5 C29 25.2 22.8 31 16 34 C9.2 31 3 25.2 3 17.5 V6.5 Z';

function renderPattern(pattern: FlagPattern, primary: string, secondary: string): React.ReactNode {
  switch (pattern) {
    case 'bicolor_v':
      return (
        <>
          <rect x="0" y="0" width="16" height="36" fill={primary} />
          <rect x="16" y="0" width="16" height="36" fill={secondary} />
        </>
      );
    case 'bicolor_h':
      return (
        <>
          <rect x="0" y="0" width="32" height="17" fill={primary} />
          <rect x="0" y="17" width="32" height="19" fill={secondary} />
        </>
      );
    case 'quartered':
      return (
        <>
          <rect x="0" y="0" width="16" height="17" fill={primary} />
          <rect x="16" y="0" width="16" height="17" fill={secondary} />
          <rect x="0" y="17" width="16" height="19" fill={secondary} />
          <rect x="16" y="17" width="16" height="19" fill={primary} />
        </>
      );
    case 'chevron':
      return (
        <>
          <rect x="0" y="0" width="32" height="36" fill={primary} />
          <polygon points="0,24 16,12 32,24 32,36 0,36" fill={secondary} />
        </>
      );
    case 'cross':
      return (
        <>
          <rect x="0" y="0" width="32" height="36" fill={primary} />
          <rect x="13" y="0" width="6" height="36" fill={secondary} />
          <rect x="0" y="14" width="32" height="6" fill={secondary} />
        </>
      );
    case 'nordic':
      return (
        <>
          <rect x="0" y="0" width="32" height="36" fill={primary} />
          <rect x="9.5" y="0" width="5.5" height="36" fill={secondary} />
          <rect x="0" y="14" width="32" height="5.5" fill={secondary} />
        </>
      );
  }
}

function renderEmblem(emblem: FlagEmblem, color: string): React.ReactNode {
  switch (emblem) {
    case 'crown':
      return (
        <path
          d="M9.5 21.5 L8.5 13.5 L12.8 16.8 L16 11.5 L19.2 16.8 L23.5 13.5 L22.5 21.5 Z"
          fill={color}
          stroke="rgba(10,14,22,0.45)"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      );
    case 'sun':
      return (
        <g fill={color} stroke="rgba(10,14,22,0.4)" strokeWidth="0.7">
          <circle cx="16" cy="17" r="4.2" />
          <path d="M16 9.5 L17.3 12.2 H14.7 Z M16 24.5 L17.3 21.8 H14.7 Z M8.5 17 L11.2 15.7 V18.3 Z M23.5 17 L20.8 15.7 V18.3 Z" />
        </g>
      );
    case 'anchor':
      return (
        <g fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="16" cy="11.5" r="1.8" />
          <line x1="16" y1="13.5" x2="16" y2="23.5" />
          <line x1="12.5" y1="15.8" x2="19.5" y2="15.8" />
          <path d="M10.8 20.2 C11.5 23.4 20.5 23.4 21.2 20.2" />
        </g>
      );
    case 'tower':
      return (
        <path
          d="M11 23 V12.5 H13 V14.5 H15 V12.5 H17 V14.5 H19 V12.5 H21 V23 Z"
          fill={color}
          stroke="rgba(10,14,22,0.42)"
          strokeWidth="0.85"
          strokeLinejoin="round"
        />
      );
    case 'tree':
      return (
        <g fill={color} stroke="rgba(10,14,22,0.4)" strokeWidth="0.75">
          <polygon points="16,9.5 10.5,17.5 13,17.5 9.8,21.5 22.2,21.5 19,17.5 21.5,17.5" />
          <rect x="14.7" y="21.2" width="2.6" height="3.2" />
        </g>
      );
    case 'star':
      return (
        <polygon
          points="16,9.8 17.8,14.6 22.8,14.8 18.8,17.9 20.2,22.8 16,19.9 11.8,22.8 13.2,17.9 9.2,14.8 14.2,14.6"
          fill={color}
          stroke="rgba(10,14,22,0.42)"
          strokeWidth="0.85"
          strokeLinejoin="round"
        />
      );
    case 'fleur':
      return (
        <path
          d="M16 9.8 C18.2 13 18.2 16.5 16 19.5 C13.8 16.5 13.8 13 16 9.8 Z M10.5 16.5 C12.5 14.5 14.5 15.8 15 19.2 C12.2 19.5 10.2 18.4 10.5 16.5 Z M21.5 16.5 C19.5 14.5 17.5 15.8 17 19.2 C19.8 19.5 21.8 18.4 21.5 16.5 Z M13.2 21 H18.8 V23 H13.2 Z"
          fill={color}
          stroke="rgba(10,14,22,0.4)"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
      );
    case 'shield':
      return (
        <path
          d="M16 10.8 L21.2 12.6 V17.4 C21.2 20.6 18.8 22.8 16 24 C13.2 22.8 10.8 20.6 10.8 17.4 V12.6 Z"
          fill={color}
          stroke="rgba(10,14,22,0.45)"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      );
  }
}

export const KingdomCrest: React.FC<KingdomCrestProps> = ({
  crest,
  size = 24,
  className = '',
}) => {
  const clipId = useId();
  const height = Math.round(size * 1.125);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 32 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={SHIELD_PATH} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {renderPattern(crest.pattern, crest.primaryHex, crest.secondaryHex)}
        {/* Subtle vertical heraldic gloss for depth */}
        <rect x="16" y="0" width="16" height="36" fill="rgba(8, 12, 20, 0.14)" />
        {renderEmblem(crest.emblem, crest.accentHex)}
      </g>

      {/* Crisp metallic heraldic border */}
      <path
        d={SHIELD_PATH}
        stroke="#f3d88b"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  );
};
