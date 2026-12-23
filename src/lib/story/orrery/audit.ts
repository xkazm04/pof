/**
 * Orrery audit — the structural findings, computed from the document alone.
 *
 * Ported from the winning prototype of the `storymap` design contest (variant A/3, "Orrery").
 * **Nothing here is keyed to a node id**: a staged fixture carries deliberately seeded defects,
 * and a core that recognised them by name would be worthless. Every group is a generic derivation
 * (forward reachability, co-reachability, set differences, domain arithmetic, name distance).
 *
 * Where a group carries one of the standard's codes, the decision is the structural pass's own
 * (`reachability.ts`, `structure.ts`, `variables.ts`, `budgets.ts`, `choices.ts`,
 * `satisfiability.ts`): this module groups and words it for the wheel, and never re-derives it.
 *
 * Altitude: these are all **structural** findings in the sense of
 * `docs/architecture/storygraph-standard.md` §8 — total, cheap, and provable from the authored
 * graph. Nothing here simulates a runtime, so nothing here is a `lead`, and nothing here is
 * entitled to say the graph is playable. The state altitude (softlocks, unsatisfiable guards,
 * options never offered) belongs to a sampler and is out of this module's scope.
 *
 * Pure: no DOM, no clock, no module state. The node records are not mutated — the flags a finding
 * attaches come back in `AuditResult.flags` for the model to apply.
 */

import type { Cond, StoryGraph, StoryVariable } from '@/lib/story/types';
import type { AuditGroup, NodeIx, OrreryEdge, OrreryNode } from '@/lib/story/orrery/types';
import { budgetFindings } from '@/lib/story/budgets';
import { choiceFindings } from '@/lib/story/choices';
import { isCoReached, isReached, type StoryTopology } from '@/lib/story/reachability';
import { compareOp, guardSatisfiability, type SatContext } from '@/lib/story/satisfiability';
import { undeclaredTerminals } from '@/lib/story/structure';
import { domainViolation } from '@/lib/story/variables';

/** Writer lists at or above this length look capped by the producer and are not audited. */
const WRITER_LIST_CAP = 40;
/** Above this edit distance two declared names are not plausibly the same name. */
const TWIN_DISTANCE = 1;

export interface AuditInput {
  raw: StoryGraph;
  /** Node records, length N+1; the last is the virtual dataset root. */
  nodes: readonly OrreryNode[];
  idx: ReadonlyMap<string, NodeIx>;
  /** Containment pre-order, parents before children. */
  order: readonly NodeIx[];
  root: NodeIx;
  inn: readonly OrreryEdge[][];
  /** Traversal edges only — `contains` and `influences` are excluded upstream. */
  tr: readonly OrreryEdge[];
  /** The structural pass's topology: what is reached, and what an ending is reachable from. */
  topo: StoryTopology;
  vars: ReadonlyMap<string, StoryVariable>;
}

export interface AuditResult {
  groups: AuditGroup[];
  total: number;
  /** Node index -> the reasons attached to it, in the order they were found. */
  flags: Map<NodeIx, string[]>;
}

/* ------------------------------------------------------------------ guard grammar helpers */

/**
 * Walk a `Cond` tree and visit every atom. `all`/`any`/`not` are structure; `ref` is resolved
 * through the document's `definitions` when it can be, and visited as an atom when it cannot.
 */
export function walkCond(
  cond: Cond | undefined,
  visit: (atom: Cond) => void,
  definitions?: Readonly<Record<string, Cond>>,
  seen?: Set<string>,
): void {
  if (!cond || typeof cond !== 'object') return;
  if ('all' in cond) {
    for (const c of cond.all) walkCond(c, visit, definitions, seen);
    return;
  }
  if ('any' in cond) {
    for (const c of cond.any) walkCond(c, visit, definitions, seen);
    return;
  }
  if ('not' in cond) {
    walkCond(cond.not, visit, definitions, seen);
    return;
  }
  if ('ref' in cond && definitions) {
    const target = definitions[cond.ref];
    if (target) {
      const visited = seen ?? new Set<string>();
      if (visited.has(cond.ref)) return; // a definition cycle is not this module's finding to make
      visited.add(cond.ref);
      walkCond(target, visit, definitions, visited);
      return;
    }
  }
  visit(cond);
}

/**
 * The declared variables a guard reads. Only `var` atoms count, which is what the prototype
 * checked; `flag` and `visited` name state in a different namespace and the standard's wider
 * reading of them is not settled here.
 */
export function condReadVars(
  cond: Cond | undefined,
  definitions?: Readonly<Record<string, Cond>>,
): string[] {
  const found: string[] = [];
  walkCond(
    cond,
    (atom) => {
      if ('var' in atom && typeof atom.var === 'string' && !found.includes(atom.var)) found.push(atom.var);
    },
    definitions,
  );
  return found;
}

/** Levenshtein distance, short-circuited past the distance anything here cares about. */
export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const m = a.length;
  const n = b.length;
  let prev = new Array<number>(n + 1);
  let cur = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  return prev[n];
}

/** Two declared names that differ by one letter, or by one adjacent transposition. */
export function isTwinName(a: string, b: string): boolean {
  if (a.length < 5 || b.length < 5) return false;
  if (editDistance(a, b) <= TWIN_DISTANCE) return true;
  if (a.length === b.length) {
    const d: number[] = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
    if (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return true;
  }
  return false;
}

/** A plain `{ var, op, value }` guard, whose reason can be named exactly. */
function varAtom(cond: Cond | undefined): Extract<Cond, { var: string }> | null {
  return cond && typeof cond === 'object' && 'var' in cond ? cond : null;
}

/* ------------------------------------------------------------------ the audit */

export function buildAudit(input: AuditInput): AuditResult {
  const { raw, nodes: R, idx, order, root, inn, tr, topo, vars } = input;
  const N = raw.nodes.length;

  const groups: AuditGroup[] = [];
  const group = (id: string, title: string, severity: AuditGroup['severity'], why: string): AuditGroup => {
    const g: AuditGroup = { id, title, why, severity, items: [] };
    groups.push(g);
    return g;
  };

  const flags = new Map<NodeIx, string[]>();
  const mark = (i: NodeIx, label: string) => {
    const existing = flags.get(i);
    if (existing) existing.push(label);
    else flags.set(i, [label]);
  };

  // Group order is the prototype's; each `why` names the standard's finding code (§8) so a
  // reader can line a finding up against the normative table.
  const gUnreach = group('unreach', 'Unreachable from any entry', 'error',
    'No chain of then/option/gate edges leads here from a declared entry (ORPHAN_NODE, structural).');
  const gDead = group('dead', 'Regions with no ending reachable', 'error',
    'Reached from an entry, but no path continues to any ending (NO_ENDING_REACHABLE, structural).');
  const gEnd = group('ending', 'Declared endings that cannot be reached', 'error',
    'No path leads there, or the guard reads state nothing can satisfy (ENDING_UNREACHABLE, structural).');
  const gTerm = group('term', 'Terminals that are not declared endings', 'warn',
    'The path stops here, but the node is not in `endings` (UNDECLARED_TERMINAL, structural).');
  const gFalse = group('false', 'False choices', 'warn',
    'Two or more options write the same state and land in the same place (FALSE_CHOICE, structural).');
  const gSingle = group('single', 'Choices with fewer than two wired options', 'warn',
    'There is nothing to choose between: the node has fewer than two options (CHOICE_TOO_FEW_OPTIONS, structural), or it declares more but fewer than two have an edge.');
  const gUndecl = group('undecl', 'Variables used but never declared', 'error',
    'A name read or written with no declaration, and declared names a letter apart (VAR_UNDECLARED and VAR_SINGLETON, structural).');
  const gWriter = group('writer', 'Writes outside the declared writers', 'warn',
    `The variable names an allowed set of writer nodes and this one is not in it (VAR_WRITER_NOT_OWNER). Writer lists of ${WRITER_LIST_CAP}+ look capped by the producer and are not checked.`);
  const gDomain = group('domain', 'Writes outside the declared domain', 'warn',
    'A value, or a single delta, that the declared domain cannot hold (VAR_DOMAIN_VIOLATION, structural).');
  const gExpr = group('expr', 'Untyped guard (expr)', 'warn',
    'A free-text condition: not checkable against the declared variables (UNTYPED_CONDITION, structural).');
  const gBudget = group('budget', 'Text over its class budget', 'warn',
    'Longer than the budget declared for its class or kind (TEXT_BUDGET_EXCEEDED, structural).');

  /* ---- unreachable: grouped under the highest wholly-unreached container */
  const reached = (i: NodeIx) => isReached(topo, R[i].id);
  const declaredEndings = new Set(raw.endings.map((e) => e.node));
  const highestUnreached = (i: NodeIx): NodeIx => {
    let top = i;
    let p = R[i].par;
    while (p >= 0 && !R[p].virtual && !reached(p)) {
      top = p;
      p = R[p].par;
    }
    return top;
  };
  const reported = new Set<NodeIx>();
  for (let i = 0; i < N; i++) {
    if (reached(i) || topo.excluded.has(R[i].id) || declaredEndings.has(R[i].id)) continue;
    const top = highestUnreached(i);
    if (reported.has(top)) continue;
    reported.add(top);
    const n = R[top];
    gUnreach.items.push({
      i: top,
      text: n.kids.length > 0 ? `${n.title} (container, ${n.w} nodes)` : n.title,
    });
    mark(top, 'unreachable');
  }

  /* ---- dead regions: reached, but nothing from here reaches an ending */
  const reachedLeaves = new Int32Array(N + 1);
  const deadLeaves = new Int32Array(N + 1);
  for (let a = order.length - 1; a >= 0; a--) {
    const i = order[a];
    const n = R[i];
    if (n.kids.length === 0) {
      if (n.kind !== 'ending' && reached(i)) {
        reachedLeaves[i] = 1;
        deadLeaves[i] = isCoReached(topo, n.id) ? 0 : 1;
      }
    } else {
      for (const k of n.kids) {
        reachedLeaves[i] += reachedLeaves[k];
        deadLeaves[i] += deadLeaves[k];
      }
    }
  }
  // Report the highest node whose every reached leaf is dead, else descend into the dead parts.
  const deadStack: NodeIx[] = [root];
  while (deadStack.length) {
    const i = deadStack.pop() as NodeIx;
    if (reachedLeaves[i] > 0 && deadLeaves[i] === reachedLeaves[i]) {
      const n = R[i];
      gDead.items.push({
        i,
        text:
          n.kids.length > 0
            ? `${n.title} (${reachedLeaves[i]} reachable nodes, none lead to an ending)`
            : n.title,
      });
      mark(i, 'dead region');
      continue;
    }
    const kids = R[i].kids;
    for (let q = kids.length - 1; q >= 0; q--) if (deadLeaves[kids[q]] > 0) deadStack.push(kids[q]);
  }

  /* ---- declared endings: reachable at all, and is the guard satisfiable */
  const writtenVars = new Set<string>();
  const setVars = new Set<string>();
  for (const e of tr) {
    for (const w of e.raw.writes ?? []) {
      writtenVars.add(w.var);
      if (w.op === 'push') setVars.add(w.var);
    }
  }
  const sat: SatContext = { variables: vars, setVars, axis: raw.profile?.axis, definitions: raw.definitions };
  for (const e of raw.endings) {
    const i = idx.get(e.node);
    if (i === undefined || topo.excluded.has(e.node)) continue;
    let why: string | null = null;
    const when = varAtom(e.when);
    const v = when ? vars.get(when.var) : undefined;
    if (!reached(i)) why = inn[i].length === 0 ? 'no edge leads to it' : 'no path from an entry reaches it';
    else if (when && !v) why = `its guard reads undeclared variable "${when.var}"`;
    else if (when && v && !v.external && !writtenVars.has(v.name) && compareOp(v.initial ?? null, when.op, when.value) === false) {
      // Another system may change an `external` variable, so only the story's own can be stuck.
      why = `guard ${when.var} ${when.op} ${JSON.stringify(when.value)} but nothing ever writes ${v.name}`;
    } else if (guardSatisfiability(e.when, sat) === 'unsat') {
      why = when ? `guard ${when.var} ${when.op} ${JSON.stringify(when.value)} is outside what ${when.var} can hold` : 'no value its variables can hold satisfies its guard';
    }
    if (why) {
      gEnd.items.push({ i, text: `${R[i].title}: ${why}` });
      mark(i, 'ending unreachable');
    }
  }

  /* ---- terminals that are not declared endings: a set difference, not a heuristic */
  for (const id of undeclaredTerminals(raw, topo)) {
    const i = idx.get(id);
    if (i === undefined) continue;
    gTerm.items.push({ i, text: `${R[i].title} (${R[i].kind})` });
    mark(i, 'undeclared terminal');
  }

  /* ---- choices whose options do not choose anything */
  const tooFew = new Set<NodeIx>();
  for (const f of choiceFindings(raw)) {
    const i = idx.get(f.nodes[0]);
    if (i === undefined) continue;
    const said = f.detail.slice(f.detail.indexOf(f.nodes[0]) + f.nodes[0].length);
    if (f.code === 'FALSE_CHOICE') {
      gFalse.items.push({ i, text: `${R[i].title}${said}` });
      mark(i, 'false choice');
    } else {
      tooFew.add(i);
      gSingle.items.push({ i, text: `${R[i].title}${said}` });
      mark(i, 'unwired option');
    }
  }
  for (let i = 0; i < N; i++) {
    const c = R[i].ch;
    if (c?.cls !== 'single' || tooFew.has(i)) continue;
    gSingle.items.push({ i, text: `${R[i].title} (${c.optionCount || '?'} declared, ${c.wiredCount} wired)` });
    mark(i, 'unwired option');
  }

  /* ---- declared names a letter apart: one of them is a misspelling */
  const names = [...vars.keys()];
  for (let a = 0; a < names.length; a++) {
    for (let b = a + 1; b < names.length; b++) {
      if (!isTwinName(names[a], names[b])) continue;
      gUndecl.items.push({
        i: -1,
        text: `Declared twins "${names[a]}" and "${names[b]}" differ by a letter or two: one is probably a typo`,
      });
    }
  }

  /* ---- writes and guards, edge by edge */
  const nearest = (name: string): string | null => {
    let best: string | null = null;
    let bestD = 3;
    for (const x of names) {
      const d = editDistance(name, x);
      if (d < bestD) {
        bestD = d;
        best = x;
      }
    }
    return best;
  };
  const undeclared = new Map<string, { item: { i: NodeIx; text: string }; count: number }>();
  const noteUndeclared = (name: string, i: NodeIx, where: string) => {
    const seen = undeclared.get(name);
    if (seen) {
      seen.count++;
      return;
    }
    const near = nearest(name);
    const item = {
      i,
      text: `"${name}" in ${where} of ${R[i].title}${near ? ` (nearest declared: ${near})` : ''}`,
    };
    undeclared.set(name, { item, count: 1 });
    gUndecl.items.push(item);
    mark(i, 'undeclared variable');
  };
  const ancestorIds = (i: NodeIx): string[] => {
    const ids: string[] = [];
    let p = i;
    while (p >= 0) {
      ids.push(R[p].id);
      p = R[p].par;
    }
    return ids;
  };

  for (const e of tr) {
    const from = R[e.from];
    for (const w of e.raw.writes ?? []) {
      const v = vars.get(w.var);
      if (!v) {
        noteUndeclared(w.var, e.from, 'a write');
        continue;
      }
      if (
        v.writers.length > 0 && v.writers.length < WRITER_LIST_CAP &&
        !v.writers.includes(from.id) && !ancestorIds(e.from).some((id) => v.writers.includes(id))
      ) {
        gWriter.items.push({
          i: e.from,
          text: `${w.var} written by ${from.title} (${from.id}), not a declared writer`,
        });
        mark(e.from, 'write outside writers');
      }
      const bad = domainViolation(w, v);
      if (bad) {
        gDomain.items.push({ i: e.from, text: `${w.var}: ${bad} (${from.title})` });
        mark(e.from, 'domain violation');
      }
    }
    if (e.raw.when) {
      walkCond(
        e.raw.when,
        (atom) => {
          if ('var' in atom && !vars.has(atom.var)) noteUndeclared(atom.var, e.from, 'a guard');
          if ('expr' in atom) {
            gExpr.items.push({ i: e.from, text: `"${atom.expr}" on ${from.title} → ${R[e.to].title}` });
            mark(e.from, 'untyped guard');
          }
        },
        raw.definitions,
      );
    }
  }
  for (const e of raw.endings) {
    if (!e.when) continue;
    const i = idx.get(e.node);
    if (i === undefined) continue;
    walkCond(
      e.when,
      (atom) => {
        if ('expr' in atom) {
          gExpr.items.push({ i, text: `"${atom.expr}" on ending ${R[i].title}` });
          mark(i, 'untyped guard');
        }
      },
      raw.definitions,
    );
  }
  // One item per undeclared name, carrying how many places use it.
  for (const [, rec] of undeclared) {
    if (rec.count > 1) rec.item.text += ` — and ${rec.count - 1} more use${rec.count > 2 ? 's' : ''}`;
  }

  /* ---- text budgets */
  for (const f of budgetFindings(raw)) {
    const i = idx.get(f.nodes[0]);
    if (i === undefined) continue;
    gBudget.items.push({ i, text: `${R[i].title}${f.detail.slice(f.nodes[0].length)}` });
    if (!flags.get(i)?.includes('over budget')) mark(i, 'over budget');
  }

  const total = groups.reduce((s, g) => s + g.items.length, 0);
  return { groups, total, flags };
}
