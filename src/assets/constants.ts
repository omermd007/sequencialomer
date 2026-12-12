import type {
  AvatarId,
  BoardStyleId,
  CardStyleId,
  ChipStyleId,
  SoundboardId,
  TeamId,
  ThemeId,
} from '../types';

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
    id: 'sapphire',
    name: 'Royal Sapphire',
    subtitle: 'Deep navy club felt & antique gold',
    swatch: '#0d2244',
    accent: '#e2c275',
  },
  {
    id: 'obsidian',
    name: 'Midnight Obsidian',
    subtitle: 'Velvet slate & champagne gold',
    swatch: '#131924',
    accent: '#e5c883',
  },
  {
    id: 'walnut',
    name: 'Warm Walnut',
    subtitle: 'Burled parlor wood & bronze',
    swatch: '#321d12',
    accent: '#cfa063',
  },
] as const;

export interface BoardStyleMeta {
  readonly id: BoardStyleId;
  readonly name: string;
  readonly subtitle: string;
  readonly frameColor: string;
  readonly feltColor: string;
}

export const BOARD_STYLES: readonly BoardStyleMeta[] = [
  {
    id: 'classic-brass',
    name: 'Classic Brass',
    subtitle: 'Brushed antique gold frame',
    frameColor: '#b79144',
    feltColor: '#093423',
  },
  {
    id: 'mahogany',
    name: 'Mahogany Parlor',
    subtitle: 'Inlaid rosewood & warm leather',
    frameColor: '#6f3620',
    feltColor: '#1f1009',
  },
  {
    id: 'marble',
    name: 'Ivory Marble',
    subtitle: 'Alabaster stone & gold trim',
    frameColor: '#e9dfc8',
    feltColor: '#16382b',
  },
  {
    id: 'obsidian-steel',
    name: 'Obsidian Steel',
    subtitle: 'Matte black bezel & silver trim',
    frameColor: '#374151',
    feltColor: '#0c1018',
  },
] as const;

export interface CardStyleMeta {
  readonly id: CardStyleId;
  readonly name: string;
  readonly subtitle: string;
}

export const CARD_STYLES: readonly CardStyleMeta[] = [
  {
    id: 'royal-ivory',
    name: 'Royal Ivory',
    subtitle: 'Warm ivory with illustrated faces',
  },
  {
    id: 'noir-gold',
    name: 'Midnight Gold',
    subtitle: 'Obsidian black deck & gold ink',
  },
  {
    id: 'parchment',
    name: 'Vintage Heritage',
    subtitle: 'Antique parchment & ornate filigree',
  },
  {
    id: 'tournament',
    name: 'Crisp Tournament',
    subtitle: 'Pure white jumbo-index minimalism',
  },
] as const;

export interface ChipStyleMeta {
  readonly id: ChipStyleId;
  readonly name: string;
  readonly subtitle: string;
}

export const CHIP_STYLES: readonly ChipStyleMeta[] = [
  {
    id: 'casino-clay',
    name: 'Casino Clay',
    subtitle: 'Ribbed Monte Carlo stripe chip',
  },
  {
    id: 'royal-crown',
    name: 'Sovereign Coin',
    subtitle: 'Milled gold rim & royal crown',
  },
  {
    id: 'gem-jewel',
    name: 'Faceted Gem',
    subtitle: 'Jewel-cut enamel & platinum bezel',
  },
  {
    id: 'minimal-ring',
    name: 'Obsidian Seal',
    subtitle: 'Dark glass disc & brushed-metal ring',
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

export interface SoundboardEntry {
  readonly id: SoundboardId;
  readonly label: string;
  readonly icon: string;
}

export const SOUNDBOARD_ITEMS: readonly SoundboardEntry[] = [
  { id: 'airhorn', label: 'Airhorn', icon: '📯' },
  { id: 'bruh', label: 'Bruh', icon: '💀' },
  { id: 'sad-trombone', label: 'Sad Trombone', icon: '🎺' },
  { id: 'vine-boom', label: 'Vine Boom', icon: '💥' },
  { id: 'rimshot', label: 'Ba-Dum-Tss', icon: '🥁' },
  { id: 'dramatic', label: 'Dun-Dun-DUUUN', icon: '😱' },
  { id: 'evil-laugh', label: 'Evil Laugh', icon: '😈' },
  { id: 'applause', label: 'Applause', icon: '👏' },
  { id: 'chicken-scream', label: 'Chicken Scream', icon: '🐔' },
] as const;
