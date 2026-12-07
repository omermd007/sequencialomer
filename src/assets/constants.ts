import type { AvatarId, TeamId, ThemeId } from '../types';

export interface AvatarCatalogEntry {
  readonly id: AvatarId;
  readonly label: string;
  readonly color: string;
}

export const AVATAR_CATALOG: readonly AvatarCatalogEntry[] = [
  { id: 'fox', label: 'Red Fox', color: '#c2410c' },
  { id: 'shark', label: 'Card Shark', color: '#0369a1' },
  { id: 'owl', label: 'Night Owl', color: '#334155' },
  { id: 'lion', label: 'Gold Lion', color: '#b45309' },
  { id: 'cat', label: 'Tuxedo Cat', color: '#1e293b' },
  { id: 'wolf', label: 'Silver Wolf', color: '#475569' },
  { id: 'falcon', label: 'Jade Falcon', color: '#0f766e' },
  { id: 'panda', label: 'Bamboo Panda', color: '#166534' },
  { id: 'crown', label: 'Sovereign', color: '#9a6b16' },
  { id: 'ace', label: 'Ace High', color: '#111827' },
  { id: 'diamond', label: 'Crimson Gem', color: '#be123c' },
  { id: 'knight', label: 'Iron Knight', color: '#3f4e5a' },
  { id: 'queen', label: 'Royal Queen', color: '#9f1239' },
  { id: 'maverick', label: 'Maverick', color: '#78350f' },
  { id: 'samurai', label: 'Shogun', color: '#991b1b' },
  { id: 'detective', label: 'Sleuth', color: '#1f4e45' },
] as const;

export interface ThemeMeta {
  readonly id: ThemeId;
  readonly name: string;
  readonly subtitle: string;
  readonly swatch: string;
  readonly accent: string;
}

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'emerald',
    name: 'Monte Carlo Emerald',
    subtitle: 'Woven casino baize & brushed brass',
    swatch: '#0b3d29',
    accent: '#d8b35e',
  },
  {
    id: 'obsidian',
    name: 'Midnight Obsidian',
    subtitle: 'Deep velvet slate & champagne gold',
    swatch: '#131924',
    accent: '#e5c883',
  },
  {
    id: 'walnut',
    name: 'Warm Walnut',
    subtitle: 'Burled parlor wood & heritage bronze',
    swatch: '#321d12',
    accent: '#cfa063',
  },
] as const;

export interface TeamMetaEntry {
  readonly id: TeamId;
  readonly label: string;
  readonly hex: string;
  readonly lightHex: string;
  readonly badgeClass: string;
}

export const TEAM_META: Record<TeamId, TeamMetaEntry> = {
  blue: {
    id: 'blue',
    label: 'Royal Blue',
    hex: '#1e62d0',
    lightHex: '#60a5fa',
    badgeClass: 'team-badge-blue',
  },
  red: {
    id: 'red',
    label: 'Crimson Red',
    hex: '#d62839',
    lightHex: '#fb7185',
    badgeClass: 'team-badge-red',
  },
  green: {
    id: 'green',
    label: 'Emerald Green',
    hex: '#16a364',
    lightHex: '#4ade80',
    badgeClass: 'team-badge-green',
  },
};

export const BANTER_EMOJIS: readonly string[] = [
  '🔥',
  '👏',
  '😱',
  '🧠',
  '🎯',
  '🍀',
  '😤',
  '🤝',
] as const;

export interface BanterPhraseEntry {
  readonly id: string;
  readonly text: string;
}

export const BANTER_PHRASES: readonly BanterPhraseEntry[] = [
  { id: 'nice-block', text: 'Nice block! 😤' },
  { id: 'ouch-sequence', text: 'Ouch, my sequence! 💔' },
  { id: 'read-mind', text: 'Read my mind?! 🧠' },
  { id: 'calculated', text: 'Calculated. 😎' },
  { id: 'hurry-up', text: 'Hurry up! ⏰' },
  { id: 'lucky-topdeck', text: 'Lucky top-deck! 🍀' },
  { id: 'watch-corners', text: 'Watch the corners! 👀' },
  { id: 'gg-wp', text: 'GG WP! 🤝' },
] as const;
