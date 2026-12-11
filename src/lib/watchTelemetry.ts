import { ReactionType, VideoCategory, VideoItem, WatchEngagementRecord } from '../types/hartline';

const INTERESTS_PREFIX = 'hartline_interests_';
const TELEMETRY_PREFIX = 'hartline_watch_telemetry_';
const REACTIONS_PREFIX = 'hartline_reactions_';
const MAX_TELEMETRY_RECORDS = 150;

function scopeKey(prefix: string, uid: string | null): string {
  return `${prefix}${uid || 'guest'}`;
}

export function loadSelectedInterests(uid: string | null): VideoCategory[] {
  try {
    const raw = localStorage.getItem(scopeKey(INTERESTS_PREFIX, uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.filter((x) => typeof x === 'string') as VideoCategory[]) : [];
  } catch {
    return [];
  }
}

export function saveSelectedInterests(uid: string | null, interests: VideoCategory[]): void {
  try {
    localStorage.setItem(scopeKey(INTERESTS_PREFIX, uid), JSON.stringify(interests));
  } catch {
    // ignore storage quota failure
  }
}

export function loadWatchTelemetry(uid: string | null): Record<string, WatchEngagementRecord> {
  try {
    const raw = localStorage.getItem(scopeKey(TELEMETRY_PREFIX, uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, WatchEngagementRecord>;
  } catch {
    return {};
  }
}

export function recordWatchProgressTelemetry(
  uid: string | null,
  current: Record<string, WatchEngagementRecord>,
  video: VideoItem,
  watchedSec: number,
  durationSec: number
): Record<string, WatchEngagementRecord> {
  const safeDuration = Math.max(1, durationSec || video.durationSec || 1);
  const safeWatched = Math.max(0, watchedSec);
  const prev = current[video.id];
  const now = Date.now();
  const isNewSession = !prev || now - prev.lastWatchedAt > 10 * 60 * 1000;
  const bestWatched = prev ? Math.max(prev.watchedSec, safeWatched) : safeWatched;
  const completionRate = Math.min(1, bestWatched / safeDuration);

  const updatedRecord: WatchEngagementRecord = {
    videoId: video.id,
    channelId: video.channelId,
    category: video.category,
    watchedSec: Math.round(bestWatched),
    durationSec: Math.round(safeDuration),
    completionRate,
    watchCount: prev ? (isNewSession ? prev.watchCount + 1 : prev.watchCount) : 1,
    lastWatchedAt: now,
  };

  const next: Record<string, WatchEngagementRecord> = {
    ...current,
    [video.id]: updatedRecord,
  };

  // Prune oldest records if exceeding cap
  const entries = Object.entries(next);
  if (entries.length > MAX_TELEMETRY_RECORDS) {
    entries.sort((a, b) => b[1].lastWatchedAt - a[1].lastWatchedAt);
    const trimmed = Object.fromEntries(entries.slice(0, MAX_TELEMETRY_RECORDS));
    try {
      localStorage.setItem(scopeKey(TELEMETRY_PREFIX, uid), JSON.stringify(trimmed));
    } catch {
      // ignore storage quota failure
    }
    return trimmed;
  }

  try {
    localStorage.setItem(scopeKey(TELEMETRY_PREFIX, uid), JSON.stringify(next));
  } catch {
    // ignore storage quota failure
  }
  return next;
}

export function loadCachedReactions(uid: string | null): {
  liked: string[];
  disliked: string[];
} {
  try {
    const raw = localStorage.getItem(scopeKey(REACTIONS_PREFIX, uid));
    if (!raw) return { liked: [], disliked: [] };
    const parsed = JSON.parse(raw) as { liked?: unknown; disliked?: unknown };
    return {
      liked: Array.isArray(parsed.liked)
        ? parsed.liked.filter((v): v is string => typeof v === 'string')
        : [],
      disliked: Array.isArray(parsed.disliked)
        ? parsed.disliked.filter((v): v is string => typeof v === 'string')
        : [],
    };
  } catch {
    return { liked: [], disliked: [] };
  }
}

export function saveCachedReactions(
  uid: string | null,
  likedSet: Set<string>,
  dislikedSet: Set<string>
): void {
  try {
    localStorage.setItem(
      scopeKey(REACTIONS_PREFIX, uid),
      JSON.stringify({
        liked: Array.from(likedSet).slice(-200),
        disliked: Array.from(dislikedSet).slice(-200),
      })
    );
  } catch {
    // ignore
  }
}

export function applyReactionChange(
  likedSet: Set<string>,
  dislikedSet: Set<string>,
  videoId: string,
  nextReaction: ReactionType | null
): { likedSet: Set<string>; dislikedSet: Set<string> } {
  const nextLiked = new Set(likedSet);
  const nextDisliked = new Set(dislikedSet);

  if (nextReaction === 'like') {
    nextLiked.add(videoId);
    nextDisliked.delete(videoId);
  } else if (nextReaction === 'dislike') {
    nextDisliked.add(videoId);
    nextLiked.delete(videoId);
  } else {
    nextLiked.delete(videoId);
    nextDisliked.delete(videoId);
  }

  return { likedSet: nextLiked, dislikedSet: nextDisliked };
}
