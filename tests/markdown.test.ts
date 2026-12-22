import { describe, expect, it } from 'vitest';
import { createMarkdown } from '../build/render/markdown.ts';

const errors: string[] = [];
const md = createMarkdown({ base: '/Taulukkokirja/', onMathError: (latex) => errors.push(latex) });

const latexOf = (html: string) => [...html.matchAll(/data-latex="([^"]*)"/g)].map((m) => m[1]);

describe('math in Markdown', () => {
  it('renders inline math and keeps the source', () => {
    const html = md.inline('Nopeus $v = \\frac{s}{t}$ on vakio.');
    expect(latexOf(html)).toEqual(['v = \\frac{s}{t}']);
    expect(html).toContain('class="math"');
    expect(html).toContain('class="katex"');
  });

  it('renders $$…$$ as display math', () => {
    const html = md.block('$$E = mc^2$$');
    expect(html).toContain('math math-display');
    expect(html).toContain('katex-display');
  });

  it('does not treat Markdown syntax inside math as Markdown', () => {
    const html = md.inline('$a_1 * b_2 * c$');
    expect(latexOf(html)).toEqual(['a_1 * b_2 * c']);
    expect(html).not.toContain('<em>');
  });

  it('keeps escaped dollars as text', () => {
    const html = md.inline('Hinta \\$5 ja $x$');
    expect(html).toContain('Hinta $5');
    expect(latexOf(html)).toEqual(['x']);
  });

  it('typesets table-cell math in display style but stores the original source', () => {
    const html = md.inline('$\\frac{1}{2}$', { displayStyle: true });
    expect(latexOf(html)).toEqual(['\\frac{1}{2}']);
  });

  it('switches environments that need display mode to display mode', () => {
    const html = md.inline('$\\begin{align*} a &= b \\end{align*}$');
    expect(html).toContain('math-display');
  });

  it('reports invalid LaTeX instead of throwing', () => {
    errors.length = 0;
    const html = md.inline('$\\notacommand$');
    expect(errors).toEqual(['\\notacommand']);
    expect(html).toContain('math-error');
  });
});

describe('links and images', () => {
  it('prefixes content images with the base path', () => {
    expect(md.inline('![kuva](images/a.png)')).toContain('src="/Taulukkokirja/images/a.png"');
    expect(md.inline('<img src="images-unlicensed/b.png" width="40">')).toContain(
      'src="/Taulukkokirja/images-unlicensed/b.png"',
    );
  });

  it('prefixes site links and opens external links in a new tab', () => {
    expect(md.inline('[Kuu](/fysiikka/tahtitiede/kuu/)')).toContain(
      'href="/Taulukkokirja/fysiikka/tahtitiede/kuu/"',
    );
    const ext = md.inline('[W](https://example.com)');
    expect(ext).toContain('target="_blank"');
    expect(ext).toContain('rel="noopener"');
  });
});
