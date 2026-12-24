/**
 * WP3 acceptance 6 on committed graphs:
 *
 *   - 2,000 walks over a 10k-node `generateStoryGraph` document in UNDER 30 s, measured;
 *   - IDENTITY: graphs without `mode: 'all'` walk exactly as before the wave-4 amendments: the report, with the new
 *     explicit zeros dropped and livelocked walks folded back into `truncated`, hashes to the value the pre-amendment
 *     walker produced (pinned below, measured 2026-11-01 at seed 1 x 2,000 walks).
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { canonicalize } from '@/lib/story/canonical';
import { generateStoryGraph } from '@/lib/story/fixtures';
import { sampleGraph } from '@/lib/story/walker';
import { offerGraph, softlockGraph } from '@/lib/story/walker-fixtures';
import { logger } from '@/lib/logger';
import type { StoryGraph, WalkerReport } from '@/lib/story/types';

const BUDGET_MS = 30_000;

/** The report as the pre-amendment walker shaped it: no explicit zeros, livelocks counted as truncations, no sample size in the run id. */
function legacyHash(r: WalkerReport): string {
  const reach: Record<string, Record<string, number>> = {};
  for (const [n, row] of Object.entries(r.evidence.reach)) {
    const kept = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== 0));
    if (Object.keys(kept).length > 0) reach[n] = kept;
  }
  const outcomes = Object.fromEntries(Object.entries(r.outcomes).map(([c, { livelocked, ...o }]) => [c, { ...o, truncated: o.truncated + (livelocked ?? 0) }]));
  const truncatedAt: Record<string, number> = { ...r.truncatedAt };
  for (const [k, v] of Object.entries(r.livelockedAt ?? {})) truncatedAt[k] = (truncatedAt[k] ?? 0) + v;
  const rest: Partial<WalkerReport> = { ...r };
  delete rest.livelockedAt;
  const runs = r.evidence.runs.map((run) => ({ ...run, runId: run.runId.replace(/:samples-\d+$/, '') }));
  const legacy = { ...rest, evidence: { ...r.evidence, runs, reach }, outcomes, truncatedAt, findings: r.findings.filter((f) => f.code !== 'LIVELOCK_LEAD') };
  return createHash('sha256').update(canonicalize(legacy)).digest('hex').slice(0, 16);
}
/** Pre-amendment report hashes (seed 1, 2,000 walks), measured before the wave-4 change landed. */
const PINNED: Record<string, string> = {
  gen600: 'dfb77d9dfcdb8334', softlock: '16c68f3bd9d09ac6', offer: '48ad627ed1bbe4fa',
};

describe('committed 10k-node fixture (CI timing)', () => {
  it('2,000 walks over generateStoryGraph({nodes: 10000}) complete under 30 s, measured', () => {
    const g = generateStoryGraph({ nodes: 10000, seed: 1 });
    const t0 = performance.now();
    const r = sampleGraph(g, { seed: 1, samples: 2000 });
    const ms = performance.now() - t0;
    logger.info(`[storygraph-walker] generated 10,000 nodes x 2,000 walks: ${ms.toFixed(0)} ms, ${r.steps} steps`);
    expect(ms).toBeLessThan(BUDGET_MS);
    // A clean graph: every walk ends at one of its two endings.
    const o = r.outcomes.uniform;
    expect(Object.values(o.endings).reduce((a, b) => a + b, 0)).toBe(2000);
    expect(r.findings.filter((f) => f.code === 'SOFTLOCK_LEAD')).toEqual([]);
  });
});

describe('identity without mode: all (committed graphs)', () => {
  const cases: [string, () => StoryGraph][] = [['gen600', () => generateStoryGraph({ nodes: 600, seed: 7 })], ['softlock', softlockGraph], ['offer', offerGraph]];
  for (const [name, make] of cases) {
    it(`${name}: same leads and outcomes as the pre-amendment walker (only explicit zeros are new)`, () => {
      expect(legacyHash(sampleGraph(make(), { seed: 1, samples: 2000 }))).toBe(PINNED[name]);
    });
  }
});
