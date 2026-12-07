/* TFHS Smart School Portal - service worker. Bump VERSION to force an update. */
const VERSION = 'tfhs-v9';
const SHELL = ['./', './index.html', './sem4.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const WAIT_MS = 4000;   // slow network: show the saved copy after this long, still refresh it in the background

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/* always ask the server whether the file changed (bypasses the browser's 10-minute GitHub Pages cache) */
const fresh = url => fetch(url, { cache: 'no-cache', credentials: 'same-origin' });

async function netFirst(e, req, offlineFallback) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req.url);
  const net = fresh(req.url).then(r => { if (r && r.ok) cache.put(req.url, r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));                      // let the cache refresh finish even if we answered early
  if (!hit) return net.catch(() => offlineFallback());
  return Promise.race([net.catch(() => hit), new Promise(res => setTimeout(() => res(hit), WAIT_MS))]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;            // Firebase / Google scripts: always go to network

  if (req.mode === 'navigate') {                         // pages: newest version first, each page cached under its OWN address
    e.respondWith(netFirst(e, req, () => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }
  if (req.destination === 'image' || req.destination === 'font') {   // pictures/fonts: cache first, refresh in background
    e.respondWith(caches.match(req.url).then(hit => {
      const net = fresh(req.url).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req.url, copy)); } return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  e.respondWith(netFirst(e, req, () => caches.match(req.url)));      // scripts, json, css: newest version first
});
