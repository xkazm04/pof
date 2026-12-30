/**
 * This game's known share of the model spend: only runs that name it, an unpriced run counted apart and never as 0,
 * and the room and the plan saying the same figures.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { recordSpend, ensureCliSpendTables } from '@/lib/cli-spend-db';
import { getDb } from '@/lib/db';
import { amountOf, spendShare } from '@/lib/claude-terminal/spendShare';
import { floorGame } from '@/lib/floor/read/game';
import { llmCostArea } from '@/lib/floor/read/l0';
import { llmCostCollection } from '@/lib/floor/read/l1/spend';
import { spendModel } from '@/components/floor/rooms/report/spendModel';

/** Yesterday: the room shows the latest ten days, so a fixed day falls out of it. */
const RECENT = new Date(Date.now() - 86_400_000).toISOString();
const run = (costUsd: number, over: Partial<Parameters<typeof recordSpend>[0]> = {}) =>
  recordSpend({ costUsd, tokensIn: 0, tokensOut: 0, taskType: 'thought-part', sessionKey: 'gtai/t-0000000a', recordedAt: RECENT, ...over });
const game = () => {
  const g = floorGame('gtai', { root: null, snapshot: null });
  if (!g.ok) throw new Error('no game');
  return g.data;
};

beforeEach(() => { ensureCliSpendTables(); getDb().exec('DELETE FROM cli_spend'); });

describe('spendShare', () => {
  beforeEach(() => {
    run(2);
    run(0, { status: 'aborted', success: false, tokensOut: 900 });
    run(3, { sessionKey: 'other-game/t-0000000b' });
    run(5, { taskType: 'judge-content', sessionKey: 'gtai/t-0000000a' });
    run(7, { taskType: 'studio-turn', sessionKey: null });
    run(0, { taskType: 'studio-turn', sessionKey: null, status: 'failed', success: false });
  });

  it('counts only runs that name the game, and the rest is given to none', () => {
    expect(spendShare(['gtai'])).toMatchObject({
      studio: { runs: 6, usd: 17, unknown: 2 }, game: { runs: 2, usd: 2, unknown: 1 }, unnamed: { runs: 3, usd: 12, unknown: 1 },
      unknownTokensOut: 900,
    });
  });

  it('the room shows the share, the total, the unnamed part and the unpriced runs', () => {
    const c = llmCostCollection(game())!;
    expect(spendModel(c)).toMatchObject({ usd: 17, game: 2, gameRuns: 2, unnamed: 12, runs: 6, unknown: 2, seenTokens: 900 });
    expect(spendModel(c).tasks.find((t) => t.key === 'studio-turn')).toMatchObject({ usd: 7, runs: 2, unknown: 1 });
    expect(c.partial).toContain('council runs');
    expect(c.partial).toContain('generated voice');
    expect(llmCostArea(game()).metrics.map((m) => m.value)).toEqual([17, 2]);
  });
});

describe('runs without a price', () => {
  it('are "cost not known", never 0', () => {
    run(0, { status: 'aborted', success: false });
    expect(amountOf(spendShare(['gtai']).game)).toBe('cost not known');
    const m = spendModel(llmCostCollection(game())!);
    expect(m).toMatchObject({ usd: 'cost not known', game: 'cost not known' });
    expect(m.tasks[0]).toMatchObject({ noCost: true });
    expect(m.days.find((d) => d.key === RECENT.slice(0, 10))).toMatchObject({ noCost: true });
  });

  it('a game no run names says so', () => {
    run(1, { sessionKey: null, taskType: 'studio-turn' });
    expect(spendModel(llmCostCollection(game())!).game).toBe('no run names it');
    expect(llmCostArea(game()).metrics).toHaveLength(1);
    expect(llmCostArea(game()).note).toContain('No run names this game yet');
  });
});
