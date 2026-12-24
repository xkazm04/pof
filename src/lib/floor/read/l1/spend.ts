/** The LLM involvement room: what was spent on models, this game's known share, and its decisions about them. */
import type { FloorL1 } from '@/lib/floor/types';
import { compact } from '../derive';
import type { FloorGame } from '../game';
import { modelSpend } from '../sources';
import { amountOf, COST_NOT_KNOWN } from '@/lib/claude-terminal/spendShare';
import { decisionCards } from './snapshot';

type L1 = FloorL1;

/** The decisions about models: who works on the game, the budget, AI in the shipped game. */
export const MODEL_DECISIONS = ['ship.agents', 'ship.budget', 'tech.playtimeAi'] as const;

/** What the log does not hold, in words. */
const NOT_HELD = 'Not in this log: council runs (they report tokens, not money; the Hall shows them) and generated voice.';
const usd = (n: number) => Math.round(n * 100) / 100;
/** A line of a list: runs and their known amount, with the runs that have none counted apart. */
const line = (key: string, runs: number, cost: number, unknown: number, order: 'runs-first' | 'usd-first') => {
  const amount = runs > 0 && unknown >= runs ? COST_NOT_KNOWN : `${usd(cost)} USD`;
  const count = `${runs} runs`;
  const apart = unknown && unknown < runs ? `, ${unknown} with cost not known` : '';
  return `${key}: ${order === 'runs-first' ? `${count}, ${amount}` : `${amount}, ${count}`}${apart}`;
};

/** The studio's model spend and this game's known share of it (partial: never the game's whole cost). */
export function llmCostCollection(game: FloorGame, title = 'LLM involvement'): L1 | null {
  const s = modelSpend(game.dataIds);
  if (!s) return null;
  const { studio, game: own, unnamed, unknownTokensOut, unknownByTask, unknownByDay } = s.share;
  const cards = game.snapshot ? decisionCards(game, game.snapshot, MODEL_DECISIONS) : [];
  const source = 'the log of model runs';
  const fact = (label: string, value: number | string, unit?: string) => ({ label, value, ...(unit ? { unit } : {}), source });
  return compact({
    gameId: game.id, node: 'llm-cost', title, real: true, kindHint: 'info', source: 'Poof\'s own log of model runs.',
    partial: `This game\u2019s figure counts only the runs that name it. Runs that name no game are not shared out. ${NOT_HELD}`,
    rows: [], facets: [],
    facts: [
      fact('studio spend so far', amountOf(studio), 'USD'),
      own.runs ? fact('this game, from runs that name it', amountOf(own), 'USD') : fact('this game, from runs that name it', 'no run names it'),
      fact('from runs that name no game', amountOf(unnamed), 'USD'),
      fact('model runs', studio.runs),
      fact('runs that name this game', own.runs),
      fact('runs with cost not known', studio.unknown),
      fact('tokens written', s.totalTokensOut),
      ...(unknownTokensOut ? [fact('tokens seen in runs with cost not known', unknownTokensOut)] : []),
    ],
    lists: [
      { title: 'Spend by task type', items: s.byTaskType.map((t) => line(t.key, t.runs, t.costUsd, unknownByTask[t.key] ?? 0, 'runs-first')), source },
      { title: 'Spend by day (latest 10)', items: s.daily.slice(-10).map((d) => line(d.day, d.runs, d.costUsd, unknownByDay[d.day] ?? 0, 'usd-first')), source },
    ].filter((l) => l.items.length),
    ...(cards.length ? { cards } : {}),
  }) as L1;
}
