/**
 * `@pof-std/engine-core` - the deterministic headless core of the Poof engine. Browser-safe.
 *
 * Law: nothing here reads a clock, a timer, an ambient random source or any global. Time enters
 * as frames (`tick`) and press frames; randomness is the seeded `RngState` carried in the battle
 * state. `test/determinism.test.ts` holds the canary.
 */
export * from './result.ts';
export * from './rng.ts';
export * from './clock.ts';
export * from './hash.ts';
export * from './content.ts';
export * from './hooks.ts';
export * from './state.ts';
export * from './timing.ts';
export { openBattle, createBattle, step, type StepResult, type BattleOptions } from './battle.ts';
export * from './bots.ts';
export * from './sweep.ts';
export * from './replay.ts';
export * from './save.ts';
