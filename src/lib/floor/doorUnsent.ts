/**
 * The browser's door (`door.ts` reads files, so it stays on the server): the Hall's unsent answers as the tab kept
 * them, `id -> answer`. A field that does not have the right shape falls back to an empty answer's, an answer without a
 * round is left out, and text that is no JSON is no answers.
 */
import { z } from 'zod';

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
