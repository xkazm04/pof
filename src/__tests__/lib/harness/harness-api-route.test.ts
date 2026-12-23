import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { NextRequest } from 'next/server';

// Capture the config the route hands to the orchestrator, and stub the loop so
// no real Claude sessions spawn. createDefaultConfig stays REAL (via ...actual)
// so we exercise the true body → config mapping — the actual bug site.
let capturedConfig: unknown = null;
const fakeOrchestrator = {
  on: vi.fn(() => () => {}),
  start: vi.fn(async () => ({})),
  pause: vi.fn(),
  resume: vi.fn(async () => ({})),
  getPlan: vi.fn(() => null),
  getGuide: vi.fn(() => null),
  getCost: vi.fn(() => null),
  getRunId: vi.fn(() => null),
  getCheckpoints: vi.fn(() => null),
};

vi.mock('@/lib/harness', async (orig) => {
  const actual = await orig<typeof import('@/lib/harness')>();
  return {
    ...actual,
    createHarnessOrchestrator: vi.fn((cfg: unknown) => {
      capturedConfig = cfg;
      return fakeOrchestrator;
    }),
  };
});
vi.mock('@/lib/harness-runs-db', () => ({ reapStrandedRuns: vi.fn(() => 0) }));

import { POST } from '@/app/api/harness/route';
import { SCENARIOS } from '@/lib/harness/scenarios';

type Cfg = import('@/lib/harness').HarnessConfig;

function startReq(body: Record<string, unknown>): NextRequest {
  return { json: async () => ({ action: 'start', ...body }), headers: new Headers() } as unknown as NextRequest;
}

const REQUIRED = { projectPath: 'C:/proj', projectName: 'Proj', ueVersion: '5.8' };

beforeEach(() => {
  capturedConfig = null;
  (globalThis as unknown as { harnessStatus: string }).harnessStatus = 'idle';
});

describe('POST /api/harness — control-surface mapping', () => {
  it('1b: maxConcurrent from the POST body reaches the executor config', async () => {
    const res = await POST(startReq({ ...REQUIRED, maxConcurrent: 5 }));
    expect(res.status).toBe(200);
    expect((capturedConfig as Cfg).executor.maxConcurrent).toBe(5);
  });

  it('1b: maxConcurrent is reachable even WITHOUT sessionTimeoutMs (the old gate)', async () => {
    await POST(startReq({ ...REQUIRED, maxConcurrent: 3 }));
    const cfg = capturedConfig as Cfg;
    expect(cfg.executor.maxConcurrent).toBe(3);
    // default timeout still applied when only concurrency is passed
    expect(cfg.executor.sessionTimeoutMs).toBe(30 * 60 * 1000);
  });

  it('1c: a plan for deleted screens is refused with the reason, and starts nothing', async () => {
    for (const scenario of ['ui-overhaul', 'content-overhaul']) {
      const res = await POST(startReq({ ...REQUIRED, scenario }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('src/components/modules');
      expect(capturedConfig).toBeNull();
    }
  });

  it('1c: a scenario name selects the shared curated area set', async () => {
    const scenario = SCENARIOS['ui-overhaul'];
    const retired = scenario.retired;
    delete scenario.retired;
    try {
      await POST(startReq({ ...REQUIRED, scenario: 'ui-overhaul' }));
      expect((capturedConfig as Cfg).areas).toBe(scenario.areas);
    } finally { scenario.retired = retired; }
  });

  it('a start whose projectPath differs from the statePath\'s run is refused with a 400, not a 500', async () => {
    // resolveRunIdentity THROWS on the mismatch (the right refusal); the route
    // used to let that throw escape — an unhandled 500 with no body, so neither
    // the UI nor pof_harness_start learned which run owns the path.
    const fs = await import('fs');
    const os = await import('os');
    const path = await import('path');
    const statePath = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-state-'));
    fs.writeFileSync(path.join(statePath, 'run-meta.json'), JSON.stringify({
      runId: 'run_other', projectPath: 'C:/some-other-project', statePath, startedAt: '2026-01-01T00:00:00.000Z',
    }));
    try {
      const res = await POST(startReq({ ...REQUIRED, statePath }));
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain('belongs to project');
      expect(body.error).toContain('run_other');
      expect(capturedConfig).toBeNull(); // no orchestrator was built
    } finally {
      fs.rmSync(statePath, { recursive: true, force: true });
    }
  });

  it('1c: an unknown scenario is rejected loudly (400), not silently ignored', async () => {
    const res = await POST(startReq({ ...REQUIRED, scenario: 'does-not-exist' }));
    expect(res.status).toBe(400);
    expect(capturedConfig).toBeNull();
  });

  it('1a: a 0–1 targetPassRate fraction is normalized to a percent', async () => {
    await POST(startReq({ ...REQUIRED, targetPassRate: 0.9 }));
    expect((capturedConfig as Cfg).targetPassRate).toBe(90);
  });

  it('1d: the unlimited opt-out flows through to config', async () => {
    await POST(startReq({ ...REQUIRED, unlimited: true }));
    expect((capturedConfig as Cfg).unlimited).toBe(true);
  });
});

describe('POST /api/harness — Direction 3 control-surface parity', () => {
  it('themeDirective flows through to config', async () => {
    await POST(startReq({ ...REQUIRED, themeDirective: 'Star Wars ARPG' }));
    expect((capturedConfig as Cfg).themeDirective).toBe('Star Wars ARPG');
  });

  it('rejects an over-length themeDirective loudly (400)', async () => {
    const res = await POST(startReq({ ...REQUIRED, themeDirective: 'x'.repeat(2001) }));
    expect(res.status).toBe(400);
    expect(capturedConfig).toBeNull();
  });

  it('areaPassThreshold reaches the executor config', async () => {
    await POST(startReq({ ...REQUIRED, areaPassThreshold: 80 }));
    expect((capturedConfig as Cfg).executor.areaPassThreshold).toBe(80);
  });

  it('areaPassThreshold is reachable even WITHOUT sessionTimeoutMs/maxConcurrent', async () => {
    await POST(startReq({ ...REQUIRED, areaPassThreshold: 0.75 }));
    const cfg = capturedConfig as Cfg;
    expect(cfg.executor.areaPassThreshold).toBe(0.75);
    expect(cfg.executor.sessionTimeoutMs).toBe(30 * 60 * 1000);
  });

  it('rejects an out-of-range areaPassThreshold (400)', async () => {
    for (const bad of [0, -1, 150, Number.NaN]) {
      capturedConfig = null;
      (globalThis as unknown as { harnessStatus: string }).harnessStatus = 'idle';
      const res = await POST(startReq({ ...REQUIRED, areaPassThreshold: bad }));
      expect(res.status).toBe(400);
      expect(capturedConfig).toBeNull();
    }
  });

  it('passRateBasis flows through and rejects an unknown basis (400)', async () => {
    await POST(startReq({ ...REQUIRED, passRateBasis: 'self-reported' }));
    expect((capturedConfig as Cfg).passRateBasis).toBe('self-reported');

    capturedConfig = null;
    (globalThis as unknown as { harnessStatus: string }).harnessStatus = 'idle';
    const res = await POST(startReq({ ...REQUIRED, passRateBasis: 'wishful' }));
    expect(res.status).toBe(400);
    expect(capturedConfig).toBeNull();
  });

  // `resolveRunIdentity` refuses a statePath that belongs to a different project
  // by THROWING, and its message names both projects plus the two remedies. The
  // route has no outer catch, so before this the throw escaped the handler and the
  // caller got a framework 500 with none of that text — a caller error reported as
  // a server error, with the guidance dropped on the floor.
  it('refuses a statePath owned by ANOTHER project with a 400 that carries the reason', async () => {
    const statePath = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-route-state-'));
    fs.writeFileSync(
      path.join(statePath, 'run-meta.json'),
      JSON.stringify({
        runId: 'run_other',
        projectPath: 'C:/some/other/project',
        statePath,
        startedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const res = await POST(startReq({ ...REQUIRED, statePath }));

    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/belongs to project/);
    // The remedies survive the boundary — that is the whole point of the 400.
    expect(body.error).toMatch(/fork:true/);
    expect(capturedConfig).toBeNull();

    fs.rmSync(statePath, { recursive: true, force: true });
  });
});
