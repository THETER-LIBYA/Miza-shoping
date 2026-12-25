const STATIC_CACHE = 'miza-static-v5';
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
    tag: `miza-general-${Date.now()}`,
    requireInteraction: false,
    vibrate: [140, 70, 140],
    timestamp: Date.now(),
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const targetHref =
    typeof payload.action_href === 'string' && payload.action_href.trim()
      ? payload.action_href.trim()
      : '/?tab=account&section=notifications';

  const showPromise = self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: payload.tag || `miza-${payload.category || 'general'}-${Date.now()}`,
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction),
    timestamp: typeof payload.timestamp === 'number' ? payload.timestamp : Date.now(),
    vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [140, 70, 140],
    data: {
      href: targetHref,
      category: payload.category || 'general',
    },
  });

  const notifyClientsPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clients) => {
      clients.forEach((client) => {
        client.postMessage({
          type: 'PUSH_RECEIVED',
          category: payload.category || 'general',
          href: targetHref,
        });
      });
    });

  event.waitUntil(Promise.allSettled([showPromise, notifyClientsPromise]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawHref = event.notification?.data?.href || '/?tab=account&section=notifications';
  let targetUrl = `${self.location.origin}/?tab=account&section=notifications`;
  try {
    const resolved = new URL(rawHref, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.toString();
    }
  } catch {
    // fallback to safe notifications section
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const targetIsAdmin = new URL(targetUrl).pathname.startsWith('/admin');
      const matchingClient =
        clients.find((c) => {
          try {
            const cUrl = new URL(c.url);
            if (cUrl.origin !== self.location.origin) return false;
            return targetIsAdmin
              ? cUrl.pathname.startsWith('/admin')
              : !cUrl.pathname.startsWith('/admin');
          } catch {
            return false;
          }
        }) || clients.find((c) => c.url.startsWith(self.location.origin));

      if (matchingClient && 'focus' in matchingClient) {
        try {
          matchingClient.postMessage({ type: 'NOTIFICATION_CLICKED', href: targetUrl });
        } catch {
          // ignore postMessage failure
        }
        try {
          await matchingClient.navigate(targetUrl);
        } catch {
          // ignore navigation error
        }
        return matchingClient.focus();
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
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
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
