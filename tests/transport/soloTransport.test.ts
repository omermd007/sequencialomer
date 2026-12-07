import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLegalTargets, isDeadCard } from '../../src/engine';
import { createSoloTransport } from '../../src/transport';
import type { PublicGameState } from '../../src/types/game';

describe('SoloTransport', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('auto-initializes an active game on subscribe and exposes all hands', async () => {
    const solo = createSoloTransport();
    let latestPublic = null as PublicGameState | null;
    let latestHandCount = 0;

    const unsub = solo.subscribeRoom('SOLO', {
      onPublicState: (state) => {
        latestPublic = state;
      },
      onPrivateHand: (hand) => {
        latestHandCount = hand.length;
      },
    });

    await vi.waitFor(() => {
      expect(latestPublic).not.toBeNull();
      expect(latestPublic?.status).toBe('playing');
    });

    const hands = solo.getAllHands();
    expect(Object.keys(hands)).toHaveLength(2);
    expect(latestHandCount).toBe(7);
    for (const uid of latestPublic!.seatOrder) {
      expect(hands[uid]).toHaveLength(7);
    }
    unsub();
  });

  it('supports dead-card swap once per turn via jacks-dead preset', async () => {
    const solo = createSoloTransport();
    let state = null as PublicGameState | null;
    const unsub = solo.subscribeRoom('SOLO', {
      onPublicState: (s) => {
        state = s;
      },
      onPrivateHand: () => {},
    });

    await solo.loadSoloPreset('jacks-dead', 2);
    expect(state?.status).toBe('playing');

    const seat1Uid = state!.seatOrder[0];
    const seat1Hand = solo.getAllHands()[seat1Uid];
    const deadCard = seat1Hand.find((c) => isDeadCard(c.code, state!.chips));
    expect(deadCard).toBeDefined();
    expect(deadCard!.code).toBe('AS');

    await solo.submitGameAction(
      state!.roomCode,
      { type: 'SWAP_DEAD', cardId: deadCard!.id },
      seat1Uid,
    );

    expect(state!.deadSwappedThisTurn).toBe(true);
    expect(state!.seatOrder[state!.currentSeatIndex]).toBe(seat1Uid);
    const updatedHand = solo.getAllHands()[seat1Uid];
    expect(updatedHand).toHaveLength(7);
    expect(updatedHand.some((c) => c.id === deadCard!.id)).toBe(false);

    // Cannot swap a second time on the same turn
    await expect(
      solo.submitGameAction(
        state!.roomCode,
        { type: 'SWAP_DEAD', cardId: updatedHand[0].id },
        seat1Uid,
      ),
    ).rejects.toThrow();

    unsub();
  });

  it('completes a sequence in near-sequence preset and wins in near-win preset', async () => {
    const solo = createSoloTransport();
    let state = null as PublicGameState | null;
    const unsub = solo.subscribeRoom('SOLO', {
      onPublicState: (s) => {
        state = s;
      },
      onPrivateHand: () => {},
    });

    await solo.loadSoloPreset('near-sequence', 2);
    const seat1Uid = state!.seatOrder[0];
    const card9D = solo.getAllHands()[seat1Uid].find((c) => c.code === '9D');
    expect(card9D).toBeDefined();

    await solo.submitGameAction(
      state!.roomCode,
      { type: 'PLAY_CARD', cardId: card9D!.id, target: { row: 0, col: 4 } },
      seat1Uid,
    );

    expect(state!.scores.blue).toBe(1);
    expect(state!.lockedSequences).toHaveLength(1);
    expect(state!.chips['0,4']?.locked).toBe(true);
    expect(state!.status).toBe('playing');

    // Now test multi-seat turn control for Seat 2
    const seat2Uid = state!.seatOrder[1];
    expect(state!.seatOrder[state!.currentSeatIndex]).toBe(seat2Uid);
    const seat2Hand = solo.getAllHands()[seat2Uid];
    const seat2Playable = seat2Hand.find(
      (c) => getLegalTargets(c.code, 'red', state!.chips).length > 0,
    );
    expect(seat2Playable).toBeDefined();
    const target2 = getLegalTargets(seat2Playable!.code, 'red', state!.chips)[0];
    await solo.submitGameAction(
      state!.roomCode,
      { type: 'PLAY_CARD', cardId: seat2Playable!.id, target: target2 },
      seat2Uid,
    );
    expect(state!.seatOrder[state!.currentSeatIndex]).toBe(seat1Uid);

    // Load near-win preset and win in 1 move
    await solo.loadSoloPreset('near-win', 2);
    const winCard6S = solo.getAllHands()[seat1Uid].find((c) => c.code === '6S');
    expect(winCard6S).toBeDefined();

    await solo.submitGameAction(
      state!.roomCode,
      { type: 'PLAY_CARD', cardId: winCard6S!.id, target: { row: 9, col: 4 } },
      seat1Uid,
    );

    expect(state!.status).toBe('finished');
    expect(state!.winnerTeam).toBe('blue');
    expect(state!.scores.blue).toBe(2);
    expect(state!.awards.length).toBeGreaterThan(0);

    await solo.rematch(state!.roomCode);
    expect(state!.status).toBe('playing');
    expect(state!.winnerTeam).toBeNull();
    expect(state!.lockedSequences).toHaveLength(0);
    expect(Object.keys(state!.chips)).toHaveLength(0);

    // Test 3-team reset and near-win
    await solo.resetSoloMatch({ teamCount: 3 });
    expect(state!.config.teamCount).toBe(3);
    expect(state!.seatOrder).toHaveLength(3);

    await solo.loadSoloPreset('near-win', 3);
    const winCard9D = solo.getAllHands()[seat1Uid].find((c) => c.code === '9D');
    expect(winCard9D).toBeDefined();
    await solo.submitGameAction(
      state!.roomCode,
      { type: 'PLAY_CARD', cardId: winCard9D!.id, target: { row: 0, col: 4 } },
      seat1Uid,
    );
    expect(state!.status).toBe('finished');
    expect(state!.winnerTeam).toBe('blue');

    unsub();
  });

  it('plays an AI bot seat automatically when toggled in solo mode', async () => {
    const solo = createSoloTransport();
    let state = null as PublicGameState | null;
    const unsub = solo.subscribeRoom('SOLO', {
      onPublicState: (s) => {
        state = s;
      },
      onPrivateHand: () => {},
    });

    await vi.waitFor(() => expect(state?.status).toBe('playing'));

    // Replace seat 2 with a Shark bot
    const seat1Uid = state!.seatOrder[0];
    const seat2Uid = state!.seatOrder[1];
    await solo.removePlayerOrBot(state!.roomCode, seat2Uid);
    await solo.addBot(state!.roomCode, 'red', 'shark');

    const seat1Hand = solo.getAllHands()[seat1Uid];
    const playable = seat1Hand.find(
      (c) => getLegalTargets(c.code, 'blue', state!.chips).length > 0,
    )!;
    const target = getLegalTargets(playable.code, 'blue', state!.chips)[0];
    const turnBefore = state!.turnNumber;

    await solo.submitGameAction(
      state!.roomCode,
      { type: 'PLAY_CARD', cardId: playable.id, target },
      seat1Uid,
    );

    expect(state!.turnNumber).toBe(turnBefore + 1);
    const botUid = state!.seatOrder[state!.currentSeatIndex];
    expect(state!.players[botUid]?.isBot).toBe(true);

    await vi.waitFor(
      () => {
        expect(state!.turnNumber).toBe(turnBefore + 2);
        expect(state!.seatOrder[state!.currentSeatIndex]).toBe(seat1Uid);
      },
      { timeout: 2500 },
    );

    unsub();
  });
});
