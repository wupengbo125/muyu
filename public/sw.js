// Service Worker：整页离线可用。数据不缓存（走网络 + 页面自己的本地缓存）。
const VERSION = 'v7';
const CACHE = `muyu-${VERSION}`;
const PRECACHE = [
  '/',
  '/icon-192.png',
  '/icon-512.png',
  '/wooden-fish.png',
  '/wooden-fish-crystal.png',
  '/wooden-fish-jade.png',
  '/wooden-fish-obsidian.png',
  '/wooden-fish-gilded.png',
  '/wooden-fish-sandalwood.png',
  '/wooden-fish-celadon.png',
  '/wooden-fish-mother-of-pearl.png',
  '/wooden-fish-cloisonne.png',
  '/wooden-fish-snow-jade.png',
  '/wooden-fish-dunhuang.png',
  '/wooden-fish-amber.png',
  '/wooden-fish-moonstone.png',
  '/wooden-fish-bronze.png',
  '/wooden-fish-coral-jade.png',
  '/wooden-fish-agarwood.png',
  '/wooden-fish-aurora.png',
  '/wooden-fish-astral-wheel.png',
  '/wooden-fish-lotus.png',
  '/wooden-fish-radiance.png',
  '/wooden-fish.wav',
  '/sounds/attention-qing-crisp.wav',
  '/lotus.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // 数据永远走网络
  if (req.headers.has('RSC') || req.headers.has('Next-Router-Prefetch') || url.searchParams.has('_rsc')) return;

  // 页面导航：网络优先（保证拿到最新版），断网才展开本地存的整页。
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const copy = res.clone();
        void caches.open(CACHE).then((cache) => cache.put(req, copy));
        return res;
      } catch {
        const hit = await caches.match(req);
        return hit || (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  // 仅对带 hash 的静态资源与图标/音频走本地优先，避免非静态请求被永久锁死。
  const isStaticAsset = url.pathname.startsWith('/_next/static/')
    || /\.(?:png|jpg|jpeg|webp|svg|ico|wav|mp3|woff2?)$/i.test(url.pathname);
  if (!isStaticAsset) return;

  // JS/CSS/图片/声音：本地优先，没有再下载并存下（内容带 hash，不会变）。
  event.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) {
      const copy = res.clone();
      void caches.open(CACHE).then((cache) => cache.put(req, copy));
    }
    return res;
  })());
});
