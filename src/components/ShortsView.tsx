import { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  CloudUpload,
  Heart,
  Home,
  MessageSquare,
  Play,
  Reply,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FormEvent, MouseEvent, TouchEvent, useCallback, useEffect, useRef, useState } from 'react';
import { formatCompactNumber, formatDuration, formatRelativeDate } from '../lib/format';
import {
  addComment,
  deleteComment,
  deleteVideo,
  ensureShortDoubleTapLike,
  fetchComments,
  fetchUserReaction,
  toggleVideoReaction,
} from '../services/hartlineService';
import {
  CreatorNotificationPreference,
  ReactionType,
  VALIDATION_LIMITS,
  VideoComment,
  VideoItem,
} from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { SubscribeButton } from './SubscribeButton';

interface ShortsViewProps {
  shorts: VideoItem[];
  loading: boolean;
  initialShortId: string | null;
  currentUser: User | null;
  subscribedChannelIds: Set<string>;
  subscriptionPreferences: Record<string, CreatorNotificationPreference>;
  likedVideoIds?: Set<string>;
  dislikedVideoIds?: Set<string>;
  onToggleSubscribe: (channel: {
    id: string;
    displayName: string;
    handle: string;
    avatarUrl?: string;
  }) => Promise<void>;
  onChangeSubscriptionPreference: (
    channel: {
      id: string;
      displayName: string;
      handle: string;
      avatarUrl?: string;
    },
    preference: CreatorNotificationPreference
  ) => Promise<void>;
  onVideoUpdated: (updated: VideoItem) => void;
  onVideoDeleted: (videoId: string) => void;
  onRecordView: (video: VideoItem) => void;
  onWatchProgress?: (video: VideoItem, watchedSec: number, durationSec: number) => void;
  onReactionChanged?: (videoId: string, reaction: ReactionType | null) => void;
  onShowNotice?: (message: string) => void;
  onPromptSignIn: () => void;
  onOpenUpload: () => void;
  onBackHome: () => void;
}

interface ShortSlideProps {
  video: VideoItem;
  isActive: boolean;
  isMuted: boolean;
  isSubscribed: boolean;
  notificationPreference: CreatorNotificationPreference;
  isOwnVideo: boolean;
  reaction: ReactionType | null;
  copiedShare: boolean;
  deletingVideo: boolean;
  onToggleMute: () => void;
  onReact: (video: VideoItem, type: ReactionType) => void;
  onDoubleTapLike: (video: VideoItem) => void;
  onOpenComments: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
  onDelete: (video: VideoItem) => void;
  onToggleSubscribe: (video: VideoItem) => Promise<void>;
  onChangePreference: (video: VideoItem, pref: CreatorNotificationPreference) => Promise<void>;
  onRecordView: (video: VideoItem) => void;
  onWatchProgress?: (video: VideoItem, watchedSec: number, durationSec: number) => void;
}

function ShortSlide({
  video,
  isActive,
  isMuted,
  isSubscribed,
  notificationPreference,
  isOwnVideo,
  reaction,
  copiedShare,
  deletingVideo,
  onToggleMute,
  onReact,
  onDoubleTapLike,
  onOpenComments,
  onShare,
  onDelete,
  onToggleSubscribe,
  onChangePreference,
  onRecordView,
  onWatchProgress,
}: ShortSlideProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewReportedRef = useRef(false);
  const lastProgressRef = useRef(0);
  const lastTapTimeRef = useRef(0);
  const lastTouchTimeRef = useRef(0);
  const lastDoubleTapHandledRef = useRef(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const heartTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [heartBurstKey, setHeartBurstKey] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (heartTimerRef.current) window.clearTimeout(heartTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (isActive) {
      viewReportedRef.current = false;
      lastProgressRef.current = 0;
      el.currentTime = 0;
      el.muted = isMuted;
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          el.muted = true;
          el.play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        });
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [isActive, video.id]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const togglePlay = useCallback(() => {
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
  }, []);

  const triggerHeartBurst = useCallback(() => {
    setHeartBurstKey(Date.now());
    if (heartTimerRef.current) window.clearTimeout(heartTimerRef.current);
    heartTimerRef.current = window.setTimeout(() => {
      setHeartBurstKey(null);
    }, 800);
  }, []);

  const handleStageTap = useCallback(() => {
    if (videoError) return;
    const now = Date.now();
    const elapsed = now - lastTapTimeRef.current;

    if (elapsed > 0 && elapsed < 350) {
      // Double-tap anywhere on the Short to like
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = 0;
      lastDoubleTapHandledRef.current = now;
      triggerHeartBurst();
      onDoubleTapLike(video);
    } else {
      lastTapTimeRef.current = now;
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }
      singleTapTimerRef.current = window.setTimeout(() => {
        singleTapTimerRef.current = null;
        togglePlay();
      }, 290);
    }
  }, [videoError, triggerHeartBurst, onDoubleTapLike, video, togglePlay]);

  const handleStageTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleStageTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-no-stage-tap="true"]')) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.changedTouches[0];
    if (touch && touchStartRef.current) {
      const dx = Math.abs(touch.clientX - touchStartRef.current.x);
      const dy = Math.abs(touch.clientY - touchStartRef.current.y);
      touchStartRef.current = null;
      if (dx > 12 || dy > 12) {
        // Ignore vertical swipes / drags
        return;
      }
    }
    lastTouchTimeRef.current = Date.now();
    handleStageTap();
  };

  const handleStageClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-no-stage-tap="true"]')) return;
    if (Date.now() - lastTouchTimeRef.current < 550) return;
    handleStageTap();
  };

  const handleStageDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (videoError) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-no-stage-tap="true"]')) return;
    const now = Date.now();
    if (now - lastTouchTimeRef.current < 650) return;
    if (now - lastDoubleTapHandledRef.current < 260) return;
    if (singleTapTimerRef.current) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    lastTapTimeRef.current = 0;
    lastDoubleTapHandledRef.current = now;
    triggerHeartBurst();
    onDoubleTapLike(video);
  };

  const actionRailButtons = (
    <>
      <button
        type="button"
        onClick={() => onReact(video, 'like')}
        aria-label={reaction === 'like' ? 'Unlike short' : 'Like short'}
        aria-pressed={reaction === 'like'}
        className="flex flex-col items-center gap-1 group"
      >
        <span
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
            reaction === 'like'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
              : 'bg-black/55 lg:bg-neutral-200 lg:dark:bg-white/[0.1] text-white lg:text-neutral-900 lg:dark:text-white hover:bg-black/75 lg:hover:bg-neutral-300 lg:dark:hover:bg-white/[0.18]'
          }`}
        >
          <ThumbsUp className={`w-5 h-5 ${reaction === 'like' ? 'fill-current' : ''}`} />
        </span>
        <span className="text-[11px] font-semibold tabular-nums text-white lg:text-neutral-800 lg:dark:text-neutral-200 drop-shadow-sm lg:drop-shadow-none">
          {formatCompactNumber(video.likesCount)}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onReact(video, 'dislike')}
        aria-label={reaction === 'dislike' ? 'Remove dislike' : 'Dislike short'}
        aria-pressed={reaction === 'dislike'}
        className="flex flex-col items-center gap-1 group"
      >
        <span
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
            reaction === 'dislike'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
              : 'bg-black/55 lg:bg-neutral-200 lg:dark:bg-white/[0.1] text-white lg:text-neutral-900 lg:dark:text-white hover:bg-black/75 lg:hover:bg-neutral-300 lg:dark:hover:bg-white/[0.18]'
          }`}
        >
          <ThumbsDown className={`w-5 h-5 ${reaction === 'dislike' ? 'fill-current' : ''}`} />
        </span>
        <span className="text-[11px] font-semibold tabular-nums text-white lg:text-neutral-700 lg:dark:text-neutral-300 drop-shadow-sm lg:drop-shadow-none">
          {video.dislikesCount > 0
            ? formatCompactNumber(video.dislikesCount)
            : reaction === 'dislike'
            ? 'Disliked'
            : 'Dislike'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onOpenComments(video)}
        aria-label="Open comments"
        className="flex flex-col items-center gap-1 group"
      >
        <span className="w-11 h-11 rounded-full bg-black/55 lg:bg-neutral-200 lg:dark:bg-white/[0.1] text-white lg:text-neutral-900 lg:dark:text-white hover:bg-black/75 lg:hover:bg-neutral-300 lg:dark:hover:bg-white/[0.18] flex items-center justify-center transition-colors">
          <MessageSquare className="w-5 h-5" />
        </span>
        <span className="text-[11px] font-semibold tabular-nums text-white lg:text-neutral-800 lg:dark:text-neutral-200 drop-shadow-sm lg:drop-shadow-none">
          {formatCompactNumber(video.commentsCount)}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onShare(video)}
        aria-label="Share short"
        className="flex flex-col items-center gap-1 group"
      >
        <span className="w-11 h-11 rounded-full bg-black/55 lg:bg-neutral-200 lg:dark:bg-white/[0.1] text-white lg:text-neutral-900 lg:dark:text-white hover:bg-black/75 lg:hover:bg-neutral-300 lg:dark:hover:bg-white/[0.18] flex items-center justify-center transition-colors">
          {copiedShare ? (
            <Check className="w-5 h-5 text-emerald-400 lg:text-emerald-500" />
          ) : (
            <Share2 className="w-5 h-5" />
          )}
        </span>
        <span className="text-[11px] font-medium text-white lg:text-neutral-700 lg:dark:text-neutral-300 drop-shadow-sm lg:drop-shadow-none">
          {copiedShare ? 'Copied' : 'Share'}
        </span>
      </button>

      {isOwnVideo && (
        <button
          type="button"
          onClick={() => onDelete(video)}
          disabled={deletingVideo}
          aria-label="Delete short"
          className="flex flex-col items-center gap-1 group disabled:opacity-50"
        >
          <span className="w-11 h-11 rounded-full bg-rose-600/80 text-white hover:bg-rose-600 flex items-center justify-center transition-colors">
            <Trash2 className="w-5 h-5" />
          </span>
          <span className="text-[11px] font-medium text-white lg:text-rose-500 drop-shadow-sm lg:drop-shadow-none">
            Delete
          </span>
        </button>
      )}
    </>
  );

  return (
    <div className="h-full w-full snap-start snap-always flex items-center justify-center lg:py-4 lg:px-4">
      <div className="relative h-full w-full lg:w-auto lg:flex lg:items-end lg:gap-4">
        {/* 9:16 Vertical Stage */}
        <div
          onClick={handleStageClick}
          onDoubleClick={handleStageDoubleClick}
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
          className="relative w-full h-full lg:w-[400px] xl:w-[430px] lg:max-h-[calc(100vh-5.5rem)] lg:aspect-[9/16] bg-black lg:rounded-2xl overflow-hidden lg:border lg:border-neutral-200 lg:dark:border-white/[0.1] lg:shadow-2xl select-none"
        >
          <video
            ref={videoRef}
            src={video.videoUrl}
            poster={video.thumbnailUrl}
            loop
            playsInline
            muted={isMuted}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              const dur =
                Number.isFinite(el.duration) && el.duration > 0 ? el.duration : video.durationSec;
              if (dur > 0) {
                setProgressPct(Math.min(100, (el.currentTime / dur) * 100));
              }
              if (el.currentTime >= 1 && !viewReportedRef.current) {
                viewReportedRef.current = true;
                onRecordView(video);
              }
              if (
                el.currentTime - lastProgressRef.current >= 2 ||
                (dur > 0 && el.currentTime >= dur - 0.5 && lastProgressRef.current < dur - 0.5)
              ) {
                lastProgressRef.current = el.currentTime;
                onWatchProgress?.(video, el.currentTime, dur || 1);
              }
            }}
            onError={() => {
              setVideoError(true);
              setIsPlaying(false);
            }}
            className="w-full h-full object-contain bg-black cursor-pointer"
          />

          {videoError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-6 text-center">
              <p className="text-sm font-medium text-rose-300">
                Unable to play this Short video URL.
              </p>
            </div>
          )}

          {/* Double-Tap Heart Animation Overlay */}
          {heartBurstKey && (
            <div
              key={heartBurstKey}
              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
            >
              <div className="relative flex items-center justify-center">
                <span className="absolute w-28 h-28 rounded-full bg-rose-500/30 animate-ping" />
                <div className="relative w-24 h-24 rounded-full bg-black/35 backdrop-blur-xs flex items-center justify-center shadow-2xl scale-110 transition-transform duration-200">
                  <Heart className="w-14 h-14 text-rose-500 fill-rose-500 drop-shadow-lg" />
                </div>
              </div>
            </div>
          )}

          {/* Top Controls Overlay */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
            <span className="px-2.5 py-1 rounded-md bg-black/55 backdrop-blur-xs text-[11px] font-mono font-medium text-white tabular-nums">
              {formatDuration(video.durationSec)}
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute short' : 'Mute short'}
              className="pointer-events-auto min-w-[44px] min-h-[44px] rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-xs text-white flex items-center justify-center transition-colors"
            >
              {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>

          {/* Center Tap-to-Play Overlay when Paused */}
          {!isPlaying && !videoError && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label="Play short"
              className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/60 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
            >
              <Play className="w-7 h-7 fill-current ml-0.5" />
            </button>
          )}

          {/* Bottom Scrim Metadata + Mobile Action Rail */}
          <div
            data-no-stage-tap="true"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-16 pb-4 px-4 flex items-end justify-between gap-3"
          >
            <div className="min-w-0 flex-1 space-y-2 text-white">
              <div className="flex items-center flex-wrap gap-2 min-w-0">
                <ChannelAvatar name={video.channelName} src={video.channelAvatar} size="sm" />
                <span className="text-sm font-semibold truncate">{video.channelHandle}</span>
                {isOwnVideo ? (
                  <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-medium text-white/90">
                    Your channel
                  </span>
                ) : (
                  <SubscribeButton
                    isSubscribed={isSubscribed}
                    preference={notificationPreference}
                    variant="overlay"
                    onToggleSubscribe={() => onToggleSubscribe(video)}
                    onChangePreference={(pref) => onChangePreference(video, pref)}
                  />
                )}
              </div>

              <h2 className="text-sm sm:text-[15px] font-semibold leading-snug line-clamp-2 text-white">
                {video.title}
              </h2>

              <div className="flex items-center gap-1.5 text-xs text-white/80 tabular-nums">
                <span>{formatCompactNumber(video.viewsCount)} views</span>
                <span aria-hidden="true">·</span>
                <span>{video.category}</span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeDate(video.createdAt)}</span>
              </div>
            </div>

            {/* Mobile Right-Side Action Rail */}
            <div className="flex flex-col items-center gap-3.5 lg:hidden shrink-0">
              {actionRailButtons}
            </div>
          </div>

          {/* Playback Progress Bar */}
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
            <div
              className="h-full bg-rose-500 transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Desktop Right-Side Action Rail */}
        <div className="hidden lg:flex flex-col items-center gap-4 pb-2 shrink-0">
          {actionRailButtons}
        </div>
      </div>
    </div>
  );
}

export function ShortsView({
  shorts,
  loading,
  initialShortId,
  currentUser,
  subscribedChannelIds,
  subscriptionPreferences,
  likedVideoIds,
  dislikedVideoIds,
  onToggleSubscribe,
  onChangeSubscriptionPreference,
  onVideoUpdated,
  onVideoDeleted,
  onRecordView,
  onWatchProgress,
  onReactionChanged,
  onShowNotice,
  onPromptSignIn,
  onOpenUpload,
  onBackHome,
}: ShortsViewProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [reactions, setReactions] = useState<Record<string, ReactionType | null>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyReactionId, setBusyReactionId] = useState<string | null>(null);

  const [commentDrawerVideo, setCommentDrawerVideo] = useState<VideoItem | null>(null);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{
    parentCommentId: string;
    authorId: string;
    authorName: string;
  } | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  const activeShort = shorts[activeIndex] || null;

  useEffect(() => {
    if (!initialShortId || shorts.length === 0) return;
    const idx = shorts.findIndex((s) => s.id === initialShortId);
    if (idx >= 0) {
      setActiveIndex(idx);
      const targetEl = slideRefs.current.get(shorts[idx].id);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'auto' });
      }
    }
  }, [initialShortId, shorts.length]);

  useEffect(() => {
    if (activeIndex >= shorts.length && shorts.length > 0) {
      setActiveIndex(shorts.length - 1);
    }
  }, [shorts.length, activeIndex]);

  useEffect(() => {
    const container = scrollerRef.current;
    if (!container || shorts.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idxAttr = entry.target.getAttribute('data-short-index');
            if (idxAttr !== null) {
              const parsed = Number(idxAttr);
              if (!Number.isNaN(parsed)) {
                setActiveIndex(parsed);
              }
            }
          }
        }
      },
      { root: container, threshold: 0.6 }
    );

    shorts.forEach((s) => {
      const node = slideRefs.current.get(s.id);
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [shorts]);

  useEffect(() => {
    if (!activeShort || !currentUser) return;
    let active = true;
    fetchUserReaction(activeShort.id, currentUser.uid)
      .then((res) => {
        if (active) {
          setReactions((prev) => ({ ...prev, [activeShort.id]: res }));
          onReactionChanged?.(activeShort.id, res);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeShort?.id, currentUser]);

  const scrollToIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(shorts.length - 1, nextIdx));
      const target = shorts[clamped];
      if (!target) return;
      const el = slideRefs.current.get(target.id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        setActiveIndex(clamped);
      }
    },
    [shorts]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        commentDrawerVideo ||
        (target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable))
      ) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, scrollToIndex, commentDrawerVideo]);

  const getEffectiveReaction = useCallback(
    (videoId: string): ReactionType | null => {
      if (Object.prototype.hasOwnProperty.call(reactions, videoId)) {
        return reactions[videoId] ?? null;
      }
      if (likedVideoIds?.has(videoId)) return 'like';
      if (dislikedVideoIds?.has(videoId)) return 'dislike';
      return null;
    },
    [reactions, likedVideoIds, dislikedVideoIds]
  );

  const handleReact = async (video: VideoItem, type: ReactionType) => {
    if (!currentUser) {
      onPromptSignIn();
      return;
    }
    if (busyReactionId === video.id) return;

    const prevReaction = getEffectiveReaction(video.id);
    let nextReaction: ReactionType | null = type;
    let likesDelta = 0;
    let dislikesDelta = 0;

    if (prevReaction === type) {
      nextReaction = null;
      if (type === 'like' && video.likesCount > 0) likesDelta = -1;
      if (type === 'dislike' && video.dislikesCount > 0) dislikesDelta = -1;
    } else if (prevReaction === 'like' && type === 'dislike') {
      likesDelta = video.likesCount > 0 ? -1 : 0;
      dislikesDelta = 1;
    } else if (prevReaction === 'dislike' && type === 'like') {
      likesDelta = 1;
      dislikesDelta = video.dislikesCount > 0 ? -1 : 0;
    } else {
      likesDelta = type === 'like' ? 1 : 0;
      dislikesDelta = type === 'dislike' ? 1 : 0;
    }

    setBusyReactionId(video.id);
    setReactions((prev) => ({ ...prev, [video.id]: nextReaction }));
    onReactionChanged?.(video.id, nextReaction);
    onVideoUpdated({
      ...video,
      likesCount: Math.max(0, video.likesCount + likesDelta),
      dislikesCount: Math.max(0, video.dislikesCount + dislikesDelta),
    });

    try {
      const res = await toggleVideoReaction(video, currentUser, type);
      setReactions((prev) => ({ ...prev, [video.id]: res.reaction }));
      onReactionChanged?.(video.id, res.reaction);
      onVideoUpdated({
        ...video,
        likesCount: Math.max(0, video.likesCount + res.likesDelta),
        dislikesCount: Math.max(0, video.dislikesCount + res.dislikesDelta),
      });
    } catch (err) {
      setReactions((prev) => ({ ...prev, [video.id]: prevReaction }));
      onReactionChanged?.(video.id, prevReaction);
      onVideoUpdated(video);
      onShowNotice?.(
        err instanceof Error ? err.message : 'Unable to update reaction. Please try again.'
      );
    } finally {
      setBusyReactionId(null);
    }
  };

  const handleDoubleTapLike = useCallback(
    async (video: VideoItem) => {
      if (!currentUser) {
        onPromptSignIn();
        return;
      }
      const prevReaction = getEffectiveReaction(video.id);
      if (prevReaction === 'like') {
        // Already liked: never unlike on double tap
        return;
      }
      if (busyReactionId === video.id) return;

      const optimisticDislikesDelta =
        prevReaction === 'dislike' && video.dislikesCount > 0 ? -1 : 0;

      setBusyReactionId(video.id);
      setReactions((prev) => ({ ...prev, [video.id]: 'like' }));
      onReactionChanged?.(video.id, 'like');
      onVideoUpdated({
        ...video,
        likesCount: video.likesCount + 1,
        dislikesCount: Math.max(0, video.dislikesCount + optimisticDislikesDelta),
      });

      try {
        const res = await ensureShortDoubleTapLike(video, currentUser);
        setReactions((prev) => ({ ...prev, [video.id]: res.reaction }));
        onReactionChanged?.(video.id, res.reaction);
        onVideoUpdated({
          ...video,
          likesCount: Math.max(0, video.likesCount + res.likesDelta),
          dislikesCount: Math.max(0, video.dislikesCount + res.dislikesDelta),
        });
      } catch (err) {
        setReactions((prev) => ({ ...prev, [video.id]: prevReaction }));
        onReactionChanged?.(video.id, prevReaction);
        onVideoUpdated(video);
        onShowNotice?.(
          err instanceof Error ? err.message : 'Unable to like this Short. Please try again.'
        );
      } finally {
        setBusyReactionId(null);
      }
    },
    [
      currentUser,
      getEffectiveReaction,
      busyReactionId,
      onPromptSignIn,
      onReactionChanged,
      onVideoUpdated,
      onShowNotice,
    ]
  );

  const handleOpenComments = async (video: VideoItem) => {
    setCommentDrawerVideo(video);
    setCommentText('');
    setReplyTarget(null);
    setLoadingComments(true);
    try {
      const list = await fetchComments(video.id);
      setComments(list);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentDrawerVideo) return;
    const trimmed = commentText.trim();
    if (!trimmed) return;
    if (!currentUser) {
      onPromptSignIn();
      return;
    }

    setSubmittingComment(true);
    try {
      const created = await addComment(
        commentDrawerVideo,
        currentUser,
        trimmed,
        replyTarget || undefined
      );
      setComments((prev) => [created, ...prev]);
      setCommentText('');
      setReplyTarget(null);
      const updatedVideo = {
        ...commentDrawerVideo,
        commentsCount: commentDrawerVideo.commentsCount + 1,
      };
      setCommentDrawerVideo(updatedVideo);
      onVideoUpdated(updatedVideo);
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!commentDrawerVideo) return;
    await deleteComment(commentDrawerVideo, commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
    const updatedVideo = {
      ...commentDrawerVideo,
      commentsCount: Math.max(0, commentDrawerVideo.commentsCount - 1),
    };
    setCommentDrawerVideo(updatedVideo);
    onVideoUpdated(updatedVideo);
  };

  const handleShare = (video: VideoItem) => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#shorts=${encodeURIComponent(video.id)}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedId(video.id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === video.id ? null : curr));
    }, 2000);
  };

  const handleDelete = async (video: VideoItem) => {
    if (deletingId) return;
    setDeletingId(video.id);
    try {
      await deleteVideo(video);
      onVideoDeleted(video.id);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="h-[calc(100dvh-7rem)] lg:h-[calc(100vh-3.5rem)] flex items-center justify-center p-4">
        <div className="w-full max-w-[400px] aspect-[9/16] max-h-full rounded-2xl bg-neutral-200 dark:bg-white/[0.06] animate-pulse" />
      </div>
    );
  }

  if (shorts.length === 0) {
    return (
      <div className="max-w-lg mx-auto px-5 py-16 sm:py-24 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-[#151820] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto">
          <Clapperboard className="w-7 h-7 text-rose-500" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-neutral-900 dark:text-white text-balance">
            No Shorts uploaded yet
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            Videos shorter than 2 minutes automatically appear here on Shorts. Videos 2 minutes or longer appear on Home.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onOpenUpload}
            className="h-11 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{currentUser ? 'Upload Short (< 2 min)' : 'Sign In & Upload Short'}</span>
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="h-11 px-5 rounded-xl bg-neutral-100 dark:bg-white/[0.08] text-neutral-900 dark:text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-neutral-200 dark:hover:bg-white/[0.14] transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Go to Home</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-[calc(100dvh-7rem)] lg:h-[calc(100vh-3.5rem)] w-full">
      <div
        ref={scrollerRef}
        className="h-full w-full overflow-y-auto snap-y snap-mandatory scroll-smooth"
      >
        {shorts.map((video, idx) => (
          <div
            key={video.id}
            data-short-index={idx}
            ref={(el) => {
              if (el) slideRefs.current.set(video.id, el);
              else slideRefs.current.delete(video.id);
            }}
            className="h-full w-full snap-start snap-always"
          >
            <ShortSlide
              video={video}
              isActive={idx === activeIndex && !commentDrawerVideo}
              isMuted={isMuted}
              isSubscribed={subscribedChannelIds.has(video.channelId)}
              notificationPreference={subscriptionPreferences[video.channelId] || 'personalized'}
              isOwnVideo={currentUser?.uid === video.channelId}
              reaction={getEffectiveReaction(video.id)}
              copiedShare={copiedId === video.id}
              deletingVideo={deletingId === video.id}
              onToggleMute={() => setIsMuted((prev) => !prev)}
              onReact={handleReact}
              onDoubleTapLike={handleDoubleTapLike}
              onOpenComments={handleOpenComments}
              onShare={handleShare}
              onDelete={handleDelete}
              onToggleSubscribe={(v) =>
                onToggleSubscribe({
                  id: v.channelId,
                  displayName: v.channelName,
                  handle: v.channelHandle,
                  avatarUrl: v.channelAvatar,
                })
              }
              onChangePreference={(v, pref) =>
                onChangeSubscriptionPreference(
                  {
                    id: v.channelId,
                    displayName: v.channelName,
                    handle: v.channelHandle,
                    avatarUrl: v.channelAvatar,
                  },
                  pref
                )
              }
              onRecordView={onRecordView}
              onWatchProgress={onWatchProgress}
            />
          </div>
        ))}
      </div>

      {/* Desktop Previous / Next Short Controls */}
      {shorts.length > 1 && (
        <div className="hidden lg:flex flex-col gap-3 fixed right-6 top-1/2 -translate-y-1/2 z-30">
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex - 1)}
            disabled={activeIndex === 0}
            aria-label="Previous short"
            className="w-11 h-11 rounded-full bg-neutral-100 dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.1] text-neutral-800 dark:text-white flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-white/[0.14] disabled:opacity-35 transition-colors shadow-sm"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex + 1)}
            disabled={activeIndex >= shorts.length - 1}
            aria-label="Next short"
            className="w-11 h-11 rounded-full bg-neutral-100 dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.1] text-neutral-800 dark:text-white flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-white/[0.14] disabled:opacity-35 transition-colors shadow-sm"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Real Firestore Comments Drawer / Bottom Sheet */}
      {commentDrawerVideo && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-end bg-black/60 backdrop-blur-xs">
          <div className="w-full sm:w-[420px] h-[75vh] sm:h-full bg-white dark:bg-[#13151B] rounded-t-3xl sm:rounded-none sm:border-l border-neutral-200 dark:border-white/[0.1] flex flex-col shadow-2xl">
            <div className="sm:hidden w-10 h-1.5 bg-neutral-300 dark:bg-neutral-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-white/[0.08] shrink-0">
              <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white tabular-nums">
                Comments · {Math.max(commentDrawerVideo.commentsCount, comments.length)}
              </h3>
              <button
                type="button"
                onClick={() => setCommentDrawerVideo(null)}
                aria-label="Close comments"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {loadingComments ? (
                <div className="space-y-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex gap-3 animate-pulse">
                      <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-white/[0.08]" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 w-28 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                        <div className="h-4 w-3/4 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : comments.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center py-10">
                  No comments yet. Be the first to comment on this Short.
                </p>
              ) : (
                comments.map((comment) => {
                  const canDelete =
                    currentUser?.uid === comment.authorId ||
                    currentUser?.uid === commentDrawerVideo.channelId;

                  return (
                    <div key={comment.id} className="flex items-start gap-3">
                      <ChannelAvatar
                        name={comment.authorName}
                        src={comment.authorAvatar}
                        size="sm"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-neutral-900 dark:text-white truncate">
                            {comment.authorName}
                          </span>
                          <span className="text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                            {formatRelativeDate(comment.createdAt)}
                          </span>
                        </div>
                        {comment.replyToAuthorName && (
                          <p className="text-[11px] font-medium text-rose-500 mt-0.5">
                            Replying to {comment.replyToAuthorName}
                          </p>
                        )}
                        <p className="mt-1 text-sm text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap break-words">
                          {comment.text}
                        </p>
                        {currentUser && (
                          <button
                            type="button"
                            onClick={() =>
                              setReplyTarget({
                                parentCommentId: comment.id,
                                authorId: comment.authorId,
                                authorName: comment.authorName,
                              })
                            }
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                          >
                            <Reply className="w-3.5 h-3.5" />
                            <span>Reply</span>
                          </button>
                        )}
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(comment.id)}
                          aria-label="Delete comment"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-neutral-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-4 border-t border-neutral-200 dark:border-white/[0.08] shrink-0 space-y-2">
              {replyTarget && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-white/[0.06] text-xs">
                  <span className="text-neutral-700 dark:text-neutral-300 truncate">
                    Replying to <strong>{replyTarget.authorName}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    aria-label="Cancel reply"
                    className="p-0.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {currentUser ? (
                <form onSubmit={handleCommentSubmit} className="flex items-center gap-2.5">
                  <input
                    type="text"
                    value={commentText}
                    maxLength={VALIDATION_LIMITS.MAX_COMMENT_LENGTH}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      replyTarget ? `Reply to ${replyTarget.authorName}...` : 'Add a comment...'
                    }
                    className="flex-1 h-11 px-3.5 rounded-xl bg-neutral-100 dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.1] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-500 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    className="h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    {submittingComment ? 'Posting...' : 'Post'}
                  </button>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    Sign in to post a comment.
                  </p>
                  <button
                    type="button"
                    onClick={onPromptSignIn}
                    className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                  >
                    Sign In
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
