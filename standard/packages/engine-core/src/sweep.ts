/**
 * Headless balance sweep: play one battle over many seeds with one bot and report win rate, mean
 * turns and rounds, and how timing windows were graded. Pure; nothing is drawn or timed outside
 * the seeds.
 */
import { openBattle, step } from './battle.ts';
import { makeBot, type Bot, type BotName, type BotOptions } from './bots.ts';
import type { Content } from './content.ts';
import { fail, issue, ok, type Result } from './result.ts';
import { createRng, deriveSeed } from './rng.ts';
import type { BattleState, Grade } from './state.ts';

export interface SweepOptions extends BotOptions {
  /** A count (seeds 1..n) or an explicit list. */
  seeds: number | readonly number[];
  bot: BotName | Bot;
  assist?: boolean;
  /** Safety cap on commands per battle (default 5000). */
  maxSteps?: number;
}

export interface BattleOutcome {
  seed: number;
  winner: BattleState['winner'] | 'stalled';
  turns: number;
  rounds: number;
  grades: Record<Grade, number>;
}

export interface SweepReport {
  battles: number;
  wins: number;
  winRate: number;
  meanTurns: number;
  meanRounds: number;
  /** Mean count per battle of each grade. */
  meanGrades: Record<Grade, number>;
  /** Share of all graded windows per grade (0 when no window opened). */
  gradeShare: Record<Grade, number>;
  stalled: number;
  outcomes: BattleOutcome[];
}

/** Play one battle to the end with a bot. */
export function playBattle(content: Content, battleId: string, seed: number, bot: Bot, options: { assist?: boolean; maxSteps?: number } = {}): Result<BattleOutcome> {
  const opened = openBattle(content, battleId, seed, { assist: options.assist === true });
  if (!opened.ok) return opened;
  let state = opened.value.state;
  let rng = createRng(deriveSeed(seed, 0xb07));
  const grades: Record<Grade, number> = { perfect: 0, clean: 0, miss: 0 };
  const maxSteps = options.maxSteps ?? 5000;
  let steps = 0;
  for (; steps < maxSteps && state.phase !== 'ended'; steps++) {
    const move = bot(state, content, rng);
    if (move === undefined) break;
    rng = move.rng;
    const r = step(state, move.command, content);
    for (const e of r.events) {
      if (e.kind === 'timingGraded') grades[e.grade] += 1;
      if (e.kind === 'refused') return fail([issue('bot', `bot command refused at step ${steps}: ${e.reason}`)]);
    }
    state = r.state;
  }
  return ok({
    seed,
    winner: state.phase === 'ended' ? state.winner : 'stalled',
    turns: state.turn,
    rounds: state.round,
    grades,
  });
}

export function sweep(content: Content, battleId: string, options: SweepOptions): Result<SweepReport> {
  const seeds = typeof options.seeds === 'number' ? Array.from({ length: options.seeds }, (_, i) => i + 1) : [...options.seeds];
  const bot = typeof options.bot === 'string' ? makeBot(options.bot, options) : options.bot;
  const outcomes: BattleOutcome[] = [];
  for (const seed of seeds) {
    const r = playBattle(content, battleId, seed, bot, options);
    if (!r.ok) return r;
    outcomes.push(r.value);
  }
  const n = Math.max(1, outcomes.length);
  const sum = (f: (o: BattleOutcome) => number): number => outcomes.reduce((a, o) => a + f(o), 0);
  const graded = sum((o) => o.grades.perfect + o.grades.clean + o.grades.miss);
  const wins = outcomes.filter((o) => o.winner === 'allies').length;
  return ok({
    battles: outcomes.length,
    wins,
    winRate: outcomes.length === 0 ? 0 : wins / outcomes.length,
    meanTurns: sum((o) => o.turns) / n,
    meanRounds: sum((o) => o.rounds) / n,
    meanGrades: {
      perfect: sum((o) => o.grades.perfect) / n,
      clean: sum((o) => o.grades.clean) / n,
      miss: sum((o) => o.grades.miss) / n,
    },
    gradeShare: {
      perfect: graded === 0 ? 0 : sum((o) => o.grades.perfect) / graded,
      clean: graded === 0 ? 0 : sum((o) => o.grades.clean) / graded,
      miss: graded === 0 ? 0 : sum((o) => o.grades.miss) / graded,
    },
    stalled: outcomes.filter((o) => o.winner === 'stalled').length,
    outcomes,
  });
}
