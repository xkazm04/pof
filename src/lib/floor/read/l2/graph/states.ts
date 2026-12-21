/**
 * A `state-graph` row: an animation clip from the seed, and (for the rows a pipeline worked on) the state machine that
 * plays it, with its memory, rules and hooks. A row with a clip only shows the shared animation state table where that
 * table names the clip as its reference; no other row is given a state.
 */
import type { GraphCheck, GraphClip, GraphDoc, GraphEdge, GraphFact, GraphNode } from '@/lib/floor/model/l2/graph';
import { ALL_MONTAGES, STATE_NODES, type MontageEntry } from '@/lib/seed-data/sub_animation/data';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { arr, obj, str } from '../catalog';
import type { Built, StepData } from './built';
import { graphChecks, unreachable } from './checks';
import { capital, clipName, firstClause, listWords, plainRule, plural, titleAndBody, wordsOf } from './words';

const WORDS: GraphDoc['words'] = { node: 'state', nodes: 'states', edge: 'change', edges: 'changes' };

const EVENT: Readonly<Record<string, string>> = { ENTER: 'When it starts', EXIT: 'When it ends' };

/** "TargetActor null, set by ..." for the keys whose readers name a change out of this state. */
function memoryOf(state: string, blackboard: readonly unknown[]): string[] {
  const out: string[] = [];
  const uses = new RegExp(`\\b${state}->`, 'i');
  for (const x of blackboard) {
    const b = obj(x);
    const key = str(b?.key);
    if (!key || !uses.test(str(b?.usedBy) ?? '')) continue;
    const by = str(b?.updatedBy);
    out.push(`${capital(wordsOf(key.replace(/Pct$/, '')))}${by ? `: ${capital(firstClause(by))}` : ''}`);
  }
  return out;
}

function hooksOf(state: string, hooks: readonly unknown[]): GraphFact[] {
  const by = new Map<string, string[]>();
  for (const x of hooks) {
    const h = obj(x);
    const event = str(h?.event);
    if (str(h?.state) !== state || !event) continue;
    const at = /frame (\d+)/i.exec(event);
    const label = at ? `At frame ${at[1]} of the clip` : EVENT[event] ?? capital(event.toLowerCase());
    by.set(label, [...(by.get(label) ?? []), `${(str(h?.type) ?? 'Hook').replace('AnimBP', 'Animation').replace('AnimNotify', 'Clip mark').replace('StateTree task', 'Task')}: ${str(h?.binding) ?? ''}`]);
  }
  return [...by].map(([label, items]) => ({ label, items }));
}

/** The state machine a pipeline wrote for this row. */
export function stateMachine(step: StepData): GraphDoc | undefined {
  const g = obj(step('State Graph')?.graph);
  if (!g || !arr(g.nodes).length) return undefined;
  const blackboard = arr(step('Blackboard Schema')?.blackboard);
  const hooks = arr(step('Hook Points')?.hooks);
  const rules = new Map(arr(step('Transition Rules')?.transitions).map((x) => { const t = obj(x); return [`${str(t?.from)}>${str(t?.to)}`, t] as const; }));
  const nodes: GraphNode[] = arr(g.nodes).flatMap((x, i): GraphNode[] => {
    const n = obj(x);
    const id = str(n?.id);
    if (!id) return [];
    const mem = memoryOf(id, blackboard);
    const facts = [...(mem.length ? [{ label: 'What it checks', items: mem }] : []), ...hooksOf(id, hooks)];
    return [{ id, ...titleAndBody(str(n?.label) ?? id), role: n?.terminal === true ? 'end' : i === 0 ? 'entry' : 'step', ...(facts.length ? { facts } : {}) }];
  });
  const edges: GraphEdge[] = arr(g.edges).flatMap((x, i): GraphEdge[] => {
    const e = obj(x);
    const from = str(e?.from); const to = str(e?.to);
    if (!from || !to) return [];
    const raw = str(e?.label);
    const r = rules.get(`${from}>${to}`);
    const facts: GraphFact[] = [];
    if (str(r?.priority)) facts.push({ label: 'Order it is checked in', items: [str(r?.priority) as string] });
    if (str(r?.effects)) facts.push({ label: 'What it changes', items: [capital(str(r?.effects) as string)] });
    if (str(r?.ueConditionType)) facts.push({ label: 'Engine check', items: [str(r?.ueConditionType) as string] });
    return [{ id: `e${i}`, from, to, ...(raw ? { label: plainRule(raw), condition: raw.replace(/^guard:\s*/, '') } : {}), ...(facts.length ? { facts } : {}), kind: 'go' }];
  });
  return { entry: nodes[0]?.id, nodes, edges, relation: 'own', words: WORDS, about: 'The enemy state machine written for this clip.' };
}

const sharedEdges = (from: (typeof STATE_NODES)[number]): GraphEdge[] =>
  (from.transitions ?? []).map((t, i) => ({ id: `${from.name}${i}`, from: from.name, to: t.to, label: sharedLabel(t.label), condition: t.label, kind: 'go' as const }));

/** `Input.Attack` -> "Attack pressed", `State.Hit` -> "Hit": the table's tags as words. */
function sharedLabel(t: string): string {
  const input = /^Input\.(\w+)$/.exec(t);
  if (input) return `${capital(wordsOf(input[1]))} pressed`;
  const tag = /^(?:State|Combo)\.(\w+)$/.exec(t);
  if (tag) return t.startsWith('Combo') ? `Combo ${wordsOf(tag[1])}` : capital(wordsOf(tag[1]));
  return /^b[A-Z]/.test(t) ? capital(wordsOf(t.slice(1))) : t;
}

/** The shared table around the state that plays `clip`: that state, what leads into it and what it leads to. */
export function sharedState(clip: string): { graph: GraphDoc; checks: Built['checks'] } | undefined {
  const at = STATE_NODES.find((s) => s.ref === clip);
  if (!at) return undefined;
  const all = STATE_NODES.flatMap(sharedEdges);
  const edges = all.filter((e) => e.from === at.name || e.to === at.name);
  const ids = new Set([at.name, ...edges.flatMap((e) => [e.from, e.to])]);
  const table = STATE_NODES.filter((s) => ids.has(s.name));
  const nodes: GraphNode[] = table.map((s) => ({
    id: s.name, title: capital(wordsOf(s.name)), body: s.featureName, role: 'step', ...(s.name === at.name ? { here: true } : {}),
  }));
  const first = STATE_NODES[0];
  const full = { entry: first.name, nodes: STATE_NODES.map((s) => ({ id: s.name, title: s.name, role: 'step' as const })), edges: all, words: WORDS };
  const title = capital(wordsOf(at.name));
  const lost = unreachable(full).includes(at.name);
  const out = all.filter((e) => e.from === at.name).length;
  const into = all.filter((e) => e.to === at.name).length;
  return {
    graph: {
      nodes, edges, relation: 'shared', words: WORDS,
      about: `From the animation state table every character shares (${STATE_NODES.length} states). Only ${title} and its neighbours are drawn: ${title} is the state that plays this clip.`,
    },
    checks: [
      lost ? { key: 'reach', tone: 'warn', title: 'Never reached', text: `In the shared table nobody can get to ${title} from ${capital(wordsOf(first.name))}: ${into ? `only ${listWords(all.filter((e) => e.to === at.name).map((e) => capital(wordsOf(e.from))))} leads into it, and nothing leads there` : 'no state leads into it'}.`, nodes: [at.name] }
        : { key: 'reach', tone: 'good', title: 'It can be reached', text: `${title} can be reached from ${capital(wordsOf(first.name))}. ${plural(into, 'state leads', 'states lead')} straight into it.`, nodes: [] },
      out ? { key: 'dead', tone: 'good', title: 'It has a way out', text: `${title} has ${plural(out, 'way', 'ways')} out.`, nodes: [] }
        : { key: 'dead', tone: 'warn', title: 'Dead end', text: `${title} has no way out in the shared table.`, nodes: [at.name] },
      { key: 'own', tone: 'note', title: 'No rules of its own', text: 'This clip\u2019s own state machine is not written yet, so nothing says how it differs from the shared table.', nodes: [] },
    ],
  };
}

const seconds = (m: MontageEntry) => Math.round((m.totalFrames / m.fps) * 100) / 100;

function clipOf(m: MontageEntry, step: StepData): GraphClip {
  const montage = obj(step('Hook Points')?.montage);
  const marks = arr(montage?.notifies).flatMap((x) => {
    const n = obj(x);
    return typeof n?.frame === 'number' && str(n.name) ? [{ frame: n.frame, label: capital(wordsOf((str(n.name) as string).replace(/^AN_/, ''))), ...(str(n.effect) ? { text: capital(str(n.effect) as string) } : {}) }] : [];
  });
  return {
    category: m.category, frames: m.totalFrames, fps: m.fps, seconds: seconds(m), blendInS: m.blendInTime, rootMotion: m.hasRootMotion, memoryMB: m.memorySizeMB,
    ...(marks.length ? { marks } : {}),
    peers: ALL_MONTAGES.filter((p) => p.category === m.category).map((p) => ({ key: `anim-${p.id}`, name: clipName(p.name), seconds: seconds(p), blendInS: p.blendInTime, rootMotion: p.hasRootMotion })),
  };
}

/** `chase->flee (why)` as the pair it names; what stands in brackets is comment. */
const pairsOf = (list: unknown): Set<string> => new Set(arr(list).flatMap((x) =>
  [...(str(x) ?? '').replace(/\([^)]*\)/g, '').matchAll(/(\w+)\s*->\s*(\w+)/g)].map((m) => `${m[1]}>${m[2]}`.toLowerCase())));

/**
 * How far the test plan goes. It names the changes it walks, those of which it only checks the rule, and those it
 * leaves out; they are marked only when the three lists together are exactly the changes drawn.
 */
export function testedCheck(cover: Record<string, unknown> | undefined, edges: readonly GraphEdge[]): GraphCheck | undefined {
  const total = cover?.edgesTotal; const walked = cover?.edgesWalked;
  if (typeof total !== 'number' || typeof walked !== 'number') return undefined;
  const base = { key: 'tests', tone: walked < total ? 'warn' as const : 'good' as const, title: 'Tested changes', nodes: [] };
  const head = `The test plan walks ${walked} of the ${total} changes between states`;
  if (walked >= total) return { ...base, text: `${head}.` };
  const [run, rule, none] = [pairsOf(cover?.walked), pairsOf(cover?.predicateOnly), pairsOf(cover?.uncovered)];
  const drawn = edges.map((e) => ({ id: e.id, pair: `${e.from}>${e.to}`.toLowerCase() }));
  const named = new Set([...run, ...rule, ...none]);
  const whole = run.size === walked && run.size + rule.size + none.size === total && named.size === total && drawn.length === total && drawn.every((e) => named.has(e.pair));
  if (!whole) return { ...base, text: `${head}. It does not say exactly which ones the others are.` };
  const parts = [rule.size ? `it checks only the rule of ${rule.size} more` : '', none.size ? `${none.size} ${none.size === 1 ? 'is' : 'are'} not tested at all` : ''].filter(Boolean);
  return {
    ...base, text: `${head}; ${parts.join(', and ')}.`,
    marks: drawn.filter((e) => !run.has(e.pair)).map((e) => ({ edge: e.id, say: none.has(e.pair) ? 'Not tested' : 'Only its rule is checked', grave: none.has(e.pair) })),
  };
}

export function buildStates(entity: StoredCatalogEntity, step: StepData): Built {
  const m = ALL_MONTAGES.find((x) => `anim-${x.id}` === entity.id);
  const clip = m ? clipOf(m, step) : undefined;
  const graph = stateMachine(step);
  if (graph) {
    const checks = graphChecks(graph);
    const cover = obj(obj(step('Test Gate')?.gate)?.coverage);
    const tested = testedCheck(cover, graph.edges);
    if (tested) checks.push(tested);
    return { form: 'states', graph, checks, ...(clip ? { clip } : {}) };
  }
  const shared = m ? sharedState(m.name) : undefined;
  return {
    form: 'clip',
    ...(shared ? { graph: shared.graph } : {}),
    checks: shared?.checks ?? [{ key: 'none', tone: 'note', title: 'Not placed yet', text: 'No state machine names this clip, so nothing says when a character plays it.', nodes: [] }],
    ...(clip ? { clip } : {}),
  };
}
