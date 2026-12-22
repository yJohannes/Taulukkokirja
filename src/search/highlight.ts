import { normalizeTerm } from '../shared/search-config.ts';

const SKIP = '.math, .katex, script, style, mark, button';

/** Folds one character the way search terms are folded, keeping string offsets aligned. */
function foldChar(ch: string): string {
  const folded = normalizeTerm(ch);
  return folded.length === 1 ? folded : ch.toLowerCase();
}

/**
 * Wraps words whose folded form is one of `terms` in <mark>. Formulas are skipped.
 * Returns the first mark, if any.
 */
export function highlightTerms(root: HTMLElement, terms: string[]): HTMLElement | null {
  const wanted = new Set(terms.map(normalizeTerm).filter(Boolean));
  if (!wanted.size) return null;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest(SKIP) || !node.nodeValue?.trim()
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  let first: HTMLElement | null = null;
  for (const node of nodes) {
    const text = node.nodeValue!;
    const folded = Array.from(text, foldChar).join('');
    const ranges: [number, number][] = [];
    for (const m of folded.matchAll(/[\p{L}\p{N}]+/gu)) {
      if (wanted.has(m[0])) ranges.push([m.index, m.index + m[0].length]);
    }
    if (!ranges.length) continue;

    // Array.from splits by code point; map code-point offsets back to UTF-16 offsets.
    const points = Array.from(text);
    const offset = (cp: number) => points.slice(0, cp).join('').length;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const [start, end] of ranges) {
      const s = offset(start);
      const e = offset(end);
      frag.append(text.slice(last, s));
      const mark = document.createElement('mark');
      mark.textContent = text.slice(s, e);
      frag.append(mark);
      first ??= mark;
      last = e;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
  return first;
}
