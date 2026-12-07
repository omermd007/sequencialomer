import type { AvatarId, LifetimeStats, PlayerProfile, ThemeId } from '../types';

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

const VALID_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>(['emerald', 'obsidian', 'walnut']);

const THEME_META_COLORS: Record<ThemeId, string> = {
  emerald: '#07281b',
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

export const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Player',
  avatar: 'fox',
  theme: 'emerald',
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

  const rawStats =
    obj.stats && typeof obj.stats === 'object' ? (obj.stats as Record<string, unknown>) : {};

  const currentWinStreak = sanitizeCount(rawStats.currentWinStreak);
  const bestWinStreak = Math.max(currentWinStreak, sanitizeCount(rawStats.bestWinStreak));

  return {
    name,
    avatar,
    theme,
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

export function updateProfileStore(
  patch: Partial<Pick<PlayerProfile, 'name' | 'avatar' | 'theme'>>,
): PlayerProfile {
  const current = loadProfile();
  const next: PlayerProfile = {
    ...current,
    name: patch.name !== undefined ? patch.name : current.name,
    avatar: patch.avatar !== undefined ? patch.avatar : current.avatar,
    theme: patch.theme !== undefined ? patch.theme : current.theme,
  };
  if (patch.theme) {
    applyTheme(patch.theme);
  }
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
