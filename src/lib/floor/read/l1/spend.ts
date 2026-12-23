/** The LLM involvement room: what the studio spent on models, and the game's decisions about them. For every game. */
import type { FloorL1 } from '@/lib/floor/types';
import { compact } from '../derive';
import type { FloorGame } from '../game';
import { modelSpend } from '../sources';
import { decisionCards } from './snapshot';

type L1 = FloorL1;

/** The decisions about models: who works on the game, the budget, AI in the shipped game. */
export const MODEL_DECISIONS = ['ship.agents', 'ship.budget', 'tech.playtimeAi'] as const;

/** The whole studio's model spend (partial: not this game's cost). */
export function llmCostCollection(game: FloorGame, title = 'LLM involvement'): L1 | null {
  const s = modelSpend();
  if (!s) return null;
  const cards = game.snapshot ? decisionCards(game, game.snapshot, MODEL_DECISIONS) : [];
  const usd = (n: number) => Math.round(n * 100) / 100;
  return compact({
    gameId: game.id, node: 'llm-cost', title, real: true, kindHint: 'info', source: 'Poof\'s own log of model runs.',
    partial: 'This is what the whole studio has spent on models, for every game together. Runs are not recorded per game, so this game\u2019s share is unknown.',
    rows: [], facets: [],
    facts: [
      { label: 'studio spend so far', value: usd(s.totalCostUsd), unit: 'USD', source: 'the log of model runs' },
      { label: 'model runs', value: s.totalRuns, source: 'the log of model runs' },
      { label: 'tokens written', value: s.totalTokensOut, source: 'the log of model runs' },
    ],
    lists: [
      { title: 'Spend by task type', items: s.byTaskType.map((t) => `${t.key}: ${t.runs} runs, ${usd(t.costUsd)} USD`), source: 'the log of model runs' },
      { title: 'Spend by day (latest 10)', items: s.daily.slice(-10).map((d) => `${d.day}: ${usd(d.costUsd)} USD, ${d.runs} runs`), source: 'the log of model runs' },
    ].filter((l) => l.items.length),
    ...(cards.length ? { cards } : {}),
  }) as L1;
}
