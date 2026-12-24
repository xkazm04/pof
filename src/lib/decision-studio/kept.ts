/**
 * Server-only: a question ended with several options kept (`StudioSubmit.finish: 'kept'`). The ids of the set stand in
 * `studio_explorations.picked_ids_json`, in order of round and label; `picked_variant_id` holds the first of them, so
 * whatever reads one pick still reads a real one. One pick (also a kept set of one) stores no list.
 */
import { TEXT_MAX } from '@/lib/game-status/writes';

/** The ids an exploration was ended with: the kept set, else the one pick, else none. */
export function pickedIds(row: { picked_variant_id: string | null; picked_ids_json?: string | null }): string[] {
  if (!row.picked_variant_id) return [];
  try {
    const v: unknown = row.picked_ids_json ? JSON.parse(row.picked_ids_json) : null;
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) return v as string[];
  } catch {
    /* an unreadable list still has its first pick */
  }
  return [row.picked_variant_id];
}

/** The two ways an answer of a kept set ends: `decisionNow.ts` and `parseRuling` read it. */
export const keptTail = (count: number, dimension: string) => ` (kept ${count} in Decision Studio: ${dimension})`;

/**
 * The decision's answer for a kept set: every option by round, label and summary, the owner's note, where it was kept.
 * A set too long for the status text limit keeps whole entries and says how many more there are.
 */
export function keptAnswer(kept: readonly { n: number; label: string; summary: string }[], dimension: string, note?: string): string {
  const tail = `${note ? ` - owner note: ${note.replace(/\s+/g, ' ')}` : ''}${keptTail(kept.length, dimension)}`;
  const head = `Kept ${kept.length}: `;
  const entries = kept.map((k) => `round ${k.n} ${k.label}: ${k.summary}`);
  const room = TEXT_MAX - tail.length - head.length;
  const said = (count: number) => `${entries.slice(0, count).join('; ')}${count < entries.length ? `; and ${entries.length - count} more` : ''}`;
  let count = entries.length;
  while (count > 1 && said(count).length > room) count -= 1;
  return `${head}${said(count)}${tail}`;
}
