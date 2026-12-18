/**
 * The owner's unsent choices on one exploration, and the ONE `StudioSubmit` they become. Pure.
 * The dock carries only an optional note; the tiles carry the pick and keep / drop. A submit sends the verdicts, the
 * pick (if any) and the note. With a note and no pick the server queues the note for the agent, who decides what it
 * means (a next round, the owner's own answer, or a question back).
 */
import type { Exploration, StudioSubmit, Variant, VariantVerdict } from '@/lib/decision-studio/types';

export interface Draft {
  verdicts: Record<string, VariantVerdict>;
  notes: Record<string, string>;
  pick?: string;
  /** The exploration-level note: a hint, a next direction, or the owner's own answer. */
  note: string;
}

export const emptyDraft = (): Draft => ({ verdicts: {}, notes: {}, note: '' });

export const allVariants = (ex: Exploration): Variant[] => ex.rounds.flatMap((r) => r.variants);

/** Picking one variant un-picks any other (one pick per exploration); picking the picked one clears it. */
export function togglePick(d: Draft, variantId: string): Draft {
  return { ...d, pick: d.pick === variantId ? undefined : variantId };
}

/** Keep / Drop are toggles: pressing the active one returns the variant to `none`. */
export function toggleVerdict(d: Draft, v: Variant, verdict: Exclude<VariantVerdict, 'none'>): Draft {
  const current = d.verdicts[v.id] ?? v.verdict;
  return { ...d, verdicts: { ...d.verdicts, [v.id]: current === verdict ? 'none' : verdict } };
}

export const verdictOf = (d: Draft, v: Variant): VariantVerdict => d.verdicts[v.id] ?? v.verdict;
export const noteOf = (d: Draft, v: Variant): string => d.notes[v.id] ?? v.note ?? '';

/** The variants whose verdict or note differ from what the server holds. */
function changedVerdicts(ex: Exploration, d: Draft): StudioSubmit['verdicts'] {
  const out: StudioSubmit['verdicts'] = [];
  for (const v of allVariants(ex)) {
    const verdict = verdictOf(d, v);
    const note = noteOf(d, v);
    const noteChanged = note.trim() !== (v.note ?? '').trim();
    if (verdict === v.verdict && !noteChanged) continue;
    out.push({ variantId: v.id, verdict, ...(noteChanged ? { note } : {}) });
  }
  return out;
}

/** Why this draft cannot be sent as it is, or `null`. */
export function draftProblem(ex: Exploration, d: Draft): string | null {
  if (d.pick && ex.state !== 'exploring') return `This decision is ${ex.state}: only keep / drop and the note can be sent.`;
  return null;
}

/** The batch submit, or `null` when nothing changed. */
export function buildSubmit(ex: Exploration, d: Draft): StudioSubmit | null {
  const verdicts = changedVerdicts(ex, d);
  const note = (d.note ?? '').trim();
  if (!verdicts.length && !d.pick && !note) return null;
  return {
    explorationId: ex.id,
    verdicts,
    ...(d.pick ? { pickVariantId: d.pick } : {}),
    ...(note ? { note } : {}),
  };
}

/**
 * The one-line confirmation after a submit, saying what was sent and where: "Answer written to the Floor Plan:
 * Animation -> B", "Note sent to your agent: Animation", "Keep / drop saved: Animation (not sent to your agent)".
 */
export function savedText(ex: Exploration, body: StudioSubmit, decisionLabel: string): string {
  if (body.pickVariantId) return `Answer written to the Floor Plan: ${decisionLabel} -> ${variantName(ex, body.pickVariantId)}`;
  if (body.override) return `Answer written to the Floor Plan: ${decisionLabel} -> your own answer`;
  if (body.more) return body.more.preset ? `Council started on the next round: ${decisionLabel}` : `Next round asked of your agent: ${decisionLabel}`;
  if (body.note) return ex.state === 'exploring' ? `Note sent to your agent: ${decisionLabel}` : `Note saved: ${decisionLabel} (not sent to your agent)`;
  return `Keep / drop saved: ${decisionLabel} (not sent to your agent)`;
}

/** A variant's name on the page: its label, plus its round when it is not in the newest round (`A (round 1)`). */
export function variantName(ex: Exploration, variantId: string): string {
  const newest = ex.rounds.reduce((m, r) => Math.max(m, r.n), 0);
  for (const r of ex.rounds) {
    const v = r.variants.find((x) => x.id === variantId);
    if (v) return r.n === newest ? v.label : `${v.label} (round ${r.n})`;
  }
  return variantId;
}
