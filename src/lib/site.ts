/** Site base path with trailing slash, e.g. `/Taulukkokirja/`. */
export const BASE = import.meta.env.BASE_URL;

export const pageUrl = (slug: string) => (slug ? `${BASE}${slug}/` : BASE);

/** A page as stored in bookmarks and history. */
export interface PageRef {
  slug: string;
  title: string;
  /** The folder the page is in, shown under the title. */
  section: string;
}

/** Slug of an internal page URL, or null for anything else (other sites, files, assets). */
export function slugOf(url: URL): string | null {
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return null;
  const rest = decodeURI(url.pathname.slice(BASE.length));
  if (rest === '' || rest === 'index.html') return '';
  if (!rest.endsWith('/')) return null;
  return rest.slice(0, -1);
}

/** The page currently shown, read from the rendered article. */
export function currentPage(): PageRef | null {
  const article = document.querySelector<HTMLElement>('#main > article');
  const slug = article?.dataset.slug;
  if (!article || !slug) return null;
  const crumbs = article.querySelectorAll('.breadcrumbs li');
  return {
    slug,
    title: article.querySelector('h1')?.textContent?.trim() ?? slug,
    section: crumbs[crumbs.length - 1]?.textContent?.trim() ?? '',
  };
}
