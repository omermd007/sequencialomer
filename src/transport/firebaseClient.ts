import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  setPersistence,
  signInAnonymously,
  type Auth,
} from 'firebase/auth';
import {
  forceWebSockets,
  getDatabase,
  goOffline,
  goOnline,
  type Database,
} from 'firebase/database';

const AUTH_READY_TIMEOUT_MS = 4000;
const SIGN_IN_TIMEOUT_MS = 12000;
const DEFAULT_DB_TIMEOUT_MS = 12000;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Database | null = null;
let wsForced = false;
let authInFlight: Promise<string> | null = null;
let lifecycleListenersAttached = false;
let recoverTimer: ReturnType<typeof setTimeout> | null = null;

function readEnv(key: keyof ImportMetaEnv): string {
  const env = import.meta.env;
  const val = env ? env[key] : undefined;
  return typeof val === 'string' ? val.trim() : '';
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    readEnv('VITE_FIREBASE_API_KEY') &&
      readEnv('VITE_FIREBASE_DATABASE_URL') &&
      readEnv('VITE_FIREBASE_PROJECT_ID'),
  );
}

function getFirebaseConfig() {
  const apiKey = readEnv('VITE_FIREBASE_API_KEY');
  const authDomain = readEnv('VITE_FIREBASE_AUTH_DOMAIN');
  const databaseURL = readEnv('VITE_FIREBASE_DATABASE_URL');
  const projectId = readEnv('VITE_FIREBASE_PROJECT_ID');
  const storageBucket = readEnv('VITE_FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID');
  const appId = readEnv('VITE_FIREBASE_APP_ID');

  return {
    apiKey,
    ...(authDomain ? { authDomain } : {}),
    databaseURL,
    projectId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    ...(appId ? { appId } : {}),
  };
}

export function getFirebaseApp(): FirebaseApp {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase is not configured. Missing VITE_FIREBASE_API_KEY, VITE_FIREBASE_DATABASE_URL, or VITE_FIREBASE_PROJECT_ID.',
    );
  }
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(getFirebaseConfig());
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    const app = getFirebaseApp();
    try {
      authInstance = initializeAuth(app, {
        persistence: [
          indexedDBLocalPersistence,
          browserLocalPersistence,
          browserSessionPersistence,
          inMemoryPersistence,
        ],
      });
    } catch {
      authInstance = getAuth(app);
    }
  }
  return authInstance;
}

export function getCurrentAuthUid(): string | null {
  return authInstance?.currentUser?.uid ?? null;
}

function attachGlobalLifecycleListeners(): void {
  if (lifecycleListenersAttached) {
    return;
  }
  lifecycleListenersAttached = true;

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && isFirebaseConfigured() && dbInstance) {
        try {
          goOnline(getRtdb());
        } catch {
          // Ignore wake-up reconnect errors when uninitialized or offline
        }
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      if (isFirebaseConfigured() && dbInstance) {
        try {
          goOnline(getRtdb());
        } catch {
          // Ignore online reconnect errors
        }
      }
    });
  }
}

export function getRtdb(): Database {
  if (!dbInstance) {
    const app = getFirebaseApp();
    if (!wsForced) {
      forceWebSockets();
      wsForced = true;
    }
    const databaseUrl = readEnv('VITE_FIREBASE_DATABASE_URL');
    dbInstance = databaseUrl ? getDatabase(app, databaseUrl) : getDatabase(app);
  }
  attachGlobalLifecycleListeners();
  return dbInstance;
}

function raceTimeout<T>(promise: Promise<T>, label: string, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function ensureAuth(): Promise<string> {
  const auth = getFirebaseAuth();
  if (auth.currentUser?.uid) {
    return auth.currentUser.uid;
  }

  if (authInFlight) {
    return authInFlight;
  }

  authInFlight = (async () => {
    let authReadyFailed = false;
    try {
      await raceTimeout(auth.authStateReady(), 'auth.authStateReady', AUTH_READY_TIMEOUT_MS);
    } catch {
      authReadyFailed = true;
    }

    if (auth.currentUser?.uid) {
      return auth.currentUser.uid;
    }

    if (authReadyFailed) {
      await setPersistence(auth, inMemoryPersistence).catch(() => {});
    }

    const credential = await raceTimeout(
      signInAnonymously(auth),
      'signInAnonymously',
      SIGN_IN_TIMEOUT_MS,
    );
    return credential.user.uid;
  })().finally(() => {
    authInFlight = null;
  });

  return authInFlight;
}

export function recoverRtdbConnection(): void {
  if (!isFirebaseConfigured()) {
    return;
  }
  try {
    const db = getRtdb();
    goOffline(db);
    if (recoverTimer !== null) {
      return;
    }
    recoverTimer = setTimeout(() => {
      recoverTimer = null;
      try {
        goOnline(getRtdb());
      } catch {
        // Ignore reconnect error
      }
    }, 250);
  } catch {
    // Ignore if database cannot be initialized
  }
}

export function withDbTimeout<T>(
  promise: Promise<T>,
  label: string,
  timeoutMs = DEFAULT_DB_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      recoverRtdbConnection();
      reject(new Error(`Realtime Database operation "${label}" timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// Attach wake-up listeners eagerly if running in a browser context
attachGlobalLifecycleListeners();
