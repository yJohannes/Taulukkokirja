import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ICON_DIR = path.join(path.dirname(require.resolve('bootstrap-icons/package.json')), 'icons');
const cache = new Map<string, string>();

/** A Bootstrap Icons SVG, decorative (aria-hidden), sized by CSS through the `icon` class. */
export function icon(name: string): string {
  let svg = cache.get(name);
  if (!svg) {
    const file = path.join(ICON_DIR, `${name}.svg`);
    if (!/^[a-z0-9-]+$/.test(name) || !fs.existsSync(file))
      throw new Error(`Unknown icon "${name}"`);
    svg = fs
      .readFileSync(file, 'utf8')
      .replace(/\s(width|height|class)="[^"]*"/g, '')
      // An intrinsic 1em size keeps the icon small even before (or without) CSS.
      .replace(
        '<svg',
        '<svg class="icon" width="1em" height="1em" aria-hidden="true" focusable="false"',
      )
      .trim();
    cache.set(name, svg);
  }
  return svg;
}

/** Replaces `<!--icon:name-->` placeholders with inline SVGs. */
export function inlineIcons(html: string): string {
  return html.replace(/<!--icon:([a-z0-9-]+)-->/g, (_m, name: string) => icon(name));
}
