import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Play,
  RefreshCw,
  Search,
  Settings,
  Square,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { getSportLabel, getSportSectionMeta, getStrings } from '../lib/i18n.ts';
import type {
  AppLanguage,
  DailyMatchItem,
  MatchCategory,
  SportType,
  UserSettings,
} from '../types.ts';

interface LiveMatchSectionProps {
  lang: AppLanguage;
  isActiveTab: boolean;
  hasActiveMusicBar?: boolean;
  settings?: UserSettings;
  onOpenSettings?: () => void;
  onOpenLiveTab: () => void;
  onPauseMusicWhenLiveStarts?: () => void;
}

const FALLBACK_STADIUM_PHOTO = '/src/assets/images/cricket_intl_odi_1795721735592.jpg';

const CATEGORY_FILTER_IDS: MatchCategory[] = [
  'All',
  'Cricket',
  'Football',
  'Hockey',
  'Horse Race',
  'Dog Race',
  'Car Racing',
  'Kabaddi',
];

const SPORT_SECTION_IDS: SportType[] = [
  'Cricket',
  'Football',
  'Hockey',
  'Horse Race',
  'Dog Race',
  'Car Racing',
  'Kabaddi',
];

function formatShortDate(iso?: string, lang: AppLanguage = 'en'): string {
  const now = new Date();
  const d = iso ? new Date(iso) : now;
  if (Number.isNaN(d.getTime())) return '';
  const todayKey = now.toLocaleDateString('en-CA');
  const tom = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomKey = tom.toLocaleDateString('en-CA');
  const dKey = d.toLocaleDateString('en-CA');
  const dateStr = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  if (dKey === todayKey) return `${lang === 'hi' ? 'आज' : 'Today'} · ${dateStr}`;
  if (dKey === tomKey) return `${lang === 'hi' ? 'कल' : 'Tomorrow'} · ${dateStr}`;
  return dateStr;
}

const STATUS_RANK: Record<DailyMatchItem['status'], number> = {
  LIVE: 0,
  UPCOMING: 1,
  FINISHED: 2,
};

function pickHindiVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  return (
    voices.find((v) => v.lang.toLowerCase() === 'hi-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
    voices.find((v) => /hindi|हिंदी/i.test(v.name)) ||
    null
  );
}

function stopHindiSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export default function LiveMatchSection({
  lang,
  isActiveTab,
  hasActiveMusicBar = false,
  settings,
  onOpenSettings,
  onOpenLiveTab,
  onPauseMusicWhenLiveStarts,
}: LiveMatchSectionProps) {
  const t = useMemo(() => getStrings(lang), [lang]);

  const [matches, setMatches] = useState<DailyMatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<MatchCategory>(
    settings?.livePrefs?.defaultSport || 'All'
  );
  const [quickFilter, setQuickFilter] = useState<'all' | 'ipl' | 'women'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [isWatching, setIsWatching] = useState(false);
  const [isLargeView, setIsLargeView] = useState(false);
  const [lowDataMode, setLowDataMode] = useState<boolean>(
    Boolean(settings?.livePrefs?.lowDataDefault)
  );
  const [muted, setMuted] = useState(false);
  const [hindiVoiceEnabled, setHindiVoiceEnabled] = useState<boolean>(
    Boolean(settings?.livePrefs?.hindiVoiceDefault)
  );
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [hasHlsHindiTrack, setHasHlsHindiTrack] = useState(false);

  const [streamIndex, setStreamIndex] = useState(0);
  const [streamStatus, setStreamStatus] = useState<
    'loading' | 'playing' | 'reconnecting' | 'stopped'
  >('loading');
  const wasActiveLiveTabRef = useRef(isActiveTab);
  const lastLoadedDayRef = useRef(new Date().toLocaleDateString('en-CA'));

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const loadedStreamUrlRef = useRef<string>('');
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const isWatchingRef = useRef(false);
  const mutedRef = useRef(muted);
  const hindiVoiceRef = useRef(hindiVoiceEnabled);
  const lastSpokenHeadlineRef = useRef<string>('');
  const watchdogRef = useRef<number | null>(null);
  const stallMonitorRef = useRef<number | null>(null);
  const networkRetryCountRef = useRef(0);
  const mediaRetryCountRef = useRef(0);
  const warmedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    isWatchingRef.current = isWatching;
  }, [isWatching]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    hindiVoiceRef.current = hindiVoiceEnabled;
    if (!hindiVoiceEnabled) {
      stopHindiSpeech();
    }
  }, [hindiVoiceEnabled]);

  useEffect(() => {
    if (settings?.livePrefs?.defaultSport) {
      setCategoryFilter(settings.livePrefs.defaultSport);
    }
    if (typeof settings?.livePrefs?.hindiVoiceDefault === 'boolean') {
      setHindiVoiceEnabled(settings.livePrefs.hindiVoiceDefault);
    }
    if (typeof settings?.livePrefs?.lowDataDefault === 'boolean') {
      setLowDataMode(settings.livePrefs.lowDataDefault);
    }
  }, [
    settings?.livePrefs?.defaultSport,
    settings?.livePrefs?.hindiVoiceDefault,
    settings?.livePrefs?.lowDataDefault,
  ]);

  const speakHindiHeadline = (text: string, force = false) => {
    if (!text.trim()) return;
    if (!hindiVoiceRef.current || mutedRef.current || !isWatchingRef.current) return;
    if (!force && lastSpokenHeadlineRef.current === text) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'hi-IN';
      utter.rate = 0.98;
      utter.pitch = 1.0;
      const hiVoice = pickHindiVoice();
      if (hiVoice) utter.voice = hiVoice;
      lastSpokenHeadlineRef.current = text;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore unsupported TTS environments
    }
  };

  // Pre-warm live manifests (no-store) for sub-second channel start
  const warmStreamManifests = (list: DailyMatchItem[]) => {
    const urls = new Set<string>();
    for (const item of list.slice(0, 6)) {
      if (item.streamUrl) urls.add(item.streamUrl);
    }
    for (const url of urls) {
      if (warmedUrlsRef.current.has(url)) continue;
      warmedUrlsRef.current.add(url);
      void fetch(url, { mode: 'cors', cache: 'no-store' }).catch(() => undefined);
    }
  };

  const loadDailyMatches = async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    setError(null);
    try {
      const endpoint = forceRefresh ? '/api/matches/daily?refresh=1' : '/api/matches/daily';
      const res = await apiFetch<{ matches: DailyMatchItem[] }>(endpoint);
      const rawList = res.matches || [];

      const seen = new Set<string>();
      const list: DailyMatchItem[] = [];
      for (const m of rawList) {
        const key = `${m.sportType}|${m.title.toLowerCase().trim()}`;
        if (seen.has(m.id) || seen.has(key)) continue;
        seen.add(m.id);
        seen.add(key);
        list.push(m);
      }

      setMatches(list);
      warmStreamManifests(list);

      // Do NOT auto-select or auto-play on enter — show clean match cards first.
      // Only update if user is already watching a match that just finished.
      if (list.length > 0 && selectedMatchId && isWatchingRef.current) {
        const current = list.find((m) => m.id === selectedMatchId);
        if (!current || current.status === 'FINISHED') {
          const nextLive = list.find((m) => m.status === 'LIVE' && m.id !== selectedMatchId);
          if (nextLive) {
            setSelectedMatchId(nextLive.id);
            setStreamIndex(0);
          }
        }
      }
      lastLoadedDayRef.current = new Date().toLocaleDateString('en-CA');
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (!/session expired|account not found|sign in/i.test(msg)) {
        setError(msg || t.loadError);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadDailyMatches(false);
    const refreshTimer = window.setInterval(() => {
      const currentDay = new Date().toLocaleDateString('en-CA');
      const dayChanged = currentDay !== lastLoadedDayRef.current;
      void loadDailyMatches(dayChanged);
    }, 30_000);
    return () => clearInterval(refreshTimer);
  }, []);

  // Close large fullscreen player when phone back button fires custom back event
  useEffect(() => {
    const onBack = (ev: Event) => {
      if (isLargeView) {
        ev.preventDefault();
        setIsLargeView(false);
      }
    };
    window.addEventListener('sonulucky:back', onBack);
    return () => window.removeEventListener('sonulucky:back', onBack);
  }, [isLargeView]);

  // Auto-refresh live schedule whenever returning to Live Match tab so fresh matches & posters load
  useEffect(() => {
    if (!wasActiveLiveTabRef.current && isActiveTab && matches.length > 0) {
      void loadDailyMatches(true);
    }
    wasActiveLiveTabRef.current = isActiveTab;
  }, [isActiveTab]);

  // Only return a match when the user explicitly selects one
  const selectedMatch = useMemo(
    () => (selectedMatchId ? matches.find((m) => m.id === selectedMatchId) || null : null),
    [matches, selectedMatchId]
  );

  // Speak updated live Hindi score commentary automatically when score refreshes
  useEffect(() => {
    if (!isWatching || !selectedMatch?.hindiHeadline || muted || !hindiVoiceEnabled) return;
    if (lastSpokenHeadlineRef.current && lastSpokenHeadlineRef.current !== selectedMatch.hindiHeadline) {
      speakHindiHeadline(selectedMatch.hindiHeadline, false);
    }
  }, [selectedMatch?.hindiHeadline, isWatching, muted, hindiVoiceEnabled]);

  const streamCandidates = useMemo(() => {
    if (!selectedMatch) return [];
    return [selectedMatch.streamUrl, ...(selectedMatch.backupStreamUrls || [])].filter(Boolean);
  }, [selectedMatch]);

  const activeStreamUrl = streamCandidates[streamIndex] || streamCandidates[0] || '';

  // Organize strictly into separate Sport & Race sections (LIVE top -> UPCOMING -> FINISHED bottom)
  const visibleSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sectionsToRender =
      categoryFilter === 'All'
        ? SPORT_SECTION_IDS
        : SPORT_SECTION_IDS.filter((s) => s === categoryFilter);

    return sectionsToRender
      .map((sport) => {
        const meta = getSportSectionMeta(sport, lang);
        const items = matches
          .filter((m) => m.sportType === sport)
          .filter((m) => {
            if (quickFilter === 'women') return m.gender === 'Women';
            if (quickFilter === 'ipl') {
              const hay = `${m.title} ${m.seriesName || ''} ${m.format}`.toLowerCase();
              return (
                m.sportType === 'Cricket' &&
                /\b(ipl|wpl|t20|premier|super|league|bpl|bbl|psl|ilt20)\b/i.test(hay)
              );
            }
            return true;
          })
          .filter((m) => {
            if (!q) return true;
            return (
              m.title.toLowerCase().includes(q) ||
              m.teamA.toLowerCase().includes(q) ||
              m.teamB.toLowerCase().includes(q) ||
              (m.seriesName || '').toLowerCase().includes(q) ||
              m.venue.toLowerCase().includes(q) ||
              m.format.toLowerCase().includes(q) ||
              m.sportType.toLowerCase().includes(q)
            );
          })
          .sort((a, b) => {
            const rankDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
            if (rankDiff !== 0) return rankDiff;
            return (a.eventDateIso || a.scheduledTimeIst).localeCompare(
              b.eventDateIso || b.scheduledTimeIst
            );
          });
        return { sport, ...meta, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [matches, categoryFilter, quickFilter, searchQuery, lang]);

  // Screen Wake Lock: keeps display awake while watching until Stop is tapped
  const acquireWakeLock = async () => {
    if (!isWatchingRef.current) return;
    if ('wakeLock' in navigator) {
      try {
        if (wakeLockRef.current && !wakeLockRef.current.released) {
          setWakeLockActive(true);
          return;
        }
        const sentinel = await navigator.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener('release', () => {
          setWakeLockActive(false);
        });
      } catch {
        setWakeLockActive(true);
      }
    } else {
      setWakeLockActive(true);
    }
  };

  const releaseWakeLock = async () => {
    setWakeLockActive(false);
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
    }
  };

  useEffect(() => {
    if (isWatching) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isWatchingRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isWatching]);

  const attemptPlayKeepingAudioPreference = (video: HTMLVideoElement, onSuccess: () => void) => {
    video.muted = mutedRef.current;
    video.play().then(
      () => onSuccess(),
      () => {
        if (!mutedRef.current) {
          video.muted = true;
          video.play().then(
            () => onSuccess(),
            () => undefined
          );
        }
      }
    );
  };

  // Select Hindi HLS audio track automatically if available on the live broadcast
  const selectHindiAudioTrackIfPresent = (hls: Hls) => {
    const tracks = hls.audioTracks || [];
    const hiIdx = tracks.findIndex(
      (tr) =>
        /^(hi|hin)\b/i.test(tr.lang || '') ||
        /hindi|हिंदी|हिन्दी/i.test(tr.name || '')
    );
    if (hiIdx >= 0) {
      setHasHlsHindiTrack(true);
      if (hls.audioTrack !== hiIdx) {
        hls.audioTrack = hiIdx;
      }
    } else {
      setHasHlsHindiTrack(false);
    }
  };

  // Persistent Sub-Second Start HLS Player with Gateway Support & Automatic Mid-Match Recovery
  useEffect(() => {
    const video = videoRef.current;

    const clearTimers = () => {
      if (watchdogRef.current !== null) {
        window.clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
      if (stallMonitorRef.current !== null) {
        window.clearInterval(stallMonitorRef.current);
        stallMonitorRef.current = null;
      }
    };

    const destroyPlayer = () => {
      clearTimers();
      loadedStreamUrlRef.current = '';
      networkRetryCountRef.current = 0;
      mediaRetryCountRef.current = 0;
      setHasHlsHindiTrack(false);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };

    if (!isWatching || !activeStreamUrl || !video) {
      destroyPlayer();
      setStreamStatus('stopped');
      return;
    }

    if (loadedStreamUrlRef.current === activeStreamUrl && hlsRef.current) {
      video.muted = mutedRef.current;
      if (video.paused) {
        attemptPlayKeepingAudioPreference(video, () => setStreamStatus('playing'));
      } else {
        setStreamStatus('playing');
      }
      return;
    }

    destroyPlayer();
    loadedStreamUrlRef.current = activeStreamUrl;
    setStreamStatus('loading');
    video.muted = mutedRef.current;

    const triggerFailover = () => {
      if (!isWatchingRef.current || streamCandidates.length <= 1) return;
      clearTimers();
      setStreamStatus('reconnecting');
      setStreamIndex((prev) => (prev + 1) % streamCandidates.length);
    };

    watchdogRef.current = window.setTimeout(() => {
      if (video.readyState < 2 && isWatchingRef.current) {
        triggerFailover();
      }
    }, 3500);

    // Continuous playback stall & freeze watchdog (detects mid-match drops or frozen streams)
    let lastCheckedTime = -1;
    let frozenTicks = 0;
    stallMonitorRef.current = window.setInterval(() => {
      if (!isWatchingRef.current || video.paused) {
        frozenTicks = 0;
        return;
      }
      const cur = video.currentTime;
      if (lastCheckedTime >= 0 && Math.abs(cur - lastCheckedTime) < 0.05) {
        frozenTicks += 1;
        if (frozenTicks === 2 && hlsRef.current) {
          setStreamStatus('reconnecting');
          if (
            typeof hlsRef.current.liveSyncPosition === 'number' &&
            Number.isFinite(hlsRef.current.liveSyncPosition)
          ) {
            video.currentTime = hlsRef.current.liveSyncPosition;
          }
          hlsRef.current.startLoad(-1);
        } else if (frozenTicks >= 3) {
          frozenTicks = 0;
          triggerFailover();
        }
      } else {
        frozenTicks = 0;
      }
      lastCheckedTime = cur;
    }, 4000);

    const isHls =
      /\.m3u8($|\?)/i.test(activeStreamUrl) ||
      activeStreamUrl.includes('/api/matches/hls-gateway');

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startLevel: 0, // Instant first-frame start (< 1s), then auto ABR upgrades smoothly
        capLevelToPlayerSize: true,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 10,
        maxBufferLength: lowDataMode ? 10 : 24,
        maxMaxBufferLength: lowDataMode ? 18 : 48,
        manifestLoadingTimeOut: 5500,
        manifestLoadingMaxRetry: 3,
        fragLoadingTimeOut: 7500,
        fragLoadingMaxRetry: 4,
        levelLoadingTimeOut: 5500,
        autoStartLoad: true,
      });
      hlsRef.current = hls;

      if (lowDataMode) {
        hls.autoLevelCapping = 0;
      }

      hls.loadSource(activeStreamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!lowDataMode) {
          hls.nextLevel = -1; // Smoothly upgrade to HD after fast start
        }
        selectHindiAudioTrackIfPresent(hls);
        attemptPlayKeepingAudioPreference(video, () => {
          if (watchdogRef.current !== null) {
            window.clearTimeout(watchdogRef.current);
            watchdogRef.current = null;
          }
          networkRetryCountRef.current = 0;
          mediaRetryCountRef.current = 0;
          setStreamStatus('playing');
        });
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        selectHindiAudioTrackIfPresent(hls);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!isWatchingRef.current) return;

        if (!data.fatal) {
          if (
            data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
            data.details === Hls.ErrorDetails.BUFFER_NUDGE_ON_STALL
          ) {
            if (
              typeof hls.liveSyncPosition === 'number' &&
              Number.isFinite(hls.liveSyncPosition) &&
              Math.abs(hls.liveSyncPosition - video.currentTime) > 8
            ) {
              video.currentTime = hls.liveSyncPosition;
            }
            hls.startLoad();
          }
          return;
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetryCountRef.current < 2) {
          networkRetryCountRef.current += 1;
          setStreamStatus('reconnecting');
          window.setTimeout(() => {
            if (hlsRef.current === hls && isWatchingRef.current) {
              hls.startLoad(-1);
            }
          }, 500);
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetryCountRef.current < 2) {
          mediaRetryCountRef.current += 1;
          setStreamStatus('reconnecting');
          hls.recoverMediaError();
          return;
        }

        triggerFailover();
      });
    } else {
      video.src = activeStreamUrl;
      attemptPlayKeepingAudioPreference(video, () => {
        if (watchdogRef.current !== null) {
          window.clearTimeout(watchdogRef.current);
          watchdogRef.current = null;
        }
        setStreamStatus('playing');
      });
    }

    return clearTimers;
  }, [isWatching, activeStreamUrl, streamCandidates.length]);

  useEffect(() => {
    return () => {
      stopHindiSpeech();
      if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
      if (stallMonitorRef.current !== null) window.clearInterval(stallMonitorRef.current);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      void releaseWakeLock();
    };
  }, []);

  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.autoLevelCapping = lowDataMode ? 0 : -1;
    hls.nextLevel = lowDataMode && hls.levels.length > 0 ? 0 : -1;
  }, [lowDataMode]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
    if (muted) stopHindiSpeech();
  }, [muted]);

  // Direct tap unlocks speaker audio immediately + starts pure 2026+ live HLS stream
  const handleSelectMatch = (match: DailyMatchItem) => {
    setSelectedMatchId(match.id);
    setStreamIndex(0);
    setStreamStatus('loading');
    setIsWatching(true);
    isWatchingRef.current = true;
    onPauseMusicWhenLiveStarts?.();

    const video = videoRef.current;
    if (video) {
      video.muted = muted;
      if (loadedStreamUrlRef.current === match.streamUrl && hlsRef.current) {
        void video.play().catch(() => undefined);
      }
    }

    if (match.hindiHeadline && hindiVoiceEnabled && !muted) {
      speakHindiHeadline(match.hindiHeadline, true);
    }
  };

  const handleClosePlayer = () => {
    stopHindiSpeech();
    setIsWatching(false);
    isWatchingRef.current = false;
    setIsLargeView(false);
    setSelectedMatchId(null);
    setStreamStatus('stopped');
    void releaseWakeLock();
  };

  const handleRedStopButton = () => {
    stopHindiSpeech();
    setIsWatching(false);
    isWatchingRef.current = false;
    setIsLargeView(false);
    setStreamStatus('stopped');
    void releaseWakeLock();
  };

  const handleResumeLive = () => {
    onPauseMusicWhenLiveStarts?.();
    setIsWatching(true);
    isWatchingRef.current = true;
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
    if (selectedMatch?.hindiHeadline && hindiVoiceEnabled && !muted) {
      speakHindiHeadline(selectedMatch.hindiHeadline, true);
    }
  };

  const handleToggleAudio = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    mutedRef.current = nextMuted;
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && videoRef.current.paused && isWatching) {
        void videoRef.current.play().catch(() => undefined);
      }
    }
    if (nextMuted) {
      stopHindiSpeech();
    }
  };

  const handleToggleHindiVoice = () => {
    const next = !hindiVoiceEnabled;
    setHindiVoiceEnabled(next);
    hindiVoiceRef.current = next;
    if (next && isWatching && !muted && selectedMatch?.hindiHeadline) {
      speakHindiHeadline(selectedMatch.hindiHeadline, true);
    } else if (!next) {
      stopHindiSpeech();
    }
  };

  const getStatusText = (status: DailyMatchItem['status'], watchingFlag = true) => {
    if (!watchingFlag) return t.badgeStopped;
    if (status === 'LIVE') return t.badgeLive;
    if (status === 'FINISHED') return t.badgeFinished;
    return t.badgeScheduled;
  };

  const showFloatingMini = !isActiveTab && isWatching && Boolean(selectedMatch) && !isLargeView;
  const shouldHideContainer = !isActiveTab && !isWatching && !isLargeView;

  const renderEventGrid = (items: DailyMatchItem[]) => (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 items-stretch">
      {items.map((match) => {
        const isSelected = selectedMatch?.id === match.id;
        const isLive = match.status === 'LIVE';
        const isFinished = match.status === 'FINISHED';
        const hasLogos = Boolean(match.teamALogo && match.teamBLogo);

        return (
          <button
            key={match.id}
            type="button"
            onClick={() => handleSelectMatch(match)}
            className={`h-full rounded-xl border overflow-hidden text-left transition-colors cursor-pointer flex flex-col ${
              isSelected
                ? 'bg-[#142338] border-emerald-500/70'
                : isFinished
                  ? 'bg-[#0C1320] border-slate-800/70 hover:bg-[#111B2E]'
                  : 'bg-[#101827] border-slate-800 hover:bg-[#152033]'
            }`}
          >
            {/* 16:9 Broadcast Thumbnail + Live Team Crests when available */}
            <div className="relative aspect-video w-full bg-[#09101C] overflow-hidden shrink-0">
              <img
                src={match.thumbnailUrl || FALLBACK_STADIUM_PHOTO}
                alt={match.title}
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_STADIUM_PHOTO;
                }}
                loading="lazy"
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${isFinished ? 'opacity-75' : ''}`}
              />
              {hasLogos && !match.thumbnailUrl?.startsWith('data:image/svg+xml') && (
                <div className="absolute inset-0 flex items-center justify-center gap-3 bg-black/30 pointer-events-none">
                  <img
                    src={match.teamALogo}
                    alt={match.teamA}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 sm:w-11 sm:h-11 object-contain drop-shadow-lg"
                  />
                  <span className="text-[11px] font-black text-white/90 tracking-wider">VS</span>
                  <img
                    src={match.teamBLogo}
                    alt={match.teamB}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 sm:w-11 sm:h-11 object-contain drop-shadow-lg"
                  />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent flex items-end justify-between p-2 sm:p-2.5">
                <span className="text-[11px] font-semibold text-white truncate pr-1">
                  {getSportLabel(match.sportType, lang)} · {match.format}
                </span>
                <span
                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-900/85 text-white border border-white/20'
                  }`}
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
              </div>
            </div>

            {/* Clean Aligned Single-Match Details */}
            <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center justify-between gap-1.5 text-[11px] tabular-nums">
                  <span
                    className={`font-bold ${
                      isLive
                        ? 'text-emerald-400'
                        : isFinished
                          ? 'text-slate-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {getStatusText(match.status)}
                  </span>
                  <span className="text-slate-400 truncate">
                    {match.seriesName || getSportLabel(match.sportType, lang)}
                  </span>
                </div>

                <h3 className="text-xs sm:text-sm font-bold text-white line-clamp-1">
                  {match.title}
                </h3>

                <p className="text-[11px] text-emerald-300 font-medium truncate">
                  {lang === 'hi' && match.hindiSummary ? match.hindiSummary : match.scoreSummary}
                </p>
              </div>

              <div className="pt-1.5 border-t border-slate-800/80 space-y-0.5 text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-300">
                <div className="flex items-center justify-between gap-1 text-slate-400">
                  <span className="truncate">{formatShortDate(match.eventDateIso, lang)}</span>
                  <span className="truncate font-sans font-semibold text-sky-300">
                    {match.gender === 'Women'
                      ? lang === 'hi'
                        ? 'महिला'
                        : 'Women'
                      : match.gender === 'Men'
                        ? lang === 'hi'
                          ? 'पुरुष'
                          : 'Men'
                        : lang === 'hi'
                          ? 'ओपन'
                          : 'Open'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <span className="truncate">
                    {t.timeDaily}: {match.scheduledTimeIst}
                  </span>
                  <span className="truncate text-right text-amber-300">
                    {t.timeFinal}: {match.finalStartTimeIst}
                  </span>
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );

  const isPortraitPhoneFs =
    isLargeView &&
    typeof window !== 'undefined' &&
    window.innerHeight > window.innerWidth &&
    Math.min(window.innerWidth, window.innerHeight) <= 900;

  // Single persistent video player container — ALWAYS pinned front-and-center when active (never scrolls away or hides!)
  const playerWrapperClass = isLargeView
    ? isPortraitPhoneFs
      ? 'bg-black flex flex-col justify-between p-2 gap-1.5'
      : 'fixed inset-0 z-[100] bg-black flex flex-col justify-between p-3 sm:p-5 gap-2'
    : showFloatingMini
      ? `fixed right-3 z-40 w-[260px] sm:w-[320px] rounded-2xl bg-[#0D1524]/95 backdrop-blur-md border border-emerald-500/40 shadow-2xl overflow-hidden ${
          hasActiveMusicBar ? 'bottom-[195px] lg:bottom-[145px]' : 'bottom-[74px] lg:bottom-5'
        }`
      : isActiveTab
        ? 'max-w-6xl mx-auto w-full rounded-none sm:rounded-2xl bg-[#0B1220] border-b sm:border border-slate-800 overflow-hidden shadow-2xl'
        : 'hidden';

  if (shouldHideContainer) {
    return null;
  }

  return (
    <div
      className={
        isActiveTab
          ? 'flex-1 flex flex-col min-h-0 overflow-hidden w-full bg-[#090F1A]'
          : 'contents'
      }
    >
      {/* PINNED TOP FRONT ZONE: Slim Header + Always-Visible Live Video Player (never hides behind cards!) */}
      <div
        className={
          isActiveTab
            ? isLargeView
              ? 'shrink-0 bg-black'
              : 'shrink-0 bg-[#070C17] border-b border-slate-800/90 sm:px-6 sm:pt-3 sm:pb-2.5 z-20'
            : 'contents'
        }
      >
        {isActiveTab && !isLargeView && (
          <div className="max-w-6xl mx-auto w-full px-3 sm:px-0 py-2 sm:pb-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2 leading-tight">
                <Tv className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 shrink-0" />
                <span className="truncate">{t.liveHeading}</span>
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[34px] px-2.5 rounded-xl bg-[#141E30] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  title={lang === 'hi' ? 'लाइव मैच सेटिंग्स' : 'Live Match Settings'}
                >
                  <Settings className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">{t.settings}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadDailyMatches(true)}
                disabled={refreshing}
                className="min-h-[34px] px-3 rounded-xl bg-[#141E30] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} />
                <span>{t.refresh}</span>
              </button>
            </div>
          </div>
        )}

        {isActiveTab && error && !isLargeView && (
          <div className="max-w-6xl mx-auto w-full px-3 sm:px-0 pb-2">
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-2.5 text-xs text-rose-300">
              {error}
            </div>
          </div>
        )}

        {/* Persistent Live Video Player (Pinned Front on Live tab / 90° Landscape Fullscreen / Floating Mini-Player on other tabs) */}
        {selectedMatch && (
          <div
            className={playerWrapperClass}
            style={
              isPortraitPhoneFs
                ? {
                    position: 'fixed',
                    top: '50%',
                    left: '50%',
                    width: '100dvh',
                    height: '100dvw',
                    transform: 'translate(-50%, -50%) rotate(90deg)',
                    transformOrigin: 'center center',
                    zIndex: 100,
                  }
                : undefined
            }
          >
          {/* Header Bar */}
          {showFloatingMini ? (
            <div className="px-2.5 py-1.5 bg-[#0B1220] border-b border-slate-800/80 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenLiveTab}
                className="min-w-0 flex-1 text-left cursor-pointer"
                title={t.returnToMatches}
              >
                <p className="text-[11px] font-bold text-white truncate">{selectedMatch.title}</p>
                <p className="text-[10px] text-emerald-400 truncate">
                  {getStatusText(selectedMatch.status)} · {getSportLabel(selectedMatch.sportType, lang)}
                </p>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsLargeView(true)}
                  className="w-7 h-7 rounded-lg bg-[#152035] hover:bg-slate-700 text-emerald-300 flex items-center justify-center cursor-pointer"
                  aria-label={t.large}
                  title={t.large}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedStopButton}
                  className="w-7 h-7 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer"
                  aria-label={t.stop}
                  title={t.stop}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`flex items-center justify-between gap-3 ${
                isLargeView ? 'px-1' : 'px-4 py-2.5 border-b border-slate-800/80'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300 tabular-nums">
                  <span
                    className={`font-bold ${
                      !isWatching
                        ? 'text-rose-400'
                        : selectedMatch.status === 'LIVE'
                          ? 'text-emerald-400'
                          : selectedMatch.status === 'FINISHED'
                            ? 'text-slate-400'
                            : 'text-amber-300'
                    }`}
                  >
                    {getStatusText(selectedMatch.status, isWatching)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{getSportLabel(selectedMatch.sportType, lang)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.timeDaily}: {selectedMatch.scheduledTimeIst}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300">
                    {t.feedNumber} {streamIndex + 1}/{Math.max(1, streamCandidates.length)}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  {selectedMatch.title}
                </h3>
                <p className="text-xs text-emerald-300 font-medium truncate">
                  {lang === 'hi' && selectedMatch.hindiSummary
                    ? selectedMatch.hindiSummary
                    : selectedMatch.scoreSummary}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right text-[11px] text-slate-400 hidden sm:block">
                  <p className="text-slate-200 font-medium">
                    {streamStatus === 'playing'
                      ? t.liveBroadcast
                      : streamStatus === 'reconnecting'
                        ? t.recoveringStream
                        : t.tvPlayer}
                  </p>
                  <p>
                    {hasHlsHindiTrack
                      ? t.hindiAudioActive
                      : wakeLockActive && isWatching
                        ? t.screenAwakeOn
                        : t.audioReady}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClosePlayer}
                  className="w-8 h-8 rounded-lg bg-[#152035] hover:bg-rose-600/90 border border-slate-700 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                  aria-label={t.stop}
                  title={lang === 'hi' ? 'बंद करें' : 'Close player'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Unobstructed Persistent Video Element */}
          <div
            onClick={showFloatingMini ? onOpenLiveTab : undefined}
            className={`relative w-full bg-black flex items-center justify-center ${
              isLargeView
                ? 'flex-1 min-h-0 rounded-xl overflow-hidden'
                : showFloatingMini
                  ? 'aspect-video cursor-pointer'
                  : 'aspect-video max-h-[300px] sm:max-h-[360px]'
            }`}
          >
            <video
              ref={videoRef}
              playsInline
              autoPlay
              loop={false}
              controls={false}
              poster={selectedMatch.thumbnailUrl || FALLBACK_STADIUM_PHOTO}
              crossOrigin="anonymous"
              onCanPlay={() => setStreamStatus('playing')}
              onPlaying={() => setStreamStatus('playing')}
              onEnded={() => {
                if (!isWatchingRef.current) return;
                if (hlsRef.current) {
                  setStreamStatus('reconnecting');
                  hlsRef.current.startLoad(-1);
                } else if (streamCandidates.length > 1) {
                  setStreamIndex((prev) => (prev + 1) % streamCandidates.length);
                }
              }}
              onError={() => {
                if (isWatchingRef.current && streamCandidates.length > 1) {
                  setStreamStatus('reconnecting');
                  setStreamIndex((prev) => (prev + 1) % streamCandidates.length);
                }
              }}
              className="w-full h-full object-contain bg-black"
            />

            {!isWatching && !showFloatingMini && (
              <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-3 p-4 text-center">
                <p className="text-sm font-semibold text-white">{t.broadcastStopped}</p>
                <button
                  type="button"
                  onClick={handleResumeLive}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t.watchLiveTv}</span>
                </button>
              </div>
            )}
          </div>

          {/* Mini-Player Compact Footer Controls */}
          {showFloatingMini ? (
            <div className="px-2.5 py-1.5 bg-[#0B1220] border-t border-slate-800/80 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleToggleAudio}
                  className="h-8 px-2 rounded-lg bg-[#152035] hover:bg-slate-700 text-[11px] font-semibold text-slate-100 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {muted ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>{muted ? t.muted : t.audioOn}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleHindiVoice}
                  className={`h-8 px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    hindiVoiceEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-[#152035] text-slate-300'
                  }`}
                  title={t.speakScoreNow}
                >
                  {hindiVoiceEnabled ? (
                    <Mic className="w-3.5 h-3.5" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5" />
                  )}
                  <span>हिं</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onOpenLiveTab}
                className="h-8 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                {t.navLiveMatch}
              </button>
            </div>
          ) : (
            /* Full Player Controls Bar */
            <div
              className={`flex flex-wrap items-center justify-between gap-2 ${
                isLargeView
                  ? 'px-1 pb-1'
                  : 'px-3 sm:px-4 py-2.5 bg-[#0B1220] border-t border-slate-800/80'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {isWatching ? (
                  <button
                    type="button"
                    onClick={handleRedStopButton}
                    className="min-h-[42px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{t.stop}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResumeLive}
                    className="min-h-[42px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{t.watchLive}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleAudio}
                  className="min-h-[42px] px-3 rounded-xl bg-[#152035] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <span>{muted ? t.muted : t.audioOn}</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleHindiVoice}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    hindiVoiceEnabled
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#152035] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                  title={t.speakScoreNow}
                >
                  {hindiVoiceEnabled ? (
                    <Mic className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <MicOff className="w-4 h-4 text-slate-400" />
                  )}
                  <span>{hindiVoiceEnabled ? t.hindiVoiceOn : t.hindiVoiceOff}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLowDataMode((d) => !d)}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    lowDataMode
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-[#152035] border-slate-700 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <Wifi className="w-4 h-4" />
                  <span>{lowDataMode ? t.lowDataOn : t.lowData}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStreamStatus('loading');
                    setStreamIndex((prev) => (prev + 1) % Math.max(1, streamCandidates.length));
                    if (!isWatching) handleResumeLive();
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-[#152035] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-4 h-4 text-sky-400" />
                  <span>{t.switchFeed}</span>
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#121C2E] border border-slate-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsLargeView(false)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    !isLargeView
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>{t.small}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsLargeView(true)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    isLargeView
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{t.large}</span>
                </button>
              </div>
            </div>
          )}
          </div>
        )}
      </div>

      {/* INDEPENDENT SCROLLABLE LOWER CATALOG: Search + Sport/IPL/Women Tabs + JioHotstar-Style Sections */}
      {isActiveTab && (
        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-3 sm:p-6 pb-24 lg:pb-10">
          <div className="max-w-6xl mx-auto w-full space-y-4">
          <div className="flex items-center gap-2.5 rounded-2xl bg-[#11192A] border border-slate-800 px-3.5 py-2 focus-within:border-emerald-500/60">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label={t.clearSearch}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {CATEGORY_FILTER_IDS.map((cat) => {
              const active = categoryFilter === cat && quickFilter === 'all';
              const count =
                cat === 'All'
                  ? matches.length
                  : matches.filter((m) => m.sportType === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat);
                    setQuickFilter('all');
                  }}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                    active
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-[#11192A] text-slate-300 hover:bg-[#172338] border border-slate-800'
                  }`}
                >
                  {getSportLabel(cat, lang)}
                  {count > 0 ? ` (${count})` : ''}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('Cricket');
                setQuickFilter((q) => (q === 'ipl' ? 'all' : 'ipl'));
              }}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                quickFilter === 'ipl'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#11192A] text-amber-300 hover:bg-[#172338] border border-amber-500/30'
              }`}
            >
              {lang === 'hi' ? 'IPL / T20 लीग' : 'IPL / T20'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                setQuickFilter((q) => (q === 'women' ? 'all' : 'women'));
              }}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                quickFilter === 'women'
                  ? 'bg-pink-400 text-slate-950'
                  : 'bg-[#11192A] text-pink-300 hover:bg-[#172338] border border-pink-500/30'
              }`}
            >
              {lang === 'hi' ? 'महिला मैच' : "Women's"}
            </button>
          </div>

          {loading && visibleSections.length === 0 ? (
            <div className="grid grid-cols-2 gap-3">
              {[0, 1, 2, 3].map((slot) => (
                <div
                  key={slot}
                  className="rounded-xl border border-slate-800 bg-[#101827] h-48 animate-pulse"
                />
              ))}
            </div>
          ) : visibleSections.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#101827] p-6 text-center text-xs text-slate-400">
              {t.emptySection}
            </div>
          ) : (
            <div className="space-y-6">
              {visibleSections.map((section) => {
                const isExpanded =
                  categoryFilter !== 'All' ||
                  Boolean(searchQuery.trim()) ||
                  Boolean(expandedSections[section.sport]);
                const defaultVisible = section.sport === 'Cricket' ? 6 : 4;
                const displayItems = isExpanded
                  ? section.items
                  : section.items.slice(0, defaultVisible);
                const canToggle =
                  categoryFilter === 'All' &&
                  !searchQuery.trim() &&
                  section.items.length > defaultVisible;

                return (
                  <section
                    key={section.sport}
                    className="space-y-2.5 pt-2 border-t border-slate-800/70 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-white truncate">
                          {section.heading}
                        </h3>
                        <p className="text-[11px] text-slate-400 truncate">{section.subtitle}</p>
                      </div>
                      {canToggle && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSections((prev) => ({
                              ...prev,
                              [section.sport]: !prev[section.sport],
                            }))
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-[#141E30] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-emerald-300 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                        >
                          {isExpanded ? (
                            <>
                              <span>{t.showLess}</span>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              <span>
                                {t.showMore} ({section.items.length})
                              </span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    {renderEventGrid(displayItems)}
                  </section>
                );
              })}
            </div>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
