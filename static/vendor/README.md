Third-party files served as is, loaded only when the formula editor is first opened.

- `rich-text-editor-8.13.0/`: `dist/rich-text-editor-bundle.js` from the npm package
  [rich-text-editor](https://www.npmjs.com/package/rich-text-editor) (Abitti, MIT, see LICENSE).
  Self-contained (React, jQuery and MathQuill included); defines `window.makeRichText`.
- `mathquill-0.10.12/`: `build/mathquill.css` and the Symbola woff2 font from
  [@digabi/mathquill](https://www.npmjs.com/package/@digabi/mathquill) (MPL-2.0). The
  `@font-face` was trimmed to the woff2 file.

To update, replace the files and change the version in the folder name and in `src/editor/editor.ts`.
