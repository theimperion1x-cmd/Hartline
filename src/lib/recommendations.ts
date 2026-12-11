import { RecommendationSignals, VideoCategory, VideoItem } from '../types/hartline';

interface PreferenceProfile {
  categoryAffinity: Map<VideoCategory, number>;
  creatorAffinity: Map<string, number>;
  historyWatchedAt: Map<string, number>;
}

const RECENT_WATCH_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours
const LONG_RECENT_WATCH_COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 hours

function matchesSearch(video: VideoItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    video.title.toLowerCase().includes(q) ||
    video.channelName.toLowerCase().includes(q) ||
    video.category.toLowerCase().includes(q) ||
    video.description.toLowerCase().includes(q)
  );
}

function addScore<K>(map: Map<K, number>, key: K, delta: number): void {
  map.set(key, (map.get(key) || 0) + delta);
}

function buildPreferenceProfile(
  allVideos: VideoItem[],
  signals: RecommendationSignals
): PreferenceProfile {
  const categoryAffinity = new Map<VideoCategory, number>();
  const creatorAffinity = new Map<string, number>();
  const historyWatchedAt = new Map<string, number>();

  const videoById = new Map<string, VideoItem>();
  for (const v of allVideos) {
    videoById.set(v.id, v);
  }

  // 1. Selected user interests
  for (const interest of signals.selectedInterests) {
    addScore(categoryAffinity, interest, 28);
  }

  // 2. Active category filter on Home
  if (signals.activeCategory !== 'All') {
    addScore(categoryAffinity, signals.activeCategory, 22);
  }

  // 3. Followed creators
  for (const channelId of signals.subscribedChannelIds) {
    addScore(creatorAffinity, channelId, 34);
  }

  // 4. Liked & disliked videos
  for (const videoId of signals.likedVideoIds) {
    const vid = videoById.get(videoId);
    if (vid) {
      addScore(categoryAffinity, vid.category, 26);
      addScore(creatorAffinity, vid.channelId, 24);
    }
  }
  for (const videoId of signals.dislikedVideoIds) {
    const vid = videoById.get(videoId);
    if (vid) {
      addScore(categoryAffinity, vid.category, -14);
      addScore(creatorAffinity, vid.channelId, -22);
    }
  }

  // 5. Watch history from Firestore
  signals.watchHistory.forEach((entry, idx) => {
    const recencyWeight = Math.max(0.35, 1 - idx * 0.04);
    const watchedMs = entry.recordedAt.getTime();
    const prevMs = historyWatchedAt.get(entry.videoId) || 0;
    if (watchedMs > prevMs) {
      historyWatchedAt.set(entry.videoId, watchedMs);
    }

    const vid = videoById.get(entry.videoId);
    if (vid) {
      addScore(categoryAffinity, vid.category, 14 * recencyWeight);
      addScore(creatorAffinity, vid.channelId, 12 * recencyWeight);
    } else if (entry.channelId) {
      addScore(creatorAffinity, entry.channelId, 10 * recencyWeight);
    }
  });

  // 6. Real watch duration & completion telemetry
  for (const rec of Object.values(signals.watchTelemetry)) {
    const prevMs = historyWatchedAt.get(rec.videoId) || 0;
    if (rec.lastWatchedAt > prevMs) {
      historyWatchedAt.set(rec.videoId, rec.lastWatchedAt);
    }

    // Longer watch duration and higher completion rate signal genuine interest
    const completionBonus = rec.completionRate >= 0.7 ? 18 : rec.completionRate >= 0.35 ? 9 : 2;
    const durationBonus = Math.min(15, rec.watchedSec / 25);
    addScore(categoryAffinity, rec.category, completionBonus + durationBonus);
    addScore(creatorAffinity, rec.channelId, completionBonus * 0.9 + durationBonus * 0.8);
  }

  return {
    categoryAffinity,
    creatorAffinity,
    historyWatchedAt,
  };
}

function computeTrendingVelocity(video: VideoItem, decayExponent: number, baseHours: number): number {
  const ageHours = Math.max(0, (Date.now() - video.createdAt.getTime()) / (1000 * 60 * 60));
  const rawPop = video.viewsCount + video.likesCount * 5 + video.commentsCount * 8;
  return ((rawPop + 4) / Math.pow(ageHours + baseHours, decayExponent)) * 12;
}

/**
 * Dedicated Short-form (< 2 min) Recommendation Engine.
 * Separate ranking pipeline optimized for short-form velocity, completion,
 * creator affinity, interests, likes, and smart watched exclusion/re-entry.
 */
export function rankShortsRecommendations(
  shorts: VideoItem[],
  allVideos: VideoItem[],
  signals: RecommendationSignals
): VideoItem[] {
  const profile = buildPreferenceProfile(allVideos, signals);
  const now = Date.now();

  const candidates = shorts.filter((short) => {
    if (!matchesSearch(short, signals.searchQuery)) return false;
    if (signals.activeCategory !== 'All' && short.category !== signals.activeCategory) {
      return false;
    }
    return true;
  });

  const primaryPool: { video: VideoItem; score: number }[] = [];
  const revisitPool: { video: VideoItem; score: number }[] = [];

  for (const short of candidates) {
    // Disliked exact short should be pushed down strongly
    const isDisliked = signals.dislikedVideoIds.has(short.id);
    const isLiked = signals.likedVideoIds.has(short.id);
    const isFollowed = signals.subscribedChannelIds.has(short.channelId);
    const isInterestMatch = signals.selectedInterests.includes(short.category);

    const catScore = profile.categoryAffinity.get(short.category) || 0;
    const creatorScore = profile.creatorAffinity.get(short.channelId) || 0;

    // Engagement rate tailored for Shorts
    const denom = Math.max(short.viewsCount, 5);
    const engagementRate =
      (short.likesCount * 3.5 + short.commentsCount * 4.5 - short.dislikesCount * 2.5) / denom;
    const engagementScore = Math.min(45, Math.max(-20, engagementRate * 32));

    // Fast-moving Shorts trending curve
    const trendingScore = Math.min(55, computeTrendingVelocity(short, 1.25, 2));

    // Freshness boost for Shorts uploaded within 72 hours
    const ageHours = Math.max(0, (now - short.createdAt.getTime()) / (1000 * 60 * 60));
    const freshnessBoost = ageHours <= 24 ? 18 : ageHours <= 72 ? 9 : 0;

    // Watch duration & completion affinity
    const ownTelemetry = signals.watchTelemetry[short.id];
    const watchedAtMs = profile.historyWatchedAt.get(short.id) || 0;
    const wasWatched = watchedAtMs > 0;
    const watchedRecently = wasWatched && now - watchedAtMs < RECENT_WATCH_COOLDOWN_MS;
    const completedFully = (ownTelemetry?.completionRate || 0) >= 0.75;

    let score =
      trendingScore +
      engagementScore +
      freshnessBoost +
      catScore * 1.15 +
      creatorScore * 1.25 +
      (isFollowed ? 26 : 0) +
      (isInterestMatch ? 22 : 0) +
      (isLiked ? 16 : 0) -
      (isDisliked ? 120 : 0);

    // Exclude recently watched non-relevant Shorts into revisitPool,
    // while allowing high-relevance (liked / followed creator / matching interest / older watched)
    // content to remain eligible or gently re-appear.
    if (isDisliked) {
      revisitPool.push({ video: short, score: score - 60 });
      continue;
    }

    if (watchedRecently && !isLiked && !isFollowed) {
      const penalty = completedFully ? 42 : 24;
      revisitPool.push({ video: short, score: score - penalty });
      continue;
    }

    if (wasWatched) {
      // Allow relevant watched content (liked, followed, or outside cooldown) to re-appear with soft cooldown
      const relevanceBoost = isLiked || isFollowed || isInterestMatch ? 8 : 0;
      score = score - 14 + relevanceBoost;
    }

    primaryPool.push({ video: short, score });
  }

  primaryPool.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.video.createdAt.getTime() - a.video.createdAt.getTime();
  });

  revisitPool.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.video.createdAt.getTime() - a.video.createdAt.getTime();
  });

  // Combine unseen/relevant primary Shorts first, then allow relevant revisited Shorts to backfill
  return [...primaryPool.map((p) => p.video), ...revisitPool.map((p) => p.video)];
}

/**
 * Dedicated Long-Form (>= 2 min) Recommendation Engine.
 * Maintains separate ranking weights tuned for long-form watch depth,
 * subscriptions, category filters, and steady trending decay.
 */
export function rankLongVideoRecommendations(
  longVideos: VideoItem[],
  allVideos: VideoItem[],
  signals: RecommendationSignals
): VideoItem[] {
  const profile = buildPreferenceProfile(allVideos, signals);
  const now = Date.now();

  const candidates = longVideos.filter((video) => {
    if (!matchesSearch(video, signals.searchQuery)) return false;
    if (signals.activeCategory !== 'All' && video.category !== signals.activeCategory) {
      return false;
    }
    return true;
  });

  const scored = candidates.map((video) => {
    const isDisliked = signals.dislikedVideoIds.has(video.id);
    const isLiked = signals.likedVideoIds.has(video.id);
    const isFollowed = signals.subscribedChannelIds.has(video.channelId);
    const isInterestMatch = signals.selectedInterests.includes(video.category);

    const catScore = profile.categoryAffinity.get(video.category) || 0;
    const creatorScore = profile.creatorAffinity.get(video.channelId) || 0;

    // Long-form engagement favors comments, likes, and total views
    const denom = Math.max(video.viewsCount, 5);
    const engagementRate =
      (video.likesCount * 3 + video.commentsCount * 6 - video.dislikesCount * 2) / denom;
    const engagementScore = Math.min(40, Math.max(-20, engagementRate * 28));

    // Slower trending decay for long-form content
    const trendingScore = Math.min(50, computeTrendingVelocity(video, 0.95, 6));

    // Long-form watch duration affinity
    const ownTelemetry = signals.watchTelemetry[video.id];
    const watchedAtMs = profile.historyWatchedAt.get(video.id) || 0;
    const watchedRecently = watchedAtMs > 0 && now - watchedAtMs < LONG_RECENT_WATCH_COOLDOWN_MS;
    const longWatchBoost = ownTelemetry ? Math.min(12, ownTelemetry.watchedSec / 60) : 0;

    let score =
      trendingScore +
      engagementScore +
      longWatchBoost +
      catScore * 1.1 +
      creatorScore * 1.15 +
      (isFollowed ? 24 : 0) +
      (isInterestMatch ? 20 : 0) +
      (isLiked ? 12 : 0) -
      (isDisliked ? 110 : 0);

    if (watchedRecently && !isLiked && !isFollowed) {
      score -= 22;
    }

    return { video, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.video.createdAt.getTime() - a.video.createdAt.getTime();
  });

  return scored.map((item) => item.video);
}
