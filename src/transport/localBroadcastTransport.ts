import {
  applyPlayerAction,
  buildAlternatingSeatOrder,
  chooseBotAction,
  csprngInt,
  dealNewMatch,
  generateRoomCode,
  getSequencesToWin,
  normalizePublicState,
} from '../engine';
import type {
  BanterEvent,
  BotDifficulty,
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

const BROADCAST_CHANNEL_NAME = 'sequence-pwa-v1';
const ROOM_KEY_PREFIX = 'sequence_pwa_room_';
const SESSION_UID_KEY = 'sequence_pwa_local_uid';
const BOT_DELAY_MS = 750;

type LocalStoredRoom = {
  publicState: PublicGameState;
  secret: SecretDealerState;
  handsByUid: Record<string, CardInstance[]>;
  updatedAt: number;
};

type BroadcastMessage = {
  type: 'ROOM_UPDATED';
  roomCode: string;
};

const memoryRooms = new Map<string, string>();
const inProcessSubscribers = new Map<string, Set<() => void>>();

function generateLocalId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateTabUid(explicitUid?: string): string {
  if (explicitUid) {
    return explicitUid;
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      const existing = sessionStorage.getItem(SESSION_UID_KEY);
      if (existing) {
        return existing;
      }
      const created = generateLocalId('local');
      sessionStorage.setItem(SESSION_UID_KEY, created);
      return created;
    }
  } catch {
    // Fallback when sessionStorage is restricted
  }
  return generateLocalId('local');
}

function getRoomStorageKey(roomCode: string): string {
  return `${ROOM_KEY_PREFIX}${roomCode.trim().toUpperCase()}`;
}

function readRawRoom(roomCode: string): string | null {
  const key = getRoomStorageKey(roomCode);
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Fallback to memory storage
  }
  return memoryRooms.get(key) ?? null;
}

function writeRawRoom(roomCode: string, serialized: string): void {
  const key = getRoomStorageKey(roomCode);
  memoryRooms.set(key, serialized);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, serialized);
    }
  } catch {
    // Keep in-memory copy if localStorage quota or restriction triggers
  }
}

function loadRoom(roomCode: string): LocalStoredRoom | null {
  const raw = readRawRoom(roomCode);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LocalStoredRoom>;
    const publicState = normalizePublicState(parsed.publicState);
    if (!publicState) {
      return null;
    }
    const secret: SecretDealerState = {
      drawPile: Array.isArray(parsed.secret?.drawPile) ? parsed.secret.drawPile : [],
      discardPile: Array.isArray(parsed.secret?.discardPile) ? parsed.secret.discardPile : [],
      commits: parsed.secret?.commits ?? {},
    };
    const handsByUid = parsed.handsByUid ?? {};
    return {
      publicState,
      secret,
      handsByUid,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function requireRoom(roomCode: string): LocalStoredRoom {
  const code = roomCode.trim().toUpperCase();
  const room = loadRoom(code);
  if (!room) {
    throw new Error(`Room "${code}" not found.`);
  }
  return room;
}

function pickBalancedTeam(players: Record<string, PlayerSeat>, teamCount: 2 | 3): TeamId {
  const teams: TeamId[] = teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green'];
  const counts: Record<TeamId, number> = { blue: 0, red: 0, green: 0 };
  for (const seat of Object.values(players)) {
    counts[seat.team] = (counts[seat.team] ?? 0) + 1;
  }
  return teams.reduce((best, team) => (counts[team] < counts[best] ? team : best), teams[0]);
}

function pruneReactions(reactions: Record<string, BanterEvent>): Record<string, BanterEvent> {
  const entries = Object.entries(reactions).sort((a, b) => a[1].timestamp - b[1].timestamp);
  if (entries.length <= 12) {
    return reactions;
  }
  return Object.fromEntries(entries.slice(entries.length - 12));
}

function hasBalancedTeams(players: Record<string, PlayerSeat>, teamCount: 2 | 3): boolean {
  const required: TeamId[] = teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green'];
  const counts: Record<TeamId, number> = { blue: 0, red: 0, green: 0 };
  for (const seat of Object.values(players)) {
    counts[seat.team] = (counts[seat.team] ?? 0) + 1;
  }
  return required.every((team) => counts[team] >= 1);
}

export function createLocalBroadcastTransport(options?: { uid?: string }): RoomTransport {
  const myUid = getOrCreateTabUid(options?.uid);
  let channel: BroadcastChannel | null = null;
  let botCounter = 0;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }

  const roomListeners = new Map<string, Set<RoomSubscriptionCallbacks>>();
  const botTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const shotClockTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function clearWatchdogs(code: string): void {
    const botTimer = botTimers.get(code);
    if (botTimer !== undefined) {
      clearTimeout(botTimer);
      botTimers.delete(code);
    }
    const clockTimer = shotClockTimers.get(code);
    if (clockTimer !== undefined) {
      clearTimeout(clockTimer);
      shotClockTimers.delete(code);
    }
  }

  function notifyRoomSubscribers(roomCode: string): void {
    const code = roomCode.trim().toUpperCase();
    const callbacksSet = roomListeners.get(code);
    if (!callbacksSet || callbacksSet.size === 0) {
      return;
    }
    const room = loadRoom(code);
    for (const cb of callbacksSet) {
      cb.onPublicState(room ? room.publicState : null);
      cb.onPrivateHand(room ? (room.handsByUid[myUid] ?? []) : []);
    }
    syncHostWatchdogs(code, room);
  }

  function saveAndBroadcast(roomCode: string, room: LocalStoredRoom): void {
    const code = roomCode.trim().toUpperCase();
    room.updatedAt = Date.now();
    writeRawRoom(code, JSON.stringify(room));

    const localHooks = inProcessSubscribers.get(code);
    if (localHooks) {
      for (const hook of localHooks) {
        hook();
      }
    }

    if (channel) {
      try {
        const msg: BroadcastMessage = { type: 'ROOM_UPDATED', roomCode: code };
        channel.postMessage(msg);
      } catch {
        // Ignore closed channel
      }
    }
  }

  function syncHostWatchdogs(code: string, room: LocalStoredRoom | null): void {
    clearWatchdogs(code);
    if (!room || room.publicState.status !== 'playing') {
      return;
    }
    if (room.publicState.hostUid !== myUid) {
      return;
    }
    const callbacksSet = roomListeners.get(code);
    if (!callbacksSet || callbacksSet.size === 0) {
      return;
    }

    const activeUid = room.publicState.seatOrder[room.publicState.currentSeatIndex];
    if (!activeUid) {
      return;
    }
    const activeSeat = room.publicState.players[activeUid];
    const expectedTurn = room.publicState.turnNumber;

    if (activeSeat?.isBot) {
      const timer = setTimeout(() => {
        botTimers.delete(code);
        void executeAutomatedTurn(code, activeUid, expectedTurn, activeSeat.botDifficulty ?? 'tactical');
      }, BOT_DELAY_MS);
      botTimers.set(code, timer);
      return;
    }

    if (room.publicState.turnDeadlineAt !== null) {
      const delayMs = Math.max(100, room.publicState.turnDeadlineAt - Date.now() + 150);
      const timer = setTimeout(() => {
        shotClockTimers.delete(code);
        void executeAutomatedTurn(code, activeUid, expectedTurn, 'casual');
      }, delayMs);
      shotClockTimers.set(code, timer);
    }
  }

  async function executeAutomatedTurn(
    code: string,
    actingUid: string,
    expectedTurn: number,
    difficulty: BotDifficulty,
  ): Promise<void> {
    const room = loadRoom(code);
    if (!room || room.publicState.status !== 'playing' || room.publicState.hostUid !== myUid) {
      return;
    }
    const currentSeatUid = room.publicState.seatOrder[room.publicState.currentSeatIndex];
    if (currentSeatUid !== actingUid || room.publicState.turnNumber !== expectedTurn) {
      return;
    }

    const hand = room.handsByUid[actingUid] ?? [];
    const action = chooseBotAction(room.publicState, hand, actingUid, difficulty);
    if (action) {
      try {
        const result = await applyPlayerAction({
          publicState: room.publicState,
          secret: room.secret,
          playerHand: hand,
          actingUid,
          action,
          nowMs: Date.now(),
        });
        room.publicState = result.nextPublic;
        room.secret = result.nextSecret;
        if (result.nextHand) {
          room.handsByUid[actingUid] = result.nextHand;
        }
        saveAndBroadcast(code, room);
        return;
      } catch {
        // Fall through to clean turn advance
      }
    }

    const now = Date.now();
    const nextSeatIndex =
      (room.publicState.currentSeatIndex + 1) % Math.max(1, room.publicState.seatOrder.length);
    room.publicState = {
      ...room.publicState,
      currentSeatIndex: nextSeatIndex,
      turnNumber: room.publicState.turnNumber + 1,
      turnStartedAt: now,
      turnDeadlineAt:
        room.publicState.config.turnTimerSec > 0
          ? now + room.publicState.config.turnTimerSec * 1000
          : null,
      deadSwappedThisTurn: false,
    };
    saveAndBroadcast(code, room);
  }

  async function createRoom(input: CreateRoomInput): Promise<{ roomCode: string; uid: string }> {
    let code = generateRoomCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (!loadRoom(code)) {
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
      uid: myUid,
      name: input.hostName.trim() || 'Host',
      avatar: input.hostAvatar,
      team: 'blue',
      seatIndex: 0,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    };

    const publicState: PublicGameState = {
      roomCode: code,
      status: 'lobby',
      hostUid: myUid,
      createdAt: now,
      config,
      players: { [myUid]: hostSeat },
      seatOrder: [myUid],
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

    saveAndBroadcast(code, {
      publicState,
      secret: { drawPile: [], discardPile: [], commits: {} },
      handsByUid: {},
      updatedAt: now,
    });

    return { roomCode: code, uid: myUid };
  }

  async function joinRoom(input: JoinRoomInput): Promise<void> {
    const code = input.roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const now = Date.now();
    const existingSeat = room.publicState.players[myUid];

    if (existingSeat && !input.asSpectator) {
      room.publicState = {
        ...room.publicState,
        players: {
          ...room.publicState.players,
          [myUid]: {
            ...existingSeat,
            connected: true,
            lastSeen: now,
            ...(room.publicState.status === 'lobby'
              ? {
                  name: input.name.trim() || existingSeat.name,
                  avatar: input.avatar,
                }
              : {}),
          },
        },
      };
      saveAndBroadcast(code, room);
      return;
    }

    if (room.publicState.status !== 'lobby' || input.asSpectator) {
      const nextPlayers = { ...room.publicState.players };
      let nextSeatOrder = room.publicState.seatOrder;
      if (room.publicState.status === 'lobby' && nextPlayers[myUid]) {
        delete nextPlayers[myUid];
        nextSeatOrder = buildAlternatingSeatOrder(
          nextPlayers,
          room.publicState.config.teamCount,
          room.publicState.series.startingSeatOffset,
        );
      }
      room.publicState = {
        ...room.publicState,
        players: nextPlayers,
        seatOrder: nextSeatOrder,
        spectators: {
          ...room.publicState.spectators,
          [myUid]: {
            uid: myUid,
            name: input.name.trim() || 'Spectator',
            avatar: input.avatar,
            connected: true,
          },
        },
      };
      saveAndBroadcast(code, room);
      return;
    }

    if (Object.keys(room.publicState.players).length >= room.publicState.config.maxPlayers) {
      throw new Error('Room is full.');
    }

    const nextSpectators = { ...room.publicState.spectators };
    delete nextSpectators[myUid];

    const team = pickBalancedTeam(room.publicState.players, room.publicState.config.teamCount);
    const nextPlayers: Record<string, PlayerSeat> = {
      ...room.publicState.players,
      [myUid]: {
        uid: myUid,
        name: input.name.trim() || 'Player',
        avatar: input.avatar,
        team,
        seatIndex: Object.keys(room.publicState.players).length,
        handCount: 0,
        connected: true,
        lastSeen: now,
        isBot: false,
      },
    };

    room.publicState = {
      ...room.publicState,
      players: nextPlayers,
      seatOrder: buildAlternatingSeatOrder(
        nextPlayers,
        room.publicState.config.teamCount,
        room.publicState.series.startingSeatOffset,
      ),
      spectators: nextSpectators,
    };
    saveAndBroadcast(code, room);
  }

  function subscribeRoom(roomCode: string, callbacks: RoomSubscriptionCallbacks): () => void {
    const code = roomCode.trim().toUpperCase();

    let set = roomListeners.get(code);
    if (!set) {
      set = new Set();
      roomListeners.set(code, set);
    }
    set.add(callbacks);

    const hook = () => notifyRoomSubscribers(code);
    let hooks = inProcessSubscribers.get(code);
    if (!hooks) {
      hooks = new Set();
      inProcessSubscribers.set(code, hooks);
    }
    hooks.add(hook);

    const onChannelMessage = (event: MessageEvent<BroadcastMessage>) => {
      if (event.data?.type === 'ROOM_UPDATED' && event.data.roomCode === code) {
        notifyRoomSubscribers(code);
      }
    };
    channel?.addEventListener('message', onChannelMessage);

    const expectedKey = getRoomStorageKey(code);
    const onStorage = (event: StorageEvent) => {
      if (event.key === expectedKey) {
        notifyRoomSubscribers(code);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }

    callbacks.onConnectionChange?.('connected');
    notifyRoomSubscribers(code);

    return () => {
      channel?.removeEventListener('message', onChannelMessage);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
      const currentHooks = inProcessSubscribers.get(code);
      if (currentHooks) {
        currentHooks.delete(hook);
        if (currentHooks.size === 0) {
          inProcessSubscribers.delete(code);
        }
      }
      const currentSet = roomListeners.get(code);
      if (currentSet) {
        currentSet.delete(callbacks);
        if (currentSet.size === 0) {
          roomListeners.delete(code);
          clearWatchdogs(code);
        }
      }
    };
  }

  async function updateLobbyConfig(roomCode: string, patch: Partial<RoomConfig>): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    if (room.publicState.hostUid !== myUid) {
      throw new Error('Only the host can update room settings.');
    }
    if (room.publicState.status !== 'lobby') {
      throw new Error('Cannot change lobby settings after match has started.');
    }

    const nextTeamCount = patch.teamCount ?? room.publicState.config.teamCount;
    const nextConfig: RoomConfig = {
      ...room.publicState.config,
      ...patch,
      teamCount: nextTeamCount,
      sequencesToWin:
        patch.sequencesToWin ??
        (patch.teamCount !== undefined
          ? getSequencesToWin(nextTeamCount)
          : room.publicState.config.sequencesToWin),
    };

    const nextPlayers = { ...room.publicState.players };
    if (nextTeamCount === 2) {
      for (const [uid, seat] of Object.entries(nextPlayers)) {
        if (seat.team === 'red') {
          nextPlayers[uid] = {
            ...seat,
            team: pickBalancedTeam(nextPlayers, 2),
          };
        }
      }
    }

    room.publicState = {
      ...room.publicState,
      config: nextConfig,
      players: nextPlayers,
      seatOrder: buildAlternatingSeatOrder(
        nextPlayers,
        nextTeamCount,
        room.publicState.series.startingSeatOffset,
      ),
      series: {
        ...room.publicState.series,
        format: nextConfig.seriesLength,
      },
    };
    saveAndBroadcast(code, room);
  }

  async function selectTeamAndSeat(
    roomCode: string,
    uid: string,
    team: TeamId,
    seatIndex?: number,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    if (room.publicState.status !== 'lobby') {
      throw new Error('Teams and seats are locked once the match has started.');
    }
    if (uid !== myUid && room.publicState.hostUid !== myUid) {
      throw new Error('You can only change your own team.');
    }
    if (team === 'red' && room.publicState.config.teamCount !== 3) {
      throw new Error('Red team is only available in 3-team mode.');
    }

    const nextPlayers = { ...room.publicState.players };
    const nextSpectators = { ...room.publicState.spectators };
    const existingSeat = nextPlayers[uid];

    if (existingSeat) {
      nextPlayers[uid] = {
        ...existingSeat,
        team,
        seatIndex: seatIndex ?? existingSeat.seatIndex,
      };
    } else if (nextSpectators[uid]) {
      if (Object.keys(nextPlayers).length >= room.publicState.config.maxPlayers) {
        throw new Error('Room is full.');
      }
      const spec = nextSpectators[uid];
      delete nextSpectators[uid];
      nextPlayers[uid] = {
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
    } else {
      throw new Error('Player is not in this room.');
    }

    room.publicState = {
      ...room.publicState,
      players: nextPlayers,
      spectators: nextSpectators,
      seatOrder: buildAlternatingSeatOrder(
        nextPlayers,
        room.publicState.config.teamCount,
        room.publicState.series.startingSeatOffset,
      ),
    };
    saveAndBroadcast(code, room);
  }

  async function updateProfile(
    roomCode: string,
    uid: string,
    profile: ProfilePatch,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    if (uid !== myUid && room.publicState.hostUid !== myUid) {
      throw new Error('Cannot update another player profile.');
    }

    if (room.publicState.players[uid]) {
      room.publicState = {
        ...room.publicState,
        players: {
          ...room.publicState.players,
          [uid]: {
            ...room.publicState.players[uid],
            ...(profile.name !== undefined ? { name: profile.name.trim() || 'Player' } : {}),
            ...(profile.avatar !== undefined ? { avatar: profile.avatar } : {}),
          },
        },
      };
      saveAndBroadcast(code, room);
      return;
    }

    if (room.publicState.spectators[uid]) {
      room.publicState = {
        ...room.publicState,
        spectators: {
          ...room.publicState.spectators,
          [uid]: {
            ...room.publicState.spectators[uid],
            ...(profile.name !== undefined ? { name: profile.name.trim() || 'Spectator' } : {}),
            ...(profile.avatar !== undefined ? { avatar: profile.avatar } : {}),
          },
        },
      };
      saveAndBroadcast(code, room);
    }
  }

  async function addBot(
    roomCode: string,
    team: TeamId,
    difficulty: BotDifficulty,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    if (room.publicState.hostUid !== myUid) {
      throw new Error('Only the host can add AI bots.');
    }
    if (room.publicState.status !== 'lobby') {
      throw new Error('Cannot add bots after match has started.');
    }
    if (Object.keys(room.publicState.players).length >= room.publicState.config.maxPlayers) {
      throw new Error('Room is full.');
    }
    if (team === 'red' && room.publicState.config.teamCount !== 3) {
      throw new Error('Red team is only available in 3-team mode.');
    }

    botCounter += 1;
    const botUid = generateLocalId(`bot_${botCounter}`);
    const labelDiff = difficulty[0].toUpperCase() + difficulty.slice(1);
    const botSeat: PlayerSeat = {
      uid: botUid,
      name: `${labelDiff} Bot`,
      avatar: difficulty === 'shark' ? 'shark' : difficulty === 'tactical' ? 'owl' : 'panda',
      team,
      seatIndex: Object.keys(room.publicState.players).length,
      handCount: 0,
      connected: true,
      lastSeen: Date.now(),
      isBot: true,
      botDifficulty: difficulty,
    };

    const nextPlayers = {
      ...room.publicState.players,
      [botUid]: botSeat,
    };

    room.publicState = {
      ...room.publicState,
      players: nextPlayers,
      seatOrder: buildAlternatingSeatOrder(
        nextPlayers,
        room.publicState.config.teamCount,
        room.publicState.series.startingSeatOffset,
      ),
    };
    saveAndBroadcast(code, room);
  }

  async function removePlayerOrBot(roomCode: string, targetUid: string): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    if (room.publicState.status !== 'lobby') {
      throw new Error('Cannot remove players after match has started.');
    }
    if (room.publicState.hostUid !== myUid && targetUid !== myUid) {
      throw new Error('Only the host can remove another seat.');
    }

    const nextPlayers = { ...room.publicState.players };
    delete nextPlayers[targetUid];

    room.publicState = {
      ...room.publicState,
      players: nextPlayers,
      seatOrder: buildAlternatingSeatOrder(
        nextPlayers,
        room.publicState.config.teamCount,
        room.publicState.series.startingSeatOffset,
      ),
    };
    saveAndBroadcast(code, room);
  }

  async function startGame(roomCode: string): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    if (room.publicState.hostUid !== myUid) {
      throw new Error('Only the host can start the match.');
    }
    if (room.publicState.status !== 'lobby') {
      throw new Error('Match has already started.');
    }
    if (!hasBalancedTeams(room.publicState.players, room.publicState.config.teamCount)) {
      throw new Error('Every active team needs at least 1 seated player or bot.');
    }

    const playerCount = Math.max(1, Object.keys(room.publicState.players).length);
    const baseState: PublicGameState =
      room.publicState.series.gamesPlayed === 0
        ? {
            ...room.publicState,
            series: {
              ...room.publicState.series,
              startingSeatOffset: csprngInt(playerCount),
            },
          }
        : room.publicState;

    const dealt = await dealNewMatch(baseState);
    room.publicState = dealt.publicState;
    room.secret = dealt.secret;
    room.handsByUid = dealt.handsByUid;
    saveAndBroadcast(code, room);
  }

  async function submitGameAction(
    roomCode: string,
    action: GameActionInput,
    actingUid?: string,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const uid = actingUid ?? myUid;
    const playerHand = room.handsByUid[uid];
    if (!playerHand) {
      throw new Error('Player hand not found.');
    }

    const result = await applyPlayerAction({
      publicState: room.publicState,
      secret: room.secret,
      playerHand,
      actingUid: uid,
      action,
      nowMs: Date.now(),
    });

    room.publicState = result.nextPublic;
    room.secret = result.nextSecret;
    if (result.nextHand) {
      room.handsByUid[uid] = result.nextHand;
    }
    saveAndBroadcast(code, room);
  }

  async function sendBanter(roomCode: string, event: BanterInput): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const senderUid = event.fromUid ?? myUid;
    const player = room.publicState.players[senderUid];
    const spectator = room.publicState.spectators[senderUid];
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const banter: BanterEvent = {
      id,
      uid: senderUid,
      playerName: player?.name ?? spectator?.name ?? 'Player',
      team: player?.team ?? 'blue',
      kind: event.kind,
      content: event.content,
      ...(event.targetUid ? { targetUid: event.targetUid } : {}),
      timestamp: Date.now(),
    };

    room.publicState = {
      ...room.publicState,
      reactions: pruneReactions({
        ...room.publicState.reactions,
        [id]: banter,
      }),
    };
    saveAndBroadcast(code, room);
  }

  async function rematch(roomCode: string): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    if (room.publicState.hostUid !== myUid) {
      throw new Error('Only the host can start a rematch.');
    }
    if (room.publicState.status !== 'finished') {
      throw new Error('Rematch is only available after a match finishes.');
    }

    const resetSeries = room.publicState.series.seriesWinner !== null;
    const playerCount = Math.max(1, Object.keys(room.publicState.players).length);
    const nextBase: PublicGameState = {
      ...room.publicState,
      series: resetSeries
        ? {
            format: room.publicState.config.seriesLength,
            gamesPlayed: 0,
            wins: { blue: 0, red: 0, green: 0 },
            startingSeatOffset: csprngInt(playerCount),
            seriesWinner: null,
          }
        : room.publicState.series,
    };

    const dealt = await dealNewMatch(nextBase);
    room.publicState = dealt.publicState;
    room.secret = dealt.secret;
    room.handsByUid = dealt.handsByUid;
    saveAndBroadcast(code, room);
  }

  async function leaveRoom(roomCode: string): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    clearWatchdogs(code);
    const room = loadRoom(code);
    if (!room) {
      return;
    }

    if (room.publicState.status === 'lobby') {
      const nextPlayers = { ...room.publicState.players };
      delete nextPlayers[myUid];
      const nextSpectators = { ...room.publicState.spectators };
      delete nextSpectators[myUid];

      let nextHostUid = room.publicState.hostUid;
      if (nextHostUid === myUid) {
        const nextHuman = Object.values(nextPlayers).find((p) => !p.isBot);
        if (nextHuman) {
          nextHostUid = nextHuman.uid;
        }
      }

      room.publicState = {
        ...room.publicState,
        hostUid: nextHostUid,
        players: nextPlayers,
        spectators: nextSpectators,
        seatOrder: buildAlternatingSeatOrder(
          nextPlayers,
          room.publicState.config.teamCount,
          room.publicState.series.startingSeatOffset,
        ),
      };
      saveAndBroadcast(code, room);
      return;
    }

    const nextPlayers = { ...room.publicState.players };
    if (nextPlayers[myUid]) {
      nextPlayers[myUid] = {
        ...nextPlayers[myUid],
        connected: false,
        lastSeen: Date.now(),
      };
    }

    const nextSpectators = { ...room.publicState.spectators };
    if (nextSpectators[myUid]) {
      nextSpectators[myUid] = {
        ...nextSpectators[myUid],
        connected: false,
      };
    }

    let nextHostUid = room.publicState.hostUid;
    if (nextHostUid === myUid) {
      const nextHuman = Object.values(nextPlayers).find((p) => !p.isBot && p.connected);
      if (nextHuman) {
        nextHostUid = nextHuman.uid;
      }
    }

    room.publicState = {
      ...room.publicState,
      hostUid: nextHostUid,
      players: nextPlayers,
      spectators: nextSpectators,
    };
    saveAndBroadcast(code, room);
  }

  return {
    mode: 'local',
    getCurrentUid: () => myUid,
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
