/**
 * What the answers of a choice do, from the graph alone: where each goes, which endings it opens or closes, and what
 * depends on it later. Ids only; who says it in words is the caller's work. Guards are ignored for reach, so "can not be
 * reached from here" is certain and "can be reached" is not. Pure: no clock, no I/O.
 */
import { evalCond, hasUntypedAtom } from '@/lib/story/cond-eval';
import { buildAdjacency, buildStoryTopology, displayId, isReached } from '@/lib/story/reachability';
import { resolveContainment } from '@/lib/story/structure';
import type { Cond, StoryEdge, StoryGraph, StoryNode, StoryVariable } from '@/lib/story/types';
import { readVars, walkCond } from '@/lib/story/variables';
import { applyWrites, initialState } from '@/lib/story/walker-state';

export interface AnswerTrace {
  label?: string;
  /** The nodes its edges go to; none for an answer that is declared and not wired. */
  targets: string[];
  opens: string[];
  closes: string[];
}

export interface ChoiceTrace {
  node: StoryNode;
  answers: AnswerTrace[];
  /** Groups one answer can still get to and another can not. */
  apart: string[];
  /** Guarded ways, further on, whose guard reads something the answers leave differently. */
  readers: StoryEdge[];
  /** An ending's condition reads something the answers leave differently. */
  inEnding: boolean;
  /** It changes something only code can name: a value another system owns, or a condition nothing can read. */
  unsaid: boolean;
}

export interface EndingTrace { node: string; label?: string; unreached: boolean }

export interface StoryTrace {
  choices: ChoiceTrace[];
  endings: EndingTrace[];
  /** Where the story goes next from a node; a container's way out is walked, and said as the container. */
  next: (id: string) => string[];
}

interface Answer { key: string; label?: string; edges: StoryEdge[] }

function answersOf(node: StoryNode, out: readonly StoryEdge[]): Answer[] {
  const by = new Map<string, Answer>((node.options ?? []).map((o) => [o.id, { key: o.id, label: o.label, edges: [] }]));
  for (const e of out) {
    const key = e.optionId ?? `#${e.id}`, had = by.get(key) ?? { key, label: undefined, edges: [] };
    had.label ??= e.label;
    had.edges.push(e);
    by.set(key, had);
  }
  return [...by.values()];
}

/** What a guard asks about: variables, what was taken or visited, and whether it holds something nothing can read. */
function asked(cond: Cond, definitions: StoryGraph['definitions']) {
  const marks: string[] = [];
  walkCond(cond, (a) => { if ('flag' in a) marks.push(a.flag); else if ('visited' in a) marks.push(a.visited); }, definitions);
  return { vars: readVars(cond, definitions), marks, untyped: hasUntypedAtom(cond, definitions) };
}

/** `groupOf` names what a node belongs to (a quest): `apart` is said in groups. */
export function traceStory(graph: StoryGraph, groupOf: (nodeId: string) => string | undefined = (id) => id): StoryTrace {
  const { parentOf } = resolveContainment(graph, new Set(graph.nodes.map((n) => n.id)));
  const topo = buildStoryTopology(graph, parentOf);
  const forward = buildAdjacency(topo.arcs).forward;

  // Walked over numbers: every answer of every choice asks what is ahead, so a story of hundreds stays quick.
  const ids = [...new Set([...topo.nodeById.keys(), ...topo.arcs.flatMap((a) => [a.from, a.to])])];
  const at = new Map(ids.map((id, i) => [id, i])), N = ids.length;
  const arcs = ids.map((id) => (forward.get(id) ?? []).map((to) => at.get(to)!));
  const real = ids.map((id) => at.get(displayId(id))!);
  const names = [...new Set(ids.flatMap((id) => groupOf(displayId(id)) ?? []))], nameAt = new Map(names.map((g, i) => [g, i]));
  const group = ids.map((id) => nameAt.get(groupOf(displayId(id)) ?? '') ?? -1);
  const queue = new Int32Array(N);
  /** 1 for every real node the story can get to from these. */
  const aheadOf = (from: readonly string[]): Uint8Array => {
    const seen = new Uint8Array(N), out = new Uint8Array(N);
    let n = 0;
    const put = (i: number) => { if (!seen[i]) { seen[i] = 1; out[real[i]] = 1; queue[n++] = i; } };
    for (const id of from) { const i = at.get(id); if (i !== undefined) put(i); }
    for (let head = 0; head < n; head++) for (const to of arcs[queue[head]]) put(to);
    return out;
  };

  const guarded = [...topo.outEdges.values()].flat().filter((e) => e.when && !topo.excluded.has(e.from))
    .map((e) => ({ e, from: at.get(e.from)!, ...asked(e.when!, graph.definitions) }));
  const vars = new Map<string, StoryVariable>(graph.variables.map((v) => [v.name, v]));
  const writersOf = new Map<string, string[]>();
  for (const e of graph.edges) for (const w of e.writes ?? []) writersOf.set(w.var, [...(writersOf.get(w.var) ?? []), e.id]);
  const endings = graph.endings.filter((e) => topo.nodeById.has(e.node) && !topo.excluded.has(e.node));
  const conditions = endings.flatMap((e) => (e.when ? [asked(e.when, graph.definitions)] : []));
  const sets = new Set(graph.edges.flatMap((e) => (e.writes ?? []).filter((w) => w.op === 'push').map((w) => w.var)));

  /** The answers an ending's own condition holds after; only when nothing but this choice writes what it reads. */
  const holds = (when: Cond | undefined, answers: readonly Answer[]): (boolean | null)[] | null => {
    const read = when ? readVars(when, graph.definitions) : [];
    const own = (id: string) => answers.some((a) => a.edges.some((e) => e.id === id));
    if (!read.length || !read.every((v) => !vars.get(v)?.external && writersOf.get(v)?.every(own))) return null;
    return answers.map((a) => {
      const state = initialState(vars, sets);
      for (const e of a.edges.slice(0, 1)) applyWrites(state, e.writes, e.id, vars);
      return evalCond(when, { state, declared: new Set(vars.keys()), visited: new Set(), fired: new Set(), definitions: graph.definitions, roll: () => true, unknownHistory: true });
    });
  };

  const trace = (node: StoryNode, answers: readonly Answer[]): ChoiceTrace => {
    const self = at.get(node.id)!, ahead = answers.map((a) => aheadOf(a.edges.map((e) => e.to)));
    const count = new Uint8Array(N), differs: number[] = [];
    for (const s of ahead) for (let i = 0; i < N; i++) if (s[i] && count[i] < 255) count[i]++;
    for (let i = 0; i < N; i++) if (count[i] && count[i] < answers.length && i !== self) differs.push(i);
    const reached = ahead.map((s) => { const g = new Uint8Array(names.length); for (let i = 0; i < N; i++) if (s[i] && group[i] >= 0) g[group[i]] = 1; return g; });
    const apart = names.filter((_, g) => reached.some((r) => r[g]) && !reached.every((r) => r[g]));

    // What an answer writes: on its own edges and on the ways only it takes.
    const written = answers.map((a, k) => {
      const own = [...a.edges, ...differs.filter((i) => ahead[k][i]).flatMap((i) => topo.outEdges.get(ids[i]) ?? [])];
      const by = new Map<string, string[]>();
      for (const e of own) for (const w of e.writes ?? []) by.set(w.var, [...(by.get(w.var) ?? []), JSON.stringify([w.op, w.value ?? null])]);
      return by;
    });
    const moved = new Set([...new Set(written.flatMap((m) => [...m.keys()]))].filter((v) => new Set(written.map((m) => (m.get(v) ?? []).sort().join())).size > 1));
    const taken = new Set(answers.length > 1 ? answers.flatMap((a) => [a.key, ...a.edges.map((e) => e.to)]) : []);
    const touched = (q: { vars: string[]; marks: string[] }) => q.vars.some((v) => moved.has(v)) || q.marks.some((m) => taken.has(m));
    const later = guarded.filter((g) => g.from !== self && count[g.from]);

    const opens = answers.map(() => [] as string[]), closes = answers.map(() => [] as string[]);
    for (const end of endings) {
      const i = at.get(end.node)!, cond = holds(end.when, answers);
      const can = ahead.map((s, k) => (!s[i] || cond?.[k] === false ? false : cond ? cond[k] : true));
      if (!can.includes(true) || !can.includes(false)) continue;
      const open = can.filter((x) => x === true).length;
      // Said the short way round: the few that can, or the few that can not.
      can.forEach((x, k) => { if (x === true && open * 2 <= can.length) opens[k].push(end.node); if (x === false && open * 2 >= can.length) closes[k].push(end.node); });
    }
    return {
      node, apart,
      readers: later.filter(touched).map((g) => g.e),
      inEnding: conditions.some(touched),
      unsaid: [...moved].some((v) => vars.get(v)?.external === true) || (moved.size > 0 && (later.some((g) => g.untyped) || conditions.some((c) => c.untyped))),
      answers: answers.map((a, k) => ({ label: a.label, targets: [...new Set(a.edges.map((e) => e.to))], opens: opens[k], closes: closes[k] })),
    };
  };

  const choices = [...topo.nodeById.values()].flatMap((n) => {
    const out = (topo.outEdges.get(n.id) ?? []).filter((e) => e.kind === 'option');
    return topo.excluded.has(n.id) || !out.length ? [] : [trace(n, answersOf(n, out))];
  });
  const next = (id: string): string[] => (forward.get(id) ?? []).flatMap((to) => (displayId(to) === to ? [to] : next(to)));
  return { choices, next, endings: endings.map((e) => ({ node: e.node, label: e.label, unreached: !isReached(topo, e.node) })) };
}
