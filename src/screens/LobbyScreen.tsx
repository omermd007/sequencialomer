import { useEffect, useMemo, useState } from 'react';
import { AVATAR_CATALOG, AvatarSvg, TEAM_META } from '../assets';
import { soundEngine } from '../audio';
import { QrCodeModal } from '../components/QrCodeModal';
import { getSequencesToWin, getValidPlayerCounts } from '../engine';
import type {
  AvatarId,
  BotDifficulty,
  ConnectionStatus,
  PlayerProfile,
  PlayerSeat,
  PublicGameState,
  RoomConfig,
  TeamId,
} from '../types';
import './screens.css';

export type LobbyScreenProps = {
  state: PublicGameState;
  myUid: string;
  isSpectator: boolean;
  connectionStatus: ConnectionStatus;
  profile: PlayerProfile;
  onUpdateMyProfile: (patch: { name?: string; avatar?: AvatarId }) => Promise<void> | void;
  onUpdateConfig: (patch: Partial<RoomConfig>) => Promise<void>;
  onSelectTeam: (team: TeamId) => Promise<void>;
  onToggleSpectator: () => Promise<void>;
  onAddBot: (team: TeamId, difficulty: BotDifficulty) => Promise<void>;
  onRemoveParticipant: (targetUid: string) => Promise<void>;
  onStartMatch: () => Promise<void>;
  onLeave: () => Promise<void>;
};

const SHOT_CLOCK_OPTIONS: readonly { value: 0 | 30 | 45 | 60; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 30, label: '30s' },
  { value: 45, label: '45s' },
  { value: 60, label: '60s' },
];

const SERIES_OPTIONS: readonly { value: 1 | 3 | 5 | 0; label: string }[] = [
  { value: 1, label: 'Single' },
  { value: 3, label: 'Best of 3' },
  { value: 5, label: 'Best of 5' },
  { value: 0, label: 'Endless' },
];

const BOT_DIFFICULTIES: readonly { value: BotDifficulty; label: string }[] = [
  { value: 'casual', label: 'Casual' },
  { value: 'tactical', label: 'Tactical' },
  { value: 'shark', label: 'Shark' },
];

async function copyInviteText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function LobbyScreen({
  state,
  myUid,
  isSpectator,
  connectionStatus,
  profile,
  onUpdateMyProfile,
  onUpdateConfig,
  onSelectTeam,
  onToggleSpectator,
  onAddBot,
  onRemoveParticipant,
  onStartMatch,
  onLeave,
}: LobbyScreenProps) {
  const isHost = state.hostUid === myUid;
  const activeTeams: TeamId[] = useMemo(
    () => (state.config.teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green']),
    [state.config.teamCount],
  );

  const [qrOpen, setQrOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('tactical');
  const [avatarEditing, setAvatarEditing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!avatarEditing) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setAvatarEditing(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [avatarEditing]);

  const inviteUrl = useMemo(() => {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}#/room/${state.roomCode}`;
  }, [state.roomCode]);

  const myPlayer = state.players[myUid];
  const seatedPlayers = useMemo(() => Object.values(state.players), [state.players]);
  const spectators = useMemo(() => Object.values(state.spectators), [state.spectators]);

  const seatsByTeam = useMemo(() => {
    const grouped: Record<TeamId, PlayerSeat[]> = {
      blue: [],
      red: [],
      green: [],
    };
    for (const player of seatedPlayers) {
      if (grouped[player.team]) {
        grouped[player.team].push(player);
      }
    }
    for (const team of Object.keys(grouped) as TeamId[]) {
      grouped[team].sort((a, b) => a.seatIndex - b.seatIndex);
    }
    return grouped;
  }, [seatedPlayers]);

  const startValidation = useMemo(() => {
    const counts = activeTeams.map((t) => seatsByTeam[t].length);
    const total = counts.reduce((sum, c) => sum + c, 0);

    if (counts.some((c) => c < 1)) {
      const emptyNames = activeTeams
        .filter((t) => seatsByTeam[t].length < 1)
        .map((t) => TEAM_META[t].label)
        .join(', ');
      return {
        valid: false,
        reason: `Each team needs at least 1 seat (waiting on ${emptyNames}).`,
      };
    }

    const firstCount = counts[0];
    if (!counts.every((c) => c === firstCount)) {
      const breakdown = activeTeams
        .map((t) => `${seatsByTeam[t].length} ${TEAM_META[t].label}`)
        .join(' vs ');
      return {
        valid: false,
        reason: `Teams must be balanced (${breakdown}). Switch teams or add an AI Bot.`,
      };
    }

    if (total > state.config.maxPlayers) {
      return {
        valid: false,
        reason: `Seated players (${total}) exceed max seats (${state.config.maxPlayers}).`,
      };
    }

    return { valid: true, reason: null };
  }, [activeTeams, seatsByTeam, state.config.maxPlayers]);

  const validPlayerCounts = useMemo(
    () => getValidPlayerCounts(state.config.teamCount),
    [state.config.teamCount],
  );

  const runAction = async (tag: string, fn: () => Promise<void>): Promise<void> => {
    soundEngine.unlock();
    setErrorMessage(null);
    setBusyAction(tag);
    try {
      await fn();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyInvite = async (): Promise<void> => {
    soundEngine.unlock();
    const ok = await copyInviteText(inviteUrl);
    if (ok) {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2200);
    }
  };

  const handleTeamCountChange = (nextTeamCount: 2 | 3): void => {
    if (!isHost || state.config.teamCount === nextTeamCount) return;
    const allowed = getValidPlayerCounts(nextTeamCount);
    const nextMax = (
      allowed.includes(state.config.maxPlayers)
        ? state.config.maxPlayers
        : nextTeamCount === 3
          ? 6
          : 4
    ) as RoomConfig['maxPlayers'];

    void runAction('config', () =>
      onUpdateConfig({
        teamCount: nextTeamCount,
        maxPlayers: nextMax,
        sequencesToWin: getSequencesToWin(nextTeamCount),
      }),
    );
  };

  const seatFull = seatedPlayers.length >= state.config.maxPlayers;

  return (
    <main className="lobby-screen">
      <div className="lobby-shell">
        <header className="lobby-topbar">
          <div className="lobby-title-block">
            <button
              type="button"
              className="btn-ghost-brass lobby-leave-btn"
              onClick={() => {
                void runAction('leave', onLeave);
              }}
            >
              ← Leave
            </button>
            <div>
              <span className="eyebrow-tag">
                Table Lobby · {connectionStatus === 'connected' ? 'Synced' : connectionStatus}
              </span>
              <h1 className="lobby-heading font-display">
                Room <span className="room-code-badge">{state.roomCode}</span>
              </h1>
            </div>
          </div>

          <div className="lobby-invite-actions">
            <button type="button" className="btn-ghost-brass" onClick={handleCopyInvite}>
              {linkCopied ? 'Link Copied ✓' : 'Copy Link'}
            </button>
            <button
              type="button"
              className="btn-gold-primary"
              onClick={() => {
                soundEngine.unlock();
                setQrOpen(true);
              }}
            >
              Show QR Code
            </button>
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

        {/* Player Identity & Spectator Strip */}
        <section className="lobby-identity-bar" aria-label="Your seat identity">
          <div className="lobby-my-profile">
            <button
              type="button"
              className="avatar-trigger-btn"
              onClick={() => setAvatarEditing((prev) => !prev)}
              title="Change avatar"
              aria-expanded={avatarEditing}
            >
              <AvatarSvg avatar={myPlayer?.avatar ?? profile.avatar} size={40} />
              <span className="avatar-edit-badge">Edit</span>
            </button>

            <div className="identity-name-wrap">
              <label htmlFor="lobby-player-name" className="field-micro-label">
                Display Name
              </label>
              <input
                id="lobby-player-name"
                className="luxury-input lobby-name-input"
                type="text"
                maxLength={24}
                defaultValue={myPlayer?.name ?? profile.name}
                key={myUid}
                onBlur={(e) => {
                  const clean = e.target.value.trim() || 'Player';
                  e.target.value = clean;
                  if (clean !== (myPlayer?.name ?? profile.name)) {
                    void onUpdateMyProfile({ name: clean });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>
          </div>

          <div className="lobby-seat-mode">
            <button
              type="button"
              className={`btn-ghost-brass spectator-toggle-btn ${isSpectator ? 'is-spectating' : ''}`}
              disabled={busyAction !== null}
              onClick={() => {
                void runAction('spectator', onToggleSpectator);
              }}
            >
              {isSpectator ? 'Take a Player Seat' : 'Watch as Spectator 👀'}
            </button>
          </div>

          {avatarEditing ? (
            <div className="avatar-picker-drawer lobby-avatar-drawer">
              <div className="avatar-picker-head">
                <span className="eyebrow-tag">Update Table Avatar</span>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setAvatarEditing(false)}
                  aria-label="Close avatar picker"
                >
                  ✕
                </button>
              </div>
              <div className="avatar-grid-16">
                {AVATAR_CATALOG.map((item) => {
                  const active = (myPlayer?.avatar ?? profile.avatar) === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`avatar-tile ${active ? 'is-selected' : ''}`}
                      onClick={() => {
                        soundEngine.playCardSelect();
                        setAvatarEditing(false);
                        void onUpdateMyProfile({ avatar: item.id });
                      }}
                    >
                      <AvatarSvg avatar={item.id} size={32} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>

        {/* Host Lobby Settings */}
        <section className="lobby-controls-panel" aria-label="Match configuration">
          <div className="lobby-controls-header">
            <span className="eyebrow-tag">
              {isHost ? 'Host Table Rules' : 'Table Rules (Host Controlled)'}
            </span>
            <span className="lobby-seat-counter">
              {seatedPlayers.length} / {state.config.maxPlayers} Seats Filled ·{' '}
              {state.config.sequencesToWin} Sequence
              {state.config.sequencesToWin > 1 ? 's' : ''} to Win
            </span>
          </div>

          <div className="lobby-controls-grid">
            <div className="config-group">
              <span className="config-label">Teams</span>
              <div className="segmented-pills">
                <button
                  type="button"
                  disabled={!isHost || busyAction !== null}
                  className={`seg-pill ${state.config.teamCount === 2 ? 'is-active' : ''}`}
                  onClick={() => handleTeamCountChange(2)}
                >
                  2 Teams (Blue vs Green)
                </button>
                <button
                  type="button"
                  disabled={!isHost || busyAction !== null}
                  className={`seg-pill ${state.config.teamCount === 3 ? 'is-active' : ''}`}
                  onClick={() => handleTeamCountChange(3)}
                >
                  3 Teams (Blue · Green · Red)
                </button>
              </div>
            </div>

            <div className="config-group">
              <span className="config-label">Sequences to Win</span>
              <div className="segmented-pills">
                {([1, 2, 3] as const)
                  .filter((n) => state.config.teamCount === 3 || n >= 2)
                  .map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={!isHost || busyAction !== null}
                      className={`seg-pill ${state.config.sequencesToWin === n ? 'is-active' : ''}`}
                      onClick={() => {
                        void runAction('config', () => onUpdateConfig({ sequencesToWin: n }));
                      }}
                    >
                      {n} {n === 1 ? 'Seq' : 'Seq'}
                    </button>
                  ))}
              </div>
            </div>

            <div className="config-group">
              <span className="config-label">Max Seats</span>
              <div className="segmented-pills">
                {validPlayerCounts.map((count) => (
                  <button
                    key={count}
                    type="button"
                    disabled={!isHost || busyAction !== null}
                    className={`seg-pill ${state.config.maxPlayers === count ? 'is-active' : ''}`}
                    onClick={() => {
                      void runAction('config', () =>
                        onUpdateConfig({ maxPlayers: count as RoomConfig['maxPlayers'] }),
                      );
                    }}
                  >
                    {count}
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
                    disabled={!isHost || busyAction !== null}
                    className={`seg-pill ${state.config.turnTimerSec === opt.value ? 'is-active' : ''}`}
                    onClick={() => {
                      void runAction('config', () => onUpdateConfig({ turnTimerSec: opt.value }));
                    }}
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
                    disabled={!isHost || busyAction !== null}
                    className={`seg-pill ${state.config.seriesLength === opt.value ? 'is-active' : ''}`}
                    onClick={() => {
                      void runAction('config', () => onUpdateConfig({ seriesLength: opt.value }));
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isHost ? (
            <div className="bot-difficulty-bar">
              <span className="config-label">AI Bot Difficulty for "+ Add AI Bot":</span>
              <div className="segmented-pills">
                {BOT_DIFFICULTIES.map((lvl) => (
                  <button
                    key={lvl.value}
                    type="button"
                    className={`seg-pill ${botDifficulty === lvl.value ? 'is-active' : ''}`}
                    onClick={() => setBotDifficulty(lvl.value)}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        {/* Team Columns */}
        <section
          className={`team-columns-grid cols-${activeTeams.length}`}
          aria-label="Team seat assignments"
        >
          {activeTeams.map((teamId) => {
            const meta = TEAM_META[teamId];
            const members = seatsByTeam[teamId];
            const isMyTeam = !isSpectator && myPlayer?.team === teamId;

            return (
              <div
                key={teamId}
                className={`team-column team-col-${teamId} ${isMyTeam ? 'is-my-team' : ''}`}
              >
                <div className="team-column-header">
                  <div className="team-title-row">
                    <span
                      className="team-color-chip"
                      style={{ backgroundColor: meta.hex }}
                      aria-hidden="true"
                    />
                    <h2>{meta.label}</h2>
                    <span className="team-count-pill">{members.length}</span>
                  </div>

                  {!isSpectator && !isMyTeam ? (
                    <button
                      type="button"
                      className="btn-ghost-brass join-team-btn"
                      disabled={busyAction !== null}
                      onClick={() => {
                        void runAction(`team-${teamId}`, () => onSelectTeam(teamId));
                      }}
                    >
                      Switch Here
                    </button>
                  ) : isMyTeam ? (
                    <span className="your-team-tag">Your Team</span>
                  ) : null}
                </div>

                <ul className="seat-list">
                  {members.length === 0 ? (
                    <li className="seat-empty-placeholder">
                      No players on {meta.label} yet
                    </li>
                  ) : (
                    members.map((seat) => {
                      const seatIsHost = seat.uid === state.hostUid;
                      const seatIsMe = seat.uid === myUid;
                      return (
                        <li
                          key={seat.uid}
                          className={`seat-card ${seatIsMe ? 'is-me' : ''} ${!seat.connected ? 'is-offline' : ''}`}
                        >
                          <AvatarSvg avatar={seat.avatar} size={34} />
                          <div className="seat-card-info">
                            <div className="seat-name-line">
                              <strong>{seat.name}</strong>
                              {seatIsMe ? <span className="seat-tag">You</span> : null}
                              {seatIsHost ? <span className="seat-tag seat-tag-gold">Host</span> : null}
                              {seat.isBot ? (
                                <span className="seat-tag seat-tag-bot">
                                  AI · {seat.botDifficulty ?? 'tactical'}
                                </span>
                              ) : null}
                            </div>
                            <span className="seat-presence-line">
                              {seat.isBot
                                ? 'Automated tabletop partner'
                                : seat.connected
                                  ? 'Connected'
                                  : 'Reconnecting…'}
                            </span>
                          </div>

                          {isHost && seat.isBot ? (
                            <button
                              type="button"
                              className="bot-remove-btn"
                              aria-label={`Remove ${seat.name}`}
                              title="Remove AI Bot"
                              disabled={busyAction !== null}
                              onClick={() => {
                                void runAction(`rm-${seat.uid}`, () =>
                                  onRemoveParticipant(seat.uid),
                                );
                              }}
                            >
                              ✕
                            </button>
                          ) : null}
                        </li>
                      );
                    })
                  )}
                </ul>

                {isHost ? (
                  <button
                    type="button"
                    className="btn-ghost-brass add-bot-btn"
                    disabled={seatFull || busyAction !== null}
                    onClick={() => {
                      void runAction(`add-bot-${teamId}`, () => onAddBot(teamId, botDifficulty));
                    }}
                  >
                    + Add AI Bot ({botDifficulty})
                  </button>
                ) : null}
              </div>
            );
          })}
        </section>

        {spectators.length > 0 ? (
          <section className="spectators-strip" aria-label="Spectators">
            <span className="eyebrow-tag">Spectators ({spectators.length})</span>
            <div className="spectator-chips">
              {spectators.map((spec) => (
                <span key={spec.uid} className="spectator-pill">
                  <AvatarSvg avatar={spec.avatar} size={20} />
                  <span>{spec.name}</span>
                  {spec.uid === myUid ? <small>(You)</small> : null}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        <footer className="lobby-footer">
          {isHost ? (
            <>
              <div className="lobby-validation-note">
                {startValidation.valid ? (
                  <span className="ready-note">
                    Table balanced and ready — {seatedPlayers.length} players across{' '}
                    {state.config.teamCount} teams.
                  </span>
                ) : (
                  <span className="warn-note">{startValidation.reason}</span>
                )}
              </div>
              <button
                type="button"
                className="btn-gold-primary lobby-start-btn"
                disabled={!startValidation.valid || busyAction !== null}
                onClick={() => {
                  void runAction('start', onStartMatch);
                }}
              >
                {busyAction === 'start' ? 'Dealing Cards…' : 'Start Match'}
              </button>
            </>
          ) : (
            <div className="lobby-waiting-host">
              Waiting for host to balance teams and start the match…
            </div>
          )}
        </footer>
      </div>

      <QrCodeModal
        isOpen={qrOpen}
        roomCode={state.roomCode}
        inviteUrl={inviteUrl}
        onClose={() => setQrOpen(false)}
      />
    </main>
  );
}
