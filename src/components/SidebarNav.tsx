import {
  Clapperboard,
  Home,
  PlusCircle,
  TvMinimalPlay,
  User as UserIcon,
} from 'lucide-react';
import { AppRoute } from '../types/hartline';

interface SidebarNavProps {
  activeRoute: AppRoute;
  collapsed: boolean;
  onNavigate: (route: AppRoute) => void;
  onOpenUpload: () => void;
}

const NAV_ITEMS: { route: AppRoute; label: string; icon: typeof Home; upcoming?: boolean }[] = [
  { route: 'home', label: 'Home', icon: Home },
  { route: 'shorts', label: 'Shorts', icon: Clapperboard },
  { route: 'subscriptions', label: 'Subscriptions', icon: TvMinimalPlay },
  { route: 'you', label: 'You', icon: UserIcon },
];

export function SidebarNav({
  activeRoute,
  collapsed,
  onNavigate,
  onOpenUpload,
}: SidebarNavProps) {
  return (
    <aside
      className={`hidden lg:block shrink-0 border-r border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0C0F] sticky top-14 h-[calc(100vh-3.5rem)] transition-all duration-150 ${
        collapsed ? 'w-[76px]' : 'w-[224px]'
      }`}
    >
      <div className="flex flex-col h-full justify-between py-3 px-2.5 overflow-y-auto">
        <div className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              activeRoute === item.route || (item.route === 'home' && activeRoute === 'watch');

            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center justify-between rounded-lg transition-colors whitespace-nowrap ${
                  collapsed
                    ? 'flex-col justify-center py-3 px-1 gap-1 text-[11px]'
                    : 'px-3 py-2.5 text-sm'
                } ${
                  active
                    ? 'bg-neutral-100 dark:bg-white/[0.1] text-neutral-900 dark:text-white font-semibold'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.05] hover:text-neutral-900 dark:hover:text-neutral-100'
                }`}
              >
                <span className={`flex items-center ${collapsed ? 'flex-col gap-1' : 'gap-3.5'}`}>
                  <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-rose-500' : ''}`} />
                  <span className={collapsed ? 'truncate max-w-[64px]' : 'truncate'}>
                    {item.label}
                  </span>
                </span>
                {!collapsed && item.upcoming && (
                  <span className="text-[10px] font-mono text-neutral-400 dark:text-neutral-500">
                    Soon
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-neutral-200 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={onOpenUpload}
              title={collapsed ? 'Upload' : undefined}
              className={`w-full flex items-center rounded-lg transition-colors whitespace-nowrap text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.05] ${
                collapsed
                  ? 'flex-col justify-center py-3 px-1 gap-1 text-[11px]'
                  : 'gap-3.5 px-3 py-2.5 text-sm font-medium'
              }`}
            >
              <PlusCircle className="w-5 h-5 text-rose-500 shrink-0" />
              <span className={collapsed ? 'truncate max-w-[64px]' : 'truncate'}>Upload</span>
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="pt-4 px-3 border-t border-neutral-200 dark:border-white/[0.08] text-[11px] text-neutral-500 space-y-1">
            <p className="font-semibold text-neutral-700 dark:text-neutral-400">HARTLINE</p>
            <p>Firebase · Cloudinary</p>
          </div>
        )}
      </div>
    </aside>
  );
}
