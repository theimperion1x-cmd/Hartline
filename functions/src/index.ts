import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';

const FIRESTORE_DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || '(default)';
const SHORT_VIDEO_MAX_DURATION_SEC = 120;

const app = initializeApp();
const db = getFirestore(app, FIRESTORE_DATABASE_ID);
const messaging = getMessaging(app);

type CreatorPref = 'all' | 'personalized' | 'none';
type NotificationType =
  | 'video_upload'
  | 'short_upload'
  | 'live_stream'
  | 'like'
  | 'comment'
  | 'comment_reply'
  | 'new_subscriber'
  | 'system';

function isPrefEnabledForType(
  prefs: Record<string, unknown> | undefined,
  type: NotificationType
): boolean {
  if (!prefs) return true;
  switch (type) {
    case 'video_upload':
      return prefs.videoUploadsEnabled !== false;
    case 'short_upload':
      return prefs.shortsUploadsEnabled !== false;
    case 'live_stream':
      return prefs.liveAlertsEnabled !== false;
    case 'like':
      return prefs.likesEnabled !== false;
    case 'comment':
      return prefs.commentsEnabled !== false;
    case 'comment_reply':
      return prefs.repliesEnabled !== false;
    case 'new_subscriber':
      return prefs.subscribersEnabled !== false;
    case 'system':
      return prefs.announcementsEnabled !== false;
  }
}

/**
 * Triggered whenever a new video/Short document is created.
 * Evaluates subscriber preferences (All / Personalized / None), respects global
 * category toggles, and atomically writes deduplicated in-app notifications.
 */
export const onVideoCreated = onDocumentCreated(
  {
    document: 'videos/{videoId}',
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const video = snap.data() as Record<string, unknown>;
    const videoId = event.params.videoId;
    if (video.visibility !== 'public') return;

    const channelId = String(video.channelId || '');
    const channelName = String(video.channelName || 'Creator');
    const channelAvatar = typeof video.channelAvatar === 'string' ? video.channelAvatar : '';
    const title = String(video.title || 'New upload');
    const category = String(video.category || '');
    const thumbnailUrl = typeof video.thumbnailUrl === 'string' ? video.thumbnailUrl : '';
    const durationSec = typeof video.durationSec === 'number' ? video.durationSec : 0;

    if (!channelId) return;

    const isShort = durationSec <= SHORT_VIDEO_MAX_DURATION_SEC;
    const notifType: NotificationType = isShort ? 'short_upload' : 'video_upload';

    const subsSnap = await db
      .collection('subscriptions')
      .where('channelId', '==', channelId)
      .get();

    if (subsSnap.empty) return;

    for (const subDoc of subsSnap.docs) {
      const sub = subDoc.data() as Record<string, unknown>;
      const subscriberId = String(sub.subscriberId || '');
      if (!subscriberId || subscriberId === channelId) continue;

      // Check per-creator bell override + subscription preference
      const creatorPrefSnap = await db
        .collection('userNotificationPreferences')
        .doc(subscriberId)
        .collection('creators')
        .doc(channelId)
        .get();

      const rawPref = (creatorPrefSnap.data()?.preference ||
        sub.notificationPreference ||
        'personalized') as CreatorPref;

      // Rule: NEVER send creator upload notifications to users who selected None
      if (rawPref === 'none') continue;

      if (rawPref === 'personalized') {
        const interests = Array.isArray(sub.subscriberInterests)
          ? (sub.subscriberInterests as string[])
          : [];
        if (interests.length > 0 && category && !interests.includes(category)) {
          continue;
        }
      }

      const globalPrefSnap = await db
        .collection('userNotificationPreferences')
        .doc(subscriberId)
        .get();
      if (!isPrefEnabledForType(globalPrefSnap.data(), notifType)) {
        continue;
      }

      const notifId = `notif_upload_${videoId}_${subscriberId}`;
      const notifRef = db.collection('notifications').doc(notifId);

      try {
        // Atomic create prevents duplicates if client fan-out already wrote notifId
        await notifRef.create({
          recipientId: subscriberId,
          actorId: channelId,
          actorName: channelName,
          ...(channelAvatar ? { actorAvatar: channelAvatar } : {}),
          type: notifType,
          title: isShort
            ? `${channelName} uploaded a Short`
            : `${channelName} uploaded a new video`,
          body: title,
          videoId,
          channelId,
          ...(thumbnailUrl ? { thumbnailUrl } : {}),
          isRead: false,
          dedupeKey: `upload_${videoId}_${subscriberId}`,
          createdAt: FieldValue.serverTimestamp(),
        });
      } catch {
        // Document already exists -> duplicate safely ignored
      }
    }
  }
);

/**
 * Triggered whenever an in-app notification document is created.
 * Sends an FCM Web Push notification if the recipient opted into push
 * and still allows this notification type and creator preference.
 */
export const onNotificationCreated = onDocumentCreated(
  {
    document: 'notifications/{notificationId}',
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const notif = snap.data() as Record<string, unknown>;
    const recipientId = String(notif.recipientId || '');
    const actorId = String(notif.actorId || '');
    const type = String(notif.type || 'system') as NotificationType;

    if (!recipientId || recipientId === actorId) return;

    const prefRef = db.collection('userNotificationPreferences').doc(recipientId);
    const prefSnap = await prefRef.get();
    const prefs = prefSnap.data() as Record<string, unknown> | undefined;

    if (!prefs || prefs.pushEnabled !== true) return;
    const fcmToken = typeof prefs.fcmToken === 'string' ? prefs.fcmToken.trim() : '';
    if (!fcmToken) return;

    if (!isPrefEnabledForType(prefs, type)) return;

    if (
      (type === 'video_upload' || type === 'short_upload' || type === 'live_stream') &&
      actorId
    ) {
      const subSnap = await db
        .collection('subscriptions')
        .doc(`${recipientId}_${actorId}`)
        .get();
      if (!subSnap.exists || subSnap.data()?.notificationPreference === 'none') {
        return;
      }
    }

    const videoId = typeof notif.videoId === 'string' ? notif.videoId : '';
    const routeUrl =
      videoId && type === 'short_upload'
        ? `/#shorts=${encodeURIComponent(videoId)}`
        : videoId
        ? `/#watch=${encodeURIComponent(videoId)}`
        : '/';

    try {
      await messaging.send({
        token: fcmToken,
        notification: {
          title: String(notif.title || 'HARTLINE'),
          body: String(notif.body || ''),
          ...(typeof notif.thumbnailUrl === 'string' && notif.thumbnailUrl
            ? { imageUrl: notif.thumbnailUrl }
            : {}),
        },
        data: {
          notificationId: event.params.notificationId,
          type,
          videoId,
          url: routeUrl,
        },
        webpush: {
          fcmOptions: {
            link: routeUrl,
          },
        },
      });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        await prefRef.update({
          pushEnabled: false,
          fcmToken: '',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }
  }
);
