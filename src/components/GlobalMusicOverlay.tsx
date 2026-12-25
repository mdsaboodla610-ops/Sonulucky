import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  Disc3,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatTrackDuration } from './MusicLibraryBrowser.tsx';
import type { MusicTrack } from '../types.ts';

const FALLBACK_COVER = '/src/assets/images/connect_logo_full_1795642422501.jpg';

export interface MusicQueueInfo {
  label: string;
  tracks: MusicTrack[];
  isSearchQueue?: boolean;
}

interface GlobalMusicOverlayProps {
  activeTrack: MusicTrack | null;
  queueInfo: MusicQueueInfo;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isFullscreen: boolean;
  isMini: boolean;
  onSetMini: (mini: boolean) => void;
  isOnMusicTab: boolean;
  isLiked: boolean;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleFavorite: () => void;
  onOpenFullscreen: () => void;
  onMinimizeFullscreen: () => void;
  onDismissPlayer: () => void;
  onOpenMusicTab: () => void;
}

export default function GlobalMusicOverlay({
  activeTrack,
  queueInfo,
  isPlaying,
  currentTime,
  duration,
  volume,
  isFullscreen,
  isMini,
  onSetMini,
  isOnMusicTab,
  isLiked,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleFavorite,
  onOpenFullscreen,
  onMinimizeFullscreen,
  onDismissPlayer,
  onOpenMusicTab,
}: GlobalMusicOverlayProps) {
  const [swipeX, setSwipeX] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  if (!activeTrack) return null;

  const totalDur = Math.max(duration || activeTrack.durationSec || 0, 1);

  const handleSwipeStart = (clientX: number, clientY: number) => {
    touchStartRef.current = { x: clientX, y: clientY };
  };

  const handleSwipeMove = (clientX: number, clientY: number) => {
    if (!touchStartRef.current) return;
    const dx = clientX - touchStartRef.current.x;
    const dy = clientY - touchStartRef.current.y;
    if (dx > 8 && Math.abs(dx) > Math.abs(dy)) {
      setSwipeX(Math.min(dx, 320));
    }
  };

  const handleSwipeEnd = (closeAction: () => void) => {
    if (swipeX > 90) {
      setSwipeX(0);
      touchStartRef.current = null;
      closeAction();
      return;
    }
    setSwipeX(0);
    touchStartRef.current = null;
  };

  // 1. Full-Screen Artwork & Player View (Swipe Left-to-Right to Close/Minimize)
  if (isFullscreen) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#070B14] flex flex-col justify-between p-4 sm:p-8 select-none transition-transform duration-150"
        style={{
          transform: swipeX > 0 ? `translateX(${swipeX}px)` : undefined,
          opacity: swipeX > 0 ? Math.max(0.35, 1 - swipeX / 360) : 1,
        }}
        onTouchStart={(e) => handleSwipeStart(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => handleSwipeMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={() => handleSwipeEnd(onMinimizeFullscreen)}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 max-w-2xl mx-auto w-full">
          <button
            type="button"
            onClick={onMinimizeFullscreen}
            className="min-h-[42px] px-3 rounded-xl bg-[#11192A] hover:bg-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            aria-label="Minimize player"
          >
            <ChevronDown className="w-4 h-4" />
            <span>Minimize</span>
          </button>

          <div className="text-center min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 truncate">
              {queueInfo.label}
            </p>
            <p className="text-[10px] text-slate-500">Swipe right → to close</p>
          </div>

          <button
            type="button"
            onClick={onDismissPlayer}
            className="w-10 h-10 rounded-xl bg-[#11192A] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 flex items-center justify-center cursor-pointer"
            aria-label="Close player"
            title="Stop & Close Player"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Center Large Cover Artwork + Song Info */}
        <div className="flex-1 flex flex-col items-center justify-center gap-5 max-w-2xl mx-auto w-full py-4 min-h-0">
          <div className="w-64 h-64 sm:w-80 sm:h-80 md:w-96 md:h-96 rounded-3xl overflow-hidden bg-[#11192A] border border-slate-800 shadow-2xl flex items-center justify-center shrink-0">
            {activeTrack.artworkUrl ? (
              <img
                src={activeTrack.artworkUrl}
                alt={activeTrack.title}
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_COVER;
                }}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3
                className={`w-24 h-24 text-emerald-400 ${isPlaying ? 'animate-spin' : ''}`}
                style={{ animationDuration: '6s' }}
              />
            )}
          </div>

          <div className="w-full text-center space-y-1 px-2">
            <h2 className="text-xl sm:text-2xl font-bold text-white truncate">{activeTrack.title}</h2>
            <p className="text-sm text-slate-300 truncate">{activeTrack.artist}</p>
            {activeTrack.album && (
              <p className="text-xs text-slate-500 truncate">
                {activeTrack.album}
                {activeTrack.year ? ` · ${activeTrack.year}` : ''}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Progress Bar + Left-Aligned Controls BELOW Info */}
        <div className="max-w-2xl mx-auto w-full space-y-4 pb-2">
          {/* Progress / Seek Bar */}
          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={totalDur}
              step={1}
              value={Math.min(currentTime, totalDur)}
              onChange={(e) => onSeek(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer h-2"
              aria-label="Seek full-length song position"
            />
            <div className="flex justify-between text-xs text-slate-400 font-mono tabular-nums">
              <span>{formatTrackDuration(currentTime)}</span>
              <span>{formatTrackDuration(totalDur)}</span>
            </div>
          </div>

          {/* Playback Controls BELOW Title/Artwork/Progress — Main Audio Controls on LEFT */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onPrev}
                className="w-12 h-12 rounded-2xl bg-[#141E30] hover:bg-slate-700 text-slate-100 flex items-center justify-center cursor-pointer"
                aria-label="Previous song"
              >
                <SkipBack className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="w-14 h-14 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg shadow-emerald-950/60 cursor-pointer"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6 fill-current" />
                ) : (
                  <Play className="w-6 h-6 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="w-12 h-12 rounded-2xl bg-[#141E30] hover:bg-slate-700 text-slate-100 flex items-center justify-center cursor-pointer"
                aria-label="Next song"
              >
                <SkipForward className="w-5 h-5" />
              </button>

              <div className="hidden sm:flex items-center gap-2 pl-2">
                <button
                  type="button"
                  onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
                  className="text-slate-300 hover:text-white cursor-pointer"
                  aria-label="Toggle mute"
                >
                  {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  className="w-24 accent-emerald-500 cursor-pointer"
                  aria-label="Volume"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleFavorite}
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center cursor-pointer ${
                  isLiked
                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                    : 'bg-[#141E30] border-slate-700 text-slate-300'
                }`}
                aria-label="Like song"
              >
                <Heart className={`w-5 h-5 ${isLiked ? 'fill-rose-400' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onMinimizeFullscreen}
                className="min-h-[48px] px-3.5 rounded-2xl bg-[#141E30] border border-slate-700 hover:border-emerald-500/50 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-4 h-4 text-emerald-400" />
                <span>Small</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Compact Floating Background Mini-Player when user switches to Live Match or Movies
  if (!isOnMusicTab) {
    if (isMini) {
      return (
        <div className="fixed bottom-[72px] lg:bottom-4 left-3 z-30 rounded-full bg-[#0F192D]/95 backdrop-blur-md border border-emerald-500/50 shadow-2xl pl-1.5 pr-1.5 py-1 flex items-center gap-1.5 max-w-[250px]">
          <button
            type="button"
            onClick={() => onSetMini(false)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
            title="Expand mini music player"
          >
            <img
              src={activeTrack.artworkUrl || FALLBACK_COVER}
              alt={activeTrack.title}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_COVER;
              }}
              referrerPolicy="no-referrer"
              className={`w-8 h-8 rounded-full object-cover shrink-0 border border-emerald-400/50 ${
                isPlaying ? 'animate-spin' : ''
              }`}
              style={{ animationDuration: '8s' }}
            />
            <span className="text-[11px] font-bold text-white truncate">{activeTrack.title}</span>
          </button>
          <button
            type="button"
            onClick={onTogglePlayPause}
            className="w-7 h-7 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer"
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
            onClick={() => onSetMini(false)}
            className="w-6 h-6 rounded-full bg-[#1B2944] text-emerald-300 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Expand player"
            title="Expand"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onDismissPlayer}
            className="w-6 h-6 rounded-full hover:bg-rose-500/25 text-slate-400 hover:text-rose-300 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Stop and close player"
            title="Close"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      );
    }

    return (
      <div
        className="fixed bottom-[70px] lg:bottom-4 left-3 right-3 lg:left-auto lg:right-5 lg:w-[400px] z-30 rounded-2xl bg-[#111B2E]/95 backdrop-blur-md border border-slate-700/90 shadow-2xl p-2.5 space-y-2 transition-transform duration-150"
        style={{
          transform: swipeX > 0 ? `translateX(${swipeX}px)` : undefined,
          opacity: swipeX > 0 ? Math.max(0.25, 1 - swipeX / 260) : 1,
        }}
        onTouchStart={(e) => handleSwipeStart(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => handleSwipeMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={() => handleSwipeEnd(onDismissPlayer)}
      >
        {/* Top Row: Cover Artwork + Song Info (Clickable to return to Music tab) */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMusicTab}
            className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <img
              src={activeTrack.artworkUrl || FALLBACK_COVER}
              alt={activeTrack.title}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_COVER;
              }}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover shrink-0 bg-[#09111E]"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{activeTrack.title}</p>
              <p className="text-[11px] text-slate-400 truncate tabular-nums">
                {activeTrack.artist} · {formatTrackDuration(currentTime)} / {formatTrackDuration(totalDur)}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onSetMini(true)}
            className="h-8 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
            aria-label="Shrink to mini button"
            title="Mini"
          >
            <Minimize2 className="w-3 h-3" />
            <span>Mini</span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${Math.min(100, (currentTime / totalDur) * 100)}%` }}
          />
        </div>

        {/* Bottom Row: Playback Controls BELOW Title/Progress — Main Audio Controls on LEFT */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onPrev}
              className="w-9 h-9 rounded-xl bg-[#18253C] hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              aria-label="Previous song"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlayPause}
              className="w-10 h-9 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center cursor-pointer"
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
              className="w-9 h-9 rounded-xl bg-[#18253C] hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              aria-label="Next song"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenFullscreen}
              className="w-9 h-9 rounded-xl bg-[#18253C] hover:bg-slate-700 text-emerald-300 flex items-center justify-center cursor-pointer"
              aria-label="Expand full screen"
              title="Full Screen Artwork"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onDismissPlayer}
              className="w-9 h-9 rounded-xl hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
              aria-label="Dismiss player"
              title="Stop & Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
