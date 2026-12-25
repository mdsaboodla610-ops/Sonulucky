import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Eye,
  Film,
  Heart,
  ImagePlus,
  Music,
  Pause,
  Play,
  Plus,
  Scissors,
  Settings,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, uploadMediaBlob } from '../lib/api.ts';
import MusicLibraryBrowser, { trackToStatusMusic } from './MusicLibraryBrowser.tsx';
import type { MusicTrack, StatusMusicAttachment, StatusUpdate, User } from '../types.ts';

interface UpdatesSectionProps {
  currentUser: User;
  refreshSignal?: number;
  userTracks?: MusicTrack[];
  onUserTracksChanged?: (tracks: MusicTrack[]) => void;
  onPauseBackgroundMusic?: () => void;
  onOpenSettings?: () => void;
}

const DEFAULT_AVATAR = '/src/assets/images/connect_logo_full_1795642422501.jpg';

const TEXT_STATUS_COLORS = [
  '#065F46',
  '#0E7490',
  '#4338CA',
  '#9D174D',
  '#B45309',
  '#1E293B',
];

function formatClockTimes(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  } catch {
    return '';
  }
}

function formatRemainingHours(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Expiring soon';
  const hrs = Math.ceil(diffMs / (60 * 60 * 1000));
  return `${hrs}h left`;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function summarizeTypes(items: StatusUpdate[]): string {
  const counts = { video: 0, image: 0, text: 0 };
  for (const s of items) {
    if (s.mediaType === 'video') counts.video++;
    else if (s.mediaType === 'image') counts.image++;
    else counts.text++;
  }
  const parts: string[] = [];
  if (counts.image > 0) parts.push(`${counts.image} Photo`);
  if (counts.video > 0) parts.push(`${counts.video} Video`);
  if (counts.text > 0) parts.push(`${counts.text} Text`);
  return parts.join(' · ');
}

interface ContactStatusGroup {
  authorPhone: string;
  authorName: string;
  authorAvatar: string;
  items: StatusUpdate[];
  latestAt: string;
}

export default function UpdatesSection({
  currentUser,
  refreshSignal = 0,
  userTracks: propUserTracks,
  onUserTracksChanged,
  onPauseBackgroundMusic,
  onOpenSettings,
}: UpdatesSectionProps) {
  const [statuses, setStatuses] = useState<StatusUpdate[]>([]);
  const [viewerItems, setViewerItems] = useState<StatusUpdate[] | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);

  const [showPostModal, setShowPostModal] = useState(false);
  const [caption, setCaption] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [bgColor, setBgColor] = useState(TEXT_STATUS_COLORS[0]);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  // Shared Music Picker state (same boxes & full-length songs as outer Music section)
  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [localUserTracks, setLocalUserTracks] = useState<MusicTrack[]>([]);
  const [selectedMusic, setSelectedMusic] = useState<StatusMusicAttachment | null>(null);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(30);
  const [clipPreviewing, setClipPreviewing] = useState(false);
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const [statusAudioMuted, setStatusAudioMuted] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pickerAudioRef = useRef<HTMLAudioElement | null>(null);
  const viewerAudioRef = useRef<HTMLAudioElement | null>(null);

  const userTracks = propUserTracks ?? localUserTracks;
  const setUserTracks = (next: MusicTrack[]) => {
    if (onUserTracksChanged) onUserTracksChanged(next);
    else setLocalUserTracks(next);
  };

  const loadStatuses = async () => {
    try {
      const res = await apiFetch<{ updates: StatusUpdate[] }>('/api/updates');
      setStatuses(res.updates);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadStatuses();
    if (!propUserTracks) {
      void apiFetch<{ tracks: MusicTrack[] }>('/api/music')
        .then((res) => setLocalUserTracks(res.tracks))
        .catch(() => undefined);
    }

    return () => {
      pickerAudioRef.current?.pause();
      viewerAudioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    if (refreshSignal > 0) {
      void loadStatuses();
    }
  }, [refreshSignal]);

  // Phone back button closes fullscreen viewer or post modal
  useEffect(() => {
    const onBack = (ev: Event) => {
      if (viewerItems) {
        ev.preventDefault();
        viewerAudioRef.current?.pause();
        setViewerItems(null);
      } else if (showPostModal) {
        ev.preventDefault();
        closePostModal();
      }
    };
    window.addEventListener('sonulucky:back', onBack);
    return () => window.removeEventListener('sonulucky:back', onBack);
  }, [viewerItems, showPostModal]);

  const myStatuses = useMemo(() => {
    return statuses
      .filter((s) => s.authorPhone === currentUser.phone)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [statuses, currentUser.phone]);

  const contactGroups = useMemo<ContactStatusGroup[]>(() => {
    const map = new Map<string, ContactStatusGroup>();
    for (const s of statuses) {
      if (s.authorPhone === currentUser.phone) continue;
      const existing = map.get(s.authorPhone);
      if (existing) {
        existing.items.push(s);
        if (new Date(s.createdAt).getTime() > new Date(existing.latestAt).getTime()) {
          existing.latestAt = s.createdAt;
          existing.authorName = s.authorName;
          existing.authorAvatar = s.authorAvatar;
        }
      } else {
        map.set(s.authorPhone, {
          authorPhone: s.authorPhone,
          authorName: s.authorName,
          authorAvatar: s.authorAvatar,
          items: [s],
          latestAt: s.createdAt,
        });
      }
    }
    const groups = Array.from(map.values()).map((g) => ({
      ...g,
      items: [...g.items].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      ),
    }));
    return groups.sort((a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime());
  }, [statuses, currentUser.phone]);

  const handleSelectMediaFile = (file: File | null) => {
    if (mediaPreviewUrl) {
      URL.revokeObjectURL(mediaPreviewUrl);
      setMediaPreviewUrl(null);
    }
    setMediaFile(file);
    if (file) {
      setMediaPreviewUrl(URL.createObjectURL(file));
    }
  };

  const stopPickerPreview = () => {
    pickerAudioRef.current?.pause();
    setPreviewPlayingId(null);
    setClipPreviewing(false);
  };

  const handlePickerPlayTrack = (track: MusicTrack) => {
    if (!track.mediaUrl || !pickerAudioRef.current) return;
    onPauseBackgroundMusic?.();
    setClipPreviewing(false);
    if (previewPlayingId === track.id) {
      stopPickerPreview();
      return;
    }
    pickerAudioRef.current.src = track.mediaUrl;
    pickerAudioRef.current.currentTime = 0;
    pickerAudioRef.current.play().then(
      () => setPreviewPlayingId(track.id),
      () => setPreviewPlayingId(null)
    );
  };

  const handleToggleClipPreview = () => {
    const audio = pickerAudioRef.current;
    if (!audio || !selectedMusic?.audioUrl) return;
    if (clipPreviewing) {
      audio.pause();
      setClipPreviewing(false);
      return;
    }
    onPauseBackgroundMusic?.();
    setPreviewPlayingId(null);
    audio.src = selectedMusic.audioUrl;
    audio.onloadedmetadata = () => {
      if (audio.duration && Number.isFinite(audio.duration)) {
        const dur = Math.floor(audio.duration);
        if (!selectedMusic.durationSec || Math.abs(selectedMusic.durationSec - dur) > 2) {
          setSelectedMusic((prev) => (prev ? { ...prev, durationSec: dur } : prev));
        }
        audio.currentTime = Math.min(trimStartSec, Math.max(0, dur - 1));
      } else {
        audio.currentTime = trimStartSec;
      }
    };
    audio.currentTime = trimStartSec;
    audio.play().then(
      () => setClipPreviewing(true),
      () => setClipPreviewing(false)
    );
  };

  useEffect(() => {
    const audio = pickerAudioRef.current;
    if (!audio || !clipPreviewing) return;
    const onTime = () => {
      if (audio.currentTime >= trimEndSec) {
        audio.currentTime = trimStartSec;
      }
    };
    audio.addEventListener('timeupdate', onTime);
    return () => audio.removeEventListener('timeupdate', onTime);
  }, [clipPreviewing, trimStartSec, trimEndSec]);

  const handlePickStatusSong = (track: MusicTrack) => {
    const attached = trackToStatusMusic(track);
    if (!attached) return;
    const maxDur = Math.max(15, Math.round(attached.durationSec || 120));
    const defaultEnd = Math.min(30, maxDur);
    setTrimStartSec(0);
    setTrimEndSec(defaultEnd);
    setSelectedMusic({ ...attached, durationSec: maxDur, trimStartSec: 0, trimEndSec: defaultEnd });
    setShowMusicPicker(false);
    stopPickerPreview();
  };

  const closePostModal = () => {
    stopPickerPreview();
    setShowPostModal(false);
    setShowMusicPicker(false);
    setSelectedMusic(null);
    handleSelectMediaFile(null);
  };

  const handlePostStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim() && !mediaFile) return;
    setPostError(null);
    stopPickerPreview();

    const fileSnapshot = mediaFile;
    const previewSnapshot = mediaPreviewUrl;
    const mediaType: 'text' | 'image' | 'video' = fileSnapshot
      ? fileSnapshot.type.startsWith('video/')
        ? 'video'
        : 'image'
      : 'text';
    const captionText =
      caption.trim() ||
      (mediaType === 'video' ? 'Video status' : mediaType === 'image' ? 'Photo status' : '');
    const bgSnapshot = mediaType === 'text' ? bgColor : undefined;
    const musicSnapshot: StatusMusicAttachment | undefined = selectedMusic
      ? {
          ...selectedMusic,
          trimStartSec: Math.max(0, Math.floor(trimStartSec)),
          trimEndSec: Math.max(Math.floor(trimStartSec) + 3, Math.floor(trimEndSec)),
        }
      : undefined;

    // Instant (< 1s) optimistic status card immediately visible!
    const tempId = `temp_${Date.now()}`;
    const nowIso = new Date().toISOString();
    const optimistic: StatusUpdate = {
      id: tempId,
      authorUserId: currentUser.id,
      authorName: currentUser.displayName,
      authorPhone: currentUser.phone,
      authorAvatar: currentUser.avatarUrl,
      mediaType,
      caption: captionText,
      mediaUrl: previewSnapshot || undefined,
      bgColor: bgSnapshot,
      music: musicSnapshot,
      views: 0,
      likes: [],
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    };

    setStatuses((prev) => [optimistic, ...prev]);
    setShowPostModal(false);
    setShowMusicPicker(false);
    setSelectedMusic(null);
    setCaption('');
    setMediaFile(null);
    setMediaPreviewUrl(null);
    setStatusToast('Status posted!');
    window.setTimeout(() => setStatusToast(null), 2200);

    // Upload & persist in background so UI feels instant
    setPosting(true);
    void (async () => {
      try {
        let uploadedUrl: string | undefined;
        if (fileSnapshot) {
          const up = await uploadMediaBlob(fileSnapshot, fileSnapshot.type);
          uploadedUrl = up.url;
        }
        const res = await apiFetch<{ update: StatusUpdate }>('/api/updates', {
          method: 'POST',
          body: JSON.stringify({
            caption: captionText,
            mediaType,
            mediaUrl: uploadedUrl,
            bgColor: bgSnapshot,
            music: musicSnapshot,
          }),
        });
        setStatuses((prev) => {
          const withoutDup = prev.filter((u) => u.id !== res.update.id);
          return withoutDup.map((u) => (u.id === tempId ? res.update : u));
        });
        setViewerItems((prev) =>
          prev ? prev.map((u) => (u.id === tempId ? res.update : u)) : prev
        );
        if (previewSnapshot) {
          URL.revokeObjectURL(previewSnapshot);
        }
      } catch (err: any) {
        setStatuses((prev) => prev.filter((u) => u.id !== tempId));
        if (previewSnapshot) URL.revokeObjectURL(previewSnapshot);
        setStatusToast(err?.message || 'Could not save status.');
        window.setTimeout(() => setStatusToast(null), 3500);
      } finally {
        setPosting(false);
      }
    })();
  };

  const handleToggleLike = async (upd: StatusUpdate) => {
    if (upd.id.startsWith('temp_')) return;
    const myPhone = currentUser.phone;
    const applyOptimistic = (u: StatusUpdate): StatusUpdate => {
      if (u.id !== upd.id) return u;
      const cur = Array.isArray(u.likes) ? u.likes : [];
      const next = cur.includes(myPhone) ? cur.filter((p) => p !== myPhone) : [...cur, myPhone];
      return { ...u, likes: next };
    };
    setStatuses((prev) => prev.map(applyOptimistic));
    setViewerItems((prev) => (prev ? prev.map(applyOptimistic) : prev));
    try {
      const res = await apiFetch<{ update: StatusUpdate }>(`/api/updates/${upd.id}/like`, {
        method: 'POST',
      });
      setStatuses((prev) => prev.map((u) => (u.id === res.update.id ? res.update : u)));
      setViewerItems((prev) =>
        prev ? prev.map((u) => (u.id === res.update.id ? res.update : u)) : prev
      );
    } catch {
      // ignore
    }
  };

  const markStatusViewed = async (upd: StatusUpdate) => {
    if (upd.id.startsWith('temp_')) return;
    try {
      const res = await apiFetch<{ update: StatusUpdate }>(`/api/updates/${upd.id}/view`, {
        method: 'POST',
      });
      setStatuses((prev) => prev.map((u) => (u.id === res.update.id ? res.update : u)));
      setViewerItems((prev) =>
        prev ? prev.map((u) => (u.id === res.update.id ? res.update : u)) : prev
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteOwnStatus = async (updateId: string) => {
    try {
      await apiFetch(`/api/updates/${updateId}`, { method: 'DELETE' });
      setStatuses((prev) => prev.filter((u) => u.id !== updateId));
      if (viewerItems) {
        const remaining = viewerItems.filter((u) => u.id !== updateId);
        if (remaining.length === 0) {
          viewerAudioRef.current?.pause();
          setViewerItems(null);
        } else {
          setViewerItems(remaining);
          setViewerIndex(Math.min(viewerIndex, remaining.length - 1));
        }
      }
    } catch {
      // ignore
    }
  };

  const openCarousel = (items: StatusUpdate[], startIdx = 0) => {
    if (items.length === 0) return;
    if (items.some((s) => Boolean(s.music?.audioUrl))) {
      onPauseBackgroundMusic?.();
    }
    setStatusAudioMuted(false);
    setViewerItems(items);
    setViewerIndex(startIdx);
    void markStatusViewed(items[startIdx]);
  };

  const stepCarousel = (delta: -1 | 1) => {
    if (!viewerItems) return;
    const nextIdx = viewerIndex + delta;
    if (nextIdx < 0 || nextIdx >= viewerItems.length) {
      viewerAudioRef.current?.pause();
      setViewerItems(null);
      return;
    }
    setViewerIndex(nextIdx);
    void markStatusViewed(viewerItems[nextIdx]);
  };

  const currentViewerStatus = viewerItems ? viewerItems[viewerIndex] : null;

  // Auto-play attached MP3 song (respecting trimmed start/end cut window)
  useEffect(() => {
    const audio = viewerAudioRef.current;
    if (!audio) return;
    const music = currentViewerStatus?.music;
    const musicUrl = music?.audioUrl;

    if (!musicUrl) {
      audio.pause();
      audio.removeAttribute('src');
      return;
    }

    const startSec = typeof music.trimStartSec === 'number' ? Math.max(0, music.trimStartSec) : 0;
    const endSec =
      typeof music.trimEndSec === 'number' && music.trimEndSec > startSec
        ? music.trimEndSec
        : undefined;

    onPauseBackgroundMusic?.();
    audio.src = musicUrl;
    audio.muted = statusAudioMuted;
    audio.loop = !endSec;

    const seekToStart = () => {
      try {
        if (startSec > 0 && (!audio.duration || startSec < audio.duration - 1)) {
          audio.currentTime = startSec;
        }
      } catch {
        // ignore seek error before metadata
      }
    };

    const onTimeUpdate = () => {
      if (endSec && audio.currentTime >= endSec) {
        audio.currentTime = startSec;
        if (audio.paused) {
          audio.play().catch(() => undefined);
        }
      }
    };

    audio.addEventListener('loadedmetadata', seekToStart);
    audio.addEventListener('timeupdate', onTimeUpdate);
    seekToStart();
    audio.play().catch(() => undefined);

    return () => {
      audio.removeEventListener('loadedmetadata', seekToStart);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.pause();
    };
  }, [currentViewerStatus?.id, statusAudioMuted]);

  const latestMyStatus = myStatuses[myStatuses.length - 1];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-24 lg:pb-8 space-y-6 max-w-5xl mx-auto w-full">
      <audio ref={pickerAudioRef} onEnded={() => { setPreviewPlayingId(null); setClipPreviewing(false); }} />
      <audio ref={viewerAudioRef} />

      {statusToast && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2 text-xs font-semibold text-emerald-300">
          {statusToast}
        </div>
      )}

      {/* WhatsApp-Style Status Header */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">Status (48h Rule)</h2>
            <p className="text-xs text-slate-400">
              Share Photo + MP3 Song, Video + MP3 Song, or Text statuses for 48 hours
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPostModal(true)}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Status</span>
            </button>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#141E30] border border-slate-700 hover:border-emerald-500/50 text-slate-200 flex items-center justify-center cursor-pointer"
                title="Status Settings"
                aria-label="Status Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Clean WhatsApp-Style My Status Card (Zero Overlapping Badges) */}
        <div className="rounded-2xl bg-[#11192A] border border-slate-800/90 p-3.5 flex items-center justify-between gap-3">
          <div
            role="button"
            tabIndex={0}
            onClick={() =>
              myStatuses.length > 0 ? openCarousel(myStatuses, 0) : setShowPostModal(true)
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (myStatuses.length > 0) openCarousel(myStatuses, 0);
                else setShowPostModal(true);
              }
            }}
            className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer"
          >
            <div className="relative shrink-0">
              <img
                src={currentUser.avatarUrl || DEFAULT_AVATAR}
                alt={currentUser.displayName}
                className={`w-13 h-13 rounded-full object-cover p-0.5 bg-[#09111E] border-2 ${
                  myStatuses.length > 0 ? 'border-emerald-400' : 'border-slate-700'
                }`}
              />
              {myStatuses.length === 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center border-2 border-[#11192A]">
                  <Plus className="w-3 h-3 stroke-[3]" />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-white truncate">My Status</p>
                {myStatuses.length > 0 && (
                  <span className="text-xs font-semibold text-emerald-400 tabular-nums shrink-0">
                    ({myStatuses.length})
                  </span>
                )}
              </div>

              {myStatuses.length > 0 ? (
                <>
                  <p className="text-xs text-slate-300 truncate tabular-nums">
                    {summarizeTypes(myStatuses)} · {formatClockTimes(latestMyStatus.createdAt)}
                  </p>
                  {latestMyStatus.music && (
                    <p className="text-[11px] text-emerald-300 flex items-center gap-1 truncate">
                      <Music className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {latestMyStatus.music.title} · {latestMyStatus.music.artist}
                      </span>
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-400 truncate">
                  Tap to add Photo, Video, or Text status with MP3 song
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPostModal(true)}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#182338] hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            Post New
          </button>
        </div>

        {/* Recent Updates (Clean WhatsApp-Style List — Zero Overlapping Text/Badges) */}
        {contactGroups.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Recent Updates ({contactGroups.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {contactGroups.map((group) => {
                const latest = group.items[group.items.length - 1];
                return (
                  <button
                    key={group.authorPhone}
                    type="button"
                    onClick={() => openCarousel(group.items, 0)}
                    className="w-full text-left rounded-2xl bg-[#11192A] hover:bg-[#162136] border border-slate-800 hover:border-emerald-500/40 p-3.5 flex items-center gap-3.5 transition-colors cursor-pointer min-w-0"
                  >
                    <img
                      src={group.authorAvatar || DEFAULT_AVATAR}
                      alt={group.authorName}
                      referrerPolicy="no-referrer"
                      className="w-13 h-13 rounded-full object-cover border-2 border-emerald-400 p-0.5 bg-[#09111E] shrink-0"
                    />

                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-white truncate">{group.authorName}</p>
                        <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                          {formatClockTimes(latest.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 truncate tabular-nums">
                        {group.items.length} update{group.items.length > 1 ? 's' : ''} ·{' '}
                        {summarizeTypes(group.items)} · {group.authorPhone}
                      </p>
                      {latest.music ? (
                        <p className="text-[11px] text-emerald-300 flex items-center gap-1 truncate">
                          <Music className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {latest.music.title} · {latest.music.artist}
                          </span>
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-400 truncate">{latest.caption}</p>
                      )}
                    </div>

                    {latest.mediaType === 'image' && latest.mediaUrl && (
                      <img
                        src={latest.mediaUrl}
                        alt=""
                        className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Post WhatsApp-Style Status Modal (Photo + MP3, Video + MP3, or Text + MP3) */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handlePostStatus}
            className={`w-full rounded-3xl bg-[#0F1726] border border-slate-800 p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto transition-all ${
              showMusicPicker ? 'max-w-3xl' : 'max-w-md'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">Post Status (48h)</h3>
                <p className="text-[11px] text-slate-400">
                  Attach any full-length MP3 song to your Photo, Video, or Text status
                </p>
              </div>
              <button
                type="button"
                onClick={closePostModal}
                className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {mediaPreviewUrl && mediaFile && (
              <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-black">
                {mediaFile.type.startsWith('video/') ? (
                  <video src={mediaPreviewUrl} controls className="w-full max-h-56 bg-black" />
                ) : (
                  <img
                    src={mediaPreviewUrl}
                    alt="Status preview"
                    className="w-full max-h-56 object-contain"
                  />
                )}
                <button
                  type="button"
                  onClick={() => handleSelectMediaFile(null)}
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                  title="Remove media"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Selected MP3 Song Card + Cut / Trim Slider */}
            {selectedMusic && (() => {
              const maxDur = Math.max(15, Math.min(360, Math.round(selectedMusic.durationSec || 120)));
              const clipLen = Math.max(1, trimEndSec - trimStartSec);
              return (
                <div className="rounded-2xl bg-[#132237] border border-emerald-500/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl overflow-hidden bg-emerald-500/15 shrink-0 flex items-center justify-center">
                        {selectedMusic.artworkUrl ? (
                          <img
                            src={selectedMusic.artworkUrl}
                            alt={selectedMusic.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-5 h-5 text-emerald-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{selectedMusic.title}</p>
                        <p className="text-[11px] text-emerald-300 truncate">
                          {selectedMusic.artist}
                          {selectedMusic.language ? ` · ${selectedMusic.language}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={handleToggleClipPreview}
                        className="h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        title="Preview trimmed clip"
                      >
                        {clipPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{clipPreviewing ? 'Stop' : 'Play'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopPickerPreview();
                          setSelectedMusic(null);
                        }}
                        className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                        title="Remove attached song"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* MP3 Cut / Trim Controls */}
                  <div className="rounded-xl bg-[#0B1424] border border-slate-800 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                      <span className="flex items-center gap-1 font-semibold text-emerald-300">
                        <Scissors className="w-3.5 h-3.5" />
                        <span>Cut Song (Start → End)</span>
                      </span>
                      <span>
                        {formatSec(trimStartSec)} – {formatSec(trimEndSec)} ({clipLen}s)
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1 text-[10px] text-slate-400 block">
                        <span>Start: {formatSec(trimStartSec)}</span>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, maxDur - 5)}
                          value={Math.min(trimStartSec, Math.max(0, maxDur - 5))}
                          onChange={(e) => {
                            const s = Number(e.target.value);
                            setTrimStartSec(s);
                            if (trimEndSec <= s + 4) {
                              setTrimEndSec(Math.min(maxDur, s + 15));
                            }
                            if (clipPreviewing && pickerAudioRef.current) {
                              pickerAudioRef.current.currentTime = s;
                            }
                          }}
                          className="w-full accent-emerald-400 cursor-pointer"
                        />
                      </label>
                      <label className="space-y-1 text-[10px] text-slate-400 block">
                        <span>End: {formatSec(trimEndSec)}</span>
                        <input
                          type="range"
                          min={Math.min(maxDur, trimStartSec + 5)}
                          max={maxDur}
                          value={Math.max(Math.min(maxDur, trimStartSec + 5), Math.min(trimEndSec, maxDur))}
                          onChange={(e) => setTrimEndSec(Number(e.target.value))}
                          className="w-full accent-cyan-400 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              );
            })()}

            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={mediaFile ? 'Add a caption...' : 'Type your status text...'}
              className="w-full rounded-2xl bg-[#172133] border border-slate-700 p-3.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            />

            {!mediaFile && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400 flex items-center gap-1.5">
                  <Type className="w-3.5 h-3.5" />
                  <span>Background:</span>
                </span>
                <div className="flex items-center gap-2">
                  {TEXT_STATUS_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBgColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full cursor-pointer border-2 ${
                        bgColor === c ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      aria-label={`Select color ${c}`}
                    />
                  ))}
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={(e) => handleSelectMediaFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] px-3 rounded-xl bg-[#172133] border border-slate-700 hover:border-emerald-500/50 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                {mediaFile?.type.startsWith('video/') ? (
                  <Film className="w-4 h-4 text-cyan-400" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-emerald-400" />
                )}
                <span className="truncate">
                  {mediaFile ? mediaFile.name : 'Select Photo / Video'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  stopPickerPreview();
                  setShowMusicPicker((s) => !s);
                }}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  showMusicPicker || selectedMusic
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#172133] border-slate-700 hover:border-emerald-500/50 text-slate-200'
                }`}
              >
                <Music className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  {showMusicPicker
                    ? 'Hide Song Picker'
                    : selectedMusic
                      ? 'Change MP3 Song'
                      : 'Attach MP3 Song'}
                </span>
              </button>
            </div>

            {showMusicPicker && (
              <div className="rounded-2xl bg-[#0B1220] border border-slate-800 p-3.5 max-h-[46vh] overflow-y-auto">
                <MusicLibraryBrowser
                  mode="picker"
                  compact
                  userTracks={userTracks}
                  activeTrackId={previewPlayingId}
                  isPlaying={Boolean(previewPlayingId)}
                  selectedStatusMusicId={selectedMusic?.id}
                  onPlayTrack={(track) => handlePickerPlayTrack(track)}
                  onSelectForStatus={handlePickStatusSong}
                  onUserTracksChanged={setUserTracks}
                />
              </div>
            )}

            {postError && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5">
                {postError}
              </p>
            )}

            <button
              type="submit"
              disabled={posting || (!caption.trim() && !mediaFile)}
              className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              {posting ? 'Publishing Status...' : 'Publish WhatsApp-Style Status'}
            </button>
          </form>
        </div>
      )}

      {/* Clean 3-Zone WhatsApp-Style Fullscreen Status Viewer (Zero Overlapping Text or Cards) */}
      {viewerItems && currentViewerStatus && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col">
          {/* ZONE 1: Dedicated Top Header Bar */}
          <div className="shrink-0 bg-[#0B1220] border-b border-slate-800/80 px-4 pt-3 pb-3 space-y-2.5 max-w-2xl mx-auto w-full">
            <div className="flex items-center gap-1.5">
              {viewerItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setViewerIndex(idx);
                    void markStatusViewed(item);
                  }}
                  className="flex-1 h-1 rounded-full bg-slate-700 overflow-hidden cursor-pointer"
                  aria-label={`Status ${idx + 1}`}
                >
                  <div
                    className={`h-full transition-all ${
                      idx <= viewerIndex ? 'bg-emerald-400 w-full' : 'w-0'
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={currentViewerStatus.authorAvatar || DEFAULT_AVATAR}
                  alt={currentViewerStatus.authorName}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover shrink-0 bg-[#09111E]"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {currentViewerStatus.authorName}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      ({viewerIndex + 1}/{viewerItems.length})
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums truncate">
                    {currentViewerStatus.authorPhone} · {formatClockTimes(currentViewerStatus.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {currentViewerStatus.authorPhone === currentUser.phone && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteOwnStatus(currentViewerStatus.id)}
                    className="w-9 h-9 rounded-xl hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                    aria-label="Delete status"
                    title="Delete this status"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    viewerAudioRef.current?.pause();
                    setViewerItems(null);
                  }}
                  className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-200 cursor-pointer"
                  aria-label="Close status viewer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* ZONE 2: Dedicated Media Stage (Photo / Video / Text — NEVER overlapped by music bar) */}
          <div className="flex-1 min-h-0 relative bg-black flex items-center justify-center max-w-2xl mx-auto w-full overflow-hidden">
            {currentViewerStatus.mediaType === 'video' && currentViewerStatus.mediaUrl ? (
              <video
                key={currentViewerStatus.id}
                src={currentViewerStatus.mediaUrl}
                controls
                autoPlay
                playsInline
                muted={Boolean(currentViewerStatus.music && !statusAudioMuted)}
                className="max-h-full max-w-full bg-black"
              />
            ) : currentViewerStatus.mediaUrl ? (
              <img
                src={currentViewerStatus.mediaUrl}
                alt={currentViewerStatus.caption}
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain bg-black"
              />
            ) : (
              <div
                style={{ backgroundColor: currentViewerStatus.bgColor || '#065F46' }}
                className="w-full h-full p-8 flex items-center justify-center text-center"
              >
                <p className="text-xl sm:text-2xl font-bold text-white leading-relaxed max-w-md">
                  {currentViewerStatus.caption}
                </p>
              </div>
            )}

            {viewerItems.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => stepCarousel(-1)}
                  disabled={viewerIndex === 0}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/65 hover:bg-black/85 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Previous status"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => stepCarousel(1)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Next status"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* ZONE 3: Dedicated Bottom Footer (Music Player Card + Caption + Views — clean & separate) */}
          <div className="shrink-0 bg-[#0B1220] border-t border-slate-800/80 px-4 py-3 space-y-2.5 max-w-2xl mx-auto w-full">
            {currentViewerStatus.music && (
              <div className="rounded-2xl bg-[#131F35] border border-emerald-500/35 px-3 py-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl overflow-hidden bg-emerald-500/20 shrink-0 flex items-center justify-center">
                    {currentViewerStatus.music.artworkUrl ? (
                      <img
                        src={currentViewerStatus.music.artworkUrl}
                        alt={currentViewerStatus.music.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {currentViewerStatus.music.title}
                    </p>
                    <p className="text-[11px] text-emerald-300 truncate tabular-nums">
                      {currentViewerStatus.music.artist}
                      {typeof currentViewerStatus.music.trimStartSec === 'number' &&
                      typeof currentViewerStatus.music.trimEndSec === 'number'
                        ? ` · ${formatSec(currentViewerStatus.music.trimStartSec)}–${formatSec(currentViewerStatus.music.trimEndSec)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusAudioMuted((m) => !m)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  aria-label={statusAudioMuted ? 'Unmute status music' : 'Mute status music'}
                >
                  {statusAudioMuted ? (
                    <>
                      <VolumeX className="w-4 h-4 text-rose-300" />
                      <span>Muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4 text-emerald-400" />
                      <span>Playing</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {currentViewerStatus.mediaUrl && currentViewerStatus.caption && (
              <p className="text-sm text-white leading-snug text-center">
                {currentViewerStatus.caption}
              </p>
            )}

            <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{currentViewerStatus.views} views</span>
                </span>
                {(() => {
                  const likeList = Array.isArray(currentViewerStatus.likes)
                    ? currentViewerStatus.likes
                    : [];
                  const likedByMe = likeList.includes(currentUser.phone);
                  return (
                    <button
                      type="button"
                      onClick={() => void handleToggleLike(currentViewerStatus)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        likedByMe
                          ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                          : 'bg-white/5 border-slate-700 text-slate-300 hover:text-rose-300'
                      }`}
                      aria-label={likedByMe ? 'Unlike status' : 'Like status'}
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${likedByMe ? 'fill-rose-400 text-rose-400' : ''}`}
                      />
                      <span>{likeList.length}</span>
                    </button>
                  );
                })()}
              </div>
              <span className="text-emerald-300 font-medium flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>{formatRemainingHours(currentViewerStatus.expiresAt)}</span>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
