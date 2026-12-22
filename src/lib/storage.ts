/** Typed localStorage access. Values are JSON; keys are prefixed with `tk:`. */

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`tk:${key}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`tk:${key}`, JSON.stringify(value));
  } catch {
    // Storage full or disabled: the feature just won't persist.
  }
}

/** Calls `fn` when another tab changes `key`. */
export function onExternalChange(key: string, fn: () => void): void {
  window.addEventListener('storage', (e) => {
    if (e.key === `tk:${key}`) fn();
  });
}

export interface Settings {
  theme?: 'system' | 'light' | 'dark';
  fontScale?: number;
  sidebarWidth?: number;
  panel?: string;
  /** Opening a folder in the page tree closes the other open folders beside it. */
  treeAutoCollapse?: boolean;
  /** Width of the side panel when it shows the formula editor. */
  editorWidth?: number;
  /** Typing shortcuts in the formula editor (pi → π …). Default on. */
  editorShortcuts?: boolean;
}

export const getSettings = () => load<Settings>('settings', {});

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  save('settings', next);
  return next;
}
