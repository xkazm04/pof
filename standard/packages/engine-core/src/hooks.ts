/**
 * Typed hooks: the small pieces of game code a battle may call. A hook is a pure function of
 * `(ctx, args) -> { state, events }`. Its only source of randomness is `ctx.draw(purpose)`, which
 * draws from the battle's own RNG (and is logged); it gets no clock. A hook id the content names
 * but the registry lacks is refused when the content loads, never at run time.
 */
import type { ZodType } from 'zod';
import type { Content } from './content.ts';
import { fail, issue, ok, type Result } from './result.ts';
import type { BattleEvent, BattleState } from './state.ts';

export interface HookContext {
  /** A private copy of the battle state; return it (changed or not) as `state`. */
  readonly state: BattleState;
  readonly content: Content;
  /** The unit whose skill or status ran the hook. */
  readonly actor: string;
  /** The units the effect targets (after `to`). */
  readonly targets: readonly string[];
  readonly frame: number;
  /** A value in [0, 1) from the battle RNG, logged as `hook.<id>.<purpose>`. */
  draw(purpose: string): number;
}

export interface HookOutput {
  state: BattleState;
  events: BattleEvent[];
}

export type HookFn<A = Record<string, unknown>> = (ctx: HookContext, args: A) => HookOutput;

export interface HookEntry {
  fn: HookFn;
  /** Validates the `args` every hook effect passes, at load time. */
  args?: ZodType;
}

export interface HookRegistry {
  /** Register a hook. Refused (not thrown) on a duplicate or malformed id. */
  registerHook<A = Record<string, unknown>>(id: string, fn: HookFn<A>, options?: { args?: ZodType<A> }): Result<true>;
  get(id: string): HookEntry | undefined;
  has(id: string): boolean;
  ids(): string[];
}

const HOOK_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;

export function createHookRegistry(): HookRegistry {
  const entries = new Map<string, HookEntry>();
  return {
    registerHook<A>(id: string, fn: HookFn<A>, options?: { args?: ZodType<A> }): Result<true> {
      if (!HOOK_ID.test(id)) return fail([issue('id', `hook id ${JSON.stringify(id)} must be a slug`)]);
      if (entries.has(id)) return fail([issue('id', `hook ${JSON.stringify(id)} is already registered`, 'duplicate')]);
      const entry: HookEntry = { fn: fn as HookFn };
      if (options?.args !== undefined) entry.args = options.args;
      entries.set(id, entry);
      return ok(true);
    },
    get: (id) => entries.get(id),
    has: (id) => entries.has(id),
    ids: () => [...entries.keys()].sort(),
  };
}
