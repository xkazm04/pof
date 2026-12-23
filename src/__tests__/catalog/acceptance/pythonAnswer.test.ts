import { describe, it, expect, vi } from 'vitest';
import { drainPythonAll, type PythonDrainDeps } from '@/lib/catalog/acceptance/pythonDrain';
import { pythonStepOk, pythonStepSuccess } from '@/lib/catalog/acceptance/pythonStepCheckers';

const python = { module: 'pm', function: 'import_clips' };

async function rerun(stored: Record<string, unknown>, returned: unknown) {
  const save = vi.fn();
  const deps: PythonDrainDeps = {
    listArtifacts: () => [{ catalogId: 'player-movement', entityId: 'e', step: 'Import', status: 'pass', data: { python, ...stored } }],
    stepOrder: () => ['Import'],
    run: async () => ({ ok: true, data: returned }),
    grade: (_c, _s, data) => pythonStepSuccess('Import')(data),
    save,
  };
  const s = await drainPythonAll({}, deps, { force: true });
  return { row: s.results[0], data: save.mock.calls[0]?.[3] as Record<string, unknown> | undefined };
}

describe('a forced re-run is graded on its own answer', () => {
  it('a module that returned nothing does not pass on what the last run made', async () => {
    const { row, data } = await rerun({ created: ['A_Run'], skipped: [], failed: [] }, null);
    expect(row.to).toBe('deferred');
    expect(row.detail).toContain('returned no result');
    expect(data).toEqual({ python });
  });

  it('a failure of the last run does not condemn a clean one', async () => {
    const { row } = await rerun({ created: [], failed: ['A_Run: no skeleton'] }, { created: ['A_Run'], skipped: [] });
    expect(row.to).toBe('pass');
  });

  it('what the step holds besides the answer is kept', async () => {
    const { data } = await rerun({ note: 'keep me', created: ['old'] }, { created: ['new'] });
    expect(data).toEqual({ python, note: 'keep me', created: ['new'] });
  });
});

describe('a failure the module did not put in a list', () => {
  it('still fails the step, in its own words', () => {
    const r = pythonStepSuccess('Import')({ created: ['A'], failed: 'import crashed' });
    expect(r.status).toBe('fail');
    expect(r.reason).toBe('import crashed');
    expect(pythonStepSuccess('Import')({ created: ['A'], failed: [{ clip: 'A_Run' }] }).reason).toContain('A_Run');
  });

  it('a failed check without an issue still gives a reason', () => {
    expect(pythonStepOk('Mesh')({ ok: false }).reason).toContain('named no issue');
  });

  it('an empty or absent list is no failure', () => {
    expect(pythonStepSuccess('Import')({ created: ['A'], failed: [] }).status).toBe('pass');
    expect(pythonStepSuccess('Import')({ created: ['A'] }).status).toBe('pass');
  });
});
