/**
 * An A/B test is decided on what the judges found DURING it. A version that was served before
 * the test began brings old verdicts along, and those used to count for its arm.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';

const h = vi.hoisted(() => ({ artifacts: [] as unknown[], verdicts: [] as unknown[], reads: 0 }));
vi.mock('@/lib/pipeline-artifacts-db', async (orig) => ({
  ...(await orig<typeof import('@/lib/pipeline-artifacts-db')>()),
  listAllArtifacts: () => { h.reads++; return h.artifacts; },
}));
vi.mock('@/lib/status/judge-verdicts-db', async (orig) => ({
  ...(await orig<typeof import('@/lib/status/judge-verdicts-db')>()),
  listVerdicts: () => h.verdicts,
}));
const { db } = vi.hoisted(() => ({ db: { current: null as import('better-sqlite3').Database | null } }));
vi.mock('@/lib/db', () => ({ getDb: () => db.current }));

import Database from 'better-sqlite3';
import { createVariant, startABTest, getTestViews, concludeTest } from '@/lib/prompt-evolution/engine';
import { upsertABTest } from '@/lib/prompt-evolution/evolution-db';
import { computeVariantFitness } from '@/lib/prompt-evolution/judge-fitness';
import type { SubModuleId } from '@/types/modules';
import type { ABTest } from '@/types/prompt-evolution';
import { unwrap } from '@/types/result';

const MOD = 'arpg-combat' as SubModuleId;
const START = '2026-12-01T10:00:00.700Z';

function judged(variantId: string, n: number, verdict: 'pass' | 'fail', judgedAt: string) {
  for (let i = 0; i < n; i++) {
    const key = { catalogId: 'items', entityId: `itm-${h.artifacts.length}`, step: 'Attributes' };
    h.artifacts.push({ ...key, data: { _provenance: { engine: 'llm', promptVariantId: variantId } }, ueAssets: [], status: 'pass' } as unknown as PipelineArtifact);
    h.verdicts.push({ ...key, judge: 'llm-panel', verdict, score: verdict === 'pass' ? 90 : 10, findings: '', model: 'm', judgedAt } as JudgeVerdict);
  }
}

function runningTest(item: string): ABTest {
  const a = createVariant(MOD, item, 'Implement a melee attack for the character.');
  const b = createVariant(MOD, item, 'Add a melee combo with verification steps.');
  const test = { ...unwrap(startABTest(MOD, item, a.id, b.id)), createdAt: START, variantATrials: 5, variantBTrials: 5, variantASuccesses: 5, variantBSuccesses: 5 };
  upsertABTest(test);
  // The start of a test is written once, so the store does not take a new one: set it in the row.
  db.current!.prepare('UPDATE prompt_ab_tests SET created_at = ? WHERE id = ?').run(START, test.id);
  return test;
}

beforeEach(() => { db.current = new Database(':memory:'); h.artifacts = []; h.verdicts = []; h.reads = 0; });

describe('judge verdicts from before a test began', () => {
  it('do not decide it', () => {
    const t = runningTest('ac-1');
    judged(t.variantAId, 9, 'pass', '2026-11-20 08:00:00'); // served long before the test
    judged(t.variantAId, 3, 'fail', '2026-12-01 11:00:00');
    judged(t.variantBId, 3, 'pass', '2026-12-01 11:00:00');
    const view = getTestViews(MOD)[0].verdict!;
    expect(view).toMatchObject({ basis: 'judge', trialsA: 3, rateA: 0, trialsB: 3, rateB: 1, leader: 'B' });
    expect(unwrap(concludeTest(t.id)).winnerId).toBe(t.variantBId);
  });

  it('are not enough for a judged verdict on their own', () => {
    const t = runningTest('ac-1');
    judged(t.variantAId, 9, 'pass', '2026-11-20 08:00:00');
    judged(t.variantBId, 9, 'fail', '2026-11-20 08:00:00');
    expect(getTestViews(MOD)[0].verdict).toMatchObject({ basis: 'self-reported' });
  });

  it('are told apart by time, not by text: SQLite writes UTC without a zone, and to the second', () => {
    judged('v', 1, 'pass', '2026-12-01 09:59:59');
    judged('v', 1, 'pass', '2026-12-01 10:00:00'); // the second the test began in
    judged('v', 1, 'pass', '2026-12-01T10:30:00Z');
    judged('v', 1, 'pass', '');
    const read = (since?: string) => computeVariantFitness(h.artifacts as PipelineArtifact[], h.verdicts as JudgeVerdict[], since)[0].verdicts;
    expect(read()).toBe(4);
    expect(read(START)).toBe(2);
  });

  it('are left out with one read of the tables, however many tests there are', () => {
    for (const item of ['ac-1', 'ac-2', 'ac-3']) runningTest(item);
    judged('someone', 1, 'pass', '2026-12-01 11:00:00');
    expect(getTestViews(MOD)).toHaveLength(3);
    expect(h.reads).toBe(1);
  });
});
