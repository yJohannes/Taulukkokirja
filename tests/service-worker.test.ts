import { describe, expect, it } from 'vitest';
import { serviceWorker, shouldPrecache } from '../build/service-worker.ts';

const precacheOf = (sw: string): string[] =>
  JSON.parse(sw.match(/const PRECACHE = (\[.*\]);/)![1]!);
const versionOf = (sw: string): string => sw.match(/const CACHE = '(tk-\w+)'/)![1]!;

describe('service worker', () => {
  it('stores page content, the shell and assets, but not full pages or unused fonts', () => {
    expect(shouldPrecache('fysiikka/tahtitiede/kuu/content.html')).toBe(true);
    expect(shouldPrecache('index.html')).toBe(true);
    expect(shouldPrecache('404.html')).toBe(true);
    expect(shouldPrecache('assets/index-abc.js')).toBe(true);
    expect(shouldPrecache('assets/KaTeX_Main-Regular-x.woff2')).toBe(true);
    expect(shouldPrecache('search-index.json')).toBe(true);

    expect(shouldPrecache('fysiikka/tahtitiede/kuu/index.html')).toBe(false);
    expect(shouldPrecache('assets/KaTeX_Main-Regular-x.ttf')).toBe(false);
    expect(shouldPrecache('assets/KaTeX_Main-Regular-x.woff')).toBe(false);
    expect(shouldPrecache('images/math/a.ggb')).toBe(false);
    expect(shouldPrecache('.nojekyll')).toBe(false);
    expect(shouldPrecache('sw.js')).toBe(false);
  });

  it('lists the home page by its URL and is valid JavaScript', () => {
    const sw = serviceWorker(
      new Map([
        ['index.html', '<html>'],
        ['a/index.html', '<html>'],
        ['a/content.html', '<article>'],
      ]),
    );
    expect(precacheOf(sw)).toEqual(['a/content.html', './']);
    expect(() => new Function(sw)).not.toThrow();
  });

  it('changes version when any stored file changes, and only then', () => {
    const files = new Map<string, string>([['a/content.html', 'one']]);
    const v1 = versionOf(serviceWorker(files));
    expect(versionOf(serviceWorker(new Map(files)))).toBe(v1);
    files.set('a/content.html', 'two');
    expect(versionOf(serviceWorker(files))).not.toBe(v1);
    files.set('a/content.html', 'one');
    files.set('a/index.html', 'not stored');
    expect(versionOf(serviceWorker(files))).toBe(v1);
  });
});
