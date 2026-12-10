import { useEffect, useState } from 'react';
import {
  AVATAR_CATALOG,
  AvatarSvg,
  BOARD_STYLES,
  CARD_STYLES,
  CHIP_STYLES,
  THEMES,
} from '../assets';
import { soundEngine } from '../audio';
import { APP_VERSION_LABEL } from '../version';
import { CustomizeModal } from '../components/CustomizeModal';
import { StatsModal } from '../components/StatsModal';
import { getSequencesToWin, getValidPlayerCounts } from '../engine';
import { navigateTo } from '../hooks/useHashRoute';
import type { ProfileUpdatePatch } from '../storage/profileStore';
import { isFirebaseConfigured } from '../transport';
import type { AvatarId, BotDifficulty, PlayerProfile, RoomConfig } from '../types';
import './screens.css';

export type HomeScreenProps = {
  profile: PlayerProfile;
  onUpdateProfile: (patch: ProfileUpdatePatch) => void;
  onResetStats: () => void;
  onCreateRoom: (config: RoomConfig) => Promise<void>;
  onJoinRoom: (roomCode: string) => Promise<void>;
  onQuickBotMatch: (difficulty: BotDifficulty, sequencesToWin: 2 | 3) => Promise<void>;
};

const SHOT_CLOCK_OPTIONS: readonly { value: 0 | 30 | 45 | 60; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 30, label: '30s' },
  { value: 45, label: '45s' },
  { value: 60, label: '60s' },
];

const SERIES_OPTIONS: readonly { value: 1 | 3 | 5 | 0; label: string }[] = [
  { value: 1, label: 'Single' },
  { value: 3, label: 'Bo3' },
  { value: 5, label: 'Bo5' },
  { value: 0, label: 'Endless' },
];

const BOT_DIFFICULTIES: readonly { value: BotDifficulty; label: string; hint: string }[] = [
  { value: 'casual', label: 'Casual', hint: 'Relaxed table' },
  { value: 'tactical', label: 'Tactical', hint: 'Blocks 4-in-a-row' },
  { value: 'shark', label: 'Shark', hint: 'Sharp counterplay' },
];

export function HomeScreen({
  profile,
  onUpdateProfile,
  onResetStats,
  onCreateRoom,
  onJoinRoom,
  onQuickBotMatch,
}: HomeScreenProps) {
  const cloudConfigured = isFirebaseConfigured();

  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(profile.name);

  useEffect(() => {
    setNameDraft(profile.name);
  }, [profile.name]);

  useEffect(() => {
    if (!avatarPickerOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setAvatarPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [avatarPickerOpen]);

  const [teamCount, setTeamCount] = useState<2 | 3>(2);
  const [sequencesToWin, setSequencesToWin] = useState<1 | 2 | 3>(2);
  const [turnTimerSec, setTurnTimerSec] = useState<0 | 30 | 45 | 60>(0);
  const [seriesLength, setSeriesLength] = useState<0 | 1 | 3 | 5>(1);

  const [joinCode, setJoinCode] = useState('');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('tactical');
  const [botSequencesToWin, setBotSequencesToWin] = useState<2 | 3>(2);

  const [busyAction, setBusyAction] = useState<'create' | 'join' | 'bot' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const flushNameDraft = (): void => {
    const clean = nameDraft.trim() || 'Player';
    if (clean !== nameDraft) {
      setNameDraft(clean);
    }
    if (clean !== profile.name) {
      onUpdateProfile({ name: clean });
    }
  };

  const handleCreate = async (): Promise<void> => {
    soundEngine.unlock();
    flushNameDraft();
    setErrorMessage(null);
    setBusyAction('create');
    try {
      const validCounts = getValidPlayerCounts(teamCount);
      const preferredMax = teamCount === 2 ? 4 : 6;
      const maxPlayers = (
        validCounts.includes(preferredMax) ? preferredMax : validCounts[0]
      ) as RoomConfig['maxPlayers'];

      await onCreateRoom({
        teamCount,
        maxPlayers,
        turnTimerSec,
        seriesLength,
        sequencesToWin,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    soundEngine.unlock();
    flushNameDraft();
    const normalized = joinCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (normalized.length < 4) {
      setErrorMessage('Enter a valid room code (6 characters).');
      return;
    }
    setErrorMessage(null);
    setBusyAction('join');
    try {
      await onJoinRoom(normalized);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBotLaunch = async (): Promise<void> => {
    soundEngine.unlock();
    flushNameDraft();
    setErrorMessage(null);
    setBusyAction('bot');
    try {
      await onQuickBotMatch(botDifficulty, botSequencesToWin);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start AI match.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectAvatar = (avatar: AvatarId): void => {
    soundEngine.unlock();
    soundEngine.playCardSelect();
    onUpdateProfile({ avatar });
    setAvatarPickerOpen(false);
  };

  const activeThemeMeta = THEMES.find((t) => t.id === profile.theme) ?? THEMES[0];
  const activeBoardMeta = BOARD_STYLES.find((b) => b.id === profile.boardStyle) ?? BOARD_STYLES[0];
  const activeCardMeta = CARD_STYLES.find((c) => c.id === profile.cardStyle) ?? CARD_STYLES[0];
  const activeChipMeta = CHIP_STYLES.find((c) => c.id === profile.chipStyle) ?? CHIP_STYLES[0];

  return (
    <main className="home-screen">
      <div className="home-backdrop-vignette" aria-hidden="true" />

      <div className="home-shell">
        <header className="home-header">
          <div className="brand-crest">
            <div className="crest-emblem">
              <img
                src="./icons/icon-192.png"
                alt="SEQUENCE App Icon"
                className="crest-app-icon"
                width={58}
                height={58}
              />
            </div>
            <div>
              <span className="eyebrow-tag">Royal Tabletop Edition</span>
              <h1 className="brand-title font-display">SEQUENCE</h1>
            </div>
          </div>

          <div className="home-header-meta">
            <span className="version-badge" title="Current app build version">
              {APP_VERSION_LABEL}
            </span>
            <span
              className={`transport-badge ${cloudConfigured ? 'transport-cloud' : 'transport-local'}`}
              title={
                cloudConfigured
                  ? 'Firebase Realtime Database connected'
                  : 'Running locally via BroadcastChannel across browser tabs'
              }
            >
              <span className="status-dot" aria-hidden="true" />
              {cloudConfigured ? 'Live Cloud Sync' : 'Local Multi-Tab Demo'}
            </span>
          </div>
        </header>

        {errorMessage ? (
          <div className="screen-error-banner" role="alert">
            <span>{errorMessage}</span>
            <button
              type="button"
              className="banner-dismiss"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error"
            >
              ✕
            </button>
          </div>
        ) : null}

        <section className="identity-strip" aria-label="Player profile and table customization">
          <div className="identity-pill">
            <button
              type="button"
              className="avatar-trigger-btn"
              onClick={() => {
                soundEngine.unlock();
                setAvatarPickerOpen((open) => !open);
              }}
              aria-expanded={avatarPickerOpen}
              aria-label="Choose avatar"
              title="Change Avatar"
            >
              <AvatarSvg avatar={profile.avatar} size={46} />
              <span className="avatar-edit-badge">Edit</span>
            </button>

            <div className="identity-name-wrap">
              <label htmlFor="home-player-name" className="field-micro-label">
                Seat Name
              </label>
              <input
                id="home-player-name"
                className="luxury-input identity-name-input"
                type="text"
                maxLength={24}
                value={nameDraft}
                placeholder="Enter your name"
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={flushNameDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>

            <div className="identity-pill-actions">
              <button
                type="button"
                className="btn-brass-featured customize-open-btn"
                onClick={() => {
                  soundEngine.unlock();
                  setCustomizeOpen(true);
                }}
              >
                <span aria-hidden="true">🎨</span>
                <span>Customize</span>
              </button>

              <button
                type="button"
                className="btn-ghost-brass stats-open-btn"
                onClick={() => {
                  soundEngine.unlock();
                  setStatsOpen(true);
                }}
              >
                <span>Stats</span>
                {profile.stats.gamesPlayed > 0 ? (
                  <span className="mini-stat-pill">
                    {profile.stats.wins}W · {profile.stats.gamesPlayed}G
                  </span>
                ) : null}
              </button>
            </div>
          </div>

          {/* Clickable Tabletop Style Summary Bar (opens full Customize Studio) */}
          <button
            type="button"
            className="customize-summary-strip"
            onClick={() => {
              soundEngine.unlock();
              setCustomizeOpen(true);
            }}
            aria-label="Customize room theme, board style, playing cards, and coins"
          >
            <span className="customize-summary-chip">
              <span
                className="customize-summary-dot"
                style={{ backgroundColor: activeThemeMeta.swatch, borderColor: activeThemeMeta.accent }}
                aria-hidden="true"
              />
              <span>{activeThemeMeta.name.split(' ')[0]}</span>
            </span>
            <span className="customize-summary-chip">
              <span>Board:</span>
              <strong>{activeBoardMeta.name}</strong>
            </span>
            <span className="customize-summary-chip">
              <span>Cards:</span>
              <strong>{activeCardMeta.name}</strong>
            </span>
            <span className="customize-summary-chip">
              <span>Coins:</span>
              <strong>{activeChipMeta.name}</strong>
            </span>
            <span className="customize-summary-cta">Edit →</span>
          </button>

          {avatarPickerOpen ? (
            <div className="avatar-picker-drawer" role="region" aria-label="16 Avatar Crests">
              <div className="avatar-picker-head">
                <span className="eyebrow-tag">Choose Your Crest</span>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setAvatarPickerOpen(false)}
                  aria-label="Close avatar picker"
                >
                  ✕
                </button>
              </div>
              <div className="avatar-grid-16">
                {AVATAR_CATALOG.map((item) => {
                  const active = profile.avatar === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`avatar-tile ${active ? 'is-selected' : ''}`}
                      onClick={() => handleSelectAvatar(item.id)}
                      title={item.label}
                      aria-pressed={active}
                    >
                      <AvatarSvg avatar={item.id} size={36} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>

        <section className="home-actions-grid" aria-label="Play modes">
          {/* 1. Create Room */}
          <article className="action-card action-card-primary">
            <div className="action-card-head">
              <span className="eyebrow-tag">Host Private Table</span>
              <h2>Create Room</h2>
            </div>

            <div className="config-stack">
              <div className="config-group">
                <span className="config-label">Teams</span>
                <div className="segmented-pills">
                  <button
                    type="button"
                    className={`seg-pill ${teamCount === 2 ? 'is-active' : ''}`}
                    onClick={() => {
                      setTeamCount(2);
                      if (sequencesToWin === 1) setSequencesToWin(2);
                    }}
                  >
                    2 Teams
                  </button>
                  <button
                    type="button"
                    className={`seg-pill ${teamCount === 3 ? 'is-active' : ''}`}
                    onClick={() => {
                      setTeamCount(3);
                      setSequencesToWin(getSequencesToWin(3));
                    }}
                  >
                    3 Teams
                  </button>
                </div>
              </div>

              <div className="config-group">
                <span className="config-label">Sequences to Win</span>
                <div className="segmented-pills">
                  {([1, 2, 3] as const)
                    .filter((n) => teamCount === 3 || n >= 2)
                    .map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`seg-pill ${sequencesToWin === n ? 'is-active' : ''}`}
                        onClick={() => setSequencesToWin(n)}
                      >
                        {n} {n === 1 ? 'Sequence' : 'Sequences'}
                      </button>
                    ))}
                </div>
              </div>

              <div className="config-group">
                <span className="config-label">Turn Shot-Clock</span>
                <div className="segmented-pills">
                  {SHOT_CLOCK_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`seg-pill ${turnTimerSec === opt.value ? 'is-active' : ''}`}
                      onClick={() => setTurnTimerSec(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="config-group">
                <span className="config-label">Series Format</span>
                <div className="segmented-pills">
                  {SERIES_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`seg-pill ${seriesLength === opt.value ? 'is-active' : ''}`}
                      onClick={() => setSeriesLength(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn-gold-primary action-cta"
              disabled={busyAction !== null}
              onClick={handleCreate}
            >
              {busyAction === 'create' ? 'Preparing Table…' : 'Create Room & Invite'}
            </button>
          </article>

          {/* 2. Join Room */}
          <article className="action-card">
            <div className="action-card-head">
              <span className="eyebrow-tag">Enter Invite Code</span>
              <h2>Join Room</h2>
            </div>
            <p className="action-card-copy">
              Have a 6-character table code or QR link from a friend? Step straight to their felt.
            </p>
            <form className="join-form" onSubmit={handleJoinSubmit}>
              <label htmlFor="join-room-code" className="sr-only">
                6-character room code
              </label>
              <input
                id="join-room-code"
                className="luxury-input join-code-input"
                type="text"
                inputMode="text"
                autoComplete="off"
                maxLength={6}
                placeholder="CODE"
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())
                }
              />
              <button
                type="submit"
                className="btn-gold-primary action-cta"
                disabled={busyAction !== null || joinCode.trim().length < 4}
              >
                {busyAction === 'join' ? 'Joining…' : 'Join Table'}
              </button>
            </form>
          </article>

          {/* 3. Play vs AI Bots */}
          <article className="action-card">
            <div className="action-card-head">
              <span className="eyebrow-tag">Instant Tabletop Duel</span>
              <h2>Play vs AI Bots</h2>
            </div>
            <p className="action-card-copy">
              Launch an instant 1v1 match against our heuristic AI engine with zero wait.
            </p>
            <div className="config-stack">
              <div className="config-group">
                <span className="config-label">Bot Difficulty</span>
                <div className="segmented-pills">
                  {BOT_DIFFICULTIES.map((lvl) => (
                    <button
                      key={lvl.value}
                      type="button"
                      className={`seg-pill ${botDifficulty === lvl.value ? 'is-active' : ''}`}
                      onClick={() => setBotDifficulty(lvl.value)}
                      title={lvl.hint}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="config-group">
                <span className="config-label">Sequences to Win</span>
                <div className="segmented-pills">
                  {([2, 3] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`seg-pill ${botSequencesToWin === n ? 'is-active' : ''}`}
                      onClick={() => setBotSequencesToWin(n)}
                    >
                      {n} Sequences
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn-gold-primary action-cta"
              disabled={busyAction !== null}
              onClick={handleBotLaunch}
            >
              {busyAction === 'bot' ? 'Dealing Hand…' : 'Start AI Match'}
            </button>
          </article>

          {/* 4. Solo Test Mode */}
          <article className="action-card action-card-solo">
            <div className="action-card-head">
              <span className="eyebrow-tag">Local Practice &amp; Scenarios</span>
              <h2>Solo Test Mode</h2>
              <span className="solo-subtitle">No Players Needed</span>
            </div>
            <p className="action-card-copy">
              Control every seat, flip 2-Team ↔ 3-Team boards, and test Jacks, Dead Cards, and
              5-in-a-row Sequence animations in one click.
            </p>
            <button
              type="button"
              className="btn-brass-featured action-cta"
              onClick={() => {
                soundEngine.unlock();
                navigateTo('#/solo');
              }}
            >
              Solo Test Mode (No Players Needed) →
            </button>
          </article>
        </section>
      </div>

      <CustomizeModal
        isOpen={customizeOpen}
        profile={profile}
        onUpdateProfile={onUpdateProfile}
        onClose={() => setCustomizeOpen(false)}
      />

      <StatsModal
        isOpen={statsOpen}
        profile={profile}
        onResetStats={onResetStats}
        onClose={() => setStatsOpen(false)}
      />
    </main>
  );
}
