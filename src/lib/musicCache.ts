import type { MusicBoxSummary, MusicTrack } from '../types.ts';

const AUDIO_CACHE_NAME = 'sonulucky-music-audio-v1';
const MUSIC_CATALOG_CACHE_KEY = 'sonulucky_music_catalog_cache_v1';
const MUSIC_BOXES_CACHE_KEY = 'sonulucky_music_boxes_cache_v1';
const MAX_CACHED_AUDIO_ITEMS = 28;
const MAX_CACHED_TRACKS_PER_BOX = 80;

const inflightAudioCache = new Set<string>();
const failedAudioCache = new Set<string>();

function canUseCacheApi(): boolean {
  return typeof window !== 'undefined' && 'caches' in window && typeof caches.open === 'function';
}

function normalizeAudioKey(url: string): string {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

export async function getCachedAudioObjectUrl(mediaUrl: string): Promise<string | null> {
  if (!mediaUrl || !canUseCacheApi()) return null;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const key = normalizeAudioKey(mediaUrl);
    const match = await cache.match(key);
    if (!match || !match.ok) return null;
    const blob = await match.blob();
    if (!blob || blob.size < 1024) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function warmAndCacheTrackAudio(mediaUrl?: string): Promise<boolean> {
  if (!mediaUrl || !canUseCacheApi()) return false;
  const key = normalizeAudioKey(mediaUrl);
  if (inflightAudioCache.has(key) || failedAudioCache.has(key)) return false;

  inflightAudioCache.add(key);
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const existing = await cache.match(key);
    if (existing && existing.ok) return true;

    const sameOrigin = key.startsWith(window.location.origin);
    const res = await fetch(key, {
      mode: sameOrigin ? 'same-origin' : 'cors',
      credentials: sameOrigin ? 'include' : 'omit',
    });

    // Only store real complete playable responses (avoid opaque 0-byte or huge broken files)
    if (!res.ok || res.type === 'opaque') {
      return false;
    }
    const contentLen = Number(res.headers.get('content-length') || 0);
    if (contentLen > 24 * 1024 * 1024) {
      return false;
    }

    await cache.put(key, res.clone());

    // Keep cache bounded so mobile storage never fills up
    const keys = await cache.keys();
    if (keys.length > MAX_CACHED_AUDIO_ITEMS) {
      const overflow = keys.length - MAX_CACHED_AUDIO_ITEMS;
      for (let i = 0; i < overflow; i++) {
        await cache.delete(keys[i]);
      }
    }
    return true;
  } catch {
    // Remember CORS-blocked / unreachable hosts briefly so we don't spam retries
    failedAudioCache.add(key);
    window.setTimeout(() => failedAudioCache.delete(key), 120_000);
    return false;
  } finally {
    inflightAudioCache.delete(key);
  }
}

export function isTrackCacheWarm(mediaUrl: string): boolean {
  return inflightAudioCache.has(normalizeAudioKey(mediaUrl));
}

export function saveMusicBoxesCache(boxes: MusicBoxSummary[]): void {
  try {
    localStorage.setItem(MUSIC_BOXES_CACHE_KEY, JSON.stringify({ at: Date.now(), boxes }));
  } catch {
    // ignore storage quota errors
  }
}

export function readMusicBoxesCache(): MusicBoxSummary[] {
  try {
    const raw = localStorage.getItem(MUSIC_BOXES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.boxes) ? parsed.boxes : [];
  } catch {
    return [];
  }
}

interface CatalogCachePayload {
  [boxKey: string]: {
    at: number;
    totalAvailable?: number;
    hasMore?: boolean;
    tracks: MusicTrack[];
  };
}

export function saveMusicCatalogBoxCache(
  boxKey: string,
  tracks: MusicTrack[],
  totalAvailable?: number,
  hasMore?: boolean
): void {
  try {
    const raw = localStorage.getItem(MUSIC_CATALOG_CACHE_KEY);
    const all: CatalogCachePayload = raw ? JSON.parse(raw) : {};
    all[boxKey] = {
      at: Date.now(),
      totalAvailable,
      hasMore,
      tracks: tracks.slice(0, MAX_CACHED_TRACKS_PER_BOX),
    };
    localStorage.setItem(MUSIC_CATALOG_CACHE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function readMusicCatalogBoxCache(boxKey: string): {
  tracks: MusicTrack[];
  totalAvailable?: number;
  hasMore?: boolean;
} | null {
  try {
    const raw = localStorage.getItem(MUSIC_CATALOG_CACHE_KEY);
    if (!raw) return null;
    const all: CatalogCachePayload = JSON.parse(raw);
    const entry = all?.[boxKey];
    if (!entry || !Array.isArray(entry.tracks) || entry.tracks.length === 0) return null;
    return {
      tracks: entry.tracks,
      totalAvailable: entry.totalAvailable,
      hasMore: entry.hasMore,
    };
  } catch {
    return null;
  }
}
