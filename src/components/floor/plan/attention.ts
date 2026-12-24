/**
 * What deserves the owner first, from recorded facts only, in this order: a problem only they can move, a failing check,
 * lost data, a missed target. Each says what it is and leads where it can be answered or seen; nothing is scored. A room
 * that shows another game's catalog says nothing about this game, so only its lost data is named.
 */
import type { RoomSummary } from './summary';
import type { Problem } from './blockers';
import { wholeShared } from '@/lib/floor/sharedNote';
import { failingChecks, failsWords } from './broken';

/** `id` = the room it is about, when one holds it; `problem` = its entry in the Hall, which is where it is answered. */
export interface Attention { id: string | null; kind: 'needs' | 'fails' | 'damaged' | 'missed'; label: string; why: string; problem?: string }

export function firstAttention(all: readonly RoomSummary[], asks: readonly Problem[]): Attention | null {
  if (asks.length) return { id: asks[0].room ?? null, kind: 'needs', label: asks[0].name, why: asks.length > 1 ? `and ${asks.length - 1} more` : '', problem: asks[0].id };
  const sums = all.filter((s) => !wholeShared(s.shared));
  const failed = sums.map((s) => ({ s, checks: failingChecks(s) })).filter((x) => x.checks.count).sort((a, b) => b.checks.count - a.checks.count)[0];
  if (failed) return { id: failed.s.id, kind: 'fails', label: failed.s.label, why: failed.checks.count === 1 ? `${failed.checks.names[0]} fails` : failsWords(failed.checks.count) };
  const lost = all.find((s) => s.area.damage);
  if (lost) return { id: lost.id, kind: 'damaged', label: lost.label, why: lost.area.damage ?? '' };
  const missed = sums.filter((s) => (s.tech?.missed ?? 0) > 0).sort((a, b) => (b.tech?.missed ?? 0) - (a.tech?.missed ?? 0));
  const worst = missed[0], t = worst?.tech;
  return worst && t ? { id: worst.id, kind: 'missed', label: worst.label, why: `${t.missed} of ${t.met + t.missed} targets missed` } : null;
}
