import katex from 'katex';
import { escapeHtml } from './html.ts';

export interface MathOptions {
  /** Block-level display math (centred, on its own line). */
  display?: boolean;
  /** Inline math typeset in display style (full-size fractions), as used in table cells. */
  displayStyle?: boolean;
}

export type MathErrorHandler = (latex: string, message: string) => void;

/**
 * Renders LaTeX to KaTeX HTML at build time. The source is kept in `data-latex` so the browser
 * can copy it without shipping KaTeX.
 */
export function renderMath(latex: string, opts: MathOptions, onError?: MathErrorHandler): string {
  const source = latex.trim();
  // Environments such as align* only work in display mode, even inside a table cell.
  const display = opts.display || /\\begin\{(align|gather|equation|multline)\*?\}/.test(source);
  const tex = opts.displayStyle && !display ? `\\displaystyle ${source}` : source;
  let html: string;
  try {
    html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: true,
      strict: 'ignore',
      output: 'htmlAndMathml',
    });
  } catch (err) {
    onError?.(source, err instanceof Error ? err.message : String(err));
    html = `<code class="math-error">${escapeHtml(source)}</code>`;
  }
  const cls = display ? 'math math-display' : 'math';
  return `<span class="${cls}" data-latex="${escapeHtml(source)}">${html}</span>`;
}
