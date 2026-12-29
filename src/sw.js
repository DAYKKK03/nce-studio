/* global VERSION, SHELL */
/* The build supplies app-relative URLs and a cache version. */
const scope = self.registration.scope;
const prefix = 'studio:' + scope;
const staticCache = prefix + VERSION;
const mediaCache = prefix + 'media';
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(staticCache);
      await cache.addAll(SHELL);
      await self.skipWaiting();
    })()
  )
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== staticCache && k !== mediaCache) await caches.delete(k);
      await self.clients.claim();
    })()
  )
);

async function networkFirst(req, path) {
  const shell = await caches.open(staticCache);
  try {
    const fresh = await fetch(req, { cache: 'no-cache' });
    if (fresh.ok && fresh.status === 200) {
      shell.put(path || 'index.html', fresh.clone()).catch(() => {});
      return fresh;
    }
  } catch {
    /* Offline fallback below. */
  }
  return (await shell.match(path || 'index.html')) || fetch(req);
}

async function asset(req, path) {
  const shell = await caches.open(staticCache);
  const cached = await shell.match(path || 'index.html');
  if (cached) return cached;
  const media = await caches.open(mediaCache);
  let result = await media.match(req.url);
  if (!result) {
    // Cache full audio once. Safari and Chrome both request byte ranges.
    result = await fetch(req.url);
    if (!result.ok || result.status !== 200) return result;
    try {
      await media.put(req.url, result.clone());
    } catch {
      /* Playback can continue without cache space. */
    }
  }
  const range = req.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/);
  if (!range) return result;
  const data = await result.blob();
  const from = +range[1],
    to = range[2] ? Math.min(+range[2], data.size - 1) : data.size - 1;
  if (from > to) return new Response(null, { status: 416 });
  return new Response(data.slice(from, to + 1), {
    status: 206,
    headers: {
      'Content-Type': data.type || 'audio/mpeg',
      'Accept-Ranges': 'bytes',
      'Content-Length': String(to - from + 1),
      'Content-Range': `bytes ${from}-${to}/${data.size}`,
    },
  });
}
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'cache-lesson') return;
  e.waitUntil(
    Promise.allSettled(
      e.data.urls
        .filter(
          (url) =>
            url.startsWith(scope) &&
            /^(?:NCE[1-4]\/|words\/nce[1-4]\/[^/]+\.mp3$)/.test(url.slice(scope.length))
        )
        .map((url) => asset(new Request(url), url.slice(scope.length)))
    )
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  const path = req.url.slice(scope.length).split('?')[0];
  if (!path || path.endsWith('.html') || req.mode === 'navigate') {
    e.respondWith(networkFirst(req, path));
    return;
  }
  if (SHELL.includes(path) || /^(?:NCE[1-4]|words|fonts|guides)\//.test(path))
    e.respondWith(asset(req, path));
});
