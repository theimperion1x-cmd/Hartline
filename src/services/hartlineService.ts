import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  DocumentSnapshot,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { sanitizeHandle } from '../lib/format';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AppNotification,
  Channel,
  CreatorNotificationPreference,
  isShortVideo,
  NotificationType,
  ReactionType,
  SubscriptionItem,
  UserNotificationPreferences,
  UserPrivate,
  UserVideoRef,
  VALIDATION_LIMITS,
  VideoCategory,
  VideoComment,
  VideoItem,
  VideoVisibility,
} from '../types/hartline';

function toDate(val: unknown): Date {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return new Date();
}

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function likeCollectionForVideo(video: Pick<VideoItem, 'durationSec'>): 'shortsLikes' | 'videoLikes' {
  return isShortVideo(video) ? 'shortsLikes' : 'videoLikes';
}

function mapVideoDoc(id: string, data: Record<string, unknown>): VideoItem {
  return {
    id,
    channelId: String(data.channelId || ''),
    channelName: String(data.channelName || 'Creator'),
    channelHandle: String(data.channelHandle || '@creator'),
    channelAvatar: typeof data.channelAvatar === 'string' ? data.channelAvatar : '',
    title: String(data.title || 'Untitled Video'),
    description: String(data.description || ''),
    videoUrl: String(data.videoUrl || ''),
    thumbnailUrl: String(data.thumbnailUrl || ''),
    cloudinaryPublicId: String(data.cloudinaryPublicId || ''),
    storageProvider: data.storageProvider === 'starter_reel' ? 'starter_reel' : 'cloudinary',
    durationSec: typeof data.durationSec === 'number' ? data.durationSec : 0,
    category: (data.category as VideoCategory) || 'Film & Cinema',
    visibility: data.visibility === 'unlisted' ? 'unlisted' : 'public',
    viewsCount: typeof data.viewsCount === 'number' ? data.viewsCount : 0,
    likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
    dislikesCount: typeof data.dislikesCount === 'number' ? data.dislikesCount : 0,
    commentsCount: typeof data.commentsCount === 'number' ? data.commentsCount : 0,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

function mapChannelDoc(id: string, data: Record<string, unknown>): Channel {
  return {
    id,
    ownerId: String(data.ownerId || id),
    handle: String(data.handle || '@creator'),
    displayName: String(data.displayName || 'Creator'),
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
    bannerImageUrl: typeof data.bannerImageUrl === 'string' ? data.bannerImageUrl : '',
    bannerColor: typeof data.bannerColor === 'string' ? data.bannerColor : '#E11D48',
    bio: typeof data.bio === 'string' ? data.bio : '',
    subscriberCount: typeof data.subscriberCount === 'number' ? data.subscriberCount : 0,
    videoCount: typeof data.videoCount === 'number' ? data.videoCount : 0,
    totalViews: typeof data.totalViews === 'number' ? data.totalViews : 0,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

function mapNotificationDoc(id: string, data: Record<string, unknown>): AppNotification {
  return {
    id,
    recipientId: String(data.recipientId || ''),
    actorId: String(data.actorId || ''),
    actorName: String(data.actorName || 'Creator'),
    actorAvatar: typeof data.actorAvatar === 'string' ? data.actorAvatar : '',
    type: (data.type as NotificationType) || 'system',
    title: String(data.title || 'HARTLINE update'),
    body: String(data.body || ''),
    videoId: typeof data.videoId === 'string' ? data.videoId : undefined,
    channelId: typeof data.channelId === 'string' ? data.channelId : undefined,
    commentId: typeof data.commentId === 'string' ? data.commentId : undefined,
    thumbnailUrl: typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : undefined,
    isRead: Boolean(data.isRead),
    readAt: data.readAt ? toDate(data.readAt) : undefined,
    dedupeKey: String(data.dedupeKey || id),
    createdAt: toDate(data.createdAt),
  };
}

function mapNotificationPrefsDoc(
  userId: string,
  data: Record<string, unknown>
): UserNotificationPreferences {
  const pref = data.defaultCreatorPreference;
  return {
    userId,
    pushEnabled: Boolean(data.pushEnabled),
    fcmToken: typeof data.fcmToken === 'string' ? data.fcmToken : undefined,
    defaultCreatorPreference:
      pref === 'all' || pref === 'personalized' || pref === 'none' ? pref : 'personalized',
    videoUploadsEnabled: data.videoUploadsEnabled !== false,
    shortsUploadsEnabled: data.shortsUploadsEnabled !== false,
    liveAlertsEnabled: data.liveAlertsEnabled !== false,
    likesEnabled: data.likesEnabled !== false,
    commentsEnabled: data.commentsEnabled !== false,
    repliesEnabled: data.repliesEnabled !== false,
    subscribersEnabled: data.subscribersEnabled !== false,
    announcementsEnabled: data.announcementsEnabled !== false,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

async function createDeduplicatedNotification(params: {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorAvatar?: string;
  type: Exclude<NotificationType, 'system'>;
  title: string;
  body: string;
  videoId?: string;
  channelId?: string;
  commentId?: string;
  thumbnailUrl?: string;
  dedupeKey: string;
}): Promise<void> {
  if (!params.recipientId || !params.actorId || params.recipientId === params.actorId) {
    return;
  }

  const payload: Record<string, unknown> = {
    recipientId: params.recipientId,
    actorId: params.actorId,
    actorName: clampStr(params.actorName || 'HARTLINE Creator', VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH),
    type: params.type,
    title: clampStr(params.title, 140),
    body: clampStr(params.body, 300),
    isRead: false,
    dedupeKey: clampStr(params.dedupeKey, 200),
    createdAt: serverTimestamp(),
  };

  if (params.actorAvatar) {
    payload.actorAvatar = clampStr(params.actorAvatar, 500);
  }
  if (params.videoId && VALIDATION_LIMITS.ID_PATTERN.test(params.videoId)) {
    payload.videoId = params.videoId;
  }
  if (params.channelId && VALIDATION_LIMITS.ID_PATTERN.test(params.channelId)) {
    payload.channelId = params.channelId;
  }
  if (params.commentId && VALIDATION_LIMITS.ID_PATTERN.test(params.commentId)) {
    payload.commentId = params.commentId;
  }
  if (params.thumbnailUrl) {
    payload.thumbnailUrl = clampStr(params.thumbnailUrl, VALIDATION_LIMITS.MAX_URL_LENGTH);
  }

  try {
    await setDoc(doc(db, 'notifications', params.id), payload);
  } catch (err) {
    // Deterministic notification IDs prevent duplicate spam; reject updates silently.
    console.warn('Notification dispatch skipped or already exists:', params.id, err);
  }
}

export async function ensureUserAndChannel(user: User): Promise<{
  userPrivate: UserPrivate;
  channel: Channel;
}> {
  const userPath = `users/${user.uid}`;
  const channelPath = `channels/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const channelRef = doc(db, 'channels', user.uid);

  const safeName = clampStr(
    user.displayName || 'HARTLINE Creator',
    VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH
  );
  const safeEmail = clampStr(user.email || `${user.uid}@hartline.local`, 254);
  const safeAvatar = clampStr(user.photoURL || '', 500);
  const safeHandle = sanitizeHandle(safeName, user.uid);

  let userSnap: DocumentSnapshot | undefined;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        userSnap = await getDoc(userRef);
      } catch (retryErr) {
        if (retryErr instanceof Error && retryErr.message.includes('the client is offline')) {
          console.warn('Firestore offline in ensureUserAndChannel; using authenticated profile.');
          return {
            userPrivate: {
              uid: user.uid,
              email: safeEmail,
              displayName: safeName,
              photoURL: safeAvatar,
              cloudinaryCloudName: 'cthyyvj7',
              cloudinaryUploadPreset: 'hearthline_upload',
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            channel: {
              id: user.uid,
              ownerId: user.uid,
              handle: safeHandle,
              displayName: safeName,
              avatarUrl: safeAvatar,
              bannerColor: '#E11D48',
              bio: 'Independent creator sharing video on HARTLINE.',
              subscriberCount: 0,
              videoCount: 0,
              totalViews: 0,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          };
        }
        handleFirestoreError(retryErr, OperationType.GET, userPath);
      }
    } else {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }

  if (userSnap && !userSnap.exists()) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        email: safeEmail,
        displayName: safeName,
        photoURL: safeAvatar,
        cloudinaryCloudName: 'cthyyvj7',
        cloudinaryUploadPreset: 'hearthline_upload',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      userSnap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  }

  let channelSnap: DocumentSnapshot | undefined;
  try {
    channelSnap = await getDoc(channelRef);
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        channelSnap = await getDoc(channelRef);
      } catch (retryErr) {
        if (retryErr instanceof Error && retryErr.message.includes('the client is offline')) {
          channelSnap = undefined;
        } else {
          handleFirestoreError(retryErr, OperationType.GET, channelPath);
        }
      }
    } else {
      handleFirestoreError(error, OperationType.GET, channelPath);
    }
  }

  if (channelSnap && !channelSnap.exists()) {
    try {
      await setDoc(channelRef, {
        ownerId: user.uid,
        handle: safeHandle,
        displayName: safeName,
        avatarUrl: safeAvatar,
        bannerColor: '#E11D48',
        bio: 'Independent creator sharing video on HARTLINE.',
        subscriberCount: 0,
        videoCount: 0,
        totalViews: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      channelSnap = await getDoc(channelRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, channelPath);
    }
  }

  const uData = (userSnap?.data() || {}) as Record<string, unknown>;
  const cData = (channelSnap?.data() || {}) as Record<string, unknown>;

  return {
    userPrivate: {
      uid: String(uData.uid || user.uid),
      email: String(uData.email || safeEmail),
      displayName: String(uData.displayName || safeName),
      photoURL: typeof uData.photoURL === 'string' ? uData.photoURL : safeAvatar,
      cloudinaryCloudName:
        typeof uData.cloudinaryCloudName === 'string' ? uData.cloudinaryCloudName : '',
      cloudinaryUploadPreset:
        typeof uData.cloudinaryUploadPreset === 'string' ? uData.cloudinaryUploadPreset : '',
      createdAt: toDate(uData.createdAt),
      updatedAt: toDate(uData.updatedAt),
    },
    channel: mapChannelDoc(user.uid, cData),
  };
}

export async function updateCloudinarySettings(
  uid: string,
  cloudName: string,
  uploadPreset: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      cloudinaryCloudName: clampStr(cloudName, VALIDATION_LIMITS.MAX_CLOUD_CONFIG_LENGTH),
      cloudinaryUploadPreset: clampStr(uploadPreset, VALIDATION_LIMITS.MAX_CLOUD_CONFIG_LENGTH),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateChannelProfile(
  uid: string,
  updates: {
    displayName: string;
    handle: string;
    bio: string;
    bannerColor: string;
    avatarUrl?: string;
    bannerImageUrl?: string;
  }
): Promise<Channel> {
  const path = `channels/${uid}`;
  const normalizedHandle = updates.handle.startsWith('@')
    ? updates.handle
    : `@${updates.handle}`;
  const cleanHandle = clampStr(
    normalizedHandle.replace(/[^@a-zA-Z0-9_.\-]/g, ''),
    VALIDATION_LIMITS.MAX_HANDLE_LENGTH
  );

  try {
    const payload: Record<string, unknown> = {
      displayName: clampStr(
        updates.displayName || 'Creator',
        VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ),
      handle: cleanHandle.length >= 2 ? cleanHandle : `@user_${uid.slice(0, 6)}`,
      bio: clampStr(updates.bio, VALIDATION_LIMITS.MAX_BIO_LENGTH),
      bannerColor: clampStr(updates.bannerColor || '#E11D48', 32),
      updatedAt: serverTimestamp(),
    };

    if (typeof updates.avatarUrl === 'string') {
      payload.avatarUrl = clampStr(updates.avatarUrl, 500);
    }
    if (typeof updates.bannerImageUrl === 'string') {
      payload.bannerImageUrl = clampStr(updates.bannerImageUrl, 1000);
    }

    await updateDoc(doc(db, 'channels', uid), payload);
    const snap = await getDoc(doc(db, 'channels', uid));
    return mapChannelDoc(uid, (snap.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchPublicVideos(limitCount = 60): Promise<VideoItem[]> {
  const path = 'videos';
  try {
    const q = query(
      collection(db, 'videos'),
      where('visibility', '==', 'public'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapVideoDoc(d.id, d.data() as Record<string, unknown>));
    return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribePublicVideos(
  limitCount: number,
  onUpdate: (payload: {
    items: VideoItem[];
    lastDoc: QueryDocumentSnapshot<DocumentData> | null;
    hasMore: boolean;
  }) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'videos';
  const q = query(
    collection(db, 'videos'),
    where('visibility', '==', 'public'),
    limit(limitCount)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapVideoDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      onUpdate({
        items,
        lastDoc,
        hasMore: snap.docs.length >= limitCount,
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function fetchPublicVideosPage(
  pageSize = 24,
  cursorDoc?: QueryDocumentSnapshot<DocumentData> | null
): Promise<{
  items: VideoItem[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const path = 'videos';
  try {
    const q = cursorDoc
      ? query(
          collection(db, 'videos'),
          where('visibility', '==', 'public'),
          startAfter(cursorDoc),
          limit(pageSize)
        )
      : query(
          collection(db, 'videos'),
          where('visibility', '==', 'public'),
          limit(pageSize)
        );
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => mapVideoDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      items,
      lastDoc,
      hasMore: snap.docs.length >= pageSize,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchChannelVideos(channelId: string, viewerUid?: string): Promise<VideoItem[]> {
  const path = 'videos';
  try {
    const q =
      viewerUid === channelId
        ? query(collection(db, 'videos'), where('channelId', '==', channelId), limit(60))
        : query(
            collection(db, 'videos'),
            where('channelId', '==', channelId),
            where('visibility', '==', 'public'),
            limit(60)
          );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapVideoDoc(d.id, d.data() as Record<string, unknown>));
    return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchChannelById(channelId: string): Promise<Channel | null> {
  const path = `channels/${channelId}`;
  try {
    const snap = await getDoc(doc(db, 'channels', channelId));
    if (!snap.exists()) return null;
    return mapChannelDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchVideoById(videoId: string): Promise<VideoItem | null> {
  const path = `videos/${videoId}`;
  try {
    const snap = await getDoc(doc(db, 'videos', videoId));
    if (!snap.exists()) return null;
    return mapVideoDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function fanOutCreatorNotifications(params: {
  channel: Channel;
  type: 'video_upload' | 'short_upload' | 'live_stream';
  videoId?: string;
  title: string;
  body: string;
  category?: VideoCategory;
  thumbnailUrl?: string;
}): Promise<void> {
  try {
    const subsSnap = await getDocs(
      query(collection(db, 'subscriptions'), where('channelId', '==', params.channel.id), limit(250))
    );

    const eligibleSubs = subsSnap.docs.filter((d) => {
      const data = d.data() as Record<string, unknown>;
      const subscriberId = String(data.subscriberId || '');
      if (!subscriberId || subscriberId === params.channel.id) return false;

      const pref = data.notificationPreference;
      if (pref === 'none') return false;
      if (pref === 'all') return true;

      // Personalized rule: notify if category matches subscriber's interests,
      // or if subscriber has not restricted interests yet.
      if (!params.category) return true;
      const interests = Array.isArray(data.subscriberInterests)
        ? (data.subscriberInterests as string[])
        : [];
      return interests.length === 0 || interests.includes(params.category);
    });

    if (eligibleSubs.length === 0) return;

    await Promise.allSettled(
      eligibleSubs.map((d) => {
        const subscriberId = String(d.data().subscriberId);
        const dedupeKey = params.videoId
          ? `upload_${params.videoId}_${subscriberId}`
          : `live_${params.channel.id}_${Date.now()}_${subscriberId}`;
        const notifId = params.videoId
          ? `notif_upload_${params.videoId}_${subscriberId}`
          : `notif_live_${params.channel.id}_${subscriberId}_${Date.now()}`;

        return createDeduplicatedNotification({
          id: notifId,
          recipientId: subscriberId,
          actorId: params.channel.id,
          actorName: params.channel.displayName,
          actorAvatar: params.channel.avatarUrl,
          type: params.type,
          title: params.title,
          body: params.body,
          videoId: params.videoId,
          channelId: params.channel.id,
          thumbnailUrl: params.thumbnailUrl,
          dedupeKey,
        });
      })
    );
  } catch (err) {
    console.warn('Creator notification fan-out skipped:', err);
  }
}

export async function publishVideoToFirestore(
  channel: Channel,
  input: {
    title: string;
    description: string;
    videoUrl: string;
    thumbnailUrl: string;
    cloudinaryPublicId: string;
    storageProvider: 'cloudinary' | 'starter_reel';
    durationSec: number;
    clientDurationSec?: number;
    cloudinaryDurationSec?: number;
    expectedIsShort?: boolean;
    category: VideoCategory;
    visibility: VideoVisibility;
  }
): Promise<VideoItem> {
  const cleanTitle = clampStr(input.title, VALIDATION_LIMITS.MAX_TITLE_LENGTH);
  const cleanDescription = clampStr(input.description, VALIDATION_LIMITS.MAX_DESCRIPTION_LENGTH);
  const cleanVideoUrl = clampStr(input.videoUrl, VALIDATION_LIMITS.MAX_URL_LENGTH);
  const cleanThumbUrl = clampStr(input.thumbnailUrl, VALIDATION_LIMITS.MAX_URL_LENGTH);

  let verifiedDuration = Math.max(0, Math.min(86400, Math.floor(input.durationSec)));
  const expectedIsShort =
    typeof input.expectedIsShort === 'boolean'
      ? input.expectedIsShort
      : isShortVideo({ durationSec: verifiedDuration });

  // Backend validation before publishing to Firestore
  const validationRes = await fetch('/api/videos/validate-publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: cleanTitle,
      description: cleanDescription,
      videoUrl: cleanVideoUrl,
      thumbnailUrl: cleanThumbUrl,
      cloudinaryPublicId: clampStr(input.cloudinaryPublicId, 300),
      storageProvider: input.storageProvider,
      durationSec: verifiedDuration,
      clientDurationSec: input.clientDurationSec,
      cloudinaryDurationSec: input.cloudinaryDurationSec,
      expectedIsShort,
      expectedContentType: expectedIsShort ? 'shorts' : 'long',
      category: input.category,
      visibility: input.visibility,
    }),
  });

  const validationJson = (await validationRes.json().catch(() => null)) as
    | {
        valid?: boolean;
        verifiedDurationSec?: number;
        isShort?: boolean;
        error?: string;
      }
    | null;

  if (!validationRes.ok || !validationJson?.valid) {
    throw new Error(
      validationJson?.error || 'Backend video validation rejected the upload metadata.'
    );
  }

  if (typeof validationJson.verifiedDurationSec === 'number' && validationJson.verifiedDurationSec > 0) {
    verifiedDuration = Math.max(1, Math.min(86400, Math.floor(validationJson.verifiedDurationSec)));
  }

  if (isShortVideo({ durationSec: verifiedDuration }) !== expectedIsShort) {
    throw new Error(
      'Published video classification mismatch with detected duration. Upload rejected.'
    );
  }

  const videoId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `videos/${videoId}`;

  const payload = {
    channelId: channel.id,
    channelName: clampStr(channel.displayName, VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH),
    channelHandle: clampStr(channel.handle, VALIDATION_LIMITS.MAX_HANDLE_LENGTH),
    channelAvatar: clampStr(channel.avatarUrl || '', 500),
    title: cleanTitle,
    description: cleanDescription,
    videoUrl: cleanVideoUrl,
    thumbnailUrl: cleanThumbUrl,
    cloudinaryPublicId: clampStr(input.cloudinaryPublicId, 300),
    storageProvider: input.storageProvider,
    durationSec: verifiedDuration,
    category: input.category,
    visibility: input.visibility,
    viewsCount: 0,
    likesCount: 0,
    dislikesCount: 0,
    commentsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'videos', videoId), payload);
    batch.update(doc(db, 'channels', channel.id), {
      videoCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const createdSnap = await getDoc(doc(db, 'videos', videoId));
    const createdVideo = mapVideoDoc(
      videoId,
      (createdSnap.data() || payload) as Record<string, unknown>
    );

    if (createdVideo.visibility === 'public') {
      const shortUpload = isShortVideo(createdVideo);
      void fanOutCreatorNotifications({
        channel,
        type: shortUpload ? 'short_upload' : 'video_upload',
        videoId: createdVideo.id,
        title: shortUpload
          ? `${channel.displayName} uploaded a Short`
          : `${channel.displayName} uploaded a new video`,
        body: createdVideo.title,
        category: createdVideo.category,
        thumbnailUrl: createdVideo.thumbnailUrl,
      });
    }

    return createdVideo;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function publishLiveStreamAlert(
  channel: Channel,
  streamTitle: string
): Promise<void> {
  await fanOutCreatorNotifications({
    channel,
    type: 'live_stream',
    title: `${channel.displayName} is live now`,
    body: clampStr(streamTitle || 'Watch live stream on HARTLINE', 280),
    thumbnailUrl: channel.avatarUrl,
  });
}

export async function updateVideoMetadata(
  videoId: string,
  updates: {
    title: string;
    description: string;
    category: VideoCategory;
    visibility: VideoVisibility;
    thumbnailUrl: string;
  }
): Promise<void> {
  const path = `videos/${videoId}`;
  try {
    await updateDoc(doc(db, 'videos', videoId), {
      title: clampStr(updates.title, VALIDATION_LIMITS.MAX_TITLE_LENGTH),
      description: clampStr(updates.description, VALIDATION_LIMITS.MAX_DESCRIPTION_LENGTH),
      category: updates.category,
      visibility: updates.visibility,
      thumbnailUrl: clampStr(updates.thumbnailUrl, VALIDATION_LIMITS.MAX_URL_LENGTH),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVideo(video: VideoItem): Promise<void> {
  const path = `videos/${video.id}`;
  try {
    const channelSnap = await getDoc(doc(db, 'channels', video.channelId));
    const currentVideoCount =
      typeof channelSnap.data()?.videoCount === 'number' ? channelSnap.data()!.videoCount : 0;

    const batch = writeBatch(db);
    batch.delete(doc(db, 'videos', video.id));
    if (currentVideoCount > 0) {
      batch.update(doc(db, 'channels', video.channelId), {
        videoCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordVideoView(video: VideoItem, currentUser: User | null): Promise<void> {
  if (!currentUser || !currentUser.emailVerified) {
    return;
  }

  const historyPath = `users/${currentUser.uid}/history/${video.id}`;
  try {
    const batch = writeBatch(db);
    if (video.visibility === 'public') {
      batch.update(doc(db, 'videos', video.id), {
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'channels', video.channelId), {
        totalViews: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'users', currentUser.uid, 'history', video.id), {
      videoId: video.id,
      title: clampStr(video.title, VALIDATION_LIMITS.MAX_TITLE_LENGTH),
      thumbnailUrl: clampStr(video.thumbnailUrl, VALIDATION_LIMITS.MAX_URL_LENGTH),
      channelId: video.channelId,
      channelName: clampStr(video.channelName, VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH),
      durationSec: video.durationSec,
      recordedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, historyPath);
  }
}

export async function fetchUserReaction(
  videoId: string,
  userId: string
): Promise<ReactionType | null> {
  const path = `videos/${videoId}/reactions/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'videos', videoId, 'reactions', userId));
    if (!snap.exists()) return null;
    const type = snap.data()?.type;
    return type === 'like' || type === 'dislike' ? type : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchUserReactionsForVideos(
  videoIds: string[],
  userId: string
): Promise<{ likedIds: string[]; dislikedIds: string[] }> {
  const sample = videoIds.slice(0, 15);
  const results = await Promise.allSettled(
    sample.map(async (videoId) => {
      const snap = await getDoc(doc(db, 'videos', videoId, 'reactions', userId));
      if (!snap.exists()) return null;
      const type = snap.data()?.type;
      if (type === 'like' || type === 'dislike') {
        return { videoId, type: type as ReactionType };
      }
      return null;
    })
  );

  const likedIds: string[] = [];
  const dislikedIds: string[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled' && res.value) {
      if (res.value.type === 'like') likedIds.push(res.value.videoId);
      else dislikedIds.push(res.value.videoId);
    }
  }
  return { likedIds, dislikedIds };
}

export async function toggleVideoReaction(
  video: VideoItem,
  actor: User | string,
  targetType: ReactionType
): Promise<{
  reaction: ReactionType | null;
  likesDelta: number;
  dislikesDelta: number;
}> {
  const userId = typeof actor === 'string' ? actor : actor.uid;
  const actorName = typeof actor === 'string' ? 'A viewer' : actor.displayName || 'A viewer';
  const actorAvatar = typeof actor === 'string' ? '' : actor.photoURL || '';

  const likeCol = likeCollectionForVideo(video);
  const likeId = `${video.id}_${userId}`;
  const reactionRef = doc(db, 'videos', video.id, 'reactions', userId);
  const likeEdgeRef = doc(db, likeCol, likeId);
  const videoRef = doc(db, 'videos', video.id);
  const path = `videos/${video.id}/reactions/${userId}`;

  try {
    const result = await runTransaction(db, async (tx) => {
      const [reactionSnap, videoSnap, likeEdgeSnap] = await Promise.all([
        tx.get(reactionRef),
        tx.get(videoRef),
        tx.get(likeEdgeRef),
      ]);

      const currentLikes =
        typeof videoSnap.data()?.likesCount === 'number'
          ? videoSnap.data()!.likesCount
          : video.likesCount;
      const currentDislikes =
        typeof videoSnap.data()?.dislikesCount === 'number'
          ? videoSnap.data()!.dislikesCount
          : video.dislikesCount;
      const currentType = reactionSnap.exists()
        ? (reactionSnap.data()?.type as ReactionType | undefined)
        : undefined;

      let likesDelta = 0;
      let dislikesDelta = 0;
      let nextReaction: ReactionType | null = targetType;

      if (currentType === targetType) {
        tx.delete(reactionRef);
        if (likeEdgeSnap.exists()) {
          tx.delete(likeEdgeRef);
        }
        nextReaction = null;
        if (targetType === 'like' && currentLikes > 0) likesDelta = -1;
        if (targetType === 'dislike' && currentDislikes > 0) dislikesDelta = -1;
      } else if (currentType && currentType !== targetType) {
        tx.update(reactionRef, {
          type: targetType,
          updatedAt: serverTimestamp(),
        });
        if (targetType === 'like') {
          likesDelta = 1;
          dislikesDelta = currentDislikes > 0 ? -1 : 0;
          if (!likeEdgeSnap.exists()) {
            tx.set(likeEdgeRef, {
              videoId: video.id,
              userId,
              channelId: video.channelId,
              createdAt: serverTimestamp(),
            });
          }
        } else {
          dislikesDelta = 1;
          likesDelta = currentLikes > 0 ? -1 : 0;
          if (likeEdgeSnap.exists()) {
            tx.delete(likeEdgeRef);
          }
        }
      } else {
        tx.set(reactionRef, {
          videoId: video.id,
          userId,
          type: targetType,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (targetType === 'like') {
          likesDelta = 1;
          if (!likeEdgeSnap.exists()) {
            tx.set(likeEdgeRef, {
              videoId: video.id,
              userId,
              channelId: video.channelId,
              createdAt: serverTimestamp(),
            });
          }
        } else {
          dislikesDelta = 1;
        }
      }

      tx.update(videoRef, {
        likesCount: Math.max(0, currentLikes + likesDelta),
        dislikesCount: Math.max(0, currentDislikes + dislikesDelta),
        updatedAt: serverTimestamp(),
      });

      return { reaction: nextReaction, likesDelta, dislikesDelta };
    });

    if (result.reaction === 'like' && video.channelId !== userId) {
      void createDeduplicatedNotification({
        id: `notif_like_${video.id}_${userId}`,
        recipientId: video.channelId,
        actorId: userId,
        actorName,
        actorAvatar,
        type: 'like',
        title: `${actorName} liked your ${isShortVideo(video) ? 'Short' : 'video'}`,
        body: video.title,
        videoId: video.id,
        channelId: video.channelId,
        thumbnailUrl: video.thumbnailUrl,
        dedupeKey: `like_${video.id}_${userId}`,
      });
    }

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureShortDoubleTapLike(
  video: VideoItem,
  actor: User
): Promise<{
  reaction: ReactionType;
  alreadyLiked: boolean;
  likesDelta: number;
  dislikesDelta: number;
}> {
  const userId = actor.uid;
  const likeId = `${video.id}_${userId}`;
  const reactionRef = doc(db, 'videos', video.id, 'reactions', userId);
  const shortLikeRef = doc(db, 'shortsLikes', likeId);
  const videoRef = doc(db, 'videos', video.id);
  const path = `shortsLikes/${likeId}`;

  try {
    const result = await runTransaction(db, async (tx) => {
      const [reactionSnap, videoSnap, shortLikeSnap] = await Promise.all([
        tx.get(reactionRef),
        tx.get(videoRef),
        tx.get(shortLikeRef),
      ]);

      const currentType = reactionSnap.exists()
        ? (reactionSnap.data()?.type as ReactionType | undefined)
        : undefined;
      const currentLikes =
        typeof videoSnap.data()?.likesCount === 'number'
          ? videoSnap.data()!.likesCount
          : video.likesCount;
      const currentDislikes =
        typeof videoSnap.data()?.dislikesCount === 'number'
          ? videoSnap.data()!.dislikesCount
          : video.dislikesCount;

      if (shortLikeSnap.exists() || currentType === 'like') {
        if (!shortLikeSnap.exists()) {
          tx.set(shortLikeRef, {
            videoId: video.id,
            userId,
            channelId: video.channelId,
            createdAt: serverTimestamp(),
          });
        }
        return {
          reaction: 'like' as const,
          alreadyLiked: true,
          likesDelta: 0,
          dislikesDelta: 0,
        };
      }

      const dislikesDelta = currentType === 'dislike' && currentDislikes > 0 ? -1 : 0;

      if (currentType === 'dislike') {
        tx.update(reactionRef, {
          type: 'like',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(reactionRef, {
          videoId: video.id,
          userId,
          type: 'like',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(shortLikeRef, {
        videoId: video.id,
        userId,
        channelId: video.channelId,
        createdAt: serverTimestamp(),
      });

      tx.update(videoRef, {
        likesCount: currentLikes + 1,
        dislikesCount: Math.max(0, currentDislikes + dislikesDelta),
        updatedAt: serverTimestamp(),
      });

      return {
        reaction: 'like' as const,
        alreadyLiked: false,
        likesDelta: 1,
        dislikesDelta,
      };
    });

    if (!result.alreadyLiked && video.channelId !== userId) {
      const actorName = actor.displayName || 'A viewer';
      void createDeduplicatedNotification({
        id: `notif_like_${video.id}_${userId}`,
        recipientId: video.channelId,
        actorId: userId,
        actorName,
        actorAvatar: actor.photoURL || '',
        type: 'like',
        title: `${actorName} liked your Short`,
        body: video.title,
        videoId: video.id,
        channelId: video.channelId,
        thumbnailUrl: video.thumbnailUrl,
        dedupeKey: `like_${video.id}_${userId}`,
      });
    }

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchComments(videoId: string): Promise<VideoComment[]> {
  const path = `videos/${videoId}/comments`;
  try {
    const q = query(
      collection(db, 'videos', videoId, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        videoId: String(data.videoId || videoId),
        authorId: String(data.authorId || ''),
        authorName: String(data.authorName || 'Viewer'),
        authorAvatar: typeof data.authorAvatar === 'string' ? data.authorAvatar : '',
        text: String(data.text || ''),
        parentCommentId:
          typeof data.parentCommentId === 'string' ? data.parentCommentId : undefined,
        replyToAuthorId:
          typeof data.replyToAuthorId === 'string' ? data.replyToAuthorId : undefined,
        replyToAuthorName:
          typeof data.replyToAuthorName === 'string' ? data.replyToAuthorName : undefined,
        likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addComment(
  video: VideoItem | string,
  user: User,
  text: string,
  replyTo?: { parentCommentId: string; authorId: string; authorName: string }
): Promise<VideoComment> {
  const videoId = typeof video === 'string' ? video : video.id;
  const videoObj = typeof video === 'string' ? null : video;
  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `videos/${videoId}/comments/${commentId}`;
  const cleanText = clampStr(text, VALIDATION_LIMITS.MAX_COMMENT_LENGTH);
  const authorName = clampStr(
    user.displayName || 'HARTLINE Viewer',
    VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH
  );
  const authorAvatar = clampStr(user.photoURL || '', 500);

  const commentPayload: Record<string, unknown> = {
    videoId,
    authorId: user.uid,
    authorName,
    authorAvatar,
    text: cleanText,
    likesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (replyTo) {
    commentPayload.parentCommentId = replyTo.parentCommentId;
    commentPayload.replyToAuthorId = replyTo.authorId;
    commentPayload.replyToAuthorName = clampStr(
      replyTo.authorName,
      VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH
    );
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'videos', videoId, 'comments', commentId), commentPayload);
    batch.update(doc(db, 'videos', videoId), {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (replyTo && replyTo.authorId !== user.uid) {
      void createDeduplicatedNotification({
        id: `notif_reply_${commentId}_${replyTo.authorId}`,
        recipientId: replyTo.authorId,
        actorId: user.uid,
        actorName: authorName,
        actorAvatar: authorAvatar,
        type: 'comment_reply',
        title: `${authorName} replied to your comment`,
        body: cleanText,
        videoId,
        channelId: videoObj?.channelId,
        commentId,
        thumbnailUrl: videoObj?.thumbnailUrl,
        dedupeKey: `reply_${commentId}_${replyTo.authorId}`,
      });
    }

    if (videoObj && videoObj.channelId !== user.uid && videoObj.channelId !== replyTo?.authorId) {
      void createDeduplicatedNotification({
        id: `notif_comment_${commentId}_${videoObj.channelId}`,
        recipientId: videoObj.channelId,
        actorId: user.uid,
        actorName: authorName,
        actorAvatar: authorAvatar,
        type: 'comment',
        title: `${authorName} commented on ${videoObj.title}`,
        body: cleanText,
        videoId,
        channelId: videoObj.channelId,
        commentId,
        thumbnailUrl: videoObj.thumbnailUrl,
        dedupeKey: `comment_${commentId}_${videoObj.channelId}`,
      });
    }

    return {
      id: commentId,
      videoId,
      authorId: user.uid,
      authorName,
      authorAvatar,
      text: cleanText,
      parentCommentId: replyTo?.parentCommentId,
      replyToAuthorId: replyTo?.authorId,
      replyToAuthorName: replyTo?.authorName,
      likesCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteComment(video: VideoItem, commentId: string): Promise<void> {
  const path = `videos/${video.id}/comments/${commentId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'videos', video.id, 'comments', commentId));
    if (video.commentsCount > 0) {
      batch.update(doc(db, 'videos', video.id), {
        commentsCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchMySubscriptions(subscriberId: string): Promise<SubscriptionItem[]> {
  const path = 'subscriptions';
  try {
    const q = query(
      collection(db, 'subscriptions'),
      where('subscriberId', '==', subscriberId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawPref = data.notificationPreference;
      const notificationPreference: CreatorNotificationPreference =
        rawPref === 'all' || rawPref === 'personalized' || rawPref === 'none'
          ? rawPref
          : 'personalized';

      return {
        id: d.id,
        subscriberId: String(data.subscriberId || subscriberId),
        channelId: String(data.channelId || ''),
        channelName: String(data.channelName || 'Creator'),
        channelHandle: String(data.channelHandle || '@creator'),
        channelAvatar: typeof data.channelAvatar === 'string' ? data.channelAvatar : '',
        notificationPreference,
        subscriberInterests: Array.isArray(data.subscriberInterests)
          ? (data.subscriberInterests as VideoCategory[])
          : undefined,
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt || data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeMySubscriptions(
  subscriberId: string,
  onUpdate: (items: SubscriptionItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'subscriptions';
  const q = query(
    collection(db, 'subscriptions'),
    where('subscriberId', '==', subscriberId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawPref = data.notificationPreference;
        const notificationPreference: CreatorNotificationPreference =
          rawPref === 'all' || rawPref === 'personalized' || rawPref === 'none'
            ? rawPref
            : 'personalized';

        return {
          id: d.id,
          subscriberId: String(data.subscriberId || subscriberId),
          channelId: String(data.channelId || ''),
          channelName: String(data.channelName || 'Creator'),
          channelHandle: String(data.channelHandle || '@creator'),
          channelAvatar: typeof data.channelAvatar === 'string' ? data.channelAvatar : '',
          notificationPreference,
          subscriberInterests: Array.isArray(data.subscriberInterests)
            ? (data.subscriberInterests as VideoCategory[])
            : undefined,
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt || data.createdAt),
        };
      });
      onUpdate(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function fetchDiscoverChannels(limitCount = 16): Promise<Channel[]> {
  const path = 'channels';
  try {
    const q = query(
      collection(db, 'channels'),
      where('videoCount', '>=', 0),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapChannelDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.subscriberCount - a.subscriberCount || b.videoCount - a.videoCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleSubscription(
  subscriberId: string,
  channel: { id: string; displayName: string; handle: string; avatarUrl?: string },
  options?: {
    subscriberName?: string;
    subscriberAvatar?: string;
    subscriberInterests?: VideoCategory[];
    defaultPreference?: CreatorNotificationPreference;
  }
): Promise<{
  subscribed: boolean;
  subscriberDelta: number;
  notificationPreference: CreatorNotificationPreference;
}> {
  const subId = `${subscriberId}_${channel.id}`;
  const path = `subscriptions/${subId}`;
  const subRef = doc(db, 'subscriptions', subId);
  const creatorPrefRef = doc(
    db,
    'userNotificationPreferences',
    subscriberId,
    'creators',
    channel.id
  );
  const channelRef = doc(db, 'channels', channel.id);

  try {
    const [subSnap, channelSnap] = await Promise.all([getDoc(subRef), getDoc(channelRef)]);
    if (!channelSnap.exists()) {
      return {
        subscribed: false,
        subscriberDelta: 0,
        notificationPreference: 'personalized',
      };
    }
    const currentSubs =
      typeof channelSnap.data()?.subscriberCount === 'number'
        ? channelSnap.data()!.subscriberCount
        : 0;

    const batch = writeBatch(db);
    if (subSnap.exists()) {
      batch.delete(subRef);
      batch.delete(creatorPrefRef);
      const delta = currentSubs > 0 ? -1 : 0;
      if (delta !== 0) {
        batch.update(channelRef, {
          subscriberCount: increment(delta),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return {
        subscribed: false,
        subscriberDelta: delta,
        notificationPreference: 'none',
      };
    } else {
      const initialPref: CreatorNotificationPreference =
        options?.defaultPreference || 'personalized';
      const interests = (options?.subscriberInterests || []).slice(0, 8);
      const safeChannelName = clampStr(
        channel.displayName || String(channelSnap.data()?.displayName || 'Creator'),
        VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ) || 'Creator';
      const rawHandle =
        channel.handle && channel.handle.length >= 2
          ? channel.handle
          : String(channelSnap.data()?.handle || '@creator');
      const safeChannelHandle =
        clampStr(rawHandle, VALIDATION_LIMITS.MAX_HANDLE_LENGTH) || '@creator';

      batch.set(subRef, {
        subscriberId,
        channelId: channel.id,
        channelName: safeChannelName,
        channelHandle: safeChannelHandle.length >= 2 ? safeChannelHandle : '@creator',
        channelAvatar: clampStr(channel.avatarUrl || '', 500),
        notificationPreference: initialPref,
        subscriberInterests: interests,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(creatorPrefRef, {
        userId: subscriberId,
        channelId: channel.id,
        channelName: safeChannelName,
        preference: initialPref,
        updatedAt: serverTimestamp(),
      });
      batch.update(channelRef, {
        subscriberCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const actorName = options?.subscriberName || 'A new subscriber';
      void createDeduplicatedNotification({
        id: `notif_sub_${subscriberId}_${channel.id}`,
        recipientId: channel.id,
        actorId: subscriberId,
        actorName,
        actorAvatar: options?.subscriberAvatar || '',
        type: 'new_subscriber',
        title: `${actorName} subscribed to your channel`,
        body: 'You gained a new subscriber on HARTLINE.',
        channelId: channel.id,
        dedupeKey: `sub_${subscriberId}_${channel.id}`,
      });

      return {
        subscribed: true,
        subscriberDelta: 1,
        notificationPreference: initialPref,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCreatorNotificationPreference(
  subscriberId: string,
  channel: { id: string; displayName: string; handle: string; avatarUrl?: string },
  preference: CreatorNotificationPreference,
  subscriberInterests: VideoCategory[] = []
): Promise<void> {
  const subId = `${subscriberId}_${channel.id}`;
  const path = `subscriptions/${subId}`;
  const subRef = doc(db, 'subscriptions', subId);
  const creatorPrefRef = doc(
    db,
    'userNotificationPreferences',
    subscriberId,
    'creators',
    channel.id
  );

  try {
    const subSnap = await getDoc(subRef);
    const batch = writeBatch(db);
    const safeChannelName =
      clampStr(channel.displayName || 'Creator', VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH) ||
      'Creator';
    const safeChannelHandle =
      channel.handle && channel.handle.length >= 2
        ? clampStr(channel.handle, VALIDATION_LIMITS.MAX_HANDLE_LENGTH)
        : '@creator';

    if (subSnap.exists()) {
      batch.update(subRef, {
        notificationPreference: preference,
        subscriberInterests: subscriberInterests.slice(0, 8),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(subRef, {
        subscriberId,
        channelId: channel.id,
        channelName: safeChannelName,
        channelHandle: safeChannelHandle,
        channelAvatar: clampStr(channel.avatarUrl || '', 500),
        notificationPreference: preference,
        subscriberInterests: subscriberInterests.slice(0, 8),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(creatorPrefRef, {
      userId: subscriberId,
      channelId: channel.id,
      channelName: safeChannelName,
      preference,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncSubscriberInterests(
  subscriberId: string,
  subscriptions: SubscriptionItem[],
  interests: VideoCategory[]
): Promise<void> {
  if (subscriptions.length === 0) return;
  const clamped = interests.slice(0, 8);
  const batch = writeBatch(db);
  for (const sub of subscriptions.slice(0, 50)) {
    batch.update(doc(db, 'subscriptions', sub.id), {
      subscriberInterests: clamped,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch {
    // Non-blocking sync for legacy subscription docs
  }
}

export function subscribeNotifications(
  recipientId: string,
  limitCount: number,
  onUpdate: (payload: { items: AppNotification[]; hasMore: boolean }) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(
    collection(db, 'notifications'),
    where('recipientId', '==', recipientId),
    limit(limitCount)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapNotificationDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      onUpdate({
        items,
        hasMore: snap.docs.length >= limitCount,
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function markNotificationAsRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
      readAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsAsRead(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;
  const path = 'notifications';
  try {
    const batch = writeBatch(db);
    for (const id of notificationIds.slice(0, 400)) {
      batch.update(doc(db, 'notifications', id), {
        isRead: true,
        readAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNotificationItem(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchOrInitNotificationPreferences(
  userId: string
): Promise<UserNotificationPreferences> {
  const path = `userNotificationPreferences/${userId}`;
  const ref = doc(db, 'userNotificationPreferences', userId);
  const defaults: UserNotificationPreferences = {
    userId,
    pushEnabled: false,
    defaultCreatorPreference: 'personalized',
    videoUploadsEnabled: true,
    shortsUploadsEnabled: true,
    liveAlertsEnabled: true,
    likesEnabled: true,
    commentsEnabled: true,
    repliesEnabled: true,
    subscribersEnabled: true,
    announcementsEnabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  try {
    let snap: DocumentSnapshot | undefined;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      if (err instanceof Error && err.message.includes('the client is offline')) {
        await new Promise((r) => setTimeout(r, 600));
        try {
          snap = await getDoc(ref);
        } catch {
          return defaults;
        }
      } else {
        throw err;
      }
    }

    if (snap && snap.exists()) {
      return mapNotificationPrefsDoc(userId, snap.data() as Record<string, unknown>);
    }

    await setDoc(ref, {
      ...defaults,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const createdSnap = await getDoc(ref);
    return mapNotificationPrefsDoc(
      userId,
      (createdSnap.data() || defaults) as Record<string, unknown>
    );
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline in fetchOrInitNotificationPreferences. Using defaults.');
      return defaults;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateNotificationPreferences(
  userId: string,
  updates: Partial<
    Omit<UserNotificationPreferences, 'userId' | 'createdAt' | 'updatedAt'>
  >
): Promise<void> {
  const path = `userNotificationPreferences/${userId}`;
  const ref = doc(db, 'userNotificationPreferences', userId);
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.pushEnabled === 'boolean') payload.pushEnabled = updates.pushEnabled;
    if (typeof updates.fcmToken === 'string') {
      payload.fcmToken = clampStr(updates.fcmToken, 500);
    }
    if (updates.defaultCreatorPreference) {
      payload.defaultCreatorPreference = updates.defaultCreatorPreference;
    }
    if (typeof updates.videoUploadsEnabled === 'boolean') {
      payload.videoUploadsEnabled = updates.videoUploadsEnabled;
    }
    if (typeof updates.shortsUploadsEnabled === 'boolean') {
      payload.shortsUploadsEnabled = updates.shortsUploadsEnabled;
    }
    if (typeof updates.liveAlertsEnabled === 'boolean') {
      payload.liveAlertsEnabled = updates.liveAlertsEnabled;
    }
    if (typeof updates.likesEnabled === 'boolean') payload.likesEnabled = updates.likesEnabled;
    if (typeof updates.commentsEnabled === 'boolean') {
      payload.commentsEnabled = updates.commentsEnabled;
    }
    if (typeof updates.repliesEnabled === 'boolean') payload.repliesEnabled = updates.repliesEnabled;
    if (typeof updates.subscribersEnabled === 'boolean') {
      payload.subscribersEnabled = updates.subscribersEnabled;
    }
    if (typeof updates.announcementsEnabled === 'boolean') {
      payload.announcementsEnabled = updates.announcementsEnabled;
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export const updateUserNotificationPreferences = updateNotificationPreferences;

export async function fetchWatchHistory(userId: string): Promise<UserVideoRef[]> {
  const path = `users/${userId}/history`;
  try {
    const q = query(
      collection(db, 'users', userId, 'history'),
      orderBy('recordedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        videoId: String(data.videoId || d.id),
        title: String(data.title || 'Untitled'),
        thumbnailUrl: String(data.thumbnailUrl || ''),
        channelId: String(data.channelId || ''),
        channelName: String(data.channelName || 'Creator'),
        durationSec: typeof data.durationSec === 'number' ? data.durationSec : 0,
        recordedAt: toDate(data.recordedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function removeHistoryItem(userId: string, videoId: string): Promise<void> {
  const path = `users/${userId}/history/${videoId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'history', videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchSavedVideos(userId: string): Promise<UserVideoRef[]> {
  const path = `users/${userId}/saved`;
  try {
    const q = query(
      collection(db, 'users', userId, 'saved'),
      orderBy('recordedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        videoId: String(data.videoId || d.id),
        title: String(data.title || 'Untitled'),
        thumbnailUrl: String(data.thumbnailUrl || ''),
        channelId: String(data.channelId || ''),
        channelName: String(data.channelName || 'Creator'),
        durationSec: typeof data.durationSec === 'number' ? data.durationSec : 0,
        recordedAt: toDate(data.recordedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleSavedVideo(userId: string, video: VideoItem): Promise<boolean> {
  const path = `users/${userId}/saved/${video.id}`;
  const ref = doc(db, 'users', userId, 'saved', video.id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      videoId: video.id,
      title: clampStr(video.title, VALIDATION_LIMITS.MAX_TITLE_LENGTH),
      thumbnailUrl: clampStr(video.thumbnailUrl, VALIDATION_LIMITS.MAX_URL_LENGTH),
      channelId: video.channelId,
      channelName: clampStr(video.channelName, VALIDATION_LIMITS.MAX_DISPLAY_NAME_LENGTH),
      durationSec: video.durationSec,
      recordedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearWatchHistory(userId: string): Promise<void> {
  const path = `users/${userId}/history`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'history'));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface UserPlaylistRecord {
  id: string;
  title: string;
  description?: string;
  videoIds: string[];
  createdAt: number;
  updatedAt: number;
}

const PLAYLISTS_STORAGE_KEY_PREFIX = 'hartline_user_playlists_v1_';

export function loadUserPlaylists(userId: string): UserPlaylistRecord[] {
  try {
    const raw = localStorage.getItem(`${PLAYLISTS_STORAGE_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveUserPlaylist(
  userId: string,
  title: string,
  description = '',
  initialVideoId?: string
): UserPlaylistRecord {
  const playlists = loadUserPlaylists(userId);
  const newPlaylist: UserPlaylistRecord = {
    id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: title.trim().slice(0, 80) || 'Untitled Playlist',
    description: description.trim().slice(0, 200),
    videoIds: initialVideoId ? [initialVideoId] : [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const updated = [newPlaylist, ...playlists];
  try {
    localStorage.setItem(`${PLAYLISTS_STORAGE_KEY_PREFIX}${userId}`, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return newPlaylist;
}

export function deleteUserPlaylist(userId: string, playlistId: string): void {
  const playlists = loadUserPlaylists(userId).filter((p) => p.id !== playlistId);
  try {
    localStorage.setItem(`${PLAYLISTS_STORAGE_KEY_PREFIX}${userId}`, JSON.stringify(playlists));
  } catch {
    // ignore
  }
}

