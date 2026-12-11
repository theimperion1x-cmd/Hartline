import {
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MouseEvent, TouchEvent, useCallback, useEffect, useRef, useState } from 'react';
import { formatDuration } from '../lib/format';
import { VideoItem } from '../types/hartline';

interface VideoPlayerProps {
  video: VideoItem;
  theaterMode: boolean;
  initialTimeSec?: number;
  initialAutoPlay?: boolean;
  onToggleTheater: () => void;
  onMinimize?: (currentTimeSec: number, isPlaying: boolean) => void;
  onPlaybackStateChange?: (currentTimeSec: number, isPlaying: boolean) => void;
  onPlaybackStarted?: () => void;
  onWatchProgress?: (watchedSec: number, durationSec: number) => void;
  onEndedNext?: () => void;
}

const SPEEDS = [0.5, 1, 1.25, 1.5, 2];

interface SeekIndicatorState {
  side: 'left' | 'right';
  seconds: number;
  pulseKey: number;
}

export function VideoPlayer({
  video,
  theaterMode,
  initialTimeSec = 0,
  initialAutoPlay = true,
  onToggleTheater,
  onMinimize,
  onPlaybackStateChange,
  onPlaybackStarted,
  onWatchProgress,
  onEndedNext,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewReportedRef = useRef(false);
  const lastProgressReportRef = useRef(0);
  const initialSeekPendingRef = useRef(initialTimeSec > 0 ? initialTimeSec : 0);

  const [isPlaying, setIsPlaying] = useState(initialAutoPlay);
  const [currentTime, setCurrentTime] = useState(initialTimeSec > 0 ? initialTimeSec : 0);
  const [duration, setDuration] = useState(video.durationSec || 0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [seekIndicator, setSeekIndicator] = useState<SeekIndicatorState | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const seekIndicatorTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' }>({ time: 0, side: 'left' });
  const lastTouchTimeRef = useRef(0);

  useEffect(() => {
    viewReportedRef.current = false;
    lastProgressReportRef.current = 0;
    const startSec = initialTimeSec > 0 ? initialTimeSec : 0;
    initialSeekPendingRef.current = startSec;
    setCurrentTime(startSec);
    setDuration(video.durationSec || 0);
    setIsPlaying(initialAutoPlay);
    setVideoError(null);
    setShowControls(true);
    setSeekIndicator(null);

    if (videoRef.current) {
      videoRef.current.currentTime = startSec;
      videoRef.current.playbackRate = playbackRate;
      if (initialAutoPlay) {
        videoRef.current.play().catch(() => {
          setIsPlaying(false);
        });
      } else {
        videoRef.current.pause();
      }
    }
  }, [video.id, video.videoUrl, video.durationSec]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (seekIndicatorTimerRef.current) window.clearTimeout(seekIndicatorTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isPlaying && currentTime >= 1 && !viewReportedRef.current) {
      viewReportedRef.current = true;
      onPlaybackStarted?.();
    }
  }, [isPlaying, currentTime, onPlaybackStarted]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const scheduleControlsAutoHide = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setShowControls(false);
    }, 2800);
  }, []);

  const bumpControls = useCallback(() => {
    setShowControls(true);
    scheduleControlsAutoHide();
  }, [scheduleControlsAutoHide]);

  const toggleControlsVisibility = useCallback(() => {
    setShowControls((prev) => {
      const next = !prev;
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (next) {
        hideTimerRef.current = window.setTimeout(() => {
          setShowControls(false);
        }, 2800);
      }
      return next;
    });
  }, []);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play()
        .then(() => {
          setIsPlaying(true);
          scheduleControlsAutoHide();
        })
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
      setShowControls(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    }
  }, [scheduleControlsAutoHide]);

  const triggerSeekIndicator = useCallback((side: 'left' | 'right', stepSeconds = 10) => {
    setSeekIndicator((prev) => {
      const sameSide = prev && prev.side === side;
      return {
        side,
        seconds: sameSide ? prev.seconds + stepSeconds : stepSeconds,
        pulseKey: Date.now(),
      };
    });
    if (seekIndicatorTimerRef.current) {
      window.clearTimeout(seekIndicatorTimerRef.current);
    }
    seekIndicatorTimerRef.current = window.setTimeout(() => {
      setSeekIndicator(null);
    }, 700);
  }, []);

  const seekBy = useCallback(
    (delta: number, showRipple = true) => {
      const el = videoRef.current;
      if (!el) return;
      const maxDuration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const nextTime = Math.max(0, Math.min(maxDuration || 0, el.currentTime + delta));
      el.currentTime = nextTime;
      setCurrentTime(nextTime);
      if (showRipple) {
        triggerSeekIndicator(delta < 0 ? 'left' : 'right', Math.abs(delta));
      }
    },
    [duration, triggerSeekIndicator]
  );

  const handleStageTap = useCallback(
    (clientX: number) => {
      if (videoError) return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const side: 'left' | 'right' = clientX - rect.left < rect.width / 2 ? 'left' : 'right';
      const now = Date.now();
      const elapsed = now - lastTapRef.current.time;

      if (elapsed > 0 && elapsed < 280 && lastTapRef.current.side === side) {
        // Double-tap / consecutive seek tap
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = { time: now, side };
        seekBy(side === 'left' ? -10 : 10, true);
      } else {
        // Potential single tap: wait brief window to avoid single/double-tap conflict
        lastTapRef.current = { time: now, side };
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
        }
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          toggleControlsVisibility();
        }, 260);
      }
    },
    [videoError, seekBy, toggleControlsVisibility]
  );

  const handleStageTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    lastTouchTimeRef.current = Date.now();
    const touch = e.changedTouches[0];
    if (!touch) return;
    handleStageTap(touch.clientX);
  };

  const handleStageClick = (e: MouseEvent<HTMLDivElement>) => {
    // Ignore synthetic click immediately after touch on mobile devices
    if (Date.now() - lastTouchTimeRef.current < 500) {
      return;
    }
    handleStageTap(e.clientX);
  };

  const seekTo = (targetSec: number) => {
    const maxDur = Math.max(1, duration);
    const clamped = Math.max(0, Math.min(maxDur, targetSec));
    setCurrentTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  }, []);

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    setIsMuted(val === 0);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
  };

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playbackRate);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setPlaybackRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const togglePip = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await el.requestPictureInPicture();
      }
    } catch {
      // ignore unsupported PiP
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'j' || e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-10, true);
      } else if (e.key.toLowerCase() === 'l' || e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(10, true);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        onToggleTheater();
      } else if (e.key.toLowerCase() === 'i' && onMinimize) {
        e.preventDefault();
        const el = videoRef.current;
        onMinimize(el ? el.currentTime : currentTime, el ? !el.paused : isPlaying);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, seekBy, toggleMute, toggleFullscreen, onToggleTheater, onMinimize, currentTime, isPlaying]);

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpControls}
      onMouseLeave={() => isPlaying && setShowControls(false)}
      className={`relative w-full bg-black overflow-hidden select-none group ${
        theaterMode
          ? 'h-[62vh] min-h-[260px] max-h-[760px] rounded-none'
          : 'aspect-video rounded-none sm:rounded-xl'
      }`}
    >
      <video
        ref={videoRef}
        src={video.videoUrl}
        poster={video.thumbnailUrl}
        playsInline
        onPlay={() => {
          setIsPlaying(true);
          onPlaybackStateChange?.(videoRef.current?.currentTime ?? currentTime, true);
        }}
        onPause={() => {
          setIsPlaying(false);
          onPlaybackStateChange?.(videoRef.current?.currentTime ?? currentTime, false);
        }}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
          if (initialSeekPendingRef.current > 0) {
            const target = Math.min(
              Number.isFinite(el.duration) && el.duration > 0
                ? el.duration
                : initialSeekPendingRef.current,
              initialSeekPendingRef.current
            );
            el.currentTime = target;
            setCurrentTime(target);
            initialSeekPendingRef.current = 0;
          }
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          const t = el.currentTime;
          setCurrentTime(t);
          onPlaybackStateChange?.(t, !el.paused);
          const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
          if (t - lastProgressReportRef.current >= 3) {
            lastProgressReportRef.current = t;
            onWatchProgress?.(t, dur);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setShowControls(true);
          const dur = Number.isFinite(videoRef.current?.duration || 0)
            ? videoRef.current!.duration
            : duration;
          if (dur > 0) {
            onWatchProgress?.(dur, dur);
          }
          onEndedNext?.();
        }}
        onError={() => {
          setVideoError('Unable to stream this video URL. Check the Cloudinary media URL.');
          setIsPlaying(false);
        }}
        className="w-full h-full object-contain bg-black"
      />

      {/* Interactive Single-Tap / Double-Tap Gesture Layer */}
      {!videoError && (
        <div
          onClick={handleStageClick}
          onTouchEnd={handleStageTouchEnd}
          role="presentation"
          className="absolute inset-x-0 top-0 bottom-16 z-10 cursor-pointer"
        />
      )}

      {/* Animated Double-Tap Seek Overlay Indicators */}
      {seekIndicator && seekIndicator.side === 'left' && (
        <div
          key={`seek-left-${seekIndicator.pulseKey}`}
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 z-20 flex items-center justify-center bg-gradient-to-r from-white/20 via-white/10 to-transparent rounded-r-[48%] animate-in fade-in duration-150"
        >
          <div className="flex flex-col items-center gap-1.5 text-white drop-shadow-md">
            <div className="w-12 h-12 rounded-full bg-black/55 flex items-center justify-center">
              <ChevronsLeft className="w-6 h-6 animate-pulse" />
            </div>
            <span className="text-xs font-semibold tracking-tight tabular-nums">
              -{seekIndicator.seconds} seconds
            </span>
          </div>
        </div>
      )}

      {seekIndicator && seekIndicator.side === 'right' && (
        <div
          key={`seek-right-${seekIndicator.pulseKey}`}
          className="pointer-events-none absolute inset-y-0 right-0 w-1/2 z-20 flex items-center justify-center bg-gradient-to-l from-white/20 via-white/10 to-transparent rounded-l-[48%] animate-in fade-in duration-150"
        >
          <div className="flex flex-col items-center gap-1.5 text-white drop-shadow-md">
            <div className="w-12 h-12 rounded-full bg-black/55 flex items-center justify-center">
              <ChevronsRight className="w-6 h-6 animate-pulse" />
            </div>
            <span className="text-xs font-semibold tracking-tight tabular-nums">
              +{seekIndicator.seconds} seconds
            </span>
          </div>
        </div>
      )}

      {videoError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
          <p className="text-sm font-medium text-rose-300 max-w-md">{videoError}</p>
        </div>
      )}

      {/* Top-Left Minimize to Floating Mini Player */}
      {onMinimize && !videoError && (showControls || !isPlaying) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const el = videoRef.current;
            onMinimize(el ? el.currentTime : currentTime, el ? !el.paused : isPlaying);
          }}
          onTouchEnd={(e) => e.stopPropagation()}
          aria-label="Minimize to floating mini player"
          title="Minimize player (i)"
          className="absolute top-3 left-3 z-30 min-w-[40px] min-h-[40px] rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      )}

      {/* Center Play / Pause Button when Controls Visible or Paused */}
      {!videoError && (showControls || !isPlaying) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
          className="absolute inset-0 m-auto z-20 w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-black/60 hover:bg-rose-600 text-white flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {isPlaying ? (
            <Pause className="w-7 h-7 fill-current" />
          ) : (
            <Play className="w-7 h-7 fill-current ml-0.5" />
          )}
        </button>
      )}

      {/* Bottom Controls Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/90 via-black/65 to-transparent pt-8 pb-2.5 px-3 sm:px-4 transition-opacity duration-200 ${
          showControls || !isPlaying ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="relative flex items-center h-4 mb-1">
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={0.1}
            value={currentTime}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="Seek video timeline"
            className="w-full h-1.5 accent-rose-600 cursor-pointer bg-white/25 rounded-full"
          />
        </div>

        <div className="flex items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md hover:bg-white/15 transition-colors"
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10, true)}
              aria-label="Rewind 10 seconds"
              className="min-w-[36px] min-h-[36px] p-1.5 rounded-md hover:bg-white/15 transition-colors inline-flex items-center justify-center"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(10, true)}
              aria-label="Forward 10 seconds"
              className="min-w-[36px] min-h-[36px] p-1.5 rounded-md hover:bg-white/15 transition-colors inline-flex items-center justify-center"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md hover:bg-white/15 transition-colors"
              >
                {isMuted || volume === 0 ? (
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
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="w-16 hidden md:block accent-white cursor-pointer h-1"
              />
            </div>

            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-white/90">
              {formatDuration(currentTime)} <span className="text-white/50">/</span>{' '}
              {formatDuration(duration)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={cycleSpeed}
              title="Playback speed"
              className="px-2 py-1 rounded-md text-xs font-mono font-medium hover:bg-white/15 transition-colors tabular-nums"
            >
              {playbackRate}x
            </button>

            <button
              type="button"
              onClick={togglePip}
              aria-label="Picture in Picture"
              className="p-1.5 rounded-md hover:bg-white/15 transition-colors hidden sm:inline-flex"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleTheater}
              aria-label="Theater mode"
              className={`p-1.5 rounded-md hover:bg-white/15 transition-colors hidden lg:inline-flex ${
                theaterMode ? 'text-rose-400' : ''
              }`}
            >
              <RectangleHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md hover:bg-white/15 transition-colors"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
