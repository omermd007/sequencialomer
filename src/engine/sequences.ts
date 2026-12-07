import type { BoardChip, Coord, LockedSequence, TeamId } from '../types/game';
import { BOARD_SIZE, coordKey, isCornerCoord } from './board';

export type SequenceLine = readonly [Coord, Coord, Coord, Coord, Coord];

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
] as const;

export const ALL_SEQUENCE_LINES: readonly SequenceLine[] = (() => {
  const lines: SequenceLine[] = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      for (const [dr, dc] of DIRECTIONS) {
        const endRow = row + 4 * dr;
        const endCol = col + 4 * dc;
        if (endRow < 0 || endRow >= BOARD_SIZE || endCol < 0 || endCol >= BOARD_SIZE) {
          continue;
        }
        const cells: [Coord, Coord, Coord, Coord, Coord] = [
          { row, col },
          { row: row + dr, col: col + dc },
          { row: row + 2 * dr, col: col + 2 * dc },
          { row: row + 3 * dr, col: col + 3 * dc },
          { row: row + 4 * dr, col: col + 4 * dc },
        ];
        lines.push(cells);
      }
    }
  }
  return lines;
})();

export const LINES_BY_CELL_KEY: ReadonlyMap<string, readonly SequenceLine[]> = (() => {
  const map = new Map<string, SequenceLine[]>();
  for (const line of ALL_SEQUENCE_LINES) {
    for (const coord of line) {
      const key = coordKey(coord);
      const list = map.get(key);
      if (list) {
        list.push(line);
      } else {
        map.set(key, [line]);
      }
    }
  }
  return map;
})();

export function countSharedCells(a: readonly Coord[], bKeys: ReadonlySet<string>): number {
  let shared = 0;
  for (const coord of a) {
    if (bKeys.has(coordKey(coord))) {
      shared += 1;
    }
  }
  return shared;
}

export function detectNewSequences(
  chips: Record<string, BoardChip>,
  existingSequences: LockedSequence[],
  team: TeamId,
  turnNumber: number,
  actorUid: string,
): { nextChips: Record<string, BoardChip>; newSequences: LockedSequence[] } {
  const nextChips: Record<string, BoardChip> = { ...chips };
  const teamSequenceKeys: Set<string>[] = existingSequences
    .filter((seq) => seq.team === team)
    .map((seq) => new Set(seq.cells.map(coordKey)));
  const existingIds = new Set(existingSequences.map((seq) => seq.id));
  const newSequences: LockedSequence[] = [];

  for (const line of ALL_SEQUENCE_LINES) {
    let matchesTeam = true;
    for (const coord of line) {
      if (isCornerCoord(coord)) {
        continue;
      }
      const chip = nextChips[coordKey(coord)];
      if (!chip || chip.team !== team) {
        matchesTeam = false;
        break;
      }
    }
    if (!matchesTeam) {
      continue;
    }

    let exceedsSharedLimit = false;
    for (const existingKeys of teamSequenceKeys) {
      if (countSharedCells(line, existingKeys) > 1) {
        exceedsSharedLimit = true;
        break;
      }
    }
    if (exceedsSharedLimit) {
      continue;
    }

    let idIdx = newSequences.length;
    let id = `seq_${team}_${turnNumber}_${idIdx}`;
    while (existingIds.has(id)) {
      idIdx += 1;
      id = `seq_${team}_${turnNumber}_${idIdx}`;
    }
    existingIds.add(id);

    const lineKeys = new Set<string>();
    for (const coord of line) {
      const key = coordKey(coord);
      lineKeys.add(key);
      if (!isCornerCoord(coord)) {
        const chip = nextChips[key];
        if (chip && !chip.locked) {
          nextChips[key] = { ...chip, locked: true };
        }
      }
    }
    teamSequenceKeys.push(lineKeys);

    newSequences.push({
      id,
      team,
      cells: [
        { row: line[0].row, col: line[0].col },
        { row: line[1].row, col: line[1].col },
        { row: line[2].row, col: line[2].col },
        { row: line[3].row, col: line[3].col },
        { row: line[4].row, col: line[4].col },
      ],
      createdTurn: turnNumber,
      createdByUid: actorUid,
    });
  }

  return { nextChips, newSequences };
}
