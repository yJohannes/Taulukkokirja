import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ContentError, loadContent } from '../build/content/load.ts';
import { Site } from '../build/site.ts';

let dir: string;

/** Creates a content directory from { 'relative/path.yaml': 'contents' }. */
function fixture(files: Record<string, string>): string {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-content-'));
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return dir;
}

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function problemsOf(root: string): string[] {
  try {
    loadContent(root);
    return [];
  } catch (err) {
    if (err instanceof ContentError) return err.problems;
    throw err;
  }
}

const TABLE = `head: [Nimi, Arvo]\nrows:\n  - [a, '$1$']\n`;

describe('loadContent', () => {
  it('builds pages, slugs and the navigation tree', () => {
    const content = loadContent(
      fixture({
        'pages/Fysiikka/_folder.yaml': 'order: 2\n',
        'pages/Matematiikka/_folder.yaml': 'order: 1\n',
        'pages/Fysiikka/Tähtitiede/Kuu.yaml': 'blocks:\n  - text: Hei\n',
        'pages/Matematiikka/Toisen asteen yhtälö.yaml': 'title: Toisen asteen yhtälö\nblocks: []\n',
        'site/Lähteet.yaml': 'blocks: []\n',
      }),
    );
    expect(content.pages.map((p) => p.slug).sort()).toEqual([
      'fysiikka/tahtitiede/kuu',
      'lahteet',
      'matematiikka/toisen-asteen-yhtalo',
    ]);
    expect(content.nav.folders.map((f) => f.title)).toEqual(['Matematiikka', 'Fysiikka']);
    const kuu = content.pages.find((p) => p.slug.endsWith('kuu'))!;
    expect(kuu.breadcrumbs).toEqual(['Fysiikka', 'Tähtitiede']);
  });

  it('resolves table references', () => {
    const content = loadContent(
      fixture({
        'data/tables/fysiikka/t.yaml': TABLE,
        'pages/F/S.yaml': 'blocks:\n  - table: fysiikka/t\n',
      }),
    );
    expect(content.tables.get('fysiikka/t')?.rows).toHaveLength(1);
  });

  it('reports every problem at once', () => {
    const problems = problemsOf(
      fixture({
        'pages/F/Missing table.yaml': 'blocks:\n  - table: nope\n',
        'pages/F/Bad block.yaml': 'blocks:\n  - paragraph: x\n',
        'pages/F/Bad yaml.yaml': 'blocks:\n  - text: a: b\n',
        'pages/F/Bad link.yaml': 'blocks:\n  - text: "[x](/ei/ole/)"\n',
        'pages/F/Bad image.yaml': 'blocks:\n  - image: { src: images/none.png }\n',
      }),
    );
    expect(problems).toHaveLength(5);
    expect(problems.join('\n')).toMatch(/unknown table "nope"/);
    expect(problems.join('\n')).toMatch(/invalid YAML/);
    expect(problems.join('\n')).toMatch(/link to unknown page \/ei\/ole\//);
    expect(problems.join('\n')).toMatch(/missing image images\/none\.png/);
  });

  it('allows missing unlicensed images', () => {
    expect(
      problemsOf(
        fixture({ 'pages/F/P.yaml': 'blocks:\n  - image: { src: images-unlicensed/x.png }\n' }),
      ),
    ).toEqual([]);
  });

  it('rejects two pages with the same URL', () => {
    const problems = problemsOf(
      fixture({ 'pages/F/Yhtälö.yaml': 'blocks: []\n', 'pages/F/Yhtalo.yaml': 'blocks: []\n' }),
    );
    expect(problems.join('\n')).toMatch(/already used/);
  });

  it('skips drafts unless asked', () => {
    const root = fixture({ 'pages/F/Kesken.yaml': 'draft: true\nblocks: []\n' });
    expect(loadContent(root).pages).toHaveLength(0);
    expect(loadContent(root, { includeDrafts: true }).pages).toHaveLength(1);
  });
});

describe('Site', () => {
  const template =
    '<title><!--ssr:title--></title><a href="/">x</a><script src="/Taulukkokirja/assets/a.js"></script><nav><!--ssr:nav--></nav><main><!--ssr:main--></main>';

  it('writes one document and one fragment per page, plus the front page and 404', () => {
    const content = loadContent(
      fixture({ 'pages/F/Kuu.yaml': 'blocks:\n  - text: "Hinta $$x$$"\n' }),
    );
    const files = new Site(content, template, '/Taulukkokirja/').files();
    expect([...files.keys()].sort()).toEqual([
      '404.html',
      'content.html',
      'f/kuu/content.html',
      'f/kuu/index.html',
      'index.html',
    ]);
    const html = files.get('f/kuu/index.html')!;
    expect(html).toContain('<title>Kuu | F | Taulukkokirja</title>');
    expect(html).toContain('href="/Taulukkokirja/"');
    expect(html).toContain('src="/Taulukkokirja/assets/a.js"'); // not prefixed twice
    expect(html).toContain('aria-current="page"');
    expect(files.get('f/kuu/content.html')).toMatch(/^<title>/);
  });
});
