/**
 * A `story-arcs` row as its sequence. The arc's own story graph when one is stored under its id; otherwise the nearest
 * story this game does have, always labelled as another document: the campaign the quest packages compose (GTAI), or
 * the example graph stored for the project. Containers become bands; the reader sees beats, choices and endings.
 */
import path from 'node:path';
import { z } from 'zod';
import type { GraphDoc, GraphEdge, GraphFact, GraphNode } from '@/lib/floor/model/l2/graph';
import type { StoredRecord } from '@/lib/records/types';
import type { Cond, StoryGraph } from '@/lib/story/types';
import { parseJsonWith } from '@/lib/floor/door';
import { logDamaged } from '@/lib/game-status/damaged';
import { listQuestIds } from '@/lib/games/quests/questRead';
import { QUESTS_REL, questDirRel } from '@/lib/games/quests/questSnapshot';
import { loadLedger } from '@/lib/games/gtai-quest/loadContext';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { campaignMapOf } from '@/lib/games/story/campaignMap';
import { dependOnFile } from '../../deps';
import { hasTable, type FloorGame } from '../../game';
import { linkTo, type Built } from './built';
import { graphChecks } from './checks';
import { capital, listWords, plural, wordsOf } from './words';

const WORDS: GraphDoc['words'] = { node: 'beat', nodes: 'beats', edge: 'link', edges: 'links' };

const CondSchema = z.custom<Cond>((v) => v !== null && typeof v === 'object');
const Doc = z.object({
  nodes: z.array(z.object({
    id: z.string().min(1), kind: z.string(), class: z.string().optional(), title: z.string().optional(), text: z.string().optional(), parent: z.string().optional(), status: z.string().optional(),
    realises: z.array(z.object({ catalogId: z.string(), entityId: z.string(), role: z.string().optional() })).optional(),
  })),
  edges: z.array(z.object({
    id: z.string().min(1), from: z.string(), to: z.string(), kind: z.string(), label: z.string().optional(), optionId: z.string().optional(), when: CondSchema.optional(),
    writes: z.array(z.object({ var: z.string(), op: z.string(), value: z.unknown() })).optional(),
  })),
});
type StoryDoc = z.infer<typeof Doc>;

const OP: Readonly<Record<string, string>> = { '==': 'is', '!=': 'is not', '<=': '\u2264', '>=': '\u2265', '<': '<', '>': '>', in: 'is one of' };
const varWords = (v: string): string => wordsOf(v.replace(/\./g, '_').replace(/^q_/, ''));

export function condWords(c: Cond): string {
  if ('all' in c) return c.all.map(condWords).join(' and ');
  if ('any' in c) return c.any.map(condWords).join(' or ');
  if ('not' in c) return `not (${condWords(c.not)})`;
  if ('var' in c) return `${varWords(c.var)} ${OP[c.op] ?? c.op} ${String(c.value)}`;
  if ('flag' in c) return varWords(c.flag);
  if ('visited' in c) return `after ${varWords(c.visited)}`;
  if ('chance' in c) return `${Math.round(c.chance * 100)}% chance`;
  if ('ref' in c) return varWords(c.ref);
  if ('expr' in c) return c.expr;
  return `story point ${OP[c.axis.op] ?? c.axis.op} ${c.axis.value}`;
}

function writeWords(w: { var: string; op: string; value?: unknown }): string {
  const name = capital(varWords(w.var));
  if (w.op === 'add') return `${name} +${String(w.value)}`;
  if (w.op === 'sub') return `${name} \u2212${String(w.value)}`;
  return w.value === true ? `${name}: yes` : `${name}: ${String(w.value)}`;
}

const STATUS: Readonly<Record<string, string>> = { '[owner]': 'Decided by the owner', '[proposal]': 'A proposal, not decided' };
/** The sample line a test document carries in every line node; it is no dialogue. */
const PLACEHOLDER = /^A short line that fits its box\.$/;

export function storyDoc(doc: StoryDoc): Pick<GraphDoc, 'nodes' | 'edges' | 'entry' | 'words'> {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const kids = new Map<string, string[]>();
  for (const n of doc.nodes) if (n.parent) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id]);
  const box = (id: string) => byId.get(id)?.kind === 'container';
  const flow = doc.edges.filter((e) => e.kind !== 'contains');
  /** The beats a link into (or out of) a container really touches: the children no sibling leads to (or that lead to none). */
  const touch = (id: string, side: 'in' | 'out', above: ReadonlySet<string> = new Set()): string[] => {
    if (!box(id)) return [id];
    if (above.has(id)) return []; // a group inside itself: the checks name it
    const children = kids.get(id) ?? [];
    const inside = new Set(children);
    // A container that is linked to its own child says itself where it starts.
    const named = side === 'in' ? flow.filter((e) => e.from === id && inside.has(e.to)).map((e) => e.to) : [];
    const edgeOf = named.length ? named : children.filter((c) => !flow.some((e) => (side === 'in' ? e.to === c && inside.has(e.from) : e.from === c && inside.has(e.to))));
    return edgeOf.flatMap((c) => touch(c, side, new Set([...above, id])));
  };
  const top = (id: string): string | undefined => {
    const seen = new Set<string>();
    let p = byId.get(id)?.parent;
    while (p && byId.get(p)?.parent && !seen.has(p)) { seen.add(p); p = byId.get(p)?.parent; }
    return p;
  };
  const edges: GraphEdge[] = flow.flatMap((e): GraphEdge[] => {
    if (!byId.has(e.from) || !byId.has(e.to) || byId.get(e.to)?.parent === e.from) return [];
    const when = e.when ? capital(condWords(e.when)) : undefined;
    const label = e.kind === 'option' ? when ?? capital(wordsOf((e.optionId ?? e.label ?? 'choice').replace(/-/g, '_'))) : e.kind === 'influences' ? e.label : when ?? e.label;
    const facts: GraphFact[] = e.writes?.length ? [{ label: 'What it changes', items: e.writes.map(writeWords) }] : [];
    const kind: GraphEdge['kind'] = e.kind === 'option' ? 'choice' : e.kind === 'influences' ? 'influence' : 'go';
    return touch(e.from, 'out').flatMap((from) => touch(e.to, 'in').map((to) => ({
      id: `${e.id}:${from}:${to}`.slice(0, 200), from, to, ...(label ? { label: capital(label) } : {}), ...(when ? { condition: when } : {}), ...(facts.length ? { facts } : {}), kind,
    })));
  });
  const leaves = new Set(edges.filter((e) => e.kind !== 'influence').map((e) => e.from));
  const nodes: GraphNode[] = doc.nodes.filter((n) => n.kind !== 'container').map((n) => {
    const parent = n.parent ? byId.get(n.parent) : undefined;
    const alone = parent && (kids.get(parent.id)?.length ?? 0) === 1;
    const title = (alone ? parent.title : n.title) ?? n.title ?? capital(wordsOf(n.id));
    const line = alone && n.title !== title ? n.title : n.text && !PLACEHOLDER.test(n.text) ? n.text : undefined;
    const facts: GraphFact[] = STATUS[n.status ?? ''] ? [{ label: 'Standing', items: [STATUS[n.status ?? '']] }] : [];
    const band = top(n.id);
    return {
      id: n.id, title: title.replace(/\s*\(punchline \[open\]\)/, ', punchline still open'), ...(line ? { body: line } : {}),
      role: n.kind === 'entry' ? 'entry' : n.kind === 'ending' && !leaves.has(n.id) ? 'end' : 'step',
      ...(band && byId.get(band)?.title ? { group: byId.get(band)?.title } : {}), ...(facts.length ? { facts } : {}),
    };
  });
  return { entry: nodes.find((n) => n.role === 'entry')?.id ?? nodes[0]?.id, nodes, edges, words: WORDS };
}

/** Nodes written inside each other, one list for each circle. */
export function parentCycles(doc: StoryDoc): string[][] {
  const parentOf = new Map(doc.nodes.flatMap((n) => (n.parent ? [[n.id, n.parent] as const] : [])));
  const done = new Set<string>(), cycles: string[][] = [];
  for (const start of parentOf.keys()) {
    const chain: string[] = [];
    let at: string | undefined = start;
    while (at !== undefined && !done.has(at) && !chain.includes(at)) { chain.push(at); at = parentOf.get(at); }
    if (at !== undefined && chain.includes(at)) cycles.push(chain.slice(chain.indexOf(at)));
    for (const c of chain) done.add(c);
  }
  return cycles;
}

function cycleChecks(doc: StoryDoc): Built['checks'] {
  const title = new Map(doc.nodes.map((n) => [n.id, n.title ?? capital(wordsOf(n.id))]));
  return parentCycles(doc).map((ids, i) => ({
    key: `cycle${i}`, tone: 'warn' as const, title: 'Groups inside each other',
    text: `${listWords(ids.map((id) => title.get(id) ?? id))} ${ids.length === 1 ? 'is written inside itself' : 'are written inside each other'}, so what belongs where is not known.`, nodes: [],
  }));
}

function stored(game: FloorGame, entityId: string): { doc: StoryDoc; own: boolean } | undefined {
  if (!hasTable(game.db, 'story_graphs')) return undefined;
  const rows = game.db.prepare('SELECT graph_id AS id, json FROM story_graphs WHERE project = ? ORDER BY (graph_id = ?) DESC, updated_at DESC, graph_id').all(game.id, entityId);
  for (const row of rows) {
    const r = z.object({ id: z.string(), json: z.string() }).safeParse(row);
    const doc = r.success ? parseJsonWith(Doc, r.data.json) : undefined;
    if (r.success && doc?.ok) return { doc: doc.data, own: r.data.id === entityId };
    if (r.success) logDamaged(game.id, 'story graph', r.data.id, r.data.json);
  }
  return undefined;
}

/** The whole campaign, from the quest files; each is reported, so a kept page is read again when one is edited. */
function campaign(): { graph: StoryGraph; quests: number } {
  const root = resolveGamesRoot();
  const ledger = loadLedger(root);
  const loaded = new Set(ledger.map((q) => q.id));
  const ids = listQuestIds(root);
  dependOnFile(path.join(root, QUESTS_REL));
  for (const id of ids) dependOnFile(path.join(root, questDirRel(id), 'quest.json'));
  const map = campaignMapOf(ledger, ids.filter((id) => !loaded.has(id)));
  return { graph: map.graph, quests: map.contractCount };
}

export function buildStory(game: FloorGame, entity: StoredRecord): Built {
  const none: Built = { form: 'story', checks: [{ key: 'none', tone: 'note', title: 'No beats written', text: 'Nobody has written what happens in this arc, in what order, or how it can end.', nodes: [] }] };
  const own: Built['checks'][number] = { key: 'own', tone: 'warn', title: 'This arc is not written', text: `Nothing states the beats of \u201C${entity.name}\u201D itself.`, nodes: [] };
  if (game.id === 'gtai') {
    const c = campaign();
    const parsed = Doc.safeParse(c.graph);
    if (!parsed.success) return none;
    const g = storyDoc(parsed.data);
    const open = g.nodes.filter((n) => n.facts?.some((f) => f.items.includes(STATUS['[proposal]'])));
    return {
      form: 'story',
      graph: { ...g, relation: 'exemplar', about: `This is the whole campaign of the game, with ${plural(c.quests, 'quest', 'quests')} placed in it. \u201C${entity.name}\u201D is a separate arc and has no beats of its own yet.` },
      checks: [own, ...cycleChecks(parsed.data), ...graphChecks(g), ...(open.length ? [{ key: 'open', tone: 'note' as const, title: 'Still proposals', text: `${plural(open.length, 'beat is', 'beats are')} proposed and not decided by the owner.`, nodes: open.map((n) => n.id) }] : [])],
    };
  }
  const s = stored(game, entity.id);
  if (!s) return none;
  const g = storyDoc(s.doc);
  const links = s.doc.nodes.flatMap((n) => (n.realises ?? []).flatMap((r) => linkTo(r.catalogId, r.entityId, 'Part of this story')));
  const ends = g.nodes.filter((n) => n.role === 'end').length;
  return {
    form: 'story',
    graph: { ...g, relation: s.own ? 'own' : 'exemplar', about: s.own ? 'The beats, choices and endings of this arc.' : `An example built from this game\u2019s own quest and conversation, not the arc\u2019s final document. The conversation lines in it are stand-ins.` },
    checks: [...(s.own ? [] : [own]), ...cycleChecks(s.doc), ...graphChecks(g), ...(ends > 1 ? [{ key: 'ends', tone: 'good' as const, title: `${ends} endings`, text: `The player\u2019s choices lead to ${ends} different endings.`, nodes: g.nodes.filter((n) => n.role === 'end').map((n) => n.id) }] : [])],
    ...(links.length ? { links } : {}),
  };
}
