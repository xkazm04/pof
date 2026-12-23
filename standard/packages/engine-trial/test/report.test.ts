import { describe, expect, it } from 'vitest';
import { phaseCheck, requiredCells, toMarkdown, type EnvProbe, type ProbeCell, type ProbeReport } from '../src/report.ts';

const cell = (over: Partial<ProbeCell>): ProbeCell => ({
  browser: 'chromium-swiftshader',
  browserVersion: '140.0',
  api: 'cpu',
  executor: 'cpu',
  status: 'pass',
  detail: '',
  failures: [],
  ms: 12,
  ...over,
});

const report = (cells: ProbeCell[]): ProbeReport => ({
  format: 'pof.trial-probe/1',
  at: '2026-12-18T00:00:00.000Z',
  commit: 'abc123',
  machine: { os: 'Windows_NT 10.0 x64', cpu: 'Test CPU', gpu: 'unmeasured' },
  cells,
  env: [],
});

/** Every required cell, passing, with chromium-swiftshader's webgpu cells unsupported as they are today. */
const full = (): ProbeCell[] => requiredCells().map(({ browser, api, executor, requirement }) =>
  requirement === 'pass-or-unsupported'
    ? cell({ browser, api, executor, status: 'unsupported', detail: 'navigator.gpu.requestAdapter returned no adapter' })
    : cell({ browser, api, executor }));
const at = (cells: ProbeCell[], browser: string, api: string, executor: string): ProbeCell =>
  cells.find((c) => c.browser === browser && c.api === api && c.executor === executor)!;

describe('phaseCheck', () => {
  it('encodes the required cells of the spec', () => {
    const req = requiredCells();
    expect(req).toHaveLength(2 * 7 + 7);
    expect(req.filter((c) => c.requirement === 'finding').map((c) => `${c.browser}/${c.api}/${c.executor}`))
      .toEqual(['chrome-gpu/webgl2/wgpu', 'firefox/webgl2/wgpu']);
    expect(req.filter((c) => c.requirement === 'pass-or-unsupported').map((c) => `${c.browser}/${c.api}/${c.executor}`))
      .toEqual(['chromium-swiftshader/webgpu/playcanvas', 'chromium-swiftshader/webgpu/poof', 'chromium-swiftshader/webgpu/wgpu']);
  });

  it('passes a full run, and a required cell that is missing blocks', () => {
    expect(phaseCheck(report(full()))).toEqual({ pass: true, blocking: [], reasons: [], missing: [] });
    const cells = full().filter((c) => !(c.browser === 'firefox' && c.api === 'webgpu' && c.executor === 'poof'));
    expect(phaseCheck(report(cells))).toMatchObject({ pass: false, blocking: [], missing: [{ browser: 'firefox', api: 'webgpu', executor: 'poof' }] });
    // A filtered run is missing most required cells: it cannot pass (the CLI says the check does not apply to it).
    expect(phaseCheck(report([cell({})])).pass).toBe(false);
  });

  it('a required cell that is not pass blocks, unsupported and not-built included', () => {
    for (const status of ['fail', 'unsupported', 'not-built'] as const) {
      const cells = full();
      const c = at(cells, 'chrome-gpu', 'webgpu', 'playcanvas');
      Object.assign(c, { status, detail: 'some reason' });
      const v = phaseCheck(report(cells));
      expect(v.blocking).toEqual([c]);
      expect(v.reasons).toEqual([`chrome-gpu / webgpu / playcanvas: required to pass, is ${status}`]);
    }
  });

  it('wgpu on webgl2 in a real browser may be a recorded finding, but never a silent one', () => {
    const cells = full();
    Object.assign(at(cells, 'firefox', 'webgl2', 'wgpu'), { status: 'fail', detail: 'checkCapture: 2 failure(s)' });
    Object.assign(at(cells, 'chrome-gpu', 'webgl2', 'wgpu'), { status: 'unsupported', detail: 'no adapter' });
    expect(phaseCheck(report(cells)).pass).toBe(true);
    Object.assign(at(cells, 'firefox', 'webgl2', 'wgpu'), { detail: ' ' });
    expect(phaseCheck(report(cells)).blocking).toEqual([at(cells, 'firefox', 'webgl2', 'wgpu')]);
  });

  it('a browser that failed to launch has fail cells, which block', () => {
    const cells = full().map((c) => (c.browser === 'firefox' ? { ...c, status: 'fail' as const, detail: 'launch: Executable does not exist' } : c));
    const v = phaseCheck(report(cells));
    expect(v.pass).toBe(false);
    expect(v.blocking.every((c) => c.browser === 'firefox')).toBe(true);
    expect(v.blocking).toHaveLength(6); // every firefox cell but the wgpu/webgl2 finding
  });

  it('an unsupported cell blocks when another executor passed in the same browser and api, or the environment shows the api', () => {
    const cells = full();
    Object.assign(at(cells, 'chromium-swiftshader', 'webgpu', 'poof'), { status: 'pass', detail: '' });
    const v = phaseCheck(report(cells));
    expect(v.blocking.map((c) => c.executor).sort()).toEqual(['playcanvas', 'wgpu']);
    expect(v.reasons[0]).toMatch(/another executor passed/);

    const env = (webgpu: EnvProbe['webgpu']): EnvProbe => ({
      browser: 'chromium-swiftshader', browserVersion: '1', isolation: 'none', origin: 'null', crossOriginIsolated: false, secureContext: true,
      workerSecureContext: false, sharedArrayBuffer: 'no', indexedDb: 'no', blobWorker: 'yes', offscreenWebgl2InWorker: 'yes',
      offscreenWebgpuInWorker: { no: 'api-absent' }, webgl2: { renderer: 'SwiftShader', parallelShaderCompile: false }, webgpu,
    });
    expect(phaseCheck({ ...report(full()), env: [env({ no: 'no-adapter' })] }).pass).toBe(true);
    const present = phaseCheck({ ...report(full()), env: [env({ vendor: 'google', architecture: 'swiftshader', features: [] })] });
    expect(present.blocking).toHaveLength(3);
    expect(present.reasons[0]).toMatch(/environment probe shows webgpu present/);
  });

  it('blocks a non-pass cell without a detail, and a fail or not-built cell outside the requirements', () => {
    const silent = cell({ browser: 'chromium-swiftshader', api: 'webgpu', executor: 'playcanvas', status: 'unsupported', detail: '  ' });
    const extra = cell({ browser: 'chrome-gpu', api: 'cpu', executor: 'poof', status: 'not-built', detail: 'executor not registered' });
    const cells = [...full().filter((c) => !(c.browser === 'chromium-swiftshader' && c.api === 'webgpu' && c.executor === 'playcanvas')), silent, extra];
    expect(phaseCheck(report(cells)).blocking).toEqual([silent, extra]);
  });
});

describe('toMarkdown', () => {
  it('prints one row per browser and api with a column per executor', () => {
    const r = report([
      cell({}),
      cell({ browser: 'chrome-gpu', api: 'webgpu', executor: 'wgpu', status: 'unsupported', detail: 'no adapter | blocked' }),
      cell({ browser: 'chrome-gpu', api: 'webgpu', executor: 'poof', status: 'pass' }),
      cell({ browser: 'chrome-gpu', api: 'webgl2', executor: 'poof', status: 'fail', detail: 'checkCapture: 1 failure' }),
    ]);
    const md = toMarkdown(r);
    const lines = md.slice(0, md.indexOf('## Browsers')).split('\n'); // the main table only
    const header = lines.find((l) => l.startsWith('| browser | api |'));
    expect(header).toBe('| browser | api | cpu | poof | wgpu |');
    const rows = lines.filter((l) => /^\| (chromium-swiftshader|chrome-gpu|firefox) \|/.test(l));
    expect(rows).toHaveLength(3);
    const webgpu = rows.find((l) => l.startsWith('| chrome-gpu | webgpu |'));
    expect(webgpu).toBeDefined();
    expect(webgpu).toContain('pass');
    expect(webgpu).toContain('unsupported');
    // A pipe inside a detail is escaped, so the row keeps its column count.
    expect(webgpu!.split(/(?<!\\)\|/).length).toBe(header!.split('|').length);
    expect(md).toContain('| chromium-swiftshader | cpu | pass |');
    expect(md).toContain('fail');
    expect(md).toContain('abc123');
    expect(md).toMatch(/phase check: \*\*blocked\*\*/i);
  });

  it('prints the kernel, the renderers, the presentation and conformance results and the memory table', () => {
    const stats = {
      drawCalls: 3, triangles: 206, instances: 103, skippedInstances: 0, ignoredHandles: 0, appliedRevision: 2, appliedResourceSeq: 1,
      passes: { colour: { drawCalls: 3, triangles: 206, instances: 103 } },
      resourceBytes: { meshGpu: 60, libraryGpu: 2000000, wasmMemory: 65536 },
    };
    const r: ProbeReport = {
      ...report([
        cell({ conformance: [{ name: 'seq-gap', ok: true, detail: '' }], presentation: { status: 'not-applicable', detail: 'presents nothing' }, ms: 41.6 }),
        cell({
          browser: 'firefox', api: 'webgl2', executor: 'playcanvas', status: 'fail', detail: 'conformance: mid-tone: 127,64,200,255', stats,
          presentation: { status: 'fail', detail: 'render: drawn: false: lost' }, conformance: [{ name: 'mid-tone', ok: false, detail: '127,64,200,255' }],
        }),
      ]),
      kernel: { rawBytes: 4000, brotliBytes: 700, sha256: 'ab'.repeat(32), webgpuOnly: { rawBytes: 600, brotliBytes: 100 } },
      renderers: { firefox: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar' },
    };
    const md = toMarkdown(r);
    expect(md).toContain('- served wasm (WebGPU and WebGL2 backends): 4000 bytes raw, 700 bytes Brotli-11');
    expect(md).toContain(`- sha256: ${'ab'.repeat(32)}`);
    expect(md).toContain('- WebGPU-only build: 600 bytes raw, 100 bytes Brotli-11');
    expect(md).toMatch(/- firefox: 140\.0; WebGL renderer: ANGLE .*GTX 980.* \(Firefox sanitises this string: it reports a generic model/);
    expect(md).toContain('load-and-probe time');
    expect(md).toContain('| chromium-swiftshader | cpu | cpu | not-applicable | 1/1 | 42 |');
    expect(md).toContain('| firefox | webgl2 | playcanvas | fail | 0/1 |');
    expect(md).toContain('libraryGpu is a device-wide total');
    expect(md).toContain('| firefox | webgl2 | playcanvas | 60 | - | - | - | - | - | - | 2000000 | 65536 |');
    expect(md).toContain('  - conformance mid-tone: 127,64,200,255');
    expect(md).toContain('  - presentation: render: drawn: false: lost');
    expect(md).toContain('## Why the phase is blocked');
    expect(md).toMatch(/chrome-gpu \/ webgpu \/ poof: required, missing from the report/);
    const unmeasured = toMarkdown({ ...r, kernel: { rawBytes: 1, brotliBytes: 1, webgpuOnly: 'unmeasured', webgpuOnlyReason: 'cargo failed' } });
    expect(unmeasured).toContain('- WebGPU-only build: unmeasured (cargo failed)');
    expect(unmeasured).toContain('- sha256: unmeasured');
    expect(toMarkdown(report([cell({})]))).not.toContain('## wgpu kernel');
    const partial = toMarkdown(r, { partial: true });
    expect(partial).toMatch(/phase check: \*\*does not apply\*\* \(a partial run/);
    expect(partial).not.toContain('## Why the phase is blocked');
  });

  it('shows a not-run conformance step as not run, never as a pass, and does not block the phase for it', () => {
    const notRun = { name: 'textured', ok: true, notRun: true as const, detail: 'not run: this executor still draws at boundary 1' };
    const steps = [{ name: 'seq-gap', ok: true, detail: '' }, notRun, { ...notRun, name: 'roles' }];
    const r = report(full());
    r.cells = r.cells.map((c) => (c.browser === 'chrome-gpu' && c.api === 'webgl2' && c.executor === 'poof' ? { ...c, conformance: steps } : c));
    expect(phaseCheck(r).pass).toBe(true);
    const md = toMarkdown(r);
    expect(md).toContain('| chrome-gpu | webgl2 | poof | - | 1/3, 2 not run | 12 |');
    expect(md).toContain('## Conformance steps not run');
    expect(md).toContain('- chrome-gpu / webgl2 / poof: textured, roles (not run: this executor still draws at boundary 1)');
    expect(md).not.toContain('3/3');
  });
});

describe('toMarkdown: the environment table', () => {
  const env = (over: Partial<EnvProbe>): EnvProbe => ({
    browser: 'chrome-gpu',
    browserVersion: '143.0',
    isolation: 'none',
    origin: 'null',
    crossOriginIsolated: false,
    secureContext: true,
    workerSecureContext: false,
    sharedArrayBuffer: 'no',
    indexedDb: { error: 'The user denied permission to access the database.' },
    blobWorker: 'yes',
    offscreenWebgl2InWorker: 'yes',
    offscreenWebgpuInWorker: { no: 'api-absent' },
    webgl2: { renderer: 'ANGLE (NVIDIA | D3D11)', parallelShaderCompile: true },
    webgpu: { vendor: 'nvidia', architecture: 'ada', features: ['float32-filterable', 'timestamp-query'] },
    ...over,
  });

  it('prints one row per browser and isolation with a column per field, errors as their message', () => {
    const long = `SecurityError: ${'x'.repeat(80)}`;
    const r: ProbeReport = {
      ...report([cell({})]),
      env: [
        env({}),
        env({ isolation: 'document-isolation-policy', crossOriginIsolated: true, sharedArrayBuffer: 'yes', indexedDb: { error: long } }),
        env({ browser: 'firefox', workerSecureContext: { error: 'timeout' }, offscreenWebgpuInWorker: { error: 'timeout' }, webgl2: 'no', webgpu: { no: 'no-adapter' } }),
      ],
    };
    const md = toMarkdown(r);
    const lines = md.split('\n');
    expect(lines).toContain('## Environment');
    const header = lines.find((l) => l.startsWith('| browser | isolation |'));
    expect(header).toBe(
      '| browser | isolation | origin | crossOriginIsolated | secureContext | workerSecureContext | sharedArrayBuffer | indexedDb | blobWorker | '
        + 'offscreenWebgl2InWorker | offscreenWebgpuInWorker | webgl2 | webgpu |',
    );
    const rows = lines.filter((l) => /^\| (chrome-gpu|firefox) \| (none|document-isolation-policy) \|/.test(l));
    expect(rows).toHaveLength(3);
    const cols = (l: string): string[] => l.split(/(?<!\\)\|/).slice(1, -1).map((s) => s.trim());
    for (const row of rows) expect(cols(row)).toHaveLength(cols(header!).length);
    const [plain, isolated, ff] = rows.map(cols);
    expect(plain).toEqual([
      'chrome-gpu', 'none', 'null', 'false', 'true', 'false', 'no', 'error: The user denied permission to access the database.', 'yes', 'yes',
      'no (api-absent)', 'ANGLE (NVIDIA \\| D3D11); parallel compile: yes', 'nvidia / ada; features: float32-filterable, timestamp-query',
    ]);
    expect(isolated.slice(1, 8)).toEqual(['document-isolation-policy', 'null', 'true', 'true', 'false', 'yes', `error: ${long.slice(0, 60)}`]);
    expect(ff[5]).toBe('error: timeout');
    expect(ff.slice(-3)).toEqual(['error: timeout', 'no', 'no (no-adapter)']);
    // Environment findings never block a passing cell (this report is partial, so only missing cells block).
    expect(phaseCheck(r).blocking).toEqual([]);
  });

  it('prints the texture targets of the records that measured them, after the environment table', () => {
    const r: ProbeReport = {
      ...report([cell({})]),
      env: [
        env({}),
        env({ textureTargets: { webgl2: ['bc7', 'rgba8'], webgpu: ['bc7', 'rgba8'] } }),
        env({ browser: 'firefox', textureTargets: { webgl2: ['etc2', 'rgba8'], webgpu: 'no-adapter' } }),
        env({ browser: 'firefox', isolation: 'document-isolation-policy', textureTargets: { error: 'timeout' } }),
      ],
    };
    const lines = toMarkdown(r).split('\n');
    const at = lines.indexOf('## Texture targets');
    expect(at).toBeGreaterThan(lines.indexOf('## Environment'));
    expect(lines.slice(at + 2, at + 7)).toEqual([
      '| browser | isolation | webgl2 | webgpu |',
      '| --- | --- | --- | --- |',
      '| chrome-gpu | none | bc7, rgba8 | bc7, rgba8 |',
      '| firefox | none | etc2, rgba8 | no adapter |',
      '| firefox | document-isolation-policy | error: timeout | - |',
    ]);
    expect(toMarkdown({ ...r, env: [env({})] })).not.toContain('## Texture targets');
  });

  it('says beside the commit which paths under standard/ it does not hold', () => {
    const line = (dirty?: string[] | 'unmeasured') => toMarkdown({ ...report([cell({})]), ...(dirty === undefined ? {} : { dirty }) }).split('\n').find((l) => l.startsWith('- commit:'));
    expect(line(['a', 'b', 'c', 'd'])).toBe('- commit: abc123, with 4 uncommitted path(s) under standard/ (a, b, c, ...)');
    expect(line(['a'])).toBe('- commit: abc123, with 1 uncommitted path(s) under standard/ (a)');
    expect(line([])).toBe('- commit: abc123');
    expect(line('unmeasured')).toBe('- commit: abc123, uncommitted paths unmeasured');
    // A report from before the paths were recorded says nothing about them.
    expect(line()).toBe('- commit: abc123');
  });

  it('prints the browsers whose environment was not measured, with or without a table above them', () => {
    const envFailures = [{ browser: 'firefox' as const, detail: 'page: a | b' }];
    const alone = toMarkdown({ ...report([cell({})]), envFailures });
    expect(alone).toContain('## Environment\n\n- firefox: not measured: page: a \\| b\n');
    const both = toMarkdown({ ...report([cell({})]), env: [env({})], envFailures });
    expect(both.split('## Environment')).toHaveLength(2);
    expect(both.indexOf('- firefox: not measured')).toBeGreaterThan(both.indexOf('| chrome-gpu | none |'));
  });

  it('prints no environment section when there are no records', () => {
    expect(toMarkdown(report([cell({})]))).not.toContain('## Environment');
  });
});
