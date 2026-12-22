import trashIcon from 'bootstrap-icons/icons/trash3.svg?raw';
import { PAGE_CHANGE } from '../router.ts';
import { currentPage, pageUrl, type PageRef } from '../lib/site.ts';
import { load, onExternalChange, save, updateSettings } from '../lib/storage.ts';
import { setSidebarOpen } from './sidebar.ts';

const MAX_RECENT = 20;
const root = document.documentElement;
const desktop = matchMedia('(width >= 900px)');

const listeners = new Map<string, () => void>();

/** Called the first time a panel view is opened (used to load the editor lazily). */
export function onPanelOpen(view: string, fn: () => void): void {
  listeners.set(view, fn);
}

export function setPanel(view: string | null): void {
  // Ignore views that no longer exist (e.g. an old saved setting).
  if (view && !document.querySelector(`.panel-view[data-view="${CSS.escape(view)}"]`)) view = null;
  if (view) root.dataset.panel = view;
  else delete root.dataset.panel;
  for (const section of document.querySelectorAll<HTMLElement>('.panel-view')) {
    section.hidden = section.dataset.view !== view;
  }
  for (const button of document.querySelectorAll<HTMLElement>('[data-panel-toggle]')) {
    button.setAttribute('aria-pressed', String(button.dataset.panelToggle === view));
  }
  if (desktop.matches) updateSettings({ panel: view ?? undefined });
  else if (view) setSidebarOpen(false);
  if (view) {
    listeners.get(view)?.();
    listeners.delete(view);
  }
}

// --- Bookmarks and history ------------------------------------------------------------

const getBookmarks = () => load<PageRef[]>('bookmarks', []);
const getRecent = () => load<PageRef[]>('recent', []);

function renderList(id: string, items: PageRef[], removable: boolean): void {
  const list = document.getElementById(id);
  if (!list) return;
  list.replaceChildren(
    ...items.map((item) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = pageUrl(item.slug);
      a.append(item.title);
      if (item.section) {
        const small = document.createElement('small');
        small.textContent = item.section;
        a.append(small);
      }
      li.append(a);
      if (removable) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'icon-button';
        remove.title = 'Poista kirjanmerkki';
        remove.setAttribute('aria-label', `Poista kirjanmerkki ${item.title}`);
        remove.innerHTML = trashIcon;
        remove.querySelector('svg')?.classList.add('icon');
        remove.addEventListener('click', () => toggleBookmark(item, false));
        li.append(remove);
      }
      return li;
    }),
  );
}

function renderBookmarks(): void {
  const bookmarks = getBookmarks();
  renderList('bookmark-list', bookmarks, true);
  const page = currentPage();
  const marked = !!page && bookmarks.some((b) => b.slug === page.slug);
  const button = document.querySelector('.bookmark-toggle');
  button?.setAttribute('aria-pressed', String(marked));
  button?.setAttribute('title', marked ? 'Poista kirjanmerkki' : 'Lisää kirjanmerkki');
}

function toggleBookmark(page: PageRef, on: boolean): void {
  const rest = getBookmarks().filter((b) => b.slug !== page.slug);
  save('bookmarks', on ? [...rest, page] : rest);
  renderBookmarks();
}

function recordVisit(): void {
  const page = currentPage();
  if (!page) return;
  const recent = [page, ...getRecent().filter((r) => r.slug !== page.slug)].slice(0, MAX_RECENT);
  save('recent', recent);
  renderList('recent-list', recent, false);
}

export function initPanel(): void {
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    const toggle = target.closest<HTMLElement>('[data-panel-toggle]');
    if (toggle) {
      const view = toggle.dataset.panelToggle!;
      setPanel(root.dataset.panel === view ? null : view);
    } else if (target.closest('.panel-close')) {
      setPanel(null);
    } else if (target.closest('.scrim')) {
      setPanel(null);
      setSidebarOpen(false);
    } else if (target.closest('.bookmark-toggle')) {
      const page = currentPage();
      if (page) toggleBookmark(page, !getBookmarks().some((b) => b.slug === page.slug));
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !desktop.matches) {
      setPanel(null);
      setSidebarOpen(false);
    }
  });

  document.addEventListener(PAGE_CHANGE, () => {
    recordVisit();
    renderBookmarks();
  });
  onExternalChange('bookmarks', renderBookmarks);
  onExternalChange('recent', () => renderList('recent-list', getRecent(), false));

  recordVisit();
  renderList('recent-list', getRecent(), false);
  renderBookmarks();
  // The pre-paint script may have restored an open panel; sync the rest of the UI with it.
  setPanel(desktop.matches ? (root.dataset.panel ?? null) : null);
}
