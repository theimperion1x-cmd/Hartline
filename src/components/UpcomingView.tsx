import { Clock, Home, TvMinimalPlay, User as UserIcon } from 'lucide-react';

interface UpcomingViewProps {
  section: 'subscriptions' | 'you';
  onBackHome: () => void;
}

const SECTION_COPY = {
  subscriptions: {
    title: 'Subscriptions',
    description: 'Dedicated creator subscription feeds and channel alerts are upcoming. Browse all live uploads on Home in the meantime.',
    icon: TvMinimalPlay,
  },
  you: {
    title: 'You',
    description: 'Your personal library, watch history, and creator dashboard are upcoming. Use Home and Upload to stream real videos now.',
    icon: UserIcon,
  },
} as const;

export function UpcomingView({ section, onBackHome }: UpcomingViewProps) {
  const info = SECTION_COPY[section];
  const Icon = info.icon;

  return (
    <div className="max-w-lg mx-auto px-5 py-16 sm:py-24 text-center space-y-5">
      <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-[#151820] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto">
        <Icon className="w-7 h-7 text-rose-500" />
      </div>

      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-rose-500 font-semibold">
          <Clock className="w-3.5 h-3.5" />
          <span>Upcoming</span>
        </div>
        <h1 className="font-display text-2xl font-bold text-neutral-900 dark:text-white">
          {info.title} is coming soon
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
          {info.description}
        </p>
      </div>

      <button
        type="button"
        onClick={onBackHome}
        className="h-11 px-5 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
      >
        <Home className="w-4 h-4" />
        <span>Go to Home</span>
      </button>
    </div>
  );
}
