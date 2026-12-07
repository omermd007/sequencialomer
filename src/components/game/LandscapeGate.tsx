import React, { useCallback, useEffect, useState } from 'react';
import './table.css';

export interface LandscapeGateProps {
  children?: React.ReactNode;
  forceBypass?: boolean;
}

type OrientationLockTarget =
  | 'landscape'
  | 'landscape-primary'
  | 'landscape-secondary'
  | 'portrait'
  | 'any';

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: OrientationLockTarget) => Promise<void>;
};

type FullscreenCapableElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function isPortraitPhone(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return window.innerHeight > window.innerWidth && window.innerWidth < 768;
}

async function tryLockLandscape(): Promise<void> {
  if (typeof window === 'undefined' || typeof screen === 'undefined') {
    return;
  }
  const orientation = screen.orientation as LockableScreenOrientation | undefined;
  if (orientation && typeof orientation.lock === 'function') {
    try {
      await orientation.lock('landscape');
    } catch {
      // Orientation lock requires fullscreen or supported mobile browser; ignore quietly.
    }
  }
}

export function LandscapeGate({
  children,
  forceBypass = false,
}: LandscapeGateProps): React.JSX.Element {
  const [portraitPhone, setPortraitPhone] = useState<boolean>(() => isPortraitPhone());
  const [bypassed, setBypassed] = useState<boolean>(false);
  const [locking, setLocking] = useState<boolean>(false);

  useEffect(() => {
    void tryLockLandscape();

    const updateOrientation = (): void => {
      setPortraitPhone(isPortraitPhone());
    };

    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    const orientation = typeof screen !== 'undefined' ? screen.orientation : undefined;
    orientation?.addEventListener?.('change', updateOrientation);

    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
      orientation?.removeEventListener?.('change', updateOrientation);
    };
  }, []);

  const handleFullscreenAndLock = useCallback(async () => {
    setLocking(true);
    try {
      const rootEl = document.documentElement as FullscreenCapableElement;
      if (!document.fullscreenElement) {
        if (typeof rootEl.requestFullscreen === 'function') {
          await rootEl.requestFullscreen();
        } else if (typeof rootEl.webkitRequestFullscreen === 'function') {
          await rootEl.webkitRequestFullscreen();
        }
      }
    } catch {
      // Fullscreen request can fail on unsupported webviews (e.g. iOS Safari); proceed to orientation attempt.
    }

    await tryLockLandscape();
    setPortraitPhone(isPortraitPhone());
    setLocking(false);
  }, []);

  const showGate = portraitPhone && !forceBypass && !bypassed;

  return (
    <div className="landscape-gate-root" data-landscape-gated={showGate ? 'true' : 'false'}>
      <div className="landscape-gate-content" aria-hidden={showGate ? true : undefined}>
        {children}
      </div>

      {showGate && (
        <div
          className="landscape-gate-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="landscape-gate-title"
          aria-describedby="landscape-gate-desc"
        >
          <div className="landscape-gate-card">
            <div className="landscape-gate-icon" aria-hidden="true">
              <svg
                className="landscape-gate-phone-svg"
                viewBox="0 0 96 96"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect
                  x="30"
                  y="14"
                  width="36"
                  height="68"
                  rx="7"
                  fill="rgba(11, 61, 41, 0.72)"
                  stroke="url(#lg-brass)"
                  strokeWidth="2.5"
                />
                <rect
                  x="34"
                  y="22"
                  width="28"
                  height="50"
                  rx="2.5"
                  fill="rgba(251, 246, 235, 0.12)"
                  stroke="rgba(216, 179, 94, 0.35)"
                  strokeWidth="1"
                />
                <circle cx="48" cy="77" r="2.2" fill="#d8b35e" />
                <line
                  x1="43"
                  y1="18"
                  x2="53"
                  y2="18"
                  stroke="#d8b35e"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M18 32C14 41 14 55 18 64"
                  stroke="#f2d991"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray="3 3"
                />
                <path
                  d="M78 32C82 41 82 55 78 64"
                  stroke="#f2d991"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray="3 3"
                />
                <path
                  d="M21 63L15 65L16 58"
                  stroke="#f2d991"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <defs>
                  <linearGradient id="lg-brass" x1="30" y1="14" x2="66" y2="82" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#f2d991" />
                    <stop offset="50%" stopColor="#d8b35e" />
                    <stop offset="100%" stopColor="#9a7a32" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            <div className="landscape-gate-eyebrow font-display">ROYAL TABLETOP VIEW</div>
            <h2 id="landscape-gate-title" className="landscape-gate-title font-display">
              Rotate Phone to Landscape
            </h2>
            <p id="landscape-gate-desc" className="landscape-gate-desc">
              Turn your device sideways so the full 10×10 board, chip sequences, and playing hand fit
              at once with zero scrolling.
            </p>

            <div className="landscape-gate-actions">
              <button
                type="button"
                className="landscape-gate-btn landscape-gate-btn--primary"
                onClick={() => void handleFullscreenAndLock()}
                disabled={locking}
              >
                {locking ? 'Locking Landscape…' : 'Fullscreen & Lock Landscape'}
              </button>
              <button
                type="button"
                className="landscape-gate-btn landscape-gate-btn--ghost"
                onClick={() => setBypassed(true)}
              >
                Continue anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
