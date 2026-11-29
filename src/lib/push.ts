import type {
  NotificationRecord,
  PushDeliveryResult,
  PushServerConfig,
} from '../services/types';

export interface BrowserPushCapabilities {
  supported: boolean;
  isSecureContext: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotificationApi: boolean;
  permission: NotificationPermission | 'unsupported';
  unsupportedReason: string | null;
}

export interface SerializedBrowserPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
}

const SW_SCRIPT_URL = '/sw.js';

/**
 * Validates that a notification action link is strictly a same-origin relative path
 * (blocks external URLs, protocol-relative // links, and javascript:/data: payloads).
 */
export function isSafeInternalActionUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (/[\r\n\t]/.test(trimmed)) return false;
  return true;
}

export function sanitizeInternalActionUrl(url: unknown, fallback = '/notifications'): string {
  return isSafeInternalActionUrl(url) ? url.trim() : fallback;
}

/**
 * Deduplicates notifications by primary `id` and optional `dedupe_key`,
 * preserving newest-first ordering by `created_at`.
 */
export function mergeUniqueNotifications(
  existing: NotificationRecord[],
  incoming: NotificationRecord[]
): NotificationRecord[] {
  const byId = new Map<string, NotificationRecord>();
  const dedupeKeyToId = new Map<string, string>();

  const upsert = (item: NotificationRecord) => {
    if (item.dedupe_key) {
      const existingIdForKey = dedupeKeyToId.get(item.dedupe_key);
      if (existingIdForKey && existingIdForKey !== item.id) {
        const prev = byId.get(existingIdForKey);
        if (prev && new Date(prev.created_at).getTime() >= new Date(item.created_at).getTime()) {
          return;
        }
        byId.delete(existingIdForKey);
      }
      dedupeKeyToId.set(item.dedupe_key, item.id);
    }
    byId.set(item.id, item);
  };

  for (const item of existing) upsert(item);
  for (const item of incoming) upsert(item);

  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

/**
 * Inspects browser Web Push support without prompting the user for permission.
 */
export function getPushCapabilities(): BrowserPushCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      isSecureContext: false,
      hasServiceWorker: false,
      hasPushManager: false,
      hasNotificationApi: false,
      permission: 'unsupported',
      unsupportedReason: 'Browser environment unavailable.',
    };
  }

  const isSecure = Boolean(window.isSecureContext);
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;
  const hasNotificationApi = 'Notification' in window;
  const permission: NotificationPermission | 'unsupported' = hasNotificationApi
    ? Notification.permission
    : 'unsupported';

  let unsupportedReason: string | null = null;
  if (!isSecure) {
    unsupportedReason = 'Web Push requires HTTPS (or localhost).';
  } else if (!hasServiceWorker) {
    unsupportedReason = 'Service Workers are not supported in this browser.';
  } else if (!hasPushManager) {
    unsupportedReason = 'PushManager API is not supported in this browser.';
  } else if (!hasNotificationApi) {
    unsupportedReason = 'Browser Notifications API is unavailable.';
  }

  return {
    supported: isSecure && hasServiceWorker && hasPushManager && hasNotificationApi,
    isSecureContext: isSecure,
    hasServiceWorker,
    hasPushManager,
    hasNotificationApi,
    permission,
    unsupportedReason,
  };
}

/**
 * Converts a URL-safe base64 VAPID public key into a Uint8Array for PushManager.subscribe.
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function serializePushSubscription(
  sub: PushSubscription
): SerializedBrowserPushSubscription | null {
  const json = typeof sub.toJSON === 'function' ? sub.toJSON() : null;
  const p256dh = json?.keys?.p256dh || arrayBufferToBase64Url(sub.getKey('p256dh'));
  const auth = json?.keys?.auth || arrayBufferToBase64Url(sub.getKey('auth'));
  const endpoint = (json?.endpoint || sub.endpoint || '').trim();

  if (!endpoint.startsWith('https://') || !p256dh || !auth) {
    return null;
  }

  return {
    endpoint,
    p256dh,
    auth,
    userAgent:
      typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 240) : 'Unknown browser',
  };
}

/**
 * Queries server-side push readiness (non-secret status + public VAPID key only).
 */
export async function fetchPushServerConfig(): Promise<PushServerConfig> {
  const envPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim() || null;

  try {
    const response = await fetch('/api/push/config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (response.ok) {
      const payload = (await response.json()) as Partial<PushServerConfig>;
      return {
        configured: Boolean(payload.configured),
        vapidReady: Boolean(payload.vapidReady),
        supabaseAdminReady: Boolean(payload.supabaseAdminReady),
        vapidPublicKey: payload.vapidPublicKey || envPublicKey,
      };
    }
  } catch {
    // Fallback to client-only env key status if API route is unreachable (e.g. static hosting)
  }

  return {
    configured: false,
    vapidReady: false,
    supabaseAdminReady: false,
    vapidPublicKey: envPublicKey,
  };
}

export async function registerPushServiceWorker(): Promise<{
  registration: ServiceWorkerRegistration | null;
  error: string | null;
}> {
  const caps = getPushCapabilities();
  if (!caps.hasServiceWorker || !caps.isSecureContext) {
    return {
      registration: null,
      error: caps.unsupportedReason || 'Service Worker is not supported in this browser.',
    };
  }

  try {
    const registration = await navigator.serviceWorker.register(SW_SCRIPT_URL, { scope: '/' });
    await navigator.serviceWorker.ready;
    return { registration, error: null };
  } catch (err) {
    return {
      registration: null,
      error: err instanceof Error ? err.message : 'Unable to register notification service worker.',
    };
  }
}

export async function getExistingBrowserPushSubscription(): Promise<{
  subscription: PushSubscription | null;
  serialized: SerializedBrowserPushSubscription | null;
  swRegistered: boolean;
}> {
  const caps = getPushCapabilities();
  if (!caps.supported) {
    return { subscription: null, serialized: null, swRegistered: false };
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) {
      return { subscription: null, serialized: null, swRegistered: false };
    }
    const existing = await registration.pushManager.getSubscription();
    return {
      subscription: existing,
      serialized: existing ? serializePushSubscription(existing) : null,
      swRegistered: true,
    };
  } catch {
    return { subscription: null, serialized: null, swRegistered: false };
  }
}

/**
 * Requests notification permission ONLY when explicitly invoked by a user action,
 * registers /sw.js, and creates a real VAPID browser PushSubscription.
 */
export async function subscribeBrowserPush(vapidPublicKey: string): Promise<{
  subscription: SerializedBrowserPushSubscription | null;
  permission: NotificationPermission | 'unsupported';
  error: string | null;
}> {
  const caps = getPushCapabilities();
  if (!caps.supported) {
    return {
      subscription: null,
      permission: caps.permission,
      error: caps.unsupportedReason || 'Browser push notifications are not supported.',
    };
  }

  const trimmedKey = vapidPublicKey.trim();
  if (!trimmedKey) {
    return {
      subscription: null,
      permission: caps.permission,
      error: 'VAPID public key is not configured yet.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      subscription: null,
      permission,
      error:
        permission === 'denied'
          ? 'Browser notification permission was blocked. Update your site settings in the browser to re-enable alerts.'
          : 'Notification permission request was dismissed.',
    };
  }

  const swResult = await registerPushServiceWorker();
  if (!swResult.registration) {
    return {
      subscription: null,
      permission,
      error: swResult.error || 'Could not activate the SmartQ notification service worker.',
    };
  }

  try {
    let subscription = await swResult.registration.pushManager.getSubscription();
    if (!subscription) {
      const applicationServerKey = urlBase64ToUint8Array(trimmedKey);
      subscription = await swResult.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
    }

    const serialized = serializePushSubscription(subscription);
    if (!serialized) {
      return {
        subscription: null,
        permission,
        error: 'Browser returned an incomplete push subscription.',
      };
    }

    return {
      subscription: serialized,
      permission,
      error: null,
    };
  } catch (err) {
    return {
      subscription: null,
      permission,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to create browser push subscription.',
    };
  }
}

export async function unsubscribeBrowserPush(): Promise<{
  unsubscribedEndpoint: string | null;
  error: string | null;
}> {
  const caps = getPushCapabilities();
  if (!caps.hasServiceWorker) {
    return { unsubscribedEndpoint: null, error: null };
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) {
      return { unsubscribedEndpoint: null, error: null };
    }
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      return { unsubscribedEndpoint: null, error: null };
    }
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    return { unsubscribedEndpoint: endpoint, error: null };
  } catch (err) {
    return {
      unsubscribedEndpoint: null,
      error: err instanceof Error ? err.message : 'Unable to unsubscribe browser push.',
    };
  }
}

export async function triggerServerTestPush(accessToken: string): Promise<PushDeliveryResult> {
  try {
    const response = await fetch('/api/push/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const data = (await response.json()) as PushDeliveryResult;
    if (!response.ok) {
      return {
        delivered: false,
        configured: data.configured,
        error: data.error || `Push delivery returned HTTP ${response.status}.`,
      };
    }
    return data;
  } catch (err) {
    return {
      delivered: false,
      error: err instanceof Error ? err.message : 'Unable to reach push delivery server.',
    };
  }
}

export async function dispatchOwnNotificationPush(
  accessToken: string,
  notificationId: string
): Promise<PushDeliveryResult> {
  try {
    const response = await fetch('/api/push/dispatch-notification', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ notificationId }),
    });
    const data = (await response.json()) as PushDeliveryResult;
    return data;
  } catch (err) {
    return {
      delivered: false,
      error: err instanceof Error ? err.message : 'Unable to dispatch push notification.',
    };
  }
}
