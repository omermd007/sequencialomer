import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => {
  const callOrder: string[] = [];
  const store = new Map<string, unknown>();
  const listeners = new Map<string, Set<(snap: { exists: () => boolean; val: () => unknown }) => void>>();
  const mockAuth = {
    currentUser: null as { uid: string } | null,
    authStateReady: vi.fn(async () => {}),
  };

  return {
    callOrder,
    store,
    listeners,
    mockAuth,
    emit(path: string, val: unknown) {
      store.set(path, val);
      const set = listeners.get(path);
      if (set) {
        const snap = {
          exists: () => val !== undefined && val !== null,
          val: () => val ?? null,
        };
        for (const cb of set) {
          cb(snap);
        }
      }
    },
    forceWebSockets: vi.fn(() => {
      callOrder.push('forceWebSockets');
    }),
    getDatabase: vi.fn(() => {
      callOrder.push('getDatabase');
      return { type: 'database' };
    }),
    goOffline: vi.fn(),
    goOnline: vi.fn(),
    initializeAuth: vi.fn(() => mockAuth),
    getAuth: vi.fn(() => mockAuth),
    signInAnonymously: vi.fn(async () => {
      mockAuth.currentUser = { uid: 'fb-user-1' };
      return { user: { uid: 'fb-user-1' } };
    }),
    setPersistence: vi.fn(async () => {}),
    set: vi.fn(async (reference: { path: string }, value: unknown) => {
      store.set(reference.path, value);
    }),
    get: vi.fn(async (reference: { path: string }) => {
      const val = store.get(reference.path);
      return {
        exists: () => val !== undefined && val !== null,
        val: () => val ?? null,
      };
    }),
    update: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    runTransaction: vi.fn(async () => ({ committed: true })),
    onValue: vi.fn(
      (
        reference: { path: string },
        cb: (snap: { exists: () => boolean; val: () => unknown }) => void,
      ) => {
        let set = listeners.get(reference.path);
        if (!set) {
          set = new Set();
          listeners.set(reference.path, set);
        }
        set.add(cb);
        const existing = store.get(reference.path);
        if (existing !== undefined) {
          cb({
            exists: () => existing !== null,
            val: () => existing,
          });
        }
        return () => {
          set?.delete(cb);
        };
      },
    ),
  };
});

vi.mock('firebase/app', () => ({
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({ name: '[DEFAULT]' })),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase/auth', () => ({
  browserLocalPersistence: { type: 'LOCAL' },
  browserSessionPersistence: { type: 'SESSION' },
  indexedDBLocalPersistence: { type: 'INDEXEDDB' },
  inMemoryPersistence: { type: 'MEMORY' },
  initializeAuth: mockState.initializeAuth,
  getAuth: mockState.getAuth,
  setPersistence: mockState.setPersistence,
  signInAnonymously: mockState.signInAnonymously,
}));

vi.mock('firebase/database', () => ({
  forceWebSockets: mockState.forceWebSockets,
  getDatabase: mockState.getDatabase,
  goOffline: mockState.goOffline,
  goOnline: mockState.goOnline,
  ref: vi.fn((_db: unknown, path = '') => ({ path })),
  get: mockState.get,
  set: mockState.set,
  update: mockState.update,
  remove: mockState.remove,
  runTransaction: mockState.runTransaction,
  onValue: mockState.onValue,
  onDisconnect: vi.fn(() => ({
    set: vi.fn(async () => {}),
    cancel: vi.fn(async () => {}),
  })),
  serverTimestamp: vi.fn(() => 1700000000000),
}));

describe('FirebaseClient & FirebaseTransport integration', () => {
  beforeEach(() => {
    vi.resetModules();
    mockState.callOrder.length = 0;
    mockState.store.clear();
    mockState.listeners.clear();
    mockState.mockAuth.currentUser = null;
    vi.clearAllMocks();

    vi.stubEnv('VITE_FIREBASE_API_KEY', 'key-123');
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', 'https://seq-test-default-rtdb.firebaseio.com');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'seq-test');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('calls forceWebSockets() before getDatabase(), deduplicates ensureAuth(), and enriches action commits', async () => {
    const { ensureAuth, createFirebaseTransport } = await import('../../src/transport');

    // Concurrent ensureAuth() calls share a single signInAnonymously call
    const [uidA, uidB] = await Promise.all([ensureAuth(), ensureAuth()]);
    expect(uidA).toBe('fb-user-1');
    expect(uidB).toBe('fb-user-1');
    expect(mockState.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(mockState.initializeAuth).toHaveBeenCalledTimes(1);

    const transport = createFirebaseTransport();
    expect(transport.mode).toBe('firebase');

    const { roomCode, uid } = await transport.createRoom({
      hostName: 'Omer',
      hostAvatar: 'crown',
      config: {
        teamCount: 2,
        maxPlayers: 4,
        turnTimerSec: 45,
        seriesLength: 3,
        sequencesToWin: 2,
      },
    });

    expect(uid).toBe('fb-user-1');
    expect(mockState.callOrder[0]).toBe('forceWebSockets');
    expect(mockState.callOrder[1]).toBe('getDatabase');

    // Seed private hand entry in RTDB store and submit action without cardCode/nonce
    mockState.store.set(`sequenceRooms/${roomCode}/hands/${uid}/c0_9D`, {
      id: 'c0_9D',
      code: '9D',
      nonce: 'secret-nonce-abc',
    });

    await transport.submitGameAction(roomCode, {
      type: 'PLAY_CARD',
      cardId: 'c0_9D',
      target: { row: 0, col: 4 },
    });

    const submitted = mockState.store.get(`sequenceRooms/${roomCode}/actions/${uid}`) as {
      action: { cardId: string; cardCode?: string; nonce?: string; target: { row: number; col: number } };
    };
    expect(submitted.action).toEqual({
      type: 'PLAY_CARD',
      cardId: 'c0_9D',
      cardCode: '9D',
      nonce: 'secret-nonce-abc',
      target: { row: 0, col: 4 },
    });
  });

  it('does not trigger host migration when host is a connected spectator, and migrates when host disconnects', async () => {
    vi.useFakeTimers();
    const { ensureAuth, createFirebaseTransport } = await import('../../src/transport');
    await ensureAuth();

    const transport = createFirebaseTransport();
    const roomCode = 'SPEC99';

    const unsub = transport.subscribeRoom(roomCode, {
      onPublicState: () => {},
      onPrivateHand: () => {},
    });

    await vi.advanceTimersByTimeAsync(0);

    // Host switched to spectator and is online: no migration should fire
    mockState.emit(`sequenceRooms/${roomCode}/public`, {
      roomCode,
      status: 'lobby',
      hostUid: 'host-spectator',
      createdAt: 1000,
      config: {
        teamCount: 2,
        maxPlayers: 4,
        turnTimerSec: 45,
        seriesLength: 0,
        sequencesToWin: 2,
      },
      players: {
        'fb-user-1': {
          uid: 'fb-user-1',
          name: 'Player 1',
          avatar: 'fox',
          team: 'blue',
          seatIndex: 0,
          handCount: 0,
          connected: true,
          lastSeen: 1000,
          isBot: false,
        },
      },
      seatOrder: ['fb-user-1'],
      spectators: {
        'host-spectator': {
          uid: 'host-spectator',
          name: 'Host Watcher',
          avatar: 'crown',
          connected: true,
        },
      },
    });

    await vi.advanceTimersByTimeAsync(7000);
    expect(mockState.runTransaction).not.toHaveBeenCalled();

    // Now spectator-host disconnects: connected player claims host after 5s
    mockState.emit(`sequenceRooms/${roomCode}/public`, {
      roomCode,
      status: 'lobby',
      hostUid: 'host-spectator',
      createdAt: 1000,
      config: {
        teamCount: 2,
        maxPlayers: 4,
        turnTimerSec: 45,
        seriesLength: 0,
        sequencesToWin: 2,
      },
      players: {
        'fb-user-1': {
          uid: 'fb-user-1',
          name: 'Player 1',
          avatar: 'fox',
          team: 'blue',
          seatIndex: 0,
          handCount: 0,
          connected: true,
          lastSeen: 1000,
          isBot: false,
        },
      },
      seatOrder: ['fb-user-1'],
      spectators: {
        'host-spectator': {
          uid: 'host-spectator',
          name: 'Host Watcher',
          avatar: 'crown',
          connected: false,
        },
      },
    });

    await vi.advanceTimersByTimeAsync(5200);
    expect(mockState.runTransaction).toHaveBeenCalledTimes(1);

    unsub();
  });
});
