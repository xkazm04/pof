/** Pure layout for the pipeline surface: how blocks share the width, and how clock items stack so no label is covered. */
import type { Block, BlockOf, Rgb } from '@/lib/floor/model/l2/pipelineBlocks';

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
 * Row of each item on its track. A label runs past a short bar, so an item takes the longer of the two; `before` marks
 * a label that would leave the clock on the right and is written in front of its bar.
 */
export function stack(items: readonly Item[], end: number, trackPx = 780): { rows: number[]; before: boolean[]; count: number } {
  const free: number[] = [], before: boolean[] = [];
  const rows = items.map((x) => {
    const words = ((x.label.length * 7 + 14) / trackPx) * end, front = x.from + words > end && (x.to ?? x.from) - x.from < words;
    before.push(front);
    const to = front ? end : Math.max(x.to ?? x.from, x.from + words), from = front ? x.from - words : x.from;
    let r = free.findIndex((t) => t <= from + end * 0.0005);
    if (r < 0) r = free.length;
    free[r] = to;
    return r;
  });
  return { rows, before, count: free.length };
}

/** Round marks for a clock of `end` seconds, always ending on `end`. */
export function ticksOf(end: number): number[] {
  const step = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60].find((x) => end / x <= 9) ?? 120;
  const out: number[] = [];
  for (let t = 0; t < end - step * 0.4; t += step) out.push(Number(t.toFixed(2)));
  return [...out, end];
}
/** A review quote cut to a glance, at a word. */
export const glance = (t: string, n = 130): string => (t.length <= n ? t : `${t.slice(0, t.lastIndexOf(' ', n)).replace(/[\s,;:\u2014-]+$/, '')}\u2026`);
export const clockText = (t: number, end: number): string => (end < 20 ? `${t} s` : `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`);
