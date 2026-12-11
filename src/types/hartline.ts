export const VIDEO_CATEGORIES = [
  'All',
  'Film & Cinema',
  'Music',
  'Technology',
  'Adventure',
  'Culinary',
  'Design',
  'Gaming',
  'Education',
] as const;

export type VideoCategory = Exclude<(typeof VIDEO_CATEGORIES)[number], 'All'>;
export type FilterCategory = (typeof VIDEO_CATEGORIES)[number];

export type VideoVisibility = 'public' | 'unlisted';
export type StorageProvider = 'cloudinary' | 'starter_reel';
export type ReactionType = 'like' | 'dislike';
export type CreatorNotificationPreference = 'all' | 'personalized' | 'none';
export type NotificationType =
  | 'video_upload'
  | 'short_upload'
  | 'live_stream'
  | 'like'
  | 'comment'
  | 'comment_reply'
  | 'new_subscriber'
  | 'system';

export const VALIDATION_LIMITS = {
  MAX_ID_LENGTH: 128,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  MAX_HANDLE_LENGTH: 40,
  HANDLE_PATTERN: /^@[a-zA-Z0-9_.\-]+$/,
  MAX_DISPLAY_NAME_LENGTH: 80,
  MAX_BIO_LENGTH: 500,
  MAX_TITLE_LENGTH: 120,
  MAX_DESCRIPTION_LENGTH: 5000,
  MAX_COMMENT_LENGTH: 1000,
  MAX_URL_LENGTH: 1000,
  MAX_CLOUD_CONFIG_LENGTH: 100,
} as const;

export interface UserPrivate {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Channel {
  id: string;
  ownerId: string;
  handle: string;
  displayName: string;
  avatarUrl?: string;
  bannerImageUrl?: string;
  bannerColor?: string;
  bio?: string;
  subscriberCount: number;
  videoCount: number;
  totalViews: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoItem {
  id: string;
  channelId: string;
  channelName: string;
  channelHandle: string;
  channelAvatar?: string;
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl: string;
  cloudinaryPublicId: string;
  storageProvider: StorageProvider;
  durationSec: number;
  category: VideoCategory;
  visibility: VideoVisibility;
  viewsCount: number;
  likesCount: number;
  dislikesCount: number;
  commentsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  parentCommentId?: string;
  replyToAuthorId?: string;
  replyToAuthorName?: string;
  likesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionItem {
  id: string;
  subscriberId: string;
  channelId: string;
  channelName: string;
  channelHandle: string;
  channelAvatar?: string;
  notificationPreference: CreatorNotificationPreference;
  subscriberInterests?: VideoCategory[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UserNotificationPreferences {
  userId: string;
  pushEnabled: boolean;
  fcmToken?: string;
  defaultCreatorPreference: CreatorNotificationPreference;
  videoUploadsEnabled: boolean;
  shortsUploadsEnabled: boolean;
  liveAlertsEnabled: boolean;
  likesEnabled: boolean;
  commentsEnabled: boolean;
  repliesEnabled: boolean;
  subscribersEnabled: boolean;
  announcementsEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorAvatar?: string;
  type: NotificationType;
  title: string;
  body: string;
  videoId?: string;
  channelId?: string;
  commentId?: string;
  thumbnailUrl?: string;
  isRead: boolean;
  readAt?: Date;
  dedupeKey: string;
  createdAt: Date;
}

export interface UserVideoRef {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  channelId: string;
  channelName: string;
  durationSec: number;
  recordedAt: Date;
}

export interface WatchEngagementRecord {
  videoId: string;
  channelId: string;
  category: VideoCategory;
  watchedSec: number;
  durationSec: number;
  completionRate: number;
  watchCount: number;
  lastWatchedAt: number;
}

export interface RecommendationSignals {
  uid: string | null;
  watchHistory: UserVideoRef[];
  likedVideoIds: Set<string>;
  dislikedVideoIds: Set<string>;
  subscribedChannelIds: Set<string>;
  selectedInterests: VideoCategory[];
  activeCategory: FilterCategory;
  searchQuery: string;
  watchTelemetry: Record<string, WatchEngagementRecord>;
}

export const SHORT_VIDEO_MAX_DURATION_SEC = 120;

export function isShortVideo(video: Pick<VideoItem, 'durationSec'>): boolean {
  return video.durationSec <= SHORT_VIDEO_MAX_DURATION_SEC;
}

export type AppRoute = 'home' | 'shorts' | 'subscriptions' | 'you' | 'watch';
