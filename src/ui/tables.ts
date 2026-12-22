import { PAGE_CHANGE } from '../router.ts';

/**
 * Tables: sticky headers and row/column selection.
 *
 * - Click a header cell to select its column(s); click a body cell to select its row.
 *   Shift+click adds to the selection, Escape clears it. Clicks on formulas copy them instead.
 * - Every cell carries `data-col` (its grid column, computed at build time), so merged cells
 *   select the right columns.
 */

const content = () => document.getElementById('content')!;

// --- Sticky headers ---------------------------------------------------------------------

/** Contents width of an element (clientWidth minus horizontal padding). */
function contentWidth(el: HTMLElement): number {
  const s = getComputedStyle(el);
  return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
}

/** The sticky header copy of a wide table, or null. */
const stickyOf = (wrap: HTMLElement) =>
  wrap.previousElementSibling?.classList.contains('table-sticky')
    ? (wrap.previousElementSibling as HTMLElement)
    : null;

/**
 * A wide table scrolls sideways in its wrapper, which stops its own header cells from sticking
 * to the page. Instead a copy of the whole table, clipped to the header rows, sticks in their
 * place. Copying the whole table (not only the header) keeps every column exactly as wide.
 */
function addStickyCopy(wrap: HTMLElement, table: HTMLTableElement): void {
  const sticky = document.createElement('div');
  sticky.className = 'table-sticky';
  sticky.setAttribute('aria-hidden', 'true');
  const inner = document.createElement('div');
  inner.className = 'table-sticky-inner';
  const copy = table.cloneNode(true) as HTMLTableElement;
  copy.classList.add('table-copy');
  inner.append(copy);
  sticky.append(inner);
  wrap.before(sticky);
  wrap.addEventListener('scroll', () => (inner.scrollLeft = wrap.scrollLeft), { passive: true });
  sizeStickyCopy(wrap);
}

function sizeStickyCopy(wrap: HTMLElement): void {
  const inner = stickyOf(wrap)?.firstElementChild as HTMLElement | undefined;
  const thead = wrap.querySelector('thead');
  if (!inner || !thead) return;
  inner.style.height = `${thead.offsetHeight}px`;
  // The caption stays in the copy (it can affect the table's width) but is shifted out of view.
  const copy = inner.firstElementChild as HTMLElement;
  copy.style.marginTop = `${-thead.offsetTop}px`;
  inner.scrollLeft = wrap.scrollLeft;
}

/** Mirrors the selected header cells of each table onto its sticky copy. */
function syncCopies(): void {
  for (const copy of document.querySelectorAll<HTMLTableElement>('#main .table-copy')) {
    const table = copy
      .closest('.table-block')
      ?.querySelector<HTMLTableElement>('.table-wrap table');
    if (!table) continue;
    const real = table.querySelectorAll('thead th');
    copy.querySelectorAll('thead th').forEach((th, i) => {
      th.classList.toggle('is-selected', real[i]?.classList.contains('is-selected') ?? false);
    });
  }
}

/** The real header cell for a cell of a sticky copy. */
function realCell(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const copy = cell.closest<HTMLTableElement>('.table-copy');
  if (!copy) return cell;
  const table = copy.closest('.table-block')?.querySelector('.table-wrap table');
  const i = [...copy.querySelectorAll('thead th')].indexOf(cell);
  return table?.querySelectorAll<HTMLTableCellElement>('thead th')[i] ?? null;
}

/** Shows a header copy only while the real header is scrolled up under the page title. */
function updateStuck(): void {
  for (const sticky of document.querySelectorAll<HTMLElement>('#main .table-sticky')) {
    const wrap = sticky.nextElementSibling as HTMLElement;
    const thead = wrap.querySelector('thead');
    const table = wrap.querySelector('table');
    if (!thead || !table) continue;
    const line = sticky.getBoundingClientRect().top;
    const head = thead.getBoundingClientRect();
    const stuck =
      head.top < line - 0.5 && table.getBoundingClientRect().bottom > line + head.height;
    sticky.classList.toggle('is-stuck', stuck);
  }
}

/**
 * `.fits` tables stick to the page by themselves; `.is-wide` ones scroll sideways and get a
 * sticky header copy. See the comment on .table-wrap in content.css.
 */
function classifyTables(): void {
  for (const wrap of document.querySelectorAll<HTMLElement>('#main .table-wrap')) {
    const table = wrap.querySelector('table');
    const parent = wrap.parentElement;
    if (!table || !parent) continue;
    const wide = table.offsetWidth > contentWidth(parent) + 1;
    wrap.classList.toggle('is-wide', wide);
    wrap.classList.toggle('fits', !wide);
    const sticky = stickyOf(wrap);
    if (wide && !sticky && table.tHead) addStickyCopy(wrap, table);
    else if (!wide) sticky?.remove();
    else sizeStickyCopy(wrap);
  }
  updateStuck();
}

/** Header cells stick just below the sticky page title. */
const headerObserver = new ResizeObserver(([entry]) => {
  const height = entry?.target.getBoundingClientRect().height ?? 0;
  content().style.setProperty('--page-header-height', `${Math.round(height)}px`);
});

function observePage(): void {
  headerObserver.disconnect();
  const header = document.querySelector('#main .page-header');
  if (header) headerObserver.observe(header);
  classifyTables();
}

// --- Selection --------------------------------------------------------------------------

function columnsOf(cell: HTMLTableCellElement): [number, number] {
  const start = Number(cell.dataset.col ?? cell.cellIndex);
  return [start, start + (cell.colSpan || 1)];
}

/** Marks the body cells under every selected header cell. */
function applyColumns(table: HTMLTableElement): void {
  const ranges = [...table.querySelectorAll<HTMLTableCellElement>('thead th.is-selected')].map(
    columnsOf,
  );
  for (const cell of table.querySelectorAll<HTMLTableCellElement>('tbody td, tbody th')) {
    const [a, b] = columnsOf(cell);
    cell.classList.toggle(
      'is-selected-col',
      ranges.some(([start, end]) => a < end && start < b),
    );
  }
}

function clearColumns(except?: HTMLTableElement): void {
  for (const th of document.querySelectorAll('#main thead th.is-selected')) {
    const table = th.closest('table');
    if (table !== except) th.classList.remove('is-selected');
  }
  for (const table of document.querySelectorAll<HTMLTableElement>('#main table:not(.table-copy)')) {
    if (table !== except) applyColumns(table);
  }
}

function selectColumn(th: HTMLTableCellElement, additive: boolean): void {
  const table = th.closest('table')!;
  const wasSelected = th.classList.contains('is-selected');
  if (!additive) {
    clearColumns();
    for (const other of table.querySelectorAll('thead th.is-selected')) {
      other.classList.remove('is-selected');
    }
  }
  th.classList.toggle('is-selected', !wasSelected);
  applyColumns(table);
}

function selectRow(row: HTMLTableRowElement, additive: boolean): void {
  const wasSelected = row.classList.contains('is-selected-row');
  if (!additive) {
    for (const r of document.querySelectorAll('#main tr.is-selected-row')) {
      r.classList.remove('is-selected-row');
    }
  }
  row.classList.toggle('is-selected-row', !wasSelected);
}

function clearSelection(): void {
  clearColumns();
  for (const r of document.querySelectorAll('#main tr.is-selected-row')) {
    r.classList.remove('is-selected-row');
  }
}

/** The table cell a click is about, or null for clicks on formulas, links and buttons. */
function cellFrom(e: MouseEvent): HTMLTableCellElement | null {
  const target = e.target as Element;
  if (target.closest('.math, a, button, input')) return null;
  const cell = target.closest<HTMLTableCellElement>('#main td, #main th');
  return cell?.closest('table') ? realCell(cell) : null;
}

export function initTables(): void {
  document.addEventListener('click', (e) => {
    const cell = cellFrom(e);
    if (!cell || getSelection()?.toString()) return;
    if (cell.closest('thead')) selectColumn(cell, e.shiftKey);
    else selectRow(cell.parentElement as HTMLTableRowElement, e.shiftKey);
    syncCopies();
  });
  // Shift+click would otherwise also select text.
  document.addEventListener('mousedown', (e) => {
    if (e.shiftKey && cellFrom(e)) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      clearSelection();
      syncCopies();
    }
  });

  let frame = 0;
  content().addEventListener(
    'scroll',
    () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateStuck);
    },
    { passive: true },
  );

  // Re-sort tables when the space for them changes (window, sidebar, panel, text size).
  new ResizeObserver(() => classifyTables()).observe(document.getElementById('main')!);
  document.addEventListener(PAGE_CHANGE, observePage);
  observePage();
}
