/**
 * A module can run for minutes. What the step holds when it returns is what the result is merged
 * into and graded on, never the snapshot the drain listed before it started: that wrote the old
 * data back over a produce saved in the meantime.
 */
import { describe, it, expect } from 'vitest';
import { drainPythonAll, type PythonDrainDeps } from '@/lib/catalog/acceptance/pythonDrain';

const PY = { module: 'player_movement.import_clips', function: 'run' };
const listed = { catalogId: 'player-movement', entityId: 'manny', step: 'Import Mixamo Clips', status: 'deferred', data: { python: PY, clips: ['old'] } };

function run(current: Record<string, unknown> | null) {
  const saved: Record<string, unknown>[] = [];
  const graded: Record<string, unknown>[] = [];
  const deps: PythonDrainDeps = {
    listArtifacts: () => [listed],
    stepOrder: () => [listed.step],
    run: async () => ({ ok: true, data: { created: ['a'] } }),
    current: () => current,
    grade: (_c, _s, data) => { graded.push(data); return { label: 'x', tier: 'L2', status: 'pass', detail: 'ok' }; },
    save: (_c, _e, _s, data) => { saved.push(data); },
  };
  return drainPythonAll({}, deps).then((summary) => ({ summary, saved, graded }));
}

describe('drainPythonAll: a produce that lands while the module runs', () => {
  it('keeps the newer data, and grades it', async () => {
    const { saved, graded } = await run({ python: PY, clips: ['new'] });
    expect(saved).toEqual([{ python: PY, clips: ['new'], created: ['a'] }]);
    expect(graded).toEqual(saved);
  });

  it('writes nothing when the step now declares another module', async () => {
    const { saved, summary } = await run({ python: { module: 'other', function: 'run' } });
    expect(saved).toEqual([]);
    expect(summary).toMatchObject({ dispatched: 0, passed: 0, skipped: 1 });
    expect(summary.results[0]).toMatchObject({ outcome: 'superseded', to: 'deferred', changed: false });
  });

  it('writes nothing when the step was deleted', async () => {
    const { saved, summary } = await run(null);
    expect(saved).toEqual([]);
    expect(summary.results[0].outcome).toBe('superseded');
  });
});
