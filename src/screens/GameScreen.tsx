import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio';
import {
  GameBoard,
  HandTray,
  LandscapeGate,
  TableHud,
  VictoryOverlay,
} from '../components/game';
import { buildReplayFrames, coordKey, getLegalTargets } from '../engine';
import { recordMatchStats } from '../storage/profileStore';
import type {
  BanterInput,
  CardInstance,
  ConnectionStatus,
  Coord,
  PublicGameState,
  RoomStatus,
  ThemeId,
} from '../types';
import './screens.css';

export type GameScreenProps = {
  state: PublicGameState;
  hand: CardInstance[];
  myUid: string | null;
  isSpectator: boolean;
  connectionStatus?: ConnectionStatus;
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  onPlayCard: (card: CardInstance, target: Coord) => Promise<void> | void;
  onSwapDead: (card: CardInstance) => Promise<void> | void;
  onSendBanter: (event: BanterInput) => Promise<void> | void;
  onRematch: () => Promise<void> | void;
  onLeave: () => Promise<void> | void;
  extraDockAction?: React.ReactNode;
  skipStatsTracking?: boolean;
  forceHost?: boolean;
  disableMoves?: boolean;
  forceBypassLandscapeGate?: boolean;
  syncError?: string | null;
};

export function GameScreen({
  state,
  hand,
  myUid,
  isSpectator,
  connectionStatus,
  theme,
  onChangeTheme,
  onPlayCard,
  onSwapDead,
  onSendBanter,
  onRematch,
  onLeave,
  extraDockAction,
  skipStatsTracking = false,
  forceHost = false,
  disableMoves = false,
  forceBypassLandscapeGate = false,
  syncError = null,
}: GameScreenProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [activeReplayIndex, setActiveReplayIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (syncError) {
      setActionError(syncError);
    }
  }, [syncError]);
  const [showVictoryOverlay, setShowVictoryOverlay] = useState<boolean>(
    () => state.status === 'finished',
  );
  const victoryPrevStatusRef = useRef(state.status);

  useEffect(() => {
    const prevStatus = victoryPrevStatusRef.current;
    victoryPrevStatusRef.current = state.status;
    if (state.status !== 'finished') {
      setShowVictoryOverlay(false);
      return;
    }
    if (prevStatus === 'finished') {
      setShowVictoryOverlay(true);
      return;
    }
    // Let the winning chip bounce, golden sequence beam, and domino jump play out first
    setShowVictoryOverlay(false);
    const timer = window.setTimeout(() => {
      setShowVictoryOverlay(true);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [state.status]);

  const currentTurnUid = state.seatOrder[state.currentSeatIndex] ?? null;
  const isMyTurn =
    state.status === 'playing' &&
    !isSpectator &&
    !disableMoves &&
    myUid !== null &&
    currentTurnUid === myUid &&
    activeReplayIndex === null;

  // Allow selecting a card to preview legal slots while waiting for your turn.
  const canPreview =
    state.status === 'playing' && !isSpectator && myUid !== null && activeReplayIndex === null;

  const selectedCard = useMemo(
    () => hand.find((c) => c.id === selectedCardId) ?? null,
    [hand, selectedCardId],
  );

  // Clear selection if card disappeared from hand, turn changed, or replay started
  useEffect(() => {
    if (!selectedCard || !canPreview) {
      if (selectedCardId !== null) {
        setSelectedCardId(null);
      }
    }
  }, [selectedCard, selectedCardId, canPreview]);

  // Reset replay scrubber when a new game starts
  useEffect(() => {
    if (state.status !== 'finished' && activeReplayIndex !== null) {
      setActiveReplayIndex(null);
    }
  }, [state.status, activeReplayIndex]);

  const legalTargetKeys = useMemo(() => {
    if (!canPreview || !selectedCard || !myUid) {
      return new Set<string>();
    }
    const mySeat = state.players[myUid];
    if (!mySeat) {
      return new Set<string>();
    }
    const targets = getLegalTargets(selectedCard.code, mySeat.team, state.chips);
    return new Set(targets.map((c) => coordKey(c)));
  }, [canPreview, selectedCard, myUid, state.players, state.chips]);

  const replayFrames = useMemo(
    () => (state.status === 'finished' ? buildReplayFrames(state.moveHistory) : []),
    [state.status, state.moveHistory],
  );

  const activeReplayFrame =
    activeReplayIndex !== null ? (replayFrames[activeReplayIndex] ?? null) : null;

  // Sound tracking refs initialized on mount so opening an existing match stays quiet
  const initializedSoundsRef = useRef(false);
  const prevTurnNumberRef = useRef<number>(state.turnNumber);
  const prevTurnUidRef = useRef<string | null>(currentTurnUid);
  const prevHistoryLengthRef = useRef<number>(state.moveHistory.length);
  const seenReactionIdsRef = useRef<Set<string>>(new Set(Object.keys(state.reactions)));
  const prevRoomCodeRef = useRef<string>(state.roomCode);

  useEffect(() => {
    if (prevRoomCodeRef.current !== state.roomCode) {
      prevRoomCodeRef.current = state.roomCode;
      prevTurnNumberRef.current = state.turnNumber;
      prevTurnUidRef.current = currentTurnUid;
      prevHistoryLengthRef.current = state.moveHistory.length;
      seenReactionIdsRef.current = new Set(Object.keys(state.reactions));
      initializedSoundsRef.current = true;
      return;
    }

    if (!initializedSoundsRef.current) {
      initializedSoundsRef.current = true;
      prevTurnNumberRef.current = state.turnNumber;
      prevTurnUidRef.current = currentTurnUid;
      prevHistoryLengthRef.current = state.moveHistory.length;
      seenReactionIdsRef.current = new Set(Object.keys(state.reactions));
      return;
    }

    // 1. Move audio
    if (state.moveHistory.length > prevHistoryLengthRef.current && state.lastMove) {
      switch (state.lastMove.type) {
        case 'place':
        case 'jack-wild':
          soundEngine.playChipClack();
          break;
        case 'jack-remove':
          soundEngine.playJackRemove();
          break;
        case 'dead-swap':
          soundEngine.playDeadSwap();
          break;
      }
    }
    prevHistoryLengthRef.current = state.moveHistory.length;

    // 2. Turn alert audio when active seat becomes local player
    const turnChanged =
      state.turnNumber !== prevTurnNumberRef.current || currentTurnUid !== prevTurnUidRef.current;
    if (
      turnChanged &&
      state.status === 'playing' &&
      !isSpectator &&
      myUid !== null &&
      currentTurnUid === myUid
    ) {
      soundEngine.playTurnAlert();
    }
    prevTurnNumberRef.current = state.turnNumber;
    prevTurnUidRef.current = currentTurnUid;

    // 3. Banter, soundboard & nudge audio
    for (const [id, reaction] of Object.entries(state.reactions)) {
      if (!seenReactionIdsRef.current.has(id)) {
        seenReactionIdsRef.current.add(id);
        if (reaction.kind === 'nudge') {
          soundEngine.playNudge();
        } else if (reaction.kind === 'sound') {
          soundEngine.playSoundboard(reaction.content);
        } else {
          soundEngine.playBanterPop();
        }
      }
    }
  }, [
    state.roomCode,
    state.turnNumber,
    state.status,
    state.moveHistory.length,
    state.lastMove,
    state.reactions,
    currentTurnUid,
    myUid,
    isSpectator,
  ]);

  // Record lifetime match stats once upon transitioning from playing -> finished
  const prevStatusRef = useRef<RoomStatus>(state.status);
  const recordedMatchKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const prevStatus = prevStatusRef.current;
    prevStatusRef.current = state.status;

    if (
      skipStatsTracking ||
      isSpectator ||
      !myUid ||
      prevStatus !== 'playing' ||
      state.status !== 'finished'
    ) {
      return;
    }

    const mySeat = state.players[myUid];
    if (!mySeat) return;

    const matchKey = `${state.roomCode}:${state.series.gamesPlayed}:${state.turnNumber}`;
    if (recordedMatchKeyRef.current === matchKey) return;
    recordedMatchKeyRef.current = matchKey;

    let sequences = 0;
    let oneEyed = 0;
    let twoEyed = 0;

    for (const move of state.moveHistory) {
      if (move.uid !== myUid) continue;
      sequences += move.formedSequenceIds.length;
      if (move.type === 'jack-remove') oneEyed += 1;
      if (move.type === 'jack-wild') twoEyed += 1;
    }

    const won = state.winnerTeam !== null && state.winnerTeam === mySeat.team;
    recordMatchStats(won, { sequences, oneEyed, twoEyed });
  }, [
    skipStatsTracking,
    isSpectator,
    myUid,
    state.status,
    state.roomCode,
    state.series.gamesPlayed,
    state.turnNumber,
    state.players,
    state.winnerTeam,
    state.moveHistory,
  ]);

  const handleSelectCard = (card: CardInstance): void => {
    soundEngine.unlock();
    if (!canPreview || submitting) return;
    if (selectedCardId === card.id) {
      setSelectedCardId(null);
      return;
    }
    soundEngine.playCardSelect();
    setActionError(null);
    setSelectedCardId(card.id);
  };

  const handleCellClick = async (coord: Coord): Promise<void> => {
    soundEngine.unlock();
    if (!isMyTurn || !selectedCard || submitting) return;
    if (!legalTargetKeys.has(coordKey(coord))) return;

    setSubmitting(true);
    setActionError(null);
    try {
      await onPlayCard(selectedCard, coord);
      setSelectedCardId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Move rejected.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwapDead = async (card: CardInstance): Promise<void> => {
    soundEngine.unlock();
    if (!isMyTurn || state.deadSwappedThisTurn || submitting) return;

    setSubmitting(true);
    setActionError(null);
    try {
      await onSwapDead(card);
      if (selectedCardId === card.id) {
        setSelectedCardId(null);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Dead card swap failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRematch = async (): Promise<void> => {
    soundEngine.unlock();
    if (submitting) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await onRematch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start rematch.');
    } finally {
      setSubmitting(false);
    }
  };

  const isHost = forceHost || (myUid !== null && state.hostUid === myUid);

  return (
    <LandscapeGate forceBypass={forceBypassLandscapeGate}>
      <div className="game-screen-shell">
        <div className="game-screen-workspace">
          {actionError ? (
            <div className="game-inline-error" role="alert">
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss move error"
              >
                ✕
              </button>
            </div>
          ) : null}

          <div className="game-board-stage">
            <GameBoard
              state={state}
              legalTargetKeys={legalTargetKeys}
              selectedCard={selectedCard?.code ?? null}
              replayFrame={activeReplayFrame}
              onCellClick={handleCellClick}
            />
          </div>

          {!isSpectator ? (
            <div className="game-hand-stage">
              <HandTray
                hand={hand}
                chips={state.chips}
                selectedCardId={selectedCardId}
                isMyTurn={isMyTurn}
                deadSwappedThisTurn={state.deadSwappedThisTurn}
                disabled={
                  submitting ||
                  disableMoves ||
                  state.status !== 'playing' ||
                  activeReplayIndex !== null
                }
                onSelectCard={handleSelectCard}
                onSwapDead={handleSwapDead}
              />
            </div>
          ) : (
            <div className="spectator-banner">
              Spectator Mode — Watching live tabletop play
            </div>
          )}

          <TableHud
            state={state}
            myUid={myUid}
            isSpectator={isSpectator}
            connectionStatus={connectionStatus}
            theme={theme}
            onChangeTheme={onChangeTheme}
            onSendBanter={onSendBanter}
            onLeave={onLeave}
            extraDockAction={extraDockAction}
          />

          {state.status === 'finished' && showVictoryOverlay ? (
            <VictoryOverlay
              state={state}
              isHost={isHost}
              replayFrames={replayFrames}
              activeReplayIndex={activeReplayIndex}
              onSelectReplayIndex={setActiveReplayIndex}
              onRematch={handleRematch}
              onLeave={onLeave}
            />
          ) : null}
        </div>
      </div>
    </LandscapeGate>
  );
}
