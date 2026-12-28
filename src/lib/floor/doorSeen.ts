/**
 * The browser's door for the plan's notes of what the owner has seen (`components/floor/plan/changes/notes.ts`): the
 * first line says how they were made, each further line is one room. A line that does not have the right shape is left
 * out, so a damaged one only loses its own room.
 */
import { z } from 'zod';
import { AREA_STATES } from '@pof-std/contracts/plain';

const figures = { n: z.number().nullable(), done: z.number(), reported: z.number(), partial: z.number(), todo: z.number(), state: z.enum(AREA_STATES) };
const Head = z.object({ seen: z.literal(2), counting: z.number().catch(1), since: z.string().catch(''), notice: z.literal(true).optional().catch(undefined) });
const Room = z.object({
  id: z.string(), label: z.string(), unit: z.string(), at: z.string(), checks: z.array(z.string()), problems: z.array(z.string()),
  damage: z.string().optional(), before: z.object(figures).optional(), ...figures,
});
export type SeenHead = z.infer<typeof Head>;
export type SeenRoom = z.infer<typeof Room>;

const line = <T>(schema: z.ZodType<T>, text: string): T | undefined => {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return undefined; }
  const out = schema.safeParse(raw);
  return out.success ? out.data : undefined;
};

/** Undefined when the text has no header line: notes from before there was one, or none at all. */
export function seenLines(text: string): { head: SeenHead; rooms: SeenRoom[] } | undefined {
  const [first = '', ...rest] = text.split('\n'), head = line(Head, first);
  return head && { head, rooms: rest.flatMap((l) => line(Room, l) ?? []) };
}

/** What the owner has seen of a game's Hall (`components/floor/hall/arrived.ts`): item id -> the version they saw. */
const Hall = z.object({ seen: z.literal(1), known: z.record(z.string(), z.string()) });
export type HallSeen = z.infer<typeof Hall>['known'];
export const hallSeen = (text: string): HallSeen | undefined => line(Hall, text)?.known;
