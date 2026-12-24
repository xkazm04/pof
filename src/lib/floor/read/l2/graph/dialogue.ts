/**
 * A `dialog-trees` row as a script: who speaks, the line, the player's answers, what each answer needs and what it
 * changes. A branch the source calls unconditional carries no words.
 */
import type { GraphDoc, GraphEdge, GraphFact, GraphNode } from '@/lib/floor/model/l2/graph';
import type { StoredRecord } from '@/lib/records/types';
import { arr, obj, str } from '../catalog';
import { linkTo, type Built, type StepData } from './built';
import { graphChecks } from './checks';
import { capital, nameOf, plainRule, titleAndBody } from './words';

const WORDS: GraphDoc['words'] = { node: 'line', nodes: 'lines and outcomes', edge: 'branch', edges: 'branches' };

/** `Vael: "Follow." [Intelligence >= 14]` -> who, what, and the bracket. A label that is no spoken line is an outcome. */
export function lineOf(label: string): Pick<GraphNode, 'title' | 'body' | 'speaker' | 'player'> {
  const tag = /\[([^\]]+)\]\s*$/.exec(label)?.[1];
  const note = tag && !/^(root|terminal|\d+ choices.*)$/i.test(tag) ? capital(tag) : undefined;
  const spoken = /^([^:"\u2014]{1,40}):\s*"(.+)"/.exec(label);
  const act = /^([^:"\u2014]{1,40}):\s*\[([^\]]+)\]/.exec(label);
  const m = spoken ?? act;
  if (!m) return titleAndBody(label);
  // "Vael draws" is the speaker and what they do.
  const [who, ...does] = m[1].trim().split(' ');
  const verb = does.length && /^[a-z]/.test(does[0]) ? does.join(' ') : '';
  const speaker = verb ? who : m[1].trim();
  const body = [verb ? capital(verb) : '', spoken ? note ?? '' : ''].filter(Boolean).join(' \u00b7 ');
  return { title: spoken ? m[2] : `(${m[2]})`, speaker: speaker === 'Player' ? 'You' : speaker, ...(speaker === 'Player' ? { player: true } : {}), ...(body ? { body } : {}) };
}

/** `choice 2 - STAND DOWN (IA_DialogSelect on row 2); applies X` in its parts. */
export function branchOf(raw: string | undefined): Pick<GraphEdge, 'label' | 'condition' | 'kind' | 'facts'> {
  if (!raw || /^unconditional$/i.test(raw)) return { kind: 'go' };
  const c = /^choice\s+\d+\s*\u2014\s*([^(;]+?)\s*(?:\(([^)]*)\))?\s*(?:;\s*(.+))?$/i.exec(raw);
  if (c) return { kind: 'choice', label: nameOf(c[1]), ...(c[2] ? { condition: capital(c[2]) } : {}), ...(c[3] ? { facts: [{ label: 'What it changes', items: [capital(c[3])] }] } : {}) };
  const p = /^Player selects\s+(.+)$/i.exec(raw);
  if (p) return { kind: 'choice', label: nameOf(p[1]) };
  return { kind: 'go', label: plainRule(raw).replace(' - ', ', '), ...(/^condition:/i.test(raw) ? { condition: raw.replace(/^condition:\s*/i, '') } : {}) };
}

/** Other takes of the same line ("You again."), from the voice script: keys that extend this line's own key. */
function otherTakes(line: string, script: readonly unknown[]): string[] {
  const rows = script.map(str).flatMap((t) => { const m = /^(\S+) \[[^\]]+\] "(.+?)"/.exec(t ?? ''); return m ? [{ key: m[1], text: m[2] }] : []; });
  const own = rows.find((r) => r.text === line);
  return own ? rows.filter((r) => r.key.startsWith(`${own.key}_`)).map((r) => `${capital(r.key.slice(own.key.length + 1).replace(/_/g, ' ').toLowerCase())}: \u201C${r.text}\u201D`) : [];
}

export function branches(step: StepData): GraphDoc | undefined {
  const g = obj(step('Branch Graph')?.graph);
  if (!g || !arr(g.nodes).length) return undefined;
  const effects = Object.values(obj(step('Conditions & Effects')?.conditionsEffects) ?? {}).map(obj);
  const script = arr(step('VO Script')?.voLines);
  const nodes: GraphNode[] = arr(g.nodes).flatMap((x, i): GraphNode[] => {
    const n = obj(x);
    const id = str(n?.id); const label = str(n?.label);
    if (!id || !label) return [];
    const line = lineOf(label);
    const facts: GraphFact[] = [];
    const mine = effects.filter((e) => str(e?.node) === id);
    const needs = mine.map((e) => str(e?.condition)).filter((t): t is string => !!t);
    const does = mine.map((e) => str(e?.effect)).filter((t): t is string => !!t && !/^None\b/.test(t));
    const takes = otherTakes(line.title, script);
    if (takes.length) facts.push({ label: 'Said instead, when', items: takes });
    if (needs.length) facts.push({ label: 'What decides it', items: needs });
    if (does.length) facts.push({ label: 'What it changes', items: does });
    return [{ id, ...line, role: n?.terminal === true ? 'end' : i === 0 ? 'entry' : 'step', ...(facts.length ? { facts } : {}) }];
  });
  const drawn = new Set(nodes.map((n) => n.id));
  const all: GraphEdge[] = arr(g.edges).flatMap((x, i): GraphEdge[] => {
    const e = obj(x);
    const from = str(e?.from); const to = str(e?.to);
    return from && to ? [{ id: `e${i}`, from, to, ...branchOf(str(e?.label)) }] : [];
  });
  const edges = all.filter((e) => drawn.has(e.from) && drawn.has(e.to));
  const missing = all.filter((e) => !drawn.has(e.from) || !drawn.has(e.to));
  // A bracket that repeats the rule on the branch into the line is said once, on the branch.
  const ruled = new Set(edges.filter((e) => e.condition && e.kind === 'go').map((e) => e.to));
  for (const n of nodes) if (ruled.has(n.id) && n.speaker) delete n.body;
  return { entry: nodes[0]?.id, nodes, edges, ...(missing.length ? { missing } : {}), relation: 'own', words: WORDS, about: 'The whole conversation: every line, every answer and where it leads.' };
}

export function buildDialogue(entity: StoredRecord, step: StepData): Built {
  const graph = branches(step);
  if (!graph) return { form: 'dialogue', checks: [{ key: 'none', tone: 'note', title: 'No lines written', text: 'Nobody has written who speaks here or what the player can answer.', nodes: [] }] };
  const doc = step('Branch Graph');
  const links: NonNullable<Built['links']> = [];
  const role: Readonly<Record<string, string>> = { host: 'Speaks here', advances: 'This talk moves it forward' };
  for (const l of Array.isArray(doc?.links) ? doc.links : []) {
    const o = obj(l);
    if (str(o?.catalogId) && str(o?.entityId)) links.push(...linkTo(str(o?.catalogId) as string, str(o?.entityId) as string, role[str(o?.role) ?? ''] ?? 'Linked'));
  }
  for (const c of arr(obj(doc?.links)?.combatants)) {
    const [cat, id] = (str(c) ?? '').split('::');
    if (cat && id) links.push(...linkTo(cat, id, 'The fight this talk opens'));
  }
  const limits = arr(doc?.notCovered).map(str).filter((t): t is string => !!t);
  const checks = graphChecks(graph, { lines: true });
  const ends = new Set(graph.nodes.filter((n) => n.role === 'end').map((n) => n.id));
  if (ends.size === 1 && graph.edges.some((e) => e.kind === 'choice')) {
    checks.push({ key: 'same', tone: 'note', title: 'One outcome', text: 'Every answer ends the same way: the choice changes the words, not what happens next.', nodes: [...ends] });
  }
  return { form: 'dialogue', graph, checks, ...(links.length ? { links } : {}), ...(limits.length ? { limits } : {}) };
}
