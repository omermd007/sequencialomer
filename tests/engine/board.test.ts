import { describe, expect, it } from 'vitest';
import type { CardCode, NonJackCardCode, NonJackRank, Suit } from '../../src/types/game';
import {
  BOARD_SIZE,
  CORNER_COORDS,
  OFFICIAL_BOARD_LAYOUT,
  coordKey,
  getBoardCell,
  getJackKind,
  getMatchingCoords,
  isCornerCoord,
  parseCard,
  parseCoordKey,
} from '../../src/engine/board';

const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];
const NON_JACK_RANKS: readonly NonJackRank[] = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'Q',
  'K',
  'A',
];

describe('board layout & coordinate helpers', () => {
  it('defines a 10x10 board with 4 FREE corners, 0 Jacks, and exactly 2 copies of all 48 non-Jack cards', () => {
    expect(OFFICIAL_BOARD_LAYOUT).toHaveLength(BOARD_SIZE);
    for (const row of OFFICIAL_BOARD_LAYOUT) {
      expect(row).toHaveLength(BOARD_SIZE);
    }

    const counts = new Map<string, number>();
    let freeCount = 0;

    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const cell = OFFICIAL_BOARD_LAYOUT[r][c];
        if (cell === 'FREE') {
          freeCount += 1;
          expect(isCornerCoord({ row: r, col: c })).toBe(true);
        } else {
          expect(cell.startsWith('J')).toBe(false);
          counts.set(cell, (counts.get(cell) ?? 0) + 1);
        }
      }
    }

    expect(freeCount).toBe(4);
    expect(counts.size).toBe(48);

    for (const suit of SUITS) {
      for (const rank of NON_JACK_RANKS) {
        const code: NonJackCardCode = `${rank}${suit}`;
        expect(counts.get(code)).toBe(2);
      }
    }
  });

  it('recognizes corner coordinates and formats/parses coordinate keys', () => {
    expect(CORNER_COORDS).toHaveLength(4);
    for (const corner of CORNER_COORDS) {
      expect(isCornerCoord(corner)).toBe(true);
      expect(getBoardCell(corner)).toBe('FREE');
      expect(parseCoordKey(coordKey(corner))).toEqual(corner);
    }
    expect(isCornerCoord({ row: 0, col: 1 })).toBe(false);
    expect(isCornerCoord({ row: 5, col: 5 })).toBe(false);
    expect(coordKey({ row: 3, col: 7 })).toBe('3,7');
    expect(parseCoordKey('3,7')).toEqual({ row: 3, col: 7 });
    expect(() => parseCoordKey('bad')).toThrow();
    expect(() => parseCoordKey('10,0')).toThrow();
    expect(() => parseCoordKey('-1,2')).toThrow();
  });

  it('returns matching board coordinates for non-Jacks and [] for Jacks', () => {
    for (const jack of ['JD', 'JC', 'JH', 'JS'] as const) {
      expect(getMatchingCoords(jack)).toEqual([]);
    }
    const aceSpadesCoords = getMatchingCoords('AS');
    expect(aceSpadesCoords).toEqual([
      { row: 5, col: 0 },
      { row: 7, col: 8 },
    ]);
    // Ensure fresh copies are returned
    aceSpadesCoords[0].row = 99;
    expect(getMatchingCoords('AS')[0].row).toBe(5);
  });

  it('classifies Jacks and parses card metadata accurately including 10s', () => {
    expect(getJackKind('JD')).toBe('two-eyed');
    expect(getJackKind('JC')).toBe('two-eyed');
    expect(getJackKind('JH')).toBe('one-eyed');
    expect(getJackKind('JS')).toBe('one-eyed');
    expect(getJackKind('AS')).toBeNull();
    expect(getJackKind('10H')).toBeNull();

    expect(parseCard('10D')).toEqual({
      rank: '10',
      suit: 'D',
      isRed: true,
      jackKind: null,
    });
    expect(parseCard('JS')).toEqual({
      rank: 'J',
      suit: 'S',
      isRed: false,
      jackKind: 'one-eyed',
    });
    expect(parseCard('JC' as CardCode)).toEqual({
      rank: 'J',
      suit: 'C',
      isRed: false,
      jackKind: 'two-eyed',
    });
  });
});
