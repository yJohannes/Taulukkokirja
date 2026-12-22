import type { Options } from 'minisearch';

/** A page in the search index. Built at build time, loaded lazily in the browser. */
export interface SearchDoc {
  /** Page slug. */
  id: string;
  title: string;
  /** Breadcrumb trail, e.g. `Fysiikka › Tähtitiede`. */
  section: string;
  text: string;
}

/** Folds case and diacritics so that `yhtalo` finds `yhtälö`. */
export function normalizeTerm(term: string): string {
  return term
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Shared by the index builder and the browser: both must use identical options. */
export const searchOptions: Options<SearchDoc> = {
  fields: ['title', 'section', 'text'],
  storeFields: ['title', 'section'],
  processTerm: normalizeTerm,
  searchOptions: {
    boost: { title: 4, section: 2 },
    prefix: true,
    fuzzy: 0.15,
    combineWith: 'AND',
  },
};
