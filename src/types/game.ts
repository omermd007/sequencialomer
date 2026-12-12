export type Suit = 'S' | 'H' | 'D' | 'C';

export type Rank =
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K'
  | 'A';

export type NonJackRank = Exclude<Rank, 'J'>;

export type CardCode = `${Rank}${Suit}`;

export type NonJackCardCode = `${NonJackRank}${Suit}`;

export type BoardCellCode = NonJackCardCode | 'FREE';

export type JackKind = 'two-eyed' | 'one-eyed' | null;

export type TeamId = 'blue' | 'red' | 'green';

export type ThemeId = 'emerald' | 'obsidian' | 'walnut' | 'sapphire';

export type BoardStyleId = 'classic-brass' | 'mahogany' | 'marble' | 'obsidian-steel';

export type CardStyleId = 'royal-ivory' | 'noir-gold' | 'parchment' | 'tournament';

export type ChipStyleId = 'casino-clay' | 'royal-crown' | 'gem-jewel' | 'minimal-ring';

export type AvatarId =
  | 'fox'
  | 'shark'
  | 'owl'
  | 'lion'
  | 'cat'
  | 'wolf'
  | 'falcon'
  | 'panda'
  | 'crown'
  | 'ace'
  | 'diamond'
  | 'knight'
  | 'queen'
  | 'maverick'
  | 'samurai'
  | 'detective';

export type BotDifficulty = 'casual' | 'tactical' | 'shark';

export type Coord = {
  row: number;
  col: number;
};

export type CardInstance = {
  id: string;
  code: CardCode;
  nonce: string;
};

export type BoardChip = {
  team: TeamId;
  locked: boolean;
  placedByUid: string;
  turnPlaced: number;
};

export type LockedSequence = {
  id: string;
  team: TeamId;
  cells: [Coord, Coord, Coord, Coord, Coord];
  createdTurn: number;
  createdByUid: string;
};

export type PlayerSeat = {
  uid: string;
  name: string;
  avatar: AvatarId;
  team: TeamId;
  seatIndex: number;
  handCount: number;
  connected: boolean;
  lastSeen: number;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
};

export type SpectatorInfo = {
  uid: string;
  name: string;
  avatar: AvatarId;
  connected: boolean;
};

export type RoomConfig = {
  teamCount: 2 | 3;
  maxPlayers: 2 | 3 | 4 | 6 | 8 | 9 | 10 | 12;
  turnTimerSec: 0 | 30 | 45 | 60;
  seriesLength: 0 | 1 | 3 | 5;
  sequencesToWin: 1 | 2 | 3;
};

export type MoveActionType = 'place' | 'jack-wild' | 'jack-remove' | 'dead-swap';

export type MoveRecord = {
  turn: number;
  uid: string;
  playerName: string;
  team: TeamId;
  type: MoveActionType;
  card: CardCode;
  target?: Coord;
  removedTeam?: TeamId;
  formedSequenceIds: string[];
  timestamp: number;
  durationMs: number;
  boardSnapshot: Record<string, TeamId>;
  lockedSnapshot: string[][];
};

export type MatchAward = {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  winnerUid: string;
  winnerName: string;
  team: TeamId;
  valueLabel: string;
};

export type SoundboardId =
  | 'airhorn'
  | 'bruh'
  | 'sad-trombone'
  | 'vine-boom'
  | 'rimshot'
  | 'dramatic'
  | 'evil-laugh'
  | 'applause'
  | 'chicken-scream';

export type BanterEvent = {
  id: string;
  uid: string;
  playerName: string;
  team: TeamId;
  kind: 'emoji' | 'phrase' | 'nudge' | 'gif' | 'sound';
  content: string;
  targetUid?: string;
  timestamp: number;
};

export type SeriesState = {
  format: 0 | 1 | 3 | 5;
  gamesPlayed: number;
  wins: Record<TeamId, number>;
  startingSeatOffset: number;
  seriesWinner: TeamId | null;
};

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export type PublicGameState = {
  roomCode: string;
  status: RoomStatus;
  hostUid: string;
  createdAt: number;
  config: RoomConfig;
  players: Record<string, PlayerSeat>;
  seatOrder: string[];
  spectators: Record<string, SpectatorInfo>;
  chips: Record<string, BoardChip>;
  lockedSequences: LockedSequence[];
  currentSeatIndex: number;
  turnNumber: number;
  turnStartedAt: number;
  turnDeadlineAt: number | null;
  deadSwappedThisTurn: boolean;
  drawPileCount: number;
  discardPileCount: number;
  discardTop: CardCode | null;
  scores: Record<TeamId, number>;
  winnerTeam: TeamId | null;
  awards: MatchAward[];
  lastMove: MoveRecord | null;
  moveHistory: MoveRecord[];
  series: SeriesState;
  reactions: Record<string, BanterEvent>;
};

export type SecretDealerState = {
  drawPile: CardInstance[];
  discardPile: CardCode[];
  commits: Record<string, Record<string, string>>;
};

export type GameActionInput =
  | {
      type: 'PLAY_CARD';
      cardId: string;
      cardCode?: CardCode;
      nonce?: string;
      target: Coord;
    }
  | {
      type: 'SWAP_DEAD';
      cardId: string;
      cardCode?: CardCode;
      nonce?: string;
    };

export type SoloPresetId = 'jacks-dead' | 'near-sequence' | 'near-win';

export type ReplayFrame = {
  moveIndex: number;
  label: string;
  chips: Record<string, TeamId>;
  lockedCells: Set<string>;
  highlightCoord?: Coord;
};

export type LifetimeStats = {
  gamesPlayed: number;
  wins: number;
  sequencesForged: number;
  oneEyedRemovals: number;
  twoEyedWilds: number;
  currentWinStreak: number;
  bestWinStreak: number;
};

export type PlayerProfile = {
  name: string;
  avatar: AvatarId;
  theme: ThemeId;
  boardStyle: BoardStyleId;
  cardStyle: CardStyleId;
  chipStyle: ChipStyleId;
  boardArtOpacity: number;
  stats: LifetimeStats;
};
