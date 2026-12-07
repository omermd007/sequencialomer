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
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [labError, setLabError] = useState<string | null>(null);

  const turnSeatUid = publicState?.seatOrder[publicState.currentSeatIndex] ?? null;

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
      Object.values(publicState.players).find((p) => p.team === 'red') ??
      (publicState.seatOrder[1] ? publicState.players[publicState.seatOrder[1]] : null) ??
      null
    );
  }, [publicState]);

  const isSeat2Bot = Boolean(seat2?.isBot);
  const teamCount: 2 | 3 = publicState?.config.teamCount ?? 2;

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

  const handleToggleSeat2Bot = (): void => {
    if (!publicState) return;
    void runLabAction(async () => {
      if (!isSeat2Bot && seat2) {
        await soloTransport.removePlayerOrBot(publicState.roomCode, seat2.uid);
        await soloTransport.addBot(publicState.roomCode, 'red', 'shark');
      } else {
        const tempCount: 2 | 3 = teamCount === 2 ? 3 : 2;
        await soloTransport.resetSoloMatch({ teamCount: tempCount });
        await soloTransport.resetSoloMatch({ teamCount });
      }
    });
  };

  const handlePreset = (preset: SoloPresetId): void => {
    void runLabAction(async () => {
      await soloTransport.loadSoloPreset(preset, teamCount);
      setAutoFollowTurn(true);
    });
  };

  const handleNewGame = (): void => {
    void runLabAction(async () => {
      await soloTransport.resetSoloMatch({ teamCount });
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

  const soloLabBar = (
    <div className="solo-lab-bar" role="toolbar" aria-label="Solo Test Lab Controls">
      <div className="solo-lab-group">
        <button
          type="button"
          className="solo-pill-btn"
          onClick={() => {
            soundEngine.unlock();
            navigateTo('#/');
          }}
        >
          ← Home
        </button>

        <label className={`solo-auto-toggle ${autoFollowTurn ? 'is-on' : ''}`}>
          <input
            type="checkbox"
            checked={autoFollowTurn}
            onChange={(e) => {
              soundEngine.unlock();
              const next = e.target.checked;
              setAutoFollowTurn(next);
              if (next && turnSeatUid) {
                setManualSeatUid(turnSeatUid);
              }
            }}
          />
          <span>Auto-Follow Turn</span>
        </label>
      </div>

      <span className="solo-lab-divider" aria-hidden="true" />

      {/* Seat Switcher Pills */}
      <div className="solo-lab-group" role="group" aria-label="Seat hands">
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
                soundEngine.unlock();
                setAutoFollowTurn(false);
                setManualSeatUid(uid);
              }}
              title={`Inspect & play ${seat.name}`}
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

      <span className="solo-lab-divider" aria-hidden="true" />

      {/* Board & Bot Controls */}
      <div className="solo-lab-group">
        <button
          type="button"
          className="solo-pill-btn"
          disabled={busyAction}
          onClick={handleToggleTeamCount}
        >
          {teamCount === 2 ? '2-Team → 3-Team' : '3-Team → 2-Team'}
        </button>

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

      <span className="solo-lab-divider" aria-hidden="true" />

      {/* 1-Tap Rule & Animation Test Presets */}
      <div className="solo-lab-group" role="group" aria-label="Test presets">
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

      {labError ? <span className="warn-note">{labError}</span> : null}
    </div>
  );

  return (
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
      topBar={soloLabBar}
      skipStatsTracking={true}
      forceHost={true}
      disableMoves={Boolean(activeSeat?.isBot)}
    />
  );
}
