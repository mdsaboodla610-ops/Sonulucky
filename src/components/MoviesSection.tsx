import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  BellOff,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Film,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Settings,
  Share2,
  SkipBack,
  SkipForward,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  AppLanguage,
  MovieCommentItem,
  MovieGatewayTab,
  UserMovieState,
  UserSettings,
  YouTubeMovieItem,
} from '../types.ts';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function sanitizeBrandText(text?: string): string {
  if (!text) return '';
  return text.replace(/\byoutube\b/gi, 'sonuluckyapp');
}

function getRealPosterUrl(videoId: string, fallbackUrl?: string): string {
  if (fallbackUrl && /^https?:\/\//i.test(fallbackUrl) && !/maxresdefault\.jpg|sddefault\.jpg/i.test(fallbackUrl)) {
    return fallbackUrl;
  }
  if (!videoId) return fallbackUrl || '/pwa-192x192.png';
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function handlePosterLoad(
  e: React.SyntheticEvent<HTMLImageElement>,
  videoId: string
): void {
  if (!videoId) return;
  const img = e.currentTarget;
  // YouTube returns a 120x90 grey three-dot placeholder with HTTP 200 when a thumbnail doesn't exist
  if (img.naturalWidth <= 120 && img.naturalHeight <= 90) {
    const stage = img.dataset.thumbStage || '0';
    if (stage === '0') {
      img.dataset.thumbStage = '1';
      img.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    } else if (stage === '1') {
      img.dataset.thumbStage = '2';
      img.src = `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
    } else if (stage === '2') {
      img.dataset.thumbStage = 'done';
      img.src = `https://i.ytimg.com/vi/${videoId}/0.jpg`;
    }
  }
}

function handlePosterError(
  e: React.SyntheticEvent<HTMLImageElement>,
  videoId: string,
  originalUrl?: string
): void {
  const img = e.currentTarget;
  const stage = img.dataset.thumbStage || '0';
  if (stage === '0' && videoId) {
    img.dataset.thumbStage = '1';
    img.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  } else if (stage === '1' && videoId) {
    img.dataset.thumbStage = '2';
    img.src = `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
  } else if (stage === '2' && originalUrl && img.src !== originalUrl) {
    img.dataset.thumbStage = 'done';
    img.src = originalUrl;
  }
}

const RECENT_CARDS_KEY = 'sonulucky_recent_movie_cards_v1';
const MOVIES_CATALOG_CACHE_KEY = 'sonulucky_movies_cache_v1';

function saveMoviesCache(key: string, list: YouTubeMovieItem[], total?: number): void {
  try {
    const raw = localStorage.getItem(MOVIES_CATALOG_CACHE_KEY);
    const all: Record<string, { at: number; total?: number; items: YouTubeMovieItem[] }> = raw
      ? JSON.parse(raw)
      : {};
    all[key] = { at: Date.now(), total, items: list.slice(0, 48) };
    localStorage.setItem(MOVIES_CATALOG_CACHE_KEY, JSON.stringify(all));
  } catch {
    // ignore quota errors
  }
}

function readMoviesCache(key: string): { items: YouTubeMovieItem[]; total?: number } | null {
  try {
    const raw = localStorage.getItem(MOVIES_CATALOG_CACHE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw);
    const entry = all?.[key];
    if (!entry || !Array.isArray(entry.items) || entry.items.length === 0) return null;
    return { items: entry.items, total: entry.total };
  } catch {
    return null;
  }
}

function readRecentCardIds(): Set<string> {
  try {
    const raw = sessionStorage.getItem(RECENT_CARDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.slice(0, 48) : []);
  } catch {
    return new Set();
  }
}

function saveRecentCardIds(ids: string[]): void {
  try {
    const prev = Array.from(readRecentCardIds());
    const merged = Array.from(new Set([...ids, ...prev])).slice(0, 48);
    sessionStorage.setItem(RECENT_CARDS_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage limits
  }
}

function shuffleArray<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function dedupeAndShuffleMovies(list: YouTubeMovieItem[], avoidRecent: boolean): YouTubeMovieItem[] {
  const seen = new Set<string>();
  const unique: YouTubeMovieItem[] = [];
  for (const m of list) {
    if (!m?.videoId || seen.has(m.videoId)) continue;
    seen.add(m.videoId);
    unique.push(m);
  }
  if (!avoidRecent || unique.length <= 4) {
    return shuffleArray(unique);
  }
  const recent = readRecentCardIds();
  const fresh = shuffleArray(unique.filter((m) => !recent.has(m.videoId)));
  const older = shuffleArray(unique.filter((m) => recent.has(m.videoId)));
  const result = [...fresh, ...older];
  saveRecentCardIds(result.slice(0, 12).map((m) => m.videoId));
  return result;
}

interface MoviesSectionProps {
  lang: AppLanguage;
  currentUserId: string;
  settings?: UserSettings;
  isActiveTab: boolean;
  hasActiveMusicBar: boolean;
  resumeRequest?: { movie: YouTubeMovieItem; startSeconds: number; nonce: number } | null;
  onHistoryChanged?: () => void;
  onOpenMoviesTab: () => void;
  onPauseOtherMediaWhenMovieStarts: () => void;
  onOpenSettings?: () => void;
  onPlayerViewChange?: (state: { fullPlayer: boolean; fullscreen: boolean }) => void;
}

const CATEGORIES: Array<{ id: MovieGatewayTab; en: string; hi: string }> = [
  { id: 'All', en: 'All', hi: 'सभी' },
  { id: 'Full Movies', en: 'Full Movies', hi: 'फ़ुल मूवीज़' },
  { id: 'Comedy', en: 'Comedy', hi: 'कॉमेडी' },
  { id: 'Action', en: 'Action', hi: 'एक्शन' },
  { id: 'South Dubbed', en: 'South Dubbed', hi: 'साउथ डब्ड' },
  { id: '90s Classic', en: '90s Classic', hi: '90s क्लासिक' },
  { id: 'Bhojpuri', en: 'Bhojpuri', hi: 'भोजपुरी' },
  { id: 'Tamil', en: 'Tamil', hi: 'तमिल' },
  { id: 'Punjabi', en: 'Punjabi', hi: 'पंजाबी' },
  { id: 'Horror', en: 'Horror', hi: 'हॉरर' },
  { id: 'Romance', en: 'Romance', hi: 'रोमांस' },
  { id: 'Hollywood', en: 'Hollywood', hi: 'हॉलीवुड' },
  { id: 'Videos', en: 'Videos', hi: 'वीडियो' },
  { id: 'Saved', en: 'Saved', hi: 'सेव्ड' },
  { id: 'Subscribed', en: 'Subscribed', hi: 'सब्सक्राइब्ड' },
];

const QUALITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'highres', label: '2160p 4K' },
  { value: 'hd1440', label: '1440p' },
  { value: 'hd1080', label: '1080p' },
  { value: 'hd720', label: '720p' },
  { value: 'large', label: '480p' },
  { value: 'medium', label: '360p' },
  { value: 'default', label: 'Auto (Adaptive)' },
];

const QUALITY_LABEL_MAP: Record<string, string> = {
  highres: '4K',
  hd2160: '4K',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
  default: 'Auto',
};

function formatRealQualityLabel(raw?: string | null): string {
  if (!raw) return 'Auto';
  return QUALITY_LABEL_MAP[raw] || raw;
}

function getResolutionBadgeClasses(badge?: YouTubeMovieItem['resolutionBadge']): string {
  if (badge === '4K') return 'bg-amber-400 text-slate-950';
  if (badge === '1080p') return 'bg-emerald-500 text-slate-950';
  if (badge === '720p') return 'bg-sky-500 text-slate-950';
  return 'bg-slate-800/95 text-slate-200 border border-slate-600/70';
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const QUICK_SEARCH_TERMS = [
  'Akshay Kumar Comedy',
  'South Hindi Dubbed 4K',
  '90s Bollywood',
  'Kapil Sharma',
  'Bhojpuri Full Movie',
  'Horror Movie Hindi',
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatCompact(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(n));
}

function formatRelativeTime(iso: string, lang: AppLanguage): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return lang === 'hi' ? 'अभी' : 'just now';
  if (min < 60) return lang === 'hi' ? `${min} मिनट पहले` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return lang === 'hi' ? `${hr} घंटे पहले` : `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return lang === 'hi' ? `${day} दिन पहले` : `${day}d ago`;
}

const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const QUALITY_LADDER = ['highres', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small'];

function getSafeYouTubeWatchUrl(videoId?: string): string | null {
  if (!videoId || !YT_VIDEO_ID_RE.test(videoId)) return null;
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

function getNetworkAdaptiveProfile(): {
  tier: 'fast' | 'medium' | 'slow';
  targetQuality: string;
  minQuality: string;
  label: string;
} {
  try {
    const conn = (navigator as any)?.connection || (navigator as any)?.mozConnection || (navigator as any)?.webkitConnection;
    const effectiveType = String(conn?.effectiveType || '').toLowerCase();
    const downlink = Number(conn?.downlink || 0);
    const saveData = Boolean(conn?.saveData);

    if (saveData || effectiveType === 'slow-2g' || effectiveType === '2g' || (downlink > 0 && downlink < 1.8)) {
      return { tier: 'slow', targetQuality: 'medium', minQuality: 'small', label: 'Adaptive (Low Net)' };
    }
    if (effectiveType === '3g' || (downlink > 0 && downlink < 4.5)) {
      return { tier: 'medium', targetQuality: 'hd720', minQuality: 'medium', label: 'Adaptive (720p)' };
    }
  } catch {
    // ignore missing Network Information API
  }
  return { tier: 'fast', targetQuality: 'hd1080', minQuality: 'large', label: 'Adaptive (HD)' };
}

function getNextLowerQuality(currentQ: string, available: string[]): string {
  const usable = QUALITY_LADDER.filter((q) => available.length === 0 || available.includes(q));
  const idx = usable.indexOf(currentQ);
  if (idx !== -1 && idx + 1 < usable.length) return usable[idx + 1];
  if (currentQ === 'hd1080' || currentQ === 'hd1440' || currentQ === 'highres') return 'hd720';
  if (currentQ === 'hd720') return 'large';
  if (currentQ === 'large') return 'medium';
  return 'small';
}

// Singleton loader for official YouTube IFrame Player API with timeout & retry recovery
let ytApiPromise: Promise<any> | null = null;
function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    let settled = false;
    let poll = 0;
    let timeout = 0;

    const cleanup = () => {
      if (poll) clearInterval(poll);
      if (timeout) clearTimeout(timeout);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      ytApiPromise = null;
      reject(err);
    };

    const succeed = (YT: any) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(YT);
    };

    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) {
        try {
          prev();
        } catch {
          // ignore previous listener error
        }
      }
      if (window.YT && window.YT.Player) succeed(window.YT);
    };

    const existing = document.querySelector<HTMLScriptElement>('script[src*="youtube.com/iframe_api"]');
    if (existing && existing.dataset.failed === '1') {
      existing.remove();
    }
    const currentScript = document.querySelector<HTMLScriptElement>('script[src*="youtube.com/iframe_api"]');
    if (!currentScript) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => {
        s.dataset.failed = '1';
        fail(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(s);
    }

    // Poll fallback in case API already fired before listener attached
    poll = window.setInterval(() => {
      if (window.YT && window.YT.Player) {
        succeed(window.YT);
      }
    }, 150);

    // Timeout guard so slow/blocked networks never hang forever on a spinner
    timeout = window.setTimeout(() => {
      const stuck = document.querySelector<HTMLScriptElement>('script[src*="youtube.com/iframe_api"]');
      if (stuck && !(window.YT && window.YT.Player)) {
        stuck.dataset.failed = '1';
      }
      fail(new Error('YouTube IFrame API timed out'));
    }, 15000);
  });
  return ytApiPromise;
}

const DEFAULT_USER_STATE: UserMovieState = {
  likedIds: [],
  dislikedIds: [],
  savedIds: [],
  savedMovies: [],
  subscribedChannels: [],
  historyIds: [],
  historyEntries: [],
  syncedSources: [],
};

export default function MoviesSection({
  lang,
  currentUserId,
  settings,
  isActiveTab,
  hasActiveMusicBar,
  resumeRequest,
  onHistoryChanged,
  onOpenMoviesTab,
  onPauseOtherMediaWhenMovieStarts,
  onOpenSettings,
  onPlayerViewChange,
}: MoviesSectionProps) {
  const isHi = lang === 'hi';

  // Catalog & Search
  const [category, setCategory] = useState<MovieGatewayTab>('All');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState<string | null>(null);
  const [items, setItems] = useState<YouTubeMovieItem[]>([]);
  const [totalCatalogCount, setTotalCatalogCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // User persistent engagement state
  const [userState, setUserState] = useState<UserMovieState>(DEFAULT_USER_STATE);

  // Player state
  const [activeMovie, setActiveMovie] = useState<YouTubeMovieItem | null>(null);
  const [queue, setQueue] = useState<YouTubeMovieItem[]>([]);
  const [isMini, setIsMini] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [forceRotatedLandscape, setForceRotatedLandscape] = useState(false);
  const [landscapeRotationDeg, setLandscapeRotationDeg] = useState<0 | 90 | -90 | 180>(90);
  const [showFsControls, setShowFsControls] = useState(false);
  const [videoZoom, setVideoZoom] = useState(1);
  const [showZoomBadge, setShowZoomBadge] = useState(false);
  const [showBrandTag, setShowBrandTag] = useState(true);
  const [featuredIdx, setFeaturedIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seekingTime, setSeekingTime] = useState<number | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(Boolean(settings?.moviePrefs?.loopPlayback));
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(false);
  const [quality, setQuality] = useState<string>(
    settings?.moviePrefs?.defaultQuality === '720p'
      ? 'hd720'
      : settings?.moviePrefs?.defaultQuality === '480p'
        ? 'large'
        : settings?.moviePrefs?.defaultQuality === 'auto'
          ? 'default'
          : 'hd1080'
  );
  const [actualQuality, setActualQuality] = useState<string>('');
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [qualityNotice, setQualityNotice] = useState<string | null>(null);
  const [findingHdMirror, setFindingHdMirror] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<{ side: 'left' | 'right'; text: string } | null>(
    null
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [playbackUnavailable, setPlaybackUnavailable] = useState(false);
  const [playbackErrorReason, setPlaybackErrorReason] = useState<
    'embed_blocked' | 'timeout' | 'api_failed' | 'network' | null
  >(null);
  const [fallbackPosterBroken, setFallbackPosterBroken] = useState(false);
  const [adaptiveNote, setAdaptiveNote] = useState<string | null>(null);
  const [showSyncDrawer, setShowSyncDrawer] = useState(false);
  const [syncInputUrl, setSyncInputUrl] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncedSources, setSyncedSources] = useState<
    Array<{ id: string; sourceType: 'channel' | 'playlist'; feedId: string; title: string; url: string; lastSyncedAt: string; uploadCount: number }>
  >([]);

  useEffect(() => {
    // Strictly keep Movies auto-switch OFF so only the user's chosen movie ever plays
    setAutoPlayNext(false);
    if (typeof settings?.moviePrefs?.loopPlayback === 'boolean') {
      setLoopEnabled(settings.moviePrefs.loopPlayback);
    }
    if (settings?.moviePrefs?.defaultQuality) {
      const qMap: Record<string, string> = {
        '1080p': 'hd1080',
        '720p': 'hd720',
        '480p': 'large',
        auto: 'default',
      };
      setQuality(qMap[settings.moviePrefs.defaultQuality] || 'hd1080');
    }
  }, [
    settings?.moviePrefs?.loopPlayback,
    settings?.moviePrefs?.defaultQuality,
  ]);

  // Comments
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<MovieCommentItem[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Refs for persistent YouTube IFrame Player
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const fullscreenHostRef = useRef<HTMLDivElement | null>(null);
  const playerWrapperRef = useRef<HTMLDivElement | null>(null);
  const zoomAutoFsRef = useRef<boolean>(false);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const gridSentinelRef = useRef<HTMLDivElement | null>(null);
  const queueSentinelRef = useRef<HTMLDivElement | null>(null);
  const brandHideTimerRef = useRef<number | null>(null);
  const fsControlsTimerRef = useRef<number | null>(null);
  const zoomBadgeTimerRef = useRef<number | null>(null);
  const pinchStartDistRef = useRef<number>(0);
  const pinchStartZoomRef = useRef<number>(1);
  const didPinchRef = useRef<boolean>(false);
  const wasActiveTabRef = useRef<boolean>(isActiveTab);
  const ytPlayerRef = useRef<any>(null);
  const ytReadyRef = useRef(false);
  const pendingVideoIdRef = useRef<string | null>(null);
  const wakeLockRef = useRef<any>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'center' | 'right' }>({
    time: 0,
    side: 'center',
  });
  const activeMovieRef = useRef<YouTubeMovieItem | null>(null);
  const queueRef = useRef<YouTubeMovieItem[]>([]);
  const loopRef = useRef(loopEnabled);
  const autoPlayRef = useRef(autoPlayNext);
  const qualityRef = useRef(quality);
  const qualityVerifyTimerRef = useRef<number | null>(null);
  const loadWatchdogTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const stallStepCountRef = useRef(0);
  const hasPlayedOnceForCurrentRef = useRef(false);
  const mountAttemptRef = useRef(0);
  const embedErrorCountRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const hostModeRef = useRef<'nocookie' | 'youtube'>('youtube');
  const triedAltHostForIdRef = useRef<string | null>(null);
  const triedAltMirrorForIdRef = useRef<string | null>(null);
  const pendingStartSecRef = useRef<number>(0);
  const lastSavedPosRef = useRef<{ id: string; pos: number }>({ id: '', pos: -1 });
  const createPlayerFnRef = useRef<((videoId: string, host: 'nocookie' | 'youtube', startSec: number) => void) | null>(null);

  useEffect(() => {
    activeMovieRef.current = activeMovie;
    setActualQuality('');
    setAvailableQualities([]);
    setQualityNotice(null);
    setFallbackPosterBroken(false);
    setAdaptiveNote(null);
  }, [activeMovie]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    loopRef.current = loopEnabled;
  }, [loopEnabled]);

  useEffect(() => {
    autoPlayRef.current = autoPlayNext;
  }, [autoPlayNext]);

  useEffect(() => {
    qualityRef.current = quality;
  }, [quality]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  // Load user movie state + synced channel/playlist sources once
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [stateRes, srcRes] = await Promise.all([
          apiFetch<{ state: UserMovieState }>('/api/movies/state'),
          apiFetch<{ sources: typeof syncedSources }>('/api/movies/sources').catch(() => ({ sources: [] })),
        ]);
        if (!cancelled && stateRes.state) setUserState(stateRes.state);
        if (!cancelled && Array.isArray(srcRes.sources)) setSyncedSources(srcRes.sources);
      } catch {
        // ignore startup error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveHistoryProgress = useCallback(
    (movie: YouTubeMovieItem | null, posSec: number, durSec: number, force = false) => {
      if (!movie?.videoId) return;
      const safePos = Math.max(0, Math.round(posSec));
      if (
        !force &&
        lastSavedPosRef.current.id === movie.videoId &&
        Math.abs(lastSavedPosRef.current.pos - safePos) < 5
      ) {
        return;
      }
      lastSavedPosRef.current = { id: movie.videoId, pos: safePos };
      void apiFetch('/api/history', {
        method: 'POST',
        body: JSON.stringify({
          id: movie.videoId,
          kind: movie.isFullMovie ? 'movie' : 'video',
          title: movie.title,
          subtitle: movie.channelName,
          thumbnailUrl: getRealPosterUrl(movie.videoId, movie.thumbnailUrl),
          durationSec: Math.round(durSec || movie.durationSec || 0),
          positionSec: safePos,
          movie,
        }),
      })
        .then(() => {
          onHistoryChanged?.();
        })
        .catch(() => {});
    },
    [onHistoryChanged]
  );

  // Load catalog when category / activeQuery / channelFilter changes
  const fetchCatalog = useCallback(
    async (opts?: { forceRefresh?: boolean; qOverride?: string; catOverride?: MovieGatewayTab }) => {
      const q = opts?.qOverride !== undefined ? opts.qOverride : activeQuery;
      const cat = opts?.catOverride !== undefined ? opts.catOverride : category;
      if (opts?.forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);

      const cacheKey = q ? `search:${q.toLowerCase()}` : `cat:${cat}`;
      const cached = !channelFilter && !opts?.forceRefresh ? readMoviesCache(cacheKey) : null;
      if (cached && cached.items.length > 0) {
        setItems(cached.items);
        if (cached.total) setTotalCatalogCount(cached.total);
        setLoading(false);
      }

      try {
        if (channelFilter && !q) {
          const res = await apiFetch<{ channelName: string; items: YouTubeMovieItem[] }>(
            `/api/movies/channel?name=${encodeURIComponent(channelFilter)}`
          );
          setItems(res.items || []);
        } else {
          const params = new URLSearchParams();
          params.set('category', cat);
          if (q) params.set('q', q);
          if (opts?.forceRefresh) params.set('refresh', '1');
          let res: {
            items: YouTubeMovieItem[];
            total: number;
            hasMore?: boolean;
            directVideoId?: string;
          };
          try {
            res = await apiFetch(`/api/movies/catalog?${params.toString()}`);
          } catch {
            // Single low-network retry before falling back to cached list / error message
            await new Promise((r) => window.setTimeout(r, 700));
            res = await apiFetch(`/api/movies/catalog?${params.toString()}`);
          }
          const rawList = res.items || [];
          let list = rawList;
          if (!q && !channelFilter && category !== 'Saved' && category !== 'Subscribed' && !res.directVideoId) {
            list = dedupeAndShuffleMovies(rawList, true);
            setFeaturedIdx(Math.floor(Math.random() * Math.min(12, Math.max(1, list.length))));
          } else {
            const seen = new Set<string>();
            list = rawList.filter((m) => {
              if (!m?.videoId || seen.has(m.videoId)) return false;
              seen.add(m.videoId);
              return true;
            });
          }
          setItems(list);
          setPage(1);
          setHasMore(Boolean(res.hasMore));
          if (list.length > 0 && !res.directVideoId) {
            saveMoviesCache(cacheKey, list, res.total);
          }
          if (res.total && !q) {
            setTotalCatalogCount(res.total);
          } else if (res.total) {
            setTotalCatalogCount((prev) => Math.max(prev, res.total));
          }
          // If user pasted a direct YouTube link, launch it right away!
          if (res.directVideoId && list[0]?.videoId === res.directVideoId) {
            openMovie(list[0], list, 0);
          }
        }
      } catch (err: any) {
        if (!(cached && cached.items.length > 0)) {
          setErrorMsg(
            err?.message ||
              (isHi ? 'अभी मूवी लोड नहीं हो सकी। रिफ़्रेश करें।' : 'Unable to load movies right now.')
          );
        } else {
          showToast(
            isHi ? 'कम नेटवर्क — सेव की गई सूची दिखाई गई है' : 'Low network — showing cached movies'
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeQuery, category, channelFilter, isHi]
  );

  // Automatic Infinite Scroll loader (works for BOTH browse grid and player More Full Movies list!)
  const loadMoreMovies = useCallback(async () => {
    if (loading || refreshing || loadingMore || !hasMore || channelFilter) return;
    if (category === 'Saved' || category === 'Subscribed') return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams();
      params.set('category', category);
      params.set('page', String(nextPage));
      if (activeQuery) params.set('q', activeQuery);
      const res = await apiFetch<{ items: YouTubeMovieItem[]; hasMore?: boolean }>(
        `/api/movies/catalog?${params.toString()}`
      );
      const incoming = res.items || [];
      setItems((prev) => {
        const seen = new Set(prev.map((m) => m.videoId));
        const fresh = incoming.filter((m) => !seen.has(m.videoId));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      setQueue((prev) => {
        if (prev.length === 0) return prev;
        const seen = new Set(prev.map((m) => m.videoId));
        const fresh = incoming.filter((m) => !seen.has(m.videoId));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      setTotalCatalogCount((prev) => prev + incoming.length);
      setPage(nextPage);
      setHasMore(Boolean(res.hasMore) && nextPage < 30);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [loading, refreshing, loadingMore, hasMore, channelFilter, category, page, activeQuery]);

  // Observe scroll sentinels so scrolling up/down automatically opens fresh movies/videos
  useEffect(() => {
    const targets = [gridSentinelRef.current, queueSentinelRef.current].filter(
      (el): el is HTMLDivElement => Boolean(el)
    );
    if (targets.length === 0 || !hasMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void loadMoreMovies();
        }
      },
      { rootMargin: '320px' }
    );
    for (const t of targets) io.observe(t);
    return () => io.disconnect();
  }, [hasMore, loadMoreMovies, activeMovie?.videoId, isMini, isActiveTab]);

  // Show SONULUCKYAPP tag whenever paused/stopped/buffering; auto-hide 10 seconds after playback starts!
  useEffect(() => {
    if (brandHideTimerRef.current) {
      clearTimeout(brandHideTimerRef.current);
      brandHideTimerRef.current = null;
    }
    if (!activeMovie) {
      setShowBrandTag(false);
      return;
    }
    if (!isPlaying || isBuffering) {
      setShowBrandTag(true);
      return;
    }
    setShowBrandTag(true);
    brandHideTimerRef.current = window.setTimeout(() => {
      setShowBrandTag(false);
    }, 10000);
    return () => {
      if (brandHideTimerRef.current) {
        clearTimeout(brandHideTimerRef.current);
        brandHideTimerRef.current = null;
      }
    };
  }, [isPlaying, isBuffering, activeMovie?.videoId]);

  // Preload YouTube IFrame API immediately when Movies tab is active so first tap starts in ~1s
  useEffect(() => {
    if (isActiveTab) {
      void loadYouTubeIframeApi().catch(() => {
        // Silent background preload failure; explicit playback retry surfaces clean UI fallback
      });
    }
  }, [isActiveTab]);

  // Prefetch catalog once when Movies tab is first opened, or when filters/category change
  const hasLoadedOnceRef = useRef(false);
  useEffect(() => {
    if (isActiveTab && !hasLoadedOnceRef.current) {
      hasLoadedOnceRef.current = true;
      void fetchCatalog();
    }
  }, [isActiveTab, fetchCatalog]);

  useEffect(() => {
    if (!hasLoadedOnceRef.current) return;
    void fetchCatalog();
  }, [fetchCatalog]);

  // Auto-rotate the featured spotlight movie every 6 seconds while browsing
  const showSpotlight =
    !activeQuery &&
    !channelFilter &&
    category !== 'Saved' &&
    category !== 'Subscribed' &&
    items.length > 0;
  const isViewingFullPlayer = Boolean(activeMovie && isActiveTab && !isMini);
  const isImmersiveFs = Boolean(
    isActiveTab && activeMovie && (isFullscreen || pseudoFullscreen || forceRotatedLandscape || videoZoom > 1.05)
  );
  useEffect(() => {
    onPlayerViewChange?.({
      fullPlayer: isViewingFullPlayer,
      fullscreen: isImmersiveFs,
    });
  }, [isViewingFullPlayer, isImmersiveFs, onPlayerViewChange]);

  // Apply pure-black edge-to-edge immersive mode class & status-bar theme-color during fullscreen/rotated/zoom playback
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (isImmersiveFs) {
      html.classList.add('immersive-video-fs');
      body.classList.add('immersive-video-fs');
      themeMeta?.setAttribute('content', '#000000');
    } else {
      html.classList.remove('immersive-video-fs');
      body.classList.remove('immersive-video-fs');
      themeMeta?.setAttribute('content', '#090F1A');
    }
    return () => {
      html.classList.remove('immersive-video-fs');
      body.classList.remove('immersive-video-fs');
      themeMeta?.setAttribute('content', '#090F1A');
    };
  }, [isImmersiveFs]);

  useEffect(() => {
    if (!isActiveTab || !showSpotlight || isViewingFullPlayer || items.length <= 1) return;
    const poolLen = Math.min(items.length, 16);
    const id = window.setInterval(() => {
      setFeaturedIdx((prev) => (prev + 1) % poolLen);
    }, 6000);
    return () => clearInterval(id);
  }, [isActiveTab, showSpotlight, isViewingFullPlayer, items.length]);

  // Fresh Fisher-Yates shuffle every time user returns to Movies tab (zero repeated order)
  useEffect(() => {
    if (
      !wasActiveTabRef.current &&
      isActiveTab &&
      !activeQuery &&
      !channelFilter &&
      category !== 'Saved' &&
      category !== 'Subscribed'
    ) {
      setItems((prev) => {
        if (prev.length < 2) return prev;
        return dedupeAndShuffleMovies(prev, true);
      });
      setFeaturedIdx(Math.floor(Math.random() * 12));
    }
    wasActiveTabRef.current = isActiveTab;
  }, [isActiveTab, activeQuery, channelFilter, category]);

  // Reset pinch zoom whenever switching or closing a movie
  useEffect(() => {
    setVideoZoom(1);
    setShowZoomBadge(false);
    pinchStartDistRef.current = 0;
    pinchStartZoomRef.current = 1;
    didPinchRef.current = false;
  }, [activeMovie?.videoId]);

  // Auto-enter clean landscape fullscreen when rotating a phone horizontally to EITHER side, and sync +90/-90° rotation
  useEffect(() => {
    if (!activeMovie || !isActiveTab || isMini) return;
    const autoRotateEnabled = settings?.moviePrefs?.autoRotateLandscape ?? true;
    const handleOrientation = () => {
      const screenAngle =
        typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number'
          ? screen.orientation.angle
          : typeof (window as any).orientation === 'number'
            ? Number((window as any).orientation)
            : 0;
      if (screenAngle === 270 || screenAngle === -90) {
        setLandscapeRotationDeg(-90);
      } else if (screenAngle === 90) {
        setLandscapeRotationDeg(90);
      }

      const minSide = Math.min(window.innerWidth, window.innerHeight);
      const isLandscapeViewport = window.innerWidth > window.innerHeight;
      if (isLandscapeViewport) {
        setForceRotatedLandscape(false);
        if (autoRotateEnabled && minSide <= 900) {
          setPseudoFullscreen(true);
          setShowFsControls(false);
        }
      } else if (minSide <= 900 && !isFullscreen && !forceRotatedLandscape) {
        setPseudoFullscreen(false);
      }
    };
    window.addEventListener('orientationchange', handleOrientation);
    window.addEventListener('resize', handleOrientation);
    return () => {
      window.removeEventListener('orientationchange', handleOrientation);
      window.removeEventListener('resize', handleOrientation);
    };
  }, [activeMovie, isActiveTab, isMini, isFullscreen, forceRotatedLandscape, settings?.moviePrefs?.autoRotateLandscape]);

  // Clean up zoom badge timer on unmount
  useEffect(() => {
    return () => {
      if (zoomBadgeTimerRef.current) clearTimeout(zoomBadgeTimerRef.current);
    };
  }, []);

  // Wake lock while movie is playing
  useEffect(() => {
    let active = true;
    const manageWakeLock = async () => {
      try {
        if (activeMovie && isPlaying && 'wakeLock' in navigator) {
          if (!wakeLockRef.current) {
            wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
          }
        } else if (wakeLockRef.current) {
          await wakeLockRef.current.release();
          wakeLockRef.current = null;
        }
      } catch {
        // ignore unsupported wake lock
      }
    };
    if (active) void manageWakeLock();
    return () => {
      active = false;
    };
  }, [activeMovie, isPlaying]);

  // Cleanup wake lock, timers, and player on unmount
  useEffect(() => {
    return () => {
      if (loadWatchdogTimerRef.current) clearTimeout(loadWatchdogTimerRef.current);
      if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
      if (qualityVerifyTimerRef.current) clearTimeout(qualityVerifyTimerRef.current);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Dynamically adapt quality target when network speeds up or drops (Wi-Fi/5G <-> slow 4G/3G)
  useEffect(() => {
    const conn = (navigator as any)?.connection || (navigator as any)?.mozConnection || (navigator as any)?.webkitConnection;
    if (!conn?.addEventListener) return;
    const onNetChange = () => {
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current || !activeMovieRef.current) return;
      const profile = getNetworkAdaptiveProfile();
      try {
        const desired = qualityRef.current;
        if (desired === 'default') {
          p.setPlaybackQualityRange?.(profile.minQuality, profile.targetQuality);
          p.setPlaybackQuality?.(profile.targetQuality);
          setAdaptiveNote(profile.tier === 'slow' ? (isHi ? 'कम नेटवर्क — स्मूद क्वालिटी सक्रिय' : 'Low network — adaptive smooth mode') : null);
        } else if (profile.tier === 'slow') {
          p.setPlaybackQualityRange?.('small', 'large');
          setAdaptiveNote(isHi ? 'कम नेटवर्क — बफ़रिंग रोकने को क्वालिटी एडजस्ट' : 'Low network — preventing buffering');
        } else {
          p.setPlaybackQualityRange?.('medium', desired);
          setAdaptiveNote(null);
        }
      } catch {
        // ignore
      }
    };
    conn.addEventListener('change', onNetChange);
    return () => conn.removeEventListener('change', onNetChange);
  }, [isHi]);

  // Listen to fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs && screen.orientation && typeof (screen.orientation as any).unlock === 'function') {
        try {
          (screen.orientation as any).unlock();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Compute Next / Previous in Queue
  const activeIndex = useMemo(() => {
    if (!activeMovie || queue.length === 0) return -1;
    return queue.findIndex((m) => m.videoId === activeMovie.videoId);
  }, [activeMovie, queue]);

  const upNextMovie = useMemo(() => {
    if (!activeMovie || queue.length <= 1) return null;
    const idx = activeIndex === -1 ? 0 : (activeIndex + 1) % queue.length;
    const candidate = queue[idx];
    return candidate && candidate.videoId !== activeMovie.videoId ? candidate : null;
  }, [activeMovie, queue, activeIndex]);

  const relatedMovies = useMemo(() => {
    if (!activeMovie) return queue;
    const list = queue.filter((m) => m.videoId !== activeMovie.videoId);
    // Keep upNext at the top just like the reference screenshot
    if (upNextMovie) {
      return [upNextMovie, ...list.filter((m) => m.videoId !== upNextMovie.videoId)];
    }
    return list;
  }, [activeMovie, queue, upNextMovie]);

  const clearPlaybackWatchdogs = useCallback(() => {
    if (loadWatchdogTimerRef.current) {
      clearTimeout(loadWatchdogTimerRef.current);
      loadWatchdogTimerRef.current = null;
    }
    if (stallTimerRef.current) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const applySmartAdaptiveQuality = useCallback((player: any, reason: 'ready' | 'playing') => {
    try {
      const profile = getNetworkAdaptiveProfile();
      const desired = qualityRef.current || 'default';
      if (desired === 'default') {
        // Smart adaptive: high HD/1080p on good network, smooth floor on slow 4G/5G drops
        player.setPlaybackQualityRange?.(profile.minQuality, profile.targetQuality);
        player.setPlaybackQuality?.(profile.targetQuality);
        setAdaptiveNote(
          profile.tier === 'slow'
            ? isHi
              ? 'कम नेटवर्क — स्मूद प्लेबैक के लिए क्वालिटी एडजस्ट'
              : 'Low network — smooth adaptive quality'
            : null
        );
      } else if (profile.tier === 'slow' && reason === 'ready') {
        // Avoid infinite start-up freeze on slow connections even when HD was preferred
        player.setPlaybackQualityRange?.('small', desired);
        player.setPlaybackQuality?.('medium');
        setAdaptiveNote(
          isHi
            ? 'कम नेटवर्क — तेज़ शुरुआत के लिए ऑटो एडजस्ट'
            : 'Low network — starting smoothly, will boost on fast data'
        );
      } else {
        const rawLevels: string[] = player.getAvailableQualityLevels?.() || [];
        const levels = Array.isArray(rawLevels) ? rawLevels.filter((l) => l && l !== 'auto') : [];
        const effectiveTarget =
          levels.length > 0 && !levels.includes(desired) ? levels[0] : desired;
        if (levels.length > 0 && !levels.includes(desired) && reason === 'playing') {
          setQualityNotice(
            isHi
              ? `${formatRealQualityLabel(desired)} इस वीडियो में उपलब्ध नहीं है — सबसे हाई ${formatRealQualityLabel(effectiveTarget)} चालू`
              : `${formatRealQualityLabel(desired)} unavailable — playing highest available ${formatRealQualityLabel(effectiveTarget)}`
          );
        }
        // Honor user's target ceiling (or highest available) while keeping a safe adaptive lower bound so drops don't freeze
        const floor = profile.tier === 'fast' ? 'medium' : 'small';
        player.setPlaybackQualityRange?.(floor, effectiveTarget);
        player.setPlaybackQuality?.(effectiveTarget);
      }
    } catch {
      // ignore
    }
  }, [isHi]);

  const startLoadWatchdog = useCallback(
    (movie: YouTubeMovieItem) => {
      if (loadWatchdogTimerRef.current) clearTimeout(loadWatchdogTimerRef.current);
      loadWatchdogTimerRef.current = window.setTimeout(() => {
        if (activeMovieRef.current?.videoId !== movie.videoId) return;
        if (hasPlayedOnceForCurrentRef.current) return;
        // First timeout: silently try alternate YouTube embed host for the SAME video
        if (triedAltHostForIdRef.current !== movie.videoId) {
          triedAltHostForIdRef.current = movie.videoId;
          const nextHost: 'nocookie' | 'youtube' = hostModeRef.current === 'youtube' ? 'nocookie' : 'youtube';
          createPlayerFnRef.current?.(movie.videoId, nextHost, pendingStartSecRef.current);
          return;
        }
        // Second timeout: stop spinner cleanly and show Retry + Open in YouTube
        setIsBuffering(false);
        setIsPlaying(false);
        setPlaybackErrorReason('timeout');
        setPlaybackUnavailable(true);
      }, 9500);
    },
    []
  );

  // Open & play a movie or video (with optional exact resume startSeconds)
  const openMovie = useCallback(
    (movie: YouTubeMovieItem, sourceQueue?: YouTubeMovieItem[], startSeconds = 0) => {
      onPauseOtherMediaWhenMovieStarts();
      clearPlaybackWatchdogs();
      embedErrorCountRef.current = 0;
      stallStepCountRef.current = 0;
      hasPlayedOnceForCurrentRef.current = false;
      triedAltHostForIdRef.current = null;
      triedAltMirrorForIdRef.current = null;
      hostModeRef.current = 'youtube';
      pendingStartSecRef.current = Math.max(0, Math.floor(startSeconds));
      setPlaybackUnavailable(false);
      setPlaybackErrorReason(null);
      setFallbackPosterBroken(false);
      setAdaptiveNote(null);
      setActiveMovie(movie);
      setIsMini(false);
      setCurrentTime(pendingStartSecRef.current);
      setDuration(movie.durationSec || 0);
      setSeekingTime(null);
      setIsBuffering(true);
      setShowComments(false);
      setShowQualityMenu(false);
      setShowSpeedMenu(false);
      setShowVolumePopover(false);

      if (sourceQueue && sourceQueue.length > 0) {
        setQueue(sourceQueue);
      } else if (queueRef.current.length === 0 && items.length > 0) {
        setQueue(items);
      } else if (!queueRef.current.some((m) => m.videoId === movie.videoId)) {
        setQueue((prev) => [movie, ...prev]);
      }

      if (modalScrollRef.current) {
        modalScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }

      // Load video into persistent YouTube player with smart adaptive start (< 1s)
      const net = getNetworkAdaptiveProfile();
      const suggestedStartQ =
        qualityRef.current === 'default' || net.tier === 'slow'
          ? net.targetQuality
          : qualityRef.current;

      if (ytReadyRef.current && ytPlayerRef.current?.loadVideoById) {
        try {
          ytPlayerRef.current.loadVideoById({
            videoId: movie.videoId,
            startSeconds: pendingStartSecRef.current,
            suggestedQuality: suggestedStartQ,
          });
          ytPlayerRef.current.playVideo?.();
          startLoadWatchdog(movie);
        } catch {
          pendingVideoIdRef.current = movie.videoId;
          createPlayerFnRef.current?.(movie.videoId, 'youtube', pendingStartSecRef.current);
        }
      } else if (ytHostRef.current) {
        // If previous player never became ready or broke, re-mount cleanly instead of stalling
        pendingVideoIdRef.current = null;
        createPlayerFnRef.current?.(movie.videoId, 'youtube', pendingStartSecRef.current);
      } else {
        pendingVideoIdRef.current = movie.videoId;
      }

      // Record watch history immediately in background with full metadata
      saveHistoryProgress(movie, pendingStartSecRef.current, movie.durationSec || 0, true);
      void apiFetch<{ state: UserMovieState }>('/api/movies/engagement', {
        method: 'POST',
        body: JSON.stringify({
          action: 'history',
          videoId: movie.videoId,
          movie,
          positionSec: pendingStartSecRef.current,
        }),
      })
        .then((r) => {
          if (r.state) setUserState(r.state);
        })
        .catch(() => {});

      // Fetch real watch metadata (likes, subscribers, comments) without hijacking the user's chosen movie
      void apiFetch<{
        detail: Partial<YouTubeMovieItem> & { playableInEmbed?: boolean };
        comments: MovieCommentItem[];
      }>(`/api/movies/video/${encodeURIComponent(movie.videoId)}`)
        .then((res) => {
          if (activeMovieRef.current?.videoId !== movie.videoId) return;
          setComments(res.comments || []);
          if (res.detail) {
            setActiveMovie((prev) =>
              prev && prev.videoId === movie.videoId
                ? {
                    ...prev,
                    likesNum: res.detail.likesNum || prev.likesNum,
                    likesText: res.detail.likesText || prev.likesText,
                    subscriberCountNum:
                      res.detail.subscriberCountNum || prev.subscriberCountNum,
                    subscriberCountText:
                      res.detail.subscriberCountText || prev.subscriberCountText,
                    viewsNum: res.detail.viewsNum || prev.viewsNum,
                    viewsText: res.detail.viewsText || prev.viewsText,
                    year: res.detail.year || prev.year,
                  }
                : prev
            );
          }
        })
        .catch(() => {});
    },
    [items, onPauseOtherMediaWhenMovieStarts, saveHistoryProgress, clearPlaybackWatchdogs, startLoadWatchdog]
  );

  const handleRetryCurrentVideo = useCallback(() => {
    const cur = activeMovieRef.current;
    if (!cur) return;
    clearPlaybackWatchdogs();
    triedAltHostForIdRef.current = null;
    stallStepCountRef.current = 0;
    hasPlayedOnceForCurrentRef.current = false;
    setPlaybackUnavailable(false);
    setPlaybackErrorReason(null);
    setFallbackPosterBroken(false);
    setIsBuffering(true);
    setAdaptiveNote(null);
    const resumeAt = Math.max(0, Math.floor(currentTime || pendingStartSecRef.current || 0));
    pendingStartSecRef.current = resumeAt;
    const retryHost: 'nocookie' | 'youtube' = hostModeRef.current === 'youtube' ? 'nocookie' : 'youtube';
    createPlayerFnRef.current?.(cur.videoId, retryHost, resumeAt);
  }, [clearPlaybackWatchdogs, currentTime]);

  // Resume movies launched from the Saved / History tab
  const lastResumeNonceRef = useRef<number>(0);
  useEffect(() => {
    if (resumeRequest && resumeRequest.nonce !== lastResumeNonceRef.current) {
      lastResumeNonceRef.current = resumeRequest.nonce;
      openMovie(resumeRequest.movie, items.length > 0 ? items : [resumeRequest.movie], resumeRequest.startSeconds);
    }
  }, [resumeRequest, openMovie, items]);

  const stepQueue = useCallback(
    (dir: -1 | 1) => {
      const q = queueRef.current;
      const cur = activeMovieRef.current;
      if (!q.length || !cur) return;
      const idx = q.findIndex((m) => m.videoId === cur.videoId);
      const nextIdx = idx === -1 ? 0 : (idx + dir + q.length) % q.length;
      openMovie(q[nextIdx], q, 0);
    },
    [openMovie]
  );

  // Mount or re-mount YouTube player cleanly (supports dual-host fallback, referrer policy, watchdog & smart adaptive buffering)
  const createOrSwapYouTubePlayer = useCallback(
    (videoId: string, hostMode: 'nocookie' | 'youtube', startSec = 0) => {
      const attempt = ++mountAttemptRef.current;
      clearPlaybackWatchdogs();
      hasPlayedOnceForCurrentRef.current = false;
      setIsBuffering(true);
      setPlaybackUnavailable(false);
      setPlaybackErrorReason(null);

      const currentMovie = activeMovieRef.current;
      if (currentMovie) {
        startLoadWatchdog(currentMovie);
      }

      loadYouTubeIframeApi()
        .then((YT) => {
          if (attempt !== mountAttemptRef.current || !ytHostRef.current) return;
          if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
            try {
              ytPlayerRef.current.destroy();
            } catch {
              // ignore
            }
            ytPlayerRef.current = null;
            ytReadyRef.current = false;
          }
          const mountDiv = document.createElement('div');
          mountDiv.style.width = '100%';
          mountDiv.style.height = '100%';
          ytHostRef.current.replaceChildren(mountDiv);

          hostModeRef.current = hostMode;
          const embedHost =
            hostMode === 'youtube' ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com';

          ytPlayerRef.current = new YT.Player(mountDiv, {
            width: '100%',
            height: '100%',
            videoId,
            host: embedHost,
            playerVars: {
              autoplay: 1,
              start: startSec > 0 ? Math.floor(startSec) : undefined,
              controls: 0,
              disablekb: 1,
              fs: 0,
              iv_load_policy: 3,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              cc_load_policy: 0,
              origin: window.location.origin,
              widget_referrer: window.location.origin,
              enablejsapi: 1,
            },
            events: {
              onReady: (e: any) => {
                if (attempt !== mountAttemptRef.current) return;
                ytReadyRef.current = true;
                try {
                  // Ensure iframe always sends strict-origin-when-cross-origin & autoplay permission
                  const iframeEl = e.target?.getIframe?.() as HTMLIFrameElement | null;
                  if (iframeEl) {
                    iframeEl.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                    iframeEl.setAttribute(
                      'allow',
                      'autoplay; encrypted-media; picture-in-picture; fullscreen'
                    );
                  }
                  applySmartAdaptiveQuality(e.target, 'ready');
                  const targetId = pendingVideoIdRef.current;
                  if (targetId && targetId !== videoId) {
                    pendingVideoIdRef.current = null;
                    const net = getNetworkAdaptiveProfile();
                    e.target.loadVideoById({
                      videoId: targetId,
                      startSeconds: pendingStartSecRef.current,
                      suggestedQuality:
                        qualityRef.current === 'default' || net.tier === 'slow'
                          ? net.targetQuality
                          : qualityRef.current,
                    });
                  }
                  e.target.playVideo?.();
                } catch {
                  // ignore autoplay restriction
                }
              },
              onPlaybackQualityChange: (e: any) => {
                if (attempt !== mountAttemptRef.current) return;
                const reported = typeof e?.data === 'string' ? e.data : '';
                if (!reported) return;
                setActualQuality(reported);
                try {
                  const levels: string[] = e.target?.getAvailableQualityLevels?.() || [];
                  if (Array.isArray(levels) && levels.length > 0) {
                    setAvailableQualities(levels.filter((l) => l && l !== 'auto'));
                  }
                  const requested = qualityRef.current;
                  console.info('[sonulucky-player] active quality:', {
                    requested,
                    actual: reported,
                    available: levels,
                  });
                  if (requested !== 'default' && reported !== requested && reported !== 'unknown') {
                    if (levels.length > 0 && !levels.includes(requested)) {
                      setQualityNotice(
                        isHi
                          ? `${formatRealQualityLabel(requested)} इस वीडियो में उपलब्ध नहीं है (अधिकतम: ${formatRealQualityLabel(levels[0])})`
                          : `${formatRealQualityLabel(requested)} unavailable on this stream (max: ${formatRealQualityLabel(levels[0])})`
                      );
                    } else {
                      setQualityNotice(
                        isHi
                          ? `नेटवर्क के अनुसार सक्रिय क्वालिटी: ${formatRealQualityLabel(reported)} (लक्ष्य: ${formatRealQualityLabel(requested)})`
                          : `Adaptive active: ${formatRealQualityLabel(reported)} (target: ${formatRealQualityLabel(requested)})`
                      );
                    }
                  } else {
                    setQualityNotice(null);
                  }
                } catch {
                  // ignore
                }
              },
              onStateChange: (e: any) => {
                if (attempt !== mountAttemptRef.current) return;
                const st = e.data;
                if (st === YT.PlayerState.PLAYING) {
                  clearPlaybackWatchdogs();
                  hasPlayedOnceForCurrentRef.current = true;
                  embedErrorCountRef.current = 0;
                  setPlaybackUnavailable(false);
                  setPlaybackErrorReason(null);
                  setIsPlaying(true);
                  setIsBuffering(false);
                  try {
                    const levels: string[] = e.target.getAvailableQualityLevels?.() || [];
                    if (Array.isArray(levels) && levels.length > 0) {
                      setAvailableQualities(levels.filter((l) => l && l !== 'auto'));
                    }
                    // Keep adaptive floor open so slow 4G/5G drops never freeze playback
                    applySmartAdaptiveQuality(e.target, 'playing');
                    const liveQ = e.target.getPlaybackQuality?.();
                    if (typeof liveQ === 'string' && liveQ && liveQ !== 'unknown') {
                      setActualQuality(liveQ);
                      console.info('[sonulucky-player] playing quality:', {
                        requested: qualityRef.current,
                        actual: liveQ,
                        available: levels,
                      });
                    }
                    const d = e.target.getDuration?.();
                    if (Number.isFinite(d) && d > 0) setDuration(d);
                    setIsMuted(Boolean(e.target.isMuted?.()));
                  } catch {
                    // ignore
                  }
                } else if (st === YT.PlayerState.PAUSED) {
                  clearPlaybackWatchdogs();
                  setIsPlaying(false);
                  setIsBuffering(false);
                  try {
                    const curPos = e.target.getCurrentTime?.() || 0;
                    const curDur = e.target.getDuration?.() || duration || 0;
                    saveHistoryProgress(activeMovieRef.current, curPos, curDur, true);
                  } catch {
                    // ignore
                  }
                } else if (st === YT.PlayerState.BUFFERING) {
                  setIsBuffering(true);
                  // Smart adaptive stall recovery: step down quality smoothly instead of freezing!
                  if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
                  stallTimerRef.current = window.setTimeout(() => {
                    if (attempt !== mountAttemptRef.current) return;
                    try {
                      const stNow = e.target.getPlayerState?.();
                      if (stNow !== YT.PlayerState.BUFFERING && stNow !== -1 && stNow !== 5) return;
                      const curQ = e.target.getPlaybackQuality?.() || 'hd1080';
                      const levels: string[] = (e.target.getAvailableQualityLevels?.() || []).filter(
                        (l: string) => l && l !== 'auto'
                      );
                      if (stallStepCountRef.current < 3) {
                        stallStepCountRef.current += 1;
                        const lowerQ = getNextLowerQuality(curQ, levels);
                        e.target.setPlaybackQualityRange?.('small', lowerQ);
                        e.target.setPlaybackQuality?.(lowerQ);
                        setAdaptiveNote(
                          isHi
                            ? `धीमा नेटवर्क — स्मूद प्लेबैक के लिए ${formatRealQualityLabel(lowerQ)} पर एडजस्ट`
                            : `Slow network — adjusted to ${formatRealQualityLabel(lowerQ)} to avoid freezing`
                        );
                        showToast(
                          isHi
                            ? `स्मूद प्लेबैक: ${formatRealQualityLabel(lowerQ)}`
                            : `Smooth playback: ${formatRealQualityLabel(lowerQ)}`
                        );
                      } else if (!hasPlayedOnceForCurrentRef.current) {
                        clearPlaybackWatchdogs();
                        setIsBuffering(false);
                        setIsPlaying(false);
                        setPlaybackErrorReason('network');
                        setPlaybackUnavailable(true);
                      }
                    } catch {
                      // ignore
                    }
                  }, 4500);
                } else if (st === YT.PlayerState.ENDED) {
                  clearPlaybackWatchdogs();
                  setIsPlaying(false);
                  setIsBuffering(false);
                  if (loopRef.current) {
                    try {
                      e.target.seekTo(0, true);
                      e.target.playVideo();
                    } catch {
                      // ignore
                    }
                  }
                  // Auto-switch strictly OFF: never jump to another movie automatically
                }
              },
              onError: (e: any) => {
                if (attempt !== mountAttemptRef.current) return;
                clearPlaybackWatchdogs();
                const curMovie = activeMovieRef.current;
                if (!curMovie) return;
                const code = Number(e?.data || 0);
                const isRemoved = code === 100 || code === 2;
                const isEmbedBlocked = code === 101 || code === 150;

                // Retry the EXACT SAME video once on the alternate embed host (no surprise auto-switch!)
                if (!isRemoved && triedAltHostForIdRef.current !== curMovie.videoId) {
                  triedAltHostForIdRef.current = curMovie.videoId;
                  const nextHost: 'nocookie' | 'youtube' =
                    hostModeRef.current === 'youtube' ? 'nocookie' : 'youtube';
                  setIsBuffering(true);
                  createPlayerFnRef.current?.(curMovie.videoId, nextHost, pendingStartSecRef.current);
                  return;
                }

                // Clean honest fallback card with Retry + Find Working Copy + Open in YouTube + Play Next
                setIsBuffering(false);
                setIsPlaying(false);
                setPlaybackErrorReason(isEmbedBlocked ? 'embed_blocked' : 'network');
                setPlaybackUnavailable(true);
              },
            },
          });

          // Immediately harden the iframe element attributes even before onReady fires
          const createdIframe = mountDiv.tagName === 'IFRAME'
            ? (mountDiv as unknown as HTMLIFrameElement)
            : ytHostRef.current.querySelector('iframe');
          if (createdIframe) {
            createdIframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            createdIframe.setAttribute(
              'allow',
              'autoplay; encrypted-media; picture-in-picture; fullscreen'
            );
          }
        })
        .catch(() => {
          if (attempt !== mountAttemptRef.current) return;
          clearPlaybackWatchdogs();
          setIsBuffering(false);
          setIsPlaying(false);
          setPlaybackErrorReason('api_failed');
          setPlaybackUnavailable(true);
        });
    },
    [
      clearPlaybackWatchdogs,
      startLoadWatchdog,
      applySmartAdaptiveQuality,
      duration,
      saveHistoryProgress,
      stepQueue,
      showToast,
      isHi,
    ]
  );

  useEffect(() => {
    createPlayerFnRef.current = createOrSwapYouTubePlayer;
  }, [createOrSwapYouTubePlayer]);

  // Initialize official YouTube IFrame Player once first movie is opened
  useEffect(() => {
    if (!activeMovie || ytPlayerRef.current || !ytHostRef.current) return;
    const initialId = pendingVideoIdRef.current || activeMovie.videoId;
    pendingVideoIdRef.current = null;
    createOrSwapYouTubePlayer(initialId, 'youtube', pendingStartSecRef.current);
  }, [activeMovie?.videoId ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Background auto-save watch progress every 12 seconds while playing + on tab close/hide
  useEffect(() => {
    if (!activeMovie || !isPlaying) return;
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current) return;
      try {
        const cur = p.getCurrentTime?.() || 0;
        const dur = p.getDuration?.() || duration || 0;
        if (cur > 3) saveHistoryProgress(activeMovieRef.current, cur, dur, false);
      } catch {
        // ignore
      }
    }, 12000);
    return () => clearInterval(id);
  }, [activeMovie?.videoId, isPlaying, duration, saveHistoryProgress]);

  useEffect(() => {
    const flushProgress = () => {
      const m = activeMovieRef.current;
      const p = ytPlayerRef.current;
      if (!m || !p || !ytReadyRef.current) return;
      try {
        const cur = p.getCurrentTime?.() || 0;
        const dur = p.getDuration?.() || 0;
        if (cur > 2) saveHistoryProgress(m, cur, dur, true);
      } catch {
        // ignore
      }
    };
    window.addEventListener('beforeunload', flushProgress);
    document.addEventListener('visibilitychange', flushProgress);
    return () => {
      window.removeEventListener('beforeunload', flushProgress);
      document.removeEventListener('visibilitychange', flushProgress);
    };
  }, [saveHistoryProgress]);

  // Smooth progress timer polling (250ms)
  useEffect(() => {
    if (!activeMovie) return;
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current) return;
      try {
        const cur = p.getCurrentTime?.();
        const dur = p.getDuration?.();
        if (Number.isFinite(cur) && cur >= 0) setCurrentTime(cur);
        if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      } catch {
        // ignore
      }
    }, 250);
    return () => clearInterval(id);
  }, [activeMovie]);

  // Player controls
  const togglePlayPause = useCallback(() => {
    const p = ytPlayerRef.current;
    if (!p || !ytReadyRef.current) return;
    try {
      const state = p.getPlayerState?.();
      if (state === 1) {
        p.pauseVideo();
        setIsPlaying(false);
      } else {
        onPauseOtherMediaWhenMovieStarts();
        p.playVideo();
        setIsPlaying(true);
      }
    } catch {
      // ignore
    }
  }, [onPauseOtherMediaWhenMovieStarts]);

  const seekBy = useCallback(
    (delta: number) => {
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current) return;
      try {
        const cur = p.getCurrentTime?.() || 0;
        const dur = p.getDuration?.() || duration || 0;
        const next = Math.max(0, dur > 0 ? Math.min(dur, cur + delta) : cur + delta);
        p.seekTo(next, true);
        setCurrentTime(next);
        setSeekFeedback({
          side: delta < 0 ? 'left' : 'right',
          text: delta < 0 ? `${delta}s` : `+${delta}s`,
        });
        window.setTimeout(() => setSeekFeedback(null), 550);
      } catch {
        // ignore
      }
    },
    [duration]
  );

  const seekTo = useCallback((sec: number) => {
    const p = ytPlayerRef.current;
    setCurrentTime(sec);
    if (!p || !ytReadyRef.current) return;
    try {
      p.seekTo(sec, true);
    } catch {
      // ignore
    }
  }, []);

  const toggleMute = useCallback(() => {
    const p = ytPlayerRef.current;
    if (!p || !ytReadyRef.current) return;
    try {
      if (p.isMuted?.()) {
        p.unMute();
        if (volume === 0) {
          p.setVolume(80);
          setVolume(80);
        }
        setIsMuted(false);
      } else {
        p.mute();
        setIsMuted(true);
      }
    } catch {
      // ignore
    }
  }, [volume]);

  const handleVolumeChange = useCallback((nextVol: number) => {
    setVolume(nextVol);
    const p = ytPlayerRef.current;
    if (!p || !ytReadyRef.current) return;
    try {
      p.setVolume(nextVol);
      if (nextVol === 0) {
        p.mute();
        setIsMuted(true);
      } else {
        p.unMute();
        setIsMuted(false);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleToggleLoop = useCallback(() => {
    setLoopEnabled((prev) => {
      const next = !prev;
      showToast(
        next
          ? isHi
            ? 'रिपीट / लूप चालू है'
            : 'Repeat / Loop ON'
          : isHi
          ? 'रिपीट / लूप बंद है'
          : 'Repeat / Loop OFF'
      );
      return next;
    });
  }, [isHi, showToast]);

  const handleFindHdAlternative = useCallback(async () => {
    const cur = activeMovieRef.current;
    if (!cur || findingHdMirror) return;
    setFindingHdMirror(true);
    try {
      const res = await apiFetch<{ alternative: YouTubeMovieItem | null }>(
        `/api/movies/alternative/${encodeURIComponent(cur.videoId)}?q=${encodeURIComponent(cur.title)}&preferHd=1`
      );
      if (res.alternative) {
        triedAltHostForIdRef.current = null;
        setPlaybackUnavailable(false);
        setPlaybackErrorReason(null);
        setActiveMovie(res.alternative);
        setQuality('hd1080');
        qualityRef.current = 'hd1080';
        setQualityNotice(null);
        createPlayerFnRef.current?.(res.alternative.videoId, hostModeRef.current, 0);
        showToast(
          isHi
            ? `HD कॉपी चालू की गई (${res.alternative.resolutionBadge || 'HD'})`
            : `Switched to HD copy (${res.alternative.resolutionBadge || 'HD'})`
        );
      } else {
        const msg = isHi
          ? 'इस वीडियो की अलग खेलने योग्य HD कॉपी नहीं मिली — YouTube में खोलें।'
          : 'No separate playable HD copy found — use Open in YouTube.';
        setQualityNotice(msg);
        showToast(msg);
      }
    } catch {
      const msg = isHi ? 'दूसरी कॉपी खोजने में समस्या आई' : 'Could not search for a working copy right now';
      setQualityNotice(msg);
      showToast(msg);
    } finally {
      setFindingHdMirror(false);
    }
  }, [findingHdMirror, isHi, showToast]);

  const handleSelectQuality = useCallback(
    (qVal: string) => {
      setQuality(qVal);
      qualityRef.current = qVal;
      if (qualityVerifyTimerRef.current) clearTimeout(qualityVerifyTimerRef.current);

      const p = ytPlayerRef.current;
      const curMovie = activeMovieRef.current;
      if (p && ytReadyRef.current && curMovie) {
        try {
          const rawLevels: string[] = p.getAvailableQualityLevels?.() || [];
          const levels = Array.isArray(rawLevels) ? rawLevels.filter((l) => l && l !== 'auto') : [];
          if (levels.length > 0) setAvailableQualities(levels);

          if (qVal !== 'default' && levels.length > 0 && !levels.includes(qVal)) {
            const best = levels[0];
            const net = getNetworkAdaptiveProfile();
            const floor = net.tier === 'fast' ? 'medium' : 'small';
            p.setPlaybackQualityRange?.(floor, best);
            p.setPlaybackQuality?.(best);
            setActualQuality(best);
            const msg = isHi
              ? `${formatRealQualityLabel(qVal)} उपलब्ध नहीं है — सबसे हाई ${formatRealQualityLabel(best)} चालू`
              : `${formatRealQualityLabel(qVal)} unavailable on this video — playing highest ${formatRealQualityLabel(best)}`;
            setQualityNotice(msg);
            showToast(msg);
            console.info('[sonulucky-player] quality unavailable:', {
              requested: qVal,
              actual: best,
              available: levels,
            });
            return;
          }

          const curTime = Number(p.getCurrentTime?.() || 0);
          if (qVal === 'default') {
            applySmartAdaptiveQuality(p, 'playing');
          } else {
            const net = getNetworkAdaptiveProfile();
            const floor = net.tier === 'fast' ? 'medium' : 'small';
            p.setPlaybackQualityRange?.(floor, qVal);
            p.setPlaybackQuality?.(qVal);
            setAdaptiveNote(null);

            // Force YouTube IFrame API to genuinely switch resolution stream if needed
            const beforeQ = p.getPlaybackQuality?.();
            if (beforeQ && beforeQ !== qVal) {
              p.loadVideoById?.({
                videoId: curMovie.videoId,
                startSeconds: Math.max(0, Math.floor(curTime)),
                suggestedQuality: qVal,
              });
            }
          }

          qualityVerifyTimerRef.current = window.setTimeout(() => {
            try {
              const afterQ = p.getPlaybackQuality?.() || '';
              const afterLevels: string[] = p.getAvailableQualityLevels?.() || [];
              if (afterLevels.length > 0) {
                setAvailableQualities(afterLevels.filter((l) => l && l !== 'auto'));
              }
              if (afterQ && afterQ !== 'unknown') {
                setActualQuality(afterQ);
              }
              console.info('[sonulucky-player] quality verified:', {
                requested: qVal,
                actual: afterQ,
                available: afterLevels,
              });
              if (qVal !== 'default' && afterQ && afterQ !== 'unknown' && afterQ !== qVal) {
                setQualityNotice(
                  isHi
                    ? `नेटवर्क/सोर्स के कारण अभी ${formatRealQualityLabel(afterQ)} चल रहा है (लक्ष्य: ${formatRealQualityLabel(qVal)})`
                    : `Streaming ${formatRealQualityLabel(afterQ)} (target ${formatRealQualityLabel(qVal)} limited by source/network)`
                );
              } else {
                setQualityNotice(null);
                showToast(
                  isHi
                    ? `असली क्वालिटी लागू: ${formatRealQualityLabel(afterQ || qVal)}`
                    : `Quality active: ${formatRealQualityLabel(afterQ || qVal)}`
                );
              }
            } catch {
              // ignore
            }
          }, 900);
        } catch {
          // ignore
        }
      } else {
        showToast(
          isHi
            ? `क्वालिटी सेट: ${formatRealQualityLabel(qVal)}`
            : `Quality set: ${formatRealQualityLabel(qVal)}`
        );
      }
    },
    [isHi, showToast, applySmartAdaptiveQuality]
  );

  const handleSelectSpeed = useCallback(
    (rate: number) => {
      setPlaybackRate(rate);
      setShowSpeedMenu(false);
      const p = ytPlayerRef.current;
      if (p && ytReadyRef.current) {
        try {
          p.setPlaybackRate?.(rate);
        } catch {
          // ignore
        }
      }
      showToast(isHi ? `स्पीड: ${rate}x` : `Speed set to ${rate}x`);
    },
    [isHi, showToast]
  );

  const enterNativeImmersiveFullscreen = useCallback(async (): Promise<boolean> => {
    const host = (fullscreenHostRef.current || playerWrapperRef.current) as any;
    if (!host) return false;
    if (document.fullscreenElement || (document as any).webkitFullscreenElement) return true;
    try {
      if (host.requestFullscreen) {
        await host.requestFullscreen({ navigationUI: 'hide' });
        return true;
      }
      if (host.webkitRequestFullscreen) {
        await host.webkitRequestFullscreen();
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }, []);

  const handleToggleLandscape = useCallback(async () => {
    const currentlyExpanded = Boolean(
      document.fullscreenElement || pseudoFullscreen || forceRotatedLandscape || videoZoom > 1.05
    );

    if (!currentlyExpanded) {
      zoomAutoFsRef.current = false;
      // Briefly show clean Exit/Rotate/Play controls, then auto-hide so ONLY the movie/video is visible
      setShowFsControls(true);
      if (fsControlsTimerRef.current) clearTimeout(fsControlsTimerRef.current);
      fsControlsTimerRef.current = window.setTimeout(() => {
        setShowFsControls(false);
      }, 1500);

      // True native fullscreen with navigationUI: 'hide' hides browser chrome & mobile status bar (clock, battery, signal)
      const nativeOk = await enterNativeImmersiveFullscreen();

      const isPortraitHandheld =
        window.innerHeight > window.innerWidth &&
        Math.min(window.innerWidth, window.innerHeight) <= 900;

      if (isPortraitHandheld) {
        try {
          if (screen.orientation && typeof (screen.orientation as any).lock === 'function') {
            await (screen.orientation as any).lock('landscape');
          }
        } catch {
          // Fallback to rotated CSS landscape inside native fullscreen host
        }
        if (window.innerWidth <= window.innerHeight) {
          setPseudoFullscreen(true);
          setForceRotatedLandscape(true);
        } else if (!nativeOk) {
          setPseudoFullscreen(true);
        }
        return;
      }

      if (!nativeOk) {
        setPseudoFullscreen(true);
      }
    } else {
      zoomAutoFsRef.current = false;
      setVideoZoom(1);
      setPseudoFullscreen(false);
      setForceRotatedLandscape(false);
      setLandscapeRotationDeg(0);
      setShowFsControls(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // ignore
        }
      } else if ((document as any).webkitExitFullscreen) {
        try {
          await (document as any).webkitExitFullscreen();
        } catch {
          // ignore
        }
      }
      if (screen.orientation && typeof (screen.orientation as any).unlock === 'function') {
        try {
          (screen.orientation as any).unlock();
        } catch {
          // ignore
        }
      }
    }
  }, [pseudoFullscreen, forceRotatedLandscape, videoZoom, enterNativeImmersiveFullscreen]);

  const handleRotateSide = useCallback(
    async (side: 'left' | 'right') => {
      // Keep native fullscreen ACTIVE on the un-transformed fullscreenHostRef so mobile status bar
      // (clock, battery, signal) & browser/studio bars remain completely hidden while rotating!
      void enterNativeImmersiveFullscreen();
      zoomAutoFsRef.current = false;

      const isAlreadyLandscapeViewport = window.innerWidth > window.innerHeight;
      if (isAlreadyLandscapeViewport) {
        // Flip 0° / 180° when viewport is already wide landscape
        setLandscapeRotationDeg((prev) => {
          const target: 0 | 180 = side === 'left' ? 180 : 0;
          return prev === target ? 0 : target;
        });
        setPseudoFullscreen(true);
        setForceRotatedLandscape(true);
        try {
          if (screen.orientation && typeof (screen.orientation as any).lock === 'function') {
            await (screen.orientation as any).lock(
              side === 'left' ? 'landscape-secondary' : 'landscape-primary'
            );
          }
        } catch {
          // CSS transform on inner playerWrapperRef cleanly flips inside native fullscreen
        }
      } else {
        // Portrait screen -> genuinely rotate to Left (-90°) or Right (+90°) landscape inside native fullscreen!
        setLandscapeRotationDeg(side === 'left' ? -90 : 90);
        setPseudoFullscreen(true);
        setForceRotatedLandscape(true);
      }
      setShowFsControls(true);
      if (fsControlsTimerRef.current) clearTimeout(fsControlsTimerRef.current);
      fsControlsTimerRef.current = window.setTimeout(() => {
        setShowFsControls(false);
      }, 2500);
    },
    [enterNativeImmersiveFullscreen]
  );

  // Add / Sync / Remove user's YouTube channels & playlists
  const handleAddSyncSource = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const raw = syncInputUrl.trim();
      if (!raw || syncBusy) return;
      setSyncBusy(true);
      setSyncMsg(null);
      try {
        const res = await apiFetch<{
          source: { title: string; uploadCount: number };
          sources: typeof syncedSources;
        }>('/api/movies/sources', {
          method: 'POST',
          body: JSON.stringify({ url: raw }),
        });
        setSyncedSources(res.sources || []);
        setSyncInputUrl('');
        setSyncMsg(
          isHi
            ? `${res.source.title} जुड़ गया (${res.source.uploadCount} नए वीडियो मिले)`
            : `Synced ${res.source.title} (${res.source.uploadCount} uploads)`
        );
        void fetchCatalog({ forceRefresh: false });
      } catch (err: any) {
        setSyncMsg(
          err?.message ||
            (isHi ? 'सही YouTube चैनल या प्लेलिस्ट लिंक डालें।' : 'Enter a valid YouTube channel or playlist link.')
        );
      } finally {
        setSyncBusy(false);
      }
    },
    [syncInputUrl, syncBusy, isHi, fetchCatalog]
  );

  const handleSyncAllSources = useCallback(async () => {
    if (syncBusy) return;
    setSyncBusy(true);
    setSyncMsg(null);
    try {
      const res = await apiFetch<{ sources: typeof syncedSources; uploads: YouTubeMovieItem[] }>(
        '/api/movies/sources/sync',
        { method: 'POST' }
      );
      setSyncedSources(res.sources || []);
      setSyncMsg(
        isHi
          ? `सभी चैनल सिंक हुए (${res.uploads?.length || 0} वीडियो तैयार)`
          : `All sources synced (${res.uploads?.length || 0} videos ready)`
      );
      void fetchCatalog({ forceRefresh: false });
    } catch {
      setSyncMsg(isHi ? 'अभी सिंक नहीं हो सका।' : 'Could not sync right now.');
    } finally {
      setSyncBusy(false);
    }
  }, [syncBusy, isHi, fetchCatalog]);

  const handleRemoveSyncSource = useCallback(
    async (sourceId: string) => {
      try {
        const res = await apiFetch<{ sources: typeof syncedSources }>(
          `/api/movies/sources/${encodeURIComponent(sourceId)}`,
          { method: 'DELETE' }
        );
        setSyncedSources(res.sources || []);
        void fetchCatalog({ forceRefresh: false });
      } catch {
        // ignore
      }
    },
    [fetchCatalog]
  );

  // Phone back button steps back cleanly: menus/comments/zoom -> landscape fullscreen -> active movie player
  useEffect(() => {
    const onBack = (ev: Event) => {
      if (showQualityMenu || showSpeedMenu || showVolumePopover) {
        ev.preventDefault();
        setShowQualityMenu(false);
        setShowSpeedMenu(false);
        setShowVolumePopover(false);
      } else if (showComments) {
        ev.preventDefault();
        setShowComments(false);
      } else if (showSyncDrawer) {
        ev.preventDefault();
        setShowSyncDrawer(false);
      } else if (videoZoom > 1.05) {
        ev.preventDefault();
        setVideoZoom(1);
      } else if (isFullscreen || pseudoFullscreen || forceRotatedLandscape) {
        ev.preventDefault();
        void handleToggleLandscape();
      } else if (activeMovie && !isMini && isActiveTab) {
        ev.preventDefault();
        setIsMini(true);
      }
    };
    window.addEventListener('sonulucky:back', onBack);
    return () => window.removeEventListener('sonulucky:back', onBack);
  }, [
    showQualityMenu,
    showSpeedMenu,
    showVolumePopover,
    showComments,
    showSyncDrawer,
    videoZoom,
    isFullscreen,
    pseudoFullscreen,
    forceRotatedLandscape,
    handleToggleLandscape,
    activeMovie,
    isMini,
    isActiveTab,
  ]);

  const closePlayer = useCallback(() => {
    const curMovie = activeMovieRef.current;
    const p = ytPlayerRef.current;
    if (curMovie && p && ytReadyRef.current) {
      try {
        const curPos = p.getCurrentTime?.() || 0;
        const curDur = p.getDuration?.() || 0;
        if (curPos > 2) saveHistoryProgress(curMovie, curPos, curDur, true);
      } catch {
        // ignore
      }
    }
    zoomAutoFsRef.current = false;
    setVideoZoom(1);
    setPseudoFullscreen(false);
    setForceRotatedLandscape(false);
    setLandscapeRotationDeg(0);
    setShowFsControls(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.stopVideo?.();
      } catch {
        // ignore
      }
    }
    setIsPlaying(false);
    setIsBuffering(false);
    setIsMini(false);
    setActiveMovie(null);
    setShowComments(false);
    setPlaybackUnavailable(false);
  }, [saveHistoryProgress]);

  // Keyboard shortcuts when full player is visible
  useEffect(() => {
    if (!activeMovie || isMini || !isActiveTab) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void handleToggleLandscape();
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        setIsMini(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeMovie, isMini, isActiveTab, togglePlayPause, seekBy, toggleMute, handleToggleLandscape]);

  // Tap / double-tap video overlay handler
  const handleVideoSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const side: 'left' | 'center' | 'right' = x < 0.32 ? 'left' : x > 0.68 ? 'right' : 'center';
    const now = Date.now();
    if (now - lastTapRef.current.time < 280 && lastTapRef.current.side === side && side !== 'center') {
      seekBy(side === 'left' ? -10 : 10);
      lastTapRef.current = { time: 0, side: 'center' };
    } else {
      lastTapRef.current = { time: now, side };
      togglePlayPause();
    }
  };

  // Engagement mutations (optimistic + persisted on server)
  const triggerEngagement = async (
    action: 'like' | 'dislike' | 'save' | 'subscribe',
    movie: YouTubeMovieItem
  ) => {
    try {
      const res = await apiFetch<{ state: UserMovieState }>('/api/movies/engagement', {
        method: 'POST',
        body: JSON.stringify({
          action,
          videoId: movie.videoId,
          channelName: movie.channelName,
          movie: action === 'save' ? movie : undefined,
        }),
      });
      if (res.state) setUserState(res.state);
      if (action === 'save') {
        const saved = res.state.savedIds.includes(movie.videoId);
        showToast(
          saved
            ? isHi
              ? 'वॉचलिस्ट में सेव किया गया'
              : 'Saved to your Watchlist'
            : isHi
            ? 'सेव्ड से हटाया गया'
            : 'Removed from Saved'
        );
      } else if (action === 'subscribe') {
        const sub = res.state.subscribedChannels.includes(movie.channelName);
        showToast(
          sub
            ? isHi
              ? `${movie.channelName} को सब्सक्राइब किया`
              : `Subscribed to ${movie.channelName}`
            : isHi
            ? `${movie.channelName} से अनसब्सक्राइब किया`
            : `Unsubscribed from ${movie.channelName}`
        );
      }
    } catch {
      showToast(isHi ? 'अपडेट नहीं हो सका' : 'Could not update right now');
    }
  };

  const handleShare = async (movie: YouTubeMovieItem) => {
    const shareUrl = `${window.location.origin}/?movie=${encodeURIComponent(movie.videoId)}`;
    const shareText = `${sanitizeBrandText(movie.title)} — Watch on sonuluckyapp`;
    try {
      if (navigator.share) {
        await navigator.share({ title: sanitizeBrandText(movie.title), text: shareText, url: shareUrl });
        return;
      }
    } catch {
      // fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(isHi ? 'मूवी लिंक कॉपी हो गया!' : 'Movie link copied!');
    } catch {
      showToast(shareUrl);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMovie || !commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const res = await apiFetch<{ comments: MovieCommentItem[] }>(
        `/api/movies/comments/${encodeURIComponent(activeMovie.videoId)}`,
        {
          method: 'POST',
          body: JSON.stringify({ text: commentText.trim() }),
        }
      );
      setComments(res.comments || []);
      setCommentText('');
      showToast(isHi ? 'कमेंट पोस्ट हुआ' : 'Comment posted');
    } catch {
      showToast(isHi ? 'कमेंट पोस्ट नहीं हो सका' : 'Failed to post comment');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!activeMovie) return;
    try {
      const res = await apiFetch<{ comments: MovieCommentItem[] }>(
        `/api/movies/comments/${encodeURIComponent(activeMovie.videoId)}/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      );
      setComments(res.comments || []);
    } catch {
      // ignore
    }
  };

  const handleOpenChannel = (channelName: string) => {
    setChannelFilter(channelName);
    setActiveQuery('');
    setSearchInput('');
    setIsMini(true);
    onOpenMoviesTab();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setChannelFilter(null);
    setActiveQuery(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput('');
    setActiveQuery('');
    setChannelFilter(null);
  };

  // Derived states for active movie
  const isLiked = Boolean(activeMovie && userState.likedIds.includes(activeMovie.videoId));
  const isDisliked = Boolean(activeMovie && userState.dislikedIds.includes(activeMovie.videoId));
  const isSaved = Boolean(activeMovie && userState.savedIds.includes(activeMovie.videoId));
  const isSubscribed = Boolean(
    activeMovie && userState.subscribedChannels.includes(activeMovie.channelName)
  );

  const displayLikesCount = activeMovie
    ? formatCompact(activeMovie.likesNum + (isLiked ? 1 : 0))
    : '0';
  const displaySubsCount = activeMovie
    ? formatCompact(activeMovie.subscriberCountNum + (isSubscribed ? 1 : 0))
    : '0';
  const displayCommentsCount = activeMovie
    ? formatCompact(activeMovie.commentsNum + comments.length)
    : '0';
  const qualityShortLabel =
    actualQuality && actualQuality !== 'unknown'
      ? formatRealQualityLabel(actualQuality)
      : formatRealQualityLabel(quality);

  const displayTime = seekingTime !== null ? seekingTime : currentTime;
  const effectiveDuration = duration || activeMovie?.durationSec || 0;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (displayTime / effectiveDuration) * 100)) : 0;

  // Should the player render in full modal mode or floating mini-player mode?
  const showFullPlayer = Boolean(activeMovie && isActiveTab && !isMini);
  const showFloatingMini = Boolean(activeMovie && (!isActiveTab || isMini));

  // If neither Movies tab nor an active movie is running, render nothing visually (keep hook alive)
  const shouldHideBrowse = !isActiveTab || showFullPlayer;

  return (
    <>
      {/* 1. BROWSE & SEARCH CATALOG VIEW */}
      <div
        className={`${
          shouldHideBrowse ? 'hidden' : 'flex'
        } flex-1 flex-col min-h-0 overflow-hidden bg-[#060A14] text-slate-100`}
      >
        {/* Top Header + Search Bar */}
        <div className="shrink-0 bg-[#0A1020] border-b border-slate-800/80 px-3 sm:px-5 pt-3 pb-2.5 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              {channelFilter ? (
                <button
                  type="button"
                  onClick={() => setChannelFilter(null)}
                  className="flex items-center gap-2 text-white hover:text-emerald-400 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span className="text-base sm:text-lg font-bold truncate">{channelFilter}</span>
                  <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" />
                </button>
              ) : (
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
                    <Film className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white leading-tight truncate">
                      {isHi ? 'मूवीज़ और वीडियो' : 'Movies & Videos'}
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">
                      {totalCatalogCount > 0
                        ? isHi
                          ? `${totalCatalogCount}+ फ़ुल HD मूवीज़ और वीडियो · बिना रुकावट`
                          : `${totalCatalogCount}+ Full HD Movies & Videos · Distraction-Free`
                        : isHi
                        ? 'फ़ुल मूवीज़ और वीडियो स्ट्रीमिंग'
                        : 'Full-length Movies & Video Streaming'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSyncDrawer((v) => !v)}
                className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  showSyncDrawer
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-[#131D33] hover:bg-[#1B2845] border-slate-700/80 text-slate-200'
                }`}
                title={isHi ? 'मेरे चैनल / प्लेलिस्ट सिंक करें' : 'Sync My Channels / Playlists'}
              >
                <Bell className={`w-3.5 h-3.5 ${showSyncDrawer ? 'text-slate-950' : 'text-emerald-400'}`} />
                <span className="hidden sm:inline">{isHi ? 'चैनल सिंक' : 'My Channels'}</span>
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[#131D33] hover:bg-[#1B2845] border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  title={isHi ? 'मूवी सेटिंग्स' : 'Movie Settings'}
                >
                  <Settings className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">{isHi ? 'सेटिंग्स' : 'Settings'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void fetchCatalog({ forceRefresh: true })}
                disabled={refreshing || loading}
                className="min-h-[36px] px-3 rounded-xl bg-[#131D33] hover:bg-[#1B2845] border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{isHi ? 'रिफ़्रेश' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {/* Connected YouTube Channels / Playlists Sync Gateway Drawer */}
          {(showSyncDrawer || category === 'Subscribed') && (
            <div className="rounded-xl bg-[#0E172A] border border-emerald-500/35 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white">
                  {isHi
                    ? 'मेरे YouTube चैनल / प्लेलिस्ट ऑटो-सिंक गेटवे'
                    : 'Sync My YouTube Channels & Playlists'}
                </p>
                <div className="flex items-center gap-1.5">
                  {syncedSources.length > 0 && (
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => void handleSyncAllSources()}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncBusy ? 'animate-spin' : ''}`} />
                      <span>{isHi ? 'अभी सिंक' : 'Sync Now'}</span>
                    </button>
                  )}
                  {showSyncDrawer && (
                    <button
                      type="button"
                      onClick={() => setShowSyncDrawer(false)}
                      className="w-6 h-6 rounded-md hover:bg-slate-800 text-slate-400 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <form onSubmit={handleAddSyncSource} className="flex items-center gap-2">
                <input
                  type="text"
                  value={syncInputUrl}
                  onChange={(e) => setSyncInputUrl(e.target.value)}
                  placeholder={
                    isHi
                      ? 'YouTube चैनल लिंक, @handle या प्लेलिस्ट लिंक पेस्ट करें...'
                      : 'Paste YouTube channel URL, @handle, or playlist link...'
                  }
                  className="flex-1 h-9 px-3 rounded-lg bg-[#09111E] border border-slate-700 focus:border-emerald-500 focus:outline-none text-xs text-white placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={syncBusy || !syncInputUrl.trim()}
                  className="h-9 px-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs cursor-pointer shrink-0"
                >
                  {syncBusy ? (isHi ? 'सिंक...' : 'Syncing...') : isHi ? 'जोड़ें' : 'Add & Sync'}
                </button>
              </form>
              {syncMsg && <p className="text-[11px] text-emerald-300">{syncMsg}</p>}
              {syncedSources.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {syncedSources.map((src) => (
                    <div
                      key={src.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#131F36] border border-slate-700/80 text-[11px] text-slate-200"
                    >
                      <span className="font-semibold truncate max-w-[160px]">{src.title}</span>
                      <span className="text-emerald-400 tabular-nums">({src.uploadCount})</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveSyncSource(src.id)}
                        aria-label="Remove source"
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Search Input (supports any movie, video, actor, OR direct link) */}
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  isHi
                    ? 'कोई भी मूवी, वीडियो, एक्टर खोजें या लिंक पेस्ट करें...'
                    : 'Search any movie, video, actor, or paste a video link...'
                }
                className="w-full h-10 pl-10 pr-9 rounded-xl bg-[#11192C] border border-slate-700/80 focus:border-emerald-500 focus:outline-none text-sm text-white placeholder:text-slate-400"
              />
              {(searchInput || activeQuery) && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-slate-700 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-10 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm transition-colors cursor-pointer shrink-0"
            >
              {isHi ? 'खोजें' : 'Search'}
            </button>
          </form>

          {/* Category Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {CATEGORIES.map((cat) => {
              const active = !channelFilter && !activeQuery && category === cat.id;
              const badgeCount =
                cat.id === 'Saved'
                  ? userState.savedIds.length
                  : cat.id === 'Subscribed'
                  ? userState.subscribedChannels.length
                  : 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setChannelFilter(null);
                    setActiveQuery('');
                    setSearchInput('');
                    setCategory(cat.id);
                  }}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                    active
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-[#121B2F] text-slate-300 hover:bg-[#1A2642] hover:text-white border border-slate-800'
                  }`}
                >
                  <span>{isHi ? cat.hi : cat.en}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`text-[10px] font-bold ${
                        active ? 'text-slate-950/80' : 'text-emerald-400'
                      }`}
                    >
                      ({badgeCount})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Movies & Videos Grid */}
        <div
          className={`flex-1 overflow-y-auto px-3 sm:px-5 py-4 ${
            showFloatingMini || hasActiveMusicBar ? 'pb-40 lg:pb-24' : 'pb-24 lg:pb-8'
          }`}
        >
          {/* Quick Search Suggestions when viewing All */}
          {!activeQuery && !channelFilter && category === 'All' && (
            <div className="flex items-center gap-2 overflow-x-auto pb-3 no-scrollbar">
              {QUICK_SEARCH_TERMS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setSearchInput(term);
                    setActiveQuery(term);
                  }}
                  className="px-2.5 py-1 rounded-md bg-[#0E1628] hover:bg-[#16233E] border border-slate-800 text-[11px] text-slate-300 hover:text-emerald-300 whitespace-nowrap cursor-pointer transition-colors shrink-0"
                >
                  {term}
                </button>
              ))}
            </div>
          )}

          {/* Active Search Header */}
          {activeQuery && (
            <div className="flex items-center justify-between gap-2 mb-3">
              <p className="text-xs text-slate-300 truncate">
                {isHi ? 'खोज परिणाम:' : 'Results for'}{' '}
                <span className="font-bold text-white">“{activeQuery}”</span> ·{' '}
                <span className="text-emerald-400">{items.length}</span>
              </p>
              <button
                type="button"
                onClick={clearSearch}
                className="text-xs font-semibold text-emerald-400 hover:underline cursor-pointer shrink-0"
              >
                {isHi ? 'सभी मूवीज़ देखें' : 'Show all movies'}
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-[#0D1424] border border-slate-800/80 overflow-hidden animate-pulse"
                >
                  <div className="aspect-video bg-slate-800/80" />
                  <div className="p-3 space-y-2">
                    <div className="h-3.5 bg-slate-800 rounded w-5/6" />
                    <div className="h-3 bg-slate-800/80 rounded w-2/3" />
                    <div className="h-2.5 bg-slate-800/60 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : errorMsg ? (
            <div className="max-w-md mx-auto mt-12 rounded-2xl bg-[#0D1424] border border-slate-800 p-6 text-center space-y-3">
              <p className="text-sm text-slate-300">{errorMsg}</p>
              <button
                type="button"
                onClick={() => void fetchCatalog({ forceRefresh: true })}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs cursor-pointer"
              >
                {isHi ? 'पुनः प्रयास करें' : 'Try Again'}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="max-w-md mx-auto mt-12 rounded-2xl bg-[#0D1424] border border-slate-800 p-6 text-center space-y-2">
              <Film className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-white">
                {category === 'Saved'
                  ? isHi
                    ? 'अभी कोई सेव्ड मूवी नहीं है'
                    : 'No saved movies yet'
                  : category === 'Subscribed'
                  ? isHi
                    ? 'अभी कोई सब्सक्राइब्ड चैनल नहीं है'
                    : 'No subscribed channels yet'
                  : isHi
                  ? 'कोई मूवी या वीडियो नहीं मिला'
                  : 'No movies or videos found'}
              </p>
              <p className="text-xs text-slate-400">
                {category === 'Saved'
                  ? isHi
                    ? 'किसी भी मूवी में Save बटन दबाकर यहाँ जोड़ें।'
                    : 'Tap Save inside any movie player to build your watchlist.'
                  : isHi
                  ? 'दूसरा नाम खोजें या सभी सेक्शन देखें।'
                  : 'Try another search term or tap Refresh.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Auto-Rotating Featured Movie Spotlight Box (switches automatically every 6s & on every return from MP3 Music) */}
              {showSpotlight && (() => {
                const poolLen = Math.min(items.length, 16);
                const safeIdx = featuredIdx % poolLen;
                const featured = items[safeIdx] || items[0];
                if (!featured) return null;
                return (
                  <div className="relative rounded-2xl overflow-hidden bg-[#0D1424] border border-emerald-500/35 shadow-xl shadow-black/50">
                    <div className="relative h-48 sm:h-60 md:h-64 w-full overflow-hidden">
                      <img
                        key={featured.videoId}
                        src={getRealPosterUrl(featured.videoId, featured.thumbnailUrl)}
                        alt={featured.title}
                        loading="eager"
                        referrerPolicy="no-referrer"
                        onLoad={(e) => handlePosterLoad(e, featured.videoId)}
                        onError={(e) => handlePosterError(e, featured.videoId, featured.thumbnailUrl)}
                        className="w-full h-full object-cover transition-all duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#060A14] via-[#060A14]/55 to-black/10" />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#060A14]/90 via-[#060A14]/40 to-transparent" />

                      {/* Prev / Next quick rotation arrows */}
                      {poolLen > 1 && (
                        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFeaturedIdx((prev) => (prev - 1 + poolLen) % poolLen);
                            }}
                            aria-label="Previous featured movie"
                            className="w-8 h-8 rounded-full bg-black/65 hover:bg-emerald-500 hover:text-slate-950 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFeaturedIdx((prev) => (prev + 1) % poolLen);
                            }}
                            aria-label="Next featured movie"
                            className="w-8 h-8 rounded-full bg-black/65 hover:bg-emerald-500 hover:text-slate-950 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-md bg-emerald-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider shadow">
                          {isHi ? 'ताज़ा मूवी' : 'Featured'}
                        </span>
                        {featured.resolutionBadge && (
                          <span
                            className={`px-2 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider shadow ${getResolutionBadgeClasses(featured.resolutionBadge)}`}
                          >
                            {featured.resolutionBadge}
                          </span>
                        )}
                      </div>

                      <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="text-base sm:text-xl font-extrabold text-white line-clamp-2 leading-tight drop-shadow">
                            {sanitizeBrandText(featured.title)}
                          </h3>
                          <p className="text-[11px] sm:text-xs text-slate-200 truncate">
                            {sanitizeBrandText(featured.channelName)} · {featured.viewsText} {isHi ? 'व्यूज़' : 'Views'} · {featured.durationText}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openMovie(featured, items)}
                          className="min-h-[42px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/60 cursor-pointer shrink-0 active:scale-95 transition-transform"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>{isHi ? 'तुरंत देखें' : 'Play Now'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Rotation progress dots */}
                    {poolLen > 1 && (
                      <div className="flex items-center justify-center gap-1.5 py-2 bg-[#080D18]">
                        {Array.from({ length: Math.min(poolLen, 8) }).map((_, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setFeaturedIdx(i)}
                            aria-label={`Featured movie ${i + 1}`}
                            className={`h-1.5 rounded-full transition-all cursor-pointer ${
                              safeIdx % Math.min(poolLen, 8) === i
                                ? 'w-5 bg-emerald-400'
                                : 'w-1.5 bg-slate-600 hover:bg-slate-400'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {items.map((movie, idx) => {
                const isNowPlaying = activeMovie?.videoId === movie.videoId;
                return (
                  <button
                    key={movie.videoId}
                    type="button"
                    onClick={() => openMovie(movie, items)}
                    className={`group text-left rounded-xl overflow-hidden bg-[#0D1424] border transition-all cursor-pointer flex flex-col ${
                      isNowPlaying
                        ? 'border-emerald-500 ring-1 ring-emerald-500/40'
                        : 'border-slate-800/80 hover:border-emerald-500/50 hover:bg-[#111B30]'
                    }`}
                  >
                    <div className="relative aspect-video w-full bg-black overflow-hidden">
                      <img
                        src={getRealPosterUrl(movie.videoId, movie.thumbnailUrl)}
                        alt={movie.title}
                        loading={idx < 4 ? 'eager' : 'lazy'}
                        referrerPolicy="no-referrer"
                        onLoad={(e) => handlePosterLoad(e, movie.videoId)}
                        onError={(e) => handlePosterError(e, movie.videoId, movie.thumbnailUrl)}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-60 group-hover:opacity-80 transition-opacity" />
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <div className="w-11 h-11 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow-lg">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </div>
                      </div>
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[11px] font-bold text-white tabular-nums">
                        {movie.durationText}
                      </span>
                      {movie.resolutionBadge && (
                        <span
                          className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-extrabold tracking-wide shadow ${getResolutionBadgeClasses(movie.resolutionBadge)}`}
                        >
                          {movie.resolutionBadge}
                        </span>
                      )}
                      {isNowPlaying && (
                        <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-emerald-500 text-[10px] font-bold text-slate-950">
                          {isHi ? 'चल रही है' : 'Playing'}
                        </span>
                      )}
                    </div>

                    <div className="p-3 flex gap-2.5 flex-1">
                      {movie.channelAvatar ? (
                        <img
                          src={movie.channelAvatar}
                          alt={movie.channelName}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-700 mt-0.5"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {movie.channelName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-[13px] font-semibold text-white leading-snug line-clamp-2">
                          {sanitizeBrandText(movie.title)}
                        </h3>
                        <p className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                          <span className="truncate">{sanitizeBrandText(movie.channelName)}</span>
                          {movie.channelVerified && (
                            <BadgeCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          )}
                        </p>
                        <p className="text-[11px] text-emerald-400/95 tabular-nums truncate">
                          {movie.viewsText} {isHi ? 'व्यूज़' : 'Views'} · {movie.year} ·{' '}
                          {movie.language}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
              </div>
            </div>
          )}
          {/* Infinite Auto-Scroll Sentinel for Browse Grid */}
          {!loading && items.length > 0 && hasMore && !channelFilter && (
            <div ref={gridSentinelRef} className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
              {loadingMore ? (
                <>
                  <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                  <span>{isHi ? 'और मूवीज़ और वीडियो खुल रहे हैं...' : 'Loading more movies & videos...'}</span>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadMoreMovies()}
                  className="px-4 py-2 rounded-xl bg-[#111B30] hover:bg-[#192847] border border-slate-700 text-emerald-300 font-semibold cursor-pointer"
                >
                  {isHi ? 'और मूवीज़ लोड करें' : 'Load more movies'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. PERSISTENT SINGLE-IFRAME YOUTUBE PLAYER (Full Watch View OR Floating Mini-Player) */}
      <div
        className={
          !activeMovie
            ? 'hidden'
            : showFullPlayer
            ? 'flex-1 flex flex-col min-h-0 overflow-hidden bg-[#060A14] text-slate-100'
            : `fixed right-3 z-50 w-[290px] sm:w-[340px] rounded-2xl overflow-hidden bg-[#0B1222] border border-emerald-500/50 shadow-2xl shadow-black/80 ${
                hasActiveMusicBar ? 'bottom-36 lg:bottom-20' : 'bottom-20 lg:bottom-5'
              }`
        }
      >
        {/* TOP HEADER BAR — Full Player (completely hidden in fullscreen/rotated/zoom mode) */}
        {showFullPlayer && activeMovie && !isImmersiveFs && (
          <div className="shrink-0 bg-[#0A1020] border-b border-slate-800/80 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-base font-bold text-white truncate leading-tight">
                {sanitizeBrandText(activeMovie.title)}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate mt-0.5">
                {activeMovie.year} · {activeMovie.language} · {sanitizeBrandText(activeMovie.channelName)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsMini(true)}
                title={isHi ? 'मिनी प्लेयर' : 'Mini Player'}
                aria-label={isHi ? 'मिनी प्लेयर' : 'Mini Player'}
                className="w-9 h-9 rounded-xl bg-[#1A2438] hover:bg-[#253350] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={closePlayer}
                title={isHi ? 'बंद करें' : 'Close Player'}
                aria-label={isHi ? 'बंद करें' : 'Close Player'}
                className="w-9 h-9 rounded-xl bg-[#1A2438] hover:bg-rose-500/25 hover:text-rose-300 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* PINNED TOP PLAYER + INDEPENDENT SCROLLABLE LOWER FEED (Full Player) / COMPACT STACK (Floating Mini) */}
        <div
          className={
            showFullPlayer
              ? 'flex-1 flex flex-col min-h-0 overflow-hidden'
              : 'flex flex-col'
          }
        >
          <div
            className={
              showFullPlayer
                ? isFullscreen || pseudoFullscreen
                  ? 'shrink-0 bg-black'
                  : 'shrink-0 bg-[#070C18] border-b border-slate-800/80'
                : 'w-full'
            }
          >
            <div className={showFullPlayer ? 'max-w-5xl mx-auto w-full' : 'w-full'}>
            {/* UN-TRANSFORMED IMMERSIVE FULLSCREEN HOST — hides mobile status bar, clock, battery, and browser chrome even when rotating */}
            <div
              ref={fullscreenHostRef}
              className={`movie-fs-host bg-black ${
                isImmersiveFs
                  ? 'fixed inset-0 z-[100] w-screen h-screen overflow-hidden flex items-center justify-center'
                  : 'w-full'
              }`}
            >
            {/* 16:9 VIDEO STAGE — Single persistent iframe container */}
            <div
              ref={playerWrapperRef}
              style={
                forceRotatedLandscape && pseudoFullscreen
                  ? landscapeRotationDeg === 90 || landscapeRotationDeg === -90
                    ? {
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        width: '100dvh',
                        height: '100dvw',
                        transform: `translate(-50%, -50%) rotate(${landscapeRotationDeg}deg)`,
                        transformOrigin: 'center center',
                      }
                    : {
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        transform: `rotate(${landscapeRotationDeg}deg)`,
                        transformOrigin: 'center center',
                      }
                  : undefined
              }
              className={`bg-black overflow-hidden select-none ${
                forceRotatedLandscape && pseudoFullscreen
                  ? 'flex items-center justify-center'
                  : isImmersiveFs
                    ? 'absolute inset-0 w-full h-full flex items-center justify-center'
                    : 'relative w-full aspect-video'
              }`}
            >
              {/* Video IFrame Mount — crisp full frame (1.0x default, smooth pinch zoom) */}
              <div
                ref={ytHostRef}
                style={{ transform: `scale(${videoZoom.toFixed(3)})` }}
                className="w-full h-full pointer-events-none origin-center transition-transform duration-75 ease-out"
              />

              {/* Distraction-free interactive touch overlay (blocks hover clutter, supports tap, double-tap & 2-finger pinch zoom) */}
              <div
                onTouchStart={(e) => {
                  if (showFloatingMini) return;
                  if (e.touches.length === 2) {
                    const dx = e.touches[0].clientX - e.touches[1].clientX;
                    const dy = e.touches[0].clientY - e.touches[1].clientY;
                    pinchStartDistRef.current = Math.hypot(dx, dy);
                    pinchStartZoomRef.current = videoZoom;
                    didPinchRef.current = true;
                  } else if (e.touches.length === 1) {
                    didPinchRef.current = false;
                  }
                }}
                onTouchMove={(e) => {
                  if (showFloatingMini) return;
                  if (e.touches.length === 2 && pinchStartDistRef.current > 0) {
                    const dx = e.touches[0].clientX - e.touches[1].clientX;
                    const dy = e.touches[0].clientY - e.touches[1].clientY;
                    const dist = Math.hypot(dx, dy);
                    const nextZoom = Math.min(
                      2.5,
                      Math.max(1, pinchStartZoomRef.current * (dist / pinchStartDistRef.current))
                    );
                    setVideoZoom(nextZoom);
                    // Automatically enter edge-to-edge immersive fullscreen when pinching to zoom
                    if (nextZoom > 1.06) {
                      if (!pseudoFullscreen && !isFullscreen) {
                        zoomAutoFsRef.current = true;
                        setPseudoFullscreen(true);
                        setShowFsControls(false);
                        void enterNativeImmersiveFullscreen();
                      }
                      setShowZoomBadge(false);
                    }
                    if (zoomBadgeTimerRef.current) clearTimeout(zoomBadgeTimerRef.current);
                  }
                }}
                onTouchEnd={(e) => {
                  if (e.touches.length < 2 && pinchStartDistRef.current > 0) {
                    pinchStartDistRef.current = 0;
                    setVideoZoom((z) => {
                      const settled = z < 1.06 ? 1 : Number(z.toFixed(2));
                      if (settled === 1 && zoomAutoFsRef.current) {
                        zoomAutoFsRef.current = false;
                        if (!forceRotatedLandscape) {
                          setPseudoFullscreen(false);
                          if (document.fullscreenElement) {
                            document.exitFullscreen().catch(() => {});
                          }
                        }
                      }
                      return settled;
                    });
                    if (zoomBadgeTimerRef.current) clearTimeout(zoomBadgeTimerRef.current);
                    setShowZoomBadge(false);
                  }
                }}
                onClick={(e) => {
                  if (didPinchRef.current) {
                    didPinchRef.current = false;
                    return;
                  }
                  if (showFloatingMini) {
                    setIsMini(false);
                    onOpenMoviesTab();
                    return;
                  }
                  // Double-tap center while zoomed resets cleanly to 1.0x
                  if (videoZoom > 1.05) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
                    const now = Date.now();
                    if (
                      relX > 0.3 &&
                      relX < 0.7 &&
                      lastTapRef.current.side === 'center' &&
                      now - lastTapRef.current.time < 320
                    ) {
                      setVideoZoom(1);
                      setShowZoomBadge(false);
                      if (zoomAutoFsRef.current && !forceRotatedLandscape) {
                        zoomAutoFsRef.current = false;
                        setPseudoFullscreen(false);
                        if (document.fullscreenElement) {
                          document.exitFullscreen().catch(() => {});
                        }
                      }
                      lastTapRef.current = { time: 0, side: 'center' };
                      return;
                    }
                    if (relX > 0.3 && relX < 0.7) {
                      lastTapRef.current = { time: now, side: 'center' };
                    }
                  }
                  if (isImmersiveFs) {
                    setShowFsControls((v) => !v);
                    if (fsControlsTimerRef.current) clearTimeout(fsControlsTimerRef.current);
                    fsControlsTimerRef.current = window.setTimeout(() => {
                      setShowFsControls(false);
                    }, 3500);
                    return;
                  }
                  handleVideoSurfaceClick(e);
                }}
                className="absolute inset-0 z-10 cursor-pointer touch-none"
              />

              {/* Transient zoom badge hidden during fullscreen/rotated/zoom mode so screen stays 100% clean */}
              {showZoomBadge && showFullPlayer && !isImmersiveFs && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-black/75 border border-emerald-500/50 text-emerald-300 font-mono font-bold text-xs pointer-events-none">
                  {videoZoom.toFixed(1)}x
                </div>
              )}

              {/* Center Play indicator when paused */}
              {showFullPlayer && !isPlaying && !isBuffering && !(isFullscreen || pseudoFullscreen) && (
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label="Play video"
                  className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-16 h-16 rounded-full bg-emerald-500/95 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-2xl shadow-emerald-950/80 cursor-pointer transition-transform active:scale-95"
                >
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                </button>
              )}

              {/* Double-tap seek feedback indicator */}
              {seekFeedback && showFullPlayer && (
                <div
                  className={`absolute top-1/2 -translate-y-1/2 z-20 px-4 py-2 rounded-2xl bg-black/75 border border-emerald-500/50 text-emerald-400 font-bold text-base pointer-events-none ${
                    seekFeedback.side === 'left' ? 'left-8' : 'right-8'
                  }`}
                >
                  {seekFeedback.text}
                </div>
              )}

              {/* Buffering spinner (transparent, no dark blur overlay) */}
              {isBuffering && !playbackUnavailable && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 pointer-events-none">
                  <Loader2 className="w-10 h-10 text-emerald-400 animate-spin drop-shadow-lg" />
                  {adaptiveNote && (
                    <span className="px-2.5 py-1 rounded-full bg-black/70 border border-slate-700/80 text-[11px] font-medium text-amber-200 max-w-[85%] text-center">
                      {adaptiveNote}
                    </span>
                  )}
                </div>
              )}

              {/* Clean fallback card when an upload blocks embed, times out, or API fails (zero broken-image or stuck spinner) */}
              {playbackUnavailable && activeMovie && (() => {
                const safeYtUrl = getSafeYouTubeWatchUrl(activeMovie.videoId);
                const statusText =
                  playbackErrorReason === 'embed_blocked'
                    ? isHi
                      ? 'यह वीडियो इन-ऐप प्लेयर में एम्बेड के लिए बंद है।'
                      : 'This video blocks embedded playback inside the app player.'
                    : playbackErrorReason === 'api_failed'
                      ? isHi
                        ? 'वीडियो प्लेयर लोड नहीं हो सका। इंटरनेट चेक करके Retry करें।'
                        : 'Video player could not load. Check your connection and retry.'
                      : playbackErrorReason === 'timeout'
                        ? isHi
                          ? 'वीडियो लोड होने में ज़्यादा समय लगा (कम नेटवर्क या सोर्स रुकावट)।'
                          : 'Video loading timed out due to slow network or source delay.'
                        : isHi
                          ? 'यह स्ट्रीम अभी लोड नहीं हो सकी। Retry या YouTube में खोलें।'
                          : 'This stream could not load right now. Try Retry or Open in YouTube.';
                return (
                  <div className="absolute inset-0 z-30 bg-[#070C18] flex flex-col items-center justify-center p-4 text-center gap-2.5">
                    {fallbackPosterBroken ? (
                      <div className="w-36 sm:w-48 aspect-video rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center">
                        <Film className="w-8 h-8 text-slate-500" />
                      </div>
                    ) : (
                      <img
                        src={getRealPosterUrl(activeMovie.videoId, activeMovie.thumbnailUrl)}
                        alt={sanitizeBrandText(activeMovie.title)}
                        referrerPolicy="no-referrer"
                        onLoad={(e) => handlePosterLoad(e, activeMovie.videoId)}
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (img.dataset.thumbStage === 'done') {
                            setFallbackPosterBroken(true);
                          } else {
                            handlePosterError(e, activeMovie.videoId, activeMovie.thumbnailUrl);
                          }
                        }}
                        className="w-36 sm:w-48 aspect-video rounded-xl object-cover border border-slate-700/80 shadow-xl"
                      />
                    )}
                    <p className="text-xs sm:text-sm font-bold text-white max-w-md line-clamp-1">
                      {sanitizeBrandText(activeMovie.title)}
                    </p>
                    <p className="text-[11px] text-amber-300/95 max-w-md leading-snug">
                      {statusText}
                    </p>
                    <div className="flex items-center justify-center flex-wrap gap-2 mt-0.5">
                      <button
                        type="button"
                        onClick={handleRetryCurrentVideo}
                        className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{isHi ? 'फिर कोशिश करें' : 'Retry'}</span>
                      </button>
                      {safeYtUrl && (
                        <a
                          href={safeYtUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 px-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{isHi ? 'YouTube में खोलें' : 'Open in YouTube'}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={findingHdMirror}
                        onClick={() => void handleFindHdAlternative()}
                        className="h-9 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>
                          {findingHdMirror
                            ? isHi
                              ? 'खोज रहे...'
                              : 'Finding...'
                            : isHi
                              ? 'दूसरी कॉपी'
                              : 'Working Copy'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => stepQueue(1)}
                        className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-slate-100 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <SkipForward className="w-3.5 h-3.5 fill-current" />
                        <span>{isHi ? 'अगली मूवी' : 'Next'}</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Fullscreen / Rotated / Zoom Overlay Controls — zero header bar text, auto-hiding cleanly */}
              {isImmersiveFs && showFsControls && (
                <>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-3 right-3 z-30 flex items-center justify-end gap-1.5"
                    style={{
                      top: 'max(12px, env(safe-area-inset-top, 12px))',
                      right: 'max(12px, env(safe-area-inset-right, 12px))',
                    }}
                  >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRotateSide('left');
                        }}
                        className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          landscapeRotationDeg === -90 || landscapeRotationDeg === 180
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-black/65 border-white/25 hover:bg-white/20 text-white'
                        }`}
                        title={isHi ? 'बाएँ घुमाएँ (Rotate Left)' : 'Rotate Left'}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isHi ? 'बाएँ' : 'Left'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRotateSide('right');
                        }}
                        className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          landscapeRotationDeg === 90
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-black/65 border-white/25 hover:bg-white/20 text-white'
                        }`}
                        title={isHi ? 'दाएँ घुमाएँ (Rotate Right)' : 'Rotate Right'}
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>{isHi ? 'दाएँ' : 'Right'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleLandscape();
                        }}
                        className="h-8 px-3 rounded-lg bg-black/65 border border-white/25 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                        aria-label={isHi ? 'बाहर निकलें' : 'Exit fullscreen'}
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>{isHi ? 'बाहर' : 'Exit'}</span>
                      </button>
                  </div>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      paddingBottom: 'max(16px, env(safe-area-inset-bottom, 16px))',
                      paddingLeft: 'max(16px, env(safe-area-inset-left, 16px))',
                      paddingRight: 'max(16px, env(safe-area-inset-right, 16px))',
                    }}
                    className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-8 space-y-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-mono font-semibold text-emerald-400 tabular-nums">
                        {formatTime(displayTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={effectiveDuration || 100}
                        value={displayTime}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setSeekingTime(Number(e.target.value))}
                        onPointerUp={(e) => {
                          const val = Number((e.target as HTMLInputElement).value);
                          seekTo(val);
                          setSeekingTime(null);
                        }}
                        onMouseUp={(e) => {
                          const val = Number((e.target as HTMLInputElement).value);
                          seekTo(val);
                          setSeekingTime(null);
                        }}
                        onTouchEnd={(e) => {
                          const val = Number((e.target as HTMLInputElement).value);
                          seekTo(val);
                          setSeekingTime(null);
                        }}
                        className="flex-1 accent-emerald-400 cursor-pointer h-2"
                      />
                      <span className="text-[11px] font-mono text-slate-200 tabular-nums">
                        {formatTime(effectiveDuration)}
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          seekBy(-10);
                        }}
                        className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                      >
                        -10s
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePlayPause();
                        }}
                        className="w-11 h-9 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center cursor-pointer"
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          seekBy(10);
                        }}
                        className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                      >
                        +10s
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMute();
                        }}
                        className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 text-emerald-300 flex items-center justify-center cursor-pointer"
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                      >
                        {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            </div>

            {/* MINI-PLAYER COMPACT BAR */}
            {showFloatingMini && activeMovie && (
              <div className="px-3 py-2 flex items-center justify-between gap-2 bg-[#0B1222]">
                <button
                  type="button"
                  onClick={() => {
                    setIsMini(false);
                    onOpenMoviesTab();
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="text-xs font-bold text-white truncate">{sanitizeBrandText(activeMovie.title)}</p>
                  <p className="text-[10px] text-emerald-400 truncate tabular-nums">
                    {formatTime(displayTime)} / {formatTime(effectiveDuration)} ·{' '}
                    {sanitizeBrandText(activeMovie.channelName)}
                  </p>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-8 h-8 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMini(false);
                      onOpenMoviesTab();
                    }}
                    aria-label="Expand"
                    className="w-8 h-8 rounded-lg bg-[#1A2438] text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={closePlayer}
                    aria-label="Close"
                    className="w-8 h-8 rounded-lg bg-[#1A2438] text-slate-300 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* FULL WATCH VIEW PINNED SCRUBBER & TRANSPORT CONTROLS */}
            {showFullPlayer && activeMovie && (
              <div className="px-3 sm:px-5 pt-2.5 pb-3 space-y-2.5">
                {/* Inline Toast Notice (hidden during fullscreen/rotated/zoom mode) */}
                {toastMsg && !isImmersiveFs && (
                  <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs shadow-xl">
                    {toastMsg}
                  </div>
                )}

                {/* PROGRESS SCRUBBER BAR (0:03 [====o----] 1:58:46) */}
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono font-semibold text-emerald-400 tabular-nums min-w-[38px]">
                    {formatTime(displayTime)}
                  </span>
                  <div className="relative flex-1 h-6 flex items-center">
                    <div className="w-full h-1.5 rounded-full bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-[width] duration-100"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-emerald-400 shadow-md shadow-emerald-500/50 pointer-events-none"
                      style={{ left: `${progressPct}%` }}
                    />
                    <input
                      type="range"
                      aria-label="Seek timeline"
                      min={0}
                      max={effectiveDuration || 100}
                      step={1}
                      value={displayTime}
                      onChange={(e) => setSeekingTime(Number(e.target.value))}
                      onMouseUp={(e) => {
                        seekTo(Number((e.target as HTMLInputElement).value));
                        setSeekingTime(null);
                      }}
                      onTouchEnd={(e) => {
                        seekTo(Number((e.target as HTMLInputElement).value));
                        setSeekingTime(null);
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <span className="text-xs font-mono text-slate-400 tabular-nums min-w-[46px] text-right">
                    {formatTime(effectiveDuration)}
                  </span>
                </div>

                {/* MAIN PLAYBACK CONTROL ROW (exact button sequence from screenshot!) */}
                <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {/* Left Transport Controls */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => stepQueue(-1)}
                      title={isHi ? 'पिछली मूवी' : 'Previous'}
                      aria-label={isHi ? 'पिछली मूवी' : 'Previous'}
                      className="w-9 h-9 rounded-lg bg-[#1A2438] hover:bg-[#253452] text-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <SkipBack className="w-4 h-4 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={togglePlayPause}
                      title={isPlaying ? (isHi ? 'रोकें' : 'Pause') : isHi ? 'चलाएँ' : 'Play'}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-11 h-9 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center transition-colors cursor-pointer shadow-md shadow-emerald-500/20"
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => stepQueue(1)}
                      title={isHi ? 'अगली मूवी' : 'Next'}
                      aria-label={isHi ? 'अगली मूवी' : 'Next'}
                      className="w-9 h-9 rounded-lg bg-[#1A2438] hover:bg-[#253452] text-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={() => seekBy(-10)}
                      title={isHi ? '10 सेकंड पीछे' : 'Rewind 10s'}
                      className="h-9 px-2.5 rounded-lg bg-[#1A2438] hover:bg-[#253452] text-slate-100 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>10s</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => seekBy(10)}
                      title={isHi ? '10 सेकंड आगे' : 'Forward 10s'}
                      className="h-9 px-2.5 rounded-lg bg-[#1A2438] hover:bg-[#253452] text-slate-100 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>10s</span>
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleLoop}
                      title={loopEnabled ? 'Loop ON' : 'Loop OFF'}
                      aria-label="Toggle Loop"
                      className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer border ${
                        loopEnabled
                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                          : 'bg-[#1A2438] border-transparent text-sky-400 hover:bg-[#253452]'
                      }`}
                    >
                      <Repeat className="w-4 h-4" />
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={toggleMute}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setShowVolumePopover((v) => !v);
                        }}
                        title={isMuted ? 'Unmute' : 'Mute'}
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                        className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer border ${
                          isMuted
                            ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                            : 'bg-[#1A2438] border-transparent text-emerald-400 hover:bg-[#253452]'
                        }`}
                      >
                        {isMuted ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      {showVolumePopover && (
                        <div className="absolute bottom-11 left-0 z-40 p-2.5 rounded-xl bg-[#0E1629] border border-slate-700 shadow-xl flex items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={isMuted ? 0 : volume}
                            onChange={(e) => handleVolumeChange(Number(e.target.value))}
                            className="w-24 accent-emerald-400 cursor-pointer"
                          />
                          <span className="text-[11px] font-mono text-slate-300 w-7">
                            {isMuted ? 0 : volume}%
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Display / Quality / Speed Controls */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleLandscape()}
                      className="h-9 px-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>{isHi ? 'फुल स्क्रीन' : 'Landscape'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowQualityMenu((v) => !v);
                        setShowSpeedMenu(false);
                      }}
                      className="h-9 px-2.5 rounded-lg bg-[#1A2438] hover:bg-[#253452] border border-slate-700/80 text-slate-100 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Settings className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{qualityShortLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowSpeedMenu((v) => !v);
                        setShowQualityMenu(false);
                      }}
                      className="h-9 px-2.5 rounded-lg bg-[#1A2438] hover:bg-[#253452] border border-slate-700/80 text-slate-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {playbackRate}x
                    </button>
                  </div>
                </div>

                {/* Quality Selector Bar — shows TRUE active resolution & honest availability */}
                {showQualityMenu && (
                  <div className="rounded-xl bg-[#0D1528] border border-slate-700/80 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-300">
                          {isHi ? 'असली वीडियो क्वालिटी:' : 'Video Quality:'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                          {isHi ? 'सक्रिय' : 'Active'}: {actualQuality && actualQuality !== 'unknown' ? formatRealQualityLabel(actualQuality) : (activeMovie.resolutionBadge || 'Auto')}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={findingHdMirror}
                        onClick={() => void handleFindHdAlternative()}
                        className="h-7 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {findingHdMirror
                          ? isHi
                            ? 'HD खोज रहे...'
                            : 'Finding HD...'
                          : isHi
                            ? 'Full HD कॉपी खोजें'
                            : 'Try HD Copy'}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {QUALITY_OPTIONS.map((opt) => {
                        const isUnsupported =
                          opt.value !== 'default' &&
                          availableQualities.length > 0 &&
                          !availableQualities.includes(opt.value);
                        const isActiveActual = actualQuality === opt.value;
                        const isSelected = quality === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleSelectQuality(opt.value)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              isActiveActual || (isSelected && !actualQuality)
                                ? 'bg-emerald-500 text-slate-950'
                                : isSelected
                                  ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/60'
                                  : isUnsupported
                                    ? 'bg-[#121A2B] text-slate-500 border border-slate-800 hover:text-slate-300'
                                    : 'bg-[#1A2438] text-slate-200 hover:bg-[#253452]'
                            }`}
                          >
                            {opt.label}{isUnsupported ? ' (N/A)' : ''}
                          </button>
                        );
                      })}
                    </div>

                    {(qualityNotice || adaptiveNote) && (
                      <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                        {qualityNotice || adaptiveNote}
                      </p>
                    )}
                  </div>
                )}

                {/* Speed Selector Bar */}
                {showSpeedMenu && (
                  <div className="rounded-xl bg-[#0D1528] border border-slate-700/80 p-2.5 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-300">
                      {isHi ? 'प्लेबैक स्पीड:' : 'Playback Speed:'}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {SPEED_OPTIONS.map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => handleSelectSpeed(rate)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                            playbackRate === rate
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-[#1A2438] text-slate-200 hover:bg-[#253452]'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>
          </div>

          {/* INDEPENDENT SCROLLABLE LOWER FEED: Channel, Subscribe, Like/Share, Comments, UP NEXT, More Full Movies */}
          {showFullPlayer && activeMovie && (
            <div
              ref={modalScrollRef}
              className="flex-1 overflow-y-auto overscroll-contain min-h-0 pb-24 lg:pb-10"
            >
              <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 pt-3 pb-6 space-y-4">
                {/* CHANNEL INFO + RED SUBSCRIBE BUTTON ROW */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenChannel(activeMovie.channelName)}
                    className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
                  >
                    {activeMovie.channelAvatar ? (
                      <img
                        src={activeMovie.channelAvatar}
                        alt={activeMovie.channelName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover border-2 border-amber-400/50 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-400/30 to-emerald-500/30 border-2 border-emerald-400/50 text-white font-bold text-base flex items-center justify-center shrink-0">
                        {activeMovie.channelName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm sm:text-base font-bold text-white truncate group-hover:text-emerald-400 transition-colors">
                          {sanitizeBrandText(activeMovie.channelName)}
                        </span>
                        {activeMovie.channelVerified && (
                          <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" />
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>
                      <div className="flex items-center gap-1.5 text-xs tabular-nums flex-wrap">
                        <span className="text-emerald-400 font-medium">
                          {displaySubsCount} {isHi ? 'सब्सक्राइबर्स' : 'Subscribers'}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-300 flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5 text-sky-400" />
                          <span>
                            {activeMovie.viewsText} {isHi ? 'व्यूज़' : 'Views'}
                          </span>
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void triggerEngagement('subscribe', activeMovie)}
                    className={`min-h-[40px] px-4 sm:px-5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                      isSubscribed
                        ? 'bg-[#1A2438] hover:bg-[#24324E] text-emerald-300 border border-emerald-500/40'
                        : 'bg-[#F40E3B] hover:bg-[#ff224d] text-white shadow-lg shadow-rose-600/25'
                    }`}
                  >
                    {isSubscribed ? (
                      <>
                        <BellOff className="w-4 h-4" />
                        <span>{isHi ? 'सब्सक्राइब्ड' : 'Subscribed'}</span>
                      </>
                    ) : (
                      <>
                        <Bell className="w-4 h-4" />
                        <span>{isHi ? 'सब्सक्राइब' : 'Subscribe'}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* ENGAGEMENT ACTION ROW (Like | Dislike, Comments, Save, Share) */}
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                  {/* Segmented Like | Dislike */}
                  <div className="inline-flex items-center rounded-xl bg-[#11192C] border border-slate-700/80 overflow-hidden shrink-0">
                    <button
                      type="button"
                      onClick={() => void triggerEngagement('like', activeMovie)}
                      className={`h-10 px-3.5 flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                        isLiked
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-200 hover:bg-[#1B2742]'
                      }`}
                    >
                      <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                      <span className="tabular-nums">{displayLikesCount}</span>
                    </button>
                    <div className="w-px h-5 bg-slate-700" />
                    <button
                      type="button"
                      onClick={() => void triggerEngagement('dislike', activeMovie)}
                      aria-label="Dislike"
                      className={`h-10 px-3 flex items-center justify-center transition-colors cursor-pointer ${
                        isDisliked
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'text-slate-300 hover:bg-[#1B2742]'
                      }`}
                    >
                      <ThumbsDown className={`w-4 h-4 ${isDisliked ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  {/* Comments Button */}
                  <button
                    type="button"
                    onClick={() => setShowComments((v) => !v)}
                    className={`h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      showComments
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                        : 'bg-[#11192C] border-slate-700/80 text-slate-200 hover:bg-[#1B2742]'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span className="tabular-nums">
                      {isHi ? 'कमेंट्स' : 'Comments'} · {displayCommentsCount}
                    </span>
                  </button>

                  {/* Save Button */}
                  <button
                    type="button"
                    onClick={() => void triggerEngagement('save', activeMovie)}
                    className={`h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSaved
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                        : 'bg-[#11192C] border-slate-700/80 text-slate-200 hover:bg-[#1B2742]'
                    }`}
                  >
                    {isSaved ? (
                      <>
                        <BookmarkCheck className="w-4 h-4 fill-current" />
                        <span>{isHi ? 'सेव्ड' : 'Saved'}</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-4 h-4" />
                        <span>{isHi ? 'सेव' : 'Save'}</span>
                      </>
                    )}
                  </button>

                  {/* Share Button */}
                  <button
                    type="button"
                    onClick={() => void handleShare(activeMovie)}
                    className="h-10 px-3.5 rounded-xl bg-[#11192C] hover:bg-[#1B2742] border border-slate-700/80 text-slate-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Share2 className="w-4 h-4 text-emerald-400" />
                    <span>{isHi ? 'शेयर' : 'Share'}</span>
                  </button>
                </div>

                {/* EXPANDABLE INTERACTIVE COMMENTS DRAWER */}
                {showComments && (
                  <div className="rounded-2xl bg-[#0D1528] border border-slate-800 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        {isHi ? 'कमेंट्स' : 'Comments'} ({displayCommentsCount})
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowComments(false)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <form onSubmit={handlePostComment} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        maxLength={500}
                        placeholder={isHi ? 'अपना कमेंट लिखें...' : 'Add a comment...'}
                        className="flex-1 h-9 px-3 rounded-xl bg-[#131E36] border border-slate-700 focus:border-emerald-500 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-400"
                      />
                      <button
                        type="submit"
                        disabled={postingComment || !commentText.trim()}
                        className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isHi ? 'भेजें' : 'Post'}</span>
                      </button>
                    </form>

                    {comments.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2">
                        {isHi
                          ? 'सबसे पहले इस मूवी पर कमेंट लिखें!'
                          : 'Be the first to share a comment on this movie!'}
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                        {comments.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-start gap-2.5 rounded-xl bg-[#111B31] p-2.5"
                          >
                            <div className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0">
                              {c.authorName.slice(0, 1).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-white truncate">
                                  {c.authorName}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {formatRelativeTime(c.createdAt, lang)}
                                </span>
                              </div>
                              <p className="text-xs text-slate-200 mt-0.5 break-words">{c.text}</p>
                            </div>
                            {c.userId === currentUserId && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteComment(c.id)}
                                aria-label="Delete comment"
                                className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* UP NEXT / AUTO-PLAY CARD (emerald bordered box from screenshot!) */}
                {upNextMovie && (
                  <div className="rounded-2xl border border-emerald-500/45 bg-emerald-950/20 p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => openMovie(upNextMovie, queue)}
                        className="relative w-24 sm:w-28 aspect-video rounded-lg overflow-hidden bg-black shrink-0 cursor-pointer"
                      >
                        <img
                          src={getRealPosterUrl(upNextMovie.videoId, upNextMovie.thumbnailUrl)}
                          alt={upNextMovie.title}
                          referrerPolicy="no-referrer"
                          onLoad={(e) => handlePosterLoad(e, upNextMovie.videoId)}
                          onError={(e) => handlePosterError(e, upNextMovie.videoId, upNextMovie.thumbnailUrl)}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/85 text-[10px] font-bold text-white tabular-nums">
                          {upNextMovie.durationText}
                        </span>
                      </button>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-bold tracking-wide text-emerald-400 uppercase">
                            {isHi ? 'अगली मूवी' : 'UP NEXT'}
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wide border bg-slate-800 border-slate-700 text-slate-300">
                            {isHi ? 'ऑटो-स्विच बंद' : 'AUTO-SWITCH OFF'}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-bold text-white truncate">
                          {sanitizeBrandText(upNextMovie.title)}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {sanitizeBrandText(upNextMovie.channelName)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openMovie(upNextMovie, queue)}
                      className="h-10 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap shadow-md shadow-emerald-500/20"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{isHi ? 'अगली चलाएँ' : 'Play Next'}</span>
                    </button>
                  </div>
                )}

                {/* MORE FULL MOVIES VERTICAL LIST */}
                <div className="pt-1 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      {isHi ? 'और फ़ुल मूवीज़ व वीडियो' : 'More Full Movies'}
                    </h3>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {Math.max(totalCatalogCount, relatedMovies.length + 1)}{' '}
                      {isHi ? 'मूवीज़' : 'Movies'}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {relatedMovies.map((m) => (
                      <button
                        key={m.videoId}
                        type="button"
                        onClick={() => openMovie(m, queue)}
                        className="w-full text-left rounded-xl bg-[#0D1424] hover:bg-[#131E36] border border-slate-800/90 hover:border-emerald-500/40 p-2.5 flex items-start gap-3 transition-colors cursor-pointer group"
                      >
                        <div className="relative w-32 sm:w-40 aspect-video rounded-lg overflow-hidden bg-black shrink-0">
                          <img
                            src={getRealPosterUrl(m.videoId, m.thumbnailUrl)}
                            alt={sanitizeBrandText(m.title)}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onLoad={(e) => handlePosterLoad(e, m.videoId)}
                            onError={(e) => handlePosterError(e, m.videoId, m.thumbnailUrl)}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/85 text-[10px] sm:text-[11px] font-bold text-white tabular-nums">
                            {m.durationText}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1 py-0.5">
                          <h4 className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2 group-hover:text-emerald-300 transition-colors">
                            {sanitizeBrandText(m.title)}
                          </h4>
                          <p className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1 truncate">
                            <span className="truncate">{sanitizeBrandText(m.channelName)}</span>
                            {m.channelVerified && (
                              <BadgeCheck className="w-3 h-3 text-sky-400 shrink-0" />
                            )}
                          </p>
                          <p className="text-[11px] text-emerald-400 tabular-nums truncate">
                            {m.viewsText} {isHi ? 'व्यूज़' : 'Views'} · {m.commentsText}{' '}
                            {isHi ? 'कमेंट्स' : 'Comments'}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Infinite Auto-Scroll Sentinel inside More Full Movies Queue */}
                  {hasMore && !channelFilter && (
                    <div ref={queueSentinelRef} className="py-5 flex items-center justify-center gap-2 text-xs text-slate-400">
                      {loadingMore ? (
                        <>
                          <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                          <span>{isHi ? 'नई मूवीज़ और वीडियो लोड हो रहे हैं...' : 'Loading more movies...'}</span>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void loadMoreMovies()}
                          className="px-4 py-2 rounded-xl bg-[#111B30] hover:bg-[#192847] border border-slate-700 text-emerald-300 font-semibold cursor-pointer"
                        >
                          {isHi ? 'और मूवीज़ देखें' : 'Show more movies'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
