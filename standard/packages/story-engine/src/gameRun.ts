import type { Assign, Line } from "./game.ts";
import { choose as chooseOn, follow, hereOf, offered, routeOf, spoken, startWalk, takenOn, wayOf, type PlayGame, type PlayScreen, type Roll, type Step, type Walk } from "./gamePlay.ts";

// WHERE A PLAYER STANDS (spark game-engine E1-1), pure, over ./gamePlay.ts: the walk, how many of the screen's spoken
// lines are behind them, and the ids they came back over, so forward retraces what back undid.
//
// `line` counts the SPOKEN lines (those whose `when` holds on arrival): `line` = their number means every line is read
// and the choices are up. A screen with a way on but no open choice never shows that empty state: the press on its last
// line takes the route. Every act answers the same object when it changes nothing, so a caller can tell.
//
// A ROLL IS NEVER MADE TWICE (spark game-mechanics WP-1). Back over a checked choice keeps its roll in `rolls`, under the
// index the step stood at, and forward replays it, so stepping back and on cannot turn a fail into a success. `rolls` goes
// with the future it belongs to: dropped when the future is. The moves a talk made (spark dating-sim, `via.moves`) are kept
// the same way in `moves`: they were part of what the player saw, and forward without them lands on other flags. A save
// keeps both (./gameSave.ts), beside the ones on the walk's own steps. In a live world a way can land on another screen
// than the one it names; back keeps that screen in `lands`, so a reload does not forget the scenes that lay ahead.

type RunLine = Pick<Line, "id" | "roleId" | "text" | "when">;
export type RunScreen = PlayScreen & { readonly lines: readonly RunLine[] };
export type RunGame = Omit<PlayGame, "screens"> & { readonly screens: readonly RunScreen[] };

export type Play = {
  readonly walk: Walk;
  readonly line: number;
  /** Choice and route ids, the nearest first. */
  readonly future: readonly string[];
  /** The rolls of checked choices back undid, by the walk index their step stood at; absent when there are none. */
  readonly rolls?: Readonly<Record<number, Roll>>;
  /** The heart moves on the choices back undid, by the same index; absent when there are none. */
  readonly moves?: Readonly<Record<number, readonly Assign[]>>;
  /** In a live world, where the ways back undid had landed when that is not the screen they name, by the same index. */
  readonly lands?: Readonly<Record<number, string>>;
};

const screenAt = (g: RunGame, st: Step | undefined): RunScreen | undefined => (st === undefined ? undefined : g.screens.find((s) => s.id === st.screen));

/** The lines spoken where the play stands. */
export function linesAt<S extends RunScreen>(s: S, st: Step): readonly S["lines"][number][] {
  return spoken<S["lines"][number]>(s.lines, st.flags);
}

/** Arrived at the end of a walk, nothing read and nothing to retrace. */
export const arrive = (walk: Walk): Play => ({ walk, line: 0, future: [] });

export function startPlay(g: RunGame): Play | undefined {
  const w = startWalk(g);
  return w === undefined ? undefined : arrive(w);
}

/** The walk grew by one step: the future stays when the step is the one it names, and is dropped when it is another. */
function onward(p: Play, walk: Walk): Play {
  if (walk === p.walk) return p;
  if (p.future[0] !== wayOf(hereOf(walk))) return { walk, line: 0, future: [] };
  return { walk, line: 0, future: p.future.slice(1), ...(p.rolls === undefined ? {} : { rolls: p.rolls }), ...(p.moves === undefined ? {} : { moves: p.moves }), ...(p.lands === undefined ? {} : { lands: p.lands }) };
}

/** A choice taken; a checked one (checks on) goes where `roll` says and keeps it, and without one succeeds. */
export const choose = (g: RunGame, p: Play, choiceId: string, roll?: Roll, moves?: readonly Assign[]): Play => onward(p, chooseOn(g, p.walk, choiceId, roll, moves));

/** The roll forward would replay for `choiceId`: the one back undid, when that choice is the next way of the future. */
export const rollAhead = (p: Play, choiceId: string): Roll | undefined => (p.future[0] === choiceId ? p.rolls?.[p.walk.length] : undefined);

/** The moves forward would replay for `choiceId`, as `rollAhead`. */
export const movesAhead = (p: Play, choiceId: string): readonly Assign[] | undefined => (p.future[0] === choiceId ? p.moves?.[p.walk.length] : undefined);

/** The screen `st` stands on, when a live world led there and the way itself names another. */
function ledTo(g: RunGame, from: RunScreen | undefined, st: Step): string | undefined {
  const { via } = st;
  if (g.mechanics?.world === undefined || from === undefined || via === undefined) return undefined;
  const c = "choice" in via ? from.choices.find((x) => x.id === via.choice) : undefined;
  const named = "route" in via ? from.next?.find((r) => r.id === via.route)?.to : via.roll?.ok === false ? c?.check?.fail.to : c?.to;
  return named === st.screen ? undefined : st.screen;
}

/** What is kept by walk index (`rolls`, `moves`, `lands`) with the step at `at` keeping `one`, or keeping none. */
function keep<T>(kept: Readonly<Record<number, T>> | undefined, at: number, one: T | undefined): Readonly<Record<number, T>> | undefined {
  if (one === undefined && kept?.[at] === undefined) return kept;
  const next: Record<number, T> = { ...kept };
  if (one === undefined) delete next[at];
  else next[at] = one;
  return Object.keys(next).length === 0 ? undefined : next;
}

/** One press: the next line, else the choices, else the route. */
export function advance(g: RunGame, p: Play): Play {
  const here = hereOf(p.walk);
  const s = screenAt(g, here);
  if (here === undefined || s === undefined) return p;
  const n = linesAt(s, here).length;
  if (p.line >= n - 1 && routeOf(s, here.flags, takenOn(p.walk)) !== undefined) return onward(p, follow(g, p.walk));
  return p.line < n ? { ...p, line: p.line + 1 } : p;
}

/** One line back; from a screen's first line, to where the screen before was left. */
export function back(g: RunGame, p: Play): Play {
  if (p.line > 0) return { ...p, line: p.line - 1 };
  const left = hereOf(p.walk);
  const way = wayOf(left);
  if (p.walk.length < 2 || left?.via === undefined || way === undefined) return p;
  const walk = p.walk.slice(0, -1);
  const here = hereOf(walk);
  const s = screenAt(g, here);
  const n = here === undefined || s === undefined ? 0 : linesAt(s, here).length;
  const rolls = keep(p.rolls, walk.length, "choice" in left.via ? left.via.roll : undefined);
  const moves = keep(p.moves, walk.length, "choice" in left.via ? left.via.moves : undefined);
  const lands = keep(p.lands, walk.length, ledTo(g, s, left));
  return { walk, line: "choice" in left.via ? n : Math.max(0, n - 1), future: [way, ...p.future], ...(rolls === undefined ? {} : { rolls }), ...(moves === undefined ? {} : { moves }), ...(lands === undefined ? {} : { lands }) };
}

/** One step along what back undid: the rest of the lines here first, then the way taken before. */
export function forward(g: RunGame, p: Play): Play {
  const way = p.future[0];
  const here = hereOf(p.walk);
  const s = screenAt(g, here);
  if (way === undefined || here === undefined || s === undefined) return p;
  const open = offered(s, here.flags, takenOn(p.walk)).some((c) => c.id === way);
  if (p.line < linesAt(s, here).length - (open ? 0 : 1)) return { ...p, line: p.line + 1 };
  return open ? choose(g, p, way, rollAhead(p, way), movesAhead(p, way)) : advance(g, p);
}

export type HistoryEntry =
  | { readonly kind: "line"; readonly step: number; readonly line: number; readonly screen: string; readonly lineId: string; readonly roleId: string; readonly text: string }
  /** `roll` is a checked choice's outcome, as the walk keeps it. */
  | { readonly kind: "choice"; readonly step: number; readonly screen: string; readonly label: string; readonly roll?: Roll };

/** Everything read and chosen up to here, oldest first. `step` and `line` are where a jump back to it lands. */
export function historyOf(g: RunGame, p: Play): readonly HistoryEntry[] {
  const byId = new Map(g.screens.map((s) => [s.id, s]));
  return p.walk.flatMap((st, step): readonly HistoryEntry[] => {
    const s = byId.get(st.screen);
    if (s === undefined) return [];
    const lines = linesAt(s, st);
    const read = step === p.walk.length - 1 ? lines.slice(0, p.line + 1) : lines;
    const out: HistoryEntry[] = read.map((l, line) => ({ kind: "line", step, line, screen: s.id, lineId: l.id, roleId: l.roleId, text: l.text }));
    const left = p.walk[step + 1]?.via;
    if (left !== undefined && "choice" in left) out.push({ kind: "choice", step, screen: s.id, label: left.label, ...(left.roll === undefined ? {} : { roll: left.roll }) });
    return out;
  });
}
