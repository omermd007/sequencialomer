import type {
  BoardCellCode,
  CardCode,
  Coord,
  JackKind,
  NonJackCardCode,
  Rank,
  Suit,
} from '../types/game';

export const BOARD_SIZE = 10;

export const OFFICIAL_BOARD_LAYOUT: readonly (readonly BoardCellCode[])[] = [
  ['FREE', '6D', '7D', '8D', '9D', '10D', 'QD', 'KD', 'AD', 'FREE'],
  ['5D', '3H', '2H', '2S', '3S', '4S', '5S', '6S', '7S', 'AC'],
  ['4D', '4H', 'KD', 'AD', 'AC', 'KC', 'QC', '10C', '8S', 'KC'],
  ['3D', '5H', 'QD', 'QH', '10H', '9H', '8H', '9C', '9S', 'QC'],
  ['2D', '6H', '10D', 'KH', '3H', '2H', '7H', '8C', '10S', '10C'],
  ['AS', '7H', '9D', 'AH', '4H', '5H', '6H', '7C', 'QS', '9C'],
  ['KS', '8H', '8D', '2C', '3C', '4C', '5C', '6C', 'KS', '8C'],
  ['QS', '9H', '7D', '6D', '5D', '4D', '3D', '2D', 'AS', '7C'],
  ['10S', '10H', 'QH', 'KH', 'AH', '2C', '3C', '4C', '5C', '6C'],
  ['FREE', '9S', '8S', '7S', '6S', '5S', '4S', '3S', '2S', 'FREE'],
] as const;

export const CORNER_COORDS: readonly Coord[] = [
  { row: 0, col: 0 },
  { row: 0, col: 9 },
  { row: 9, col: 0 },
  { row: 9, col: 9 },
] as const;

const CARD_COORDS_MAP: Map<NonJackCardCode, readonly Coord[]> = (() => {
  const map = new Map<NonJackCardCode, Coord[]>();
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const cell = OFFICIAL_BOARD_LAYOUT[row][col];
      if (cell === 'FREE') {
        continue;
      }
      const list = map.get(cell);
      const coord = { row, col };
      if (list) {
        list.push(coord);
      } else {
        map.set(cell, [coord]);
      }
    }
  }
  return map;
})();

export function isValidCoord(coord: Coord): boolean {
  return (
    Number.isInteger(coord.row) &&
    Number.isInteger(coord.col) &&
    coord.row >= 0 &&
    coord.row < BOARD_SIZE &&
    coord.col >= 0 &&
    coord.col < BOARD_SIZE
  );
}

export function isCornerCoord(coord: Coord): boolean {
  return (coord.row === 0 || coord.row === 9) && (coord.col === 0 || coord.col === 9);
}

export function coordKey(coord: Coord): string {
  return `${coord.row},${coord.col}`;
}

export function parseCoordKey(key: string): Coord {
  const parts = key.split(',');
  if (parts.length !== 2) {
    throw new Error(`Invalid coordinate key: "${key}"`);
  }
  const row = Number(parts[0]);
  const col = Number(parts[1]);
  const coord: Coord = { row, col };
  if (!isValidCoord(coord)) {
    throw new Error(`Out-of-bounds coordinate key: "${key}"`);
  }
  return coord;
}

export function getBoardCell(coord: Coord): BoardCellCode {
  if (!isValidCoord(coord)) {
    throw new Error(`Coordinate out of bounds: (${coord.row}, ${coord.col})`);
  }
  return OFFICIAL_BOARD_LAYOUT[coord.row][coord.col];
}

export function getJackKind(code: CardCode): JackKind {
  if (code === 'JD' || code === 'JC') {
    return 'two-eyed';
  }
  if (code === 'JH' || code === 'JS') {
    return 'one-eyed';
  }
  return null;
}

export function getMatchingCoords(code: CardCode): Coord[] {
  if (getJackKind(code) !== null) {
    return [];
  }
  const coords = CARD_COORDS_MAP.get(code as NonJackCardCode);
  if (!coords) {
    return [];
  }
  return coords.map((coord) => ({ row: coord.row, col: coord.col }));
}

export function parseCard(code: CardCode): {
  rank: Rank;
  suit: Suit;
  isRed: boolean;
  jackKind: JackKind;
} {
  const suit = code.slice(-1) as Suit;
  const rank = code.slice(0, -1) as Rank;
  const isRed = suit === 'H' || suit === 'D';
  const jackKind = getJackKind(code);
  return { rank, suit, isRed, jackKind };
}
