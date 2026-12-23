import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Thresholds } from '../src/compare.ts';
import { dirtyPaths } from '../src/matrix.ts';
import { CULL_CHECK_FORMAT, phaseCheck, type CodeState, type CullCheck, type Phase2Report } from '../src/phase2Report.ts';
import {
  INTERRUPTED, addHost, commonTarget, conformanceCount, diagnosisText, indexDifferences, parsePhase2Args, partialFailed, planPhase2Cells, readCodeState,
  referenceProblems, runPhase2Command, runPhase2Matrix, targetFor, type DriverBrowser, type OpenedReferences, type PageAnswer, type PageDriver,
} from '../src/phase2Run.ts';
import type { ReferenceEntry } from '../src/references.ts';

const quiet = () => {
  const lines: string[] = [];
  return { lines, io: { log: (s: string) => lines.push(s), error: (s: string) => lines.push(s) } };
};
const OPEN: Thresholds = { idDiffMax: 0.001, interiorDiffMax: 0, largestRegionReport: 12, missingEntityMinPixels: 6, shrunkEntityMinPixels: 24, shrunkEntityKeep: 0.5, depthAbsMetres: 0.02, depthRel: 0.002, depthQuantile: 0.999, frozen: false };
const REFS: OpenedReferences = {
  worldDir: 'C:/nowhere/trial-1km', worldCatalogSha256: 'cat', indexSha256: 'idx', committedDifferences: [],
  index: { catalogSha256: 'cat', policy: 'levels-v1', size: { width: 320, height: 180 }, entries: [] },
};
const CODE: CodeState = { commit: 'a'.repeat(40), standardTree: 'b'.repeat(40), dirty: [], kernelWasmSha256: 'c'.repeat(64), kernelGlueSha256: '9'.repeat(64) };
const CULL: CullCheck = {
  format: CULL_CHECK_FORMAT, date: '2026-12-20T00:00:00.000Z', seconds: 300, catalogSha256: 'cat', policy: 'levels-v1', size: { width: 320, height: 180 },
  poses: 113, views: 12, routePoses: 101, equal: true, culledInstances: 1000, posesWithCulling: 113,
};
const counters = (requests: number) => ({ requests, bytes: requests * 10, refused: 0, ignored: 0, fetchMs: requests * 2, verifyMs: requests });
const HOST = { chunks: counters(100), docs: counters(5), refs: counters(1) };
/** The 23 conformance steps, all run and passed. */
const STEPS = Array.from({ length: 23 }, (_, i) => ({ name: `step-${i}`, ok: true, detail: '' }));
/** Three steps, one of them not run: what an executor at an older boundary answers under a pass status. */
const SHORT = [{ name: 'a', ok: true, detail: '' }, { name: 'b', ok: true, detail: '' }, { name: 'c', ok: true, detail: 'not run', notRun: true as const }];

/**
 * A driver with no browser: every probe passes with bc7 and rgba8 and its 23 conformance steps; the route page times out
 * (no result, but the host page's counters were read), the late page answers a pass whose release is zero. `seen` records
 * each world query's mode and what the in-progress file held then.
 */
function fakeDriver(o: { inProgress?: string; lateZero?: boolean; probe?: Awaited<ReturnType<DriverBrowser['probe']>> } = {}): { driver: PageDriver; seen: { mode: string; fileThere: boolean; whole: boolean }[] } {
  const seen: { mode: string; fileThere: boolean; whole: boolean }[] = [];
  const browser: DriverBrowser = {
    version: 'fake 1',
    connected: () => true,
    probe: async () => o.probe ?? ({ status: 'pass', detail: '', info: { textureTargets: ['bc7', 'rgba8'] } as never, renderer: 'fake GPU', conformance: conformanceCount(STEPS) }),
    world: async (query): Promise<PageAnswer> => {
      const mode = new URLSearchParams(query).get('mode') ?? '';
      const fileThere = o.inProgress !== undefined && existsSync(o.inProgress);
      // Whatever the file holds while the run goes on parses: it is written whole, under another name, and renamed.
      let whole = true;
      if (fileThere) {
        try {
          JSON.parse(readFileSync(o.inProgress!, 'utf8'));
        } catch {
          whole = false;
        }
      }
      seen.push({ mode, fileThere, whole });
      if (mode === 'route') {
        return { error: 'timeout after 1020 s; last progress: route: pass 1 of 2, route-041: settle (tick 9000), 912.4 s into the frame, message 318; no page error', ms: 1_020_000, host: HOST };
      }
      return {
        ms: 20_000, host: HOST,
        world: {
          kind: 'pof.trial-world-result', mode, status: 'pass', detail: '', origin: 'null', target: 'bc7', ms: 19_000,
          late: {
            steps: [{ name: 'settle-at-start', ticks: 300, matches: [], coldTicks: 6 }], problems: [], heldNothing: [], ticks: 300, failures: {} as never, refusedInStep: 1, failure: 'unmeasured',
            release: { liveReservations: 0, ledgerTotal: 0, meshGpu: 0, textureGpu: 0, meshCpu: 0, textureCpu: 0, wasmMemory: 'unmeasured', lifecycle: [], zero: o.lateZero ?? true },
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

  const pose = { x: 1.5, y: 2, z: -3.25, yaw: 0.5, pitch: 0, fovY: 1.2, near: 0.1, far: 2048 };
  const entry = (id: string, over: Partial<ReferenceEntry> = {}): ReferenceEntry => ({
    id, file: `${id}.bin`, sha256: `sha-${id}`, pose, cameraCell: { x: 1, z: 2 }, submitted: { instances: 1, triangles: 2 }, resident: { instances: 1, triangles: 2 },
    drawHash: `draw-${id}`, holes: 0, terrainEntities: [1], ...over,
  });
  const world = { ...index, entries: [entry('spawn-eye'), entry('route-000'), entry('route-001')] };

  it('binds the world folder\'s references to the commit entry by entry: id, sha256, pose and draw hash', () => {
    // The committed copy also carries the run's headline numbers; what is compared is the entries.
    expect(indexDifferences(world, { ...world, run: { seconds: 1 } } as never)).toEqual([]);
    // A reference regenerated after the copy was committed: same catalog, another capture.
    expect(indexDifferences({ ...world, entries: [entry('spawn-eye'), entry('route-000', { sha256: 'other' }), entry('route-001')] }, world)).toEqual(['route-000: sha256 differs']);
    // The view poses come from the world folder's index and are recomputed nowhere: a moved pose is caught here.
    expect(indexDifferences({ ...world, entries: [entry('spawn-eye', { pose: { ...pose, yaw: 0.6 } }), entry('route-000'), entry('route-001', { drawHash: 'x', sha256: 'y' })] }, world))
      .toEqual(['spawn-eye: pose differs', 'route-001: sha256, draw hash differ']);
    expect(indexDifferences({ ...world, entries: [...world.entries, entry('route-002')] }, world)).toEqual(['route-002: not in the committed index']);
    expect(indexDifferences({ ...world, entries: world.entries.slice(0, 2) }, world)).toEqual(['route-001: committed, not in the world folder\'s index']);
    expect(indexDifferences(world, { ...world, catalogSha256: 'old' })).toEqual(['catalog old committed, cat in the world folder']);
    // Whole entries: the runner hands terrainEntities from the world folder's index to compareCapture, where it decides the terrain
    // verdicts, so an edited list (or any other field) is a difference too.
    expect(indexDifferences({ ...world, entries: [entry('spawn-eye', { terrainEntities: [1, 2] }), entry('route-000', { holes: 3 }), entry('route-001')] }, world))
      .toEqual(['spawn-eye: terrain entities differs', 'route-000: holes differs']);
    expect(indexDifferences({ ...world, entries: [entry('spawn-eye', { cameraCell: { x: 9, z: 2 }, file: 'other.bin', resident: { instances: 2, triangles: 2 } }), entry('route-000'), entry('route-001')] }, world))
      .toEqual(['spawn-eye: file, camera cell, resident counts differ']);
    // The same content with its keys written in another order is no difference.
    const reordered = { ...world, entries: world.entries.map((e) => ({ ...e, pose: Object.fromEntries(Object.entries(e.pose).reverse()) })) } as never;
    expect(indexDifferences(world, reordered)).toEqual([]);
    expect(indexDifferences(world, {})[0]).toBe('catalog undefined committed, cat in the world folder');
  });

  it('lists at most ten differences, then a count', () => {
    const many = Array.from({ length: 14 }, (_, i) => entry(`route-${i}`));
    const d = indexDifferences({ ...index, entries: many.map((e) => ({ ...e, sha256: 'changed' })) }, { ...index, entries: many });
    expect(d).toHaveLength(11);
    expect(d[10]).toBe('and 4 more');
  });
});

describe('phase 2: the code a run ran', () => {
  it('reads the changed paths under standard/ from git status, leaving out the run\'s own output folder', () => {
    const porcelain = [
      ' M standard/packages/engine-trial/harness/world.ts', '?? standard/packages/engine-trial/src/new.ts', 'R  standard/a.ts -> standard/b.ts',
      '?? standard/trials/evidence/phase2-static.json', ' M standard/trials/evidence/phase2-static.md', '?? "standard/with space.ts"',
    ].join('\n');
    expect(dirtyPaths(porcelain)).toEqual([
      'standard/packages/engine-trial/harness/world.ts', 'standard/packages/engine-trial/src/new.ts', 'standard/a.ts -> standard/b.ts', 'standard/with space.ts',
    ]);
    expect(dirtyPaths('')).toEqual([]);
  });

  it('identifies this checkout: HEAD and the tree of standard/ are 40 hex characters', () => {
    const s = readCodeState();
    expect(s.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(s.standardTree).toMatch(/^[0-9a-f]{40}$/);
    expect(Array.isArray(s.dirty)).toBe(true);
    // The kernel is build output: its hash when built, unmeasured when not, never a made-up value.
    expect(s.kernelWasmSha256).toMatch(/^([0-9a-f]{64}|unmeasured)$/);
    expect(s.kernelGlueSha256).toMatch(/^([0-9a-f]{64}|unmeasured)$/);
  });

  it('records the code at the start and at the end; a run during which it changed gives no verdict', async () => {
    const { driver } = fakeDriver();
    const states = [CODE, { ...CODE, standardTree: 'd'.repeat(40) }];
    let reads = 0;
    const r = await runPhase2Matrix({
      worldDir: 'C:/nowhere/trial-1km', thresholds: { ...OPEN, frozen: true }, references: REFS, browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['poof'], modes: ['late'],
      filters: [], driver, readCode: () => states[Math.min(reads++, 1)], cullCheck: CULL,
    });
    expect(r.code).toEqual({ start: CODE, end: states[1] });
    expect(phaseCheck(r).notes).toEqual([]);
    expect(r.commit).toBe(CODE.commit);
    expect(r.cullCheck).toEqual(CULL);
    expect(r.references.committedDifferences).toEqual([]);
    const v = phaseCheck(r);
    expect(v.verdict).toBe('no-verdict');
    expect(v.noVerdict).toContain(`the tree of standard/ changed during the run (${'b'.repeat(40)} to ${'d'.repeat(40)})`);
  });
});

describe('phase 2: what a probe page and a silent page leave', () => {
  it('counts the conformance steps: failed, not run (never a pass) and passed', () => {
    expect(conformanceCount(STEPS)).toEqual({ passed: 23, failed: 0, notRun: 0, total: 23 });
    expect(conformanceCount(SHORT)).toEqual({ passed: 2, failed: 0, notRun: 1, total: 3 });
    // Only the first 23 steps are phase 2's: the boundary version 3 steps after them, not run by an executor that still
    // draws as version 2, or failed, do not enter the count.
    const later = [{ ok: true, notRun: true as const }, { ok: false }, { ok: true }];
    expect(conformanceCount([...STEPS, ...later])).toEqual({ passed: 23, failed: 0, notRun: 0, total: 23 });
    expect(conformanceCount([{ ok: false }, { ok: true }])).toEqual({ passed: 1, failed: 1, notRun: 0, total: 2 });
    expect(conformanceCount(undefined)).toBe('unmeasured');
  });

  it('says where a page that answered nothing stopped: the last progress, what the host served, the page\'s errors', () => {
    const kept = {
      progress: { mode: 'route', stage: 'route: pass 2 of 2, route-041: capture', at: 187_412, count: 912 }, ignored: 0,
      services: { chunks: { requests: 8142, bytes: 1, refused: 2, ignored: 0, fetchMs: 1, verifyMs: 1 }, docs: counters(51), refs: counters(140) },
    };
    expect(diagnosisText(kept, ['TypeError: x is not a function'])).toBe(
      'last progress: route: pass 2 of 2, route-041: capture, 187.4 s into the frame, message 912; host services: chunks 8142 answered (2 refused, 0 ignored), '
      + 'documents 51 answered (0 refused, 0 ignored), references 140 answered (0 refused, 0 ignored); 0 other messages ignored; page errors: TypeError: x is not a function',
    );
    expect(diagnosisText({ ignored: 3 }, [])).toBe('the frame posted no progress (its module did not run, or the host page did not start); no host services; 3 other messages ignored; no page error');
    expect(diagnosisText(undefined, [])).toBe('the host page could not be read; no page error');
  });

  it('sums the host counters of several pages, and leaves them unmeasured when no page gave any', () => {
    expect(addHost('unmeasured', undefined)).toBe('unmeasured');
    expect(addHost('unmeasured', HOST)).toEqual(HOST);
    expect(addHost(HOST, HOST)).toMatchObject({ chunks: { requests: 200, fetchMs: 400, verifyMs: 200 }, docs: { requests: 10 }, refs: { bytes: 20 } });
  });
});

describe('phase 2 run through a page driver (no browser)', () => {
  it('goes on after a page that gave no result, reports progress after every cell mode, and reads late zero-at-end from the release', async () => {
    const { driver, seen } = fakeDriver();
    const progress: Phase2Report[] = [];
    const r = await runPhase2Matrix({
      worldDir: 'C:/nowhere/trial-1km', thresholds: OPEN, references: REFS, browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['poof'], modes: ['route', 'late'],
      filters: ['--only executor=poof'], driver, onProgress: (p) => progress.push(p), readCode: () => CODE, cullCheck: CULL,
    });
    expect(seen.map((s) => s.mode)).toEqual(['route', 'late']);
    const c = r.cells[0];
    // The page that answered nothing is not a bare timeout: the detail says where it stopped, and the host's counters are kept.
    expect(c.route).toEqual({
      status: 'fail', detail: 'timeout after 1020 s; last progress: route: pass 1 of 2, route-041: settle (tick 9000), 912.4 s into the frame, message 318; no page error',
      ms: 1_020_000, result: 'unmeasured', host: HOST,
    });
    expect(c.late.status).toBe('pass');
    expect(c.late.host).toEqual(HOST);
    expect(c.late.result !== 'unmeasured' && c.late.result.zeroLiveAtEnd).toBe(true);
    expect(c.status).toBe('fail');
    // R39: the probe's result is on the cell.
    expect(c.probe).toEqual({ status: 'pass', detail: '', conformance: { passed: 23, failed: 0, notRun: 0, total: 23 } });
    expect(c.detail).toBe('route: fail');
    expect(r.worldResults).toBe(1);
    expect(r.world).toEqual({ name: 'trial-1km', catalogSha256: 'cat', policy: 'levels-v1' });
    expect(r.references).toEqual({ catalogSha256: 'cat', policy: 'levels-v1', size: { width: 320, height: 180 }, indexSha256: 'idx', committedDifferences: [] });
    // After the route mode, after the late mode, after the cell: each partial, marked interrupted, its end code unread.
    expect(progress).toHaveLength(3);
    expect(progress.every((p) => p.partial && p.filters.includes(INTERRUPTED) && p.code.end === 'unmeasured')).toBe(true);
    expect(progress[0].cells[0].route.status).toBe('fail');
    expect(progress[0].cells[0].late.status).toBe('not-run');
    expect(r.filters).not.toContain(INTERRUPTED);
    expect(r.code.end).toEqual(CODE);
  });

  it('keeps a failed probe on the cell and still runs its modes: the failure blocks in the phase check, not in the run', async () => {
    const failed = { status: 'fail' as const, detail: 'conformance: cull: 2 px differ', info: { textureTargets: ['bc7', 'rgba8'] } as never, conformance: { passed: 22, failed: 1, notRun: 0, total: 23 } };
    const { driver, seen } = fakeDriver({ probe: failed });
    const { lines, io } = quiet();
    const r = await runPhase2Matrix({
      worldDir: 'C:/nowhere/trial-1km', thresholds: OPEN, references: REFS, browsers: ['chrome-gpu'], apis: ['webgl2'], executors: ['poof'], modes: ['late'],
      filters: ['--modes late'], driver, log: io.log, readCode: () => CODE, cullCheck: CULL,
    });
    expect(seen.map((s) => s.mode)).toEqual(['late']);
    expect(r.cells[0].probe).toEqual({ status: 'fail', detail: 'conformance: cull: 2 px differ', conformance: { passed: 22, failed: 1, notRun: 0, total: 23 } });
    expect(r.cells[0].late.status).toBe('pass');
    // The failed probe reaches the cell's status, so a partial run whose only failure is its probe does not exit 0.
    expect(r.cells[0]).toMatchObject({ status: 'fail', detail: 'probe: fail: conformance: cull: 2 px differ' });
    expect(partialFailed(r)).toBe(true);
    expect(lines.join('\n')).toContain('chrome-gpu / webgl2 / poof probe: fail: conformance: cull: 2 px differ');
    expect(phaseCheck(r).reasons).toContain('chrome-gpu / webgl2 / poof: probe: fail: conformance: cull: 2 px differ');
  });

  it('a probe that passed without running every conformance step fails its cell, and a partial run with only that failure exits 1', async () => {
    const out = tempDir();
    const skipped = { status: 'pass' as const, detail: '', info: { textureTargets: ['bc7', 'rgba8'] } as never, conformance: conformanceCount(SHORT) };
    const { driver } = fakeDriver({ probe: skipped });
    const { io } = quiet();
    const code = await runPhase2Command(['run', '--browsers', 'chrome-gpu', '--apis', 'webgpu', '--only', 'executor=poof', '--modes', 'late', '--out', out], io,
      { worldDir: 'C:/nowhere', thresholds: OPEN, driver, references: REFS, readCode: () => CODE, cullCheck: CULL });
    const r = JSON.parse(readFileSync(join(out, 'phase2-static.partial.json'), 'utf8')) as Phase2Report;
    expect(r.cells[0].late.status).toBe('pass');
    expect(r.cells[0]).toMatchObject({ status: 'fail', detail: 'probe: conformance 2 of 3 steps passed (0 failed, 1 not run): all 23 must run and pass' });
    expect(code).toBe(1);
    // With the probe whole, the same run exits 0.
    const whole = tempDir();
    expect(await runPhase2Command(['run', '--browsers', 'chrome-gpu', '--apis', 'webgpu', '--only', 'executor=poof', '--modes', 'late', '--out', whole], quiet().io,
      { worldDir: 'C:/nowhere', thresholds: OPEN, driver: fakeDriver().driver, references: REFS, readCode: () => CODE, cullCheck: CULL })).toBe(0);
  });

  it('writes the in-progress file whole during the run and renames it at the end; a failed required cell makes a partial run exit 1', async () => {
    const out = tempDir();
    const inProgress = join(out, 'phase2-static.partial.inprogress.json');
    const { driver, seen } = fakeDriver({ inProgress });
    const { io } = quiet();
    const code = await runPhase2Command(['run', '--browsers', 'chrome-gpu', '--apis', 'webgpu', '--only', 'executor=poof', '--modes', 'route,late', '--out', out], io,
      { worldDir: 'C:/nowhere', thresholds: OPEN, driver, references: REFS, readCode: () => CODE, cullCheck: CULL });
    expect(seen).toEqual([{ mode: 'route', fileThere: false, whole: true }, { mode: 'late', fileThere: true, whole: true }]);
    expect(existsSync(inProgress)).toBe(false);
    // The temporary name it was written under is gone too: only the report and its Markdown remain.
    expect(readdirSync(out).sort()).toEqual(['phase2-static.partial.json', 'phase2-static.partial.md']);
    const final = JSON.parse(readFileSync(join(out, 'phase2-static.partial.json'), 'utf8')) as Phase2Report;
    expect(final.filters).not.toContain(INTERRUPTED);
    expect(code).toBe(1); // the route page timed out in a required cell
  });

  it('a full run in which no world page answered writes nothing over the evidence and exits 1', async () => {
    const out = tempDir();
    const silent: PageDriver = {
      launch: async () => ({ version: 'fake 1', connected: () => true, probe: async () => ({ status: 'pass', detail: '', info: { textureTargets: ['bc7'] } as never }), world: async () => ({ error: 'net::ERR_CONNECTION_REFUSED', ms: 5 }), close: async () => {} }),
      close: async () => {},
    };
    const { lines, io } = quiet();
    const code = await runPhase2Command(['run', '--headed', '--out', out], io, { worldDir: 'C:/nowhere', thresholds: { ...OPEN, frozen: true }, driver: silent, references: REFS, readCode: () => CODE, cullCheck: CULL });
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

  it('refuses a full run while standard/ has uncommitted changes, or without a passing culling check for the world, before any browser launches', async () => {
    const launched: string[] = [];
    const driver: PageDriver = { launch: async (id) => { launched.push(id); throw new Error('must not launch'); }, close: async () => {} };
    const full = { worldDir: 'C:/nowhere', thresholds: { ...OPEN, frozen: true }, driver, references: REFS };
    const dirty = quiet();
    expect(await runPhase2Command(['run', '--headed'], dirty.io, { ...full, readCode: () => ({ ...CODE, dirty: ['standard/packages/engine-trial/harness/world.ts'] }), cullCheck: CULL })).toBe(2);
    expect(dirty.lines.join('\n')).toMatch(/a full run refuses to start: standard\/ had 1 uncommitted path\(s\) at the start of the run \(standard\/packages\/engine-trial\/harness\/world.ts\)/);
    const noCheck = quiet();
    expect(await runPhase2Command(['run', '--headed'], noCheck.io, { ...full, readCode: () => CODE, cullCheck: 'unmeasured' })).toBe(2);
    expect(noCheck.lines.join('\n')).toMatch(/a full run refuses to start: there is no culling check/);
    const otherWorld = quiet();
    expect(await runPhase2Command(['run', '--headed'], otherWorld.io, { ...full, readCode: () => CODE, cullCheck: { ...CULL, catalogSha256: 'old' } })).toBe(2);
    expect(otherWorld.lines.join('\n')).toMatch(/the culling check is for catalog old, the world's is cat/);
    const failedCheck = quiet();
    expect(await runPhase2Command(['run', '--headed'], failedCheck.io, { ...full, readCode: () => CODE, cullCheck: { ...CULL, equal: false } })).toBe(2);
    expect(failedCheck.lines.join('\n')).toMatch(/the culling check failed/);
    expect(launched).toEqual([]);
  });

  it('a partial run is not refused for a dirty tree or a missing culling check: it records them and gives no verdict', async () => {
    const out = tempDir();
    const { driver } = fakeDriver();
    const { io } = quiet();
    const dirtyCode = { ...CODE, dirty: ['standard/x.ts'] };
    await runPhase2Command(['run', '--browsers', 'chrome-gpu', '--apis', 'webgpu', '--only', 'executor=poof', '--modes', 'late', '--out', out], io,
      { worldDir: 'C:/nowhere', thresholds: { ...OPEN, frozen: true }, driver, references: REFS, readCode: () => dirtyCode, cullCheck: 'unmeasured' });
    const r = JSON.parse(readFileSync(join(out, 'phase2-static.partial.json'), 'utf8')) as Phase2Report;
    expect(r.code.start.dirty).toEqual(['standard/x.ts']);
    expect(r.cullCheck).toBe('unmeasured');
    expect(phaseCheck(r).verdict).toBe('no-verdict');
    expect(readFileSync(join(out, 'phase2-static.partial.md'), 'utf8')).toContain('standard/ DIRTY (1 paths: standard/x.ts)');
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
