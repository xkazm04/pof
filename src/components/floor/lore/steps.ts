/**
 * The records of one kind in the order the board shows them (pure, no board needed): what `[` and `]` step through
 * on a full record, and what the page footer says there.
 */
import type { Lore } from '@pof-std/contracts';
import { FAMILY_ORDER, familyOfKind, placeFamily } from '@/lib/floor/lore/words';
import { plainName } from '@/lib/floor/lore/plain';

export interface RecordStep { /** The address key of the record (`<id>/record`). */ key: string; name: string }
export interface RecordSteps { label: string; one: string; at: number; n: number; prev?: RecordStep; next?: RecordStep }

const RECORD = '/record';
const KIND: Readonly<Record<string, readonly [label: string, one: string]>> = {
  cast: ['Characters', 'character'], place: ['Places', 'place'], thread: ['Threads', 'thread'], faction: ['Factions', 'faction'],
};
const byFamily = <T,>(xs: readonly T[], fam: (x: T) => string): T[] => FAMILY_ORDER.flatMap((f) => xs.filter((x) => fam(x) === f));

export function recordSteps(lore: Lore, kind: string, key: string): RecordSteps | null {
  const words = KIND[kind];
  if (!words) return null;
  const list: readonly { id: string; name: string }[] = kind === 'cast' ? byFamily(lore.characters, (x) => familyOfKind(x.kind))
    : kind === 'place' ? byFamily(lore.places, placeFamily)
      : kind === 'thread' ? lore.threads.map((x) => ({ id: x.id, name: x.label })) : lore.factions;
  const i = list.findIndex((x) => x.id === key || x.id + RECORD === key);
  if (i < 0) return null;
  const step = (x: { id: string; name: string } | undefined): RecordStep | undefined => (x ? { key: x.id + RECORD, name: plainName(x.name) } : undefined);
  const prev = step(list[i - 1]), next = step(list[i + 1]);
  return { label: words[0], one: words[1], at: i + 1, n: list.length, ...(prev ? { prev } : {}), ...(next ? { next } : {}) };
}
