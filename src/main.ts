// Styles are linked from index.html (src/styles/main.css), not imported here, so that they
// block rendering instead of arriving after the script.
import { initRouter } from './router.ts';
import { initSearch } from './search/search.ts';
import { initTables } from './ui/tables.ts';
import { initEditorPanel } from './ui/editor-panel.ts';
import { initMath } from './ui/math.ts';
import { initOffline } from './ui/offline.ts';
import { initPanel } from './ui/panel.ts';
import { initSettings } from './ui/settings.ts';
import { initSidebar } from './ui/sidebar.ts';

// initRouter returns false when it is redirecting an old #/pages/… link.
if (initRouter()) {
  initSettings();
  initSidebar();
  initEditorPanel();
  initPanel();
  initTables();
  initMath();
  initSearch();
  initOffline();
}
