import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Comparison, Thresholds } from '../src/compare.ts';
import {
  CULL_CHECK_FORMAT, PHASE2_CAPTURE_SIZE, PHASE2_VIEW_IDS, PROBE_CONFORMANCE_STEPS, codeNotes, codeProblems, cullCheckProblems, phase2Markdown, phaseCheck, probeProblem,
  requiredPhase2Cells, roleOf, type CellKey2, type CodeState,
  type CullCheck, type LateRecord, type ModeRecord, type Phase2Cell, type Phase2Report, type ProbeRecord, type RouteRecord, type TimedRecord, type ViewsRecord,
} from '../src/phase2Report.ts';
import { BOUNDARY_2_STEPS, CONFORMANCE_STEPS, PHASE_1A_STEPS } from '../harness/conformance.ts';
import { REFERENCE_SIZE, VIEW_IDS } from '../src/views.ts';

const THRESHOLDS = { ...(JSON.parse(readFileSync(new URL('../../../trials/phase2/thresholds.json', import.meta.url), 'utf8')) as Thresholds), frozen: true };

const comparison = (pass = true): Comparison => ({
  pixels: 57_600, idDiff: pass ? 0.0002 : 0.02, interiorDiff: 0, largestRegion: 3, missingEntities: [], extraEntities: [], shrunkEntities: [], depthOver: 0,
  holes: 0, referenceHoles: 0, terrainHoles: 0, terrainLost: 0, pass, why: pass ? [] : ['idDiff 0.02 above 0.001'], notes: [],
});

const counters = (requests: number, fetchMs: number, verifyMs: number) => ({ requests, bytes: requests * 1000, refused: 0, ignored: 0, fetchMs, verifyMs });
const HOST = { chunks: counters(16_284, 61_234, 9_876), docs: counters(51, 320, 41), refs: counters(203, 150, 0) };

const views = (failing?: string): ModeRecord<ViewsRecord> => {
  const list = PHASE2_VIEW_IDS.map((id) => ({
    id, status: 'pass' as const, detail: '', pass: id !== failing, comparison: comparison(id !== failing), coverageProblems: 0, lifecycle: [],
    reconcile: { ledger: 1, executor: 1, equal: true }, ms: 9000,
  }));
  return { status: failing ? 'fail' : 'pass', detail: failing ? `${failing}: comparison failed` : '', ms: 108_000, host: HOST, result: { views: list, passed: list.filter((v) => v.pass).length, failed: failing ? 1 : 0 } };
};

const boundaries = (copy: number | 'unmeasured') => ({
  fetchLatencyMs: 158_867, fetches: 8142, fetchedBytes: 3_181_231_436, decodeLatencyMs: 505_414, decodeWorkMs: 71_203, deliveryMs: 904, batchCopyBytes: copy, batchStagedBytes: copy,
  applyResourcesMs: 5361, resourceBatches: 4743, uploadedBytes: 3_727_891_800, applyWorldMs: 139, worldBatches: 761,
});

const routePass = (pass: number, o: { peak?: number; copy?: number | 'unmeasured'; reconciled?: boolean } = {}) => ({
  pass, passed: 101, failed: 0,
  transitions: [{
    id: 'route-000', cell: { x: 3, z: 11 }, pass: true, why: [], settled: true, ticks: 26, problems: [], reconcile: { ledger: 1, executor: o.reconciled === false ? 2 : 1, equal: o.reconciled !== false },
    comparison: comparison(), coverage: [], coverageProblems: 0,
    drawHashEqual: true, lifecycle: [], ledgerHeld: { compressed: 0, scratch: 0, decoded: 0, gpu: 1, cpuRetained: 0 }, ledgerTotal: 1, resourceBytes: { meshGpu: 1, textureGpu: 1 },
  }],
  ledgerPeakTotal: o.peak ?? 309_087_536,
  ledgerPeakByClass: { compressed: 14_662_416, scratch: 11_757_312, decoded: 4_072_604, gpu: 254_723_892, cpuRetained: 0 },
  ledgerLifetimePeak: o.peak ?? 309_087_536, ledgerAtStart: pass === 1 ? 0 : 1000, contentHighWater: 254_723_892,
  counters: { firstAdmissionBytes: 1, repeatedAdmissionBytes: 1, wastedBytes: 0, recoveryBytes: 0, refusedAtCeiling: 0 },
  boundaries: boundaries(o.copy ?? 'unmeasured'), seqAtStart: 0, seqAtEnd: 10, reconcile: { ledger: 254_723_892, executor: 254_723_892, equal: true },
  wasmMemory: 'unmeasured' as const, meshCpu: 0, textureCpu: 0, ms: 120_000,
});

const route = (o: {
  exit?: boolean; routeId?: string; fullPoses?: number; peak?: number; zero?: boolean; copy?: number | 'unmeasured'; index?: string; release?: 'unmeasured'; failure?: string;
} = {}): ModeRecord<RouteRecord> => ({
  status: 'pass', detail: '', ms: 250_000, host: HOST,
  result: {
    route: o.routeId ?? 'rural-fast', poses: 101, fullPoses: o.fullPoses ?? 101, passes: [routePass(1, o), routePass(2, o)], highWaterRatio: 1,
    release: o.release ?? { liveReservations: 0, ledgerTotal: 0, meshGpu: 0, textureGpu: 0, meshCpu: 0, textureCpu: 0, wasmMemory: 'unmeasured', lifecycle: [], zero: o.zero ?? true },
    failure: o.failure ?? 'unmeasured', referenceIndexSha256: o.index ?? 'def', pipeline: { concurrency: 8, decodeWorkers: 1 },
    thresholds: THRESHOLDS, captures: [],
    exitCheck: { complete: true, twoPasses: true, highWaterWithin2Pct: true, refusedAtCeiling: 0, reconciled: true, pass: o.exit ?? true },
    notes: ['fetchLatencyMs and decodeLatencyMs are latencies, not work'],
  } as unknown as RouteRecord,
});

const late = (o: { status?: 'pass' | 'fail'; zero?: boolean | 'unmeasured'; problems?: string[]; live?: number; meshGpu?: number } = {}): ModeRecord<LateRecord> => ({
  status: o.status ?? 'pass', detail: o.status === 'fail' ? 'step 2: coverage terrain-hole' : '', ms: 60_000, host: HOST,
  result: {
    steps: [
      { name: 'settle-at-start', ticks: 400, matches: [], coldTicks: 300 },
      { name: 'shard-border', ticks: 90, matches: [1, 15], coldTicks: 0, note: 'refines shard (1, 2); the coarse terrain of cell (9, 17) is held 10 steps' },
    ],
    problems: o.problems ?? [], heldNothing: [], ticks: 490, failures: {}, refusedInStep: 1, zeroLiveAtEnd: o.zero ?? true, failure: 'unmeasured',
    release: { liveReservations: o.live ?? 0, ledgerTotal: 0, meshGpu: o.meshGpu ?? 0, textureGpu: 0, meshCpu: 0, textureCpu: 0, wasmMemory: 'unmeasured', lifecycle: [], zero: o.zero ?? true },
  } as unknown as LateRecord,
});

const four = (p50: number, p95: number, p99: number, max: number) => ({ p50, p95, p99, max });
const timed = (visible = true, o: { renderError?: string; problems?: string[]; lateErrors?: string[]; stalled?: boolean } = {}): ModeRecord<TimedRecord> => {
  const fig = (max: number | 'unmeasured') => ({ max, desktop: 'not declared' as const, phoneFloor: 160 });
  return {
    status: 'pass', detail: '', ms: 210_000, host: HOST,
    result: {
      route: 'rural-fast', speed: 32, lengthMetres: 6448.6, metres: 6448.6, secondsCap: 'unmeasured', width: 1280, height: 720, startTicks: 397, frames: 12_000, ms: 201_000,
      display: { refreshMs: 16.67, refreshMinMs: 16.5, refreshMaxMs: 16.9, refreshSamples: 60, clockResolutionMs: 0.1 },
      frameMs: four(16.7, 16.9, 33.4, 50.1), intervalShare: { one: 0.962, two: 0.031, threeOrMore: 0.007, intervals: 11_999 },
      work: { tickWallMs: four(1.1, 3.2, 6.5, 21), uploadWaitMs: four(0.2, 1.9, 4.4, 18), spineMs: four(0.9, 1.3, 2.1, 3), planMs: four(0.4, 0.6, 0.9, 2.2), renderMs: four(0.8, 1.4, 2.1, 9.4), totalMs: four(2.4, 5.1, 8.8, 27.3), harnessMs: four(0.3, 0.5, 0.7, 1.9) },
      slowFrames: [], undrawnFrames: 0, renderError: o.renderError ?? 'unmeasured', lateErrorFrames: o.lateErrors?.length ?? 0, lateErrors: o.lateErrors ?? [],
      parentCells: { episodes: 3, cellFrames: 412, fallbackCellFrames: 430, nearestMetres: 65.5, longest: [{ cell: { x: 9, z: 17 }, frames: 240, firstFrame: 3100, startMetres: 65.5, wanted: 3, shown: 2 }] },
      pipeline: { concurrency: 8, decodeWorkers: 1 },
      envelope: { residentTriangles: fig(5_210_012), submittedTriangles: fig(2_609_390), residentInstances: fig(5275), submittedInstances: fig(2577), drawGroups: fig(172), drawCalls: fig(172), ledgerTotal: fig(269_668_235) },
      frameGates: { desktopP95Ms: 16.7, desktopP99Ms: 25 }, visibleThroughout: visible, stalled: o.stalled ?? false, problems: o.problems ?? [], notes: [], valid: visible,
    } as TimedRecord,
  };
};

const PROBE: ProbeRecord = { status: 'pass', detail: '', conformance: { passed: 23, failed: 0, notRun: 0, total: 23 } };

const cell = (k: CellKey2, over: Partial<Phase2Cell> = {}): Phase2Cell => ({
  ...k, browserVersion: '144.0', role: roleOf(k), status: 'pass', detail: '', probe: PROBE, target: 'bc7', commonTarget: 'bc7', onCommonTarget: true,
  info: { executor: k.executor, api: k.api, adapter: 'ANGLE (NVIDIA, Direct3D11)', features: [], textureTargets: ['bc7', 'rgba8'], maxTextureSize: 16_384, maxAnisotropy: 1, capabilities: { skinning: false } },
  decode: 'worker', policy: { id: 'levels-v1', detailRadiusCells: 2, cellRadiusShards: 1, coarseRadiusShards: 3 },
  views: views(), route: route(), late: late(), timed: timed(), ...over,
});

const CODE: CodeState = { commit: 'a'.repeat(40), standardTree: 'b'.repeat(40), dirty: [], kernelWasmSha256: 'c'.repeat(64), kernelGlueSha256: '9'.repeat(64) };
const CULL: CullCheck = {
  format: CULL_CHECK_FORMAT, date: '2026-12-20T00:00:00.000Z', seconds: 301.2, catalogSha256: 'abc', policy: 'levels-v1', size: { width: 320, height: 180 },
  poses: 113, views: 12, routePoses: 101, equal: true, culledInstances: 310_442, posesWithCulling: 113,
};

const report = (cells: Phase2Cell[], over: Partial<Phase2Report> = {}): Phase2Report => ({
  format: 'pof.trial-phase2/1', at: '2026-12-19T00:00:00.000Z', commit: CODE.commit as string, code: { start: CODE, end: CODE }, partial: false, filters: [],
  machine: { os: 'Windows_NT 10.0 x64', cpu: 'cpu', gpu: 'gpu' },
  browsers: [{ id: 'chrome-gpu', version: '144.0', renderer: 'ANGLE' }, { id: 'firefox', version: '146.0', renderer: 'ANGLE' }],
  thresholds: THRESHOLDS, world: { name: 'trial-1km', catalogSha256: 'abc', policy: 'levels-v1' },
  references: { catalogSha256: 'abc', policy: 'levels-v1', size: { width: 320, height: 180 }, indexSha256: 'def', committedDifferences: [] },
  cullCheck: CULL, worldResults: 60, ms: 1, cells, ...over,
});

const key = (browser: CellKey2['browser'], api: CellKey2['api'], executor: CellKey2['executor'], config: CellKey2['config'] = 'default'): CellKey2 => ({ browser, api, executor, config });

/** Every required cell passing, the findings cells beside them (SwiftShader views only, the kernel on WebGL2). */
const full = (): Phase2Cell[] => [
  ...requiredPhase2Cells().map((k) => cell(k)),
  cell(key('chrome-gpu', 'webgl2', 'wgpu')), cell(key('firefox', 'webgl2', 'wgpu')),
  cell(key('chromium-swiftshader', 'webgl2', 'poof')), cell(key('chrome-gpu', 'webgpu', 'playcanvas', 'release-sources')),
];
const replace = (cells: Phase2Cell[], k: CellKey2, over: Partial<Phase2Cell>): Phase2Cell[] =>
  cells.map((c) => (c.browser === k.browser && c.api === k.api && c.executor === k.executor && c.config === k.config ? { ...c, ...over } : c));

describe('phase 2 phaseCheck', () => {
  it('lists the required cells and the twelve views as the views module does', () => {
    expect(requiredPhase2Cells().map((k) => `${k.browser}/${k.api}/${k.executor}`)).toEqual([
      'chrome-gpu/webgl2/poof', 'chrome-gpu/webgl2/playcanvas', 'chrome-gpu/webgpu/poof', 'chrome-gpu/webgpu/playcanvas', 'chrome-gpu/webgpu/wgpu',
      'firefox/webgl2/poof', 'firefox/webgl2/playcanvas', 'firefox/webgpu/poof', 'firefox/webgpu/playcanvas', 'firefox/webgpu/wgpu',
    ]);
    expect(PHASE2_VIEW_IDS).toEqual(VIEW_IDS);
    expect(roleOf(key('chrome-gpu', 'webgl2', 'wgpu'))).toBe('finding');
    expect(roleOf(key('chromium-swiftshader', 'webgpu', 'poof'))).toBe('finding');
    expect(roleOf(key('chrome-gpu', 'webgpu', 'playcanvas', 'release-sources'))).toBe('reported');
  });

  it('passes a full run with frozen thresholds', () => {
    expect(phaseCheck(report(full()))).toEqual({ verdict: 'pass', pass: true, noVerdict: [], reasons: [], missing: [], notes: [] });
  });

  it('one view failing in a required cell blocks', () => {
    const v = phaseCheck(report(replace(full(), key('firefox', 'webgpu', 'poof'), { views: views('cliff-top-oblique') })));
    expect(v).toMatchObject({ verdict: 'blocked', pass: false });
    expect(v.reasons).toEqual(['firefox / webgpu / poof: views: cliff-top-oblique failed: idDiff 0.02 above 0.001']);
  });

  it('a required cell whose probe page did not pass is blocked (R39), though every mode passed; a finding cell\'s failed probe does not block', () => {
    const failed: ProbeRecord = { status: 'fail', detail: 'conformance: lods-and-parts: part 1 drew 0 px; cull: 2 px differ', conformance: { passed: 21, failed: 2, notRun: 0, total: 23 } };
    const v = phaseCheck(report(replace(full(), key('chrome-gpu', 'webgl2', 'playcanvas'), { probe: failed })));
    expect(v.verdict).toBe('blocked');
    expect(v.reasons).toEqual(['chrome-gpu / webgl2 / playcanvas: probe: fail: conformance: lods-and-parts: part 1 drew 0 px; cull: 2 px differ']);
    expect(phaseCheck(report(replace(full(), key('chrome-gpu', 'webgl2', 'wgpu'), { probe: failed }))).verdict).toBe('pass');
    // A probe page that never answered blocks too: nothing vouches for the executor's conformance.
    const silent = phaseCheck(report(replace(full(), key('firefox', 'webgpu', 'wgpu'), { probe: { status: 'fail', detail: 'probe: timeout', conformance: 'unmeasured' } })));
    expect(silent.reasons).toEqual(['firefox / webgpu / wgpu: probe: fail: probe: timeout']);
  });

  it('a probe that passed without running all 23 conformance steps blocks a required cell: a step not run is not a step passed', () => {
    // The steps of boundary versions 1 and 2: the first 23 of the sequence. The version 3 steps after them are phase 3's.
    expect(PROBE_CONFORMANCE_STEPS).toBe(PHASE_1A_STEPS.length + BOUNDARY_2_STEPS.length);
    expect(CONFORMANCE_STEPS.slice(0, PROBE_CONFORMANCE_STEPS)).toEqual([...PHASE_1A_STEPS, ...BOUNDARY_2_STEPS]);
    expect(probeProblem(PROBE)).toBeUndefined();
    const k = key('chrome-gpu', 'webgpu', 'playcanvas');
    // An executor still drawing at an older boundary skips the newer steps: each is `ok`, so its probe status is pass.
    const skipped: ProbeRecord = { status: 'pass', detail: '', conformance: { passed: 13, failed: 0, notRun: 10, total: 23 } };
    const v = phaseCheck(report(replace(full(), k, { probe: skipped })));
    expect(v.verdict).toBe('blocked');
    expect(v.reasons).toEqual(['chrome-gpu / webgpu / playcanvas: probe: conformance 13 of 23 steps passed (0 failed, 10 not run): all 23 must run and pass']);
    // A probe page that passed and reported no conformance steps at all vouches for none.
    const none = phaseCheck(report(replace(full(), k, { probe: { status: 'pass', detail: '', conformance: 'unmeasured' } })));
    expect(none.reasons).toEqual(['chrome-gpu / webgpu / playcanvas: probe: the conformance steps are unmeasured (the probe page reported none)']);
    // A sequence of another length, or one with a failed step under a pass status, blocks the same way.
    expect(probeProblem({ status: 'pass', detail: '', conformance: { passed: 11, failed: 0, notRun: 0, total: 11 } })).toMatch(/^probe: conformance 11 of 11 steps passed .*all 23 must run and pass$/);
    expect(probeProblem({ status: 'pass', detail: '', conformance: { passed: 22, failed: 1, notRun: 0, total: 23 } })).toMatch(/1 failed/);
    // In a finding cell it does not block.
    expect(phaseCheck(report(replace(full(), key('chrome-gpu', 'webgl2', 'wgpu'), { probe: skipped }))).verdict).toBe('pass');
  });

  it('the same failure in a SwiftShader cell, in the kernel on WebGL2 or in a reported cell does not block', () => {
    let cells = replace(full(), key('chromium-swiftshader', 'webgl2', 'poof'), { views: views('spawn-eye'), status: 'fail' });
    cells = replace(cells, key('chrome-gpu', 'webgl2', 'wgpu'), { views: views('spawn-eye'), late: late({ status: 'fail' }), status: 'fail' });
    cells = replace(cells, key('chrome-gpu', 'webgpu', 'playcanvas', 'release-sources'), { route: route({ exit: false }) });
    expect(phaseCheck(report(cells)).verdict).toBe('pass');
  });

  it('a route that is not an exit-check pass blocks, and so does one that is not rural-fast with 101 poses', () => {
    const k = key('chrome-gpu', 'webgpu', 'wgpu');
    const notExit = phaseCheck(report(replace(full(), k, { route: route({ exit: false }) })));
    expect(notExit.verdict).toBe('blocked');
    expect(notExit.reasons[0]).toMatch(/^chrome-gpu \/ webgpu \/ wgpu: route: not an exit-check pass .*reconciled true\)$/);
    // exitCheck.pass true, but measured against another route: the page's `complete` is only against the route it was given.
    const other = phaseCheck(report(replace(full(), k, { route: route({ routeId: 'town-loop', fullPoses: 101 }) })));
    expect(other.reasons).toEqual(['chrome-gpu / webgpu / wgpu: route: walked town-loop, not rural-fast']);
    const short = phaseCheck(report(replace(full(), k, { route: route({ fullPoses: 40 }) })));
    expect(short.reasons).toEqual(['chrome-gpu / webgpu / wgpu: route: the route has 40 poses, not 101']);
  });

  it('a route page that compared against another reference index than the runner checked blocks', () => {
    const k = key('firefox', 'webgl2', 'poof');
    expect(phaseCheck(report(replace(full(), k, { route: route({ index: '0123' }) }))).reasons)
      .toEqual(['firefox / webgl2 / poof: route: compared against the reference index 0123, the runner checked def']);
    // A runner that could not hash its own index vouches for nothing.
    const unknown = report(full());
    unknown.references.indexSha256 = 'unmeasured';
    expect(phaseCheck(unknown).reasons).toHaveLength(requiredPhase2Cells().length);
  });

  it('a ledger peak over the ceiling, a release that is not zero or not measured, or other thresholds block', () => {
    const k = key('chrome-gpu', 'webgl2', 'poof');
    expect(phaseCheck(report(replace(full(), k, { route: route({ peak: 838_860_801 }) }))).reasons)
      .toEqual(["chrome-gpu / webgl2 / poof: route: pass 1's ledger peak 838860801 bytes is above 838860800", "chrome-gpu / webgl2 / poof: route: pass 2's ledger peak 838860801 bytes is above 838860800"]);
    expect(phaseCheck(report(replace(full(), k, { route: route({ zero: false }) }))).reasons).toEqual(['chrome-gpu / webgl2 / poof: route: the release left reservations or executor resources']);
    // A release that threw: the page answered what it gathered with the failure, and an unmeasured release never passes.
    expect(phaseCheck(report(replace(full(), k, { route: route({ release: 'unmeasured', failure: 'release: the executor reports a loss' }) }))).reasons)
      .toEqual(['chrome-gpu / webgl2 / poof: route: the release was not measured']);
    const r = route();
    (r.result as RouteRecord).thresholds = { ...THRESHOLDS, idDiffMax: 0.5 };
    expect(phaseCheck(report(replace(full(), k, { route: r }))).reasons).toEqual(['chrome-gpu / webgl2 / poof: route: compared under other thresholds than the report records']);
  });

  it('a late-arrival failure blocks, and an unmeasured release at the end blocks too', () => {
    const k = key('firefox', 'webgl2', 'playcanvas');
    const failed = phaseCheck(report(replace(full(), k, { late: late({ status: 'fail', problems: ['step 2, tick 4: terrain-hole: cell (1, 2)'] }) })));
    expect(failed.reasons).toEqual([
      'firefox / webgl2 / playcanvas: late: fail: step 2: coverage terrain-hole', 'firefox / webgl2 / playcanvas: late: 1 coverage or lifecycle problems',
    ]);
    const unmeasured = phaseCheck(report(replace(full(), k, { late: late({ zero: 'unmeasured' }) })));
    expect(unmeasured.reasons).toEqual(['firefox / webgl2 / playcanvas: late: the release at the end is unmeasured (the late result reports no release figures)']);
  });

  it('a late release that was not zero says what it left: executor bytes are not called live reservations', () => {
    const k = key('firefox', 'webgl2', 'playcanvas');
    const v = phaseCheck(report(replace(full(), k, { late: late({ zero: false, meshGpu: 4096 }) })));
    expect(v.reasons).toEqual([
      'firefox / webgl2 / playcanvas: late: the release at the end was not zero (0 live reservations, 0 ledger bytes, meshGpu 4,096, textureGpu 0, meshCpu 0, textureCpu 0)',
    ]);
  });

  it('a missing or unsupported required cell blocks and is named; a mode not run blocks', () => {
    const k = key('firefox', 'webgpu', 'wgpu');
    const without = full().filter((c) => !(c.browser === 'firefox' && c.api === 'webgpu' && c.executor === 'wgpu'));
    const v = phaseCheck(report(without));
    expect(v.missing).toEqual([k]);
    expect(v.reasons).toEqual(['firefox / webgpu / wgpu: required, missing from the report']);
    const unsupported = phaseCheck(report(replace(full(), k, { status: 'unsupported', detail: 'api-unavailable: navigator.gpu is absent' })));
    expect(unsupported.reasons).toEqual(['firefox / webgpu / wgpu: unsupported: api-unavailable: navigator.gpu is absent']);
    const notRun = phaseCheck(report(replace(full(), k, { late: { status: 'not-run', detail: 'filtered out by --modes', ms: 'unmeasured', result: 'unmeasured', host: 'unmeasured' } })));
    expect(notRun.reasons).toEqual(['firefox / webgpu / wgpu: late: not run (filtered out by --modes)']);
  });

  it('a required cell missing one of the twelve views blocks, naming it', () => {
    const v = views();
    const r = v.result as ViewsRecord;
    r.views = r.views.filter((x) => x.id !== 'rural-fast-50');
    r.passed = 11;
    expect(phaseCheck(report(replace(full(), key('chrome-gpu', 'webgpu', 'poof'), { views: v }))).reasons)
      .toEqual(['chrome-gpu / webgpu / poof: views: 1 of the twelve views absent (rural-fast-50)']);
  });

  it('a required mode whose page timed out (fail with no result) blocks', () => {
    const timedOut = { status: 'fail' as const, detail: 'timeout after 1020 s', ms: 1_020_000, result: 'unmeasured' as const, host: 'unmeasured' as const };
    expect(phaseCheck(report(replace(full(), key('chrome-gpu', 'webgl2', 'playcanvas'), { route: timedOut }))).reasons)
      .toEqual(['chrome-gpu / webgl2 / playcanvas: route: fail, no result (timeout after 1020 s)']);
    expect(phaseCheck(report(replace(full(), key('chrome-gpu', 'webgl2', 'playcanvas'), { late: timedOut }))).reasons)
      .toEqual(['chrome-gpu / webgl2 / playcanvas: late: fail, no result (timeout after 1020 s)']);
  });

  it('a required cell off the common texture target blocks', () => {
    const v = phaseCheck(report(replace(full(), key('firefox', 'webgpu', 'wgpu'), { target: 'rgba8', onCommonTarget: false })));
    expect(v.reasons).toEqual(['firefox / webgpu / wgpu: ran texture target rgba8, not the common target bc7']);
  });

  it('thresholds not frozen, or a partial run, give no verdict even when every cell passes', () => {
    const open = { ...THRESHOLDS, frozen: false };
    // Every route compared under the same unfrozen thresholds the report records.
    const cells = full().map((c) => ({ ...c, route: { ...c.route, result: { ...(c.route.result as RouteRecord), thresholds: open } } }));
    const unfrozen = phaseCheck(report(cells, { thresholds: open }));
    expect(unfrozen).toMatchObject({ verdict: 'no-verdict', pass: false, reasons: [] });
    expect(unfrozen.noVerdict).toEqual(['thresholds.json is not frozen: no verdict until it is']);
    expect(phaseCheck(report(full(), { partial: true, filters: ['--only executor=poof'] }))).toMatchObject({ verdict: 'no-verdict', pass: false });
  });
});

describe('phase 2: the code a run ran, its references and its culling check', () => {
  it('a run during which what it executes changed gives no verdict, naming what changed: the tree of standard/, the kernel wasm, the kernel glue', () => {
    expect(codeProblems({ start: CODE, end: CODE })).toEqual([]);
    const moved = phaseCheck(report(full(), { code: { start: CODE, end: { ...CODE, commit: 'd'.repeat(40), standardTree: 'e'.repeat(40) } } }));
    expect(moved.verdict).toBe('no-verdict');
    // The tree is what the run executes: it is named; the HEAD that moved with it is not a second reason, and not a note either.
    expect(moved.noVerdict).toEqual([`the tree of standard/ changed during the run (${'b'.repeat(40)} to ${'e'.repeat(40)})`]);
    expect(moved.notes).toEqual([]);
    expect(codeProblems({ start: CODE, end: { ...CODE, kernelWasmSha256: 'f'.repeat(64) } })).toEqual([`the served kernel changed during the run (${'c'.repeat(64)} to ${'f'.repeat(64)})`]);
    expect(codeProblems({ start: CODE, end: { ...CODE, kernelGlueSha256: '8'.repeat(64) } })).toEqual([`the served kernel glue changed during the run (${'9'.repeat(64)} to ${'8'.repeat(64)})`]);
    expect(phaseCheck(report(full(), { code: { start: CODE, end: { ...CODE, kernelGlueSha256: '8'.repeat(64) } } })).verdict).toBe('no-verdict');
  });

  it('HEAD moving over an unchanged tree of standard/ keeps the verdict and is reported as a note', () => {
    // Another session committed elsewhere in the repository during a 2.4-hour run: nothing the run executes changed.
    const code = { start: CODE, end: { ...CODE, commit: 'd'.repeat(40) } };
    expect(codeProblems(code)).toEqual([]);
    const note = `HEAD moved from ${'a'.repeat(40)} to ${'d'.repeat(40)} during the run; the tree of standard/ did not change`;
    expect(codeNotes(code)).toEqual([note]);
    const v = phaseCheck(report(full(), { code }));
    expect(v).toEqual({ verdict: 'pass', pass: true, noVerdict: [], reasons: [], missing: [], notes: [note] });
    expect(phase2Markdown(report(full(), { code }))).toContain(`- note: ${note}`);
    // No note when HEAD did not move, when the end was not read, or when the tree could not be read at the start.
    expect(codeNotes({ start: CODE, end: CODE })).toEqual([]);
    expect(codeNotes({ start: CODE, end: 'unmeasured' })).toEqual([]);
    expect(codeNotes({ start: { ...CODE, standardTree: 'unmeasured' }, end: { ...CODE, commit: 'd'.repeat(40), standardTree: 'unmeasured' } })).toEqual([]);
  });

  it('uncommitted changes under standard/ at either end, an unread end, or git saying nothing give no verdict', () => {
    expect(codeProblems({ start: { ...CODE, dirty: ['standard/packages/engine-trial/harness/world.ts'] }, end: CODE }))
      .toEqual(['standard/ had 1 uncommitted path(s) at the start of the run (standard/packages/engine-trial/harness/world.ts)']);
    expect(codeProblems({ start: CODE, end: { ...CODE, dirty: ['a', 'b', 'c', 'd'] } })).toEqual(['standard/ had 4 uncommitted path(s) at the end of the run (a, b, c, ...)']);
    expect(codeProblems({ start: CODE, end: 'unmeasured' })).toEqual(['the code was not read at the end of the run']);
    expect(codeProblems({ start: { ...CODE, commit: 'unmeasured', dirty: 'unmeasured' }, end: CODE })).toEqual([
      'git could not identify the code at the start of the run', 'whether standard/ was clean at the start of the run is unmeasured',
    ]);
    expect(phaseCheck(report(full(), { code: { start: CODE, end: 'unmeasured' } })).verdict).toBe('no-verdict');
  });

  it('references that differ from the committed index, or were not compared with it, give no verdict', () => {
    const differs = report(full());
    differs.references.committedDifferences = ['route-041: sha256 differs', 'route-042: pose differs', 'route-043: draw hash differs'];
    expect(phaseCheck(differs).noVerdict).toEqual(['the references differ from the committed index (route-041: sha256 differs; route-042: pose differs; ...)']);
    const absent = report(full());
    absent.references.committedDifferences = 'unmeasured';
    expect(phaseCheck(absent).noVerdict).toEqual(['the references were not compared with the committed standard/trials/phase2/references-index.json']);
  });

  it('no culling check, one for another catalog, or one that failed gives no verdict', () => {
    const world = { catalogSha256: 'abc', policy: 'levels-v1' };
    expect(cullCheckProblems(CULL, world)).toEqual([]);
    expect(cullCheckProblems('unmeasured', world)).toEqual(['there is no culling check (standard/trials/phase2/cull-check.json): run npm run trial:phase2 -- cullcheck']);
    expect(cullCheckProblems({ ...CULL, catalogSha256: 'old' }, world)).toEqual(['the culling check is for catalog old, the world\'s is abc']);
    // An `equal` that judged other poses, another size, or nothing at all does not pass for this one.
    expect(PHASE2_CAPTURE_SIZE).toEqual(REFERENCE_SIZE);
    expect(cullCheckProblems({ ...CULL, poses: 14, views: 12, routePoses: 2 }, world)).toEqual(['the culling check covers 14 poses (12 views, 2 route poses), not the 113 reference poses (12 views, 101 route poses)']);
    expect(cullCheckProblems({ ...CULL, poses: 113, views: 2, routePoses: 111 }, world)).toHaveLength(1);
    expect(cullCheckProblems({ ...CULL, size: { width: 96, height: 54 } }, world)).toEqual(['the culling check\'s captures are 96 x 54, not 320 x 180']);
    expect(cullCheckProblems({ ...CULL, culledInstances: 0, posesWithCulling: 0 }, world)).toEqual(['the culling check judged nothing: its culling left out 0 instances']);
    expect(phaseCheck(report(full(), { cullCheck: { ...CULL, culledInstances: 0 } })).verdict).toBe('no-verdict');
    const failed: CullCheck = { ...CULL, equal: false, firstDifference: { pose: 'bridge-west-eye', x: 12, y: 80, what: 'entity id', culled: 0, unculled: 4411, differingPixels: 9 } };
    expect(cullCheckProblems(failed, world)).toEqual(['the culling check failed: bridge-west-eye differs in entity id at (12, 80)']);
    expect(phaseCheck(report(full(), { cullCheck: failed })).verdict).toBe('no-verdict');
    expect(phaseCheck(report(full(), { cullCheck: 'unmeasured' })).verdict).toBe('no-verdict');
  });
});

describe('phase 2 Markdown', () => {
  it('leads with the phase check, and shows unmeasured for an absent figure, never a zero', () => {
    const md = phase2Markdown(report(full()));
    expect(md.split('\n').slice(0, 3).join('\n')).toMatch(/phase check: \*\*pass\*\*/);
    expect(md.indexOf('## Required cells')).toBeLessThan(md.indexOf('## Findings cells'));
    // Poof reports no batch copy bytes: that column reads unmeasured, never 0.
    const boundaryRow = md.split('\n').find((l) => l.startsWith('| chrome-gpu / webgl2 / poof | 1 | 120.0 s | 158,867 ms'))!;
    expect(boundaryRow.split(' | ')[8]).toBe('unmeasured');
    expect(boundaryRow.split(' | ')[9]).toBe('unmeasured');
    const memoryRow = md.split('\n').find((l) => l.startsWith('| chrome-gpu / webgl2 / poof | 1 | 309,087,536 B'))!;
    expect(memoryRow.split(' | ')[6]).toBe('unmeasured'); // wasmMemory
    expect(md).not.toMatch(/\| 0 B \(0\.0 MiB\)/);
  });

  it('prints a measured figure with its unit when it is there', () => {
    const md = phase2Markdown(report([cell(key('chrome-gpu', 'webgpu', 'wgpu'), { route: route({ copy: 324_885_708 }) })]));
    expect(md).toContain('324,885,708 B');
  });

  it('keeps latency and work apart in the boundaries table, and prints the host page\'s work beside them', () => {
    const md = phase2Markdown(report([cell(key('chrome-gpu', 'webgl2', 'poof'))]));
    expect(md).toContain('| cell | pass | pass wall time | (a) fetch LATENCY | requests / bytes | (a) decode LATENCY | (a) decode WORK |');
    // 505,414 ms of decode latency in a 120 s pass is queueing; the work beside it fits in the pass.
    expect(md).toMatch(/\| chrome-gpu \/ webgl2 \/ poof \| 1 \| 120\.0 s \| 158,867 ms \| 8,142 \/ 3,181,231,436 B \| 505,414 ms \| 71,203 ms \|/);
    expect(md).toContain('| chrome-gpu / webgl2 / poof | 16,284 / 0 | 16,284,000 B | 61,234 ms | 9,876 ms | 51, 320 ms + 41 ms | 203, 150 ms |');
    // A page whose host counters could not be read prints unmeasured, never 0 ms.
    const r = route();
    r.host = 'unmeasured';
    expect(phase2Markdown(report([cell(key('chrome-gpu', 'webgl2', 'poof'), { route: r })]))).toContain('| chrome-gpu / webgl2 / poof | unmeasured | unmeasured | unmeasured | unmeasured | unmeasured | unmeasured |');
  });

  it('prints each cell\'s adapter, its probe and its reconcile, and says which Firefox ran', () => {
    const md = phase2Markdown(report(full()));
    expect(md).toContain('| browser | api | executor | adapter | target | probe | views | route | late | timed |');
    expect(md).toMatch(/\| chrome-gpu \| webgl2 \| poof \| ANGLE \(NVIDIA, Direct3D11\) \| bc7 \| pass; conformance 23\/23 \|/);
    expect(md).toContain('- firefox: Playwright\'s Firefox build (not the installed Firefox), version 146.0;');
    expect(md).toContain('- chrome-gpu: installed Chrome, version 144.0;');
    expect(md).not.toMatch(/installed Firefox[^)]/);
    // The reconcile: per pass in the memory table, per view, and the poses reconciled per pass.
    expect(md).toContain('| equal (ledger 254,723,892, executor 254,723,892) |');
    expect(md).toMatch(/\| chrome-gpu \/ webgl2 \/ poof \| spawn-eye \| pass \|.*\| equal \(ledger 1, executor 1\) \| - \|/);
    expect(md).toMatch(/\| chrome-gpu \/ webgl2 \/ poof \| 1 \| 101\/1 \| 0\.020 % \| 1\/1 \| 1\/1 \|/);
    expect(md).toContain('| chrome-gpu / webgl2 / poof | reference index | def |');
    // An unmeasured adapter is said, and a failed probe is printed with its count.
    const blind = phase2Markdown(report([cell(key('chrome-gpu', 'webgl2', 'poof'), { info: 'unmeasured', probe: { status: 'fail', detail: 'conformance: cull: 2 px differ', conformance: { passed: 22, failed: 1, notRun: 0, total: 23 } } })]));
    expect(blind).toMatch(/\| chrome-gpu \| webgl2 \| poof \| unmeasured \| bc7 \| fail: conformance: cull: 2 px differ; conformance 22\/23 \|/);
  });

  it('labels the timed table for what it is: work apart from intervals, the refresh interval, the shares, a lower bound', () => {
    const md = phase2Markdown(report([cell(key('chrome-gpu', 'webgpu', 'poof'))]));
    expect(md).toContain('## Timed traversal: one traversal per cell, fixed order, one machine (recorded, never a pass condition)');
    expect(md).toContain('quantised to the display\'s refresh interval');
    expect(md).toContain('so the counts are a lower bound');
    expect(md).toContain('| nearest observed parent cell (the true nearest may be smaller) |');
    // The tick is not called work: its wall time is shown beside its two parts, the upload wait and the spine.
    expect(md).toContain('| tick wall | upload wait | spine | plan | render | tick wall + plan + render | harness reads |');
    expect(md).toContain('INCLUDING what the executor waits for before it answers');
    expect(md).not.toContain('work: tick');
    // refresh interval and clock resolution, then tick wall, upload wait, spine, plan, render and the sum as p50 / p95 / p99 / max.
    expect(md).toMatch(/\| chrome-gpu \/ webgpu \/ poof \| yes \| 12,000 \| 6,449 \/ 6,449 \| 16\.67 ms \(0\.1 ms\) \| 1\.1 \/ 3\.2 \/ 6\.5 \/ 21 \| 0\.2 \/ 1\.9 \/ 4\.4 \/ 18 \| 0\.9 \/ 1\.3 \/ 2\.1 \/ 3 \| 0\.4 \/ 0\.6 \/ 0\.9 \/ 2\.2 \| 0\.8 \/ 1\.4 \/ 2\.1 \/ 9\.4 \| 2\.4 \/ 5\.1 \/ 8\.8 \/ 27\.3 \|/);
    expect(md).toContain('| chrome-gpu / webgpu / poof | 16.7 / 16.9 / 33.4 / 50.1 | 96.2 % / 3.1 % / 0.7 % | 0 |');
    expect(md).toContain('| chrome-gpu / webgpu / poof | 8 / 1 | 3 / 412 | 430 | 66 m | cell (9, 17) 240 frames from 66 m, wanted rank 3, shown 2 |');
    expect(md).toContain('draw calls are each executor\'s own count of its last colour pass and are not comparable across executors');
  });

  it('marks a timed result from a hidden page invalid, and keeps it; a stalled traversal is said', () => {
    const md = phase2Markdown(report([cell(key('chrome-gpu', 'webgpu', 'poof'), { timed: timed(false) })]));
    expect(md).toContain('INVALID (page hidden)');
    expect(md).toMatch(/\| chrome-gpu \/ webgpu \/ poof \| INVALID \(page hidden\) \| 12,000 \|/);
    expect(phase2Markdown(report([cell(key('chrome-gpu', 'webgpu', 'poof'), { timed: timed(true, { stalled: true }) })]))).toContain('| yes, STALLED (no animation frame) |');
  });

  it('prints the timed result\'s late errors, render error and problems, and none when there are none', () => {
    const md = phase2Markdown(report([
      cell(key('chrome-gpu', 'webgpu', 'poof'), { timed: timed(true, { renderError: 'render: device lost', problems: ['chunk abc: hash'], lateErrors: ['frame 412: a destroyed texture was used in a submit'] }) }),
      cell(key('chrome-gpu', 'webgl2', 'poof')),
    ]));
    expect(md).toMatch(/\| chrome-gpu \/ webgpu \/ poof \| yes \|.*\| 0 \| 1: frame 412: a destroyed texture was used in a submit \| render: device lost \| chunk abc: hash \|/);
    expect(md).toMatch(/\| chrome-gpu \/ webgl2 \/ poof \| yes \|.*\| 0 \| 0 \| none \| none \|/);
  });

  it('records the world, its references, the code and the culling check apart', () => {
    const md = phase2Markdown(report(full()));
    expect(md).toContain('catalog sha256 abc (from the world\'s own documents)');
    expect(md).toContain('- references: catalog sha256 abc; policy levels-v1; size 320 x 180; index.json sha256 def; every entry equal to the committed index, field by field');
    expect(md).toContain(`- code at the start: HEAD ${'a'.repeat(40)}, tree of standard/ ${'b'.repeat(40)}, standard/ clean, kernel wasm sha256 ${'c'.repeat(64)}, kernel glue sha256 ${'9'.repeat(64)}`);
    expect(md).toContain(`- code at the end: HEAD ${'a'.repeat(40)}`);
    expect(md).toContain('- culling check (2026-12-20T00:00:00.000Z): 113 poses (12 views, 101 route poses) captured on the CPU reference with and without frustum culling: identical ids and depth; culling left out 310,442 instances over 113 poses; catalog abc');
    const stale = phase2Markdown(report(full(), { cullCheck: { ...CULL, catalogSha256: 'old' } }));
    expect(stale).toContain('NOT valid for this run: the culling check is for catalog old, the world\'s is abc');
  });

  it('a late step that ran with a note is listed as run, a skipped one is marked, and a release that was not zero says what it left', () => {
    const l = late({ zero: false, live: 3 });
    (l.result as LateRecord).steps.push({ name: 'shard-border', ticks: 1, matches: [], coldTicks: 0, note: 'skipped: the grid has one shard', skipped: true });
    const md = phase2Markdown(report([cell(key('chrome-gpu', 'webgl2', 'poof'), { late: l })]));
    expect(md).toContain('| chrome-gpu / webgl2 / poof | shard-border | 90 | 0 | 1, 15 | refines shard (1, 2); the coarse terrain of cell (9, 17) is held 10 steps |');
    expect(md).toContain('| chrome-gpu / webgl2 / poof | shard-border (skipped) | 1 | 0 | - | skipped: the grid has one shard |');
    expect(md).toContain('the release was NOT zero: 3 live reservations, 0 ledger bytes, meshGpu 0,');
  });

  it('a no-verdict report says so and lists what would block', () => {
    const md = phase2Markdown(report(replace(full(), key('chrome-gpu', 'webgl2', 'poof'), { views: views('spawn-eye') }), { thresholds: { ...THRESHOLDS, frozen: false } }));
    expect(md).toContain('phase check: **no verdict** (thresholds.json is not frozen: no verdict until it is)');
    expect(md).toContain('## What would block the phase');
    expect(md).toContain('- chrome-gpu / webgl2 / poof: views: spawn-eye failed');
  });
});
