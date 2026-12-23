import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeTempDir } from '../../helpers/temp-dirs';
import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';

// In-memory DB, mocked before importing anything that touches harness-runs-db.
const testDb = new Database(':memory:');
vi.mock('@/lib/db', () => ({ getDb: () => testDb }));
// A resume whose refusal broke would run the real loop: it must never reach a paid session from here.
vi.mock('@/lib/harness/claude-session', async (orig) => ({
  ...(await orig<typeof import('@/lib/harness/claude-session')>()),
  spawnClaudeSession: () => Promise.reject(new Error('no session may start in this test')),
}));

import { startRun, finalizeRun, reopenRun, getRun, reapStrandedRuns } from '@/lib/harness-runs-db';
import {
  resolveRunIdentity,
  rehydrateHarnessOrchestrator,
  readRunMeta,
  isResumableStatus,
  healStrandedAreas,
  createDefaultConfig,
  type RunMeta,
} from '@/lib/harness/orchestrator';
import type { GamePlan, ModuleArea, HarnessConfig } from '@/lib/harness/types';

beforeEach(() => {
  testDb.exec('DROP TABLE IF EXISTS harness_runs');
  testDb.exec('DROP TABLE IF EXISTS harness_runs_old');
});

// ── test fixtures ──────────────────────────────────────────────────────────────

/** A statePath dir with a run-meta.json + a real config snapshot on disk. */
function seedStateDir(runId: string, parentRunId?: string): { statePath: string; projectPath: string } {
  const projectPath = makeTempDir('proj-');
  const statePath = makeTempDir('state-');
  const config = createDefaultConfig({ projectPath, projectName: 'PoF', ueVersion: '5.8', statePath });
  fs.writeFileSync(path.join(statePath, 'harness-config.json'), JSON.stringify(config, null, 2));
  const meta: RunMeta = { runId, projectPath, statePath, startedAt: '2026-01-01T00:00:00.000Z', ...(parentRunId ? { parentRunId } : {}) };
  fs.writeFileSync(path.join(statePath, 'run-meta.json'), JSON.stringify(meta, null, 2));
  return { statePath, projectPath };
}

function area(id: string, status: ModuleArea['status']): ModuleArea {
  return {
    id, moduleId: 'arpg-combat' as never, label: id, description: '',
    checklistItemIds: [], featureNames: [], dependsOn: [], status, features: [],
  };
}

function plan(areas: ModuleArea[]): GamePlan {
  return {
    game: 'PoF', projectPath: 'C:/p', ueVersion: '5.8', areas, iteration: 3,
    totalFeatures: 0, passingFeatures: 0, createdAt: '', updatedAt: '',
  };
}

// ── healStrandedAreas ──────────────────────────────────────────────────────────

describe('healStrandedAreas', () => {
  it('flips in-progress areas back to pending and counts them', () => {
    const p = plan([area('a', 'in-progress'), area('b', 'completed'), area('c', 'in-progress')]);
    const healed = healStrandedAreas(p);
    expect(healed).toBe(2);
    expect(p.areas.map((a) => a.status)).toEqual(['pending', 'completed', 'pending']);
  });
  it('is a no-op when nothing is stranded', () => {
    const p = plan([area('a', 'completed'), area('b', 'pending')]);
    expect(healStrandedAreas(p)).toBe(0);
  });
});

// ── isResumableStatus ──────────────────────────────────────────────────────────

describe('isResumableStatus', () => {
  it('paused / interrupted / running are resumable; completed / error are not', () => {
    expect(isResumableStatus('paused')).toBe(true);
    expect(isResumableStatus('interrupted')).toBe(true);
    expect(isResumableStatus('running')).toBe(true);
    expect(isResumableStatus('completed')).toBe(false);
    expect(isResumableStatus('error')).toBe(false);
    expect(isResumableStatus(undefined)).toBe(false);
  });
});

// ── reopenRun (DB re-adopt) ─────────────────────────────────────────────────────

describe('reopenRun', () => {
  it('reopens an interrupted run to running (resumable) and re-registers it live', () => {
    startRun({ runId: 'r1', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    finalizeRun({ runId: 'r1', status: 'interrupted', endedAt: '2026-01-01T00:01:00.000Z', plan: null, progress: [], guide: null, cost: null });
    expect(getRun('r1')?.status).toBe('interrupted');

    expect(reopenRun('r1')).toBe(true);
    expect(getRun('r1')?.status).toBe('running');
    expect(getRun('r1')?.endedAt).toBeNull();

    // Now live in-process → the reaper must NOT interrupt it again.
    reapStrandedRuns();
    expect(getRun('r1')?.status).toBe('running');
  });
  it('returns false for a nonexistent run', () => {
    startRun({ runId: 'seed', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    expect(reopenRun('ghost')).toBe(false);
  });
});

// ── resolveRunIdentity (resume vs fork vs fresh) ────────────────────────────────

describe('resolveRunIdentity', () => {
  it('fresh when no run-meta exists at the statePath', () => {
    const statePath = makeTempDir('state-');
    expect(resolveRunIdentity(statePath)).toEqual({ mode: 'fresh' });
  });

  it('RESUMES (same runId) when the prior run is paused', () => {
    const { statePath } = seedStateDir('run-paused');
    startRun({ runId: 'run-paused', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    finalizeRun({ runId: 'run-paused', status: 'paused', endedAt: '2026-01-01T00:01:00.000Z', plan: null, progress: [], guide: null, cost: null });
    expect(resolveRunIdentity(statePath)).toEqual({ mode: 'resume', resumeRunId: 'run-paused' });
  });

  it('RESUMES a reaped interrupted run (reaper hand-off)', () => {
    const { statePath } = seedStateDir('run-int');
    startRun({ runId: 'run-int', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    finalizeRun({ runId: 'run-int', status: 'interrupted', endedAt: '2026-01-01T00:01:00.000Z', plan: null, progress: [], guide: null, cost: null });
    const id = resolveRunIdentity(statePath);
    expect(id.mode).toBe('resume');
    expect(id.resumeRunId).toBe('run-int');
  });

  it('RESUMES (adopts the id) when run-meta exists but the DB row vanished', () => {
    const { statePath } = seedStateDir('run-ghost');
    // No DB row inserted for run-ghost, but ensure the table exists.
    startRun({ runId: 'seed', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    expect(resolveRunIdentity(statePath)).toEqual({ mode: 'resume', resumeRunId: 'run-ghost' });
  });

  it('FORKS with provenance when the prior run completed', () => {
    const { statePath } = seedStateDir('run-done');
    startRun({ runId: 'run-done', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    finalizeRun({ runId: 'run-done', status: 'completed', endedAt: '2026-01-01T00:05:00.000Z', plan: null, progress: [], guide: null, cost: null });
    const id = resolveRunIdentity(statePath);
    expect(id.mode).toBe('fork');
    expect(id.parentRunId).toBe('run-done');
    expect(id.resumeRunId).toBeUndefined();
  });

  it('FORCE-forks even from a resumable run', () => {
    const { statePath } = seedStateDir('run-paused2');
    startRun({ runId: 'run-paused2', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    finalizeRun({ runId: 'run-paused2', status: 'paused', endedAt: '2026-01-01T00:01:00.000Z', plan: null, progress: [], guide: null, cost: null });
    const id = resolveRunIdentity(statePath, { forceFork: true });
    expect(id).toEqual({ mode: 'fork', parentRunId: 'run-paused2' });
  });
});

// ── a run another live process works on ──────────────────────────────────────

describe('a run another live process is working on', () => {
  const heldBy = (pid: number, runId: string) => {
    const { statePath } = seedStateDir(runId);
    startRun({ runId, projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    testDb.prepare('UPDATE harness_runs SET owner_pid = ? WHERE run_id = ?').run(pid, runId);
    return statePath;
  };

  it('is neither resumed nor forked by a second start, and the refusal names the process', () => {
    const statePath = heldBy(process.ppid, 'run-cli');
    expect(() => resolveRunIdentity(statePath)).toThrow(`process id ${process.ppid}`);
    expect(() => resolveRunIdentity(statePath, { forceFork: true })).toThrow('another process');
    expect(() => rehydrateHarnessOrchestrator(statePath)).toThrow('another process');
    expect(isResumableStatus('running', process.ppid)).toBe(false);
  });

  it('is not joined by a paused orchestrator that still holds its id, and its row stays as it is', async () => {
    const { statePath } = seedStateDir('run-taken');
    const configFile = path.join(statePath, 'harness-config.json');
    fs.writeFileSync(configFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(configFile, 'utf8')), maxIterations: 0, checkpoint: false }));
    const rh = rehydrateHarnessOrchestrator(statePath)!;
    startRun({ runId: 'run-taken', projectName: 'p', projectPath: 'C:/p', startedAt: '2026-01-01T00:00:00.000Z', plan: null, cost: null });
    testDb.prepare('UPDATE harness_runs SET owner_pid = ? WHERE run_id = ?').run(process.ppid, 'run-taken');
    await expect(rh.orchestrator.resume()).rejects.toThrow('another process');
    expect(getRun('run-taken')?.status).toBe('running');
  });

  it('is resumed when that process is gone', () => {
    const statePath = heldBy(2 ** 22 + 1, 'run-dead'); // never a Windows process id, above the usual limit elsewhere
    expect(resolveRunIdentity(statePath)).toEqual({ mode: 'resume', resumeRunId: 'run-dead' });
  });
});

// ── rehydrateHarnessOrchestrator (restart resume, SAME runId) ───────────────────

describe('rehydrateHarnessOrchestrator', () => {
  it('rebuilds an orchestrator adopting the same runId from disk', () => {
    const { statePath } = seedStateDir('run-x');
    const rh = rehydrateHarnessOrchestrator(statePath);
    expect(rh).not.toBeNull();
    // Same runId — no fragmentation across the "restart".
    expect(rh!.runId).toBe('run-x');
    expect(rh!.orchestrator.getRunId()).toBe('run-x');
    expect(rh!.config.statePath).toBe(statePath);
  });

  it('returns null when there is no run-meta', () => {
    const statePath = makeTempDir('state-');
    // config present but no run-meta.
    fs.writeFileSync(path.join(statePath, 'harness-config.json'), JSON.stringify({} as HarnessConfig));
    expect(rehydrateHarnessOrchestrator(statePath)).toBeNull();
  });

  it('returns null when the config snapshot is missing', () => {
    const statePath = makeTempDir('state-');
    const meta: RunMeta = { runId: 'r', projectPath: 'C:/p', statePath, startedAt: '' };
    fs.writeFileSync(path.join(statePath, 'run-meta.json'), JSON.stringify(meta));
    expect(rehydrateHarnessOrchestrator(statePath)).toBeNull();
  });

  it('readRunMeta round-trips the persisted binding', () => {
    const { statePath } = seedStateDir('run-rt', 'parent-1');
    const meta = readRunMeta(statePath);
    expect(meta?.runId).toBe('run-rt');
    expect(meta?.parentRunId).toBe('parent-1');
  });
});
