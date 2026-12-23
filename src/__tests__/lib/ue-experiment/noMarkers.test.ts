import { describe, it, expect } from 'vitest';
import { runExperiment, type RunnerDeps } from '@/lib/ue-experiment/runner';

const deps: RunnerDeps = {
  run: async () => {}, fileExists: (p) => /UnrealEditor/.test(p), env: { POF_UE_UPROJECT: 'C:/p/PoF.uproject' }, now: () => 7,
  detectEditors: () => [], editorLease: { acquire: () => ({ ok: true }), release: () => {} },
};

describe('an experiment whose editor never reached the script', () => {
  it('says so', async () => {
    const res = await runExperiment({ python: 'x = 1' }, deps);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/did not finish/);
  });
});
