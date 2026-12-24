/**
 * Shared pieces of the Floor Plan read models (`@/lib/floor/types`): ids, text, JSON values, media items, L1 refs.
 *
 * Absent-value convention, every layer: an unknown or unmeasured value is an OMITTED key, never `0` and never `null`.
 * zod's `.optional()` refuses `null`, so a model carrying `null` fails to parse.
 */
import { z } from 'zod';

export const Id = z.string().min(1).max(200);
export const Text = z.string().min(1).max(4000);
export const ShortText = z.string().min(1).max(600);
/** A count a source measured: an integer, never a stand-in for unknown. */
export const Count = z.number().int().min(0);

export type JsonValue = string | number | boolean | JsonValue[] | { [k: string]: JsonValue };
export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.array(JsonValueSchema), z.record(z.string(), JsonValueSchema)]),
);
export const JsonObjectSchema = z.record(z.string(), JsonValueSchema);
export type JsonObject = z.infer<typeof JsonObjectSchema>;

/** A state word as the source wrote it; `normalizeState` (`@/lib/floor/states`) maps it for display. */
export const RawState = z.string().min(1).max(40);

/** The L1 row an L2 page or lore row opens from. */
export const L1RefSchema = z.strictObject({ node: Id, id: Id, name: ShortText.optional() });

/** A picture, clip or recording a record carries; `path` is relative to the game's media root. */
export const MediaItemSchema = z.strictObject({
  type: z.enum(['image', 'gif', 'audio', 'video', 'model']),
  kind: z.string().min(1).max(40).optional(),
  label: ShortText,
  path: z.string().min(1).max(400),
  /** `real` a game file (or a plain downscale); `derived` cut or assembled from game files. */
  basis: z.enum(['real', 'derived']),
  from: Text,
  /** Concept art is never the in-game look. */
  concept: z.boolean().optional(),
  cells: z.union([z.string().max(2000), z.array(z.string().max(200))]).optional(),
  /** Where the frame times come from ("illustrative" is not the game's). */
  timing: ShortText.optional(),
  /** The words spoken (audio). */
  text: Text.optional(),
  /** A TEMP voice standing in for a cast one. */
  temp: z.boolean().optional(),
  note: Text.optional(),
  bytes: Count,
  w: Count.optional(),
  h: Count.optional(),
  frames: z.union([Count, z.array(z.number())]).optional(),
  /** A picture that stands for a video or a 3D model where it is drawn small. */
  poster: z.string().min(1).max(400).optional(),
});
export type MediaItem = z.infer<typeof MediaItemSchema>;

/** A cited line: where a claim comes from. */
/**
 * A file a claim or a check names, ready to be opened: a picture, video or model (`of`: this is a preview of that
 * file), a sound, or text for the reader.
 */
export const OpenFileSchema = z.strictObject({
  kind: z.enum(['picture', 'video', 'model', 'sound', 'text']), path: z.string().min(1).max(400), name: ShortText, home: z.enum(['game', 'poof']),
  caption: Text.optional(), bytes: Count.optional(), poster: z.string().min(1).max(400).optional(), of: z.string().min(1).max(400).optional(),
  /** Why it can not be shown. */
  cannot: Text.optional(),
});
export type OpenFile = z.infer<typeof OpenFileSchema>;

export const CitedSchema = z.strictObject({ text: Text, source: ShortText, open: OpenFileSchema.optional() });
