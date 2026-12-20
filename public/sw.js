const STATIC_CACHE = 'miza-static-v4';
const SHELL_ASSETS = [
  '/offline',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
];

const SENSITIVE_PATTERNS = [
  '/api/',
  '/admin',
  '/_next/',
  'wallet',
  'auth',
  'mypay',
  'token',
  'webpack-hmr',
  'hot-update',
];

function isSensitiveRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (request.headers.has('authorization')) return true;
  const full = `${url.pathname}${url.search}`.toLowerCase();
  return SENSITIVE_PATTERNS.some((pattern) => full.includes(pattern));
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/images/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(SHELL_ASSETS.map((asset) => cache.add(asset)))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly bypass cache for APIs, /_next/ bundles, admin, wallet, auth, tokens, HMR, or cross-origin
  if (isSensitiveRequest(request, url)) {
    return;
  }

  // Network-first for HTML navigations with dedicated /offline fallback (never cache private pages)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match('/offline').then((res) => res || new Response('Offline', { status: 503 }))
      )
    );
    return;
  }

  // Cache-first only for immutable public image/icon assets
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'MIZA - ميزا شوب',
    body: 'لديك إشعار جديد في حسابك.',
    category: 'general',
    action_href: '/?tab=account&section=notifications',
    tag: 'zarnix-general',
    vibrate: [120, 60, 120],
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: payload.tag || `zarnix-${payload.category || 'general'}`,
      renotify: true,
      vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [120, 60, 120],
      data: {
        href: payload.action_href || '/?tab=account&section=notifications',
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawHref = event.notification?.data?.href || '/?tab=account&section=notifications';
  let targetUrl = `${self.location.origin}/?tab=account&section=notifications`;
  try {
    const resolved = new URL(rawHref, self.location.origin);
    if (resolved.origin === self.location.origin && !resolved.pathname.startsWith('/admin')) {
      targetUrl = resolved.toString();
    }
  } catch {
    // fallback to safe notifications section
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          client.navigate(targetUrl).catch(() => undefined);
          return client.focus();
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
    self.clients.matchAll({ type: 'window' }).then((clients) => {
      clients.forEach((client) => {
        client.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED' });
      });
    })
  );
});

self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (type === 'CLEAR_PRIVATE_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
    );
  }
});
