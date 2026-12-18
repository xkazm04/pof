/**
 * The roster's rows: every decision of the game's status grouped by its area, plus any exploration whose decision the
 * status does not list (grouped by its id's prefix, `look.animation` -> `look`). Pure.
 * Order: areas holding an unseen round first (else the status's area order); inside an area, unseen rounds first,
 * then open explorations, then the rest in the status's display order.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration } from '@/lib/decision-studio/types';

export const AREA_ORDER = ['vision', 'play', 'story', 'systems', 'look', 'tech', 'ship', 'rights'] as const;

export interface RosterRow {
  dimension: string;
  label: string;
  area: string;
  question?: string;
  /** The decision's status state (`open`, `proposed`, `confirmed`, `locked`, ...), when the status lists it. */
  decisionState?: string;
  answer?: string;
  proposal?: string;
  exploration?: Exploration;
  unseen: boolean;
  /** Position in the status's display order (explorations the status does not list come after). */
  index: number;
}

export interface RosterGroup { id: string; label: string; rows: RosterRow[] }

/** Seen = the highest round number the owner has opened, per exploration id. */
export type SeenMap = Record<string, number>;

export const newestRound = (ex: Exploration): number => ex.rounds.reduce((m, r) => Math.max(m, r.n), 0);

export function isUnseen(ex: Exploration | undefined, seen: SeenMap): boolean {
  return !!ex && ex.state === 'exploring' && newestRound(ex) > (seen[ex.id] ?? 0);
}

/** The exploration that represents a decision: the open one, else the newest. */
function explorationsByDimension(explorations: Exploration[]): Map<string, Exploration> {
  const out = new Map<string, Exploration>();
  for (const ex of explorations) {
    const prev = out.get(ex.dimension);
    if (!prev || (ex.state === 'exploring' && prev.state !== 'exploring')) out.set(ex.dimension, ex);
  }
  return out;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** An area's place in `AREA_ORDER` (unknown areas last). */
export function areaRank(id: string): number {
  const k = (AREA_ORDER as readonly string[]).indexOf(id);
  return k < 0 ? AREA_ORDER.length : k;
}

export function buildRoster(snap: StatusSnapshot | null, explorations: Exploration[], seen: SeenMap, exploringOnly = false): RosterGroup[] {
  const byDim = explorationsByDimension(explorations);
  const groups = new Map<string, RosterGroup>();
  const areaLabel = new Map((snap?.areas ?? []).map((a) => [a.id, a.label] as const));
  const group = (id: string) => {
    let gr = groups.get(id);
    if (!gr) { gr = { id, label: areaLabel.get(id) ?? titleCase(id), rows: [] }; groups.set(id, gr); }
    return gr;
  };
  for (const a of snap?.areas ?? []) group(a.id);
  const order = new Map<string, number>();
  let i = 0;
  for (const [dimension, d] of Object.entries(snap?.dimensions ?? {})) {
    const ex = byDim.get(dimension);
    const index = i++;
    order.set(dimension, index);
    group(d.area).rows.push({
      dimension, label: d.label, area: d.area, question: d.question, decisionState: d.state,
      ...(d.answer ? { answer: d.answer } : {}), ...(d.proposal ? { proposal: d.proposal } : {}),
      ...(ex ? { exploration: ex } : {}), unseen: isUnseen(ex, seen), index,
    });
  }
  for (const [dimension, ex] of byDim) {
    if (snap?.dimensions && dimension in snap.dimensions) continue;
    const area = dimension.split('.')[0] || 'other';
    const index = i++;
    order.set(dimension, index);
    group(area).rows.push({ dimension, label: dimension, area, question: ex.question, exploration: ex, unseen: isUnseen(ex, seen), index });
  }
  const rank = (r: RosterRow) => (r.unseen ? 0 : r.exploration?.state === 'exploring' ? 1 : 2);
  return [...groups.values()]
    .map((gr) => ({
      ...gr,
      rows: gr.rows
        .filter((r) => !exploringOnly || !!r.exploration)
        .sort((a, b) => rank(a) - rank(b) || (order.get(a.dimension) ?? 0) - (order.get(b.dimension) ?? 0)),
    }))
    .filter((gr) => gr.rows.length > 0)
    .sort((a, b) => Number(b.rows.some((r) => r.unseen)) - Number(a.rows.some((r) => r.unseen)) || areaRank(a.id) - areaRank(b.id));
}

/** The state mark a row shows: the exploration's when it has one, else the decision's. */
export function rowState(r: RosterRow): { key: string; word: string } {
  if (r.exploration?.state === 'picked') return { key: 'picked', word: 'picked' };
  if (r.exploration?.state === 'exploring' && r.exploration.rounds.length) return { key: 'exploring', word: r.unseen ? 'new round' : 'exploring' };
  if (r.exploration?.state === 'parked') return { key: 'parked', word: 'parked' };
  return { key: r.decisionState ?? 'open', word: r.decisionState ?? 'open' };
}

/** Answered = the explored decisions whose exploration is picked, out of every explored decision. */
export interface AnswerCount { answered: number; total: number }

export function answerCount(rows: RosterRow[]): AnswerCount {
  const explored = rows.filter((r) => !!r.exploration);
  return { answered: explored.filter((r) => r.exploration?.state === 'picked').length, total: explored.length };
}

/**
 * The decision to go to after answering (or skipping) `current`: the next one still `exploring` with at least one
 * round that `isWaiting` keeps (the page skips those with the agent or generating), in area order (vision, play, story, systems, look, tech, ship, rights) then the status's order, wrapping
 * around to the first. `undefined` when no other decision is waiting.
 */
export function nextExploring(groups: RosterGroup[], current: string, isWaiting: (r: RosterRow) => boolean = () => true): RosterRow | undefined {
  const rows = groups.flatMap((gr) => gr.rows);
  const key = (r: RosterRow) => [areaRank(r.area), r.index] as const;
  const before = (a: readonly [number, number], b: readonly [number, number]) => a[0] - b[0] || a[1] - b[1];
  const waiting = rows
    .filter((r) => r.dimension !== current && r.exploration?.state === 'exploring' && r.exploration.rounds.length > 0 && isWaiting(r))
    .sort((a, b) => before(key(a), key(b)));
  const at = rows.find((r) => r.dimension === current);
  if (!at) return waiting[0];
  return waiting.find((r) => before(key(r), key(at)) > 0) ?? waiting[0];
}

/**
 * The decisions the page steps through ("n of N", prev / next, arrow keys): the ones with an exploration that
 * `isStep` keeps (the page keeps those waiting on the owner: `waiting-on-you` / `new-round`), the open explorations
 * first, each part in area order then the status's order - the same order as `nextExploring`, and stable: opening a
 * decision (which marks its round seen and re-sorts the roster) does not renumber "n of N".
 */
export function stepRows(groups: RosterGroup[], isStep: (r: RosterRow) => boolean = () => true): RosterRow[] {
  const rows = groups.flatMap((gr) => gr.rows).filter((r) => !!r.exploration && isStep(r));
  const open = (r: RosterRow) => (r.exploration?.state === 'exploring' ? 0 : 1);
  return rows.sort((a, b) => open(a) - open(b) || areaRank(a.area) - areaRank(b.area) || a.index - b.index);
}
