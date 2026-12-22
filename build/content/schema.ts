/**
 * The content model. Every YAML file under `content/` is validated against these schemas at
 * build time, so mistakes fail the build with a readable message instead of breaking a page.
 *
 * Strings described as "rich text" are inline Markdown with `$…$` (inline) and `$$…$$`
 * (display) math, plus a few HTML tags such as <sup>, <sub> and <br>.
 */
import { z } from 'zod';

const richText = z.string();

// ---------------------------------------------------------------------------
// Tables

/** A cell is rich text, or an object when it needs spans, a header role or alignment. */
export const cellSchema = z.union([
  richText,
  z.number().transform(String),
  z.null().transform(() => ''),
  z.strictObject({
    v: z.union([richText, z.number().transform(String)]).default(''),
    colspan: z.int().min(2).optional(),
    rowspan: z.int().min(2).optional(),
    /** Render as a header cell (`<th>`), for row headers in the body. */
    head: z.boolean().optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
  }),
]);
export type CellInput = z.input<typeof cellSchema>;
export type Cell = z.output<typeof cellSchema>;

const rowSchema = z.array(cellSchema);

export const tableSchema = z.strictObject({
  caption: richText.optional(),
  /**
   * Header rows. A single list of cells is one header row; a list of lists is several rows
   * (use colspan/rowspan to group columns).
   */
  head: z.union([rowSchema, z.array(rowSchema)]).optional(),
  rows: z.array(rowSchema).min(1),
  /** Notes printed under the table. */
  notes: z.array(richText).optional(),
});
export type Table = z.output<typeof tableSchema>;

// ---------------------------------------------------------------------------
// Equations and constants

export const equationSchema = z.strictObject({
  name: z.string().optional(),
  latex: z.string(),
  description: richText.optional(),
  /** Symbol → meaning, e.g. `{ "$v$": "nopeus" }`. */
  where: z.record(z.string(), richText).optional(),
});
export type Equation = z.output<typeof equationSchema>;

/** One collection file holds many equations, keyed by id. */
export const equationCollectionSchema = z.record(z.string(), equationSchema);

export const constantSchema = z.strictObject({
  name: z.string(),
  /** LaTeX symbol, e.g. `G` or `g_{\text{n}}`. */
  symbol: z.string(),
  /** LaTeX value with unit, e.g. `6{,}674\ 30 \cdot 10^{-11}\ \text{Nm}^2/\text{kg}^2`. */
  value: z.string(),
  note: richText.optional(),
});
export type Constant = z.output<typeof constantSchema>;

export const constantCollectionSchema = z.record(z.string(), constantSchema);

// ---------------------------------------------------------------------------
// Pages

const imageSchema = z.strictObject({
  /**
   * Path relative to content/: `images/…`, or `images-unlicensed/…` for pictures that may not be
   * redistributed (gitignored, so they are missing on the public site).
   */
  src: z.string(),
  alt: z.string().default(''),
  caption: richText.optional(),
  /** Display width in CSS pixels. */
  width: z.int().positive().optional(),
});
export type Image = z.output<typeof imageSchema>;

/** `ref` points to a table file: `content/data/tables/<ref>.yaml`. */
const tableRef = z.string().regex(/^[^#]+$/, 'Table reference has no #fragment');
/** `ref` points to one equation: `<collection file>#<id>`. */
const equationRef = z.string().regex(/^[^#]+#[^#]+$/, 'Use <collection>#<id>');

export type Block =
  | { heading: string; level?: 2 | 3 | 4 }
  | { text: string }
  | { table: string | Table }
  | { equation: string }
  | { equations: string[] }
  | { constants: string[] }
  | { image: Image }
  | { callout: CalloutKind; title?: string; blocks: Block[] }
  | { embed: { src: string; title: string; height?: number } };

export const calloutKinds = ['insight', 'theorem', 'derivation', 'note'] as const;
export type CalloutKind = (typeof calloutKinds)[number];

export const blockSchema: z.ZodType<Block, unknown> = z.lazy(() =>
  z.union([
    z.strictObject({
      heading: z.string(),
      level: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
    }),
    z.strictObject({ text: richText }),
    z.strictObject({ table: z.union([tableRef, tableSchema]) }),
    z.strictObject({ equation: equationRef }),
    z.strictObject({ equations: z.array(equationRef).min(1) }),
    z.strictObject({ constants: z.array(z.string()).min(1) }),
    z.strictObject({ image: imageSchema }),
    z.strictObject({
      callout: z.enum(calloutKinds),
      title: z.string().optional(),
      blocks: z.array(blockSchema).min(1),
    }),
    z.strictObject({
      embed: z.strictObject({
        src: z.url(),
        title: z.string(),
        height: z.int().positive().optional(),
      }),
    }),
  ]),
);

export const pageSchema = z.strictObject({
  /** Defaults to the file name. */
  title: z.string().optional(),
  /** One-line summary for search results and the meta description. */
  description: z.string().optional(),
  /** Sort key within the folder; pages without one come after, alphabetically. */
  order: z.number().optional(),
  /** Pages under construction are listed only in dev. */
  draft: z.boolean().optional(),
  blocks: z.array(blockSchema),
});
export type PageInput = z.output<typeof pageSchema>;

/** Optional `_folder.yaml` in a folder under content/pages. */
export const folderSchema = z.strictObject({
  title: z.string().optional(),
  order: z.number().optional(),
});
