import { BASE } from '../lib/site.ts';
import { toast } from './toast.ts';

/**
 * Registers the service worker (built by build/service-worker.ts), which downloads the whole
 * site so that it works offline after the first visit. Only in a build: the dev server renders
 * pages on request and has no worker.
 */
export function initOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const firstInstall = !navigator.serviceWorker.controller;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${BASE}sw.js`, { scope: BASE })
      .then((registration) => {
        if (!firstInstall) return;
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'activated') {
            toast('Taulukkokirja toimii nyt myös ilman verkkoyhteyttä.', 4000);
          }
        });
      })
      .catch(() => {});
  });
}
