import { PAGE_CHANGE } from '../router.ts';
import { currentPage } from '../lib/site.ts';
import { getSettings, save, updateSettings } from '../lib/storage.ts';

const MIN_WIDTH = 220;
const MAX_WIDTH = 560;
const root = document.documentElement;

export function setSidebarOpen(open: boolean): void {
  root.classList.toggle('sidebar-open', open);
  document.getElementById('sidebar-toggle')?.setAttribute('aria-expanded', String(open));
}

/** Marks the current page in the tree and opens the folders above it. */
function syncTree(scroll: boolean): void {
  const tree = document.getElementById('tree')!;
  const slug = currentPage()?.slug ?? '';
  let current: HTMLElement | null = null;
  for (const a of tree.querySelectorAll<HTMLAnchorElement>('a[data-slug]')) {
    const isCurrent = a.dataset.slug === slug;
    if (isCurrent) {
      a.setAttribute('aria-current', 'page');
      current = a;
    } else {
      a.removeAttribute('aria-current');
    }
  }
  if (!current) return;
  for (let el = current.parentElement; el && el !== tree; el = el.parentElement) {
    if (el instanceof HTMLDetailsElement) el.open = true;
  }
  if (scroll) current.scrollIntoView({ block: 'nearest' });
}

function initResizer(): void {
  const handle = document.querySelector<HTMLElement>('.sidebar-resizer');
  const sidebar = document.getElementById('sidebar');
  if (!handle || !sidebar) return;

  const apply = (w: number) => {
    const width = Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w)));
    root.style.setProperty('--sidebar-width', `${width}px`);
    return width;
  };

  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('dragging');
    const left = sidebar.getBoundingClientRect().left;
    const move = (ev: PointerEvent) => apply(ev.clientX - left);
    const up = (ev: PointerEvent) => {
      handle.classList.remove('dragging');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      updateSettings({ sidebarWidth: apply(ev.clientX - left) });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });

  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const now = getSettings().sidebarWidth ?? sidebar.getBoundingClientRect().width;
    updateSettings({ sidebarWidth: apply(now + (e.key === 'ArrowRight' ? 16 : -16)) });
  });
}

export function initSidebar(): void {
  const tree = document.getElementById('tree')!;

  document.querySelector('.tree-tools')?.addEventListener('click', (e) => {
    const action = (e.target as Element).closest<HTMLElement>('[data-tree]')?.dataset.tree;
    if (action === 'reveal') return syncTree(true);
    if (action === 'expand' || action === 'collapse') {
      for (const d of tree.querySelectorAll('details')) d.open = action === 'expand';
      if (action === 'collapse') syncTree(false);
    }
  });

  document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
    setSidebarOpen(!root.classList.contains('sidebar-open'));
  });

  document.addEventListener(PAGE_CHANGE, () => {
    syncTree(false);
    setSidebarOpen(false);
  });

  initResizer();
  initTreePersistence(tree);
  syncTree(true);
}

/**
 * Remembers which folders are open (localStorage, across visits) and how far the tree is
 * scrolled (sessionStorage, per tab). The inline script after #tree in index.html restores
 * both before first paint.
 */
function initTreePersistence(tree: HTMLElement): void {
  let pending = false;
  const saveOpen = () => {
    if (pending) return;
    pending = true;
    // Expand/collapse all toggles every folder at once: save once per frame.
    requestAnimationFrame(() => {
      pending = false;
      const open = [...tree.querySelectorAll<HTMLElement>('details[open][data-slug]')];
      save(
        'tree-open',
        open.map((d) => d.dataset.slug),
      );
    });
  };
  // `toggle` does not bubble, so listen in the capture phase.
  tree.addEventListener('toggle', saveOpen, true);

  const saveScroll = () => {
    try {
      sessionStorage.setItem('tk:tree-scroll', String(Math.round(tree.scrollTop)));
    } catch {
      // Storage disabled: nothing to restore next time.
    }
  };
  window.addEventListener('pagehide', saveScroll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveScroll();
  });
}
