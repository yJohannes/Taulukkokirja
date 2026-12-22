import type { Content, Page } from './content/load.ts';
import { escapeHtml } from './render/html.ts';
import { inlineIcons } from './render/icons.ts';

import { Renderer } from './render/page.ts';

export const SITE_NAME = 'Taulukkokirja';
const DEFAULT_DESCRIPTION =
  'Kaavoja, taulukoita ja vakioita matematiikasta, fysiikasta ja kemiasta.';

/** File name of the content-only fragment next to each page's index.html. */
export const FRAGMENT_FILE = 'content.html';

/** Called for LaTeX that KaTeX cannot render, with the slug of the page being rendered. */
export type SiteMathErrorHandler = (latex: string, message: string, slug: string) => void;

export interface Route {
  /** Full HTML document. */
  html: string;
  /** `<title>` plus the `<article>`, fetched by the client when navigating. */
  fragment: string;
}

export function documentTitle(page?: Page): string {
  if (!page) return SITE_NAME;
  return [page.title, page.breadcrumbs.at(-1), SITE_NAME].filter(Boolean).join(' | ');
}

/**
 * Turns content into HTML documents using the app shell (index.html) as template. The template
 * has the placeholders <!--ssr:title-->, <!--ssr:description-->, <!--ssr:nav--> and <!--ssr:main-->.
 */
export class Site {
  readonly renderer: Renderer;
  private readonly bySlug: Map<string, Page>;
  private readonly template: string;
  private currentSlug = '';

  constructor(
    readonly content: Content,
    template: string,
    base: string,
    onMathError?: SiteMathErrorHandler,
  ) {
    this.renderer = new Renderer(content, {
      base,
      onMathError: (latex, message) => onMathError?.(latex, message, this.currentSlug),
    });
    this.bySlug = new Map(content.pages.map((p) => [p.slug, p]));
    // Root-relative links in the shell (href="/lahteet/") get the base path, except URLs Vite
    // has already prefixed.
    const unprefixed = new RegExp(`((?:href|src)=")/(?!/|${escapeRegExp(base.slice(1))})`, 'g');
    this.template = inlineIcons(template.replace(unprefixed, `$1${base}`));
  }

  /** Slug without slashes; '' is the front page. Undefined if there is no such page. */
  route(slug: string): Route | undefined {
    const page = this.bySlug.get(slug);
    if (slug && !page) return undefined;
    this.currentSlug = slug;
    const title = documentTitle(page);
    const main = page ? this.renderer.page(page) : this.renderer.home();
    return {
      html: this.fill({
        title,
        description: page?.description,
        nav: this.renderer.nav(slug),
        main,
      }),
      fragment: `<title>${escapeHtml(title)}</title>\n${inlineIcons(main)}`,
    };
  }

  notFound(): string {
    const main = `<article class="page not-found" data-slug=""><header class="page-header"><div class="page-title"><h1>Sivua ei löytynyt</h1></div></header>
<div class="prose"><p>Etsimääsi sivua ei ole, tai se on siirtynyt. Kokeile hakua tai valitse sivu valikosta.</p></div></article>`;
    return this.fill({ title: `Sivua ei löytynyt | ${SITE_NAME}`, nav: this.renderer.nav(), main });
  }

  /** Every output file: path relative to the output directory → contents. */
  files(): Map<string, string> {
    const files = new Map<string, string>();
    for (const slug of ['', ...this.bySlug.keys()]) {
      const route = this.route(slug)!;
      const dir = slug ? `${slug}/` : '';
      files.set(`${dir}index.html`, route.html);
      files.set(`${dir}${FRAGMENT_FILE}`, route.fragment);
    }
    files.set('404.html', this.notFound());
    return files;
  }

  private fill(v: { title: string; description?: string; nav: string; main: string }): string {
    const values: Record<string, string> = {
      title: escapeHtml(v.title),
      description: escapeHtml(v.description ?? DEFAULT_DESCRIPTION),
      nav: v.nav,
      main: inlineIcons(v.main),
    };
    // A replacer function, so `$` in the content is never treated as a replacement pattern.
    return this.template.replace(/<!--ssr:(\w+)-->/g, (match, key: string) => values[key] ?? match);
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
