/**
 * Which hole to fix first (pure). The rule is the story's own order and nothing else: a hole about an unwritten event
 * comes first, earliest event first; then holes about people, places and threads, by the next unwritten event any of
 * them sits in; then holes tied to nothing on the board, which touch no row. No weight is invented.
 */
import type { LoreGap } from '@pof-std/contracts';
import type { Board } from '@/lib/floor/lore/model';

export type HoleGroup = 'story' | 'world' | 'records';
export interface RankedHole {
  gap: LoreGap;
  group: HoleGroup;
  /** The unwritten event that placed it (index), -1 when none. */
  at: number;
  rows: number;
  evs: number;
}

export function rankHoles(b: Board): RankedHole[] {
  const open = (i: number) => b.ev[i].state !== 'written';
  const list = b.lore.gaps.map((gap): RankedHole & { src: number } => {
    const h = b.holeRows.get(gap.id) ?? { rows: [], evs: [] };
    const direct = h.evs.filter(open);
    const via = direct.length ? direct : h.rows.flatMap((n) => b.rows[n].ev.filter((i) => i > b.ink && open(i)));
    return {
      gap, rows: h.rows.length, evs: h.evs.length, at: via.length ? Math.min(...via) : -1,
      group: direct.length ? 'story' : h.rows.length || h.evs.length ? 'world' : 'records', src: 0,
    };
  });
  list.forEach((x, i) => { x.src = i; });
  const G: Record<HoleGroup, number> = { story: 0, world: 1, records: 2 };
  const at = (x: RankedHole) => (x.at < 0 ? Number.MAX_SAFE_INTEGER : x.at);
  return list.sort((x, y) => G[x.group] - G[y.group] || at(x) - at(y) || y.rows + y.evs - (x.rows + x.evs) || x.src - y.src);
}

export const HOLE_GROUP: Readonly<Record<HoleGroup, string>> = {
  story: 'On the story line', world: 'People, places and threads', records: 'Not tied to an entry on the board',
};
