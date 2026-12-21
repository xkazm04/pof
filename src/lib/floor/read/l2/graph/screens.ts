/**
 * A `screen-flow` row. The navigation graph where a pipeline wrote one, with the parts and buttons of each screen;
 * otherwise the starting screen flow of the design seed, with this row's own screen marked.
 */
import type { GraphDoc, GraphEdge, GraphFact, GraphNode } from '@/lib/floor/model/l2/graph';
import { FLOATING_NODES, FLOW_EDGES, FLOW_NODES, HUD_CHILDREN, HUD_OVERLAYS, SCREEN_TO_FLOW } from '@/lib/seed-data/sub_ui/data';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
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
  if (!g || !arr(g.nodes).length) return undefined;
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
  const edges: GraphEdge[] = raw.flatMap((e, i): GraphEdge[] => {
    const from = str(e?.from); const to = str(e?.to); const label = str(e?.label); const condition = str(e?.condition);
    if (!from || !to || from === to) return [];
    return [{ id: `e${i}`, from, to, ...(label ? { label: plainTrigger(label) } : {}), ...(condition ? { condition } : {}), kind: 'go' }];
  });
  const entry = nodes[0]?.id;
  return { entry, nodes, edges: entry ? markBack(entry, edges) : edges, relation: 'own', words: WORDS, about: 'Every screen of the game and how the player moves between them.' };
}

/** The design seed's flow: the HUD, the screens it opens and the ways back it states. */
export function seedFlow(flowId: string): GraphDoc {
  const info = [...HUD_CHILDREN, ...HUD_OVERLAYS, ...FLOATING_NODES];
  const nodes: GraphNode[] = FLOW_NODES.map((n) => {
    const mine = info.filter((x) => SCREEN_TO_FLOW[x.id] === n.id);
    const facts: GraphFact[] = mine.length ? [
      { label: 'What it shows', items: mine.map((x) => x.description) },
      { label: 'Built from', items: mine.flatMap((x) => x.subWidgets).filter((w) => !/^U[A-Z]/.test(w)).map((w) => capital(wordsOf(w))) },
      { label: 'Buttons', items: [...new Set(mine.map((x) => MODE[x.inputMode] ?? x.inputMode))] },
    ] : [];
    return {
      id: n.id, title: n.label === 'HUD' ? 'HUD' : capital(wordsOf(n.label)), role: n.id === 'HUD' ? 'entry' : 'step',
      ...(n.group ? { body: n.group === 'Core' ? 'Always on screen' : n.group === 'Overlay' ? 'Opens over the game' : 'Floats in the world' } : {}),
      ...(n.id === flowId ? { here: true } : {}), ...(facts.length ? { facts } : {}),
    };
  });
  const edges: GraphEdge[] = FLOW_EDGES.map((e, i) => ({
    id: `s${i}`, from: e.source, to: e.target, ...(e.label ? { label: plainTrigger(e.label) } : {}), kind: e.style === 'dashed' ? 'back' : 'go',
  }));
  return { entry: 'HUD', nodes, edges, relation: 'shared', words: WORDS, about: 'From the starting screen flow all six screens share. This screen\u2019s own flow is not written yet.' };
}

export function buildScreens(entity: StoredCatalogEntity, step: StepData): Built {
  const own = navigation(step);
  if (own) return { form: 'screens', graph: own, checks: graphChecks(own, { wayBack: true }) };
  const id = entity.id.replace(/^screen-/, '');
  const graph = seedFlow(id);
  const here = graph.nodes.find((n) => n.id === id);
  if (!here) return { form: 'screens', checks: [{ key: 'none', tone: 'note', title: 'No flow written', text: 'Nothing says yet which screens lead here or where it leads.', nodes: [] }] };
  const into = graph.edges.filter((e) => e.to === id);
  const out = graph.edges.filter((e) => e.from === id);
  const floats = here.body === 'Floats in the world';
  return {
    form: 'screens', graph,
    checks: [
      { key: 'reach', tone: 'good', title: 'Opened from the HUD', text: into[0]?.label ? `It opens on \u201C${into[0].label}\u201D.` : 'It opens from the HUD.', nodes: [] },
      out.length ? { key: 'back', tone: 'good', title: 'There is a way back', text: 'The same button closes it and returns to the HUD.', nodes: [] }
        : { key: 'back', tone: floats ? 'note' : 'warn', title: 'No closing move written', text: floats ? 'It floats in the world and takes no button; the source does not say when it disappears.' : 'The source gives no way back to the HUD.', nodes: [id] },
      { key: 'own', tone: 'note', title: 'Only the starting flow', text: 'It says how the screen opens. What is on it, and what each button does there, is not written yet.', nodes: [] },
    ],
  };
}
