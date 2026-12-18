import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseBotAction, getLegalTargets } from '../../src/engine';
import { createLocalBroadcastTransport } from '../../src/transport';
import type { CardInstance, PublicGameState } from '../../src/types/game';

describe('LocalBroadcastTransport', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('supports create, join, team lock on start, full play to victory, banter, reconnect, and rematch', async () => {
    const host = createLocalBroadcastTransport({ uid: 'host-u1' });
    const guest = createLocalBroadcastTransport({ uid: 'guest-u2' });

    const { roomCode } = await host.createRoom({
      hostName: 'Host',
      hostAvatar: 'crown',
      config: {
        teamCount: 2,
        maxPlayers: 4,
        turnTimerSec: 0,
        seriesLength: 3,
        sequencesToWin: 2,
      },
    });

    let hostPublic = null as PublicGameState | null;
    let hostHand: CardInstance[] = [];
    let guestPublic = null as PublicGameState | null;
    let guestHand: CardInstance[] = [];

    const unsubHost = host.subscribeRoom(roomCode, {
      onPublicState: (s) => {
        hostPublic = s;
      },
      onPrivateHand: (h) => {
        hostHand = h;
      },
    });

    await guest.joinRoom({
      roomCode,
      name: 'Guest',
      avatar: 'owl',
    });

    const unsubGuest = guest.subscribeRoom(roomCode, {
      onPublicState: (s) => {
        guestPublic = s;
      },
      onPrivateHand: (h) => {
        guestHand = h;
      },
    });

    expect(hostPublic?.status).toBe('lobby');
    expect(guestPublic?.seatOrder).toHaveLength(2);
    expect(guestPublic?.players['guest-u2']?.team).toBe('green');

    await host.updateLobbyConfig(roomCode, { maxPlayers: 2, seriesLength: 3 });
    expect(guestPublic?.config.maxPlayers).toBe(2);

    await host.startGame(roomCode);
    expect(hostPublic?.status).toBe('playing');
    expect(guestPublic?.status).toBe('playing');
    expect(hostHand).toHaveLength(7);
    expect(guestHand).toHaveLength(7);

    // Teams cannot be changed after game starts
    await expect(guest.selectTeamAndSeat(roomCode, 'guest-u2', 'blue')).rejects.toThrow();

    // Send bounded banter (>12 entries should remain capped at 12)
    for (let i = 0; i < 14; i += 1) {
      await guest.sendBanter(roomCode, { kind: 'emoji', content: '🔥' });
    }
    expect(Object.keys(hostPublic!.reactions).length).toBeLessThanOrEqual(12);

    // Mid-game spectator joins cleanly without altering player seats
    const spectator = createLocalBroadcastTransport({ uid: 'spec-u3' });
    await spectator.joinRoom({ roomCode, name: 'Watcher', avatar: 'detective' });
    expect(hostPublic!.spectators['spec-u3']).toBeDefined();
    expect(Object.keys(hostPublic!.players)).toHaveLength(2);

    // Refresh / reconnect by guest reclaims existing seat
    const guestReconnected = createLocalBroadcastTransport({ uid: 'guest-u2' });
    await guestReconnected.joinRoom({ roomCode, name: 'Guest', avatar: 'owl' });
    expect(Object.keys(hostPublic!.players)).toHaveLength(2);
    expect(hostPublic!.players['guest-u2']?.connected).toBe(true);

    // Play legal actions until one team completes 2 sequences and wins
    let guard = 0;
    while (hostPublic!.status === 'playing' && guard < 180) {
      guard += 1;
      const activeUid = hostPublic!.seatOrder[hostPublic!.currentSeatIndex];
      const activeTransport = activeUid === 'host-u1' ? host : guest;
      const activeHand = activeUid === 'host-u1' ? hostHand : guestHand;
      const team = hostPublic!.players[activeUid].team;

      const action =
        chooseBotAction(hostPublic!, activeHand, activeUid, 'shark') ??
        (() => {
          for (const card of activeHand) {
            const targets = getLegalTargets(card.code, team, hostPublic!.chips);
            if (targets.length > 0) {
              return { type: 'PLAY_CARD' as const, cardId: card.id, target: targets[0] };
            }
          }
          return null;
        })();

      expect(action).not.toBeNull();
      await activeTransport.submitGameAction(roomCode, action!);
    }

    expect(hostPublic!.status).toBe('finished');
    expect(hostPublic!.winnerTeam).not.toBeNull();
    expect(hostPublic!.series.gamesPlayed).toBe(1);
    expect(guestPublic!.status).toBe('finished');

    // Host triggers instant rematch for game 2 of Best-of-3 series
    await host.rematch(roomCode);
    expect(hostPublic!.status).toBe('playing');
    expect(guestPublic!.status).toBe('playing');
    expect(Object.keys(hostPublic!.chips)).toHaveLength(0);
    expect(hostPublic!.lockedSequences).toHaveLength(0);
    expect(hostPublic!.series.gamesPlayed).toBe(1);
    expect(hostHand).toHaveLength(7);
    expect(guestHand).toHaveLength(7);

    unsubHost();
    unsubGuest();
  });

  it('runs AI bots automatically on the host tab', async () => {
    const host = createLocalBroadcastTransport({ uid: 'bot-host' });

    const { roomCode } = await host.createRoom({
      hostName: 'Human',
      hostAvatar: 'fox',
      config: {
        teamCount: 2,
        maxPlayers: 2,
        turnTimerSec: 0,
        seriesLength: 0,
        sequencesToWin: 2,
      },
    });

    let state = null as PublicGameState | null;
    let hand: CardInstance[] = [];
    const unsub = host.subscribeRoom(roomCode, {
      onPublicState: (s) => {
        state = s;
      },
      onPrivateHand: (h) => {
        hand = h;
      },
    });

    await host.addBot(roomCode, 'green', 'tactical');
    await host.startGame(roomCode);
    expect(state?.status).toBe('playing');

    // Game 1 starter is randomized; if the bot starts first, wait for it to finish Turn 1
    if (state!.seatOrder[state!.currentSeatIndex] !== 'bot-host') {
      await vi.waitFor(
        () => {
          expect(state!.seatOrder[state!.currentSeatIndex]).toBe('bot-host');
        },
        { timeout: 2500 },
      );
    }

    const turnBeforeHost = state!.turnNumber;
    const playable = hand.find((c) => getLegalTargets(c.code, 'blue', state!.chips).length > 0)!;
    const target = getLegalTargets(playable.code, 'blue', state!.chips)[0];
    await host.submitGameAction(roomCode, {
      type: 'PLAY_CARD',
      cardId: playable.id,
      target,
    });

    expect(state!.turnNumber).toBe(turnBeforeHost + 1);
    const botUid = state!.seatOrder[state!.currentSeatIndex];
    expect(state!.players[botUid]?.isBot).toBe(true);

    await vi.waitFor(
      () => {
        expect(state!.turnNumber).toBe(turnBeforeHost + 2);
        expect(state!.seatOrder[state!.currentSeatIndex]).toBe('bot-host');
      },
      { timeout: 2500 },
    );

    unsub();
  });
});
