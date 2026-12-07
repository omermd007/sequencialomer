import React, { useId } from 'react';
import type { AvatarId } from '../types';
import { AVATAR_CATALOG } from './constants';

export interface AvatarSvgProps {
  avatar: AvatarId;
  size?: number;
  className?: string;
}

const COLOR_MAP: Record<AvatarId, string> = AVATAR_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item.color;
    return acc;
  },
  {} as Record<AvatarId, string>,
);

function renderAvatarArtwork(avatar: AvatarId, goldId: string): React.ReactNode {
  switch (avatar) {
    case 'fox':
      return (
        <g>
          {/* Ears */}
          <path d="M16 20l4 18 11-9z" fill="#ea580c" stroke="#431407" strokeWidth="1.2" />
          <path d="M48 20l-4 18-11-9z" fill="#ea580c" stroke="#431407" strokeWidth="1.2" />
          <path d="M18 22l2 10 6-5z" fill="#1e293b" />
          <path d="M46 22l-2 10-6-5z" fill="#1e293b" />
          {/* Head & white cheek ruff */}
          <path d="M16 32l16-6 16 6-4 14-12 7-12-7z" fill="#f97316" />
          <path d="M16 32l11 9 5 12-12-7z" fill="#fef3c7" />
          <path d="M48 32l-11 9-5 12 12-7z" fill="#fef3c7" />
          {/* Eyes & nose */}
          <circle cx="25.5" cy="35" r="2.2" fill="#141923" />
          <circle cx="38.5" cy="35" r="2.2" fill="#141923" />
          <circle cx="26.1" cy="34.3" r="0.7" fill="#ffffff" />
          <circle cx="39.1" cy="34.3" r="0.7" fill="#ffffff" />
          <path d="M29 45h6l-3 4z" fill="#141923" />
        </g>
      );

    case 'shark':
      return (
        <g>
          {/* Dorsal crest & sleek body */}
          <path
            d="M14 44c4-14 14-24 27-26-3 6-4 11-3 15 6 2 11 5 14 10-6 2-12 2-18 1l-5 6-2-6z"
            fill="#64748b"
            stroke="#0f172a"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M17 44c5-4 14-4 28-1 3 1 5 2 6 3-7 3-17 3-34-2z"
            fill="#e2e8f0"
          />
          <path d="M40 36l-3 5M43 37l-2.5 4.5" stroke="#1e293b" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="43" cy="31" r="2.1" fill="#0f172a" />
          <circle cx="43.6" cy="30.4" r="0.7" fill="#f8fafc" />
        </g>
      );

    case 'owl':
      return (
        <g>
          {/* Brow tufts */}
          <path d="M17 22l10 5-6 8z" fill="#94a3b8" />
          <path d="M47 22l-10 5 6 8z" fill="#94a3b8" />
          {/* Face disc */}
          <ellipse cx="32" cy="36" rx="16" ry="15" fill="#475569" stroke="#1e293b" strokeWidth="1.2" />
          {/* Big golden spectacles/eyes */}
          <circle cx="25" cy="34" r="6.5" fill="#f8fafc" stroke={`url(#${goldId})`} strokeWidth="1.5" />
          <circle cx="39" cy="34" r="6.5" fill="#f8fafc" stroke={`url(#${goldId})`} strokeWidth="1.5" />
          <circle cx="25.5" cy="34" r="3" fill="#0f172a" />
          <circle cx="38.5" cy="34" r="3" fill="#0f172a" />
          <circle cx="26.5" cy="32.8" r="1" fill="#ffffff" />
          <circle cx="39.5" cy="32.8" r="1" fill="#ffffff" />
          {/* Beak */}
          <path d="M29 39h6l-3 6z" fill="#f59e0b" stroke="#78350f" strokeWidth="0.9" />
          <path d="M23 47c3 2 15 2 18 0" stroke="#cbd5e1" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        </g>
      );

    case 'lion':
      return (
        <g>
          {/* Geometric sunburst mane */}
          <polygon
            points="32,12 38,18 46,15 47,23 54,26 50,33 54,41 47,45 45,52 37,50 32,55 27,50 19,52 17,45 10,41 14,33 10,26 17,23 18,15 26,18"
            fill="#d97706"
            stroke="#451a03"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="34" r="12" fill="#fbbf24" />
          <path d="M23 27l5 3M41 27l-5 3" stroke="#78350f" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="27" cy="32" r="2" fill="#1e1b18" />
          <circle cx="37" cy="32" r="2" fill="#1e1b18" />
          <path d="M29 37h6l-3 3.5z" fill="#451a03" />
          <path d="M28 42c1.5 1.5 6.5 1.5 8 0" stroke="#451a03" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        </g>
      );

    case 'cat':
      return (
        <g>
          {/* Pointed ears */}
          <path d="M18 16l4 18 9-8z" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1" />
          <path d="M46 16l-4 18-9-8z" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1" />
          <path d="M20 20l2 9 5-4z" fill="#fda4af" opacity="0.8" />
          <path d="M44 20l-2 9-5-4z" fill="#fda4af" opacity="0.8" />
          {/* Tuxedo head */}
          <ellipse cx="32" cy="36" rx="14" ry="13" fill="#0f172a" />
          <path d="M22 39c3-3 7-2 10 2 3-4 7-5 10-2 0 6-4 10-10 10s-10-4-10-10z" fill="#f8fafc" />
          {/* Golden almond eyes */}
          <ellipse cx="26" cy="33" rx="2.7" ry="1.8" fill="#facc15" />
          <ellipse cx="38" cy="33" rx="2.7" ry="1.8" fill="#facc15" />
          <rect x="25.4" y="31.5" width="1.2" height="3" rx="0.6" fill="#0f172a" />
          <rect x="37.4" y="31.5" width="1.2" height="3" rx="0.6" fill="#0f172a" />
          <path d="M30.5 39h3l-1.5 2z" fill="#fb7185" />
          <path d="M14 38h8M14 42h8M42 38h8M42 42h8" stroke="#cbd5e1" strokeWidth="1" strokeLinecap="round" />
        </g>
      );

    case 'wolf':
      return (
        <g>
          {/* Sharp wolf ears */}
          <path d="M18 14l4 18 8-8z" fill="#94a3b8" stroke="#1e293b" strokeWidth="1.1" />
          <path d="M46 14l-4 18-8-8z" fill="#94a3b8" stroke="#1e293b" strokeWidth="1.1" />
          {/* Angular head */}
          <path d="M16 32l16-8 16 8-5 14-11 8-11-8z" fill="#64748b" stroke="#0f172a" strokeWidth="1.1" />
          <path d="M21 34l11 6 11-6-4 12-7 6-7-6z" fill="#e2e8f0" />
          {/* Amber eyes */}
          <polygon points="23,32 28,33 25,35" fill="#fbbf24" />
          <polygon points="41,32 36,33 39,35" fill="#fbbf24" />
          <path d="M29.5 44h5l-2.5 3.5z" fill="#0f172a" />
        </g>
      );

    case 'falcon':
      return (
        <g>
          {/* Swept crest & wing lines */}
          <path
            d="M15 44c3-14 14-24 27-24 7 0 11 4 12 9-4 0-6 2-8 4l6 4-7 2c-5 7-14 10-30 5z"
            fill="#cbd5e1"
            stroke="#0f172a"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M42 20c5 1 9 5 11 10l-7 2c-2-4-5-6-10-6l6-6z"
            fill="#f59e0b"
          />
          <path d="M20 40c8-5 15-6 22-3" stroke="#0f766e" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <circle cx="38" cy="27" r="2.1" fill="#0f172a" />
          <circle cx="38.7" cy="26.4" r="0.7" fill="#ffffff" />
        </g>
      );

    case 'panda':
      return (
        <g>
          <circle cx="19" cy="21" r="6" fill="#18181b" />
          <circle cx="45" cy="21" r="6" fill="#18181b" />
          <ellipse cx="32" cy="36" rx="16" ry="14" fill="#fafafa" stroke="#18181b" strokeWidth="1.2" />
          <ellipse cx="24.5" cy="34" rx="4.5" ry="5.5" transform="rotate(-16 24.5 34)" fill="#18181b" />
          <ellipse cx="39.5" cy="34" rx="4.5" ry="5.5" transform="rotate(16 39.5 34)" fill="#18181b" />
          <circle cx="25" cy="33.5" r="1.6" fill="#ffffff" />
          <circle cx="39" cy="33.5" r="1.6" fill="#ffffff" />
          <ellipse cx="32" cy="40.5" rx="2.8" ry="1.8" fill="#18181b" />
          <path d="M28.5 44c1.5 1.8 5.5 1.8 7 0" stroke="#18181b" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        </g>
      );

    case 'crown':
      return (
        <g>
          <path
            d="M15 44L12 24l11 9 9-14 9 14 11-9-3 20z"
            fill={`url(#${goldId})`}
            stroke="#422a06"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <rect x="15" y="44" width="34" height="6" rx="2" fill="#f5de98" stroke="#422a06" strokeWidth="1.1" />
          <circle cx="32" cy="17" r="2.6" fill="#ef4444" stroke="#422a06" strokeWidth="0.8" />
          <circle cx="12" cy="23" r="2.1" fill="#3b82f6" />
          <circle cx="52" cy="23" r="2.1" fill="#16a364" />
          <circle cx="32" cy="36" r="2.5" fill="#c81e2b" />
        </g>
      );

    case 'ace':
      return (
        <g>
          {/* Laurel wreath arc */}
          <path
            d="M17 43c-5-8-4-19 4-25M47 43c5-8 4-19-4-25"
            fill="none"
            stroke={`url(#${goldId})`}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Royal Spade */}
          <path
            d="M32 15c6 8 15 14 15 21.5 0 4.4-3.4 7.7-7.7 7.7-2.6 0-4.7-1.2-5.9-3 .3 3.1 1.4 5.6 3.8 7.6H26.8c2.4-2 3.5-4.5 3.8-7.6-1.2 1.8-3.3 3-5.9 3-4.3 0-7.7-3.3-7.7-7.7C17 29 26 23 32 15z"
            fill="#f8fafc"
            stroke={`url(#${goldId})`}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <text
            x="32"
            y="36"
            textAnchor="middle"
            fontFamily="var(--font-display)"
            fontWeight="700"
            fontSize="11"
            fill="#0f172a"
          >
            A
          </text>
        </g>
      );

    case 'diamond':
      return (
        <g>
          {/* Radiating sparkle lines */}
          <path
            d="M32 11v5M32 48v5M11 32h5M48 32h5"
            stroke={`url(#${goldId})`}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Brilliant cut gem */}
          <polygon points="22,19 42,19 50,29 32,48 14,29" fill="#fda4af" stroke="#fff1f2" strokeWidth="1.3" />
          <polygon points="22,19 32,29 14,29" fill="#fb7185" />
          <polygon points="42,19 50,29 32,29" fill="#e11d48" />
          <polygon points="22,19 42,19 32,29" fill="#fecdd3" />
          <polygon points="14,29 32,29 32,48" fill="#e11d48" />
          <polygon points="50,29 32,29 32,48" fill="#9f1239" />
        </g>
      );

    case 'knight':
      return (
        <g>
          {/* Plumed chess knight */}
          <path
            d="M23 16c6-3 15 0 19 6 4 6 4 14 2 24H20c1-7 4-11 7-14l-7 2-3-5 6-5c-2-2-2-6 0-8z"
            fill="#cbd5e1"
            stroke="#1e293b"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path d="M36 16c5 3 8 8 9 15" stroke={`url(#${goldId})`} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <rect x="18" y="45" width="28" height="5" rx="2" fill={`url(#${goldId})`} stroke="#422a06" strokeWidth="1" />
          <circle cx="26" cy="25" r="1.8" fill="#0f172a" />
        </g>
      );

    case 'queen':
      return (
        <g>
          <path
            d="M18 45c2-11 7-19 14-21 7 2 12 10 14 21z"
            fill="#f8fafc"
            opacity="0.22"
          />
          <path
            d="M16 42L14 26l9 7 9-14 9 14 9-7-2 16z"
            fill={`url(#${goldId})`}
            stroke="#4c1d24"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="24.5" r="2.2" fill="#fbf6eb" />
          <circle cx="32" cy="17" r="2.6" fill="#fbf6eb" />
          <circle cx="50" cy="24.5" r="2.2" fill="#fbf6eb" />
          <ellipse cx="32" cy="35" rx="3.5" ry="4.5" fill="#e11d48" stroke="#fbf6eb" strokeWidth="1" />
          <rect x="18" y="43" width="28" height="4.5" rx="2" fill="#f5de98" />
        </g>
      );

    case 'maverick':
      return (
        <g>
          {/* Tilted cardsharp hat & lucky card glint */}
          <g transform="rotate(-8 32 32)">
            <path d="M21 31c1-9 5-13 11-13s10 4 11 13z" fill="#1c1917" stroke={`url(#${goldId})`} strokeWidth="1.1" />
            <rect x="21" y="28" width="22" height="3.5" fill="#d8b35e" />
            <ellipse cx="32" cy="32" rx="19" ry="4.2" fill="#292524" stroke={`url(#${goldId})`} strokeWidth="1.2" />
          </g>
          <path d="M24 39l8 6 8-6" fill="none" stroke="#f5de98" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="44" cy="43" r="3" fill="#f5de98" />
        </g>
      );

    case 'samurai':
      return (
        <g>
          {/* Crescent maedate crest */}
          <path
            d="M17 17c5 8 10 11 15 11s10-3 15-11c-2 9-7 14-15 14s-13-5-15-14z"
            fill={`url(#${goldId})`}
            stroke="#450a0a"
            strokeWidth="0.9"
          />
          {/* Kabuto dome */}
          <path
            d="M17 34c0-9 7-15 15-15s15 6 15 15v5H17z"
            fill="#dc2626"
            stroke="#450a0a"
            strokeWidth="1.2"
          />
          <path d="M12 41l7-7h26l7 7-5 4H17z" fill="#1e293b" stroke={`url(#${goldId})`} strokeWidth="1.1" />
          {/* Visor slits */}
          <path d="M23 44h18v5H23z" fill="#0f172a" />
          <path d="M25 46.5h5M34 46.5h5" stroke="#f8fafc" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      );

    case 'detective':
      return (
        <g>
          {/* Classic deerstalker cap & brass magnifying lens */}
          <path d="M18 28c2-8 7-12 14-12s12 4 14 12z" fill="#64748b" stroke="#0f172a" strokeWidth="1.1" />
          <path d="M13 28c6 3 32 3 38 0-6-2-32-2-38 0z" fill="#334155" stroke="#0f172a" strokeWidth="1" />
          {/* Brass magnifying glass */}
          <circle cx="30" cy="39" r="9.5" fill="rgba(186, 230, 253, 0.35)" stroke={`url(#${goldId})`} strokeWidth="2.6" />
          <path d="M25 36a6 6 0 0 1 7-3" fill="none" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M37 45l8 7" stroke={`url(#${goldId})`} strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );
  }
}

export function AvatarSvg({
  avatar,
  size = 44,
  className,
}: AvatarSvgProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '');
  const bgId = `avatar-bg-${uid}`;
  const goldId = `avatar-gold-${uid}`;
  const baseColor = COLOR_MAP[avatar] ?? '#1f4e45';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-label={`${avatar} avatar`}
      role="img"
    >
      <defs>
        <radialGradient id={bgId} cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor={baseColor} stopOpacity="1" />
          <stop offset="100%" stopColor="#090d12" stopOpacity="1" />
        </radialGradient>
        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fae7ae" />
          <stop offset="50%" stopColor="#d8b35e" />
          <stop offset="100%" stopColor="#946c1f" />
        </linearGradient>
      </defs>

      <circle
        cx="32"
        cy="32"
        r="30"
        fill={`url(#${bgId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="2.4"
      />
      <circle
        cx="32"
        cy="32"
        r="26.5"
        fill="none"
        stroke="rgba(255, 255, 255, 0.14)"
        strokeWidth="0.8"
      />
      {renderAvatarArtwork(avatar, goldId)}
    </svg>
  );
}
