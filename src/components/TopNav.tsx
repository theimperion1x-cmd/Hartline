import { User } from 'firebase/auth';
import {
  ArrowLeft,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppNotification, Channel } from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { NotificationCenter } from './NotificationCenter';

interface TopNavProps {
  user: User | null;
  channel: Channel | null;
  searchQuery: string;
  theme: 'dark' | 'light';
  notifications: AppNotification[];
  loadingNotifications: boolean;
  hasMoreNotifications: boolean;
  onLoadMoreNotifications: () => void;
  onSelectVideoById: (videoId: string) => void;
  onShowNotice: (msg: string) => void;
  onSearchChange: (q: string) => void;
  onToggleSidebar: () => void;
  onNavigateHome: () => void;
  onOpenUpload: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onToggleTheme: () => void;
}

export function TopNav({
  user,
  channel,
  searchQuery,
  theme,
  notifications,
  loadingNotifications,
  hasMoreNotifications,
  onLoadMoreNotifications,
  onSelectVideoById,
  onShowNotice,
  onSearchChange,
  onToggleSidebar,
  onNavigateHome,
  onOpenUpload,
  onSignIn,
  onSignOut,
  onToggleTheme,
}: TopNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.key === '/' &&
        target?.tagName !== 'INPUT' &&
        target?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        if (window.innerWidth < 640) {
          setMobileSearchOpen(true);
          window.setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
        } else {
          searchInputRef.current?.focus();
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  if (mobileSearchOpen) {
    return (
      <header className="sticky top-0 z-40 h-13 sm:h-14 bg-white/95 dark:bg-[#0B0C0F]/95 backdrop-blur-md border-b border-neutral-200 dark:border-white/[0.08] px-2.5 flex items-center gap-2 sm:hidden">
        <button
          type="button"
          onClick={() => setMobileSearchOpen(false)}
          aria-label="Close search"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="relative flex-1 flex items-center">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 pointer-events-none" />
          <input
            ref={mobileSearchInputRef}
            type="search"
            autoFocus
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search HARTLINE"
            aria-label="Search videos"
            className="w-full h-10 pl-9 pr-9 rounded-full bg-neutral-100 dark:bg-[#161920] border border-neutral-200 dark:border-white/[0.08] text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-rose-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 p-1.5 rounded-full text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 h-13 sm:h-14 bg-white/95 dark:bg-[#0B0C0F]/95 backdrop-blur-md border-b border-neutral-200 dark:border-white/[0.08] px-3 sm:px-5 flex items-center justify-between gap-3 sm:gap-4">
      {/* Left: Desktop Sidebar Toggle + Brand */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation sidebar"
          className="hidden lg:inline-flex p-2 rounded-lg text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onNavigateHome}
          className="min-h-[44px] flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-md px-1"
        >
          <span className="w-7 h-5 rounded-md bg-rose-600 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-white" aria-hidden="true">
              <path d="M8 5.5v13l10-6.5-10-6.5z" />
            </svg>
          </span>
          <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-neutral-900 dark:text-white">
            HARTLINE
          </span>
        </button>
      </div>

      {/* Center: Desktop/Tablet Search */}
      <div className="hidden sm:block flex-1 max-w-xl mx-auto">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search videos, channels, topics"
            aria-label="Search videos"
            className="w-full h-9 pl-10 pr-9 rounded-full bg-neutral-100 dark:bg-[#161920] border border-neutral-200 dark:border-white/[0.08] text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-rose-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 p-1 rounded-full text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Mobile Search + Notification Bell + Theme + Upload + Profile */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          aria-label="Open search"
          className="sm:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
        >
          <Search className="w-5 h-5" />
        </button>

        <NotificationCenter
          user={user}
          notifications={notifications}
          loading={loadingNotifications}
          hasMore={hasMoreNotifications}
          onLoadMore={onLoadMoreNotifications}
          onSelectVideoById={onSelectVideoById}
          onPromptSignIn={onSignIn}
          onShowNotice={onShowNotice}
        />

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:p-2 flex items-center justify-center rounded-lg text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-neutral-100 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.14] text-neutral-900 dark:text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4 text-rose-500" />
          <span>Upload</span>
        </button>

        {user ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Open account menu"
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <ChannelAvatar
                name={channel?.displayName || user.displayName || 'Creator'}
                src={channel?.avatarUrl || user.photoURL || ''}
                size="md"
              />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl bg-white dark:bg-[#151820] border border-neutral-200 dark:border-white/[0.1] shadow-xl py-2 z-50">
                <div className="px-4 py-2.5 border-b border-neutral-200 dark:border-white/[0.08]">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                    {channel?.displayName || user.displayName}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                    {user.email}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-rose-600 dark:text-rose-400 hover:bg-neutral-100 dark:hover:bg-white/[0.06] flex items-center gap-3"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="h-9 px-3.5 sm:px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            Sign In
          </button>
        )}
      </div>
    </header>
  );
}
