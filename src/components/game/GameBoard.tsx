import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CasinoChipSvg, CornerMedallionSvg, PlayingCardSvg, TEAM_META } from '../../assets';
import { OFFICIAL_BOARD_LAYOUT, coordKey, getJackKind, isCornerCoord } from '../../engine';
import type { CardCode, Coord, PublicGameState, ReplayFrame, TeamId } from '../../types';
import { SequenceBeamOverlay } from './SequenceBeamOverlay';
import './table.css';

export interface GameBoardProps {
  state: PublicGameState;
  legalTargetKeys: Set<string>;
  selectedCard: CardCode | null;
  replayFrame?: ReplayFrame | null;
  onCellClick: (coord: Coord) => void;
}

function formatCellLabel(
  row: number,
  col: number,
  cellCode: string,
  chipTeam: TeamId | null,
  locked: boolean,
  isLegal: boolean,
  isOneEyed: boolean,
): string {
  const pos = `Row ${row + 1} Col ${col + 1}`;
  if (cellCode === 'FREE') {
    return `${pos}, Free Corner Space`;
  }
  const teamPart = chipTeam
    ? `, ${TEAM_META[chipTeam].label} chip${locked ? ' (locked)' : ''}`
    : '';
  const actionPart = isLegal
    ? isOneEyed
      ? ' — Legal target: remove chip'
      : ' — Legal target: place chip'
    : '';
  return `${pos}, ${cellCode}${teamPart}${actionPart}`;
}

export function GameBoard({
  state,
  legalTargetKeys,
  selectedCard,
  replayFrame = null,
  onCellClick,
}: GameBoardProps): React.JSX.Element {
  const [dominoCellDelays, setDominoCellDelays] = useState<Map<string, number>>(() => new Map());

  const handleNewSequenceCells = useCallback((delays: Map<string, number>) => {
    setDominoCellDelays(delays);
  }, []);

  const isReplay = replayFrame !== null && replayFrame !== undefined;

  // Chips removed by a one-eyed Jack travel off the board with a fun launch animation
  const [departing, setDeparting] = useState<
    Map<string, { team: TeamId; locked: boolean; flyX: string; flyY: string; flyRot: string }>
  >(() => new Map());
  const prevChipsRef = useRef(state.chips);
  useEffect(() => {
    const prev = prevChipsRef.current;
    prevChipsRef.current = state.chips;
    const move = state.lastMove;
    if (!move || move.type !== 'jack-remove' || !move.target) {
      return;
    }
    const key = coordKey(move.target);
    const gone = prev[key];
    if (!gone || state.chips[key]) {
      return;
    }
    const goRight = move.target.col >= 5;
    const flyX = goRight ? `${(11 - move.target.col) * 115}%` : `${-(move.target.col + 2) * 115}%`;
    const flyY = `${-(move.target.row + 3.5) * 75}%`;
    const flyRot = goRight ? '540deg' : '-540deg';
    setDeparting((cur) => {
      const next = new Map(cur);
      next.set(key, { team: gone.team, locked: Boolean(gone.locked), flyX, flyY, flyRot });
      return next;
    });
    const timer = setTimeout(() => {
      setDeparting((cur) => {
        const next = new Map(cur);
        next.delete(key);
        return next;
      });
    }, 1150);
    return () => clearTimeout(timer);
  }, [state.chips, state.lastMove]);
  const jackKind = useMemo(
    () => (selectedCard ? getJackKind(selectedCard) : null),
    [selectedCard],
  );
  const isOneEyedSelected = jackKind === 'one-eyed';
  const hasSelection = !isReplay && legalTargetKeys.size > 0;

  const lastMoveKey = useMemo(() => {
    if (isReplay) {
      return replayFrame.highlightCoord ? coordKey(replayFrame.highlightCoord) : null;
    }
    return state.lastMove?.target ? coordKey(state.lastMove.target) : null;
  }, [isReplay, replayFrame, state.lastMove]);

  const lastMoveWasRemoval = !isReplay && state.lastMove?.type === 'jack-remove';

  const replayTurn = useMemo(() => {
    if (!isReplay) {
      return undefined;
    }
    return state.moveHistory[replayFrame.moveIndex]?.turn;
  }, [isReplay, replayFrame, state.moveHistory]);

  return (
    <section
      className="sq-board-stage game-surface"
      aria-label="Sequence 10 by 10 game board"
      data-replay={isReplay ? 'true' : 'false'}
      data-has-selection={hasSelection ? 'true' : 'false'}
    >
      <div className="game-board-bezel">
        <div className="game-board-felt">
          <div className="game-board-grid" role="grid" aria-label="Board spaces">
            {OFFICIAL_BOARD_LAYOUT.map((rowCells, rowIdx) =>
              rowCells.map((cellCode, colIdx) => {
                const coord: Coord = { row: rowIdx, col: colIdx };
                const key = coordKey(coord);
                const corner = isCornerCoord(coord) || cellCode === 'FREE';

                const liveChip = state.chips[key];
                const chipTeam: TeamId | null = isReplay
                  ? (replayFrame.chips[key] ?? null)
                  : (liveChip?.team ?? null);
                const chipLocked = isReplay
                  ? replayFrame.lockedCells.has(key)
                  : Boolean(liveChip?.locked);

                const isLegal = !isReplay && legalTargetKeys.has(key);
                const isLastMove = lastMoveKey === key;
                const dominoDelay = !isReplay ? dominoCellDelays.get(key) : undefined;
                const shouldAnimateDrop =
                  !isReplay &&
                  Boolean(liveChip) &&
                  (liveChip.turnPlaced === state.turnNumber ||
                    (isLastMove && state.lastMove?.type !== 'jack-remove'));

                const cellClasses = [
                  'board-cell',
                  corner ? 'board-cell--corner' : 'board-cell--card',
                  isLegal
                    ? isOneEyedSelected
                      ? 'board-cell--target-remove'
                      : 'board-cell--target-place'
                    : '',
                  isLastMove ? 'board-cell--last-move' : '',
                  isLastMove && lastMoveWasRemoval ? 'board-cell--last-removed' : '',
                  dominoDelay !== undefined ? 'board-cell--domino' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={key}
                    type="button"
                    role="gridcell"
                    className={cellClasses}
                    data-coord={key}
                    data-legal={isLegal ? 'true' : 'false'}
                    onClick={() => {
                      if (!isReplay) {
                        onCellClick(coord);
                      }
                    }}
                    aria-label={formatCellLabel(
                      rowIdx,
                      colIdx,
                      cellCode,
                      chipTeam,
                      chipLocked,
                      isLegal,
                      isOneEyedSelected,
                    )}
                    tabIndex={isLegal ? 0 : -1}
                  >
                    {corner ? (
                      <CornerMedallionSvg className="board-cell__svg" />
                    ) : (
                      <PlayingCardSvg
                        code={cellCode}
                        variant="board"
                        isHighlighted={isLegal && !isOneEyedSelected}
                        hasChip={Boolean(chipTeam)}
                        className="board-cell__svg"
                      />
                    )}

                    {/* High-visibility Legal Target Overlays */}
                    {isLegal && !isOneEyedSelected && (
                      <span className="board-cell__place-beacon" aria-hidden="true" />
                    )}

                    {isLegal && isOneEyedSelected && (
                      <span className="board-cell__crosshair" aria-hidden="true">
                        <span className="board-cell__crosshair-corner board-cell__crosshair-corner--tl" />
                        <span className="board-cell__crosshair-corner board-cell__crosshair-corner--tr" />
                        <span className="board-cell__crosshair-corner board-cell__crosshair-corner--bl" />
                        <span className="board-cell__crosshair-corner board-cell__crosshair-corner--br" />
                      </span>
                    )}

                    {/* Last-move Spotlight Halo */}
                    {isLastMove && (
                      <span
                        className={`board-cell__last-halo${
                          lastMoveWasRemoval ? ' board-cell__last-halo--remove' : ''
                        }`}
                        aria-hidden="true"
                      />
                    )}

                    {/* Vanishing chip after a Jack removal */}
                    {!chipTeam && !corner && !isReplay && departing.has(key) && (() => {
                      const dep = departing.get(key)!;
                      return (
                        <span
                          className="board-chip-wrap board-chip-wrap--vanish"
                          style={
                            {
                              '--fly-x': dep.flyX,
                              '--fly-y': dep.flyY,
                              '--fly-rot': dep.flyRot,
                            } as React.CSSProperties
                          }
                          aria-hidden="true"
                        >
                          <span className="board-chip-poof" />
                          <CasinoChipSvg
                            team={dep.team}
                            locked={false}
                            className="board-chip-svg"
                          />
                        </span>
                      );
                    })()}

                    {/* Placed Casino Chip (lower-centered so big top rank & suit remain legible!) */}
                    {chipTeam && !corner && (
                      <span
                        className={`board-chip-wrap${
                          dominoDelay !== undefined ? ' board-chip-wrap--domino' : ''
                        }`}
                        style={
                          dominoDelay !== undefined
                            ? { animationDelay: `${dominoDelay}ms` }
                            : undefined
                        }
                      >
                        <CasinoChipSvg
                          team={chipTeam}
                          locked={chipLocked}
                          animateDrop={shouldAnimateDrop && dominoDelay === undefined}
                          className="board-chip-svg"
                        />
                      </span>
                    )}
                  </button>
                );
              }),
            )}

            {/* Golden Connector Beams, Shockwaves, Spark Particles & Sequence Crest Toast */}
            <SequenceBeamOverlay
              sequences={state.lockedSequences}
              roomCode={state.roomCode}
              turnNumber={state.turnNumber}
              lastMove={state.lastMove}
              replayMode={isReplay}
              replayChips={replayFrame?.chips}
              replayLockedCells={replayFrame?.lockedCells}
              replayTurn={replayTurn}
              onNewSequenceCells={handleNewSequenceCells}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
