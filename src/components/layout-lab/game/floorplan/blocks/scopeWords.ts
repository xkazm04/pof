/**
 * The pure reading behind the `progress` and `tally` blocks: where each part of a progress track ends (as a percent of
 * the drawn scale), the honest words for an estimate ("~274", "~250-300", "274" when firm), and which tally groups are
 * drawn (a group with nothing designed is not). No React.
 */
import type { ViewBlock } from '@pof-std/contracts';

export type ProgressB = Extract<ViewBlock, { type: 'progress' }>;
export type TallyB = Extract<ViewBlock, { type: 'tally' }>;
export type TallyItem = TallyB['items'][number];

export const fmtN = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** "274" (firm), "~274" (an estimate), "~250-300" (a range). */
export function estimateWords(b: ProgressB): string {
  if (b.firm) return fmtN(b.estimate);
  return b.estimateMax !== undefined && b.estimateMax > b.estimate ? `~${fmtN(b.estimate)}-${fmtN(b.estimateMax)}` : `~${fmtN(b.estimate)}`;
}

/** "3%", "<1%" for a sliver, "0%"; against the low end of the estimate (the honest, larger share). */
export function pctWords(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return '0%';
  const p = (100 * part) / whole;
  return p < 1 ? '<1%' : `${Math.round(p)}%`;
}

export interface Track {
  /** Each part's width as a percent of the drawn scale. */
  built: number; designed: number; remaining: number; range: number;
  /** Built or designed passed the estimate's top: the scope grew. */
  over: boolean;
}

/** The track: built, designed-but-unbuilt, estimated-but-undesigned, and the uncertain range, on one scale. */
export function trackOf(b: ProgressB): Track {
  const designed = Math.max(b.built, b.designed ?? b.built);
  const top = Math.max(b.estimate, b.estimateMax ?? b.estimate);
  const scale = Math.max(top, designed, 1);
  const pct = (n: number) => (100 * Math.max(0, n)) / scale;
  return {
    built: pct(b.built),
    designed: pct(designed - b.built),
    remaining: pct(b.estimate - designed),
    range: pct(top - Math.max(b.estimate, designed)),
    over: designed > top,
  };
}

/** "9 of ~274 min built" ("recorded" etc. when the block names its own verb). */
export function builtWords(b: ProgressB): string {
  return `${fmtN(b.built)} of ${estimateWords(b)} ${b.unit} ${b.verb ?? 'built'}`;
}

export type ProgressPart = NonNullable<ProgressB['parts']>[number];

/** One part's track on the whole block's scale: where it starts and how wide each of its pieces is, in percent. */
export interface PartSpan { part: ProgressPart; left: number; width: number; built: number; designed: number }

/** The parts laid end to end, each as wide as its estimate (the sum of the part estimates is the scale). */
export function partSpans(b: ProgressB): PartSpan[] {
  const parts = b.parts ?? [];
  const total = parts.reduce((s, p) => s + p.estimate, 0);
  if (total <= 0) return [];
  let at = 0;
  return parts.map((p) => {
    const width = (100 * p.estimate) / total;
    const left = at;
    at += width;
    const designed = Math.min(p.estimate, Math.max(p.built, p.designed ?? p.built));
    return { part: p, left, width, built: (100 * Math.min(p.built, p.estimate)) / p.estimate, designed: (100 * (designed - Math.min(p.built, p.estimate))) / p.estimate };
  });
}

/** "Prologue: 4 of 4 min built, 4 designed". */
export function partWords(p: ProgressPart, unit: string, verb = 'built'): string {
  const d = p.designed !== undefined && p.designed > p.built ? `, ${fmtN(p.designed)} designed` : '';
  return `${p.label}: ${fmtN(p.built)} of ~${fmtN(p.estimate)} ${unit} ${verb}${d}`;
}

/** "was ~240 on 1 Mar": the scope's drift, or "" when it did not move. */
export function driftWords(b: ProgressB, day?: string): string {
  if (b.was === undefined || b.was === b.estimate) return '';
  const dir = b.estimate > b.was ? 'up' : 'down';
  return `scope ${dir} from ~${fmtN(b.was)}${day ? ` since ${day}` : ''}`;
}

/** "60 min designed (51 not built yet)", or "" without a designed count. */
export function designedWords(b: ProgressB): string {
  if (b.designed === undefined) return '';
  const left = b.designed - b.built;
  return `${fmtN(b.designed)} ${b.unit} designed${left > 0 ? ` (${fmtN(left)} not ${b.verb ?? 'built'} yet)` : ''}`;
}

/** The whole track in one sentence, for a screen reader and on hover. */
export function progressSentence(b: ProgressB): string {
  const t = trackOf(b);
  const parts = [`${builtWords(b)}, ${pctWords(b.built, b.estimate)}`, designedWords(b)];
  if (t.over) parts.push('past the estimate: the scope grew');
  else parts.push(b.firm ? 'the total is firm' : 'the total is an estimate');
  return parts.filter(Boolean).join('; ');
}

/** The groups a tally draws: only those with something designed. */
export const tallyShown = (b: TallyB): TallyItem[] => b.items.filter((i) => i.designed > 0);

/** "3 of 5 quests built" over the drawn groups (a tally's groups are the whole, so a sum is honest here). */
export function tallyWords(b: TallyB): string {
  const shown = tallyShown(b);
  const designed = shown.reduce((s, i) => s + i.designed, 0);
  const built = shown.reduce((s, i) => s + i.built, 0);
  return `${fmtN(built)} of ${fmtN(designed)}${b.unit ? ` ${b.unit}` : ''} ${b.verb ?? 'built'}`;
}
