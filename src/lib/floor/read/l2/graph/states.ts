/**
 * A `state-graph` record: an animation clip as its record states it and, where a production step wrote one, the state
 * machine that plays it, with its memory, rules and hooks. A clip without a written machine is given no state.
 */
import type { GraphCheck, GraphClip, GraphDoc, GraphEdge, GraphFact, GraphNode } from '@/lib/floor/model/l2/graph';
import type { StoredRecord } from '@/lib/records/types';
import { arr, catalogEntities, obj, str } from '../catalog';
import type { Built, StepData } from './built';
import { graphChecks } from './checks';
import { capital, clipName, firstClause, plainRule, titleAndBody, wordsOf } from './words';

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
  const drawn = new Set(nodes.map((n) => n.id));
  const missing: GraphEdge[] = [];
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
    const edge: GraphEdge = { id: `e${i}`, from, to, ...(raw ? { label: plainRule(raw), condition: raw.replace(/^guard:\s*/, '') } : {}), ...(facts.length ? { facts } : {}), kind: 'go' };
    if (drawn.has(from) && drawn.has(to)) return [edge];
    missing.push(edge);
    return [];
  });
  return { entry: nodes[0]?.id, nodes, edges, ...(missing.length ? { missing } : {}), relation: 'own', words: WORDS, about: 'The enemy state machine written for this clip.' };
}

interface Clip { key: string; name: string; category: string; frames: number; fps: number; blendInS: number; rootMotion: boolean; memoryMB: number }

/** The clip a record describes; nothing when one of its figures is missing. */
function clipIn(e: StoredRecord): Clip | undefined {
  const d = obj(e.data), n = (k: string) => (typeof d?.[k] === 'number' && Number.isFinite(d[k]) ? d[k] : undefined);
  const category = str(d?.category), [frames, fps, blendInS, memoryMB] = [n('totalFrames'), n('fps'), n('blendInTime'), n('memorySizeMB')];
  if (!category || frames === undefined || !fps || blendInS === undefined || memoryMB === undefined) return undefined;
  return { key: e.id, name: str(d?.name) ?? e.name, category, frames, fps, blendInS, rootMotion: d?.hasRootMotion === true, memoryMB };
}
const seconds = (m: Clip) => Math.round((m.frames / m.fps) * 100) / 100;

function clipOf(m: Clip, step: StepData): GraphClip {
  const montage = obj(step('Hook Points')?.montage);
  const marks = arr(montage?.notifies).flatMap((x) => {
    const n = obj(x);
    return typeof n?.frame === 'number' && str(n.name) ? [{ frame: n.frame, label: capital(wordsOf((str(n.name) as string).replace(/^AN_/, ''))), ...(str(n.effect) ? { text: capital(str(n.effect) as string) } : {}) }] : [];
  });
  return {
    category: m.category, frames: m.frames, fps: m.fps, seconds: seconds(m), blendInS: m.blendInS, rootMotion: m.rootMotion, memoryMB: m.memoryMB,
    ...(marks.length ? { marks } : {}),
    peers: catalogEntities('state-graph').flatMap((e) => clipIn(e) ?? []).filter((p) => p.category === m.category)
      .map((p) => ({ key: p.key, name: clipName(p.name), seconds: seconds(p), blendInS: p.blendInS, rootMotion: p.rootMotion })),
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
  // The record holds what a test would walk and nothing that says it ran, so a full plan is a note, never a pass.
  const base = { key: 'tests', tone: walked < total ? 'warn' as const : 'note' as const, title: 'Test plan', nodes: [] };
  const head = `The test plan walks ${walked} of the ${total} changes between states`;
  if (walked >= total) return { ...base, text: `${head}. Nothing here says that it was run.` };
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

export function buildStates(entity: StoredRecord, step: StepData): Built {
  const m = clipIn(entity);
  const clip = m ? { clip: clipOf(m, step) } : {};
  const graph = stateMachine(step);
  if (!graph) {
    return { form: 'clip', checks: [{ key: 'none', tone: 'note', title: 'Not placed yet', text: 'No state machine names this clip, so nothing says when a character plays it.', nodes: [] }], ...clip };
  }
  const checks = graphChecks(graph);
  const tested = testedCheck(obj(obj(step('Test Gate')?.gate)?.coverage), graph.edges);
  if (tested) checks.push(tested);
  return { form: 'states', graph, checks, ...clip };
}
