/**
 * Toolbar buttons. `insert` goes into the math field: `#@` is replaced by the current selection
 * and `#?` becomes a placeholder to fill in (MathLive syntax). `show` is what the button displays
 * (defaults to `insert` with the placeholders drawn as boxes).
 */
export interface PaletteItem {
  insert: string;
  title: string;
  show?: string;
}

export interface PaletteGroup {
  label: string;
  items: PaletteItem[];
}

const symbol = (insert: string, title: string): PaletteItem => ({ insert, title });

export const PALETTE: PaletteGroup[] = [
  {
    label: 'Rakenteet',
    items: [
      { insert: '\\frac{#@}{#?}', title: 'Murtoluku' },
      { insert: '#@^{#?}', title: 'Potenssi' },
      { insert: '#@_{#?}', title: 'Alaindeksi' },
      { insert: '\\sqrt{#@}', title: 'Neliöjuuri' },
      { insert: '\\sqrt[#?]{#@}', title: 'Juuri' },
      { insert: '\\left(#@\\right)', title: 'Sulut' },
      { insert: '\\left|#@\\right|', title: 'Itseisarvo' },
      { insert: '\\vec{#@}', title: 'Vektori' },
      { insert: '\\overline{#@}', title: 'Yläviiva' },
      {
        insert: '\\int_{#?}^{#?}#@\\,\\mathrm{d}x',
        title: 'Määrätty integraali',
        show: '\\int_a^b',
      },
      { insert: '\\int #@\\,\\mathrm{d}x', title: 'Integraali', show: '\\int' },
      { insert: '\\sum_{#?}^{#?}#@', title: 'Summa', show: '\\sum_{i}^{n}' },
      { insert: '\\lim_{#?\\to #?}#@', title: 'Raja-arvo', show: '\\lim_{x\\to a}' },
      { insert: '\\log_{#?}#@', title: 'Logaritmi', show: '\\log_a' },
      { insert: '\\ln #@', title: 'Luonnollinen logaritmi', show: '\\ln' },
      { insert: '\\sin #@', title: 'Sini', show: '\\sin' },
      { insert: '\\cos #@', title: 'Kosini', show: '\\cos' },
      { insert: '\\tan #@', title: 'Tangentti', show: '\\tan' },
      {
        insert: '\\begin{pmatrix}#? & #?\\\\ #? & #?\\end{pmatrix}',
        title: 'Matriisi',
        show: '\\begin{pmatrix}\\square&\\square\\\\\\square&\\square\\end{pmatrix}',
      },
      {
        insert: '\\begin{cases}#? & #?\\\\ #? & #?\\end{cases}',
        title: 'Yhtälöryhmä',
        show: '\\begin{cases}\\square\\\\\\square\\end{cases}',
      },
      { insert: '\\text{#?}', title: 'Tekstiä kaavassa', show: '\\text{abc}' },
    ],
  },
  {
    label: 'Symbolit',
    items: [
      symbol('\\pm', 'Plus-miinus'),
      symbol('\\cdot', 'Kertomerkki (piste)'),
      symbol('\\times', 'Kertomerkki (risti)'),
      symbol('\\div', 'Jakomerkki'),
      symbol('\\neq', 'Erisuuri'),
      symbol('\\approx', 'Likimain'),
      symbol('\\leq', 'Pienempi tai yhtä suuri'),
      symbol('\\geq', 'Suurempi tai yhtä suuri'),
      symbol('\\infty', 'Ääretön'),
      symbol('\\degree', 'Aste'),
      symbol('\\to', 'Nuoli'),
      symbol('\\Rightarrow', 'Seuraa'),
      symbol('\\Leftrightarrow', 'Yhtäpitävä'),
      symbol('\\in', 'Kuuluu'),
      symbol('\\notin', 'Ei kuulu'),
      symbol('\\subset', 'Osajoukko'),
      symbol('\\cup', 'Yhdiste'),
      symbol('\\cap', 'Leikkaus'),
      symbol('\\emptyset', 'Tyhjä joukko'),
      symbol('\\forall', 'Kaikille'),
      symbol('\\exists', 'On olemassa'),
      symbol('\\partial', 'Osittaisderivaatta'),
      symbol('\\nabla', 'Nabla'),
      symbol('\\mathbb{N}', 'Luonnolliset luvut'),
      symbol('\\mathbb{Z}', 'Kokonaisluvut'),
      symbol('\\mathbb{Q}', 'Rationaaliluvut'),
      symbol('\\mathbb{R}', 'Reaaliluvut'),
      symbol('\\mathbb{C}', 'Kompleksiluvut'),
    ],
  },
  {
    label: 'Kreikka',
    items: [
      ['alpha', 'alfa'],
      ['beta', 'beeta'],
      ['gamma', 'gamma'],
      ['delta', 'delta'],
      ['varepsilon', 'epsilon'],
      ['theta', 'theeta'],
      ['lambda', 'lambda'],
      ['mu', 'myy'],
      ['pi', 'pii'],
      ['rho', 'rhoo'],
      ['sigma', 'sigma'],
      ['tau', 'tau'],
      ['varphi', 'fii'],
      ['omega', 'oomega'],
      ['Gamma', 'iso gamma'],
      ['Delta', 'iso delta'],
      ['Theta', 'iso theeta'],
      ['Lambda', 'iso lambda'],
      ['Pi', 'iso pii'],
      ['Sigma', 'iso sigma'],
      ['Phi', 'iso fii'],
      ['Omega', 'iso oomega'],
    ].map(([name, title]) => symbol(`\\${name}`, title!)),
  },
];

/** What a button shows: the inserted LaTeX with placeholders drawn as boxes. */
export const shownLatex = (item: PaletteItem) =>
  item.show ?? item.insert.replaceAll('#@', '\\square').replaceAll('#?', '\\square');
