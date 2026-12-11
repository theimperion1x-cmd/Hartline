import {
  ArrowLeft,
  Calendar,
  Clapperboard,
  Clock,
  Edit3,
  Eye,
  Film,
  Info,
  ListVideo,
  Radio,
  Sparkles,
  TvMinimalPlay,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatCompactNumber, formatDuration, formatRelativeDate } from '../lib/format';
import {
  Channel,
  isShortVideo,
  ReactionType,
  VideoItem,
} from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';
import { MediaImage } from './MediaImage';
import { VideoCard } from './VideoCard';

interface ChannelViewProps {
  channel: Channel;
  videos: VideoItem[];
  likedVideoIds: Set<string>;
  dislikedVideoIds: Set<string>;
  onBack: () => void;
  onOpenSettings: () => void;
  onOpenUpload: () => void;
  onSelectVideo: (video: VideoItem) => void;
  onReactVideo: (video: VideoItem, type: ReactionType) => void;
}

type ChannelTab = 'videos' | 'shorts' | 'playlists' | 'about' | 'upcoming';

export function ChannelView({
  channel,
  videos,
  likedVideoIds,
  dislikedVideoIds,
  onBack,
  onOpenSettings,
  onOpenUpload,
  onSelectVideo,
  onReactVideo,
}: ChannelViewProps) {
  const [activeTab, setActiveTab] = useState<ChannelTab>('videos');

  // Filter creator's own uploads
  const myVideos = useMemo(
    () => videos.filter((v) => v.channelId === channel.id),
    [videos, channel.id]
  );

  const longVideos = useMemo(() => myVideos.filter((v) => !isShortVideo(v)), [myVideos]);
  const shortVideos = useMemo(() => myVideos.filter((v) => isShortVideo(v)), [myVideos]);

  const bannerColor = channel.bannerColor || '#E11D48';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6">
      {/* Top Navigation Row */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to You"
          className="min-h-[44px] px-3 -ml-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-2 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenUpload}
            className="h-9 px-3.5 rounded-lg bg-neutral-100 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.14] text-neutral-900 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-rose-500" />
            <span>Upload</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="h-9 px-3.5 rounded-lg border border-neutral-300 dark:border-white/[0.12] hover:bg-neutral-100 dark:hover:bg-white/[0.08] text-neutral-800 dark:text-neutral-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      {/* 1. Channel Banner */}
      <div
        style={{
          background: channel.bannerImageUrl
            ? `url(${channel.bannerImageUrl}) center/cover no-repeat`
            : `linear-gradient(135deg, ${bannerColor} 0%, #111318 100%)`,
        }}
        className="w-full h-32 sm:h-48 md:h-56 rounded-2xl sm:rounded-3xl relative overflow-hidden shadow-xs flex items-end p-4 sm:p-6"
      >
        <div className="absolute inset-0 bg-radial-gradient from-transparent to-black/40 pointer-events-none" />
      </div>

      {/* 2. Profile Header (Avatar, Name, Username, Subscriber Count) */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 -mt-10 sm:-mt-14 px-2 sm:px-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 min-w-0">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full ring-4 ring-white dark:ring-[#0B0C0F] bg-white dark:bg-[#151820] shadow-md shrink-0 flex items-center justify-center overflow-hidden">
            <ChannelAvatar name={channel.displayName} src={channel.avatarUrl} size="lg" />
          </div>

          <div className="space-y-1 min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-white truncate">
              {channel.displayName}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 font-medium truncate">
              {channel.handle}
            </p>
            <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 tabular-nums flex-wrap">
              <span>{formatCompactNumber(channel.subscriberCount)} subscribers</span>
              <span aria-hidden="true">·</span>
              <span>{myVideos.length} videos</span>
              <span aria-hidden="true">·</span>
              <span>{formatCompactNumber(channel.totalViews)} total views</span>
            </div>
            {channel.bio && (
              <p className="text-xs text-neutral-700 dark:text-neutral-300 line-clamp-2 max-w-xl pt-0.5">
                {channel.bio}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 3. Navigation Tabs */}
      <div className="border-b border-neutral-200 dark:border-white/[0.08]">
        <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto pb-px">
          <button
            type="button"
            onClick={() => setActiveTab('videos')}
            className={`min-h-[44px] px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'videos'
                ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Videos ({longVideos.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('shorts')}
            className={`min-h-[44px] px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'shorts'
                ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Clapperboard className="w-4 h-4" />
            <span>Shorts ({shortVideos.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('playlists')}
            className={`min-h-[44px] px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'playlists'
                ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <ListVideo className="w-4 h-4" />
            <span>Playlists</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('about')}
            className={`min-h-[44px] px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'about'
                ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Info className="w-4 h-4" />
            <span>About</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('upcoming')}
            className={`min-h-[44px] px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'upcoming'
                ? 'border-rose-500 text-rose-600 dark:text-rose-400 font-bold'
                : 'border-transparent text-neutral-500 hover:text-rose-600 dark:hover:text-rose-400'
            }`}
          >
            <Sparkles className="w-4 h-4 text-rose-500" />
            <span>Upcoming Features</span>
          </button>
        </div>
      </div>

      {/* 4. Tab Content */}
      {activeTab === 'videos' && (
        <div>
          {longVideos.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-[#13151B] py-14 px-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto">
                <Film className="w-6 h-6 text-rose-500" />
              </div>
              <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                No long videos uploaded yet
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
                Videos longer than 2 minutes appear in your Videos tab and stream to the Home feed.
              </p>
              <button
                type="button"
                onClick={onOpenUpload}
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload a Video</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7 sm:gap-y-8">
              {longVideos.map((video) => (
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
          )}
        </div>
      )}

      {activeTab === 'shorts' && (
        <div>
          {shortVideos.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-[#13151B] py-14 px-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto">
                <Clapperboard className="w-6 h-6 text-rose-500" />
              </div>
              <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                No Shorts uploaded yet
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
                Videos 2 minutes or less appear in your Shorts tab and stream to the full-screen Shorts player.
              </p>
              <button
                type="button"
                onClick={onOpenUpload}
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Create a Short</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
              {shortVideos.map((short) => (
                <button
                  key={short.id}
                  type="button"
                  onClick={() => onSelectVideo(short)}
                  className="group flex flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-2xl"
                >
                  <div className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-200 dark:border-white/[0.08]">
                    <MediaImage
                      src={short.thumbnailUrl}
                      alt={short.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 pt-8 flex flex-col justify-end">
                      <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                        {short.title}
                      </p>
                      <p className="text-[11px] text-white/70 tabular-nums mt-1">
                        {formatCompactNumber(short.viewsCount)} views
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'playlists' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 flex items-center justify-center text-rose-500">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-neutral-900 dark:text-white">
                  Watch Later
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Private playlist of saved videos to watch later
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-white/[0.08] flex items-center justify-center text-neutral-700 dark:text-neutral-300">
                <Film className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-neutral-900 dark:text-white">
                  Uploads
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {myVideos.length} public uploads on your channel
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'about' && (
        <div className="max-w-2xl space-y-6">
          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
              Description
            </h3>
            <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
              {channel.bio || 'Independent creator streaming on HEARTHLINE.'}
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
              Channel Statistics
            </h3>
            <div className="divide-y divide-neutral-200 dark:divide-white/[0.06] text-xs sm:text-sm">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-2">
                  <Calendar className="w-4 h-4" /> Joined
                </span>
                <span className="font-semibold text-neutral-900 dark:text-white">
                  {formatRelativeDate(channel.createdAt)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-2">
                  <Eye className="w-4 h-4" /> Total Views
                </span>
                <span className="font-semibold text-neutral-900 dark:text-white tabular-nums">
                  {channel.totalViews.toLocaleString()}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-2">
                  <Users className="w-4 h-4" /> Subscribers
                </span>
                <span className="font-semibold text-neutral-900 dark:text-white tabular-nums">
                  {channel.subscriberCount.toLocaleString()}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-2">
                  <Film className="w-4 h-4" /> Uploaded Videos
                </span>
                <span className="font-semibold text-neutral-900 dark:text-white tabular-nums">
                  {myVideos.length}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Clearly Labeled UPCOMING FEATURES Section */}
      {activeTab === 'upcoming' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-dashed border-rose-500/40 bg-rose-500/5 p-5 sm:p-6 space-y-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-rose-600 text-[10px] font-bold text-white uppercase tracking-wider">
                Future Roadmap
              </span>
              <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                Upcoming Channel Features
              </h2>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-2xl">
              These features are actively in development for the next major HEARTHLINE release. They are displayed here for preview and are visually separated from your active live channel functionality.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-dashed border-neutral-300 dark:border-white/[0.14] bg-neutral-50/60 dark:bg-[#13151B] p-5 space-y-3 opacity-90">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-neutral-200 dark:bg-white/[0.08] flex items-center justify-center text-neutral-700 dark:text-neutral-300">
                  <Users className="w-5 h-5 text-rose-500" />
                </div>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-neutral-200 dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-400">
                  Phase 2
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-sm text-neutral-900 dark:text-white">
                  Community Posts & Polls
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                  Publish rich text announcements, picture updates, and interactive polls directly to your subscriber feed between video uploads.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-dashed border-neutral-300 dark:border-white/[0.14] bg-neutral-50/60 dark:bg-[#13151B] p-5 space-y-3 opacity-90">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-neutral-200 dark:bg-white/[0.08] flex items-center justify-center text-neutral-700 dark:text-neutral-300">
                  <UserCheck className="w-5 h-5 text-amber-500" />
                </div>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-neutral-200 dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-400">
                  Phase 2
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-sm text-neutral-900 dark:text-white">
                  Channel Memberships & Badges
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                  Offer monthly recurring support tiers, custom chat loyalty badges, creator emoji, and members-only video access.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-dashed border-neutral-300 dark:border-white/[0.14] bg-neutral-50/60 dark:bg-[#13151B] p-5 space-y-3 opacity-90">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-neutral-200 dark:bg-white/[0.08] flex items-center justify-center text-neutral-700 dark:text-neutral-300">
                  <Radio className="w-5 h-5 text-rose-500" />
                </div>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-neutral-200 dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-400">
                  Phase 3
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-sm text-neutral-900 dark:text-white">
                  Live Broadcast Studio
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                  Broadcast live from browser or OBS with low latency, real-time fan comments, and instant VOD recording archival.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-dashed border-neutral-300 dark:border-white/[0.14] bg-neutral-50/60 dark:bg-[#13151B] p-5 space-y-3 opacity-90">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-neutral-200 dark:bg-white/[0.08] flex items-center justify-center text-neutral-700 dark:text-neutral-300">
                  <Sparkles className="w-5 h-5 text-emerald-500" />
                </div>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-neutral-200 dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-400">
                  Phase 3
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-sm text-neutral-900 dark:text-white">
                  Advanced Audience Analytics
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                  Second-by-second watch retention graphs, traffic sources, audience demographics, and creator reward distributions.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
