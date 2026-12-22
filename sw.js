/* קודקוד: service worker.
 * שומר עותק של כל האפליקציה (כולל Vermilion והתרחישים) כדי שתעבוד בלי אינטרנט.
 * רשת קודם: כשיש חיבור תמיד מקבלים את הגרסה החדשה, והעותק מתעדכן. בלי חיבור, העותק.
 * כשמשנים את רשימת הקבצים כאן, מעלים את מספר הגרסה ב-CACHE.
 */
const CACHE = 'kodkod-v16';

const CORE = [
  './', 'index.html', 'manifest.webmanifest',
  'src/style.css', 'src/engine.js', 'src/wiki.js', 'src/recall.js', 'src/leaders.js', 'src/sound.js', 'src/app.js', 'vendor/marked.min.js',
  'data/dictionary.json', 'content/welcome.md', 'content/recall.md', 'content/leaders.md', 'content/changes.md', 'content/author.md', 'icons/arafel/concordia.svg', 'icons/arafel/marca.svg',
  'icons/author/vader.svg', 'icons/author/maul.svg', 'icons/author/papa2.svg', 'icons/author/papa3.svg', 'icons/author/doom.svg', 'icons/author/punisher.svg', 'icons/author/truth.svg', 'icons/author/drawing.webp', 'icons/author/drawing-mustache.webp',
  'scenarios/index.json', 'wiki/index.json',
  'sounds/static.mp3', 'sounds/squelch.mp3',
  'icons/icon.svg', 'icons/logo-animated.svg', 'icons/icon-192.png', 'icons/icon-512.png'
];

// בנוסף לקבצים הקבועים: כל התרחישים הארוזים וכל התמונות של הוויקי
async function extraFiles() {
  const out = [];
  try {
    const s = await (await fetch('scenarios/index.json', { cache: 'no-store' })).json();
    s.scenarios.forEach(function (id) { out.push('scenarios/' + id + '.dat'); });
  } catch (e) { /* בלי תרחישים ארוזים */ }
  try {
    const w = await (await fetch('wiki/index.json', { cache: 'no-store' })).json();
    Object.keys(w.assets || {}).forEach(function (k) { out.push(encodeURI(w.assets[k])); });
  } catch (e) { /* בלי ויקי */ }
  return out;
}

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(CACHE);
    const files = CORE.concat(await extraFiles());
    // קובץ אחד שנכשל לא יפיל את כל ההתקנה
    await Promise.all(files.map(function (f) {
      return fetch(f, { cache: 'no-store' }).then(function (r) { if (r.ok) return cache.put(f, r); }).catch(function () {});
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    const keys = await caches.keys();
    await Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async function () {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      // בלי רשת: העותק השמור. מתעלמים מ-?v=... כדי שהגרסה השמורה תימצא
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});
