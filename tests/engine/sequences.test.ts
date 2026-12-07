import { describe, expect, it } from 'vitest';
import type { BoardChip, Coord, LockedSequence, TeamId } from '../../src/types/game';
import { coordKey } from '../../src/engine/board';
import { detectNewSequences } from '../../src/engine/sequences';

function makeChips(coords: Coord[], team: TeamId = 'blue', locked = false): Record<string, BoardChip> {
  const chips: Record<string, BoardChip> = {};
  coords.forEach((coord, idx) => {
    chips[coordKey(coord)] = {
      team,
      locked,
      placedByUid: `u-${team}`,
      turnPlaced: idx + 1,
    };
  });
  return chips;
}

describe('sequence detection & official max-1-shared-chip rules', () => {
  it('detects horizontal, vertical, and both diagonal 5-in-a-row sequences and locks chips', () => {
    const horizontal = [
      { row: 2, col: 1 },
      { row: 2, col: 2 },
      { row: 2, col: 3 },
      { row: 2, col: 4 },
      { row: 2, col: 5 },
    ];
    const resH = detectNewSequences(makeChips(horizontal, 'blue'), [], 'blue', 5, 'u1');
    expect(resH.newSequences).toHaveLength(1);
    expect(resH.newSequences[0].id).toBe('seq_blue_5_0');
    for (const c of horizontal) {
      expect(resH.nextChips[coordKey(c)].locked).toBe(true);
    }

    const vertical = [
      { row: 3, col: 7 },
      { row: 4, col: 7 },
      { row: 5, col: 7 },
      { row: 6, col: 7 },
      { row: 7, col: 7 },
    ];
    const resV = detectNewSequences(makeChips(vertical, 'red'), [], 'red', 9, 'u2');
    expect(resV.newSequences).toHaveLength(1);

    const diagDownRight = [
      { row: 1, col: 1 },
      { row: 2, col: 2 },
      { row: 3, col: 3 },
      { row: 4, col: 4 },
      { row: 5, col: 5 },
    ];
    const resD1 = detectNewSequences(makeChips(diagDownRight, 'green'), [], 'green', 10, 'u3');
    expect(resD1.newSequences).toHaveLength(1);

    const diagDownLeft = [
      { row: 1, col: 8 },
      { row: 2, col: 7 },
      { row: 3, col: 6 },
      { row: 4, col: 5 },
      { row: 5, col: 4 },
    ];
    const resD2 = detectNewSequences(makeChips(diagDownLeft, 'blue'), [], 'blue', 12, 'u1');
    expect(resD2.newSequences).toHaveLength(1);
  });

  it('uses FREE corners as wild for any team and allows both teams to share the same corner', () => {
    // Blue uses (0,0) FREE + (0,1)..(0,4)
    const chips = {
      ...makeChips(
        [
          { row: 0, col: 1 },
          { row: 0, col: 2 },
          { row: 0, col: 3 },
          { row: 0, col: 4 },
        ],
        'blue',
      ),
      // Red uses (0,0) FREE + (1,0)..(4,0)
      ...makeChips(
        [
          { row: 1, col: 0 },
          { row: 2, col: 0 },
          { row: 3, col: 0 },
          { row: 4, col: 0 },
        ],
        'red',
      ),
    };

    const blueRes = detectNewSequences(chips, [], 'blue', 7, 'u-blue');
    expect(blueRes.newSequences).toHaveLength(1);
    expect(blueRes.newSequences[0].cells[0]).toEqual({ row: 0, col: 0 });

    const redRes = detectNewSequences(
      blueRes.nextChips,
      blueRes.newSequences,
      'red',
      8,
      'u-red',
    );
    expect(redRes.newSequences).toHaveLength(1);
    expect(redRes.newSequences[0].cells[0]).toEqual({ row: 0, col: 0 });
  });

  it('allows one team to form two perpendicular lines sharing a single corner', () => {
    const existing: LockedSequence[] = [
      {
        id: 'seq_blue_5_0',
        team: 'blue',
        cells: [
          { row: 0, col: 0 },
          { row: 0, col: 1 },
          { row: 0, col: 2 },
          { row: 0, col: 3 },
          { row: 0, col: 4 },
        ],
        createdTurn: 5,
        createdByUid: 'u1',
      },
    ];
    const chips = {
      ...makeChips(
        [
          { row: 0, col: 1 },
          { row: 0, col: 2 },
          { row: 0, col: 3 },
          { row: 0, col: 4 },
        ],
        'blue',
        true,
      ),
      ...makeChips(
        [
          { row: 1, col: 0 },
          { row: 2, col: 0 },
          { row: 3, col: 0 },
          { row: 4, col: 0 },
        ],
        'blue',
      ),
    };

    const res = detectNewSequences(chips, existing, 'blue', 11, 'u1');
    expect(res.newSequences).toHaveLength(1);
    expect(res.newSequences[0].cells).toEqual([
      { row: 0, col: 0 },
      { row: 1, col: 0 },
      { row: 2, col: 0 },
      { row: 3, col: 0 },
      { row: 4, col: 0 },
    ]);
  });

  it('prevents 6, 7, or 8 in a row from scoring 2 sequences, while allowing 9 in a row to score 2', () => {
    // 6, 7, 8 in a row after first 5 already locked -> 0 new sequences
    for (const totalLen of [6, 7, 8]) {
      const coords = Array.from({ length: totalLen }, (_, i) => ({ row: 3, col: i }));
      const existing: LockedSequence[] = [
        {
          id: 'seq_blue_5_0',
          team: 'blue',
          cells: [
            { row: 3, col: 0 },
            { row: 3, col: 1 },
            { row: 3, col: 2 },
            { row: 3, col: 3 },
            { row: 3, col: 4 },
          ],
          createdTurn: 5,
          createdByUid: 'u1',
        },
      ];
      const res = detectNewSequences(makeChips(coords, 'blue'), existing, 'blue', 9, 'u1');
      expect(res.newSequences).toHaveLength(0);
    }

    // 9 in a row (bridging at col 4) yields 2 valid sequences sharing exactly 1 cell at (3,4)
    const nineCoords = Array.from({ length: 9 }, (_, i) => ({ row: 3, col: i }));
    const res9 = detectNewSequences(makeChips(nineCoords, 'blue'), [], 'blue', 15, 'u1');
    expect(res9.newSequences).toHaveLength(2);
    expect(res9.newSequences[0].cells[0]).toEqual({ row: 3, col: 0 });
    expect(res9.newSequences[0].cells[4]).toEqual({ row: 3, col: 4 });
    expect(res9.newSequences[1].cells[0]).toEqual({ row: 3, col: 4 });
    expect(res9.newSequences[1].cells[4]).toEqual({ row: 3, col: 8 });
  });

  it('allows two intersecting lines sharing 1 non-corner chip to both score simultaneously', () => {
    const crossCoords: Coord[] = [
      // Horizontal row 5 cols 2..6
      { row: 5, col: 2 },
      { row: 5, col: 3 },
      { row: 5, col: 4 },
      { row: 5, col: 5 },
      { row: 5, col: 6 },
      // Vertical col 4 rows 3..7 (shares only (5,4))
      { row: 3, col: 4 },
      { row: 4, col: 4 },
      { row: 6, col: 4 },
      { row: 7, col: 4 },
    ];
    const res = detectNewSequences(makeChips(crossCoords, 'red'), [], 'red', 14, 'u2');
    expect(res.newSequences).toHaveLength(2);
  });

  it('does not mutate input chips and never duplicates already-locked sequences', () => {
    const coords = [
      { row: 4, col: 1 },
      { row: 4, col: 2 },
      { row: 4, col: 3 },
      { row: 4, col: 4 },
      { row: 4, col: 5 },
    ];
    const inputChips = makeChips(coords, 'blue');
    const first = detectNewSequences(inputChips, [], 'blue', 5, 'u1');
    expect(inputChips['4,1'].locked).toBe(false);
    expect(first.nextChips['4,1'].locked).toBe(true);

    const second = detectNewSequences(first.nextChips, first.newSequences, 'blue', 6, 'u1');
    expect(second.newSequences).toHaveLength(0);
  });
});
