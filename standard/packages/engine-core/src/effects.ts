/**
 * The effect primitives: damage, heal, status, modifyStat, move, spawn, hook. Each applies to the
 * skill's targets (or the actor, with `to: 'self'`) on the step's working state.
 */
import { MAX_FOES, type PrimitiveEffect, type TimingKind } from './content.ts';
import type { HookContext } from './hooks.ts';
import { draw } from './rng.ts';
import { BattleStateSchema, type BattleEvent, type Grade, type UnitState } from './state.ts';
import { gradeMultiplier } from './timing.ts';
import { aliveOn, defOf, maxHp, other, rand, settle, statOf, unitOf, type Work } from './work.ts';

export interface Graded {
  kind: TimingKind;
  grade: Grade;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function backRowMultiplier(scale: 'atk' | 'mag', target: UnitState, backRowTaken: number): number {
  return scale === 'atk' && target.row === 'back' ? backRowTaken : 1;
}

export function applyEffect(w: Work, e: PrimitiveEffect, actor: string, targets: readonly string[], graded?: Graded): void {
  const src = unitOf(w, actor);
  if (src === undefined) return;
  const rules = w.battle.rules;
  const to = e.kind !== 'spawn' && e.to === 'self' ? [actor] : targets;
  const live = to.map((t) => unitOf(w, t)).filter((u): u is UnitState => u !== undefined && u.hp > 0);

  switch (e.kind) {
    case 'damage':
      for (const t of live) {
        const atk = statOf(w, src, e.scale);
        const guard = statOf(w, t, e.scale === 'atk' ? 'def' : 'res');
        let raw = (e.power / 100) * atk * (rules.defenseK / (rules.defenseK + guard));
        if (e.element !== undefined) raw *= defOf(w, t).affinities?.[e.element] ?? 1;
        raw *= backRowMultiplier(e.scale, t, rules.backRowTaken);
        let grade: Grade | undefined;
        if (graded !== undefined && (graded.kind === 'attack' || t.side === 'allies')) {
          grade = graded.grade;
          raw *= gradeMultiplier(rules, graded.kind, graded.grade);
        }
        if (rules.spread > 0) raw *= 1 + rules.spread * (2 * rand(w, 'damage.spread') - 1);
        const amount = raw <= 0 ? 0 : Math.max(1, Math.round(raw));
        t.hp = Math.max(0, t.hp - amount);
        const ev: BattleEvent = { kind: 'damage', source: actor, target: t.uid, amount };
        if (e.element !== undefined) ev.element = e.element;
        if (grade !== undefined) ev.grade = grade;
        w.events.push(ev);
      }
      break;
    case 'heal':
      for (const t of live) {
        const scale = e.scale ?? 'mag';
        let raw = scale === 'flat' ? e.power : (e.power / 100) * statOf(w, src, scale);
        if (graded?.kind === 'attack') raw *= gradeMultiplier(rules, 'attack', graded.grade);
        // A resumed save can hold more hp than the content now allows: the room left is 0, never negative.
        const amount = Math.min(Math.max(0, maxHp(w, t) - t.hp), Math.max(0, Math.round(raw)));
        t.hp += amount;
        w.events.push({ kind: 'heal', source: actor, target: t.uid, amount });
      }
      break;
    case 'status':
      for (const t of live) {
        if (e.chance !== undefined && e.chance < 100 && rand(w, 'status.chance') * 100 >= e.chance) {
          w.events.push({ kind: 'statusResisted', source: actor, target: t.uid, status: e.id });
          continue;
        }
        const held = t.statuses.find((s) => s.id === e.id);
        if (held !== undefined) {
          held.turns = Math.max(held.turns, e.turns);
          held.source = actor;
        } else t.statuses.push({ id: e.id, turns: e.turns, source: actor });
        w.events.push({ kind: 'statusApplied', source: actor, target: t.uid, status: e.id, turns: held?.turns ?? e.turns });
      }
      break;
    case 'modifyStat':
      for (const t of live) {
        const mod: UnitState['mods'][number] = { stat: e.stat, amount: e.amount };
        if (e.turns !== undefined) mod.turns = e.turns;
        t.mods.push(mod);
        const ev: BattleEvent = { kind: 'statModified', target: t.uid, stat: e.stat, amount: e.amount };
        if (e.turns !== undefined) ev.turns = e.turns;
        w.events.push(ev);
      }
      break;
    case 'move':
      for (const t of live) {
        if (e.row !== undefined) t.row = e.row;
        if (e.lane !== undefined) t.lane = e.lane;
        w.events.push({ kind: 'moved', target: t.uid, row: t.row, lane: t.lane });
      }
      break;
    case 'spawn': {
      const side = e.side === 'opposing' ? other(src.side) : src.side;
      const cap = side === 'foes' ? MAX_FOES : rules.maxAllies;
      const count = aliveOn(w, side).length;
      if (count >= cap) {
        w.events.push({ kind: 'spawnRefused', def: e.unit, side, reason: `${side} already field ${count} of ${cap}` });
        break;
      }
      const def = w.content.units[e.unit];
      w.s.spawned += 1;
      const u: UnitState = {
        uid: `s${w.s.spawned}`,
        def: e.unit,
        side,
        hp: def.stats.hp,
        mp: def.stats.mp ?? 0,
        row: 'front',
        lane: count,
        down: false,
        turns: 0,
        statuses: [],
        mods: [],
      };
      w.s.units.push(u);
      w.events.push({ kind: 'spawned', unit: u.uid, def: e.unit, side });
      break;
    }
    case 'hook':
      runHook(w, e.id, e.args ?? {}, actor, live.map((u) => u.uid));
      break;
  }
  settle(w);
}

function runHook(w: Work, id: string, args: Record<string, unknown>, actor: string, targets: string[]): void {
  const entry = w.content.hooks.get(id);
  if (entry === undefined) {
    // Unreachable for content that loaded; kept so a hand-built content object cannot crash a step.
    w.events.push({ kind: 'hookFailed', id, message: 'hook is not registered' });
    return;
  }
  let cursor = w.s.rng;
  const drawsBefore = w.draws.length;
  const refuse = (message: string): void => {
    w.draws.length = drawsBefore; // the hook's draws did not happen: the state keeps its old rng
    w.events.push({ kind: 'hookFailed', id, message });
  };
  const ctx: HookContext = {
    state: clone(w.s),
    content: w.content,
    actor,
    targets,
    frame: w.s.frame,
    draw(purpose: string): number {
      const [v, next] = draw(cursor, `hook.${id}.${purpose}`, w.draws);
      cursor = next;
      return v;
    },
  };
  try {
    const out = entry.fn(ctx, args);
    const checked = BattleStateSchema.safeParse(out?.state);
    if (!checked.success || !Array.isArray(out.events)) {
      const where = checked.success ? 'events is not a list' : checked.error.issues[0]?.message ?? 'bad state';
      refuse(`hook returned an invalid result: ${where}`);
      return;
    }
    w.s = { ...checked.data, rng: cursor };
    w.events.push(...out.events);
  } catch (err) {
    refuse(err instanceof Error ? err.message : String(err));
  }
}
