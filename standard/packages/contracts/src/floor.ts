/**
 * The Floor Plan v2 write formats (port plan `docs/architecture/floorplan-v2-port.md`, WP0, 2026-12-21).
 *
 * Agents keep driving the Floor Plan from outside (`POST .../status/write`). Three new ops carry the data the
 * prototype staged by hand, and one file in the game repo carries the game's look:
 *
 *  - `setStructure` (`pof.floor-structure/1`): the areas a game's plan draws, their group, lot, size, symbol and
 *    honesty state. Poof derives a default from the game's data; this op overrides it and records who and why.
 *  - `setLore` (`pof.lore/1`): the story world's coverage (characters, places, timeline, factions, threads, gaps), the
 *    shape of the prototype's `data/lore.json`. The offline lore script becomes the agent's recipe (owner decision 5).
 *  - `setSurvey` (`pof.survey/1`): top-down map captures of zones and arenas with their bounds in metres.
 *  - `pof.theme.json` (`pof.theme/1`): the game's layer-1 tokens over the universal theme, and its symbol art set
 *    (owner decision 8: in the game repo beside `pof.game.json`).
 *
 * Optional keys are OMITTED, never `null` (`common.ts`); an unmeasured value is absent, never `0`.
 */
import { z } from 'zod';
import { IsoTime, RelPath, addDuplicateIssues, runParse, type ParseResult } from './common.ts';
import { LoreSchema } from './floorLore.ts';

export * from './floorLore.ts';

export const FLOOR_STRUCTURE_FORMAT = 'pof.floor-structure/1' as const;
export const LORE_FORMAT = 'pof.lore/1' as const;
export const SURVEY_FORMAT = 'pof.survey/1' as const;
export const THEME_FORMAT = 'pof.theme/1' as const;

/** The status-write ops these formats ride on, with the format id each one's payload is. */
export const FLOOR_WRITE_OPS = {
  setStructure: FLOOR_STRUCTURE_FORMAT,
  setLore: LORE_FORMAT,
  setSurvey: SURVEY_FORMAT,
} as const;
export type FloorWriteOp = keyof typeof FLOOR_WRITE_OPS;

const Text = (max: number) => z.string().min(1).max(max);
/** An area or group id: lowercase letters, digits and `-` (the prototype's node ids: `boss-arenas`, `llm-cost`). */
export const FloorId = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/, 'must be a lowercase id: letters, digits and "-", starting with a letter');
/** Who wrote it: an agent name or "you" for the owner (the status door's `by`). */
const By = Text(80);

/* ------------------------------------------------------------ structure */

/**
 * The honesty of an area, which the page must show (prototype `data/SCHEMA.md`): `measured` a real count exists;
 * `partial` something real, not what the name promises; `decision-only` decided, nothing counted; `no-source`
 * nothing measures it; `not-in-genre` deliberately absent; `proposed` an area nobody has started (no number).
 */
export const AREA_STATES = ['measured', 'partial', 'decision-only', 'no-source', 'not-in-genre', 'proposed'] as const;
export const AreaStateSchema = z.enum(AREA_STATES);
export type AreaState = z.infer<typeof AreaStateSchema>;

export const AREA_SIZES = ['S', 'M', 'L'] as const;
export const AreaSizeSchema = z.enum(AREA_SIZES);
export type AreaSize = z.infer<typeof AreaSizeSchema>;

export const FloorGroupSchema = z.strictObject({ id: FloorId, label: Text(60), order: z.number().int().min(0).max(99) });
export type FloorGroup = z.infer<typeof FloorGroupSchema>;

export const FloorAreaSchema = z.strictObject({
  id: FloorId,
  /** A `groups[].id` of the same document. */
  group: FloorId,
  label: Text(60),
  /** The art-set key of the area's symbol (`weapons`, `boss-arenas`); absent = the group's symbol. */
  symbol: FloorId.optional(),
  /** The lot on the plan grid, the Hall at 0,0; absent = the nearest free lot in the group's sector. */
  lot: z.strictObject({ x: z.number().int().min(-32).max(32), y: z.number().int().min(-32).max(32) }).optional(),
  size: AreaSizeSchema.optional(),
  state: AreaStateSchema,
  /** What measures it ("status snapshot production.inventory"). */
  source: Text(240).optional(),
  /** What it is not, or why it has no number. */
  note: Text(400).optional(),
});
export type FloorArea = z.infer<typeof FloorAreaSchema>;

/** `setStructure`: the whole area structure of one game, replacing the derived default. */
export const FloorStructureSchema = z
  .strictObject({
    format: z.literal(FLOOR_STRUCTURE_FORMAT).optional(),
    groups: z.array(FloorGroupSchema).min(1).max(12),
    areas: z.array(FloorAreaSchema).max(96),
    /** Why the agent overrides the derived structure, in one or two sentences. */
    reason: Text(400),
    by: By.optional(),
  })
  .superRefine((s, ctx) => {
    addDuplicateIssues(ctx, s.groups.map((g) => g.id), ['groups'], 'id', 'group id');
    addDuplicateIssues(ctx, s.areas.map((a) => a.id), ['areas'], 'id', 'area id');
    const groups = new Set(s.groups.map((g) => g.id));
    s.areas.forEach((a, i) => {
      if (!groups.has(a.group)) ctx.addIssue({ code: 'custom', path: ['areas', i, 'group'], message: `unknown group "${a.group}"` });
    });
    const lots = new Map<string, number>();
    s.areas.forEach((a, i) => {
      if (!a.lot) return;
      const k = `${a.lot.x},${a.lot.y}`;
      if (a.lot.x === 0 && a.lot.y === 0) ctx.addIssue({ code: 'custom', path: ['areas', i, 'lot'], message: 'lot 0,0 is the Hall' });
      else if (lots.has(k)) ctx.addIssue({ code: 'custom', path: ['areas', i, 'lot'], message: `lot ${k} is taken by areas.${lots.get(k)}` });
      else lots.set(k, i);
    });
  });
export type FloorStructure = z.infer<typeof FloorStructureSchema>;

export function parseFloorStructure(input: unknown): ParseResult<FloorStructure> {
  return runParse(FloorStructureSchema, input);
}

/* ------------------------------------------------------------ lore */

/** `setLore`: the whole lore document of one game (the prototype's `data/lore.json`, `format` in place of `schema`). */
export const LorePayloadSchema = LoreSchema;
export function parseLore(input: unknown): ParseResult<z.infer<typeof LoreSchema>> {
  return runParse(LoreSchema, input);
}

/* ------------------------------------------------------------ survey */

/** A relative file: inside the game root, or inside `~/.pof/games/<id>/` (the reader tries both, game root first). */
const SurveyFile = RelPath.refine((p) => /\.(?:png|jpe?g|webp)$/i.test(p), 'must name a .png, .jpg or .webp file');
const Metres = z.number().finite();

export const SurveyItemSchema = z
  .strictObject({
    /** The L1 row the capture belongs to (`districts-1`, `boss-arenas-3`). */
    l1: Text(80),
    file: SurveyFile,
    widthM: z.number().positive(),
    heightM: z.number().positive(),
    pxPerM: z.number().positive(),
    /** `[x0, y0, x1, y1]` in the game's world metres. */
    boundsM: z.tuple([Metres, Metres, Metres, Metres]),
    /** The scene the capture was rendered from (`res://boot/prologue/prologue.tscn`). */
    scene: Text(240),
    capturedAt: IsoTime,
    /** The game repo's commit the capture was taken at. */
    commit: z.string().regex(/^[0-9a-f]{7,40}$/, 'must be a git commit hash (7-40 lowercase hex)').optional(),
    /** The capture's own name and what it shows (the RTAI survey tool writes both). */
    name: Text(80).optional(),
    note: Text(240).optional(),
  })
  .superRefine((it, ctx) => {
    const [x0, y0, x1, y1] = it.boundsM;
    if (!(x1 > x0 && y1 > y0)) ctx.addIssue({ code: 'custom', path: ['boundsM'], message: 'bounds must be [x0, y0, x1, y1] with x1 > x0 and y1 > y0' });
  });
export type SurveyItem = z.infer<typeof SurveyItemSchema>;

/** `setSurvey`: every survey capture of one game, replacing the previous list. */
export const SurveySchema = z.strictObject({
  format: z.literal(SURVEY_FORMAT).optional(),
  items: z.array(SurveyItemSchema).max(500),
  by: By.optional(),
});
export type Survey = z.infer<typeof SurveySchema>;

export function parseSurvey(input: unknown): ParseResult<Survey> {
  return runParse(SurveySchema, input);
}

/* ------------------------------------------------------------ theme */

/** The layer-1 token names of the prototype's universal theme (`app/themes.js`), in its order. */
export const FLOOR_THEME_TOKEN_NAMES = [
  'paper', 'ground', 'ground-2', 'ink', 'ink-2', 'ink-3', 'line', 'line-2',
  'accent', 'accent-2', 'accent-3', 'action', 'action-ink', 'action-hover', 'screen', 'screen-label', 'on-accent',
  'signal-ok', 'signal-bad', 'signal-bad-ink', 'signal-wait', 'signal-partial', 'signal-attn', 'signal-attn-edge',
  'signal-attn-ink', 'signal-demo', 'signal-demo-ink', 'signal-demo-edge', 'signal-live',
  'highlight', 'highlight-edge',
  'wing-equipment', 'wing-story', 'wing-assets', 'wing-gameplay', 'wing-core', 'on-wing',
  'font-display', 'font-ui', 'font-label', 'label-case',
  'radius-s', 'radius-m', 'radius-l', 'edge-w', 'shadow-ink', 'depth', 'shadow-x',
  'grain', 'halftone', 'misregister',
  'art-filter', 'art-blend',
] as const;
export type FloorThemeTokenName = (typeof FLOOR_THEME_TOKEN_NAMES)[number];
const TOKEN_NAMES: ReadonlySet<string> = new Set(FLOOR_THEME_TOKEN_NAMES);

/** Functions that take a picture's address as a plain string, with no `url(...)` around it. */
const LOADERS = /^(?:-webkit-)?(?:image-set|image|cross-fade|src)$/i;

/**
 * Whether a value names something to load other than an inline `data:` image, outside `url(...)`: a string argument
 * of a loader function (`image-set("https://...")`).
 */
function loadsByString(v: string): boolean {
  const open: string[] = [];
  for (const m of v.matchAll(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"([^"]*)"|'([^']*)'|([\w-]*)\(|\)/gi)) {
    if (m[3] !== undefined) open.push(m[3]);
    else if (m[0] === ')') open.pop();
    else {
      const text = m[1] ?? m[2];
      if (text !== undefined && open.some((f) => LOADERS.test(f)) && !/^type$/i.test(open.at(-1) ?? '') && !/^\s*data:image\//i.test(text)) return true;
    }
  }
  return false;
}

/** What a value leaves open at its end, or null: joined to the next declaration it would swallow it. */
function leftOpen(v: string): string | null {
  // Whole strings and url(...) arguments are gone; a quote or a comment mark still here was never closed.
  const bare = v.replace(/url\(\s*(?:"[^"\n\r\f]*"|'[^'\n\r\f]*'|[^)"']*)\s*\)/gi, '').replace(/"[^"\n\r\f]*"|'[^'\n\r\f]*'/g, '');
  if (/["']/.test(bare)) return 'must close its quotes';
  if (/\/\*|\*\//.test(bare)) return 'must not hold a comment';
  const open: string[] = [];
  for (const c of bare.replace(/[^()[\]]/g, '')) {
    if (c === '(' || c === '[') open.push(c);
    else if (open.pop() !== (c === ')' ? '(' : '[')) return 'must close its brackets';
  }
  return open.length > 0 ? 'must close its brackets' : null;
}

/**
 * Why a token value is refused, or null. A value is one CSS value: no declaration or block breaks, no markup, and
 * the only picture allowed is an inline `data:` image (a theme never makes the page fetch from elsewhere), whether
 * it is named by `url(...)` or as a string (`image-set("...")`). An escape is refused: `\75rl(` is `url(` to a browser.
 */
export function themeValueProblem(v: string): string | null {
  if (v.length === 0 || v.length > 1200) return 'must be 1-1200 characters';
  // Outside quoted strings and url(...) arguments (a data: URL carries `;base64`); markup is refused everywhere.
  const bare = v.replace(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, 'url()').replace(/"[^"]*"|'[^']*'/g, '""');
  if (/[;{}<>]/.test(bare) || /[<>]/.test(v)) return 'must be one CSS value (no ; { } < >)';
  if (v.includes('\\')) return 'must not use a backslash';
  // A quoted argument is consumed whole, so a `url(#id)` inside an inline SVG is not read as a second url().
  for (const m of v.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)) {
    const target = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (!/^data:image\//i.test(target)) return 'url() must be an inline data:image';
  }
  if (/url\(/i.test(v.replace(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, ''))) return 'url() must be closed';
  if (loadsByString(v)) return 'image-set(), image(), cross-fade() and src() must name an inline data:image';
  return leftOpen(v);
}

const ThemeValue = z.string().superRefine((v, ctx) => {
  const p = themeValueProblem(v);
  if (p) ctx.addIssue({ code: 'custom', message: p });
});

export const ThemeArtSchema = z
  .strictObject({
    /** The art set's id (`rtai`). */
    set: FloorId,
    /** The symbol keys this set draws (area ids, `group-<id>`, `hall`, `agent`); a key it lacks falls back to universal. */
    keys: z.array(FloorId).min(1).max(200),
    /** The folder in the game repo holding `<key>.webp`, `<key>-plan.webp` and `<key>-ghost.webp`. */
    dir: RelPath,
  })
  .superRefine((a, ctx) => addDuplicateIssues(ctx, a.keys, ['keys'], null, 'art key'));

/** A game's `pof.theme.json`: its own tokens over the universal theme (only what differs), and its symbol art. */
export const PofThemeSchema = z.strictObject({
  schema: z.literal(THEME_FORMAT),
  extends: z.literal('universal'),
  /** Shown in the theme switch ("RTAI: Riso Refined"). */
  label: Text(80).optional(),
  tokens: z.record(z.string(), ThemeValue).superRefine((t, ctx) => {
    for (const k of Object.keys(t)) {
      if (!TOKEN_NAMES.has(k)) ctx.addIssue({ code: 'custom', path: [k], message: `unknown token "${k}" (see FLOOR_THEME_TOKEN_NAMES)` });
    }
  }),
  art: ThemeArtSchema.optional(),
});
export type PofTheme = z.infer<typeof PofThemeSchema>;

export function parsePofTheme(input: unknown): ParseResult<PofTheme> {
  return runParse(PofThemeSchema, input);
}
