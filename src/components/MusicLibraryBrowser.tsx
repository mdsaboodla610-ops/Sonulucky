import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Heart,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  readMusicBoxesCache,
  readMusicCatalogBoxCache,
  saveMusicBoxesCache,
  saveMusicCatalogBoxCache,
} from '../lib/musicCache.ts';
import type {
  MusicBoxSummary,
  MusicLanguage,
  MusicTrack,
  StatusMusicAttachment,
} from '../types.ts';

export type MusicBoxKey = MusicLanguage | 'SavedSearches' | 'Liked' | 'MyMP3';

const FALLBACK_ARTWORK = '/src/assets/images/connect_logo_full_1795642422501.jpg';

export interface MusicBoxMeta {
  id: MusicBoxKey;
  title: string;
  subtitle: string;
  accentClass: string;
  activeClass: string;
}

const DEFAULT_BOXES: MusicBoxMeta[] = [
  {
    id: 'Heart',
    title: 'Heart Category',
    subtitle: 'Romantic & Sad Full Songs',
    accentClass: 'text-rose-400',
    activeClass: 'bg-rose-500/20 border-rose-400 text-white',
  },
  {
    id: 'Hindi',
    title: 'Hindi Bollywood',
    subtitle: 'New to Old Bollywood',
    accentClass: 'text-emerald-400',
    activeClass: 'bg-emerald-500/20 border-emerald-400 text-white',
  },
  {
    id: 'Bhojpuri',
    title: 'Bhojpuri Hits',
    subtitle: 'Pawan, Khesari & Folk',
    accentClass: 'text-amber-400',
    activeClass: 'bg-amber-500/20 border-amber-400 text-white',
  },
  {
    id: 'Punjabi',
    title: 'Punjabi Beats',
    subtitle: 'Diljit, Karan & Bhangra',
    accentClass: 'text-cyan-400',
    activeClass: 'bg-cyan-500/20 border-cyan-400 text-white',
  },
  {
    id: 'Tamil',
    title: 'Tamil Hits',
    subtitle: 'Anirudh, AR Rahman & Kollywood',
    accentClass: 'text-rose-300',
    activeClass: 'bg-rose-500/20 border-rose-400 text-white',
  },
  {
    id: 'Telugu',
    title: 'Telugu Beats',
    subtitle: 'Tollywood, DSP & Thaman Hits',
    accentClass: 'text-amber-300',
    activeClass: 'bg-amber-500/20 border-amber-400 text-white',
  },
  {
    id: 'Qawwali',
    title: 'Qawwali',
    subtitle: 'Full 10–45+ min Qawwali',
    accentClass: 'text-violet-400',
    activeClass: 'bg-violet-500/20 border-violet-400 text-white',
  },
  {
    id: 'Naat Sharif',
    title: 'Naat Sharif',
    subtitle: 'Full Naat & Hamd Collection',
    accentClass: 'text-emerald-300',
    activeClass: 'bg-emerald-500/20 border-emerald-400 text-white',
  },
  {
    id: 'Bhajan',
    title: 'Bhajan & Aarti',
    subtitle: 'Full Bhajan & Chalisa',
    accentClass: 'text-orange-400',
    activeClass: 'bg-orange-500/20 border-orange-400 text-white',
  },
  {
    id: 'Sufi',
    title: 'Sufi & Gazal',
    subtitle: 'Soulful Sufi & Ghazals',
    accentClass: 'text-pink-300',
    activeClass: 'bg-pink-500/20 border-pink-400 text-white',
  },
  {
    id: 'Haryanvi',
    title: 'Haryanvi Hits',
    subtitle: 'Desi Haryanvi & DJ',
    accentClass: 'text-teal-400',
    activeClass: 'bg-teal-500/20 border-teal-400 text-white',
  },
  {
    id: 'Bengali',
    title: 'Bengali & Regional',
    subtitle: 'Bangla & Regional Hits',
    accentClass: 'text-sky-400',
    activeClass: 'bg-sky-500/20 border-sky-400 text-white',
  },
  {
    id: 'English',
    title: 'English Pop',
    subtitle: 'Global Full-Length Hits',
    accentClass: 'text-indigo-400',
    activeClass: 'bg-indigo-500/20 border-indigo-400 text-white',
  },
  {
    id: 'SavedSearches',
    title: 'Saved Searches',
    subtitle: 'Played From Search (New → Old)',
    accentClass: 'text-amber-300',
    activeClass: 'bg-amber-500/20 border-amber-400 text-white',
  },
  {
    id: 'Liked',
    title: 'Liked Songs',
    subtitle: 'Your Hearted Tracks',
    accentClass: 'text-pink-400',
    activeClass: 'bg-pink-500/20 border-pink-400 text-white',
  },
  {
    id: 'MyMP3',
    title: 'My MP3 / Mic',
    subtitle: 'Uploads & Recordings',
    accentClass: 'text-lime-400',
    activeClass: 'bg-lime-500/20 border-lime-400 text-white',
  },
];

export function formatTrackDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function trackToStatusMusic(track: MusicTrack): StatusMusicAttachment | null {
  if (!track.mediaUrl) return null;
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    artworkUrl: track.artworkUrl,
    audioUrl: track.mediaUrl,
    language: track.language,
    durationSec: track.durationSec,
    sourceProvider: track.sourceProvider || track.sourceType,
  };
}

interface MusicLibraryBrowserProps {
  mode: 'player' | 'picker';
  userTracks: MusicTrack[];
  activeTrackId?: string | null;
  isPlaying?: boolean;
  selectedStatusMusicId?: string | null;
  onPlayTrack: (
    track: MusicTrack,
    activeList: MusicTrack[],
    queueLabel: string,
    fromSearch: boolean
  ) => void;
  onQueueUpdated?: (tracks: MusicTrack[], queueLabel: string) => void;
  onSelectForStatus?: (track: MusicTrack) => void;
  onUserTracksChanged: (tracks: MusicTrack[]) => void;
  onDeleteUserTrack?: (trackId: string) => void;
  compact?: boolean;
}

export default function MusicLibraryBrowser({
  mode,
  userTracks,
  activeTrackId,
  isPlaying = false,
  selectedStatusMusicId,
  onPlayTrack,
  onQueueUpdated,
  onSelectForStatus,
  onUserTracksChanged,
  onDeleteUserTrack,
  compact = false,
}: MusicLibraryBrowserProps) {
  const [selectedBox, setSelectedBox] = useState<MusicBoxKey>('Heart');
  const [isBoxOpen, setIsBoxOpen] = useState<boolean>(false);
  const [boxSummaries, setBoxSummaries] = useState<Record<string, MusicBoxSummary>>({});
  const [catalogByBox, setCatalogByBox] = useState<Record<string, MusicTrack[]>>({});
  const [catPageByBox, setCatPageByBox] = useState<Record<string, number>>({});
  const [catHasMoreByBox, setCatHasMoreByBox] = useState<Record<string, boolean>>({});
  const [catTotalByBox, setCatTotalByBox] = useState<Record<string, number>>({});
  const [loadingBox, setLoadingBox] = useState(false);
  const [loadingMoreBox, setLoadingMoreBox] = useState(false);
  const [boxError, setBoxError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MusicTrack[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchTotalAvailable, setSearchTotalAvailable] = useState(0);
  const [loadingMoreSearch, setLoadingMoreSearch] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [windowStart, setWindowStart] = useState(0);

  const searchAbortRef = useRef<number>(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const listContainerRef = useRef<HTMLDivElement | null>(null);

  const favoriteKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const t of userTracks) {
      if (t.isFavorite) {
        keys.add(t.id);
        keys.add(`${t.title.toLowerCase()}|${t.artist.toLowerCase()}`);
      }
    }
    return keys;
  }, [userTracks]);

  const savedSearchTracks = useMemo(
    () =>
      userTracks
        .filter((t) => t.isSavedSearch && t.mediaUrl)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [userTracks]
  );

  const likedTracks = useMemo(
    () =>
      userTracks
        .filter((t) => t.isFavorite && t.mediaUrl)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [userTracks]
  );

  const myUploadedTracks = useMemo(
    () =>
      userTracks
        .filter(
          (t) =>
            t.mediaUrl &&
            (t.sourceType === 'upload' ||
              t.sourceType === 'recording' ||
              t.isSavedSearch ||
              t.isFavorite)
        )
        .sort((a, b) => {
          const aOwn = a.sourceType === 'upload' || a.sourceType === 'recording' ? 0 : 1;
          const bOwn = b.sourceType === 'upload' || b.sourceType === 'recording' ? 0 : 1;
          if (aOwn !== bOwn) return aOwn - bOwn;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }),
    [userTracks]
  );

  const savedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const t of userTracks) {
      if (t.isSavedSearch) {
        keys.add(t.id);
        keys.add(`${t.title.toLowerCase()}|${t.artist.toLowerCase()}`);
      }
    }
    return keys;
  }, [userTracks]);

  const refreshBoxSummaries = async () => {
    try {
      const res = await apiFetch<{ boxes: MusicBoxSummary[] }>('/api/music/boxes');
      const list = res.boxes || [];
      if (list.length > 0) saveMusicBoxesCache(list);
      const map: Record<string, MusicBoxSummary> = {};
      for (const b of list) {
        map[b.id] = b;
      }
      setBoxSummaries(map);
    } catch {
      // ignore offline summary error (cached boxes stay visible)
    }
  };

  const refreshUserLibrary = async () => {
    try {
      const res = await apiFetch<{ tracks: MusicTrack[] }>('/api/music');
      if (Array.isArray(res.tracks)) {
        onUserTracksChanged(res.tracks);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const cachedBoxes = readMusicBoxesCache();
    if (cachedBoxes.length > 0) {
      const map: Record<string, MusicBoxSummary> = {};
      for (const b of cachedBoxes) map[b.id] = b;
      setBoxSummaries(map);
    }
    void refreshBoxSummaries();
    void refreshUserLibrary();
    const timer = window.setTimeout(() => void refreshBoxSummaries(), 2500);
    return () => clearTimeout(timer);
  }, []);

  const loadCategoryBox = async (box: MusicBoxKey, retryCount = 0) => {
    if (box === 'Liked' || box === 'MyMP3' || box === 'SavedSearches') {
      setBoxError(null);
      await refreshUserLibrary();
      return;
    }
    if (catalogByBox[box] && catalogByBox[box].length > 0) return;

    // Hydrate instantly from local offline/low-network metadata cache
    const cached = readMusicCatalogBoxCache(box);
    if (cached && cached.tracks.length > 0) {
      setCatalogByBox((prev) =>
        prev[box]?.length ? prev : { ...prev, [box]: cached.tracks }
      );
      if (typeof cached.totalAvailable === 'number') {
        setCatTotalByBox((prev) => prev[box] ? prev : { ...prev, [box]: cached.totalAvailable! });
      }
      if (typeof cached.hasMore === 'boolean') {
        setCatHasMoreByBox((prev) =>
          typeof prev[box] === 'boolean' ? prev : { ...prev, [box]: cached.hasMore! }
        );
      }
    }

    setLoadingBox(!(cached && cached.tracks.length > 0));
    setBoxError(null);
    try {
      const res = await apiFetch<{
        category: string;
        tracks: MusicTrack[];
        totalAvailable?: number;
        hasMore?: boolean;
        page?: number;
      }>(`/api/music/catalog?category=${encodeURIComponent(box)}&page=1`);
      const list = Array.isArray(res.tracks) ? res.tracks : [];
      if (list.length === 0 && retryCount < 2) {
        window.setTimeout(() => void loadCategoryBox(box, retryCount + 1), 650 * (retryCount + 1));
        return;
      }
      if (list.length > 0) {
        setCatalogByBox((prev) => ({ ...prev, [box]: list }));
        setCatPageByBox((prev) => ({ ...prev, [box]: 1 }));
        setCatHasMoreByBox((prev) => ({ ...prev, [box]: Boolean(res.hasMore) }));
        if (typeof res.totalAvailable === 'number') {
          setCatTotalByBox((prev) => ({ ...prev, [box]: res.totalAvailable! }));
        }
        saveMusicCatalogBoxCache(box, list, res.totalAvailable, Boolean(res.hasMore));
        void refreshBoxSummaries();
      }
    } catch (err: any) {
      if (retryCount < 1 && !(cached && cached.tracks.length > 0)) {
        window.setTimeout(() => void loadCategoryBox(box, retryCount + 1), 900);
        return;
      }
      const msg = String(err?.message || '');
      if (!(cached && cached.tracks.length > 0) && !/session expired|account not found|sign in/i.test(msg)) {
        setBoxError(msg || `Could not load ${box} songs.`);
      }
    } finally {
      setLoadingBox(false);
    }
  };

  const loadNextCategoryPage = async (box: MusicBoxKey) => {
    if (box === 'Liked' || box === 'MyMP3' || box === 'SavedSearches') return;
    if (!catHasMoreByBox[box] || loadingMoreBox) return;
    const nextPage = (catPageByBox[box] || 1) + 1;
    setLoadingMoreBox(true);
    try {
      const res = await apiFetch<{
        tracks: MusicTrack[];
        totalAvailable?: number;
        hasMore?: boolean;
      }>(`/api/music/catalog?category=${encodeURIComponent(box)}&page=${nextPage}`);
      const incoming = Array.isArray(res.tracks) ? res.tracks : [];
      setCatalogByBox((prev) => {
        const base = prev[box] || [];
        const seen = new Set(base.map((t) => t.id));
        const appended = incoming.filter((t) => !seen.has(t.id));
        const merged = [...base, ...appended];
        const meta = DEFAULT_BOXES.find((b) => b.id === box);
        if (selectedBox === box) {
          onQueueUpdated?.(merged, `Box: ${meta?.title || box}`);
        }
        return { ...prev, [box]: merged };
      });
      setCatPageByBox((prev) => ({ ...prev, [box]: nextPage }));
      setCatHasMoreByBox((prev) => ({ ...prev, [box]: Boolean(res.hasMore) && incoming.length > 0 }));
      if (typeof res.totalAvailable === 'number') {
        setCatTotalByBox((prev) => ({ ...prev, [box]: Math.max(prev[box] || 0, res.totalAvailable!) }));
      }
      setVisibleLimit((n) => n + 40);
    } catch {
      setCatHasMoreByBox((prev) => ({ ...prev, [box]: false }));
    } finally {
      setLoadingMoreBox(false);
    }
  };

  useEffect(() => {
    setVisibleLimit(40);
    void loadCategoryBox(selectedBox);
  }, [selectedBox]);

  // Debounced live full-length search (auto-opens matching songs + count immediately)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      setSearching(false);
      setSearchPage(1);
      setSearchHasMore(false);
      setSearchTotalAvailable(0);
      setLoadingMoreSearch(false);
      return;
    }

    const reqId = ++searchAbortRef.current;
    setVisibleLimit(40);
    setSearchPage(1);
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const hint =
          selectedBox !== 'Liked' && selectedBox !== 'MyMP3' && selectedBox !== 'SavedSearches'
            ? selectedBox
            : 'Hindi';
        const res = await apiFetch<{
          tracks: MusicTrack[];
          hasMore?: boolean;
          totalAvailable?: number;
        }>(
          `/api/music/search?q=${encodeURIComponent(trimmed)}&language=${encodeURIComponent(
            hint
          )}&page=1`
        );
        if (searchAbortRef.current === reqId) {
          const list = res.tracks || [];
          setSearchResults(list);
          setSearchHasMore(Boolean(res.hasMore));
          setSearchTotalAvailable(
            typeof res.totalAvailable === 'number' ? res.totalAvailable : list.length
          );
        }
      } catch {
        if (searchAbortRef.current === reqId) {
          setSearchResults([]);
          setSearchHasMore(false);
          setSearchTotalAvailable(0);
        }
      } finally {
        if (searchAbortRef.current === reqId) {
          setSearching(false);
        }
      }
    }, 260);

    return () => clearTimeout(timer);
  }, [searchQuery, selectedBox]);

  const activeBoxTracks = useMemo(() => {
    const raw =
      searchResults !== null
        ? searchResults
        : selectedBox === 'SavedSearches'
          ? savedSearchTracks
          : selectedBox === 'Liked'
            ? likedTracks
            : selectedBox === 'MyMP3'
              ? myUploadedTracks
              : catalogByBox[selectedBox] || [];

    const seen = new Set<string>();
    const deduped: MusicTrack[] = [];
    for (const t of raw) {
      const key = `${t.title.toLowerCase().replace(/[^a-z0-9]/g, '')}|${t.artist
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')}`;
      if (seen.has(t.id) || (key && seen.has(key))) continue;
      seen.add(t.id);
      if (key) seen.add(key);
      deduped.push(t);
    }
    return deduped;
  }, [
    searchResults,
    selectedBox,
    savedSearchTracks,
    likedTracks,
    myUploadedTracks,
    catalogByBox,
  ]);

  const EST_ROW_PX = 82;
  const VIRTUAL_THRESHOLD = 120;
  const VIRTUAL_WINDOW = 60;
  const VIRTUAL_OVERSCAN = 12;

  const isVirtualized = activeBoxTracks.length > VIRTUAL_THRESHOLD;
  const virtualSliceStart = isVirtualized
    ? Math.max(0, Math.min(windowStart, Math.max(0, activeBoxTracks.length - VIRTUAL_WINDOW)))
    : 0;
  const virtualSliceEnd = isVirtualized
    ? Math.min(activeBoxTracks.length, virtualSliceStart + VIRTUAL_WINDOW)
    : Math.min(activeBoxTracks.length, visibleLimit);

  const topSpacerPx = isVirtualized ? virtualSliceStart * EST_ROW_PX : 0;
  const bottomSpacerPx = isVirtualized
    ? Math.max(0, (activeBoxTracks.length - virtualSliceEnd) * EST_ROW_PX)
    : 0;

  const displayedTracks = useMemo(
    () => activeBoxTracks.slice(virtualSliceStart, virtualSliceEnd),
    [activeBoxTracks, virtualSliceStart, virtualSliceEnd]
  );

  useEffect(() => {
    setWindowStart(0);
  }, [selectedBox, searchQuery]);

  // Smooth windowed virtualization when a playlist grows to 10,000–20,000+ songs
  useEffect(() => {
    if (!isVirtualized || !listContainerRef.current) return;
    const scroller = listContainerRef.current.closest('.overflow-y-auto') as HTMLElement | null;
    if (!scroller) return;
    const onScroll = () => {
      const listEl = listContainerRef.current;
      if (!listEl) return;
      const listOffsetTop = listEl.offsetTop;
      const relTop = Math.max(0, scroller.scrollTop - listOffsetTop);
      const nextStart = Math.max(0, Math.floor(relTop / EST_ROW_PX) - VIRTUAL_OVERSCAN);
      setWindowStart((prev) => (Math.abs(prev - nextStart) >= 8 ? nextStart : prev));
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, [isVirtualized, activeBoxTracks.length]);

  const loadNextSearchPage = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed || !searchHasMore || loadingMoreSearch) return;
    const reqId = searchAbortRef.current;
    const nextPage = searchPage + 1;
    setLoadingMoreSearch(true);
    try {
      const hint =
        selectedBox !== 'Liked' && selectedBox !== 'MyMP3' && selectedBox !== 'SavedSearches'
          ? selectedBox
          : 'Hindi';
      const res = await apiFetch<{
        tracks: MusicTrack[];
        hasMore?: boolean;
        totalAvailable?: number;
      }>(
        `/api/music/search?q=${encodeURIComponent(trimmed)}&language=${encodeURIComponent(
          hint
        )}&page=${nextPage}`
      );
      if (searchAbortRef.current === reqId) {
        const incoming = res.tracks || [];
        setSearchResults((prev) => {
          const base = prev || [];
          const seen = new Set(base.map((t) => t.id));
          const appended = incoming.filter((t) => !seen.has(t.id));
          const merged = [...base, ...appended];
          onQueueUpdated?.(merged, `Search: "${trimmed}"`);
          return merged;
        });
        setSearchPage(nextPage);
        setSearchHasMore(Boolean(res.hasMore) && incoming.length > 0);
        if (typeof res.totalAvailable === 'number') {
          setSearchTotalAvailable((prev) => Math.max(prev, res.totalAvailable!));
        }
        setVisibleLimit((n) => n + 40);
      }
    } catch {
      if (searchAbortRef.current === reqId) {
        setSearchHasMore(false);
      }
    } finally {
      if (searchAbortRef.current === reqId) {
        setLoadingMoreSearch(false);
      }
    }
  };

  // Smooth auto-load on scroll using IntersectionObserver (supports deep paginated catalog + search)
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (visibleLimit < activeBoxTracks.length) {
          setVisibleLimit((n) => Math.min(activeBoxTracks.length, n + 40));
          return;
        }
        if (searchQuery.trim()) {
          if (searchHasMore && !loadingMoreSearch) {
            void loadNextSearchPage();
          }
          return;
        }
        if (catHasMoreByBox[selectedBox] && !loadingMoreBox) {
          void loadNextCategoryPage(selectedBox);
        }
      },
      { rootMargin: '280px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [
    visibleLimit,
    activeBoxTracks.length,
    searchQuery,
    searchHasMore,
    loadingMoreSearch,
    searchPage,
    selectedBox,
    catHasMoreByBox,
    loadingMoreBox,
    catPageByBox,
  ]);

  const isTrackFavorited = (t: MusicTrack) =>
    favoriteKeys.has(t.id) || favoriteKeys.has(`${t.title.toLowerCase()}|${t.artist.toLowerCase()}`);

  const isTrackSaved = (t: MusicTrack) =>
    savedKeys.has(t.id) || savedKeys.has(`${t.title.toLowerCase()}|${t.artist.toLowerCase()}`);

  const handleSaveToBox = async (track: MusicTrack) => {
    if (!track.mediaUrl) return;
    try {
      const res = await apiFetch<{ tracks: MusicTrack[] }>('/api/music/save-search', {
        method: 'POST',
        body: JSON.stringify({
          id: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album,
          language: track.language || 'Hindi',
          durationSec: track.durationSec,
          sourceProvider: track.sourceProvider || 'jiosaavn',
          mediaUrl: track.mediaUrl,
          artworkUrl: track.artworkUrl,
          year: track.year,
          releaseDate: track.releaseDate,
        }),
      });
      onUserTracksChanged(res.tracks);
    } catch {
      // ignore
    }
  };

  const handleToggleFavorite = async (track: MusicTrack) => {
    try {
      const res = await apiFetch<{ favorited: boolean; tracks: MusicTrack[] }>(
        '/api/music/favorite',
        {
          method: 'POST',
          body: JSON.stringify({
            id: track.id,
            title: track.title,
            artist: track.artist,
            album: track.album,
            language:
              track.language ||
              (selectedBox !== 'Liked' &&
              selectedBox !== 'MyMP3' &&
              selectedBox !== 'SavedSearches'
                ? selectedBox
                : 'Heart'),
            durationSec: track.durationSec,
            sourceType: track.sourceType,
            sourceProvider: track.sourceProvider,
            mediaUrl: track.mediaUrl,
            artworkUrl: track.artworkUrl,
          }),
        }
      );
      onUserTracksChanged(res.tracks);
    } catch {
      // ignore
    }
  };

  const handlePlayItem = (track: MusicTrack) => {
    const isFromSearch = searchResults !== null && Boolean(searchQuery.trim());
    const activeBoxMeta = DEFAULT_BOXES.find((b) => b.id === selectedBox) || DEFAULT_BOXES[0];
    const queueLabel = isFromSearch
      ? `Search: "${searchQuery.trim()}"`
      : `Box: ${activeBoxMeta.title}`;

    onPlayTrack(track, activeBoxTracks, queueLabel, isFromSearch);

    // Automatically save searched songs so they appear in Saved Searches (New -> Old)
    if (isFromSearch && track.mediaUrl) {
      void apiFetch<{ tracks: MusicTrack[] }>('/api/music/save-search', {
        method: 'POST',
        body: JSON.stringify({
          id: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album,
          language: track.language || 'Hindi',
          durationSec: track.durationSec,
          sourceProvider: track.sourceProvider || 'jiosaavn',
          mediaUrl: track.mediaUrl,
          artworkUrl: track.artworkUrl,
          year: track.year,
          releaseDate: track.releaseDate,
        }),
      })
        .then((res) => onUserTracksChanged(res.tracks))
        .catch(() => undefined);
    }
  };

  const activeBoxMeta = DEFAULT_BOXES.find((b) => b.id === selectedBox) || DEFAULT_BOXES[0];

  const showTrackList = Boolean(searchQuery.trim()) || isBoxOpen;

  return (
    <div className="space-y-4">
      {/* Pinned Live Full-Length Song Search Input (never drifts while scrolling) */}
      <div className="sticky top-0 z-10 -mx-1 px-1 py-1 bg-[#090F1A]/95 backdrop-blur-md">
        <div className="flex items-center gap-2.5 rounded-2xl bg-[#11192A] border border-slate-700/90 px-3.5 py-2.5 focus-within:border-emerald-500/70 shadow-sm">
          {searching ? (
            <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
          )}
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Hindi, old Hindi, Bhojpuri, Tamil, Telugu, Punjabi, Qawwali, Naat, Bhajan..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none min-w-0"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Clear song search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Clean Boxes Grid — shown when no box is opened and no search query is typed (zero clutter underneath!) */}
      {!searchQuery.trim() && !isBoxOpen && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Tap Any Language Box to Open Songs
            </h3>
            <span className="text-[11px] text-emerald-400 font-medium tabular-nums whitespace-nowrap">
              5,00,000+ Pure Catalog
            </span>
          </div>

          <div
            className={`grid gap-2.5 ${
              compact
                ? 'grid-cols-2 sm:grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
            }`}
          >
            {DEFAULT_BOXES.map((box) => {
              const summary = boxSummaries[box.id];
              const localTracks =
                box.id === 'SavedSearches'
                  ? savedSearchTracks
                  : box.id === 'Liked'
                    ? likedTracks
                    : box.id === 'MyMP3'
                      ? myUploadedTracks
                      : catalogByBox[box.id];

              const count = localTracks?.length ?? summary?.trackCount;
              const totalBoxEstimate =
                box.id === 'SavedSearches' || box.id === 'Liked' || box.id === 'MyMP3'
                  ? count
                  : catTotalByBox[box.id] ?? summary?.totalAvailable ?? count;
              const coverArtwork =
                localTracks?.[0]?.artworkUrl ||
                summary?.previewArtworks?.[0] ||
                FALLBACK_ARTWORK;
              const latestTitle =
                localTracks?.[0]?.title || summary?.latestTrackTitle || box.subtitle;

              return (
                <button
                  key={box.id}
                  type="button"
                  onClick={() => {
                    setSelectedBox(box.id);
                    setIsBoxOpen(true);
                    void loadCategoryBox(box.id);
                  }}
                  className="rounded-2xl border p-2.5 text-left transition-colors cursor-pointer flex items-center gap-2.5 min-w-0 bg-[#101827] border-slate-800/90 hover:border-emerald-500/50 hover:bg-[#141E30] text-slate-200 active:scale-[0.99]"
                >
                  {/* Visible Cover Artwork Thumbnail on Box */}
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#182338] border border-slate-700/70 shrink-0 relative flex items-center justify-center">
                    <img
                      src={coverArtwork}
                      alt={box.title}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_ARTWORK;
                      }}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Box Name + Latest Song Name + Track Count */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-xs font-bold truncate ${box.accentClass}`}>
                        {box.title}
                      </span>
                      {box.id === 'Heart' && (
                        <Heart className="w-3 h-3 text-rose-400 fill-rose-400 shrink-0" />
                      )}
                      {box.id === 'SavedSearches' && (
                        <Bookmark className="w-3 h-3 text-amber-300 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-300 truncate mt-0.5">{latestTitle}</p>
                    <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                      {typeof totalBoxEstimate === 'number'
                        ? box.id === 'SavedSearches' || box.id === 'Liked' || box.id === 'MyMP3'
                          ? `${totalBoxEstimate.toLocaleString('en-IN')} songs`
                          : `${totalBoxEstimate.toLocaleString('en-IN')}+ full songs`
                        : 'Full-length'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Box / Search Summary + Track List (ONLY rendered when user opens a box OR types in search!) */}
      {showTrackList && (
        <>
          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {!searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setIsBoxOpen(false)}
                  className="h-9 px-3 rounded-xl bg-[#141E30] hover:bg-[#1D2B45] border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Boxes</span>
                </button>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {searchQuery.trim()
                    ? `Search: "${searchQuery.trim()}"`
                    : `${activeBoxMeta.title} · Pure ${activeBoxMeta.id}`}
                </p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {loadingBox || searching
                    ? 'Loading full-length MP3 master catalog...'
                    : searchQuery.trim() && searchTotalAvailable > activeBoxTracks.length
                      ? `${activeBoxTracks.length.toLocaleString('en-IN')} loaded · ${searchTotalAvailable.toLocaleString('en-IN')}+ full-length matches`
                      : !searchQuery.trim() &&
                          (catTotalByBox[selectedBox] ??
                            boxSummaries[selectedBox]?.totalAvailable ??
                            0) > activeBoxTracks.length
                        ? `${activeBoxTracks.length.toLocaleString('en-IN')} loaded · ${(
                            catTotalByBox[selectedBox] ??
                            boxSummaries[selectedBox]?.totalAvailable ??
                            0
                          ).toLocaleString('en-IN')}+ full-length tracks`
                        : `${activeBoxTracks.length.toLocaleString('en-IN')} full-length tracks`}
                </p>
              </div>
            </div>

            {activeBoxTracks.length > 0 && (
              <button
                type="button"
                onClick={() => handlePlayItem(activeBoxTracks[0])}
                className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play All</span>
              </button>
            )}
          </div>

      {boxError && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300 flex items-center justify-between">
          <span>{boxError}</span>
          <button
            type="button"
            onClick={() => void loadCategoryBox(selectedBox)}
            className="underline font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Track List (New to Old with Clear Visible Artwork & Names) */}
      {loadingBox && activeBoxTracks.length === 0 ? (
        <div className="rounded-2xl bg-[#101827] border border-slate-800 p-8 flex flex-col items-center justify-center gap-2 text-slate-400">
          <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
          <p className="text-xs">Loading {activeBoxMeta.title} full-length songs...</p>
        </div>
      ) : activeBoxTracks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#101827] p-6 text-center text-xs text-slate-400">
          {selectedBox === 'SavedSearches'
            ? 'Search any song above and play it — it will be saved here automatically for replay.'
            : selectedBox === 'Liked'
              ? 'Tap the Heart icon on any song to save it in your Liked box.'
              : selectedBox === 'MyMP3'
                ? 'Upload an MP3/WAV file or record with your mic to see it here.'
                : 'No full-length songs matched this search. Try another song, movie, or singer.'}
        </div>
      ) : (
        <div ref={listContainerRef} className="space-y-2">
          {topSpacerPx > 0 && <div style={{ height: topSpacerPx }} aria-hidden="true" />}
          {displayedTracks.map((track, idx) => {
            const actualIndex = virtualSliceStart + idx;
            const playingThis = activeTrackId === track.id && isPlaying;
            const activeThis = activeTrackId === track.id;
            const pickedThis = selectedStatusMusicId === track.id;
            const fav = isTrackFavorited(track);
            const hasPlayableAudio = Boolean(track.mediaUrl);

            return (
              <div
                key={`${track.id}_${actualIndex}`}
                style={{ contentVisibility: 'auto', containIntrinsicSize: '78px' }}
                className={`flex items-center justify-between gap-2.5 rounded-2xl p-2.5 sm:p-3 border transition-colors ${
                  pickedThis || activeThis
                    ? 'bg-[#152339] border-emerald-500/50'
                    : 'bg-[#101827] border-slate-800/80 hover:bg-[#141E30]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handlePlayItem(track)}
                  disabled={!hasPlayableAudio}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer disabled:opacity-50"
                >
                  {/* Clear Visible Artwork Photo */}
                  <div className="relative w-13 h-13 rounded-xl overflow-hidden bg-[#172338] border border-slate-700/70 shrink-0 flex items-center justify-center">
                    <img
                      src={track.artworkUrl || FALLBACK_ARTWORK}
                      alt={track.title}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_ARTWORK;
                      }}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div
                      className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                        playingThis ? 'bg-black/55 opacity-100' : 'bg-black/45 opacity-0 hover:opacity-100'
                      }`}
                    >
                      {playingThis ? (
                        <Pause className="w-5 h-5 text-emerald-400 fill-emerald-400" />
                      ) : (
                        <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                      )}
                    </div>
                  </div>

                  {/* Song Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-white truncate">{track.title}</p>
                      {track.durationSec >= 600 && (
                        <span className="text-[10px] font-bold text-emerald-300 shrink-0 flex items-center gap-0.5">
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>Long</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 truncate">
                      {track.artist}
                      {track.album ? ` · ${track.album}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                      {formatTrackDuration(track.durationSec)}
                      {track.year ? ` · ${track.year}` : ''}
                      {track.language ? ` · ${track.language}` : ''}
                    </p>
                  </div>
                </button>

                {/* Right Controls: Save to My MP3/Saved + Like to Liked Songs */}
                <div className="flex items-center gap-1 shrink-0">
                  {mode === 'player' && hasPlayableAudio && (
                    <button
                      type="button"
                      onClick={() => void handleSaveToBox(track)}
                      className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                        isTrackSaved(track)
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'hover:bg-slate-800 text-slate-400 hover:text-amber-300'
                      }`}
                      aria-label={isTrackSaved(track) ? 'Saved in My Box' : 'Save song to Box'}
                      title={isTrackSaved(track) ? 'Saved in Saved Searches & My MP3' : 'Save song'}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${isTrackSaved(track) ? 'fill-amber-300' : ''}`}
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleToggleFavorite(track)}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      fav
                        ? 'bg-rose-500/15 text-rose-400'
                        : 'hover:bg-slate-800 text-slate-400 hover:text-rose-300'
                    }`}
                    aria-label={fav ? 'Remove from Liked' : 'Save to Liked'}
                    title={fav ? 'Liked' : 'Like song'}
                  >
                    <Heart className={`w-4 h-4 ${fav ? 'fill-rose-400' : ''}`} />
                  </button>

                  {mode === 'picker' && onSelectForStatus && hasPlayableAudio && (
                    <button
                      type="button"
                      onClick={() => onSelectForStatus(track)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        pickedThis
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[#19263D] hover:bg-emerald-500 hover:text-slate-950 text-emerald-300'
                      }`}
                    >
                      {pickedThis ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Selected</span>
                        </>
                      ) : (
                        <>
                          <Music className="w-3.5 h-3.5" />
                          <span>Use Song</span>
                        </>
                      )}
                    </button>
                  )}

                  {mode === 'player' &&
                    (track.sourceType === 'upload' ||
                      track.sourceType === 'recording' ||
                      selectedBox === 'SavedSearches') &&
                    onDeleteUserTrack && (
                      <button
                        type="button"
                        onClick={() => onDeleteUserTrack(track.id)}
                        className="w-10 h-10 rounded-xl hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                        title="Remove track"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                </div>
              </div>
            );
          })}

          {bottomSpacerPx > 0 && <div style={{ height: bottomSpacerPx }} aria-hidden="true" />}

          {/* Auto-Load Sentinel on Scroll + Clean End-of-List Stop */}
          <div ref={sentinelRef} className="py-3 text-center">
            {loadingMoreSearch || loadingMoreBox ? (
              <div className="inline-flex items-center gap-2 text-xs text-emerald-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading more full-length songs...</span>
              </div>
            ) : activeBoxTracks.length > visibleLimit ||
              (searchQuery.trim() ? searchHasMore : Boolean(catHasMoreByBox[selectedBox])) ? (
              <span className="text-[11px] text-slate-500 tabular-nums">
                Scroll for more ({(isVirtualized ? activeBoxTracks.length : displayedTracks.length).toLocaleString('en-IN')} of{' '}
                {activeBoxTracks.length.toLocaleString('en-IN')}
                {(searchQuery.trim() ? searchHasMore : catHasMoreByBox[selectedBox]) ? '+' : ''} loaded)
              </span>
            ) : (
              <span className="text-[11px] text-slate-500 tabular-nums">
                End of list · {activeBoxTracks.length.toLocaleString('en-IN')} full-length songs
              </span>
            )}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
