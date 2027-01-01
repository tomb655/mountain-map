// Offline support. Keeps what you've already used so the site works on the hill with no signal:
// - the page and its scripts: network first, saved copy when offline;
// - country and peak data: saved copy straight away, refreshed in the background;
// - map and satellite tiles you've looked at: saved copy first (at most MAX_TILES, oldest dropped first).
// Nothing is downloaded in advance, and the forecast is never cached.
const VERSION = "v5";
const SHELL = `shell-${VERSION}`;
const DATA = `data-${VERSION}`;
const TILES = `tiles-${VERSION}`;
const MAX_TILES = 3000;

// On install, save the page, the scripts and styles it links to, and the country outlines, so the
// site opens offline even if it was only visited once.
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const root = new URL("./", self.registration.scope).href;
      const shell = await caches.open(SHELL);
      const res = await fetch(root, { cache: "no-cache" });
      if (!res.ok) return;
      await shell.put(root, res.clone());
      const html = await res.text();
      const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|webmanifest|png|svg))"/g)].map((m) => new URL(m[1], root).href);
      const own = [...new Set(assets)].filter((u) => u.startsWith(self.location.origin));
      await shell.addAll(own);
      // Parts the page loads later (clustering, translations, GPX…) are named inside its scripts: save those too.
      for (const js of own.filter((u) => u.endsWith(".js"))) {
        const text = await (await shell.match(js))?.text();
        const later = [...(text ?? "").matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)].map((m) => new URL(m[1], js).href);
        await shell.addAll([...new Set(later)].filter((u) => !own.includes(u))).catch(() => undefined);
      }
      const data = await caches.open(DATA);
      await data.add(new URL("geo/countries.web.geojson", root).href).catch(() => undefined);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, DATA, TILES]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname.endsWith("tile.opentopomap.org") || url.hostname === "tiles.maps.eox.at") {
    event.respondWith(tile(req));
    return;
  }
  if (url.origin !== self.location.origin) return; // forecast and other sites: straight to the network

  if (req.mode === "navigate") {
    event.respondWith(page(req));
  } else if (url.pathname.includes("/data/") || url.pathname.includes("/geo/")) {
    event.respondWith(staleWhileRevalidate(event, req, DATA));
  } else {
    event.respondWith(networkFirst(req, SHELL));
  }
});

// Pages: the network first. The map's own page is kept for offline use; a peak or country page
// (/p/<id>/, /c/<ISO>/) is the same app, so offline it falls back to the saved map page, which then
// opens that peak.
async function page(req) {
  const root = new URL("./", self.registration.scope).href;
  const cache = await caches.open(SHELL);
  const isRoot = new URL(req.url).pathname === new URL(root).pathname;
  try {
    const res = await fetch(req);
    if (res.ok && isRoot) await cache.put(root, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req)) ?? (await cache.match(root));
    if (hit) return hit;
    throw err;
  }
}

async function networkFirst(req, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(fallbackKey ?? req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(fallbackKey ?? req);
    if (hit) return hit;
    throw err;
  }
}

async function staleWhileRevalidate(event, req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const update = fetch(req).then(async (res) => {
    if (res.ok) await cache.put(req, res.clone());
    return res;
  });
  if (hit) {
    event.waitUntil(update.catch(() => undefined));
    return hit;
  }
  return update;
}

let tilePuts = 0;
async function tile(req) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type !== "opaque") {
    await cache.put(req.url, res.clone());
    if (++tilePuts % 100 === 0) void trimTiles(cache);
  }
  return res;
}

async function trimTiles(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(key);
}
