import { getSettings, updateSettings, type Settings } from '../lib/storage.ts';

const FONT_SCALES = [0.85, 0.925, 1, 1.1, 1.2, 1.35, 1.5];
const root = document.documentElement;
const prefersDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme(theme: Settings['theme'] = 'system'): void {
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="theme"]')) {
    input.checked = input.value === theme;
  }
}

function applyFontScale(scale = 1): void {
  root.style.setProperty('--font-scale', String(scale));
  const out = document.getElementById('font-scale-value');
  if (out) out.textContent = `${Math.round(scale * 100)} %`;
}

export function initSettings(): void {
  const s = getSettings();
  applyTheme(s.theme);
  applyFontScale(s.fontScale);

  // The rail button switches to the opposite of what is shown now.
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : prefersDark.matches;
    const theme = dark ? 'light' : 'dark';
    updateSettings({ theme });
    applyTheme(theme);
  });

  document.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name !== 'theme') return;
    const theme = input.value as Settings['theme'];
    updateSettings({ theme });
    applyTheme(theme);
  });

  document.addEventListener('click', (e) => {
    const step = (e.target as Element).closest<HTMLElement>('[data-font-scale]')?.dataset.fontScale;
    if (!step) return;
    const now = getSettings().fontScale ?? 1;
    const i = FONT_SCALES.findIndex((v) => v >= now);
    const next =
      FONT_SCALES[
        Math.min(FONT_SCALES.length - 1, Math.max(0, (i === -1 ? 2 : i) + Number(step)))
      ]!;
    updateSettings({ fontScale: next });
    applyFontScale(next);
  });
}
