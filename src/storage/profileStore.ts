import type {
  AvatarId,
  BoardStyleId,
  CardStyleId,
  ChipStyleId,
  LifetimeStats,
  PlayerProfile,
  ThemeId,
} from '../types';

const STORAGE_KEY = 'sequence_pwa_profile_v1';

const VALID_AVATARS: ReadonlySet<AvatarId> = new Set<AvatarId>([
  'fox',
  'shark',
  'owl',
  'lion',
  'cat',
  'wolf',
  'falcon',
  'panda',
  'crown',
  'ace',
  'diamond',
  'knight',
  'queen',
  'maverick',
  'samurai',
  'detective',
]);

const VALID_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'emerald',
  'sapphire',
  'obsidian',
  'walnut',
]);

const VALID_BOARD_STYLES: ReadonlySet<BoardStyleId> = new Set<BoardStyleId>([
  'classic-brass',
  'mahogany',
  'marble',
  'obsidian-steel',
]);

const VALID_CARD_STYLES: ReadonlySet<CardStyleId> = new Set<CardStyleId>([
  'royal-ivory',
  'noir-gold',
  'parchment',
  'tournament',
]);

const VALID_CHIP_STYLES: ReadonlySet<ChipStyleId> = new Set<ChipStyleId>([
  'casino-clay',
  'royal-crown',
  'gem-jewel',
  'minimal-ring',
]);

const THEME_META_COLORS: Record<ThemeId, string> = {
  emerald: '#07281b',
  sapphire: '#0a1c3a',
  obsidian: '#0c1119',
  walnut: '#24140c',
};

export const DEFAULT_STATS: LifetimeStats = {
  gamesPlayed: 0,
  wins: 0,
  sequencesForged: 0,
  oneEyedRemovals: 0,
  twoEyedWilds: 0,
  currentWinStreak: 0,
  bestWinStreak: 0,
};

export const DEFAULT_BOARD_ART_OPACITY = 65;

export const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Player',
  avatar: 'fox',
  theme: 'emerald',
  boardStyle: 'classic-brass',
  cardStyle: 'royal-ivory',
  chipStyle: 'casino-clay',
  boardArtOpacity: DEFAULT_BOARD_ART_OPACITY,
  stats: { ...DEFAULT_STATS },
};

const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeProfile(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function sanitizeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function sanitizeBoardArtOpacity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_BOARD_ART_OPACITY;
  }
  return Math.max(15, Math.min(100, Math.round(value)));
}

function sanitizeProfile(raw: unknown): PlayerProfile {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PROFILE, stats: { ...DEFAULT_STATS } };
  }
  const obj = raw as Record<string, unknown>;
  const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
  const name = rawName.length > 0 ? rawName.slice(0, 24) : DEFAULT_PROFILE.name;

  const avatar =
    typeof obj.avatar === 'string' && VALID_AVATARS.has(obj.avatar as AvatarId)
      ? (obj.avatar as AvatarId)
      : DEFAULT_PROFILE.avatar;

  const theme =
    typeof obj.theme === 'string' && VALID_THEMES.has(obj.theme as ThemeId)
      ? (obj.theme as ThemeId)
      : DEFAULT_PROFILE.theme;

  const boardStyle =
    typeof obj.boardStyle === 'string' && VALID_BOARD_STYLES.has(obj.boardStyle as BoardStyleId)
      ? (obj.boardStyle as BoardStyleId)
      : DEFAULT_PROFILE.boardStyle;

  const cardStyle =
    typeof obj.cardStyle === 'string' && VALID_CARD_STYLES.has(obj.cardStyle as CardStyleId)
      ? (obj.cardStyle as CardStyleId)
      : DEFAULT_PROFILE.cardStyle;

  const chipStyle =
    typeof obj.chipStyle === 'string' && VALID_CHIP_STYLES.has(obj.chipStyle as ChipStyleId)
      ? (obj.chipStyle as ChipStyleId)
      : DEFAULT_PROFILE.chipStyle;

  const boardArtOpacity = sanitizeBoardArtOpacity(obj.boardArtOpacity);

  const rawStats =
    obj.stats && typeof obj.stats === 'object' ? (obj.stats as Record<string, unknown>) : {};

  const currentWinStreak = sanitizeCount(rawStats.currentWinStreak);
  const bestWinStreak = Math.max(currentWinStreak, sanitizeCount(rawStats.bestWinStreak));

  return {
    name,
    avatar,
    theme,
    boardStyle,
    cardStyle,
    chipStyle,
    boardArtOpacity,
    stats: {
      gamesPlayed: sanitizeCount(rawStats.gamesPlayed),
      wins: sanitizeCount(rawStats.wins),
      sequencesForged: sanitizeCount(rawStats.sequencesForged),
      oneEyedRemovals: sanitizeCount(rawStats.oneEyedRemovals),
      twoEyedWilds: sanitizeCount(rawStats.twoEyedWilds),
      currentWinStreak,
      bestWinStreak,
    },
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PROFILE, stats: { ...DEFAULT_STATS } };
    }
    return sanitizeProfile(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PROFILE, stats: { ...DEFAULT_STATS } };
  }
}

export function saveProfile(profile: PlayerProfile): PlayerProfile {
  const clean = sanitizeProfile(profile);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
  notifyListeners();
  return clean;
}

export type ProfileUpdatePatch = Partial<
  Pick<
    PlayerProfile,
    'name' | 'avatar' | 'theme' | 'boardStyle' | 'cardStyle' | 'chipStyle' | 'boardArtOpacity'
  >
>;

export function updateProfileStore(patch: ProfileUpdatePatch): PlayerProfile {
  const current = loadProfile();
  const next: PlayerProfile = {
    ...current,
    name: patch.name !== undefined ? patch.name : current.name,
    avatar: patch.avatar !== undefined ? patch.avatar : current.avatar,
    theme: patch.theme !== undefined ? patch.theme : current.theme,
    boardStyle: patch.boardStyle !== undefined ? patch.boardStyle : current.boardStyle,
    cardStyle: patch.cardStyle !== undefined ? patch.cardStyle : current.cardStyle,
    chipStyle: patch.chipStyle !== undefined ? patch.chipStyle : current.chipStyle,
    boardArtOpacity:
      patch.boardArtOpacity !== undefined
        ? sanitizeBoardArtOpacity(patch.boardArtOpacity)
        : current.boardArtOpacity,
  };
  applyCustomization(next);
  return saveProfile(next);
}

export function applyTheme(theme: ThemeId): void {
  const safeTheme: ThemeId = VALID_THEMES.has(theme) ? theme : 'emerald';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = safeTheme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', THEME_META_COLORS[safeTheme]);
    }
  }
}

export function applyCustomization(
  profile: Pick<PlayerProfile, 'theme' | 'boardStyle' | 'cardStyle' | 'chipStyle'>,
): void {
  applyTheme(profile.theme);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.boardStyle = VALID_BOARD_STYLES.has(profile.boardStyle)
      ? profile.boardStyle
      : 'classic-brass';
    document.documentElement.dataset.cardStyle = VALID_CARD_STYLES.has(profile.cardStyle)
      ? profile.cardStyle
      : 'royal-ivory';
    document.documentElement.dataset.chipStyle = VALID_CHIP_STYLES.has(profile.chipStyle)
      ? profile.chipStyle
      : 'casino-clay';
  }
}

export function recordMatchStats(
  won: boolean,
  myMoveStats: { sequences: number; oneEyed: number; twoEyed: number },
): PlayerProfile {
  const current = loadProfile();
  const nextStreak = won ? current.stats.currentWinStreak + 1 : 0;
  const nextBest = Math.max(current.stats.bestWinStreak, nextStreak);

  const nextProfile: PlayerProfile = {
    ...current,
    stats: {
      gamesPlayed: current.stats.gamesPlayed + 1,
      wins: current.stats.wins + (won ? 1 : 0),
      sequencesForged: current.stats.sequencesForged + Math.max(0, Math.floor(myMoveStats.sequences)),
      oneEyedRemovals: current.stats.oneEyedRemovals + Math.max(0, Math.floor(myMoveStats.oneEyed)),
      twoEyedWilds: current.stats.twoEyedWilds + Math.max(0, Math.floor(myMoveStats.twoEyed)),
      currentWinStreak: nextStreak,
      bestWinStreak: nextBest,
    },
  };

  return saveProfile(nextProfile);
}

export function resetLifetimeStats(): PlayerProfile {
  const current = loadProfile();
  return saveProfile({
    ...current,
    stats: { ...DEFAULT_STATS },
  });
}
