import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite';
import { ContentError, loadContent, type Content } from './content/load.ts';
import { buildSearchIndex } from './search.ts';
import { SERVICE_WORKER_FILE, serviceWorker } from './service-worker.ts';
import { FRAGMENT_FILE, Site } from './site.ts';

export const SEARCH_INDEX_FILE = 'search-index.json';
const IMAGE_DIRS = ['images', 'images-unlicensed'];
const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

interface MathProblem {
  latex: string;
  message: string;
}

/**
 * Builds the site from content/: serves pages on the fly in dev, and in a build emits one
 * index.html (+ content fragment) per page, the 404 page, the search index and the images.
 */
export function taulukkokirja({ contentDir }: { contentDir: string }): Plugin {
  let config: ResolvedConfig;
  let content: Content | undefined;
  let contentError: Error | undefined;

  function reload(includeDrafts: boolean) {
    try {
      content = loadContent(contentDir, { includeDrafts });
      contentError = undefined;
    } catch (err) {
      content = undefined;
      contentError = err as Error;
    }
  }

  return {
    name: 'taulukkokirja',
    enforce: 'post',

    configResolved(resolved) {
      config = resolved;
    },

    // --- Dev ------------------------------------------------------------------------------
    configureServer(server: ViteDevServer) {
      reload(true);
      const base = config.base;
      server.watcher.add(contentDir);
      const onChange = (file: string) => {
        if (!path.resolve(file).startsWith(path.resolve(contentDir))) return;
        reload(true);
        if (contentError) config.logger.error(contentError.message, { timestamp: true });
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', onChange).on('add', onChange).on('unlink', onChange);

      // Runs after Vite's own middleware (assets, modules); everything else is ours.
      return () => {
        server.middlewares.use(async (req, res, next) => {
          // Vite strips the base from req.url before this runs; originalUrl keeps it.
          const original = (req as typeof req & { originalUrl?: string }).originalUrl ?? req.url;
          if (req.method !== 'GET' || !original) return next();
          const url = new URL(original, 'http://localhost');
          let pathname = decodeURIComponent(url.pathname);
          if (!pathname.startsWith(base)) return next();
          pathname = pathname.slice(base.length);

          if (IMAGE_DIRS.some((d) => pathname.startsWith(`${d}/`))) {
            const file = path.join(contentDir, pathname);
            if (!file.startsWith(contentDir) || !fs.existsSync(file)) return next();
            res.setHeader(
              'Content-Type',
              MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
            );
            return void fs.createReadStream(file).pipe(res);
          }

          if (contentError || !content) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            return void res.end(contentError?.message ?? 'Content not loaded');
          }

          if (pathname === SEARCH_INDEX_FILE) {
            res.setHeader('Content-Type', 'application/json');
            return void res.end(buildSearchIndex(content));
          }

          // Like the build: Vite transforms the shell first, then the content goes in.
          const shell = fs.readFileSync(path.join(config.root, 'index.html'), 'utf8');
          const template = await server.transformIndexHtml(original, shell);
          const problems: MathProblem[] = [];
          const site = new Site(content, template, base, (latex, message) =>
            problems.push({ latex, message }),
          );

          const isFragment = pathname.endsWith(`/${FRAGMENT_FILE}`) || pathname === FRAGMENT_FILE;
          const slug = pathname
            .replace(new RegExp(`(^|/)(${FRAGMENT_FILE}|index\\.html)$`), '')
            .replace(/\/+$/, '');
          if (!isFragment && pathname && !pathname.endsWith('/') && !pathname.endsWith('.html')) {
            // Mirror GitHub Pages: /foo → /foo/
            if (site.route(slug)) {
              res.statusCode = 301;
              res.setHeader('Location', `${base}${slug}/`);
              return void res.end();
            }
          }
          const route = site.route(slug);
          for (const p of problems) config.logger.warn(`LaTeX error in /${slug}/: ${p.message}`);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          if (!route) {
            if (isFragment) return next();
            res.statusCode = 404;
            return void res.end(site.notFound());
          }
          res.end(isFragment ? route.fragment : route.html);
        });
      };
    },

    // --- Preview: serve dist/ the way GitHub Pages does ------------------------------------
    configurePreviewServer(server) {
      const outDir = path.resolve(config.root, config.build.outDir);
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' || !req.url) return next();
        const url = new URL(req.url, 'http://localhost');
        const pathname = decodeURIComponent(url.pathname);
        if (!pathname.startsWith(config.base)) return next();
        const file = path.join(outDir, pathname.slice(config.base.length));
        if (!file.startsWith(outDir)) return next();
        if (pathname.endsWith('/') && fs.existsSync(path.join(file, 'index.html'))) {
          req.url = `${url.pathname}index.html${url.search}`;
          return next();
        }
        if (!path.extname(pathname) && fs.existsSync(path.join(file, 'index.html'))) {
          res.statusCode = 301;
          res.setHeader('Location', `${url.pathname}/${url.search}`);
          return void res.end();
        }
        if (!fs.existsSync(file)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return void fs.createReadStream(path.join(outDir, '404.html')).pipe(res);
        }
        next();
      });
    },

    // --- Build ----------------------------------------------------------------------------
    buildStart() {
      if (config.command !== 'build') return;
      reload(false);
      if (contentError) this.error(contentError.message);
      this.addWatchFile(contentDir);
    },

    generateBundle(_options, bundle) {
      if (!content) return;
      const shell = bundle['index.html'];
      if (!shell || shell.type !== 'asset') this.error('index.html was not emitted');
      const template = String(shell.source);
      delete bundle['index.html'];

      // Every file of the build, for the service worker's list. Files emitted in this hook do
      // not show up in `bundle`, so emit() records them.
      const files = new Map<string, string | Uint8Array>();
      for (const [fileName, item] of Object.entries(bundle)) {
        files.set(fileName, item.type === 'chunk' ? item.code : item.source);
      }
      const emit = (fileName: string, source: string | Uint8Array) => {
        files.set(fileName, source);
        this.emitFile({ type: 'asset', fileName, source });
      };

      const problems: string[] = [];
      const site = new Site(content, template, config.base, (latex, message, slug) =>
        problems.push(`/${slug}/: ${message}\n      ${latex}`),
      );
      for (const [fileName, source] of site.files()) {
        emit(fileName, source);
      }
      if (problems.length) {
        this.error(new ContentError(problems.map((p) => `LaTeX error in ${p}`)).message);
      }

      emit(SEARCH_INDEX_FILE, buildSearchIndex(content));
      // Keep GitHub Pages from running Jekyll, which would hide files starting with "_".
      emit('.nojekyll', '');

      for (const dir of IMAGE_DIRS) {
        const abs = path.join(contentDir, dir);
        if (!fs.existsSync(abs)) continue;
        for (const entry of fs.readdirSync(abs, { recursive: true, withFileTypes: true })) {
          if (!entry.isFile()) continue;
          const file = path.join(entry.parentPath, entry.name);
          const fileName = path.relative(contentDir, file).split(path.sep).join('/');
          emit(fileName, fs.readFileSync(file));
        }
      }

      // Last, so that it can list every other file of the build for offline use. The files of
      // static/ are copied by Vite, outside this hook.
      if (config.publicDir && fs.existsSync(config.publicDir)) {
        for (const entry of fs.readdirSync(config.publicDir, {
          recursive: true,
          withFileTypes: true,
        })) {
          if (!entry.isFile()) continue;
          const file = path.join(entry.parentPath, entry.name);
          const fileName = path.relative(config.publicDir, file).split(path.sep).join('/');
          files.set(fileName, fs.readFileSync(file));
        }
      }
      emit(SERVICE_WORKER_FILE, serviceWorker(files));
    },
  };
}

export { ContentError };
