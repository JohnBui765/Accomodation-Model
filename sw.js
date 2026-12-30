// sw.js: the service worker. It makes the app work offline.
//
// Rules (all apps on this site share one origin, johnbui765.github.io):
// - Every cache name starts with this app's prefix, worked out from the folder
//   the app lives in (e.g. "/Accomodation-Model/" → "accomodation-model-").
// - It only ever opens, reads or deletes caches that start with that prefix.
// - The app shell is cached on install. Data files are cached the first time they are used.
// - A new version waits until the user presses "Reload now" (see js/update.js).

const VERSION = '1.0.0';      // bump on every release, together with js/config.js
const folder = new URL(self.registration.scope).pathname.split('/').filter(Boolean)[0] || 'accomodation-model';
const PREFIX = folder.toLowerCase() + '-';
const SHELL = PREFIX + 'shell-' + VERSION;
const DATA = PREFIX + 'data-' + VERSION;

// Everything the app needs to start. tests/check-files.mjs makes sure this list
// matches the files in the repo.
const SHELL_FILES = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/main.js', 'js/config.js', 'js/util.js', 'js/data.js', 'js/state.js', 'js/sun.js', 'js/geometry.js',
  'js/systems.js', 'js/storage.js', 'js/migrate.js', 'js/messages.js', 'js/update.js', 'js/forms.js',
  'js/names.js', 'js/shapes.js', 'js/scene.js', 'js/editor.js', 'js/panels.js', 'js/viewpanel.js', 'js/backup.js',
  'vendor/three.min.js', 'vendor/OrbitControls.js', 'vendor/BufferGeometryUtils.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES.map(f => new Request(f, {cache:'reload'})))));
  // no skipWaiting() here: the new version waits for the user's "Reload now"
});

self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith(PREFIX) && k !== SHELL && k !== DATA).map(k => caches.delete(k))   // only our own old caches
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  if (req.mode === 'navigate'){      // opening the app: cached page first, so it starts offline
    e.respondWith(caches.open(SHELL).then(c => c.match('index.html')).then(hit => hit || fetch(req)));
    return;
  }
  const isData = url.pathname.includes('/data/') || url.pathname.includes('/icons/splash-');
  e.respondWith((async () => {
    const shell = await caches.open(SHELL), hit = await shell.match(req, {ignoreSearch:true});
    if (hit) return hit;
    const data = await caches.open(DATA), dhit = await data.match(req, {ignoreSearch:true});
    if (dhit) return dhit;
    const res = await fetch(req);
    if (res.ok && isData) data.put(req, res.clone());      // cache data the first time it is used
    return res;
  })());
});
