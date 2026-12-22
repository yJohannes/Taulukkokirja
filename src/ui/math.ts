import { toast } from './toast.ts';

/**
 * Formulas are rendered at build time with their LaTeX source in `data-latex`.
 * Hovering shows the source; clicking copies it.
 */
export function initMath(): void {
  const tooltip = document.createElement('div');
  tooltip.className = 'tooltip';
  tooltip.hidden = true;
  document.body.append(tooltip);

  const mathAt = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>('.math[data-latex]') : null;

  document.addEventListener('pointerover', (e) => {
    const el = mathAt(e.target);
    if (!el || e.pointerType === 'touch') return;
    tooltip.textContent = el.dataset.latex ?? '';
    tooltip.hidden = false;
    const r = el.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    // Prefer the right side (as before); fall back to below when there is no room.
    let x = r.right + 8;
    let y = r.top + r.height / 2 - t.height / 2;
    if (x + t.width > innerWidth - 8) {
      x = Math.max(8, Math.min(r.left, innerWidth - t.width - 8));
      y = r.bottom + 6;
    }
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${Math.max(8, y)}px`;
  });

  document.addEventListener('pointerout', (e) => {
    if (mathAt(e.target) && !mathAt(e.relatedTarget)) tooltip.hidden = true;
  });
  document.addEventListener('scroll', () => (tooltip.hidden = true), {
    capture: true,
    passive: true,
  });

  document.addEventListener('click', async (e) => {
    const el = mathAt(e.target);
    if (!el || getSelection()?.toString()) return;
    try {
      await navigator.clipboard.writeText(el.dataset.latex ?? '');
      el.classList.remove('copied');
      void el.offsetWidth; // restart the flash animation
      el.classList.add('copied');
      toast('LaTeX kopioitu');
    } catch {
      toast('Kopiointi ei onnistunut');
    }
  });
}
