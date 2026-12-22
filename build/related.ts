/**
 * "Katso myös": related pages for each page, computed at build time from the content alone.
 *
 * Each page becomes a TF-IDF vector of word stems from its title (weighted most), its section
 * and its text (tables, equations and constants included), plus the LaTeX commands in its
 * formulas (\nabla, \varepsilon …), which tell formula-only pages apart. Pages are related by
 * cosine similarity, plus a bonus for using the same tables, equations or constants.
 */
import type { Block } from './content/schema.ts';
import type { Content, Page } from './content/load.ts';
import { blockText, searchDoc } from './search.ts';

export interface RelatedOptions {
  /** Most related pages per page. */
  limit?: number;
  /** Lowest score that still counts as related. */
  minScore?: number;
}

const TITLE_WEIGHT = 4;
const SECTION_WEIGHT = 3;
const LATEX_WEIGHT = 0.5;
/** Added to the similarity per shared table, equation or constant. */
const SHARED_REF_BONUS = 0.15;
/** Finnish inflects by suffix, so a word's first letters stand in for its stem. */
const STEM_LENGTH = 6;

const STOPWORDS = new Set(
  (
    'ja tai on ei se ne että kun jos niin kuin myös sekä eli joka jotka mikä mitkä tämä nämä ' +
    'sen sitä siitä sitten kanssa mukaan ovat olla ole oli ollut voi voidaan kaikki muut ' +
    'yms esim ks noin yli alle välillä kohti avulla vain vielä aina usein the and of'
  ).split(' '),
);

/** Word stems of a text: lowercase letters only, stopwords and very short words left out. */
export function stems(text: string): string[] {
  return (text.toLowerCase().match(/\p{L}+/gu) ?? [])
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    .map((w) => w.slice(0, STEM_LENGTH));
}

/** LaTeX command names in a page's formulas, as `tex:name` terms. */
function latexTerms(page: Page, content: Content): string[] {
  const sources: string[] = [];
  const walk = (blocks: Block[]) => {
    for (const b of blocks) {
      sources.push(...blockText(b, content));
      if ('equation' in b) sources.push(content.equations.get(b.equation)?.latex ?? '');
      if ('equations' in b)
        b.equations.forEach((e) => sources.push(content.equations.get(e)?.latex ?? ''));
      if ('constants' in b)
        b.constants.forEach((c) => sources.push(content.constants.get(c)?.symbol ?? ''));
      if ('callout' in b) walk(b.blocks);
    }
  };
  walk(page.blocks);
  return sources.flatMap((s) => [...s.matchAll(/\\([a-zA-Z]{2,})/g)].map((m) => `tex:${m[1]}`));
}

/** Tables, equations and constants a page uses, as `kind:id` keys. */
function refs(blocks: Block[], into = new Set<string>()): Set<string> {
  for (const b of blocks) {
    if ('table' in b && typeof b.table === 'string') into.add(`table:${b.table}`);
    else if ('equation' in b) into.add(`eq:${b.equation}`);
    else if ('equations' in b) b.equations.forEach((e) => into.add(`eq:${e}`));
    else if ('constants' in b) b.constants.forEach((c) => into.add(`const:${c}`));
    else if ('callout' in b) refs(b.blocks, into);
  }
  return into;
}

type Vector = Map<string, number>;

function addTerms(vec: Vector, terms: string[], weight: number): void {
  for (const t of terms) vec.set(t, (vec.get(t) ?? 0) + weight);
}

function cosine(a: Vector, b: Vector): number {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [t, w] of small) dot += w * (large.get(t) ?? 0);
  return dot;
}

/** Slug → related pages, best first. Pages outside the subject tree and empty pages are left out. */
export function relatedPages(
  content: Content,
  { limit = 5, minScore = 0.15 }: RelatedOptions = {},
): Map<string, Page[]> {
  const pages = content.pages.filter(
    (p) => p.breadcrumbs.length > 0 && !p.draft && p.blocks.length > 0,
  );

  // Term frequencies, damped so long tables don't drown out the title.
  const raw = pages.map((page) => {
    const doc = searchDoc(page, content);
    const vec: Vector = new Map();
    addTerms(vec, stems(doc.title), TITLE_WEIGHT);
    addTerms(vec, stems(doc.section), SECTION_WEIGHT);
    addTerms(vec, stems(doc.text), 1);
    addTerms(vec, latexTerms(page, content), LATEX_WEIGHT);
    for (const [t, w] of vec) vec.set(t, 1 + Math.log(w));
    return vec;
  });

  const df = new Map<string, number>();
  for (const vec of raw) for (const t of vec.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const n = pages.length;

  // TF-IDF, normalised to unit length. Terms on nearly every page carry no signal.
  const vectors = raw.map((vec) => {
    const out: Vector = new Map();
    let norm = 0;
    for (const [t, tf] of vec) {
      const w = tf * Math.log(n / df.get(t)!);
      if (w <= 0) continue;
      out.set(t, w);
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [t, w] of out) out.set(t, w / norm);
    return out;
  });

  const pageRefs = pages.map((p) => refs(p.blocks));

  const result = new Map<string, Page[]>();
  pages.forEach((page, i) => {
    const scored: { page: Page; score: number }[] = [];
    pages.forEach((other, j) => {
      if (i === j) return;
      let shared = 0;
      for (const r of pageRefs[i]!) if (pageRefs[j]!.has(r)) shared++;
      const score = cosine(vectors[i]!, vectors[j]!) + shared * SHARED_REF_BONUS;
      if (score >= minScore) scored.push({ page: other, score });
    });
    scored.sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title, 'fi'));
    result.set(
      page.slug,
      scored.slice(0, limit).map((s) => s.page),
    );
  });
  return result;
}
