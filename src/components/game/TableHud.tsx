import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AvatarSvg,
  BANTER_EMOJIS,
  BANTER_PHRASES,
  BOARD_STYLES,
  CARD_STYLES,
  CHIP_STYLES,
  TEAM_META,
  THEMES,
} from '../../assets';
import { soundEngine } from '../../audio';
import { useCustomization } from '../../storage/CustomizationContext';
import { updateProfileStore } from '../../storage/profileStore';
import type {
  BanterEvent,
  BanterInput,
  CardCode,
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
  onChangeTheme: (theme: ThemeId) => void;
  onSendBanter: (event: BanterInput) => void;
  onLeave: () => void;
  /** Optional extra icon button rendered in the bottom micro-dock (e.g. Solo Test Lab toggle) */
  extraDockAction?: React.ReactNode;
}

type OpenSheet = 'banter' | 'history' | 'menu' | null;

const REACTION_TTL_MS = 4800;
const NUDGE_COOLDOWN_MS = 10000;

const SUIT_SYMBOLS: Record<string, { char: string; red: boolean }> = {
  S: { char: '♠', red: false },
  H: { char: '♥', red: true },
  D: { char: '♦', red: true },
  C: { char: '♣', red: false },
};

function formatShortCard(code: CardCode): { rank: string; symbol: string; red: boolean } {
  const suitKey = code.slice(-1);
  const rank = code.slice(0, -1);
  const suit = SUIT_SYMBOLS[suitKey] ?? { char: '', red: false };
  return { rank, symbol: suit.char, red: suit.red };
}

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
  onChangeTheme,
  onSendBanter,
  onLeave,
  extraDockAction,
}: TableHudProps): React.JSX.Element {
  const { boardStyle, cardStyle, chipStyle, boardArtOpacity } = useCustomization();
  const [openSheet, setOpenSheet] = useState<OpenSheet>(null);
  const [chatDraft, setChatDraft] = useState<string>('');
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [haptics, setHaptics] = useState<boolean>(() => soundEngine.isHapticsEnabled());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [nudgeCooldownUntil, setNudgeCooldownUntil] = useState<number>(0);

  const lastTickSecRef = useRef<number | null>(null);
  const lastTurnKeyRef = useRef<string>('');
  const reactionArrivalRef = useRef<Map<string, number>>(new Map());
  const [activeReactions, setActiveReactions] = useState<BanterEvent[]>([]);

  const activeUid = state.seatOrder[state.currentSeatIndex] ?? null;
  const activeSeat = activeUid ? state.players[activeUid] : null;
  const isMyTurn = state.status === 'playing' && !isSpectator && myUid !== null && activeUid === myUid;

  const activeTeams: TeamId[] = useMemo(
    () => (state.config.teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green']),
    [state.config.teamCount],
  );

  // Close sheet on Escape
  useEffect(() => {
    if (!openSheet) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpenSheet(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSheet]);

  // Shot-clock countdown ticker
  useEffect(() => {
    const turnKey = `${state.roomCode}:${state.turnNumber}:${state.currentSeatIndex}:${state.turnDeadlineAt ?? 'none'}`;
    if (lastTurnKeyRef.current !== turnKey) {
      lastTurnKeyRef.current = turnKey;
      lastTickSecRef.current = null;
    }

    if (state.status !== 'playing' || state.turnDeadlineAt === null) {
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
    return () => window.cancelAnimationFrame(rafId);
  }, [state.currentSeatIndex, state.roomCode, state.status, state.turnDeadlineAt, state.turnNumber]);

  // Ephemeral floating banter reactions
  useEffect(() => {
    const now = Date.now();
    const allReactions = Object.values(state.reactions ?? {});
    const currentIds = new Set(allReactions.map((r) => r.id));

    for (const seenId of reactionArrivalRef.current.keys()) {
      if (!currentIds.has(seenId)) {
        reactionArrivalRef.current.delete(seenId);
      }
    }

    const fresh: BanterEvent[] = [];
    for (const r of allReactions) {
      let arrivedAt = reactionArrivalRef.current.get(r.id);
      if (arrivedAt === undefined) {
        if (now - r.timestamp > 8000) {
          reactionArrivalRef.current.set(r.id, 0);
          continue;
        }
        arrivedAt = now;
        reactionArrivalRef.current.set(r.id, arrivedAt);
      }
      if (arrivedAt > 0 && now - arrivedAt < REACTION_TTL_MS) {
        fresh.push(r);
      }
    }

    fresh.sort((a, b) => b.timestamp - a.timestamp);
    setActiveReactions(fresh.slice(0, 3));

    if (fresh.length === 0) return;

    const timer = window.setInterval(() => {
      const t = Date.now();
      setActiveReactions((prev) =>
        prev.filter((r) => {
          const seenAt = reactionArrivalRef.current.get(r.id) ?? 0;
          return seenAt > 0 && t - seenAt < REACTION_TTL_MS;
        }),
      );
    }, 300);

    return () => window.clearInterval(timer);
  }, [state.reactions]);

  const remainingSec = useMemo(() => {
    if (state.status !== 'playing' || state.turnDeadlineAt === null) {
      return null;
    }
    return Math.max(0, Math.ceil((state.turnDeadlineAt - nowMs) / 1000));
  }, [nowMs, state.status, state.turnDeadlineAt]);

  const turnElapsedMs =
    state.status === 'playing' && state.turnStartedAt > 0 ? Math.max(0, nowMs - state.turnStartedAt) : 0;
  const canNudgeActive =
    !isSpectator &&
    state.status === 'playing' &&
    activeUid !== null &&
    activeUid !== myUid &&
    !activeSeat?.isBot &&
    turnElapsedMs >= 10000 &&
    nowMs >= nudgeCooldownUntil;

  const lastCardInfo = state.lastMove ? formatShortCard(state.lastMove.card) : null;
  const recentMoves = useMemo(
    () => [...state.moveHistory].reverse().slice(0, 20),
    [state.moveHistory],
  );

  const handleToggleMute = (): void => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  const handleToggleHaptics = (): void => {
    const next = !haptics;
    soundEngine.setHapticsEnabled(next);
    setHaptics(next);
  };

  const handleSendNudge = (targetUid: string): void => {
    soundEngine.unlock();
    soundEngine.playNudge();
    setNudgeCooldownUntil(Date.now() + NUDGE_COOLDOWN_MS);
    onSendBanter({ kind: 'nudge', content: 'Your turn! 👋', targetUid });
  };

  const recentChat = useMemo(() => {
    return Object.values(state.reactions ?? {})
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-8);
  }, [state.reactions]);

  const handlePickBanter = (kind: 'emoji' | 'phrase', content: string): void => {
    soundEngine.unlock();
    soundEngine.playBanterPop();
    onSendBanter({ kind, content });
    setOpenSheet(null);
  };

  const handleSendChat = (e: React.FormEvent): void => {
    e.preventDefault();
    const trimmed = chatDraft.trim().slice(0, 120);
    if (!trimmed) return;
    soundEngine.unlock();
    soundEngine.playBanterPop();
    onSendBanter({ kind: 'phrase', content: trimmed });
    setChatDraft('');
  };

  return (
    <>
      {/* Floating Banter Toast Stack (anchored cleanly above the bottom dock, never clips!) */}
      {activeReactions.length > 0 && (
        <div className="dock-banter-toasts" aria-live="polite">
          {activeReactions.map((r) => (
            <div
              key={r.id}
              className={`dock-banter-pill${r.kind === 'emoji' ? ' dock-banter-pill--emoji' : ''}`}
              style={{ borderColor: TEAM_META[r.team]?.hex ?? 'var(--accent-gold)' }}
            >
              <span
                className="dock-banter-dot"
                style={{ backgroundColor: TEAM_META[r.team]?.hex }}
                aria-hidden="true"
              />
              <span className="dock-banter-sender">{r.playerName}:</span>
              <span className="dock-banter-content">{r.content}</span>
            </div>
          ))}
        </div>
      )}

      {/* Ultra-compact Bottom Micro-Dock (maximizes portrait board area!) */}
      <nav className="micro-dock" aria-label="Game controls">
        {/* Compact Active Turn Pill (no bulky scorecard!) */}
        <div className={`micro-turn-pill${isMyTurn ? ' micro-turn-pill--mine' : ''}`}>
          {activeSeat ? (
            <>
              <span
                className="micro-turn-dot"
                style={{ backgroundColor: TEAM_META[activeSeat.team].hex }}
                aria-hidden="true"
              />
              <AvatarSvg avatar={activeSeat.avatar} size={22} className="micro-turn-avatar" />
              <span className="micro-turn-text">
                {isMyTurn ? 'Your Turn' : activeSeat.name}
              </span>
              {remainingSec !== null && (
                <span
                  className={`micro-clock-badge${
                    remainingSec <= 5
                      ? ' micro-clock-badge--danger'
                      : remainingSec <= 10
                        ? ' micro-clock-badge--warn'
                        : ''
                  }`}
                >
                  {remainingSec}s
                </span>
              )}
            </>
          ) : (
            <span className="micro-turn-text">
              {state.status === 'finished' ? 'Match Finished' : 'Ready'}
            </span>
          )}
        </div>

        {/* Right Icon Cluster: Small Last-Move Icon + Icon-Only Banter + Optional Solo + Hamburger */}
        <div className="micro-dock__icons">
          {/* Small Last-Move Mini-Card Icon */}
          <button
            type="button"
            className={`micro-icon-btn micro-last-card-btn${openSheet === 'history' ? ' is-open' : ''}`}
            onClick={() => setOpenSheet((prev) => (prev === 'history' ? null : 'history'))}
            aria-label={
              state.lastMove
                ? `Last move: ${state.lastMove.playerName} played ${state.lastMove.card}. Open move history`
                : 'Open move history'
            }
            aria-expanded={openSheet === 'history'}
            title={state.lastMove ? formatMoveSummary(state.lastMove) : 'Move History'}
          >
            {lastCardInfo ? (
              <span
                className={`micro-mini-card${lastCardInfo.red ? ' is-red' : ' is-black'}`}
                aria-hidden="true"
              >
                <span className="micro-mini-card__rank">{lastCardInfo.rank}</span>
                <span className="micro-mini-card__suit">{lastCardInfo.symbol}</span>
              </span>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="4" y="3" width="12" height="16" rx="2" stroke="currentColor" strokeWidth="2" />
                <path d="M16 7h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8" stroke="currentColor" strokeWidth="2" />
              </svg>
            )}
          </button>

          {/* Chat / Banter Icon-Only Button */}
          <button
            type="button"
            className={`micro-icon-btn${openSheet === 'banter' ? ' is-open' : ''}`}
            onClick={() => setOpenSheet((prev) => (prev === 'banter' ? null : 'banter'))}
            aria-label="Chat and reactions"
            aria-expanded={openSheet === 'banter'}
            title="Chat & Banter"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 6.5A3.5 3.5 0 0 1 7.5 3h9A3.5 3.5 0 0 1 20 6.5v6a3.5 3.5 0 0 1-3.5 3.5H10l-4.5 4v-4H7.5A3.5 3.5 0 0 1 4 12.5v-6Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="9" cy="9.5" r="1.2" fill="currentColor" />
              <circle cx="12" cy="9.5" r="1.2" fill="currentColor" />
              <circle cx="15" cy="9.5" r="1.2" fill="currentColor" />
            </svg>
          </button>

          {/* Optional Extra Icon Button (e.g. Solo Lab toggle) */}
          {extraDockAction}

          {/* Hamburger Menu Icon Button (Scorecards, Seats, Themes, Audio, Leave) */}
          <button
            type="button"
            className={`micro-icon-btn micro-menu-btn${openSheet === 'menu' ? ' is-open' : ''}`}
            onClick={() => setOpenSheet((prev) => (prev === 'menu' ? null : 'menu'))}
            aria-label="Open menu"
            aria-expanded={openSheet === 'menu'}
            title="Menu, Scores & Settings"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7h16M4 12h16M4 17h16"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </nav>

      {/* Sheet Backdrop */}
      {openSheet !== null && (
        <div
          className="sheet-backdrop"
          onClick={() => setOpenSheet(null)}
          aria-hidden="true"
        />
      )}

      {/* 1. Banter, Chat & Emoji Sheet */}
      {openSheet === 'banter' && (
        <div className="bottom-sheet" role="dialog" aria-label="Chat banter and emoji reactions">
          <div className="bottom-sheet__head">
            <span className="bottom-sheet__title font-display">Table Chat &amp; Banter</span>
            <button
              type="button"
              className="bottom-sheet__close"
              onClick={() => setOpenSheet(null)}
              aria-label="Close banter"
            >
              ✕
            </button>
          </div>

          {recentChat.length > 0 && (
            <div className="sheet-chat-log" aria-label="Recent table messages">
              {recentChat.map((msg) => (
                <div key={msg.id} className="sheet-chat-msg">
                  <span
                    className="sheet-chat-msg__dot"
                    style={{ backgroundColor: TEAM_META[msg.team]?.hex ?? 'var(--accent-gold)' }}
                    aria-hidden="true"
                  />
                  <span className="sheet-chat-msg__sender">{msg.playerName}:</span>
                  <span className="sheet-chat-msg__text">{msg.content}</span>
                </div>
              ))}
            </div>
          )}

          <form className="sheet-chat-form" onSubmit={handleSendChat}>
            <input
              type="text"
              className="sheet-chat-input"
              placeholder="Type a message to the table…"
              maxLength={120}
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              aria-label="Type a chat message"
            />
            <button
              type="submit"
              className="sheet-chat-send"
              disabled={chatDraft.trim().length === 0}
            >
              Send
            </button>
          </form>

          <div className="sheet-emoji-grid">
            {BANTER_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="sheet-emoji-btn"
                onClick={() => handlePickBanter('emoji', emoji)}
                aria-label={`Send ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>

          <div className="sheet-phrase-list">
            {BANTER_PHRASES.map((phrase) => (
              <button
                key={phrase.id}
                type="button"
                className="sheet-phrase-btn"
                onClick={() => handlePickBanter('phrase', phrase.text)}
              >
                {phrase.text}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2. Move History Sheet (opened from Last-Move mini-card icon) */}
      {openSheet === 'history' && (
        <div className="bottom-sheet" role="dialog" aria-label="Move history">
          <div className="bottom-sheet__head">
            <span className="bottom-sheet__title font-display">
              Move History ({state.moveHistory.length})
            </span>
            <button
              type="button"
              className="bottom-sheet__close"
              onClick={() => setOpenSheet(null)}
              aria-label="Close history"
            >
              ✕
            </button>
          </div>

          {recentMoves.length === 0 ? (
            <p className="sheet-empty-note">No moves played yet.</p>
          ) : (
            <ol className="sheet-history-list">
              {recentMoves.map((move) => (
                <li key={`${move.turn}-${move.timestamp}`} className="sheet-history-row">
                  <span
                    className="sheet-team-dot"
                    style={{ backgroundColor: TEAM_META[move.team].hex }}
                    aria-hidden="true"
                  />
                  <div className="sheet-history-copy">
                    <strong>{move.playerName}</strong>
                    <span>{formatMoveSummary(move)}</span>
                  </div>
                  <span className="sheet-history-turn">T{move.turn}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* 3. Hamburger Drawer (Scorecards, Seats & Nudge, Themes, Sound/Haptics, Leave) */}
      {openSheet === 'menu' && (
        <aside className="hamburger-drawer" role="dialog" aria-modal="true" aria-label="Game menu">
          <div className="bottom-sheet__head">
            <div>
              <span className="drawer-eyebrow">
                ROOM {state.roomCode} · {connectionStatus === 'connected' ? 'LIVE' : connectionStatus.toUpperCase()}
              </span>
              <h2 className="bottom-sheet__title font-display">Table Menu</h2>
            </div>
            <button
              type="button"
              className="bottom-sheet__close"
              onClick={() => setOpenSheet(null)}
              aria-label="Close menu"
            >
              ✕
            </button>
          </div>

          <div className="drawer-body">
            {/* Scorecards & Series */}
            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>SCORECARD</span>
                <span>
                  {state.config.sequencesToWin} Seq to Win · {seriesFormatLabel(state.series.format)}
                </span>
              </div>
              <div className="drawer-score-grid">
                {activeTeams.map((team) => {
                  const meta = TEAM_META[team];
                  const seqCount = state.scores[team] ?? 0;
                  const target = state.config.sequencesToWin;
                  const seriesWins = state.series.wins[team] ?? 0;
                  return (
                    <div
                      key={team}
                      className="drawer-score-card"
                      style={{ borderColor: meta.hex }}
                    >
                      <div className="drawer-score-top">
                        <span
                          className="sheet-team-dot"
                          style={{ backgroundColor: meta.hex }}
                          aria-hidden="true"
                        />
                        <strong>{meta.label}</strong>
                      </div>
                      <div className="drawer-score-nums">
                        <span className="drawer-seq-count">
                          {seqCount} / {target} Seq
                        </span>
                        <span className="drawer-series-wins">{seriesWins}W</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="drawer-deck-meta">
                <span>Draw Deck: {state.drawPileCount}</span>
                <span>Discard: {state.discardPileCount}</span>
              </div>
            </section>

            {/* Players Roster & Nudge */}
            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>PLAYERS ({state.seatOrder.length})</span>
                {isSpectator && <span>SPECTATING</span>}
              </div>
              <div className="drawer-seats-list">
                {state.seatOrder.map((uid) => {
                  const seat = state.players[uid];
                  if (!seat) return null;
                  const isTurn = state.status === 'playing' && uid === activeUid;
                  const isMe = uid === myUid;
                  return (
                    <div
                      key={uid}
                      className={`drawer-seat-row${isTurn ? ' is-turn' : ''}`}
                    >
                      <AvatarSvg avatar={seat.avatar} size={30} />
                      <div className="drawer-seat-meta">
                        <span className="drawer-seat-name">
                          {seat.name}
                          {isMe ? ' (You)' : ''}
                          {seat.isBot ? ' · BOT' : ''}
                        </span>
                        <span className="drawer-seat-sub">
                          <span
                            className="sheet-team-dot"
                            style={{ backgroundColor: TEAM_META[seat.team].hex }}
                            aria-hidden="true"
                          />
                          {TEAM_META[seat.team].label} · {seat.handCount} cards
                        </span>
                      </div>
                      {isTurn && canNudgeActive && (
                        <button
                          type="button"
                          className="drawer-nudge-btn"
                          onClick={() => handleSendNudge(uid)}
                        >
                          Nudge 👋
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Tabletop Customization (Room, Board, Cards, Coins) */}
            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>ROOM THEME</span>
              </div>
              <div className="drawer-theme-row">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`drawer-theme-btn${theme === t.id ? ' is-active' : ''}`}
                    onClick={() => onChangeTheme(t.id)}
                  >
                    <span
                      className="drawer-theme-swatch"
                      style={{ backgroundColor: t.swatch, borderColor: t.accent }}
                      aria-hidden="true"
                    />
                    <span>{t.name.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>BOARD FRAME</span>
              </div>
              <div className="drawer-style-pills">
                {BOARD_STYLES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`drawer-style-pill${boardStyle === b.id ? ' is-active' : ''}`}
                    onClick={() => {
                      soundEngine.playCardSelect();
                      updateProfileStore({ boardStyle: b.id });
                    }}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
            </section>

            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>PLAYING CARDS</span>
              </div>
              <div className="drawer-style-pills">
                {CARD_STYLES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`drawer-style-pill${cardStyle === c.id ? ' is-active' : ''}`}
                    onClick={() => {
                      soundEngine.playCardSnap();
                      updateProfileStore({ cardStyle: c.id });
                    }}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </section>

            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>BOARD CARD SHAPES</span>
                <span className="drawer-dimmer__pct">{boardArtOpacity}%</span>
              </div>
              <div className="drawer-dimmer">
                <span className="drawer-dimmer__edge">Dim</span>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={1}
                  value={boardArtOpacity}
                  onChange={(e) =>
                    updateProfileStore({ boardArtOpacity: Number(e.target.value) })
                  }
                  className="drawer-dimmer__range"
                  aria-label="Board card center shapes brightness"
                />
                <span className="drawer-dimmer__edge">Bold</span>
              </div>
            </section>

            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>COINS</span>
              </div>
              <div className="drawer-style-pills">
                {CHIP_STYLES.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className={`drawer-style-pill${chipStyle === ch.id ? ' is-active' : ''}`}
                    onClick={() => {
                      soundEngine.playChipClack();
                      updateProfileStore({ chipStyle: ch.id });
                    }}
                  >
                    {ch.name}
                  </button>
                ))}
              </div>
            </section>

            {/* Sound & Haptics */}
            <section className="drawer-section">
              <div className="drawer-section__head">
                <span>AUDIO & HAPTICS</span>
              </div>
              <div className="drawer-toggles-row">
                <button
                  type="button"
                  className={`drawer-toggle-btn${!muted ? ' is-on' : ''}`}
                  onClick={handleToggleMute}
                >
                  {muted ? '🔇 Sound Off' : '🔊 Sound On'}
                </button>
                <button
                  type="button"
                  className={`drawer-toggle-btn${haptics ? ' is-on' : ''}`}
                  onClick={handleToggleHaptics}
                >
                  {haptics ? '📳 Haptics On' : '📴 Haptics Off'}
                </button>
              </div>
            </section>

            {/* Leave Table */}
            <div className="drawer-footer">
              <button
                type="button"
                className="drawer-leave-btn"
                onClick={() => {
                  setOpenSheet(null);
                  onLeave();
                }}
              >
                Leave Table
              </button>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
