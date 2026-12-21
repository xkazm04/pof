/**
 * Where each wing's sign hangs: against an outer wall of one of the wing's own rooms, on the side the wing grows, with
 * nothing of the building between the sign and open ground. A sign keeps its size on screen, so it is anchored to the
 * wall and extends outward from it: at any zoom it cannot cover a room. Pure.
 */
import { CW, GROUP_ORDER, type Plan } from './draft';

export type SignSide = 'l' | 'r' | 't' | 'b';
export interface SignSpot { group: string; side: SignSide; x: number; y: number; w: number; count: number }

export const SIGN = { h: 32, gap: 9 } as const;
/** A sign's width on screen: the letter disc, the word in tracked capitals and the count. */
export const signWidth = (label: string, count: number) => Math.ceil(5 + 22 + 7 + label.length * 10.4 + 7 + String(count).length * 7.4 + 12);

export function signRect(s: SignSpot, v: { k: number; tx: number; ty: number }) {
  const x = v.tx + s.x * v.k, y = v.ty + s.y * v.k;
  if (s.side === 'l') return { x: x - SIGN.gap - s.w, y: y - SIGN.h / 2, w: s.w, h: SIGN.h };
  if (s.side === 'r') return { x: x + SIGN.gap, y: y - SIGN.h / 2, w: s.w, h: SIGN.h };
  return { x: x - s.w / 2, y: s.side === 't' ? y - SIGN.gap - SIGN.h : y + SIGN.gap, w: s.w, h: SIGN.h };
}

/** `side`: how much a side wall beats roof and floor (a sign on a side wall costs width, on the roof height). */
export function signSpots(plan: Plan, slab: number, side = 0.7, labelOf: (g: string) => string = (g) => g): SignSpot[] {
  const occ = (x: number, y: number) => plan.occ.has(`${x},${y}`);
  const b = plan.bounds(), out: SignSpot[] = [];
  const mid = { x: ((b.x0 + b.x1) / 2) * CW, y: (b.y0 + b.y1) / 2 };
  const openRow = (y: number, from: number, step: 1 | -1) => { for (let x = from; x >= b.x0 && x < b.x1; x += step) if (occ(x, y)) return false; return true; };
  const openCol = (x: number, from: number, step: 1 | -1) => { for (let y = from; y >= b.y0 && y < b.y1; y += step) for (let i = -1; i <= 1; i++) if (occ(x + i, y)) return false; return true; };
  const taken = new Set<string>();
  for (const g of [...new Set<string>([...GROUP_ORDER, ...plan.rooms.map((r) => r.group)])]) {
    const mine = plan.rooms.filter((r) => r.group === g);
    if (!mine.length) continue;
    let cx = 0, cy = 0, area = 0;
    for (const r of mine) { const a = r.w * r.h; cx += (r.x + r.w / 2) * CW * a; cy += (r.y + r.h / 2) * a; area += a; }
    cx /= area; cy /= area;
    const len = Math.hypot(cx - mid.x, cy - mid.y) || 1, dir = { x: (cx - mid.x) / len, y: (cy - mid.y) / len };
    let best: { p: number; side: SignSide; x: number; y: number; key: string } | null = null;
    const offer = (at: SignSide, x: number, y: number, cell: string, inset: number) => {
      if (taken.has(`${at}${cell}`)) return;
      const out2 = at === 'l' ? -dir.x : at === 'r' ? dir.x : at === 't' ? -dir.y : dir.y;
      const off = at === 'l' || at === 'r' ? Math.abs(y - cy) : Math.abs(x - cx);
      // outward first, then near the wing's middle; a notch in the wall costs the building no room; side walls beat
      // roof and floor by `side`
      const p = out2 * 1.2 - off * 0.35 + Math.min(inset, 1.5) * 0.5 + (at === 'l' || at === 'r' ? side : 0);
      if (!best || p > best.p) best = { p, side: at, x, y, key: `${at}${cell}` };
    };
    for (const r of mine) {
      for (let y = r.y; y < r.y + r.h; y++) {
        if (openRow(y, r.x - 1, -1)) offer('l', r.x * CW - slab, y + 0.5, String(y), (r.x - b.x0) * CW);
        if (openRow(y, r.x + r.w, 1)) offer('r', (r.x + r.w) * CW + slab, y + 0.5, String(y), (b.x1 - r.x - r.w) * CW);
      }
      for (let x = r.x; x < r.x + r.w; x++) {
        if (openCol(x, r.y - 1, -1)) offer('t', (x + 0.5) * CW, r.y - slab, String(x), r.y - b.y0);
        if (openCol(x, r.y + r.h, 1)) offer('b', (x + 0.5) * CW, r.y + r.h + slab, String(x), b.y1 - r.y - r.h);
      }
    }
    const hit = best as { side: SignSide; x: number; y: number; key: string } | null;
    if (!hit) continue;
    taken.add(hit.key);
    const n = Number(hit.key.slice(1));
    if (hit.side === 't' || hit.side === 'b') for (const d of [-2, -1, 1, 2]) taken.add(`${hit.side}${n + d}`);
    const count = mine.filter((r) => r.s.state !== 'proposed').length;
    out.push({ group: g, side: hit.side, x: hit.x, y: hit.y, w: signWidth(labelOf(g), count), count });
  }
  return out;
}
