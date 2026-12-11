import { Clapperboard, Compass, Home, PlusCircle, TvMinimalPlay, User as UserIcon } from 'lucide-react';
import { AppRoute } from '../types/hartline';

interface BottomNavProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenUpload: () => void;
}

export function BottomNav({ activeRoute, onNavigate, onOpenUpload }: BottomNavProps) {
  const isHomeActive = activeRoute === 'home' || activeRoute === 'watch';

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden h-14 bg-white/95 dark:bg-[#0B0C0F]/95 backdrop-blur-md border-t border-neutral-200 dark:border-white/[0.08] grid grid-cols-5 items-center px-1"
    >
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
          isHomeActive
            ? 'text-neutral-900 dark:text-white font-semibold'
            : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
        }`}
      >
        <Home className={`w-5 h-5 ${isHomeActive ? 'text-rose-500' : ''}`} />
        <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">Home</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('shorts')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
          activeRoute === 'shorts'
            ? 'text-neutral-900 dark:text-white font-semibold'
            : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
        }`}
      >
        <Clapperboard className={`w-5 h-5 ${activeRoute === 'shorts' ? 'text-rose-500' : ''}`} />
        <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">Shorts</span>
      </button>

      <button
        type="button"
        onClick={onOpenUpload}
        aria-label="Upload video"
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-neutral-900 dark:text-white"
      >
        <PlusCircle className="w-7 h-7 text-rose-500" />
        <span className="text-[10px] leading-none tracking-tight font-medium whitespace-nowrap">
          Upload
        </span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('subscriptions')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
          activeRoute === 'subscriptions'
            ? 'text-neutral-900 dark:text-white font-semibold'
            : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
        }`}
      >
        <TvMinimalPlay
          className={`w-5 h-5 ${activeRoute === 'subscriptions' ? 'text-rose-500' : ''}`}
        />
        <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">
          Subscription
        </span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('you')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
          activeRoute === 'you'
            ? 'text-neutral-900 dark:text-white font-semibold'
            : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
        }`}
      >
        <UserIcon className={`w-5 h-5 ${activeRoute === 'you' ? 'text-rose-500' : ''}`} />
        <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">You</span>
      </button>
    </nav>
  );
}

export { Compass };
