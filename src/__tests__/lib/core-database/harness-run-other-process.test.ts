/**
 * The harness also runs from the command line (run-harness.ts), on the same database as the app. The
 * app marks a 'running' row nobody works on as interrupted, but it only knew the runs of its own
 * process, so opening the app put "interrupted" on a command-line run that was still working.
 */
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-harness-owner-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const SELF = process.pid;
const asProcess = (pid: number) => Object.defineProperty(process, 'pid', { value: pid, configurable: true });

type Runs = typeof import('@/lib/harness-runs-db');
/** The store as a process that has just started sees it: it owns no run yet. */
async function freshProcess(): Promise<Runs> {
  vi.resetModules();
  vi.doMock('@/lib/db', () => ({ getDb }));
  return import('@/lib/harness-runs-db');
}
/** Record a run from a process with this id, then look at it from ours. */
async function runOwnedBy(pid: number, act: (runs: Runs) => void): Promise<Runs> {
  const owner = await freshProcess();
  asProcess(pid);
  try { act(owner); } finally { asProcess(SELF); }
  return freshProcess();
}
const start = (runId: string) => (runs: Runs) =>
  runs.startRun({ runId, projectName: 'P', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });

beforeEach(async () => { (await freshProcess()).listRuns(); getDb().prepare('DELETE FROM harness_runs').run(); });
afterAll(() => {
  asProcess(SELF);
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

it('leaves a run alone while the process that works on it is alive', async () => {
  const app = await runOwnedBy(process.ppid, start('cli-run'));
  expect(app.reapStrandedRuns()).toBe(0);
  expect(app.getRun('cli-run')).toMatchObject({ status: 'running', endedAt: null });
});

it('also when that process took over a run that had been interrupted', async () => {
  const before = await runOwnedBy(SELF, start('resumed'));
  expect(before.reapStrandedRuns()).toBe(1);
  const app = await runOwnedBy(process.ppid, (runs) => { runs.reopenRun('resumed'); });
  expect(app.reapStrandedRuns()).toBe(0);
});

it('still interrupts a run whose process is gone, and one of our own that nobody holds', async () => {
  const gone = 2 ** 22 + 1; // not a multiple of 4, so never a Windows process id, and above the usual limit elsewhere
  await runOwnedBy(gone, start('dead'));
  const app = await runOwnedBy(SELF, start('ours'));
  expect(app.reapStrandedRuns()).toBe(2);
  expect(app.getRun('dead')?.status).toBe('interrupted');
});
