import type MiniSearch from 'minisearch';
import type { SearchResult } from 'minisearch';
import { navigate, PAGE_CHANGE } from '../router.ts';
import { BASE, pageUrl } from '../lib/site.ts';
import { searchOptions, type SearchDoc } from '../shared/search-config.ts';
import { highlightTerms } from './highlight.ts';

const MAX_RESULTS = 40;
const HIGHLIGHT_PARAM = 'korosta';

let index: Promise<MiniSearch<SearchDoc>> | undefined;

/** Loads MiniSearch and the prebuilt index on first use. */
function getIndex(): Promise<MiniSearch<SearchDoc>> {
  index ??= Promise.all([
    import('minisearch'),
    fetch(`${BASE}search-index.json`).then((r) => r.text()),
  ]).then(([{ default: MiniSearchClass }, json]) =>
    MiniSearchClass.loadJSON<SearchDoc>(json, searchOptions),
  );
  index.catch(() => (index = undefined));
  return index;
}

function resultHref(result: SearchResult): string {
  const terms = [...new Set([...result.queryTerms, ...result.terms])];
  return `${pageUrl(String(result.id))}?${HIGHLIGHT_PARAM}=${encodeURIComponent(terms.join(' '))}`;
}

export function initSearch(): void {
  const input = document.getElementById('search-input') as HTMLInputElement;
  const results = document.getElementById('search-results')!;
  const tree = document.getElementById('tree')!;
  let selected = -1;
  let query = 0;

  const items = () => [...results.querySelectorAll<HTMLAnchorElement>('.search-result')];

  function select(i: number) {
    const all = items();
    selected = all.length ? (i + all.length) % all.length : -1;
    all.forEach((a, j) => a.setAttribute('aria-selected', String(j === selected)));
    all[selected]?.scrollIntoView({ block: 'nearest' });
  }

  function show(open: boolean) {
    results.hidden = !open;
    tree.hidden = open;
    input.setAttribute('aria-expanded', String(open));
  }

  async function run() {
    const q = input.value.trim();
    const id = ++query;
    if (!q) return show(false);
    const found = (await getIndex()).search(q).slice(0, MAX_RESULTS);
    if (id !== query) return; // a newer query has started

    results.replaceChildren(
      ...found.map((r) => {
        const a = document.createElement('a');
        a.className = 'search-result';
        a.href = resultHref(r);
        a.setAttribute('role', 'option');
        const title = document.createElement('span');
        title.className = 'search-result-title';
        title.textContent = String(r.title);
        const section = document.createElement('span');
        section.className = 'search-result-section';
        section.textContent = String(r.section);
        a.append(title, section);
        return a;
      }),
    );
    if (!found.length) {
      const empty = document.createElement('p');
      empty.className = 'search-empty';
      empty.textContent = 'Ei tuloksia.';
      results.append(empty);
    }
    show(true);
    select(0);
  }

  let timer: ReturnType<typeof setTimeout>;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(run, 60);
  });
  input.addEventListener('focus', () => void getIndex(), { once: true });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      select(selected + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = items()[selected];
      if (target) void navigate(target.href);
    } else if (e.key === 'Escape') {
      input.value = '';
      show(false);
      input.blur();
    }
  });
  document.getElementById('search-form')?.addEventListener('submit', (e) => e.preventDefault());

  // "/" or Ctrl+K focuses the search from anywhere.
  document.addEventListener('keydown', (e) => {
    const typing = (e.target as Element).closest('input, textarea, [contenteditable]');
    if ((e.key === '/' && !typing) || (e.key === 'k' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      document.documentElement.classList.add('sidebar-open');
      input.focus();
      input.select();
    }
  });

  const applyHighlight = () => {
    const terms = new URLSearchParams(location.search).get(HIGHLIGHT_PARAM);
    const article = document.querySelector<HTMLElement>('#main > article');
    if (!terms || !article) return;
    highlightTerms(article, terms.split(/\s+/))?.scrollIntoView({ block: 'center' });
  };
  document.addEventListener(PAGE_CHANGE, applyHighlight);
  applyHighlight();
}
