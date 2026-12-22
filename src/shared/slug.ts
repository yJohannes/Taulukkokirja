/**
 * Turns a Finnish title into a URL segment: lowercase, ASCII, hyphen-separated.
 * `Toisen asteen yhtälö` → `toisen-asteen-yhtalo`.
 */
export function slugify(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // strip diacritics: ä → a, ö → o, å → a
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
