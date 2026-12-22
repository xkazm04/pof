/**
 * The night plan's building. Wings keep one place in every game (Story left, Assets right, the Hall in the middle), so
 * the owner learns the building once; inside a wing the rooms share walls and take area by how much they hold.
 */
import type { RoomSummary } from '@/components/floor/plan/summary';

export interface Box { x: number; y: number; w: number; h: number }
export interface PlacedRoom extends Box { s: RoomSummary }
export interface Wing extends Box { id: string; rooms: PlacedRoom[] }
export interface Building { wings: Wing[]; hall: Box }

export const WING_HEAD = 26;
const GAP = 14;
/** The Hall takes more of the middle when few rooms share it with it. */
const hallHeight = (rooms: number, H: number) => (rooms <= 2 ? Math.min(372, H * 0.56) : Math.max(172, H * 0.37));
const CENTRE_MIN = 236;
/** Under this a room cannot hold its name and one row of windows. */
const NARROW = 112, LOW = 78;
const COLUMNS = { left: ['story', 'gameplay'], centre: ['core', 'equipment'], right: ['assets'] } as const;

export function weightOf(s: RoomSummary): number {
  if (s.state === 'no-source' || s.state === 'proposed') return 1.15;
  if (s.state === 'decision-only') return 1.4;
  const parts = s.progress ? s.progress.done + s.progress.partial + s.progress.todo : 0;
  return 1.2 + 1.05 * Math.log10(1 + Math.max(s.size, Math.min(parts, 60)));
}

/** Squarified treemap: rooms as near to square as the wing allows. */
export function squarify(items: readonly { s: RoomSummary; a: number }[], box: Box, u: number): PlacedRoom[] {
  // One pass can leave a sliver for its last room, so a few strip rules are tried and the roomiest result is kept.
  let best: PlacedRoom[] = [], least = Infinity;
  for (const turn of [0.6, 0.85, 1.15, 1.6, 2.2]) for (const look of [1, 1.3, 1.7]) {
    const got = strips(items, box, u, turn, look);
    const bad = got.reduce((n, r) => n + Math.max(0, NARROW * u - r.w) ** 1.5 + Math.max(0, LOW * u - r.h) ** 1.5 + 6 * Math.abs(Math.log(r.w / r.h / 1.35)), 0);
    if (bad < least) { least = bad; best = got; }
  }
  return best;
}

function strips(items: readonly { s: RoomSummary; a: number }[], box: Box, u: number, turn: number, look: number): PlacedRoom[] {
  const total = items.reduce((n, i) => n + i.a, 0);
  if (!total || box.w <= 0 || box.h <= 0) return [];
  const k = (box.w * box.h) / total;
  const rest = [...items].sort((p, q) => q.a - p.a).map((i) => ({ s: i.s, a: i.a * k }));
  const out: PlacedRoom[] = [];
  let { x, y, w, h } = box;
  while (rest.length) {
    // Rooms are read left to right, so a strip a little wider than tall beats a perfect square.
    const across = w >= h * turn, side = across ? h : w;
    const worst = (row: typeof rest) => {
      const sum = row.reduce((n, i) => n + i.a, 0), t = sum / side;
      return Math.max(...row.map((i) => { const l = i.a / t, rw = across ? t : l, rh = across ? l : t, r = rw / rh / look; return Math.max(r, 1 / r) * (rw < NARROW * u ? 2.5 : 1) * (rh < LOW * u ? 2 : 1); }));
    };
    const row = [rest.shift()!];
    while (rest.length && worst([...row, rest[0]]) <= worst(row)) row.push(rest.shift()!);
    const t = row.reduce((n, i) => n + i.a, 0) / side;
    let at = across ? y : x;
    for (const i of row) {
      const l = i.a / t;
      out.push(across ? { s: i.s, x, y: at, w: t, h: l } : { s: i.s, x: at, y, w: l, h: t });
      at += l;
    }
    if (across) { x += t; w -= t; } else { y += t; h -= t; }
  }
  return out;
}

export function build(sums: readonly RoomSummary[], W: number, H: number, u: number): Building {
  const known = new Set<string>([...COLUMNS.left, ...COLUMNS.centre, ...COLUMNS.right]);
  const inWing = (id: string) => sums.filter((s) => (s.group === id || (id === 'core' && !known.has(s.group))) && s.state !== 'not-in-genre').map((s) => ({ s, a: weightOf(s) }));
  const wings = new Map([...known].map((id) => [id, inWing(id)]));
  const sum = (id: string) => (wings.get(id) ?? []).reduce((n, i) => n + i.a, 0);
  const col = (ids: readonly string[]) => { const on = ids.filter((id) => sum(id) > 0); return { on, a: on.reduce((n, id) => n + sum(id), 0) }; };
  const L = col(COLUMNS.left), C = col(COLUMNS.centre), R = col(COLUMNS.right);
  const HALL_H = hallHeight(C.on.reduce((n, id) => n + (wings.get(id)?.length ?? 0), 0), H);
  const hs = (c: { on: string[] }) => H - GAP * Math.max(0, c.on.length - 1) - WING_HEAD * c.on.length;
  const hc = H - HALL_H - GAP * C.on.length - WING_HEAD * C.on.length;
  const free = W - 2 * GAP;
  const per = free / (L.a / hs(L) + R.a / hs(R) + C.a / hc);
  const cw = Math.max(CENTRE_MIN, (C.a / hc) * per);
  const side = (free - cw) / (L.a / hs(L) + R.a / hs(R) || 1);
  const lw = (L.a / hs(L)) * side, rw = free - cw - lw;
  const out: Wing[] = [];
  const put = (id: string, x: number, y: number, w: number, h: number) => {
    out.push({ id, x, y, w, h, rooms: squarify(wings.get(id) ?? [], { x, y: y + WING_HEAD, w, h: h - WING_HEAD }, u) });
  };
  const stack = (c: { on: string[]; a: number }, x: number, w: number) => {
    let y = 0;
    for (const id of c.on) { const h = WING_HEAD + (sum(id) / c.a) * hs(c); put(id, x, y, w, h); y += h + GAP; }
  };
  stack(L, 0, lw);
  stack(R, lw + cw + 2 * GAP, rw);
  const cx = lw + GAP, top = sum('core'), bottom = sum('equipment');
  const th = top ? WING_HEAD + (top / C.a) * hc : 0, bh = bottom ? WING_HEAD + (bottom / C.a) * hc : 0;
  if (top) put('core', cx, 0, cw, th);
  if (bottom) put('equipment', cx, H - bh, cw, bh);
  const hy = th ? th + GAP : 0;
  return { wings: out, hall: { x: cx, y: hy, w: cw, h: H - hy - (bh ? bh + GAP : 0) } };
}
