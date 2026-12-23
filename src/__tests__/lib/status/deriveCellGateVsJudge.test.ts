/**
 * The map must not show a rung above a judge fail that still binds. A runtime gate proves the step
 * runs; it says nothing about the content a judge read and refused, and the step's own banner
 * (`bridgeJudgeVerdict`) already answers `fail` for the same verdict.
 */
import { describe, it, expect } from 'vitest';
import { deriveCell } from '@/lib/status/statusModel';
import { readinessOf } from '@/lib/status/readiness';
import { bridgeJudgeVerdict, judgedContentOf } from '@/lib/catalog/acceptance/judgeBridge';
import { stepContentHash } from '@/lib/judge/contentHash';
import { RUBRIC_VERSION } from '@/lib/judge/rubrics';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';

const art = (entityId: string, tier: 'L0' | 'L3'): PipelineArtifact => ({ catalogId: 'c', entityId, step: 'Brief', data: { brief: entityId }, ueAssets: [], status: 'pass', tier });
const fail = (entityId: string, over: Partial<JudgeVerdict> = {}): JudgeVerdict => ({
  catalogId: 'c', entityId, step: 'Brief', judge: 'llm-panel', verdict: 'fail', score: 41, findings: 'thin', model: 'm',
  rubricVersion: RUBRIC_VERSION, contentHash: stepContentHash({ brief: entityId }), ...over,
});

describe('a gate pass beside a judge fail', () => {
  it('one entity passed L3, another was judged and failed: the cell is condemned, not proven', () => {
    const c = deriveCell('Brief', 'Claude', [art('a', 'L3'), art('b', 'L0')], undefined, [fail('b')]);
    expect(c.grade).toBe('attention');
    expect(readinessOf(c).state).toBe('blocked');
  });

  it('the same entity: the map answers what its own banner answers', () => {
    const a = art('a', 'L3');
    const banner = bridgeJudgeVerdict({ label: 'Brief', status: 'pass', tier: 'L3', detail: 'gate passed' }, [fail('a')], 'llm-panel', judgedContentOf(a.data, a.updatedAt));
    expect(banner.status).toBe('fail');
    expect(deriveCell('Brief', 'Claude', [a], undefined, [fail('a')]).grade).toBe('attention');
  });

  it('a fail for content the step no longer holds leaves the gate pass alone', () => {
    const c = deriveCell('Brief', 'Claude', [art('a', 'L3')], undefined, [fail('a', { contentHash: stepContentHash({ brief: 'older' }) })]);
    expect(c.grade).toBe('verified');
  });
});
