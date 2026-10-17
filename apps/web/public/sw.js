// LineFree customer web — service worker for Web Push.
// Handles background push messages (works even when the tab is closed) and
// focuses/opens the app when the notification is clicked.

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = { title: 'LineFree', body: '', data: {} };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch (_) {
    if (event.data) payload.body = event.data.text();
  }

  const title = payload.title || 'LineFree';
  const options = {
    body: payload.body || '',
    icon: '/logo.png',
    badge: '/logo.png',
    tag: payload.data && payload.data.type ? payload.data.type : 'linefree',
    renotify: true,
    vibrate: [250, 120, 250],
    data: payload.data || {},
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        // Focus an existing tab if one is open, otherwise open a new one.
        for (const client of clients) {
          if ('focus' in client) return client.focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow(url);
      }),
  );
});
