/** Drag (or arrow-key) handle that sets a width in a CSS custom property on <html>. */
export interface ResizerOptions {
  handle: HTMLElement;
  /** Custom property to set, e.g. `--sidebar-width`. */
  property: string;
  min: number;
  max: () => number;
  /** The width for the pointer at `clientX`. */
  widthAt: (clientX: number) => number;
  /** The width now (for arrow keys). */
  current: () => number;
  /** Called with the final width after a drag or key press. */
  save: (width: number) => void;
  /** 1 if ArrowRight makes it wider, -1 if narrower. */
  direction: 1 | -1;
}

export function initResizer(o: ResizerOptions): void {
  const root = document.documentElement;
  const apply = (w: number) => {
    const width = Math.round(Math.min(o.max(), Math.max(o.min, w)));
    root.style.setProperty(o.property, `${width}px`);
    return width;
  };

  o.handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    o.handle.setPointerCapture(e.pointerId);
    o.handle.classList.add('dragging');
    root.classList.add('resizing');
    const move = (ev: PointerEvent) => apply(o.widthAt(ev.clientX));
    const up = (ev: PointerEvent) => {
      o.handle.classList.remove('dragging');
      root.classList.remove('resizing');
      o.handle.removeEventListener('pointermove', move);
      o.handle.removeEventListener('pointerup', up);
      o.save(apply(o.widthAt(ev.clientX)));
    };
    o.handle.addEventListener('pointermove', move);
    o.handle.addEventListener('pointerup', up);
  });

  o.handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = (e.key === 'ArrowRight' ? 16 : -16) * o.direction;
    o.save(apply(o.current() + step));
  });
}
