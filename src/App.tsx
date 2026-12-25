import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
  History,
  Languages,
  Lock,
  MoreVertical,
  Music,
  Settings,
} from 'lucide-react';
import {
  ApiError,
  apiFetch,
  clearPersistentSession,
  getAuthToken,
  getCachedAuthUser,
  setAuthToken,
  setCachedAuthUser,
  setVaultToken,
} from './lib/api.ts';
import { getCachedAudioObjectUrl, warmAndCacheTrackAudio } from './lib/musicCache.ts';
import { getSavedAppLanguage, getStrings, saveAppLanguage } from './lib/i18n.ts';
import { testFirestoreConnection } from './lib/firebase.ts';
import MobileLoginScreen from './components/MobileLoginScreen.tsx';
import MusicSection from './components/MusicSection.tsx';
import MoviesSection from './components/MoviesSection.tsx';
import HistorySection from './components/HistorySection.tsx';
import CallOverlay, { type ActiveCallSession } from './components/CallOverlay.tsx';
import GlobalMusicOverlay, { type MusicQueueInfo } from './components/GlobalMusicOverlay.tsx';
import ProfileModal from './components/ProfileModal.tsx';
import SettingsModal, { type GlobalSettingsSectionId } from './components/SettingsModal.tsx';
import SectionSettingsSheet, { type SectionSettingsTarget } from './components/SectionSettingsSheet.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import type {
  AppLanguage,
  AppTab,
  ChatThread,
  MusicTrack,
  User,
  UserSettings,
  YouTubeMovieItem,
} from './types.ts';

const CONNECT_APP_LOGO = '/src/assets/images/connect_logo_full_1795642422501.jpg';

const DEFAULT_SETTINGS: UserSettings = {
  appLockEnabled: false,
  antiHackingShield: true,
  loginAlerts: true,
  readReceipts: true,
  showOnlineStatus: true,
  statusPrivacy: 'contacts',
  liveLocationGuard: true,
  themeAccent: 'emerald',
  fontSize: 'medium',
  enterToSend: true,
  chatWallpaper: 'midnight',
  autoDownloadPhotos: true,
  autoDownloadVideosOnWifi: true,
  highQualityCalls: true,
  messageSound: true,
  statusAlerts: true,
  callRingtone: true,
  aiAssistantName: 'Connect AI',
  aiVoiceName: 'Kore',
  aiLanguage: 'Hinglish',
  featureLockProtected: true,
};

const SETTINGS_CACHE_KEY = 'sonulucky_settings_cache_v1';

function readCachedSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => {
    const t = getAuthToken();
    const u = getCachedAuthUser<User>();
    return t && u ? u : null;
  });
  const [booting, setBooting] = useState<boolean>(() => {
    const t = getAuthToken();
    const u = getCachedAuthUser<User>();
    // Returning logged-in users boot instantly in 0ms with zero spinner flash
    return !(t && u);
  });
  const [showOnboardingProfile, setShowOnboardingProfile] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'movies' || tabParam === 'music' || tabParam === 'history') {
        return tabParam;
      }
    } catch {
      // ignore
    }
    return 'movies';
  });
  const [wsOnline, setWsOnline] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(() => readCachedSettings());
  const [appLanguage, setAppLanguage] = useState<AppLanguage>(() => getSavedAppLanguage());
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsSection, setSettingsSection] = useState<GlobalSettingsSectionId>('account');
  const [sectionSettingsTarget, setSectionSettingsTarget] = useState<SectionSettingsTarget | null>(null);
  const [backExitToast, setBackExitToast] = useState(false);
  const lastRootBackAtRef = useRef(0);
  const backExitTimerRef = useRef<number | null>(null);

  // Persistent Global Music Engine (keeps full-length songs playing in background & lock screen)
  const [userMusicTracks, setUserMusicTracks] = useState<MusicTrack[]>([]);
  const [activeMusicTrack, setActiveMusicTrack] = useState<MusicTrack | null>(null);
  const [musicQueue, setMusicQueue] = useState<MusicQueueInfo>({
    label: 'Box: Heart Category',
    tracks: [],
    isSearchQueue: false,
  });
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicCurrentTime, setMusicCurrentTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);
  const [musicVolume, setMusicVolume] = useState(0.85);
  const [musicFullscreen, setMusicFullscreen] = useState(false);
  const [musicMini, setMusicMini] = useState(false);

  // Universal Calling state (enabled for every user globally)
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [onlinePhones, setOnlinePhones] = useState<string[]>([]);
  const [updatesRefreshSignal, setUpdatesRefreshSignal] = useState(0);
  const [socialRefreshSignal, setSocialRefreshSignal] = useState(0);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [moviePlayerState, setMoviePlayerState] = useState<{
    fullPlayer: boolean;
    fullscreen: boolean;
  }>({ fullPlayer: false, fullscreen: false });
  const [historyRefreshSignal, setHistoryRefreshSignal] = useState(0);
  const [movieResumeRequest, setMovieResumeRequest] = useState<{
    movie: YouTubeMovieItem;
    startSeconds: number;
    nonce: number;
  } | null>(null);
  const lastSavedMusicRef = useRef<{ id: string; pos: number }>({ id: '', pos: -1 });

  const wsRef = useRef<WebSocket | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const callSignalHandlerRef = useRef<((msg: any) => void) | null>(null);
  const globalAudioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioBlobUrlRef = useRef<string | null>(null);
  const musicPlayNonceRef = useRef<number>(0);
  const musicErrorSkipCountRef = useRef<number>(0);
  const activeMusicTrackRef = useRef<MusicTrack | null>(null);
  const musicQueueRef = useRef<MusicQueueInfo>(musicQueue);
  const musicVolumeRef = useRef<number>(musicVolume);
  const tabHistoryRef = useRef<AppTab[]>(['movies']);
  const swipeStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    activeMusicTrackRef.current = activeMusicTrack;
  }, [activeMusicTrack]);

  useEffect(() => {
    musicQueueRef.current = musicQueue;
  }, [musicQueue]);

  useEffect(() => {
    musicVolumeRef.current = musicVolume;
  }, [musicVolume]);

  // Verify Firestore & keep mobile login session persistent (only ask login again on Sign Out / explicit 401)
  useEffect(() => {
    void testFirestoreConnection();
    const handleSessionExpired = () => {
      clearPersistentSession();
      setUser(null);
    };
    window.addEventListener('connect:session-expired', handleSessionExpired);

    const savedToken = getAuthToken();
    const savedUser = getCachedAuthUser<User>();
    if (savedToken && savedUser) {
      setUser(savedUser);
      setBooting(false);
    }

    void (async () => {
      try {
        const res = await apiFetch<{ user: User; token: string }>('/api/auth/me');
        setAuthToken(res.token);
        setCachedAuthUser(res.user);
        setUser(res.user);
      } catch (err) {
        const isExplicitUnauthorized = err instanceof ApiError && err.status === 401;
        if (isExplicitUnauthorized || !savedToken || !savedUser) {
          clearPersistentSession();
          setUser(null);
        }
        // On transient network/offline error with saved session, keep user signed in!
      } finally {
        setBooting(false);
      }
    })();

    return () => {
      window.removeEventListener('connect:session-expired', handleSessionExpired);
    };
  }, []);

  // Load user music & settings + maintain authenticated WebSocket session
  useEffect(() => {
    if (!user) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsOnline(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;

    const loadInitialData = async () => {
      try {
        const [settingsRes, userMusicRes, chatsRes] = await Promise.all([
          apiFetch<{ settings: UserSettings }>('/api/settings'),
          apiFetch<{ tracks: MusicTrack[] }>('/api/music'),
          apiFetch<{ chats: ChatThread[] }>('/api/chats').catch(() => ({ chats: [] })),
        ]);
        if (cancelled) return;
        const mergedSettings = { ...DEFAULT_SETTINGS, ...settingsRes.settings };
        setSettings(mergedSettings);
        try {
          localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(mergedSettings));
        } catch {
          // ignore
        }
        setUserMusicTracks(userMusicRes.tracks);
        setChats(chatsRes.chats || []);
      } catch {
        // ignore transient startup errors
      }
    };

    void loadInitialData();

    const connectWs = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const wsUrl = `${protocol}//${window.location.host}/ws/chat${
        token ? `?token=${encodeURIComponent(token)}` : ''
      }`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setWsOnline(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || '{}'));
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'presence:online_phones' && Array.isArray(msg.onlinePhones)) {
            setOnlinePhones(msg.onlinePhones);
            return;
          }

          if (msg.type === 'chat:updated' && msg.chat && typeof msg.chat.id === 'string') {
            const incoming = msg.chat as ChatThread;
            setChats((prev) => {
              const exists = prev.some((c) => c.id === incoming.id);
              const next = exists
                ? prev.map((c) => (c.id === incoming.id ? incoming : c))
                : [incoming, ...prev];
              return [...next].sort(
                (a, b) =>
                  new Date(b.lastMessageAt || 0).getTime() -
                  new Date(a.lastMessageAt || 0).getTime()
              );
            });
            return;
          }

          if (msg.type === 'updates:changed') {
            setUpdatesRefreshSignal((n) => n + 1);
            return;
          }

          if (msg.type === 'social:changed') {
            setSocialRefreshSignal((n) => n + 1);
            return;
          }

          if (msg.type === 'call:offer' && !activeCallRef.current && msg.fromPhone) {
            pauseBackgroundMusic();
            setActiveCall({
              callId: String(msg.callId || `call_${Date.now()}`),
              mode: 'direct',
              direction: 'incoming',
              peerName: String(msg.fromName || msg.fromPhone),
              peerPhone: String(msg.fromPhone),
              peerAvatar: typeof msg.fromAvatar === 'string' ? msg.fromAvatar : undefined,
              callType: msg.callType === 'video' ? 'video' : 'voice',
              offerSdp: msg.sdp,
            });
            return;
          }

          if (msg.type === 'call:room-invite' && !activeCallRef.current && msg.roomId) {
            pauseBackgroundMusic();
            setActiveCall({
              callId: String(msg.roomId),
              mode: 'group',
              roomId: String(msg.roomId),
              direction: 'incoming',
              peerName: String(msg.groupTitle || msg.fromName || 'Group Call'),
              peerPhone: String(msg.fromPhone || 'Group'),
              peerAvatar: typeof msg.fromAvatar === 'string' ? msg.fromAvatar : undefined,
              participantPhones: Array.isArray(msg.participantPhones) ? msg.participantPhones : [],
              callType: msg.callType === 'video' ? 'video' : 'voice',
            });
            return;
          }

          if (typeof msg.type === 'string' && msg.type.startsWith('call:')) {
            callSignalHandlerRef.current?.(msg);
          }
        } catch {
          // ignore malformed ws frames
        }
      };

      ws.onclose = () => {
        setWsOnline(false);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };

      ws.onerror = () => {
        setWsOnline(false);
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [user?.id]);

  const handleLoginSuccess = (loggedUser: User, isNewUser: boolean) => {
    setCachedAuthUser(loggedUser);
    setUser(loggedUser);
    const hasGenericName =
      !loggedUser.displayName?.trim() ||
      loggedUser.displayName.startsWith('User ') ||
      loggedUser.displayName.startsWith('Connect User ');
    if (isNewUser && hasGenericName) {
      setShowOnboardingProfile(true);
    }
  };

  // Background auto-save helper for MP3 songs
  const saveMusicHistory = (track: MusicTrack | null, posSec: number, durSec: number, force = false) => {
    if (!track?.id) return;
    const safePos = Math.max(0, Math.round(posSec));
    if (
      !force &&
      lastSavedMusicRef.current.id === track.id &&
      Math.abs(lastSavedMusicRef.current.pos - safePos) < 8
    ) {
      return;
    }
    lastSavedMusicRef.current = { id: track.id, pos: safePos };
    void apiFetch('/api/history', {
      method: 'POST',
      body: JSON.stringify({
        id: track.id,
        kind: 'music',
        title: track.title,
        subtitle: track.artist || 'MP3 Music',
        thumbnailUrl: track.artworkUrl || '/pwa-192x192.png',
        durationSec: Math.round(durSec || track.durationSec || 0),
        positionSec: safePos,
        track,
      }),
    })
      .then(() => setHistoryRefreshSignal((n) => n + 1))
      .catch(() => {});
  };

  // Persistent Music Playback Helpers + Continuous Auto-Play + Offline Audio Cache + Next 3 Preload
  const playGlobalMusicTrack = (
    track: MusicTrack,
    playlist: MusicTrack[],
    queueLabel: string,
    fromSearch = false,
    startSeconds = 0
  ) => {
    if (!track.mediaUrl || !globalAudioRef.current) return;
    const playNonce = ++musicPlayNonceRef.current;
    const audio = globalAudioRef.current;
    audio.preload = 'auto';
    audio.volume = musicVolumeRef.current;
    const resolvedUrl = (() => {
      try {
        return new URL(track.mediaUrl, window.location.href).href;
      } catch {
        return track.mediaUrl;
      }
    })();

    const applySeek = () => {
      if (startSeconds <= 2) return;
      try {
        audio.currentTime = startSeconds;
      } catch {
        const onMeta = () => {
          try {
            audio.currentTime = startSeconds;
          } catch {
            // ignore
          }
          audio.removeEventListener('loadedmetadata', onMeta);
        };
        audio.addEventListener('loadedmetadata', onMeta);
      }
    };

    const startAudioSrc = (src: string, isBlob = false) => {
      if (playNonce !== musicPlayNonceRef.current) {
        if (isBlob) URL.revokeObjectURL(src);
        return;
      }
      if (activeAudioBlobUrlRef.current && activeAudioBlobUrlRef.current !== src) {
        URL.revokeObjectURL(activeAudioBlobUrlRef.current);
        activeAudioBlobUrlRef.current = null;
      }
      if (isBlob) {
        activeAudioBlobUrlRef.current = src;
      }
      if (audio.src !== src) {
        audio.src = src;
      }
      applySeek();
      const playPromise = audio.play();
      setMusicPlaying(true);
      playPromise.then(
        () => {
          musicErrorSkipCountRef.current = 0;
          setMusicPlaying(true);
        },
        () => setMusicPlaying(false)
      );
    };

    // If offline, prefer local Cache API blob immediately; online starts immediately & warms cache
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      void getCachedAudioObjectUrl(track.mediaUrl).then((blobUrl) => {
        if (blobUrl) {
          startAudioSrc(blobUrl, true);
        } else {
          startAudioSrc(resolvedUrl, false);
        }
      });
    } else {
      startAudioSrc(resolvedUrl, false);
      void warmAndCacheTrackAudio(track.mediaUrl);
    }

    if (playlist.length > 0) {
      const nextQueue: MusicQueueInfo = {
        label: queueLabel,
        tracks: playlist,
        isSearchQueue: fromSearch,
      };
      musicQueueRef.current = nextQueue;
      setMusicQueue(nextQueue);

      // Preload & cache the next 2–3 upcoming songs for instant lagatar auto-play & low-network smoothness
      const idx = playlist.findIndex((t) => t.id === track.id);
      if (idx >= 0) {
        for (let offset = 1; offset <= 3; offset++) {
          const nextTrack = playlist[(idx + offset) % playlist.length];
          if (!nextTrack?.mediaUrl || nextTrack.id === track.id) continue;
          if (offset === 1) {
            try {
              if (!preloadAudioRef.current) {
                preloadAudioRef.current = new Audio();
                preloadAudioRef.current.preload = 'auto';
              }
              const nextResolved = new URL(nextTrack.mediaUrl, window.location.href).href;
              if (preloadAudioRef.current.src !== nextResolved) {
                preloadAudioRef.current.src = nextTrack.mediaUrl;
                preloadAudioRef.current.load();
              }
            } catch {
              // ignore preload error
            }
          }
          // Cache next 2–3 tracks quietly in background
          void warmAndCacheTrackAudio(nextTrack.mediaUrl);
        }
      }
    }
    activeMusicTrackRef.current = track;
    setActiveMusicTrack(track);
    setMusicCurrentTime(startSeconds > 0 ? startSeconds : 0);
    setMusicDuration(track.durationSec || 0);
    saveMusicHistory(track, startSeconds, track.durationSec || 0, true);
  };

  const handleSearchQueueUpdated = (tracks: MusicTrack[], queueLabel: string) => {
    if (musicQueueRef.current.label === queueLabel && tracks.length > 0) {
      const updatedQueue: MusicQueueInfo = {
        label: queueLabel,
        tracks,
        isSearchQueue: musicQueueRef.current.isSearchQueue,
      };
      musicQueueRef.current = updatedQueue;
      setMusicQueue(updatedQueue);
    }
  };

  const toggleGlobalMusicPlayPause = () => {
    const audio = globalAudioRef.current;
    const track = activeMusicTrackRef.current;
    if (!audio || !track?.mediaUrl) return;
    if (!audio.paused) {
      audio.pause();
      setMusicPlaying(false);
    } else {
      const resolvedUrl = (() => {
        try {
          return new URL(track.mediaUrl, window.location.href).href;
        } catch {
          return track.mediaUrl;
        }
      })();
      if (!audio.src || audio.src !== resolvedUrl) {
        audio.src = track.mediaUrl;
      }
      audio.volume = musicVolumeRef.current;
      audio.play().then(
        () => setMusicPlaying(true),
        () => setMusicPlaying(false)
      );
    }
  };

  const stepGlobalMusicTrack = (dir: -1 | 1) => {
    const queue = musicQueueRef.current;
    const pool = queue.tracks;
    const curr = activeMusicTrackRef.current;
    if (!pool.length || !curr) return;
    const idx = pool.findIndex((t) => t.id === curr.id);
    const nextIdx = idx === -1 ? 0 : (idx + dir + pool.length) % pool.length;
    playGlobalMusicTrack(
      pool[nextIdx],
      pool,
      queue.label,
      Boolean(queue.isSearchQueue)
    );
  };

  const seekGlobalMusic = (sec: number) => {
    setMusicCurrentTime(sec);
    if (globalAudioRef.current) {
      globalAudioRef.current.currentTime = sec;
    }
  };

  const handleMusicVolumeChange = (vol: number) => {
    setMusicVolume(vol);
    if (globalAudioRef.current) {
      globalAudioRef.current.volume = vol;
    }
  };

  const pauseBackgroundMusic = () => {
    if (globalAudioRef.current && !globalAudioRef.current.paused) {
      globalAudioRef.current.pause();
      setMusicPlaying(false);
    }
  };

  const dismissGlobalMusicPlayer = () => {
    if (globalAudioRef.current) {
      globalAudioRef.current.pause();
      globalAudioRef.current.removeAttribute('src');
    }
    setMusicPlaying(false);
    setMusicFullscreen(false);
    activeMusicTrackRef.current = null;
    setActiveMusicTrack(null);
    setMusicCurrentTime(0);
  };

  const toggleActiveMusicFavorite = async () => {
    const track = activeMusicTrackRef.current;
    if (!track) return;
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
            language: track.language || 'Heart',
            durationSec: track.durationSec,
            sourceType: track.sourceType,
            sourceProvider: track.sourceProvider,
            mediaUrl: track.mediaUrl,
            artworkUrl: track.artworkUrl,
          }),
        }
      );
      setUserMusicTracks(res.tracks);
    } catch {
      // ignore
    }
  };

  // Keep Android/iOS Lock Screen & Background Media Controls synced via Media Session API
  useEffect(() => {
    if (!('mediaSession' in navigator) || !activeMusicTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeMusicTrack.title,
        artist: activeMusicTrack.artist,
        album: activeMusicTrack.album || musicQueue.label,
        artwork: activeMusicTrack.artworkUrl
          ? [
              { src: activeMusicTrack.artworkUrl, sizes: '500x500', type: 'image/jpeg' },
              { src: activeMusicTrack.artworkUrl, sizes: '150x150', type: 'image/jpeg' },
            ]
          : [{ src: CONNECT_APP_LOGO, sizes: '512x512', type: 'image/jpeg' }],
      });
      navigator.mediaSession.playbackState = musicPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => toggleGlobalMusicPlayPause());
      navigator.mediaSession.setActionHandler('pause', () => toggleGlobalMusicPlayPause());
      navigator.mediaSession.setActionHandler('previoustrack', () => stepGlobalMusicTrack(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => stepGlobalMusicTrack(1));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekGlobalMusic(details.seekTime);
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = details.seekOffset || 10;
        if (globalAudioRef.current) {
          seekGlobalMusic(Math.max(0, globalAudioRef.current.currentTime - offset));
        }
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = details.seekOffset || 10;
        if (globalAudioRef.current) {
          seekGlobalMusic(globalAudioRef.current.currentTime + offset);
        }
      });
      navigator.mediaSession.setActionHandler('stop', () => pauseBackgroundMusic());
    } catch {
      // ignore unsupported MediaSession actions
    }
  }, [activeMusicTrack?.id, musicPlaying, musicQueue.label]);

  // Keep background & lock-screen playback state synced when screen locks or app goes to background
  useEffect(() => {
    const onVisibility = () => {
      const audio = globalAudioRef.current;
      if (!audio || !activeMusicTrackRef.current) return;
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    dismissGlobalMusicPlayer();
    clearPersistentSession();
    setUser(null);
    setShowProfileModal(false);
    setShowSettingsModal(false);
  };

  const handleUpdateSettings = async (patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    if (patch.appLanguage === 'en' || patch.appLanguage === 'hi') {
      setAppLanguage(patch.appLanguage);
      saveAppLanguage(patch.appLanguage);
    }
    try {
      const res = await apiFetch<{ settings: UserSettings }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const merged = { ...DEFAULT_SETTINGS, ...res.settings };
      setSettings(merged);
      try {
        localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(merged));
      } catch {
        // ignore
      }
      if (res.settings?.appLanguage === 'en' || res.settings?.appLanguage === 'hi') {
        setAppLanguage(res.settings.appLanguage);
        saveAppLanguage(res.settings.appLanguage);
      }
    } catch {
      // ignore
    }
  };

  const handleChangeLanguage = (nextLang: AppLanguage) => {
    setAppLanguage(nextLang);
    saveAppLanguage(nextLang);
    void handleUpdateSettings({
      appLanguage: nextLang,
      aiLanguage: nextLang === 'hi' ? 'Hindi' : 'English',
    });
  };

  useEffect(() => {
    if (settings.appLanguage === 'en' || settings.appLanguage === 'hi') {
      setAppLanguage(settings.appLanguage);
      saveAppLanguage(settings.appLanguage);
    }
  }, [settings.appLanguage]);

  const pushBackGuard = (tag: string) => {
    try {
      window.history.pushState({ sonuluckyStack: tag }, '');
    } catch {
      // ignore iframe history restrictions
    }
  };

  const openSettingsModal = (initialSection: GlobalSettingsSectionId = 'account') => {
    setSettingsSection(initialSection);
    setShowSettingsModal(true);
    pushBackGuard(`settings:${initialSection}`);
  };

  const handleSettingsSectionChange = (next: GlobalSettingsSectionId) => {
    if (next !== settingsSection) {
      setSettingsSection(next);
      if (next !== 'account') {
        pushBackGuard(`settings:${next}`);
      }
    }
  };

  const openProfileModal = () => {
    setShowProfileModal(true);
    pushBackGuard('profile');
  };

  const openSectionSettings = (target: SectionSettingsTarget) => {
    setSectionSettingsTarget(target);
    pushBackGuard(`section-settings:${target}`);
  };

  const navigateToTab = (nextTab: AppTab) => {
    if (nextTab === activeTab) return;
    tabHistoryRef.current = [...tabHistoryRef.current.slice(-12), nextTab];
    pushBackGuard(`tab:${nextTab}`);
    setActiveTab(nextTab);
  };

  // Unified mobile hardware Back button & browser/APK WebView history stack handler
  const handleHardwareBackRef = useRef<() => boolean>(() => false);
  handleHardwareBackRef.current = () => {
    if (sectionSettingsTarget) {
      setSectionSettingsTarget(null);
      return true;
    }
    if (showProfileModal || showOnboardingProfile) {
      setShowProfileModal(false);
      setShowOnboardingProfile(false);
      return true;
    }
    if (showSettingsModal) {
      if (settingsSection !== 'account') {
        setSettingsSection('account');
        return true;
      }
      setShowSettingsModal(false);
      return true;
    }
    if (musicFullscreen) {
      setMusicFullscreen(false);
      setMusicMini(true);
      return true;
    }
    const ev = new CustomEvent('sonulucky:back', { cancelable: true });
    const notPrevented = window.dispatchEvent(ev);
    if (!notPrevented) {
      return true;
    }
    if (tabHistoryRef.current.length > 1) {
      tabHistoryRef.current = tabHistoryRef.current.slice(0, -1);
      const prevTab = tabHistoryRef.current[tabHistoryRef.current.length - 1] || 'movies';
      setActiveTab(prevTab);
      return true;
    }
    if (activeTab !== 'movies') {
      tabHistoryRef.current = ['movies'];
      setActiveTab('movies');
      return true;
    }
    return false;
  };

  useEffect(() => {
    try {
      window.history.replaceState({ sonuluckyStack: 'root:movies' }, '');
      window.history.pushState({ sonuluckyGuard: true }, '');
    } catch {
      // ignore
    }

    const showExitPrompt = () => {
      setBackExitToast(true);
      if (backExitTimerRef.current !== null) clearTimeout(backExitTimerRef.current);
      backExitTimerRef.current = window.setTimeout(() => {
        setBackExitToast(false);
        backExitTimerRef.current = null;
      }, 2200);
    };

    const handleRootExitCheck = (fromApkBackEvent: boolean) => {
      const now = Date.now();
      if (now - lastRootBackAtRef.current < 2200) {
        lastRootBackAtRef.current = 0;
        setBackExitToast(false);
        const capApp = (window as any)?.Capacitor?.Plugins?.App;
        if (typeof capApp?.exitApp === 'function') {
          try {
            capApp.exitApp();
            return;
          } catch {
            // fall through
          }
        }
        if (fromApkBackEvent && typeof (window as any)?.navigator?.app?.exitApp === 'function') {
          try {
            (window as any).navigator.app.exitApp();
            return;
          } catch {
            // fall through
          }
        }
        return; // Allow native browser history pop to leave cleanly on second Back press
      }
      lastRootBackAtRef.current = now;
      showExitPrompt();
      pushBackGuard('guard');
    };

    const handlePopState = () => {
      const consumed = handleHardwareBackRef.current();
      if (consumed) {
        pushBackGuard('guard');
      } else {
        handleRootExitCheck(false);
      }
    };

    const handleApkBackButton = (e: Event) => {
      e.preventDefault();
      const consumed = handleHardwareBackRef.current();
      if (!consumed) {
        handleRootExitCheck(true);
      }
    };

    // Expose hook so custom Android WebView wrappers (onBackPressed) can invoke the exact same stack
    (window as any).__sonuluckyHandleBack = () => {
      const consumed = handleHardwareBackRef.current();
      if (consumed) return true;
      const now = Date.now();
      if (now - lastRootBackAtRef.current < 2200) {
        lastRootBackAtRef.current = 0;
        setBackExitToast(false);
        return false; // Let Android close/background the app
      }
      lastRootBackAtRef.current = now;
      showExitPrompt();
      return true;
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('backbutton', handleApkBackButton);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('backbutton', handleApkBackButton);
      if (backExitTimerRef.current !== null) clearTimeout(backExitTimerRef.current);
      delete (window as any).__sonuluckyHandleBack;
    };
  }, []);

  if (booting) {
    return (
      <div className="min-h-screen w-full bg-[#090F1A] flex items-center justify-center">
        <div className="w-12 h-12 rounded-2xl border-2 border-emerald-500/30 border-t-emerald-400 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <MobileLoginScreen onSuccess={handleLoginSuccess} />;
  }

  const strings = getStrings(appLanguage);

  // All 6 core sections enabled globally (SonuLucky Creators & MP3 Music positions swapped cleanly)
  const navTabs: Array<{
    id: AppTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'movies', label: strings.navMovies, shortLabel: appLanguage === 'hi' ? 'मूवीज़' : 'Movies', icon: Film },
    { id: 'music', label: strings.navMusic, shortLabel: appLanguage === 'hi' ? 'MP3' : 'Music', icon: Music },
    { id: 'history', label: strings.navHistory, shortLabel: appLanguage === 'hi' ? 'इतिहास' : 'History', icon: History },
  ];

  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const isInteractive = Boolean(
      target?.closest('input, textarea, select, iframe, [class*="overflow-x-auto"]')
    );
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      ignore: isInteractive,
    };
  };

  const handleMainTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.ignore || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 1.7) return;
    const idx = navTabs.findIndex((t) => t.id === activeTab);
    if (idx < 0) return;
    if (dx < 0 && idx < navTabs.length - 1) {
      navigateToTab(navTabs[idx + 1].id);
    } else if (dx > 0 && idx > 0) {
      navigateToTab(navTabs[idx - 1].id);
    }
  };

  const activeMusicIsLiked = Boolean(
    activeMusicTrack &&
      userMusicTracks.some(
        (t) =>
          t.isFavorite &&
          (t.id === activeMusicTrack.id ||
            (t.title.toLowerCase() === activeMusicTrack.title.toLowerCase() &&
              t.artist.toLowerCase() === activeMusicTrack.artist.toLowerCase()))
      )
  );

  return (
    <div className="fixed inset-0 w-full h-full bg-[#090F1A] text-slate-100 flex flex-col overflow-hidden">
      {/* Persistent Root Audio Element for Continuous Background & Lock-Screen Playback */}
      <audio
        ref={globalAudioRef}
        preload="auto"
        playsInline
        onPlay={() => {
          musicErrorSkipCountRef.current = 0;
          setMusicPlaying(true);
        }}
        onPause={() => {
          setMusicPlaying(false);
          const a = globalAudioRef.current;
          if (a && activeMusicTrackRef.current) {
            saveMusicHistory(activeMusicTrackRef.current, a.currentTime || 0, a.duration || 0, true);
          }
        }}
        onTimeUpdate={(e) => {
          const cur = e.currentTarget.currentTime;
          const dur = e.currentTarget.duration;
          setMusicCurrentTime(cur);
          if (activeMusicTrackRef.current && cur > 5) {
            saveMusicHistory(activeMusicTrackRef.current, cur, Number.isFinite(dur) ? dur : 0, false);
          }
          if (Number.isFinite(dur) && dur > 0) {
            setMusicDuration(dur);
            if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
              try {
                navigator.mediaSession.setPositionState({
                  duration: dur,
                  playbackRate: e.currentTarget.playbackRate || 1,
                  position: Math.min(cur, dur),
                });
              } catch {
                // ignore
              }
            }
          }
        }}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setMusicDuration(e.currentTarget.duration);
          }
        }}
        onError={() => {
          const cur = activeMusicTrackRef.current;
          const audio = globalAudioRef.current;
          if (!cur?.mediaUrl || !audio) return;
          // Try cached offline blob first before skipping
          if (!activeAudioBlobUrlRef.current) {
            void getCachedAudioObjectUrl(cur.mediaUrl).then((blobUrl) => {
              if (blobUrl && activeMusicTrackRef.current?.id === cur.id && globalAudioRef.current) {
                activeAudioBlobUrlRef.current = blobUrl;
                globalAudioRef.current.src = blobUrl;
                globalAudioRef.current.play().catch(() => {});
                return;
              }
              if (musicErrorSkipCountRef.current < 3 && musicQueueRef.current.tracks.length > 1) {
                musicErrorSkipCountRef.current += 1;
                stepGlobalMusicTrack(1);
              }
            });
            return;
          }
          if (musicErrorSkipCountRef.current < 3 && musicQueueRef.current.tracks.length > 1) {
            musicErrorSkipCountRef.current += 1;
            stepGlobalMusicTrack(1);
          }
        }}
        onEnded={() => {
          musicErrorSkipCountRef.current = 0;
          stepGlobalMusicTrack(1);
        }}
      />

      {/* Top App Bar — auto-hides whenever a movie plays in full-player view for a distraction-free screen */}
      {!(activeTab === 'movies' && moviePlayerState.fullPlayer) && (
      <header className="h-16 shrink-0 bg-[#0B1220] border-b border-slate-800/80 px-4 flex items-center justify-between gap-4 z-30">
        <button
          type="button"
          onClick={openProfileModal}
          className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
        >
            <div className="relative shrink-0">
              <img
                src={user.avatarUrl || CONNECT_APP_LOGO}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-slate-700 group-hover:border-emerald-400 transition-colors bg-[#09111E]"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-white truncate leading-tight flex items-center gap-2">
                <span className="truncate">sonuluckyapp</span>
                {settings.featureLockProtected && (
                  <span title="App Lock Active" className="inline-flex items-center shrink-0">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                  </span>
                )}
              </h1>
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5 leading-tight mt-0.5 truncate">
                <span className="text-emerald-400">
                  {wsOnline ? strings.statusOnline : strings.statusReady}
                </span>
                <span className="text-slate-600">·</span>
                <span className="truncate">{user.phone || user.displayName}</span>
              </p>
            </div>
          </button>

        {/* Top Bar Actions: Install App + Quick Hindi / English Switcher + Settings */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton lang={appLanguage} variant="compact" />
          <div
            className="flex items-center rounded-xl bg-[#11192A] border border-slate-700/80 p-0.5 shrink-0"
            role="group"
            aria-label="App language switcher"
          >
            <button
              type="button"
              onClick={() => handleChangeLanguage('en')}
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                appLanguage === 'en'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => handleChangeLanguage('hi')}
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                appLanguage === 'hi'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Languages className="w-3 h-3 hidden sm:inline" />
              <span>हिंदी</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openSettingsModal('account')}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-800/80 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
            title={strings.settingsTitle}
            aria-label={strings.settingsTitle}
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </header>
      )}

      {/* Main Content Area: Desktop Sidebar Rail + Active Tab View */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Navigation Sidebar (hidden during immersive movie fullscreen) */}
        {!(activeTab === 'movies' && moviePlayerState.fullscreen) && (
        <aside className="hidden lg:flex flex-col w-56 shrink-0 bg-[#0B1220] border-r border-slate-800/80 p-3 justify-between">
          <nav className="space-y-1.5">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateToTab(tab.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'text-slate-300 hover:bg-[#131C2E] hover:text-white border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="rounded-2xl bg-[#101829] border border-slate-800/80 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <img
                src={CONNECT_APP_LOGO}
                alt="sonuluckyapp"
                className="w-5 h-5 rounded-md object-cover"
              />
              <span className="text-[11px] font-bold tracking-wider text-emerald-400">
                sonuluckyapp
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={openProfileModal}
                className="py-1.5 rounded-lg bg-[#182338] hover:bg-slate-700 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                {strings.profile}
              </button>
              <button
                type="button"
                onClick={() => openSettingsModal('account')}
                className="py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-semibold text-emerald-300 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-3 h-3" />
                <span>{strings.settings}</span>
              </button>
            </div>
            <PWAInstallButton lang={appLanguage} variant="sidebar" />
          </div>
        </aside>
        )}

        {/* Active Section (supports smooth horizontal finger-swipe between sections) */}
        <main
          onTouchStart={handleMainTouchStart}
          onTouchEnd={handleMainTouchEnd}
          className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[#090F1A]"
        >
          {activeTab === 'music' && (
            <MusicSection
              settings={settings}
              userTracks={userMusicTracks}
              activeTrack={activeMusicTrack}
              queueInfo={musicQueue}
              isPlaying={musicPlaying}
              currentTime={musicCurrentTime}
              duration={musicDuration}
              volume={musicVolume}
              isLiked={activeMusicIsLiked}
              isMini={musicMini}
              onSetMini={setMusicMini}
              onUserTracksChanged={setUserMusicTracks}
              onPlayTrack={playGlobalMusicTrack}
              onQueueUpdated={handleSearchQueueUpdated}
              onTogglePlayPause={toggleGlobalMusicPlayPause}
              onPrev={() => stepGlobalMusicTrack(-1)}
              onNext={() => stepGlobalMusicTrack(1)}
              onSeek={seekGlobalMusic}
              onVolumeChange={handleMusicVolumeChange}
              onToggleFavoriteActive={() => void toggleActiveMusicFavorite()}
              onOpenFullscreen={() => {
                setMusicMini(false);
                setMusicFullscreen(true);
              }}
              onDismissPlayer={dismissGlobalMusicPlayer}
              onOpenSettings={() => openSectionSettings('music')}
            />
          )}

          {activeTab === 'history' && (
            <HistorySection
              lang={appLanguage}
              refreshSignal={historyRefreshSignal}
              hasActiveMusicBar={Boolean(activeMusicTrack)}
              onResumeMovie={(movie, startSeconds) => {
                setMovieResumeRequest({ movie, startSeconds, nonce: Date.now() });
                navigateToTab('movies');
              }}
              onResumeMusic={(track, startSeconds) => {
                if (track.mediaUrl) {
                  playGlobalMusicTrack(track, [track], 'Saved History', false, startSeconds);
                }
                navigateToTab('music');
              }}
            />
          )}

          <MoviesSection
            lang={appLanguage}
            currentUserId={user.id}
            isActiveTab={activeTab === 'movies'}
            hasActiveMusicBar={Boolean(activeMusicTrack)}
            settings={settings}
            resumeRequest={movieResumeRequest}
            onHistoryChanged={() => setHistoryRefreshSignal((n) => n + 1)}
            onOpenMoviesTab={() => navigateToTab('movies')}
            onPauseOtherMediaWhenMovieStarts={pauseBackgroundMusic}
            onOpenSettings={() => openSectionSettings('movies')}
            onPlayerViewChange={setMoviePlayerState}
          />
        </main>
      </div>

      {/* Persistent Floating Background Mini Player (hidden during immersive movie fullscreen) */}
      {!(activeTab === 'movies' && moviePlayerState.fullscreen) && (
      <GlobalMusicOverlay
        activeTrack={activeMusicTrack}
        queueInfo={musicQueue}
        isPlaying={musicPlaying}
        currentTime={musicCurrentTime}
        duration={musicDuration}
        volume={musicVolume}
        isFullscreen={musicFullscreen}
        isMini={musicMini}
        onSetMini={setMusicMini}
        isOnMusicTab={activeTab === 'music'}
        isLiked={activeMusicIsLiked}
        onTogglePlayPause={toggleGlobalMusicPlayPause}
        onPrev={() => stepGlobalMusicTrack(-1)}
        onNext={() => stepGlobalMusicTrack(1)}
        onSeek={seekGlobalMusic}
        onVolumeChange={handleMusicVolumeChange}
        onToggleFavorite={() => void toggleActiveMusicFavorite()}
        onOpenFullscreen={() => {
          setMusicMini(false);
          setMusicFullscreen(true);
        }}
        onMinimizeFullscreen={() => {
          setMusicFullscreen(false);
          setMusicMini(true);
        }}
        onDismissPlayer={dismissGlobalMusicPlayer}
        onOpenMusicTab={() => setActiveTab('music')}
      />
      )}

      {/* Mobile Bottom Navigation Bar: Fixed at bottom (hidden only during immersive movie fullscreen) */}
      {!(activeTab === 'movies' && moviePlayerState.fullscreen) && (
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#0B1220]/98 backdrop-blur-md border-t border-slate-800/90 grid grid-cols-3 items-center px-0.5 will-change-transform"
        style={{ transform: 'translate3d(0,0,0)' }}
      >
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateToTab(tab.id)}
              className={`relative h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isActive ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold whitespace-nowrap">{tab.shortLabel}</span>
              {isActive && (
                <span className="absolute bottom-0 w-8 h-0.5 rounded-full bg-emerald-400" />
              )}
            </button>
          );
        })}
      </nav>
      )}

      {/* Profile & Settings Modals */}
      {(showProfileModal || showOnboardingProfile) && (
        <ProfileModal
          user={user}
          isFirstRun={showOnboardingProfile}
          onClose={() => {
            setShowProfileModal(false);
            setShowOnboardingProfile(false);
          }}
          onUpdated={(u) => {
            setCachedAuthUser(u);
            setUser(u);
          }}
          onLogout={() => void handleLogout()}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          user={user}
          settings={settings}
          lang={appLanguage}
          activeSection={settingsSection}
          onSectionChange={handleSettingsSectionChange}
          onChangeLanguage={handleChangeLanguage}
          onClose={() => {
            setShowSettingsModal(false);
            setSettingsSection('account');
          }}
          onUpdateSettings={handleUpdateSettings}
          onOpenProfileModal={openProfileModal}
          onLogout={() => void handleLogout()}
        />
      )}

      {sectionSettingsTarget && (
        <SectionSettingsSheet
          section={sectionSettingsTarget}
          settings={settings}
          lang={appLanguage}
          onUpdateSettings={(patch) => void handleUpdateSettings(patch)}
          onClose={() => setSectionSettingsTarget(null)}
        />
      )}
      {/* Live 1-to-1 & Group Audio/Video WebRTC Calling Overlay */}
      <CallOverlay
        session={activeCall}
        wsRef={wsRef}
        ringtoneEnabled={settings.callRingtone}
        highQualityCalls={settings.highQualityCalls}
        onSignalHandlerChange={(handler) => {
          callSignalHandlerRef.current = handler;
        }}
        onCloseCall={(summary) => {
          setActiveCall(null);
          void apiFetch('/api/calls', {
            method: 'POST',
            body: JSON.stringify(summary),
          }).catch(() => undefined);
          if (summary.recordingUrl && summary.targetChatId) {
            void apiFetch(`/api/chats/${summary.targetChatId}/messages`, {
              method: 'POST',
              body: JSON.stringify({
                text: `Call recording (${summary.durationSec}s)`,
                mediaType: 'call_recording',
                mediaUrl: summary.recordingUrl,
              }),
            }).catch(() => undefined);
          }
        }}
      />
      {backExitToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[160] px-4 py-2 rounded-full bg-slate-900/95 border border-emerald-500/50 text-xs font-semibold text-white shadow-2xl pointer-events-none whitespace-nowrap">
          {appLanguage === 'hi'
            ? 'ऐप बंद करने के लिए दोबारा Back दबाएँ'
            : 'Press Back again to exit'}
        </div>
      )}
      <OfflineIndicator lang={appLanguage} />
    </div>
  );
}
