import { useEffect, useState } from 'react';

export type HashRoute =
  | { page: 'home' }
  | { page: 'room'; roomCode: string }
  | { page: 'solo' };

export function parseHash(rawHash: string): HashRoute {
  const cleaned = rawHash.replace(/^#/, '').split('?')[0].trim();
  if (!cleaned || cleaned === '/') {
    return { page: 'home' };
  }

  const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;

  if (normalized === '/solo' || normalized === '/solo/') {
    return { page: 'solo' };
  }

  const roomMatch = /^\/room\/([A-Za-z0-9_-]+)\/?$/i.exec(normalized);
  if (roomMatch && roomMatch[1]) {
    return { page: 'room', roomCode: roomMatch[1].toUpperCase() };
  }

  return { page: 'home' };
}

export function navigateTo(hashPath: string): void {
  const trimmed = hashPath.trim();
  const targetHash = trimmed.startsWith('#')
    ? trimmed
    : trimmed.startsWith('/')
      ? `#${trimmed}`
      : `#/${trimmed}`;

  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  } else {
    window.dispatchEvent(new Event('hashchange'));
  }
}

export function useHashRoute(): HashRoute {
  const [route, setRoute] = useState<HashRoute>(() => parseHash(window.location.hash));

  useEffect(() => {
    const syncRoute = (): void => {
      setRoute(parseHash(window.location.hash));
    };

    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  return route;
}
