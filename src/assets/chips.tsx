import React, { useId } from 'react';
import { useCustomization } from '../storage/CustomizationContext';
import type { ChipStyleId, TeamId } from '../types';

export interface CasinoChipSvgProps {
  team: TeamId;
  locked?: boolean;
  ghost?: boolean;
  animateDrop?: boolean;
  size?: 'sm' | 'md' | 'lg';
  chipStyle?: ChipStyleId;
  className?: string;
}

const SIZE_PX: Record<'sm' | 'md' | 'lg', number> = {
  sm: 24,
  md: 42,
  lg: 56,
};

const CHIP_PALETTE: Record<
  TeamId,
  {
    top: string;
    mid: string;
    deep: string;
    rimDark: string;
    inlay: string;
    emblem: string;
    ringStroke: string;
    gemLight: string;
  }
> = {
  blue: {
    top: '#2a62c4',
    mid: '#17479a',
    deep: '#0b2556',
    rimDark: '#061630',
    inlay: '#f7efe0',
    emblem: '#eff6ff',
    ringStroke: '#93c5fd',
    gemLight: '#93c5fd',
  },
  red: {
    top: '#c42030',
    mid: '#9f1624',
    deep: '#620c16',
    rimDark: '#3a060c',
    inlay: '#f8efe2',
    emblem: '#fff1f2',
    ringStroke: '#fda4af',
    gemLight: '#fda4af',
  },
  green: {
    top: '#12945a',
    mid: '#0d7347',
    deep: '#064229',
    rimDark: '#032416',
    inlay: '#fbf3de',
    emblem: '#ecfdf5',
    ringStroke: '#f2d991',
    gemLight: '#6ee7b7',
  },
};

export function CasinoChipSvg({
  team,
  locked = false,
  ghost = false,
  animateDrop = false,
  size = 'md',
  chipStyle: chipStyleProp,
  className,
}: CasinoChipSvgProps): React.JSX.Element {
  const { chipStyle: contextChipStyle } = useCustomization();
  const activeStyle: ChipStyleId = chipStyleProp ?? contextChipStyle;

  const uid = useId().replace(/:/g, '');
  const bodyGradId = `chip-body-${uid}`;
  const goldGradId = `chip-gold-${uid}`;
  const silverGradId = `chip-silver-${uid}`;
  const shadowGradId = `chip-shadow-${uid}`;

  const palette = CHIP_PALETTE[team];
  const px = SIZE_PX[size];

  if (ghost) {
    return (
      <svg
        width={px}
        height={px}
        viewBox="0 0 64 64"
        className={className}
        aria-label={`${team} chip ghost`}
        role="img"
        opacity={0.18}
      >
        <circle cx="32" cy="32" r="24" fill="none" stroke={palette.mid} strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r="24"
          fill="none"
          stroke={palette.inlay}
          strokeWidth="2.5"
          strokeDasharray="6 6"
        />
        <circle
          cx="32"
          cy="32"
          r="15"
          fill="none"
          stroke={locked ? '#f2d991' : palette.ringStroke}
          strokeWidth="1.6"
        />
      </svg>
    );
  }

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      className={className}
      style={
        animateDrop
          ? { animation: 'chip-drop-bounce3 580ms cubic-bezier(0.22, 1, 0.36, 1) both' }
          : undefined
      }
      aria-label={`${team} chip${locked ? ' (locked sequence)' : ''}`}
      role="img"
    >
      <defs>
        <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#000000" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={bodyGradId} cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="58%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.deep} />
        </radialGradient>
        <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff1b8" />
          <stop offset="45%" stopColor="#d8b35e" />
          <stop offset="100%" stopColor="#8d661b" />
        </linearGradient>
        <linearGradient id={silverGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
      </defs>

      {/* Soft grounded drop shadow */}
      <ellipse cx="32" cy="35.5" rx="26.5" ry="25.5" fill={`url(#${shadowGradId})`} />

      {activeStyle === 'royal-crown' ? (
        /* 2. SOVEREIGN COIN — milled gold rim, sunburst rays & royal crown */
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill={`url(#${goldGradId})`}
            stroke="#4c3408"
            strokeWidth="1.2"
          />
          <circle
            cx="32"
            cy="32"
            r="24.2"
            fill="none"
            stroke="#5a3f0b"
            strokeWidth="1.6"
            strokeDasharray="2 2.2"
            opacity="0.7"
          />
          <circle cx="32" cy="32" r="21.5" fill={`url(#${bodyGradId})`} />
          <circle
            cx="32"
            cy="32"
            r="17.5"
            fill="none"
            stroke={`url(#${goldGradId})`}
            strokeWidth="1.3"
            strokeDasharray="1.8 2.6"
          />
          {/* Royal crown centerpiece */}
          <g transform="translate(32, 33)">
            <path
              d="M-11 5.5L-13-6l6.5 4.2L0-10l6.5 8.2L13-6 11 5.5z"
              fill={`url(#${goldGradId})`}
              stroke="#463008"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <rect x="-10" y="6.2" width="20" height="3" rx="1.4" fill="#fff1b8" stroke="#463008" strokeWidth="0.6" />
          </g>
        </g>
      ) : activeStyle === 'gem-jewel' ? (
        /* 3. FACETED GEM — jewel-cut octagonal crystal enamel disc with platinum bezel */
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill={`url(#${silverGradId})`}
            stroke="#1e293b"
            strokeWidth="1.2"
          />
          <circle cx="32" cy="32" r="23" fill={palette.deep} />
          {/* Outer octagonal jewel facets */}
          <polygon
            points="32,9 48,16 55,32 48,48 32,55 16,48 9,32 16,16"
            fill={`url(#${bodyGradId})`}
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1"
          />
          {/* Inner glossy table facet */}
          <polygon
            points="32,16 43,21 48,32 43,43 32,48 21,43 16,32 21,21"
            fill={palette.top}
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="0.9"
            opacity="0.88"
          />
          {/* Facet highlight wedge */}
          <polygon points="32,16 43,21 32,32 21,21" fill="#ffffff" opacity="0.28" />
          <polygon points="32,9 48,16 43,21 32,16" fill="#ffffff" opacity="0.32" />
          <circle cx="32" cy="32" r="5" fill={palette.gemLight} opacity="0.55" />
          {locked && (
            <path
              d="M25 35l-1.5-7.5 4.2 2.8L32 24.5l4.3 5.8 4.2-2.8L39 35z"
              fill={`url(#${goldGradId})`}
              stroke="#3f2b08"
              strokeWidth="0.7"
            />
          )}
        </g>
      ) : activeStyle === 'minimal-ring' ? (
        /* 4. OBSIDIAN SEAL — dark glass domed disc, brushed-metal team ring & engraved ticks */
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="#0b0e14"
            stroke={`url(#${silverGradId})`}
            strokeWidth="1.6"
          />
          <circle cx="32" cy="32" r="23.2" fill={palette.rimDark} />
          <circle
            cx="32"
            cy="32"
            r="20.4"
            fill="none"
            stroke={palette.mid}
            strokeWidth="4.4"
          />
          <circle
            cx="32"
            cy="32"
            r="22.4"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1.8"
            strokeDasharray="1.2 4.6"
            opacity="0.55"
          />
          <circle cx="32" cy="32" r="15.6" fill={`url(#${bodyGradId})`} />
          <ellipse cx="27.5" cy="25" rx="8.5" ry="4.6" fill="#ffffff" opacity="0.16" />
          <circle
            cx="32"
            cy="32"
            r="15.6"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="0.8"
          />
          {locked ? (
            <path
              d="M25 35l-1.5-7.5 4.2 2.8L32 24.5l4.3 5.8 4.2-2.8L39 35z"
              fill={`url(#${goldGradId})`}
              stroke="#3f2b08"
              strokeWidth="0.7"
            />
          ) : (
            <circle cx="32" cy="32" r="3.2" fill="#e2e8f0" opacity="0.85" />
          )}
        </g>
      ) : (
        /* 1. CASINO CLAY (Default) — classic 8-spot Monte Carlo striped casino chip */
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill={palette.rimDark}
            stroke={locked ? `url(#${goldGradId})` : '#fbf6eb'}
            strokeOpacity={locked ? 1 : 0.65}
            strokeWidth={locked ? '1.8' : '1.1'}
          />
          <circle cx="32" cy="32" r="24.5" fill={`url(#${bodyGradId})`} />
          <circle
            cx="32"
            cy="32"
            r="21.5"
            fill="none"
            stroke={palette.inlay}
            strokeWidth="5.2"
            strokeDasharray="6.8 10.08"
            strokeDashoffset="3.4"
            opacity="0.95"
          />
          <circle
            cx="32"
            cy="32"
            r="24.1"
            fill="none"
            stroke="#000000"
            strokeWidth="1.2"
            strokeDasharray="1.4 3.4"
            opacity="0.28"
          />
          <circle
            cx="32"
            cy="32"
            r="16.4"
            fill={palette.deep}
            stroke={`url(#${goldGradId})`}
            strokeWidth={locked ? '2.2' : '1.4'}
          />
          <circle
            cx="32"
            cy="32"
            r="13.8"
            fill={`url(#${bodyGradId})`}
            stroke="rgba(255, 255, 255, 0.22)"
            strokeWidth="0.7"
          />
          {locked ? (
            <g transform="translate(32, 32)">
              <path
                d="M-8.5 4.5L-10-4l5 3 5-6.5L5-1l5-3-1.5 8.5z"
                fill={`url(#${goldGradId})`}
                stroke="#3f2b08"
                strokeWidth="0.7"
                strokeLinejoin="round"
              />
              <rect x="-7.5" y="5" width="15" height="2.4" rx="1" fill="#fff1b8" />
            </g>
          ) : (
            <path
              d="M32 21.8l2.5 6.4 6.8.5-5.2 4.4 1.6 6.7L32 36.2l-5.7 3.6 1.6-6.7-5.2-4.4 6.8-.5z"
              fill={palette.emblem}
              opacity="0.92"
            />
          )}
        </g>
      )}

      {/* Specular 3D top-left rim highlight */}
      <path
        d="M14 21a21 21 0 0 1 28-8"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.4"
      />

      {/* Engraved Gold Crown/Shield Lock Bezel overlay for locked sequences */}
      {locked && (
        <g>
          <circle
            cx="32"
            cy="32"
            r="26.8"
            fill="none"
            stroke={`url(#${goldGradId})`}
            strokeWidth="2.4"
          />
          <circle
            cx="32"
            cy="32"
            r="28.3"
            fill="none"
            stroke="#593f0d"
            strokeWidth="0.9"
            strokeDasharray="3.2 2.4"
          />
          {/* Engraved top-right shield lock seal */}
          <g transform="translate(49, 13)">
            <path
              d="M0-7l6 2.2v4.3c0 3.7-2.6 6.8-6 8.1-3.4-1.3-6-4.4-6-8.1v-4.3z"
              fill={`url(#${goldGradId})`}
              stroke="#3b2807"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <circle cx="0" cy="-1.2" r="1.4" fill="#3b2807" />
            <path d="M-0.9 0h1.8l0.4 3h-2.6z" fill="#3b2807" />
          </g>
        </g>
      )}
    </svg>
  );
}
