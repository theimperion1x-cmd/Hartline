import { getApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, MessagePayload, onMessage } from 'firebase/messaging';

export type BrowserPushPermission = NotificationPermission | 'unsupported';

export function getBrowserPushPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function isFcmPushSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

export async function requestWebPushToken(): Promise<{
  permission: BrowserPushPermission;
  token: string | null;
  needsVapidKey: boolean;
}> {
  const supported = await isFcmPushSupported();
  if (!supported) {
    return {
      permission: getBrowserPushPermission(),
      token: null,
      needsVapidKey: false,
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      permission,
      token: null,
      needsVapidKey: false,
    };
  }

  const vapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();
  if (!vapidKey) {
    return {
      permission,
      token: null,
      needsVapidKey: true,
    };
  }

  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const messaging = getMessaging(getApp());
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    return {
      permission,
      token: token || null,
      needsVapidKey: false,
    };
  } catch (err) {
    console.warn('FCM getToken failed:', err);
    return {
      permission,
      token: null,
      needsVapidKey: false,
    };
  }
}

export async function listenForegroundPush(
  onPayload: (payload: MessagePayload) => void
): Promise<() => void> {
  const supported = await isFcmPushSupported();
  if (!supported || Notification.permission !== 'granted') {
    return () => {};
  }
  try {
    const messaging = getMessaging(getApp());
    return onMessage(messaging, onPayload);
  } catch {
    return () => {};
  }
}
