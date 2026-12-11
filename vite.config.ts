import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

/**
 * Offline-first (TECH, SAV-06): after the production build, write a service worker that
 * precaches every emitted file under a content-hash cache name. Same build = same cache;
 * a new build replaces the old cache on activation. No network service is ever required.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'incorporated-offline-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicFiles = ['manifest.webmanifest', 'icon.svg'];
      const urls = ['./', ...[...files, ...publicFiles].map((f) => `./${f}`)].sort();
      const version = createHash('sha256').update(urls.join('|')).digest('hex').slice(0, 12);
      const sw = `/* Generated at build time — do not edit. Cache ${version}. */
const CACHE = 'incorporated-${version}';
const PRECACHE = ${JSON.stringify(urls)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('incorporated-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Cache first; fall back to the network (art added later), then to the app shell for navigations.
  e.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && new URL(req.url).pathname.includes('/art/')) caches.open(CACHE).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(() => (req.mode === 'navigate' ? caches.match('./') : Response.error())))
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offlineServiceWorker()],
});
