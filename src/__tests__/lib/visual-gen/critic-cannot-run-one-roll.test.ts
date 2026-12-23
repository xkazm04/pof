// @vitest-environment node
/** A mesh critic that never reported graded nothing, so it may not send the job to a second paid generation. */
import { describe, it, expect, vi } from 'vitest';
import { critiqueMesh } from '@/lib/visual-gen/mesh-critique';
import { generateUntilAcceptable } from '@/lib/visual-gen/best-of-n';

const outcomes = [
  ['could not start', { stdout: '', code: null, spawnError: 'spawn python.exe EACCES' }, /could not start.*EACCES/],
  ['ran out of time', { stdout: 'loading', code: null, timedOut: true }, /timed out after 1 min/],
  ['crashed', { stdout: 'ImportError: trimesh', code: 1 }, /exit 1.*ImportError: trimesh/],
] as const;

describe('a critic process that reported nothing', () => {
  it.each(outcomes)('%s: one paid roll, delivered ungated with the reason', async (_name, outcome, reason) => {
    const roll = vi.fn(async () => ({ ok: true, meshPath: 'm.glb' }));
    const out = await generateUntilAcceptable(roll, {
      maxAttempts: 3,
      critic: (p) => critiqueMesh(p, { run: async () => ({ ...outcome }), fileExists: () => true, env: { POF_TRIPOSR_ROOT: 'r' } }),
    });
    expect(roll).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ accepted: false, ungated: true });
    expect(out.reason).toMatch(reason);
  });

  it('a mesh the critic could not read is still worth another roll', async () => {
    const roll = vi.fn(async () => ({ ok: true, meshPath: 'm.glb' }));
    await generateUntilAcceptable(roll, {
      maxAttempts: 3,
      critic: (p) => critiqueMesh(p, { run: async () => ({ stdout: 'POF_CRITIQUE_ERROR=cannot load mesh', code: 1 }), fileExists: () => true, env: { POF_TRIPOSR_ROOT: 'r' } }),
    });
    expect(roll).toHaveBeenCalledTimes(2);
  });
});
