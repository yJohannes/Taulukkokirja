/**
 * One-time conversion of the legacy HTML pages (legacy/public/pages) into the YAML content model.
 * Already run; the legacy/ folder it reads now lives only on the `legacy` branch.
 *
 *   npx tsx scripts/convert-legacy.ts [--force]
 *
 * Writes content/pages/**.yaml, content/data/tables/**.yaml and copies images to content/images.
 * Anything it cannot convert cleanly is listed at the end for manual follow-up.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import { Document, isSeq, visit } from 'yaml';
import { slugify } from '../src/shared/slug.ts';
import type { Block, CellInput } from '../build/content/schema.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const LEGACY = path.join(ROOT, 'legacy/public');
const CONTENT = path.join(ROOT, 'content');
const SKIP_DIRS = new Set(['Testit']);

const warnings: string[] = [];
let currentFile = '';
const warn = (msg: string) => warnings.push(`${currentFile}: ${msg}`);

/** Legacy page path (relative to pages/, without .html) → new slug, for rewriting links. */
const legacyPages = new Map<string, string>();

// ---------------------------------------------------------------------------
// Inline content → rich text (Markdown + $math$ + a few HTML tags)

const isElement = (n: AnyNode): n is Element =>
  n.type === 'tag' || n.type === 'script' || n.type === 'style';
const hasClass = (el: Element, cls: string) => (el.attribs.class ?? '').split(/\s+/).includes(cls);

/** LaTeX source of a .latex-container, whether or not it was pre-rendered by KaTeX. */
function latexOf($: cheerio.CheerioAPI, el: Element): string {
  const $el = $(el);
  let tex: string;
  if ($el.find('.katex').length) {
    tex =
      $el.attr('data-original-title') ||
      $el.attr('title') ||
      $el.find('annotation[encoding="application/x-tex"]').first().text();
  } else {
    tex = $el.text();
  }
  return tex.replace(/\s*\n\s*/g, ' ').trim();
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]$<]/g, (ch) => (ch === '<' ? '&lt;' : `\\${ch}`));
}

const WORDISH = /^[\p{L}\p{N}]$/u;
/** `**x**` when CommonMark will parse it, otherwise an HTML tag. */
function emphasis(inner: string, md: string, tag: string): string {
  if (!inner.trim()) return inner;
  const lead = inner.match(/^\s*/)![0];
  const trail = inner.match(/\s*$/)![0];
  const core = inner.trim();
  const ok = WORDISH.test(core[0]!) && WORDISH.test(core.at(-1)!);
  return lead + (ok ? `${md}${core}${md}` : `<${tag}>${core}</${tag}>`) + trail;
}

function imageSrc(src: string): string | undefined {
  const m = src.replace(/^\.?\//, '').match(/^(img|img-unlicensed)\/(.+)$/);
  if (!m) return undefined;
  return `${m[1] === 'img' ? 'images' : 'images-unlicensed'}/${m[2]}`;
}

/** Pixel width from an inline style; percentages are dropped (images never exceed their box). */
function pxWidth(style = ''): string | undefined {
  const m = style.match(/(?:^|;)\s*(?:max-)?width:\s*([\d.]+)px/);
  return m ? String(Math.round(Number(m[1]))) : undefined;
}

function linkHref(href: string): string | undefined {
  if (/^https?:\/\//.test(href)) return href;
  const m = href.match(/^#\/pages\/(.+)$/);
  if (!m) return undefined;
  const legacy = decodeURIComponent(m[1]!).replaceAll('_', ' ');
  const slug = legacyPages.get(legacy);
  return slug ? `/${slug}/` : undefined;
}

interface InlineOptions {
  /** Inside a table cell: block elements become <br>-separated lines. */
  cell?: boolean;
}

function inline($: cheerio.CheerioAPI, nodes: AnyNode[], opts: InlineOptions = {}): string {
  let out = '';
  for (const node of nodes) {
    if (node.type === 'text') {
      out += escapeMarkdown(node.data.replace(/\s+/g, ' '));
      continue;
    }
    if (!isElement(node)) continue;
    const el = node;
    const kids = () => inline($, el.children, opts);
    switch (el.tagName) {
      case 'span':
        if (hasClass(el, 'latex-container')) {
          const tex = latexOf($, el);
          if (tex) out += ` $${tex}$ `;
        } else if (hasClass(el, 'nbsp')) out += '&nbsp;';
        else out += kids();
        break;
      case 'b':
      case 'strong':
        out += emphasis(kids(), '**', 'b');
        break;
      case 'i':
      case 'em':
        out += emphasis(kids(), '*', 'i');
        break;
      case 'sup':
      case 'sub':
      case 's':
        out += `<${el.tagName}>${kids().trim()}</${el.tagName}>`;
        break;
      case 'br':
        out += '<br>';
        break;
      case 'wbr':
        out += '<wbr>';
        break;
      case 'a': {
        const href = linkHref(el.attribs.href ?? '');
        if (!href) warn(`dropped link to ${el.attribs.href}`);
        out += href ? `[${kids().trim()}](${href})` : kids();
        break;
      }
      case 'img': {
        const src = imageSrc(el.attribs.src ?? '');
        if (!src) {
          warn(`image with unknown path ${el.attribs.src}`);
          break;
        }
        const alt = el.attribs.alt ?? '';
        const width = el.attribs.width ?? pxWidth(el.attribs.style);
        out += width
          ? `<img src="${src}" alt="${alt}" width="${width}">`
          : `![${escapeMarkdown(alt)}](${src})`;
        break;
      }
      case 'p':
      case 'div':
        if (el.attribs.style) warn(`dropped <${el.tagName} style="${el.attribs.style}">`);
        out += opts.cell ? `<br>${kids().trim()}<br>` : ` ${kids()} `;
        break;
      case 'ul':
      case 'ol':
        out += `<${el.tagName}>${$(el)
          .children('li')
          .toArray()
          .map((li) => `<li>${inline($, li.children, opts).trim()}</li>`)
          .join('')}</${el.tagName}>`;
        break;
      case 'svg':
        out += $.html(el).replace(/\s*\n\s*/g, ' ');
        break;
      default:
        warn(`unexpected inline <${el.tagName}>, kept its text`);
        out += kids();
    }
  }
  return out;
}

/** Whitespace cleanup after joining inline pieces. */
function tidy(text: string): string {
  return text
    .replace(/[ \t]+/g, ' ')
    .replace(/(<br>\s*)+/g, '<br>')
    .replace(/^\s*(<br>\s*)*|(\s*<br>)*\s*$/g, '')
    .replace(/([$*>]) ([.,;:!?)])(?=\s|$)/g, '$1$2') // "$x$ ." → "$x$.", "**a** ," → "**a**,"
    .replace(/\( \$/g, '($')
    .trim();
}

// ---------------------------------------------------------------------------
// Tables

function cell($: cheerio.CheerioAPI, el: Element, inBody: boolean): CellInput {
  const v = tidy(inline($, el.children, { cell: true }));
  const colspan = Number(el.attribs.colspan) || undefined;
  const rowspan = Number(el.attribs.rowspan) || undefined;
  const head = inBody && el.tagName === 'th' ? true : undefined;
  if (el.attribs.style && !/min-width/.test(el.attribs.style)) {
    warn(`table cell "${v.slice(0, 30)}": dropped style "${el.attribs.style}"`);
  }
  const extra = {
    ...(colspan && colspan > 1 ? { colspan } : {}),
    ...(rowspan && rowspan > 1 ? { rowspan } : {}),
    ...(head ? { head } : {}),
  };
  return Object.keys(extra).length ? { v, ...extra } : v;
}

function table($: cheerio.CheerioAPI, el: Element) {
  const $t = $(el);
  if (el.attribs.style) warn(`table: dropped style "${el.attribs.style}"`);
  const row = (tr: Element, inBody: boolean) =>
    $(tr)
      .children('td,th')
      .toArray()
      .map((c) => cell($, c, inBody));

  let headRows = $t
    .find('> thead > tr')
    .toArray()
    .map((tr) => row(tr, false));
  const bodyTrs = $t.find('> tbody > tr, > tr').toArray();
  // No <thead>, but the first row is all <th>: treat it as the header.
  if (!headRows.length && bodyTrs.length > 1) {
    const first = $(bodyTrs[0]!).children('td,th').toArray();
    if (first.length && first.every((c) => c.tagName === 'th')) {
      headRows = [row(bodyTrs.shift()!, false)];
    }
  }
  const rows = bodyTrs.map((tr) => row(tr, true));
  const cellText = (c: CellInput) =>
    c && typeof c === 'object' ? String(c.v ?? '') : String(c ?? '');
  const emptyHead = headRows.every((r) => r.every((c) => cellText(c) === ''));
  return {
    ...(headRows.length && !emptyHead
      ? { head: headRows.length === 1 ? headRows[0] : headRows }
      : {}),
    rows,
  };
}

// ---------------------------------------------------------------------------
// Page structure → blocks

interface PageCtx {
  tableBase: string;
  tables: { id: string; data: object }[];
}

const CALLOUTS: Record<string, 'insight' | 'theorem' | 'derivation'> = {
  insight: 'insight',
  theorem: 'theorem',
  derivation: 'derivation',
};

function blocks($: cheerio.CheerioAPI, nodes: AnyNode[], ctx: PageCtx): Block[] {
  const out: Block[] = [];
  let prose: string[] = [];
  const flush = () => {
    const text = prose.filter(Boolean).join('\n\n').trim();
    if (text) out.push({ text });
    prose = [];
  };

  for (const node of nodes) {
    if (node.type === 'text') {
      if (node.data.trim()) prose.push(tidy(escapeMarkdown(node.data)));
      continue;
    }
    if (!isElement(node)) continue;
    const el = node;
    const tag = el.tagName;
    const cls = (el.attribs.class ?? '').split(/\s+/);

    if (tag === 'p') {
      const $p = $(el);
      const only = $p.children('.latex-container');
      const text = $p.clone().children('.latex-container').remove().end().text().trim();
      if (only.length === 1 && !text) prose.push(`$$${latexOf($, only[0]!)}$$`);
      else prose.push(tidy(inline($, el.children)));
    } else if (tag === 'ul' || tag === 'ol') {
      prose.push(list($, el, 0));
    } else if (tag === 'span' || tag === 'b' || tag === 'i' || tag === 'a' || tag === 'br') {
      prose.push(tidy(inline($, [el])));
    } else if (tag === 'hr' || tag === 'script' || tag === 'style') {
      // Decorative rule or nothing to keep.
    } else if (/^h[1-6]$/.test(tag)) {
      flush();
      const level = Number(tag[1]) <= 3 ? 2 : 3;
      out.push({ heading: tidy(inline($, el.children)), level: level as 2 | 3 });
    } else if (tag === 'table') {
      flush();
      const id = ctx.tables.length ? `${ctx.tableBase}-${ctx.tables.length + 1}` : ctx.tableBase;
      ctx.tables.push({ id, data: table($, el) });
      out.push({ table: id });
    } else if (tag === 'img') {
      flush();
      const src = imageSrc(el.attribs.src ?? '');
      const width = Number(pxWidth(el.attribs.style)) || undefined;
      if (src) out.push({ image: { src, alt: el.attribs.alt ?? '', ...(width ? { width } : {}) } });
      else warn(`image with unknown path ${el.attribs.src}`);
    } else if (tag === 'figure') {
      flush();
      const img = $(el).find('img').first();
      const src = imageSrc(img.attr('src') ?? '');
      const caption = $(el).find('figcaption').first();
      if (src) {
        out.push({
          image: {
            src,
            alt: img.attr('alt') ?? '',
            ...(caption.length ? { caption: tidy(inline($, caption[0]!.children)) } : {}),
          },
        });
      } else warn(`figure without a known image`);
    } else if (tag === 'iframe' || (tag === 'section' && $(el).find('iframe').length)) {
      flush();
      const frame = tag === 'iframe' ? $(el) : $(el).find('iframe').first();
      out.push({ embed: { src: frame.attr('src')!, title: 'Upotettu sivu', height: 1200 } });
    } else if (tag === 'div' && cls.some((c) => c in CALLOUTS)) {
      flush();
      const kind = CALLOUTS[cls.find((c) => c in CALLOUTS)!]!;
      out.push({ callout: kind, blocks: blocks($, el.children, ctx) });
    } else if (tag === 'div' || tag === 'section') {
      // Layout wrappers (.fit-container, .d-flex, …): keep their contents.
      if (el.attribs.style) warn(`dropped wrapper style "${el.attribs.style}"`);
      flush();
      out.push(...blocks($, el.children, ctx));
    } else {
      warn(`unexpected block <${tag}>, kept as HTML`);
      prose.push($.html(el));
    }
  }
  flush();
  return out;
}

function list($: cheerio.CheerioAPI, el: Element, depth: number): string {
  const indent = '   '.repeat(depth);
  return $(el)
    .children('li')
    .toArray()
    .map((li, i) => {
      const marker = el.tagName === 'ol' ? `${i + 1}.` : '-';
      const nested = $(li).children('ul,ol').toArray();
      const own = li.children.filter(
        (c) => !(isElement(c) && (c.tagName === 'ul' || c.tagName === 'ol')),
      );
      const sub = nested.map((n) => '\n' + list($, n, depth + 1)).join('');
      return `${indent}${marker} ${tidy(inline($, own))}${sub}`;
    })
    .join('\n');
}

// ---------------------------------------------------------------------------
// YAML output

function toYaml(data: object, { flowRows = false } = {}): string {
  const doc = new Document(data);
  if (flowRows) {
    // Table rows on one line each: [a, b, c]
    visit(doc, {
      Seq(_key, node, path) {
        const parent = path.at(-1);
        if (isSeq(parent) && node.items.length) node.flow = true;
      },
    });
  }
  // Single quotes keep LaTeX backslashes as they are (no \\frac).
  return doc.toString({
    lineWidth: 0,
    minContentWidth: 0,
    flowCollectionPadding: false,
    singleQuote: true,
  });
}

function write(file: string, text: string, force: boolean) {
  if (fs.existsSync(file) && !force) throw new Error(`${file} exists (use --force to overwrite)`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

// ---------------------------------------------------------------------------

function listHtml(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.html'))
    .map((e) => path.join(e.parentPath, e.name));
}

function main() {
  const force = process.argv.includes('--force');
  const pagesDir = path.join(LEGACY, 'pages');
  const files = listHtml(pagesDir).filter(
    (f) => !SKIP_DIRS.has(path.relative(pagesDir, f).split(path.sep)[0]!),
  );

  for (const f of files) {
    const rel = path
      .relative(pagesDir, f)
      .split(path.sep)
      .join('/')
      .replace(/\.html$/, '');
    legacyPages.set(rel, rel.split('/').map(slugify).join('/'));
  }

  let tableCount = 0;
  for (const file of files) {
    const rel = path
      .relative(pagesDir, file)
      .split(path.sep)
      .join('/')
      .replace(/\.html$/, '');
    currentFile = rel;
    const $ = cheerio.load(fs.readFileSync(file, 'utf8'), null, false);

    const h1 = $('h1').first();
    const title = h1.text().replace(/\s+/g, ' ').trim();
    $('.sticky-header, .sticky-page-header').remove();
    h1.remove();

    const ctx: PageCtx = { tableBase: legacyPages.get(rel)!, tables: [] };
    const pageBlocks = blocks($, $.root().contents().toArray(), ctx);
    const name = rel.split('/').at(-1)!;

    const page = {
      ...(title && title !== name ? { title } : {}),
      blocks: pageBlocks,
    };
    if (!pageBlocks.length) warn('page has no content');
    write(path.join(CONTENT, 'pages', `${rel}.yaml`), toYaml(page), force);
    for (const t of ctx.tables) {
      write(
        path.join(CONTENT, 'data/tables', `${t.id}.yaml`),
        toYaml(t.data, { flowRows: true }),
        force,
      );
      tableCount++;
    }
  }

  // Images: img/ → content/images/, img-unlicensed/ → content/images-unlicensed/ (if present).
  for (const [from, to] of [
    ['img', 'images'],
    ['img-unlicensed', 'images-unlicensed'],
  ] as const) {
    const src = path.join(LEGACY, from);
    if (!fs.existsSync(src)) continue;
    fs.cpSync(src, path.join(CONTENT, to), { recursive: true, force });
  }

  console.log(`Converted ${files.length} pages and ${tableCount} tables.`);
  if (warnings.length) {
    console.log(`\n${warnings.length} item(s) need a look:`);
    for (const w of warnings) console.log(`  - ${w}`);
  }
}

main();
