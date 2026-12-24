/**
 * The shapes a pipeline record is drawn from. A production step's result is free-form JSON; the reader turns it into
 * these typed blocks (prose, figures, a table, a timeline, ...) so the page never prints raw data. `wide` takes the
 * full width of the page.
 */
import { z } from 'zod';
import { Count, RawState, ShortText, Text } from '../shared';

const head = { title: ShortText.optional(), wide: z.boolean().optional(), note: Text.optional() };
const Fact = z.strictObject({ label: ShortText, text: Text });
/** Red, green, blue, 0 to 255. */
export const RgbSchema = z.tuple([z.number(), z.number(), z.number()]);
export type Rgb = z.infer<typeof RgbSchema>;

const Path = z.string().min(1).max(400);
/** What a file is (`mediaKind`): drawn, played, or named only. */
const FileKindSchema = z.enum(['picture', 'sound', 'video', 'model', 'file']);

/** Something to look at: a picture, a video or a 3D model, of the game or of Poof's own folder for it. */
export const ShownSchema = z.strictObject({
  kind: z.enum(['picture', 'video', 'model']), path: Path, name: ShortText,
  /** Whose it is, or that it is a preview and from when. */
  caption: Text, bytes: Count.optional(),
  /** A picture that stands for it until it is opened. */
  poster: Path.optional(),
  /** The file it is a preview of. */
  of: Path.optional(),
});
export type Shown = z.infer<typeof ShownSchema>;

export const BlockSchema = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('prose'), ...head, text: Text, lead: z.boolean().optional() }),
  z.strictObject({ t: z.literal('figures'), ...head, items: z.array(z.strictObject({ label: ShortText, value: z.union([z.string().min(1).max(80), z.number()]), unit: ShortText.optional() })).min(1), more: Count.optional() }),
  z.strictObject({ t: z.literal('facts'), ...head, rows: z.array(Fact).min(1), more: Count.optional() }),
  z.strictObject({ t: z.literal('table'), ...head, columns: z.array(ShortText).min(1), rows: z.array(z.array(z.string().max(600))).min(1), more: Count.optional() }),
  z.strictObject({ t: z.literal('list'), ...head, items: z.array(Text).min(1), ordered: z.boolean().optional(), more: Count.optional() }),
  z.strictObject({ t: z.literal('checks'), ...head, items: z.array(z.strictObject({ text: Text, state: RawState.optional(), word: ShortText.optional(), off: z.boolean().optional(), said: Text.optional() })).min(1), more: Count.optional() }),
  z.strictObject({ t: z.literal('swatches'), ...head, items: z.array(z.strictObject({ name: ShortText, rgb: RgbSchema, text: Text.optional() })).min(1) }),
  /** A stage: one of them large, the others a press away, any two side by side. */
  z.strictObject({ t: z.literal('show'), ...head, items: z.array(ShownSchema).min(1), more: Count.optional() }),
  /** Files by name and path. `lost`: named, but in neither folder. `cannot`: why it is not shown. */
  z.strictObject({ t: z.literal('files'), ...head, items: z.array(z.strictObject({
    path: Path, name: ShortText, kind: FileKindSchema, what: ShortText.optional(), lost: z.literal(true).optional(), shown: ShownSchema.optional(), cannot: Text.optional(),
  })).min(1) }),
  /** Cards in reading order. `tag` sits above the name; `state` colours nothing alone, its word is shown. */
  z.strictObject({ t: z.literal('cards'), ...head, ordered: z.boolean().optional(), items: z.array(z.strictObject({
    name: ShortText, tag: ShortText.optional(), text: Text.optional(), facts: z.array(Fact).optional(), chips: z.array(ShortText).optional(), state: RawState.optional(), word: ShortText.optional(), off: z.boolean().optional(), rgb: RgbSchema.optional(),
    /** Facts of this card that are not drawn. */
    more: Count.optional(),
  })).min(1), more: Count.optional() }),
  /** Several tracks on one clock, seconds. An item without `to` is a moment. */
  z.strictObject({ t: z.literal('timeline'), ...head, end: z.number().positive(), tracks: z.array(z.strictObject({
    label: ShortText, tone: z.enum(['main', 'body', 'light', 'sound']).optional(), items: z.array(z.strictObject({ from: z.number(), to: z.number().optional(), label: ShortText, text: Text.optional() })).min(1),
  })).min(1) }),
  /** A value on its range. `low`..`high` is the working range; `limit` is a ceiling that must not be crossed. */
  z.strictObject({ t: z.literal('meters'), ...head, items: z.array(z.strictObject({
    label: ShortText, value: z.number(), min: z.number(), max: z.number(), unit: ShortText.optional(), limit: z.number().optional(), text: Text.optional(), flag: ShortText.optional(),
  })).min(1) }),
  /** One bar cut into the states it passes through, from full to empty. */
  z.strictObject({ t: z.literal('gauge'), ...head, max: z.number().positive(), unit: ShortText.optional(), bands: z.array(z.strictObject({ name: ShortText, from: z.number(), to: z.number(), range: ShortText.optional(), text: Text.optional(), rgb: RgbSchema.optional() })).min(1) }),
  /** Movement clips by direction (degrees, 0 = forward) and speed (metres per second). */
  z.strictObject({ t: z.literal('compass'), ...head, points: z.array(z.strictObject({ name: ShortText, deg: z.number(), speed: z.number().min(0) })).min(1) }),
  /** A sheet of cells filled group by group. */
  z.strictObject({ t: z.literal('sheet'), ...head, columns: Count, cells: Count, groups: z.array(z.strictObject({ name: ShortText, count: Count, rgb: RgbSchema.optional(), text: Text.optional(), names: z.array(ShortText).optional() })).min(1) }),
]);
export type Block = z.infer<typeof BlockSchema>;
export type BlockOf<T extends Block['t']> = Extract<Block, { t: T }>;
