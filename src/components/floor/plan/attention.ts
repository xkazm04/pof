/**
 * What deserves the owner first, from recorded facts only: a problem only they can move, then missed targets. One rule,
 * stated in the wording; nothing is scored. A room that shows another game's catalog is left out: it says nothing about
 * this game.
 */
import type { RoomSummary } from './summary';
import type { Problem } from './blockers';
import { wholeShared } from '@/lib/floor/sharedNote';

/** `id` = the room it is about, when one holds it; `problem` = its entry in the Hall, which is where it is answered. */
export interface Attention { id: string | null; kind: 'needs' | 'missed'; label: string; why: string; problem?: string }

export function firstAttention(all: readonly RoomSummary[], asks: readonly Problem[]): Attention | null {
  if (asks.length) return { id: asks[0].room ?? null, kind: 'needs', label: asks[0].name, why: asks.length > 1 ? `and ${asks.length - 1} more` : '', problem: asks[0].id };
  const sums = all.filter((s) => !wholeShared(s.shared));
  const missed = sums.filter((s) => (s.tech?.missed ?? 0) > 0).sort((a, b) => (b.tech?.missed ?? 0) - (a.tech?.missed ?? 0));
  const worst = missed[0], t = worst?.tech;
  return worst && t ? { id: worst.id, kind: 'missed', label: worst.label, why: `${t.missed} of ${t.met + t.missed} targets missed` } : null;
}
