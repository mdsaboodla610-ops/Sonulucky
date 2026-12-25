import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Disc3,
  Heart,
  Lock,
  Maximize2,
  Mic,
  Pause,
  Play,
  Settings,
  SkipBack,
  SkipForward,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, uploadMediaBlob } from '../lib/api.ts';
import MusicLibraryBrowser, { formatTrackDuration } from './MusicLibraryBrowser.tsx';
import type { MusicQueueInfo } from './GlobalMusicOverlay.tsx';
import type { MusicLanguage, MusicTrack, UserSettings } from '../types.ts';

const FALLBACK_ARTWORK = '/src/assets/images/connect_logo_full_1795642422501.jpg';

interface MusicSectionProps {
  settings?: UserSettings;
  userTracks: MusicTrack[];
  activeTrack: MusicTrack | null;
  queueInfo: MusicQueueInfo;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isLiked: boolean;
  isMini: boolean;
  onSetMini: (mini: boolean) => void;
  onUserTracksChanged: (tracks: MusicTrack[]) => void;
  onPlayTrack: (
    track: MusicTrack,
    playlist: MusicTrack[],
    queueLabel: string,
    fromSearch: boolean
  ) => void;
  onQueueUpdated: (tracks: MusicTrack[], queueLabel: string) => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleFavoriteActive: () => void;
  onOpenFullscreen: () => void;
  onDismissPlayer: () => void;
  onOpenSettings?: () => void;
}

const UPLOAD_LANGUAGES: MusicLanguage[] = [
  'Heart',
  'Hindi',
  'Bhojpuri',
  'Punjabi',
  'Tamil',
  'Telugu',
  'Qawwali',
  'Naat Sharif',
  'Bhajan',
  'Sufi',
  'Haryanvi',
  'Bengali',
  'English',
];

export default function MusicSection({
  settings,
  userTracks,
  activeTrack,
  queueInfo,
  isPlaying,
  currentTime,
  duration,
  volume,
  isLiked,
  isMini,
  onSetMini,
  onUserTracksChanged,
  onPlayTrack,
  onQueueUpdated,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleFavoriteActive,
  onOpenFullscreen,
  onDismissPlayer,
  onOpenSettings,
}: MusicSectionProps) {
  const [uploadLanguage, setUploadLanguage] = useState<MusicLanguage>('Hindi');
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deckSwipeX, setDeckSwipeX] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadMediaBlob(file, file.type || 'audio/mpeg');
      const res = await apiFetch<{ track: MusicTrack }>('/api/music', {
        method: 'POST',
        body: JSON.stringify({
          title: file.name.replace(/\.[^/.]+$/, ''),
          artist: 'My Uploaded MP3',
          language: uploadLanguage,
          durationSec: 180,
          sourceType: 'upload',
          sourceProvider: 'upload',
          mediaUrl: uploaded.url,
        }),
      });
      const updated = [res.track, ...userTracks];
      onUserTracksChanged(updated);
      onPlayTrack(res.track, updated, 'Box: My MP3 / Mic', false);
    } catch (err: any) {
      setError(err?.message || 'Audio upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleToggleRecordTrack = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      const startedAt = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        setUploading(true);
        try {
          const uploaded = await uploadMediaBlob(blob, blob.type);
          const dur = Math.max(2, Math.round((Date.now() - startedAt) / 1000));
          const res = await apiFetch<{ track: MusicTrack }>('/api/music', {
            method: 'POST',
            body: JSON.stringify({
              title: `Voice Recording ${new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}`,
              artist: 'My Microphone',
              language: uploadLanguage,
              durationSec: dur,
              sourceType: 'recording',
              sourceProvider: 'recording',
              mediaUrl: uploaded.url,
            }),
          });
          const updated = [res.track, ...userTracks];
          onUserTracksChanged(updated);
          onPlayTrack(res.track, updated, 'Box: My MP3 / Mic', false);
        } catch (err: any) {
          setError(err?.message || 'Could not save recording.');
        } finally {
          setUploading(false);
        }
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setError('Microphone permission required to record audio.');
    }
  };

  const handleDeleteTrack = async (id: string) => {
    if (settings?.featureLockProtected) {
      setError(
        'Music library delete is protected by App Lock. Turn off Master Lock in Settings to remove tracks.'
      );
      return;
    }
    try {
      await apiFetch(`/api/music/${id}`, { method: 'DELETE' });
      onUserTracksChanged(userTracks.filter((t) => t.id !== id));
      if (activeTrack?.id === id) {
        onDismissPlayer();
      }
    } catch {
      // ignore
    }
  };

  const totalDur = Math.max(duration || activeTrack?.durationSec || 0, 1);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden w-full">
      {/* Scrollable Top & Middle: SONULUCKYAPP MP3 Music Boxes + Search + Auto-Scroll Song List */}
      <div
        className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 max-w-6xl mx-auto w-full ${
          activeTrack ? 'pb-6' : 'pb-24 lg:pb-8'
        }`}
      >
        {/* Header & Upload/Record Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-white">SONULUCKYAPP MP3 Music</h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 rounded-lg whitespace-nowrap">
                <Lock className="w-3 h-3 text-emerald-400" />
                <span>
                  Lock Guard: {settings?.featureLockProtected === false ? 'OFF' : 'ON'}
                </span>
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Full-length songs (3–45+ min), Heart, Naat Sharif, Sufi &amp; regional boxes, background &amp; lock-screen playback
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={uploadLanguage}
              onChange={(e) => setUploadLanguage(e.target.value as MusicLanguage)}
              className="min-h-[42px] rounded-xl bg-[#141E30] border border-slate-700 px-3 text-xs font-semibold text-slate-200 focus:outline-none focus:border-emerald-500"
              aria-label="Category for uploaded MP3"
            >
              {UPLOAD_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleUploadAudio}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Uploading...' : 'Upload MP3'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleRecordTrack()}
              className={`min-h-[42px] px-4 rounded-xl font-semibold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap border ${
                recording
                  ? 'bg-rose-500 text-white border-rose-400'
                  : 'bg-[#141E30] text-slate-200 border-slate-700 hover:border-emerald-500/50'
              }`}
            >
              {recording ? (
                <Square className="w-4 h-4 fill-current" />
              ) : (
                <Mic className="w-4 h-4 text-rose-400" />
              )}
              <span>{recording ? 'Stop Mic' : 'Record'}</span>
            </button>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-w-[42px] min-h-[42px] rounded-xl bg-[#141E30] border border-slate-700 hover:border-emerald-500/50 text-slate-200 flex items-center justify-center cursor-pointer"
                title="Music Settings"
                aria-label="Music Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Category Boxes + Fast Auto-Opening Search + Auto-Load Scroll Track List */}
        <MusicLibraryBrowser
          mode="player"
          userTracks={userTracks}
          activeTrackId={activeTrack?.id}
          isPlaying={isPlaying}
          onPlayTrack={(track, list, label, fromSearch) =>
            onPlayTrack(track, list, label, fromSearch)
          }
          onQueueUpdated={onQueueUpdated}
          onUserTracksChanged={onUserTracksChanged}
          onDeleteUserTrack={(id) => void handleDeleteTrack(id)}
        />
      </div>

      {/* Active Song Player Section Strictly BELOW / UNDERNEATH the Music Section (Collapsible to 1-line Mini Bar!) */}
      {activeTrack && (
        <div className="shrink-0 pb-16 lg:pb-0 bg-[#0B1220] border-t border-slate-800/90 px-3 sm:px-6 py-2 z-20">
          {isMini ? (
            <div className="max-w-6xl mx-auto rounded-xl bg-[#121D31] border border-emerald-500/40 px-2.5 py-1.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSetMini(false)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                title="Expand player"
              >
                <img
                  src={activeTrack.artworkUrl || FALLBACK_ARTWORK}
                  alt={activeTrack.title}
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_ARTWORK;
                  }}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-700"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate leading-tight">
                    {activeTrack.title}
                  </p>
                  <p className="text-[10px] text-emerald-400 truncate tabular-nums">
                    {formatTrackDuration(currentTime)} / {formatTrackDuration(totalDur)} ·{' '}
                    {activeTrack.artist}
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  className="w-8 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center cursor-pointer"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  className="w-8 h-8 rounded-lg bg-[#19253B] hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                  aria-label="Next track"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSetMini(false)}
                  className="w-8 h-8 rounded-lg bg-[#19253B] hover:bg-slate-700 text-emerald-300 flex items-center justify-center cursor-pointer"
                  aria-label="Expand player bar"
                  title="Expand"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onDismissPlayer}
                  className="w-8 h-8 rounded-lg hover:bg-rose-500/25 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                  aria-label="Close song player"
                  title="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
          <div
            className="max-w-6xl mx-auto rounded-2xl bg-gradient-to-r from-[#121D31] to-[#0E1627] border border-slate-700/80 p-2.5 sm:p-3 space-y-2 transition-transform duration-150"
            style={{
              transform: deckSwipeX > 0 ? `translateX(${deckSwipeX}px)` : undefined,
              opacity: deckSwipeX > 0 ? Math.max(0.3, 1 - deckSwipeX / 280) : 1,
            }}
            onTouchStart={(e) => {
              touchStartRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }}
            onTouchMove={(e) => {
              if (!touchStartRef.current) return;
              const dx = e.touches[0].clientX - touchStartRef.current.x;
              const dy = e.touches[0].clientY - touchStartRef.current.y;
              if (dx > 10 && Math.abs(dx) > Math.abs(dy)) {
                setDeckSwipeX(Math.min(dx, 280));
              }
            }}
            onTouchEnd={() => {
              if (deckSwipeX > 90) {
                setDeckSwipeX(0);
                touchStartRef.current = null;
                onDismissPlayer();
                return;
              }
              setDeckSwipeX(0);
              touchStartRef.current = null;
            }}
          >
            {/* Top Compact Row: Left-Aligned Compact Artwork + Song Title (Tap to Expand Large) + Right Mini/Large/Close */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenFullscreen}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                title="Tap to expand to Large player"
              >
                <div className="w-10 h-10 rounded-xl overflow-hidden bg-emerald-500/15 border border-slate-700 group-hover:border-emerald-400 transition-colors shrink-0 flex items-center justify-center">
                  {activeTrack.artworkUrl ? (
                    <img
                      src={activeTrack.artworkUrl}
                      alt={activeTrack.title}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_ARTWORK;
                      }}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3
                      className={`w-6 h-6 text-emerald-400 ${isPlaying ? 'animate-spin' : ''}`}
                      style={{ animationDuration: '5s' }}
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                    {activeTrack.title}
                  </h3>
                  <p className="text-[11px] text-slate-300 truncate">
                    {activeTrack.artist} · {queueInfo.label}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onSetMini(true)}
                  className="min-h-[36px] px-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-500/25 text-emerald-300 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  title="Collapse to Mini bar"
                  aria-label="Collapse to Mini bar"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Mini</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenFullscreen}
                  className="min-h-[36px] px-2 rounded-xl bg-[#18243A] hover:bg-slate-700 text-emerald-300 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  title="Expand to Large view"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Large</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissPlayer}
                  className="w-9 h-9 rounded-xl bg-[#18243A] hover:bg-rose-500/25 text-slate-300 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                  aria-label="Close song player"
                  title="Close Player"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Seek / Progress Bar */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-400 font-mono tabular-nums shrink-0">
                {formatTrackDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={totalDur}
                step={1}
                value={Math.min(currentTime, totalDur)}
                onChange={(e) => onSeek(parseFloat(e.target.value))}
                className="flex-1 accent-emerald-500 cursor-pointer h-1.5"
                aria-label="Seek audio position"
              />
              <span className="text-[10px] text-slate-400 font-mono tabular-nums shrink-0">
                {formatTrackDuration(totalDur)}
              </span>
            </div>

            {/* Bottom Row (BELOW Artwork & Progress): Main Audio Controls on LEFT + Heart/Volume */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onPrev}
                  className="w-9 h-9 rounded-xl bg-[#19253B] hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                  aria-label="Previous track"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  className="w-10 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-md cursor-pointer"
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
                  onClick={onNext}
                  className="w-9 h-9 rounded-xl bg-[#19253B] hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                  aria-label="Next track"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <div className="hidden sm:flex items-center gap-1.5 pl-2">
                  <button
                    type="button"
                    onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
                    className="text-slate-300 hover:text-white cursor-pointer"
                    aria-label="Toggle mute"
                  >
                    {volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                    className="w-20 accent-emerald-500 cursor-pointer"
                    aria-label="Volume"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden md:inline text-[10px] text-slate-500">
                  Swipe right → to close
                </span>
                <button
                  type="button"
                  onClick={onToggleFavoriteActive}
                  className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isLiked
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                      : 'bg-[#172338] border-slate-700 text-slate-300 hover:text-rose-300'
                  }`}
                  aria-label="Toggle Heart Favorite"
                >
                  <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-rose-400 text-rose-400' : ''}`} />
                  <span>{isLiked ? 'Liked' : 'Like'}</span>
                </button>
              </div>
            </div>
          </div>
          )}
        </div>
      )}
    </div>
  );
}
