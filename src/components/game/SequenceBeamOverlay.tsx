import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TEAM_META } from '../../assets';
import { soundEngine } from '../../audio';
import { coordKey, isCornerCoord } from '../../engine';
import type { Coord, LockedSequence, MoveRecord, TeamId } from '../../types';
import './table.css';

export interface SequenceBeamOverlayProps {
  sequences: LockedSequence[];
  roomCode?: string;
  turnNumber?: number;
  lastMove?: MoveRecord | null;
  replayMode?: boolean;
  replayChips?: Record<string, TeamId>;
  replayLockedCells?: Set<string>;
  replayTurn?: number;
  onNewSequenceCells?: (cellDelays: Map<string, number>) => void;
}

interface ActiveToast {
  id: string;
  team: TeamId;
  count: number;
}

interface SparkDot {
  id: string;
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  delayMs: number;
  r: number;
}

function orderSequenceCells(cells: readonly Coord[]): Coord[] {
  return [...cells].sort((a, b) => a.row - b.row || a.col - b.col);
}

function cellCenterSvg(coord: Coord): { x: number; y: number } {
  const yOffset = isCornerCoord(coord) ? 0.5 : 0.6;
  return {
    x: (coord.col + 0.5) * 10,
    y: (coord.row + yOffset) * 10,
  };
}

export function SequenceBeamOverlay({
  sequences,
  roomCode,
  turnNumber,
  lastMove,
  replayMode = false,
  replayChips,
  replayLockedCells,
  replayTurn,
  onNewSequenceCells,
}: SequenceBeamOverlayProps): React.JSX.Element {
  const initializedRef = useRef<boolean>(false);
  const lastRoomCodeRef = useRef<string | undefined>(roomCode);
  const lastTurnRef = useRef<number | undefined>(turnNumber);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);
  const onNewSequenceCellsRef = useRef(onNewSequenceCells);
  onNewSequenceCellsRef.current = onNewSequenceCells;

  const [freshSeqIds, setFreshSeqIds] = useState<Set<string>>(() => new Set());
  const [freshCells, setFreshCells] = useState<{ coord: Coord; delayMs: number; key: string; team: TeamId }[]>([]);
  const [toast, setToast] = useState<ActiveToast | null>(null);

  const visibleSequences = useMemo(() => {
    if (!replayMode) {
      return sequences;
    }
    if (!replayLockedCells || !replayChips) {
      return [];
    }
    return sequences.filter((seq) => {
      if (replayTurn !== undefined && seq.createdTurn > replayTurn) {
        return false;
      }
      return seq.cells.every((coord) => {
        if (isCornerCoord(coord)) {
          return true;
        }
        const key = coordKey(coord);
        return replayLockedCells.has(key) && replayChips[key] === seq.team;
      });
    });
  }, [replayChips, replayLockedCells, replayMode, replayTurn, sequences]);

  useEffect(() => {
    return () => {
      for (const timerId of timersRef.current) {
        window.clearTimeout(timerId);
      }
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (replayMode) {
      return;
    }

    const currentIds = new Set(sequences.map((s) => s.id));
    const roomChanged = lastRoomCodeRef.current !== roomCode;
    const turnRegressed =
      turnNumber !== undefined &&
      lastTurnRef.current !== undefined &&
      turnNumber < lastTurnRef.current;

    let oldIdMissing = false;
    for (const prevId of seenIdsRef.current) {
      if (!currentIds.has(prevId)) {
        oldIdMissing = true;
        break;
      }
    }

    lastRoomCodeRef.current = roomCode;
    lastTurnRef.current = turnNumber;

    // Reset baseline on initial mount, room swap, rematch, or preset replacement
    if (!initializedRef.current || roomChanged || turnRegressed || oldIdMissing || sequences.length === 0) {
      initializedRef.current = true;
      seenIdsRef.current = currentIds;
      if (roomChanged || turnRegressed || oldIdMissing || sequences.length === 0) {
        setFreshSeqIds(new Set());
        setFreshCells([]);
        setToast(null);
      }
      return;
    }

    const newlyForged = sequences.filter((s) => !seenIdsRef.current.has(s.id));
    if (newlyForged.length === 0) {
      return;
    }

    // If a mid-game load or solo preset added pre-existing sequences without a matching move, seed quietly
    const isPresetOrSnapshotSeed =
      (lastMove &&
        lastMove.formedSequenceIds.length === 0 &&
        newlyForged.every((s) => s.createdTurn !== turnNumber)) ||
      (lastMove === null &&
        turnNumber !== undefined &&
        newlyForged.every((s) => s.createdTurn !== turnNumber));

    if (isPresetOrSnapshotSeed) {
      for (const s of newlyForged) {
        seenIdsRef.current.add(s.id);
      }
      return;
    }

    for (const s of newlyForged) {
      seenIdsRef.current.add(s.id);
    }

    // Clear previous celebration timers cleanly
    for (const timerId of timersRef.current) {
      window.clearTimeout(timerId);
    }
    timersRef.current = [];

    const cellDelays = new Map<string, number>();
    const waveCells: { coord: Coord; delayMs: number; key: string; team: TeamId }[] = [];
    const newIdSet = new Set<string>();

    newlyForged.forEach((seq, seqIdx) => {
      newIdSet.add(seq.id);
      const ordered = orderSequenceCells(seq.cells);
      ordered.forEach((coord, idx) => {
        const delayMs = idx * 70 + seqIdx * 120;
        const key = coordKey(coord);
        if (!cellDelays.has(key)) {
          cellDelays.set(key, delayMs);
        }
        waveCells.push({
          coord,
          delayMs,
          key: `${seq.id}_${key}`,
          team: seq.team,
        });
      });
    });

    setFreshSeqIds(newIdSet);
    setFreshCells(waveCells);
    onNewSequenceCellsRef.current?.(cellDelays);

    // 5-note ascending sequence sound wave + flourish
    for (let idx = 0; idx < 5; idx += 1) {
      const noteTimer = window.setTimeout(() => {
        soundEngine.playSequenceNote(idx);
      }, idx * 70);
      timersRef.current.push(noteTimer);
    }
    const flourishTimer = window.setTimeout(() => {
      soundEngine.playSequenceComplete();
    }, 390);
    timersRef.current.push(flourishTimer);

    const primarySeq = newlyForged[0];
    setToast({
      id: `${primarySeq.id}_${Date.now()}`,
      team: primarySeq.team,
      count: newlyForged.length,
    });

    const clearWaveTimer = window.setTimeout(() => {
      setFreshSeqIds(new Set());
      setFreshCells([]);
      onNewSequenceCellsRef.current?.(new Map());
    }, 1450);
    timersRef.current.push(clearWaveTimer);

    const clearToastTimer = window.setTimeout(() => {
      setToast(null);
    }, 2600);
    timersRef.current.push(clearToastTimer);
  }, [lastMove, replayMode, roomCode, sequences, turnNumber]);

  const sparks = useMemo<SparkDot[]>(() => {
    const dots: SparkDot[] = [];
    for (const seq of visibleSequences) {
      if (!freshSeqIds.has(seq.id)) {
        continue;
      }
      const ordered = orderSequenceCells(seq.cells);
      ordered.forEach((coord, idx) => {
        const center = cellCenterSvg(coord);
        dots.push(
          {
            id: `${seq.id}_sp1_${idx}`,
            cx: center.x,
            cy: center.y,
            dx: (idx % 2 === 0 ? -1 : 1) * 3.4,
            dy: -4.2,
            delayMs: idx * 70 + 110,
            r: 0.72,
          },
          {
            id: `${seq.id}_sp2_${idx}`,
            cx: center.x,
            cy: center.y,
            dx: (idx % 2 === 0 ? 1 : -1) * 2.8,
            dy: 3.6,
            delayMs: idx * 70 + 170,
            r: 0.56,
          },
        );
      });
    }
    return dots;
  }, [freshSeqIds, visibleSequences]);

  return (
    <div className="sequence-beam-overlay" aria-hidden="true">
      <svg
        className="sequence-beam-svg"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="seq-gold-beam-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fff3c4" />
            <stop offset="48%" stopColor="#e8c366" />
            <stop offset="100%" stopColor="#f8e5a0" />
          </linearGradient>
        </defs>

        {visibleSequences.map((seq) => {
          const ordered = orderSequenceCells(seq.cells);
          const start = cellCenterSvg(ordered[0]);
          const end = cellCenterSvg(ordered[ordered.length - 1]);
          const isNew = !replayMode && freshSeqIds.has(seq.id);
          const teamMeta = TEAM_META[seq.team];

          return (
            <g
              key={seq.id}
              className={isNew ? 'seq-beam-group seq-beam-group--animate' : 'seq-beam-group'}
            >
              {/* Crisp outer gold halo rail (no blur filter so parallel beams stay sharp) */}
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                pathLength={100}
                stroke="#f5d982"
                strokeOpacity={isNew ? 0.56 : 0.34}
                strokeWidth={2.7}
                strokeLinecap="round"
                className="seq-beam-line seq-beam-line--aura"
              />
              {/* Main metallic gold connector beam */}
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                pathLength={100}
                stroke="url(#seq-gold-beam-grad)"
                strokeOpacity={0.95}
                strokeWidth={1.38}
                strokeLinecap="round"
                className="seq-beam-line seq-beam-line--gold"
              />
              {/* Inner shimmering team-colored core */}
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                pathLength={100}
                stroke={teamMeta.lightHex}
                strokeOpacity={0.95}
                strokeWidth={0.62}
                strokeLinecap="round"
                className="seq-beam-line seq-beam-line--core"
              />
              {/* Precision node anchors at all 5 coin centers (aspect-compensated for tall cards) */}
              {ordered.map((coord, idx) => {
                const pt = cellCenterSvg(coord);
                return (
                  <ellipse
                    key={`${seq.id}_node_${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    rx={1.08}
                    ry={0.76}
                    fill="#fff7d6"
                    stroke={teamMeta.hex}
                    strokeWidth={0.32}
                    opacity={0.92}
                  />
                );
              })}
            </g>
          );
        })}

        {/* Drifting gold spark particles on newly forged beams */}
        {sparks.map((spark) => (
          <circle
            key={spark.id}
            cx={spark.cx}
            cy={spark.cy}
            r={spark.r}
            fill="#fff1b8"
            className="seq-spark-dot"
            style={
              {
                animationDelay: `${spark.delayMs}ms`,
                '--spark-dx': `${spark.dx}px`,
                '--spark-dy': `${spark.dy}px`,
              } as React.CSSProperties
            }
          />
        ))}
      </svg>

      {/* Domino golden shockwave rings over the 5 cells */}
      {!replayMode &&
        freshCells.map((cell) => {
          const leftPct = (cell.coord.col + 0.5) * 10;
          const topPct = (cell.coord.row + (isCornerCoord(cell.coord) ? 0.5 : 0.6)) * 10;
          return (
            <span
              key={cell.key}
              className="seq-shockwave-ring"
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                animationDelay: `${cell.delayMs}ms`,
                borderColor: TEAM_META[cell.team].lightHex,
              }}
            />
          );
        })}

      {/* Floating non-blocking royal crest toast */}
      {toast && !replayMode && (
        <div
          key={toast.id}
          className="seq-forged-toast"
          role="status"
          aria-live="polite"
          style={
            {
              '--toast-team-color': TEAM_META[toast.team].hex,
              '--toast-team-light': TEAM_META[toast.team].lightHex,
            } as React.CSSProperties
          }
        >
          <span className="seq-forged-toast__crest" aria-hidden="true">
            ♛
          </span>
          <div className="seq-forged-toast__text">
            <span className="seq-forged-toast__title font-display">SEQUENCE FORGED!</span>
            <span className="seq-forged-toast__sub">
              {TEAM_META[toast.team].label}
              {toast.count > 1 ? ` · ×${toast.count} Combo` : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
