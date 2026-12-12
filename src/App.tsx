import { useCallback, useEffect, useMemo, useState } from 'react';
import { AVATAR_CATALOG, AvatarSvg } from './assets';
import { soundEngine } from './audio';
import { navigateTo, useHashRoute } from './hooks/useHashRoute';
import { useRoomSession } from './hooks/useRoomSession';
import { GameScreen } from './screens/GameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { SoloTestScreen } from './screens/SoloTestScreen';
import { CustomizationProvider } from './storage/CustomizationContext';
import {
  applyCustomization,
  loadProfile,
  resetLifetimeStats,
  subscribeProfile,
  updateProfileStore,
  type ProfileUpdatePatch,
} from './storage/profileStore';
import { createLocalBroadcastTransport, getDefaultTransport } from './transport';
import type {
  AvatarId,
  BotDifficulty,
  CardInstance,
  Coord,
  PlayerProfile,
  RoomConfig,
  RoomTransport,
  TeamId,
  ThemeId,
} from './types';

type TransportKind = 'default' | 'local';

const ROOM_MODE_PREFIX = 'sequence_room_transport_v1_';

function readRoomTransportKind(roomCode: string): TransportKind {
  try {
    const val = window.sessionStorage.getItem(`${ROOM_MODE_PREFIX}${roomCode.toUpperCase()}`);
    return val === 'local' ? 'local' : 'default';
  } catch {
    return 'default';
  }
}

function saveRoomTransportKind(roomCode: string, kind: TransportKind): void {
  try {
    window.sessionStorage.setItem(`${ROOM_MODE_PREFIX}${roomCode.toUpperCase()}`, kind);
  } catch {
    // Ignore storage errors
  }
}

type RoomRouteProps = {
  roomCode: string;
  transport: RoomTransport;
  profile: PlayerProfile;
  onUpdateProfile: (patch: Partial<Pick<PlayerProfile, 'name' | 'avatar' | 'theme'>>) => void;
};

function RoomRoute({ roomCode, transport, profile, onUpdateProfile }: RoomRouteProps) {
  const { publicState, privateHand, connectionStatus, error, loading } = useRoomSession(
    transport,
    roomCode,
  );

  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [avatarExpanded, setAvatarExpanded] = useState(false);
  const [inviteNameDraft, setInviteNameDraft] = useState(profile.name);

  useEffect(() => {
    if (!avatarExpanded) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setAvatarExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [avatarExpanded]);

  const myUid = transport.getCurrentUid();
  const isPlayer = Boolean(myUid && publicState?.players[myUid]);
  const isSpectator = Boolean(myUid && publicState?.spectators[myUid]);

  const handleJoinAs = async (asSpectator: boolean): Promise<void> => {
    soundEngine.unlock();
    const cleanName = inviteNameDraft.trim() || 'Player';
    setInviteNameDraft(cleanName);
    if (cleanName !== profile.name) {
      onUpdateProfile({ name: cleanName });
    }
    setJoining(true);
    setJoinError(null);
    try {
      await transport.joinRoom({
        roomCode,
        name: cleanName,
        avatar: profile.avatar,
        asSpectator,
      });
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to join table.');
    } finally {
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <main className="room-gate-screen">
        <div className="room-gate-card">
          <span className="eyebrow-tag">Joining Table</span>
          <h1>Connecting to Room {roomCode}…</h1>
          <p className="action-card-copy">Syncing board state and secure card seat.</p>
          <div className="room-gate-actions">
            <button type="button" className="btn-ghost-brass" onClick={() => navigateTo('#/')}>
              Cancel
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!publicState) {
    return (
      <main className="room-gate-screen">
        <div className="room-gate-card">
          <span className="eyebrow-tag">Room Unavailable</span>
          <h1>Table {roomCode} Not Found</h1>
          <p className="action-card-copy">
            {error?.message ?? 'This room may have closed or the invite code is mistyped.'}
          </p>
          <div className="room-gate-actions">
            <button type="button" className="btn-gold-primary" onClick={() => navigateTo('#/')}>
              Return to Home
            </button>
          </div>
        </div>
      </main>
    );
  }

  // Invited friend landed directly via URL or QR code and is not yet in players or spectators
  if (!myUid || (!isPlayer && !isSpectator)) {
    const isLobby = publicState.status === 'lobby';
    const seatCount = Object.keys(publicState.players).length;
    const isFull = seatCount >= publicState.config.maxPlayers;

    return (
      <main className="room-gate-screen">
        <div className="room-gate-card">
          <span className="eyebrow-tag">Table Invitation</span>
          <h1>Room {publicState.roomCode}</h1>
          <p className="action-card-copy">
            {isLobby
              ? `${seatCount} / ${publicState.config.maxPlayers} seats filled · ${publicState.config.teamCount} Teams`
              : 'Match already in progress — you can join live as a spectator.'}
          </p>

          {joinError ? (
            <div className="screen-error-banner" role="alert">
              <span>{joinError}</span>
            </div>
          ) : null}

          <div className="lobby-my-profile">
            <button
              type="button"
              className="avatar-trigger-btn"
              onClick={() => setAvatarExpanded((open) => !open)}
              title="Choose avatar"
            >
              <AvatarSvg avatar={profile.avatar} size={42} />
              <span className="avatar-edit-badge">Edit</span>
            </button>
            <div className="identity-name-wrap">
              <label htmlFor="invite-name" className="field-micro-label">
                Your Name
              </label>
              <input
                id="invite-name"
                className="luxury-input"
                type="text"
                maxLength={24}
                value={inviteNameDraft}
                onChange={(e) => setInviteNameDraft(e.target.value)}
              />
            </div>
          </div>

          {avatarExpanded ? (
            <div className="avatar-picker-drawer">
              <div className="avatar-grid-16">
                {AVATAR_CATALOG.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`avatar-tile ${profile.avatar === item.id ? 'is-selected' : ''}`}
                    onClick={() => {
                      onUpdateProfile({ avatar: item.id });
                      setAvatarExpanded(false);
                    }}
                  >
                    <AvatarSvg avatar={item.id} size={30} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="room-gate-actions">
            {isLobby && !isFull ? (
              <button
                type="button"
                className="btn-gold-primary"
                disabled={joining}
                onClick={() => void handleJoinAs(false)}
              >
                {joining ? 'Joining…' : 'Join Table'}
              </button>
            ) : null}
            <button
              type="button"
              className={isLobby && !isFull ? 'btn-ghost-brass' : 'btn-gold-primary'}
              disabled={joining}
              onClick={() => void handleJoinAs(true)}
            >
              {joining ? 'Entering…' : 'Watch as Spectator 👀'}
            </button>
          </div>

          <button type="button" className="btn-ghost-brass" onClick={() => navigateTo('#/')}>
            Back to Home
          </button>
        </div>
      </main>
    );
  }

  if (publicState.status === 'lobby') {
    return (
      <LobbyScreen
        state={publicState}
        myUid={myUid}
        isSpectator={isSpectator}
        connectionStatus={connectionStatus}
        profile={profile}
        onUpdateMyProfile={async (patch: { name?: string; avatar?: AvatarId }) => {
          onUpdateProfile(patch);
          await transport.updateProfile(publicState.roomCode, myUid, patch);
        }}
        onUpdateConfig={(patch) => transport.updateLobbyConfig(publicState.roomCode, patch)}
        onSelectTeam={(team: TeamId) =>
          transport.selectTeamAndSeat(publicState.roomCode, myUid, team)
        }
        onToggleSpectator={() =>
          transport.joinRoom({
            roomCode: publicState.roomCode,
            name: profile.name,
            avatar: profile.avatar,
            asSpectator: !isSpectator,
          })
        }
        onAddBot={(team: TeamId, difficulty: BotDifficulty) =>
          transport.addBot(publicState.roomCode, team, difficulty)
        }
        onRemoveParticipant={(targetUid: string) =>
          transport.removePlayerOrBot(publicState.roomCode, targetUid)
        }
        onStartMatch={() => transport.startGame(publicState.roomCode)}
        onLeave={async () => {
          await transport.leaveRoom(publicState.roomCode);
          navigateTo('#/');
        }}
      />
    );
  }

  return (
    <GameScreen
      state={publicState}
      hand={privateHand}
      myUid={myUid}
      isSpectator={isSpectator}
      connectionStatus={connectionStatus}
      syncError={error?.message ?? null}
      theme={profile.theme}
      onChangeTheme={(nextTheme: ThemeId) => onUpdateProfile({ theme: nextTheme })}
      onPlayCard={(card: CardInstance, target: Coord) =>
        transport.submitGameAction(publicState.roomCode, {
          type: 'PLAY_CARD',
          cardId: card.id,
          cardCode: card.code,
          nonce: card.nonce,
          target,
        })
      }
      onSwapDead={(card: CardInstance) =>
        transport.submitGameAction(publicState.roomCode, {
          type: 'SWAP_DEAD',
          cardId: card.id,
          cardCode: card.code,
          nonce: card.nonce,
        })
      }
      onSendBanter={(event) => transport.sendBanter(publicState.roomCode, event)}
      onRematch={() => transport.rematch(publicState.roomCode)}
      onLeave={async () => {
        await transport.leaveRoom(publicState.roomCode);
        navigateTo('#/');
      }}
    />
  );
}

export function App() {
  const route = useHashRoute();
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [roomModes, setRoomModes] = useState<Record<string, TransportKind>>({});

  const defaultTransport = useMemo(() => getDefaultTransport(), []);
  const localTransport = useMemo(() => createLocalBroadcastTransport(), []);

  useEffect(() => {
    applyCustomization(profile);
  }, [profile]);

  useEffect(() => {
    return subscribeProfile(() => {
      setProfile(loadProfile());
    });
  }, []);

  const handleUpdateProfile = useCallback((patch: ProfileUpdatePatch) => {
    const updated = updateProfileStore(patch);
    setProfile(updated);
  }, []);

  const customizationValue = useMemo(
    () => ({
      boardStyle: profile.boardStyle,
      cardStyle: profile.cardStyle,
      chipStyle: profile.chipStyle,
      boardArtOpacity: profile.boardArtOpacity,
    }),
    [profile.boardStyle, profile.cardStyle, profile.chipStyle, profile.boardArtOpacity],
  );

  const handleResetStats = useCallback(() => {
    const updated = resetLifetimeStats();
    setProfile(updated);
  }, []);

  const markRoomTransport = useCallback((code: string, kind: TransportKind) => {
    const upper = code.toUpperCase();
    saveRoomTransportKind(upper, kind);
    setRoomModes((prev) => ({ ...prev, [upper]: kind }));
  }, []);

  const handleCreateRoom = useCallback(
    async (config: RoomConfig) => {
      const latest = loadProfile();
      const { roomCode } = await defaultTransport.createRoom({
        hostName: latest.name.trim() || 'Player',
        hostAvatar: latest.avatar,
        config,
      });
      markRoomTransport(roomCode, 'default');
      navigateTo(`#/room/${roomCode}`);
    },
    [defaultTransport, markRoomTransport],
  );

  const handleJoinRoom = useCallback(
    async (rawCode: string) => {
      const latest = loadProfile();
      const code = rawCode.trim().toUpperCase();
      const kind = roomModes[code] ?? readRoomTransportKind(code);
      const targetTransport = kind === 'local' ? localTransport : defaultTransport;
      await targetTransport.joinRoom({
        roomCode: code,
        name: latest.name.trim() || 'Player',
        avatar: latest.avatar,
      });
      navigateTo(`#/room/${code}`);
    },
    [roomModes, localTransport, defaultTransport],
  );

  const handleQuickBotMatch = useCallback(
    async (difficulty: BotDifficulty, sequencesToWin: 2 | 3 = 2) => {
      const latest = loadProfile();
      const { roomCode } = await localTransport.createRoom({
        hostName: latest.name.trim() || 'Player',
        hostAvatar: latest.avatar,
        config: {
          teamCount: 2,
          maxPlayers: 2,
          turnTimerSec: 0,
          seriesLength: 1,
          sequencesToWin,
        },
      });
      await localTransport.addBot(roomCode, 'green', difficulty);
      await localTransport.startGame(roomCode);
      markRoomTransport(roomCode, 'local');
      navigateTo(`#/room/${roomCode}`);
    },
    [localTransport, markRoomTransport],
  );

  let content: React.JSX.Element;
  if (route.page === 'solo') {
    content = <SoloTestScreen profile={profile} onUpdateProfile={handleUpdateProfile} />;
  } else if (route.page === 'room') {
    const kind = roomModes[route.roomCode] ?? readRoomTransportKind(route.roomCode);
    const activeTransport = kind === 'local' ? localTransport : defaultTransport;
    content = (
      <RoomRoute
        roomCode={route.roomCode}
        transport={activeTransport}
        profile={profile}
        onUpdateProfile={handleUpdateProfile}
      />
    );
  } else {
    content = (
      <HomeScreen
        profile={profile}
        onUpdateProfile={handleUpdateProfile}
        onResetStats={handleResetStats}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onQuickBotMatch={handleQuickBotMatch}
      />
    );
  }

  return <CustomizationProvider value={customizationValue}>{content}</CustomizationProvider>;
}

export default App;
