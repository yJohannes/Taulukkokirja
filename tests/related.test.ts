import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadContent } from '../build/content/load.ts';
import { relatedPages, stems } from '../build/related.ts';
import { Site } from '../build/site.ts';

let dir: string;

function fixture(files: Record<string, string>): string {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-related-'));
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

const page = (text: string) => `blocks:\n  - text: ${JSON.stringify(text)}\n`;

const files = {
  'pages/Fysiikka/Tähtitiede/Kuu.yaml': page('Kuun rata Maan ympäri ja Kuun vaiheet.'),
  'pages/Fysiikka/Tähtitiede/Maa.yaml': page('Maan rata Auringon ympäri; Maan ja Kuun etäisyys.'),
  'pages/Matematiikka/Logaritmi.yaml': page('Logaritmin laskusäännöt: $\\log_a xy$.'),
  'pages/Matematiikka/Logaritminen derivointi.yaml': page(
    'Derivoidaan logaritmin avulla: $\\log$ ja $\\ln$.',
  ),
  'pages/Matematiikka/Tyhjä.yaml': 'blocks: []\n',
  'site/Lähteet.yaml': page('Lähteet: Kuu, Maa, logaritmi.'),
};

describe('stems', () => {
  it('lowercases, drops stopwords and short words, and cuts words to a stem', () => {
    expect(stems('Kuun ja Maan etäisyys on 384 000 km')).toEqual(['kuun', 'maan', 'etäisy']);
  });
});

describe('relatedPages', () => {
  it('relates pages on the same topic and never a page to itself', () => {
    const related = relatedPages(loadContent(fixture(files)), { minScore: 0.05 });
    const slugs = (slug: string) => related.get(slug)?.map((p) => p.slug) ?? [];
    expect(slugs('fysiikka/tahtitiede/kuu')[0]).toBe('fysiikka/tahtitiede/maa');
    expect(slugs('matematiikka/logaritmi')[0]).toBe('matematiikka/logaritminen-derivointi');
    for (const [slug, pages] of related) expect(pages.map((p) => p.slug)).not.toContain(slug);
  });

  it('leaves out empty pages and pages outside the subject tree', () => {
    const related = relatedPages(loadContent(fixture(files)), { minScore: 0 });
    const all = [...related.values()].flat().map((p) => p.slug);
    expect(related.has('matematiikka/tyhja')).toBe(false);
    expect(all).not.toContain('matematiikka/tyhja');
    expect(all).not.toContain('lahteet');
  });

  it('is rendered as a "Katso myös" list of links at the end of the page', () => {
    const site = new Site(
      loadContent(fixture(files)),
      '<main><!--ssr:main--></main>',
      '/Taulukkokirja/',
    );
    const html = site.route('fysiikka/tahtitiede/kuu')!.html;
    expect(html).toContain('Katso myös');
    expect(html).toContain('href="/Taulukkokirja/fysiikka/tahtitiede/maa/"');
  });
});
