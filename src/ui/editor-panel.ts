import { getSettings, load, save, updateSettings } from '../lib/storage.ts';
import { onPanelOpen } from './panel.ts';
import { initResizer } from './resizer.ts';

const MIN_WIDTH = 320;
/** Space the page itself keeps when the editor is widened. */
const MIN_CONTENT = 360;
const STORAGE_KEY = 'notes';

/**
 * Text saved by the earlier editors (Abitti's): HTML with formulas as <img alt="LaTeX">. Converted
 * once to the new format (text with $…$).
 */
function legacyNotes(): string {
  let html = load<string>('editor', '');
  if (!html) {
    try {
      html = String(JSON.parse(localStorage.getItem('editor-content') ?? '""') ?? '');
    } catch {
      html = '';
    }
  }
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let out = '';
  const walk = (parent: Node) => {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) out += (node.textContent ?? '').replace(/\$/g, '\\$');
      else if (node instanceof HTMLImageElement) out += node.alt ? `$${node.alt}$` : '';
      else if (node instanceof HTMLBRElement) out += '\n';
      else if (node instanceof HTMLElement) {
        if (/^(DIV|P)$/.test(node.tagName) && out && !out.endsWith('\n')) out += '\n';
        walk(node);
      }
    }
  };
  walk(doc.body);
  return out.replace(/\u00a0/g, ' ').trim();
}

async function mount(container: HTMLElement): Promise<void> {
  container.setAttribute('aria-busy', 'true');
  try {
    const { mountEditor } = await import('../editor/index.ts');
    const value = load<string | null>(STORAGE_KEY, null) ?? legacyNotes();
    mountEditor(container, {
      value,
      placeholder: 'Kirjoita tekstiä ja kaavoja…',
      // The site already has the KaTeX fonts (katex.min.css).
      loadFonts: false,
      onChange: (text) => save(STORAGE_KEY, text),
      shortcuts: getSettings().editorShortcuts ?? true,
      onShortcutsChange: (on) => updateSettings({ editorShortcuts: on }),
    });
  } catch (error) {
    container.textContent = 'Editorin lataaminen epäonnistui.';
    console.error(error);
  } finally {
    container.removeAttribute('aria-busy');
  }
}

/** The formula editor in the side panel: loaded on first open, width adjustable. Call before initPanel. */
export function initEditorPanel(): void {
  onPanelOpen('editor', () => {
    const container = document.getElementById('editor-root');
    if (container) void mount(container);
  });

  const handle = document.querySelector<HTMLElement>('.panel-resizer');
  const panel = document.getElementById('panel');
  const content = document.querySelector<HTMLElement>('.content-area');
  if (!handle || !panel || !content) return;
  const right = () => panel.getBoundingClientRect().right;
  initResizer({
    handle,
    property: '--editor-width',
    min: MIN_WIDTH,
    max: () => Math.max(MIN_WIDTH, right() - content.getBoundingClientRect().left - MIN_CONTENT),
    widthAt: (x) => right() - x,
    current: () => panel.getBoundingClientRect().width,
    save: (editorWidth) => updateSettings({ editorWidth }),
    direction: -1,
  });
}
