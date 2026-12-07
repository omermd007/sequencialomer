import type { RoomTransport } from '../types/transport';
import { ensureAuth, isFirebaseConfigured } from './firebaseClient';
import { createFirebaseTransport } from './firebaseTransport';
import { createLocalBroadcastTransport } from './localBroadcastTransport';
import { createSoloTransport } from './soloTransport';

export { isFirebaseConfigured, ensureAuth };
export { createFirebaseTransport };
export { createLocalBroadcastTransport };
export { createSoloTransport };

let cachedDefaultTransport: RoomTransport | null = null;

export function getDefaultTransport(): RoomTransport {
  const targetMode = isFirebaseConfigured() ? 'firebase' : 'local';
  if (!cachedDefaultTransport || cachedDefaultTransport.mode !== targetMode) {
    cachedDefaultTransport =
      targetMode === 'firebase'
        ? createFirebaseTransport()
        : createLocalBroadcastTransport();
  }
  return cachedDefaultTransport;
}
