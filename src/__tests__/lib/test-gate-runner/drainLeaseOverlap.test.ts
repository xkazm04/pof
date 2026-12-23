import { describe, it, expect, beforeEach } from 'vitest';
import { acquireLeases, __resetLeases } from '@/lib/test-gate-runner/drain-lease';

beforeEach(() => __resetLeases());

describe('a drain that names an entity without its catalog', () => {
  it.each([['items|e1', '*|e1'], ['*|e1', 'items|e1'], ['*|e1', 'items|*'], ['items|*', '*|e1']])('%s held refuses %s', (held, next) => {
    expect(acquireLeases([held]).ok).toBe(true);
    expect(acquireLeases([next])).toEqual({ ok: false, conflict: held });
  });

  it('leaves another entity alone', () => {
    expect(acquireLeases(['*|e1']).ok).toBe(true);
    expect(acquireLeases(['items|e2']).ok).toBe(true);
  });
});
