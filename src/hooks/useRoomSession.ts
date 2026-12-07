import { useEffect, useState } from 'react';
import type { CardInstance, ConnectionStatus, PublicGameState, RoomTransport } from '../types';

export type RoomSessionState = {
  publicState: PublicGameState | null;
  privateHand: CardInstance[];
  connectionStatus: ConnectionStatus;
  error: Error | null;
  loading: boolean;
};

export function useRoomSession(
  transport: RoomTransport | null,
  roomCode: string | null,
): RoomSessionState {
  const [publicState, setPublicState] = useState<PublicGameState | null>(null);
  const [privateHand, setPrivateHand] = useState<CardInstance[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    transport && roomCode ? 'connecting' : 'offline',
  );
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(transport && roomCode));

  useEffect(() => {
    if (!transport || !roomCode) {
      setPublicState(null);
      setPrivateHand([]);
      setConnectionStatus('offline');
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;
    setPublicState(null);
    setPrivateHand([]);
    setConnectionStatus('connecting');
    setError(null);
    setLoading(true);

    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = transport.subscribeRoom(roomCode, {
        onPublicState: (nextState) => {
          if (!active) return;
          setPublicState(nextState);
          setLoading(false);
          if (nextState !== null) {
            setError(null);
          }
        },
        onPrivateHand: (nextHand) => {
          if (!active) return;
          setPrivateHand(nextHand);
        },
        onConnectionChange: (status) => {
          if (!active) return;
          setConnectionStatus(status);
        },
        onError: (err) => {
          if (!active) return;
          setError(err);
          setLoading(false);
        },
      });
    } catch (err) {
      if (active) {
        setError(err instanceof Error ? err : new Error('Failed to subscribe to room'));
        setLoading(false);
      }
    }

    return () => {
      active = false;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [transport, roomCode]);

  return {
    publicState,
    privateHand,
    connectionStatus,
    error,
    loading,
  };
}
