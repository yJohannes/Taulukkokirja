import { createHash } from 'node:crypto';

/** The service worker's file name, served from the site root so its scope is the whole site. */
export const SERVICE_WORKER_FILE = 'sw.js';

/**
 * Which build files to download for offline use. Every page's `content.html` (what the client
 * router loads) is included, but only one full page, the home page, which serves as the shell
 * for any page opened offline. Fonts other than woff2 and the GeoGebra source files are left
 * out: browsers never fetch them.
 */
export function shouldPrecache(fileName: string): boolean {
  if (fileName === SERVICE_WORKER_FILE || fileName.startsWith('.')) return false;
  if (fileName.endsWith('.html')) {
    return (
      fileName === 'index.html' || fileName === '404.html' || fileName.endsWith('/content.html')
    );
  }
  return !/\.(ttf|woff|ggb)$/.test(fileName);
}

/**
 * Builds the service worker. It downloads the whole site when installed, so every page works
 * offline after the first visit. The version is a hash of every file, so any change to the
 * site makes a new worker that replaces the old cache.
 */
export function serviceWorker(files: Map<string, string | Uint8Array>): string {
  const names = [...files.keys()].filter(shouldPrecache).sort();
  const hash = createHash('sha256');
  for (const name of names) hash.update(name).update('\0').update(files.get(name)!).update('\0');
  const version = hash.digest('hex').slice(0, 12);
  // The home page is cached as './', the URL it is requested by.
  const precache = names.map((n) => (n === 'index.html' ? './' : n));

  return `// Generated at build time by build/service-worker.ts.
const CACHE = 'tk-${version}';
const PRECACHE = ${JSON.stringify(precache)};
// Files are stored by URL alone: a server's Vary header (e.g. Origin) must not hide them.
const MATCH = { ignoreSearch: true, ignoreVary: true };
const SHELL = new URL('./', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tk-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function offlinePage(url) {
  const path = new URL(url);
  path.search = '';
  path.hash = '';
  if (path.href === SHELL || (await caches.match(new URL('content.html', path).href, MATCH))) {
    return (await caches.match(SHELL, MATCH)) ?? Response.error();
  }
  const notFound = await caches.match(new URL('404.html', SHELL).href, MATCH);
  return notFound ? new Response(notFound.body, { status: 404, headers: notFound.headers }) : Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  if (request.mode === 'navigate') {
    // Full pages: the network when there is one, so a page loads fresh. Offline, a page opens in
    // the home page's shell and the router loads its content from the cache; an address that
    // is not a page gets the 404 page.
    event.respondWith(fetch(request).catch(() => offlinePage(request.url)));
    return;
  }
  // Everything else is versioned with the cache: serve it from there, falling back to the network.
  event.respondWith(caches.match(request, MATCH).then((hit) => hit ?? fetch(request)));
});
`;
}
