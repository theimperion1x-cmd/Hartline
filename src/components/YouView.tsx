import { User } from 'firebase/auth';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Film,
  History as HistoryIcon,
  ListVideo,
  Plus,
  Settings,
  Trash2,
  TvMinimalPlay,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatDuration, formatRelativeDate } from '../lib/format';
import {
  clearWatchHistory,
  deleteUserPlaylist,
  fetchSavedVideos,
  fetchWatchHistory,
  loadUserPlaylists,
  removeHistoryItem,
  saveUserPlaylist,
  toggleSavedVideo,
  UserPlaylistRecord,
} from '../services/hartlineService';
import {
  Channel,
  CreatorNotificationPreference,
  ReactionType,
  UserPrivate,
  UserVideoRef,
  VideoItem,
} from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { ChannelView } from './ChannelView';
import { ChannelProfileEditor } from './ChannelProfileEditor';
import { MediaImage } from './MediaImage';
import { SettingsView } from './SettingsView';

interface YouViewProps {
  currentUser: User | null;
  channel: Channel | null;
  userPrivate: UserPrivate | null;
  theme: 'dark' | 'light';
  videos: VideoItem[];
  likedVideoIds: Set<string>;
  dislikedVideoIds: Set<string>;
  defaultCreatorPref: CreatorNotificationPreference;
  onToggleTheme: () => void;
  onChannelUpdated: (channel: Channel) => void;
  onPrefChanged: (pref: CreatorNotificationPreference) => void;
  onSelectVideo: (video: VideoItem) => void;
  onSelectVideoById: (videoId: string) => void;
  onReactVideo: (video: VideoItem, type: ReactionType) => void;
  onOpenUpload: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onShowNotice: (msg: string) => void;
}

type YouSubView =
  | 'root'
  | 'channel'
  | 'channel-edit'
  | 'settings'
  | 'history'
  | 'playlists'
  | 'watch-later';

export function YouView({
  currentUser,
  channel,
  userPrivate,
  theme,
  videos,
  likedVideoIds,
  dislikedVideoIds,
  defaultCreatorPref,
  onToggleTheme,
  onChannelUpdated,
  onPrefChanged,
  onSelectVideo,
  onSelectVideoById,
  onReactVideo,
  onOpenUpload,
  onSignIn,
  onSignOut,
  onShowNotice,
}: YouViewProps) {
  const [subView, setSubView] = useState<YouSubView>('root');

  useEffect(() => {
    const restoreSubView = (event: PopStateEvent) => {
      const next = event.state?.youSubView as YouSubView | undefined;
      if (
        next === 'root' ||
        next === 'channel' ||
        next === 'channel-edit' ||
        next === 'settings' ||
        next === 'history' ||
        next === 'playlists' ||
        next === 'watch-later'
      ) {
        setSubView(next);
      } else {
        setSubView('root');
      }
    };

    window.addEventListener('popstate', restoreSubView);
    if (!window.history.state?.youSubView) {
      window.history.replaceState({ youSubView: 'root' }, '', window.location.href);
    }
    return () => window.removeEventListener('popstate', restoreSubView);
  }, []);

  const navigateSubView = (next: YouSubView, replace = false) => {
    if (replace) {
      window.history.replaceState({ youSubView: next }, '', window.location.href);
    } else if (window.history.state?.youSubView !== next) {
      window.history.pushState({ youSubView: next }, '', window.location.href);
    }
    setSubView(next);
  };

  // Real data state
  const [historyItems, setHistoryItems] = useState<UserVideoRef[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [savedItems, setSavedItems] = useState<UserVideoRef[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);

  const [playlists, setPlaylists] = useState<UserPlaylistRecord[]>([]);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);

  // Load History when visiting history subview
  useEffect(() => {
    if (subView === 'history' && currentUser) {
      setLoadingHistory(true);
      fetchWatchHistory(currentUser.uid)
        .then((items) => setHistoryItems(items || []))
        .catch(() => {})
        .finally(() => setLoadingHistory(false));
    }
  }, [subView, currentUser]);

  // Load Saved Watch Later when visiting watch-later subview
  useEffect(() => {
    if (subView === 'watch-later' && currentUser) {
      setLoadingSaved(true);
      fetchSavedVideos(currentUser.uid)
        .then((items) => setSavedItems(items || []))
        .catch(() => {})
        .finally(() => setLoadingSaved(false));
    }
  }, [subView, currentUser]);

  // Load Playlists when visiting playlists subview
  useEffect(() => {
    if (currentUser) {
      setPlaylists(loadUserPlaylists(currentUser.uid));
    } else {
      setPlaylists([]);
    }
  }, [currentUser, subView]);

  const handleRemoveHistory = async (videoId: string) => {
    if (!currentUser) return;
    setHistoryItems((prev) => prev.filter((h) => h.videoId !== videoId));
    try {
      await removeHistoryItem(currentUser.uid, videoId);
    } catch {
      // non-fatal
    }
  };

  const handleClearAllHistory = async () => {
    if (!currentUser) return;
    setHistoryItems([]);
    try {
      await clearWatchHistory(currentUser.uid);
      onShowNotice('Watch history cleared.');
    } catch {
      onShowNotice('Failed to clear watch history.');
    }
  };

  const handleRemoveSaved = async (saved: UserVideoRef) => {
    if (!currentUser) return;
    setSavedItems((prev) => prev.filter((s) => s.videoId !== saved.videoId));
    const targetVideo = videos.find((v) => v.id === saved.videoId) || {
      id: saved.videoId,
      channelId: saved.channelId,
      channelName: saved.channelName,
      channelHandle: '@creator',
      title: saved.title,
      description: '',
      videoUrl: '',
      thumbnailUrl: saved.thumbnailUrl,
      cloudinaryPublicId: '',
      storageProvider: 'cloudinary' as const,
      durationSec: saved.durationSec,
      category: 'Film & Cinema' as const,
      visibility: 'public' as const,
      viewsCount: 0,
      likesCount: 0,
      dislikesCount: 0,
      commentsCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    try {
      await toggleSavedVideo(currentUser.uid, targetVideo);
      onShowNotice('Removed from Watch Later.');
    } catch {
      // non-fatal
    }
  };

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newPlaylistTitle.trim()) return;
    const created = saveUserPlaylist(currentUser.uid, newPlaylistTitle.trim());
    setPlaylists((prev) => [created, ...prev]);
    setNewPlaylistTitle('');
    setShowCreatePlaylistModal(false);
    onShowNotice(`Created playlist "${created.title}".`);
  };

  const handleDeletePlaylist = (id: string) => {
    if (!currentUser) return;
    deleteUserPlaylist(currentUser.uid, id);
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    onShowNotice('Playlist deleted.');
  };

  // Subview 1: Separate Full Settings Page
  if (subView === 'settings') {
    return (
      <SettingsView
        currentUser={currentUser}
        theme={theme}
        defaultCreatorPref={defaultCreatorPref}
        onBack={() => navigateSubView('root')}
        onToggleTheme={onToggleTheme}
        onPrefChanged={onPrefChanged}
        onHistoryCleared={() => setHistoryItems([])}
        onSignIn={onSignIn}
        onSignOut={onSignOut}
        onShowNotice={onShowNotice}
      />
    );
  }

  // Subview 2: Dedicated Channel Profile Editor
  if (subView === 'channel-edit' && currentUser && channel) {
    return (
      <ChannelProfileEditor
        currentUserId={currentUser.uid}
        channel={channel}
        userPrivate={userPrivate}
        onSaved={(updated) => {
          onChannelUpdated(updated);
          onShowNotice('Channel profile updated.');
          navigateSubView('channel', true);
        }}
        onCancel={() => navigateSubView('channel', true)}
        onShowNotice={onShowNotice}
      />
    );
  }

  // Subview 3: Dedicated Channel Page
  if (subView === 'channel' && channel) {
    return (
      <ChannelView
        channel={channel}
        videos={videos}
        likedVideoIds={likedVideoIds}
        dislikedVideoIds={dislikedVideoIds}
        onBack={() => navigateSubView('root')}
        onEditChannel={() => navigateSubView('channel-edit')}
        onOpenUpload={onOpenUpload}
        onSelectVideo={onSelectVideo}
        onReactVideo={onReactVideo}
      />
    );
  }

  // Subview 3: Quick Access: History
  if (subView === 'history') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateSubView('root')}
              aria-label="Back to You Page"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-xl font-bold text-neutral-900 dark:text-white">
                History
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Videos you have watched on HEARTHLINE
              </p>
            </div>
          </div>

          {currentUser && historyItems.length > 0 && (
            <button
              type="button"
              onClick={handleClearAllHistory}
              className="h-9 px-3 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>

        {!currentUser ? (
          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] p-8 text-center space-y-3">
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Sign in with Google to view and sync your watch history.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
            >
              Sign In
            </button>
          </div>
        ) : loadingHistory ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-xl bg-neutral-100 dark:bg-white/[0.05] animate-pulse"
              />
            ))}
          </div>
        ) : historyItems.length === 0 ? (
          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] py-16 px-6 text-center space-y-2">
            <p className="text-base font-semibold text-neutral-900 dark:text-white">
              No watch history yet
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Videos you watch will appear here so you can easily resume them.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {historyItems.map((item) => (
              <div
                key={item.videoId}
                className="group rounded-xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] hover:border-neutral-300 dark:hover:border-white/[0.16] p-3 flex items-center justify-between gap-3 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectVideoById(item.videoId)}
                  className="flex items-center gap-3 min-w-0 text-left focus-visible:outline-none flex-1"
                >
                  <div className="relative w-28 sm:w-36 aspect-video rounded-lg overflow-hidden bg-neutral-200 dark:bg-black shrink-0">
                    <MediaImage
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                    {item.durationSec > 0 && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/80 text-[10px] font-mono text-white">
                        {formatDuration(item.durationSec)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white line-clamp-2 group-hover:text-rose-500 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                      {item.channelName} · {formatRelativeDate(item.recordedAt)}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleRemoveHistory(item.videoId)}
                  aria-label="Remove from history"
                  className="p-2 rounded-lg text-neutral-400 hover:text-rose-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Subview 4: Quick Access: Playlists
  if (subView === 'playlists') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateSubView('root')}
              aria-label="Back to You Page"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-xl font-bold text-neutral-900 dark:text-white">
                Playlists
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Your personal video collections and queues
              </p>
            </div>
          </div>

          {currentUser && (
            <button
              type="button"
              onClick={() => setShowCreatePlaylistModal(true)}
              className="h-9 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Playlist</span>
            </button>
          )}
        </div>

        {!currentUser ? (
          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] p-8 text-center space-y-3">
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Sign in with Google to create and manage custom playlists.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
            >
              Sign In
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Built-in Watch Later card */}
            <button
              type="button"
              onClick={() => navigateSubView('watch-later')}
              className="w-full text-left rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-4 sm:p-5 flex items-center justify-between hover:border-neutral-300 dark:hover:border-white/[0.16] transition-colors group"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-rose-500/10 flex items-center justify-center text-rose-500">
                  <Clock className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm sm:text-base text-neutral-900 dark:text-white group-hover:text-rose-500 transition-colors">
                    Watch Later
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Saved videos to watch anytime
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-neutral-400 group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* User created playlists */}
            {playlists.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-200 dark:border-white/[0.1] py-12 px-6 text-center space-y-2">
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                  No custom playlists yet
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
                  Click "New Playlist" above to group your favorite videos, tutorials, or music.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-4 flex items-center justify-between gap-3 shadow-xs"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-white/[0.08] flex items-center justify-center text-neutral-700 dark:text-neutral-300 shrink-0">
                        <ListVideo className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                          {pl.title}
                        </h4>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          {pl.videoIds.length} videos · {formatRelativeDate(new Date(pl.updatedAt))}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePlaylist(pl.id)}
                      aria-label="Delete playlist"
                      className="p-2 rounded-lg text-neutral-400 hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Create Playlist Modal */}
        {showCreatePlaylistModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#151820] border border-neutral-200 dark:border-white/[0.1] shadow-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                  New Playlist
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreatePlaylistModal(false)}
                  className="p-1 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreatePlaylist} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Title
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={80}
                    value={newPlaylistTitle}
                    onChange={(e) => setNewPlaylistTitle(e.target.value)}
                    placeholder="Enter playlist title..."
                    className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreatePlaylistModal(false)}
                    className="h-9 px-4 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newPlaylistTitle.trim()}
                    className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                  >
                    Create
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Subview 5: Quick Access: Watch Later
  if (subView === 'watch-later') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateSubView('root')}
              aria-label="Back to You Page"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-xl font-bold text-neutral-900 dark:text-white">
                Watch Later
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Videos you have saved to watch later
              </p>
            </div>
          </div>
        </div>

        {!currentUser ? (
          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] p-8 text-center space-y-3">
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Sign in with Google to access your Watch Later queue.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
            >
              Sign In
            </button>
          </div>
        ) : loadingSaved ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-xl bg-neutral-100 dark:bg-white/[0.05] animate-pulse"
              />
            ))}
          </div>
        ) : savedItems.length === 0 ? (
          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] py-16 px-6 text-center space-y-2">
            <p className="text-base font-semibold text-neutral-900 dark:text-white">
              Your Watch Later list is empty
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Save videos while browsing to watch them at your convenience.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {savedItems.map((item) => (
              <div
                key={item.videoId}
                className="group rounded-xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] hover:border-neutral-300 dark:hover:border-white/[0.16] p-3 flex items-center justify-between gap-3 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectVideoById(item.videoId)}
                  className="flex items-center gap-3 min-w-0 text-left focus-visible:outline-none flex-1"
                >
                  <div className="relative w-28 sm:w-36 aspect-video rounded-lg overflow-hidden bg-neutral-200 dark:bg-black shrink-0">
                    <MediaImage
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                    {item.durationSec > 0 && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/80 text-[10px] font-mono text-white">
                        {formatDuration(item.durationSec)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white line-clamp-2 group-hover:text-rose-500 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                      {item.channelName} · {formatRelativeDate(item.recordedAt)}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleRemoveSaved(item)}
                  aria-label="Remove from Watch Later"
                  className="p-2 rounded-lg text-neutral-400 hover:text-rose-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ROOT: MINIMAL YOU PAGE (Exact structure requested by user)
  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-7">
      {/* 3. SETTINGS ICON: Display only ONE gear/settings icon in the You Page header */}
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
          You
        </h1>

        <button
          type="button"
          onClick={() => navigateSubView('settings')}
          aria-label="Settings"
          title="Settings"
          className="min-h-[44px] min-w-[44px] rounded-xl text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>

      {/* 1. PROFILE HEADER: Profile avatar, Display name, Username, View Your Channel button */}
      {currentUser && channel ? (
        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-4">
            <div className="shrink-0">
              <ChannelAvatar name={channel.displayName} src={channel.avatarUrl} size="xl" />
            </div>

            <div className="space-y-0.5 min-w-0 flex-1">
              <h2 className="font-display text-lg sm:text-xl font-bold text-neutral-900 dark:text-white truncate">
                {channel.displayName}
              </h2>
              <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 truncate font-mono">
                {channel.handle}
              </p>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => navigateSubView('channel')}
              className="w-full h-11 px-4 rounded-xl bg-neutral-100 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.14] text-neutral-900 dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <TvMinimalPlay className="w-4 h-4 text-rose-500" />
              <span>View Your Channel</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-6 text-center space-y-4 shadow-xs">
          <div className="w-16 h-16 rounded-full bg-neutral-100 dark:bg-white/[0.08] flex items-center justify-center mx-auto text-neutral-400">
            <ChannelAvatar name="Guest Viewer" src="" size="lg" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
              Sign In to Your Channel
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-xs mx-auto">
              Sign in with Google to view your channel, watch history, and playlists.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="h-11 px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            Sign In with Google
          </button>
        </div>
      )}

      {/* 2. QUICK ACCESS: Display exactly three shortcuts: History, Playlists, Watch Later */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 px-1">
          Quick Access
        </p>

        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] divide-y divide-neutral-200 dark:divide-white/[0.06] overflow-hidden shadow-xs">
          {/* Shortcut 1: History */}
          <button
            type="button"
            onClick={() => navigateSubView('history')}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-white/[0.03] transition-colors group"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-white/[0.06] flex items-center justify-center text-neutral-700 dark:text-neutral-300 group-hover:text-rose-500 transition-colors">
                <HistoryIcon className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold text-neutral-900 dark:text-white">
                History
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-0.5 transition-transform" />
          </button>

          {/* Shortcut 2: Playlists */}
          <button
            type="button"
            onClick={() => navigateSubView('playlists')}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-white/[0.03] transition-colors group"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-white/[0.06] flex items-center justify-center text-neutral-700 dark:text-neutral-300 group-hover:text-rose-500 transition-colors">
                <ListVideo className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold text-neutral-900 dark:text-white">
                Playlists
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-0.5 transition-transform" />
          </button>

          {/* Shortcut 3: Watch Later */}
          <button
            type="button"
            onClick={() => navigateSubView('watch-later')}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-white/[0.03] transition-colors group"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-white/[0.06] flex items-center justify-center text-neutral-700 dark:text-neutral-300 group-hover:text-rose-500 transition-colors">
                <Clock className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold text-neutral-900 dark:text-white">
                Watch Later
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </div>
    </div>
  );
}
