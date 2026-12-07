import React, { useId } from 'react';
import type { CardCode, Rank, Suit } from '../types';

export interface PlayingCardSvgProps {
  code: CardCode;
  variant: 'board' | 'hand';
  selected?: boolean;
  isDead?: boolean;
  isHighlighted?: boolean;
  className?: string;
}

export interface CornerMedallionSvgProps {
  className?: string;
}

const CRIMSON_INK = '#c81e2b';
const DEEP_INK = '#141923';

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
  const scale = size / 24;
  const transform = inverted
    ? `translate(${cx}, ${cy}) rotate(180) scale(${scale})`
    : `translate(${cx}, ${cy}) scale(${scale})`;

  return (
    <g transform={transform} fill={color} opacity={opacity}>
      {suit === 'H' && (
        <path d="M0 9.8C-5.4 5.9-10.2 1.8-10.2-3.4c0-3.2 2.4-5.7 5.5-5.7 2.1 0 3.8 1.1 4.7 2.8C0.9-8 2.6-9.1 4.7-9.1c3.1 0 5.5 2.5 5.5 5.7 0 5.2-4.8 9.3-10.2 13.2z" />
      )}
      {suit === 'D' && (
        <path d="M0-10.8C2.4-6.3 5.7-2.6 9.6 0 5.7 2.6 2.4 6.3 0 10.8-2.4 6.3-5.7 2.6-9.6 0-5.7-2.6-2.4-6.3 0-10.8z" />
      )}
      {suit === 'S' && (
        <path d="M0-10.6C3.9-5.8 9.8-2.1 9.8 2.8c0 2.9-2.2 5-4.9 5-1.7 0-3-.8-3.8-2 .2 2 .9 3.6 2.5 4.8H-3.6c1.6-1.2 2.3-2.8 2.5-4.8-.8 1.2-2.1 2-3.8 2-2.7 0-4.9-2.1-4.9-5 0-4.9 5.9-8.6 9.8-13.4z" />
      )}
      {suit === 'C' && (
        <path d="M0-10.2a4.4 4.4 0 0 1 4.4 4.4c0 1.4-.7 2.7-1.7 3.5a4.5 4.5 0 0 1 7.2 3.6 4.5 4.5 0 0 1-4.5 4.5c-1.7 0-3.2-.9-4-2.3.2 2.1.9 4 2.5 5.3H-3.9c1.6-1.3 2.3-3.2 2.5-5.3-.8 1.4-2.3 2.3-4 2.3a4.5 4.5 0 0 1-4.5-4.5 4.5 4.5 0 0 1 7.2-3.6 4.3 4.3 0 0 1-1.7-3.5A4.4 4.4 0 0 1 0-10.2z" />
      )}
    </g>
  );
}

const NUMBER_PIP_LAYOUTS: Record<string, readonly [number, number, boolean?][]> = {
  '2': [
    [50, 35, false],
    [50, 105, true],
  ],
  '3': [
    [50, 34, false],
    [50, 70, false],
    [50, 106, true],
  ],
  '4': [
    [35, 36, false],
    [65, 36, false],
    [35, 104, true],
    [65, 104, true],
  ],
  '5': [
    [35, 36, false],
    [65, 36, false],
    [50, 70, false],
    [35, 104, true],
    [65, 104, true],
  ],
  '6': [
    [35, 34, false],
    [65, 34, false],
    [35, 70, false],
    [65, 70, false],
    [35, 106, true],
    [65, 106, true],
  ],
  '7': [
    [35, 34, false],
    [65, 34, false],
    [50, 52, false],
    [35, 70, false],
    [65, 70, false],
    [35, 106, true],
    [65, 106, true],
  ],
  '8': [
    [35, 34, false],
    [65, 34, false],
    [50, 52, false],
    [35, 70, false],
    [65, 70, false],
    [50, 88, true],
    [35, 106, true],
    [65, 106, true],
  ],
  '9': [
    [35, 32, false],
    [65, 32, false],
    [35, 57, false],
    [65, 57, false],
    [50, 70, false],
    [35, 83, true],
    [65, 83, true],
    [35, 108, true],
    [65, 108, true],
  ],
  '10': [
    [35, 32, false],
    [65, 32, false],
    [50, 44, false],
    [35, 57, false],
    [65, 57, false],
    [35, 83, true],
    [65, 83, true],
    [50, 96, true],
    [35, 108, true],
    [65, 108, true],
  ],
};

function TwoEyedJackArt({
  suit,
  ink,
  goldId,
}: {
  suit: Suit;
  ink: string;
  goldId: string;
}) {
  const tunicColor = suit === 'D' ? '#a61b29' : '#1b2c48';
  const trimColor = suit === 'D' ? '#f59e0b' : '#d8b35e';

  return (
    <g>
      {/* Royal arched court frame */}
      <rect
        x="23"
        y="22"
        width="54"
        height="86"
        rx="7"
        fill="#f3e9d3"
        stroke={`url(#${goldId})`}
        strokeWidth="1.6"
      />
      <rect
        x="26"
        y="25"
        width="48"
        height="80"
        rx="5"
        fill="none"
        stroke="rgba(148, 114, 48, 0.3)"
        strokeWidth="0.8"
      />

      {/* Subtle sunburst halo behind full-face court portrait */}
      <circle cx="50" cy="56" r="19" fill={`url(#${goldId})`} opacity="0.16" />

      {/* Plumed velvet beret / royal cap */}
      <path d="M31 46c2-11 10-16 19-16s17 5 19 16H31z" fill={tunicColor} />
      <path d="M30 45h40v4H30z" fill={`url(#${goldId})`} />
      <path
        d="M54 31c6-5 12-4 15 0-4 2-8 3-13 2z"
        fill={trimColor}
        opacity="0.9"
      />
      <circle cx="50" cy="39" r="2.2" fill="#fbf6eb" />

      {/* Full-face royal portrait with TWO clear eyes */}
      <path d="M37 49h26v14c0 8-6 13-13 13s-13-5-13-13V49z" fill="#f7dec0" stroke="#7c5634" strokeWidth="1.1" />
      {/* Hair curls */}
      <path d="M36 49c-3 4-3 10-1 14 2-2 3-5 3-8z" fill="#4a3121" />
      <path d="M64 49c3 4 3 10 1 14-2-2-3-5-3-8z" fill="#4a3121" />
      {/* Two bright symmetric eyes */}
      <ellipse cx="44" cy="57.5" rx="2.6" ry="1.8" fill="#ffffff" />
      <circle cx="44.2" cy="57.5" r="1.25" fill="#141923" />
      <ellipse cx="56" cy="57.5" rx="2.6" ry="1.8" fill="#ffffff" />
      <circle cx="55.8" cy="57.5" r="1.25" fill="#141923" />
      {/* Brows & regal expression */}
      <path d="M40.5 54.5c2-1.2 4.5-1.2 6.5 0M53 54.5c2-1.2 4.5-1.2 6.5 0" stroke="#4a3121" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      <path d="M50 58v5" stroke="#b68256" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M45 66.5c2.2-1.4 3.8-.5 5 .3 1.2-.8 2.8-1.7 5-.3" stroke="#4a3121" strokeWidth="1.3" fill="none" strokeLinecap="round" />

      {/* Royal collar & tunic */}
      <path d="M30 96c2-12 9-18 20-18s18 6 20 18H30z" fill={tunicColor} />
      <path d="M40 77l10 9 10-9" fill="#fbf6eb" stroke={`url(#${goldId})`} strokeWidth="1.3" />
      <SuitGlyph suit={suit} cx={50} cy={88} size={12} color={ink === CRIMSON_INK ? '#fde68a' : '#f2d991'} />

      {/* Gleaming Gold WILD Ribbon */}
      <g>
        <path d="M16 98l6 4-6 4h11v-8H16z" fill="#8b641c" />
        <path d="M84 98l-6 4 6 4H73v-8h11z" fill="#8b641c" />
        <rect
          x="21"
          y="94"
          width="58"
          height="16"
          rx="3"
          fill={`url(#${goldId})`}
          stroke="#6b4b12"
          strokeWidth="1"
        />
        <text
          x="50"
          y="105.5"
          textAnchor="middle"
          fontFamily="var(--font-sans)"
          fontWeight="800"
          fontSize="10.2"
          letterSpacing="0.14em"
          fill="#1f1404"
        >
          WILD
        </text>
      </g>
    </g>
  );
}

function OneEyedJackArt({
  suit,
  ink,
  goldId,
  crimsonId,
}: {
  suit: Suit;
  ink: string;
  goldId: string;
  crimsonId: string;
}) {
  const cloakColor = suit === 'H' ? '#8f1622' : '#162030';

  return (
    <g>
      {/* Sharp chamfered court frame */}
      <rect
        x="23"
        y="22"
        width="54"
        height="86"
        rx="7"
        fill="#f0e7d8"
        stroke={CRIMSON_INK}
        strokeWidth="1.4"
      />
      <rect
        x="26"
        y="25"
        width="48"
        height="80"
        rx="5"
        fill="none"
        stroke="rgba(200, 30, 43, 0.25)"
        strokeWidth="0.8"
      />

      {/* Raised steel halberd / blade motif behind profile */}
      <path d="M65 29v58" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M65 27l7 8-7 9-4-8z" fill="#cbd5e1" stroke="#475569" strokeWidth="0.9" />

      {/* Side-profile royal court silhouette facing LEFT (ONE visible eye) */}
      <path d="M35 45c2-10 9-15 19-15 8 0 13 5 14 14l-33 1z" fill={cloakColor} />
      <path d="M33 44l35 1-2 4H34z" fill={`url(#${goldId})`} />
      {/* Noble profile face */}
      <path
        d="M39 49h21v26H43l-1-6-5-2 3-5-4-4 3-9z"
        fill="#f5d9b8"
        stroke="#785233"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {/* Hair back */}
      <path d="M53 49c6 1 9 6 8 15l-5 8c-2-5-2-12-3-23z" fill="#3a261a" />
      {/* Single sharp profile eye */}
      <ellipse cx="43.5" cy="56.5" rx="2.4" ry="1.5" fill="#ffffff" />
      <circle cx="42.8" cy="56.5" r="1.15" fill="#141923" />
      <path d="M40.5 53.6c2-.9 4.2-.8 5.8.2" stroke="#3a261a" strokeWidth="1.1" fill="none" strokeLinecap="round" />

      {/* Tunic & suit badge */}
      <path d="M32 95c2-11 8-17 18-17s17 6 19 17H32z" fill={cloakColor} />
      <path d="M38 77l10 8 10-8" fill="none" stroke={`url(#${goldId})`} strokeWidth="1.5" />
      <SuitGlyph suit={suit} cx={48} cy={88} size={11} color={ink === CRIMSON_INK ? '#fecdd3' : '#e2e8f0'} />

      {/* Crimson REMOVE Ribbon */}
      <g>
        <path d="M16 98l6 4-6 4h11v-8H16z" fill="#6b0f18" />
        <path d="M84 98l-6 4 6 4H73v-8h11z" fill="#6b0f18" />
        <rect
          x="20"
          y="94"
          width="60"
          height="16"
          rx="3"
          fill={`url(#${crimsonId})`}
          stroke="#5e0d15"
          strokeWidth="1"
        />
        <text
          x="50"
          y="105.5"
          textAnchor="middle"
          fontFamily="var(--font-sans)"
          fontWeight="800"
          fontSize="9.1"
          letterSpacing="0.11em"
          fill="#fff7f5"
        >
          REMOVE
        </text>
      </g>
    </g>
  );
}

function RoyalCourtEmblem({
  rank,
  suit,
  ink,
  goldId,
}: {
  rank: 'Q' | 'K';
  suit: Suit;
  ink: string;
  goldId: string;
}) {
  return (
    <g>
      <rect
        x="24"
        y="24"
        width="52"
        height="92"
        rx="7"
        fill="rgba(216, 179, 94, 0.08)"
        stroke={`url(#${goldId})`}
        strokeWidth="1.3"
      />
      <rect
        x="27.5"
        y="27.5"
        width="45"
        height="85"
        rx="5"
        fill="none"
        stroke="rgba(160, 125, 56, 0.28)"
        strokeWidth="0.7"
      />
      {rank === 'K' ? (
        <g transform="translate(50, 50)">
          <path
            d="M-16 8L-19-8l9 6 10-13 10 13 9-6-3 16z"
            fill={`url(#${goldId})`}
            stroke="#785616"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <rect x="-15" y="9" width="30" height="4" rx="1.5" fill="#785616" />
          <circle cx="-19" cy="-9.5" r="2" fill={ink} />
          <circle cx="0" cy="-14.5" r="2.4" fill={ink} />
          <circle cx="19" cy="-9.5" r="2" fill={ink} />
        </g>
      ) : (
        <g transform="translate(50, 50)">
          <path
            d="M-15 8L-17-4l8 5 9-12 9 12 8-5-2 12z"
            fill={`url(#${goldId})`}
            stroke="#785616"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <circle cx="-17" cy="-5.5" r="2" fill="#fbf6eb" stroke="#785616" strokeWidth="0.8" />
          <circle cx="0" cy="-12.5" r="2.4" fill={ink} />
          <circle cx="17" cy="-5.5" r="2" fill="#fbf6eb" stroke="#785616" strokeWidth="0.8" />
          <rect x="-14" y="8.5" width="28" height="3.5" rx="1.5" fill="#785616" />
        </g>
      )}
      <SuitGlyph suit={suit} cx={50} cy={83} size={27} color={ink} />
    </g>
  );
}

export function PlayingCardSvg({
  code,
  variant,
  selected = false,
  isDead = false,
  isHighlighted = false,
  className,
}: PlayingCardSvgProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '');
  const goldGradId = `card-gold-${uid}`;
  const crimsonGradId = `card-crimson-${uid}`;
  const sheenGradId = `card-sheen-${uid}`;

  const { rank, suit, isRed } = parseCardCode(code);
  const ink = isRed ? CRIMSON_INK : DEEP_INK;
  const isTen = rank === '10';

  if (variant === 'board') {
    const borderStroke = selected || isHighlighted
      ? `url(#${goldGradId})`
      : 'var(--card-border, #d8cab0)';
    const borderWidth = selected || isHighlighted ? 2.4 : 1.3;

    return (
      <svg
        viewBox="0 0 100 100"
        className={className}
        aria-label={`${rank} of ${suit}`}
        role="img"
      >
        <defs>
          <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f5de98" />
            <stop offset="50%" stopColor="#d8b35e" />
            <stop offset="100%" stopColor="#9c7524" />
          </linearGradient>
          <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#d8c39b" stopOpacity="0.12" />
          </linearGradient>
        </defs>

        {/* Warm ivory/linen tile */}
        <rect
          x="1.5"
          y="1.5"
          width="97"
          height="97"
          rx="8"
          fill="var(--card-face, #fbf6eb)"
          stroke={borderStroke}
          strokeWidth={borderWidth}
        />
        <rect
          x="1.5"
          y="1.5"
          width="97"
          height="97"
          rx="8"
          fill={`url(#${sheenGradId})`}
        />

        {/* Inner hairline frame */}
        <rect
          x="5"
          y="5"
          width="90"
          height="90"
          rx="5"
          fill="none"
          stroke={selected || isHighlighted ? '#d8b35e' : 'var(--card-inner-border, rgba(138, 114, 68, 0.24))'}
          strokeWidth={selected || isHighlighted ? '1.3' : '0.85'}
        />

        {/* Subtle recessed center watermark (sits behind chips, adds rich character when empty) */}
        <g opacity={isHighlighted ? 0.26 : 0.17}>
          {(rank === 'K' || rank === 'Q') && (
            <path
              d="M36 44l3-9 6 4 5-8 5 8 6-4 3 9z"
              fill={ink}
              opacity="0.7"
            />
          )}
          <SuitGlyph
            suit={suit}
            cx={52}
            cy={rank === 'K' || rank === 'Q' ? 62 : 56}
            size={38}
            color={ink}
          />
        </g>

        {/* High-contrast top-left Rank + Suit pip strictly outside the center 58% chip circle */}
        <text
          x={isTen ? 18.5 : 16}
          y="20.5"
          textAnchor="middle"
          fontFamily="var(--font-sans)"
          fontWeight="800"
          fontSize={isTen ? '17.5' : '19.5'}
          letterSpacing={isTen ? '-0.06em' : '-0.02em'}
          fill={ink}
        >
          {rank}
        </text>
        <SuitGlyph
          suit={suit}
          cx={isTen ? 34.5 : 30.5}
          cy={13.5}
          size={12.5}
          color={ink}
        />
      </svg>
    );
  }

  // Hand variant (2.5 : 3.5 playing card)
  const isTwoEyedJack = code === 'JD' || code === 'JC';
  const isOneEyedJack = code === 'JH' || code === 'JS';

  return (
    <svg
      viewBox="0 0 100 140"
      className={className}
      aria-label={`${rank} of ${suit}${isDead ? ' (Dead card)' : ''}`}
      role="img"
    >
      <defs>
        <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8e5a7" />
          <stop offset="48%" stopColor="#d8b35e" />
          <stop offset="100%" stopColor="#9c7322" />
        </linearGradient>
        <linearGradient id={crimsonGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="50%" stopColor="#c81e2b" />
          <stop offset="100%" stopColor="#88131d" />
        </linearGradient>
        <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#cbb58c" stopOpacity="0.16" />
        </linearGradient>
      </defs>

      {/* Card body */}
      <rect
        x="1.5"
        y="1.5"
        width="97"
        height="137"
        rx="9"
        fill="var(--card-face, #fbf6eb)"
        stroke={selected || isHighlighted ? `url(#${goldGradId})` : 'var(--card-border, #d8cab0)'}
        strokeWidth={selected || isHighlighted ? '2.6' : '1.4'}
      />
      <rect
        x="1.5"
        y="1.5"
        width="97"
        height="137"
        rx="9"
        fill={`url(#${sheenGradId})`}
      />

      {/* Embossed inner border */}
      <rect
        x="5.5"
        y="5.5"
        width="89"
        height="129"
        rx="6"
        fill="none"
        stroke={selected ? '#d8b35e' : 'var(--card-inner-border, rgba(138, 114, 68, 0.24))'}
        strokeWidth={selected ? '1.3' : '0.85'}
      />

      {/* Top-left corner index */}
      <g>
        <text
          x="14.5"
          y="21.5"
          textAnchor="middle"
          fontFamily="var(--font-sans)"
          fontWeight="800"
          fontSize={isTen ? '14.2' : '16.5'}
          letterSpacing={isTen ? '-0.07em' : '-0.02em'}
          fill={ink}
        >
          {rank}
        </text>
        <SuitGlyph suit={suit} cx={14.5} cy={31.5} size={11} color={ink} />
      </g>

      {/* Bottom-right corner index */}
      <g transform="rotate(180 50 70)">
        <text
          x="14.5"
          y="21.5"
          textAnchor="middle"
          fontFamily="var(--font-sans)"
          fontWeight="800"
          fontSize={isTen ? '14.2' : '16.5'}
          letterSpacing={isTen ? '-0.07em' : '-0.02em'}
          fill={ink}
        >
          {rank}
        </text>
        <SuitGlyph suit={suit} cx={14.5} cy={31.5} size={11} color={ink} />
      </g>

      {/* Center artwork */}
      <g opacity={isDead ? 0.45 : 1}>
        {isTwoEyedJack && (
          <TwoEyedJackArt suit={suit} ink={ink} goldId={goldGradId} />
        )}
        {isOneEyedJack && (
          <OneEyedJackArt
            suit={suit}
            ink={ink}
            goldId={goldGradId}
            crimsonId={crimsonGradId}
          />
        )}
        {(rank === 'K' || rank === 'Q') && (
          <RoyalCourtEmblem
            rank={rank}
            suit={suit}
            ink={ink}
            goldId={goldGradId}
          />
        )}
        {rank === 'A' && (
          <g>
            <circle
              cx="50"
              cy="70"
              r="24"
              fill="none"
              stroke={`url(#${goldGradId})`}
              strokeWidth="1.2"
              strokeDasharray="3 2.5"
              opacity="0.7"
            />
            <SuitGlyph suit={suit} cx={50} cy={70} size={38} color={ink} />
          </g>
        )}
        {NUMBER_PIP_LAYOUTS[rank]?.map(([px, py, inv], idx) => (
          <SuitGlyph
            key={idx}
            suit={suit}
            cx={px}
            cy={py}
            size={15.5}
            color={ink}
            inverted={Boolean(inv)}
          />
        ))}
      </g>

      {/* Dead card weathered ribbon */}
      {isDead && (
        <g>
          <rect
            x="5.5"
            y="5.5"
            width="89"
            height="129"
            rx="6"
            fill="rgba(20, 25, 35, 0.08)"
          />
          <g transform="rotate(-11 50 70)">
            <rect
              x="9"
              y="60"
              width="82"
              height="20"
              rx="3.5"
              fill="#3b2f26"
              stroke="#c9a56b"
              strokeWidth="1.2"
              opacity="0.96"
            />
            <rect
              x="11"
              y="62"
              width="78"
              height="16"
              rx="2.5"
              fill="none"
              stroke="rgba(242, 217, 145, 0.35)"
              strokeWidth="0.7"
            />
            <text
              x="50"
              y="73.5"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontWeight="800"
              fontSize="8.8"
              letterSpacing="0.11em"
              fill="#f5e6c8"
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
      viewBox="0 0 100 100"
      className={className}
      aria-label="Free Corner Space"
      role="img"
    >
      <defs>
        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8e6a8" />
          <stop offset="48%" stopColor="#d8b35e" />
          <stop offset="100%" stopColor="#8d681e" />
        </linearGradient>
        <radialGradient id={bgId} cx="50%" cy="42%" r="65%">
          <stop offset="0%" stopColor="#144d35" />
          <stop offset="65%" stopColor="#08281b" />
          <stop offset="100%" stopColor="#04150e" />
        </radialGradient>
      </defs>

      {/* Brushed brass beveled corner tile */}
      <rect
        x="1.5"
        y="1.5"
        width="97"
        height="97"
        rx="8"
        fill={`url(#${bgId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="2.2"
      />
      <rect
        x="5.5"
        y="5.5"
        width="89"
        height="89"
        rx="5.5"
        fill="none"
        stroke="rgba(248, 230, 168, 0.35)"
        strokeWidth="0.9"
      />

      {/* Compass rose rings */}
      <circle
        cx="50"
        cy="50"
        r="34"
        fill="none"
        stroke={`url(#${goldId})`}
        strokeWidth="1.5"
        opacity="0.88"
      />
      <circle
        cx="50"
        cy="50"
        r="28.5"
        fill="none"
        stroke="rgba(248, 230, 168, 0.4)"
        strokeWidth="0.8"
        strokeDasharray="2.5 2.5"
      />

      {/* Diagonal secondary star rays */}
      <path
        d="M27 27l18 14-4 4-14-18zm46 0L55 41l4 4 14-18zM27 73l18-14-4-4-14 18zm46 0L55 59l4-4 14 18z"
        fill={`url(#${goldId})`}
        opacity="0.72"
      />

      {/* Main 4-point compass star */}
      <path
        d="M50 13l7 30 30 7-30 7-7 30-7-30-30-7 30-7z"
        fill={`url(#${goldId})`}
        stroke="#5a4010"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />

      {/* Center FREE badge */}
      <rect
        x="26"
        y="40.5"
        width="48"
        height="19"
        rx="9.5"
        fill="#0b2418"
        stroke={`url(#${goldId})`}
        strokeWidth="1.4"
      />
      <text
        x="50"
        y="53.2"
        textAnchor="middle"
        fontFamily="var(--font-display)"
        fontWeight="700"
        fontSize="10.8"
        letterSpacing="0.14em"
        fill="#f7e3a1"
      >
        FREE
      </text>
    </svg>
  );
}
