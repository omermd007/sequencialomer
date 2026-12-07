import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDefaultTransport, isFirebaseConfigured } from '../../src/transport';
import { withDbTimeout } from '../../src/transport/firebaseClient';

describe('firebaseClient and transport selection', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('falls back to local transport when VITE_FIREBASE_* env vars are absent', () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', '');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');

    expect(isFirebaseConfigured()).toBe(false);
    expect(getDefaultTransport().mode).toBe('local');
  });

  it('detects Firebase configuration when required VITE_FIREBASE_* vars are provided', () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-key');
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', 'https://example-default-rtdb.firebaseio.com');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'example-project');

    expect(isFirebaseConfigured()).toBe(true);
    expect(getDefaultTransport().mode).toBe('firebase');
  });

  it('resolves fast promises and cleanly rejects timed-out operations in withDbTimeout', async () => {
    const ok = await withDbTimeout(Promise.resolve('ready'), 'fastOp', 1000);
    expect(ok).toBe('ready');

    vi.useFakeTimers();
    const never = new Promise<string>(() => {});
    const timed = withDbTimeout(never, 'hangOp', 500);
    const assertion = expect(timed).rejects.toThrow(/hangOp.*500ms/);

    await vi.advanceTimersByTimeAsync(500);
    await assertion;
  });
});
