import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Comparison, Thresholds } from '../src/compare.ts';
import {
  PHASE2_VIEW_IDS, phase2Markdown, phaseCheck, requiredPhase2Cells, roleOf, type CellKey2, type LateRecord, type ModeRecord, type Phase2Cell,
  type Phase2Report, type RouteRecord, type TimedRecord, type ViewsRecord,
} from '../src/phase2Report.ts';
import { VIEW_IDS } from '../src/views.ts';

const THRESHOLDS = { ...(JSON.parse(readFileSync(new URL('../../../trials/phase2/thresholds.json', import.meta.url), 'utf8')) as Thresholds), frozen: true };

const comparison = (pass = true): Comparison => ({
  pixels: 57_600, idDiff: pass ? 0.0002 : 0.02, interiorDiff: 0, largestRegion: 3, missingEntities: [], extraEntities: [], shrunkEntities: [], depthOver: 0,
  holes: 0, referenceHoles: 0, terrainHoles: 0, terrainLost: 0, pass, why: pass ? [] : ['idDiff 0.02 above 0.005'], notes: [],
});

const views = (failing?: string): ModeRecord<ViewsRecord> => {
  const list = PHASE2_VIEW_IDS.map((id) => ({
    id, status: 'pass' as const, detail: '', pass: id !== failing, comparison: comparison(id !== failing), coverageProblems: 0, lifecycle: [],
    reconcile: { ledger: 1, executor: 1, equal: true }, ms: 9000,
  }));
  return { status: failing ? 'fail' : 'pass', detail: failing ? `${failing}: comparison failed` : '', ms: 108_000, result: { views: list, passed: list.filter((v) => v.pass).length, failed: failing ? 1 : 0 } };
};

const boundaries = (copy: number | 'unmeasured') => ({
  fetchMs: 158_867, fetches: 8142, fetchedBytes: 3_181_231_436, decodeMs: 505_414, deliveryMs: 904, batchCopyBytes: copy, batchStagedBytes: copy,
  applyResourcesMs: 5361, resourceBatches: 4743, uploadedBytes: 3_727_891_800, applyWorldMs: 139, worldBatches: 761,
});

const routePass = (pass: number, o: { peak?: number; copy?: number | 'unmeasured' } = {}) => ({
  pass, passed: 101, failed: 0,
  transitions: [{
    id: 'route-000', cell: { x: 3, z: 11 }, pass: true, why: [], settled: true, ticks: 26, problems: [], comparison: comparison(), coverage: [], coverageProblems: 0,
    drawHashEqual: true, lifecycle: [], ledgerHeld: { compressed: 0, scratch: 0, decoded: 0, gpu: 1, cpuRetained: 0 }, ledgerTotal: 1, resourceBytes: { meshGpu: 1, textureGpu: 1 },
  }],
  ledgerPeakTotal: o.peak ?? 309_087_536,
  ledgerPeakByClass: { compressed: 14_662_416, scratch: 11_757_312, decoded: 4_072_604, gpu: 254_723_892, cpuRetained: 0 },
  ledgerLifetimePeak: o.peak ?? 309_087_536, ledgerAtStart: pass === 1 ? 0 : 1000, contentHighWater: 254_723_892,
  counters: { firstAdmissionBytes: 1, repeatedAdmissionBytes: 1, wastedBytes: 0, recoveryBytes: 0, refusedAtCeiling: 0 },
  boundaries: boundaries(o.copy ?? 'unmeasured'), seqAtStart: 0, seqAtEnd: 10, reconcile: { ledger: 1, executor: 1, equal: true },
  wasmMemory: 'unmeasured' as const, meshCpu: 0, textureCpu: 0, ms: 120_000,
});

const route = (o: { exit?: boolean; routeId?: string; fullPoses?: number; peak?: number; zero?: boolean; copy?: number | 'unmeasured' } = {}): ModeRecord<RouteRecord> => ({
  status: 'pass', detail: '', ms: 250_000,
  result: {
    route: o.routeId ?? 'rural-fast', poses: 101, fullPoses: o.fullPoses ?? 101, passes: [routePass(1, o), routePass(2, o)], highWaterRatio: 1,
    release: { liveReservations: 0, ledgerTotal: 0, meshGpu: 0, textureGpu: 0, meshCpu: 0, textureCpu: 0, lifecycle: [], zero: o.zero ?? true },
    thresholds: THRESHOLDS, captures: [],
    exitCheck: { complete: true, twoPasses: true, highWaterWithin2Pct: true, refusedAtCeiling: 0, pass: o.exit ?? true },
    notes: ['fetchMs and decodeMs are sums of concurrent work'],
  } as unknown as RouteRecord,
});

const late = (o: { status?: 'pass' | 'fail'; zero?: boolean | 'unmeasured'; problems?: string[] } = {}): ModeRecord<LateRecord> => ({
  status: o.status ?? 'pass', detail: o.status === 'fail' ? 'step 2: coverage terrain-hole' : '', ms: 60_000,
  result: {
    steps: [{ name: 'settle-at-start', ticks: 400, matches: [], coldTicks: 300 }], problems: o.problems ?? [], heldNothing: [], ticks: 400,
    failures: {}, refusedInStep: 1, zeroLiveAtEnd: o.zero ?? true,
  } as unknown as LateRecord,
});

const timed = (visible = true, o: { renderError?: string; problems?: string[] } = {}): ModeRecord<TimedRecord> => {
  const fig = (max: number | 'unmeasured') => ({ max, desktop: 'not declared' as const, phoneFloor: 160 });
  return {
    status: 'pass', detail: '', ms: 210_000,
    result: {
      route: 'rural-fast', speed: 32, lengthMetres: 6448.6, metres: 6448.6, secondsCap: 'unmeasured', width: 1280, height: 720, startTicks: 397, frames: 12_000, ms: 201_000,
      frameMs: { p50: 16.7, p95: 16.9, p99: 33.4, max: 50.1 }, slowFrames: [], undrawnFrames: 0, renderError: o.renderError ?? 'unmeasured',
      parentCells: { episodes: 0, cellFrames: 0, longest: [] },
      envelope: { residentTriangles: fig(5_210_012), submittedTriangles: fig(2_609_390), residentInstances: fig(5275), submittedInstances: fig(2577), drawGroups: fig(172), drawCalls: fig(172), ledgerTotal: fig(269_668_235) },
      frameGates: { desktopP95Ms: 16.7, desktopP99Ms: 25 }, visibleThroughout: visible, problems: o.problems ?? [], notes: [], valid: visible,
    } as TimedRecord,
  };
};

const cell = (k: CellKey2, over: Partial<Phase2Cell> = {}): Phase2Cell => ({
  ...k, browserVersion: '144.0', role: roleOf(k), status: 'pass', detail: '', target: 'bc7', commonTarget: 'bc7', onCommonTarget: true,
  info: 'unmeasured', decode: 'worker', policy: { id: 'levels-v1', detailRadiusCells: 2, cellRadiusShards: 1, coarseRadiusShards: 3 },
  views: views(), route: route(), late: late(), timed: timed(), ...over,
});

const report = (cells: Phase2Cell[], over: Partial<Phase2Report> = {}): Phase2Report => ({
  format: 'pof.trial-phase2/1', at: '2026-12-19T00:00:00.000Z', commit: 'abc', partial: false, filters: [],
  machine: { os: 'Windows_NT 10.0 x64', cpu: 'cpu', gpu: 'gpu' }, browsers: [{ id: 'chrome-gpu', version: '144.0', renderer: 'ANGLE' }],
  thresholds: THRESHOLDS, world: { name: 'trial-1km', catalogSha256: 'abc', policy: 'levels-v1' },
  references: { catalogSha256: 'abc', policy: 'levels-v1', size: { width: 320, height: 180 }, indexSha256: 'def' }, worldResults: 60, ms: 1, cells, ...over,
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
    expect(phaseCheck(report(full()))).toEqual({ verdict: 'pass', pass: true, noVerdict: [], reasons: [], missing: [] });
  });

  it('one view failing in a required cell blocks', () => {
    const v = phaseCheck(report(replace(full(), key('firefox', 'webgpu', 'poof'), { views: views('cliff-top-oblique') })));
    expect(v).toMatchObject({ verdict: 'blocked', pass: false });
    expect(v.reasons).toEqual(['firefox / webgpu / poof: views: cliff-top-oblique failed: idDiff 0.02 above 0.005']);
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
    expect(notExit.reasons[0]).toMatch(/^chrome-gpu \/ webgpu \/ wgpu: route: not an exit-check pass/);
    // exitCheck.pass true, but measured against another route: the page's `complete` is only against the route it was given.
    const other = phaseCheck(report(replace(full(), k, { route: route({ routeId: 'town-loop', fullPoses: 101 }) })));
    expect(other.reasons).toEqual(['chrome-gpu / webgpu / wgpu: route: walked town-loop, not rural-fast']);
    const short = phaseCheck(report(replace(full(), k, { route: route({ fullPoses: 40 }) })));
    expect(short.reasons).toEqual(['chrome-gpu / webgpu / wgpu: route: the route has 40 poses, not 101']);
  });

  it('a ledger peak over the ceiling, a release that is not zero, or other thresholds block', () => {
    const k = key('chrome-gpu', 'webgl2', 'poof');
    expect(phaseCheck(report(replace(full(), k, { route: route({ peak: 838_860_801 }) }))).reasons)
      .toEqual(["chrome-gpu / webgl2 / poof: route: pass 1's ledger peak 838860801 bytes is above 838860800", "chrome-gpu / webgl2 / poof: route: pass 2's ledger peak 838860801 bytes is above 838860800"]);
    expect(phaseCheck(report(replace(full(), k, { route: route({ zero: false }) }))).reasons).toEqual(['chrome-gpu / webgl2 / poof: route: the release left reservations or executor resources']);
    const r = route();
    (r.result as RouteRecord).thresholds = { ...THRESHOLDS, idDiffMax: 0.5 };
    expect(phaseCheck(report(replace(full(), k, { route: r }))).reasons).toEqual(['chrome-gpu / webgl2 / poof: route: compared under other thresholds than the report records']);
  });

  it('a late-arrival failure blocks, and an unmeasured zero-at-end blocks too', () => {
    const k = key('firefox', 'webgl2', 'playcanvas');
    const failed = phaseCheck(report(replace(full(), k, { late: late({ status: 'fail', problems: ['step 2, tick 4: terrain-hole: cell (1, 2)'] }) })));
    expect(failed.reasons).toEqual([
      'firefox / webgl2 / playcanvas: late: fail: step 2: coverage terrain-hole', 'firefox / webgl2 / playcanvas: late: 1 coverage or lifecycle problems',
    ]);
    const unmeasured = phaseCheck(report(replace(full(), k, { late: late({ zero: 'unmeasured' }) })));
    expect(unmeasured.reasons).toEqual(['firefox / webgl2 / playcanvas: late: zero live reservations at the end is unmeasured (the late result does not report it)']);
  });

  it('a missing or unsupported required cell blocks and is named; a mode not run blocks', () => {
    const k = key('firefox', 'webgpu', 'wgpu');
    const without = full().filter((c) => !(c.browser === 'firefox' && c.api === 'webgpu' && c.executor === 'wgpu'));
    const v = phaseCheck(report(without));
    expect(v.missing).toEqual([k]);
    expect(v.reasons).toEqual(['firefox / webgpu / wgpu: required, missing from the report']);
    const unsupported = phaseCheck(report(replace(full(), k, { status: 'unsupported', detail: 'api-unavailable: navigator.gpu is absent' })));
    expect(unsupported.reasons).toEqual(['firefox / webgpu / wgpu: unsupported: api-unavailable: navigator.gpu is absent']);
    const notRun = phaseCheck(report(replace(full(), k, { late: { status: 'not-run', detail: 'filtered out by --modes', ms: 'unmeasured', result: 'unmeasured' } })));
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
    const timedOut = { status: 'fail' as const, detail: 'timeout after 1020 s', ms: 1_020_000, result: 'unmeasured' as const };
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

describe('phase 2 Markdown', () => {
  it('leads with the phase check, and shows unmeasured for an absent figure, never a zero', () => {
    const md = phase2Markdown(report(full()));
    expect(md.split('\n').slice(0, 3).join('\n')).toMatch(/phase check: \*\*pass\*\*/);
    expect(md.indexOf('## Required cells')).toBeLessThan(md.indexOf('## Findings cells'));
    // Poof reports no batch copy bytes: that column reads unmeasured, never 0.
    const boundaryRow = md.split('\n').find((l) => l.startsWith('| chrome-gpu / webgl2 / poof | 1 | 158,867 ms'))!;
    expect(boundaryRow.split(' | ')[6]).toBe('unmeasured');
    expect(boundaryRow.split(' | ')[7]).toBe('unmeasured');
    const memoryRow = md.split('\n').find((l) => l.startsWith('| chrome-gpu / webgl2 / poof | 1 | 309,087,536 B'))!;
    expect(memoryRow.split(' | ')[6]).toBe('unmeasured'); // wasmMemory
    expect(md).not.toMatch(/\| 0 B \(0\.0 MiB\)/);
  });

  it('prints a measured figure with its unit when it is there', () => {
    const md = phase2Markdown(report([cell(key('chrome-gpu', 'webgpu', 'wgpu'), { route: route({ copy: 324_885_708 }) })]));
    expect(md).toContain('324,885,708 B');
  });

  it('marks a timed result from a hidden page invalid, and keeps it', () => {
    const md = phase2Markdown(report([cell(key('chrome-gpu', 'webgpu', 'poof'), { timed: timed(false) })]));
    expect(md).toContain('INVALID (page hidden)');
    expect(md).toMatch(/\| chrome-gpu \/ webgpu \/ poof \| INVALID \(page hidden\) \| 12,000 \|/);
  });

  it('prints the timed result\'s render error and problems, and none when there are none', () => {
    const md = phase2Markdown(report([
      cell(key('chrome-gpu', 'webgpu', 'poof'), { timed: timed(true, { renderError: 'render: device lost', problems: ['chunk abc: hash'] }) }),
      cell(key('chrome-gpu', 'webgl2', 'poof')),
    ]));
    expect(md).toMatch(/\| chrome-gpu \/ webgpu \/ poof \| yes \|.*\| render: device lost \| chunk abc: hash \|/);
    expect(md).toMatch(/\| chrome-gpu \/ webgl2 \/ poof \| yes \|.*\| none \| none \|/);
  });

  it('records the world and its references apart', () => {
    const md = phase2Markdown(report(full()));
    expect(md).toContain('catalog sha256 abc (from the world\'s own documents)');
    expect(md).toContain('- references: catalog sha256 abc; policy levels-v1; size 320 x 180; index.json sha256 def');
  });

  it('a no-verdict report says so and lists what would block', () => {
    const md = phase2Markdown(report(replace(full(), key('chrome-gpu', 'webgl2', 'poof'), { views: views('spawn-eye') }), { thresholds: { ...THRESHOLDS, frozen: false } }));
    expect(md).toContain('phase check: **no verdict** (thresholds.json is not frozen: no verdict until it is)');
    expect(md).toContain('## What would block the phase');
    expect(md).toContain('- chrome-gpu / webgl2 / poof: views: spawn-eye failed');
  });
});
