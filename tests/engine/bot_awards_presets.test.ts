import { describe, expect, it } from 'vitest';
import type { BotDifficulty, CardInstance, MoveRecord, PlayerSeat } from '../../src/types/game';
import { buildReplayFrames, computeMatchAwards } from '../../src/engine/awards';
import { coordKey } from '../../src/engine/board';
import { chooseBotAction } from '../../src/engine/bot';
import { sha256Hex } from '../../src/engine/deck';
import { buildSoloPreset } from '../../src/engine/presets';
import { applyPlayerAction, dealNewMatch } from '../../src/engine/rules';

describe('AI bot, match awards, replay frames, and solo presets', () => {
  it('bot prioritizes winning moves, blocks 4-in-a-row threats, swaps dead cards, and conserves Two-Eyed Jacks', async () => {
    const presetWin = await buildSoloPreset('near-win', 2);
    const botUid = presetWin.publicState.seatOrder[0];

    // Shark & tactical pick the winning move immediately
    for (const diff of ['tactical', 'shark'] as BotDifficulty[]) {
      const action = chooseBotAction(
        presetWin.publicState,
        presetWin.handsByUid[botUid],
        botUid,
        diff,
      );
      expect(action?.type).toBe('PLAY_CARD');
      if (action?.type === 'PLAY_CARD') {
        expect(action.target).toEqual({ row: 9, col: 4 });
        expect(action.cardCode).toBe('6S'); // Prefers normal card over Two-Eyed Jack JD
      }
    }

    // Swaps dead card when no immediate win exists
    const presetDead = await buildSoloPreset('jacks-dead', 2);
    const deadAction = chooseBotAction(
      presetDead.publicState,
      presetDead.handsByUid[botUid],
      botUid,
      'shark',
    );
    expect(deadAction?.type).toBe('SWAP_DEAD');
    if (deadAction?.type === 'SWAP_DEAD') {
      expect(deadAction.cardCode).toBe('AS');
    }

    // Blocks opponent 4-in-a-row threat with One-Eyed Jack or wild placement when opponent threatens win
    const presetBlock = await buildSoloPreset('near-sequence', 2);
    presetBlock.publicState.scores.green = 1; // Green threatens immediate win at (1,7)
    // Remove Blue's own immediate sequence card so Blue focuses on defense!
    const defensiveHand = presetBlock.handsByUid[botUid].filter((c) => c.code !== '9D');
    const blockAction = chooseBotAction(
      presetBlock.publicState,
      defensiveHand,
      botUid,
      'shark',
    );
    expect(blockAction?.type).toBe('PLAY_CARD');
    if (blockAction?.type === 'PLAY_CARD') {
      const blocksGap = blockAction.target.row === 1 && blockAction.target.col === 7;
      const removesThreat =
        blockAction.cardCode === 'JS' &&
        blockAction.target.row === 1 &&
        blockAction.target.col >= 3 &&
        blockAction.target.col <= 6;
      expect(blocksGap || removesThreat).toBe(true);
    }

    // Turn 1 Jack conservation: shark prefers normal cards over Two-Eyed Jack when opening
    const baseState = await dealNewMatch({
      ...presetDead.publicState,
      status: 'lobby',
    });
    const openingHand: CardInstance[] = [
      { id: 'c_jd', code: 'JD', nonce: 'n_jd' },
      { id: 'c_jh', code: 'JH', nonce: 'n_jh' },
      { id: 'c_6d', code: '6D', nonce: 'n_6d' },
      { id: 'c_7d', code: '7D', nonce: 'n_7d' },
    ];
    const openAction = chooseBotAction(
      baseState.publicState,
      openingHand,
      baseState.publicState.seatOrder[0],
      'shark',
    );
    expect(openAction?.type).toBe('PLAY_CARD');
    if (openAction?.type === 'PLAY_CARD') {
      expect(['6D', '7D']).toContain(openAction.cardCode);
    }
  });

  it('plays multi-turn bot vs bot simulations cleanly across all difficulties without illegal moves', async () => {
    for (const difficulty of ['casual', 'tactical', 'shark'] as BotDifficulty[]) {
      const base = await buildSoloPreset('jacks-dead', 2);
      const dealt = await dealNewMatch({ ...base.publicState, status: 'lobby' });
      let publicState = dealt.publicState;
      let secret = dealt.secret;
      const hands = dealt.handsByUid;

      for (let step = 0; step < 30 && publicState.status === 'playing'; step += 1) {
        const uid = publicState.seatOrder[publicState.currentSeatIndex];
        const action = chooseBotAction(publicState, hands[uid], uid, difficulty);
        if (!action) {
          break;
        }
        const res = await applyPlayerAction({
          publicState,
          secret,
          playerHand: hands[uid],
          actingUid: uid,
          action,
          nowMs: publicState.turnStartedAt + 500,
        });
        publicState = res.nextPublic;
        secret = res.nextSecret;
        hands[uid] = res.nextHand!;
      }
      expect(
        publicState.status === 'finished' || publicState.moveHistory.length === 30,
      ).toBe(true);
      expect(publicState.moveHistory.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('computeMatchAwards & buildReplayFrames generate all 4 awards and accurate frames', () => {
    const players: Record<string, PlayerSeat> = {
      u1: {
        uid: 'u1',
        name: 'Alice',
        avatar: 'crown',
        team: 'blue',
        seatIndex: 0,
        handCount: 6,
        connected: true,
        lastSeen: 1,
        isBot: false,
      },
      u2: {
        uid: 'u2',
        name: 'Bob',
        avatar: 'fox',
        team: 'red',
        seatIndex: 1,
        handCount: 6,
        connected: true,
        lastSeen: 1,
        isBot: false,
      },
    };

    const moves: MoveRecord[] = [
      {
        turn: 1,
        uid: 'u1',
        playerName: 'Alice',
        team: 'blue',
        type: 'jack-wild',
        card: 'JD',
        target: { row: 0, col: 1 },
        formedSequenceIds: [],
        timestamp: 1000,
        durationMs: 4000,
        boardSnapshot: { '0,1': 'blue' },
        lockedSnapshot: [],
      },
      {
        turn: 2,
        uid: 'u2',
        playerName: 'Bob',
        team: 'red',
        type: 'jack-remove',
        card: 'JH',
        target: { row: 0, col: 1 },
        removedTeam: 'blue',
        formedSequenceIds: [],
        timestamp: 2000,
        durationMs: 1200,
        boardSnapshot: {},
        lockedSnapshot: [],
      },
      {
        turn: 3,
        uid: 'u1',
        playerName: 'Alice',
        team: 'blue',
        type: 'place',
        card: '9D',
        target: { row: 0, col: 4 },
        formedSequenceIds: ['seq_blue_3_0'],
        timestamp: 4000,
        durationMs: 3000,
        boardSnapshot: { '0,1': 'blue', '0,2': 'blue', '0,3': 'blue', '0,4': 'blue' },
        lockedSnapshot: [['0,0', '0,1', '0,2', '0,3', '0,4']],
      },
    ];

    const awards = computeMatchAwards(moves, players, 'blue');
    expect(awards.length).toBeGreaterThanOrEqual(4);
    expect(awards.length).toBeLessThanOrEqual(6);
    expect(awards[0].id).toBe('finisher');
    expect(awards[0].winnerUid).toBe('u1');
    for (const award of awards) {
      expect(['u1', 'u2']).toContain(award.winnerUid);
      expect(award.title.length).toBeGreaterThan(0);
    }

    const drawAwards = computeMatchAwards(moves, players, null);
    expect(drawAwards.length).toBeGreaterThanOrEqual(2);
    expect(drawAwards.some((a) => a.id === 'finisher')).toBe(false);

    const frames = buildReplayFrames(moves);
    expect(frames).toHaveLength(3);
    expect(frames[0].chips).toEqual({ '0,1': 'blue' });
    expect(frames[1].chips).toEqual({});
    expect(frames[2].lockedCells.has('0,4')).toBe(true);
    expect(frames[2].highlightCoord).toEqual({ row: 0, col: 4 });
  });

  it('buildSoloPreset builds valid 104-card decks & playable scenarios for 2 and 3 teams', async () => {
    for (const teamCount of [2, 3] as const) {
      // 1. jacks-dead
      const jacksDead = await buildSoloPreset('jacks-dead', teamCount);
      const seat1 = jacksDead.publicState.seatOrder[0];
      const seat1Hand = jacksDead.handsByUid[seat1];
      const asCard = seat1Hand.find((c) => c.code === 'AS')!;
      expect(asCard).toBeDefined();
      expect(jacksDead.secret.commits[seat1][asCard.id]).toBe(
        await sha256Hex(`${asCard.code}:${asCard.nonce}`),
      );

      // Total card accounting = 104
      const allIds = new Set<string>();
      for (const h of Object.values(jacksDead.handsByUid)) {
        h.forEach((c) => allIds.add(c.id));
      }
      jacksDead.secret.drawPile.forEach((c) => allIds.add(c.id));
      expect(allIds.size + jacksDead.secret.discardPile.length).toBe(104);

      const afterDeadSwap = await applyPlayerAction({
        publicState: jacksDead.publicState,
        secret: jacksDead.secret,
        playerHand: seat1Hand,
        actingUid: seat1,
        action: { type: 'SWAP_DEAD', cardId: asCard.id },
      });
      expect(afterDeadSwap.nextPublic.deadSwappedThisTurn).toBe(true);

      // 2. near-sequence
      const nearSeq = await buildSoloPreset('near-sequence', teamCount);
      const seqCard = nearSeq.handsByUid[seat1].find((c) => c.code === '9D')!;
      const afterSeq = await applyPlayerAction({
        publicState: nearSeq.publicState,
        secret: nearSeq.secret,
        playerHand: nearSeq.handsByUid[seat1],
        actingUid: seat1,
        action: { type: 'PLAY_CARD', cardId: seqCard.id, target: { row: 0, col: 4 } },
      });
      expect(afterSeq.newSequences).toHaveLength(1);
      expect(afterSeq.nextPublic.scores.blue).toBe(1);
      expect(afterSeq.nextPublic.chips[coordKey({ row: 0, col: 4 })].locked).toBe(true);

      // 3. near-win
      const nearWin = await buildSoloPreset('near-win', teamCount);
      const target = teamCount === 2 ? { row: 9, col: 4 } : { row: 0, col: 4 };
      const winCode = teamCount === 2 ? '6S' : '9D';
      const winCard = nearWin.handsByUid[seat1].find((c) => c.code === winCode)!;
      const afterWin = await applyPlayerAction({
        publicState: nearWin.publicState,
        secret: nearWin.secret,
        playerHand: nearWin.handsByUid[seat1],
        actingUid: seat1,
        action: { type: 'PLAY_CARD', cardId: winCard.id, target },
      });
      expect(afterWin.nextPublic.status).toBe('finished');
      expect(afterWin.nextPublic.winnerTeam).toBe('blue');
    }
  });
});
