import MiniSearch from 'minisearch';
import { searchOptions, type SearchDoc } from '../src/shared/search-config.ts';
import { tableTexts, type Content, type Page } from './content/load.ts';
import type { Block } from './content/schema.ts';

/** Plain text of Markdown/LaTeX rich text: math and markup removed. */
export function plainText(text: string): string {
  return text
    .replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Raw rich text of a block (Markdown with LaTeX), including referenced data. */
export function blockText(block: Block, content: Content): string[] {
  if ('heading' in block) return [block.heading];
  if ('text' in block) return [block.text];
  if ('table' in block) {
    const table = typeof block.table === 'string' ? content.tables.get(block.table) : block.table;
    return table ? tableTexts(table) : [];
  }
  const eqRefs =
    'equation' in block ? [block.equation] : 'equations' in block ? block.equations : [];
  if (eqRefs.length) {
    return eqRefs.flatMap((ref) => {
      const eq = content.equations.get(ref);
      return eq ? [eq.name ?? '', eq.description ?? '', ...Object.values(eq.where ?? {})] : [];
    });
  }
  if ('constants' in block) {
    return block.constants.flatMap((id) => {
      const c = content.constants.get(id);
      return c ? [c.name, c.note ?? ''] : [];
    });
  }
  if ('image' in block) return [block.image.alt, block.image.caption ?? ''];
  if ('callout' in block)
    return [block.title ?? '', ...block.blocks.flatMap((b) => blockText(b, content))];
  if ('embed' in block) return [block.embed.title];
  return [];
}

export function searchDoc(page: Page, content: Content): SearchDoc {
  return {
    id: page.slug,
    title: page.title,
    section: page.breadcrumbs.join(' › '),
    text: plainText(
      [page.description ?? '', ...page.blocks.flatMap((b) => blockText(b, content))].join(' '),
    ),
  };
}

/** Serialized MiniSearch index, loaded with MiniSearch.loadJSON in the browser. */
export function buildSearchIndex(content: Content): string {
  const index = new MiniSearch<SearchDoc>(searchOptions);
  index.addAll(content.pages.map((p) => searchDoc(p, content)));
  return JSON.stringify(index);
}
