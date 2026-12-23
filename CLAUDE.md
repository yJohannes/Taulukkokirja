# CLAUDE.md

## What this is

Taulukkokirja is a Finnish formula book: formulas, tables and constants for mathematics, physics and chemistry. All content and UI text is in **Finnish**; write new content in Finnish, matching the terms used in sources such as the MAOL-taulukkokirja.

It is a **static site hosted on GitHub Pages** (project site, base path `/Taulukkokirja/`). Nothing may depend on a server at runtime.

## Commands

```
npm run dev          # dev server, http://localhost:5500/Taulukkokirja/ (pages rendered on request)
npm run build        # typecheck + build to dist/
npm run preview      # serve dist/ the way GitHub Pages does
npm test             # vitest
npm run lint         # eslint
npm run format       # prettier
```

Pushing to `main` deploys through `.github/workflows/deploy.yml` (lint, test, build, upload to Pages).

## Architecture

Vite + TypeScript, no UI framework. Content is data (YAML) that a Vite plugin turns into **one prerendered HTML file per page** at build time.

```
content/
  pages/<Aine>/<Aihe>/<Sivu>.yaml   a page: title + list of blocks. The folder tree is the navigation.
  pages/**/_folder.yaml             optional { title, order } for a folder
  site/*.yaml                       pages outside the subject tree (Lähteet, Hyödyllisiä linkkejä)
  data/tables/**.yaml               tables, referenced as `table: <path without .yaml>`
  data/equations/**.yaml            equation collections, referenced as `equation: <file>#<id>`
  data/constants/*.yaml             constants by id, referenced as `constants: [G, c]`
  images/                           committed images
  images-unlicensed/                gitignored on purpose, personal local use only (missing on the public site; expected)
build/                              build-time code (Node)
  content/schema.ts                 zod schema of everything above: the source of truth for the content format
  content/load.ts                   reads, validates and cross-checks content (refs, links, images, URL clashes)
  render/                           KaTeX, Markdown, blocks → HTML, icons
  site.ts                           fills the shell (index.html) per page
  search.ts                         MiniSearch index, built at build time
  related.ts                        "Katso myös" list per page: related pages by text and shared data (TF-IDF)
  service-worker.ts                 generates sw.js: stores the whole site for offline use (registered by src/ui/offline.ts)
  vite-plugin.ts                    dev middleware, build output, preview server
src/                                browser code: router, sidebar, panel, search, settings
  shared/                           code used by both build and browser (slugify, search options)
  editor/                           formula editor (MathLive): self-contained module, imports nothing from the site; mounted by ui/editor-panel.ts
static/                             copied to dist/ as is (favicon, web app manifest)
scripts/convert-legacy.ts           one-time converter from the old HTML site; already run, do not re-run (it would overwrite manual fixes)
legacy/                             the old site, kept for reference until the rewrite is finished
```

Output per page: `dist/<slug>/index.html` (full document) and `dist/<slug>/content.html` (title + article, fetched by the client router so the sidebar stays in place). Also `404.html`, `search-index.json`, `sw.js`, `.nojekyll`.

### Offline

In a build, `sw.js` downloads every `content.html`, the home page, the assets, images and the search index on the first visit (about 0.5 MB compressed for the pages). Its cache name is a hash of those files, so every deploy replaces the cache. Offline, a page opens in the home page's shell and the router loads its `content.html` from the cache. No service worker runs in dev.

### URLs

A page's URL comes from its path: `content/pages/Fysiikka/Tähtitiede/Kuu.yaml` → `/Taulukkokirja/fysiikka/tahtitiede/kuu/`. `slugify` (`src/shared/slug.ts`) lowercases, strips diacritics (ä→a, ö→o) and joins words with hyphens. Renaming or moving a file changes its URL. Old `#/pages/…` links are redirected by `src/router.ts`.

### Build-time rendering

KaTeX runs at build time; every formula becomes `<span class="math" data-latex="…">` so the browser can show and copy the source without shipping KaTeX JS. Invalid LaTeX fails the build with the page and formula named; in dev it is a warning.

## Writing content

- **Rich text** (`text` blocks, table cells, captions) is inline Markdown with `$…$` math, `$$…$$` display math and a few HTML tags (`<sup>`, `<sub>`, `<br>`, `<img src="images/…" width="…">`). A literal dollar sign is `\$`.
- Math in table cells is typeset in display style (full-size fractions); in prose it is inline.
- Finnish number formatting in LaTeX: decimal comma `{,}` (`9{,}81`), digit groups with `\ `, `\cdot 10^{n}`, units in `\text{}`.
- Internal links are written from the site root: `[Lämpöhaude](/fysiikka/termodynamiikka/lampohaude/)`. The build checks that they exist.
- Images: `images/…` or `images-unlicensed/…`, relative to `content/`.
- Block types: `heading`, `text`, `table`, `equation`, `equations`, `constants`, `image`, `callout` (`insight` | `theorem` | `derivation` | `note`, with nested `blocks`), `embed`. See `build/content/schema.ts`.

**YAML pitfalls** (the build reports them, but avoid them):
- Quote strings that contain `: ` or start with a special character, or use a block scalar (`text: >-` / `|`).
- Inside flow lists (`[a, b]`), quote anything containing `{`, `}`, `[`, `]` or `,`, which most LaTeX does. Single quotes keep backslashes literal (`'$\frac{1}{2}$'`); in double quotes they must be doubled.

## Conventions

- Branches: `main` (deploys), `dev` (integration); feature work on branches.
- CSS uses cascade layers (`tokens, base, layout, components, content`), native nesting and `light-dark()` colours; the theme switch only sets `color-scheme` via `data-theme` on `<html>`.
- Browser state lives in `localStorage` under `tk:` keys (`settings`, `bookmarks`, `recent`, `notes` for the formula editor: text with `$…$` LaTeX).
- The look follows the original site: left icon rail, left page tree, navy accent and table headers. Keep that recognisable when restyling.
