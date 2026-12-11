import { Bell, BellOff, BellRing, Check, ChevronDown, UserMinus } from 'lucide-react';
import { MouseEvent, TouchEvent, useEffect, useRef, useState } from 'react';
import { CreatorNotificationPreference } from '../types/hartline';

interface SubscribeButtonProps {
  isSubscribed: boolean;
  preference: CreatorNotificationPreference;
  busy?: boolean;
  variant?: 'default' | 'overlay';
  onToggleSubscribe: () => Promise<void> | void;
  onChangePreference: (pref: CreatorNotificationPreference) => Promise<void> | void;
}

const PREF_OPTIONS: {
  id: CreatorNotificationPreference;
  label: string;
  description: string;
}[] = [
  {
    id: 'all',
    label: 'All',
    description: 'Every new video, Short & live alert',
  },
  {
    id: 'personalized',
    label: 'Personalized',
    description: 'Uploads matching your interests',
  },
  {
    id: 'none',
    label: 'None',
    description: 'No upload alerts from this creator',
  },
];

export function SubscribeButton({
  isSubscribed,
  preference,
  busy = false,
  variant = 'default',
  onToggleSubscribe,
  onChangePreference,
}: SubscribeButtonProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const [toggling, setToggling] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: globalThis.MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!isSubscribed) {
      setMenuOpen(false);
    }
  }, [isSubscribed]);

  const stopBubble = (e: MouseEvent | TouchEvent) => {
    e.stopPropagation();
  };

  const handleToggle = async (e: MouseEvent) => {
    e.stopPropagation();
    if (busy || toggling) return;
    setToggling(true);
    try {
      await onToggleSubscribe();
    } finally {
      setToggling(false);
    }
  };

  const handleSelectPreference = async (e: MouseEvent, pref: CreatorNotificationPreference) => {
    e.stopPropagation();
    setSavingPref(true);
    try {
      await onChangePreference(pref);
      setMenuOpen(false);
    } finally {
      setSavingPref(false);
    }
  };

  const renderBellIcon = () => {
    if (preference === 'all') {
      return <BellRing className="w-4 h-4 text-rose-500" />;
    }
    if (preference === 'none') {
      return <BellOff className="w-4 h-4 opacity-80" />;
    }
    return <Bell className="w-4 h-4" />;
  };

  const isDisabled = busy || toggling;

  if (!isSubscribed) {
    return (
      <button
        type="button"
        disabled={isDisabled}
        onClick={handleToggle}
        onTouchEnd={stopBubble}
        className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
          variant === 'overlay'
            ? 'bg-white text-neutral-950 hover:bg-neutral-200'
            : 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 hover:opacity-90'
        }`}
      >
        {toggling ? 'Subscribing...' : 'Subscribe'}
      </button>
    );
  }

  const surfaceClasses =
    variant === 'overlay'
      ? 'bg-white/20 text-white hover:bg-white/30 backdrop-blur-xs'
      : 'bg-neutral-200 dark:bg-white/[0.12] text-neutral-900 dark:text-white hover:bg-neutral-300 dark:hover:bg-white/[0.18]';

  return (
    <div
      ref={wrapperRef}
      onClick={stopBubble}
      onTouchEnd={stopBubble}
      className="relative inline-flex items-center gap-1.5 shrink-0"
    >
      <button
        type="button"
        disabled={isDisabled}
        onClick={handleToggle}
        aria-label="Unsubscribe"
        title="Click to unsubscribe"
        className={`h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${surfaceClasses}`}
      >
        {toggling ? 'Updating...' : 'Subscribed'}
      </button>

      <button
        type="button"
        disabled={isDisabled || savingPref}
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen((prev) => !prev);
        }}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Notification preference: ${preference}`}
        title="Notification preferences"
        className={`h-9 px-2.5 rounded-full inline-flex items-center gap-1 transition-colors disabled:opacity-60 ${surfaceClasses}`}
      >
        {renderBellIcon()}
        <ChevronDown className="w-3.5 h-3.5 opacity-75" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className={`absolute ${
            variant === 'overlay' ? 'bottom-full mb-2 left-0' : 'top-full mt-2 right-0 sm:left-0'
          } w-64 rounded-xl bg-white dark:bg-[#151820] border border-neutral-200 dark:border-white/[0.1] shadow-2xl py-1.5 z-50 text-left`}
        >
          <div className="px-3.5 py-2 border-b border-neutral-200 dark:border-white/[0.08]">
            <p className="text-xs font-semibold text-neutral-900 dark:text-white">
              Creator notifications
            </p>
          </div>

          {PREF_OPTIONS.map((opt) => {
            const active = preference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                disabled={savingPref}
                onClick={(e) => void handleSelectPreference(e, opt.id)}
                className="w-full px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-neutral-100 dark:hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="mt-0.5 text-neutral-700 dark:text-neutral-200 shrink-0">
                  {opt.id === 'all' && <BellRing className="w-4 h-4 text-rose-500" />}
                  {opt.id === 'personalized' && <Bell className="w-4 h-4" />}
                  {opt.id === 'none' && <BellOff className="w-4 h-4 text-neutral-400" />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-semibold text-neutral-900 dark:text-white">
                    {opt.label}
                  </span>
                  <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                    {opt.description}
                  </span>
                </span>
                {active && <Check className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />}
              </button>
            );
          })}

          <div className="mt-1 pt-1 border-t border-neutral-200 dark:border-white/[0.08]">
            <button
              type="button"
              role="menuitem"
              disabled={isDisabled}
              onClick={(e) => {
                setMenuOpen(false);
                void handleToggle(e);
              }}
              className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-neutral-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              <UserMinus className="w-4 h-4" />
              <span>Unsubscribe</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
