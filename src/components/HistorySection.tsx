import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Clock,
  Film,
  History,
  Loader2,
  Music,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  AppLanguage,
  MusicTrack,
  WatchHistoryEntry,
  YouTubeMovieItem,
} from '../types.ts';

interface HistorySectionProps {
  lang: AppLanguage;
  refreshSignal: number;
  hasActiveMusicBar: boolean;
  onResumeMovie: (movie: YouTubeMovieItem, startSeconds: number) => void;
  onResumeMusic: (track: MusicTrack, startSeconds: number) => void;
}

type HistoryFilter = 'all' | 'movies' | 'music' | 'saved';

const HISTORY_CACHE_KEY = 'sonulucky_history_cache_v1';

function readHistoryCache(): { items: WatchHistoryEntry[]; savedMovies: YouTubeMovieItem[] } {
  try {
    const raw = localStorage.getItem(HISTORY_CACHE_KEY);
    if (!raw) return { items: [], savedMovies: [] };
    const parsed = JSON.parse(raw) as { items?: WatchHistoryEntry[]; savedMovies?: YouTubeMovieItem[] };
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      savedMovies: Array.isArray(parsed.savedMovies) ? parsed.savedMovies : [],
    };
  } catch {
    return { items: [], savedMovies: [] };
  }
}

function writeHistoryCache(items: WatchHistoryEntry[], savedMovies: YouTubeMovieItem[]): void {
  try {
    localStorage.setItem(
      HISTORY_CACHE_KEY,
      JSON.stringify({ items: items.slice(0, 120), savedMovies: savedMovies.slice(0, 100) })
    );
  } catch {
    // ignore storage quota errors
  }
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatAgo(iso: string, isHi: boolean): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return isHi ? 'अभी' : 'Just now';
  if (min < 60) return isHi ? `${min} मि पहले` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return isHi ? `${hr} घं पहले` : `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day === 1) return isHi ? 'कल' : 'Yesterday';
  return isHi ? `${day} दिन पहले` : `${day}d ago`;
}

function realPosterUrl(item: { kind: string; id: string; thumbnailUrl?: string }): string {
  if (item.kind !== 'music' && /^[A-Za-z0-9_-]{11}$/.test(item.id)) {
    return item.thumbnailUrl && !/maxresdefault|sddefault/i.test(item.thumbnailUrl)
      ? item.thumbnailUrl
      : `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`;
  }
  return item.thumbnailUrl || '/pwa-192x192.png';
}

function guardPosterLoad(e: React.SyntheticEvent<HTMLImageElement>, kind: string, id: string): void {
  if (kind === 'music' || !/^[A-Za-z0-9_-]{11}$/.test(id)) return;
  const img = e.currentTarget;
  // YouTube returns a 120x90 grey placeholder with HTTP 200 when a guessed thumbnail doesn't exist
  if (img.naturalWidth <= 120 && img.naturalHeight <= 90) {
    const stage = img.dataset.guardStage || '0';
    if (stage === '0') {
      img.dataset.guardStage = '1';
      img.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    } else if (stage === '1') {
      img.dataset.guardStage = '2';
      img.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    } else if (stage === '2') {
      img.dataset.guardStage = 'done';
      img.src = `https://i.ytimg.com/vi/${id}/0.jpg`;
    }
  }
}

export default function HistorySection({
  lang,
  refreshSignal,
  hasActiveMusicBar,
  onResumeMovie,
  onResumeMusic,
}: HistorySectionProps) {
  const isHi = lang === 'hi';
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const initialCache = useMemo(() => readHistoryCache(), []);
  const [historyItems, setHistoryItems] = useState<WatchHistoryEntry[]>(initialCache.items);
  const [savedMovies, setSavedMovies] = useState<YouTubeMovieItem[]>(initialCache.savedMovies);
  const [loading, setLoading] = useState(
    initialCache.items.length === 0 && initialCache.savedMovies.length === 0
  );
  const [confirmClear, setConfirmClear] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{
        items: WatchHistoryEntry[];
        savedMovies: YouTubeMovieItem[];
      }>('/api/history');
      const nextItems = Array.isArray(res.items) ? res.items : [];
      const nextSaved = Array.isArray(res.savedMovies) ? res.savedMovies : [];
      setHistoryItems(nextItems);
      setSavedMovies(nextSaved);
      writeHistoryCache(nextItems, nextSaved);
    } catch {
      // keep existing state cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, refreshSignal]);

  const handleRemoveEntry = async (kind: string, id: string) => {
    setHistoryItems((prev) => {
      const next = prev.filter((item) => !(item.kind === kind && item.id === id));
      writeHistoryCache(next, savedMovies);
      return next;
    });
    try {
      const res = await apiFetch<{ items: WatchHistoryEntry[] }>(
        `/api/history/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (Array.isArray(res.items)) {
        setHistoryItems(res.items);
        writeHistoryCache(res.items, savedMovies);
      }
    } catch {
      void loadHistory();
    }
  };

  const handleClearAll = async () => {
    setConfirmClear(false);
    setHistoryItems([]);
    writeHistoryCache([], savedMovies);
    try {
      await apiFetch('/api/history', { method: 'DELETE' });
    } catch {
      void loadHistory();
    }
  };

  const movieHistoryCount = useMemo(
    () => historyItems.filter((i) => i.kind !== 'music').length,
    [historyItems]
  );
  const musicHistoryCount = useMemo(
    () => historyItems.filter((i) => i.kind === 'music').length,
    [historyItems]
  );

  const visibleHistory = useMemo(() => {
    if (filter === 'movies') return historyItems.filter((i) => i.kind !== 'music');
    if (filter === 'music') return historyItems.filter((i) => i.kind === 'music');
    return historyItems;
  }, [filter, historyItems]);

  const openHistoryEntry = (entry: WatchHistoryEntry) => {
    const resumeSec =
      entry.positionSec > 5 && (!entry.durationSec || entry.positionSec < entry.durationSec - 25)
        ? entry.positionSec
        : 0;
    if (entry.kind === 'music') {
      const track: MusicTrack = entry.track || {
        id: entry.id,
        ownerUserId: '',
        title: entry.title,
        artist: entry.subtitle || 'MP3 Music',
        durationSec: entry.durationSec || 0,
        sourceType: 'catalog',
        artworkUrl: entry.thumbnailUrl,
        createdAt: entry.watchedAt,
      };
      onResumeMusic(track, resumeSec);
      return;
    }

    const movie: YouTubeMovieItem = entry.movie || {
      id: entry.id,
      videoId: entry.id,
      title: entry.title,
      channelName: entry.subtitle || 'Cinema Studio',
      channelAvatar: '',
      channelVerified: true,
      subscriberCountText: '100K',
      subscriberCountNum: 100000,
      thumbnailUrl: realPosterUrl(entry),
      durationText: entry.durationSec ? formatTime(entry.durationSec) : 'Full',
      durationSec: entry.durationSec || 0,
      viewsText: '100K',
      viewsNum: 100000,
      likesNum: 5000,
      likesText: '5K',
      commentsNum: 120,
      commentsText: '120',
      year: String(new Date(entry.watchedAt).getFullYear()),
      language: 'Hindi',
      category: entry.kind === 'movie' ? 'Full Movies' : 'Videos',
      isFullMovie: entry.kind === 'movie',
      publishedText: formatAgo(entry.watchedAt, isHi),
    };
    onResumeMovie(movie, resumeSec);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#060A14] text-slate-100">
      {/* Header */}
      <div className="shrink-0 bg-[#0A1020] border-b border-slate-800/80 px-3 sm:px-5 pt-3.5 pb-3 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <History className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                {isHi ? 'सेव्ड और वॉच हिस्ट्री' : 'Saved & Watch History'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {isHi
                  ? 'बैकग्राउंड में अपने आप सेव — कल या बाद में यहीं से शुरू करें'
                  : 'Auto-saved in the background — resume movies, videos & songs anytime'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="min-h-[36px] px-2.5 rounded-xl bg-[#131D33] hover:bg-[#1B2845] border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              title={isHi ? 'रिफ़्रेश' : 'Refresh'}
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isHi ? 'रिफ़्रेश' : 'Refresh'}</span>
            </button>

            {historyItems.length > 0 && filter !== 'saved' && (
              confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleClearAll()}
                    className="min-h-[36px] px-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    {isHi ? 'हाँ, साफ़ करें' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[36px] px-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    {isHi ? 'नहीं' : 'Cancel'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[#131D33] hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isHi ? 'हिस्ट्री साफ़' : 'Clear'}</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {[
            { id: 'all' as HistoryFilter, label: isHi ? 'सभी' : 'All', count: historyItems.length },
            { id: 'movies' as HistoryFilter, label: isHi ? 'मूवीज़ और वीडियो' : 'Movies & Videos', count: movieHistoryCount },
            { id: 'music' as HistoryFilter, label: isHi ? 'MP3 गाने' : 'MP3 Songs', count: musicHistoryCount },
            { id: 'saved' as HistoryFilter, label: isHi ? 'सेव्ड वॉचलिस्ट' : 'Saved Watchlist', count: savedMovies.length },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer flex items-center gap-1.5 shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-[#121B2F] text-slate-300 hover:bg-[#1A2642] border border-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              <span className={filter === tab.id ? 'text-slate-950/75 font-bold' : 'text-emerald-400 font-bold'}>
                ({tab.count})
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className={`flex-1 overflow-y-auto px-3 sm:px-5 py-4 ${hasActiveMusicBar ? 'pb-40 lg:pb-24' : 'pb-24 lg:pb-8'}`}>
        {loading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-400">
            <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
            <span>{isHi ? 'हिस्ट्री लोड हो रही है...' : 'Loading saved history...'}</span>
          </div>
        ) : filter === 'saved' ? (
          savedMovies.length === 0 ? (
            <div className="max-w-md mx-auto mt-12 rounded-2xl bg-[#0D1424] border border-slate-800 p-6 text-center space-y-2">
              <Bookmark className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-white">
                {isHi ? 'अभी कोई सेव्ड मूवी नहीं है' : 'No saved movies yet'}
              </p>
              <p className="text-xs text-slate-400">
                {isHi
                  ? 'किसी भी मूवी प्लेयर में Save बटन दबाकर अपनी वॉचलिस्ट बनाएँ।'
                  : 'Tap Save inside any movie player to keep it in your Watchlist.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {savedMovies.map((movie) => (
                <button
                  key={movie.videoId}
                  type="button"
                  onClick={() => onResumeMovie(movie, 0)}
                  className="text-left rounded-xl overflow-hidden bg-[#0D1424] border border-slate-800/80 hover:border-emerald-500/60 transition-colors cursor-pointer flex flex-col group"
                >
                  <div className="relative aspect-video bg-black overflow-hidden">
                    <img
                      src={realPosterUrl({ kind: 'movie', id: movie.videoId, thumbnailUrl: movie.thumbnailUrl })}
                      alt={movie.title}
                      referrerPolicy="no-referrer"
                      onLoad={(e) => guardPosterLoad(e, 'movie', movie.videoId)}
                      onError={(e) => {
                        e.currentTarget.src = `https://i.ytimg.com/vi/${movie.videoId}/hqdefault.jpg`;
                      }}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[11px] font-bold text-white tabular-nums">
                      {movie.durationText}
                    </span>
                  </div>
                  <div className="p-3 space-y-1">
                    <h3 className="text-[13px] font-semibold text-white line-clamp-2 leading-snug">
                      {movie.title}
                    </h3>
                    <p className="text-[11px] text-slate-400 truncate">{movie.channelName}</p>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : visibleHistory.length === 0 ? (
          <div className="max-w-md mx-auto mt-12 rounded-2xl bg-[#0D1424] border border-slate-800 p-6 text-center space-y-2">
            <Clock className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-white">
              {isHi ? 'अभी कोई वॉच हिस्ट्री नहीं है' : 'No watch history yet'}
            </p>
            <p className="text-xs text-slate-400">
              {isHi
                ? 'आप जो भी मूवी, वीडियो या गाना चलाएँगे, वह अपने आप यहाँ सेव होता रहेगा।'
                : 'Every movie, video, or song you play is automatically saved here so you can resume anytime.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-w-4xl mx-auto">
            {visibleHistory.map((entry) => {
              const pct =
                entry.durationSec > 0
                  ? Math.min(100, Math.max(2, (entry.positionSec / entry.durationSec) * 100))
                  : 0;
              const isMusic = entry.kind === 'music';
              return (
                <div
                  key={`${entry.kind}_${entry.id}`}
                  className="rounded-xl bg-[#0D1424] border border-slate-800/90 hover:border-emerald-500/45 p-2.5 flex items-center gap-3 transition-colors group"
                >
                  <button
                    type="button"
                    onClick={() => openHistoryEntry(entry)}
                    className={`relative ${
                      isMusic ? 'w-16 h-16 sm:w-20 sm:h-20' : 'w-28 sm:w-40 aspect-video'
                    } rounded-lg overflow-hidden bg-black shrink-0 cursor-pointer`}
                  >
                    <img
                      src={realPosterUrl(entry)}
                      alt={entry.title}
                      referrerPolicy="no-referrer"
                      onLoad={(e) => guardPosterLoad(e, entry.kind, entry.id)}
                      onError={(e) => {
                        if (!isMusic && /^[A-Za-z0-9_-]{11}$/.test(entry.id)) {
                          e.currentTarget.src = `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`;
                        } else {
                          e.currentTarget.src = '/pwa-192x192.png';
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                    {entry.positionSec > 5 && entry.durationSec > 0 && (
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/70">
                        <div className="h-full bg-emerald-400" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="w-8 h-8 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openHistoryEntry(entry)}
                    className="min-w-0 flex-1 text-left space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-400">
                      {isMusic ? (
                        <>
                          <Music className="w-3 h-3" />
                          <span>{isHi ? 'MP3 गाना' : 'MP3 Song'}</span>
                        </>
                      ) : (
                        <>
                          <Film className="w-3 h-3" />
                          <span>{entry.kind === 'movie' ? (isHi ? 'मूवी' : 'Movie') : isHi ? 'वीडियो' : 'Video'}</span>
                        </>
                      )}
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-400 font-medium normal-case">
                        {formatAgo(entry.watchedAt, isHi)}
                      </span>
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold text-white line-clamp-2 leading-snug group-hover:text-emerald-300 transition-colors">
                      {entry.title}
                    </h3>
                    <p className="text-[11px] text-slate-400 truncate">
                      {entry.subtitle}
                      {entry.positionSec > 5 && (
                        <span className="text-emerald-400 font-mono ml-2">
                          {formatTime(entry.positionSec)}
                          {entry.durationSec > 0 ? ` / ${formatTime(entry.durationSec)}` : ''}
                        </span>
                      )}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openHistoryEntry(entry)}
                      className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span className="hidden sm:inline">
                        {entry.positionSec > 5 ? (isHi ? 'जारी रखें' : 'Resume') : isHi ? 'चलाएँ' : 'Play'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveEntry(entry.kind, entry.id)}
                      aria-label={isHi ? 'हटाएँ' : 'Remove'}
                      className="w-9 h-9 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
