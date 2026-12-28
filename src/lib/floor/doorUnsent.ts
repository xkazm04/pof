/**
 * The browser's door (`door.ts` reads files, so it stays on the server): what the tab kept of the owner's unsent words.
 *
 * The Hall's answers, `id -> answer`: a field that does not have the right shape falls back to an empty answer's, an
 * answer without a round is left out, and text that is no JSON is no answers. A thought is all or nothing: a half-read
 * one could be sent without the records it was about.
 */
import { z } from 'zod';
import { THOUGHT_KINDS, THOUGHT_WORKERS } from '@pof-std/contracts/plain';

const text = z.string().catch('');
const texts = z.record(z.string(), z.unknown()).catch({})
  .transform((r) => Object.fromEntries(Object.entries(r).filter((e): e is [string, string] => typeof e[1] === 'string')));

const UnsentAnswer = z.object({
  round: z.number(), pick: text, note: text, hold: text, mode: z.enum(['pick', 'own', 'ask', 'park']).catch('pick'),
  marks: texts, notes: texts, again: z.boolean().catch(false),
});
export type UnsentAnswer = z.infer<typeof UnsentAnswer>;

export function unsentAnswers(stored: string | null): Record<string, UnsentAnswer> {
  let raw: unknown;
  try { raw = JSON.parse(stored ?? 'null'); } catch { return {}; }
  const all = z.record(z.string(), z.unknown()).safeParse(raw);
  return Object.fromEntries(Object.entries(all.data ?? {}).flatMap(([id, v]) => {
    const one = UnsentAnswer.safeParse(v);
    return one.success ? [[id, one.data] as const] : [];
  }));
}

const Handed = z.object({
  room: z.string(), roomName: z.string(), filter: z.string().optional(),
  items: z.array(z.object({ id: z.string(), name: z.string(), open: z.array(z.string()) })).min(1),
  out: z.array(z.string()),
  from: z.literal('page').optional(),
  page: z.object({ kind: z.string(), key: z.string() }).optional(),
  step: z.object({ slug: z.string(), name: z.string() }).optional(),
  part: z.object({ type: z.string(), id: z.string(), name: z.string() }).optional(),
  lore: z.object({ ownerDecides: z.boolean() }).optional(),
});

const Unsent = z.object({
  text: z.string(),
  /** The sentence a page put in `text`. One that can not be read leaves the words the owner's. */
  said: z.string().nullable().catch(null),
  kind: z.enum(THOUGHT_KINDS).nullable(),
  worker: z.enum(THOUGHT_WORKERS),
  records: Handed.nullable(),
  other: Handed.nullable(),
  /** It had left for Poof and no reply was seen. */
  unsure: z.boolean(),
});
export type UnsentThought = z.infer<typeof Unsent>;
export type UnsentHanded = z.infer<typeof Handed>;

export function unsentThought(stored: string | null): UnsentThought | null {
  let raw: unknown;
  try { raw = JSON.parse(stored ?? 'null'); } catch { return null; }
  return Unsent.safeParse(raw).data ?? null;
}
