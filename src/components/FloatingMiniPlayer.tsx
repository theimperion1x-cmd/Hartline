import { Maximize2, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDuration } from '../lib/format';
import { VideoItem } from '../types/hartline';

interface FloatingMiniPlayerProps {
  video: VideoItem;
  initialTimeSec: number;
  initialPlaying: boolean;
  hiddenForModal?: boolean;
  onExpand: (currentTimeSec: number, isPlaying: boolean) => void;
  onClose: () => void;
  onWatchProgress?: (watchedSec: number, durationSec: number) => void;
}

export function FloatingMiniPlayer({
  video,
  initialTimeSec,
  initialPlaying,
  hiddenForModal = false,
  onExpand,
  onClose,
  onWatchProgress,
}: FloatingMiniPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const initialSeekRef = useRef(initialTimeSec > 0 ? initialTimeSec : 0);
  const lastProgressReportRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(initialPlaying);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialTimeSec > 0 ? initialTimeSec : 0);
  const [duration, setDuration] = useState(video.durationSec || 0);

  useEffect(() => {
    const startSec = initialTimeSec > 0 ? initialTimeSec : 0;
    initialSeekRef.current = startSec;
    lastProgressReportRef.current = startSec;
    setCurrentTime(startSec);
    setDuration(video.durationSec || 0);
    setIsPlaying(initialPlaying);

    const el = videoRef.current;
    if (!el) return;
    el.currentTime = startSec;
    if (initialPlaying && !hiddenForModal) {
      el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  }, [video.id, video.videoUrl, video.durationSec, initialTimeSec, initialPlaying]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (hiddenForModal && !el.paused) {
      el.pause();
      setIsPlaying(false);
    }
  }, [hiddenForModal]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  };

  const handleExpand = () => {
    const el = videoRef.current;
    const t = el ? el.currentTime : currentTime;
    const playing = el ? !el.paused : isPlaying;
    onExpand(t, playing);
  };

  const progressRatio =
    duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  if (hiddenForModal) {
    return null;
  }

  return (
    <aside
      aria-label="Floating mini player"
      className="fixed z-40 bottom-16 inset-x-2 lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-[360px] rounded-xl overflow-hidden bg-white dark:bg-[#151820] border border-neutral-200 dark:border-white/[0.12] shadow-2xl flex flex-row lg:flex-col h-16 lg:h-auto"
    >
      {/* Video Preview Stage (Single Element Shared Across Mobile & Desktop) */}
      <div
        onClick={handleExpand}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleExpand();
          }
        }}
        aria-label={`Expand ${video.title}`}
        className="relative w-28 h-16 lg:w-full lg:h-auto lg:aspect-video bg-black shrink-0 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
      >
        <video
          ref={videoRef}
          src={video.videoUrl}
          poster={video.thumbnailUrl}
          playsInline
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration(el.duration);
            }
            if (initialSeekRef.current > 0) {
              const clamped = Math.min(
                Number.isFinite(el.duration) && el.duration > 0
                  ? el.duration
                  : initialSeekRef.current,
                initialSeekRef.current
              );
              el.currentTime = clamped;
              setCurrentTime(clamped);
              initialSeekRef.current = 0;
            }
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const t = el.currentTime;
            setCurrentTime(t);
            const dur =
              Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
            if (t - lastProgressReportRef.current >= 3) {
              lastProgressReportRef.current = t;
              onWatchProgress?.(t, dur);
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            if (duration > 0) {
              onWatchProgress?.(duration, duration);
            }
          }}
          className="w-full h-full object-contain bg-black"
        />

        {/* Desktop Hover Overlay Controls */}
        <div className="hidden lg:flex absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 flex-col justify-between p-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleMute();
              }}
              aria-label={isMuted ? 'Unmute mini player' : 'Mute mini player'}
              className="w-8 h-8 rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleExpand();
                }}
                aria-label="Expand video"
                title="Expand to Watch View"
                className="w-8 h-8 rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="Close mini player"
                title="Close mini player"
                className="w-8 h-8 rounded-lg bg-black/60 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center pb-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="w-11 h-11 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>
          </div>

          <div className="flex items-center justify-end">
            <span className="px-1.5 py-0.5 rounded bg-black/75 text-[11px] font-mono tabular-nums text-white">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </div>
        </div>

        {/* Bottom Progress Indicator */}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20 pointer-events-none">
          <div
            className="h-full bg-rose-600 origin-left transition-transform duration-150"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>
      </div>

      {/* Title, Channel & Action Controls */}
      <div className="flex-1 min-w-0 px-3 py-2 lg:py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleExpand}
          className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-md"
        >
          <p className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white truncate">
            {video.title}
          </p>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate tabular-nums">
            {video.channelName} · {formatDuration(currentTime)}
          </p>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="min-w-[44px] min-h-[44px] lg:min-w-[36px] lg:min-h-[36px] rounded-lg text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 lg:w-4 lg:h-4 fill-current" />
            ) : (
              <Play className="w-5 h-5 lg:w-4 lg:h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleExpand}
            aria-label="Expand to full player"
            title="Expand"
            className="hidden sm:inline-flex lg:hidden min-w-[44px] min-h-[44px] rounded-lg text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] items-center justify-center transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close floating mini player"
            title="Close"
            className="min-w-[44px] min-h-[44px] lg:min-w-[36px] lg:min-h-[36px] rounded-lg text-neutral-600 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5 lg:w-4 lg:h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
