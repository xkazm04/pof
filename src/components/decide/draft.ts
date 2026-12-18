/**
 * The owner's unsent choices on one exploration, and the ONE `StudioSubmit` they become. Pure.
 * The submit route takes verdicts and notes plus at most one of pick / override / more; `draftProblem` says which
 * combination the page must not send, so Submit is disabled with the reason instead of the server refusing it.
 */
import type { OutputKind } from '@/lib/council/types';
import type { Exploration, StudioSubmit, Variant, VariantVerdict } from '@/lib/decision-studio/types';

export interface Draft {
  verdicts: Record<string, VariantVerdict>;
  notes: Record<string, string>;
  pick?: string;
  override: string;
  direction: string;
  /** A council preset id; `''` = ask my agent. */
  preset: string;
  kind: OutputKind;
  /** The exploration-level note; travels with any submit ("pick B, but darker"). */
  note: string;
}

export const emptyDraft = (): Draft => ({ verdicts: {}, notes: {}, override: '', direction: '', preset: '', kind: 'text', note: '' });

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
  const asks = [d.pick ? 'a pick' : '', d.override.trim() ? 'your own answer' : '', d.direction.trim() ? 'another round' : ''].filter(Boolean);
  if (asks.length > 1) return `Send one of ${asks.join(' / ')} at a time (clear the others first).`;
  if (ex.state !== 'exploring' && asks.length) return `This decision is ${ex.state}: only keep / drop and notes can be sent.`;
  return null;
}

/** The batch submit, or `null` when nothing changed. */
export function buildSubmit(ex: Exploration, d: Draft): StudioSubmit | null {
  const verdicts = changedVerdicts(ex, d);
  const override = d.override.trim();
  const direction = d.direction.trim();
  const note = (d.note ?? '').trim();
  if (!verdicts.length && !d.pick && !override && !direction && !note) return null;
  return {
    explorationId: ex.id,
    verdicts,
    ...(d.pick ? { pickVariantId: d.pick } : {}),
    ...(override ? { override } : {}),
    ...(direction ? { more: { direction, ...(d.preset ? { preset: d.preset, kind: d.kind } : {}) } } : {}),
    ...(note ? { note } : {}),
  };
}

/** The one-line confirmation after a submit: "Saved: Animation -> B", "... -> your own answer", "... -> next round asked". */
export function savedText(ex: Exploration, body: StudioSubmit, decisionLabel: string): string {
  const what = body.pickVariantId ? variantName(ex, body.pickVariantId)
    : body.override ? 'your own answer'
      : body.more ? 'next round asked'
        : body.note ? 'note saved' : 'verdicts saved';
  return `Saved: ${decisionLabel} -> ${what}`;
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

/** What Submit will send, in words: "Pick B · keep A · drop C · 1 note", or `null` when nothing changed. */
export function draftSummary(ex: Exploration, d: Draft, presetLabel?: (id: string) => string | undefined): string | null {
  const body = buildSubmit(ex, d);
  if (!body) return null;
  const parts: string[] = [];
  if (body.pickVariantId) parts.push(`Pick ${variantName(ex, body.pickVariantId)}`);
  if (body.override) parts.push('my own answer');
  const byVerdict = (k: VariantVerdict) => body.verdicts.filter((v) => v.verdict === k && verdictChanged(ex, v.variantId, k)).map((v) => variantName(ex, v.variantId));
  const keep = byVerdict('keep');
  const drop = byVerdict('drop');
  const clear = byVerdict('none');
  if (keep.length) parts.push(`keep ${keep.join(', ')}`);
  if (drop.length) parts.push(`drop ${drop.join(', ')}`);
  if (clear.length) parts.push(`clear ${clear.join(', ')}`);
  const notes = body.verdicts.filter((v) => v.note !== undefined).length;
  if (notes) parts.push(`${notes} note${notes === 1 ? '' : 's'}`);
  if (body.note) parts.push('your note');
  if (body.more) parts.push(`next round by ${body.more.preset ? (presetLabel?.(body.more.preset) ?? 'the council') : 'my agent'}`);
  const text = parts.join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function verdictChanged(ex: Exploration, variantId: string, verdict: VariantVerdict): boolean {
  return allVariants(ex).find((v) => v.id === variantId)?.verdict !== verdict;
}
