/* SmartQ 2.0 — Web Push Notification Service Worker */

const DEFAULT_TITLE = 'SmartQ 2.0';
const DEFAULT_BODY = 'You have a new queue or order update.';
const DEFAULT_URL = '/notifications';

function sanitizeActionUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return DEFAULT_URL;
  const trimmed = rawUrl.trim();
  // Strictly allow same-origin relative application paths only (blocks open redirects & javascript: URLs)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return DEFAULT_URL;
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      const text = event.data.text();
      payload = { body: text };
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim().length > 0
      ? payload.title.trim().slice(0, 140)
      : DEFAULT_TITLE;
  const body =
    typeof payload.body === 'string' && payload.body.trim().length > 0
      ? payload.body.trim().slice(0, 320)
      : DEFAULT_BODY;
  const actionUrl = sanitizeActionUrl(payload.action_url || payload.url);
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim().length > 0
      ? payload.tag.trim().slice(0, 80)
      : 'smartq-notification';

  const options = {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag,
    renotify: Boolean(payload.renotify),
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      url: actionUrl,
      notificationId: typeof payload.notification_id === 'string' ? payload.notification_id : null,
      eventType: typeof payload.event_type === 'string' ? payload.event_type : null,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = sanitizeActionUrl(event.notification?.data?.url);
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            return client
              .navigate(targetUrl)
              .catch(() => undefined)
              .then(() => client.focus());
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          client.postMessage({ type: 'SMARTQ_PUSH_SUBSCRIPTION_CHANGED' });
        }
      })
  );
});
