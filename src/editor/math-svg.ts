/**
 * LaTeX → standalone SVG with MathJax, for the formula images of the rich-text editor.
 *
 * The editor was made for a server that answers `math.svg?latex=…`; here the SVG is made in the
 * browser instead and used as a data URL. MathJax (not KaTeX, which the pages use) because an
 * <img> needs self-contained SVG paths, and because mhchem (\ce) is wanted for chemistry.
 */
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import { SVG } from '@mathjax/src/js/output/svg.js';
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import '@mathjax/src/js/input/tex/base/BaseConfiguration.js';
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js';
import '@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js';
import '@mathjax/src/js/input/tex/noundefined/NoUndefinedConfiguration.js';
import '@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import '@mathjax/src/js/input/tex/color/ColorConfiguration.js';
import '@mathjax/src/js/input/tex/cancel/CancelConfiguration.js';
import '@mathjax/src/js/input/tex/textmacros/TextMacrosConfiguration.js';
import '@mathjax/src/js/input/tex/gensymb/GensymbConfiguration.js';
import '@mathjax/src/js/input/tex/upgreek/UpgreekConfiguration.js';
import '@mathjax/src/js/input/tex/mhchem/MhchemConfiguration.js';
import { MathJaxNewcmFont } from '@mathjax/mathjax-newcm-font/js/svg.js';
import { MathJaxMhchemFontExtension } from '@mathjax/mathjax-mhchem-font-extension/js/svg.js';

// \ce arrows and bonds are drawn from this extension's glyphs.
MathJaxNewcmFont.addExtension(MathJaxMhchemFontExtension);

// Less common glyphs live in extra font files that MathJax loads on demand; let Vite split them
// into chunks and hand them over when asked for.
const fontParts = import.meta.glob(
  '/node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/*.js',
);
mathjax.asyncLoad = (name: string) => {
  const file = name
    .split('/')
    .pop()!
    .replace(/(\.js)?$/, '.js');
  const load = fontParts[`/node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/${file}`];
  return load ? load() : Promise.reject(new Error(`MathJax: unknown file ${name}`));
};

const MAX_LENGTH = 5000;

let texError: string | null = null;

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const doc = mathjax.document('', {
  InputJax: new TeX({
    packages: [
      'base',
      'ams',
      'newcommand',
      'noundefined',
      'boldsymbol',
      'color',
      'cancel',
      'textmacros',
      'gensymb',
      'upgreek',
      'mhchem',
    ],
    // Remember the error (to show an error image instead); let MathJax finish normally.
    formatError: (jax: TeX<unknown, unknown, unknown>, error: Error) => {
      texError = error.message.replace(/\n.*/s, '');
      return jax.formatError(error as never);
    },
  }),
  OutputJax: new SVG({ fontCache: 'local', fontData: MathJaxNewcmFont }),
});

export interface MathImage {
  /** data: URL of the SVG */
  src: string;
  /** CSS vertical-align that puts the formula's baseline on the text's baseline */
  verticalAlign: string;
}

const cache = new Map<string, Promise<MathImage>>();

function errorImage(message: string): MathImage {
  const text = `Virhe LaTeX-koodissa${message ? `: ${message}` : ''}`.replace(/[<&>]/g, '');
  const width = Math.min(600, 24 + text.length * 7.2);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20">` +
    `<path d="M2 17 9 3l7 14z" fill="#b3261e"/><path d="M8 7h2v5H8zm0 6h2v2H8z" fill="#fff"/>` +
    `<text x="22" y="15" fill="#b3261e" font-family="system-ui, sans-serif" font-size="13">${text}</text></svg>`;
  return { src: toDataUrl(svg), verticalAlign: '-0.3em' };
}

const toDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

async function render(latex: string): Promise<MathImage> {
  if (latex.length > MAX_LENGTH) return errorImage('liian pitkä');
  try {
    texError = null;
    const container = await doc.convertPromise(latex, { display: true });
    if (texError !== null) return errorImage(texError);
    const svgNode = adaptor.firstChild(container) as Parameters<typeof adaptor.outerHTML>[0];
    const verticalAlign = /vertical-align:\s*([^;"]+)/.exec(adaptor.outerHTML(svgNode))?.[1] ?? '';
    // Standalone documents need the namespace; MathJax only adds it for inline SVG sometimes.
    let svg = adaptor.outerHTML(svgNode);
    if (!svg.includes('xmlns='))
      svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    return { src: toDataUrl(svg), verticalAlign };
  } catch (error) {
    return errorImage(error instanceof Error ? error.message : '');
  }
}

// One formula at a time: a render can wait for a font file, and texError is shared.
let queue: Promise<unknown> = Promise.resolve();

/** Renders `latex` (cached). Never rejects: invalid LaTeX gives an error image. */
export function mathImage(latex: string): Promise<MathImage> {
  let image = cache.get(latex);
  if (!image) {
    image = queue.then(() => render(latex));
    queue = image;
    cache.set(latex, image);
  }
  return image;
}
