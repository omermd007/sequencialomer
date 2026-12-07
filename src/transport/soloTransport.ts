import {
  applyPlayerAction,
  buildAlternatingSeatOrder,
  buildSoloPreset,
  chooseBotAction,
  dealNewMatch,
  getHandSizeForPlayerCount,
  getSequencesToWin,
  sha256Hex,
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
  SoloPresetId,
  TeamId,
} from '../types/game';
import type {
  BanterInput,
  CreateRoomInput,
  JoinRoomInput,
  ProfilePatch,
  RoomSubscriptionCallbacks,
  RoomTransport,
  SoloController,
} from '../types/transport';

export type SoloTransport = RoomTransport & SoloController;

type SoloRoomRecord = {
  publicState: PublicGameState;
  secret: SecretDealerState;
  handsByUid: Record<string, CardInstance[]>;
  removedHandsByTeam: Partial<Record<TeamId, CardInstance[]>>;
};

const DEFAULT_SOLO_CODE = 'SOLO';
const BOT_DELAY_MS = 650;

function pickBalancedTeam(players: Record<string, PlayerSeat>, teamCount: 2 | 3): TeamId {
  const teams: TeamId[] = teamCount === 3 ? ['blue', 'red', 'green'] : ['blue', 'red'];
  const counts: Record<TeamId, number> = { blue: 0, red: 0, green: 0 };
  for (const seat of Object.values(players)) {
    counts[seat.team] = (counts[seat.team] ?? 0) + 1;
  }
  return teams.reduce((best, team) => (counts[team] < counts[best] ? team : best), teams[0]);
}

function createDefaultSoloPlayers(teamCount: 2 | 3): Record<string, PlayerSeat> {
  const now = Date.now();
  const players: Record<string, PlayerSeat> = {
    'solo-seat-1': {
      uid: 'solo-seat-1',
      name: 'Seat 1 (Blue)',
      avatar: 'fox',
      team: 'blue',
      seatIndex: 0,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    },
    'solo-seat-2': {
      uid: 'solo-seat-2',
      name: 'Seat 2 (Red)',
      avatar: 'shark',
      team: 'red',
      seatIndex: 1,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    },
  };

  if (teamCount === 3) {
    players['solo-seat-3'] = {
      uid: 'solo-seat-3',
      name: 'Seat 3 (Green)',
      avatar: 'owl',
      team: 'green',
      seatIndex: 2,
      handCount: 0,
      connected: true,
      lastSeen: now,
      isBot: false,
    };
  }

  return players;
}

function pruneReactions(reactions: Record<string, BanterEvent>): Record<string, BanterEvent> {
  const entries = Object.entries(reactions).sort((a, b) => a[1].timestamp - b[1].timestamp);
  if (entries.length <= 12) {
    return reactions;
  }
  return Object.fromEntries(entries.slice(entries.length - 12));
}

export function createSoloTransport(): SoloTransport {
  let activeRoomCode = DEFAULT_SOLO_CODE;
  let currentUid = 'solo-seat-1';
  let botCounter = 0;
  let roomEpoch = 0;

  const rooms = new Map<string, SoloRoomRecord>();
  const subscribers = new Map<string, Set<RoomSubscriptionCallbacks>>();
  const botTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const initPromises = new Map<string, Promise<void>>();

  function clearBotTimer(code: string): void {
    const timer = botTimers.get(code);
    if (timer !== undefined) {
      clearTimeout(timer);
      botTimers.delete(code);
    }
  }

  function getHandForSubscriber(room: SoloRoomRecord): CardInstance[] {
    if (room.handsByUid[currentUid]) {
      return room.handsByUid[currentUid];
    }
    const fallbackUid = room.publicState.seatOrder[0];
    return fallbackUid ? (room.handsByUid[fallbackUid] ?? []) : [];
  }

  function emitRoom(code: string): void {
    const room = rooms.get(code);
    const callbacksSet = subscribers.get(code);
    if (!callbacksSet || callbacksSet.size === 0) {
      return;
    }
    for (const cb of callbacksSet) {
      cb.onPublicState(room ? room.publicState : null);
      cb.onPrivateHand(room ? getHandForSubscriber(room) : []);
    }
  }

  function scheduleBotTurn(code: string): void {
    clearBotTimer(code);
    const room = rooms.get(code);
    if (!room || room.publicState.status !== 'playing') {
      return;
    }
    const activeUid = room.publicState.seatOrder[room.publicState.currentSeatIndex];
    if (!activeUid) {
      return;
    }
    const seat = room.publicState.players[activeUid];
    if (!seat?.isBot) {
      return;
    }

    const expectedTurn = room.publicState.turnNumber;
    const timer = setTimeout(() => {
      botTimers.delete(code);
      void runBotStep(code, activeUid, expectedTurn);
    }, BOT_DELAY_MS);
    botTimers.set(code, timer);
  }

  async function runBotStep(code: string, botUid: string, expectedTurn: number): Promise<void> {
    const room = rooms.get(code);
    if (!room || room.publicState.status !== 'playing') {
      return;
    }
    const currentUidAtTurn = room.publicState.seatOrder[room.publicState.currentSeatIndex];
    if (currentUidAtTurn !== botUid || room.publicState.turnNumber !== expectedTurn) {
      return;
    }
    const botSeat = room.publicState.players[botUid];
    if (!botSeat?.isBot) {
      return;
    }
    const botHand = room.handsByUid[botUid] ?? [];
    const action = chooseBotAction(
      room.publicState,
      botHand,
      botUid,
      botSeat.botDifficulty ?? 'tactical',
    );
    if (action) {
      try {
        await submitGameAction(code, action, botUid);
        return;
      } catch {
        // Fall through to safe turn skip if bot action could not be applied
      }
    }

    // Fallback: advance turn so bot never stalls the table
    const nextSeatIndex =
      (room.publicState.currentSeatIndex + 1) % Math.max(1, room.publicState.seatOrder.length);
    const now = Date.now();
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
    emitRoom(code);
    scheduleBotTurn(code);
  }

  async function initDefaultSoloRoom(
    code: string,
    configPatch?: Partial<RoomConfig>,
  ): Promise<void> {
    const epoch = ++roomEpoch;
    const existing = rooms.get(code);
    const teamCount: 2 | 3 = configPatch?.teamCount ?? existing?.publicState.config.teamCount ?? 2;
    const maxPlayers: RoomConfig['maxPlayers'] =
      configPatch?.maxPlayers ?? (teamCount === 3 ? 3 : 2);
    const turnTimerSec: RoomConfig['turnTimerSec'] =
      configPatch?.turnTimerSec ?? existing?.publicState.config.turnTimerSec ?? 0;
    const seriesLength: RoomConfig['seriesLength'] =
      configPatch?.seriesLength ?? existing?.publicState.config.seriesLength ?? 0;
    const sequencesToWin: 1 | 2 | 3 =
      configPatch?.sequencesToWin ??
      (configPatch?.teamCount && configPatch.teamCount !== existing?.publicState.config.teamCount
        ? getSequencesToWin(teamCount)
        : (existing?.publicState.config.sequencesToWin ?? getSequencesToWin(teamCount)));

    const config: RoomConfig = {
      teamCount,
      maxPlayers,
      turnTimerSec,
      seriesLength,
      sequencesToWin,
    };

    let players: Record<string, PlayerSeat>;
    if (existing && existing.publicState.config.teamCount === teamCount) {
      players = {};
      for (const [uid, seat] of Object.entries(existing.publicState.players)) {
        players[uid] = { ...seat, handCount: 0, connected: true, lastSeen: Date.now() };
      }
    } else {
      players = createDefaultSoloPlayers(teamCount);
    }

    const seatOrder = buildAlternatingSeatOrder(players, teamCount, 0);
    const nextPrimaryUid = seatOrder[0] ?? 'solo-seat-1';

    const baseState: PublicGameState = {
      roomCode: code,
      status: 'lobby',
      hostUid: nextPrimaryUid,
      createdAt: Date.now(),
      config,
      players,
      seatOrder,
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
        format: seriesLength,
        gamesPlayed: 0,
        wins: { blue: 0, red: 0, green: 0 },
        startingSeatOffset: 0,
        seriesWinner: null,
      },
      reactions: {},
    };

    const dealt = await dealNewMatch(baseState);
    if (epoch !== roomEpoch) {
      return;
    }
    currentUid = nextPrimaryUid;
    clearBotTimer(code);
    rooms.set(code, {
      publicState: dealt.publicState,
      secret: dealt.secret,
      handsByUid: dealt.handsByUid,
      removedHandsByTeam: {},
    });
    activeRoomCode = code;
    emitRoom(code);
    scheduleBotTurn(code);
  }

  async function ensureRoomInitialized(code: string): Promise<SoloRoomRecord> {
    const existing = rooms.get(code);
    if (existing) {
      return existing;
    }
    let pending = initPromises.get(code);
    if (!pending) {
      pending = initDefaultSoloRoom(code).finally(() => {
        initPromises.delete(code);
      });
      initPromises.set(code, pending);
    }
    await pending;
    return rooms.get(code)!;
  }

  function requireRoom(roomCode: string): SoloRoomRecord {
    const code = roomCode.trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      throw new Error(`Solo room "${code}" does not exist.`);
    }
    return room;
  }

  async function createRoom(input: CreateRoomInput): Promise<{ roomCode: string; uid: string }> {
    roomEpoch += 1;
    const code = DEFAULT_SOLO_CODE;
    const uid = 'solo-seat-1';
    currentUid = uid;
    const now = Date.now();
    const players: Record<string, PlayerSeat> = {
      [uid]: {
        uid,
        name: input.hostName.trim() || 'Solo Host',
        avatar: input.hostAvatar,
        team: 'blue',
        seatIndex: 0,
        handCount: 0,
        connected: true,
        lastSeen: now,
        isBot: false,
      },
    };
    const publicState: PublicGameState = {
      roomCode: code,
      status: 'lobby',
      hostUid: uid,
      createdAt: now,
      config: {
        ...input.config,
        sequencesToWin: input.config.sequencesToWin ?? getSequencesToWin(input.config.teamCount),
      },
      players,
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
        format: input.config.seriesLength,
        gamesPlayed: 0,
        wins: { blue: 0, red: 0, green: 0 },
        startingSeatOffset: 0,
        seriesWinner: null,
      },
      reactions: {},
    };
    clearBotTimer(code);
    rooms.set(code, {
      publicState,
      secret: { drawPile: [], discardPile: [], commits: {} },
      handsByUid: {},
      removedHandsByTeam: {},
    });
    activeRoomCode = code;
    emitRoom(code);
    return { roomCode: code, uid };
  }

  async function joinRoom(input: JoinRoomInput): Promise<void> {
    const code = input.roomCode.trim().toUpperCase();
    const room = await ensureRoomInitialized(code);
    const uid = `solo_guest_${Object.keys(room.publicState.players).length + 1}`;
    if (input.asSpectator || room.publicState.status !== 'lobby') {
      room.publicState = {
        ...room.publicState,
        spectators: {
          ...room.publicState.spectators,
          [uid]: {
            uid,
            name: input.name.trim() || 'Spectator',
            avatar: input.avatar,
            connected: true,
          },
        },
      };
    } else {
      const team = pickBalancedTeam(room.publicState.players, room.publicState.config.teamCount);
      const nextPlayers = {
        ...room.publicState.players,
        [uid]: {
          uid,
          name: input.name.trim() || 'Player',
          avatar: input.avatar,
          team,
          seatIndex: Object.keys(room.publicState.players).length,
          handCount: 0,
          connected: true,
          lastSeen: Date.now(),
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
      };
    }
    emitRoom(code);
  }

  function subscribeRoom(roomCode: string, callbacks: RoomSubscriptionCallbacks): () => void {
    const code = roomCode.trim().toUpperCase() || DEFAULT_SOLO_CODE;
    activeRoomCode = code;

    let set = subscribers.get(code);
    if (!set) {
      set = new Set();
      subscribers.set(code, set);
    }
    set.add(callbacks);
    callbacks.onConnectionChange?.('connected');

    const existing = rooms.get(code);
    if (existing) {
      callbacks.onPublicState(existing.publicState);
      callbacks.onPrivateHand(getHandForSubscriber(existing));
      scheduleBotTurn(code);
    } else {
      void ensureRoomInitialized(code).catch((err) => {
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
      });
    }

    return () => {
      const currentSet = subscribers.get(code);
      if (currentSet) {
        currentSet.delete(callbacks);
        if (currentSet.size === 0) {
          subscribers.delete(code);
          clearBotTimer(code);
        }
      }
    };
  }

  async function updateLobbyConfig(roomCode: string, patch: Partial<RoomConfig>): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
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
        if (seat.team === 'green') {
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
    emitRoom(code);
  }

  async function selectTeamAndSeat(
    roomCode: string,
    uid: string,
    team: TeamId,
    seatIndex?: number,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const seat = room.publicState.players[uid];
    if (!seat) {
      return;
    }
    const nextPlayers = {
      ...room.publicState.players,
      [uid]: {
        ...seat,
        team,
        seatIndex: seatIndex ?? seat.seatIndex,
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
    };
    emitRoom(code);
  }

  async function updateProfile(
    roomCode: string,
    uid: string,
    profile: ProfilePatch,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const seat = room.publicState.players[uid];
    if (seat) {
      room.publicState = {
        ...room.publicState,
        players: {
          ...room.publicState.players,
          [uid]: {
            ...seat,
            ...(profile.name !== undefined ? { name: profile.name } : {}),
            ...(profile.avatar !== undefined ? { avatar: profile.avatar } : {}),
          },
        },
      };
      emitRoom(code);
    }
  }

  async function addBot(
    roomCode: string,
    team: TeamId,
    difficulty: BotDifficulty,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    botCounter += 1;
    const botUid = `solo_bot_${botCounter}`;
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

    const nextPlayers: Record<string, PlayerSeat> = {
      ...room.publicState.players,
      [botUid]: botSeat,
    };

    if (room.publicState.status === 'playing') {
      const targetHandCount = getHandSizeForPlayerCount(Object.keys(nextPlayers).length);
      let botHand = room.removedHandsByTeam[team];
      delete room.removedHandsByTeam[team];

      if (!botHand || botHand.length === 0) {
        const nextDrawPile = [...room.secret.drawPile];
        botHand = nextDrawPile.splice(0, targetHandCount);
        room.secret = {
          ...room.secret,
          drawPile: nextDrawPile,
        };
      }

      const commits: Record<string, string> = {};
      for (const card of botHand) {
        commits[card.id] = await sha256Hex(`${card.code}:${card.nonce}`);
      }

      botSeat.handCount = botHand.length;
      room.handsByUid[botUid] = botHand;
      room.secret = {
        ...room.secret,
        commits: {
          ...room.secret.commits,
          [botUid]: commits,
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
        drawPileCount: room.secret.drawPile.length,
      };
      emitRoom(code);
      scheduleBotTurn(code);
      return;
    }

    room.publicState = {
      ...room.publicState,
      players: nextPlayers,
      seatOrder: buildAlternatingSeatOrder(
        nextPlayers,
        room.publicState.config.teamCount,
        room.publicState.series.startingSeatOffset,
      ),
    };
    emitRoom(code);
  }

  async function removePlayerOrBot(roomCode: string, targetUid: string): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const removedSeat = room.publicState.players[targetUid];
    if (!removedSeat) {
      return;
    }

    if (room.handsByUid[targetUid]) {
      room.removedHandsByTeam[removedSeat.team] = room.handsByUid[targetUid];
      delete room.handsByUid[targetUid];
    }

    const nextPlayers = { ...room.publicState.players };
    delete nextPlayers[targetUid];

    const nextCommits = { ...room.secret.commits };
    delete nextCommits[targetUid];
    room.secret = {
      ...room.secret,
      commits: nextCommits,
    };

    const nextSeatOrder = buildAlternatingSeatOrder(
      nextPlayers,
      room.publicState.config.teamCount,
      room.publicState.series.startingSeatOffset,
    );
    const nextSeatIndex =
      nextSeatOrder.length > 0
        ? room.publicState.currentSeatIndex % nextSeatOrder.length
        : 0;

    room.publicState = {
      ...room.publicState,
      players: nextPlayers,
      seatOrder: nextSeatOrder,
      currentSeatIndex: nextSeatIndex,
    };
    emitRoom(code);
    scheduleBotTurn(code);
  }

  async function startGame(roomCode: string): Promise<void> {
    const epoch = ++roomEpoch;
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const dealt = await dealNewMatch(room.publicState);
    if (epoch !== roomEpoch) {
      return;
    }
    clearBotTimer(code);
    room.publicState = dealt.publicState;
    room.secret = dealt.secret;
    room.handsByUid = dealt.handsByUid;
    room.removedHandsByTeam = {};
    emitRoom(code);
    scheduleBotTurn(code);
  }

  async function submitGameAction(
    roomCode: string,
    action: GameActionInput,
    actingUid?: string,
  ): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const targetUid =
      actingUid ?? room.publicState.seatOrder[room.publicState.currentSeatIndex] ?? currentUid;
    const playerHand = room.handsByUid[targetUid];
    if (!playerHand) {
      throw new Error(`No hand found for seat "${targetUid}"`);
    }

    const result = await applyPlayerAction({
      publicState: room.publicState,
      secret: room.secret,
      playerHand,
      actingUid: targetUid,
      action,
      nowMs: Date.now(),
    });

    room.publicState = result.nextPublic;
    room.secret = result.nextSecret;
    if (result.nextHand) {
      room.handsByUid[targetUid] = result.nextHand;
    }

    emitRoom(code);
    scheduleBotTurn(code);
  }

  async function sendBanter(roomCode: string, event: BanterInput): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const senderUid = event.fromUid ?? currentUid;
    const seat = room.publicState.players[senderUid];
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const entry: BanterEvent = {
      id,
      uid: senderUid,
      playerName: seat?.name ?? 'Solo Tester',
      team: seat?.team ?? 'blue',
      kind: event.kind,
      content: event.content,
      ...(event.targetUid ? { targetUid: event.targetUid } : {}),
      timestamp: Date.now(),
    };

    room.publicState = {
      ...room.publicState,
      reactions: pruneReactions({
        ...room.publicState.reactions,
        [id]: entry,
      }),
    };
    emitRoom(code);
  }

  async function rematch(roomCode: string): Promise<void> {
    const epoch = ++roomEpoch;
    const code = roomCode.trim().toUpperCase();
    const room = requireRoom(code);
    const resetSeries = room.publicState.series.seriesWinner !== null;
    const nextBase: PublicGameState = {
      ...room.publicState,
      series: resetSeries
        ? {
            format: room.publicState.config.seriesLength,
            gamesPlayed: 0,
            wins: { blue: 0, red: 0, green: 0 },
            startingSeatOffset: 0,
            seriesWinner: null,
          }
        : room.publicState.series,
    };
    const dealt = await dealNewMatch(nextBase);
    if (epoch !== roomEpoch) {
      return;
    }
    clearBotTimer(code);
    room.publicState = dealt.publicState;
    room.secret = dealt.secret;
    room.handsByUid = dealt.handsByUid;
    room.removedHandsByTeam = {};
    emitRoom(code);
    scheduleBotTurn(code);
  }

  async function leaveRoom(roomCode: string): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    clearBotTimer(code);
  }

  function getAllHands(): Record<string, CardInstance[]> {
    const room = rooms.get(activeRoomCode);
    if (!room) {
      return {};
    }
    const copy: Record<string, CardInstance[]> = {};
    for (const [uid, hand] of Object.entries(room.handsByUid)) {
      copy[uid] = [...hand];
    }
    return copy;
  }

  async function loadSoloPreset(preset: SoloPresetId, teamCount: 2 | 3 = 2): Promise<void> {
    const epoch = ++roomEpoch;
    const code = activeRoomCode || DEFAULT_SOLO_CODE;
    clearBotTimer(code);
    const built = await buildSoloPreset(preset, teamCount);
    if (epoch !== roomEpoch) {
      return;
    }
    const nextPublic: PublicGameState = {
      ...built.publicState,
      roomCode: code,
    };
    currentUid = nextPublic.seatOrder[0] ?? currentUid;
    rooms.set(code, {
      publicState: nextPublic,
      secret: built.secret,
      handsByUid: built.handsByUid,
      removedHandsByTeam: {},
    });
    emitRoom(code);
    scheduleBotTurn(code);
  }

  async function resetSoloMatch(config?: Partial<RoomConfig>): Promise<void> {
    const code = activeRoomCode || DEFAULT_SOLO_CODE;
    await initDefaultSoloRoom(code, config);
  }

  return {
    mode: 'solo',
    getCurrentUid: () => currentUid,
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
    getAllHands,
    loadSoloPreset,
    resetSoloMatch,
  };
}
