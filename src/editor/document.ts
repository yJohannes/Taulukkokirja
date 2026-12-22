/**
 * The editor's value is plain text with inline LaTeX between dollar signs: `Ala on $\pi r^2$.`
 * A literal dollar sign in the text is written `\$`. In the DOM, text is text nodes (newlines
 * kept, shown with white-space: pre-wrap) and each formula is an atomic "chip" element.
 */

export type Segment = { type: 'text'; text: string } | { type: 'math'; latex: string };

/** Zero-width space: keeps a caret position next to a chip. Never part of the value. */
export const CARET_STOP = '\u200B';

export function parse(value: string): Segment[] {
  const segments: Segment[] = [];
  let text = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\' && value[i + 1] === '$') {
      text += '$';
      i++;
    } else if (ch === '$') {
      const end = closingDollar(value, i + 1);
      if (end === -1) {
        text += value.slice(i);
        break;
      }
      if (text) segments.push({ type: 'text', text });
      text = '';
      segments.push({ type: 'math', latex: value.slice(i + 1, end) });
      i = end;
    } else {
      text += ch;
    }
  }
  if (text) segments.push({ type: 'text', text });
  return segments;
}

/** The next unescaped `$` (inside LaTeX, `\$` is a dollar sign, not the end). */
function closingDollar(s: string, from: number): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '$') return i;
  }
  return -1;
}

export const textToValue = (text: string) => text.replaceAll(CARET_STOP, '').replace(/\$/g, '\\$');
export const mathToValue = (latex: string) => `$${latex}$`;

// --- DOM ---------------------------------------------------------------------------------

const BLOCKS = new Set(['DIV', 'P']);

export const isChip = (node: Node | null | undefined): node is HTMLElement =>
  node instanceof HTMLElement && node.classList.contains('fe-math');

/** The LaTeX of a chip; while it is being edited, the live value of its math field. */
export function chipLatex(chip: HTMLElement): string {
  const field = chip.querySelector('math-field') as { value?: string } | null;
  return field?.value ?? chip.dataset.latex ?? '';
}

export function createChip(latex: string): HTMLElement {
  const chip = document.createElement('span');
  chip.className = 'fe-math';
  chip.contentEditable = 'false';
  chip.dataset.latex = latex;
  const math = document.createElement('math-span');
  math.textContent = latex;
  chip.append(math);
  return chip;
}

/** The value of the nodes under `parent` (an element or a cloned fragment). */
export function serialize(parent: Node): string {
  let out = '';
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += textToValue(node.textContent ?? '');
    } else if (isChip(node)) {
      out += mathToValue(chipLatex(node));
    } else if (node instanceof HTMLElement) {
      if (node.tagName === 'BR') {
        out += '\n';
      } else {
        // Blocks a browser may insert on Enter or paste.
        if (BLOCKS.has(node.tagName) && out && !out.endsWith('\n')) out += '\n';
        out += serialize(node);
      }
    }
  }
  return out;
}

export function nodesFor(segments: Segment[]): Node[] {
  return segments.map((s) =>
    s.type === 'text' ? document.createTextNode(s.text) : createChip(s.latex),
  );
}

/** Makes sure every chip has a text node on both sides, so the caret can stop there. */
export function ensureCaretStops(root: HTMLElement): void {
  for (const chip of root.querySelectorAll<HTMLElement>('.fe-math')) {
    if (chip.previousSibling?.nodeType !== Node.TEXT_NODE) chip.before(CARET_STOP);
    if (chip.nextSibling?.nodeType !== Node.TEXT_NODE) chip.after(CARET_STOP);
  }
}

// --- Caret positions as offsets in the value ------------------------------------------------

/** The caret's offset in the value, or null when the selection is not in `root`. */
export function caretOffset(root: HTMLElement): number | null {
  const selection = getSelection();
  if (!selection?.rangeCount) return null;
  const caret = selection.getRangeAt(0);
  if (!root.contains(caret.endContainer)) return null;
  const range = document.createRange();
  range.setStart(root, 0);
  range.setEnd(caret.endContainer, caret.endOffset);
  return serialize(range.cloneContents()).length;
}

/** Places the caret at an offset in the value (the end if past it). */
export function setCaretOffset(root: HTMLElement, offset: number): void {
  let seen = 0;
  const place = (node: Node, at: number) => {
    const range = document.createRange();
    range.setStart(node, at);
    range.collapse(true);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
  for (const node of root.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      for (let i = 0; i <= text.length; i++) {
        if (seen + textToValue(text.slice(0, i)).length >= offset) return place(node, i);
      }
      seen += textToValue(text).length;
    } else {
      seen += serialize(wrap(node)).length;
      if (seen >= offset) {
        const index = [...root.childNodes].indexOf(node as ChildNode);
        return place(root, index + 1);
      }
    }
  }
  place(root, root.childNodes.length);
}

/** A fragment holding a copy of `node`, to serialize a single node. */
function wrap(node: Node): DocumentFragment {
  const fragment = document.createDocumentFragment();
  fragment.append(node.cloneNode(true));
  return fragment;
}
