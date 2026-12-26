/* Pappo® Web Push Service Worker Extension (PC, Android & iOS 16.4+ PWA) */

function resolveAbsoluteUrl(rawUrl, fallbackPath) {
  try {
    const base = self.registration && self.registration.scope ? self.registration.scope : self.location.origin + '/';
    if (!rawUrl || typeof rawUrl !== 'string') {
      return new URL(fallbackPath || '/pwa-192x192.png', base).href;
    }
    return new URL(rawUrl, base).href;
  } catch {
    return fallbackPath || '/pwa-192x192.png';
  }
}

self.addEventListener('push', (event) => {
  let payload = null;
  try {
    payload = event.data ? event.data.json() : null;
  } catch {
    const raw = event.data ? event.data.text() : '';
    payload = raw ? { title: 'Pappo®', body: raw } : null;
  }
  if (!payload) return;

  const title = String(payload.title || 'Pappo®').slice(0, 64);
  const body = String(payload.body || 'Nova mensagem').slice(0, 140);
  const roomCode = payload.roomCode || '';
  const targetUrl = payload.url || (roomCode ? `/?room=${encodeURIComponent(roomCode)}` : '/');
  const iconUrl = resolveAbsoluteUrl(payload.icon, '/pwa-192x192.png');
  const badgeUrl = resolveAbsoluteUrl(payload.badge, '/pwa-192x192.png');
  const tag = payload.tag || (roomCode ? `pappo-room-${roomCode}` : 'pappo-message');
  const timestamp = typeof payload.timestamp === 'number' ? payload.timestamp : Date.now();
  const data = {
    url: targetUrl,
    roomCode,
    senderId: payload.senderId || '',
    messageId: payload.messageId || '',
  };

  // Minimal safe options guaranteed to display sender photo + name + compact text on iOS Safari 16.4+ & mobile
  const minimalOptions = {
    body,
    icon: iconUrl,
    badge: badgeUrl,
    tag,
    timestamp,
    data,
  };

  // Rich options for Android Chrome & Desktop browsers (adds preview photo, action button, gentle vibration)
  const richOptions = {
    ...minimalOptions,
    renotify: payload.renotify !== false,
    vibrate: [100, 40, 100],
    actions: [{ action: 'open', title: 'Abrir conversa' }],
  };

  if (payload.image) {
    richOptions.image = resolveAbsoluteUrl(payload.image, '');
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      const anyFocusedClient = clientsList.find(
        (client) => client.focused && client.visibilityState === 'visible'
      );
      if (anyFocusedClient) {
        anyFocusedClient.postMessage({
          type: 'pappo:push-received',
          roomCode,
          payload,
        });
        if (
          roomCode &&
          anyFocusedClient.url &&
          anyFocusedClient.url.includes(`room=${encodeURIComponent(roomCode)}`)
        ) {
          return undefined;
        }
      }
      return self.registration
        .showNotification(title, richOptions)
        .catch(() => self.registration.showNotification(title, minimalOptions));
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/';
  const roomCode = data.roomCode || '';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          try {
            client.postMessage({
              type: 'pappo:open-room',
              roomCode,
              url: targetUrl,
            });
          } catch {
            // ignore
          }
          if ('navigate' in client && targetUrl && !client.url.includes(targetUrl)) {
            try {
              await client.navigate(resolveAbsoluteUrl(targetUrl, '/'));
            } catch {
              // ignore navigation restriction on some mobile webviews
            }
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(resolveAbsoluteUrl(targetUrl, '/'));
      }
      return undefined;
    })
  );
});
