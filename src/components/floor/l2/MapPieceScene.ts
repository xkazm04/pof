/**
 * What a map page draws, as one scene in source units (metres, or the world graph's own units): the areas of the city
 * grid, the survey captures at their recorded bounds, the plan's markers, the world graph. Pure. Nothing is placed
 * that no source places: a sector without an anchor stands at the compass point its name states, and the scene says so.
 */
import type { SurveyItem } from '@pof-std/contracts';
import type { JsonValue } from '@/lib/floor/types';
import { marks, planner, sized, zoneName, type Mark, type Pt } from './mapGeometry';

type R = Record<string, JsonValue>;
/** x0, y0, x1, y1. */
export type Bounds = [number, number, number, number];

export interface Area { id: string; name: string; on: boolean; path: string; edge: string; at: Pt }
export interface Shot { file: string; box: Bounds; pxPerM?: number; base?: boolean }
export interface Piece { key: string; name: string; box: Bounds }
export interface WorldNode { id: string; name: string; at: Pt; type?: string; status?: string; here: boolean }

export interface Scene {
  kind: 'city' | 'plan' | 'capture' | 'world';
  /** Metres, or nothing when the source states no unit (then no distance and no scale bar is shown). */
  unit: 'm' | null;
  all: Bounds;
  /** What the page opens on. */
  home: Bounds;
  areas: Area[];
  shots: Shot[];
  /** Other captured places on the same map. */
  pieces: Piece[];
  marks: (Mark & { pos: Pt })[];
  /** The play area of a plan. */
  play?: Bounds;
  disc?: boolean;
  gap?: { a: Pt; b: Pt; dist: number };
  nodes: WorldNode[];
  edges: { a: Pt; b: Pt; here: boolean }[];
  /** Said under the map when a position is not a measured one. */
  note?: string;
  /** Sectors no source places and whose name is no compass point: named under the map, never left out silently. */
  unplaced?: string[];
}

const rec = (v: JsonValue | undefined): R => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);
const hull = (bs: readonly Bounds[]): Bounds => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
const four = (v: JsonValue | readonly number[] | undefined): Bounds | null => (Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number') ? [Number(v[0]), Number(v[1]), Number(v[2]), Number(v[3])] : null);

/** Survey captures a page may show: a file of the game (relative), with a size. */
export const shotsOf = (survey: readonly SurveyItem[] | undefined): SurveyItem[] =>
  (survey ?? []).filter((x) => x.file && !/^[a-z]+:|^\/|\.\./i.test(x.file) && x.widthM > 0 && x.heightM > 0);

/** The grid's zones as shapes: one path of its cells, one of its outline, and the cell its name fits best in. */
export function areasOf(cells: readonly string[], cell: number, on: readonly string[]): Area[] {
  const grid = cells.map((r) => r.split(','));
  const rows = grid.length, cols = grid[0]?.length ?? 0;
  const own = (x: number, y: number, id: string) => grid[y]?.[x] === id;
  return [...new Set(grid.flat())].map((id) => {
    let path = '', edge = '';
    let best: [number, Pt] = [-1, [0, 0]];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (!own(x, y, id)) continue;
        const [X, Y] = [x * cell, y * cell];
        path += `M${X} ${Y}h${cell}v${cell}h${-cell}z`;
        if (!own(x, y - 1, id)) edge += `M${X} ${Y}h${cell}`;
        if (!own(x, y + 1, id)) edge += `M${X} ${Y + cell}h${cell}`;
        if (!own(x - 1, y, id)) edge += `M${X} ${Y}v${cell}`;
        if (!own(x + 1, y, id)) edge += `M${X + cell} ${Y}v${cell}`;
        let room = 0;
        while (room < rows && [-1, 0, 1].every((k) => own(x + (room + 1) * k, y, id) && own(x, y + (room + 1) * k, id))) room++;
        if (room > best[0]) best = [room, [X + cell / 2, Y + cell / 2]];
      }
    }
    return { id, name: zoneName(id), on: on.includes(id), path, edge, at: best[1] };
  });
}

const COMPASS: Readonly<Record<string, Pt>> = { n: [0, -1], ne: [0.72, -0.72], e: [1, 0], se: [0.72, 0.72], s: [0, 1], sw: [-0.72, 0.72], w: [-1, 0], nw: [-0.72, -0.72], center: [0, 0], centre: [0, 0], c: [0, 0] };

function city(item: R, map: R, own: SurveyItem[]): Scene | null {
  const grid = rec(map.grid);
  const cells = list(grid.cells).map(String);
  if (!cells.length) return null;
  const metres = typeof grid.cellM === 'number';
  const cell = metres ? Number(grid.cellM) : 1;
  const on = list(map.highlight).map(String);
  const all: Bounds = [0, 0, cell * (cells[0]?.split(',').length ?? 1), cell * cells.length];
  const areas = areasOf(cells, cell, on);
  const view = rec(item.city);
  const base = rec(view.base);
  const baseBox = four(base.boundsM);
  const shots: Shot[] = metres ? own.map((v) => ({ file: v.file, box: [...v.boundsM] as Bounds, pxPerM: v.pxPerM })) : [];
  if (metres && baseBox && typeof base.file === 'string' && !shots.some((x) => x.file === base.file)) shots.unshift({ file: base.file, box: baseBox, base: true });
  const mine = shots.filter((x) => !x.base);
  const here = String(rec(item.l1).id ?? '');
  const pieces = metres ? list(view.pieces).map(rec).flatMap((p): Piece[] => { const box = four(p.boundsM); return box && p.key !== here ? [{ key: String(p.key), name: String(p.name), box }] : []; }) : [];
  const zone = cells.flatMap((r, y) => r.split(',').flatMap((z, x): Bounds[] => (on.includes(z) ? [[x * cell, y * cell, (x + 1) * cell, (y + 1) * cell]] : [])));
  return { kind: 'city', unit: metres ? 'm' : null, all, home: mine.length ? hull(mine.map((x) => x.box)) : zone.length ? hull(zone) : all, areas, shots, pieces, marks: [], nodes: [], edges: [] };
}

function plan(map: R, own: SurveyItem[]): Scene {
  const P = planner(map);
  const shots = own.slice(0, 1).map((v): Shot => { const [x0, y0] = P.at([v.boundsM[0], v.boundsM[1]]); return { file: v.file, box: [x0, y0, x0 + v.widthM, y0 + v.heightM], pxPerM: v.pxPerM }; });
  const loose = P.disc && list(map.sectors).some((x) => !Array.isArray(rec(x).anchorM));
  const ms = marks(map).flatMap((m) => {
    if (!P.disc || Array.isArray(m.raw.anchorM)) return [{ ...m, pos: P.at(m.at) }];
    const c = COMPASS[m.id.toLowerCase()];
    return c ? [{ ...m, pos: [P.w / 2 + c[0] * P.w * 0.31, P.h / 2 + c[1] * P.h * 0.31] as Pt }] : [];
  });
  const unplaced = marks(map).filter((m) => !ms.some((x) => x.i === m.i)).map((m) => m.label ?? m.id);
  const boss = ms.find((m) => m.kind === 'boss'), start = ms.find((m) => m.kind === 'spawn');
  const play: Bounds = [0, 0, P.w, P.h];
  const all = hull([play, ...shots.map((x) => x.box)]);
  return {
    kind: 'plan', unit: 'm', all, home: all, areas: [], shots, pieces: [], marks: ms, play, disc: P.disc, nodes: [], edges: [],
    ...(P.arena && boss && start ? { gap: { a: boss.pos, b: start.pos, dist: Math.hypot(boss.at[0] - start.at[0], boss.at[1] - start.at[1]) } } : {}),
    ...(unplaced.length ? { unplaced } : {}),
    ...(loose && ms.length ? { note: 'Sectors stand at the compass point in their name. No source gives their exact place.' } : {}),
  };
}

/** The graph's own coordinates, widened so names have room; it carries no distances. */
const WIDE = 1.7;
/** The room a name plate needs, in graph units at the opening zoom. */
const PLATE: Pt = [31, 14];

/** Plates that would cover each other move apart, by the shortest way, until every name can be read. */
export function spread(at: readonly Pt[], [w, h]: Pt = PLATE): Pt[] {
  const out = at.map(([x, y]): Pt => [x, y]);
  for (let round = 0; round < 80; round++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[j][0] - out[i][0], dy = out[j][1] - out[i][1];
        const ox = w - Math.abs(dx), oy = h - Math.abs(dy);
        if (ox <= 0.01 || oy <= 0.01) continue;
        moved = true;
        const axis = ox / w < oy / h ? 0 : 1, push = ((axis ? oy : ox) / 2) * ((axis ? dy : dx) < 0 ? -1 : 1);
        out[i][axis] -= push; out[j][axis] += push;
      }
    }
    if (!moved) break;
  }
  return out;
}

export function worldScene(graph: R, here: readonly string[]): Scene | null {
  const nodes = list(graph.nodes).map(rec).flatMap((n): WorldNode[] => (typeof n.x === 'number' && typeof n.y === 'number'
    ? [{ id: String(n.id), name: String(n.name ?? n.id), at: [n.x * WIDE, n.y], here: here.includes(String(n.id)), ...(typeof n.type === 'string' ? { type: n.type } : {}), ...(typeof n.status === 'string' ? { status: n.status } : {}) }] : []));
  if (!nodes.length) return null;
  spread(nodes.map((n) => n.at)).forEach((p, i) => { nodes[i].at = p; });
  const at = new Map(nodes.map((n) => [n.id, n.at]));
  const edges = list(graph.edges).map(rec).flatMap((e) => { const a = at.get(String(e.from)), b = at.get(String(e.to)); return a && b ? [{ a, b, here: here.includes(String(e.from)) || here.includes(String(e.to)) }] : []; });
  const box = hull(nodes.map((n): Bounds => [n.at[0], n.at[1], n.at[0], n.at[1]]));
  const all: Bounds = [box[0] - 15, box[1] - 7, box[2] + 15, box[3] + 7];
  return { kind: 'world', unit: null, all, home: all, areas: [], shots: [], pieces: [], marks: [], nodes, edges, note: 'Zones about where the world plan puts them. It states no distances.' };
}

/** The page's own map, or null when no source lays the place out and nothing was captured. */
export function sceneOf(item: R, survey: readonly SurveyItem[] | undefined): Scene | null {
  const map = rec(item.map);
  const own = shotsOf(survey);
  if (map.kind === 'grid') { const c = city(item, map, own); if (c) return c; }
  // A plan without a size cannot be drawn: what was captured is shown, or that nothing is.
  if ((map.kind === 'points' || map.kind === 'rects' || map.kind === 'sectors') && sized(planner(map))) return plan(map, own);
  if (map.kind === 'graph') return worldScene(map, list(map.highlight).map(String));
  if (!own.length) return null;
  const shots = own.map((v): Shot => ({ file: v.file, box: [...v.boundsM] as Bounds, pxPerM: v.pxPerM }));
  const all = hull(shots.map((x) => x.box));
  return { kind: 'capture', unit: 'm', all, home: all, areas: [], shots, pieces: [], marks: [], nodes: [], edges: [] };
}

// ── The view ────────────────────────────────────────────────────────────────────────────────────────────────
export interface View { x: number; y: number; k: number }
export interface Size { w: number; h: number }

/** The view that shows `b` whole, with `pad` pixels of air. */
export function fitView(b: Bounds, s: Size, pad = 44): View {
  const k = Math.min(Math.max(40, s.w - pad * 2) / Math.max(1e-6, b[2] - b[0]), Math.max(40, s.h - pad * 2) / Math.max(1e-6, b[3] - b[1]));
  return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, k };
}

/** How the page opens: its place filling about two thirds of the stage, so what is around it stays in sight. */
export function homeView(sc: Scene, s: Size): View {
  const v = fitView(sc.home, s);
  return sc.kind === 'city' && sc.home !== sc.all ? { ...v, k: Math.max(v.k * 0.68, fitView(sc.all, s).k) } : v;
}

export function clampView(v: View, sc: Scene, s: Size): View {
  const whole = fitView(sc.all, s).k, close = fitView(sc.home, s).k;
  const sharp = Math.max(0, ...sc.shots.map((x) => (x.pxPerM ?? 0) * 3));
  const k = Math.min(Math.max(v.k, whole * 0.85), Math.max(close * 6, sharp));
  return { k, x: Math.min(Math.max(v.x, sc.all[0]), sc.all[2]), y: Math.min(Math.max(v.y, sc.all[1]), sc.all[3]) };
}

/** Zoom by `f` around a stage point, so what is under the pointer stays there. */
export function zoomAt(v: View, f: number, px: number, py: number, sc: Scene, s: Size): View {
  const k = clampView({ ...v, k: v.k * f }, sc, s).k;
  const wx = v.x + (px - s.w / 2) / v.k, wy = v.y + (py - s.h / 2) / v.k;
  return clampView({ k, x: wx - (px - s.w / 2) / k, y: wy - (py - s.h / 2) / k }, sc, s);
}

/** The view shows (nearly) everything: no locator is needed. */
export const showsAll = (v: View, sc: Scene, s: Size): boolean => v.k <= fitView(sc.all, s).k * 1.12;
