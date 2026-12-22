import MarkdownIt from 'markdown-it';
import type { StateInline } from 'markdown-it';
import { renderMath, type MathErrorHandler } from './math.ts';

export interface MarkdownOptions {
  /** Site base path with trailing slash, prepended to image paths: `/Taulukkokirja/`. */
  base: string;
  onMathError?: MathErrorHandler;
}

export interface Markdown {
  /** Paragraph-level Markdown: paragraphs, lists, etc. */
  block(text: string): string;
  /** Inline Markdown for table cells, captions and labels. */
  inline(text: string, opts?: { displayStyle?: boolean }): string;
}

/**
 * Finds `$…$` (inline) and `$$…$$` (display) math. `\$` outside math is a literal dollar sign,
 * handled by markdown-it's escape rule, which runs first.
 */
function mathRule(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  if (src.charCodeAt(pos) !== 0x24 /* $ */) return false;
  const delim = src.startsWith('$$', pos) ? '$$' : '$';
  let end = pos + delim.length;
  for (;;) {
    end = src.indexOf(delim, end);
    if (end === -1) return false;
    if (src[end - 1] !== '\\') break;
    end += 1;
  }
  const latex = src.slice(pos + delim.length, end);
  if (!latex.trim()) return false;
  if (!silent) {
    const token = state.push('math', '', 0);
    token.content = latex;
    token.markup = delim;
  }
  state.pos = end + delim.length;
  return true;
}

export function createMarkdown({ base, onMathError }: MarkdownOptions): Markdown {
  const md = new MarkdownIt({ html: true, linkify: false, typographer: false });
  md.inline.ruler.after('escape', 'math', mathRule);

  md.renderer.rules.math = (tokens, idx, _opts, env) => {
    const token = tokens[idx]!;
    const displayStyle = (env as { displayStyle?: boolean } | undefined)?.displayStyle;
    return renderMath(token.content, { display: token.markup === '$$', displayStyle }, onMathError);
  };

  // Content images are written relative to content/: images/… or images-unlicensed/…
  const defaultImage = md.renderer.rules.image!;
  md.renderer.rules.image = (tokens, idx, opts, env, self) => {
    const token = tokens[idx]!;
    const src = String(token.attrGet('src') ?? '');
    if (/^images(-unlicensed)?\//.test(src)) token.attrSet('src', base + src);
    token.attrSet('loading', 'lazy');
    return defaultImage(tokens, idx, opts, env, self);
  };

  // Raw <img src="images/…"> (used when an image needs a width) gets the base path too.
  const prefixRawImages = (html: string) =>
    html.replace(/(<img\b[^>]*\bsrc=")(images(?:-unlicensed)?\/)/g, `$1${base}$2`);
  for (const rule of ['html_inline', 'html_block'] as const) {
    md.renderer.rules[rule] = (tokens, idx) => prefixRawImages(tokens[idx]!.content);
  }

  // Site links are written from the site root (/fysiikka/…/); external links open in a new tab.
  md.renderer.rules.link_open = (tokens, idx, opts, _env, self) => {
    const token = tokens[idx]!;
    const href = String(token.attrGet('href') ?? '');
    if (href.startsWith('/')) {
      token.attrSet('href', base + href.slice(1));
    } else if (/^https?:\/\//.test(href)) {
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener');
    }
    return self.renderToken(tokens, idx, opts);
  };

  return {
    block: (text) => md.render(text, {}),
    inline: (text, opts = {}) => md.renderInline(text, { displayStyle: opts.displayStyle }),
  };
}
