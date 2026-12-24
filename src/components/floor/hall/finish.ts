/**
 * Ending a Studio question with every option marked keep, of any round: what is kept (the recorded marks and the unsent
 * ones, so the number shown is the number sent), when that can be offered, and the words for it. Pure.
 */
import type { VariantVerdict } from '@/lib/decision-studio/types';
import type { Entry, Variant } from './docket';
import type { Draft } from './reply';

/** Every option marked keep, in order of round and label. */
export const keptOf = (e: Entry, q: Draft): Variant[] => e.variants.filter((v) => (q.marks[v.id] ?? v.verdict) === 'keep');

/**
 * Two or more kept, none chosen, and the question takes it: open, or answered with something else than this set.
 */
export function finishable(e: Entry, q: Draft): boolean {
  const ex = e.exploration;
  if (e.kind !== 'decision' || e.choices.length || !ex || ex.state === 'parked' || q.pick) return false;
  const kept = keptOf(e, q);
  if (kept.length < 2) return false;
  if (ex.state !== 'picked' || ex.superseded) return true;
  const was = ex.pickedVariantIds ?? (ex.pickedVariantId ? [ex.pickedVariantId] : []);
  return was.length !== kept.length || kept.some((v) => !was.includes(v.id));
}

export const finishLabel = (count: number) => `Finish with ${count} kept`;

const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');

/** `A, C and D`, or per round when the question has more than one: `round 1 A, C; round 2 B`. */
export function keptNames(e: Entry, kept: readonly Variant[]): string {
  if (e.rounds.length < 2) return listed(kept.map((v) => v.label));
  return [...new Set(kept.map((v) => v.round))]
    .map((n) => `round ${n} ${kept.filter((v) => v.round === n).map((v) => v.label).join(', ')}`).join('; ');
}

export function finishSays(e: Entry, question: string, kept: readonly Variant[], note: boolean): string {
  const after = e.exploration?.state === 'picked' ? 'replaces the recorded answer of' : 'ends';
  return `Enter ${after} ${question} with the ${kept.length} you kept: ${keptNames(e, kept)}. The agent is told all of them${note ? ', with your note' : ''}.`;
}

/**
 * Keep or drop by key, as the tile's buttons do (pressing it again takes it back). A marked option is no longer the
 * chosen one, so the next Enter does not pick it alone.
 */
export function keyMark(v: Variant, q: Draft, kind: VariantVerdict): Partial<Draft> {
  const marks = { ...q.marks }, next = (q.marks[v.id] ?? v.verdict) === kind ? 'none' : kind;
  if (next === v.verdict) delete marks[v.id]; else marks[v.id] = next;
  return { marks, ...(q.pick === v.id ? { pick: '' } : {}) };
}
