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

/**
 * `.fits` tables stick to the page; `.is-wide` ones scroll inside their wrapper. See the
 * comment on .table-wrap in content.css.
 */
function classifyTables(): void {
  for (const wrap of document.querySelectorAll<HTMLElement>('#main .table-wrap')) {
    const table = wrap.querySelector('table');
    const parent = wrap.parentElement;
    if (!table || !parent) continue;
    const wide = table.offsetWidth > contentWidth(parent) + 1;
    wrap.classList.toggle('is-wide', wide);
    wrap.classList.toggle('fits', !wide);
  }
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
  for (const table of document.querySelectorAll<HTMLTableElement>('#main table')) {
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
  return cell?.closest('table') ? cell : null;
}

export function initTables(): void {
  document.addEventListener('click', (e) => {
    const cell = cellFrom(e);
    if (!cell || getSelection()?.toString()) return;
    if (cell.closest('thead')) selectColumn(cell, e.shiftKey);
    else selectRow(cell.parentElement as HTMLTableRowElement, e.shiftKey);
  });
  // Shift+click would otherwise also select text.
  document.addEventListener('mousedown', (e) => {
    if (e.shiftKey && cellFrom(e)) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') clearSelection();
  });

  // Re-sort tables when the space for them changes (window, sidebar, panel, text size).
  new ResizeObserver(() => classifyTables()).observe(document.getElementById('main')!);
  document.addEventListener(PAGE_CHANGE, observePage);
  observePage();
}
