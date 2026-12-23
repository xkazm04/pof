/**
 * The §4 / §5 / §6 MUSTs that had no finding code until the wave-4 amendment pass:
 *
 *   UNKNOWN_KIND             (§4) a node or edge `kind`, or a `profile.nodeClasses[].coreKind`,
 *                            outside the closed core set. `info`: the document is kept and read;
 *                            the finding is the report §4 obliges.
 *   GATE_WITHOUT_CONDITION   (§4, §5, wave 5) a `gate` EDGE with no `when` (one per edge); or a
 *                            gate NODE none of whose outgoing traversal edges carries a `when` (one
 *                            per node): it branches on nothing. An unguarded `then` beside a
 *                            guarded edge is the gate's DEFAULT ("else") branch and is allowed.
 *   PARENT_CONTAINS_MISMATCH (§5) `contains` mirrors `node.parent`; where both forms name a
 *                            child's parent they must agree.
 *   PRECEDENCE_NOT_TOTAL     (§6) where endings declare `precedence` it must be a total order:
 *                            a tie is `error`; some endings declaring it and others not is `warn`.
 *   DANGLING_EDGE            (§6, §8) a guard that names something the document does not have: a
 *                            `visited` node, a `flag` that is neither a node nor an option, a `ref`
 *                            to no definition, or a definition that refers back to itself.
 *
 * Split out of `structure.ts` to keep each file small. Pure: no clock, no I/O.
 */

import type { Cond, StoryEdge, StoryFinding, StoryGraph, StoryNode } from '@/lib/story/types';
import { CORE_EDGE_KINDS, CORE_NODE_KINDS } from '@/lib/story/schema';
import { isTraversalKind } from '@/lib/story/reachability';
import { structural } from '@/lib/story/structure';
import { walkCond } from '@/lib/story/variables';

const NODE_KINDS: ReadonlySet<string> = new Set(CORE_NODE_KINDS);
const EDGE_KINDS: ReadonlySet<string> = new Set(CORE_EDGE_KINDS);

/** UNKNOWN_KIND — one per node, edge and profile node class, saying how each is treated. */
export function unknownKindFindings(graph: StoryGraph, ids: ReadonlySet<string>): StoryFinding[] {
  const out: StoryFinding[] = [];
  for (const n of graph.nodes) {
    if (NODE_KINDS.has(n.kind)) continue;
    out.push(structural('UNKNOWN_KIND', [n.id], `node ${n.id} has unknown kind "${n.kind}": kept and walked as an ordinary node`));
  }
  for (const e of graph.edges) {
    if (EDGE_KINDS.has(e.kind)) continue;
    const ends = [...new Set([e.from, e.to].filter((id) => ids.has(id)))];
    out.push(structural('UNKNOWN_KIND', ends, `edge ${e.id} (${e.from} -> ${e.to}) has unknown kind "${e.kind}": kept but NOT walked, so a node reached only through it reads as unreachable`));
  }
  // A class only labels nodes (each node carries its own `kind`), so no node is named.
  for (const c of graph.profile?.nodeClasses ?? []) {
    if (NODE_KINDS.has(c.coreKind)) continue;
    out.push(structural('UNKNOWN_KIND', [], `profile node class "${c.id}" has unknown coreKind "${c.coreKind}": kept and rendered as a generic node class`));
  }
  return out;
}

/**
 * GATE_WITHOUT_CONDITION. (a) every `gate` edge with no `when`, wherever it starts. (b) every gate
 * node whose outgoing traversal edges are all unguarded and none of them is a `gate` edge: such a
 * node branches on nothing. A gate node whose unguarded edges include a `gate` edge is left to (a):
 * guarding that edge is the fix, and it turns the remaining `then` edges into the default branch,
 * so a node finding there would restate the same fact. A gate node with no traversal edge out is
 * UNDECLARED_TERMINAL's, not this. `contains` / `influences` / unknown kinds are not branches.
 */
export function gateFindings(graph: StoryGraph, nodeById: ReadonlyMap<string, StoryNode>): StoryFinding[] {
  const out: StoryFinding[] = [];
  const guarded = (e: StoryEdge) => e.when !== undefined && e.when !== null;
  const outOfGate = new Map<string, StoryEdge[]>();
  for (const e of graph.edges) {
    if (e.kind === 'gate' && !guarded(e)) {
      out.push(structural('GATE_WITHOUT_CONDITION', nodeById.has(e.from) ? [e.from] : [], `gate edge ${e.id} (${e.from} -> ${e.to}) carries no \`when\``));
    }
    if (nodeById.get(e.from)?.kind !== 'gate' || !isTraversalKind(e.kind)) continue;
    const list = outOfGate.get(e.from);
    if (list) list.push(e);
    else outOfGate.set(e.from, [e]);
  }
  for (const [gate, edges] of outOfGate) {
    if (edges.some((e) => guarded(e) || e.kind === 'gate')) continue;
    const list = edges.map((e) => `${e.kind} ${e.id} -> ${e.to}`).join(', ');
    out.push(structural('GATE_WITHOUT_CONDITION', [gate], `gate node ${gate} branches on nothing: none of its outgoing edges (${list}) carries a \`when\`. Make it an \`event\`, or guard at least one outgoing edge; unguarded \`then\` edges beside a guarded one are its default branch`));
  }
  return out;
}

/**
 * PARENT_CONTAINS_MISMATCH — per child. A child named by only one form is fine. Compared: the
 * declared `parent` (when it exists; a missing one is DANGLING_EDGE) against every `contains` edge
 * into the child whose ends both exist; and, with no declared parent, `contains` edges from two
 * different parents (a node has at most one parent, so they cannot both mirror it).
 */
export function containsFindings(graph: StoryGraph, nodeById: ReadonlyMap<string, StoryNode>): StoryFinding[] {
  const viaEdges = new Map<string, Set<string>>();
  for (const e of graph.edges) {
    if (e.kind !== 'contains' || !nodeById.has(e.from) || !nodeById.has(e.to)) continue;
    viaEdges.set(e.to, (viaEdges.get(e.to) ?? new Set<string>()).add(e.from));
  }
  const out: StoryFinding[] = [];
  for (const [child, parents] of viaEdges) {
    const declared = nodeById.get(child)!.parent;
    if (declared !== undefined) {
      if (!nodeById.has(declared)) continue;
      const others = [...parents].filter((p) => p !== declared).sort();
      if (others.length === 0) continue;
      out.push(structural('PARENT_CONTAINS_MISMATCH', [child, declared, ...others], `${child} declares parent ${declared} but a contains edge places it in ${others.join(', ')}`));
    } else if (parents.size > 1) {
      const all = [...parents].sort();
      out.push(structural('PARENT_CONTAINS_MISMATCH', [child, ...all], `${child} declares no parent and contains edges place it in ${all.length} parents (${all.join(', ')})`));
    }
  }
  return out;
}

/**
 * DANGLING_EDGE for guards. A guard on a missing name can never open (or, for `ref`, can never be
 * read), and every other check reads it as an ordinary guard. One finding per place and name; the
 * node is the edge's source or the ending, and a definition names no node.
 */
export function guardReferenceFindings(graph: StoryGraph, ids: ReadonlySet<string>): StoryFinding[] {
  const options = new Set<string>();
  for (const e of graph.edges) if (e.optionId !== undefined) options.add(e.optionId);
  for (const n of graph.nodes) for (const o of n.options ?? []) options.add(o.id);
  const defs = graph.definitions ?? {};
  const defined = (name: string) => Object.prototype.hasOwnProperty.call(defs, name);

  const out: StoryFinding[] = [];
  const check = (cond: Cond | undefined, node: string | undefined, where: string) => {
    const said = new Set<string>();
    walkCond(cond, (a) => {
      let what: string | null = null;
      if ('visited' in a && !ids.has(a.visited)) what = `missing node ${a.visited} (visited)`;
      else if ('flag' in a && !ids.has(a.flag) && !options.has(a.flag)) what = `${a.flag}, which is neither a node nor an option (flag)`;
      else if ('ref' in a && !defined(a.ref)) what = `missing definition ${a.ref}`;
      if (what === null || said.has(what)) return;
      said.add(what);
      out.push(structural('DANGLING_EDGE', node !== undefined && ids.has(node) ? [node] : [], `guard on ${where} names ${what}`));
    });
  };
  for (const e of graph.edges) check(e.when, e.from, `edge ${e.id} (${e.from} -> ${e.to})`);
  for (const e of graph.endings) check(e.when, e.node, `ending ${e.node}`);

  const refs = new Map<string, string[]>();
  for (const [name, def] of Object.entries(defs)) {
    check(def, undefined, `definition ${name}`);
    const to: string[] = [];
    walkCond(def, (a) => { if ('ref' in a && defined(a.ref)) to.push(a.ref); });
    refs.set(name, to);
  }
  // Each definition is walked once; meeting one still on the chain closes a cycle, reported once.
  const done = new Set<string>();
  const visit = (name: string, chain: readonly string[]) => {
    const from = chain.indexOf(name);
    if (from >= 0) {
      const cycle = chain.slice(from);
      out.push(structural('DANGLING_EDGE', [], `definition ${cycle.join(' -> ')} -> ${name} refers to itself, so no guard using it can be read`));
      return;
    }
    if (done.has(name)) return;
    for (const next of refs.get(name) ?? []) visit(next, [...chain, name]);
    done.add(name);
  };
  for (const name of refs.keys()) visit(name, []);
  return out;
}

/** PRECEDENCE_NOT_TOTAL — lower number wins (ratified); one entry per ending node. */
export function precedenceFindings(graph: StoryGraph): StoryFinding[] {
  const first = new Map<string, number | undefined>();
  for (const e of graph.endings) if (!first.has(e.node)) first.set(e.node, e.precedence);
  const declaring = [...first].filter(([, p]) => p !== undefined) as [string, number][];
  if (declaring.length === 0) return [];
  const out: StoryFinding[] = [];
  const byValue = new Map<number, string[]>();
  for (const [node, p] of declaring) byValue.set(p, [...(byValue.get(p) ?? []), node]);
  for (const [p, nodes] of byValue) {
    if (nodes.length < 2) continue;
    out.push(structural('PRECEDENCE_NOT_TOTAL', [...nodes].sort(), `endings ${[...nodes].sort().join(', ')} tie at precedence ${p}: not a total order`));
  }
  const silent = [...first].filter(([, p]) => p === undefined).map(([n]) => n).sort();
  if (silent.length > 0) {
    out.push(structural('PRECEDENCE_NOT_TOTAL', silent, `${declaring.length} ending(s) declare precedence but ${silent.join(', ')} do${silent.length === 1 ? 'es' : ''} not: their order is undefined`, { severity: 'warn' }));
  }
  return out;
}
