/**
 * The paintable template (phase 3, plan P19, Task 11): from an asset whose meshes are unwrapped into named UV islands,
 * the images a painter (an image model) paints a costume against, at the texture's size:
 *
 * - `template-islands`: each island filled with its own flat light colour, outlined, its name printed inside with a
 *   small arrow for the island's "up", on white;
 * - `template-parts`: the islands filled with one flat colour per part id and nothing else, on a transparent ground
 *   (the machine-readable mask; `parts` is the colour-to-part table written beside it);
 * - `template-guides`: the islands' outlines and the seam marks only, in `GUIDE_COLOUR`, on a transparent ground. A
 *   seam is a chain of edges two triangles share in space whose two sides lie at different places of the texture
 *   (between two islands, or the two ends of one wrapped island); each seam gets one, two or three short ticks across
 *   both of its sides at its middle edge, so the edges that are sewn together carry the same mark;
 * - `preview-front` and `preview-back`: the first pose drawn orthographically from the front and the back, textured
 *   with `template-islands`, unlit, so the painter sees where each island and which way up it ends up; and
 *   `preview-<pose>` from the front for every other pose.
 *
 * An island is the set of pixels whose centre lies inside one of its triangles. Everything is deterministic: the same
 * asset gives byte-identical files. The generic part only: what an asset's islands and meshes are is the asset's.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { drawText, fillRect, GLYPH_H, textWidth } from './bitmapFont.ts';
import { encodePng, placeMesh, rasterize, type RasterMesh } from './flatRaster.ts';
import type { RawImage } from './texture.ts';

/** The guides' one colour, pure magenta: a colour no costume uses, so artwork that still shows it is refused. */
export const GUIDE_COLOUR: [number, number, number] = [255, 0, 255];
/** The ground of `template-islands`, and of what a painter is expected to leave between the islands. */
export const TEMPLATE_GROUND: [number, number, number] = [255, 255, 255];
/** The islands image's outlines, and its lettering and arrows (the marks a painter must paint over). */
export const OUTLINE: [number, number, number, number] = [55, 55, 55, 255];
export const INK: [number, number, number, number] = [25, 25, 25, 255];
const PREVIEW_GROUND: [number, number, number, number] = [236, 236, 236, 255];

export type IslandUp = 'up' | 'down' | 'left' | 'right';

export interface PaintIsland {
  name: string;
  part: string;
  /** Which way the world's up lies in the island; default `up` (toward row 0). */
  up?: IslandUp;
}

export interface PaintMesh {
  name: string;
  /** Metres, in the mesh's own frame. */
  positions: Float32Array;
  /** 0..1, v = 0 on the texture's top row. */
  uvs: Float32Array;
  indices: Uint32Array;
  /** Per triangle: its island's index in `PaintAsset.islands`. */
  islands: Uint16Array;
}

export interface PaintPose {
  name: string;
  placements: { mesh: number; t: [number, number, number]; r: [number, number, number, number] }[];
}

export interface PaintAsset {
  id: string;
  /** The texture's side in pixels. */
  size: number;
  islands: PaintIsland[];
  meshes: PaintMesh[];
  /** The first is drawn from the front and the back. */
  poses: PaintPose[];
}

export interface PartsTable {
  asset: string;
  size: number;
  parts: { id: string; colour: [number, number, number] }[];
  /** `colour` is the island's flat colour in `template-islands`; `bounds` x0, y0, x1, y1 (exclusive); `pixels` its area. */
  islands: { name: string; part: string; colour: [number, number, number]; bounds: [number, number, number, number]; pixels: number }[];
}

export type TemplateImageName = 'template-islands' | 'template-parts' | 'template-guides' | 'preview-front' | 'preview-back' | `preview-${string}`;

export interface TemplateImages {
  images: Record<TemplateImageName, RawImage>;
  parts: PartsTable;
}

/** An edge's two uv end points. */
export type SeamSide = [[number, number], [number, number]];

/** Two seam edges that meet turning more than this belong to different seams. */
export const SEAM_TURN_DEGREES = 50;
/** A seam shorter than this (pixels) gets no mark: the short bits where an island closes to its tip. */
export const SEAM_MARK_MIN = 30;

/** One seam: its two islands and, for each side, the uv end points of the middle edge (side `a` is island `islands[0]`'s). */
export interface Seam {
  mesh: number;
  islands: [number, number];
  a: SeamSide;
  b: SeamSide;
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** Island k's flat colour: light, hues a golden angle apart. */
export const islandColour = (k: number): [number, number, number] => hsl(k * 137.508, 0.55, 0.82);
/** Part k of n's colour in the parts mask: saturated, hues evenly apart. */
export const partColour = (k: number, n: number): [number, number, number] => hsl(7 + (k * 360) / n, 0.85, 0.5);

/** The part ids in the order their first island appears. */
export function partIds(asset: PaintAsset): string[] {
  return [...new Set(asset.islands.map((i) => i.part))];
}

/** The pixels each island covers (-1: none), and how many pixels more than one island claims. */
export function islandLabels(asset: PaintAsset): { labels: Int32Array; overlaps: number } {
  const S = asset.size;
  const labels = new Int32Array(S * S).fill(-1);
  const twice = new Uint8Array(S * S);
  let overlaps = 0;
  for (const m of asset.meshes) {
    for (let t = 0; t < m.indices.length; t += 3) {
      const k = m.islands[t / 3];
      const x = [0, 1, 2].map((j) => m.uvs[m.indices[t + j] * 2] * S);
      const y = [0, 1, 2].map((j) => m.uvs[m.indices[t + j] * 2 + 1] * S);
      const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
      if (area === 0) continue;
      const x0 = Math.max(0, Math.floor(Math.min(...x) - 0.5)), x1 = Math.min(S - 1, Math.ceil(Math.max(...x) - 0.5));
      const y0 = Math.max(0, Math.floor(Math.min(...y) - 0.5)), y1 = Math.min(S - 1, Math.ceil(Math.max(...y) - 0.5));
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const cx = px + 0.5, cy = py + 0.5;
          const w0 = ((x[1] - cx) * (y[2] - cy) - (x[2] - cx) * (y[1] - cy)) / area;
          const w1 = ((x[2] - cx) * (y[0] - cy) - (x[0] - cx) * (y[2] - cy)) / area;
          if (w0 < -1e-9 || w1 < -1e-9 || 1 - w0 - w1 < -1e-9) continue;
          const at = py * S + px;
          if (labels[at] === -1) labels[at] = k;
          else if (labels[at] !== k && twice[at] === 0) {
            twice[at] = 1;
            overlaps++;
          }
        }
      }
    }
  }
  return { labels, overlaps };
}

/** Per pixel the chessboard distance to the nearest island pixel (0 inside one) and that island. */
export function islandDistance(labels: Int32Array, size: number): { distance: Uint16Array; nearest: Int32Array } {
  const distance = new Uint16Array(size * size).fill(65535);
  const nearest = new Int32Array(size * size).fill(-1);
  const queue = new Int32Array(size * size);
  let head = 0, tail = 0;
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] < 0) continue;
    distance[i] = 0;
    nearest[i] = labels[i];
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % size, y = (i - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (distance[j] !== 65535) continue;
        distance[j] = distance[i] + 1;
        nearest[j] = nearest[i];
        queue[tail++] = j;
      }
    }
  }
  return { distance, nearest };
}

/** The island pixels on an island's edge (`width` pixels deep). */
function outlineMask(labels: Int32Array, size: number, width: number): Uint8Array {
  const out = new Uint8Array(size * size);
  const edgeOf = (i: number, ring: Uint8Array | undefined): boolean => {
    const x = i % size, y = (i - x) / size;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) return true;
      const j = ny * size + nx;
      if (ring === undefined ? labels[j] !== labels[i] : ring[j] === 1) return true;
    }
    return false;
  };
  let ring: Uint8Array | undefined;
  for (let w = 0; w < width; w++) {
    const next = new Uint8Array(size * size);
    for (let i = 0; i < labels.length; i++) if (labels[i] >= 0 && out[i] === 0 && edgeOf(i, ring)) next[i] = 1;
    for (let i = 0; i < next.length; i++) if (next[i]) out[i] = 1;
    ring = next;
  }
  return out;
}

const key3 = (p: Float32Array, v: number): string => `${Math.round(p[v * 3] * 1e5)},${Math.round(p[v * 3 + 1] * 1e5)},${Math.round(p[v * 3 + 2] * 1e5)}`;

/** The seams of every mesh (see the header) at least `SEAM_MARK_MIN` long, each once, in mesh and discovery order. */
export function seamsOf(asset: PaintAsset): Seam[] {
  const out: Seam[] = [];
  const tol = 0.5 / asset.size;
  asset.meshes.forEach((m, mi) => {
    const ids = new Map<string, number>();
    const pid = new Int32Array(m.positions.length / 3);
    for (let v = 0; v < pid.length; v++) {
      const k = key3(m.positions, v);
      let id = ids.get(k);
      if (id === undefined) ids.set(k, (id = ids.size));
      pid[v] = id;
    }
    const edges = new Map<string, { tri: number; a: number; b: number }[]>();
    for (let t = 0; t < m.indices.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = m.indices[t + e], b = m.indices[t + ((e + 1) % 3)];
        const k = pid[a] < pid[b] ? `${pid[a]}:${pid[b]}` : `${pid[b]}:${pid[a]}`;
        const list = edges.get(k) ?? [];
        list.push({ tri: t / 3, a, b });
        edges.set(k, list);
      }
    }
    const uv = (v: number): [number, number] => [m.uvs[v * 2], m.uvs[v * 2 + 1]];
    const same = (p: [number, number], q: [number, number]): boolean => Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;
    const groups = new Map<string, { islands: [number, number]; pairs: { a: SeamSide; b: SeamSide }[] }>();
    for (const list of edges.values()) {
      if (list.length !== 2) continue;
      const [e1, e2] = list;
      // e2's end points in e1's order (the same positions).
      const [c, d] = pid[e2.a] === pid[e1.a] ? [e2.a, e2.b] : [e2.b, e2.a];
      if (same(uv(e1.a), uv(c)) && same(uv(e1.b), uv(d))) continue;
      let A: { k: number; side: SeamSide } = { k: m.islands[e1.tri], side: [uv(e1.a), uv(e1.b)] };
      let B: typeof A = { k: m.islands[e2.tri], side: [uv(c), uv(d)] };
      const mid = (s: SeamSide): number => s[0][0] + s[1][0] + 1e-3 * (s[0][1] + s[1][1]);
      if (A.k > B.k || (A.k === B.k && mid(A.side) > mid(B.side))) [A, B] = [B, A];
      const gk = A.k === B.k ? `${A.k}:${A.k}` : `${A.k}:${B.k}`;
      const g = groups.get(gk) ?? { islands: [A.k, B.k] as [number, number], pairs: [] };
      g.pairs.push({ a: A.side, b: B.side });
      groups.set(gk, g);
    }
    const pt = (p: [number, number]): string => `${Math.round(p[0] * asset.size * 4)},${Math.round(p[1] * asset.size * 4)}`;
    const mv = (s: SeamSide): number[] => [(s[0][1] + s[1][1]) / 2, (s[0][0] + s[1][0]) / 2];
    for (const g of groups.values()) {
      // One seam per chain of edges joined end to end on side a (two islands may be sewn along more than one seam).
      const parent = g.pairs.map((_, i) => i);
      const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
      // Joined through a point where exactly two of the edges meet and run on nearly straight (turning less than
      // SEAM_TURN_DEGREES): two seams that meet at an island's tip (a pole) stay apart.
      const at = new Map<string, { i: number; away: [number, number] }[]>();
      g.pairs.forEach((p, i) => {
        p.a.forEach((e, k) => {
          const o = p.a[1 - k];
          const l = Math.hypot(o[0] - e[0], o[1] - e[1]) || 1;
          at.set(pt(e), [...(at.get(pt(e)) ?? []), { i, away: [(o[0] - e[0]) / l, (o[1] - e[1]) / l] }]);
        });
      });
      for (const list of at.values()) {
        if (list.length === 2 && list[0].away[0] * list[1].away[0] + list[0].away[1] * list[1].away[1] < -Math.cos((SEAM_TURN_DEGREES * Math.PI) / 180)) parent[find(list[0].i)] = find(list[1].i);
      }
      const chains = new Map<number, typeof g.pairs>();
      g.pairs.forEach((p, i) => {
        const r = find(i);
        chains.set(r, [...(chains.get(r) ?? []), p]);
      });
      // Each chain's middle edge by the a side's midpoint (v, then u); chains in the order of their first edge.
      for (const pairs of chains.values()) {
        const length = pairs.reduce((s, p) => s + Math.hypot(p.a[1][0] - p.a[0][0], p.a[1][1] - p.a[0][1]), 0) * asset.size;
        if (length < SEAM_MARK_MIN) continue;
        pairs.sort((p, q) => mv(p.a)[0] - mv(q.a)[0] || mv(p.a)[1] - mv(q.a)[1]);
        const mid = pairs[Math.floor((pairs.length - 1) / 2)];
        out.push({ mesh: mi, islands: g.islands, a: mid.a, b: mid.b });
      }
    }
  });
  return out;
}

/** Draws a 2 px line from p to q. */
function line(img: RawImage, p: [number, number], q: [number, number], rgba: readonly number[]): void {
  const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) * 2));
  for (let k = 0; k <= n; k++) {
    const x = p[0] + ((q[0] - p[0]) * k) / n, y = p[1] + ((q[1] - p[1]) * k) / n;
    fillRect(img, Math.round(x - 1), Math.round(y - 1), 2, 2, rgba);
  }
}

/** The seam ticks: for seam j, 1 + j % 3 ticks across the middle of each side, reaching out into the gap. */
function drawSeams(img: RawImage, seams: Seam[], labels: Int32Array, size: number, rgba: readonly number[]): void {
  seams.forEach((s, j) => {
    const count = 1 + (j % 3);
    for (const [side, island] of [[s.a, s.islands[0]], [s.b, s.islands[1]]] as const) {
      const p: [number, number] = [side[0][0] * size, side[0][1] * size];
      const q: [number, number] = [side[1][0] * size, side[1][1] * size];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      let n = [-d[1], d[0]];
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const probe = (k: number): number => {
        const x = Math.floor(m[0] + n[0] * k), y = Math.floor(m[1] + n[1] * k);
        return x < 0 || y < 0 || x >= size || y >= size ? -1 : labels[y * size + x];
      };
      if (probe(3) === island) n = [-n[0], -n[1]];
      for (let t = 0; t < count; t++) {
        const off = (t - (count - 1) / 2) * 5;
        const o: [number, number] = [m[0] + d[0] * off, m[1] + d[1] * off];
        line(img, [o[0] - n[0] * 2, o[1] - n[1] * 2], [o[0] + n[0] * 10, o[1] + n[1] * 10], rgba);
      }
    }
  });
}

/** The 'up' arrow's pixels in an a x a box. */
function arrowMask(a: number, up: IslandUp): boolean[][] {
  const base: boolean[][] = [];
  const head = Math.ceil(a * 0.45);
  const shaft = Math.max(1, Math.round(a * 0.28));
  for (let y = 0; y < a; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < a; x++) {
      const c = Math.abs(x + 0.5 - a / 2);
      row.push(y < head ? c <= ((y + 1) / head) * (a / 2) : c <= shaft / 2);
    }
    base.push(row);
  }
  const at = (x: number, y: number): boolean => (up === 'up' ? base[y][x] : up === 'down' ? base[a - 1 - y][x] : up === 'left' ? base[x][y] : base[a - 1 - x][y]);
  return base.map((r, y) => r.map((_, x) => at(x, y)));
}

/** Prints the island's name with its up arrow above it, at the largest of scales 3, 2, 1 that fits inside the island. */
function drawLabel(img: RawImage, labels: Int32Array, size: number, k: number, name: string, up: IslandUp, bounds: number[]): void {
  const [bx0, by0, bx1, by1] = bounds;
  const w = bx1 - bx0, h = by1 - by0;
  // A summed-area table of the island's own pixels over its bounds.
  const sat = new Int32Array((w + 1) * (h + 1));
  let cx = 0, cy = 0, n = 0;
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      const inside = labels[(by0 + y) * size + bx0 + x] === k ? 1 : 0;
      row += inside;
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
      if (inside) { cx += x; cy += y; n++; }
    }
  }
  if (n === 0) return;
  cx /= n;
  cy /= n;
  const full = (x: number, y: number, bw: number, bh: number): boolean => {
    if (x < 0 || y < 0 || x + bw > w || y + bh > h) return false;
    const s = sat[(y + bh) * (w + 1) + x + bw] - sat[y * (w + 1) + x + bw] - sat[(y + bh) * (w + 1) + x] + sat[y * (w + 1) + x];
    return s === bw * bh;
  };
  const text = name.toUpperCase();
  for (const scale of [3, 2, 1]) {
    const a = 8 * scale;
    const tw = textWidth(text, scale), th = GLYPH_H * scale;
    const bw = Math.max(tw, a), bh = a + 3 * scale + th;
    const pad = 4;
    let best: [number, number] | undefined;
    let bestD = Infinity;
    for (let y = 0; y + bh + 2 * pad <= h; y += 2) {
      for (let x = 0; x + bw + 2 * pad <= w; x += 2) {
        const d = (x + pad + bw / 2 - cx) ** 2 + (y + pad + bh / 2 - cy) ** 2;
        if (d < bestD && full(x, y, bw + 2 * pad, bh + 2 * pad)) { best = [x + pad, y + pad]; bestD = d; }
      }
    }
    if (best === undefined) continue;
    const [lx, ly] = [bx0 + best[0], by0 + best[1]];
    const mask = arrowMask(a, up);
    const ax = lx + Math.floor((bw - a) / 2);
    for (let y = 0; y < a; y++) for (let x = 0; x < a; x++) if (mask[y][x]) fillRect(img, ax + x, ly + y, 1, 1, INK);
    drawText(img, text, lx + Math.floor((bw - tw) / 2), ly + a + 3 * scale, scale, INK);
    return;
  }
}

function blank(size: number, rgba: readonly number[]): RawImage {
  const img = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) img.set(rgba, i * 4);
  return { width: size, height: size, rgba: img };
}

/** The meshes of a pose placed in the figure's frame, for the rasteriser. */
export function posedMeshes(asset: PaintAsset, pose: PaintPose): RasterMesh[] {
  return pose.placements.map((p) => placeMesh(asset.meshes[p.mesh], p.t, p.r));
}

/** The bounds of a pose's placed meshes: min and max. */
function boundsOf(meshes: RasterMesh[]): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) for (let i = 0; i < m.positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], m.positions[i]);
    max[i % 3] = Math.max(max[i % 3], m.positions[i]);
  }
  return { min, max };
}

/** One scale (pixels per metre) for every preview: the poses' largest extent fills 90 % of the side. */
export function previewScale(posed: RasterMesh[][], size: number): number {
  let extent = 0;
  for (const meshes of posed) {
    const b = boundsOf(meshes);
    const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    let r = 0;
    for (const m of meshes) for (let i = 0; i < m.positions.length; i += 3) r = Math.max(r, Math.hypot(m.positions[i] - cx, m.positions[i + 2] - cz));
    extent = Math.max(extent, b.max[1] - b.min[1], 2 * r);
  }
  return (0.9 * size) / extent;
}

/** The centre of a pose's bounds, where its pictures are centred. */
export function poseCentre(meshes: RasterMesh[]): [number, number, number] {
  const b = boundsOf(meshes);
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
}

/**
 * The `template-islands` image with what it is made of: the island labels, each island's bounds and area, the outline
 * mask, and `marks`, the pixels of its lettering and arrows (drawn in `INK`, a colour nothing else in the image uses).
 */
export function islandsImage(asset: PaintAsset): {
  image: RawImage; labels: Int32Array; outline: Uint8Array; marks: Uint8Array; bounds: number[][]; pixels: number[];
} {
  const S = asset.size;
  const { labels } = islandLabels(asset);
  const outline = outlineMask(labels, S, 2);

  const bounds = asset.islands.map(() => [S, S, 0, 0]);
  const pixels = asset.islands.map(() => 0);
  for (let i = 0; i < labels.length; i++) {
    const k = labels[i];
    if (k < 0) continue;
    const x = i % S, y = (i - x) / S;
    const b = bounds[k];
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x + 1); b[3] = Math.max(b[3], y + 1);
    pixels[k]++;
  }

  const image = blank(S, [...TEMPLATE_GROUND, 255]);
  for (let i = 0; i < labels.length; i++) if (labels[i] >= 0) image.rgba.set(outline[i] ? OUTLINE : [...islandColour(labels[i]), 255], i * 4);
  asset.islands.forEach((isl, k) => drawLabel(image, labels, S, k, isl.name, isl.up ?? 'up', bounds[k]));
  const marks = new Uint8Array(S * S);
  for (let i = 0; i < marks.length; i++) {
    const o = i * 4;
    if (image.rgba[o] === INK[0] && image.rgba[o + 1] === INK[1] && image.rgba[o + 2] === INK[2]) marks[i] = 1;
  }
  return { image, labels, outline, marks, bounds, pixels };
}

export function templateImages(asset: PaintAsset): TemplateImages {
  const S = asset.size;
  const ids = partIds(asset);
  const { image: islandsImg, labels, outline, bounds, pixels } = islandsImage(asset);
  const parts = blank(S, [0, 0, 0, 0]);
  const guides = blank(S, [0, 0, 0, 0]);
  const partOf = asset.islands.map((i) => ids.indexOf(i.part));
  for (let i = 0; i < labels.length; i++) {
    const k = labels[i];
    if (k < 0) continue;
    parts.rgba.set([...partColour(partOf[k], ids.length), 255], i * 4);
    if (outline[i]) guides.rgba.set([...GUIDE_COLOUR, 255], i * 4);
  }
  drawSeams(guides, seamsOf(asset), labels, S, [...GUIDE_COLOUR, 255]);

  const posed = asset.poses.map((p) => posedMeshes(asset, p));
  const scale = previewScale(posed, S);
  const draw = (k: number, azimuthDegrees: number): RawImage =>
    rasterize(posed[k], islandsImg, { azimuthDegrees, width: S, height: S, scale, centre: poseCentre(posed[k]) }, { background: PREVIEW_GROUND });
  const images: Record<string, RawImage> = {
    'template-islands': islandsImg,
    'template-parts': parts,
    'template-guides': guides,
    'preview-front': draw(0, 0),
    'preview-back': draw(0, 180),
  };
  for (let k = 1; k < asset.poses.length; k++) images[`preview-${asset.poses[k].name}`] = draw(k, 0);

  return {
    images: images as TemplateImages['images'],
    parts: {
      asset: asset.id,
      size: S,
      parts: ids.map((id, k) => ({ id, colour: partColour(k, ids.length) })),
      islands: asset.islands.map((isl, k) => ({ name: isl.name, part: isl.part, colour: islandColour(k), bounds: bounds[k] as [number, number, number, number], pixels: pixels[k] })),
    },
  };
}

/** Writes every template image as `<name>.png` and the parts table as `template-parts.json` into `dir`; returns the paths. */
export async function writeTemplate(dir: string, t: TemplateImages): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const paths: string[] = [];
  for (const [name, img] of Object.entries(t.images)) {
    const p = join(dir, `${name}.png`);
    await writeFile(p, await encodePng(img));
    paths.push(p);
  }
  const p = join(dir, 'template-parts.json');
  await writeFile(p, `${JSON.stringify(t.parts, null, 2)}\n`);
  paths.push(p);
  return paths;
}
