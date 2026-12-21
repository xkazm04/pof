/**
 * The Overview level's shapes: each group's rooms merged into one footprint, and the largest rectangle inside it that
 * carries the group's card. Pure world units (x already in `CW`).
 */
import { CW, type Bounds, type Cell, type Plan, type PlacedRoom } from './draft';

export interface GroupShape { group: string; rooms: PlacedRoom[]; b: Bounds; rect: Cell; path: string }

function biggestRect(cells: ReadonlySet<string>, b: Bounds): Cell {
  let best: (Cell & { score: number }) | null = null;
  for (let y0 = b.y0; y0 < b.y1; y0++) for (let x0 = b.x0; x0 < b.x1; x0++) {
    if (!cells.has(`${x0},${y0}`)) continue;
    let maxW = 0;
    while (cells.has(`${x0 + maxW},${y0}`)) maxW++;
    for (let h = 1; y0 + h - 1 < b.y1; h++) {
      let w = 0;
      while (w < maxW && cells.has(`${x0 + w},${y0 + h - 1}`)) w++;
      maxW = w;
      if (!w) break;
      // a wide rectangle takes the picture beside the words; a tall one stacks them, so tall is penalised sooner
      const sw = w * CW, pen = sw >= h ? Math.max(1, sw / h / 4.5) : Math.max(1, h / sw);
      const score = (sw * h) / pen + 0.01 * h;
      if (!best || score > best.score) best = { x: x0, y: y0, w, h, score };
    }
  }
  return best ?? { x: b.x0, y: b.y0, w: 1, h: 1 };
}

/** The footprint of a set of cells as rounded, slightly inset loops (world units, x already in CW). */
function outline(cells: ReadonlySet<string>): string {
  const edges = new Map<string, [number, number][]>();
  const add = (ax: number, ay: number, bx: number, by: number) => {
    const k = `${ax},${ay}`;
    edges.set(k, [...(edges.get(k) ?? []), [bx, by]]);
  };
  for (const k of cells) {
    const [x, y] = k.split(',').map(Number);
    if (!cells.has(`${x},${y - 1}`)) add(x, y, x + 1, y);
    if (!cells.has(`${x + 1},${y}`)) add(x + 1, y, x + 1, y + 1);
    if (!cells.has(`${x},${y + 1}`)) add(x + 1, y + 1, x, y + 1);
    if (!cells.has(`${x - 1},${y}`)) add(x, y + 1, x, y);
  }
  let d = '';
  const D = 0.055, R = 0.16;
  for (const start of [...edges.keys()]) {
    while (edges.get(start)?.length) {
      const loop: [number, number][] = [];
      let cur = start.split(',').map(Number) as [number, number];
      let guard = 0;
      do {
        const list = edges.get(`${cur[0]},${cur[1]}`);
        if (!list?.length) break;
        const nx = list.shift() as [number, number];
        loop.push(cur);
        cur = nx;
      } while (`${cur[0]},${cur[1]}` !== start && ++guard < 999);
      const n = loop.length;
      const pts = loop.filter((p, i) => {
        const a = loop[(i - 1 + n) % n], b = loop[(i + 1) % n];
        return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
      });
      if (pts.length < 3) continue;
      const m = pts.length;
      const ins = pts.map((p, i) => {
        const a = pts[(i - 1 + m) % m], b = pts[(i + 1) % m];
        const d1 = [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])], d2 = [Math.sign(b[0] - p[0]), Math.sign(b[1] - p[1])];
        return [p[0] * CW + D * (-d1[1] - d2[1]), p[1] + D * (d1[0] + d2[0])] as [number, number];
      });
      ins.forEach((p, i) => {
        const a = ins[(i - 1 + m) % m], b = ins[(i + 1) % m];
        const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(R, la / 2, lb / 2);
        const A = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la], B = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb];
        d += `${i ? 'L' : 'M'}${A[0].toFixed(3)} ${A[1].toFixed(3)}Q${p[0].toFixed(3)} ${p[1].toFixed(3)} ${B[0].toFixed(3)} ${B[1].toFixed(3)}`;
      });
      d += 'Z';
    }
  }
  return d;
}

export function groupShapes(plan: Plan, order: readonly string[]): GroupShape[] {
  const out: GroupShape[] = [];
  for (const g of order) {
    const rooms = plan.rooms.filter((r) => r.group === g);
    if (!rooms.length) continue;
    const cells = new Set<string>();
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const r of rooms) {
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) cells.add(`${x},${y}`);
      b.x0 = Math.min(b.x0, r.x); b.y0 = Math.min(b.y0, r.y); b.x1 = Math.max(b.x1, r.x + r.w); b.y1 = Math.max(b.y1, r.y + r.h);
    }
    out.push({ group: g, rooms, b, rect: biggestRect(cells, b), path: outline(cells) });
  }
  return out;
}
