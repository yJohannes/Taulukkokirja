import { describe, expect, it } from 'vitest';
import { slugify } from '../src/shared/slug.ts';
import { normalizeTerm } from '../src/shared/search-config.ts';

describe('slugify', () => {
  it.each([
    ['Toisen asteen yhtälö', 'toisen-asteen-yhtalo'],
    ['Atomi-, säteily- ja ydinfysiikka', 'atomi-sateily-ja-ydinfysiikka'],
    ['Aikavakio (lämpömittari)', 'aikavakio-lampomittari'],
    ['Lukujen 1–999 alkutekijät', 'lukujen-1-999-alkutekijat'],
    ['Ångström', 'angstrom'],
    ['  --Reunat--  ', 'reunat'],
  ])('%s → %s', (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it('treats composed and decomposed ä the same', () => {
    expect(slugify('yhta\u0308lo\u0308')).toBe(slugify('yhtälö'));
  });
});

describe('normalizeTerm', () => {
  it('folds case and diacritics', () => {
    expect(normalizeTerm('Yhtälö')).toBe('yhtalo');
  });
});
