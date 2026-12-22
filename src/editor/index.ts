/**
 * Formula editor: text with inline formulas, edited visually (WYSIWYG) with MathLive.
 *
 * A self-contained module: it imports nothing from the rest of the site. Load it lazily
 * (`await import(...)`); it brings its own styles. Its look is set with CSS custom properties on
 * any ancestor of the host element:
 *
 *   --fe-bg, --fe-surface, --fe-text, --fe-muted, --fe-border, --fe-accent, --fe-hover,
 *   --fe-focus, --fe-selection, --fe-radius, --fe-font
 *
 * The value is plain text with LaTeX between dollar signs (`Ala on $\pi r^2$.`), `\$` for a
 * literal dollar sign.
 *
 * Formulas use the KaTeX fonts (font families KaTeX_Main etc.). Pass `loadFonts: true` unless
 * the page already has them (as a page using KaTeX does).
 */
import './editor.css';
import { FormulaEditor, type EditorOptions } from './editor.ts';

export type { EditorOptions };

export interface MountOptions extends EditorOptions {
  /** Load MathLive's copy of the KaTeX fonts. Default true. */
  loadFonts?: boolean;
}

export interface EditorHandle {
  getValue(): string;
  setValue(value: string): void;
  setShortcuts(on: boolean): void;
  focus(): void;
  destroy(): void;
}

export function mountEditor(host: HTMLElement, options: MountOptions = {}): EditorHandle {
  if (options.loadFonts ?? true) void import('mathlive/fonts.css');
  const editor = new FormulaEditor(host, options);
  return {
    getValue: () => editor.getValue(),
    setValue: (value) => editor.setValue(value),
    setShortcuts: (on) => editor.setShortcuts(on),
    focus: () => editor.focus(),
    destroy: () => editor.destroy(),
  };
}
