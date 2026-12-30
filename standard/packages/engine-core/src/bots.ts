/**
 * Reference bots. A bot reads the state and returns the next command; its own randomness is a
 * separate seeded stream, so a bot never perturbs the battle RNG.
 *
 * - `random`: a random usable skill on a random valid target; presses at a random frame of the window.
 * - `greedy`: the skill with the best expected immediate value; never presses (every window is a miss).
 * - `skilled`: greedy choice plus elemental weakness and timed-skill value; presses on the impact
 *   frame with probability `accuracy`, otherwise one frame outside the unassisted clean window.
 */
import type { Content, SkillDef } from './content.ts';
import { backRowMultiplier } from './effects.ts';
import { draw, type RngState } from './rng.ts';
import type { BattleState, Command, UnitState } from './state.ts';

export type BotName = 'random' | 'greedy' | 'skilled';

export interface BotOptions {
  /** `skilled` only: probability of a perfect press (default 0.85). */
  accuracy?: number;
}

export interface BotMove {
  command: Command;
  rng: RngState;
}

export type Bot = (state: BattleState, content: Content, rng: RngState) => BotMove | undefined;

interface View {
  s: BattleState;
  c: Content;
}

const unit = (v: View, uid: string): UnitState | undefined => v.s.units.find((u) => u.uid === uid);
const living = (v: View, side: UnitState['side']): UnitState[] => v.s.units.filter((u) => u.side === side && u.hp > 0);
const hpMax = (v: View, u: UnitState): number => v.c.units[u.def].stats.hp;

function stat(v: View, u: UnitState, key: 'atk' | 'def' | 'mag' | 'res' | 'spd'): number {
  let x = v.c.units[u.def].stats[key];
  for (const m of u.mods) if (m.stat === key) x += m.amount;
  for (const st of u.statuses) x += v.c.statuses[st.id]?.mods?.[key] ?? 0;
  return Math.max(0, x);
}

function usableSkills(v: View, u: UnitState): SkillDef[] {
  return v.c.units[u.def].skills.map((id) => v.c.skills[id]).filter((sk) => sk !== undefined && sk.cost <= u.mp);
}

/** Expected damage of a skill on one target, with no spread and an expected timing multiplier. */
function expectedDamage(v: View, actor: UnitState, sk: SkillDef, target: UnitState, timingMul: number, useAffinity: boolean): number {
  const rules = v.c.battles[v.s.battleId].rules;
  let total = 0;
  for (const e of sk.effects) {
    if (e.kind !== 'damage' || e.to === 'self') continue;
    const guard = stat(v, target, e.scale === 'atk' ? 'def' : 'res');
    let raw = (e.power / 100) * stat(v, actor, e.scale) * (rules.defenseK / (rules.defenseK + guard));
    if (useAffinity && e.element !== undefined) raw *= v.c.units[target.def].affinities?.[e.element] ?? 1;
    total += raw * backRowMultiplier(e.scale, target, rules.backRowTaken) * timingMul;
  }
  return Math.min(total, target.hp);
}

function healAmount(v: View, actor: UnitState, sk: SkillDef): number {
  let total = 0;
  for (const e of sk.effects) {
    if (e.kind !== 'heal') continue;
    const scale = e.scale ?? 'mag';
    total += scale === 'flat' ? e.power : (e.power / 100) * stat(v, actor, scale);
  }
  return total;
}

function chooseSmart(v: View, u: UnitState, skilled: boolean): Command {
  const foes = living(v, u.side === 'allies' ? 'foes' : 'allies');
  const friends = living(v, u.side);
  const skills = usableSkills(v, u);
  const accuracyMul = skilled ? v.c.battles[v.s.battleId].rules.timing.attack.perfect : 1;
  const weakest = friends.reduce((a, b) => (b.hp / hpMax(v, b) < a.hp / hpMax(v, a) ? b : a));
  const threshold = skilled ? 0.5 : 0.35;
  let best: { score: number; cmd: Command } | undefined;
  for (const sk of skills) {
    let score = 0;
    let targets: string[] = [];
    const mul = sk.timing?.kind === 'attack' ? accuracyMul : 1;
    if (sk.target === 'enemy') {
      let pick: UnitState | undefined;
      let pickScore = -1;
      for (const f of foes) {
        const dmg = expectedDamage(v, u, sk, f, mul, skilled);
        // Prefer kills, then raw damage, then the lower-hp target.
        const sc = dmg + (dmg >= f.hp ? 1000 : 0) - f.hp / 1000;
        if (sc > pickScore) {
          pickScore = sc;
          pick = f;
        }
      }
      if (pick === undefined) continue;
      score = expectedDamage(v, u, sk, pick, mul, skilled) + (skilled && sk.effects.some((e) => e.kind !== 'damage') ? 2 : 0);
      targets = [pick.uid];
    } else if (sk.target === 'all-enemies') {
      score = foes.reduce((n, f) => n + expectedDamage(v, u, sk, f, mul, skilled), 0);
    } else if (sk.target === 'ally' || sk.target === 'all-allies' || sk.target === 'self') {
      const heal = healAmount(v, u, sk);
      const hurt = weakest.hp / hpMax(v, weakest) < threshold;
      score = heal > 0 ? (hurt ? Math.min(heal, hpMax(v, weakest) - weakest.hp) * 1.5 : 0) : skilled ? 1 : 0;
      if (sk.target === 'ally') targets = [weakest.uid];
    }
    // Spend mp sparingly: a cost is a small tax on the score.
    score -= sk.cost * 0.25;
    if (best === undefined || score > best.score) best = { score, cmd: { kind: 'choose', actor: u.uid, skill: sk.id, targets } };
  }
  return best?.cmd ?? { kind: 'choose', actor: u.uid, skill: skills[0]?.id ?? v.c.units[u.def].skills[0], targets: [] };
}

function chooseRandom(v: View, u: UnitState, rng: RngState): BotMove {
  const skills = usableSkills(v, u);
  let [x, r] = draw(rng, 'bot.skill');
  const sk = skills[Math.floor(x * skills.length)];
  let targets: string[] = [];
  if (sk.target === 'enemy' || sk.target === 'ally') {
    const pool = living(v, sk.target === 'enemy' ? (u.side === 'allies' ? 'foes' : 'allies') : u.side);
    [x, r] = draw(r, 'bot.target');
    targets = [pool[Math.floor(x * pool.length)].uid];
  }
  return { command: { kind: 'choose', actor: u.uid, skill: sk.id, targets }, rng: r };
}

export function makeBot(name: BotName, options: BotOptions = {}): Bot {
  const accuracy = Math.min(1, Math.max(0, options.accuracy ?? 0.85));
  return (s, c, rng) => {
    const v: View = { s, c };
    switch (s.phase) {
      case 'ended':
        return undefined;
      case 'intent':
        return { command: { kind: 'tick', frames: Math.max(1, (s.resumeAt ?? s.frame) - s.frame) }, rng };
      case 'timing': {
        const t = s.timing;
        if (t === undefined) return { command: { kind: 'tick', frames: 1 }, rng };
        if (name === 'greedy') return { command: { kind: 'tick', frames: t.impactFrame + t.clean + 1 - s.frame }, rng };
        if (name === 'random') {
          const [x, r] = draw(rng, 'bot.press');
          const lo = Math.max(t.openFrame, s.frame);
          const hi = t.impactFrame + 2 * t.clean + 2;
          return { command: { kind: 'press', frame: lo + Math.floor(x * (hi - lo + 1)) }, rng: r };
        }
        const [x, r] = draw(rng, 'bot.press');
        const sk = c.skills[s.action?.skill ?? ''];
        const unassisted = sk?.timing?.window.clean ?? t.clean;
        const frame = x < accuracy ? t.impactFrame : t.impactFrame + unassisted + 1;
        return { command: { kind: 'press', frame: Math.max(frame, t.openFrame) }, rng: r };
      }
      case 'command': {
        const u = s.active === undefined ? undefined : unit(v, s.active);
        if (u === undefined) return undefined;
        if (name === 'random') return chooseRandom(v, u, rng);
        return { command: chooseSmart(v, u, name === 'skilled'), rng };
      }
    }
  };
}
