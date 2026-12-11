/* ============================================
   MY LEDGER — SERVICE WORKER
   • Version comes from js/version.js (one place to bump)
   • Relative URLs: works at http://localhost:8080/ and at /my-ledger/
   • Code (HTML/JS/CSS) is NETWORK-FIRST, so updates are never stuck
     behind an old cache; offline falls back to the cached copy.
     Those fetches skip the browser's HTTP cache (cache: 'no-cache'),
     so a host that says "cache for 10 minutes" can't serve old code.
   • Static assets (fonts, icons) are cache-first.
   • Firebase SDK files (versioned URLs, never change) are cache-first.
   ============================================ */


importScripts('js/version.js');


const VERSION   = self.APP_VERSION || 'dev';
const CACHE     = `my-ledger-${VERSION}`;
const EXT_CACHE = 'my-ledger-ext-v1';           // Firebase SDK (cross-origin) for offline start-up


const ASSETS = [
  './', 'index.html', 'manifest.json',
  'css/style.css',
  'js/version.js', 'js/logger.js', 'js/utils.js', 'js/icons-data.js', 'js/icons.js', 'js/db.js', 'js/sync.js',
  'js/accounts.js', 'js/transactions.js', 'js/smart.js', 'js/momo.js', 'js/dashboard.js', 'js/stats.js',
  'js/budgets.js', 'js/goals.js', 'js/debts.js', 'js/search.js', 'js/help-content.js', 'js/help.js',
  'js/settings.js', 'js/export.js', 'js/app.js',
  'js/vendor/chart.umd.js',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2',
  'fonts/inter-latin-600-normal.woff2', 'fonts/inter-latin-700-normal.woff2',
  'icons/icon-72.png', 'icons/icon-96.png', 'icons/icon-128.png', 'icons/icon-192.png',
  'icons/icon-512.png', 'icons/apple-touch-icon.png'
];


self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // one missing file must not break the whole install
    await Promise.all(ASSETS.map(async url => {
      try { await cache.add(new Request(url, { cache: 'reload' })); }
      catch (e) { console.warn('SW precache skipped', url); }
    }));
  })());
  // no auto skipWaiting: the app asks the person to reload (avoids mixed versions mid-use)
});


self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('my-ledger-') && k !== CACHE && k !== EXT_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});


self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'GET_VERSION' && event.source) event.source.postMessage({ type: 'VERSION', version: VERSION });
});


const isCode = req => req.mode === 'navigate' || ['document', 'script', 'style', 'manifest'].includes(req.destination);


async function networkFirst(request, cacheName, timeoutMs = 3500) {
  const cache = await caches.open(cacheName);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // 'no-cache' = ask the server whether our copy is still current (don't trust a 10-minute-old HTTP cache)
    const res = await fetch(request, { signal: ctrl.signal, cache: 'no-cache' });
    if (res && res.ok) {
      cache.put(request, res.clone()).catch(() => {});
      return res;
    }
    // server error (5xx): prefer our saved copy over an error page
    if (res && res.status >= 500) {
      const saved = await cache.match(request, { ignoreSearch: true });
      if (saved) return saved;
    }
    return res;
  } catch (err) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (request.mode === 'navigate') { const idx = await cache.match('index.html') || await cache.match('./'); if (idx) return idx; }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}


async function cacheFirst(request, cacheName, { okOnly = false } = {}) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res && (res.ok || (!okOnly && res.type === 'opaque'))) cache.put(request, res.clone()).catch(() => {});
  return res;
}


self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);


  // Firebase SDK scripts (version is in the URL, so the file never changes): keep a copy so the app starts offline.
  // Only real (CORS) responses are stored; the app loads them with crossOrigin="anonymous".
  if (url.hostname === 'www.gstatic.com' && url.pathname.includes('/firebasejs/')) {
    event.respondWith(cacheFirst(req, EXT_CACHE, { okOnly: true }));
    return;
  }
  if (url.origin !== self.location.origin) return;          // Firestore/Auth API calls etc. → network only


  if (isCode(req)) event.respondWith(networkFirst(req, CACHE));
  else             event.respondWith(cacheFirst(req, CACHE));
});