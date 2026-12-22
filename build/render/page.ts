import type { Content, NavFolder, Page } from '../content/load.ts';
import type { Block, CalloutKind, Cell, Equation, Table } from '../content/schema.ts';
import { slugify } from '../../src/shared/slug.ts';
import { attrs, escapeHtml } from './html.ts';
import { createMarkdown, type Markdown } from './markdown.ts';
import { renderMath, type MathErrorHandler } from './math.ts';
import { relatedPages } from '../related.ts';

export interface RenderOptions {
  /** Site base path with trailing slash. */
  base: string;
  onMathError?: MathErrorHandler;
}

const CALLOUT_LABELS: Record<CalloutKind, string> = {
  insight: 'Havainnollistus',
  theorem: 'Lause',
  derivation: 'Johto',
  note: 'Huomautus',
};

export const pageUrl = (base: string, slug: string) => (slug ? `${base}${slug}/` : base);

export class Renderer {
  private readonly md: Markdown;
  private readonly base: string;
  private readonly onMathError?: MathErrorHandler;
  private readonly related: Map<string, Page[]>;

  constructor(
    private readonly content: Content,
    opts: RenderOptions,
  ) {
    this.base = opts.base;
    this.onMathError = opts.onMathError;
    this.md = createMarkdown(opts);
    this.related = relatedPages(content);
  }

  /** The `<article>` shown in the main area. */
  page(page: Page): string {
    const crumbs = page.breadcrumbs.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
    return `<article class="page"${attrs({ 'data-slug': page.slug })}>
<header class="page-header">
${crumbs ? `<ol class="breadcrumbs">${crumbs}</ol>` : ''}
<div class="page-title"><h1>${escapeHtml(page.title)}</h1><button type="button" class="bookmark-toggle" aria-pressed="false" aria-label="Kirjanmerkki" title="Lisää kirjanmerkki"><span class="when-off"><!--icon:bookmark--></span><span class="when-on"><!--icon:bookmark-fill--></span></button></div>
</header>
${this.blocks(page.blocks)}
${this.seeAlso(page)}
</article>`;
  }

  /** "Katso myös": related pages, computed from the content (see build/related.ts). */
  private seeAlso(page: Page): string {
    const related = this.related.get(page.slug) ?? [];
    if (!related.length) return '';
    const items = related
      .map(
        (p) =>
          `<li><a href="${pageUrl(this.base, p.slug)}">${escapeHtml(p.title)}</a><span class="see-also-section">${escapeHtml(p.breadcrumbs.join(' › '))}</span></li>`,
      )
      .join('');
    return `<nav class="see-also" aria-labelledby="see-also-title"><h2 class="see-also-title" id="see-also-title">Katso myös</h2><ul>${items}</ul></nav>`;
  }

  blocks(blocks: Block[]): string {
    return blocks.map((b) => this.block(b)).join('\n');
  }

  private block(block: Block): string {
    if ('heading' in block) {
      const level = block.level ?? 2;
      return `<h${level} id="${slugify(block.heading)}">${this.md.inline(block.heading)}</h${level}>`;
    }
    if ('text' in block) return `<div class="prose">${this.md.block(block.text)}</div>`;
    if ('table' in block) {
      const table =
        typeof block.table === 'string' ? this.content.tables.get(block.table)! : block.table;
      return this.table(table);
    }
    if ('equation' in block) return this.equation(this.content.equations.get(block.equation)!);
    if ('equations' in block) {
      const items = block.equations.map((ref) => this.equation(this.content.equations.get(ref)!));
      return `<div class="equation-list">${items.join('')}</div>`;
    }
    if ('constants' in block) return this.constants(block.constants);
    if ('image' in block) {
      const { src, alt, caption, width } = block.image;
      const img = `<img${attrs({ src: this.base + src, alt, width, loading: 'lazy' })}>`;
      if (!caption) return `<figure class="figure">${img}</figure>`;
      return `<figure class="figure">${img}<figcaption>${this.md.inline(caption)}</figcaption></figure>`;
    }
    if ('callout' in block) {
      const title = block.title ?? CALLOUT_LABELS[block.callout];
      return `<aside class="callout callout-${block.callout}"><p class="callout-title">${escapeHtml(title)}</p>${this.blocks(block.blocks)}</aside>`;
    }
    const { src, title, height } = block.embed;
    return `<div class="embed"><iframe${attrs({ src, title, loading: 'lazy', allowfullscreen: true, style: height ? `height:${height}px` : undefined })}></iframe></div>`;
  }

  /** `col` is the cell's first grid column (rowspans and colspans accounted for). */
  private cell(cell: Cell, tag: 'td' | 'th', col: number): string {
    const obj = typeof cell === 'string' ? undefined : cell;
    const t = obj?.head ? 'th' : tag;
    const a = attrs({
      colspan: obj?.colspan,
      rowspan: obj?.rowspan,
      class: obj?.align ? `align-${obj.align}` : undefined,
      'data-col': col,
    });
    return `<${t}${a}>${this.md.inline(obj ? obj.v : (cell as string), { displayStyle: true })}</${t}>`;
  }

  private rows(rows: Cell[][], tag: 'td' | 'th'): string[] {
    return layoutRows(rows).map(
      (r) => `<tr>${r.map(({ cell, col }) => this.cell(cell, tag, col)).join('')}</tr>`,
    );
  }

  table(table: Table): string {
    const head = table.head ?? [];
    const headRows = (head.length && Array.isArray(head[0]) ? head : [head]) as Cell[][];
    const thead = this.rows(
      headRows.filter((r) => r.length),
      'th',
    );
    const tbody = this.rows(table.rows, 'td');
    const caption = table.caption ? `<caption>${this.md.inline(table.caption)}</caption>` : '';
    const notes = table.notes?.length
      ? `<ul class="table-notes">${table.notes.map((n) => `<li>${this.md.inline(n)}</li>`).join('')}</ul>`
      : '';
    return `<div class="table-block"><div class="table-wrap"><table>${caption}${thead.length ? `<thead>${thead.join('')}</thead>` : ''}<tbody>${tbody.join('')}</tbody></table>${notes}</div></div>`;
  }

  private equation(eq: Equation): string {
    const name = eq.name
      ? `<figcaption class="equation-name">${escapeHtml(eq.name)}</figcaption>`
      : '';
    const desc = eq.description
      ? `<p class="equation-desc">${this.md.inline(eq.description)}</p>`
      : '';
    const where = eq.where
      ? `<dl class="equation-where">${Object.entries(eq.where)
          .map(
            ([sym, meaning]) =>
              `<dt>${this.md.inline(sym)}</dt><dd>${this.md.inline(meaning)}</dd>`,
          )
          .join('')}</dl>`
      : '';
    return `<figure class="equation">${name}${renderMath(eq.latex, { display: true }, this.onMathError)}${desc}${where}</figure>`;
  }

  private constants(ids: string[]): string {
    const rows = ids.map((id) => {
      const c = this.content.constants.get(id)!;
      return [c.name, `$${c.symbol}$`, c.note ? `$${c.value}$ ${c.note}` : `$${c.value}$`];
    });
    return this.table({ head: ['Nimi', 'Tunnus', 'Lukuarvo ja yksikkö'], rows });
  }

  /**
   * The sidebar navigation tree. Folders are <details> so it works without JavaScript; the
   * folders containing `current` start open.
   */
  nav(current = ''): string {
    const folder = (f: NavFolder): string => {
      const pages = f.pages
        .map((p) => {
          const a = attrs({
            href: pageUrl(this.base, p.slug),
            'data-slug': p.slug,
            'aria-current': p.slug === current ? 'page' : undefined,
          });
          return `<li><a${a}>${escapeHtml(p.title)}</a></li>`;
        })
        .join('');
      const folders = f.folders
        .map((sub) => {
          const open = current.startsWith(sub.slug + '/');
          return `<li><details${attrs({ 'data-slug': sub.slug, open })}><summary>${escapeHtml(sub.title)}</summary>${folder(sub)}</details></li>`;
        })
        .join('');
      return `<ul>${pages}${folders}</ul>`;
    };
    return folder(this.content.nav);
  }

  /** Front page: a table of contents, one section per subject. */
  home(): string {
    const link = (p: Page) =>
      `<li><a href="${pageUrl(this.base, p.slug)}">${escapeHtml(p.title)}</a></li>`;
    const sections = this.content.nav.folders
      .map((subject) => {
        const groups: string[] = [];
        if (subject.pages.length) groups.push(`<ul>${subject.pages.map(link).join('')}</ul>`);
        for (const section of subject.folders) {
          const pages = allPages(section).map(link).join('');
          groups.push(
            `<div class="toc-group"><h3>${escapeHtml(section.title)}</h3><ul>${pages}</ul></div>`,
          );
        }
        return `<section class="toc-subject"><h2 id="${subject.slug}">${escapeHtml(subject.title)}</h2><div class="toc-groups">${groups.join('')}</div></section>`;
      })
      .join('');
    return `<article class="page home"${attrs({ 'data-slug': '' })}>
<header class="page-header"><div class="page-title"><h1>Taulukkokirja</h1></div>
<p class="lead">Kaavoja, taulukoita ja vakioita matematiikasta, fysiikasta ja kemiasta.</p></header>
${sections}
</article>`;
  }
}

function allPages(f: NavFolder): Page[] {
  return [...f.pages, ...f.folders.flatMap(allPages)];
}

/**
 * Places each cell on the table grid: returns every cell with the index of the first column it
 * occupies, skipping columns still covered by rowspans from rows above.
 */
export function layoutRows(rows: Cell[][]): { cell: Cell; col: number }[][] {
  const covered: number[] = []; // rows each column stays covered for, below the current one
  return rows.map((row) => {
    let col = 0;
    const placed = row.map((cell) => {
      while ((covered[col] ?? 0) > 0) col++;
      const colspan = typeof cell === 'object' ? (cell.colspan ?? 1) : 1;
      const rowspan = typeof cell === 'object' ? (cell.rowspan ?? 1) : 1;
      const at = col;
      for (let c = at; c < at + colspan; c++) covered[c] = rowspan;
      col += colspan;
      return { cell, col: at };
    });
    for (let c = 0; c < covered.length; c++) if (covered[c]! > 0) covered[c]!--;
    return placed;
  });
}
