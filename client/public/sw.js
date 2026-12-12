/*
 * Kavach service worker — makes the app installable and quick to open.
 *  - App shell and built assets: cached, so Kavach opens instantly (and opens at all offline).
 *  - /api/*: never cached — every check is live.
 *  - Offline with no cached page: a tiny page that still says what matters most: call 1930.
 */
const VERSION = 'kavach-v2';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/shield.svg', '/pcm-worklet.js'];
const OFFLINE_HTML = `<!doctype html><html lang="hi"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kavach</title>
<body style="font-family:system-ui;margin:0;padding:24px;background:#FFFDF9;color:#0f172a">
<h1 style="font-size:28px">Internet nahi hai / You are offline</h1>
<p style="font-size:20px">Paise kat gaye hon ya dhokhe ka call ho, abhi <b>1930</b> par call kijiye.<br>If money has gone or a scam call is on, call <b>1930</b> now.</p>
<a href="tel:1930" style="display:inline-block;margin-top:12px;padding:16px 28px;border-radius:16px;background:#B91C1C;color:#fff;font-size:22px;font-weight:700;text-decoration:none">Call 1930</a>
</body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Share → Kavach: keep the shared text / screenshot for the page, then open it.
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const form = await req.formData();
          const image = form.get('image');
          const cache = await caches.open('kavach-share');
          const hasImage = Boolean(image && typeof image === 'object' && image.size);
          if (hasImage) await cache.put('/shared/image', new Response(image, { headers: { 'Content-Type': image.type || 'image/png' } }));
          const meta = { title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '', hasImage };
          await cache.put('/shared/meta', new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
        } catch {
          /* open Kavach anyway */
        }
        return Response.redirect('/?shared=1', 303);
      })(),
    );
    return;
  }
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: network first (always the latest app), cached copy or the offline page as fallback.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('/', copy));
          return res;
        })
        .catch(async () => (await caches.match('/')) ?? new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })),
    );
    return;
  }

  // Built assets have content hashes: cache first.
  if (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname) || /\.(png|svg|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
