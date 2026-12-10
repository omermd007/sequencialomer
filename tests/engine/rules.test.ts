import { describe, expect, it } from 'vitest';
import type {
  CardInstance,
  PlayerSeat,
  PublicGameState,
  RoomConfig,
  SecretDealerState,
} from '../../src/types/game';
import { coordKey, getMatchingCoords } from '../../src/engine/board';
import { sha256Hex } from '../../src/engine/deck';
import {
  applyPlayerAction,
  buildAlternatingSeatOrder,
  dealNewMatch,
  getLegalTargets,
  isDeadCard,
  normalizePublicState,
} from '../../src/engine/rules';

function makeSeat(
  uid: string,
  team: 'blue' | 'red' | 'green',
  seatIndex: number,
): PlayerSeat {
  return {
    uid,
    name: uid.toUpperCase(),
    avatar: 'fox',
    team,
    seatIndex,
    handCount: 0,
    connected: true,
    lastSeen: 1000,
    isBot: false,
  };
}

function makeLobbyState(
  players: Record<string, PlayerSeat>,
  configOverrides: Partial<RoomConfig> = {},
): PublicGameState {
  const teamCount = configOverrides.teamCount ?? 2;
  const config: RoomConfig = {
    teamCount,
    maxPlayers: configOverrides.maxPlayers ?? (teamCount === 3 ? 3 : 2),
    turnTimerSec: configOverrides.turnTimerSec ?? 45,
    seriesLength: configOverrides.seriesLength ?? 0,
    sequencesToWin: configOverrides.sequencesToWin ?? (teamCount === 3 ? 1 : 2),
  };
  return {
    roomCode: 'ABC234',
    status: 'lobby',
    hostUid: Object.keys(players)[0],
    createdAt: 1000,
    config,
    players,
    seatOrder: [],
    spectators: {},
    chips: {},
    lockedSequences: [],
    currentSeatIndex: 0,
    turnNumber: 0,
    turnStartedAt: 0,
    turnDeadlineAt: null,
    deadSwappedThisTurn: false,
    drawPileCount: 0,
    discardPileCount: 0,
    discardTop: null,
    scores: { blue: 0, red: 0, green: 0 },
    winnerTeam: null,
    awards: [],
    lastMove: null,
    moveHistory: [],
    series: {
      format: config.seriesLength,
      gamesPlayed: 0,
      wins: { blue: 0, red: 0, green: 0 },
      startingSeatOffset: 0,
      seriesWinner: null,
    },
    reactions: {},
  };
}

describe('rules engine, normalization, dealing, Jacks, dead cards, and zero-trust verification', () => {
  it('normalizePublicState restores RTDB omitted objects/arrays and numeric-keyed arrays', () => {
    expect(normalizePublicState(null)).toBeNull();
    expect(normalizePublicState({})).toBeNull();

    const rtdbRaw = {
      roomCode: 'XYZ789',
      status: 'playing',
      hostUid: 'u1',
      config: { teamCount: 2, maxPlayers: 4 },
      players: {
        u1: { uid: 'u1', name: 'Alice', team: 'blue', connected: true },
        u2: { uid: 'u2', name: 'Bob', team: 'red', connected: true },
      },
      seatOrder: { '0': 'u1', '1': 'u2' },
      moveHistory: {
        '0': {
          turn: 1,
          uid: 'u1',
          playerName: 'Alice',
          team: 'blue',
          type: 'place',
          card: '6D',
          target: { row: 0, col: 1 },
          timestamp: 1000,
          durationMs: 500,
        },
      },
    };

    const normalized = normalizePublicState(rtdbRaw)!;
    expect(normalized).not.toBeNull();
    expect(normalized.seatOrder).toEqual(['u1', 'u2']);
    expect(normalized.spectators).toEqual({});
    expect(normalized.chips).toEqual({});
    expect(normalized.lockedSequences).toEqual([]);
    expect(normalized.awards).toEqual([]);
    expect(normalized.reactions).toEqual({});
    expect(normalized.scores).toEqual({ blue: 0, red: 0, green: 0 });
    expect(normalized.config.sequencesToWin).toBe(2);
    expect(normalized.moveHistory[0].formedSequenceIds).toEqual([]);
    expect(normalized.moveHistory[0].boardSnapshot).toEqual({});
    expect(normalized.moveHistory[0].lockedSnapshot).toEqual([]);
  });

  it('buildAlternatingSeatOrder alternates 2-team and 3-team seats and rotates by offset', () => {
    const players2v2 = {
      b1: makeSeat('b1', 'blue', 0),
      b2: makeSeat('b2', 'blue', 1),
      g1: makeSeat('g1', 'green', 0),
      g2: makeSeat('g2', 'green', 1),
    };
    expect(buildAlternatingSeatOrder(players2v2, 2, 0)).toEqual(['b1', 'g1', 'b2', 'g2']);
    expect(buildAlternatingSeatOrder(players2v2, 2, 1)).toEqual(['g1', 'b2', 'g2', 'b1']);

    const players3v2 = {
      b1: makeSeat('b1', 'blue', 0),
      r1: makeSeat('r1', 'red', 0),
      g1: makeSeat('g1', 'green', 0),
      b2: makeSeat('b2', 'blue', 1),
      r2: makeSeat('r2', 'red', 1),
      g2: makeSeat('g2', 'green', 1),
    };
    expect(buildAlternatingSeatOrder(players3v2, 3, 0)).toEqual([
      'b1',
      'g1',
      'r1',
      'b2',
      'g2',
      'r2',
    ]);
  });

  it('dealNewMatch deals exact hands, builds valid SHA-256 commits, and accounts for all 104 cards', async () => {
    const lobby = makeLobbyState({
      b1: makeSeat('b1', 'blue', 0),
      g1: makeSeat('g1', 'green', 0),
      b2: makeSeat('b2', 'blue', 1),
      g2: makeSeat('g2', 'green', 1),
    }, { maxPlayers: 4 });

    const { publicState, secret, handsByUid } = await dealNewMatch(lobby);
    expect(publicState.status).toBe('playing');
    expect(publicState.seatOrder).toEqual(['b1', 'g1', 'b2', 'g2']);
    expect(publicState.drawPileCount).toBe(104 - 4 * 6);
    expect(secret.drawPile).toHaveLength(80);

    const seenIds = new Set<string>();
    for (const uid of publicState.seatOrder) {
      expect(handsByUid[uid]).toHaveLength(6);
      expect(publicState.players[uid].handCount).toBe(6);
      for (const card of handsByUid[uid]) {
        seenIds.add(card.id);
        const expectedDigest = await sha256Hex(`${card.code}:${card.nonce}`);
        expect(secret.commits[uid][card.id]).toBe(expectedDigest);
      }
    }
    for (const card of secret.drawPile) {
      seenIds.add(card.id);
    }
    expect(seenIds.size).toBe(104);
  });

  it('enforces two-eyed wild, one-eyed removal, locked immunity, and dead-card swap once per turn', async () => {
    const lobby = makeLobbyState({
      u1: makeSeat('u1', 'blue', 0),
      u2: makeSeat('u2', 'red', 1),
    });
    const dealt = await dealNewMatch(lobby);
    const state = dealt.publicState;
    const secret = dealt.secret;

    // Cover both AS spaces (5,0) and (7,8), plus a locked red chip at (2,3) and unlocked red chip at (3,4)
    state.chips = {
      '5,0': { team: 'red', locked: false, placedByUid: 'u2', turnPlaced: 1 },
      '7,8': { team: 'blue', locked: false, placedByUid: 'u1', turnPlaced: 1 },
      '2,3': { team: 'red', locked: true, placedByUid: 'u2', turnPlaced: 1 },
      '3,4': { team: 'red', locked: false, placedByUid: 'u2', turnPlaced: 1 },
    };

    expect(isDeadCard('AS', state.chips)).toBe(true);
    expect(isDeadCard('6D', state.chips)).toBe(false);
    expect(isDeadCard('JD', state.chips)).toBe(false);
    expect(isDeadCard('JH', state.chips)).toBe(false);

    // Legal targets checks
    expect(getLegalTargets('JD', 'blue', state.chips)).toHaveLength(96 - 4);
    expect(getLegalTargets('JH', 'blue', state.chips)).toEqual([
      { row: 3, col: 4 },
      { row: 5, col: 0 },
    ]);

    // Seed custom cards with valid commits for u1
    const deadAs: CardInstance = { id: 'test_as', code: 'AS', nonce: 'n1' };
    const twoEyed: CardInstance = { id: 'test_jd', code: 'JD', nonce: 'n2' };
    const oneEyed: CardInstance = { id: 'test_jh', code: 'JH', nonce: 'n3' };
    const normal6d: CardInstance = { id: 'test_6d', code: '6D', nonce: 'n4' };
    const hand = [deadAs, twoEyed, oneEyed, normal6d];
    for (const c of hand) {
      secret.commits.u1[c.id] = await sha256Hex(`${c.code}:${c.nonce}`);
    }

    // Cannot swap non-dead card
    await expect(
      applyPlayerAction({
        publicState: state,
        secret,
        playerHand: hand,
        actingUid: 'u1',
        action: { type: 'SWAP_DEAD', cardId: 'test_6d' },
      }),
    ).rejects.toThrow();

    // Dead card swap succeeds and keeps turn on u1
    const afterSwap = await applyPlayerAction({
      publicState: state,
      secret,
      playerHand: hand,
      actingUid: 'u1',
      action: { type: 'SWAP_DEAD', cardId: 'test_as' },
      nowMs: state.turnStartedAt + 500,
    });
    expect(afterSwap.nextPublic.deadSwappedThisTurn).toBe(true);
    expect(afterSwap.nextPublic.currentSeatIndex).toBe(0);
    expect(afterSwap.nextPublic.lastMove?.type).toBe('dead-swap');
    expect(afterSwap.nextHand).toHaveLength(4);
    expect(afterSwap.nextHand!.some((c) => c.id === 'test_as')).toBe(false);

    // Second dead swap on same turn throws
    const extraDead: CardInstance = { id: 'test_as_2', code: 'AS', nonce: 'n5' };
    afterSwap.nextSecret.commits.u1[extraDead.id] = await sha256Hex('AS:n5');
    await expect(
      applyPlayerAction({
        publicState: afterSwap.nextPublic,
        secret: afterSwap.nextSecret,
        playerHand: [...afterSwap.nextHand!, extraDead],
        actingUid: 'u1',
        action: { type: 'SWAP_DEAD', cardId: 'test_as_2' },
      }),
    ).rejects.toThrow(/already swapped/i);

    // One-eyed Jack cannot remove locked chip (2,3) or own chip (7,8)
    await expect(
      applyPlayerAction({
        publicState: afterSwap.nextPublic,
        secret: afterSwap.nextSecret,
        playerHand: afterSwap.nextHand!,
        actingUid: 'u1',
        action: { type: 'PLAY_CARD', cardId: 'test_jh', target: { row: 2, col: 3 } },
      }),
    ).rejects.toThrow();
    await expect(
      applyPlayerAction({
        publicState: afterSwap.nextPublic,
        secret: afterSwap.nextSecret,
        playerHand: afterSwap.nextHand!,
        actingUid: 'u1',
        action: { type: 'PLAY_CARD', cardId: 'test_jh', target: { row: 7, col: 8 } },
      }),
    ).rejects.toThrow();

    // One-eyed Jack CAN remove unlocked opponent chip (3,4)
    const afterRemove = await applyPlayerAction({
      publicState: afterSwap.nextPublic,
      secret: afterSwap.nextSecret,
      playerHand: afterSwap.nextHand!,
      actingUid: 'u1',
      action: { type: 'PLAY_CARD', cardId: 'test_jh', target: { row: 3, col: 4 } },
      nowMs: afterSwap.nextPublic.turnStartedAt + 1200,
    });
    expect(afterRemove.nextPublic.chips['3,4']).toBeUndefined();
    expect(afterRemove.nextPublic.lastMove?.type).toBe('jack-remove');
    expect(afterRemove.nextPublic.lastMove?.removedTeam).toBe('red');
    expect(afterRemove.nextPublic.currentSeatIndex).toBe(1);
    expect(afterRemove.nextPublic.deadSwappedThisTurn).toBe(false);
  });

  it('verifies SHA-256 commits when playerHand is omitted (zero-trust dealer mode) and reshuffles empty drawPile', async () => {
    const lobby = makeLobbyState({
      u1: makeSeat('u1', 'blue', 0),
      u2: makeSeat('u2', 'red', 1),
    });
    const dealt = await dealNewMatch(lobby);
    const u1Card = dealt.handsByUid.u1[0];
    const target = getMatchingCoords(u1Card.code)[0] ?? { row: 0, col: 1 };

    // Out-of-turn action fails
    await expect(
      applyPlayerAction({
        publicState: dealt.publicState,
        secret: dealt.secret,
        actingUid: 'u2',
        action: {
          type: 'PLAY_CARD',
          cardId: dealt.handsByUid.u2[0].id,
          cardCode: dealt.handsByUid.u2[0].code,
          nonce: dealt.handsByUid.u2[0].nonce,
          target: { row: 0, col: 1 },
        },
      }),
    ).rejects.toThrow();

    // Forged cardCode fails zero-trust commit verification
    await expect(
      applyPlayerAction({
        publicState: dealt.publicState,
        secret: dealt.secret,
        actingUid: 'u1',
        action: {
          type: 'PLAY_CARD',
          cardId: u1Card.id,
          cardCode: u1Card.code === 'JD' ? 'JC' : 'JD',
          nonce: u1Card.nonce,
          target: { row: 0, col: 1 },
        },
      }),
    ).rejects.toThrow(/commit/i);

    // Empty drawPile + non-empty discardPile triggers automatic reshuffle
    const emptyDrawSecret: SecretDealerState = {
      drawPile: [],
      discardPile: ['2D', '3D', '4D'],
      commits: dealt.secret.commits,
    };

    const played = await applyPlayerAction({
      publicState: { ...dealt.publicState, drawPileCount: 0, discardPileCount: 3 },
      secret: emptyDrawSecret,
      actingUid: 'u1',
      action: {
        type: 'PLAY_CARD',
        cardId: u1Card.id,
        cardCode: u1Card.code,
        nonce: u1Card.nonce,
        target,
      },
    });

    expect(played.drawnCard).not.toBeNull();
    expect(['2D', '3D', '4D']).toContain(played.drawnCard!.code);
    expect(played.nextSecret.drawPile).toHaveLength(2);
    expect(played.nextSecret.discardPile).toEqual([u1Card.code]);
    expect(played.nextPublic.drawPileCount).toBe(2);
    expect(played.nextPublic.discardPileCount).toBe(1);
    expect(played.nextPublic.discardTop).toBe(u1Card.code);
    expect(played.nextSecret.commits.u1[u1Card.id]).toBeUndefined();
    expect(played.nextSecret.commits.u1[played.drawnCard!.id]).toBe(
      await sha256Hex(`${played.drawnCard!.code}:${played.drawnCard!.nonce}`),
    );
  });

  it('handles 2-team win + Bo3 series update vs 3-team 1-sequence win', async () => {
    // 2-team Best-of-3 match win on 2nd sequence
    const lobby2 = makeLobbyState(
      {
        u1: makeSeat('u1', 'blue', 0),
        u2: makeSeat('u2', 'red', 1),
      },
      { teamCount: 2, seriesLength: 3 },
    );
    const dealt2 = await dealNewMatch(lobby2);
    const s2 = dealt2.publicState;
    const sec2 = dealt2.secret;

    // Blue already has 1 locked sequence (0,0)..(0,4) and 3 chips at (9,1)..(9,3) next to (9,0) FREE
    s2.lockedSequences = [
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
    s2.scores.blue = 1;
    for (const [r, c] of [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
    ]) {
      s2.chips[coordKey({ row: r, col: c })] = {
        team: 'blue',
        locked: true,
        placedByUid: 'u1',
        turnPlaced: 5,
      };
    }
    for (const [r, c] of [
      [9, 1],
      [9, 2],
      [9, 3],
    ]) {
      s2.chips[coordKey({ row: r, col: c })] = {
        team: 'blue',
        locked: false,
        placedByUid: 'u1',
        turnPlaced: 8,
      };
    }

    const winCard: CardInstance = { id: 'win_6s', code: '6S', nonce: 'win_nonce' };
    sec2.commits.u1[winCard.id] = await sha256Hex('6S:win_nonce');

    const won2 = await applyPlayerAction({
      publicState: s2,
      secret: sec2,
      playerHand: [winCard],
      actingUid: 'u1',
      action: { type: 'PLAY_CARD', cardId: 'win_6s', target: { row: 9, col: 4 } },
    });

    expect(won2.newSequences).toHaveLength(1);
    expect(won2.nextPublic.status).toBe('finished');
    expect(won2.nextPublic.winnerTeam).toBe('blue');
    expect(won2.nextPublic.scores.blue).toBe(2);
    expect(won2.nextPublic.series.gamesPlayed).toBe(1);
    expect(won2.nextPublic.series.wins.blue).toBe(1);
    expect(won2.nextPublic.series.seriesWinner).toBeNull();
    expect(won2.nextPublic.series.startingSeatOffset).toBe(1);
    expect(won2.nextPublic.awards.some((a) => a.id === 'finisher')).toBe(true);

    // 3-team match wins on 1 sequence
    const lobby3 = makeLobbyState(
      {
        u1: makeSeat('u1', 'blue', 0),
        u2: makeSeat('u2', 'red', 1),
        u3: makeSeat('u3', 'green', 2),
      },
      { teamCount: 3, maxPlayers: 3 },
    );
    const dealt3 = await dealNewMatch(lobby3);
    const s3 = dealt3.publicState;
    const sec3 = dealt3.secret;
    for (const [r, c] of [
      [0, 1],
      [0, 2],
      [0, 3],
    ]) {
      s3.chips[coordKey({ row: r, col: c })] = {
        team: 'blue',
        locked: false,
        placedByUid: 'u1',
        turnPlaced: 3,
      };
    }
    const card9d: CardInstance = { id: 'win_9d', code: '9D', nonce: 'n9d' };
    sec3.commits.u1[card9d.id] = await sha256Hex('9D:n9d');

    const won3 = await applyPlayerAction({
      publicState: s3,
      secret: sec3,
      playerHand: [card9d],
      actingUid: 'u1',
      action: { type: 'PLAY_CARD', cardId: 'win_9d', target: { row: 0, col: 4 } },
    });
    expect(won3.nextPublic.status).toBe('finished');
    expect(won3.nextPublic.winnerTeam).toBe('blue');
    expect(won3.nextPublic.scores.blue).toBe(1);
  });

  it('honors custom sequencesToWin = 3 before declaring victory', async () => {
    const lobby = makeLobbyState(
      {
        u1: makeSeat('u1', 'blue', 0),
        u2: makeSeat('u2', 'red', 1),
      },
      { teamCount: 2, maxPlayers: 2, sequencesToWin: 3 },
    );
    const dealt = await dealNewMatch(lobby);
    expect(dealt.publicState.config.sequencesToWin).toBe(3);

    const state = dealt.publicState;
    const secret = dealt.secret;
    // Give Blue 1 locked sequence already and 4-in-a-row on row 9 (2nd sequence)
    state.lockedSequences = [
      {
        id: 'seq_blue_1',
        team: 'blue',
        cells: [
          { row: 0, col: 0 },
          { row: 0, col: 1 },
          { row: 0, col: 2 },
          { row: 0, col: 3 },
          { row: 0, col: 4 },
        ],
        createdTurn: 1,
        createdByUid: 'u1',
      },
    ];
    state.scores.blue = 1;
    for (const c of [1, 2, 3, 4]) {
      state.chips[coordKey({ row: 0, col: c })] = {
        team: 'blue',
        locked: true,
        placedByUid: 'u1',
        turnPlaced: 1,
      };
    }
    for (const c of [1, 2, 3]) {
      state.chips[coordKey({ row: 9, col: c })] = {
        team: 'blue',
        locked: false,
        placedByUid: 'u1',
        turnPlaced: 2,
      };
    }
    const card6s: CardInstance = { id: 'seq2_6s', code: '6S', nonce: 'n6s' };
    secret.commits.u1[card6s.id] = await sha256Hex('6S:n6s');

    const afterSecond = await applyPlayerAction({
      publicState: state,
      secret,
      playerHand: [card6s],
      actingUid: 'u1',
      action: { type: 'PLAY_CARD', cardId: 'seq2_6s', target: { row: 9, col: 4 } },
    });
    expect(afterSecond.nextPublic.scores.blue).toBe(2);
    expect(afterSecond.nextPublic.status).toBe('playing');
    expect(afterSecond.nextPublic.winnerTeam).toBeNull();
  });

  it('skips players with 0 cards and finishes cleanly as a draw when all hands run out', async () => {
    const base = makeLobbyState({
      b1: makeSeat('b1', 'blue', 0),
      g1: makeSeat('g1', 'green', 0),
      b2: makeSeat('b2', 'blue', 1),
      g2: makeSeat('g2', 'green', 1),
    });
    const dealt = await dealNewMatch(base);
    const state = {
      ...dealt.publicState,
      currentSeatIndex: 0,
      drawPileCount: 0,
      discardPileCount: 0,
      players: {
        ...dealt.publicState.players,
        [dealt.publicState.seatOrder[0]]: {
          ...dealt.publicState.players[dealt.publicState.seatOrder[0]],
          handCount: 1,
        },
        [dealt.publicState.seatOrder[1]]: {
          ...dealt.publicState.players[dealt.publicState.seatOrder[1]],
          handCount: 0,
        },
        [dealt.publicState.seatOrder[2]]: {
          ...dealt.publicState.players[dealt.publicState.seatOrder[2]],
          handCount: 1,
        },
        [dealt.publicState.seatOrder[3]]: {
          ...dealt.publicState.players[dealt.publicState.seatOrder[3]],
          handCount: 0,
        },
      },
    };
    const u0 = state.seatOrder[0];
    const u2 = state.seatOrder[2];
    const lastCard0: CardInstance = { id: 'end_0', code: '2S', nonce: 'n0' };
    const lastCard2: CardInstance = { id: 'end_2', code: '3S', nonce: 'n2' };
    const secret = {
      drawPile: [] as CardInstance[],
      discardPile: [] as CardCode[],
      commits: {
        [u0]: { [lastCard0.id]: await sha256Hex('2S:n0') },
        [u2]: { [lastCard2.id]: await sha256Hex('3S:n2') },
      },
    };

    // Seat 0 plays its last card; Seat 1 has 0 cards, so turn must jump directly to Seat 2
    const after0 = await applyPlayerAction({
      publicState: state,
      secret,
      playerHand: [lastCard0],
      actingUid: u0,
      action: { type: 'PLAY_CARD', cardId: lastCard0.id, target: getMatchingCoords('2S')[0] },
    });
    expect(after0.nextPublic.status).toBe('playing');
    expect(after0.nextPublic.currentSeatIndex).toBe(2);
    expect(after0.nextPublic.players[u0].handCount).toBe(0);

    // Seat 2 plays its last card with empty draw & discard; all hands are now 0 -> Match Draw!
    const after2 = await applyPlayerAction({
      publicState: {
        ...after0.nextPublic,
        drawPileCount: 0,
        discardPileCount: 0,
      },
      secret: {
        ...after0.nextSecret,
        drawPile: [],
        discardPile: [],
      },
      playerHand: [lastCard2],
      actingUid: u2,
      action: { type: 'PLAY_CARD', cardId: lastCard2.id, target: getMatchingCoords('3S')[0] },
    });
    expect(after2.nextPublic.status).toBe('finished');
    expect(after2.nextPublic.winnerTeam).toBeNull();
    expect(after2.nextPublic.turnDeadlineAt).toBeNull();
  });
});
