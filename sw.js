// WedPlan offline support: the app shell works without signal; data comes from the device cache in app.js.
const CACHE = 'wedplan-v3';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'logo-mark.svg', 'manifest.json', 'apple-touch-icon.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.hostname.endsWith('supabase.co') || u.hostname.endsWith('supabase.in')) return; // live data is never cached here
  if (u.origin === location.origin) {
    // network first, so updates show up right away; cache when offline
    e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r.mode === 'navigate' ? 'index.html' : r, cp)); } return res; })
      .catch(() => caches.match(r.mode === 'navigate' ? 'index.html' : r).then(m => m || caches.match('index.html'))));
    return;
  }
  // fonts and libraries from CDNs: cache first
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); return res; })));
});
