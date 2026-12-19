/**
 * Server-only: the one door for thoughts (`dispatch.ts` in `@pof-std/contracts`). Same rules as the status writes
 * (`src/lib/game-status/writes.ts`): validated first, one transaction, a history line, `status.changed` after the
 * commit; a refusal changes nothing. Tables `gs_thoughts` + `gs_thought_parts` live in the status DB.
 *
 * STUB (spark floor-plan-dispatch): the Director committed these signatures before the fan-out; WP1 builds them.
 * The runner (`runner.ts`, WP2) and the routes call ONLY these functions.
 */
import type {
  CreateThoughtBody, Recipe, ReviewThoughtBody, SetRecipeBody, SubmitPartBody, Thought, ThoughtProgressBody,
  ThoughtState, PartState,
} from '@pof-std/contracts';
import type { WriteOpts, WriteResult } from '@/lib/game-status/writes';

const NOT_BUILT = { ok: false as const, error: 'thoughts are not built yet', status: 500 as const };

/** What happens after a write, for the caller to hand to the runner. */
export type NextStep = 'wait' | 'continue' | 'apply' | 'none';

/**
 * The owner sends a thought: a `t-<8hex>` row in state `running`, its parts from the game's recipe of that kind (or a
 * single part 0 "Fit the recipe" when the game has none yet), and a linked Daily run entry (`logWork`, `thoughtId`).
 */
export function createThought(_gameId: string, _body: CreateThoughtBody, _opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return NOT_BUILT;
}

export function getThought(_gameId: string, _id: string, _opts: WriteOpts = {}): Thought | undefined {
  return undefined;
}

/** Live thoughts (not done, failed or cancelled), every game when `gameId` is omitted: the runner's restart scan. */
export function listLiveThoughts(_gameId?: string, _opts: WriteOpts = {}): Thought[] {
  return [];
}

/** The snapshot's list: live thoughts plus those changed within `THOUGHT_WINDOW_MS`, newest first, at most `THOUGHT_MAX`. */
export function readThoughts(_gameId: string, _now: Date, _opts: WriteOpts = {}): Thought[] | undefined {
  return undefined;
}

/**
 * The owner reviews the current part (must be in `review`): `approve` -> part `approved`, next part `running`
 * (`continue`) or, after the last part, thought `applying` (`apply`); `send-back` (note required) -> part `sent-back`
 * then `running` again (`continue`); `pick` -> stores the variant on the item (`wait`). Approving part 0 of a fit
 * saves the recipe in the game folder (`saveGameRecipe`) and appends the recipe's parts.
 */
export function reviewThought(_gameId: string, _id: string, _body: ReviewThoughtBody, _opts: WriteOpts = {}): WriteResult<{ thought: Thought; next: NextStep }> {
  return NOT_BUILT;
}

export function cancelThought(_gameId: string, _id: string, _opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return NOT_BUILT;
}

/** Agent op `submitPart`: the current part's items; a `review` part -> `review` (thought `review`), an `auto` part -> `approved` and the next part `running`. */
export function submitPart(_gameId: string, _body: SubmitPartBody, _opts: WriteOpts = {}): WriteResult<{ thought: Thought; next: NextStep }> {
  return NOT_BUILT;
}

/** Agent op `thoughtProgress`: a heartbeat note mirrored to the Daily run entry; never a state change, no history line. */
export function thoughtProgress(_gameId: string, _body: ThoughtProgressBody, _opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return NOT_BUILT;
}

/** Agent op `setRecipe`: the recipe fitted to the game, stored on the thought until part 0 is approved. */
export function setRecipe(_gameId: string, _body: SetRecipeBody, _opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return NOT_BUILT;
}

/** The runner's private state of a thought (never in the snapshot). */
export interface ThoughtRunState {
  recipe: Recipe | null;
  sessionId?: string;
  worktree?: string;
  /** Agent turns spent on the current part. */
  turns: number;
}

export function getRunState(_gameId: string, _id: string, _opts: WriteOpts = {}): ThoughtRunState | undefined {
  return undefined;
}

/** The runner moves a thought: state, reason, branch, session, worktree, turns, the current part's state. History line on a state change. */
export interface ThoughtPatch {
  state?: ThoughtState;
  reason?: string | null;
  branch?: string;
  sessionId?: string;
  worktree?: string;
  turns?: number;
  partState?: PartState;
}

export function patchThought(_gameId: string, _id: string, _patch: ThoughtPatch, _opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return NOT_BUILT;
}
