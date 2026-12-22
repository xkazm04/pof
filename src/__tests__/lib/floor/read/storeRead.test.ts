/** A store that fails to answer is not an empty one: the page still builds, and the log says once what could not be read. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';

const store = vi.hoisted(() => ({ error: 'database disk image is malformed' }));
vi.mock('@/lib/pipeline-artifacts-db', async (orig) => {
  const fail = () => { throw new Error(store.error); };
  return { ...(await orig<typeof import('@/lib/pipeline-artifacts-db')>()), getArtifact: fail, listArtifactVerdicts: fail };
});

import { stepArtifact } from '@/lib/floor/read/l2/catalog';
import { stepReader } from '@/lib/floor/read/l2/stepGrade';

describe('a store that cannot be read', () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
  beforeEach(() => { warn.mockClear(); });
  afterEach(() => { store.error = 'database disk image is malformed'; });

  it('answers nothing and says so once, however many steps ask', () => {
    for (const id of ['a', 'b', 'c']) expect(stepArtifact('props', id, 'Plan')).toBeNull();
    expect(warn.mock.calls.map((c) => c.join(' '))).toEqual([expect.stringMatching(/step results of props.*malformed/)]);
  });

  it('covers the steps and reviews of a whole catalog', () => {
    expect(stepReader('vfx')('x').all.every((s) => s.state === 'missing')).toBe(true);
    expect(warn.mock.calls.map((c) => c.join(' '))).toEqual([expect.stringMatching(/step results of vfx.*malformed/)]);
  });

  it('stays quiet about a store that nobody has written yet', () => {
    store.error = 'no such table: pipeline_artifacts';
    expect(stepArtifact('codex', 'a', 'Plan')).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});
