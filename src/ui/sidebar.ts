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

const autoCollapse = () => getSettings().treeAutoCollapse === true;

/**
 * Marks the current page in the tree and opens the folders above it. With automatic closing
 * on, every other folder is closed so only the path to the current page stays open.
 */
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
  const ancestors = new Set<HTMLDetailsElement>();
  for (let el = current.parentElement; el && el !== tree; el = el.parentElement) {
    if (el instanceof HTMLDetailsElement) ancestors.add(el);
  }
  for (const d of tree.querySelectorAll('details')) {
    if (ancestors.has(d)) d.open = true;
    else if (autoCollapse()) d.open = false;
  }
  if (scroll) current.scrollIntoView({ block: 'nearest' });
}

/** When a folder is about to open in auto mode, close the other open folders beside it. */
function closeSiblingsOf(details: HTMLDetailsElement): void {
  const list = details.parentElement?.parentElement; // <ul> containing this folder's <li>
  if (!list) return;
  for (const other of list.querySelectorAll('details[open]')) {
    if (other !== details && !details.contains(other)) (other as HTMLDetailsElement).open = false;
  }
}

function setAutoCollapse(on: boolean): void {
  updateSettings({ treeAutoCollapse: on || undefined });
  document.querySelector('[data-tree="auto"]')?.setAttribute('aria-pressed', String(on));
  if (on) syncTree(false);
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

  const runTool = (action: string | undefined) => {
    if (action === 'reveal') return syncTree(true);
    if (action === 'auto') return setAutoCollapse(!autoCollapse());
    if (action === 'expand' || action === 'collapse') {
      for (const d of tree.querySelectorAll('details')) d.open = action === 'expand';
      if (action === 'collapse') syncTree(false);
    }
  };
  document.querySelector('.tree-tools')?.addEventListener('click', (e) => {
    runTool((e.target as Element).closest<HTMLElement>('[data-tree]')?.dataset.tree);
  });
  // Alt+1 / Alt+2 / Alt+3, as in the original site.
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const action = { Digit1: 'expand', Digit2: 'collapse', Digit3: 'auto' }[e.code];
    if (!action) return;
    e.preventDefault();
    runTool(action);
  });

  // A click on a folder's <summary> toggles it right after this handler; when it is about to
  // open in auto mode, close its siblings first. (Keyboard Enter/Space also fires click.)
  tree.addEventListener('click', (e) => {
    const summary = (e.target as Element).closest('summary');
    const details = summary?.parentElement;
    if (details instanceof HTMLDetailsElement && !details.open && autoCollapse()) {
      closeSiblingsOf(details);
    }
  });
  document
    .querySelector('[data-tree="auto"]')
    ?.setAttribute('aria-pressed', String(autoCollapse()));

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
