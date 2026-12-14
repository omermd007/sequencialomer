import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import {
  applyPlayerAction,
  buildAlternatingSeatOrder,
  chooseBotAction,
  csprngInt,
  dealNewMatch,
  findNextActiveSeatIndex,
  generateRoomCode,
  getSequencesToWin,
  normalizePublicState,
} from '../engine';
import type {
  BanterEvent,
  BotDifficulty,
  CardCode,
  CardInstance,
  GameActionInput,
  PlayerSeat,
  PublicGameState,
  RoomConfig,
  SecretDealerState,
  TeamId,
} from '../types/game';
import type {
  BanterInput,
  CreateRoomInput,
  JoinRoomInput,
  ProfilePatch,
  RoomSubscriptionCallbacks,
  RoomTransport,
} from '../types/transport';
import {
  ensureAuth,
  getCurrentAuthUid,
  getRtdb,
  withDbTimeout,
} from './firebaseClient';

const DB_TIMEOUT_MS = 12000;
const BOT_DELAY_MS = 750;
const HOST_MIGRATION_BASE_MS = 5000;
const HOST_MIGRATION_STAGGER_MS = 1500;
const SHOT_CLOCK_HOST_GRACE_MS = 1500;
const MAX_REACTIONS = 12;

type StoredSecretState = SecretDealerState & {
  botHands: Record<string, Record<string, CardInstance>>;
};

type ActionQueueEntry = {
  action: GameActionInput;
  submittedAt?: number;
};

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function toCardInstanceArray(raw: unknown): CardInstance[] {
  if (!raw) {
    return [];
  }
  if (Array.isArray(raw)) {
    return raw.filter((c): c is CardInstance => Boolean(c && c.id && c.code));
  }
  if (typeof raw === 'object') {
    return Object.values(raw as Record<string, CardInstance>)
      .filter((c): c is CardInstance => Boolean(c && c.id && c.code))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
  return [];
}

function normalizeSecretState(raw: unknown): StoredSecretState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const drawPile = Array.isArray(obj.drawPile)
    ? (obj.drawPile as CardInstance[])
    : obj.drawPile && typeof obj.drawPile === 'object'
      ? Object.entries(obj.drawPile as Record<string, CardInstance>)
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([, v]) => v)
      : [];

  const discardPile = Array.isArray(obj.discardPile)
    ? (obj.discardPile as CardCode[])
    : obj.discardPile && typeof obj.discardPile === 'object'
      ? Object.entries(obj.discardPile as Record<string, CardCode>)
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([, v]) => v)
      : [];

  const commits: Record<string, Record<string, string>> = {};
  if (obj.commits && typeof obj.commits === 'object') {
    for (const [uid, map] of Object.entries(obj.commits as Record<string, unknown>)) {
      if (map && typeof map === 'object') {
        commits[uid] = { ...(map as Record<string, string>) };
      }
    }
  }

  const botHands: Record<string, Record<string, CardInstance>> = {};
  if (obj.botHands && typeof obj.botHands === 'object') {
    for (const [botUid, handRaw] of Object.entries(obj.botHands as Record<string, unknown>)) {
      if (Array.isArray(handRaw)) {
        const map: Record<string, CardInstance> = {};
        for (const c of handRaw as CardInstance[]) {
          if (c?.id) {
            map[c.id] = c;
          }
        }
        botHands[botUid] = map;
      } else if (handRaw && typeof handRaw === 'object') {
        botHands[botUid] = { ...(handRaw as Record<string, CardInstance>) };
      }
    }
  }

  return {
    drawPile,
    discardPile,
    commits,
    botHands,
  };
}

function toCleanSecret(stored: StoredSecretState): SecretDealerState {
  return {
    drawPile: stored.drawPile,
    discardPile: stored.discardPile,
    commits: stored.commits,
  };
}

function pickBalancedTeam(players: Record<string, PlayerSeat>, teamCount: 2 | 3): TeamId {
  const teams: TeamId[] = teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green'];
  const counts: Record<TeamId, number> = { blue: 0, red: 0, green: 0 };
  for (const seat of Object.values(players)) {
    counts[seat.team] = (counts[seat.team] ?? 0) + 1;
  }
  return teams.reduce((best, team) => (counts[team] < counts[best] ? team : best), teams[0]);
}

function hasBalancedTeams(players: Record<string, PlayerSeat>, teamCount: 2 | 3): boolean {
  const required: TeamId[] = teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green'];
  const counts: Record<TeamId, number> = { blue: 0, red: 0, green: 0 };
  for (const seat of Object.values(players)) {
    counts[seat.team] = (counts[seat.team] ?? 0) + 1;
  }
  return required.every((team) => counts[team] >= 1);
}

function getConnectedHumanCandidates(state: PublicGameState): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const uid of state.seatOrder) {
    const seat = state.players[uid];
    if (seat && !seat.isBot && seat.connected && !seen.has(uid)) {
      seen.add(uid);
      ordered.push(uid);
    }
  }

  for (const seat of Object.values(state.players)) {
    if (!seat.isBot && seat.connected && !seen.has(seat.uid)) {
      seen.add(seat.uid);
      ordered.push(seat.uid);
    }
  }

  return ordered;
}

function buildPublicMatchUpdateFields(
  nextPublic: PublicGameState,
  actingUid: string,
): Record<string, unknown> {
  return {
    'public/status': nextPublic.status,
    'public/chips': nextPublic.chips,
    'public/lockedSequences': nextPublic.lockedSequences,
    'public/currentSeatIndex': nextPublic.currentSeatIndex,
    'public/turnNumber': nextPublic.turnNumber,
    'public/turnStartedAt': nextPublic.turnStartedAt,
    'public/turnDeadlineAt': nextPublic.turnDeadlineAt,
    'public/deadSwappedThisTurn': nextPublic.deadSwappedThisTurn,
    'public/drawPileCount': nextPublic.drawPileCount,
    'public/discardPileCount': nextPublic.discardPileCount,
    'public/discardTop': nextPublic.discardTop,
    'public/scores': nextPublic.scores,
    'public/winnerTeam': nextPublic.winnerTeam,
    'public/awards': nextPublic.awards,
    'public/lastMove': nextPublic.lastMove,
    'public/moveHistory': nextPublic.moveHistory,
    'public/series': nextPublic.series,
    [`public/players/${actingUid}/handCount`]: nextPublic.players[actingUid]?.handCount ?? 0,
  };
}

function handArrayToMap(cards: readonly CardInstance[]): Record<string, CardInstance> {
  const map: Record<string, CardInstance> = {};
  for (const card of cards) {
    map[card.id] = card;
  }
  return map;
}

export function createFirebaseTransport(): RoomTransport {
  const cachedPublicByRoom = new Map<string, PublicGameState>();
  const cachedHandsByRoom = new Map<string, CardInstance[]>();
  let botCounter = 0;

  async function fetchPublicState(code: string): Promise<PublicGameState> {
    const db = getRtdb();
    const snap = await withDbTimeout(
      get(ref(db, `sequenceRooms/${code}/public`)),
      `readPublic(${code})`,
      DB_TIMEOUT_MS,
    );
    if (!snap.exists()) {
      throw new Error(`Room "${code}" not found.`);
    }
    const normalized = normalizePublicState(snap.val());
    if (!normalized) {
      throw new Error(`Room "${code}" has invalid state.`);
    }
    cachedPublicByRoom.set(code, normalized);
    return normalized;
  }

  async function createRoom(input: CreateRoomInput): Promise<{ roomCode: string; uid: string }> {
    const uid = await ensureAuth();
    const db = getRtdb();

    let code = generateRoomCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await withDbTimeout(
        get(ref(db, `sequenceRooms/${code}/public`)),
        'checkRoomCode',
        DB_TIMEOUT_MS,
      );
      if (!existing.exists()) {
        break;
      }
      code = generateRoomCode();
    }

    const now = Date.now();
    const config: RoomConfig = {
      ...input.config,
      sequencesToWin: input.config.sequencesToWin ?? getSequencesToWin(input.config.teamCount),
    };

    const hostSeat: PlayerSeat = {
      uid,
      name: input.hostName.trim() || 'Host',
      avatar: input.hostAvatar,
      team: 'blue',
      seatIndex: 0,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    };

    const initialPublic: PublicGameState = {
      roomCode: code,
      status: 'lobby',
      hostUid: uid,
      createdAt: now,
      config,
      players: { [uid]: hostSeat },
      seatOrder: [uid],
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

    await withDbTimeout(
      set(ref(db, `sequenceRooms/${code}/public`), stripUndefined(initialPublic)),
      `createRoom(${code})`,
      DB_TIMEOUT_MS,
    );

    cachedPublicByRoom.set(code, initialPublic);
    return { roomCode: code, uid };
  }

  async function joinRoom(input: JoinRoomInput): Promise<void> {
    const uid = await ensureAuth();
    const code = input.roomCode.trim().toUpperCase();
    const db = getRtdb();
    const state = await fetchPublicState(code);

    const existingSeat = state.players[uid];
    if (existingSeat && !input.asSpectator) {
      const patch: Record<string, unknown> = {
        connected: true,
        lastSeen: serverTimestamp(),
      };
      if (state.status === 'lobby') {
        patch.name = input.name.trim() || existingSeat.name;
        patch.avatar = input.avatar;
      }
      await withDbTimeout(
        update(ref(db, `sequenceRooms/${code}/public/players/${uid}`), patch),
        `reconnectSeat(${code})`,
        DB_TIMEOUT_MS,
      );
      return;
    }

    if (state.status !== 'lobby' || input.asSpectator) {
      const spectator = {
        uid,
        name: input.name.trim() || 'Spectator',
        avatar: input.avatar,
        connected: true,
      };
      if (state.status === 'lobby' && state.players[uid]) {
        const nextPlayers = { ...state.players };
        delete nextPlayers[uid];
        const nextSeatOrder = buildAlternatingSeatOrder(
          nextPlayers,
          state.config.teamCount,
          state.series.startingSeatOffset,
        );
        await withDbTimeout(
          update(ref(db, `sequenceRooms/${code}/public`), {
            [`players/${uid}`]: null,
            [`spectators/${uid}`]: spectator,
            seatOrder: nextSeatOrder,
          }),
          `switchToSpectator(${code})`,
          DB_TIMEOUT_MS,
        );
        return;
      }

      await withDbTimeout(
        set(ref(db, `sequenceRooms/${code}/public/spectators/${uid}`), spectator),
        `joinSpectator(${code})`,
        DB_TIMEOUT_MS,
      );
      return;
    }

    if (Object.keys(state.players).length >= state.config.maxPlayers) {
      throw new Error('Room is full.');
    }

    const team = pickBalancedTeam(state.players, state.config.teamCount);
    const newSeat: PlayerSeat = {
      uid,
      name: input.name.trim() || 'Player',
      avatar: input.avatar,
      team,
      seatIndex: Object.keys(state.players).length,
      handCount: 0,
      connected: true,
      lastSeen: Date.now(),
      isBot: false,
    };

    const nextPlayers: Record<string, PlayerSeat> = {
      ...state.players,
      [uid]: newSeat,
    };
    const nextSeatOrder = buildAlternatingSeatOrder(
      nextPlayers,
      state.config.teamCount,
      state.series.startingSeatOffset,
    );

    const updates: Record<string, unknown> = {
      [`players/${uid}`]: stripUndefined({
        ...newSeat,
        lastSeen: serverTimestamp(),
      }),
      seatOrder: nextSeatOrder,
    };
    if (state.spectators[uid]) {
      updates[`spectators/${uid}`] = null;
    }

    await withDbTimeout(
      update(ref(db, `sequenceRooms/${code}/public`), updates),
      `joinRoom(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  function subscribeRoom(roomCode: string, callbacks: RoomSubscriptionCallbacks): () => void {
    const code = roomCode.trim().toUpperCase();
    let unsubscribed = false;

    let myUid: string | null = null;
    let latestPublic: PublicGameState | null = null;
    let latestHand: CardInstance[] = [];
    let latestSecret: StoredSecretState | null = null;
    let secretLoaded = false;
    let latestActions: Record<string, ActionQueueEntry> | null = null;

    let isProcessingActions = false;
    let pendingActionRescan = false;
    let isConnectedToRtdb = false;
    let presenceKind: 'player' | 'spectator' | null = null;

    let botTimer: ReturnType<typeof setTimeout> | null = null;
    let hostClockTimer: ReturnType<typeof setTimeout> | null = null;
    let selfClockTimer: ReturnType<typeof setTimeout> | null = null;
    let hostMigrationTimer: ReturnType<typeof setTimeout> | null = null;
    let hostMigrationTarget: string | null = null;
    let hostRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let hostDealerActive = false;

    const rootUnsubs: Array<() => void> = [];
    const hostUnsubs: Array<() => void> = [];
    const activeDisconnectHandles: Array<ReturnType<typeof onDisconnect>> = [];

    function clearTimer(timer: ReturnType<typeof setTimeout> | null): null {
      if (timer !== null) {
        clearTimeout(timer);
      }
      return null;
    }

    function clearHostWatchdogs(): void {
      botTimer = clearTimer(botTimer);
      hostClockTimer = clearTimer(hostClockTimer);
    }

    function teardownHostDealer(): void {
      hostRetryTimer = clearTimer(hostRetryTimer);
      if (!hostDealerActive) {
        return;
      }
      hostDealerActive = false;
      clearHostWatchdogs();
      while (hostUnsubs.length > 0) {
        const unsub = hostUnsubs.pop();
        unsub?.();
      }
      latestSecret = null;
      secretLoaded = false;
      latestActions = null;
    }

    function cancelDisconnectHandles(): void {
      while (activeDisconnectHandles.length > 0) {
        const handle = activeDisconnectHandles.pop();
        void handle?.cancel().catch(() => {});
      }
    }

    function syncPresenceHooks(): void {
      if (unsubscribed || !myUid || !isConnectedToRtdb || !latestPublic) {
        return;
      }
      const db = getRtdb();
      const nextKind: 'player' | 'spectator' | null = latestPublic.players[myUid]
        ? 'player'
        : latestPublic.spectators[myUid]
          ? 'spectator'
          : null;

      if (!nextKind) {
        return;
      }

      if (presenceKind !== nextKind) {
        cancelDisconnectHandles();
        presenceKind = nextKind;

        if (nextKind === 'player') {
          const connRef = ref(db, `sequenceRooms/${code}/public/players/${myUid}/connected`);
          const seenRef = ref(db, `sequenceRooms/${code}/public/players/${myUid}/lastSeen`);
          const dConn = onDisconnect(connRef);
          const dSeen = onDisconnect(seenRef);
          activeDisconnectHandles.push(dConn, dSeen);
          void dConn.set(false).catch(() => {});
          void dSeen.set(serverTimestamp()).catch(() => {});
          void update(ref(db, `sequenceRooms/${code}/public/players/${myUid}`), {
            connected: true,
            lastSeen: serverTimestamp(),
          }).catch(() => {});
        } else {
          const specConnRef = ref(db, `sequenceRooms/${code}/public/spectators/${myUid}/connected`);
          const dSpec = onDisconnect(specConnRef);
          activeDisconnectHandles.push(dSpec);
          void dSpec.set(false).catch(() => {});
          void set(specConnRef, true).catch(() => {});
        }
      }
    }

    async function pruneReactionsIfNeeded(state: PublicGameState): Promise<void> {
      if (!myUid || state.hostUid !== myUid) {
        return;
      }
      const entries = Object.entries(state.reactions);
      if (entries.length <= MAX_REACTIONS) {
        return;
      }
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      const toRemove = entries.slice(0, entries.length - MAX_REACTIONS);
      const db = getRtdb();
      const updates: Record<string, null> = {};
      for (const [id] of toRemove) {
        updates[`reactions/${id}`] = null;
      }
      await update(ref(db, `sequenceRooms/${code}/public`), updates).catch(() => {});
    }

    async function advanceExpiredTurnAsHost(expectedUid: string, expectedTurn: number): Promise<void> {
      if (unsubscribed || !myUid || !latestPublic) {
        return;
      }
      if (latestPublic.hostUid !== myUid || latestPublic.status !== 'playing') {
        return;
      }
      const currentUid = latestPublic.seatOrder[latestPublic.currentSeatIndex];
      if (currentUid !== expectedUid || latestPublic.turnNumber !== expectedTurn) {
        return;
      }

      const db = getRtdb();
      const now = Date.now();
      const nextActive = findNextActiveSeatIndex(
        latestPublic.seatOrder,
        latestPublic.players,
        latestPublic.currentSeatIndex,
      );
      if (nextActive === -1) {
        await withDbTimeout(
          update(ref(db, `sequenceRooms/${code}/public`), {
            status: 'finished',
            turnDeadlineAt: null,
          }),
          `finishEmptyHands(${code})`,
          DB_TIMEOUT_MS,
        ).catch(() => {});
        return;
      }
      const nextSeatIndex = nextActive;
      const nextDeadline =
        latestPublic.config.turnTimerSec > 0
          ? now + latestPublic.config.turnTimerSec * 1000
          : null;

      await withDbTimeout(
        update(ref(db, `sequenceRooms/${code}/public`), {
          currentSeatIndex: nextSeatIndex,
          turnNumber: latestPublic.turnNumber + 1,
          turnStartedAt: now,
          turnDeadlineAt: nextDeadline,
          deadSwappedThisTurn: false,
        }),
        `skipExpiredTurn(${code})`,
        DB_TIMEOUT_MS,
      ).catch(() => {});
    }

    async function executeBotTurn(botUid: string, expectedTurn: number): Promise<void> {
      if (unsubscribed || !myUid || !latestPublic || !latestSecret || !secretLoaded) {
        return;
      }
      if (latestPublic.hostUid !== myUid || latestPublic.status !== 'playing') {
        return;
      }
      const currentUid = latestPublic.seatOrder[latestPublic.currentSeatIndex];
      if (currentUid !== botUid || latestPublic.turnNumber !== expectedTurn) {
        return;
      }
      const botSeat = latestPublic.players[botUid];
      if (!botSeat?.isBot) {
        return;
      }

      const botHand = Object.values(latestSecret.botHands[botUid] ?? {});
      const action = chooseBotAction(
        latestPublic,
        botHand,
        botUid,
        botSeat.botDifficulty ?? 'tactical',
      );

      if (!action) {
        await advanceExpiredTurnAsHost(botUid, expectedTurn);
        return;
      }

      try {
        const res = await applyPlayerAction({
          publicState: latestPublic,
          secret: toCleanSecret(latestSecret),
          playerHand: botHand,
          actingUid: botUid,
          action,
          nowMs: Date.now(),
        });

        const db = getRtdb();
        const updates: Record<string, unknown> = {
          ...buildPublicMatchUpdateFields(res.nextPublic, botUid),
          'secret/drawPile': res.nextSecret.drawPile,
          'secret/discardPile': res.nextSecret.discardPile,
          [`secret/commits/${botUid}`]: res.nextSecret.commits[botUid] ?? null,
          [`secret/botHands/${botUid}/${res.removedCardId}`]: null,
        };
        if (res.drawnCard) {
          updates[`secret/botHands/${botUid}/${res.drawnCard.id}`] = res.drawnCard;
        }

        await withDbTimeout(
          update(ref(db, `sequenceRooms/${code}`), stripUndefined(updates)),
          `botTurn(${code})`,
          DB_TIMEOUT_MS,
        );

        latestPublic = res.nextPublic;
        const nextBotHandMap = { ...(latestSecret.botHands[botUid] ?? {}) };
        delete nextBotHandMap[res.removedCardId];
        if (res.drawnCard) {
          nextBotHandMap[res.drawnCard.id] = res.drawnCard;
        }
        latestSecret = {
          ...res.nextSecret,
          botHands: {
            ...latestSecret.botHands,
            [botUid]: nextBotHandMap,
          },
        };
      } catch (err) {
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
        await advanceExpiredTurnAsHost(botUid, expectedTurn);
      }
    }

    function scheduleHostWatchdogs(): void {
      clearHostWatchdogs();
      if (
        unsubscribed ||
        !myUid ||
        !latestPublic ||
        latestPublic.hostUid !== myUid ||
        latestPublic.status !== 'playing'
      ) {
        return;
      }

      const activeUid = latestPublic.seatOrder[latestPublic.currentSeatIndex];
      if (!activeUid) {
        return;
      }
      const activeSeat = latestPublic.players[activeUid];
      const expectedTurn = latestPublic.turnNumber;

      if (activeSeat?.isBot) {
        if (!secretLoaded) {
          return;
        }
        botTimer = setTimeout(() => {
          botTimer = null;
          void executeBotTurn(activeUid, expectedTurn);
        }, BOT_DELAY_MS);
        return;
      }

      if (latestPublic.turnDeadlineAt !== null) {
        const delayMs = Math.max(
          200,
          latestPublic.turnDeadlineAt - Date.now() + SHOT_CLOCK_HOST_GRACE_MS,
        );
        hostClockTimer = setTimeout(() => {
          hostClockTimer = null;
          void advanceExpiredTurnAsHost(activeUid, expectedTurn);
        }, delayMs);
      }
    }

    function scheduleSelfShotClock(): void {
      selfClockTimer = clearTimer(selfClockTimer);
      if (unsubscribed || !myUid || !latestPublic || latestPublic.status !== 'playing') {
        return;
      }
      const activeUid = latestPublic.seatOrder[latestPublic.currentSeatIndex];
      if (activeUid !== myUid || latestPublic.turnDeadlineAt === null) {
        return;
      }
      const expectedTurn = latestPublic.turnNumber;
      const delayMs = Math.max(50, latestPublic.turnDeadlineAt - Date.now());
      selfClockTimer = setTimeout(() => {
        selfClockTimer = null;
        if (
          unsubscribed ||
          !myUid ||
          !latestPublic ||
          latestPublic.status !== 'playing' ||
          latestPublic.seatOrder[latestPublic.currentSeatIndex] !== myUid ||
          latestPublic.turnNumber !== expectedTurn ||
          latestHand.length === 0
        ) {
          return;
        }
        const action = chooseBotAction(latestPublic, latestHand, myUid, 'casual');
        if (!action) {
          return;
        }
        void submitGameAction(code, action, myUid).catch(() => {});
      }, delayMs);
    }

    async function processQueuedActions(): Promise<void> {
      if (isProcessingActions) {
        pendingActionRescan = true;
        return;
      }
      isProcessingActions = true;
      try {
        do {
          pendingActionRescan = false;
          if (
            unsubscribed ||
            !myUid ||
            !latestPublic ||
            latestPublic.hostUid !== myUid ||
            latestPublic.status !== 'playing' ||
            !latestActions
          ) {
            break;
          }

          const db = getRtdb();
          if (!latestSecret || !secretLoaded) {
            try {
              const snap = await withDbTimeout(
                get(ref(db, `sequenceRooms/${code}/secret`)),
                `fetchSecret(${code})`,
                DB_TIMEOUT_MS,
              );
              latestSecret = normalizeSecretState(snap.val());
              secretLoaded = true;
            } catch (err) {
              callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
              break;
            }
          }

          const expectedUid = latestPublic.seatOrder[latestPublic.currentSeatIndex];

          // Clear out-of-turn or stale actions cleanly once match is playing
          for (const queuedUid of Object.keys(latestActions)) {
            if (queuedUid !== expectedUid) {
              delete latestActions[queuedUid];
              await remove(ref(db, `sequenceRooms/${code}/actions/${queuedUid}`)).catch(() => {});
            }
          }

          if (!expectedUid) {
            continue;
          }

          const entry = latestActions[expectedUid];
          if (!entry?.action) {
            continue;
          }

          delete latestActions[expectedUid];

          try {
            const res = await applyPlayerAction({
              publicState: latestPublic,
              secret: toCleanSecret(latestSecret),
              actingUid: expectedUid,
              action: entry.action,
              nowMs: Date.now(),
            });

            const updates: Record<string, unknown> = {
              ...buildPublicMatchUpdateFields(res.nextPublic, expectedUid),
              'secret/drawPile': res.nextSecret.drawPile,
              'secret/discardPile': res.nextSecret.discardPile,
              [`secret/commits/${expectedUid}`]: res.nextSecret.commits[expectedUid] ?? null,
              [`hands/${expectedUid}/${res.removedCardId}`]: null,
              [`actions/${expectedUid}`]: null,
            };
            if (res.drawnCard) {
              updates[`hands/${expectedUid}/${res.drawnCard.id}`] = res.drawnCard;
            }

            await withDbTimeout(
              update(ref(db, `sequenceRooms/${code}`), stripUndefined(updates)),
              `commitAction(${code})`,
              DB_TIMEOUT_MS,
            );

            latestPublic = res.nextPublic;
            latestSecret = {
              ...res.nextSecret,
              botHands: latestSecret.botHands,
            };
          } catch (err) {
            await remove(ref(db, `sequenceRooms/${code}/actions/${expectedUid}`)).catch(() => {});
            callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
          }
        } while (pendingActionRescan && !unsubscribed);
      } finally {
        isProcessingActions = false;
      }
    }

    function scheduleHostDealerRetry(): void {
      if (unsubscribed || hostRetryTimer !== null) {
        return;
      }
      teardownHostDealer();
      hostRetryTimer = setTimeout(() => {
        hostRetryTimer = null;
        if (!unsubscribed && myUid && latestPublic && latestPublic.hostUid === myUid) {
          ensureHostDealer();
        }
      }, 1500);
    }

    function ensureHostDealer(): void {
      if (hostDealerActive || unsubscribed || !myUid) {
        return;
      }
      hostDealerActive = true;
      const db = getRtdb();

      const unsubSecret = onValue(
        ref(db, `sequenceRooms/${code}/secret`),
        (snap) => {
          if (unsubscribed) {
            return;
          }
          latestSecret = normalizeSecretState(snap.val());
          secretLoaded = true;
          void processQueuedActions();
          scheduleHostWatchdogs();
        },
        (err) => {
          callbacks.onError?.(err);
          scheduleHostDealerRetry();
        },
      );
      hostUnsubs.push(unsubSecret);

      const unsubActions = onValue(
        ref(db, `sequenceRooms/${code}/actions`),
        (snap) => {
          if (unsubscribed) {
            return;
          }
          const raw = snap.val();
          latestActions =
            raw && typeof raw === 'object' ? { ...(raw as Record<string, ActionQueueEntry>) } : {};
          void processQueuedActions();
        },
        (err) => {
          callbacks.onError?.(err);
          scheduleHostDealerRetry();
        },
      );
      hostUnsubs.push(unsubActions);
    }

    function isHostOnline(state: PublicGameState): boolean {
      const hostSeat = state.players[state.hostUid];
      if (hostSeat) {
        return hostSeat.isBot || hostSeat.connected === true;
      }
      return state.spectators[state.hostUid]?.connected === true;
    }

    function evaluateHostMigration(state: PublicGameState): void {
      if (!myUid) {
        return;
      }
      if (state.hostUid === myUid) {
        hostMigrationTimer = clearTimer(hostMigrationTimer);
        hostMigrationTarget = null;
        ensureHostDealer();
        return;
      }

      teardownHostDealer();

      if (isHostOnline(state)) {
        hostMigrationTimer = clearTimer(hostMigrationTimer);
        hostMigrationTarget = null;
        return;
      }

      const candidates = getConnectedHumanCandidates(state);
      const myRank = candidates.indexOf(myUid);
      if (myRank < 0) {
        hostMigrationTimer = clearTimer(hostMigrationTimer);
        hostMigrationTarget = null;
        return;
      }

      const staleHostUid = state.hostUid;
      if (hostMigrationTimer !== null && hostMigrationTarget === staleHostUid) {
        return;
      }

      hostMigrationTimer = clearTimer(hostMigrationTimer);
      hostMigrationTarget = staleHostUid;
      const delayMs = HOST_MIGRATION_BASE_MS + myRank * HOST_MIGRATION_STAGGER_MS;

      hostMigrationTimer = setTimeout(() => {
        hostMigrationTimer = null;
        hostMigrationTarget = null;
        if (unsubscribed || !myUid || !latestPublic) {
          return;
        }
        if (latestPublic.hostUid !== staleHostUid || isHostOnline(latestPublic)) {
          return;
        }

        const db = getRtdb();
        void withDbTimeout(
          runTransaction(ref(db, `sequenceRooms/${code}/public/hostUid`), (currentHost) => {
            if (currentHost !== staleHostUid) {
              return undefined;
            }
            return myUid;
          }),
          `migrateHost(${code})`,
          DB_TIMEOUT_MS,
        ).catch(() => {});
      }, delayMs);
    }

    callbacks.onConnectionChange?.('connecting');

    void ensureAuth()
      .then((uid) => {
        if (unsubscribed) {
          return;
        }
        myUid = uid;
        const db = getRtdb();

        const unsubConnected = onValue(ref(db, '.info/connected'), (snap) => {
          if (unsubscribed) {
            return;
          }
          const connected = Boolean(snap.val());
          isConnectedToRtdb = connected;
          if (connected) {
            callbacks.onConnectionChange?.('connected');
            presenceKind = null;
            syncPresenceHooks();
            if (latestPublic && latestPublic.hostUid === uid) {
              ensureHostDealer();
              scheduleHostWatchdogs();
              void processQueuedActions();
            }
          } else {
            const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
            callbacks.onConnectionChange?.(offline ? 'offline' : 'reconnecting');
          }
        });
        rootUnsubs.push(unsubConnected);

        const unsubPublic = onValue(
          ref(db, `sequenceRooms/${code}/public`),
          (snap) => {
            if (unsubscribed) {
              return;
            }
            const normalized = normalizePublicState(snap.val());
            latestPublic = normalized;
            if (normalized) {
              cachedPublicByRoom.set(code, normalized);
            } else {
              cachedPublicByRoom.delete(code);
            }

            callbacks.onPublicState(normalized);

            if (!normalized) {
              teardownHostDealer();
              hostMigrationTimer = clearTimer(hostMigrationTimer);
              selfClockTimer = clearTimer(selfClockTimer);
              return;
            }

            syncPresenceHooks();
            evaluateHostMigration(normalized);
            scheduleSelfShotClock();
            if (normalized.hostUid === uid) {
              scheduleHostWatchdogs();
              void processQueuedActions();
              void pruneReactionsIfNeeded(normalized);
            }
          },
          (err) => {
            callbacks.onError?.(err);
          },
        );
        rootUnsubs.push(unsubPublic);

        const unsubHand = onValue(
          ref(db, `sequenceRooms/${code}/hands/${uid}`),
          (snap) => {
            if (unsubscribed) {
              return;
            }
            latestHand = toCardInstanceArray(snap.val());
            cachedHandsByRoom.set(code, latestHand);
            callbacks.onPrivateHand(latestHand);
          },
          (err) => {
            callbacks.onError?.(err);
          },
        );
        rootUnsubs.push(unsubHand);
      })
      .catch((err) => {
        if (!unsubscribed) {
          callbacks.onConnectionChange?.('offline');
          callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => {
      unsubscribed = true;
      teardownHostDealer();
      hostMigrationTimer = clearTimer(hostMigrationTimer);
      selfClockTimer = clearTimer(selfClockTimer);
      cancelDisconnectHandles();
      while (rootUnsubs.length > 0) {
        const unsub = rootUnsubs.pop();
        unsub?.();
      }
    };
  }

  async function updateLobbyConfig(roomCode: string, patch: Partial<RoomConfig>): Promise<void> {
    const uid = await ensureAuth();
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();
    const state = await fetchPublicState(code);

    if (state.hostUid !== uid) {
      throw new Error('Only the host can update lobby configuration.');
    }
    if (state.status !== 'lobby') {
      throw new Error('Cannot change lobby settings after match has started.');
    }

    const nextTeamCount = patch.teamCount ?? state.config.teamCount;
    const nextConfig: RoomConfig = {
      ...state.config,
      ...patch,
      teamCount: nextTeamCount,
      sequencesToWin:
        patch.sequencesToWin ??
        (patch.teamCount !== undefined
          ? getSequencesToWin(nextTeamCount)
          : state.config.sequencesToWin),
    };

    const nextPlayers = { ...state.players };
    if (nextTeamCount === 2) {
      for (const [pUid, seat] of Object.entries(nextPlayers)) {
        if (seat.team === 'red') {
          nextPlayers[pUid] = {
            ...seat,
            team: pickBalancedTeam(nextPlayers, 2),
          };
        }
      }
    }

    const nextSeatOrder = buildAlternatingSeatOrder(
      nextPlayers,
      nextTeamCount,
      state.series.startingSeatOffset,
    );

    await withDbTimeout(
      update(
        ref(db, `sequenceRooms/${code}/public`),
        stripUndefined({
          config: nextConfig,
          players: nextPlayers,
          seatOrder: nextSeatOrder,
          'series/format': nextConfig.seriesLength,
        }),
      ),
      `updateLobbyConfig(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  async function selectTeamAndSeat(
    roomCode: string,
    uid: string,
    team: TeamId,
    seatIndex?: number,
  ): Promise<void> {
    const myUid = await ensureAuth();
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();
    const state = await fetchPublicState(code);

    if (state.status !== 'lobby') {
      throw new Error('Teams and seats are locked once the match has started.');
    }
    if (uid !== myUid && state.hostUid !== myUid) {
      throw new Error('You can only change your own team.');
    }
    if (team === 'red' && state.config.teamCount !== 3) {
      throw new Error('Red team is only available in 3-team mode.');
    }

    const nextPlayers = { ...state.players };
    const updates: Record<string, unknown> = {};
    const existingSeat = nextPlayers[uid];

    if (existingSeat) {
      const updatedSeat: PlayerSeat = {
        ...existingSeat,
        team,
        seatIndex: seatIndex ?? existingSeat.seatIndex,
      };
      nextPlayers[uid] = updatedSeat;
      updates[`players/${uid}`] = stripUndefined(updatedSeat);
    } else if (state.spectators[uid]) {
      if (Object.keys(nextPlayers).length >= state.config.maxPlayers) {
        throw new Error('Room is full.');
      }
      const spec = state.spectators[uid];
      const newSeat: PlayerSeat = {
        uid,
        name: spec.name,
        avatar: spec.avatar,
        team,
        seatIndex: seatIndex ?? Object.keys(nextPlayers).length,
        handCount: 0,
        connected: true,
        lastSeen: Date.now(),
        isBot: false,
      };
      nextPlayers[uid] = newSeat;
      updates[`players/${uid}`] = stripUndefined({
        ...newSeat,
        lastSeen: serverTimestamp(),
      });
      updates[`spectators/${uid}`] = null;
    } else {
      throw new Error('Player is not in this room.');
    }

    updates.seatOrder = buildAlternatingSeatOrder(
      nextPlayers,
      state.config.teamCount,
      state.series.startingSeatOffset,
    );

    await withDbTimeout(
      update(ref(db, `sequenceRooms/${code}/public`), updates),
      `selectTeamAndSeat(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  async function updateProfile(
    roomCode: string,
    uid: string,
    profile: ProfilePatch,
  ): Promise<void> {
    const myUid = await ensureAuth();
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();
    const state = await fetchPublicState(code);

    if (uid !== myUid && state.hostUid !== myUid) {
      throw new Error('Cannot edit another player profile.');
    }

    const patch: Record<string, unknown> = {};
    if (profile.name !== undefined) {
      patch.name = profile.name.trim() || 'Player';
    }
    if (profile.avatar !== undefined) {
      patch.avatar = profile.avatar;
    }
    if (Object.keys(patch).length === 0) {
      return;
    }

    if (state.players[uid]) {
      await withDbTimeout(
        update(ref(db, `sequenceRooms/${code}/public/players/${uid}`), patch),
        `updateProfile(${code})`,
        DB_TIMEOUT_MS,
      );
      return;
    }

    if (state.spectators[uid]) {
      await withDbTimeout(
        update(ref(db, `sequenceRooms/${code}/public/spectators/${uid}`), patch),
        `updateSpectatorProfile(${code})`,
        DB_TIMEOUT_MS,
      );
    }
  }

  async function addBot(
    roomCode: string,
    team: TeamId,
    difficulty: BotDifficulty,
  ): Promise<void> {
    const uid = await ensureAuth();
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();
    const state = await fetchPublicState(code);

    if (state.hostUid !== uid) {
      throw new Error('Only the host can add AI bots.');
    }
    if (state.status !== 'lobby') {
      throw new Error('Cannot add bots after match has started.');
    }
    if (Object.keys(state.players).length >= state.config.maxPlayers) {
      throw new Error('Room is full.');
    }
    if (team === 'red' && state.config.teamCount !== 3) {
      throw new Error('Red team is only available in 3-team mode.');
    }

    botCounter += 1;
    const botUid = `bot_${Date.now().toString(36)}_${botCounter}`;
    const labelDiff = difficulty[0].toUpperCase() + difficulty.slice(1);
    const botSeat: PlayerSeat = {
      uid: botUid,
      name: `${labelDiff} Bot`,
      avatar: difficulty === 'shark' ? 'shark' : difficulty === 'tactical' ? 'owl' : 'panda',
      team,
      seatIndex: Object.keys(state.players).length,
      handCount: 0,
      connected: true,
      lastSeen: Date.now(),
      isBot: true,
      botDifficulty: difficulty,
    };

    const nextPlayers = {
      ...state.players,
      [botUid]: botSeat,
    };

    await withDbTimeout(
      update(
        ref(db, `sequenceRooms/${code}/public`),
        stripUndefined({
          [`players/${botUid}`]: botSeat,
          seatOrder: buildAlternatingSeatOrder(
            nextPlayers,
            state.config.teamCount,
            state.series.startingSeatOffset,
          ),
        }),
      ),
      `addBot(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  async function removePlayerOrBot(roomCode: string, targetUid: string): Promise<void> {
    const uid = await ensureAuth();
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();
    const state = await fetchPublicState(code);

    if (state.status !== 'lobby') {
      throw new Error('Cannot remove players after match has started.');
    }
    if (state.hostUid !== uid && targetUid !== uid) {
      throw new Error('Only the host can remove another seat.');
    }

    const nextPlayers = { ...state.players };
    delete nextPlayers[targetUid];

    await withDbTimeout(
      update(ref(db, `sequenceRooms/${code}/public`), {
        [`players/${targetUid}`]: null,
        seatOrder: buildAlternatingSeatOrder(
          nextPlayers,
          state.config.teamCount,
          state.series.startingSeatOffset,
        ),
      }),
      `removeSeat(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  async function dealAndCommitMatch(baseState: PublicGameState, code: string): Promise<void> {
    const db = getRtdb();
    const dealt = await dealNewMatch(baseState);
    const botHands: Record<string, Record<string, CardInstance>> = {};
    const updates: Record<string, unknown> = {
      public: stripUndefined(dealt.publicState),
    };

    for (const [seatUid, handCards] of Object.entries(dealt.handsByUid)) {
      const seat = dealt.publicState.players[seatUid];
      const handMap = handArrayToMap(handCards);
      if (seat?.isBot) {
        botHands[seatUid] = handMap;
        updates[`hands/${seatUid}`] = null;
      } else {
        updates[`hands/${seatUid}`] = handMap;
      }
    }

    for (const seatUid of Object.keys(baseState.players)) {
      updates[`actions/${seatUid}`] = null;
    }

    updates.secret = stripUndefined({
      ...dealt.secret,
      botHands,
    });

    await withDbTimeout(
      update(ref(db, `sequenceRooms/${code}`), updates),
      `dealMatch(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  async function startGame(roomCode: string): Promise<void> {
    const uid = await ensureAuth();
    const code = roomCode.trim().toUpperCase();
    const state = await fetchPublicState(code);

    if (state.hostUid !== uid) {
      throw new Error('Only the host can start the match.');
    }
    if (state.status !== 'lobby') {
      throw new Error('Match has already started.');
    }
    if (!hasBalancedTeams(state.players, state.config.teamCount)) {
      throw new Error('Every active team needs at least 1 seated player or bot.');
    }

    const playerCount = Math.max(1, Object.keys(state.players).length);
    const nextBase: PublicGameState =
      state.series.gamesPlayed === 0
        ? {
            ...state,
            series: {
              ...state.series,
              startingSeatOffset: csprngInt(playerCount),
            },
          }
        : state;

    await dealAndCommitMatch(nextBase, code);
  }

  async function submitGameAction(
    roomCode: string,
    action: GameActionInput,
    actingUid?: string,
  ): Promise<void> {
    const myUid = actingUid ?? (await ensureAuth());
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();

    let cardCode = action.cardCode;
    let nonce = action.nonce;

    if (!cardCode || !nonce) {
      const cachedHand = cachedHandsByRoom.get(code) ?? [];
      const found = cachedHand.find((c) => c.id === action.cardId);
      if (found) {
        cardCode = cardCode ?? found.code;
        nonce = nonce ?? found.nonce;
      } else {
        const cardSnap = await withDbTimeout(
          get(ref(db, `sequenceRooms/${code}/hands/${myUid}/${action.cardId}`)),
          `readCard(${code})`,
          DB_TIMEOUT_MS,
        );
        const cardVal = cardSnap.val() as CardInstance | null;
        if (cardVal) {
          cardCode = cardCode ?? cardVal.code;
          nonce = nonce ?? cardVal.nonce;
        }
      }
    }

    if (!cardCode || !nonce) {
      throw new Error('Cannot verify card ownership from private hand.');
    }

    const enrichedAction: GameActionInput =
      action.type === 'PLAY_CARD'
        ? {
            type: 'PLAY_CARD',
            cardId: action.cardId,
            cardCode,
            nonce,
            target: action.target,
          }
        : {
            type: 'SWAP_DEAD',
            cardId: action.cardId,
            cardCode,
            nonce,
          };

    await withDbTimeout(
      set(ref(db, `sequenceRooms/${code}/actions/${myUid}`), {
        action: enrichedAction,
        submittedAt: serverTimestamp(),
      }),
      `submitGameAction(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  async function sendBanter(roomCode: string, event: BanterInput): Promise<void> {
    const uid = event.fromUid ?? (await ensureAuth());
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();
    const state = cachedPublicByRoom.get(code) ?? (await fetchPublicState(code));

    const player = state.players[uid];
    const spectator = state.spectators[uid];
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const banter: BanterEvent = {
      id,
      uid,
      playerName: player?.name ?? spectator?.name ?? 'Player',
      team: player?.team ?? 'blue',
      kind: event.kind,
      content: event.content,
      ...(event.targetUid ? { targetUid: event.targetUid } : {}),
      timestamp: Date.now(),
    };

    await withDbTimeout(
      set(ref(db, `sequenceRooms/${code}/public/reactions/${id}`), stripUndefined(banter)),
      `sendBanter(${code})`,
      DB_TIMEOUT_MS,
    );
  }

  async function rematch(roomCode: string): Promise<void> {
    const uid = await ensureAuth();
    const code = roomCode.trim().toUpperCase();
    const state = await fetchPublicState(code);

    if (state.hostUid !== uid) {
      throw new Error('Only the host can start a rematch.');
    }
    if (state.status !== 'finished') {
      throw new Error('Rematch is only available after a match finishes.');
    }

    const resetSeries = state.series.seriesWinner !== null;
    const playerCount = Math.max(1, Object.keys(state.players).length);
    const nextBase: PublicGameState = {
      ...state,
      series: resetSeries
        ? {
            format: state.config.seriesLength,
            gamesPlayed: 0,
            wins: { blue: 0, red: 0, green: 0 },
            startingSeatOffset: csprngInt(playerCount),
            seriesWinner: null,
          }
        : state.series,
    };

    await dealAndCommitMatch(nextBase, code);
  }

  async function leaveRoom(roomCode: string): Promise<void> {
    const uid = getCurrentAuthUid() ?? (await ensureAuth().catch(() => null));
    if (!uid) {
      return;
    }
    const code = roomCode.trim().toUpperCase();
    const db = getRtdb();

    let state: PublicGameState;
    try {
      state = await fetchPublicState(code);
    } catch {
      return;
    }

    if (state.status === 'lobby') {
      const nextPlayers = { ...state.players };
      delete nextPlayers[uid];
      const nextSeatOrder = buildAlternatingSeatOrder(
        nextPlayers,
        state.config.teamCount,
        state.series.startingSeatOffset,
      );

      const updates: Record<string, unknown> = {
        [`players/${uid}`]: null,
        [`spectators/${uid}`]: null,
        seatOrder: nextSeatOrder,
      };
      if (state.hostUid === uid) {
        const nextHost = Object.values(nextPlayers).find((p) => !p.isBot);
        if (nextHost) {
          updates.hostUid = nextHost.uid;
        }
      }

      await withDbTimeout(
        update(ref(db, `sequenceRooms/${code}/public`), updates),
        `leaveLobby(${code})`,
        DB_TIMEOUT_MS,
      ).catch(() => {});
      return;
    }

    const updates: Record<string, unknown> = {};
    if (state.players[uid]) {
      updates[`players/${uid}/connected`] = false;
      updates[`players/${uid}/lastSeen`] = serverTimestamp();
    }
    if (state.spectators[uid]) {
      updates[`spectators/${uid}/connected`] = false;
    }
    if (state.hostUid === uid) {
      const nextHost = Object.values(state.players).find(
        (p) => p.uid !== uid && !p.isBot && p.connected,
      );
      if (nextHost) {
        updates.hostUid = nextHost.uid;
      }
    }
    if (Object.keys(updates).length > 0) {
      await withDbTimeout(
        update(ref(db, `sequenceRooms/${code}/public`), updates),
        `leaveGame(${code})`,
        DB_TIMEOUT_MS,
      ).catch(() => {});
    }
  }

  return {
    mode: 'firebase',
    getCurrentUid: () => getCurrentAuthUid(),
    createRoom,
    joinRoom,
    subscribeRoom,
    updateLobbyConfig,
    selectTeamAndSeat,
    updateProfile,
    addBot,
    removePlayerOrBot,
    startGame,
    submitGameAction,
    sendBanter,
    rematch,
    leaveRoom,
  };
}
