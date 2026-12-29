/**
 * From a graph record to a drawing: what each node and link says, how big that is (measured with the page's own font),
 * and the layout that fits the stage best. Pure: the measure is passed in, so tests use an estimate.
 */
import type { GraphDoc, GraphNode } from '@/lib/floor/model/l2/graph';
import { drawnLinks, isBanded, type Anywhere, type DrawnLink } from './links';
import { layoutBands, layoutGraph, type Box, type Drawing, type Rect } from './layout';

/** Width in px of a text at a size and weight. */
export type Measure = (text: string, px: number, weight: number) => number;
/** Wide on purpose: a box that is a little too large never cuts a word. */
export const estimate: Measure = (t, px, weight) => t.length * px * (weight >= 650 ? 0.6 : 0.56);

/** How many lines a text takes in `width`, breaking at spaces (a longer word breaks inside). */
export function lines(text: string, width: number, px: number, weight: number, measure: Measure): number {
  let n = 1; let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next, px, weight) <= width) { line = next; continue; }
    if (line) n++;
    const w = measure(word, px, weight);
    if (w > width) { n += Math.ceil(w / width) - 1; }
    line = word;
  }
  return n;
}

const widest = (text: string, px: number, weight: number, measure: Measure) => Math.max(0, ...text.split(/\s+/).map((w) => measure(w, px, weight)));

export interface NodeText { kick?: string; any: string[]; title: string; body?: string; loops: string[] }
export interface Scene { drawing: Drawing & { bands?: Record<string, Rect> }; links: DrawnLink[]; text: Map<string, NodeText>; any: Map<string, Anywhere>; dir: 'down' | 'right'; fit: number }

/** The first clause of a node's line that names no engine symbol: the whole of it is in the reading column. */
export function shortBody(b: string | undefined): string | undefined {
  // What an ending sends to the game is read in the column; the box says what it means.
  const raw = b?.replace(/^Fires \u201C[^\u201D]*\u201D[;.]\s*/, '').split(/[;:]\s/).map((x) => x.trim()).find((x) => x && !/[A-Za-z]\.[A-Z]|\w_\w|::|[a-z][A-Z]\w/.test(x))?.replace(/\b([a-z]+(?:-[a-z]+){2,})\b/g, (m) => m.replace(/-/g, ' '));
  const all = raw && raw.charAt(0).toUpperCase() + raw.slice(1);
  const t = all && all.length > 74 ? all.split(/(?<=[.!?])\s+(?=[A-Z])/)[0] : all;
  return t ? (t.length > 74 ? `${t.slice(0, 72).replace(/\s+\S*$/, '').replace(/[,;]?(\s+(a|an|the|in|of|and|to|from|with|on|for|by|or))+$/i, '')}\u2026` : t) : undefined;
}

export function nodeText(n: GraphNode, doc: GraphDoc, any: ReadonlyMap<string, Anywhere>, banded: boolean): NodeText {
  const from = any.get(n.id);
  const place = n.role === 'entry' ? 'Start' : n.role === 'end' ? 'End' : undefined;
  const kick = [n.speaker, n.here ? `This ${doc.words.node === 'screen' ? 'screen' : 'clip'}` : place, !banded && !n.speaker ? n.group : undefined].filter(Boolean).join(' \u00b7 ');
  return {
    ...(kick ? { kick } : {}),
    any: from?.labels.map((label) => `From any ${doc.words.node}: ${label}`) ?? [],
    title: n.speaker && !n.title.startsWith('(') ? `\u201C${n.title}\u201D` : n.title,
    ...(shortBody(n.body) ? { body: shortBody(n.body) } : {}),
    loops: (n.loops ?? []).map((l) => `\u21BB ${l}`),
  };
}

/** The largest zoom a fit picks: past it the words in the boxes outgrow the page's own headings. */
const TOP = 1.3;

const PAD_X = 27; const PAD_Y = 19;

function sizeNode(id: string, t: NodeText, max: number, m: Measure): Box {
  const room = max - PAD_X;
  const need = [
    ...(t.kick ? [m(t.kick, 13, 650)] : []), ...t.any.map((rule) => m(rule, 13, 650)), m(t.title, 15, 700), ...(t.body ? [m(t.body, 13, 500)] : []), ...t.loops.map((l) => m(l, 13, 500)),
  ];
  const floor = Math.max(widest(t.title, 15, 700, m), widest(t.body ?? '', 13, 500, m)) + 2;
  const inner = Math.max(74, floor, Math.min(room, Math.max(...need) + 2));
  const h = (t.kick ? lines(t.kick, inner, 13, 650, m) * 17 : 0) + t.any.reduce((h, rule) => h + lines(rule, inner, 13, 650, m) * 17, 0) + lines(t.title, inner, 15, 700, m) * 19
    + (t.body ? lines(t.body, inner, 13, 500, m) * 17 : 0) + t.loops.reduce((s, l) => s + lines(l, inner, 13, 500, m) * 17, 0);
  return { id, w: Math.ceil(inner + PAD_X), h: h + PAD_Y };
}

export const twoWay = (l: DrawnLink): boolean => new Set(l.rows.map((r) => r.toward)).size > 1;

function sizeLabel(l: DrawnLink, max: number, m: Measure): { w: number; h: number } | undefined {
  const rows = l.rows.filter((r) => r.edge.label);
  if (!rows.length) return undefined;
  const arrow = twoWay(l) ? 21 : 0;
  let w = 0; let h = 0;
  for (const r of rows) {
    const pad = (r.edge.kind === 'choice' ? 22 : 14) + arrow;
    const text = r.edge.label as string;
    const inner = Math.max(widest(text, 13, 600, m) + 2, Math.min(max - pad, m(text, 13, 600) + 2));
    w = Math.max(w, inner + pad);
  }
  for (const r of rows) h += Math.max(26, lines(r.edge.label as string, w - (r.edge.kind === 'choice' ? 22 : 14) - arrow, 13, 600, m) * 17 + 4);
  return { w: Math.ceil(w), h };
}

export interface Stage { w: number; h: number }

export function buildScene(doc: GraphDoc, stage: Stage, measure: Measure = estimate): Scene {
  const banded = isBanded(doc);
  const { links, any } = drawnLinks(doc);
  const text = new Map(doc.nodes.map((n) => [n.id, nodeText(n, doc, any, banded)]));
  const fitOf = (d: Drawing) => Math.min(stage.w / d.w, stage.h / d.h);
  if (banded) {
    const groups: { key: string; ids: string[] }[] = [];
    doc.nodes.forEach((n, i) => {
      const key = n.group ?? doc.nodes.slice(i).find((x) => x.group)?.group ?? '';
      const g = groups.find((x) => x.key === key);
      if (g) g.ids.push(n.id); else groups.push({ key, ids: [n.id] });
    });
    let best: Scene | undefined;
    for (const w of [150, 168, 190, 214, 240]) {
      const bands = groups.map((g) => ({ key: g.key, boxes: g.ids.map((id) => ({ ...sizeNode(id, text.get(id) as NodeText, w, measure), w })) }));
      for (const per of [stage.w, stage.w * 1.2, 4000]) {
        const drawing = layoutBands(bands, links, per);
        const fit = fitOf(drawing);
        if (!best || fit > best.fit) best = { drawing, links, text, any, dir: 'down', fit };
      }
    }
    return best as Scene;
  }
  const memo = {};
  const spoken = doc.nodes.some((n) => n.speaker);
  let best: Scene | undefined;
  for (const nodeMax of spoken ? [164, 190, 230, 280] : [150, 190, 230, 280]) {
    const boxes = doc.nodes.map((n) => sizeNode(n.id, text.get(n.id) as NodeText, nodeMax, measure));
    for (const labelMax of [120, 160, 200, 250, 330, 420]) {
      const ins = links.map((l) => ({ id: l.id, a: l.a, b: l.b, both: twoWay(l), label: sizeLabel(l, labelMax, measure) }));
      for (const [dir, tight] of [['down', false], ['right', false], ['down', true], ['right', true]] as const) {
        const opt = { dir, entry: doc.entry, memo, ...(tight ? { gap: 14, rowGap: 11, margin: 8 } : {}) };
        const drawing = layoutGraph(boxes, ins, opt);
        const fit = fitOf(drawing);
        // A better fit wins only when it is really better, so a small resize does not turn the drawing round.
        if (!best || Math.min(fit, TOP) > Math.min(best.fit, TOP) * 1.03) best = { drawing, links, text, any, dir, fit };
      }
    }
  }
  return best as Scene;
}

export const ZOOMS = [0.925, 1, 1.15, 1.35, 1.6, 2] as const;
/** 13px words never go under 12px: the smallest zoom is the floor, and a larger drawing scrolls. */
export const fitZoom = (fit: number): number => Math.max(ZOOMS[0], Math.min(TOP, Math.floor(fit * 100) / 100));
export const stepZoom = (z: number, d: 1 | -1): number => (d > 0 ? ZOOMS.find((x) => x > z + 0.01) ?? z : [...ZOOMS].reverse().find((x) => x < z - 0.01) ?? z);
