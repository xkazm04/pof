/** What of a room is broken, as the plan says it: its failing checks and its lost data. From the area alone. */
import type { RoomSummary } from './summary';

/** The labels of the checks that read `fail`. */
export const failingChecks = (s: Pick<RoomSummary, 'area'>): string[] => s.area.metrics.filter((x) => x.value === 'fail').map((x) => x.label);

export const failsWords = (n: number): string => (n === 1 ? '1 check fails' : `${n} checks fail`);

/** The damage sentence, then ever shorter ways to say it on a tile. */
export const damageSay = (damage: string): string[] => [damage, damage.split(/(?<=\.)\s|[;:(]/)[0].trim(), 'Data is damaged', 'Damaged'];

export type Unsaid = 'fails' | 'damaged';

/** What the tile's words could not take: it gets a corner mark instead. */
export function unsaid(s: Pick<RoomSummary, 'area'>, notes: readonly { kind: string; lines: string[] }[], targets: boolean): Unsaid[] {
  const out: Unsaid[] = [];
  if (s.area.damage && !notes.some((n) => n.kind === 'damage')) out.push('damaged');
  if (failingChecks(s).length && !targets && !notes.some((n) => /\bfails?\b/.test(n.lines.join(' ')))) out.push('fails');
  return out;
}
