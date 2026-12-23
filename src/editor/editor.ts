import { MathfieldElement } from 'mathlive';
import undoIcon from 'bootstrap-icons/icons/arrow-counterclockwise.svg?raw';
import redoIcon from 'bootstrap-icons/icons/arrow-clockwise.svg?raw';
import copyIcon from 'bootstrap-icons/icons/clipboard.svg?raw';
import clearIcon from 'bootstrap-icons/icons/trash3.svg?raw';
import shortcutsIcon from 'bootstrap-icons/icons/magic.svg?raw';
import {
  caretOffset,
  chipLatex,
  createChip,
  ensureCaretStops,
  isChip,
  nodesFor,
  parse,
  serialize,
  setCaretOffset,
} from './document.ts';
import { PALETTE, shownLatex, type PaletteItem } from './palette.ts';
import { SelectionPainter } from './selection.ts';

// MathLive defaults this editor does not want: font loading from its own folder (fonts come
// from a stylesheet), sounds on every key press.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
MathfieldElement.keypressSound = null;
MathfieldElement.plonkSound = null;

/**
 * Styles inside each math field's shadow root, for what MathLive exposes no variable or part for:
 * - a caret from below the descenders to above the tall letters (its default is 0.76em); the negative margin keeps it from
 *   making the line taller;
 * - the formula's height from its own struts, not from a line height (MathLive's 1.2 leaves
 *   more room above the formula than below);
 * - a minimum height, so a short formula gets a comfortable box. MathLive's own stylesheet sets
 *   `min-height: auto !important` here, which a ::part() rule from outside cannot beat. The
 *   formula is centred in it (see the container part in editor.css).
 */
const fieldStyles = new CSSStyleSheet();
fieldStyles.replaceSync(`
  .ML__caret::after, .ML__text-caret::after {
    height: 1.35em; margin-top: -1.35em; bottom: -0.3em;
  }
  .ML__content .ML__latex { line-height: 0; }
  .ML__container { min-height: 2.4em !important; }
`);

/** MathLive's built-in typing shortcuts (pi → π, sqrt → √ …), read from the first field. */
let defaultShortcuts: MathfieldElement['inlineShortcuts'] | null = null;

export interface EditorOptions {
  /** Text with `$…$` formulas. */
  value?: string;
  placeholder?: string;
  /** Called after every change with the new value. */
  onChange?: (value: string) => void;
  /** Typing shortcuts in formulas (pi → π, sqrt → √ …). Default true. */
  shortcuts?: boolean;
  /** Called when the user switches the typing shortcuts on or off. */
  onShortcutsChange?: (on: boolean) => void;
}

interface Snapshot {
  value: string;
  caret: number;
}

const HISTORY_LIMIT = 200;
const HISTORY_DELAY = 500;

function iconButton(icon: string, label: string, action: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'fe-button fe-icon-button';
  button.dataset.action = action;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = icon;
  button.querySelector('svg')?.setAttribute('aria-hidden', 'true');
  return button;
}

export class FormulaEditor {
  readonly element: HTMLElement;
  private readonly content: HTMLElement;
  private readonly palette: HTMLElement;
  private readonly options: EditorOptions;
  private editing: { chip: HTMLElement; field: MathfieldElement } | null = null;
  /** The last caret position in the text, for toolbar insertions after focus has moved. */
  private lastRange: Range | null = null;
  private history: Snapshot[] = [];
  private historyIndex = -1;
  private historyTimer = 0;
  private shortcuts: boolean;
  private readonly selectionPainter: SelectionPainter;
  private readonly onSelectionChange = () => {
    this.rememberRange();
    this.selectionPainter.update();
  };

  constructor(host: HTMLElement, options: EditorOptions = {}) {
    this.options = options;
    this.shortcuts = options.shortcuts ?? true;
    this.element = document.createElement('div');
    this.element.className = 'fe';

    const toolbar = document.createElement('div');
    toolbar.className = 'fe-toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', 'Kaavatyökalut');

    const tabs = document.createElement('div');
    tabs.className = 'fe-tabs';
    tabs.setAttribute('role', 'tablist');
    PALETTE.forEach((group, i) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'fe-tab';
      tab.setAttribute('role', 'tab');
      tab.dataset.group = String(i);
      tab.textContent = group.label;
      tabs.append(tab);
    });

    const actions = document.createElement('div');
    actions.className = 'fe-actions';
    actions.append(
      iconButton(undoIcon, 'Kumoa (Ctrl+Z)', 'undo'),
      iconButton(redoIcon, 'Tee uudelleen (Ctrl+Y)', 'redo'),
      iconButton(copyIcon, 'Kopioi kaikki tekstinä', 'copy'),
      iconButton(clearIcon, 'Tyhjennä', 'clear'),
    );
    const shortcutsButton = iconButton(
      shortcutsIcon,
      'Pikakirjoitus kaavoissa (esim. pi → π, sqrt → √)',
      'shortcuts',
    );
    shortcutsButton.setAttribute('aria-pressed', String(this.shortcuts));
    actions.prepend(shortcutsButton);

    this.palette = document.createElement('div');
    this.palette.className = 'fe-palette';
    this.palette.setAttribute('role', 'tabpanel');

    toolbar.append(tabs, actions, this.palette);

    this.content = document.createElement('div');
    this.content.className = 'fe-content';
    this.content.contentEditable = 'plaintext-only';
    this.content.spellcheck = false;
    this.content.setAttribute('role', 'textbox');
    this.content.setAttribute('aria-multiline', 'true');
    this.content.setAttribute('aria-label', 'Teksti ja kaavat');
    this.content.dataset.placeholder = options.placeholder ?? '';

    const hint = document.createElement('p');
    hint.className = 'fe-hint';
    hint.textContent =
      'Uusi kaava: $ tai Ctrl+E. Kaavasta takaisin tekstiin: Enter, Esc tai nuolinäppäin.';

    // The writing area: the text, and behind it the selection marks (see selection.ts).
    const writing = document.createElement('div');
    writing.className = 'fe-writing';
    const layer = document.createElement('div');
    layer.className = 'fe-selection';
    layer.setAttribute('aria-hidden', 'true');
    writing.append(layer, this.content);
    this.selectionPainter = new SelectionPainter(this.content, layer);

    this.element.append(toolbar, writing, hint);
    host.append(this.element);

    this.showGroup(0);
    this.setValue(options.value ?? '');
    this.recordNow();
    this.listen(toolbar);
  }

  // --- Public API ------------------------------------------------------------------------

  getValue(): string {
    return serialize(this.content).replace(/\n$/, (m) =>
      this.content.lastChild?.nodeName === 'BR' ? '' : m,
    );
  }

  setValue(value: string): void {
    this.editing = null;
    this.content.replaceChildren(...nodesFor(parse(value)));
    ensureCaretStops(this.content);
    this.updateEmpty();
  }

  /** Switches the typing shortcuts in formulas on or off (also in the formula being edited). */
  setShortcuts(on: boolean): void {
    this.shortcuts = on;
    this.element
      .querySelector('[data-action="shortcuts"]')
      ?.setAttribute('aria-pressed', String(on));
    if (this.editing) this.applyShortcuts(this.editing.field);
  }

  private applyShortcuts(field: MathfieldElement): void {
    defaultShortcuts ??= field.inlineShortcuts;
    field.inlineShortcuts = this.shortcuts ? defaultShortcuts : {};
  }

  focus(): void {
    this.content.focus();
  }

  destroy(): void {
    document.removeEventListener('selectionchange', this.onSelectionChange);
    this.element.remove();
  }

  // --- Events ----------------------------------------------------------------------------

  private listen(toolbar: HTMLElement): void {
    // Keep the focus (and the math field open) when using the toolbar.
    toolbar.addEventListener('mousedown', (e) => {
      if ((e.target as Element).closest('button')) e.preventDefault();
    });
    toolbar.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!button) return;
      if (button.dataset.group) this.showGroup(Number(button.dataset.group));
      else if (button.dataset.insert) this.insertMath(button.dataset.insert);
      else if (button.dataset.action) this.runAction(button.dataset.action, button);
    });

    const c = this.content;
    c.addEventListener('keydown', (e) => this.onKeyDown(e));
    c.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
        e.preventDefault();
        this.step(e.inputType === 'historyUndo' ? -1 : 1);
      }
    });
    c.addEventListener('input', () => this.changed());
    c.addEventListener('scroll', () => this.selectionPainter.update(), { passive: true });
    new ResizeObserver(() => this.selectionPainter.update()).observe(c);
    c.addEventListener('click', (e) => {
      const chip = (e.target as Element).closest<HTMLElement>('.fe-math');
      if (chip && chip !== this.editing?.chip) this.openChip(chip, 'end');
    });
    c.addEventListener('paste', (e) => {
      e.preventDefault();
      this.insertText(e.clipboardData?.getData('text/plain') ?? '');
    });
    c.addEventListener('copy', (e) => this.copySelection(e, false));
    c.addEventListener('cut', (e) => this.copySelection(e, true));
    document.addEventListener('selectionchange', this.onSelectionChange);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.target !== this.content) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if ((e.key === '$' && !mod) || (mod && (key === 'e' || key === 'm'))) {
      e.preventDefault();
      this.openNew();
    } else if (mod && key === 'z') {
      e.preventDefault();
      this.step(e.shiftKey ? 1 : -1);
    } else if (mod && key === 'y') {
      e.preventDefault();
      this.step(1);
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.shiftKey && !mod) {
      const chip = this.chipBeside(e.key === 'ArrowRight' ? 'after' : 'before');
      if (chip) {
        e.preventDefault();
        this.openChip(chip, e.key === 'ArrowRight' ? 'start' : 'end');
      }
    }
  }

  private runAction(action: string, button: HTMLButtonElement): void {
    if (action === 'undo') this.step(-1);
    else if (action === 'redo') this.step(1);
    else if (action === 'shortcuts') {
      this.setShortcuts(!this.shortcuts);
      this.options.onShortcutsChange?.(this.shortcuts);
    } else if (action === 'clear') {
      this.flushHistory();
      this.setValue('');
      this.changed(true);
      this.focus();
    } else if (action === 'copy') {
      void navigator.clipboard.writeText(this.getValue()).then(() => {
        button.classList.add('is-done');
        setTimeout(() => button.classList.remove('is-done'), 1200);
      });
    }
  }

  private showGroup(index: number): void {
    const group = PALETTE[index];
    if (!group) return;
    this.element.querySelectorAll<HTMLElement>('.fe-tab').forEach((tab) => {
      tab.setAttribute('aria-selected', String(tab.dataset.group === String(index)));
    });
    this.palette.replaceChildren(...group.items.map((item) => this.paletteButton(item)));
  }

  private paletteButton(item: PaletteItem): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'fe-button fe-symbol';
    button.dataset.insert = item.insert;
    button.title = item.title;
    button.setAttribute('aria-label', item.title);
    const math = document.createElement('math-span');
    math.textContent = shownLatex(item);
    button.append(math);
    return button;
  }

  // --- Text ------------------------------------------------------------------------------

  private rememberRange(): void {
    const selection = getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (this.content.contains(range.startContainer) && !this.editing) {
      this.lastRange = range.cloneRange();
    }
  }

  /** The caret range in the text: the live one, the last one, or the end of the text. */
  private textRange(): Range {
    const selection = getSelection();
    if (selection?.rangeCount) {
      const range = selection.getRangeAt(0);
      if (this.content.contains(range.startContainer)) return range;
    }
    if (this.lastRange && this.content.contains(this.lastRange.startContainer)) {
      return this.lastRange;
    }
    const range = document.createRange();
    range.selectNodeContents(this.content);
    range.collapse(false);
    return range;
  }

  private placeCaret(node: Node, where: 'before' | 'after'): void {
    const range = document.createRange();
    if (where === 'before') range.setStartBefore(node);
    else range.setStartAfter(node);
    range.collapse(true);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  /** The chip right after (or before) a collapsed caret, if any. Skips caret-stop characters. */
  private chipBeside(side: 'before' | 'after'): HTMLElement | null {
    const selection = getSelection();
    if (!selection?.rangeCount || !selection.isCollapsed) return null;
    const { startContainer: node, startOffset: offset } = selection.getRangeAt(0);
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      const rest = side === 'after' ? text.slice(offset) : text.slice(0, offset);
      if (rest.replaceAll('\u200B', '') !== '') return null;
      const sibling = side === 'after' ? node.nextSibling : node.previousSibling;
      return isChip(sibling) ? sibling : null;
    }
    const sibling = node.childNodes[side === 'after' ? offset : offset - 1];
    return isChip(sibling) ? sibling : null;
  }

  private insertText(text: string): void {
    if (!text) return;
    this.flushHistory();
    const range = this.textRange();
    range.deleteContents();
    const nodes = nodesFor(parse(text));
    const fragment = document.createDocumentFragment();
    fragment.append(...nodes);
    range.insertNode(fragment);
    const last = nodes.at(-1);
    ensureCaretStops(this.content);
    if (last) this.placeCaret(last, 'after');
    this.content.normalize();
    this.changed(true);
  }

  private copySelection(e: ClipboardEvent, cut: boolean): void {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    e.preventDefault();
    e.clipboardData?.setData('text/plain', serialize(range.cloneContents()));
    if (cut) {
      this.flushHistory();
      range.deleteContents();
      this.changed(true);
    }
  }

  private updateEmpty(): void {
    const empty = serialize(this.content) === '' && !this.content.querySelector('.fe-math');
    this.content.classList.toggle('is-empty', empty);
  }

  // --- Formulas --------------------------------------------------------------------------

  /** Starts a new formula at the caret; selected text becomes its LaTeX. */
  private openNew(initial = ''): MathfieldElement {
    this.flushHistory();
    const range = this.textRange();
    const selected = range.toString().replaceAll('\u200B', '');
    range.deleteContents();
    const chip = createChip('');
    range.insertNode(chip);
    ensureCaretStops(this.content);
    return this.openChip(chip, 'end', initial || selected);
  }

  private openChip(chip: HTMLElement, at: 'start' | 'end', latex?: string): MathfieldElement {
    if (this.editing) this.commit('after', false);
    const value = latex ?? chipLatex(chip);
    const field = new MathfieldElement();
    field.setAttribute('aria-label', 'Kaava');
    chip.classList.add('is-editing');
    chip.replaceChildren(field);
    // Options only after the field is in the document (MathLive requires it for some).
    field.smartMode = false;
    field.popoverPolicy = 'auto';
    field.menuItems = [];
    field.mathVirtualKeyboardPolicy = 'auto';
    this.applyShortcuts(field);
    if (field.shadowRoot) {
      field.shadowRoot.adoptedStyleSheets = [...field.shadowRoot.adoptedStyleSheets, fieldStyles];
    }
    field.value = value;
    this.editing = { chip, field };

    field.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        this.commit('after');
      }
    });
    field.addEventListener('move-out', (e) => {
      e.preventDefault();
      const direction = (e as CustomEvent<{ direction: string }>).detail.direction;
      this.commit(direction === 'backward' || direction === 'upward' ? 'before' : 'after');
    });
    field.addEventListener('input', () => this.emitChange());
    field.addEventListener('focusout', () => {
      // Clicks on the toolbar keep the focus; anything else closes the formula.
      setTimeout(() => {
        if (
          this.editing?.field === field &&
          !field.contains(document.activeElement) &&
          document.activeElement !== field
        ) {
          this.commit('after', false);
        }
      });
    });

    field.focus();
    field.position = at === 'start' ? 0 : field.lastOffset;
    return field;
  }

  /** Turns the formula being edited back into a chip (or removes it if empty). */
  private commit(where: 'before' | 'after', focusText = true): void {
    if (!this.editing) return;
    const { chip, field } = this.editing;
    this.editing = null;
    const latex = field.value.trim();
    let anchor: Node;
    if (latex) {
      anchor = createChip(latex);
      chip.replaceWith(anchor);
    } else {
      anchor = chip.previousSibling ?? chip.nextSibling ?? this.content;
      chip.remove();
      if (anchor === this.content) where = 'after';
    }
    ensureCaretStops(this.content);
    if (focusText) {
      this.content.focus();
      if (anchor === this.content) setCaretOffset(this.content, Infinity);
      else this.placeCaret(anchor, latex ? where : 'after');
    }
    this.changed(true);
  }

  private insertMath(template: string): void {
    const field = this.editing?.field ?? this.openNew();
    field.insert(template, { selectionMode: 'placeholder', format: 'latex' });
    field.focus();
    this.emitChange();
  }

  // --- Changes and history ---------------------------------------------------------------

  private emitChange(): void {
    this.options.onChange?.(this.getValue());
  }

  private changed(immediate = false): void {
    this.updateEmpty();
    this.emitChange();
    if (immediate) this.recordNow();
    else {
      clearTimeout(this.historyTimer);
      this.historyTimer = window.setTimeout(() => this.recordNow(), HISTORY_DELAY);
    }
  }

  /** Records a pending change before a structural edit, so it can be undone separately. */
  private flushHistory(): void {
    if (this.historyTimer) this.recordNow();
  }

  private recordNow(): void {
    clearTimeout(this.historyTimer);
    this.historyTimer = 0;
    const value = this.getValue();
    if (this.history[this.historyIndex]?.value === value) return;
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push({ value, caret: caretOffset(this.content) ?? value.length });
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.historyIndex = this.history.length - 1;
  }

  private step(direction: -1 | 1): void {
    if (this.editing) this.commit('after');
    this.flushHistory();
    const snapshot = this.history[this.historyIndex + direction];
    if (!snapshot) return;
    this.historyIndex += direction;
    this.setValue(snapshot.value);
    this.content.focus();
    setCaretOffset(this.content, snapshot.caret);
    this.emitChange();
  }
}
