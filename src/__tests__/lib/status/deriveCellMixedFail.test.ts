/**
 * One entity the checker failed, beside others that passed. The cell read R3 REVIEWED or R4 PROVEN
 * off the ones that passed, and the failure was only a number in a tooltip. A judge fail on one
 * entity already condemns the cell; a checker fail is no weaker evidence.
 */
import { describe, it, expect } from 'vitest';
import { deriveCell } from '@/lib/status/statusModel';
import { readinessOf } from '@/lib/status/readiness';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';

const art = (entityId: string, status: PipelineArtifact['status'], tier: 'L0' | 'L3', reason?: string): PipelineArtifact =>
  ({ catalogId: 'c', entityId, step: 'S', data: {}, ueAssets: [], status, tier, ...(reason ? { reason } : {}) });

describe('a checker fail beside a pass', () => {
  it.each([['L0', 'Claude'], ['L3', 'UE Runtime']] as const)('%s: the cell is blocked, whatever the others earned', (tier, engine) => {
    const c = deriveCell('S', engine, [art('a', 'pass', tier), art('b', 'fail', tier, 'no socket')]);
    expect(c.grade).toBe('attention');
    expect(readinessOf(c).state).toBe('blocked');
    expect(c.reason).toBe('no socket');
  });

  it('without a fail nothing moves', () => {
    expect(deriveCell('S', 'Claude', [art('a', 'pass', 'L0'), art('b', 'pending', 'L0')]).grade).toBe('trusted');
    expect(deriveCell('S', 'UE Runtime', [art('a', 'pass', 'L3'), art('b', 'deferred', 'L3')]).grade).toBe('verified');
  });
});
