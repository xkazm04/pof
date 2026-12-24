/**
 * The fixture's lore is an excerpt: some of its holes are about entries that were cut, which a write refuses. This
 * keeps those holes and drops the ids that are not in the excerpt.
 */
import type { Lore } from '@pof-std/contracts';

export function wholeLore<T extends Partial<Lore>>(lore: T): T {
  const known = new Set([lore.characters, lore.places, lore.timeline, lore.factions, lore.threads].flatMap((rows) => (rows ?? []).map((r) => r.id)));
  return {
    ...lore,
    gaps: lore.gaps?.map((g) => (g.about ? { ...g, about: Object.fromEntries(Object.entries(g.about).map(([k, ids]) => [k, ids.filter((id) => known.has(id))])) } : g)),
  };
}
