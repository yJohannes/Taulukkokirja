import { getSettings, updateSettings } from '../lib/storage.ts';

const root = document.documentElement;
const MIN_HEIGHT = 128;

let onFirstOpen: (() => void) | undefined;

/** Registers what to do the first time the dock is shown (e.g. load the editor). */
export function onEditorFirstOpen(fn: () => void): void {
  onFirstOpen = fn;
  if (root.classList.contains('editor-open')) runFirstOpen();
}

function runFirstOpen(): void {
  const fn = onFirstOpen;
  onFirstOpen = undefined;
  fn?.();
}

export function setEditorOpen(open: boolean): void {
  root.classList.toggle('editor-open', open);
  document.getElementById('editor-toggle')?.setAttribute('aria-pressed', String(open));
  updateSettings({ editorOpen: open || undefined });
  if (open) runFirstOpen();
}

function initResizer(dock: HTMLElement): void {
  const handle = dock.querySelector<HTMLElement>('.editor-resizer');
  if (!handle) return;

  const apply = (height: number) => {
    const max = (dock.parentElement?.clientHeight ?? innerHeight) * 0.75;
    const h = Math.round(Math.min(max, Math.max(MIN_HEIGHT, height)));
    root.style.setProperty('--editor-height', `${h}px`);
    return h;
  };

  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('dragging');
    const bottom = dock.getBoundingClientRect().bottom;
    const move = (ev: PointerEvent) => apply(bottom - ev.clientY);
    const up = (ev: PointerEvent) => {
      handle.classList.remove('dragging');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      updateSettings({ editorHeight: apply(bottom - ev.clientY) });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });

  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const now = getSettings().editorHeight ?? dock.getBoundingClientRect().height;
    updateSettings({ editorHeight: apply(now + (e.key === 'ArrowUp' ? 24 : -24)) });
  });
}

/** The formula editor docked at the bottom of the content column. */
export function initEditorDock(): void {
  const dock = document.getElementById('editor-dock');
  if (!dock) return;
  document
    .getElementById('editor-toggle')
    ?.addEventListener('click', () => setEditorOpen(!root.classList.contains('editor-open')));
  document.getElementById('editor-close')?.addEventListener('click', () => setEditorOpen(false));
  initResizer(dock);
  // The pre-paint script may have opened the dock already; sync the toggle button.
  document
    .getElementById('editor-toggle')
    ?.setAttribute('aria-pressed', String(root.classList.contains('editor-open')));
}
