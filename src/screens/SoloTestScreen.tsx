import { useEffect, useMemo, useRef, useState } from 'react';
import { TEAM_META } from '../assets';
import { soundEngine } from '../audio';
import { navigateTo } from '../hooks/useHashRoute';
import { useRoomSession } from '../hooks/useRoomSession';
import { createSoloTransport } from '../transport';
import type { SoloTransport } from '../transport/soloTransport';
import type { BanterInput, CardInstance, Coord, PlayerProfile, SoloPresetId, ThemeId } from '../types';
import { GameScreen } from './GameScreen';
import './screens.css';

export type SoloTestScreenProps = {
  profile: PlayerProfile;
  onUpdateProfile: (patch: Partial<Pick<PlayerProfile, 'theme'>>) => void;
};

const SOLO_ROOM_CODE = 'SOLO';

export function SoloTestScreen({ profile, onUpdateProfile }: SoloTestScreenProps) {
  const soloTransportRef = useRef<SoloTransport | null>(null);
  if (!soloTransportRef.current) {
    soloTransportRef.current = createSoloTransport();
  }
  const soloTransport = soloTransportRef.current;

  const { publicState, connectionStatus, error, loading } = useRoomSession(
    soloTransport,
    SOLO_ROOM_CODE,
  );

  const [autoFollowTurn, setAutoFollowTurn] = useState<boolean>(true);
  const [manualSeatUid, setManualSeatUid] = useState<string>('solo-seat-1');
  const [labOpen, setLabOpen] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [labError, setLabError] = useState<string | null>(null);

  const turnSeatUid = publicState?.seatOrder[publicState.currentSeatIndex] ?? null;

  useEffect(() => {
    if (!labOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setLabOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [labOpen]);

  useEffect(() => {
    if (!publicState) return;
    if (autoFollowTurn && turnSeatUid) {
      setManualSeatUid(turnSeatUid);
      return;
    }
    if (!publicState.players[manualSeatUid]) {
      setManualSeatUid(turnSeatUid ?? publicState.seatOrder[0] ?? 'solo-seat-1');
    }
  }, [publicState, autoFollowTurn, turnSeatUid, manualSeatUid]);

  const activeSeatUid = useMemo(() => {
    if (!publicState) return null;
    if (autoFollowTurn && turnSeatUid && publicState.players[turnSeatUid]) {
      return turnSeatUid;
    }
    if (publicState.players[manualSeatUid]) {
      return manualSeatUid;
    }
    return turnSeatUid ?? publicState.seatOrder[0] ?? null;
  }, [publicState, autoFollowTurn, turnSeatUid, manualSeatUid]);

  const allHands = soloTransport.getAllHands();
  const activeHand = activeSeatUid ? (allHands[activeSeatUid] ?? []) : [];
  const activeSeat = activeSeatUid && publicState ? publicState.players[activeSeatUid] : null;
  const seat2 = useMemo(() => {
    if (!publicState) return null;
    return (
      Object.values(publicState.players).find((p) => p.team === 'green') ??
      (publicState.seatOrder[1] ? publicState.players[publicState.seatOrder[1]] : null) ??
      null
    );
  }, [publicState]);

  const isSeat2Bot = Boolean(seat2?.isBot);
  const teamCount: 2 | 3 = publicState?.config.teamCount ?? 2;
  const sequencesToWin: 1 | 2 | 3 = publicState?.config.sequencesToWin ?? (teamCount === 3 ? 1 : 2);

  const runLabAction = async (fn: () => Promise<void>): Promise<void> => {
    soundEngine.unlock();
    setBusyAction(true);
    setLabError(null);
    try {
      await fn();
    } catch (err) {
      setLabError(err instanceof Error ? err.message : 'Solo test action failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleTeamCount = (): void => {
    const nextTeamCount: 2 | 3 = teamCount === 2 ? 3 : 2;
    void runLabAction(async () => {
      await soloTransport.resetSoloMatch({ teamCount: nextTeamCount });
    });
  };

  const handleSequencesChange = (nextSeq: 1 | 2 | 3): void => {
    void runLabAction(async () => {
      await soloTransport.resetSoloMatch({ teamCount, sequencesToWin: nextSeq });
    });
  };

  const handleToggleSeat2Bot = (): void => {
    if (!publicState) return;
    void runLabAction(async () => {
      if (!isSeat2Bot && seat2) {
        await soloTransport.removePlayerOrBot(publicState.roomCode, seat2.uid);
        await soloTransport.addBot(publicState.roomCode, 'green', 'shark');
      } else {
        const tempCount: 2 | 3 = teamCount === 2 ? 3 : 2;
        await soloTransport.resetSoloMatch({ teamCount: tempCount });
        await soloTransport.resetSoloMatch({ teamCount, sequencesToWin });
      }
    });
  };

  const handlePreset = (preset: SoloPresetId): void => {
    void runLabAction(async () => {
      await soloTransport.loadSoloPreset(preset, teamCount);
      setAutoFollowTurn(true);
      setLabOpen(false);
    });
  };

  const handleNewGame = (): void => {
    void runLabAction(async () => {
      await soloTransport.resetSoloMatch({ teamCount, sequencesToWin });
      setLabOpen(false);
    });
  };

  if (loading || !publicState) {
    return (
      <main className="room-gate-screen">
        <div className="room-gate-card">
          <span className="eyebrow-tag">Solo Test Lab</span>
          <h1>{error ? 'Unable to start Solo Lab' : 'Preparing Local Sandbox…'}</h1>
          {error ? <p className="warn-note">{error.message}</p> : null}
          <div className="room-gate-actions">
            <button type="button" className="btn-ghost-brass" onClick={() => navigateTo('#/')}>
              Back to Home
            </button>
          </div>
        </div>
      </main>
    );
  }

  const soloDockIcon = (
    <button
      type="button"
      className={`micro-icon-btn${labOpen ? ' is-open' : ''}`}
      onClick={() => {
        soundEngine.unlock();
        setLabOpen((prev) => !prev);
      }}
      aria-label="Open Solo Test Lab"
      aria-expanded={labOpen}
      title="Solo Test Lab (Seats, Presets, Sequences)"
    >
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M9 3h6M10 3v5.4L5.2 17.5A2.5 2.5 0 0 0 7.4 21h9.2a2.5 2.5 0 0 0 2.2-3.5L14 8.4V3"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M7.5 15h9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  );

  return (
    <>
      <GameScreen
        state={publicState}
        hand={activeHand}
        myUid={activeSeatUid}
        isSpectator={false}
        connectionStatus={connectionStatus}
        theme={profile.theme}
        onChangeTheme={(nextTheme: ThemeId) => onUpdateProfile({ theme: nextTheme })}
        onPlayCard={async (card: CardInstance, target: Coord) => {
          if (!activeSeatUid) return;
          await soloTransport.submitGameAction(
            publicState.roomCode,
            {
              type: 'PLAY_CARD',
              cardId: card.id,
              cardCode: card.code,
              nonce: card.nonce,
              target,
            },
            activeSeatUid,
          );
        }}
        onSwapDead={async (card: CardInstance) => {
          if (!activeSeatUid) return;
          await soloTransport.submitGameAction(
            publicState.roomCode,
            {
              type: 'SWAP_DEAD',
              cardId: card.id,
              cardCode: card.code,
              nonce: card.nonce,
            },
            activeSeatUid,
          );
        }}
        onSendBanter={async (event: BanterInput) => {
          await soloTransport.sendBanter(publicState.roomCode, {
            ...event,
            fromUid: activeSeatUid ?? undefined,
          });
        }}
        onRematch={() => soloTransport.rematch(publicState.roomCode)}
        onLeave={() => {
          navigateTo('#/');
        }}
        extraDockAction={soloDockIcon}
        skipStatsTracking={true}
        forceHost={true}
        disableMoves={Boolean(activeSeat?.isBot)}
      />

      {labOpen && (
        <>
          <div className="sheet-backdrop" onClick={() => setLabOpen(false)} aria-hidden="true" />
          <div className="bottom-sheet" role="dialog" aria-label="Solo Test Lab Controls">
            <div className="bottom-sheet__head">
              <span className="bottom-sheet__title font-display">Solo Test Lab</span>
              <button
                type="button"
                className="bottom-sheet__close"
                onClick={() => setLabOpen(false)}
                aria-label="Close Solo Test Lab"
              >
                ✕
              </button>
            </div>

            {labError ? <p className="warn-note">{labError}</p> : null}

            {/* 1-Tap Presets */}
            <div className="drawer-section">
              <div className="drawer-section__head">
                <span>1-TAP SCENARIOS</span>
              </div>
              <div className="solo-sheet-row">
                <button
                  type="button"
                  className="solo-pill-btn solo-preset-btn"
                  disabled={busyAction}
                  onClick={() => handlePreset('jacks-dead')}
                >
                  Jacks + Dead Card
                </button>
                <button
                  type="button"
                  className="solo-pill-btn solo-preset-btn"
                  disabled={busyAction}
                  onClick={() => handlePreset('near-sequence')}
                >
                  1 Move from Sequence
                </button>
                <button
                  type="button"
                  className="solo-pill-btn solo-preset-btn"
                  disabled={busyAction}
                  onClick={() => handlePreset('near-win')}
                >
                  1 Move from Victory
                </button>
              </div>
            </div>

            {/* Seat Switcher & Auto-Follow */}
            <div className="drawer-section">
              <div className="drawer-section__head">
                <span>SEAT CONTROL</span>
                <label className={`solo-auto-toggle ${autoFollowTurn ? 'is-on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={autoFollowTurn}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoFollowTurn(next);
                      if (next && turnSeatUid) setManualSeatUid(turnSeatUid);
                    }}
                  />
                  <span>Auto-Follow Turn</span>
                </label>
              </div>
              <div className="solo-sheet-row">
                {publicState.seatOrder.map((uid) => {
                  const seat = publicState.players[uid];
                  if (!seat) return null;
                  const isSelected = uid === activeSeatUid;
                  const isTurn = publicState.status === 'playing' && uid === turnSeatUid;
                  const handLen = (allHands[uid] ?? []).length;
                  return (
                    <button
                      key={uid}
                      type="button"
                      className={`solo-pill-btn ${isSelected ? 'is-active' : ''} ${isTurn ? 'is-turn' : ''}`}
                      onClick={() => {
                        setAutoFollowTurn(false);
                        setManualSeatUid(uid);
                        setLabOpen(false);
                      }}
                    >
                      <span
                        className="solo-seat-dot"
                        style={{ backgroundColor: TEAM_META[seat.team].hex }}
                        aria-hidden="true"
                      />
                      <span>{seat.name}</span>
                      <span>({handLen})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Match Rules: Teams, Sequences to Win (2-3), Bot, New Game */}
            <div className="drawer-section">
              <div className="drawer-section__head">
                <span>MATCH SETTINGS</span>
              </div>
              <div className="solo-sheet-row">
                <button
                  type="button"
                  className="solo-pill-btn"
                  disabled={busyAction}
                  onClick={handleToggleTeamCount}
                >
                  {teamCount === 2 ? '2-Team → 3-Team' : '3-Team → 2-Team'}
                </button>

                {([1, 2, 3] as const)
                  .filter((n) => teamCount === 3 || n >= 2)
                  .map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`solo-pill-btn ${sequencesToWin === n ? 'is-active' : ''}`}
                      disabled={busyAction}
                      onClick={() => handleSequencesChange(n)}
                    >
                      {n} Seq to Win
                    </button>
                  ))}

                <button
                  type="button"
                  className={`solo-pill-btn ${isSeat2Bot ? 'is-active' : ''}`}
                  disabled={busyAction}
                  onClick={handleToggleSeat2Bot}
                >
                  Seat 2: {isSeat2Bot ? 'Shark Bot' : 'Human'}
                </button>

                <button
                  type="button"
                  className="solo-pill-btn"
                  disabled={busyAction}
                  onClick={handleNewGame}
                >
                  New Game
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
