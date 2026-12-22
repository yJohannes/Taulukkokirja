/**
 * The formula editor: Abitti's rich-text editor (vendored in static/vendor), loaded the first time
 * the editor panel opens.
 *
 * The editor shows each formula as an <img> whose LaTeX is in `alt`. It expects a server to make
 * the image (`math.svg?latex=…`); here `onLatexUpdate` renders it in the browser with MathJax
 * (./math-svg.ts) and uses a data: URL. Saved text keeps only the LaTeX: the images are made
 * again from `alt` when the editor loads, which also revives text saved by the old site.
 */
import { BASE } from '../lib/site.ts';
import { load, save } from '../lib/storage.ts';

const VENDOR = `${BASE}vendor/`;
const EDITOR_JS = `${VENDOR}rich-text-editor-8.13.0/rich-text-editor-bundle.js`;
const MATHQUILL_CSS = `${VENDOR}mathquill-0.10.12/mathquill.css`;
const STORAGE_KEY = 'editor';
/** Where the old site kept the editor's text (same origin on GitHub Pages). */
const LEGACY_KEY = 'editor-content';

interface Answer {
  answerHtml: string;
  answerText: string;
  imageCount: number;
}

interface MakeRichTextProps {
  container: HTMLElement;
  baseUrl?: string;
  initialValue?: string;
  language?: 'FI' | 'SV';
  onValueChange?: (answer: Answer) => void;
  onLatexUpdate?: (img: HTMLImageElement, latex: string) => void;
  textAreaProps?: Record<string, unknown>;
}

declare global {
  interface Window {
    makeRichText?: (props: MakeRichTextProps) => unknown;
  }
}

/** Formula images: LaTeX in alt; src empty (as saved), a math.svg address (old site) or SVG data. */
const MATH_IMAGE =
  'img[alt]:is([src=""], :not([src]), [src*="math.svg?"], [src^="data:image/svg+xml"])';

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  });
}

function loadStyle(href: string): void {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}

function savedText(): string {
  const text = load<string | null>(STORAGE_KEY, null);
  if (text !== null) return text;
  try {
    const legacy = localStorage.getItem(LEGACY_KEY);
    return legacy ? String(JSON.parse(legacy) ?? '') : '';
  } catch {
    return '';
  }
}

/** Drops the rendered formula images from the HTML to save: `alt` has the LaTeX. */
function forStorage(html: string): string {
  return html.replace(/src="data:image\/svg\+xml[^"]*"/g, 'src=""');
}

type Render = typeof import('./math-svg.ts').mathImage;

async function setImage(img: HTMLImageElement, latex: string, render: Render): Promise<void> {
  img.setAttribute('alt', latex);
  const { src, verticalAlign } = await render(latex);
  // The formula may have been edited again while this one was rendering.
  if (img.getAttribute('alt') !== latex) return;
  img.setAttribute('src', src);
  img.style.verticalAlign = verticalAlign;
}

/** Renders every formula image of saved HTML before the editor gets it. */
async function withImages(html: string, render: Render): Promise<string> {
  if (!html) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const images = [...doc.body.querySelectorAll<HTMLImageElement>(MATH_IMAGE)];
  await Promise.all(
    images.map((img) => {
      img.setAttribute('data-math-image', '');
      img.classList.add('equation');
      return setImage(img, img.getAttribute('alt') ?? '', render);
    }),
  );
  return doc.body.innerHTML;
}

let started = false;

/** Loads and mounts the editor into `container` (once). */
export async function mountEditor(container: HTMLElement): Promise<void> {
  if (started) return;
  started = true;
  container.setAttribute('aria-busy', 'true');
  try {
    loadStyle(MATHQUILL_CSS);
    const [{ mathImage }] = await Promise.all([import('./math-svg.ts'), loadScript(EDITOR_JS)]);
    const initialValue = await withImages(savedText(), mathImage);
    if (!window.makeRichText) throw new Error('makeRichText missing');
    window.makeRichText({
      container,
      language: 'FI',
      // Must be an absolute URL (the editor resolves image sources against it); only the
      // default onLatexUpdate, replaced below, would build math.svg addresses from it.
      baseUrl: location.origin,
      initialValue,
      textAreaProps: { ariaLabelledBy: 'editor-title', lang: 'fi-FI' },
      onLatexUpdate: (img, latex) => void setImage(img, latex, mathImage),
      onValueChange: ({ answerHtml }) => save(STORAGE_KEY, forStorage(answerHtml)),
    });
  } catch (error) {
    started = false;
    container.textContent = 'Editorin lataaminen epäonnistui. Yritä myöhemmin uudelleen.';
    console.error(error);
  } finally {
    container.removeAttribute('aria-busy');
  }
}
