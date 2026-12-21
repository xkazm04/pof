/**
 * A small layered layout for the graph pages. Pure and deterministic: the same boxes and links always give the same
 * drawing. Labels are laid out as boxes of their own in a row between two rows of nodes, and a link that crosses a row
 * keeps a lane through it, so no node, label or line can sit on another node or label by construction:
 *   1 orient (depth-first from the entry, a link that closes a loop is turned round), 2 rank by longest path,
 *   3 put a label or a lane in every row a link crosses, 4 order the rows to cut crossings, 5 place each row by
 *   isotonic regression (nearest positions to the neighbours that keep the minimum distance), 6 curve only in the gaps.
 */
export interface Box { id: string; w: number; h: number }
export interface LinkIn { id: string; a: string; b: string; both?: boolean; label?: { w: number; h: number } }
export interface Rect { x: number; y: number; w: number; h: number }
export interface LinkOut { path: string; label?: Rect; start: Tip; end: Tip }
/** Where a line meets a node and the direction it arrives from (a unit vector pointing into the node). */
export interface Tip { x: number; y: number; dx: number; dy: number }
export interface Drawing { w: number; h: number; nodes: Record<string, Rect>; links: Record<string, LinkOut> }
export interface LayoutOptions { dir?: 'down' | 'right'; entry?: string; gap?: number; rowGap?: number; margin?: number;
  /** Filled by the first call: the order of every row depends on the links alone, so other sizes reuse it. */
  memo?: { rows?: string[][] } }

interface Item { id: string; w: number; h: number; row: number; x: number; up: Item[]; down: Item[]; node: boolean }

/** Links turned so that following them never returns: each keeps `flip` when it was turned round. */
function orient(ids: readonly string[], links: readonly LinkIn[], entry?: string): { link: LinkIn; from: string; to: string; flip: boolean }[] {
  const next = new Map<string, { link: LinkIn; to: string }[]>(ids.map((id) => [id, []]));
  for (const l of links) { next.get(l.a)?.push({ link: l, to: l.b }); if (l.both) next.get(l.b)?.push({ link: l, to: l.a }); }
  const state = new Map<string, 1 | 2>();
  const out = new Map<string, { link: LinkIn; from: string; to: string; flip: boolean }>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const { link, to } of next.get(id) ?? []) {
      if (out.has(link.id)) continue;
      const back = state.get(to) === 1;
      const [from, dest] = back ? [to, id] : [id, to];
      out.set(link.id, { link, from, to: dest, flip: from !== link.a });
      if (!state.has(to)) visit(to);
    }
    state.set(id, 2);
  };
  for (const id of [...(entry ? [entry] : []), ...ids]) if (!state.has(id)) visit(id);
  return links.flatMap((l) => { const o = out.get(l.id); return o ? [o] : []; });
}

function ranks(ids: readonly string[], arcs: readonly { from: string; to: string }[]): Map<string, number> {
  const rank = new Map(ids.map((id) => [id, 0]));
  for (let pass = 0; pass < ids.length; pass++) {
    let moved = false;
    for (const a of arcs) {
      const want = (rank.get(a.from) ?? 0) + 1;
      if (want > (rank.get(a.to) ?? 0)) { rank.set(a.to, want); moved = true; }
    }
    if (!moved) break;
  }
  return rank;
}

/** Nearest positions to `want` that keep `x[i+1] - x[i] >= sep[i]` (pool adjacent violators). */
export function spread(want: readonly number[], sep: readonly number[], weight: readonly number[]): number[] {
  const off = [0];
  for (let i = 0; i < sep.length; i++) off.push(off[i] + sep[i]);
  const pools: { sum: number; w: number; n: number }[] = [];
  want.forEach((v, i) => {
    pools.push({ sum: (v - off[i]) * weight[i], w: weight[i], n: 1 });
    while (pools.length > 1 && pools[pools.length - 2].sum / pools[pools.length - 2].w > pools[pools.length - 1].sum / pools[pools.length - 1].w) {
      const b = pools.pop() as { sum: number; w: number; n: number };
      const a = pools[pools.length - 1];
      a.sum += b.sum; a.w += b.w; a.n += b.n;
    }
  });
  return pools.flatMap((p) => Array.from({ length: p.n }, () => p.sum / p.w)).map((v, i) => v + off[i]);
}

function crossings(rows: readonly Item[][]): number {
  let n = 0;
  for (let r = 0; r + 1 < rows.length; r++) {
    const at = new Map(rows[r + 1].map((it, i) => [it, i]));
    const ends = rows[r].flatMap((it) => it.down.map((d) => at.get(d) ?? 0).sort((x, y) => x - y));
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (ends[i] > ends[j]) n++;
  }
  return n;
}

/** Crossings between the links of two neighbours, the first standing left. */
function between(left: readonly Item[], right: readonly Item[], at: ReadonlyMap<Item, number>): number {
  let n = 0;
  for (const x of left) for (const y of right) if ((at.get(x) ?? 0) > (at.get(y) ?? 0)) n++;
  return n;
}

function order(rows: Item[][]): Item[][] {
  let best = rows.map((r) => [...r]);
  let score = crossings(best);
  let cur = rows.map((r) => [...r]);
  for (let sweep = 0; sweep < 24 && score > 0; sweep++) {
    const down = sweep % 2 === 0;
    const idx = cur.map((_, i) => i);
    for (const r of down ? idx.slice(1) : idx.slice(0, -1).reverse()) {
      const ref = new Map(cur[down ? r - 1 : r + 1].map((it, i) => [it, i]));
      const key = new Map(cur[r].map((it, i) => {
        const near = (down ? it.up : it.down).map((x) => ref.get(x) ?? 0);
        return [it, near.length ? near.reduce((s, x) => s + x, 0) / near.length : i] as const;
      }));
      cur[r] = cur[r].map((it, i) => ({ it, i })).sort((x, y) => (key.get(x.it) ?? 0) - (key.get(y.it) ?? 0) || x.i - y.i).map((x) => x.it);
    }
    // Swap neighbours while that removes crossings (only the two swapped items can change the count).
    for (let better = true, guard = 0; better && guard < 6; guard++) {
      better = false;
      cur.forEach((row, r) => {
        const above = new Map((cur[r - 1] ?? []).map((it, i) => [it, i])); const below = new Map((cur[r + 1] ?? []).map((it, i) => [it, i]));
        for (let i = 0; i + 1 < row.length; i++) {
          const [a, b] = [row[i], row[i + 1]];
          if (between(a.up, b.up, above) + between(a.down, b.down, below) > between(b.up, a.up, above) + between(b.down, a.down, below)) { row[i] = b; row[i + 1] = a; better = true; }
        }
      });
    }
    const s = crossings(cur);
    if (s < score) { score = s; best = cur.map((r) => [...r]); }
    cur = cur.map((r) => [...r]);
  }
  return best;
}

const PASSES = 6;
function place(rows: Item[][], gap: number) {
  const sepOf = (a: Item, b: Item) => (a.w + b.w) / 2 + (a.node && b.node ? gap * 1.4 : gap);
  for (const row of rows) { let x = 0; row.forEach((it, i) => { x = i ? x + sepOf(row[i - 1], it) : 0; it.x = x; }); }
  const settle = (row: Item[], near: (it: Item) => Item[]) => {
    const want = row.map((it) => { const n = near(it); return n.length ? n.reduce((s, x) => s + x.x, 0) / n.length : it.x; });
    const pos = spread(want, row.slice(1).map((it, i) => sepOf(row[i], it)), row.map((it) => (near(it).length ? (it.node ? 2 : 1) : 0.05)));
    row.forEach((it, i) => { it.x = pos[i]; });
  };
  // A few sweeps settle it; more only let long links push the rows apart. The last ones weigh both sides at once.
  for (let k = 0; k < PASSES; k++) {
    rows.forEach((row, i) => { if (i) settle(row, (it) => it.up); });
    for (let i = rows.length - 2; i >= 0; i--) settle(rows[i], (it) => it.down);
    if (k >= PASSES - 5) rows.forEach((row) => settle(row, (it) => [...it.up, ...it.down]));
  }
}

const f = (n: number) => Math.round(n * 10) / 10;

export function layoutGraph(boxes: readonly Box[], linksIn: readonly LinkIn[], opt: LayoutOptions = {}): Drawing {
  const right = opt.dir === 'right';
  const gap = opt.gap ?? 22; const rowGap = opt.rowGap ?? 20; const margin = opt.margin ?? 16;
  const size = (b: { w: number; h: number }) => (right ? { w: b.h, h: b.w } : { w: b.w, h: b.h });
  const known = new Set(boxes.map((b) => b.id));
  const links = linksIn.filter((l) => known.has(l.a) && known.has(l.b) && l.a !== l.b);
  const arcs = orient(boxes.map((b) => b.id), links, opt.entry);
  const rank = ranks(boxes.map((b) => b.id), arcs);
  const last = Math.max(0, ...rank.values());
  // A node nothing links to (an outcome reached "from anywhere") goes to the last row, not beside the start.
  for (const b of boxes) if (b.id !== opt.entry && !links.some((l) => l.a === b.id || l.b === b.id)) rank.set(b.id, last);

  const rows: Item[][] = Array.from({ length: last * 2 + 1 }, () => []);
  const nodes = new Map<string, Item>();
  for (const b of boxes) {
    const it: Item = { id: b.id, ...size(b), row: (rank.get(b.id) ?? 0) * 2, x: 0, up: [], down: [], node: true };
    nodes.set(b.id, it); rows[it.row].push(it);
  }
  const load = rows.map(() => 0);
  const lanes = new Map<string, Item[]>();
  for (const a of [...arcs].sort((x, y) => span(x) - span(y))) {
    const from = nodes.get(a.from) as Item; const to = nodes.get(a.to) as Item;
    const label = a.link.label ? size(a.link.label) : undefined;
    let at = -1;
    if (label) for (let r = from.row + 1; r < to.row; r += 2) if (at < 0 || load[r] < load[at]) at = r;
    const lane: Item[] = [];
    let prev = from;
    for (let r = from.row + 1; r < to.row; r++) {
      const it: Item = { id: `${a.link.id}@${r}`, w: r === at && label ? label.w : 10, h: r === at && label ? label.h : 0, row: r, x: 0, up: [prev], down: [], node: false };
      prev.down.push(it); rows[r].push(it); load[r] += it.w; lane.push(it); prev = it;
    }
    prev.down.push(to); to.up.push(prev);
    lanes.set(a.link.id, lane);
  }
  function span(a: { from: string; to: string }) { return (rank.get(a.to) ?? 0) - (rank.get(a.from) ?? 0); }

  const held = opt.memo?.rows;
  const ordered = held ? rows.map((row, r) => { const at = new Map(held[r].map((id, i) => [id, i])); return row.sort((x, y) => (at.get(x.id) ?? 0) - (at.get(y.id) ?? 0)); }) : order(rows);
  if (opt.memo && !held) opt.memo.rows = ordered.map((row) => row.map((it) => it.id));
  place(ordered, gap);

  const low = Math.min(...ordered.flat().map((it) => it.x - it.w / 2));
  const width = Math.max(...ordered.flat().map((it) => it.x + it.w / 2)) - low + margin * 2;
  const top: number[] = []; const tall: number[] = [];
  let y = margin;
  ordered.forEach((row, r) => {
    tall[r] = Math.max(0, ...row.map((it) => it.h)); top[r] = y;
    // More links between two rows need more room to turn.
    y += tall[r] + (r + 1 < ordered.length ? rowGap + Math.min(16, row.filter((it) => !it.node).length * 1.5) : 0);
  });
  const height = y + margin;
  const cx = (it: Item) => it.x - low + margin;
  const cy = (it: Item) => top[it.row] + tall[it.row] / 2;

  /** Where each link leaves or enters a node side, spread along it in the order of what it goes to. */
  const port = new Map<string, number>();
  for (const n of nodes.values()) for (const side of ['up', 'down'] as const) {
    const near = [...n[side]].sort((p, q) => p.x - q.x || (p.id < q.id ? -1 : 1));
    const step = near.length > 1 ? Math.min(28, (n.w - 28) / (near.length - 1)) : 0;
    near.forEach((it, i) => port.set(`${n.id}|${side}|${it.id}`, cx(n) + (i - (near.length - 1) / 2) * step));
  }

  const flipPt = (px: number, py: number) => (right ? `${f(py)} ${f(px)}` : `${f(px)} ${f(py)}`);
  const rect = (it: Item): Rect => { const r = { x: cx(it) - it.w / 2, y: cy(it) - it.h / 2, w: it.w, h: it.h }; return right ? { x: f(r.y), y: f(r.x), w: r.h, h: r.w } : { x: f(r.x), y: f(r.y), w: r.w, h: r.h }; };
  const out: Drawing = { w: Math.ceil(right ? height : width), h: Math.ceil(right ? width : height), nodes: {}, links: {} };
  for (const [id, it] of nodes) out.nodes[id] = rect(it);
  for (const a of arcs) {
    const from = nodes.get(a.from) as Item; const to = nodes.get(a.to) as Item; const lane = lanes.get(a.link.id) ?? [];
    const x0 = port.get(`${from.id}|down|${(lane[0] ?? to).id}`) ?? cx(from);
    const x1 = port.get(`${to.id}|up|${(lane[lane.length - 1] ?? from).id}`) ?? cx(to);
    const y0 = cy(from) + from.h / 2; const y1 = cy(to) - to.h / 2;
    let d = `M${flipPt(x0, y0)}L${flipPt(x0, top[from.row] + tall[from.row])}`;
    let px = x0; let py = top[from.row] + tall[from.row];
    for (const it of [...lane, null]) {
      const nx = it ? cx(it) : x1; const row = it ? it.row : to.row; const ny = top[row]; const mid = (py + ny) / 2;
      d += `C${flipPt(px, mid)} ${flipPt(nx, mid)} ${flipPt(nx, ny)}`;
      px = nx; py = it ? ny + tall[row] : y1;
      d += `L${flipPt(px, py)}`;
    }
    const s = right ? { x: f(y0), y: f(x0), dx: -1, dy: 0 } : { x: f(x0), y: f(y0), dx: 0, dy: -1 };
    const e = right ? { x: f(y1), y: f(x1), dx: 1, dy: 0 } : { x: f(x1), y: f(y1), dx: 0, dy: 1 };
    const label = lane.find((it) => it.h > 0 && a.link.label);
    // `start` is always the end at `a`, whichever way the link was turned.
    out.links[a.link.id] = { path: d, ...(label ? { label: rect(label) } : {}), start: a.flip ? e : s, end: a.flip ? s : e };
  }
  return out;
}

/** Bands (acts) side by side, their steps under each other, wrapping to a new shelf when the width runs out. */
export function layoutBands(bands: readonly { key: string; boxes: readonly Box[] }[], links: readonly LinkIn[], maxWidth: number, opt: { gap?: number; head?: number; margin?: number } = {}): Drawing & { bands: Record<string, Rect> } {
  const gutter = opt.gap ?? 44; const head = opt.head ?? 40; const margin = opt.margin ?? 16; const between = 30; const pad = 12;
  const col = Math.max(...bands.flatMap((b) => b.boxes.map((x) => x.w))) + pad * 2;
  const per = Math.max(1, Math.min(bands.length, Math.floor((maxWidth - margin * 2 + gutter) / (col + gutter))));
  // Even shelves read better than one full and one nearly empty.
  const shelves = Math.ceil(bands.length / per); const perShelf = Math.ceil(bands.length / shelves);
  const out: Drawing & { bands: Record<string, Rect> } = { w: margin * 2 + perShelf * col + (perShelf - 1) * gutter, h: 0, nodes: {}, links: {}, bands: {} };
  const where = new Map<string, { shelf: number; col: number }>();
  const shelfTop: number[] = []; const shelfEnd: number[] = [];
  let y = margin;
  for (let s = 0; s < shelves; s++) {
    const row = bands.slice(s * perShelf, (s + 1) * perShelf);
    const tall = Math.max(...row.map((b) => b.boxes.reduce((h, x) => h + x.h, 0) + (b.boxes.length - 1) * between)) + head + pad;
    row.forEach((b, c) => {
      const x = margin + c * (col + gutter);
      out.bands[b.key] = { x, y, w: col, h: tall };
      let at = y + head;
      for (const box of b.boxes) { out.nodes[box.id] = { x: x + (col - box.w) / 2, y: at, w: box.w, h: box.h }; where.set(box.id, { shelf: s, col: c }); at += box.h + between; }
    });
    shelfTop[s] = y; shelfEnd[s] = y + tall;
    y += tall + gutter;
  }
  out.h = y - gutter + margin;
  for (const l of links) {
    const a = out.nodes[l.a]; const b = out.nodes[l.b]; const wa = where.get(l.a); const wb = where.get(l.b);
    if (!a || !b || !wa || !wb) continue;
    if (wa.shelf === wb.shelf && wa.col === wb.col) {
      const x = a.x + a.w / 2;
      out.links[l.id] = { path: `M${f(x)} ${f(a.y + a.h)}L${f(x)} ${f(b.y)}`, start: { x, y: a.y + a.h, dx: 0, dy: -1 }, end: { x, y: b.y, dx: 0, dy: 1 } };
      continue;
    }
    const y0 = a.y + a.h / 2; const y1 = b.y + b.h / 2; const x0 = a.x + a.w; const x1 = b.x;
    const g0 = x0 + pad + gutter / 2; const g1 = x1 - pad - gutter / 2; const lane = shelfEnd[wa.shelf] + gutter / 2;
    const pts = wa.shelf === wb.shelf ? [[g0, y0], [g0, y1]] : [[Math.min(g0, out.w - 5), y0], [Math.min(g0, out.w - 5), lane], [Math.max(g1, 5), lane], [Math.max(g1, 5), y1]];
    out.links[l.id] = { path: `M${f(x0)} ${f(y0)}${pts.map(([x, q]) => `L${f(x)} ${f(q)}`).join('')}L${f(x1)} ${f(y1)}`, start: { x: x0, y: y0, dx: -1, dy: 0 }, end: { x: x1, y: y1, dx: 1, dy: 0 } };
  }
  return out;
}
