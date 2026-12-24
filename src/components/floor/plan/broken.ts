/** What of a room is broken, as the plan says it: its failing checks and its lost data. From the area alone. */
import type { RoomSummary } from './summary';

/**
 * The checks that fail: the metrics that read `fail`, and the failed checks of the room's decisions (one that is also a
 * metric is one check). `count` is all of them; `names` may be fewer.
 */
export function failingChecks(s: Pick<RoomSummary, 'area'>): { names: string[]; count: number } {
  const metrics = s.area.metrics.filter((x) => x.value === 'fail').map((x) => x.label);
  const decided = s.area.decisions?.failing, known = new Set(metrics.map((x) => x.toLowerCase()));
  const more = (decided?.names ?? []).filter((x) => !known.has(x.toLowerCase()));
  const hidden = decided?.total ? decided.total - decided.names.length : 0;
  return { names: [...metrics, ...more], count: metrics.length + more.length + hidden };
}

export const failsWords = (n: number): string => (n === 1 ? '1 check fails' : `${n} checks fail`);

/** The damage sentence, then ever shorter ways to say it on a tile. */
export const damageSay = (damage: string): string[] => [damage, damage.split(/(?<=\.)\s|[;:(]/)[0].trim(), 'Data is damaged', 'Damaged'];

export type Unsaid = 'fails' | 'damaged';

/** What the tile's words could not take: it gets a corner mark instead. */
export function unsaid(s: Pick<RoomSummary, 'area'>, notes: readonly { kind: string; lines: string[] }[], targets: boolean): Unsaid[] {
  const out: Unsaid[] = [];
  if (s.area.damage && !notes.some((n) => n.kind === 'damage')) out.push('damaged');
  if (failingChecks(s).count && !targets && !notes.some((n) => /\bfails?\b/.test(n.lines.join(' ')))) out.push('fails');
  return out;
}
