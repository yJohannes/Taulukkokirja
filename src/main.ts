// Styles are linked from index.html (src/styles/main.css), not imported here, so that they
// block rendering instead of arriving after the script.
import { initRouter } from './router.ts';
import { initSearch } from './search/search.ts';
import { initEditorDock } from './ui/editor-dock.ts';
import { initMath } from './ui/math.ts';
import { initPanel } from './ui/panel.ts';
import { initSettings } from './ui/settings.ts';
import { initSidebar } from './ui/sidebar.ts';

// initRouter returns false when it is redirecting an old #/pages/… link.
if (initRouter()) {
  initSettings();
  initSidebar();
  initPanel();
  initEditorDock();
  initMath();
  initSearch();
}
