import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml, YAMLParseError } from 'yaml';
import type { z } from 'zod';
import {
  constantCollectionSchema,
  equationCollectionSchema,
  folderSchema,
  pageSchema,
  tableSchema,
  type Block,
  type Constant,
  type Equation,
  type Table,
} from './schema.ts';
import { slugify } from '../../src/shared/slug.ts';

export interface Page {
  /** URL path below the site base, without slashes at either end: `fysiikka/tahtitiede/kuu`. */
  slug: string;
  title: string;
  description?: string;
  /** Titles of the folders above the page, outermost first. */
  breadcrumbs: string[];
  /** Source file relative to the content directory, with forward slashes. */
  source: string;
  draft: boolean;
  blocks: Block[];
}

export interface NavFolder {
  title: string;
  slug: string;
  order?: number;
  folders: NavFolder[];
  pages: Page[];
}

export interface Content {
  pages: Page[];
  nav: NavFolder;
  tables: Map<string, Table>;
  equations: Map<string, Equation>;
  constants: Map<string, Constant>;
  /** Absolute path of the content directory. */
  root: string;
}

export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Content has ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`);
    this.name = 'ContentError';
  }
}

const YAML_EXT = /\.ya?ml$/;

function listYaml(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && YAML_EXT.test(e.name))
    .map((e) => path.join(e.parentPath, e.name));
}

const toPosix = (p: string) => p.split(path.sep).join('/');
const finnish = new Intl.Collator('fi', { numeric: true });

/** Loads, validates and cross-checks everything under `root`. Throws ContentError on problems. */
export function loadContent(root: string, { includeDrafts = false } = {}): Content {
  const problems: string[] = [];
  const rel = (file: string) => toPosix(path.relative(root, file));

  function read<S extends z.ZodType>(file: string, schema: S): z.output<S> | undefined {
    let raw: unknown;
    try {
      raw = parseYaml(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      const msg = err instanceof YAMLParseError ? err.message : String(err);
      problems.push(`${rel(file)}: invalid YAML: ${msg}`);
      return undefined;
    }
    const result = schema.safeParse(raw);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const where = issue.path.length ? issue.path.join('.') : '(root)';
        problems.push(`${rel(file)}: ${where}: ${issue.message}`);
      }
      return undefined;
    }
    return result.data;
  }

  // --- Data ----------------------------------------------------------------
  const dataDir = path.join(root, 'data');

  const tables = new Map<string, Table>();
  const tablesDir = path.join(dataDir, 'tables');
  for (const file of listYaml(tablesDir)) {
    const table = read(file, tableSchema);
    if (table) tables.set(toPosix(path.relative(tablesDir, file)).replace(YAML_EXT, ''), table);
  }

  const equations = new Map<string, Equation>();
  const equationsDir = path.join(dataDir, 'equations');
  for (const file of listYaml(equationsDir)) {
    const collection = read(file, equationCollectionSchema);
    const name = toPosix(path.relative(equationsDir, file)).replace(YAML_EXT, '');
    for (const [id, eq] of Object.entries(collection ?? {})) equations.set(`${name}#${id}`, eq);
  }

  const constants = new Map<string, Constant>();
  for (const file of listYaml(path.join(dataDir, 'constants'))) {
    for (const [id, c] of Object.entries(read(file, constantCollectionSchema) ?? {})) {
      if (constants.has(id)) problems.push(`${rel(file)}: constant "${id}" is defined twice`);
      constants.set(id, c);
    }
  }

  // --- Pages and navigation --------------------------------------------------
  const pagesDir = path.join(root, 'pages');
  const pages: Page[] = [];
  const bySlug = new Map<string, string>();

  function claimSlug(slug: string, source: string) {
    const other = bySlug.get(slug);
    if (other) problems.push(`${source}: URL /${slug}/ is already used by ${other}`);
    bySlug.set(slug, source);
  }

  function walk(dir: string, folder: NavFolder, breadcrumbs: string[]) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const metaFile = path.join(full, '_folder.yaml');
        const meta = (fs.existsSync(metaFile) && read(metaFile, folderSchema)) || {};
        const title = meta.title ?? entry.name;
        const slug = [folder.slug, slugify(entry.name)].filter(Boolean).join('/');
        const child: NavFolder = { title, slug, order: meta.order, folders: [], pages: [] };
        walk(full, child, [...breadcrumbs, title]);
        if (child.pages.length || child.folders.length) folder.folders.push(child);
      } else if (YAML_EXT.test(entry.name) && !entry.name.startsWith('_')) {
        const input = read(full, pageSchema);
        if (!input || (input.draft && !includeDrafts)) continue;
        const base = entry.name.replace(YAML_EXT, '');
        const slug = [folder.slug, slugify(base)].filter(Boolean).join('/');
        const page: Page & { order?: number } = {
          slug,
          title: input.title ?? base,
          description: input.description,
          breadcrumbs,
          source: rel(full),
          draft: input.draft ?? false,
          blocks: input.blocks,
          order: input.order,
        };
        claimSlug(slug, page.source);
        folder.pages.push(page);
        pages.push(page);
      }
    }
    const byOrder = (a: { order?: number; title: string }, b: { order?: number; title: string }) =>
      (a.order ?? Infinity) - (b.order ?? Infinity) || finnish.compare(a.title, b.title);
    folder.pages.sort(byOrder);
    folder.folders.sort(byOrder);
  }

  const nav: NavFolder = { title: 'Taulukkokirja', slug: '', folders: [], pages: [] };
  if (fs.existsSync(pagesDir)) walk(pagesDir, nav, []);

  // Site pages (content/site/*.yaml): own URL, linked from the shell, not in the subject tree.
  for (const file of listYaml(path.join(root, 'site'))) {
    const input = read(file, pageSchema);
    if (!input) continue;
    const base = path.basename(file).replace(YAML_EXT, '');
    const page: Page = {
      slug: slugify(base),
      title: input.title ?? base,
      description: input.description,
      breadcrumbs: [],
      source: rel(file),
      draft: false,
      blocks: input.blocks,
    };
    claimSlug(page.slug, page.source);
    pages.push(page);
  }

  // --- References -------------------------------------------------------------
  const content: Content = { pages, nav, tables, equations, constants, root };
  for (const page of pages) checkBlocks(page.blocks, page.source, content, problems);

  if (problems.length) throw new ContentError(problems);
  return content;
}

function checkBlocks(blocks: Block[], source: string, content: Content, problems: string[]) {
  for (const block of blocks) {
    if ('table' in block && typeof block.table === 'string' && !content.tables.has(block.table)) {
      problems.push(`${source}: unknown table "${block.table}" (data/tables/${block.table}.yaml)`);
    }
    const eqRefs =
      'equation' in block ? [block.equation] : 'equations' in block ? block.equations : [];
    for (const ref of eqRefs) {
      if (!content.equations.has(ref)) problems.push(`${source}: unknown equation "${ref}"`);
    }
    if ('constants' in block) {
      for (const id of block.constants) {
        if (!content.constants.has(id)) problems.push(`${source}: unknown constant "${id}"`);
      }
    }
    if ('image' in block) checkImage(block.image.src, source, content, problems);
    for (const text of richTextOf(block, content.tables)) {
      for (const m of text.matchAll(/!\[[^\]]*\]\(([^)\s]+)|<img\b[^>]*\bsrc="([^"]+)"/g)) {
        checkImage((m[1] ?? m[2])!, source, content, problems);
      }
      for (const m of text.matchAll(/(?<!!)\[[^\]]*\]\((\/[^)\s]*)\)/g)) {
        const slug = m[1]!.replace(/^\/|\/$/g, '').replace(/#.*$/, '');
        if (slug && !content.pages.some((p) => p.slug === slug)) {
          problems.push(`${source}: link to unknown page ${m[1]}`);
        }
      }
    }
    if ('callout' in block) checkBlocks(block.blocks, source, content, problems);
  }
}

/** Unlicensed images are expected to be missing outside the owner's machine. */
function checkImage(src: string, source: string, content: Content, problems: string[]) {
  if (!/^images(-unlicensed)?\//.test(src)) {
    problems.push(`${source}: image "${src}" must start with images/ or images-unlicensed/`);
  } else if (src.startsWith('images/') && !fs.existsSync(path.join(content.root, src))) {
    problems.push(`${source}: missing image ${src}`);
  }
}

/** Rich-text strings that may contain Markdown images. */
function richTextOf(block: Block, tables: Map<string, Table>): string[] {
  if ('text' in block) return [block.text];
  if ('table' in block) {
    return typeof block.table === 'string'
      ? tableTexts(tables.get(block.table))
      : tableTexts(block.table);
  }
  if ('image' in block) return block.image.caption ? [block.image.caption] : [];
  return [];
}

export function tableTexts(table: Table | undefined): string[] {
  if (!table) return [];
  const head = table.head ?? [];
  const headRows =
    head.length && Array.isArray(head[0])
      ? (head as Table['rows'])
      : [head as Table['rows'][number]];
  return [...headRows, ...table.rows]
    .flat()
    .map((c) => (typeof c === 'string' ? c : c.v))
    .concat(table.caption ?? [], table.notes ?? []);
}
