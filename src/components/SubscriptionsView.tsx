import { User } from 'firebase/auth';
import {
  Bell,
  Check,
  Clapperboard,
  Compass,
  Film,
  Grid,
  Layers,
  LayoutGrid,
  List,
  SlidersHorizontal,
  TvMinimalPlay,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatCompactNumber, formatDuration, formatRelativeDate } from '../lib/format';
import { fetchDiscoverChannels } from '../services/hartlineService';
import {
  Channel,
  CreatorNotificationPreference,
  isShortVideo,
  ReactionType,
  SubscriptionItem,
  VideoItem,
} from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { MediaImage } from './MediaImage';
import { SubscribeButton } from './SubscribeButton';
import { VideoCard } from './VideoCard';

interface SubscriptionsViewProps {
  currentUser: User | null;
  subscriptions: SubscriptionItem[];
  subscriptionPreferences: Record<string, CreatorNotificationPreference>;
  videos: VideoItem[];
  likedVideoIds: Set<string>;
  dislikedVideoIds: Set<string>;
  loading: boolean;
  onSelectVideo: (video: VideoItem) => void;
  onReactVideo: (video: VideoItem, type: ReactionType) => void;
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
  onPromptSignIn: () => void;
  onExploreHome: () => void;
}

type SubFilterType = 'all' | 'videos' | 'shorts';
type ViewLayout = 'grid' | 'list';

export function SubscriptionsView({
  currentUser,
  subscriptions,
  subscriptionPreferences,
  videos,
  likedVideoIds,
  dislikedVideoIds,
  loading,
  onSelectVideo,
  onReactVideo,
  onToggleSubscribe,
  onChangeSubscriptionPreference,
  onPromptSignIn,
  onExploreHome,
}: SubscriptionsViewProps) {
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<SubFilterType>('all');
  const [viewLayout, setViewLayout] = useState<ViewLayout>('grid');
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [manageSearch, setManageSearch] = useState('');
  const [discoverChannels, setDiscoverChannels] = useState<Channel[]>([]);
  const [loadingDiscover, setLoadingDiscover] = useState(false);

  // Set of subscribed channel IDs
  const subscribedChannelIds = useMemo(
    () => new Set(subscriptions.map((s) => s.channelId)),
    [subscriptions]
  );

  // If a selected channel is unsubscribed, reset filter to all
  useEffect(() => {
    if (selectedChannelId && !subscribedChannelIds.has(selectedChannelId)) {
      setSelectedChannelId(null);
    }
  }, [selectedChannelId, subscribedChannelIds]);

  // Load discoverable creators when signed out or when subscriptions is 0
  useEffect(() => {
    if (!currentUser || subscriptions.length === 0) {
      setLoadingDiscover(true);
      fetchDiscoverChannels(12)
        .then((list) => {
          setDiscoverChannels(list || []);
        })
        .catch(() => {})
        .finally(() => setLoadingDiscover(false));
    }
  }, [currentUser, subscriptions.length]);

  // Filter videos belonging to subscribed creators
  const subscribedVideos = useMemo(() => {
    if (subscribedChannelIds.size === 0) return [];
    return videos.filter((v) => {
      if (!subscribedChannelIds.has(v.channelId)) return false;
      if (selectedChannelId && v.channelId !== selectedChannelId) return false;
      if (filterType === 'videos') return !isShortVideo(v);
      if (filterType === 'shorts') return isShortVideo(v);
      return true;
    });
  }, [videos, subscribedChannelIds, selectedChannelId, filterType]);

  // Subscribed creator selected details
  const selectedSubscription = useMemo(
    () => subscriptions.find((s) => s.channelId === selectedChannelId) || null,
    [subscriptions, selectedChannelId]
  );

  // Filtered subscriptions for the Manage Modal
  const modalSubscriptions = useMemo(() => {
    const q = manageSearch.trim().toLowerCase();
    if (!q) return subscriptions;
    return subscriptions.filter(
      (s) =>
        s.channelName.toLowerCase().includes(q) || s.channelHandle.toLowerCase().includes(q)
    );
  }, [subscriptions, manageSearch]);

  // 1. Signed-Out State
  if (!currentUser) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-10">
        <div className="rounded-3xl border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-[#13151B] p-8 sm:p-12 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-white dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto shadow-sm">
            <TvMinimalPlay className="w-8 h-8 text-rose-500" />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
              Don't miss new videos
            </h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Sign in to subscribe to your favorite channels, customize upload notification preferences, and watch new releases in a unified feed.
            </p>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={onPromptSignIn}
              className="h-11 px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
            >
              <span>Sign In with Google</span>
            </button>
          </div>
        </div>

        {/* Preview of creators on HEARTHLINE */}
        {discoverChannels.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                  Discover Popular Creators
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Join viewers following these active channels
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              {discoverChannels.slice(0, 6).map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-4 flex items-center gap-3.5"
                >
                  <ChannelAvatar name={ch.displayName} src={ch.avatarUrl} size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                      {ch.displayName}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate tabular-nums">
                      {formatCompactNumber(ch.subscriberCount)} subscribers
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onPromptSignIn}
                    className="h-8 px-3 rounded-full bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold whitespace-nowrap"
                  >
                    Subscribe
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. Signed-In with 0 Subscriptions
  if (subscriptions.length === 0) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <div className="rounded-3xl border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-[#13151B] p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto">
            <Users className="w-7 h-7 text-rose-500" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-neutral-900 dark:text-white">
              No subscriptions yet
            </h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              When you subscribe to creators, their latest videos, Shorts, and updates appear here in a dedicated feed.
            </p>
          </div>
          <div className="pt-1 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onExploreHome}
              className="h-10 px-5 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-90"
            >
              <Compass className="w-4 h-4" />
              <span>Explore Home Feed</span>
            </button>
          </div>
        </div>

        {/* Creator Discovery Grid */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
                Suggested Channels for You
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Subscribe with one tap to begin building your feed
              </p>
            </div>
          </div>

          {loadingDiscover ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] p-4 flex items-center gap-3 animate-pulse"
                >
                  <div className="w-12 h-12 rounded-full bg-neutral-200 dark:bg-white/[0.08]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-3/4 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                    <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-white/[0.08]" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {discoverChannels.map((ch) => {
                const isSubbed = subscribedChannelIds.has(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-4 flex items-center justify-between gap-3 shadow-xs hover:border-neutral-300 dark:hover:border-white/[0.16] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ChannelAvatar name={ch.displayName} src={ch.avatarUrl} size="lg" />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                          {ch.displayName}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate tabular-nums">
                          {ch.handle} · {formatCompactNumber(ch.subscriberCount)} subs
                        </p>
                      </div>
                    </div>

                    <SubscribeButton
                      isSubscribed={isSubbed}
                      preference={subscriptionPreferences[ch.id] || 'personalized'}
                      onToggleSubscribe={() =>
                        onToggleSubscribe({
                          id: ch.id,
                          displayName: ch.displayName,
                          handle: ch.handle,
                          avatarUrl: ch.avatarUrl,
                        })
                      }
                      onChangePreference={(pref) =>
                        onChangeSubscriptionPreference(
                          {
                            id: ch.id,
                            displayName: ch.displayName,
                            handle: ch.handle,
                            avatarUrl: ch.avatarUrl,
                          },
                          pref
                        )
                      }
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. Active Subscriptions Feed
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-6">
      {/* Subscribed Creators Horizontal Story Carousel */}
      <div className="rounded-2xl bg-neutral-50/80 dark:bg-[#13151B] border border-neutral-200 dark:border-white/[0.08] p-3 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-bold text-neutral-900 dark:text-white">
              Subscribed Channels
            </h1>
            <span className="text-xs text-neutral-500 tabular-nums">
              ({subscriptions.length})
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setManageSearch('');
              setManageModalOpen(true);
            }}
            className="h-8 px-3 rounded-lg text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Manage</span>
          </button>
        </div>

        {/* Horizontal Creator Avatar Strip */}
        <div className="flex items-center gap-3 overflow-x-auto pb-1 -mx-1 px-1 select-none">
          {/* "All Channels" Avatar Circle */}
          <button
            type="button"
            onClick={() => setSelectedChannelId(null)}
            className={`flex flex-col items-center gap-1.5 shrink-0 focus-visible:outline-none rounded-xl p-1 transition-transform active:scale-95 ${
              selectedChannelId === null ? 'opacity-100' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${
                selectedChannelId === null
                  ? 'bg-rose-600 text-white ring-2 ring-rose-500 ring-offset-2 ring-offset-white dark:ring-offset-[#13151B]'
                  : 'bg-neutral-200 dark:bg-white/[0.1] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-white/[0.18]'
              }`}
            >
              <LayoutGrid className="w-6 h-6" />
            </div>
            <span
              className={`text-[11px] text-center max-w-[68px] truncate leading-tight ${
                selectedChannelId === null
                  ? 'font-bold text-rose-600 dark:text-rose-400'
                  : 'font-medium text-neutral-600 dark:text-neutral-400'
              }`}
            >
              All
            </span>
          </button>

          {/* Individual Creators */}
          {subscriptions.map((sub) => {
            const isSelected = selectedChannelId === sub.channelId;
            return (
              <button
                key={sub.channelId}
                type="button"
                onClick={() =>
                  setSelectedChannelId((curr) => (curr === sub.channelId ? null : sub.channelId))
                }
                title={sub.channelName}
                className={`flex flex-col items-center gap-1.5 shrink-0 focus-visible:outline-none rounded-xl p-1 transition-transform active:scale-95 ${
                  isSelected ? 'opacity-100' : 'opacity-75 hover:opacity-100'
                }`}
              >
                <div
                  className={`relative rounded-full transition-all ${
                    isSelected
                      ? 'ring-2 ring-rose-500 ring-offset-2 ring-offset-white dark:ring-offset-[#13151B]'
                      : 'hover:ring-1 hover:ring-neutral-400 dark:hover:ring-white/[0.2]'
                  }`}
                >
                  <ChannelAvatar name={sub.channelName} src={sub.channelAvatar} size="lg" />
                </div>
                <span
                  className={`text-[11px] text-center max-w-[72px] truncate leading-tight ${
                    isSelected
                      ? 'font-bold text-rose-600 dark:text-rose-400'
                      : 'font-medium text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  {sub.channelName}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Creator Spotlight Banner */}
      {selectedSubscription && (
        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3.5 min-w-0">
            <ChannelAvatar
              name={selectedSubscription.channelName}
              src={selectedSubscription.channelAvatar}
              size="lg"
            />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-neutral-900 dark:text-white truncate">
                {selectedSubscription.channelName}
              </h2>
              <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
                <span>{selectedSubscription.channelHandle}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Preference: {selectedSubscription.notificationPreference || 'personalized'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <SubscribeButton
              isSubscribed={true}
              preference={
                subscriptionPreferences[selectedSubscription.channelId] ||
                selectedSubscription.notificationPreference ||
                'personalized'
              }
              onToggleSubscribe={() =>
                onToggleSubscribe({
                  id: selectedSubscription.channelId,
                  displayName: selectedSubscription.channelName,
                  handle: selectedSubscription.channelHandle,
                  avatarUrl: selectedSubscription.channelAvatar,
                })
              }
              onChangePreference={(pref) =>
                onChangeSubscriptionPreference(
                  {
                    id: selectedSubscription.channelId,
                    displayName: selectedSubscription.channelName,
                    handle: selectedSubscription.channelHandle,
                    avatarUrl: selectedSubscription.channelAvatar,
                  },
                  pref
                )
              }
            />

            <button
              type="button"
              onClick={() => setSelectedChannelId(null)}
              aria-label="Clear creator filter"
              className="h-9 px-3 rounded-full text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-1 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Show All</span>
            </button>
          </div>
        </div>
      )}

      {/* Filter Chips & Layout Switcher Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-neutral-100 dark:bg-white/[0.06] border border-neutral-200 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              filterType === 'all'
                ? 'bg-white dark:bg-[#1E222B] text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>All Uploads</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterType('videos')}
            className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              filterType === 'videos'
                ? 'bg-white dark:bg-[#1E222B] text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Videos</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterType('shorts')}
            className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              filterType === 'shorts'
                ? 'bg-white dark:bg-[#1E222B] text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5" />
            <span>Shorts</span>
          </button>
        </div>

        {/* View Layout Toggle */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-white/[0.06] border border-neutral-200 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => setViewLayout('grid')}
            aria-label="Grid layout"
            title="Grid view"
            className={`p-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewLayout === 'grid'
                ? 'bg-white dark:bg-[#1E222B] text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Grid className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setViewLayout('list')}
            aria-label="List layout"
            title="List view"
            className={`p-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewLayout === 'list'
                ? 'bg-white dark:bg-[#1E222B] text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Subscriptions Feed Grid or List */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="space-y-3 animate-pulse">
              <div className="aspect-video rounded-xl bg-neutral-200 dark:bg-white/[0.06]" />
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-white/[0.06] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-4/5 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                  <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : subscribedVideos.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-[#13151B] py-16 px-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto">
            <Film className="w-6 h-6 text-neutral-400" />
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
              {selectedSubscription
                ? `No ${filterType === 'all' ? '' : filterType} uploads from ${selectedSubscription.channelName}`
                : `No ${filterType === 'all' ? '' : filterType} uploads from your subscribed creators`}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {selectedSubscription
                ? 'Try selecting All Uploads or view uploads from all creators.'
                : 'Uploads will appear here as your subscribed channels publish new videos.'}
            </p>
          </div>
          {selectedSubscription && (
            <button
              type="button"
              onClick={() => setSelectedChannelId(null)}
              className="h-9 px-4 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold"
            >
              View All Subscriptions
            </button>
          )}
        </div>
      ) : viewLayout === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7 sm:gap-y-8">
          {subscribedVideos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              userReaction={
                likedVideoIds.has(video.id)
                  ? 'like'
                  : dislikedVideoIds.has(video.id)
                  ? 'dislike'
                  : null
              }
              onSelectVideo={onSelectVideo}
              onReact={onReactVideo}
            />
          ))}
        </div>
      ) : (
        /* List Layout (Full-width rows with description preview) */
        <div className="space-y-4">
          {subscribedVideos.map((video) => (
            <article
              key={video.id}
              className="group rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] hover:border-neutral-300 dark:hover:border-white/[0.16] p-3 sm:p-4 flex flex-col sm:flex-row gap-4 transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectVideo(video)}
                className="relative w-full sm:w-64 md:w-72 aspect-video shrink-0 rounded-xl overflow-hidden bg-neutral-200 dark:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                <MediaImage
                  src={video.thumbnailUrl}
                  alt={video.title}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                />
                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono font-medium text-white tabular-nums">
                  {formatDuration(video.durationSec)}
                </span>
                {isShortVideo(video) && (
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-rose-600 text-[10px] font-bold text-white uppercase tracking-wider">
                    Shorts
                  </span>
                )}
              </button>

              <div className="min-w-0 flex-1 flex flex-col justify-between space-y-2">
                <div>
                  <button
                    type="button"
                    onClick={() => onSelectVideo(video)}
                    className="text-left block w-full focus-visible:outline-none"
                  >
                    <h3 className="text-base font-semibold leading-snug text-neutral-900 dark:text-neutral-100 line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                      {video.title}
                    </h3>
                  </button>

                  <div className="mt-1 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                    <span>{formatCompactNumber(video.viewsCount)} views</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeDate(video.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{video.category}</span>
                  </div>

                  <div className="mt-2.5 flex items-center gap-2.5">
                    <ChannelAvatar name={video.channelName} src={video.channelAvatar} size="sm" />
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      {video.channelName}
                    </span>
                  </div>

                  {video.description && (
                    <p className="mt-2 text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                      {video.description}
                    </p>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Manage Subscriptions Modal */}
      {manageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[85vh] rounded-2xl bg-white dark:bg-[#13151B] border border-neutral-200 dark:border-white/[0.1] shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-white/[0.08] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                  Manage Subscriptions
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {subscriptions.length} channels subscribed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageModalOpen(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter Input */}
            <div className="px-5 py-3 border-b border-neutral-200 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-white/[0.02]">
              <input
                type="search"
                value={manageSearch}
                onChange={(e) => setManageSearch(e.target.value)}
                placeholder="Search subscribed channels..."
                className="w-full h-9 px-3.5 rounded-lg bg-white dark:bg-[#1A1D25] border border-neutral-300 dark:border-white/[0.1] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* Subscriptions List */}
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-200 dark:divide-white/[0.06] p-2">
              {modalSubscriptions.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-500">
                  No matching channels found.
                </div>
              ) : (
                modalSubscriptions.map((sub) => {
                  const pref =
                    subscriptionPreferences[sub.channelId] ||
                    sub.notificationPreference ||
                    'personalized';

                  return (
                    <div
                      key={sub.channelId}
                      className="p-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-white/[0.03] rounded-xl transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedChannelId(sub.channelId);
                          setManageModalOpen(false);
                        }}
                        className="flex items-center gap-3 min-w-0 text-left focus-visible:outline-none flex-1"
                      >
                        <ChannelAvatar name={sub.channelName} src={sub.channelAvatar} size="md" />
                        <div className="min-w-0">
                          <p className="font-semibold text-xs sm:text-sm text-neutral-900 dark:text-white truncate">
                            {sub.channelName}
                          </p>
                          <p className="text-[11px] text-neutral-500 truncate">
                            {sub.channelHandle}
                          </p>
                        </div>
                      </button>

                      <SubscribeButton
                        isSubscribed={true}
                        preference={pref}
                        onToggleSubscribe={() =>
                          onToggleSubscribe({
                            id: sub.channelId,
                            displayName: sub.channelName,
                            handle: sub.channelHandle,
                            avatarUrl: sub.channelAvatar,
                          })
                        }
                        onChangePreference={(nextPref) =>
                          onChangeSubscriptionPreference(
                            {
                              id: sub.channelId,
                              displayName: sub.channelName,
                              handle: sub.channelHandle,
                              avatarUrl: sub.channelAvatar,
                            },
                            nextPref
                          )
                        }
                      />
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-neutral-200 dark:border-white/[0.08] flex justify-end bg-neutral-50/50 dark:bg-white/[0.02]">
              <button
                type="button"
                onClick={() => setManageModalOpen(false)}
                className="h-9 px-4 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
