import type {
  BanterEvent,
  BoardChip,
  CardCode,
  CardInstance,
  Coord,
  GameActionInput,
  LockedSequence,
  MatchAward,
  MoveActionType,
  MoveRecord,
  PlayerSeat,
  PublicGameState,
  RoomConfig,
  RoomStatus,
  SecretDealerState,
  SeriesState,
  SpectatorInfo,
  TeamId,
} from '../types/game';
import { computeMatchAwards } from './awards';
import {
  BOARD_SIZE,
  coordKey,
  getJackKind,
  getMatchingCoords,
  isCornerCoord,
  isValidCoord,
} from './board';
import {
  createDoubleDeck,
  csprngShuffle,
  generateNonce,
  getHandSizeForPlayerCount,
  getSequencesToWin,
  sha256Hex,
} from './deck';
import { detectNewSequences } from './sequences';

const TEAM_ORDER_2: readonly TeamId[] = ['blue', 'green'] as const;
const TEAM_ORDER_3: readonly TeamId[] = ['blue', 'green', 'red'] as const;

function toArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is T => item !== undefined && item !== null);
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null)
      .sort(([a], [b]) => {
        const na = Number(a);
        const nb = Number(b);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) {
          return na - nb;
        }
        return a.localeCompare(b);
      });
    return entries.map(([, v]) => v as T);
  }
  return [];
}

function toRecord<T>(value: unknown): Record<string, T> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, T>) };
  }
  return {};
}

function normalizeTeamScores(raw: unknown): Record<TeamId, number> {
  const obj = toRecord<unknown>(raw);
  return {
    blue: typeof obj.blue === 'number' ? obj.blue : 0,
    red: typeof obj.red === 'number' ? obj.red : 0,
    green: typeof obj.green === 'number' ? obj.green : 0,
  };
}

function normalizeMoveRecord(raw: unknown): MoveRecord {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const record: MoveRecord = {
    turn: typeof obj.turn === 'number' ? obj.turn : 0,
    uid: typeof obj.uid === 'string' ? obj.uid : '',
    playerName: typeof obj.playerName === 'string' ? obj.playerName : '',
    team: (obj.team as TeamId) ?? 'blue',
    type: (obj.type as MoveActionType) ?? 'place',
    card: (obj.card as CardCode) ?? 'AS',
    formedSequenceIds: toArray<string>(obj.formedSequenceIds),
    timestamp: typeof obj.timestamp === 'number' ? obj.timestamp : 0,
    durationMs: typeof obj.durationMs === 'number' ? obj.durationMs : 0,
    boardSnapshot: toRecord<TeamId>(obj.boardSnapshot),
    lockedSnapshot: toArray<unknown>(obj.lockedSnapshot).map((cells) => toArray<string>(cells)),
  };
  if (obj.target && typeof obj.target === 'object') {
    const t = obj.target as Record<string, unknown>;
    if (typeof t.row === 'number' && typeof t.col === 'number') {
      record.target = { row: t.row, col: t.col };
    }
  }
  if (typeof obj.removedTeam === 'string') {
    record.removedTeam = obj.removedTeam as TeamId;
  }
  return record;
}

function normalizeLockedSequence(raw: unknown): LockedSequence {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const cells = toArray<Coord>(obj.cells).map((c) => ({
    row: Number(c.row),
    col: Number(c.col),
  }));
  return {
    id: typeof obj.id === 'string' ? obj.id : '',
    team: (obj.team as TeamId) ?? 'blue',
    cells: cells as [Coord, Coord, Coord, Coord, Coord],
    createdTurn: typeof obj.createdTurn === 'number' ? obj.createdTurn : 0,
    createdByUid: typeof obj.createdByUid === 'string' ? obj.createdByUid : '',
  };
}

function normalizePlayerSeat(raw: unknown, fallbackUid: string): PlayerSeat {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const seat: PlayerSeat = {
    uid: typeof obj.uid === 'string' ? obj.uid : fallbackUid,
    name: typeof obj.name === 'string' ? obj.name : 'Player',
    avatar: (obj.avatar as PlayerSeat['avatar']) ?? 'fox',
    team: (obj.team as TeamId) ?? 'blue',
    seatIndex: typeof obj.seatIndex === 'number' ? obj.seatIndex : 0,
    handCount: typeof obj.handCount === 'number' ? obj.handCount : 0,
    connected: Boolean(obj.connected),
    lastSeen: typeof obj.lastSeen === 'number' ? obj.lastSeen : 0,
    isBot: Boolean(obj.isBot),
  };
  if (typeof obj.botDifficulty === 'string') {
    seat.botDifficulty = obj.botDifficulty as PlayerSeat['botDifficulty'];
  }
  return seat;
}

export function normalizePublicState(raw: unknown): PublicGameState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.roomCode !== 'string' || obj.roomCode.length === 0) {
    return null;
  }

  const rawConfig = (obj.config ?? {}) as Record<string, unknown>;
  const teamCount: 2 | 3 = rawConfig.teamCount === 3 ? 3 : 2;
  const config: RoomConfig = {
    teamCount,
    maxPlayers:
      typeof rawConfig.maxPlayers === 'number'
        ? (rawConfig.maxPlayers as RoomConfig['maxPlayers'])
        : teamCount === 3
          ? 6
          : 4,
    turnTimerSec:
      typeof rawConfig.turnTimerSec === 'number'
        ? (rawConfig.turnTimerSec as RoomConfig['turnTimerSec'])
        : 45,
    seriesLength:
      typeof rawConfig.seriesLength === 'number'
        ? (rawConfig.seriesLength as RoomConfig['seriesLength'])
        : 0,
    sequencesToWin:
      rawConfig.sequencesToWin === 1 ||
      rawConfig.sequencesToWin === 2 ||
      rawConfig.sequencesToWin === 3
        ? rawConfig.sequencesToWin
        : getSequencesToWin(teamCount),
  };

  const rawPlayers = toRecord<unknown>(obj.players);
  const players: Record<string, PlayerSeat> = {};
  for (const [uid, seatRaw] of Object.entries(rawPlayers)) {
    players[uid] = normalizePlayerSeat(seatRaw, uid);
  }

  const rawSeries = (obj.series ?? {}) as Record<string, unknown>;
  const series: SeriesState = {
    format:
      typeof rawSeries.format === 'number'
        ? (rawSeries.format as SeriesState['format'])
        : config.seriesLength,
    gamesPlayed: typeof rawSeries.gamesPlayed === 'number' ? rawSeries.gamesPlayed : 0,
    wins: normalizeTeamScores(rawSeries.wins),
    startingSeatOffset:
      typeof rawSeries.startingSeatOffset === 'number' ? rawSeries.startingSeatOffset : 0,
    seriesWinner:
      typeof rawSeries.seriesWinner === 'string' ? (rawSeries.seriesWinner as TeamId) : null,
  };

  const status: RoomStatus =
    obj.status === 'playing' || obj.status === 'finished' ? obj.status : 'lobby';

  return {
    roomCode: obj.roomCode,
    status,
    hostUid: typeof obj.hostUid === 'string' ? obj.hostUid : '',
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : 0,
    config,
    players,
    seatOrder: toArray<string>(obj.seatOrder),
    spectators: toRecord<SpectatorInfo>(obj.spectators),
    chips: toRecord<BoardChip>(obj.chips),
    lockedSequences: toArray<unknown>(obj.lockedSequences).map(normalizeLockedSequence),
    currentSeatIndex: typeof obj.currentSeatIndex === 'number' ? obj.currentSeatIndex : 0,
    turnNumber: typeof obj.turnNumber === 'number' ? obj.turnNumber : 0,
    turnStartedAt: typeof obj.turnStartedAt === 'number' ? obj.turnStartedAt : 0,
    turnDeadlineAt: typeof obj.turnDeadlineAt === 'number' ? obj.turnDeadlineAt : null,
    deadSwappedThisTurn: Boolean(obj.deadSwappedThisTurn),
    drawPileCount: typeof obj.drawPileCount === 'number' ? obj.drawPileCount : 0,
    discardPileCount: typeof obj.discardPileCount === 'number' ? obj.discardPileCount : 0,
    discardTop: typeof obj.discardTop === 'string' ? (obj.discardTop as CardCode) : null,
    scores: normalizeTeamScores(obj.scores),
    winnerTeam: typeof obj.winnerTeam === 'string' ? (obj.winnerTeam as TeamId) : null,
    awards: toArray<MatchAward>(obj.awards),
    lastMove: obj.lastMove ? normalizeMoveRecord(obj.lastMove) : null,
    moveHistory: toArray<unknown>(obj.moveHistory).map(normalizeMoveRecord),
    series,
    reactions: toRecord<BanterEvent>(obj.reactions),
  };
}

export function buildAlternatingSeatOrder(
  players: Record<string, PlayerSeat>,
  teamCount: 2 | 3,
  startingOffset = 0,
): string[] {
  const teams = teamCount === 3 ? TEAM_ORDER_3 : TEAM_ORDER_2;
  const buckets = new Map<TeamId, PlayerSeat[]>();
  for (const team of teams) {
    buckets.set(team, []);
  }
  const extras: PlayerSeat[] = [];

  for (const seat of Object.values(players)) {
    const bucket = buckets.get(seat.team);
    if (bucket) {
      bucket.push(seat);
    } else {
      extras.push(seat);
    }
  }

  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => a.seatIndex - b.seatIndex || a.uid.localeCompare(b.uid));
  }
  extras.sort((a, b) => a.seatIndex - b.seatIndex || a.uid.localeCompare(b.uid));

  const ordered: string[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const team of teams) {
      const bucket = buckets.get(team);
      if (bucket && bucket.length > 0) {
        const nextSeat = bucket.shift()!;
        ordered.push(nextSeat.uid);
        added = true;
      }
    }
  }
  for (const seat of extras) {
    ordered.push(seat.uid);
  }

  if (ordered.length === 0) {
    return [];
  }
  const offset = ((startingOffset % ordered.length) + ordered.length) % ordered.length;
  if (offset === 0) {
    return ordered;
  }
  return [...ordered.slice(offset), ...ordered.slice(0, offset)];
}

export function isDeadCard(code: CardCode, chips: Record<string, BoardChip>): boolean {
  if (getJackKind(code) !== null) {
    return false;
  }
  const coords = getMatchingCoords(code);
  return coords.length > 0 && coords.every((coord) => Boolean(chips[coordKey(coord)]));
}

export function getLegalTargets(
  code: CardCode,
  playerTeam: TeamId,
  chips: Record<string, BoardChip>,
): Coord[] {
  const jackKind = getJackKind(code);
  if (jackKind === null) {
    return getMatchingCoords(code).filter((coord) => !chips[coordKey(coord)]);
  }

  const targets: Coord[] = [];
  if (jackKind === 'two-eyed') {
    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let col = 0; col < BOARD_SIZE; col += 1) {
        const coord: Coord = { row, col };
        if (isCornerCoord(coord)) {
          continue;
        }
        if (!chips[coordKey(coord)]) {
          targets.push(coord);
        }
      }
    }
    return targets;
  }

  // one-eyed Jack removes an unlocked opponent chip
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const coord: Coord = { row, col };
      const chip = chips[coordKey(coord)];
      if (chip && chip.team !== playerTeam && !chip.locked) {
        targets.push(coord);
      }
    }
  }
  return targets;
}

export async function buildCommitMap(
  hand: readonly CardInstance[],
): Promise<Record<string, string>> {
  const entries = await Promise.all(
    hand.map(async (card) => {
      const digest = await sha256Hex(`${card.code}:${card.nonce}`);
      return [card.id, digest] as const;
    }),
  );
  const commits: Record<string, string> = {};
  for (const [id, digest] of entries) {
    commits[id] = digest;
  }
  return commits;
}

export async function dealNewMatch(baseState: PublicGameState): Promise<{
  publicState: PublicGameState;
  secret: SecretDealerState;
  handsByUid: Record<string, CardInstance[]>;
}> {
  const startingOffset = baseState.series?.startingSeatOffset ?? 0;
  const seatOrder = buildAlternatingSeatOrder(
    baseState.players,
    baseState.config.teamCount,
    startingOffset,
  );
  if (seatOrder.length < 2) {
    throw new Error('At least 2 seated players are required to start a match');
  }

  const shuffled = csprngShuffle(createDoubleDeck());
  const handSize = getHandSizeForPlayerCount(seatOrder.length);
  const handsByUid: Record<string, CardInstance[]> = {};
  const commits: Record<string, Record<string, string>> = {};
  const nextPlayers: Record<string, PlayerSeat> = {};

  for (const [uid, seat] of Object.entries(baseState.players)) {
    nextPlayers[uid] = { ...seat };
  }

  let cursor = 0;
  for (let i = 0; i < seatOrder.length; i += 1) {
    const uid = seatOrder[i];
    const hand = shuffled.slice(cursor, cursor + handSize);
    cursor += handSize;
    handsByUid[uid] = hand;
    nextPlayers[uid] = {
      ...nextPlayers[uid],
      seatIndex: i,
      handCount: hand.length,
    };
  }

  await Promise.all(
    seatOrder.map(async (uid) => {
      commits[uid] = await buildCommitMap(handsByUid[uid]);
    }),
  );

  const drawPile = shuffled.slice(cursor);
  const now = Date.now();
  const sequencesToWin: 1 | 2 | 3 =
    baseState.config.sequencesToWin === 1 ||
    baseState.config.sequencesToWin === 2 ||
    baseState.config.sequencesToWin === 3
      ? baseState.config.sequencesToWin
      : getSequencesToWin(baseState.config.teamCount);
  const turnDeadlineAt =
    baseState.config.turnTimerSec > 0 ? now + baseState.config.turnTimerSec * 1000 : null;

  const publicState: PublicGameState = {
    ...baseState,
    status: 'playing',
    config: {
      ...baseState.config,
      sequencesToWin,
    },
    players: nextPlayers,
    seatOrder,
    spectators: { ...(baseState.spectators ?? {}) },
    chips: {},
    lockedSequences: [],
    currentSeatIndex: 0,
    turnNumber: 1,
    turnStartedAt: now,
    turnDeadlineAt,
    deadSwappedThisTurn: false,
    drawPileCount: drawPile.length,
    discardPileCount: 0,
    discardTop: null,
    scores: { blue: 0, red: 0, green: 0 },
    winnerTeam: null,
    awards: [],
    lastMove: null,
    moveHistory: [],
    series: baseState.series ?? {
      format: baseState.config.seriesLength,
      gamesPlayed: 0,
      wins: { blue: 0, red: 0, green: 0 },
      startingSeatOffset: 0,
      seriesWinner: null,
    },
    reactions: { ...(baseState.reactions ?? {}) },
  };

  const secret: SecretDealerState = {
    drawPile,
    discardPile: [],
    commits,
  };

  return { publicState, secret, handsByUid };
}

function buildBoardSnapshot(chips: Record<string, BoardChip>): Record<string, TeamId> {
  const snapshot: Record<string, TeamId> = {};
  for (const [key, chip] of Object.entries(chips)) {
    snapshot[key] = chip.team;
  }
  return snapshot;
}

export function findNextActiveSeatIndex(
  seatOrder: readonly string[],
  players: Record<string, PlayerSeat>,
  fromIndex: number,
): number {
  const count = seatOrder.length;
  if (count === 0) {
    return -1;
  }
  for (let step = 1; step <= count; step += 1) {
    const idx = (fromIndex + step) % count;
    const uid = seatOrder[idx];
    if ((players[uid]?.handCount ?? 0) > 0) {
      return idx;
    }
  }
  return -1;
}

function resolveExhaustedWinner(
  scores: Record<TeamId, number>,
  teamCount: 2 | 3,
): TeamId | null {
  const teams: readonly TeamId[] = teamCount === 3 ? TEAM_ORDER_3 : TEAM_ORDER_2;
  let bestTeam: TeamId | null = null;
  let bestScore = -1;
  let tied = false;
  for (const team of teams) {
    const score = scores[team] ?? 0;
    if (score > bestScore) {
      bestScore = score;
      bestTeam = team;
      tied = false;
    } else if (score === bestScore) {
      tied = true;
    }
  }
  return tied || bestScore <= 0 ? null : bestTeam;
}

function drawReplacementAndDiscard(
  drawPile: readonly CardInstance[],
  discardPile: readonly CardCode[],
  playedCode: CardCode,
  turnNumber: number,
  chips?: Record<string, BoardChip>,
): {
  nextDrawPile: CardInstance[];
  nextDiscardPile: CardCode[];
  drawnCard: CardInstance | null;
} {
  let nextDrawPile = [...drawPile];
  let nextDiscardPile = [...discardPile];
  let drawnCard: CardInstance | null = null;

  if (nextDrawPile.length === 0 && nextDiscardPile.length > 0) {
    // Retire dead cards permanently when reshuffling so an almost-full board doesn't loop forever
    const playableDiscards = chips
      ? nextDiscardPile.filter((code) => !isDeadCard(code, chips))
      : nextDiscardPile;
    if (playableDiscards.length > 0) {
      const reshuffledCodes = csprngShuffle(playableDiscards);
      nextDrawPile = reshuffledCodes.map((code, idx) => ({
        id: `r${turnNumber}_${idx}_${code}_${generateNonce().slice(0, 6)}`,
        code,
        nonce: generateNonce(),
      }));
    }
    nextDiscardPile = [];
  }

  if (nextDrawPile.length > 0) {
    drawnCard = nextDrawPile.shift() ?? null;
  }

  nextDiscardPile.push(playedCode);

  return { nextDrawPile, nextDiscardPile, drawnCard };
}

function clonePlayersMap(players: Record<string, PlayerSeat>): Record<string, PlayerSeat> {
  const copy: Record<string, PlayerSeat> = {};
  for (const [uid, seat] of Object.entries(players)) {
    copy[uid] = { ...seat };
  }
  return copy;
}

function cloneCommitsMap(
  commits: Record<string, Record<string, string>>,
): Record<string, Record<string, string>> {
  const copy: Record<string, Record<string, string>> = {};
  for (const [uid, map] of Object.entries(commits)) {
    copy[uid] = { ...map };
  }
  return copy;
}

export async function applyPlayerAction(params: {
  publicState: PublicGameState;
  secret: SecretDealerState;
  playerHand?: CardInstance[];
  actingUid: string;
  action: GameActionInput;
  nowMs?: number;
}): Promise<{
  nextPublic: PublicGameState;
  nextSecret: SecretDealerState;
  nextHand?: CardInstance[];
  drawnCard: CardInstance | null;
  removedCardId: string;
  newSequences: LockedSequence[];
}> {
  const { publicState, secret, playerHand, actingUid, action, nowMs } = params;
  const now = nowMs ?? Date.now();

  if (publicState.status !== 'playing') {
    throw new Error('Cannot submit action when match is not playing');
  }

  const expectedUid = publicState.seatOrder[publicState.currentSeatIndex];
  if (!expectedUid || expectedUid !== actingUid) {
    throw new Error('It is not this player’s turn');
  }

  const actorSeat = publicState.players[actingUid];
  if (!actorSeat) {
    throw new Error('Acting player is not seated in this match');
  }

  let cardCode: CardCode;
  let cardNonce: string;

  if (playerHand) {
    const found = playerHand.find((c) => c.id === action.cardId);
    if (!found) {
      throw new Error(`Card "${action.cardId}" not found in player hand`);
    }
    if (action.cardCode && action.cardCode !== found.code) {
      throw new Error('Action cardCode does not match card in hand');
    }
    if (action.nonce && action.nonce !== found.nonce) {
      throw new Error('Action nonce does not match card in hand');
    }
    cardCode = found.code;
    cardNonce = found.nonce;
    const expectedCommit = secret.commits[actingUid]?.[action.cardId];
    if (expectedCommit) {
      const actualCommit = await sha256Hex(`${cardCode}:${cardNonce}`);
      if (actualCommit !== expectedCommit) {
        throw new Error('Card commit verification failed');
      }
    }
  } else {
    const expectedCommit = secret.commits[actingUid]?.[action.cardId];
    if (!expectedCommit) {
      throw new Error(`No commit recorded for card "${action.cardId}"`);
    }
    if (!action.cardCode || !action.nonce) {
      throw new Error('Zero-trust verification requires cardCode and nonce');
    }
    const actualCommit = await sha256Hex(`${action.cardCode}:${action.nonce}`);
    if (actualCommit !== expectedCommit) {
      throw new Error('Card commit verification failed');
    }
    cardCode = action.cardCode;
    cardNonce = action.nonce;
  }

  const nextCommits = cloneCommitsMap(secret.commits);
  if (!nextCommits[actingUid]) {
    nextCommits[actingUid] = {};
  }

  if (action.type === 'SWAP_DEAD') {
    if (publicState.deadSwappedThisTurn) {
      throw new Error('Dead card already swapped this turn');
    }
    if (!isDeadCard(cardCode, publicState.chips)) {
      throw new Error(`Card ${cardCode} is not a dead card`);
    }

    const { nextDrawPile, nextDiscardPile, drawnCard } = drawReplacementAndDiscard(
      secret.drawPile,
      secret.discardPile,
      cardCode,
      publicState.turnNumber,
      publicState.chips,
    );

    delete nextCommits[actingUid][action.cardId];
    if (drawnCard) {
      nextCommits[actingUid][drawnCard.id] = await sha256Hex(
        `${drawnCard.code}:${drawnCard.nonce}`,
      );
    }

    let nextHand: CardInstance[] | undefined;
    if (playerHand) {
      nextHand = playerHand.filter((c) => c.id !== action.cardId);
      if (drawnCard) {
        nextHand.push(drawnCard);
      }
    }

    const nextPlayers = clonePlayersMap(publicState.players);
    nextPlayers[actingUid].handCount = nextHand
      ? nextHand.length
      : Object.keys(nextCommits[actingUid]).length;

    const moveRecord: MoveRecord = {
      turn: publicState.turnNumber,
      uid: actingUid,
      playerName: actorSeat.name,
      team: actorSeat.team,
      type: 'dead-swap',
      card: cardCode,
      formedSequenceIds: [],
      timestamp: now,
      durationMs: Math.max(0, now - publicState.turnStartedAt),
      boardSnapshot: buildBoardSnapshot(publicState.chips),
      lockedSnapshot: publicState.lockedSequences.map((seq) => seq.cells.map(coordKey)),
    };

    const nextMoveHistory = [...publicState.moveHistory, moveRecord];
    let swapStatus: RoomStatus = publicState.status;
    let swapWinner: TeamId | null = publicState.winnerTeam;
    let swapAwards: MatchAward[] = publicState.awards;
    let swapSeatIndex = publicState.currentSeatIndex;
    let swapTurnNumber = publicState.turnNumber;
    let swapDeadline = publicState.turnDeadlineAt;
    let swapDeadFlag = true;

    // If the player swapped their last dead card and no cards remain in the deck, skip them immediately
    if (nextPlayers[actingUid].handCount === 0) {
      const nextActive = findNextActiveSeatIndex(
        publicState.seatOrder,
        nextPlayers,
        publicState.currentSeatIndex,
      );
      if (nextActive === -1) {
        swapStatus = 'finished';
        swapWinner = resolveExhaustedWinner(publicState.scores, publicState.config.teamCount);
        swapAwards = computeMatchAwards(nextMoveHistory, nextPlayers, swapWinner);
        swapDeadline = null;
      } else {
        swapSeatIndex = nextActive;
        swapTurnNumber = publicState.turnNumber + 1;
        swapDeadline =
          publicState.config.turnTimerSec > 0 ? now + publicState.config.turnTimerSec * 1000 : null;
        swapDeadFlag = false;
      }
    }

    const nextPublic: PublicGameState = {
      ...publicState,
      status: swapStatus,
      winnerTeam: swapWinner,
      awards: swapAwards,
      currentSeatIndex: swapSeatIndex,
      turnNumber: swapTurnNumber,
      turnDeadlineAt: swapDeadline,
      players: nextPlayers,
      turnStartedAt: now,
      deadSwappedThisTurn: swapDeadFlag,
      drawPileCount: nextDrawPile.length,
      discardPileCount: nextDiscardPile.length,
      discardTop:
        nextDiscardPile.length > 0 ? nextDiscardPile[nextDiscardPile.length - 1] : null,
      lastMove: moveRecord,
      moveHistory: nextMoveHistory,
    };

    const nextSecret: SecretDealerState = {
      drawPile: nextDrawPile,
      discardPile: nextDiscardPile,
      commits: nextCommits,
    };

    return {
      nextPublic,
      nextSecret,
      ...(nextHand ? { nextHand } : {}),
      drawnCard,
      removedCardId: action.cardId,
      newSequences: [],
    };
  }

  // PLAY_CARD
  if (!action.target || !isValidCoord(action.target)) {
    throw new Error('Invalid target coordinate');
  }
  const legalTargets = getLegalTargets(cardCode, actorSeat.team, publicState.chips);
  const isLegal = legalTargets.some(
    (coord) => coord.row === action.target.row && coord.col === action.target.col,
  );
  if (!isLegal) {
    throw new Error(
      `Illegal move: ${cardCode} cannot target (${action.target.row}, ${action.target.col})`,
    );
  }

  const jackKind = getJackKind(cardCode);
  const moveType: MoveActionType =
    jackKind === 'two-eyed' ? 'jack-wild' : jackKind === 'one-eyed' ? 'jack-remove' : 'place';

  const workingChips: Record<string, BoardChip> = { ...publicState.chips };
  const targetKey = coordKey(action.target);
  let removedTeam: TeamId | undefined;

  if (moveType === 'jack-remove') {
    removedTeam = workingChips[targetKey]?.team;
    delete workingChips[targetKey];
  } else {
    workingChips[targetKey] = {
      team: actorSeat.team,
      locked: false,
      placedByUid: actingUid,
      turnPlaced: publicState.turnNumber,
    };
  }

  const { nextDrawPile, nextDiscardPile, drawnCard } = drawReplacementAndDiscard(
    secret.drawPile,
    secret.discardPile,
    cardCode,
    publicState.turnNumber,
    workingChips,
  );

  delete nextCommits[actingUid][action.cardId];
  if (drawnCard) {
    nextCommits[actingUid][drawnCard.id] = await sha256Hex(
      `${drawnCard.code}:${drawnCard.nonce}`,
    );
  }

  let nextHand: CardInstance[] | undefined;
  if (playerHand) {
    nextHand = playerHand.filter((c) => c.id !== action.cardId);
    if (drawnCard) {
      nextHand.push(drawnCard);
    }
  }

  const nextPlayers = clonePlayersMap(publicState.players);
  nextPlayers[actingUid].handCount = nextHand
    ? nextHand.length
    : Object.keys(nextCommits[actingUid]).length;

  const { nextChips, newSequences } = detectNewSequences(
    workingChips,
    publicState.lockedSequences,
    actorSeat.team,
    publicState.turnNumber,
    actingUid,
  );

  const nextLockedSequences = [...publicState.lockedSequences, ...newSequences];
  const nextScores: Record<TeamId, number> = {
    blue: nextLockedSequences.filter((s) => s.team === 'blue').length,
    red: nextLockedSequences.filter((s) => s.team === 'red').length,
    green: nextLockedSequences.filter((s) => s.team === 'green').length,
  };

  const moveRecord: MoveRecord = {
    turn: publicState.turnNumber,
    uid: actingUid,
    playerName: actorSeat.name,
    team: actorSeat.team,
    type: moveType,
    card: cardCode,
    target: { row: action.target.row, col: action.target.col },
    ...(removedTeam ? { removedTeam } : {}),
    formedSequenceIds: newSequences.map((seq) => seq.id),
    timestamp: now,
    durationMs: Math.max(0, now - publicState.turnStartedAt),
    boardSnapshot: buildBoardSnapshot(nextChips),
    lockedSnapshot: nextLockedSequences.map((seq) => seq.cells.map(coordKey)),
  };

  const nextMoveHistory = [...publicState.moveHistory, moveRecord];
  const won = nextScores[actorSeat.team] >= publicState.config.sequencesToWin;

  let nextStatus: RoomStatus = 'playing';
  let winnerTeam: TeamId | null = null;
  let awards: MatchAward[] = publicState.awards;
  let nextSeries: SeriesState = publicState.series;
  let nextSeatIndex = (publicState.currentSeatIndex + 1) % publicState.seatOrder.length;
  let nextTurnNumber = publicState.turnNumber + 1;
  let nextTurnDeadlineAt: number | null =
    publicState.config.turnTimerSec > 0 ? now + publicState.config.turnTimerSec * 1000 : null;

  if (won) {
    nextStatus = 'finished';
    winnerTeam = actorSeat.team;
    awards = computeMatchAwards(nextMoveHistory, nextPlayers, actorSeat.team);
    nextSeatIndex = publicState.currentSeatIndex;
    nextTurnNumber = publicState.turnNumber;
    nextTurnDeadlineAt = null;

    const prevWins = publicState.series.wins;
    const nextWins: Record<TeamId, number> = {
      blue: prevWins.blue + (actorSeat.team === 'blue' ? 1 : 0),
      red: prevWins.red + (actorSeat.team === 'red' ? 1 : 0),
      green: prevWins.green + (actorSeat.team === 'green' ? 1 : 0),
    };
    const format = publicState.series.format;
    let seriesWinner = publicState.series.seriesWinner;
    if (format > 0) {
      const winsNeeded = Math.ceil(format / 2);
      if (nextWins[actorSeat.team] >= winsNeeded) {
        seriesWinner = actorSeat.team;
      }
    }
    nextSeries = {
      format,
      gamesPlayed: publicState.series.gamesPlayed + 1,
      wins: nextWins,
      startingSeatOffset:
        (publicState.series.startingSeatOffset + 1) % Math.max(1, publicState.seatOrder.length),
      seriesWinner,
    };
  } else {
    // Skip any player whose hand has already run out (no 30s wait on empty hands!)
    const nextActive = findNextActiveSeatIndex(
      publicState.seatOrder,
      nextPlayers,
      publicState.currentSeatIndex,
    );
    if (nextActive === -1) {
      // Every player is out of cards — end the match cleanly as a Draw (or leader win)
      nextStatus = 'finished';
      winnerTeam = resolveExhaustedWinner(nextScores, publicState.config.teamCount);
      awards = computeMatchAwards(nextMoveHistory, nextPlayers, winnerTeam);
      nextSeatIndex = publicState.currentSeatIndex;
      nextTurnNumber = publicState.turnNumber;
      nextTurnDeadlineAt = null;

      const prevWins = publicState.series.wins;
      const nextWins: Record<TeamId, number> = {
        blue: prevWins.blue + (winnerTeam === 'blue' ? 1 : 0),
        red: prevWins.red + (winnerTeam === 'red' ? 1 : 0),
        green: prevWins.green + (winnerTeam === 'green' ? 1 : 0),
      };
      const format = publicState.series.format;
      let seriesWinner = publicState.series.seriesWinner;
      if (format > 0 && winnerTeam) {
        const winsNeeded = Math.ceil(format / 2);
        if (nextWins[winnerTeam] >= winsNeeded) {
          seriesWinner = winnerTeam;
        }
      }
      nextSeries = {
        format,
        gamesPlayed: publicState.series.gamesPlayed + 1,
        wins: nextWins,
        startingSeatOffset:
          (publicState.series.startingSeatOffset + 1) % Math.max(1, publicState.seatOrder.length),
        seriesWinner,
      };
    } else {
      nextSeatIndex = nextActive;
    }
  }

  const nextPublic: PublicGameState = {
    ...publicState,
    status: nextStatus,
    players: nextPlayers,
    chips: nextChips,
    lockedSequences: nextLockedSequences,
    currentSeatIndex: nextSeatIndex,
    turnNumber: nextTurnNumber,
    turnStartedAt: now,
    turnDeadlineAt: nextTurnDeadlineAt,
    deadSwappedThisTurn: false,
    drawPileCount: nextDrawPile.length,
    discardPileCount: nextDiscardPile.length,
    discardTop:
      nextDiscardPile.length > 0 ? nextDiscardPile[nextDiscardPile.length - 1] : null,
    scores: nextScores,
    winnerTeam,
    awards,
    lastMove: moveRecord,
    moveHistory: nextMoveHistory,
    series: nextSeries,
  };

  const nextSecret: SecretDealerState = {
    drawPile: nextDrawPile,
    discardPile: nextDiscardPile,
    commits: nextCommits,
  };

  return {
    nextPublic,
    nextSecret,
    ...(nextHand ? { nextHand } : {}),
    drawnCard,
    removedCardId: action.cardId,
    newSequences,
  };
}
