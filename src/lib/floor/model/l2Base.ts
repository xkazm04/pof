/**
 * What every `FloorL2` kind shares (split from `l2.ts` so the per-kind schemas in `model/l2/` can import it without
 * a cycle): the pipeline stage, the open-object helper and the server-derived links to other records.
 */
import { z } from 'zod';
import { CitedSchema, Count, Id, JsonValueSchema, L1RefSchema, MediaItemSchema, RawState, ShortText, Text } from './shared';

/** A pipeline stage: keeps its place even when the only thing to show is a gap. */
export const StageSchema = z.strictObject({
  key: Id,
  label: ShortText,
  state: RawState,
  media: z.array(MediaItemSchema).optional(),
  bullets: z.array(CitedSchema).optional(),
  text: Text.optional(),
  note: Text.optional(),
  source: Text.optional(),
  /** `group`: the evidence covers a group (a shared concept sheet), not this record alone. */
  scope: ShortText.optional(),
  stateNote: Text.optional(),
});
export type Stage = z.infer<typeof StageSchema>;

/** An object with a typed core that keeps its per-game fields. */
export const Open = <T extends z.ZodRawShape>(shape: T) => z.object(shape).catchall(JsonValueSchema);

/** A connection the read model derived from the record's own data; the page draws it when the directory has the target. */
export const L2LinkSchema = z.strictObject({ kind: Id, key: Id, desc: ShortText });
export type L2Link = z.infer<typeof L2LinkSchema>;

/** The links a page draws, on every kind of record. */
export const LinkFields = {
  links: z.array(L2LinkSchema).optional(),
  /** Links not listed, past the most a page shows. */
  linksCut: Count.optional(),
  /** Links of the record that lead nowhere, by their names. */
  linksLost: z.array(z.strictObject({ name: ShortText, why: ShortText.optional() })).optional(),
};

/** The core of every kind added after the port: the row it opens from, a title, its state, the links and the sources. */
export const RecordCore = {
  l1: L1RefSchema,
  title: ShortText,
  subtitle: Text.optional(),
  state: RawState.optional(),
  ...LinkFields,
  sources: z.array(Text).optional(),
};
