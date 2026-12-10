import React, { useId } from 'react';
import { useCustomization } from '../storage/CustomizationContext';
import type { CardCode, CardStyleId, Rank, Suit } from '../types';

export interface PlayingCardSvgProps {
  code: CardCode;
  variant: 'board' | 'hand';
  selected?: boolean;
  isDead?: boolean;
  isHighlighted?: boolean;
  hasChip?: boolean;
  cardStyle?: CardStyleId;
  boardArtOpacity?: number;
  className?: string;
}

export interface CornerMedallionSvgProps {
  className?: string;
}

const CRIMSON_INK = '#d4192a';
const DEEP_INK = '#111622';

function parseCardCode(code: CardCode): { rank: Rank; suit: Suit; isRed: boolean } {
  const suit = code.slice(-1) as Suit;
  const rank = code.slice(0, -1) as Rank;
  const isRed = suit === 'H' || suit === 'D';
  return { rank, suit, isRed };
}

function SuitGlyph({
  suit,
  cx,
  cy,
  size,
  color,
  opacity = 1,
  inverted = false,
}: {
  suit: Suit;
  cx: number;
  cy: number;
  size: number;
  color: string;
  opacity?: number;
  inverted?: boolean;
}) {
  const scale = size / 22;
  const transform = inverted
    ? `translate(${cx}, ${cy}) rotate(180) scale(${scale})`
    : `translate(${cx}, ${cy}) scale(${scale})`;

  return (
    <g transform={transform} fill={color} opacity={opacity}>
      {suit === 'H' && (
        <path d="M0 10C-5.5 6-10.4 1.9-10.4-3.4c0-3.3 2.5-5.8 5.6-5.8 2.1 0 3.9 1.1 4.8 2.9.9-1.8 2.7-2.9 4.8-2.9 3.1 0 5.6 2.5 5.6 5.8C10.4 1.9 5.5 6 0 10z" />
      )}
      {suit === 'D' && (
        <path d="M0-11C2.5-6.4 5.9-2.7 9.8 0 5.9 2.7 2.5 6.4 0 11-2.5 6.4-5.9 2.7-9.8 0-5.9-2.7-2.5-6.4 0-11z" />
      )}
      {suit === 'S' && (
        <path d="M0-10.8C4-5.9 10-2.1 10 2.9c0 3-2.2 5.1-5 5.1-1.7 0-3-.8-3.8-2 .2 2 .9 3.6 2.5 4.8H-3.7c1.6-1.2 2.3-2.8 2.5-4.8-.8 1.2-2.1 2-3.8 2-2.8 0-5-2.1-5-5.1 0-5 6-8.8 10-13.7z" />
      )}
      {suit === 'C' && (
        <path d="M0-10.4a4.5 4.5 0 0 1 4.5 4.5c0 1.4-.7 2.7-1.7 3.5a4.6 4.6 0 0 1 7.3 3.7 4.6 4.6 0 0 1-4.6 4.6c-1.7 0-3.2-.9-4-2.3.2 2.1.9 4 2.5 5.3H-4c1.6-1.3 2.3-3.2 2.5-5.3-.8 1.4-2.3 2.3-4 2.3a4.6 4.6 0 0 1-4.6-4.6 4.6 4.6 0 0 1 7.3-3.7 4.4 4.4 0 0 1-1.7-3.5A4.5 4.5 0 0 1 0-10.4z" />
      )}
    </g>
  );
}

/**
 * Illustrated Royal King Face Portrait (drawn cleanly in a 64x66 local frame centered around x=0, y=0)
 */
function KingPortrait({
  suit,
  isRed,
  tx,
  ty,
  scale = 1,
}: {
  suit: Suit;
  isRed: boolean;
  tx: number;
  ty: number;
  scale?: number;
}) {
  const robe = isRed ? '#b91c2c' : '#1b355e';
  const robeDark = isRed ? '#7f111d' : '#10213d';
  const accent = isRed ? '#f6d57a' : '#e5c15d';
  const ink = isRed ? CRIMSON_INK : DEEP_INK;

  return (
    <g transform={`translate(${tx}, ${ty}) scale(${scale})`}>
      {/* Royal arch backdrop */}
      <rect
        x="-26"
        y="-30"
        width="52"
        height="62"
        rx="10"
        fill={isRed ? '#fdf1e8' : '#eef2f9'}
        stroke={accent}
        strokeWidth="1.8"
      />
      {/* Robe & shoulders */}
      <path
        d="M-23 31 C-23 15 -14 10 0 10 C14 10 23 15 23 31 Z"
        fill={robe}
        stroke={robeDark}
        strokeWidth="1.2"
      />
      {/* Ermine gold collar */}
      <path
        d="M-16 13 C-8 19 8 19 16 13 L12 24 C4 27 -4 27 -12 24 Z"
        fill="#fff8eb"
        stroke={accent}
        strokeWidth="1.3"
      />
      {/* Center suit brooch on robe */}
      <SuitGlyph suit={suit} cx={0} cy={22} size={10} color={ink} />

      {/* Royal hair sides */}
      <path
        d="M-16 -7 C-19 2 -17 11 -11 13 L-10 3 Z M16 -7 C19 2 17 11 11 13 L10 3 Z"
        fill="#5c3d28"
      />

      {/* Face */}
      <ellipse cx="0" cy="-2" rx="13.5" ry="15" fill="#f7d5b2" stroke="#8b5d3b" strokeWidth="1.1" />

      {/* Royal beard & mustache */}
      <path
        d="M-13 2 C-12 12 -6 17 0 18 C6 17 12 12 13 2 C9 7 4 9 0 9 C-4 9 -9 7 -13 2 Z"
        fill="#6b472f"
      />
      <path
        d="M-8 5 C-4 2 -1 4 0 5 C1 4 4 2 8 5 C5 8 2 8 0 7 C-2 8 -5 8 -8 5 Z"
        fill="#4d311f"
      />
      {/* Mouth */}
      <path d="M-3.5 9.2 Q0 11 3.5 9.2" fill="none" stroke="#9e433c" strokeWidth="1.3" strokeLinecap="round" />

      {/* Eyes & Brows */}
      <path d="M-8.5 -6.5 Q-5 -8.8 -2 -6.5" fill="none" stroke="#3d2516" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M2 -6.5 Q5 -8.8 8.5 -6.5" fill="none" stroke="#3d2516" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="-5.2" cy="-2.8" rx="2.4" ry="1.9" fill="#ffffff" />
      <ellipse cx="5.2" cy="-2.8" rx="2.4" ry="1.9" fill="#ffffff" />
      <circle cx="-5.2" cy="-2.8" r="1.4" fill="#181c24" />
      <circle cx="5.2" cy="-2.8" r="1.4" fill="#181c24" />
      <circle cx="-4.7" cy="-3.3" r="0.5" fill="#ffffff" />
      <circle cx="5.7" cy="-3.3" r="0.5" fill="#ffffff" />
      {/* Nose */}
      <path d="M0 -3 L-1.2 1.8 L1.4 2" fill="none" stroke="#b9835b" strokeWidth="1.2" strokeLinecap="round" />

      {/* Jeweled Gold Crown */}
      <path
        d="M-15 -11 L-17 -24 L-8 -18 L0 -27 L8 -18 L17 -24 L15 -11 Z"
        fill="#f0c454"
        stroke="#8d6214"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <rect x="-15" y="-13" width="30" height="4.5" rx="2" fill="#d8a32f" stroke="#8d6214" strokeWidth="1" />
      <circle cx="0" cy="-21" r="2.2" fill={ink} />
      <circle cx="-9" cy="-16" r="1.6" fill="#ffffff" opacity="0.9" />
      <circle cx="9" cy="-16" r="1.6" fill="#ffffff" opacity="0.9" />
    </g>
  );
}

/**
 * Illustrated Royal Queen Face Portrait (local 64x66 frame)
 */
function QueenPortrait({
  suit,
  isRed,
  tx,
  ty,
  scale = 1,
}: {
  suit: Suit;
  isRed: boolean;
  tx: number;
  ty: number;
  scale?: number;
}) {
  const gown = isRed ? '#c62038' : '#234272';
  const gownDark = isRed ? '#841223' : '#142848';
  const gold = '#f2c85c';
  const ink = isRed ? CRIMSON_INK : DEEP_INK;

  return (
    <g transform={`translate(${tx}, ${ty}) scale(${scale})`}>
      {/* Royal arch backdrop */}
      <rect
        x="-26"
        y="-30"
        width="52"
        height="62"
        rx="10"
        fill={isRed ? '#fff0f2' : '#eef3fa'}
        stroke={gold}
        strokeWidth="1.8"
      />
      {/* Flowing royal hair behind shoulders */}
      <path
        d="M-17 -10 C-22 4 -21 19 -14 25 L14 25 C21 19 22 4 17 -10 C12 -20 -12 -20 -17 -10 Z"
        fill={isRed ? '#5e2c1d' : '#2c221e'}
      />
      {/* Royal gown */}
      <path
        d="M-23 31 C-22 16 -13 11 0 11 C13 11 22 16 23 31 Z"
        fill={gown}
        stroke={gownDark}
        strokeWidth="1.2"
      />
      {/* Pearl neckline */}
      <path d="M-11 13 Q0 21 11 13" fill="none" stroke="#fff9ef" strokeWidth="2.8" strokeLinecap="round" />
      <SuitGlyph suit={suit} cx={0} cy={23.5} size={10} color="#fff7df" />

      {/* Neck & Face */}
      <rect x="-4" y="8" width="8" height="7" rx="3" fill="#f7d5b4" />
      <ellipse cx="0" cy="-1.5" rx="12.5" ry="14" fill="#fbe0c4" stroke="#a06c4b" strokeWidth="1" />

      {/* Styled bangs / hairline */}
      <path
        d="M-13 -4 C-11 -13 -3 -15 0 -13 C3 -15 11 -13 13 -4 C8 -9 3 -10 0 -8.5 C-3 -10 -8 -9 -13 -4 Z"
        fill={isRed ? '#6f3524' : '#352924'}
      />

      {/* Rosy cheeks */}
      <ellipse cx="-7.5" cy="2.5" rx="2.7" ry="1.6" fill="#f08088" opacity="0.45" />
      <ellipse cx="7.5" cy="2.5" rx="2.7" ry="1.6" fill="#f08088" opacity="0.45" />

      {/* Expressive eyes & lashes */}
      <path d="M-8 -5.5 Q-5 -7.5 -2 -5.5" fill="none" stroke="#3a2318" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M2 -5.5 Q5 -7.5 8 -5.5" fill="none" stroke="#3a2318" strokeWidth="1.3" strokeLinecap="round" />
      <ellipse cx="-5" cy="-2" rx="2.4" ry="2" fill="#ffffff" />
      <ellipse cx="5" cy="-2" rx="2.4" ry="2" fill="#ffffff" />
      <circle cx="-5" cy="-2" r="1.45" fill="#181c24" />
      <circle cx="5" cy="-2" r="1.45" fill="#181c24" />
      <circle cx="-4.5" cy="-2.6" r="0.5" fill="#ffffff" />
      <circle cx="5.5" cy="-2.6" r="0.5" fill="#ffffff" />

      {/* Smile */}
      <path d="M-3.8 6 Q0 9.4 3.8 6" fill="#d4374a" stroke="#9e1e2e" strokeWidth="0.9" strokeLinecap="round" />

      {/* Royal Tiara Crown */}
      <path
        d="M-13 -11 L-15 -22 L-6 -16 L0 -26 L6 -16 L15 -22 L13 -11 Z"
        fill={gold}
        stroke="#8d6214"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="0" cy="-19.5" r="2.2" fill={ink} />
      <circle cx="-8" cy="-14.5" r="1.5" fill="#fff5d6" />
      <circle cx="8" cy="-14.5" r="1.5" fill="#fff5d6" />
    </g>
  );
}

/**
 * Two-Eyed Jack (JD, JC) — Front-facing smiling Knave portrait with BOTH eyes clearly visible + WILD ribbon
 */
function TwoEyedJackPortrait({ suit, isRed }: { suit: Suit; isRed: boolean }) {
  const tunic = isRed ? '#b91c2c' : '#1b355e';
  const cap = isRed ? '#d42034' : '#1e4075';
  const ink = isRed ? CRIMSON_INK : DEEP_INK;

  return (
    <g transform="translate(50, 68)">
      {/* Portrait frame */}
      <rect
        x="-31"
        y="-40"
        width="62"
        height="76"
        rx="9"
        fill={isRed ? '#fff4ea' : '#eef5ff'}
        stroke="#e0b44b"
        strokeWidth="2"
      />
      {/* Feathered plume */}
      <path
        d="M12 -27 C24 -36 30 -28 24 -18 C19 -14 14 -16 12 -21 Z"
        fill="#f5cf67"
        stroke="#9b6e14"
        strokeWidth="1.1"
      />
      {/* Tunic */}
      <path d="M-26 35 C-25 18 -15 12 0 12 C15 12 25 18 26 35 Z" fill={tunic} />
      {/* Gold collar */}
      <path d="M-15 13 L0 24 L15 13" fill="#fff5dc" stroke="#d8a836" strokeWidth="1.5" />
      <SuitGlyph suit={suit} cx={0} cy={27} size={11} color="#fde69a" />

      {/* Hair */}
      <path d="M-16 -9 C-20 1 -18 11 -11 13 L11 13 C18 11 20 1 16 -9 Z" fill="#633a22" />

      {/* Front-facing Face (BOTH eyes clearly drawn!) */}
      <ellipse cx="0" cy="-2" rx="14.5" ry="15.5" fill="#fbdcc0" stroke="#966341" strokeWidth="1.1" />

      {/* Two bright front-facing eyes */}
      <path d="M-10 -7 Q-6 -9.5 -2 -7" fill="none" stroke="#3c2214" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M2 -7 Q6 -9.5 10 -7" fill="none" stroke="#3c2214" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="-6" cy="-2.8" rx="3.2" ry="2.4" fill="#ffffff" stroke="#2c1f17" strokeWidth="0.7" />
      <ellipse cx="6" cy="-2.8" rx="3.2" ry="2.4" fill="#ffffff" stroke="#2c1f17" strokeWidth="0.7" />
      <circle cx="-6" cy="-2.8" r="1.7" fill="#161b24" />
      <circle cx="6" cy="-2.8" r="1.7" fill="#161b24" />
      <circle cx="-5.3" cy="-3.4" r="0.6" fill="#ffffff" />
      <circle cx="6.7" cy="-3.4" r="0.6" fill="#ffffff" />

      {/* Nose & confident grin */}
      <path d="M0 -3 L-1.2 2.2 L1.5 2.4" fill="none" stroke="#b57d56" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M-5.5 6.8 Q0 10.6 5.5 6.8" fill="none" stroke="#9a3a35" strokeWidth="1.6" strokeLinecap="round" />

      {/* Velvet Knave Cap */}
      <path
        d="M-17 -11 C-19 -24 -7 -30 4 -29 C14 -28 19 -21 17 -11 Z"
        fill={cap}
        stroke="#8d6214"
        strokeWidth="1.3"
      />
      <rect x="-17" y="-14" width="34" height="5" rx="2.5" fill="#f0c454" stroke="#8d6214" strokeWidth="1" />
      <SuitGlyph suit={suit} cx={0} cy={-21} size={9} color="#fff7dc" />

      {/* Bright WILD Ribbon */}
      <rect
        x="-34"
        y="30"
        width="68"
        height="19"
        rx="9.5"
        fill="#00c7d9"
        stroke="#ffffff"
        strokeWidth="1.8"
      />
      <text
        x="0"
        y="43"
        textAnchor="middle"
        fontFamily="var(--font-sans)"
        fontWeight="900"
        fontSize="10.5"
        letterSpacing="0.08em"
        fill="#05212a"
      >
        ★ WILD ★
      </text>
      <circle cx="-25" cy="-33" r="2.2" fill={ink} opacity="0.7" />
    </g>
  );
}

/**
 * One-Eyed Jack (JH, JS) — Side-profile Knave portrait (ONLY ONE eye visible!) + REMOVE ribbon
 */
function OneEyedJackPortrait({ suit, isRed }: { suit: Suit; isRed: boolean }) {
  const cloak = isRed ? '#9e1627' : '#18253a';
  const cap = isRed ? '#c81d31' : '#243652';

  return (
    <g transform="translate(50, 68)">
      {/* Portrait frame */}
      <rect
        x="-31"
        y="-40"
        width="62"
        height="76"
        rx="9"
        fill={isRed ? '#fff0f2' : '#eef1f6'}
        stroke="#ff2a6d"
        strokeWidth="2"
      />

      {/* Steel halberd blade behind shoulder */}
      <path
        d="M-21 -32 L-18 28"
        stroke="#707b8c"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M-21 -30 C-29 -24 -29 -13 -21 -8 Z"
        fill="#cbd5e1"
        stroke="#475569"
        strokeWidth="1.1"
      />

      {/* Cloak */}
      <path d="M-25 35 C-24 18 -13 12 1 12 C15 12 24 18 25 35 Z" fill={cloak} />
      <path d="M-10 13 L2 23 L14 13" fill="#f8d882" stroke="#8f6315" strokeWidth="1.2" />
      <SuitGlyph suit={suit} cx={1} cy={27} size={10.5} color="#ffd5df" />

      {/* Back hair in profile */}
      <path d="M-15 -11 C-20 0 -17 12 -9 14 L-2 10 L-4 -12 Z" fill="#422618" />

      {/* Sharp Side-Profile Head facing right (distinctly ONE eye!) */}
      <path
        d="M-7 -15 C4 -16 13 -11 14 -4 L18 1 L13.5 3.5 L14 8 C13 12 8 15 1 15 C-7 15 -11 9 -10 -2 Z"
        fill="#f7d5b4"
        stroke="#92603e"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />

      {/* Single Sharp Profile Eye */}
      <path d="M2 -7.2 Q6.5 -9 10.5 -6.5" fill="none" stroke="#2f1a10" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="6.5" cy="-3.2" rx="3.2" ry="2.2" fill="#ffffff" stroke="#2b1e16" strokeWidth="0.7" />
      <circle cx="7.4" cy="-3.2" r="1.6" fill="#151922" />
      <circle cx="7.9" cy="-3.7" r="0.55" fill="#ffffff" />

      {/* Profile mouth */}
      <path d="M8.5 7.5 Q11.5 8.5 13 7.2" fill="none" stroke="#8f3632" strokeWidth="1.3" strokeLinecap="round" />

      {/* Profile Knave Cap */}
      <path
        d="M-16 -10 C-18 -23 -4 -30 9 -26 C15 -24 17 -17 14 -11 Z"
        fill={cap}
        stroke="#f2c45a"
        strokeWidth="1.3"
      />
      <rect x="-15" y="-14" width="30" height="4.8" rx="2.4" fill="#f0c454" stroke="#8d6214" strokeWidth="1" />
      <SuitGlyph suit={suit} cx={-1} cy={-21} size={8.5} color="#fff7dc" />

      {/* Blazing REMOVE Ribbon */}
      <rect
        x="-34"
        y="30"
        width="68"
        height="19"
        rx="9.5"
        fill="#ff1e6b"
        stroke="#ffffff"
        strokeWidth="1.8"
      />
      <text
        x="0"
        y="43"
        textAnchor="middle"
        fontFamily="var(--font-sans)"
        fontWeight="900"
        fontSize="10"
        letterSpacing="0.08em"
        fill="#ffffff"
      >
        ✕ REMOVE
      </text>
    </g>
  );
}

const CARD_THEME_TOKENS: Record<
  CardStyleId,
  {
    bgStart: string;
    bgEnd: string;
    highlightStart: string;
    highlightEnd: string;
    border: string;
    innerBorder: string;
    redInk: string;
    blackInk: string;
    rankFont: string;
    aceRingFillRed: string;
    aceRingFillBlack: string;
    aceRingStroke: string;
    isMinimalCourt: boolean;
    isOrnateFrame: boolean;
  }
> = {
  'royal-ivory': {
    bgStart: '#ffffff',
    bgEnd: '#f7f1e3',
    highlightStart: '#e4fdff',
    highlightEnd: '#c6f8ff',
    border: '#bfb39b',
    innerBorder: 'rgba(180, 152, 92, 0.28)',
    redInk: CRIMSON_INK,
    blackInk: DEEP_INK,
    rankFont: 'var(--font-sans)',
    aceRingFillRed: 'rgba(212, 25, 42, 0.08)',
    aceRingFillBlack: 'rgba(17, 22, 34, 0.07)',
    aceRingStroke: '#d8b35e',
    isMinimalCourt: false,
    isOrnateFrame: false,
  },
  'noir-gold': {
    bgStart: '#232936',
    bgEnd: '#12161f',
    highlightStart: '#123e4a',
    highlightEnd: '#0b2a36',
    border: '#d8b35e',
    innerBorder: 'rgba(242, 217, 145, 0.34)',
    redInk: '#ff5274',
    blackInk: '#f5d680',
    rankFont: 'var(--font-display)',
    aceRingFillRed: 'rgba(255, 82, 116, 0.16)',
    aceRingFillBlack: 'rgba(245, 214, 128, 0.14)',
    aceRingStroke: '#f5d680',
    isMinimalCourt: false,
    isOrnateFrame: true,
  },
  parchment: {
    bgStart: '#f8edd4',
    bgEnd: '#e6cfa3',
    highlightStart: '#e5f9f6',
    highlightEnd: '#c4efe9',
    border: '#a68246',
    innerBorder: 'rgba(130, 88, 32, 0.42)',
    redInk: '#9e1924',
    blackInk: '#24180d',
    rankFont: 'var(--font-display)',
    aceRingFillRed: 'rgba(158, 25, 36, 0.1)',
    aceRingFillBlack: 'rgba(36, 24, 13, 0.08)',
    aceRingStroke: '#a68246',
    isMinimalCourt: false,
    isOrnateFrame: true,
  },
  tournament: {
    bgStart: '#ffffff',
    bgEnd: '#ffffff',
    highlightStart: '#e6fdff',
    highlightEnd: '#cefaff',
    border: '#cbd5e1',
    innerBorder: 'rgba(148, 163, 184, 0.22)',
    redInk: '#e11d48',
    blackInk: '#0f172a',
    rankFont: 'var(--font-sans)',
    aceRingFillRed: 'rgba(225, 29, 72, 0.06)',
    aceRingFillBlack: 'rgba(15, 23, 42, 0.06)',
    aceRingStroke: '#94a3b8',
    isMinimalCourt: true,
    isOrnateFrame: false,
  },
};

function MinimalCourtBadge({
  rank,
  suit,
  ink,
  cx,
  cy,
  scale = 1,
}: {
  rank: Rank;
  suit: Suit;
  ink: string;
  cx: number;
  cy: number;
  scale?: number;
}) {
  return (
    <g transform={`translate(${cx}, ${cy}) scale(${scale})`}>
      <rect
        x="-23"
        y="-24"
        width="46"
        height="48"
        rx="10"
        fill="rgba(15, 23, 42, 0.04)"
        stroke={ink}
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />
      <path
        d="M-12 -8 L-14 -19 L-6 -13 L0 -21 L6 -13 L14 -19 L12 -8 Z"
        fill="#eab308"
        stroke="#854d0e"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <SuitGlyph suit={suit} cx={0} cy={8} size={26} color={ink} />
      <text
        x="0"
        y="-10.5"
        textAnchor="middle"
        fontFamily="var(--font-sans)"
        fontWeight="900"
        fontSize="8.5"
        fill="#422006"
      >
        {rank}
      </text>
    </g>
  );
}

export function PlayingCardSvg({
  code,
  variant,
  selected = false,
  isDead = false,
  isHighlighted = false,
  hasChip = false,
  cardStyle: cardStyleProp,
  boardArtOpacity: boardArtOpacityProp,
  className,
}: PlayingCardSvgProps): React.JSX.Element {
  const { cardStyle: contextCardStyle, boardArtOpacity: contextBoardArtOpacity } = useCustomization();
  const activeStyle: CardStyleId = cardStyleProp ?? contextCardStyle;
  const theme = CARD_THEME_TOKENS[activeStyle];

  const uid = useId().replace(/:/g, '');
  const { rank, suit, isRed } = parseCardCode(code);
  const ink = isRed ? theme.redInk : theme.blackInk;
  const isTen = rank === '10';
  const isTwoEyedJack = code === 'JD' || code === 'JC';
  const isOneEyedJack = code === 'JH' || code === 'JS';

  if (variant === 'board') {
    const faceBgId = `bc-bg-${uid}`;
    // User-controlled dimmer (15% subtle watermark .. 100% full bold);
    // top rank & suit pip always remain 100% crisp and legible.
    const rawPct = boardArtOpacityProp ?? contextBoardArtOpacity;
    const level = Math.max(0.15, Math.min(1, rawPct / 100));
    // Midnight Gold is calmer on the board: muted frame, no inner ornate line, softer art
    const calm = activeStyle === 'noir-gold';
    const calmFactor = calm ? 0.62 : 1;
    const centerPipOpacity = (hasChip ? Math.min(level * 0.55, 0.45) : level) * calmFactor;
    const centerAceOpacity =
      (hasChip ? Math.min(level * 0.6, 0.48) : Math.min(1, level + 0.04)) * calmFactor;
    const centerCourtOpacity =
      (hasChip ? Math.min(level * 0.62, 0.52) : Math.min(1, level + 0.08)) * calmFactor;

    return (
      <svg
        viewBox="0 0 80 110"
        preserveAspectRatio="none"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={faceBgId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={isHighlighted ? theme.highlightStart : theme.bgStart} />
            <stop offset="100%" stopColor={isHighlighted ? theme.highlightEnd : theme.bgEnd} />
          </linearGradient>
        </defs>

        {/* Portrait board card body */}
        <rect
          x="1"
          y="1"
          width="78"
          height="108"
          rx="6"
          fill={`url(#${faceBgId})`}
          stroke={isHighlighted ? '#00e5ff' : calm ? '#5d5236' : theme.border}
          strokeWidth={isHighlighted ? '3.2' : '1.4'}
        />

        {theme.isOrnateFrame && !calm && (
          <rect
            x="4"
            y="4"
            width="72"
            height="102"
            rx="4"
            fill="none"
            stroke={theme.innerBorder}
            strokeWidth="1"
          />
        )}

        {/* LARGE ultra-legible top-left Rank (100% crisp contrast) */}
        <text
          x={isTen ? '5' : '7'}
          y="33"
          fontFamily={theme.rankFont}
          fontWeight="900"
          fontSize={isTen ? '28' : '34'}
          letterSpacing={isTen ? '-0.08em' : '-0.02em'}
          fill={ink}
        >
          {rank}
        </text>

        {/* Crisp large top-right Suit pip (100% contrast, always visible above center chips) */}
        <SuitGlyph suit={suit} cx={62} cy={22} size={23} color={ink} />

        {/* Softly Watermarked Lower Artwork: calm board feel + effortless chip visibility */}
        {rank === 'K' ? (
          <g opacity={centerCourtOpacity}>
            {theme.isMinimalCourt ? (
              <MinimalCourtBadge rank="K" suit={suit} ink={ink} cx={40} cy={74} scale={1.02} />
            ) : (
              <KingPortrait suit={suit} isRed={isRed} tx={40} ty={74} scale={0.92} />
            )}
          </g>
        ) : rank === 'Q' ? (
          <g opacity={centerCourtOpacity}>
            {theme.isMinimalCourt ? (
              <MinimalCourtBadge rank="Q" suit={suit} ink={ink} cx={40} cy={74} scale={1.02} />
            ) : (
              <QueenPortrait suit={suit} isRed={isRed} tx={40} ty={74} scale={0.92} />
            )}
          </g>
        ) : rank === 'A' ? (
          <g opacity={centerAceOpacity}>
            <circle
              cx="40"
              cy="73"
              r="24"
              fill={isRed ? theme.aceRingFillRed : theme.aceRingFillBlack}
              stroke={theme.aceRingStroke}
              strokeWidth="1.5"
            />
            <SuitGlyph suit={suit} cx={40} cy={73} size={38} color={ink} />
          </g>
        ) : (
          <SuitGlyph suit={suit} cx={40} cy={73} size={40} color={ink} opacity={centerPipOpacity} />
        )}
      </svg>
    );
  }

  // HAND VARIANT (large crisp 100x140 playing card)
  const handBgId = `hc-bg-${uid}`;
  const borderStroke = selected
    ? '#00e5ff'
    : isTwoEyedJack
      ? '#00c7d9'
      : isOneEyedJack
        ? '#ff2a6d'
        : theme.border;

  return (
    <svg viewBox="0 0 100 140" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={handBgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={theme.bgStart} />
          <stop offset="100%" stopColor={theme.bgEnd} />
        </linearGradient>
      </defs>

      {/* Card body */}
      <rect
        x="1.5"
        y="1.5"
        width="97"
        height="137"
        rx="10"
        fill={`url(#${handBgId})`}
        stroke={borderStroke}
        strokeWidth={selected ? '3.4' : isTwoEyedJack || isOneEyedJack ? '2.4' : '1.6'}
      />

      {/* Inner hairline */}
      <rect
        x="5.5"
        y="5.5"
        width="89"
        height="129"
        rx="7"
        fill="none"
        stroke={theme.innerBorder}
        strokeWidth={theme.isOrnateFrame ? '1.3' : '0.9'}
      />

      {/* BIG Top-Left Rank & Suit */}
      <text
        x={isTen ? '9' : '11'}
        y="31"
        fontFamily={theme.rankFont}
        fontWeight="900"
        fontSize={isTen ? '24' : '28'}
        letterSpacing={isTen ? '-0.08em' : '-0.02em'}
        fill={ink}
      >
        {rank}
      </text>
      <SuitGlyph suit={suit} cx={isTen ? 22 : 19} cy={47} size={17} color={ink} />

      {/* Bottom-Right Mirrored Corner Index */}
      {!isTwoEyedJack && !isOneEyedJack && (
        <g transform="rotate(180 50 70)">
          <text
            x={isTen ? '9' : '11'}
            y="31"
            fontFamily={theme.rankFont}
            fontWeight="900"
            fontSize={isTen ? '24' : '28'}
            letterSpacing={isTen ? '-0.08em' : '-0.02em'}
            fill={ink}
          >
            {rank}
          </text>
          <SuitGlyph suit={suit} cx={isTen ? 22 : 19} cy={47} size={17} color={ink} />
        </g>
      )}

      {/* Center Art */}
      <g opacity={isDead ? 0.42 : 1}>
        {isTwoEyedJack ? (
          <TwoEyedJackPortrait suit={suit} isRed={isRed} />
        ) : isOneEyedJack ? (
          <OneEyedJackPortrait suit={suit} isRed={isRed} />
        ) : rank === 'K' ? (
          theme.isMinimalCourt ? (
            <MinimalCourtBadge rank="K" suit={suit} ink={ink} cx={50} cy={70} scale={1.2} />
          ) : (
            <KingPortrait suit={suit} isRed={isRed} tx={50} ty={70} scale={0.94} />
          )
        ) : rank === 'Q' ? (
          theme.isMinimalCourt ? (
            <MinimalCourtBadge rank="Q" suit={suit} ink={ink} cx={50} cy={70} scale={1.2} />
          ) : (
            <QueenPortrait suit={suit} isRed={isRed} tx={50} ty={70} scale={0.94} />
          )
        ) : rank === 'A' ? (
          <g>
            <circle
              cx="50"
              cy="70"
              r="28"
              fill={isRed ? theme.aceRingFillRed : theme.aceRingFillBlack}
              stroke={theme.aceRingStroke}
              strokeWidth="1.8"
            />
            <SuitGlyph suit={suit} cx={50} cy={70} size={44} color={ink} />
          </g>
        ) : (
          <g>
            <SuitGlyph suit={suit} cx={50} cy={72} size={50} color={ink} opacity={0.94} />
          </g>
        )}
      </g>

      {/* Dead card weathered swap ribbon */}
      {isDead && (
        <g>
          <rect
            x="5.5"
            y="5.5"
            width="89"
            height="129"
            rx="7"
            fill="rgba(20, 25, 35, 0.16)"
          />
          <g transform="rotate(-10 50 72)">
            <rect
              x="7"
              y="60"
              width="86"
              height="24"
              rx="4.5"
              fill="#30241c"
              stroke="#f2c967"
              strokeWidth="1.6"
            />
            <text
              x="50"
              y="76"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontWeight="900"
              fontSize="10.2"
              letterSpacing="0.08em"
              fill="#fff3d2"
            >
              DEAD · SWAP
            </text>
          </g>
        </g>
      )}
    </svg>
  );
}

export function CornerMedallionSvg({
  className,
}: CornerMedallionSvgProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '');
  const goldId = `corner-gold-${uid}`;
  const bgId = `corner-bg-${uid}`;

  return (
    <svg
      viewBox="0 0 80 110"
      preserveAspectRatio="none"
      className={className}
      aria-label="Free Corner Space"
      role="img"
    >
      <defs>
        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff0b8" />
          <stop offset="50%" stopColor="#deb656" />
          <stop offset="100%" stopColor="#8d6518" />
        </linearGradient>
        <radialGradient id={bgId} cx="50%" cy="45%" r="65%">
          <stop offset="0%" stopColor="#16573b" />
          <stop offset="70%" stopColor="#092c1d" />
          <stop offset="100%" stopColor="#04150e" />
        </radialGradient>
      </defs>

      <rect
        x="1.5"
        y="1.5"
        width="77"
        height="107"
        rx="6"
        fill={`url(#${bgId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="2.4"
      />
      <rect
        x="5"
        y="5"
        width="70"
        height="100"
        rx="4"
        fill="none"
        stroke="rgba(255, 240, 184, 0.38)"
        strokeWidth="1"
      />

      <circle cx="40" cy="55" r="28" fill="none" stroke={`url(#${goldId})`} strokeWidth="1.6" />
      <path
        d="M40 16l6.5 31.5L74 55l-27.5 7.5L40 94l-6.5-31.5L6 55l27.5-7.5z"
        fill={`url(#${goldId})`}
        stroke="#5a4010"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />

      <rect
        x="14"
        y="44"
        width="52"
        height="22"
        rx="11"
        fill="#081e14"
        stroke={`url(#${goldId})`}
        strokeWidth="1.6"
      />
      <text
        x="40"
        y="59.5"
        textAnchor="middle"
        fontFamily="var(--font-display)"
        fontWeight="700"
        fontSize="12.5"
        letterSpacing="0.1em"
        fill="#ffe8a3"
      >
        FREE
      </text>
    </svg>
  );
}
