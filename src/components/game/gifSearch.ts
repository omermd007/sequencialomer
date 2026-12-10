export interface GifResult {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
}

const ALLOWED_GIF_HOSTS = ['.giphy.com', '.tenor.com'];

export function isAllowedGifUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_GIF_HOSTS.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

function readEnv(key: 'VITE_GIPHY_API_KEY' | 'VITE_TENOR_API_KEY'): string {
  const env = import.meta.env;
  const val = env ? env[key] : undefined;
  return typeof val === 'string' ? val.trim() : '';
}

export function getGifProvider(): 'giphy' | 'tenor' | null {
  if (readEnv('VITE_GIPHY_API_KEY')) return 'giphy';
  if (readEnv('VITE_TENOR_API_KEY')) return 'tenor';
  return null;
}

// Curated reaction GIFs from GIPHY CDN so the GIF tab works right out of the box
// even before a live search API key is configured.
export const CURATED_REACTION_GIFS: readonly GifResult[] = [
  {
    id: 'calc',
    title: 'Calculated',
    previewUrl: 'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/200w.gif',
    url: 'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/giphy.gif',
  },
  {
    id: 'mindblown',
    title: 'Mind Blown',
    previewUrl: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/200w.gif',
    url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif',
  },
  {
    id: 'clap',
    title: 'Slow Clap',
    previewUrl: 'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/200w.gif',
    url: 'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/giphy.gif',
  },
  {
    id: 'fine',
    title: 'This is Fine',
    previewUrl: 'https://media.giphy.com/media/QMHoU66sBXqqLqYvGO/200w.gif',
    url: 'https://media.giphy.com/media/QMHoU66sBXqqLqYvGO/giphy.gif',
  },
  {
    id: 'nooo',
    title: 'Nooo!',
    previewUrl: 'https://media.giphy.com/media/hyyV7pnbE0FqLNBAzs/200w.gif',
    url: 'https://media.giphy.com/media/hyyV7pnbE0FqLNBAzs/giphy.gif',
  },
  {
    id: 'gg',
    title: 'Victory Dance',
    previewUrl: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/200w.gif',
    url: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/giphy.gif',
  },
  {
    id: 'sweat',
    title: 'Sweating',
    previewUrl: 'https://media.giphy.com/media/LRVnPYqM8DLag/200w.gif',
    url: 'https://media.giphy.com/media/LRVnPYqM8DLag/giphy.gif',
  },
  {
    id: 'popcorn',
    title: 'Popcorn',
    previewUrl: 'https://media.giphy.com/media/pUeXcg80cO8I8/200w.gif',
    url: 'https://media.giphy.com/media/pUeXcg80cO8I8/giphy.gif',
  },
  {
    id: 'suspicious',
    title: 'Suspicious',
    previewUrl: 'https://media.giphy.com/media/ANbD1CCdA3iI8/200w.gif',
    url: 'https://media.giphy.com/media/ANbD1CCdA3iI8/giphy.gif',
  },
] as const;

export async function searchGifs(query: string, signal?: AbortSignal): Promise<GifResult[]> {
  const trimmed = query.trim();
  const giphyKey = readEnv('VITE_GIPHY_API_KEY');
  const tenorKey = readEnv('VITE_TENOR_API_KEY');

  if (giphyKey) {
    const endpoint = trimmed
      ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(trimmed)}&limit=18&rating=pg-13`
      : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=18&rating=pg-13`;
    const res = await fetch(endpoint, { signal });
    if (!res.ok) throw new Error(`GIPHY returned ${res.status}`);
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        title?: string;
        images?: {
          fixed_width_small?: { url?: string };
          fixed_width?: { url?: string };
        };
      }>;
    };
    const out: GifResult[] = [];
    for (const item of json.data ?? []) {
      const previewUrl =
        item.images?.fixed_width_small?.url ?? item.images?.fixed_width?.url ?? '';
      const url = item.images?.fixed_width?.url ?? previewUrl;
      if (isAllowedGifUrl(previewUrl) && isAllowedGifUrl(url)) {
        out.push({ id: item.id, title: item.title || 'GIF', previewUrl, url });
      }
    }
    return out;
  }

  if (tenorKey) {
    const endpoint = trimmed
      ? `https://tenor.googleapis.com/v2/search?key=${encodeURIComponent(tenorKey)}&q=${encodeURIComponent(trimmed)}&limit=18&contentfilter=medium&media_filter=tinygif,gif`
      : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=18&contentfilter=medium&media_filter=tinygif,gif`;
    const res = await fetch(endpoint, { signal });
    if (!res.ok) throw new Error(`Tenor returned ${res.status}`);
    const json = (await res.json()) as {
      results?: Array<{
        id: string;
        content_description?: string;
        media_formats?: {
          tinygif?: { url?: string };
          gif?: { url?: string };
        };
      }>;
    };
    const out: GifResult[] = [];
    for (const item of json.results ?? []) {
      const previewUrl =
        item.media_formats?.tinygif?.url ?? item.media_formats?.gif?.url ?? '';
      const url = item.media_formats?.tinygif?.url ?? item.media_formats?.gif?.url ?? '';
      if (isAllowedGifUrl(previewUrl) && isAllowedGifUrl(url)) {
        out.push({
          id: item.id,
          title: item.content_description || 'GIF',
          previewUrl,
          url,
        });
      }
    }
    return out;
  }

  // Fallback when no API key is configured yet: filter curated reaction GIFs by title
  if (!trimmed) return [...CURATED_REACTION_GIFS];
  const lower = trimmed.toLowerCase();
  return CURATED_REACTION_GIFS.filter((g) => g.title.toLowerCase().includes(lower));
}
