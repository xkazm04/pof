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

/** "9 of ~274 min built" */
export function builtWords(b: ProgressB): string {
  return `${fmtN(b.built)} of ${estimateWords(b)} ${b.unit} built`;
}

/** "60 min designed (51 not built yet)", or "" without a designed count. */
export function designedWords(b: ProgressB): string {
  if (b.designed === undefined) return '';
  const left = b.designed - b.built;
  return `${fmtN(b.designed)} ${b.unit} designed${left > 0 ? ` (${fmtN(left)} not built yet)` : ''}`;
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
  return `${fmtN(built)} of ${fmtN(designed)}${b.unit ? ` ${b.unit}` : ''} built`;
}
