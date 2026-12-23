import { isChip } from './document.ts';

/**
 * Draws the text selection in the style of code editors, instead of the browser's highlight
 * (made transparent in editor.css), which leaves out formulas and barely shows empty lines:
 * - selected text and formulas get square blocks that fill their line from top to bottom,
 *   with lines meeting exactly, so there are no gaps or overlaps;
 * - each selected line break gets a block at the end of its line, so a selected empty line
 *   shows as selected too.
 * The blocks are drawn in `layer`, which sits behind the text and covers the writing area.
 */
export class SelectionPainter {
  constructor(
    private readonly content: HTMLElement,
    private readonly layer: HTMLElement,
  ) {}

  update(): void {
    const range = this.range();
    this.layer.replaceChildren(...(range ? this.blocks(range) : []));
  }

  /** The selection, when it is a non-empty range in the text (not inside a formula field). */
  private range(): Range | null {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const inside = (node: Node) => node === this.content || this.content.contains(node);
    return inside(range.startContainer) && inside(range.endContainer) ? range : null;
  }

  private blocks(range: Range): HTMLElement[] {
    const style = getComputedStyle(this.content);
    const fontSize = parseFloat(style.fontSize);
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.5;
    const breakWidth = fontSize * 0.5;

    // The selected pieces, each with the part of the line it needs (text: a line height
    // around it; a formula: its own height, which can make its line taller).
    const pieces: Piece[] = [];
    const text = (rect: DOMRect, left: number, right: number) => {
      const middle = rect.top + rect.height / 2;
      pieces.push({ left, right, top: middle - lineHeight / 2, bottom: middle + lineHeight / 2 });
    };

    for (const node of this.nodesIn(range)) {
      if (isChip(node)) {
        if (node.classList.contains('is-editing')) continue;
        const rect = node.getBoundingClientRect();
        const chipStyle = getComputedStyle(node);
        const middle = rect.top + rect.height / 2;
        pieces.push({
          // With its margins, so that it joins the text on both sides.
          left: rect.left - parseFloat(chipStyle.marginLeft),
          right: rect.right + parseFloat(chipStyle.marginRight),
          top: Math.min(rect.top, middle - lineHeight / 2),
          bottom: Math.max(rect.bottom, middle + lineHeight / 2),
        });
      } else if (node instanceof Text) {
        const data = node.data;
        const start = node === range.startContainer ? range.startOffset : 0;
        const end = node === range.endContainer ? range.endOffset : data.length;
        // Runs of text between line breaks, then the breaks themselves.
        let from = start;
        for (let i = start; i <= end; i++) {
          if (i < end && data[i] !== '\n') continue;
          if (i > from) {
            for (const rect of rectsOf(node, from, i)) {
              if (rect.width) text(rect, rect.left, rect.right);
            }
          }
          if (i < end) {
            const rect = rectsOf(node, i, i + 1)[0];
            if (rect) text(rect, rect.left, rect.left + breakWidth);
          }
          from = i + 1;
        }
      } else if (node.nodeName === 'BR') {
        const rect = (node as Element).getBoundingClientRect();
        if (rect.height) text(rect, rect.left, rect.left + breakWidth);
      }
    }

    const origin = this.layer.getBoundingClientRect();
    return lines(pieces).flatMap((line) =>
      line.pieces.map((piece) => {
        const block = document.createElement('div');
        block.className = 'fe-selection-block';
        // Rounded edge by edge, so that neighbouring blocks meet without a gap or overlap.
        const left = Math.round(piece.left - origin.left);
        const top = Math.round(line.top - origin.top);
        block.style.left = `${left}px`;
        block.style.top = `${top}px`;
        block.style.width = `${Math.round(piece.right - origin.left) - left}px`;
        block.style.height = `${Math.round(line.bottom - origin.top) - top}px`;
        return block;
      }),
    );
  }

  /** The text nodes, formulas and `<br>`s the range touches. */
  private *nodesIn(range: Range): Generator<Node> {
    const walker = document.createTreeWalker(
      this.content,
      NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
      // A formula is one piece: its insides are not text.
      {
        acceptNode: (node) =>
          isChip(node.parentElement?.closest('.fe-math'))
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT,
      },
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (range.intersectsNode(node)) yield node;
    }
  }
}

interface Piece {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Line {
  top: number;
  bottom: number;
  pieces: Piece[];
}

/**
 * Groups pieces into visual lines and gives each line one top and bottom. A selection covers
 * consecutive lines, so where two lines leave a gap or overlap, they meet halfway.
 */
function lines(pieces: Piece[]): Line[] {
  const result: Line[] = [];
  for (const piece of [...pieces].sort((a, b) => a.top + a.bottom - (b.top + b.bottom))) {
    const line = result.at(-1);
    // Pieces on one line share most of their height; on consecutive lines, at most a sliver.
    const shared = line ? Math.min(line.bottom, piece.bottom) - Math.max(line.top, piece.top) : 0;
    if (line && shared > (piece.bottom - piece.top) / 2) {
      line.top = Math.min(line.top, piece.top);
      line.bottom = Math.max(line.bottom, piece.bottom);
      line.pieces.push(piece);
    } else {
      result.push({ top: piece.top, bottom: piece.bottom, pieces: [piece] });
    }
  }
  // Side by side on a line, pieces that nearly touch (layout rounds to fractions of a pixel)
  // are made to meet exactly.
  for (const line of result) {
    line.pieces.sort((a, b) => a.left - b.left);
    for (let i = 1; i < line.pieces.length; i++) {
      const before = line.pieces[i - 1]!;
      const piece = line.pieces[i]!;
      if (Math.abs(piece.left - before.right) < 2) piece.left = before.right;
    }
  }
  for (let i = 1; i < result.length; i++) {
    const above = result[i - 1]!;
    const below = result[i]!;
    const middle = (above.bottom + below.top) / 2;
    above.bottom = middle;
    below.top = middle;
  }
  return result;
}

/** The boxes of a stretch of a text node, one per line it is on. */
function rectsOf(node: Text, start: number, end: number): DOMRect[] {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return [...range.getClientRects()];
}
