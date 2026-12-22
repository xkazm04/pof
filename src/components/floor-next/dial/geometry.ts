/** The dial's geometry: where each room's ray stands, how its parts are cut, and where its name goes. */
import type { Cell, Lamp } from '../reading';

export const R0 = 138, STEP = 8.4, MAX = 23, RIM = R0 + STEP * MAX;
/** Half-width of the dial's own drawing, rim marks included. */
export const HALF = RIM + 32;

const at = (r: number, a: number): [number, number] => [r * Math.sin(a), -r * Math.cos(a)];
const f = (v: number) => v.toFixed(2);

/** One part of a ray, drawn pointing up; the ray itself is turned to its place. */
export function partPath(i: number, half: number, thick = STEP - 2.2): string {
  const r1 = R0 + i * STEP, r2 = r1 + thick;
  const g1 = half - 1.1 / r1, g2 = half - 1.1 / r2;
  const [ax, ay] = at(r1, -g1), [bx, by] = at(r2, -g2), [cx, cy] = at(r2, g2), [dx, dy] = at(r1, g1);
  return `M${f(ax)} ${f(ay)}L${f(bx)} ${f(by)}A${f(r2)} ${f(r2)} 0 0 1 ${f(cx)} ${f(cy)}L${f(dx)} ${f(dy)}A${f(r1)} ${f(r1)} 0 0 0 ${f(ax)} ${f(ay)}Z`;
}

/** At most `MAX` marks on a ray; beyond that each mark stands for `per` parts and the kinds keep their true shares. */
export function fold(cells: readonly Cell[]): { marks: Cell[]; per: number } {
  if (cells.length <= MAX) return { marks: [...cells], per: 1 };
  const per = Math.ceil(cells.length / MAX);
  const kinds = (['done', 'part', 'bad', 'miss', 'todo', 'unknown'] as const).map((k: Lamp) => { const x = cells.filter((c) => c.lamp === k).length / per; return { k, n: Math.floor(x), rest: x % 1 }; });
  let left = Math.ceil(cells.length / per) - kinds.reduce((c, x) => c + x.n, 0);
  for (const x of [...kinds].sort((a, b) => b.rest - a.rest)) if (left > 0 && x.rest > 0) { x.n++; left--; }
  return { marks: kinds.flatMap((x) => Array.from({ length: x.n }, (): Cell => ({ lamp: x.k }))), per };
}

export interface Spot { id: string; angle: number }
/** Rays around the circle from the top, clockwise; a wider gap where the group changes. */
export function spread(ids: readonly { id: string; group: string }[], grouped: boolean): { spots: Spot[]; half: number } {
  const gaps = grouped ? ids.filter((x, i) => x.group !== ids[(i + 1) % ids.length].group).length : 1;
  const slot = (Math.PI * 2) / (ids.length + gaps * 0.7);
  let a = slot * 0.85;
  const spots = ids.map((x, i) => { const spot = { id: x.id, angle: a }; a += slot * (grouped && ids[i + 1] && ids[i + 1].group !== x.group ? 1.7 : 1); return spot; });
  return { spots, half: Math.min(slot / 2, 0.13) };
}

export interface Wing { group: string; arc: string; along: string }
/** Each group's arc on the hub, and the path its name runs along (turned over in the lower half so it reads upright). */
export function wings(spots: readonly Spot[], groupOf: (id: string) => string, half: number): Wing[] {
  const by = new Map<string, number[]>();
  for (const s of spots) by.set(groupOf(s.id), [...(by.get(groupOf(s.id)) ?? []), s.angle]);
  const arc = (r: number, a: number, b: number, back: boolean) => { const [x1, y1] = at(r, back ? b : a), [x2, y2] = at(r, back ? a : b); return `M${f(x1)} ${f(y1)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} ${back ? 0 : 1} ${f(x2)} ${f(y2)}`; };
  return [...by].map(([group, a]) => {
    const from = Math.min(...a) - half, to = Math.max(...a) + half, mid = (from + to) / 2, low = Math.cos(mid) < 0;
    // The name may need more room than its arc: the path it runs along is always wide enough for it.
    const reach = Math.max((to - from) / 2, 0.5);
    return { group, arc: arc(R0 - 7, from, to, false), along: arc(low ? R0 - 14 : R0 - 24, mid - reach, mid + reach, low) };
  });
}

export interface Tag { id: string; side: 'l' | 'r'; y: number; angle: number }
/** Names stand in a column on each side, as near their ray's height as the names around them allow. */
export function tags(spots: readonly Spot[], height: number, line: number): Tag[] {
  const place = (side: 'l' | 'r') => {
    const mine = spots.filter((s) => (Math.sin(s.angle) >= 0) === (side === 'r')).map((s) => ({ ...s, y: -Math.cos(s.angle) * (RIM + 26) })).sort((a, b) => a.y - b.y);
    const top = -height / 2 + line / 2, end = height / 2 - line / 2;
    mine.forEach((m, i) => { m.y = Math.max(m.y, i ? mine[i - 1].y + line : top); });
    for (let i = mine.length - 1; i >= 0; i--) mine[i].y = Math.min(mine[i].y, i === mine.length - 1 ? end : mine[i + 1].y - line);
    return mine.map((m): Tag => ({ id: m.id, side, y: m.y, angle: m.angle }));
  };
  return [...place('l'), ...place('r')];
}
