import type {
  AvatarId,
  BotDifficulty,
  CardInstance,
  GameActionInput,
  PublicGameState,
  RoomConfig,
  SoloPresetId,
  TeamId,
} from './game';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export type CreateRoomInput = {
  hostName: string;
  hostAvatar: AvatarId;
  config: RoomConfig;
};

export type JoinRoomInput = {
  roomCode: string;
  name: string;
  avatar: AvatarId;
  asSpectator?: boolean;
};

export type RoomSubscriptionCallbacks = {
  onPublicState: (state: PublicGameState | null) => void;
  onPrivateHand: (hand: CardInstance[]) => void;
  onConnectionChange?: (status: ConnectionStatus) => void;
  onError?: (error: Error) => void;
};

export type ProfilePatch = {
  name?: string;
  avatar?: AvatarId;
};

export type BanterInput = {
  kind: 'emoji' | 'phrase' | 'nudge' | 'gif' | 'sound';
  content: string;
  targetUid?: string;
  fromUid?: string;
};

export interface RoomTransport {
  readonly mode: 'firebase' | 'local' | 'solo';
  getCurrentUid(): string | null;
  createRoom(input: CreateRoomInput): Promise<{ roomCode: string; uid: string }>;
  joinRoom(input: JoinRoomInput): Promise<void>;
  subscribeRoom(roomCode: string, callbacks: RoomSubscriptionCallbacks): () => void;
  updateLobbyConfig(roomCode: string, patch: Partial<RoomConfig>): Promise<void>;
  selectTeamAndSeat(
    roomCode: string,
    uid: string,
    team: TeamId,
    seatIndex?: number,
  ): Promise<void>;
  updateProfile(roomCode: string, uid: string, profile: ProfilePatch): Promise<void>;
  addBot(roomCode: string, team: TeamId, difficulty: BotDifficulty): Promise<void>;
  removePlayerOrBot(roomCode: string, targetUid: string): Promise<void>;
  startGame(roomCode: string): Promise<void>;
  submitGameAction(
    roomCode: string,
    action: GameActionInput,
    actingUid?: string,
  ): Promise<void>;
  sendBanter(roomCode: string, event: BanterInput): Promise<void>;
  rematch(roomCode: string): Promise<void>;
  leaveRoom(roomCode: string): Promise<void>;
}

export interface SoloController {
  getAllHands(): Record<string, CardInstance[]>;
  loadSoloPreset(preset: SoloPresetId, teamCount?: 2 | 3): Promise<void>;
  resetSoloMatch(config?: Partial<RoomConfig>): Promise<void>;
}
