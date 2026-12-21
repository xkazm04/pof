/**
 * Drafts the building (port of the prototype's `app/plan.js`). The Hall sits at the centre of a grid; every area becomes
 * a room on the free lot nearest the Hall inside its group's sector, sized by what it holds. Rooms are placed one by
 * one, so a later room never moves an earlier one (growth lots: a new area takes the nearest free lot). An agent's
 * structure override (`area.lot`, `area.size`) is honoured when the lot is free. Pure: summaries in, plan out.
 */
import type { RoomSummary } from './summary';

/** A cell is 1.22 wide for 1 tall (screens are wide). */
export const CW = 1.22;
/** The building's target shape, in cell units. */
const ASPECT = 1.45;
const HALL = { w: 2, h: 2 };
export const GROUP_ORDER = ['equipment', 'story', 'assets', 'gameplay', 'core'] as const;
const CLOCK = ['equipment', 'story', 'assets', 'core', 'gameplay'];
const RANK: Readonly<Record<string, number>> = { measured: 0, partial: 1, 'decision-only': 2, 'no-source': 3, 'not-in-genre': 4, proposed: 5 };

export interface Cell { x: number; y: number; w: number; h: number }
export interface PlacedRoom extends Cell { id: string; group: string; order: number; s: RoomSummary }
export interface Lot { x: number; y: number; edge: boolean; wing: string | null; taken?: string | null }
export interface WingSignSpot { group: string; x: number; y: number; count: number }
export interface Bounds { x0: number; y0: number; x1: number; y1: number }

export function roomSize(s: RoomSummary): [number, number] {
  const z = s.area.size;
  if (z) return z === 'L' ? [2, 2] : z === 'M' ? [2, 1] : [1, 1];
  if (s.state !== 'measured' && s.state !== 'partial') return [1, 1];
  const n = s.size;
  if (s.state === 'partial') return s.value !== undefined ? [2, 1] : [1, 1];
  if (s.area.roster) return n >= 30 ? [2, 2] : [2, 1];
  if (s.tech) return n >= 10 ? [2, 1] : [1, 1];
  if (n >= 100) return [3, 2];
  if (n >= 30) return [2, 2];
  if (n >= 12) return [2, 1];
  return [1, 1];
}

const key = (x: number, y: number) => `${x},${y}`;
interface Owner { id: string; group: string | null }

export class Plan {
  readonly occ = new Map<string, Owner>();
  readonly rooms: PlacedRoom[] = [];
  readonly hall: Cell = { x: 0, y: 0, w: HALL.w, h: HALL.h };
  private readonly hc = { x: HALL.w / 2, y: HALL.h / 2 };
  private readonly bx = { x0: 0, y0: 0, x1: HALL.w - 1, y1: HALL.h - 1 };
  readonly sect = new Map<string, { a: number; b: number }>();

  constructor() { this.mark(this.hall, { id: 'hall', group: null }); }

  private mark(r: Cell, owner: Owner) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) this.occ.set(key(x, y), owner);
    const b = this.bx;
    b.x0 = Math.min(b.x0, r.x); b.y0 = Math.min(b.y0, r.y);
    b.x1 = Math.max(b.x1, r.x + r.w - 1); b.y1 = Math.max(b.y1, r.y + r.h - 1);
  }

  private sectorPenalty(a: number, g: string): number {
    const sc = this.sect.get(g);
    if (!sc) return 0;
    let t = a;
    while (t < sc.a) t += 2 * Math.PI;
    while (t > sc.a + 2 * Math.PI) t -= 2 * Math.PI;
    if (t <= sc.b) return 0;
    return Math.min(t - sc.b, sc.a + 2 * Math.PI - t);
  }

  free(x: number, y: number, w: number, h: number): boolean {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (this.occ.has(key(xx, yy))) return false;
    return true;
  }

  private score(x: number, y: number, w: number, h: number, g: string): number | null {
    let same = 0, other = 0, touch = 0;
    const tally = (qx: number, qy: number) => {
      const o = this.occ.get(key(qx, qy));
      if (!o) return;
      touch++;
      if (o.id === 'hall') return;
      if (o.group === g) same++; else other++;
    };
    for (let px = x; px < x + w; px++) { tally(px, y - 1); tally(px, y + h); }
    for (let py = y; py < y + h; py++) { tally(x - 1, py); tally(x + w, py); }
    if (!touch) return null;
    const cx = x + w / 2, cy = y + h / 2, nx = (cx - this.hc.x) / ASPECT, ny = cy - this.hc.y;
    const d = Math.max(Math.abs(nx), Math.abs(ny)) + 0.3 * Math.sqrt(nx * nx + ny * ny);
    const a = Math.atan2(ny, nx);
    return d + 6 * this.sectorPenalty(a, g) - 0.2 * Math.min(touch, 8) - 0.45 * Math.min(same, 5) + 0.25 * other + 0.001 * (x + y);
  }

  place(s: RoomSummary, at?: { x: number; y: number }): PlacedRoom {
    let [w, h] = roomSize(s);
    let best: { x: number; y: number; score?: number } | null = null;
    const b = this.bx;
    if (at && this.free(at.x, at.y, w, h)) best = { x: at.x, y: at.y };
    else if (at && this.free(at.x, at.y, 1, 1)) { w = 1; h = 1; best = { x: at.x, y: at.y }; }
    if (!best) {
      for (let y = b.y0 - h - 1; y <= b.y1 + 2; y++) for (let x = b.x0 - w - 1; x <= b.x1 + 2; x++) {
        if (!this.free(x, y, w, h)) continue;
        const sc = this.score(x, y, w, h, s.group);
        if (sc === null) continue;
        if (!best || sc < (best.score ?? Infinity)) best = { x, y, score: sc };
      }
    }
    const spot = best ?? { x: b.x1 + 1, y: b.y0 };
    const r: PlacedRoom = { x: spot.x, y: spot.y, w, h, s, id: s.id, group: s.group, order: this.rooms.length };
    this.mark(r, { id: s.id, group: s.group });
    this.rooms.push(r);
    return r;
  }

  /** Frontier lots: free cells touching the building, where the game can grow. */
  lots(): Lot[] {
    const out: Lot[] = [];
    const b = this.bx;
    for (let y = b.y0 - 1; y <= b.y1 + 1; y++) for (let x = b.x0 - 1; x <= b.x1 + 1; x++) {
      if (this.occ.has(key(x, y))) continue;
      let n4 = 0, n8 = 0;
      const wing = new Map<string, number>();
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const o = this.occ.get(key(x + ox, y + oy));
        if (!o) continue;
        n8++;
        if (!ox || !oy) n4++;
        if (o.group) wing.set(o.group, (wing.get(o.group) ?? 0) + 1);
      }
      if (!n8) continue;
      let wg: string | null = null, wn = 0;
      for (const [g, n] of wing) if (n > wn) { wn = n; wg = g; }
      out.push({ x, y, edge: n4 > 0, wing: wg });
    }
    return out;
  }

  /** One sign per group, on the frontier lot furthest along the group's direction (avoiding lots `avoid` refuses). */
  wings(lots: Lot[], avoid?: (l: Lot) => boolean): WingSignSpot[] {
    const out: WingSignSpot[] = [];
    for (const l of lots) l.taken = null;
    const groups = [...new Set([...GROUP_ORDER, ...this.rooms.map((r) => r.group)])];
    for (const g of groups) {
      const mine = this.rooms.filter((r) => r.group === g);
      if (!mine.length) continue;
      let mx = 0, my = 0, ma = 0;
      for (const r of mine) { const A = r.w * r.h; mx += (r.x + r.w / 2) * A; my += (r.y + r.h / 2) * A; ma += A; }
      const vx = (mx / ma - this.hc.x) / ASPECT, vy = my / ma - this.hc.y, vl = Math.hypot(vx, vy) || 1;
      const dir = { x: vx / vl, y: vy / vl };
      let best: { p: number; lot: Lot } | null = null;
      for (const l of lots) {
        if (l.taken || avoid?.(l)) continue;
        let adj = false;
        for (let oy = -1; oy <= 1 && !adj; oy++) for (let ox = -1; ox <= 1; ox++) {
          if (this.occ.get(key(l.x + ox, l.y + oy))?.group === g) { adj = true; break; }
        }
        if (!adj) continue;
        const p = ((l.x + 0.5 - this.hc.x) / ASPECT) * dir.x + (l.y + 0.5 - this.hc.y) * dir.y;
        if (!best || p > best.p) best = { p, lot: l };
      }
      const count = mine.filter((r) => r.s.state !== 'proposed').length;
      if (best) { best.lot.taken = g; out.push({ group: g, x: best.lot.x, y: best.lot.y, count }); }
    }
    return out;
  }

  bounds(): Bounds {
    const b = this.bx;
    return { x0: b.x0, y0: b.y0, x1: b.x1 + 1, y1: b.y1 + 1 };
  }
}

/** Drafts a plan: rooms round-robin by group, measured first and biggest first, proposed areas last. */
export function draft(sums: readonly RoomSummary[]): Plan {
  const plan = new Plan();
  const groups = [...new Set([...GROUP_ORDER, ...sums.map((s) => s.group)])];
  const queues = new Map<string, RoomSummary[]>(groups.map((g) => [g, []]));
  for (const s of sums) queues.get(s.group)?.push(s);
  for (const q of queues.values()) {
    q.sort((a, b) => {
      const ra = RANK[a.state] ?? 9, rb = RANK[b.state] ?? 9;
      if (ra !== rb) return ra - rb;
      const sa = roomSize(a), sb = roomSize(b);
      return sb[0] * sb[1] - sa[0] * sa[1] || b.size - a.size;
    });
  }
  const order: RoomSummary[] = [];
  const tail: RoomSummary[] = [];
  for (let i = 0, more = true; more; i++) {
    more = false;
    for (const g of groups) {
      const s = queues.get(g)?.[i];
      if (s) { more = true; (s.state === 'proposed' ? tail : order).push(s); }
    }
  }
  const all = order.concat(tail);
  const area = new Map<string, number>();
  let tot = 0;
  for (const s of all) { const z = roomSize(s); area.set(s.group, (area.get(s.group) ?? 0) + z[0] * z[1]); tot += z[0] * z[1]; }
  let a0 = Math.PI * 0.86;
  for (const g of [...CLOCK, ...groups.filter((x) => !CLOCK.includes(x))]) {
    const n = area.get(g);
    if (!n) continue;
    const span = (2 * Math.PI * n) / tot;
    plan.sect.set(g, { a: a0, b: a0 + span });
    a0 += span;
  }
  for (const s of all) plan.place(s, s.area.lot);
  return plan;
}
