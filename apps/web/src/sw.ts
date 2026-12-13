/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkOnly } from 'workbox-strategies';

declare let self: ServiceWorkerGlobalScope;

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

precacheAndRoute(self.__WB_MANIFEST);

// Never cache private API responses or SSE streams
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkOnly(),
);

// Provide offline fallback for failed page navigations
const navigationHandler = new NetworkOnly();
registerRoute(
  new NavigationRoute(async (params) => {
    try {
      const response = await navigationHandler.handle(params);
      if (response) return response;
    } catch {
      // Offline
    }
    const fallback = await caches.match('/offline.html');
    return fallback ?? new Response('Offline', { status: 503 });
  }),
);

// Web Push notification handler
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data: { title?: string; body?: string; url?: string } = {};
  try {
    data = event.data.json() as { title?: string; body?: string; url?: string };
  } catch {
    data = { title: 'TwoTune', body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(data.title ?? 'TwoTune', {
      body: data.body ?? 'New activity in your music clubhouse',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      data: { url: data.url ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data as { url?: string } | undefined)?.url ?? '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          void client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
