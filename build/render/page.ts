import type { Content, NavFolder, Page } from '../content/load.ts';
import type { Block, CalloutKind, Cell, Equation, Table } from '../content/schema.ts';
import { slugify } from '../../src/shared/slug.ts';
import { attrs, escapeHtml } from './html.ts';
import { createMarkdown, type Markdown } from './markdown.ts';
import { renderMath, type MathErrorHandler } from './math.ts';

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

  constructor(
    private readonly content: Content,
    opts: RenderOptions,
  ) {
    this.base = opts.base;
    this.onMathError = opts.onMathError;
    this.md = createMarkdown(opts);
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
</article>`;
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

  private cell(cell: Cell, tag: 'td' | 'th'): string {
    if (typeof cell === 'string')
      return `<${tag}>${this.md.inline(cell, { displayStyle: true })}</${tag}>`;
    const t = cell.head ? 'th' : tag;
    const a = attrs({
      colspan: cell.colspan,
      rowspan: cell.rowspan,
      class: cell.align ? `align-${cell.align}` : undefined,
    });
    return `<${t}${a}>${this.md.inline(cell.v, { displayStyle: true })}</${t}>`;
  }

  table(table: Table): string {
    const head = table.head ?? [];
    const headRows = (head.length && Array.isArray(head[0]) ? head : [head]) as Cell[][];
    const thead = headRows
      .filter((r) => r.length)
      .map((r) => `<tr>${r.map((c) => this.cell(c, 'th')).join('')}</tr>`);
    const tbody = table.rows.map((r) => `<tr>${r.map((c) => this.cell(c, 'td')).join('')}</tr>`);
    const caption = table.caption ? `<caption>${this.md.inline(table.caption)}</caption>` : '';
    const notes = table.notes?.length
      ? `<ul class="table-notes">${table.notes.map((n) => `<li>${this.md.inline(n)}</li>`).join('')}</ul>`
      : '';
    return `<div class="table-wrap"><table>${caption}${thead.length ? `<thead>${thead.join('')}</thead>` : ''}<tbody>${tbody.join('')}</tbody></table>${notes}</div>`;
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
