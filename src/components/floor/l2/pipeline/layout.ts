/** Pure layout for the pipeline surface: how blocks share the width, and how clock items stack so no label is covered. */
import type { Block, BlockOf, Rgb } from '@/lib/floor/model/l2/pipelineBlocks';
import { clock } from '../../media/format';

export const colour = (c: Rgb): string => `rgb(${c.join(' ')})`;

/** Blocks in reading order: a wide block stands alone, narrow neighbours share columns. */
export function runs(blocks: readonly Block[]): Block[][] {
  const out: Block[][] = [];
  let open: Block[] | undefined;
  for (const b of blocks) {
    if (b.wide) { out.push([b]); open = undefined; } else if (open) open.push(b);
    else out.push((open = [b]));
  }
  return out;
}

type Item = BlockOf<'timeline'>['tracks'][number]['items'][number];
/**
 * Row of each item on its track. A bar too short for its label carries it on a tab beside it (`tab`): after the bar, or
 * in front of it where the clock ends. Bar and tab are one piece, and no piece covers another.
 */
export function stack(items: readonly Item[], end: number, trackPx = 780): { rows: number[]; tab: (undefined | 'after' | 'before')[]; count: number } {
  const free: number[] = [], tab: (undefined | 'after' | 'before')[] = [];
  const rows = items.map((x) => {
    const words = ((x.label.length * 7 + 14) / trackPx) * end, until = Math.min(x.to ?? x.from, end);
    const side = until - x.from >= words ? undefined : until + words > end ? 'before' : 'after';
    tab.push(side);
    const from = side === 'before' ? x.from - words : x.from, to = side === 'after' ? until + words : until;
    let r = free.findIndex((t) => t <= from + end * 0.0005);
    if (r < 0) r = free.length;
    free[r] = to;
    return r;
  });
  return { rows, tab, count: free.length };
}

/** Round marks for a clock of `end` seconds, always ending on `end`. */
export function ticksOf(end: number): number[] {
  const step = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60].find((x) => end / x <= 9) ?? 120;
  const out: number[] = [];
  for (let t = 0; t < end - step * 0.4; t += step) out.push(Number(t.toFixed(2)));
  return [...out, end];
}
export const clockText = (t: number, end: number): string => (end < 20 ? `${t} s` : clock(t));

/** What is said about a family of icons, one stop between its parts whatever is missing or already ends in one. */
export const familyWords = (g: BlockOf<'sheet'>['groups'][number]): string =>
  [g.text, g.rgb ? undefined : 'No colour of its own', g.names?.join(', ')].filter((x): x is string => !!x).map((x) => x.replace(/\.$/, '')).join('. ');
