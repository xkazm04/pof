/**
 * A `screen-flow` record: the navigation graph a production step wrote, with the parts and buttons of each screen.
 * Without one the page says that nobody has written the flow.
 */
import type { GraphDoc, GraphEdge, GraphFact, GraphNode } from '@/lib/floor/model/l2/graph';
import { arr, obj, str } from '../catalog';
import type { Built, StepData } from './built';
import { graphChecks } from './checks';
import { capital, plainTrigger, titleAndBody, wordsOf } from './words';

const WORDS: GraphDoc['words'] = { node: 'screen', nodes: 'screens', edge: 'move', edges: 'moves' };

/** Distance from the entry, for telling a way back from a way on. */
function depths(entry: string, edges: readonly { from: string; to: string }[]): Map<string, number> {
  const d = new Map([[entry, 0]]);
  const queue = [entry];
  for (let i = 0; i < queue.length; i++) {
    for (const e of edges) if (e.from === queue[i] && !d.has(e.to)) { d.set(e.to, (d.get(e.from) ?? 0) + 1); queue.push(e.to); }
  }
  return d;
}

/** A move is a way back when it goes to an earlier screen that also leads here. */
export function markBack(entry: string, edges: readonly GraphEdge[]): GraphEdge[] {
  const d = depths(entry, edges);
  return edges.map((e) => ((d.get(e.to) ?? 0) < (d.get(e.from) ?? 0) && edges.some((x) => x.from === e.to && x.to === e.from) ? { ...e, kind: 'back' as const } : e));
}

const MODE: Readonly<Record<string, string>> = { Game: 'The game keeps every button.', UI: 'The screen takes every button.', GameAndUI: 'Buttons go to the game and to the screen.', Both: 'Buttons go to the game and to the screen.' };

function screenFacts(id: string, parts: readonly unknown[]): GraphFact[] {
  const p = parts.map(obj).find((x) => (str(x?.screen) ?? '').split('/').some((s) => s.trim() === id));
  if (!p) return [];
  const out: GraphFact[] = [];
  const sub = arr(p.subWidgets).map(str).filter((x): x is string => !!x);
  if (sub.length) out.push({ label: 'Built from', items: sub.map((w) => capital(w.replace(/WBP_\w+/g, (m) => wordsOf(m)))) });
  const mode = str(p.inputMode);
  if (mode) out.push({ label: 'Buttons', items: [MODE[mode] ?? mode] });
  if (str(p.hudBinding)) out.push({ label: 'Shows', items: [str(p.hudBinding) as string] });
  return out;
}

export function navigation(step: StepData): GraphDoc | undefined {
  const g = obj(step('Navigation Graph')?.graph);
  if (!g || (!arr(g.nodes).length && !arr(g.edges).length)) return undefined;
  const parts = arr(step('Component Inventory')?.componentInventory);
  const raw = arr(g.edges).map(obj);
  const nodes: GraphNode[] = arr(g.nodes).flatMap((x, i): GraphNode[] => {
    const n = obj(x);
    const id = str(n?.id);
    if (!id) return [];
    const loops = raw.filter((e) => e?.from === id && e.to === id).map((e) => plainTrigger(str(e?.label) ?? 'Stays here'));
    const facts = screenFacts(id, parts);
    return [{ id, ...titleAndBody(str(n?.label) ?? id), role: n?.terminal === true ? 'end' : i === 0 ? 'entry' : 'step', ...(loops.length ? { loops } : {}), ...(facts.length ? { facts } : {}) }];
  });
  const drawn = new Set(nodes.map((n) => n.id));
  const missing: GraphEdge[] = [];
  const edges: GraphEdge[] = raw.flatMap((e, i): GraphEdge[] => {
    const from = str(e?.from); const to = str(e?.to); const label = str(e?.label); const condition = str(e?.condition);
    if (!from || !to) return [];
    const edge: GraphEdge = { id: `e${i}`, from, to, ...(label ? { label: plainTrigger(label) } : {}), ...(condition ? { condition } : {}), kind: 'go' };
    if (drawn.has(from) && drawn.has(to)) return from === to ? [] : [edge];
    missing.push(edge);
    return [];
  });
  const entry = nodes[0]?.id;
  return { entry, nodes, edges: entry ? markBack(entry, edges) : edges, ...(missing.length ? { missing } : {}), relation: 'own', words: WORDS, about: 'Every screen of the game and how the player moves between them.' };
}

export function buildScreens(step: StepData): Built {
  const own = navigation(step);
  if (own) return { form: 'screens', graph: own, checks: graphChecks(own, { wayBack: true }) };
  return { form: 'screens', checks: [{ key: 'none', tone: 'note', title: 'No flow written', text: 'Nothing says yet which screens lead here or where it leads.', nodes: [] }] };
}
