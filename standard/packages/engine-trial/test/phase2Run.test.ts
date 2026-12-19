import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Thresholds } from '../src/compare.ts';
import type { Phase2Report } from '../src/phase2Report.ts';
import {
  INTERRUPTED, commonTarget, parsePhase2Args, partialFailed, planPhase2Cells, referenceProblems, runPhase2Command, runPhase2Matrix, targetFor,
  type DriverBrowser, type OpenedReferences, type PageAnswer, type PageDriver,
} from '../src/phase2Run.ts';

const quiet = () => {
  const lines: string[] = [];
  return { lines, io: { log: (s: string) => lines.push(s), error: (s: string) => lines.push(s) } };
};
const OPEN: Thresholds = { idDiffMax: 0.005, interiorDiffMax: 0, largestRegionReport: 12, missingEntityMinPixels: 6, shrunkEntityMinPixels: 24, shrunkEntityKeep: 0.5, depthAbsMetres: 0.02, depthRel: 0.002, depthQuantile: 0.999, frozen: false };
const REFS: OpenedReferences = {
  worldDir: 'C:/nowhere/trial-1km', worldCatalogSha256: 'cat', indexSha256: 'idx', index: { catalogSha256: 'cat', policy: 'levels-v1', size: { width: 320, height: 180 }, entries: [] },
};

/**
 * A driver with no browser: every probe passes with bc7 and rgba8; the route page times out (no result), the late page
 * answers a pass whose release is zero. `seen` records each world query's mode and whether the in-progress file existed.
 */
function fakeDriver(o: { inProgress?: string; lateZero?: boolean } = {}): { driver: PageDriver; seen: { mode: string; fileThere: boolean }[] } {
  const seen: { mode: string; fileThere: boolean }[] = [];
  const browser: DriverBrowser = {
    version: 'fake 1',
    connected: () => true,
    probe: async () => ({ status: 'pass', detail: '', info: { textureTargets: ['bc7', 'rgba8'] } as never, renderer: 'fake GPU' }),
    world: async (query): Promise<PageAnswer> => {
      const mode = new URLSearchParams(query).get('mode') ?? '';
      seen.push({ mode, fileThere: o.inProgress !== undefined && existsSync(o.inProgress) });
      if (mode === 'route') return { error: 'timeout after 1020 s', ms: 1_020_000 };
      return {
        ms: 20_000,
        world: {
          kind: 'pof.trial-world-result', mode, status: 'pass', detail: '', origin: 'null', target: 'bc7', ms: 19_000,
          late: {
            steps: [{ name: 'settle-at-start', ticks: 300, matches: [], coldTicks: 6 }], problems: [], heldNothing: [], ticks: 300, failures: {} as never, refusedInStep: 1,
            release: { liveReservations: 0, ledgerTotal: 0, meshGpu: 0, textureGpu: 0, meshCpu: 0, textureCpu: 0, lifecycle: [], zero: o.lateZero ?? true },
          },
        },
      };
    },
    close: async () => {},
  };
  return { driver: { launch: async () => browser, close: async () => {} }, seen };
}

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});
const tempDir = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'pof-phase2-run-'));
  dirs.push(d);
  return d;
};

describe('phase 2 run planning', () => {
  it('plans every browser, API and executor, SwiftShader with views only and PlayCanvas release-sources in Chrome with the route only', () => {
    const plan = planPhase2Cells({});
    expect(plan).toHaveLength(3 * 2 * 3 + 2);
    const sw = plan.filter((c) => c.browser === 'chromium-swiftshader');
    expect(sw.every((c) => c.modes.join() === 'views' && c.notRun.route === 'not run on a software rasteriser')).toBe(true);
    const rs = plan.filter((c) => c.config === 'release-sources');
    expect(rs.map((c) => `${c.browser}/${c.api}/${c.modes.join()}`)).toEqual(['chrome-gpu/webgl2/route', 'chrome-gpu/webgpu/route']);
    expect(plan.filter((c) => c.browser === 'chrome-gpu' && c.config === 'default').every((c) => c.modes.join() === 'views,route,late,timed')).toBe(true);
  });

  it('a --modes filter leaves the other modes not run and drops release-sources without the route', () => {
    const plan = planPhase2Cells({ browsers: ['chrome-gpu'], modes: ['views', 'late'] });
    expect(plan).toHaveLength(6);
    expect(plan[0]).toMatchObject({ modes: ['views', 'late'], notRun: { route: 'filtered out by --modes', timed: 'filtered out by --modes' } });
  });

  it('chooses the common target from executors 1 and 2, and the executor\'s own first target when it lacks it', () => {
    expect(commonTarget(['bc7', 'etc2', 'rgba8'], ['astc4x4', 'etc2', 'bc7', 'rgba8'])).toBe('bc7');
    expect(commonTarget(['etc2', 'rgba8'], ['astc4x4', 'rgba8'])).toBe('rgba8');
    expect(commonTarget('unmeasured', ['bc7'])).toBe('unmeasured');
    expect(targetFor(['bc7', 'rgba8'], 'bc7')).toBe('bc7');
    expect(targetFor(['astc4x4', 'rgba8'], 'bc7')).toBe('astc4x4');
    expect(targetFor('unmeasured', 'bc7')).toBe('auto');
  });
});

describe('phase 2 references', () => {
  const index = { catalogSha256: 'cat', policy: 'levels-v1', size: { width: 320, height: 180 } };
  it('refuses an index whose catalog, policy or size is not the world\'s, and a committed copy of another catalog', () => {
    expect(referenceProblems({ worldCatalog: 'cat', index, policy: 'levels-v1' })).toEqual([]);
    expect(referenceProblems({ worldCatalog: 'other', index, policy: 'levels-v1' })).toEqual(['the references are for catalog cat, the world\'s catalog is other']);
    expect(referenceProblems({ worldCatalog: 'cat', index: { ...index, policy: 'levels-v1-radii-0-0-0' }, policy: 'levels-v1' }))
      .toEqual(['the references are for policy levels-v1-radii-0-0-0, the pages use levels-v1']);
    expect(referenceProblems({ worldCatalog: 'cat', index: { ...index, size: { width: 96, height: 54 } }, policy: 'levels-v1' }))
      .toEqual(['the references are 96 x 54, the captures are 320 x 180']);
    expect(referenceProblems({ worldCatalog: 'cat', index, policy: 'levels-v1', committedCatalog: 'old' }))
      .toEqual(['the committed standard/trials/phase2/references-index.json is for catalog old, the world\'s catalog is cat']);
  });
});

describe('phase 2 run through a page driver (no browser)', () => {
  it('goes on after a page that gave no result, reports progress after every cell mode, and reads late zero-at-end from the release', async () => {
    const { driver, seen } = fakeDriver();
    const progress: Phase2Report[] = [];
    const r = await runPhase2Matrix({
      worldDir: 'C:/nowhere/trial-1km', thresholds: OPEN, references: REFS, browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['poof'], modes: ['route', 'late'],
      filters: ['--only executor=poof'], driver, onProgress: (p) => progress.push(p),
    });
    expect(seen.map((s) => s.mode)).toEqual(['route', 'late']);
    const c = r.cells[0];
    expect(c.route).toEqual({ status: 'fail', detail: 'timeout after 1020 s', ms: 1_020_000, result: 'unmeasured' });
    expect(c.late.status).toBe('pass');
    expect(c.late.result !== 'unmeasured' && c.late.result.zeroLiveAtEnd).toBe(true);
    expect(c.status).toBe('fail');
    expect(r.worldResults).toBe(1);
    expect(r.world).toEqual({ name: 'trial-1km', catalogSha256: 'cat', policy: 'levels-v1' });
    expect(r.references).toEqual({ catalogSha256: 'cat', policy: 'levels-v1', size: { width: 320, height: 180 }, indexSha256: 'idx' });
    // After the route mode, after the late mode, after the cell: each partial and marked interrupted.
    expect(progress).toHaveLength(3);
    expect(progress.every((p) => p.partial && p.filters.includes(INTERRUPTED))).toBe(true);
    expect(progress[0].cells[0].route.status).toBe('fail');
    expect(progress[0].cells[0].late.status).toBe('not-run');
    expect(r.filters).not.toContain(INTERRUPTED);
  });

  it('writes the in-progress file during the run and renames it at the end; a failed required cell makes a partial run exit 1', async () => {
    const out = tempDir();
    const inProgress = join(out, 'phase2-static.partial.inprogress.json');
    const { driver, seen } = fakeDriver({ inProgress });
    const { io } = quiet();
    const code = await runPhase2Command(['run', '--browsers', 'chrome-gpu', '--apis', 'webgpu', '--only', 'executor=poof', '--modes', 'route,late', '--out', out], io,
      { worldDir: 'C:/nowhere', thresholds: OPEN, driver, references: REFS });
    expect(seen).toEqual([{ mode: 'route', fileThere: false }, { mode: 'late', fileThere: true }]);
    expect(existsSync(inProgress)).toBe(false);
    const final = JSON.parse(readFileSync(join(out, 'phase2-static.partial.json'), 'utf8')) as Phase2Report;
    expect(final.filters).not.toContain(INTERRUPTED);
    expect(existsSync(join(out, 'phase2-static.partial.md'))).toBe(true);
    expect(code).toBe(1); // the route page timed out in a required cell
  });

  it('a full run in which no world page answered writes nothing over the evidence and exits 1', async () => {
    const out = tempDir();
    const silent: PageDriver = {
      launch: async () => ({ version: 'fake 1', connected: () => true, probe: async () => ({ status: 'pass', detail: '', info: { textureTargets: ['bc7'] } as never }), world: async () => ({ error: 'net::ERR_CONNECTION_REFUSED', ms: 5 }), close: async () => {} }),
      close: async () => {},
    };
    const { lines, io } = quiet();
    const code = await runPhase2Command(['run', '--headed', '--out', out], io, { worldDir: 'C:/nowhere', thresholds: { ...OPEN, frozen: true }, driver: silent, references: REFS });
    expect(code).toBe(1);
    expect(existsSync(join(out, 'phase2-static.json'))).toBe(false);
    expect(existsSync(join(out, 'phase2-static.md'))).toBe(false);
    const kept = JSON.parse(readFileSync(join(out, 'phase2-static.inprogress.json'), 'utf8')) as Phase2Report;
    expect(kept.partial).toBe(true);
    expect(lines.join('\n')).toMatch(/no world page answered a result: the evidence is unchanged/);
  }, 20_000);

  it('a failing findings cell does not make a partial run fail', () => {
    const r = { cells: [{ role: 'finding', status: 'fail' }, { role: 'required', status: 'pass' }, { role: 'required', status: 'unsupported' }] } as unknown as Phase2Report;
    expect(partialFailed(r)).toBe(false);
    expect(partialFailed({ cells: [{ role: 'reported', status: 'fail' }] } as unknown as Phase2Report)).toBe(true);
  });
});

describe('phase 2 command line', () => {
  it('refuses a full run while the thresholds are not frozen, or without --headed, before anything is launched', async () => {
    const { lines, io } = quiet();
    expect(await runPhase2Command(['run'], io, { worldDir: 'C:/nowhere', thresholds: OPEN })).toBe(2);
    expect(lines.join('\n')).toMatch(/a full run refuses to start while standard\/trials\/phase2\/thresholds.json says "frozen": false/);
    const headless = quiet();
    expect(await runPhase2Command(['run'], headless.io, { worldDir: 'C:/nowhere', thresholds: { ...OPEN, frozen: true } })).toBe(2);
    expect(headless.lines.join('\n')).toMatch(/a full run needs --headed/);
  });

  it('refuses references that are not the world\'s before any browser launches', async () => {
    const { lines, io } = quiet();
    expect(await runPhase2Command(['run', '--headed'], io, { worldDir: 'C:/nowhere/trial-1km', thresholds: { ...OPEN, frozen: true } })).toBe(2);
    expect(lines.join('\n')).toMatch(/^the world at C:\/nowhere\/trial-1km: /);
  });

  it('refuses bad arguments with exit 2', async () => {
    for (const argv of [['run', '--only', 'executor=cpu'], ['run', '--modes', 'views,walk'], ['run', '--route-limit', '0'], ['sizes', '--only', 'executor=poof'], ['shots', '--passes', '1'], ['run', '--out', '--headed'], ['run', '--world']]) {
      const { io } = quiet();
      expect([argv.join(' '), await runPhase2Command(argv, io, { worldDir: 'C:/nowhere' })]).toEqual([argv.join(' '), 2]);
    }
  });

  it('--route-limit and every other filter make the run partial; lists are de-duplicated', () => {
    const a = parsePhase2Args(['run', '--route-limit', '5']);
    expect(a).toMatchObject({ cmd: 'run', filters: ['--route-limit 5'], options: { routeLimit: 5 } });
    expect(parsePhase2Args(['run', '--headed', '--world', 'C:/w', '--out', 'C:/o'])).toMatchObject({ filters: [], options: { headed: true }, worldDir: 'C:/w', outDir: 'C:/o' });
    expect(parsePhase2Args(['run', '--only', 'executor=poof,poof,wgpu', '--browsers', 'firefox,firefox', '--apis', 'webgpu,webgl2,webgpu']))
      .toMatchObject({ options: { executors: ['poof', 'wgpu'], browsers: ['firefox'], apis: ['webgpu', 'webgl2'] } });
    expect(parsePhase2Args(['run', '--out', '--headed'])).toEqual({ error: '--out expects a value, not --headed' });
  });
});
