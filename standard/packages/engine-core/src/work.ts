/**
 * The working context of one step: a private copy of the state that the step mutates, the events
 * and draws it reports, and read-only helpers over content. Never exported from the package.
 */
import type { BattleDef, Content, ModStat, UnitDef } from './content.ts';
import { draw, type DrawRecord } from './rng.ts';
import type { BattleEvent, BattleState, Side, UnitState } from './state.ts';

export interface Work {
  s: BattleState;
  events: BattleEvent[];
  draws: DrawRecord[];
  content: Content;
  battle: BattleDef;
}

export function rand(w: Work, purpose: string): number {
  const [v, next] = draw(w.s.rng, purpose, w.draws);
  w.s.rng = next;
  return v;
}

export function unitOf(w: Work, uid: string): UnitState | undefined {
  return w.s.units.find((u) => u.uid === uid);
}

export function defOf(w: Work, u: UnitState): UnitDef {
  return w.content.units[u.def];
}

export function alive(u: UnitState): boolean {
  return u.hp > 0;
}

export function other(side: Side): Side {
  return side === 'allies' ? 'foes' : 'allies';
}

export function aliveOn(w: Work, side: Side): UnitState[] {
  return w.s.units.filter((u) => u.side === side && alive(u));
}

export function maxHp(w: Work, u: UnitState): number {
  return defOf(w, u).stats.hp;
}

/** Base stat plus modifiers and status mods, never below 0. */
export function statOf(w: Work, u: UnitState, key: ModStat): number {
  let v = defOf(w, u).stats[key];
  for (const m of u.mods) if (m.stat === key) v += m.amount;
  for (const st of u.statuses) v += w.content.statuses[st.id]?.mods?.[key] ?? 0;
  return Math.max(0, v);
}

/** Report every unit that has reached 0 hp and was not yet reported. */
export function settle(w: Work): void {
  for (const u of w.s.units) {
    if (u.hp <= 0 && !u.down) {
      u.hp = 0;
      u.down = true;
      u.statuses = [];
      u.mods = [];
      w.events.push({ kind: 'defeated', unit: u.uid });
    }
  }
}
