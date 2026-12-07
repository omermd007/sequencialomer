import React, { useId } from 'react';
import type { TeamId } from '../types';

export interface CasinoChipSvgProps {
  team: TeamId;
  locked?: boolean;
  ghost?: boolean;
  animateDrop?: boolean;
  size?: 'sm' | 'md' | 'lg';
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
  }
> = {
  blue: {
    top: '#3b82f6',
    mid: '#1e62d0',
    deep: '#10377a',
    rimDark: '#0a214a',
    inlay: '#f7efe0',
    emblem: '#eff6ff',
    ringStroke: '#93c5fd',
  },
  red: {
    top: '#ef4444',
    mid: '#d62839',
    deep: '#8a1320',
    rimDark: '#4f0911',
    inlay: '#f8efe2',
    emblem: '#fff1f2',
    ringStroke: '#fda4af',
  },
  green: {
    top: '#22c57e',
    mid: '#16a364',
    deep: '#0a5b37',
    rimDark: '#052e1b',
    inlay: '#fbf3de',
    emblem: '#ecfdf5',
    ringStroke: '#f2d991',
  },
};

export function CasinoChipSvg({
  team,
  locked = false,
  ghost = false,
  animateDrop = false,
  size = 'md',
  className,
}: CasinoChipSvgProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '');
  const bodyGradId = `chip-body-${uid}`;
  const goldGradId = `chip-gold-${uid}`;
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
        <circle
          cx="32"
          cy="32"
          r="24"
          fill="none"
          stroke={palette.mid}
          strokeWidth="6"
        />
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
          ? { animation: 'chip-drop-bounce 340ms var(--ease-bounce) both' }
          : undefined
      }
      aria-label={`${team} chip${locked ? ' (locked sequence)' : ''}`}
      role="img"
    >
      <defs>
        <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#000000" stopOpacity="0.46" />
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
      </defs>

      {/* Soft grounded drop shadow */}
      <ellipse cx="32" cy="35.5" rx="26.5" ry="25.5" fill={`url(#${shadowGradId})`} />

      {/* Outer high-contrast rim bevel (ensures green pops cleanly on emerald felt) */}
      <circle
        cx="32"
        cy="32"
        r="26"
        fill={palette.rimDark}
        stroke={locked ? `url(#${goldGradId})` : '#fbf6eb'}
        strokeOpacity={locked ? 1 : 0.65}
        strokeWidth={locked ? '1.8' : '1.1'}
      />

      {/* Clay body */}
      <circle cx="32" cy="32" r="24.5" fill={`url(#${bodyGradId})`} />

      {/* 8 Alternating ivory-gold casino edge spots */}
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

      {/* Fine ribbed casino edge ticks */}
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

      {/* Brushed metallic inner bezel ring */}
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

      {/* Center star / royal crest emblem */}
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

      {/* Specular 3D top-left rim highlight */}
      <path
        d="M14 21a21 21 0 0 1 28-8"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.42"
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
