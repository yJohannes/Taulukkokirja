import { slugify } from './shared/slug.ts';
import { BASE, pageUrl, slugOf } from './lib/site.ts';

/**
 * Client-side navigation. Every page also exists as a real HTML file, so this is only an
 * enhancement: internal links load `<page>/content.html` and swap the article in place, keeping
 * the sidebar and its scroll position.
 */

export const PAGE_CHANGE = 'page:change';

const FRAGMENT = 'content.html';
const prefetched = new Map<string, Promise<string>>();
let inflight: AbortController | undefined;

const main = () => document.getElementById('main')!;
const scroller = () => document.getElementById('content')!;

function fragmentUrl(url: URL): string {
  return new URL(FRAGMENT, url.origin + url.pathname).href;
}

function fetchFragment(url: URL, signal?: AbortSignal): Promise<string> {
  const key = fragmentUrl(url);
  let promise = prefetched.get(key);
  if (!promise) {
    promise = fetch(key, { signal }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    });
    promise.catch(() => prefetched.delete(key));
    prefetched.set(key, promise);
  }
  return promise;
}

export async function navigate(
  href: string,
  { push = true, scrollTop = 0, reloadOnError = true } = {},
): Promise<void> {
  const url = new URL(href, location.href);
  inflight?.abort();
  inflight = new AbortController();
  let html: string;
  try {
    html = await fetchFragment(url, inflight.signal);
  } catch (err) {
    if ((err as Error).name === 'AbortError' || !reloadOnError) return;
    location.assign(url); // Let the server answer (e.g. the 404 page).
    return;
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const article = doc.querySelector('article');
  if (!article) return location.assign(url);

  if (push) {
    history.replaceState({ ...history.state, scrollTop: scroller().scrollTop }, '');
    history.pushState({ scrollTop: 0 }, '', url);
  }
  document.title = doc.title;
  main().replaceChildren(document.importNode(article, true));

  const target = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (target) target.scrollIntoView();
  else scroller().scrollTop = scrollTop;
  main().focus({ preventScroll: true });
  document.dispatchEvent(new CustomEvent(PAGE_CHANGE));
}

function isPlainClick(e: MouseEvent): boolean {
  return (
    e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.defaultPrevented
  );
}

function linkFrom(target: EventTarget | null): HTMLAnchorElement | null {
  const a = target instanceof Element ? target.closest('a') : null;
  if (!a || !a.href || a.target || a.hasAttribute('download')) return null;
  const url = new URL(a.href);
  if (slugOf(url) === null) return null;
  // Same page, different #fragment: let the browser scroll.
  if (url.pathname === location.pathname && url.hash) return null;
  return a;
}

/** Old links looked like `#/pages/Fysiikka/Tähtitiede/Kuu`; send them to the new URL. */
function redirectLegacyHash(): boolean {
  const m = location.hash.match(/^#\/(?:pages\/)?([^?]+)/);
  if (!m) return false;
  const path = decodeURIComponent(m[1]!)
    .replaceAll('_', ' ')
    .replace(/\.html$/, '');
  location.replace(pageUrl(path.split('/').map(slugify).join('/')));
  return true;
}

/**
 * Offline, the service worker answers a page it has not stored whole with the home page.
 * Load the page that was asked for into it, from the stored content.
 */
function loadIntoOfflineShell(): void {
  const slug = slugOf(new URL(location.href));
  if (slug && main().querySelector(':scope > article.home')) {
    void navigate(location.href, { push: false, reloadOnError: false });
  }
}

export function initRouter(): boolean {
  if (location.pathname.startsWith(BASE) && redirectLegacyHash()) return false;
  history.scrollRestoration = 'manual';

  document.addEventListener('click', (e) => {
    const a = isPlainClick(e) && linkFrom(e.target);
    if (!a) return;
    e.preventDefault();
    void navigate(a.href);
  });

  // Start loading on hover/touch: by the time the click lands the page is usually there.
  const prefetch = (e: Event) => {
    const a = linkFrom(e.target);
    if (a) fetchFragment(new URL(a.href)).catch(() => {});
  };
  document.addEventListener('pointerover', prefetch, { passive: true });
  document.addEventListener('touchstart', prefetch, { passive: true });

  window.addEventListener('popstate', (e) => {
    void navigate(location.href, {
      push: false,
      scrollTop: (e.state as { scrollTop?: number })?.scrollTop ?? 0,
    });
  });
  loadIntoOfflineShell();
  return true;
}
