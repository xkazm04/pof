/**
 * Replay: the opening state for (battle, seed) plus a list of commands gives one state and one
 * hash, the sha256 of the state's canonical JSON. Same inputs, same hash, on every machine.
 */
import { openBattle, step, type BattleOptions } from './battle.ts';
import type { Content } from './content.ts';
import { hashJson } from './hash.ts';
import { ok, type Result } from './result.ts';
import type { DrawRecord } from './rng.ts';
import type { BattleEvent, BattleState, Command } from './state.ts';

export interface ReplayResult {
  state: BattleState;
  hash: string;
  /** Every event, the opening ones included. */
  events: BattleEvent[];
  draws: DrawRecord[];
}

/** The replay hash of a state: sha256 of its canonical JSON. */
export function hashState(state: BattleState): string {
  return hashJson(state);
}

export function replay(
  content: Content,
  battleId: string,
  seed: number,
  commands: readonly Command[],
  options: BattleOptions = {},
): Result<ReplayResult> {
  const opened = openBattle(content, battleId, seed, options);
  if (!opened.ok) return opened;
  let state = opened.value.state;
  const events = [...opened.value.events];
  const draws = [...opened.value.draws];
  for (const c of commands) {
    const r = step(state, c, content);
    state = r.state;
    events.push(...r.events);
    draws.push(...r.draws);
  }
  return ok({ state, hash: hashState(state), events, draws });
}
