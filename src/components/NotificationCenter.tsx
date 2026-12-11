import { User } from 'firebase/auth';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  Clapperboard,
  Film,
  Heart,
  Megaphone,
  MessageSquare,
  Radio,
  Reply,
  Settings,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatRelativeDate } from '../lib/format';
import {
  BrowserPushPermission,
  getBrowserPushPermission,
  isFcmPushSupported,
  requestWebPushToken,
} from '../lib/messaging';
import {
  deleteNotificationItem,
  fetchOrInitNotificationPreferences,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  updateNotificationPreferences,
} from '../services/hartlineService';
import {
  AppNotification,
  CreatorNotificationPreference,
  NotificationType,
  UserNotificationPreferences,
} from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';

interface NotificationCenterProps {
  user: User | null;
  notifications: AppNotification[];
  loading: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onSelectVideoById: (videoId: string) => void;
  onPromptSignIn: () => void;
  onShowNotice: (msg: string) => void;
}

function getTypeIcon(type: NotificationType) {
  switch (type) {
    case 'video_upload':
      return <Film className="w-3.5 h-3.5 text-rose-500" />;
    case 'short_upload':
      return <Clapperboard className="w-3.5 h-3.5 text-rose-500" />;
    case 'live_stream':
      return <Radio className="w-3.5 h-3.5 text-red-500" />;
    case 'like':
      return <Heart className="w-3.5 h-3.5 text-rose-500" />;
    case 'comment':
      return <MessageSquare className="w-3.5 h-3.5 text-sky-500" />;
    case 'comment_reply':
      return <Reply className="w-3.5 h-3.5 text-indigo-500" />;
    case 'new_subscriber':
      return <UserPlus className="w-3.5 h-3.5 text-emerald-500" />;
    case 'system':
      return <Megaphone className="w-3.5 h-3.5 text-amber-500" />;
  }
}

function isEnabledByPrefs(
  notif: AppNotification,
  prefs: UserNotificationPreferences | null
): boolean {
  if (!prefs) return true;
  switch (notif.type) {
    case 'video_upload':
      return prefs.videoUploadsEnabled;
    case 'short_upload':
      return prefs.shortsUploadsEnabled;
    case 'live_stream':
      return prefs.liveAlertsEnabled;
    case 'like':
      return prefs.likesEnabled;
    case 'comment':
      return prefs.commentsEnabled;
    case 'comment_reply':
      return prefs.repliesEnabled;
    case 'new_subscriber':
      return prefs.subscribersEnabled;
    case 'system':
      return prefs.announcementsEnabled;
  }
}

export function NotificationCenter({
  user,
  notifications,
  loading,
  hasMore,
  onLoadMore,
  onSelectVideoById,
  onPromptSignIn,
  onShowNotice,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'inbox' | 'preferences'>('inbox');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [prefs, setPrefs] = useState<UserNotificationPreferences | null>(null);
  const [loadingPrefs, setLoadingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState(false);
  const [savingPush, setSavingPush] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [permissionState, setPermissionState] = useState<BrowserPushPermission>('default');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void isFcmPushSupported().then((supported) => {
      setPushSupported(supported);
      setPermissionState(getBrowserPushPermission());
    });
  }, []);

  const loadPreferences = (uid: string) => {
    setLoadingPrefs(true);
    setPrefsError(false);
    fetchOrInitNotificationPreferences(uid)
      .then((loaded) => {
        setPrefs(loaded);
      })
      .catch(() => {
        setPrefsError(true);
      })
      .finally(() => {
        setLoadingPrefs(false);
      });
  };

  useEffect(() => {
    if (!user) {
      setPrefs(null);
      setPrefsError(false);
      return;
    }
    let active = true;
    setLoadingPrefs(true);
    setPrefsError(false);
    fetchOrInitNotificationPreferences(user.uid)
      .then((loaded) => {
        if (active) setPrefs(loaded);
      })
      .catch(() => {
        if (active) setPrefsError(true);
      })
      .finally(() => {
        if (active) setLoadingPrefs(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const visibleNotifications = useMemo(() => {
    return notifications
      .filter((n) => isEnabledByPrefs(n, prefs))
      .filter((n) => (filter === 'unread' ? !n.isRead : true));
  }, [notifications, prefs, filter]);

  const unreadIds = useMemo(
    () =>
      notifications
        .filter((n) => isEnabledByPrefs(n, prefs) && !n.isRead)
        .map((n) => n.id),
    [notifications, prefs]
  );

  const unreadCount = unreadIds.length;

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) setView('inbox');
      return next;
    });
  };

  const handleMarkRead = async (notif: AppNotification) => {
    if (notif.isRead || busyActionId === notif.id) return;
    setBusyActionId(notif.id);
    try {
      await markNotificationAsRead(notif.id);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleOpenNotification = async (notif: AppNotification) => {
    if (!notif.isRead) {
      void markNotificationAsRead(notif.id);
    }
    if (notif.videoId) {
      setOpen(false);
      onSelectVideoById(notif.videoId);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadIds.length === 0) return;
    await markAllNotificationsAsRead(unreadIds);
  };

  const handleDelete = async (id: string) => {
    if (busyActionId === id) return;
    setBusyActionId(id);
    try {
      await deleteNotificationItem(id);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleToggleBooleanPref = async (
    key: keyof Pick<
      UserNotificationPreferences,
      | 'videoUploadsEnabled'
      | 'shortsUploadsEnabled'
      | 'liveAlertsEnabled'
      | 'likesEnabled'
      | 'commentsEnabled'
      | 'repliesEnabled'
      | 'subscribersEnabled'
      | 'announcementsEnabled'
    >
  ) => {
    if (!user || !prefs) return;
    const nextVal = !prefs[key];
    setPrefs({ ...prefs, [key]: nextVal });
    await updateNotificationPreferences(user.uid, { [key]: nextVal });
  };

  const handleChangeDefaultCreatorPref = async (pref: CreatorNotificationPreference) => {
    if (!user || !prefs) return;
    setPrefs({ ...prefs, defaultCreatorPreference: pref });
    await updateNotificationPreferences(user.uid, { defaultCreatorPreference: pref });
  };

  const handleTogglePushNotifications = async () => {
    if (!user || !prefs || savingPush) return;
    setSavingPush(true);
    try {
      if (prefs.pushEnabled) {
        setPrefs({ ...prefs, pushEnabled: false });
        await updateNotificationPreferences(user.uid, { pushEnabled: false });
        onShowNotice('Push alerts turned off. In-app notifications remain active.');
        return;
      }

      const result = await requestWebPushToken();
      setPermissionState(result.permission);

      if (result.permission !== 'granted') {
        setPrefs({ ...prefs, pushEnabled: false });
        await updateNotificationPreferences(user.uid, { pushEnabled: false });
        onShowNotice('Browser push permission denied. In-app notifications continue working.');
        return;
      }

      if (result.token) {
        setPrefs({ ...prefs, pushEnabled: true, fcmToken: result.token });
        await updateNotificationPreferences(user.uid, {
          pushEnabled: true,
          fcmToken: result.token,
        });
        onShowNotice('Push notifications enabled.');
      } else {
        setPrefs({ ...prefs, pushEnabled: true });
        await updateNotificationPreferences(user.uid, { pushEnabled: true });
        onShowNotice(
          result.needsVapidKey
            ? 'Browser notifications allowed. Add VITE_FIREBASE_VAPID_KEY for FCM Web Push tokens.'
            : 'Notification permission granted.'
        );
      }
    } finally {
      setSavingPush(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:p-2 flex items-center justify-center rounded-lg text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors"
      >
        {unreadCount > 0 ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1 sm:top-0.5 sm:right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold leading-none flex items-center justify-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Notification Center"
            className="fixed inset-0 sm:inset-auto sm:right-4 sm:top-[60px] sm:w-[400px] sm:max-h-[78vh] bg-white dark:bg-[#13151B] sm:rounded-2xl sm:border border-neutral-200 dark:border-white/[0.1] shadow-2xl flex flex-col z-50 overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-neutral-200 dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-display text-base sm:text-sm font-bold text-neutral-900 dark:text-white truncate">
                  {view === 'inbox' ? 'Notifications' : 'Notification preferences'}
                </h2>
                {user && view === 'inbox' && unreadCount > 0 && (
                  <span className="text-[11px] font-semibold text-rose-500 tabular-nums">
                    {unreadCount} unread
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {user && view === 'inbox' && unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    title="Mark all as read"
                    aria-label="Mark all as read"
                    className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 flex items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors"
                  >
                    <CheckCheck className="w-4 h-4" />
                  </button>
                )}

                {user && (
                  <button
                    type="button"
                    onClick={() => setView((v) => (v === 'inbox' ? 'preferences' : 'inbox'))}
                    title={view === 'inbox' ? 'Notification preferences' : 'Back to notifications'}
                    aria-label={view === 'inbox' ? 'Notification preferences' : 'Back to notifications'}
                    className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 flex items-center justify-center rounded-lg transition-colors ${
                      view === 'preferences'
                        ? 'bg-rose-500/15 text-rose-500'
                        : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!user ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-white/[0.06] flex items-center justify-center">
                  <Bell className="w-6 h-6 text-rose-500" />
                </div>
                <div className="space-y-1 max-w-xs">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                    Sign in to view notifications
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Get real-time alerts for new videos, Shorts, live streams, likes, comments, replies, and subscribers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onPromptSignIn();
                  }}
                  className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
                >
                  Sign In with Google
                </button>
              </div>
            ) : view === 'inbox' ? (
              <>
                {/* Filter Bar */}
                <div className="px-4 py-2 border-b border-neutral-200 dark:border-white/[0.06] flex items-center gap-2 shrink-0">
                  {(['all', 'unread'] as const).map((tab) => {
                    const active = filter === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setFilter(tab)}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
                          active
                            ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950'
                            : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-white/[0.12]'
                        }`}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>

                {/* Inbox List */}
                <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-white/[0.06]">
                {loading ? (
                  <div className="p-4 space-y-4">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="flex gap-3 animate-pulse">
                        <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-white/[0.08] shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-3/4 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                          <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : visibleNotifications.length === 0 ? (
                  <div className="py-14 px-6 text-center space-y-2">
                    <div className="w-11 h-11 rounded-full bg-neutral-100 dark:bg-white/[0.06] flex items-center justify-center mx-auto">
                      <Bell className="w-5 h-5 text-neutral-400" />
                    </div>
                    <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                      {filter === 'unread' ? 'All caught up' : 'No notifications yet'}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Uploads from subscribed creators, likes, comments, replies, and subscriber alerts appear here in real time.
                    </p>
                  </div>
                ) : (
                  visibleNotifications.map((notif) => (
                    <div
                      key={notif.id}
                      className={`px-4 py-3 flex items-start gap-3 transition-colors ${
                        notif.isRead
                          ? 'bg-transparent hover:bg-neutral-50 dark:hover:bg-white/[0.03]'
                          : 'bg-rose-500/[0.04] hover:bg-rose-500/[0.08]'
                      }`}
                    >
                      <div className="relative shrink-0 mt-0.5">
                        <ChannelAvatar
                          name={notif.actorName}
                          src={notif.actorAvatar}
                          size="sm"
                        />
                        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white dark:bg-[#13151B] border border-neutral-200 dark:border-white/[0.1] flex items-center justify-center">
                          {getTypeIcon(notif.type)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleOpenNotification(notif)}
                        className="flex-1 min-w-0 text-left space-y-0.5"
                      >
                        <p
                          className={`text-xs leading-snug ${
                            notif.isRead
                              ? 'font-medium text-neutral-700 dark:text-neutral-300'
                              : 'font-semibold text-neutral-900 dark:text-white'
                          }`}
                        >
                          {notif.title}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                          {notif.body}
                        </p>
                        <p className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums pt-0.5">
                          {formatRelativeDate(notif.createdAt)}
                        </p>
                      </button>

                      {notif.thumbnailUrl && (
                        <button
                          type="button"
                          onClick={() => void handleOpenNotification(notif)}
                          className="w-16 aspect-video rounded-md overflow-hidden bg-neutral-200 dark:bg-neutral-800 shrink-0"
                        >
                          <img
                            src={notif.thumbnailUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}

                      <div className="flex flex-col items-center gap-1 shrink-0">
                        {!notif.isRead && (
                          <button
                            type="button"
                            disabled={busyActionId === notif.id}
                            onClick={() => void handleMarkRead(notif)}
                            title="Mark as read"
                            aria-label="Mark as read"
                            className="p-1.5 rounded-md text-neutral-400 hover:text-emerald-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyActionId === notif.id}
                          onClick={() => void handleDelete(notif.id)}
                          title="Delete notification"
                          aria-label="Delete notification"
                          className="p-1.5 rounded-md text-neutral-400 hover:text-rose-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}

                {hasMore && !loading && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      onClick={onLoadMore}
                      className="h-9 px-4 rounded-lg bg-neutral-100 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.14] text-xs font-semibold text-neutral-800 dark:text-neutral-200 transition-colors"
                    >
                      Load more notifications
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Preferences View */
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {loadingPrefs ? (
                <div className="space-y-3 animate-pulse">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-10 rounded-lg bg-neutral-200 dark:bg-white/[0.06]" />
                  ))}
                </div>
              ) : prefsError || !prefs ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Unable to load notification preferences.
                  </p>
                  <button
                    type="button"
                    onClick={() => user && loadPreferences(user.uid)}
                    className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <>
                  {/* Push Notifications Card */}
                  <div className="rounded-xl bg-neutral-50 dark:bg-white/[0.04] border border-neutral-200 dark:border-white/[0.08] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                          Push Notifications
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {!pushSupported
                            ? 'Browser push not supported here. In-app alerts stay active.'
                            : permissionState === 'denied'
                            ? 'Blocked in browser settings. In-app alerts still work.'
                            : prefs.pushEnabled
                            ? 'Active for this device'
                            : 'Receive browser push alerts'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!pushSupported || savingPush}
                        onClick={() => void handleTogglePushNotifications()}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                          prefs.pushEnabled && permissionState === 'granted'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-600 hover:bg-rose-500 text-white'
                        }`}
                      >
                        {savingPush
                          ? 'Saving...'
                          : prefs.pushEnabled && permissionState === 'granted'
                          ? 'Enabled'
                          : 'Enable'}
                      </button>
                    </div>
                  </div>

                  {/* Default Creator Bell Setting */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                      Default preference for new subscriptions
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'all', label: 'All', Icon: BellRing },
                          { id: 'personalized', label: 'Personalized', Icon: Bell },
                          { id: 'none', label: 'None', Icon: BellOff },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const active = prefs.defaultCreatorPreference === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => void handleChangeDefaultCreatorPref(id)}
                            className={`h-9 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                              active
                                ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                : 'border-neutral-200 dark:border-white/[0.08] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Notification Category Toggles */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                      In-app notification categories
                    </p>
                    <div className="divide-y divide-neutral-200 dark:divide-white/[0.06] rounded-xl border border-neutral-200 dark:border-white/[0.08]">
                      {(
                        [
                          { key: 'videoUploadsEnabled', label: 'New long video uploads' },
                          { key: 'shortsUploadsEnabled', label: 'New Shorts uploads' },
                          { key: 'liveAlertsEnabled', label: 'Creator live streaming alerts' },
                          { key: 'likesEnabled', label: 'Likes on your videos' },
                          { key: 'commentsEnabled', label: 'Comments on your videos' },
                          { key: 'repliesEnabled', label: 'Replies to your comments' },
                          { key: 'subscribersEnabled', label: 'New subscribers' },
                          { key: 'announcementsEnabled', label: 'System announcements' },
                        ] as const
                      ).map((item) => {
                        const enabled = prefs[item.key];
                        return (
                          <label
                            key={item.key}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-neutral-50 dark:hover:bg-white/[0.03]"
                          >
                            <span className="text-xs text-neutral-800 dark:text-neutral-200">
                              {item.label}
                            </span>
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={() => void handleToggleBooleanPref(item.key)}
                              className="w-4 h-4 accent-rose-600 cursor-pointer"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
