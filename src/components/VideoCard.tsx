import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { formatCompactNumber, formatDuration, formatRelativeDate } from '../lib/format';
import { ReactionType, VideoItem } from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { MediaImage } from './MediaImage';

interface VideoCardProps {
  video: VideoItem;
  layout?: 'grid' | 'compact';
  userReaction?: ReactionType | null;
  onSelectVideo: (video: VideoItem) => void;
  onReact?: (video: VideoItem, type: ReactionType) => void;
}

export function VideoCard({
  video,
  layout = 'grid',
  userReaction = null,
  onSelectVideo,
  onReact,
}: VideoCardProps) {
  if (layout === 'compact') {
    return (
      <article className="group flex gap-3 items-start rounded-lg p-1.5 -m-1.5 hover:bg-neutral-100 dark:hover:bg-white/[0.04] transition-colors duration-150">
        <button
          type="button"
          onClick={() => onSelectVideo(video)}
          className="relative w-36 sm:w-40 aspect-video shrink-0 rounded-lg overflow-hidden bg-neutral-200 dark:bg-[#161920] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <MediaImage
            src={video.thumbnailUrl}
            alt={video.title}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />
          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono font-medium text-white tabular-nums">
            {formatDuration(video.durationSec)}
          </span>
        </button>

        <div className="min-w-0 flex-1 py-0.5">
          <button
            type="button"
            onClick={() => onSelectVideo(video)}
            className="text-left block w-full focus-visible:outline-none"
          >
            <h3 className="text-sm font-semibold leading-snug text-neutral-900 dark:text-neutral-100 line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
              {video.title}
            </h3>
          </button>

          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 truncate">
            {video.channelName}
          </p>

          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            <span>{formatCompactNumber(video.viewsCount)} views</span>
            <span aria-hidden="true">·</span>
            <span>{formatRelativeDate(video.createdAt)}</span>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col">
      <div className="relative aspect-video w-[calc(100%+2rem)] -mx-4 sm:w-full sm:mx-0 sm:rounded-xl overflow-hidden bg-neutral-200 dark:bg-[#161920] sm:border sm:border-neutral-200/70 sm:dark:border-white/[0.06]">
        <button
          type="button"
          onClick={() => onSelectVideo(video)}
          className="w-full h-full block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <MediaImage
            src={video.thumbnailUrl}
            alt={video.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
          />
        </button>

        <span className="pointer-events-none absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono font-medium text-white tabular-nums">
          {formatDuration(video.durationSec)}
        </span>
      </div>

      <div className="mt-3 flex gap-3 items-start">
        <button
          type="button"
          onClick={() => onSelectVideo(video)}
          aria-label={`Watch ${video.title}`}
          className="shrink-0 mt-0.5 focus-visible:outline-none rounded-full"
        >
          <ChannelAvatar name={video.channelName} src={video.channelAvatar} size="md" />
        </button>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onSelectVideo(video)}
            className="text-left block w-full focus-visible:outline-none"
          >
            <h3 className="text-[15px] font-semibold leading-snug text-neutral-900 dark:text-neutral-100 line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
              {video.title}
            </h3>

            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              <span className="text-neutral-700 dark:text-neutral-300 font-medium truncate max-w-[160px]">
                {video.channelName}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatCompactNumber(video.viewsCount)} views</span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeDate(video.createdAt)}</span>
            </div>
          </button>

          {onReact && (
            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onReact(video, 'like');
                }}
                aria-label={userReaction === 'like' ? 'Unlike video' : 'Like video'}
                aria-pressed={userReaction === 'like'}
                className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  userReaction === 'like'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-white/[0.12]'
                }`}
              >
                <ThumbsUp
                  className={`w-3.5 h-3.5 ${userReaction === 'like' ? 'fill-current' : ''}`}
                />
                <span>{formatCompactNumber(video.likesCount)}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onReact(video, 'dislike');
                }}
                aria-label={userReaction === 'dislike' ? 'Remove dislike' : 'Dislike video'}
                aria-pressed={userReaction === 'dislike'}
                className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  userReaction === 'dislike'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-white/[0.12]'
                }`}
              >
                <ThumbsDown
                  className={`w-3.5 h-3.5 ${userReaction === 'dislike' ? 'fill-current' : ''}`}
                />
                {video.dislikesCount > 0 && (
                  <span>{formatCompactNumber(video.dislikesCount)}</span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
