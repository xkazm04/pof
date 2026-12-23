import type { Assign, Screen } from "@pof-std/story-engine/game";
import { applySets, hereOf, offered, routeOf, rulesOf, stepTo, takenOn, wayOf, type PlayGame, type PlayScreen, type Step, type Walk } from "@pof-std/story-engine/gamePlay";
import { arrive, linesAt, type Play, type RunScreen } from "@pof-std/story-engine/gameRun";
import { LIVE_SCREEN_RE, nextLandmark, type LiveScreen } from "@pof-std/story-engine/gameWorld";

// WHERE A STEP LANDS IN A LIVE WORLD (spark dating-sim WP-D), pure. The written screens cannot name a live scene (the game's
// door holds `s-` ids only), so the player carries the director's word: the scene written ahead for the screen the player
// stands on (`ahead`, a live screen or the landmark the director forces) is where its way on lands instead of the written
// one. A live scene's own ways are the writer's and land where they say. A way that names a scene not written yet - the
// seam was late, or said nothing - lands on the next landmark, so a run is never stranded. An ending is never redirected.

type DivertGame = Pick<PlayGame, "flags" | "mechanics"> & { readonly screens: readonly (RunScreen & Pick<Screen, "landmark">)[] };

/** The key a write-ahead is kept under: the step the player stands on, by its place on the walk and the ways that led
 *  there. A scene is written for what was done, so the same screen come to another way is another step. */
export const aheadKey = (walk: Walk): string =>
  [String(walk.length), hereOf(walk)?.screen ?? "", ...walk.slice(1).map((st) => {
    const via = st.via !== undefined && "choice" in st.via ? st.via : undefined;
    return `${wayOf(st) ?? ""}${via?.roll?.ok === false ? "!" : ""}${via?.moves === undefined ? "" : JSON.stringify(via.moves)}`;
  })].join(" ");

/** The scenes written ahead, each for a step of one story. A story is known by its first step, which back, forward and a
 *  save of it keep: a new game begins another, and nothing written for the last one is waiting there. */
export class AheadBook {
  private readonly stories = new WeakMap<Step, Map<string, string>>();
  private of(walk: Walk): Map<string, string> | undefined {
    const first = walk[0];
    if (first === undefined) return undefined;
    const held = this.stories.get(first) ?? new Map<string, string>();
    this.stories.set(first, held);
    return held;
  }
  /** The step is asked about, from now on: true the first time only. */
  ask(walk: Walk): boolean {
    const held = this.of(walk);
    const key = aheadKey(walk);
    if (held === undefined || held.has(key)) return false;
    held.set(key, "");
    return true;
  }
  put(walk: Walk, target: string): void {
    this.of(walk)?.set(aheadKey(walk), target);
  }
  /** The screen written ahead for the step a walk stands on; "" or undefined while there is none. */
  at(walk: Walk): string | undefined {
    return this.of(walk)?.get(aheadKey(walk));
  }
  /** `divert`, settled the first time a way is taken: back and forward retrace what was seen, also where a scene was
   *  written for the step after the player had gone on from it. */
  settle(g: DivertGame, from: Play, next: Play, choiceId?: string, moves?: readonly Assign[]): Play {
    const held = this.of(from.walk);
    const via = next.walk.length > from.walk.length ? hereOf(next.walk)?.via : undefined;
    const way = `${aheadKey(from.walk)} > ${choiceId ?? ""}${via !== undefined && "choice" in via && via.roll?.ok === false ? "!" : ""}`;
    // After a reload the book is empty and the save says where a way ahead had landed.
    const [ahead] = from.future;
    const retraced = ahead !== undefined && (via === undefined ? choiceId === undefined || choiceId === ahead : wayOf(hereOf(next.walk)) === ahead);
    const was = held?.get(way) ?? (retraced ? from.lands?.[from.walk.length] : undefined);
    const to = divert(g, from, next, was ?? this.at(from.walk), choiceId, moves, was !== undefined);
    const landed = to.walk.length > from.walk.length ? hereOf(to.walk)?.screen : undefined;
    if (landed !== undefined) held?.set(way, landed);
    return to;
  }
}

/** Whether two walks are of one story: they began with the same step. */
export const sameStory = (a: Walk | undefined, b: Walk | undefined): boolean => a?.[0] !== undefined && a[0] === b?.[0];

/** The screen a write-ahead names. */
export const targetOf = (next: LiveScreen | { readonly landmark: string }): string => ("id" in next ? next.id : next.landmark);

/** `step` moved onto `to`: what led there writes first, then the screen, then the talk's moves on top. */
function onto(to: PlayScreen, before: Step, sets: readonly Assign[] | undefined, via: NonNullable<Step["via"]>, g: DivertGame): Step {
  const bounds = rulesOf(g).bounds;
  const st = stepTo(to, before.flags, sets === undefined ? { via } : { sets, via }, bounds);
  const moves = "choice" in via ? via.moves : undefined;
  return moves === undefined ? st : { ...st, flags: applySets(st.flags, moves, bounds) };
}

/** What the way `via` writes as it leaves `screen`: a failed roll writes its own, never the success's. */
function setsOf(screen: DivertGame["screens"][number], via: NonNullable<Step["via"]>): readonly Assign[] | undefined {
  if (!("choice" in via)) return screen.next?.find((r) => r.id === via.route)?.sets;
  const c = screen.choices.find((x) => x.id === via.choice);
  return via.roll?.ok === false ? c?.check?.fail.sets : c?.sets;
}

/**
 * The play after a way on was taken from `from`. `next` is where the engine took it (`from` itself when the way named a
 * screen the game lacks); `ahead` is the screen written ahead for `from`'s step; `choiceId` and `moves` are the choice
 * taken and its talk's moves, absent for a route. `seen`: `ahead` is where this way landed before, and lands again.
 */
export function divert(g: DivertGame, from: Play, next: Play, ahead: string | undefined, choiceId?: string, moves?: readonly Assign[], seen = false): Play {
  const here = hereOf(from.walk);
  const find = (id: string | undefined): DivertGame["screens"][number] | undefined => (id === undefined ? undefined : g.screens.find((s) => s.id === id));
  const screen = find(here?.screen);
  if (here === undefined || screen === undefined) return next;
  const took = next.walk.length > from.walk.length ? hereOf(next.walk) : undefined;
  if (took !== undefined) {
    const to = find(ahead);
    if (to === undefined || took.via === undefined || to.id === took.screen) return next;
    if (!seen && (LIVE_SCREEN_RE.test(here.screen) || to.id === here.screen || find(took.screen)?.ending !== undefined)) return next;
    const via = took.via;
    const sets = setsOf(screen, via);
    return arrive([...from.walk, onto(to, here, sets, via, g)]);
  }
  if (next !== from) return next;
  // A way that named a scene not written yet.
  const taken = takenOn(from.walk);
  const choice = choiceId === undefined ? undefined : offered(screen, here.flags, taken).find((c) => c.id === choiceId);
  const route = choiceId !== undefined || from.line < linesAt(screen, here).length - 1 ? undefined : routeOf(screen, here.flags, taken);
  const way = choice ?? route;
  if (way === undefined || find(way.to) !== undefined) return next;
  const to = find(ahead) ?? find(nextLandmark(g.screens, from.walk)?.screenId);
  if (to === undefined) return next;
  const via: NonNullable<Step["via"]> = choice !== undefined ? { choice: choice.id, label: choice.label, ...(moves === undefined || moves.length === 0 ? {} : { moves }) } : { route: way.id };
  return arrive([...from.walk, onto(to, here, way.sets, via, g)]);
}
