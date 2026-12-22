import { updateSettings } from '../lib/storage.ts';
import { onPanelOpen } from './panel.ts';
import { initResizer } from './resizer.ts';

const MIN_WIDTH = 320;
/** Space the page itself keeps when the editor is widened. */
const MIN_CONTENT = 360;

/** The formula editor in the side panel: loaded on first open, width adjustable. Call before initPanel. */
export function initEditorPanel(): void {
  onPanelOpen('editor', () => {
    const container = document.getElementById('editor-root');
    if (!container) return;
    void import('../editor/editor.ts').then(({ mountEditor }) => mountEditor(container));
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
