import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AvatarSvg,
  BANTER_EMOJIS,
  BANTER_PHRASES,
  PlayingCardSvg,
  TEAM_META,
  THEMES,
} from '../../assets';
import { soundEngine } from '../../audio';
import type {
  BanterEvent,
  BanterInput,
  ConnectionStatus,
  MoveRecord,
  PublicGameState,
  TeamId,
  ThemeId,
} from '../../types';
import './table.css';

export interface TableHudProps {
  state: PublicGameState;
  myUid: string | null;
  isSpectator: boolean;
  connectionStatus?: ConnectionStatus;
  theme: ThemeId;
  xrayPeek: boolean;
  onToggleXray: (peek: boolean) => void;
  onChangeTheme: (theme: ThemeId) => void;
  onSendBanter: (event: BanterInput) => void;
  onLeave: () => void;
}

type OpenPopover = 'banter' | 'history' | 'theme' | null;

const RING_RADIUS = 19;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const REACTION_TTL_MS = 4000;
const NUDGE_COOLDOWN_MS = 10000;

function formatMoveSummary(move: MoveRecord): string {
  const pos = move.target ? `R${move.target.row + 1}·C${move.target.col + 1}` : '';
  switch (move.type) {
    case 'place':
      return `Played ${move.card} at ${pos}`;
    case 'jack-wild':
      return `Wild ${move.card} at ${pos}`;
    case 'jack-remove':
      return `Removed ${move.removedTeam ? TEAM_META[move.removedTeam].label : 'chip'} at ${pos}`;
    case 'dead-swap':
      return `Swapped dead ${move.card}`;
  }
}

function connectionMeta(status: ConnectionStatus | undefined): {
  label: string;
  tone: 'ok' | 'warn' | 'danger';
} {
  switch (status) {
    case 'connecting':
      return { label: 'Connecting', tone: 'warn' };
    case 'reconnecting':
      return { label: 'Reconnecting', tone: 'warn' };
    case 'offline':
      return { label: 'Offline', tone: 'danger' };
    case 'connected':
    default:
      return { label: 'Live', tone: 'ok' };
  }
}

function seriesFormatLabel(format: 0 | 1 | 3 | 5): string {
  if (format === 3) return 'Best of 3';
  if (format === 5) return 'Best of 5';
  if (format === 0) return 'Endless';
  return 'Single';
}

export function TableHud({
  state,
  myUid,
  isSpectator,
  connectionStatus = 'connected',
  theme,
  xrayPeek,
  onToggleXray,
  onChangeTheme,
  onSendBanter,
  onLeave,
}: TableHudProps): React.JSX.Element {
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [haptics, setHaptics] = useState<boolean>(() => soundEngine.isHapticsEnabled());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [nudgeCooldownUntil, setNudgeCooldownUntil] = useState<number>(0);

  const hudRootRef = useRef<HTMLDivElement | null>(null);
  const seatsListRef = useRef<HTMLDivElement | null>(null);
  const seatElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const lastTickSecRef = useRef<number | null>(null);
  const lastTurnKeyRef = useRef<string>('');

  // Track local arrival timestamp per reaction ID so clock differences never clip popups early
  const reactionArrivalRef = useRef<Map<string, number>>(new Map());
  const [activeReactions, setActiveReactions] = useState<BanterEvent[]>([]);

  // X-ray press-and-hold vs quick-click state machine
  const holdTimerRef = useRef<number | null>(null);
  const didHoldRef = useRef<boolean>(false);

  const activeUid = state.seatOrder[state.currentSeatIndex] ?? null;
  const activeTeams: TeamId[] = useMemo(
    () => (state.config.teamCount === 3 ? ['blue', 'red', 'green'] : ['blue', 'red']),
    [state.config.teamCount],
  );

  // Smooth shot-clock rAF loop while game is playing
  useEffect(() => {
    const turnKey = `${state.roomCode}:${state.turnNumber}:${state.currentSeatIndex}:${state.turnDeadlineAt ?? 'none'}`;
    if (lastTurnKeyRef.current !== turnKey) {
      lastTurnKeyRef.current = turnKey;
      lastTickSecRef.current = null;
    }

    if (state.status !== 'playing') {
      return;
    }

    let rafId = 0;
    const tick = (): void => {
      const current = Date.now();
      setNowMs(current);

      if (state.turnDeadlineAt !== null) {
        const remainingMs = Math.max(0, state.turnDeadlineAt - current);
        const remainingSec = Math.ceil(remainingMs / 1000);
        if (remainingSec > 0 && remainingSec < 5 && lastTickSecRef.current !== remainingSec) {
          lastTickSecRef.current = remainingSec;
          soundEngine.playTickWarning();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [state.currentSeatIndex, state.roomCode, state.status, state.turnDeadlineAt, state.turnNumber]);

  // Track recent reactions (< 4s old) with auto-expiry cleanup
  useEffect(() => {
    const now = Date.now();
    const allReactions = Object.values(state.reactions ?? {});
    const currentIds = new Set(allReactions.map((r) => r.id));

    for (const seenId of reactionArrivalRef.current.keys()) {
      if (!currentIds.has(seenId)) {
        reactionArrivalRef.current.delete(seenId);
      }
    }

    let earliestExpiry = Number.POSITIVE_INFINITY;
    const fresh: BanterEvent[] = [];

    for (const r of allReactions) {
      let seenAt = reactionArrivalRef.current.get(r.id);
      if (seenAt === undefined) {
        // Only treat truly recent reactions as new arrivals on mount or update
        const ageBySender = Math.abs(now - r.timestamp);
        seenAt = ageBySender < REACTION_TTL_MS ? Math.min(now, Math.max(r.timestamp, now - 3500)) : r.timestamp;
        reactionArrivalRef.current.set(r.id, seenAt);
      }
      const age = now - seenAt;
      if (age < REACTION_TTL_MS && age >= -5000) {
        fresh.push(r);
        const remaining = Math.max(80, REACTION_TTL_MS - age);
        if (remaining < earliestExpiry) {
          earliestExpiry = remaining;
        }
      }
    }

    fresh.sort((a, b) => a.timestamp - b.timestamp);
    setActiveReactions(fresh);

    if (earliestExpiry < Number.POSITIVE_INFINITY) {
      const timerId = window.setTimeout(() => {
        const checkNow = Date.now();
        setActiveReactions((prev) =>
          prev.filter((item) => {
            const seenAt = reactionArrivalRef.current.get(item.id) ?? item.timestamp;
            return checkNow - seenAt < REACTION_TTL_MS;
          }),
        );
      }, earliestExpiry + 40);
      return () => {
        window.clearTimeout(timerId);
      };
    }
    return undefined;
  }, [state.reactions]);

  // Close popovers on Escape or outside click
  useEffect(() => {
    if (!openPopover) {
      return;
    }

    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpenPopover(null);
      }
    };
    const handlePointerDown = (e: PointerEvent): void => {
      if (hudRootRef.current && !hudRootRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };

    window.addEventListener('keydown', handleKey);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [openPopover]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const handleToggleSound = useCallback(() => {
    soundEngine.unlock();
    const nextMuted = !muted;
    soundEngine.setMuted(nextMuted);
    setMuted(soundEngine.isMuted());
  }, [muted]);

  const handleToggleHaptics = useCallback(() => {
    soundEngine.unlock();
    const nextHaptics = !haptics;
    soundEngine.setHapticsEnabled(nextHaptics);
    setHaptics(soundEngine.isHapticsEnabled());
  }, [haptics]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const handleXrayPointerDown = useCallback(() => {
    soundEngine.unlock();
    clearHoldTimer();
    didHoldRef.current = false;
    if (!xrayPeek) {
      holdTimerRef.current = window.setTimeout(() => {
        didHoldRef.current = true;
        onToggleXray(true);
      }, 180);
    }
  }, [clearHoldTimer, onToggleXray, xrayPeek]);

  const handleXrayPointerEnd = useCallback(() => {
    clearHoldTimer();
    if (didHoldRef.current) {
      onToggleXray(false);
    }
  }, [clearHoldTimer, onToggleXray]);

  const handleXrayClick = useCallback(() => {
    soundEngine.unlock();
    if (didHoldRef.current) {
      didHoldRef.current = false;
      return;
    }
    onToggleXray(!xrayPeek);
  }, [onToggleXray, xrayPeek]);

  const handleNudge = useCallback(
    (targetUid: string) => {
      soundEngine.unlock();
      setNudgeCooldownUntil(Date.now() + NUDGE_COOLDOWN_MS);
      onSendBanter({
        kind: 'nudge',
        content: 'Your turn! 👋',
        targetUid,
      });
    },
    [onSendBanter],
  );

  const handleSendEmojiOrPhrase = useCallback(
    (kind: 'emoji' | 'phrase', content: string) => {
      soundEngine.unlock();
      onSendBanter({ kind, content });
      setOpenPopover(null);
    },
    [onSendBanter],
  );

  const conn = connectionMeta(connectionStatus);
  const seriesPipsNeeded =
    state.series.format === 3 ? 2 : state.series.format === 5 ? 3 : 0;

  const shotClockInfo = useMemo(() => {
    if (state.status !== 'playing' || state.turnDeadlineAt === null) {
      return null;
    }
    const configuredTotal =
      state.config.turnTimerSec > 0
        ? state.config.turnTimerSec * 1000
        : Math.max(1000, state.turnDeadlineAt - state.turnStartedAt);
    const remainingMs = Math.max(0, state.turnDeadlineAt - nowMs);
    const remainingSec = Math.ceil(remainingMs / 1000);
    const progress = Math.max(0, Math.min(1, remainingMs / configuredTotal));
    const zone: 'normal' | 'amber' | 'red' =
      remainingSec <= 5 ? 'red' : remainingSec <= 10 ? 'amber' : 'normal';
    return { remainingSec, progress, zone };
  }, [
    nowMs,
    state.config.turnTimerSec,
    state.status,
    state.turnDeadlineAt,
    state.turnStartedAt,
  ]);

  const turnElapsedMs = Math.max(0, nowMs - state.turnStartedAt);
  const nudgeWaitThresholdMs =
    state.config.turnTimerSec > 0
      ? Math.min(10000, state.config.turnTimerSec * 350)
      : 10000;

  const reversedHistory = useMemo(
    () => [...state.moveHistory].reverse(),
    [state.moveHistory],
  );

  return (
    <div ref={hudRootRef} className="table-hud" aria-label="Table HUD">
      {/* LEFT PANEL: Team Scorecards, Series Pips, Seats & Shot-Clock */}
      <aside className="table-hud__left" aria-label="Scores and players">
        <div className="hud-card hud-scorecard">
          <div className="hud-card__header">
            <span className="hud-card__eyebrow font-display">ROOM {state.roomCode}</span>
            <span className="hud-series-badge">
              {seriesFormatLabel(state.series.format)}
            </span>
          </div>

          <div className="hud-teams-list">
            {activeTeams.map((team) => {
              const meta = TEAM_META[team];
              const score = state.scores[team] ?? 0;
              const target = state.config.sequencesToWin;
              const seriesWins = state.series.wins[team] ?? 0;
              const activePlayer = activeUid ? state.players[activeUid] : null;
              const isActiveTeam =
                state.status === 'playing' && activePlayer?.team === team;

              return (
                <div
                  key={team}
                  className={`hud-team-row${isActiveTeam ? ' hud-team-row--active' : ''}`}
                  style={{ '--hud-team-color': meta.hex, '--hud-team-light': meta.lightHex } as React.CSSProperties}
                >
                  <div className="hud-team-row__main">
                    <span className="hud-team-swatch" aria-hidden="true" />
                    <span className="hud-team-name">{meta.label}</span>
                    <span className="hud-team-score">
                      Sequences: <strong>{score}</strong> / {target}
                    </span>
                  </div>

                  {state.series.format !== 1 && (
                    <div className="hud-team-series">
                      {seriesPipsNeeded > 0 ? (
                        <div className="hud-series-pips" aria-label={`${meta.label} series wins: ${seriesWins} of ${seriesPipsNeeded}`}>
                          {Array.from({ length: seriesPipsNeeded }, (_, idx) => (
                            <span
                              key={idx}
                              className={`hud-series-pip${idx < seriesWins ? ' hud-series-pip--won' : ''}`}
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="hud-series-endless">
                          Series: {seriesWins}W
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Player Seats + Circular Shot-Clock + Nudge + Floating Banter */}
        <div className="hud-card hud-seats-card">
          <div ref={seatsListRef} className="hud-seats-list">
            {state.seatOrder.map((uid) => {
              const player = state.players[uid];
              if (!player) {
                return null;
              }
              const meta = TEAM_META[player.team];
              const isActive = state.status === 'playing' && uid === activeUid;
              const isMe = uid === myUid;
              const canNudge =
                isActive &&
                !isMe &&
                !player.isBot &&
                !isSpectator &&
                turnElapsedMs >= nudgeWaitThresholdMs &&
                nowMs >= nudgeCooldownUntil;

              const nudgedAtMe = activeReactions.some(
                (r) => r.kind === 'nudge' && r.targetUid === uid,
              );

              const dashOffset = shotClockInfo
                ? RING_CIRCUMFERENCE * (1 - shotClockInfo.progress)
                : 0;

              return (
                <div
                  key={uid}
                  ref={(el) => {
                    if (el) {
                      seatElsRef.current.set(uid, el);
                    } else {
                      seatElsRef.current.delete(uid);
                    }
                  }}
                  className={[
                    'hud-seat',
                    isActive ? 'hud-seat--active' : '',
                    isMe ? 'hud-seat--me' : '',
                    nudgedAtMe ? 'hud-seat--nudged' : '',
                    !player.connected && !player.isBot ? 'hud-seat--offline' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ '--seat-team-color': meta.hex, '--seat-team-light': meta.lightHex } as React.CSSProperties}
                >
                  <div className="hud-seat__avatar-ring">
                    {isActive && (
                      <svg
                        className={`hud-shot-clock-svg${
                          shotClockInfo ? ` hud-shot-clock-svg--${shotClockInfo.zone}` : ' hud-shot-clock-svg--steady'
                        }`}
                        viewBox="0 0 44 44"
                        aria-hidden="true"
                      >
                        <circle
                          cx="22"
                          cy="22"
                          r={RING_RADIUS}
                          className="hud-shot-clock-track"
                        />
                        <circle
                          cx="22"
                          cy="22"
                          r={RING_RADIUS}
                          className="hud-shot-clock-arc"
                          strokeDasharray={RING_CIRCUMFERENCE}
                          strokeDashoffset={shotClockInfo ? dashOffset : 0}
                        />
                      </svg>
                    )}

                    <div className="hud-seat__avatar-wrap">
                      <AvatarSvg avatar={player.avatar} size={30} className="hud-seat__avatar-svg" />
                    </div>

                    {isActive && shotClockInfo && (
                      <span
                        className={`hud-shot-clock-sec hud-shot-clock-sec--${shotClockInfo.zone}`}
                        aria-label={`${shotClockInfo.remainingSec} seconds remaining`}
                      >
                        {shotClockInfo.remainingSec}s
                      </span>
                    )}
                  </div>

                  <div className="hud-seat__meta">
                    <div className="hud-seat__name-line">
                      <span className="hud-seat__name" title={player.name}>
                        {player.name}
                      </span>
                      {isMe && <span className="hud-seat__tag">YOU</span>}
                      {player.isBot && (
                        <span className="hud-seat__tag hud-seat__tag--bot">BOT</span>
                      )}
                    </div>
                    <div className="hud-seat__subline">
                      <span className="hud-seat__team-dot" aria-hidden="true" />
                      <span>{player.handCount} cards</span>
                      {!player.connected && !player.isBot && (
                        <span className="hud-seat__offline-tag">Reconnecting</span>
                      )}
                    </div>
                  </div>

                  {canNudge && (
                    <button
                      type="button"
                      className="hud-nudge-btn"
                      onClick={() => handleNudge(uid)}
                      title={`Politely nudge ${player.name}`}
                    >
                      Nudge 👋
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Floating animated Banter & Emoji popups outside .hud-seats-list scroll container */}
          {state.seatOrder.map((uid) => {
            const seatReactions = activeReactions.filter((r) => r.uid === uid);
            if (seatReactions.length === 0) {
              return null;
            }
            const seatEl = seatElsRef.current.get(uid);
            const listEl = seatsListRef.current;
            const rawTop =
              seatEl && listEl
                ? seatEl.offsetTop - listEl.scrollTop
                : 0;
            const maxTop =
              listEl && listEl.clientHeight > 20 ? listEl.clientHeight - 20 : Number.POSITIVE_INFINITY;
            const topPx = Math.min(maxTop, Math.max(0, rawTop));

            return (
              <div
                key={`banter-${uid}`}
                className="hud-banter-popups"
                style={{ top: `${topPx}px` }}
                aria-live="polite"
              >
                {seatReactions.slice(-2).map((r) => (
                  <span
                    key={r.id}
                    className={`hud-banter-bubble${r.kind === 'emoji' ? ' hud-banter-bubble--emoji' : ''}${
                      r.kind === 'nudge' ? ' hud-banter-bubble--nudge' : ''
                    }`}
                  >
                    {r.content}
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </aside>

      {/* RIGHT PANEL & TOP-RIGHT RAIL */}
      <aside className="table-hud__right" aria-label="Table controls and history">
        {/* Top-Right Utility Rail */}
        <div className="hud-card hud-utility-rail">
          <div className="hud-conn-pill" title={`Connection: ${conn.label}`}>
            <span className={`hud-conn-dot hud-conn-dot--${conn.tone}`} aria-hidden="true" />
            <span className="hud-conn-text">{conn.label}</span>
          </div>

          {isSpectator && (
            <span className="hud-spectator-pill" title="Spectator mode">
              👀 Spectating
            </span>
          )}

          <div className="hud-rail-buttons">
            <button
              type="button"
              className={`hud-icon-btn${muted ? ' hud-icon-btn--off' : ''}`}
              onClick={handleToggleSound}
              aria-pressed={!muted}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Sound Off' : 'Sound On'}
            >
              {muted ? '🔇' : '🔊'}
            </button>

            <button
              type="button"
              className={`hud-icon-btn${!haptics ? ' hud-icon-btn--off' : ''}`}
              onClick={handleToggleHaptics}
              aria-pressed={haptics}
              aria-label={haptics ? 'Disable haptics' : 'Enable haptics'}
              title={haptics ? 'Haptics On' : 'Haptics Off'}
            >
              📳
            </button>

            <div className="hud-popover-anchor">
              <button
                type="button"
                className={`hud-icon-btn${openPopover === 'theme' ? ' hud-icon-btn--active' : ''}`}
                onClick={() => setOpenPopover((cur) => (cur === 'theme' ? null : 'theme'))}
                aria-expanded={openPopover === 'theme'}
                aria-label="Change table theme"
                title="Table Theme"
              >
                🎨
              </button>

              {openPopover === 'theme' && (
                <div className="hud-popover hud-theme-popover" role="dialog" aria-label="Table themes">
                  <div className="hud-popover__title font-display">Table Felt Theme</div>
                  <div className="hud-theme-list">
                    {THEMES.map((t) => {
                      const active = t.id === theme;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={`hud-theme-item${active ? ' hud-theme-item--active' : ''}`}
                          onClick={() => {
                            onChangeTheme(t.id);
                            setOpenPopover(null);
                          }}
                        >
                          <span
                            className="hud-theme-swatch"
                            style={{ backgroundColor: t.swatch, borderColor: t.accent }}
                            aria-hidden="true"
                          />
                          <span className="hud-theme-info">
                            <span className="hud-theme-name">{t.name}</span>
                            <span className="hud-theme-sub">{t.subtitle}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="hud-leave-btn"
              onClick={onLeave}
              aria-label="Leave table"
            >
              Leave
            </button>
          </div>
        </div>

        {/* Tactical Controls: X-Ray Peek + Banter Drawer + Last Move & History */}
        <div className="hud-tactical-stack">
          <button
            type="button"
            className={`hud-xray-btn${xrayPeek ? ' hud-xray-btn--active' : ''}`}
            aria-pressed={xrayPeek}
            onPointerDown={handleXrayPointerDown}
            onPointerUp={handleXrayPointerEnd}
            onPointerCancel={handleXrayPointerEnd}
            onPointerLeave={handleXrayPointerEnd}
            onClick={handleXrayClick}
            title="Tap to toggle or hold to peek under placed chips"
          >
            <span aria-hidden="true">👁️</span>
            <span>{xrayPeek ? 'X-Ray Active' : 'X-Ray Peek'}</span>
          </button>

          {/* Banter & Emoji Drawer */}
          <div className="hud-popover-anchor">
            <button
              type="button"
              className={`hud-action-pill${openPopover === 'banter' ? ' hud-action-pill--active' : ''}`}
              disabled={isSpectator}
              onClick={() => setOpenPopover((cur) => (cur === 'banter' ? null : 'banter'))}
              aria-expanded={openPopover === 'banter'}
            >
              <span aria-hidden="true">💬</span>
              <span>Banter</span>
            </button>

            {openPopover === 'banter' && !isSpectator && (
              <div className="hud-popover hud-banter-popover" role="dialog" aria-label="Quick banter and emojis">
                <div className="hud-popover__title font-display">Table Banter</div>
                <div className="hud-emoji-grid">
                  {BANTER_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="hud-emoji-btn"
                      onClick={() => handleSendEmojiOrPhrase('emoji', emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <div className="hud-phrase-list">
                  {BANTER_PHRASES.map((phrase) => (
                    <button
                      key={phrase.id}
                      type="button"
                      className="hud-phrase-btn"
                      onClick={() => handleSendEmojiOrPhrase('phrase', phrase.text)}
                    >
                      {phrase.text}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Last-Played Card Mini-Preview & Move History Popover */}
          <div className="hud-card hud-last-move-card">
            <div className="hud-last-move-header">
              <span className="hud-card__eyebrow">LAST MOVE</span>
              <span className="hud-deck-counts">
                Deck {state.drawPileCount}
              </span>
            </div>

            {state.lastMove ? (
              <div className="hud-last-move-body">
                <div className="hud-last-card-thumb">
                  <PlayingCardSvg
                    code={state.lastMove.card}
                    variant="hand"
                    className="hud-last-card-svg"
                  />
                </div>
                <div className="hud-last-move-text">
                  <span
                    className="hud-last-move-player"
                    style={{ color: TEAM_META[state.lastMove.team].lightHex }}
                  >
                    {state.lastMove.playerName}
                  </span>
                  <span className="hud-last-move-desc">
                    {formatMoveSummary(state.lastMove)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="hud-last-move-empty">
                Opening play — select a card from your hand.
              </div>
            )}

            <div className="hud-popover-anchor hud-history-anchor">
              <button
                type="button"
                className={`hud-history-btn${openPopover === 'history' ? ' hud-history-btn--active' : ''}`}
                onClick={() => setOpenPopover((cur) => (cur === 'history' ? null : 'history'))}
                aria-expanded={openPopover === 'history'}
              >
                <span>Move History</span>
                <span className="hud-history-count">{state.moveHistory.length}</span>
              </button>

              {openPopover === 'history' && (
                <div className="hud-popover hud-history-popover" role="dialog" aria-label="Move history">
                  <div className="hud-popover__title font-display">
                    Move Log ({state.moveHistory.length})
                  </div>
                  {reversedHistory.length === 0 ? (
                    <div className="hud-history-empty">No moves played yet.</div>
                  ) : (
                    <ul className="hud-history-list">
                      {reversedHistory.map((move) => (
                        <li key={`${move.turn}_${move.uid}_${move.timestamp}`} className="hud-history-item">
                          <span
                            className="hud-history-dot"
                            style={{ backgroundColor: TEAM_META[move.team].hex }}
                            aria-hidden="true"
                          />
                          <div className="hud-history-info">
                            <div className="hud-history-top">
                              <strong>#{move.turn} {move.playerName}</strong>
                              <span className="hud-history-card">{move.card}</span>
                            </div>
                            <div className="hud-history-sub">
                              {formatMoveSummary(move)}
                              {move.formedSequenceIds.length > 0 ? ' · ★ Sequence!' : ''}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
