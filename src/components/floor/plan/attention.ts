/**
 * What deserves the owner first, from recorded facts only: a problem only they can move, then missed targets, then the
 * room with the largest share of steps its checks turned down. One rule, stated in the wording; nothing is scored. A
 * room that shows another game's catalog is left out: its steps say nothing about this game.
 */
import { tally, type RoomSummary } from './summary';
import type { Problem } from './blockers';
import { wholeShared } from '@/lib/floor/sharedNote';

/** `id` = the room it is about, when one holds it; `problem` = its entry in the Hall, which is where it is answered. */
export interface Attention { id: string | null; kind: 'needs' | 'missed' | 'blocked'; label: string; why: string; problem?: string }

export function firstAttention(all: readonly RoomSummary[], asks: readonly Problem[]): Attention | null {
  if (asks.length) return { id: asks[0].room ?? null, kind: 'needs', label: asks[0].name, why: asks.length > 1 ? `and ${asks.length - 1} more` : '', problem: asks[0].id };
  const sums = all.filter((s) => !wholeShared(s.shared));
  const missed = sums.filter((s) => (s.tech?.missed ?? 0) > 0).sort((a, b) => (b.tech?.missed ?? 0) - (a.tech?.missed ?? 0));
  if (missed.length) {
    const t = missed[0].tech as { met: number; missed: number };
    return { id: missed[0].id, kind: 'missed', label: missed[0].label, why: `${t.missed} of ${t.met + t.missed} targets missed` };
  }
  const rows = sums.filter((s) => s.blocked > 0 && s.steps?.length).map((s) => ({ s, t: tally(s.steps ?? []) }));
  if (!rows.length) return null;
  rows.sort((a, b) => b.t.blocked / b.t.of - a.t.blocked / a.t.of || b.t.blocked - a.t.blocked || b.s.size - a.s.size);
  const { s, t } = rows[0];
  return { id: s.id, kind: 'blocked', label: s.label, why: `${t.blocked} of ${t.of} steps not passed` };
}
