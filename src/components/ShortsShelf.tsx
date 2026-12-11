import { ArrowRight, ChevronLeft, ChevronRight, Clapperboard } from 'lucide-react';
import { useRef } from 'react';
import { formatCompactNumber, formatDuration } from '../lib/format';
import { VideoItem } from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { MediaImage } from './MediaImage';

interface ShortsShelfProps {
  title?: string;
  shorts: VideoItem[];
  onSelectShort: (video: VideoItem) => void;
  onSeeAll: () => void;
}

export function ShortsShelfSkeleton() {
  return (
    <section className="py-5 border-y border-neutral-200 dark:border-white/[0.08] space-y-4">
      <div className="flex items-center justify-between">
        <div className="h-5 w-28 rounded bg-neutral-200 dark:bg-white/[0.08] animate-pulse" />
        <div className="h-8 w-20 rounded-lg bg-neutral-200 dark:bg-white/[0.08] animate-pulse" />
      </div>
      <div className="flex gap-3.5 overflow-hidden lg:grid lg:grid-cols-5 lg:gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="w-[154px] sm:w-[180px] lg:w-auto shrink-0 space-y-2.5 animate-pulse">
            <div className="aspect-[9/16] rounded-xl bg-neutral-200 dark:bg-white/[0.06]" />
            <div className="flex gap-2.5">
              <div className="w-7 h-7 rounded-full bg-neutral-200 dark:bg-white/[0.06] shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-4/5 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-white/[0.06]" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ShortsShelf({
  title = 'Shorts',
  shorts,
  onSelectShort,
  onSeeAll,
}: ShortsShelfProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  if (shorts.length === 0) return null;

  const visibleShorts = shorts.slice(0, 5);

  const scrollShelf = (direction: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = Math.max(240, Math.round(el.clientWidth * 0.7));
    el.scrollBy({
      left: direction === 'right' ? distance : -distance,
      behavior: 'smooth',
    });
  };

  return (
    <section
      aria-label={title}
      className="py-5 border-y border-neutral-200 dark:border-white/[0.08] space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Clapperboard className="w-5 h-5 text-rose-500 shrink-0" />
          <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-neutral-900 dark:text-white truncate">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:flex lg:hidden items-center gap-1 mr-1">
            <button
              type="button"
              onClick={() => scrollShelf('left')}
              aria-label="Scroll Shorts left"
              className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-white/[0.08] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-white/[0.14] flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollShelf('right')}
              aria-label="Scroll Shorts right"
              className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-white/[0.08] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-white/[0.14] flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onSeeAll}
            className="min-h-[40px] px-3 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>See All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-5 lg:gap-4 lg:overflow-visible"
      >
        {visibleShorts.map((short) => (
          <article
            key={short.id}
            className="group w-[154px] sm:w-[184px] lg:w-auto shrink-0 snap-start flex flex-col"
          >
            <button
              type="button"
              onClick={() => onSelectShort(short)}
              className="relative aspect-[9/16] w-full rounded-xl overflow-hidden bg-neutral-900 border border-neutral-200/70 dark:border-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 text-left"
            >
              <MediaImage
                src={short.thumbnailUrl}
                alt={short.title}
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
              <span className="pointer-events-none absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[11px] font-mono font-medium text-white tabular-nums">
                {formatDuration(short.durationSec)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectShort(short)}
              className="mt-2.5 flex items-start gap-2.5 text-left w-full focus-visible:outline-none"
            >
              <div className="shrink-0 mt-0.5">
                <ChannelAvatar name={short.channelName} src={short.channelAvatar} size="sm" />
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="text-[13px] sm:text-sm font-semibold leading-snug text-neutral-900 dark:text-neutral-100 line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                  {short.title}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                  <span className="truncate max-w-[110px] font-medium text-neutral-700 dark:text-neutral-300">
                    {short.channelName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">
                    {formatCompactNumber(short.viewsCount)} views
                  </span>
                </div>
              </div>
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
