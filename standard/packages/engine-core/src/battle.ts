/**
 * The pure battle step. `openBattle`/`createBattle` build the opening state; `step(state, command,
 * content)` returns the next state and the events it produced, never mutating its input.
 *
 * Flow: each round, living units act in speed order (ties: allies first, then roster order). A
 * turn runs the holder's statuses, then waits for a `choose` (ally) or shows the foe's intent for
 * `telegraphFrames` and starts its action. A timed skill opens a window: `press` grades it by the
 * press's own frame, or a `tick` past the window grades it `miss`. Time moves only by `tick`.
 */
import type { Content, SkillDef } from './content.ts';
import { applyEffect, type Graded } from './effects.ts';
import { fail, issue, ok, type Result } from './result.ts';
import { createRng, type DrawRecord } from './rng.ts';
import {
  BATTLE_STATE_V,
  CommandSchema,
  type Action,
  type BattleEvent,
  type BattleState,
  type Command,
  type UnitState,
  type Winner,
} from './state.ts';
import { cleanHalfWidth, gradeDelta } from './timing.ts';
import { alive, aliveOn, defOf, maxHp, other, rand, settle, statOf, unitOf, type Work } from './work.ts';

export interface StepResult {
  state: BattleState;
  events: BattleEvent[];
  /** Every RNG draw the step made, in order (`{ n, purpose }`). */
  draws: DrawRecord[];
}

export interface BattleOptions {
  /** Widen the clean timing window (never the perfect one). */
  assist?: boolean;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function work(state: BattleState, content: Content): Work | undefined {
  const battle = content.battles[state.battleId];
  if (battle === undefined) return undefined;
  return { s: clone(state), events: [], draws: [], content, battle };
}

/** Build the opening state and run it to the first point that needs input. */
export function openBattle(
  content: Content,
  battleId: string,
  seed: number,
  options: BattleOptions = {},
): Result<StepResult> {
  const battle = content.battles[battleId];
  if (battle === undefined) return fail([issue('battleId', `unknown battle ${JSON.stringify(battleId)}`, 'unknown-ref')]);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return fail([issue('seed', 'seed must be an integer in 0..4294967295')]);
  }
  const units: UnitState[] = [];
  const add = (side: 'allies' | 'foes', prefix: string): void => {
    battle[side].forEach((slot, i) => {
      const def = content.units[slot.unit];
      units.push({
        uid: `${prefix}${i}`,
        def: slot.unit,
        side,
        hp: def.stats.hp,
        mp: def.stats.mp ?? 0,
        row: slot.row,
        lane: slot.lane,
        down: false,
        turns: 0,
        statuses: [],
        mods: [],
      });
    });
  };
  add('allies', 'a');
  add('foes', 'f');
  const s: BattleState = {
    v: BATTLE_STATE_V,
    battleId,
    seed,
    rng: createRng(seed),
    assist: options.assist === true,
    frame: 0,
    round: 0,
    turn: 0,
    phase: 'command',
    units,
    queue: [],
    spawned: 0,
  };
  const w: Work = { s, events: [{ kind: 'battleStart', battleId, seed }], draws: [], content, battle };
  advanceTurns(w);
  return ok({ state: w.s, events: w.events, draws: w.draws });
}

/** `openBattle` without the opening events. */
export function createBattle(content: Content, battleId: string, seed: number, options: BattleOptions = {}): Result<BattleState> {
  const r = openBattle(content, battleId, seed, options);
  return r.ok ? ok(r.value.state) : r;
}

function refused(state: BattleState, command: string, reason: string): StepResult {
  return { state, events: [{ kind: 'refused', command, reason }], draws: [] };
}

/** Advance the battle by one command. Bad commands are refused (state unchanged), never thrown. */
export function step(state: BattleState, command: Command, content: Content): StepResult {
  const parsed = CommandSchema.safeParse(command);
  const kind = typeof (command as { kind?: unknown })?.kind === 'string' ? (command as { kind: string }).kind : 'unknown';
  if (!parsed.success) return refused(state, kind, `malformed command: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
  const w = work(state, content);
  if (w === undefined) return refused(state, kind, `content has no battle ${JSON.stringify(state.battleId)}`);
  if (w.s.phase === 'ended') return refused(state, kind, 'the battle has ended');
  const c = parsed.data;
  switch (c.kind) {
    case 'tick':
      tick(w, c.frames);
      break;
    case 'choose': {
      const why = choose(w, c);
      if (why !== undefined) return refused(state, kind, why);
      break;
    }
    case 'press': {
      const why = press(w, c.frame);
      if (why !== undefined) return refused(state, kind, why);
      break;
    }
  }
  return { state: w.s, events: w.events, draws: w.draws };
}

/* --------------------------------------------------------------- the turn loop */

function turnOrder(w: Work): string[] {
  const living = w.s.units.map((u, i) => ({ u, i })).filter(({ u }) => alive(u));
  living.sort((a, b) => {
    const d = statOf(w, b.u, 'spd') - statOf(w, a.u, 'spd');
    if (d !== 0) return d;
    if (a.u.side !== b.u.side) return a.u.side === 'allies' ? -1 : 1;
    return a.i - b.i;
  });
  return living.map(({ u }) => u.uid);
}

function end(w: Work, winner: Winner): void {
  const s = w.s;
  s.phase = 'ended';
  s.winner = winner;
  s.queue = [];
  delete s.active;
  delete s.intent;
  delete s.action;
  delete s.resumeAt;
  delete s.timing;
  w.events.push({ kind: 'battleEnd', winner, rounds: s.round, turns: s.turn });
}

function checkEnd(w: Work): boolean {
  if (w.s.phase === 'ended') return true;
  const allies = aliveOn(w, 'allies').length;
  const foes = aliveOn(w, 'foes').length;
  if (foes === 0) end(w, 'allies');
  else if (allies === 0) end(w, 'foes');
  else return false;
  return true;
}

function closeTurn(w: Work): void {
  delete w.s.active;
  delete w.s.intent;
  delete w.s.action;
  delete w.s.resumeAt;
  delete w.s.timing;
}

/**
 * Start-of-turn upkeep for the holder: status effects, then one turn off every status and timed
 * modifier. Returns true when a status makes the holder lose the turn.
 */
function upkeep(w: Work, uid: string): boolean {
  const first = unitOf(w, uid);
  if (first === undefined) return false;
  for (const st of [...first.statuses]) {
    const def = w.content.statuses[st.id];
    for (const e of def?.onTurnStart ?? []) {
      if (!alive(unitOf(w, uid) ?? first)) break;
      applyEffect(w, e, st.source, [uid]);
    }
  }
  const u = unitOf(w, uid);
  if (u === undefined || !alive(u)) return false;
  const skip = u.statuses.some((st) => w.content.statuses[st.id]?.skipTurn === true);
  const keep: UnitState['statuses'] = [];
  for (const st of u.statuses) {
    if (st.turns > 1) keep.push({ ...st, turns: st.turns - 1 });
    else w.events.push({ kind: 'statusExpired', target: uid, status: st.id });
  }
  u.statuses = keep;
  const mods: UnitState['mods'] = [];
  for (const m of u.mods) {
    if (m.turns === undefined) mods.push(m);
    else if (m.turns > 1) mods.push({ ...m, turns: m.turns - 1 });
    else w.events.push({ kind: 'modExpired', target: uid, stat: m.stat });
  }
  u.mods = mods;
  return skip;
}

function usable(w: Work, u: UnitState): SkillDef[] {
  return defOf(w, u)
    .skills.map((id) => w.content.skills[id])
    .filter((sk) => sk !== undefined && sk.cost <= u.mp);
}

function healsOnly(sk: SkillDef): boolean {
  return sk.effects.every((e) => e.kind === 'heal');
}

/** A foe's intent: a seeded pick among usable skills (heal-only skills only when someone is hurt). */
function chooseIntent(w: Work, u: UnitState): Action | undefined {
  let options = usable(w, u);
  const hurt = aliveOn(w, u.side).some((x) => x.hp < maxHp(w, x));
  if (!hurt && options.some((sk) => !healsOnly(sk))) options = options.filter((sk) => !healsOnly(sk));
  if (options.length === 0) return undefined;
  const sk = options[Math.floor(rand(w, 'intent.skill') * options.length)];
  let targets: string[];
  switch (sk.target) {
    case 'self':
      targets = [u.uid];
      break;
    case 'all-enemies':
      targets = aliveOn(w, other(u.side)).map((x) => x.uid);
      break;
    case 'all-allies':
      targets = aliveOn(w, u.side).map((x) => x.uid);
      break;
    case 'enemy': {
      const pool = aliveOn(w, other(u.side));
      targets = [pool[Math.floor(rand(w, 'intent.target') * pool.length)].uid];
      break;
    }
    case 'ally': {
      const pool = aliveOn(w, u.side);
      let best = pool[0];
      for (const x of pool) if (x.hp / maxHp(w, x) < best.hp / maxHp(w, best)) best = x;
      targets = [best.uid];
      break;
    }
  }
  return { actor: u.uid, skill: sk.id, targets };
}

/** Run turns until one needs input (a choose, a telegraph wait, a timing window) or the battle ends. */
function advanceTurns(w: Work): void {
  const rules = w.battle.rules;
  for (;;) {
    if (checkEnd(w)) return;
    const s = w.s;
    if (s.queue.length === 0) {
      if (s.round >= rules.maxRounds) {
        end(w, 'none');
        return;
      }
      s.round += 1;
      s.queue = turnOrder(w);
      w.events.push({ kind: 'roundStart', round: s.round });
    }
    const uid = s.queue.shift() as string;
    const u0 = unitOf(w, uid);
    if (u0 === undefined || !alive(u0)) continue;
    s.active = uid;
    s.turn += 1;
    u0.turns += 1;
    w.events.push({ kind: 'turnStart', actor: uid, round: s.round, turn: s.turn });
    const skip = upkeep(w, uid);
    settle(w);
    if (checkEnd(w)) return;
    const u = unitOf(w, uid);
    if (u === undefined || !alive(u)) {
      closeTurn(w);
      continue;
    }
    if (skip) {
      w.events.push({ kind: 'turnSkipped', actor: uid, reason: 'status' });
      closeTurn(w);
      continue;
    }
    // Nothing affordable means no command could be accepted: waiting for one would never end.
    if (usable(w, u).length === 0) {
      w.events.push({ kind: 'turnSkipped', actor: uid, reason: 'no-usable-skill' });
      closeTurn(w);
      continue;
    }
    if (u.side === 'allies') {
      w.s.phase = 'command';
      return;
    }
    const intent = chooseIntent(w, u);
    if (intent === undefined) {
      w.events.push({ kind: 'turnSkipped', actor: uid, reason: 'no-usable-skill' });
      closeTurn(w);
      continue;
    }
    w.s.intent = intent;
    w.s.resumeAt = w.s.frame + rules.telegraphFrames;
    w.events.push({ kind: 'intent', ...intent, targets: [...intent.targets], resumeAt: w.s.resumeAt });
    w.s.phase = 'intent';
    if (rules.telegraphFrames > 0) return;
    if (startAction(w, intent) === 'waiting') return;
  }
}

/** Spend the cost and either open a timing window (`waiting`) or resolve the action now (`done`). */
function startAction(w: Work, action: Action): 'waiting' | 'done' {
  const sk = w.content.skills[action.skill];
  const actor = unitOf(w, action.actor) as UnitState;
  // An intent saved before the skill's cost rose still runs, on what the actor has.
  actor.mp = Math.max(0, actor.mp - sk.cost);
  delete w.s.resumeAt;
  w.events.push({ kind: 'actionStart', actor: action.actor, skill: action.skill, targets: [...action.targets] });
  const t = sk.timing;
  const timed =
    t !== undefined &&
    ((t.kind === 'attack' && actor.side === 'allies') ||
      (t.kind === 'defend' && action.targets.some((id) => unitOf(w, id)?.side === 'allies')));
  if (timed && t !== undefined) {
    const s = w.s;
    s.action = { actor: action.actor, skill: action.skill, targets: [...action.targets] };
    s.timing = {
      kind: t.kind,
      openFrame: s.frame,
      impactFrame: s.frame + t.leadFrames,
      perfect: t.window.perfect,
      clean: cleanHalfWidth(t.window, s.assist, w.battle.rules.assistCleanScale),
    };
    s.phase = 'timing';
    w.events.push({
      kind: 'timingWindowOpen',
      actor: action.actor,
      skill: action.skill,
      timing: t.kind,
      openFrame: s.timing.openFrame,
      impactFrame: s.timing.impactFrame,
      perfect: s.timing.perfect,
      clean: s.timing.clean,
    });
    return 'waiting';
  }
  resolve(w, action);
  return 'done';
}

function resolve(w: Work, action: Action, graded?: Graded): void {
  const sk = w.content.skills[action.skill];
  for (const e of sk.effects) {
    if (w.s.phase === 'ended') break;
    applyEffect(w, e, action.actor, action.targets, graded);
    if (aliveOn(w, 'foes').length === 0 || aliveOn(w, 'allies').length === 0) break;
  }
  closeTurn(w);
}

/* ----------------------------------------------------------------- commands */

function deadline(s: BattleState): number | undefined {
  if (s.phase === 'intent') return s.resumeAt;
  if (s.phase === 'timing' && s.timing !== undefined) return s.timing.impactFrame + s.timing.clean + 1;
  return undefined;
}

function grade(w: Work, pressFrame: number | undefined): void {
  const s = w.s;
  const t = s.timing as NonNullable<BattleState['timing']>;
  const action = s.action as Action;
  const ev: BattleEvent = { kind: 'timingGraded', actor: action.actor, skill: action.skill, timing: t.kind, grade: 'miss' };
  if (pressFrame !== undefined) {
    const delta = pressFrame - t.impactFrame;
    ev.grade = gradeDelta(delta, t.perfect, t.clean);
    ev.pressFrame = pressFrame;
    ev.delta = delta;
  }
  w.events.push(ev);
  resolve(w, action, { kind: t.kind, grade: ev.grade });
  advanceTurns(w);
}

/** Advance time; deadlines inside the span fire at their own frame, so tick(a)+tick(b) = tick(a+b). */
function tick(w: Work, frames: number): void {
  const target = w.s.frame + frames;
  for (;;) {
    if (w.s.phase === 'ended') break;
    const due = deadline(w.s);
    if (due === undefined || due > target) break;
    w.s.frame = Math.max(w.s.frame, due);
    if (w.s.phase === 'intent') {
      const intent = w.s.intent as Action;
      if (startAction(w, intent) === 'done') advanceTurns(w);
    } else grade(w, undefined);
  }
  w.s.frame = Math.max(w.s.frame, target);
}

function choose(w: Work, c: Extract<Command, { kind: 'choose' }>): string | undefined {
  const s = w.s;
  if (s.phase !== 'command') return `no command is awaited (phase ${s.phase})`;
  if (c.actor !== s.active) return `it is ${s.active ?? 'nobody'}'s turn, not ${c.actor}'s`;
  const u = unitOf(w, c.actor) as UnitState;
  const def = defOf(w, u);
  if (!def.skills.includes(c.skill)) return `${def.id} has no skill ${JSON.stringify(c.skill)}`;
  const sk = w.content.skills[c.skill];
  if (sk.cost > u.mp) return `${c.skill} costs ${sk.cost} mp; ${u.uid} has ${u.mp}`;
  let targets: string[];
  switch (sk.target) {
    case 'self':
      targets = [u.uid];
      break;
    case 'all-enemies':
      targets = aliveOn(w, other(u.side)).map((x) => x.uid);
      break;
    case 'all-allies':
      targets = aliveOn(w, u.side).map((x) => x.uid);
      break;
    case 'enemy':
    case 'ally': {
      const side = sk.target === 'enemy' ? other(u.side) : u.side;
      if (c.targets.length !== 1) return `${c.skill} takes exactly one target`;
      const t = unitOf(w, c.targets[0]);
      if (t === undefined || !alive(t) || t.side !== side) {
        return `${c.targets[0]} is not a living ${sk.target === 'enemy' ? 'enemy' : 'ally'} of ${u.uid}`;
      }
      targets = [t.uid];
      break;
    }
  }
  if (startAction(w, { actor: u.uid, skill: sk.id, targets }) === 'done') advanceTurns(w);
  return undefined;
}

function press(w: Work, frame: number): string | undefined {
  const s = w.s;
  if (s.phase !== 'timing' || s.timing === undefined) return `no timing window is open (phase ${s.phase})`;
  if (frame < s.timing.openFrame) return `press at frame ${frame} is before the window opened (${s.timing.openFrame})`;
  s.frame = Math.max(s.frame, frame);
  grade(w, frame);
  return undefined;
}
