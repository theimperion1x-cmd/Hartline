import { User } from 'firebase/auth';
import {
  Check,
  Reply,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { formatCompactNumber, formatRelativeDate } from '../lib/format';
import {
  addComment,
  deleteComment,
  deleteVideo,
  fetchChannelById,
  fetchComments,
  fetchUserReaction,
  toggleVideoReaction,
} from '../services/hartlineService';
import {
  Channel,
  CreatorNotificationPreference,
  ReactionType,
  VALIDATION_LIMITS,
  VideoComment,
  VideoItem,
} from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { SubscribeButton } from './SubscribeButton';
import { VideoCard } from './VideoCard';
import { VideoPlayer } from './VideoPlayer';

interface WatchViewProps {
  video: VideoItem;
  upNextVideos: VideoItem[];
  currentUser: User | null;
  subscribedChannelIds: Set<string>;
  subscriptionPreferences: Record<string, CreatorNotificationPreference>;
  initialReaction?: ReactionType | null;
  likedVideoIds?: Set<string>;
  dislikedVideoIds?: Set<string>;
  onSelectVideo: (video: VideoItem) => void;
  onReactVideo?: (video: VideoItem, type: ReactionType) => void;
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
  initialTimeSec?: number;
  initialAutoPlay?: boolean;
  onMinimize?: (currentTimeSec: number, isPlaying: boolean) => void;
  onPlaybackStateChange?: (currentTimeSec: number, isPlaying: boolean) => void;
  onVideoUpdated: (updated: VideoItem) => void;
  onVideoDeleted: (videoId: string) => void;
  onRecordView: (video: VideoItem) => void;
  onWatchProgress?: (video: VideoItem, watchedSec: number, durationSec: number) => void;
  onReactionChanged?: (videoId: string, reaction: ReactionType | null) => void;
  onShowNotice?: (message: string) => void;
  onPromptSignIn: () => void;
}

export function WatchView({
  video,
  upNextVideos,
  currentUser,
  subscribedChannelIds,
  subscriptionPreferences,
  initialReaction = null,
  likedVideoIds,
  dislikedVideoIds,
  onSelectVideo,
  onReactVideo,
  onToggleSubscribe,
  onChangeSubscriptionPreference,
  initialTimeSec = 0,
  initialAutoPlay = true,
  onMinimize,
  onPlaybackStateChange,
  onVideoUpdated,
  onVideoDeleted,
  onRecordView,
  onWatchProgress,
  onReactionChanged,
  onShowNotice,
  onPromptSignIn,
}: WatchViewProps) {
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  const [theaterMode, setTheaterMode] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [channelInfo, setChannelInfo] = useState<Channel | null>(null);
  const [reaction, setReaction] = useState<ReactionType | null>(initialReaction);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{
    parentCommentId: string;
    authorId: string;
    authorName: string;
  } | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [deletingVideo, setDeletingVideo] = useState(false);

  const isSubscribed = subscribedChannelIds.has(video.channelId);
  const creatorPref = subscriptionPreferences[video.channelId] || 'personalized';
  const isOwnVideo = currentUser?.uid === video.channelId;

  useEffect(() => {
    let active = true;
    setDescExpanded(false);
    setReaction(initialReaction ?? null);
    setComments([]);
    setReplyTarget(null);

    fetchChannelById(video.channelId)
      .then((ch) => {
        if (active) setChannelInfo(ch);
      })
      .catch(() => {});

    setLoadingComments(true);
    fetchComments(video.id)
      .then((list) => {
        if (active) setComments(list);
      })
      .finally(() => {
        if (active) setLoadingComments(false);
      });

    if (currentUser) {
      fetchUserReaction(video.id, currentUser.uid)
        .then((r) => {
          if (active) {
            setReaction(r);
            onReactionChanged?.(video.id, r);
          }
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [video.id, video.channelId, currentUser]);

  const handleReact = async (type: ReactionType) => {
    if (!currentUser) {
      onPromptSignIn();
      return;
    }
    if (actionBusy) return;

    const prevReaction = reaction;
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

    setActionBusy(true);
    setReaction(nextReaction);
    onReactionChanged?.(video.id, nextReaction);
    onVideoUpdated({
      ...video,
      likesCount: Math.max(0, video.likesCount + likesDelta),
      dislikesCount: Math.max(0, video.dislikesCount + dislikesDelta),
    });

    try {
      const res = await toggleVideoReaction(video, currentUser, type);
      setReaction(res.reaction);
      onReactionChanged?.(video.id, res.reaction);
      onVideoUpdated({
        ...video,
        likesCount: Math.max(0, video.likesCount + res.likesDelta),
        dislikesCount: Math.max(0, video.dislikesCount + res.dislikesDelta),
      });
    } catch (err) {
      setReaction(prevReaction);
      onReactionChanged?.(video.id, prevReaction);
      onVideoUpdated(video);
      onShowNotice?.(
        err instanceof Error ? err.message : 'Unable to update reaction. Please try again.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    if (!currentUser) {
      onPromptSignIn();
      return;
    }

    setSubmittingComment(true);
    try {
      const created = await addComment(
        video,
        currentUser,
        trimmed,
        replyTarget || undefined
      );
      setComments((prev) => [created, ...prev]);
      setCommentText('');
      setReplyTarget(null);
      onVideoUpdated({
        ...video,
        commentsCount: video.commentsCount + 1,
      });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    await deleteComment(video, commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
    onVideoUpdated({
      ...video,
      commentsCount: Math.max(0, video.commentsCount - 1),
    });
  };

  const handleDeleteOwnVideo = async () => {
    if (!isOwnVideo || deletingVideo) return;
    setDeletingVideo(true);
    try {
      await deleteVideo(video);
      onVideoDeleted(video.id);
    } finally {
      setDeletingVideo(false);
    }
  };

  const handleShare = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#watch=${encodeURIComponent(video.id)}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 2000);
  };

  const subscriberCount = channelInfo?.subscriberCount ?? 0;
  const targetChannel = {
    id: video.channelId,
    displayName: video.channelName,
    handle: video.channelHandle,
    avatarUrl: video.channelAvatar,
  };

  const infoAndComments = (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-white leading-snug text-balance">
          {video.title}
        </h1>

        <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Channel Identity + Subscribe & Notification Bell */}
          <div className="flex items-center justify-between sm:justify-start gap-3 min-w-0 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <ChannelAvatar name={video.channelName} src={video.channelAvatar} size="md" />
              <div className="min-w-0">
                <p className="font-semibold text-sm sm:text-base text-neutral-900 dark:text-white truncate">
                  {video.channelName}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
                  {video.channelHandle} · {formatCompactNumber(subscriberCount)} subscribers
                </p>
              </div>
            </div>

            {isOwnVideo ? (
              <span className="h-9 px-3.5 rounded-full bg-neutral-100 dark:bg-white/[0.08] border border-neutral-200 dark:border-white/[0.08] text-xs font-medium text-neutral-600 dark:text-neutral-300 inline-flex items-center">
                Your channel
              </span>
            ) : (
              <SubscribeButton
                isSubscribed={isSubscribed}
                preference={creatorPref}
                onToggleSubscribe={async () => {
                  await onToggleSubscribe(targetChannel);
                  const fresh = await fetchChannelById(video.channelId).catch(() => null);
                  if (fresh) setChannelInfo(fresh);
                }}
                onChangePreference={(pref) =>
                  onChangeSubscriptionPreference(targetChannel, pref)
                }
              />
            )}
          </div>

          {/* Video Actions */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
            <div className="inline-flex items-center rounded-full bg-neutral-100 dark:bg-white/[0.08] border border-neutral-200 dark:border-white/[0.06] overflow-hidden shrink-0">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleReact('like')}
                aria-label={reaction === 'like' ? 'Unlike video' : 'Like video'}
                aria-pressed={reaction === 'like'}
                className={`h-9 px-3.5 flex items-center gap-1.5 text-xs font-semibold transition-colors tabular-nums disabled:opacity-60 ${
                  reaction === 'like'
                    ? 'text-rose-600 dark:text-rose-400 bg-rose-500/15'
                    : 'text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-white/[0.06]'
                }`}
              >
                <ThumbsUp className={`w-4 h-4 ${reaction === 'like' ? 'fill-current' : ''}`} />
                <span>{formatCompactNumber(video.likesCount)}</span>
              </button>
              <span className="w-px h-5 bg-neutral-300 dark:bg-white/[0.12]" />
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleReact('dislike')}
                aria-label={reaction === 'dislike' ? 'Remove dislike' : 'Dislike video'}
                aria-pressed={reaction === 'dislike'}
                className={`h-9 px-3.5 flex items-center gap-1.5 text-xs font-semibold transition-colors tabular-nums disabled:opacity-60 ${
                  reaction === 'dislike'
                    ? 'text-rose-600 dark:text-rose-400 bg-rose-500/15'
                    : 'text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-white/[0.06]'
                }`}
              >
                <ThumbsDown className={`w-4 h-4 ${reaction === 'dislike' ? 'fill-current' : ''}`} />
                {video.dislikesCount > 0 && (
                  <span>{formatCompactNumber(video.dislikesCount)}</span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleShare}
              className="h-9 px-3.5 rounded-full bg-neutral-100 dark:bg-white/[0.08] border border-neutral-200 dark:border-white/[0.06] text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-white/[0.14] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {copiedShare ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>{copiedShare ? 'Copied' : 'Share'}</span>
            </button>

            {isOwnVideo && (
              <button
                type="button"
                onClick={handleDeleteOwnVideo}
                disabled={deletingVideo}
                className="h-9 px-3.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingVideo ? 'Deleting...' : 'Delete'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Description Box */}
      <div className="rounded-xl bg-neutral-100 dark:bg-[#151820] border border-neutral-200 dark:border-white/[0.07] p-3.5 sm:p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 tabular-nums">
          <span>{video.viewsCount.toLocaleString()} views</span>
          <span aria-hidden="true">·</span>
          <span>{formatRelativeDate(video.createdAt)}</span>
          <span aria-hidden="true">·</span>
          <span>{video.category}</span>
        </div>

        <p
          className={`text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-line leading-relaxed ${
            descExpanded ? '' : 'line-clamp-3'
          }`}
        >
          {video.description || 'No description provided for this video.'}
        </p>

        {(video.description?.length || 0) > 140 && (
          <button
            type="button"
            onClick={() => setDescExpanded((prev) => !prev)}
            className="text-xs font-semibold text-neutral-900 dark:text-white hover:underline"
          >
            {descExpanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>

      {/* Comments Section */}
      <section className="pt-1 space-y-4">
        <h2 className="font-display text-base sm:text-lg font-bold text-neutral-900 dark:text-white tabular-nums">
          {Math.max(video.commentsCount, comments.length)} Comments
        </h2>

        {currentUser ? (
          <form onSubmit={handleCommentSubmit} className="space-y-2">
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

            <div className="flex items-start gap-3">
              <ChannelAvatar
                name={currentUser.displayName || 'Viewer'}
                src={currentUser.photoURL || ''}
                size="md"
              />
              <div className="flex-1 space-y-2">
                <input
                  ref={commentInputRef}
                  type="text"
                  value={commentText}
                  maxLength={VALIDATION_LIMITS.MAX_COMMENT_LENGTH}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={
                    replyTarget ? `Reply to ${replyTarget.authorName}...` : 'Add a comment...'
                  }
                  className="w-full bg-transparent border-b border-neutral-300 dark:border-white/[0.15] focus:border-rose-500 pb-2 text-sm text-neutral-900 dark:text-white placeholder:text-neutral-500 focus:outline-none transition-colors"
                />
                {(commentText.trim().length > 0 || replyTarget) && (
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCommentText('');
                        setReplyTarget(null);
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingComment || !commentText.trim()}
                      className="px-4 py-1.5 rounded-full text-xs font-semibold bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white transition-colors"
                    >
                      {submittingComment ? 'Posting...' : replyTarget ? 'Reply' : 'Comment'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 dark:border-white/[0.08] p-3.5 sm:p-4">
            <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
              Sign in with Google to comment, react, and subscribe.
            </p>
            <button
              type="button"
              onClick={onPromptSignIn}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>
        )}

        {loadingComments ? (
          <div className="space-y-4">
            {[1, 2].map((i) => (
              <div key={i} className="flex gap-3 animate-pulse">
                <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-white/[0.08]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-36 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                  <div className="h-4 w-3/4 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                </div>
              </div>
            ))}
          </div>
        ) : comments.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            No comments yet. Be the first to comment.
          </p>
        ) : (
          <div className="space-y-4">
            {comments.map((comment) => {
              const canDelete =
                currentUser?.uid === comment.authorId ||
                currentUser?.uid === video.channelId;

              return (
                <div key={comment.id} className="flex items-start gap-3 group">
                  <ChannelAvatar
                    name={comment.authorName}
                    src={comment.authorAvatar}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-neutral-900 dark:text-white">
                        {comment.authorName}
                      </span>
                      <span className="text-neutral-500 dark:text-neutral-400 tabular-nums">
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
                        onClick={() => {
                          setReplyTarget({
                            parentCommentId: comment.id,
                            authorId: comment.authorId,
                            authorName: comment.authorName,
                          });
                          commentInputRef.current?.focus();
                        }}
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
                      className="p-2 rounded-md text-neutral-400 hover:text-rose-500 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );

  const upNextSidebar = (
    <aside className="space-y-3">
      <h2 className="font-display text-sm font-bold text-neutral-900 dark:text-white">
        Up Next
      </h2>
      {upNextVideos.length === 0 ? (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          Upload more videos to build your Up Next queue.
        </p>
      ) : (
        <div className="space-y-3.5">
          {upNextVideos.map((item) => (
            <VideoCard
              key={item.id}
              video={item}
              layout="compact"
              userReaction={
                likedVideoIds?.has(item.id)
                  ? 'like'
                  : dislikedVideoIds?.has(item.id)
                  ? 'dislike'
                  : null
              }
              onSelectVideo={onSelectVideo}
              onReact={onReactVideo}
            />
          ))}
        </div>
      )}
    </aside>
  );

  if (theaterMode) {
    return (
      <div className="w-full">
        <div className="w-full bg-black">
          <VideoPlayer
            video={video}
            theaterMode={true}
            initialTimeSec={initialTimeSec}
            initialAutoPlay={initialAutoPlay}
            onToggleTheater={() => setTheaterMode(false)}
            onMinimize={onMinimize}
            onPlaybackStateChange={onPlaybackStateChange}
            onPlaybackStarted={() => onRecordView(video)}
            onWatchProgress={(watched, dur) => onWatchProgress?.(video, watched, dur)}
          />
        </div>
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-8">
          {infoAndComments}
          {upNextSidebar}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-0 sm:py-5 grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 xl:gap-8">
      <div className="min-w-0 space-y-4">
        <div className="-mx-4 sm:mx-0">
          <VideoPlayer
            video={video}
            theaterMode={false}
            initialTimeSec={initialTimeSec}
            initialAutoPlay={initialAutoPlay}
            onToggleTheater={() => setTheaterMode(true)}
            onMinimize={onMinimize}
            onPlaybackStateChange={onPlaybackStateChange}
            onPlaybackStarted={() => onRecordView(video)}
            onWatchProgress={(watched, dur) => onWatchProgress?.(video, watched, dur)}
          />
        </div>
        {infoAndComments}
      </div>
      {upNextSidebar}
    </div>
  );
}
