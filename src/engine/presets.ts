import type {
  BoardChip,
  CardCode,
  CardInstance,
  Coord,
  LockedSequence,
  PlayerSeat,
  PublicGameState,
  RoomConfig,
  SecretDealerState,
  SoloPresetId,
  TeamId,
} from '../types/game';
import { coordKey } from './board';
import {
  createDoubleDeck,
  csprngShuffle,
  generateRoomCode,
  getHandSizeForPlayerCount,
  getSequencesToWin,
} from './deck';
import { buildCommitMap } from './rules';

function pullCardFromPool(pool: CardInstance[], code: CardCode): CardInstance {
  const idx = pool.findIndex((c) => c.code === code);
  if (idx === -1) {
    throw new Error(`Solo preset pool exhausted for card ${code}`);
  }
  const [card] = pool.splice(idx, 1);
  return card;
}

function fillHandFromPool(
  pool: CardInstance[],
  seeded: CardInstance[],
  targetSize: number,
): CardInstance[] {
  const hand = [...seeded];
  while (hand.length < targetSize && pool.length > 0) {
    const next = pool.shift();
    if (next) {
      hand.push(next);
    }
  }
  return hand;
}

function placePresetChip(
  chips: Record<string, BoardChip>,
  coord: Coord,
  team: TeamId,
  placedByUid: string,
  turnPlaced: number,
  locked = false,
): void {
  chips[coordKey(coord)] = {
    team,
    locked,
    placedByUid,
    turnPlaced,
  };
}

export async function buildSoloPreset(
  preset: SoloPresetId,
  teamCount: 2 | 3 = 2,
): Promise<{
  publicState: PublicGameState;
  secret: SecretDealerState;
  handsByUid: Record<string, CardInstance[]>;
}> {
  const now = Date.now();
  const roomCode = generateRoomCode();
  const sequencesToWin = getSequencesToWin(teamCount);
  const config: RoomConfig = {
    teamCount,
    maxPlayers: teamCount === 3 ? 3 : 2,
    turnTimerSec: 0,
    seriesLength: 0,
    sequencesToWin,
  };

  const seat1Uid = 'solo-seat-1';
  const seat2Uid = 'solo-seat-2';
  const seat3Uid = 'solo-seat-3';

  const players: Record<string, PlayerSeat> = {
    [seat1Uid]: {
      uid: seat1Uid,
      name: 'Blue Seat 1',
      avatar: 'crown',
      team: 'blue',
      seatIndex: 0,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    },
    [seat2Uid]: {
      uid: seat2Uid,
      name: 'Green Seat 2',
      avatar: 'fox',
      team: 'green',
      seatIndex: 1,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    },
  };

  const seatOrder = [seat1Uid, seat2Uid];
  if (teamCount === 3) {
    players[seat3Uid] = {
      uid: seat3Uid,
      name: 'Red Seat 3',
      avatar: 'owl',
      team: 'red',
      seatIndex: 2,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    };
    seatOrder.push(seat3Uid);
  }

  const pool = csprngShuffle(createDoubleDeck());
  const handSize = getHandSizeForPlayerCount(seatOrder.length);
  const chips: Record<string, BoardChip> = {};
  const lockedSequences: LockedSequence[] = [];
  const discardPile: CardCode[] = [];

  const seat1Seed: CardInstance[] = [];
  const seat2Seed: CardInstance[] = [];
  const seat3Seed: CardInstance[] = [];

  if (preset === 'jacks-dead') {
    // AS appears at (5,0) and (7,8) — cover both so AS in Seat 1's hand is dead!
    placePresetChip(chips, { row: 5, col: 0 }, 'green', seat2Uid, 1);
    placePresetChip(chips, { row: 7, col: 8 }, 'blue', seat1Uid, 2);
    // Green unlocked 3-in-a-row threat on Row 3 for One-Eyed Jack removal testing
    placePresetChip(chips, { row: 3, col: 4 }, 'green', seat2Uid, 3);
    placePresetChip(chips, { row: 3, col: 5 }, 'green', seat2Uid, 4);
    placePresetChip(chips, { row: 3, col: 6 }, 'green', seat2Uid, 5);
    // Blue starter near top-left FREE corner
    placePresetChip(chips, { row: 0, col: 1 }, 'blue', seat1Uid, 4);
    placePresetChip(chips, { row: 0, col: 2 }, 'blue', seat1Uid, 6);
    if (teamCount === 3) {
      placePresetChip(chips, { row: 8, col: 5 }, 'red', seat3Uid, 3);
      placePresetChip(chips, { row: 8, col: 6 }, 'red', seat3Uid, 5);
    }

    seat1Seed.push(
      pullCardFromPool(pool, 'AS'),
      pullCardFromPool(pool, 'JD'),
      pullCardFromPool(pool, 'JH'),
    );
    seat2Seed.push(pullCardFromPool(pool, '7H'), pullCardFromPool(pool, 'JS'));
    if (teamCount === 3) {
      seat3Seed.push(pullCardFromPool(pool, '4C'), pullCardFromPool(pool, 'JC'));
    }

    for (const code of ['AS', '10H', '9H', '8H', '6D', '7D'] as const) {
      discardPile.push(pullCardFromPool(pool, code).code);
    }
  } else if (preset === 'near-sequence') {
    // Blue has (0,0) FREE + (0,1), (0,2), (0,3); needs (0,4)=9D or Two-Eyed Jack
    placePresetChip(chips, { row: 0, col: 1 }, 'blue', seat1Uid, 2);
    placePresetChip(chips, { row: 0, col: 2 }, 'blue', seat1Uid, 4);
    placePresetChip(chips, { row: 0, col: 3 }, 'blue', seat1Uid, 6);
    // Green threatens 4-in-a-row on Row 1: (1,3)..(1,6), needs (1,7)=6S
    placePresetChip(chips, { row: 1, col: 3 }, 'green', seat2Uid, 1);
    placePresetChip(chips, { row: 1, col: 4 }, 'green', seat2Uid, 3);
    placePresetChip(chips, { row: 1, col: 5 }, 'green', seat2Uid, 5);
    placePresetChip(chips, { row: 1, col: 6 }, 'green', seat2Uid, 7);

    if (teamCount === 3) {
      placePresetChip(chips, { row: 9, col: 1 }, 'red', seat3Uid, 3);
      placePresetChip(chips, { row: 9, col: 2 }, 'red', seat3Uid, 5);
      placePresetChip(chips, { row: 9, col: 3 }, 'red', seat3Uid, 7);
    }

    seat1Seed.push(
      pullCardFromPool(pool, '9D'),
      pullCardFromPool(pool, 'JC'),
      pullCardFromPool(pool, 'JS'),
    );
    seat2Seed.push(pullCardFromPool(pool, '6S'), pullCardFromPool(pool, 'QH'));
    if (teamCount === 3) {
      seat3Seed.push(pullCardFromPool(pool, '6S'), pullCardFromPool(pool, 'KD'));
    }

    for (const code of ['6D', '7D', '8D', '2S', '3S', '4S', '5S'] as const) {
      discardPile.push(pullCardFromPool(pool, code).code);
    }
  } else {
    // 'near-win'
    if (teamCount === 2) {
      // Blue already has 1 locked sequence: (0,0) FREE + (0,1)..(0,4)
      const blueSeqCells: [Coord, Coord, Coord, Coord, Coord] = [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
        { row: 0, col: 2 },
        { row: 0, col: 3 },
        { row: 0, col: 4 },
      ];
      for (const coord of blueSeqCells.slice(1)) {
        placePresetChip(chips, coord, 'blue', seat1Uid, 5, true);
      }
      lockedSequences.push({
        id: 'seq_blue_5_0',
        team: 'blue',
        cells: blueSeqCells,
        createdTurn: 5,
        createdByUid: seat1Uid,
      });

      // Green already has 1 locked sequence: (2,3)..(2,7) = AD, AC, KC, QC, 10C
      const greenSeqCells: [Coord, Coord, Coord, Coord, Coord] = [
        { row: 2, col: 3 },
        { row: 2, col: 4 },
        { row: 2, col: 5 },
        { row: 2, col: 6 },
        { row: 2, col: 7 },
      ];
      for (const coord of greenSeqCells) {
        placePresetChip(chips, coord, 'green', seat2Uid, 8, true);
      }
      lockedSequences.push({
        id: 'seq_green_8_0',
        team: 'green',
        cells: greenSeqCells,
        createdTurn: 8,
        createdByUid: seat2Uid,
      });

      // Blue has 4-in-a-row on Row 9: (9,0) FREE + (9,1)9S, (9,2)8S, (9,3)7S; needs (9,4)=6S to win!
      placePresetChip(chips, { row: 9, col: 1 }, 'blue', seat1Uid, 9);
      placePresetChip(chips, { row: 9, col: 2 }, 'blue', seat1Uid, 10);
      placePresetChip(chips, { row: 9, col: 3 }, 'blue', seat1Uid, 11);

      // Green threatens on Row 1
      placePresetChip(chips, { row: 1, col: 3 }, 'green', seat2Uid, 7);
      placePresetChip(chips, { row: 1, col: 4 }, 'green', seat2Uid, 9);
      placePresetChip(chips, { row: 1, col: 5 }, 'green', seat2Uid, 10);

      seat1Seed.push(
        pullCardFromPool(pool, '6S'),
        pullCardFromPool(pool, 'JD'),
        pullCardFromPool(pool, 'JH'),
      );
      seat2Seed.push(pullCardFromPool(pool, '6S'), pullCardFromPool(pool, '5S'));

      for (const code of ['6D', '7D', '8D', '9D', 'AD', 'AC', 'KC', 'QC', '10C'] as const) {
        discardPile.push(pullCardFromPool(pool, code).code);
      }
    } else {
      // 3-team: 1 sequence wins, so give all 3 teams 4-in-a-row!
      placePresetChip(chips, { row: 0, col: 1 }, 'blue', seat1Uid, 4);
      placePresetChip(chips, { row: 0, col: 2 }, 'blue', seat1Uid, 7);
      placePresetChip(chips, { row: 0, col: 3 }, 'blue', seat1Uid, 10);

      placePresetChip(chips, { row: 1, col: 3 }, 'green', seat2Uid, 2);
      placePresetChip(chips, { row: 1, col: 4 }, 'green', seat2Uid, 5);
      placePresetChip(chips, { row: 1, col: 5 }, 'green', seat2Uid, 8);
      placePresetChip(chips, { row: 1, col: 6 }, 'green', seat2Uid, 11);

      placePresetChip(chips, { row: 9, col: 1 }, 'red', seat3Uid, 3);
      placePresetChip(chips, { row: 9, col: 2 }, 'red', seat3Uid, 6);
      placePresetChip(chips, { row: 9, col: 3 }, 'red', seat3Uid, 9);

      seat1Seed.push(
        pullCardFromPool(pool, '9D'),
        pullCardFromPool(pool, 'JD'),
        pullCardFromPool(pool, 'JS'),
      );
      seat2Seed.push(pullCardFromPool(pool, '6S'));
      seat3Seed.push(pullCardFromPool(pool, '6S'));

      for (const code of ['6D', '7D', '8D', '2S', '3S', '4S', '5S'] as const) {
        discardPile.push(pullCardFromPool(pool, code).code);
      }
    }
  }

  const handsByUid: Record<string, CardInstance[]> = {
    [seat1Uid]: fillHandFromPool(pool, seat1Seed, handSize),
    [seat2Uid]: fillHandFromPool(pool, seat2Seed, handSize),
  };
  if (teamCount === 3) {
    handsByUid[seat3Uid] = fillHandFromPool(pool, seat3Seed, handSize);
  }

  for (const uid of seatOrder) {
    players[uid].handCount = handsByUid[uid].length;
  }

  const commits: Record<string, Record<string, string>> = {};
  await Promise.all(
    seatOrder.map(async (uid) => {
      commits[uid] = await buildCommitMap(handsByUid[uid]);
    }),
  );

  const scores: Record<TeamId, number> = {
    blue: lockedSequences.filter((s) => s.team === 'blue').length,
    red: lockedSequences.filter((s) => s.team === 'red').length,
    green: lockedSequences.filter((s) => s.team === 'green').length,
  };

  const turnNumber = preset === 'near-win' ? 12 : preset === 'near-sequence' ? 8 : 6;

  const publicState: PublicGameState = {
    roomCode,
    status: 'playing',
    hostUid: seat1Uid,
    createdAt: now,
    config,
    players,
    seatOrder,
    spectators: {},
    chips,
    lockedSequences,
    currentSeatIndex: 0,
    turnNumber,
    turnStartedAt: now,
    turnDeadlineAt: null,
    deadSwappedThisTurn: false,
    drawPileCount: pool.length,
    discardPileCount: discardPile.length,
    discardTop: discardPile.length > 0 ? discardPile[discardPile.length - 1] : null,
    scores,
    winnerTeam: null,
    awards: [],
    lastMove: null,
    moveHistory: [],
    series: {
      format: 0,
      gamesPlayed: 0,
      wins: { blue: 0, red: 0, green: 0 },
      startingSeatOffset: 0,
      seriesWinner: null,
    },
    reactions: {},
  };

  const secret: SecretDealerState = {
    drawPile: pool,
    discardPile,
    commits,
  };

  return { publicState, secret, handsByUid };
}
