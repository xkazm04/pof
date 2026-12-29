/**
 * Resolution: which way on a walk takes at one {@link Site} in one state (`walker-model.ts` builds
 * the sites).
 *
 * A `choice` groups its edges by option (`optionId`, else the edge id) and offers an
 * option when any of its edges can hold; the cohort policy picks among offered options, and within
 * one option a guarded edge that holds outranks an unguarded one (the guarded edge is the
 * specialisation, the unguarded one the else), then an unknown one, ties uniform. A `gate` is
 * deterministic: lowest ending `precedence` first, then a definite guard before an unknown one,
 * then document order. Its unguarded edges are the else branch (§4): none is taken while a guard
 * definitely holds, wherever it is written, and several of them are one-of (picked uniformly). Anything else picks uniformly among what holds. An unknown guard (`expr`)
 * counts as holding — optimistic, so a lead is never made from a guard nothing can read. An edge's
 * `chance` is one more conjunct. A miss caused only by `chance` rolls is not a stall: the walker
 * then takes one of the edges `chance` made possible.
 *
 * A FORK (`Site.fork`: a non-choice site with `then` edges marked `mode: 'all'`) resolves to
 * several moves (`resolveFork`): every parallel edge that holds, in document order, plus ONE way on
 * picked among the holding `any` edges exactly as above (with a last line's exit competing there).
 * A guarded parallel edge whose guard fails spawns nothing, nor does a gate's unguarded one while a
 * guard definitely holds. The walker runs each move as a thread.
 */

import type { StoryArc } from '@/lib/story/reachability';
import { evalCond, type EvalEnv, type Tri } from '@/lib/story/cond-eval';
import type { Site, WalkModel } from '@/lib/story/walker-model';

export type Pick = (n: number) => number;
export type PolicyPick = (keys: readonly string[]) => number;

/** `offered`: at a choice, the indices (into `Site.optionKeys`) of the options offered this visit. */
export interface Move {
  to: string;
  arc?: StoryArc;
}

export type Resolution =
  | { kind: 'move'; to: string; arc?: StoryArc; offered?: readonly number[] }
  | { kind: 'fork'; moves: readonly Move[]; offered?: undefined }
  | { kind: 'ending' | 'stall' | 'terminal'; offered?: readonly number[] };

const POSSIBLE = (p: number) => p > 0;
const NONE: readonly number[] = [];

/** Every authored arc's guard under `env`, or with `chance` read as "possible". */
export function evaluateArcs(s: Site, env: EvalEnv, possible = false): Tri[] {
  const e = possible ? { ...env, roll: POSSIBLE } : env;
  return s.guards.map((g) => evalCond(g, e));
}

/** A site is stalled under a state when it has authored edges and none can hold, chance or not. */
export function isStalled(s: Site, env: EvalEnv): boolean {
  return s.authored.length > 0 && !s.exit && !s.free && evaluateArcs(s, env, true).every((v) => v === false);
}

/** Rank inside one option: guarded-true 0, unguarded-true 1, unknown 2. */
const rankOf = (s: Site, i: number, v: Tri) => (v === null ? 2 : s.guards[i] ? 0 : 1);

/** At a gate, the unguarded edges are the else branch: out while some guard definitely holds. */
function withoutElse(s: Site, vals: readonly Tri[] | null, live: readonly number[]): readonly number[] {
  if (!s.gate || vals === null || !live.some((i) => s.guards[i] && vals[i] === true)) return live;
  return live.filter((i) => s.guards[i]);
}

/** The one edge a gate takes among `live` (see the header). */
function gatePick(model: WalkModel, s: Site, vals: readonly Tri[] | null, live: readonly number[], pick: Pick): number {
  const prec = (i: number) => model.endingByNode.get(s.authored[i].to)?.precedence ?? Infinity;
  const unknown = (i: number) => (vals !== null && vals[i] === null ? 1 : 0);
  const byRank = (a: number, b: number) => (prec(a) === prec(b) ? 0 : prec(a) < prec(b) ? -1 : 1) || unknown(a) - unknown(b) || a - b;
  const first = [...live].sort(byRank)[0];
  if (s.guards[first]) return first;
  const elses = live.filter((i) => !s.guards[i] && prec(i) === prec(first));
  return elses[elses.length === 1 ? 0 : pick(elses.length)];
}

export function resolve(model: WalkModel, s: Site, env: EvalEnv, pick: Pick, policy: PolicyPick): Resolution {
  if (s.fork) return resolveFork(model, s, env, pick);
  const n = s.authored.length;
  if (n === 0) {
    if (s.ending) return { kind: 'ending' };
    if (s.fallback.length === 0) return { kind: 'terminal' };
    return { kind: 'move', to: s.fallback[s.fallback.length === 1 ? 0 : pick(s.fallback.length)] };
  }
  if (n === 1 && s.free && !s.choice && !s.exit) return { kind: 'move', to: s.authored[0].to, arc: s.authored[0] };
  // `v === null` means every arc is unguarded: all hold, definitely.
  let v: Tri[] | null = null;
  if (!s.free) {
    v = evaluateArcs(s, env);
    if (v.every((x) => x === false)) {
      v = evaluateArcs(s, env, true);
      if (v.every((x) => x === false)) {
        if (s.ending) return { kind: 'ending' };
        if (s.exit) return { kind: 'move', to: s.exit };
        return { kind: 'stall', offered: s.choice ? NONE : undefined };
      }
    }
  }
  const vals = v;
  const holds = (i: number) => vals === null || vals[i] !== false;
  let live: readonly number[];
  let offered: readonly number[] | undefined;
  if (s.choice) {
    offered = s.byKey.map((arcs, k) => (vals === null || arcs.some(holds) ? k : -1)).filter((k) => k >= 0);
    const k = offered[offered.length === 1 ? 0 : policy(offered.map((o) => s.optionKeys[o]))];
    live = vals === null ? s.byKey[k] : s.byKey[k].filter(holds);
    if (vals !== null) {
      const best = Math.min(...live.map((i) => rankOf(s, i, vals[i])));
      live = live.filter((i) => rankOf(s, i, vals[i]) === best);
    }
  } else {
    live = withoutElse(s, vals, s.authored.map((_, i) => i).filter(holds));
  }
  if (s.gate) {
    const first = gatePick(model, s, vals, live, pick);
    return { kind: 'move', to: s.authored[first].to, arc: s.authored[first], offered };
  }
  if (s.exit) {
    // On a last line the container's continuation competes with the way on the line itself
    // offers (at a choice: AFTER the option is picked, so the exit is never counted as an option).
    const ways = s.choice ? 1 : live.length;
    const k = pick(ways + 1);
    if (k === ways) return { kind: 'move', to: s.exit, offered };
    const j = s.choice ? live[live.length === 1 ? 0 : pick(live.length)] : live[k];
    return { kind: 'move', to: s.authored[j].to, arc: s.authored[j], offered };
  }
  const i = live[live.length === 1 ? 0 : pick(live.length)];
  return { kind: 'move', to: s.authored[i].to, arc: s.authored[i], offered };
}

/** A fork: every holding parallel edge, then one way on among the holding `any` edges (see header). */
function resolveFork(model: WalkModel, s: Site, env: EvalEnv, pick: Pick): Resolution {
  let v = evaluateArcs(s, env);
  if (v.every((x) => x === false)) {
    v = evaluateArcs(s, env, true);
    if (v.every((x) => x === false)) {
      if (s.ending) return { kind: 'ending' };
      if (s.exit) return { kind: 'move', to: s.exit };
      return { kind: 'stall' };
    }
  }
  const vals = v;
  const live = withoutElse(s, vals, s.authored.map((_, i) => i).filter((i) => vals[i] !== false));
  const moves: Move[] = live.filter((i) => s.parallel[i]).map((i) => ({ to: s.authored[i].to, arc: s.authored[i] }));
  const one = live.filter((i) => !s.parallel[i]);
  if (one.length === 0 && s.exit) moves.push({ to: s.exit });
  if (one.length > 0) {
    let j: number | undefined;
    if (s.gate) {
      j = gatePick(model, s, vals, one, pick);
    } else if (s.exit) {
      const k = pick(one.length + 1);
      if (k === one.length) moves.push({ to: s.exit });
      else j = one[k];
    } else {
      j = one[one.length === 1 ? 0 : pick(one.length)];
    }
    if (j !== undefined) moves.push({ to: s.authored[j].to, arc: s.authored[j] });
  }
  return moves.length === 1 ? { kind: 'move', to: moves[0].to, arc: moves[0].arc } : { kind: 'fork', moves };
}
