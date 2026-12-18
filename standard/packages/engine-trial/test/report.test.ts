import { describe, expect, it } from 'vitest';
import { phaseCheck, toMarkdown, type EnvProbe, type ProbeCell, type ProbeReport } from '../src/report.ts';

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

describe('phaseCheck', () => {
  it('blocks on fail, on not-built, and on a non-pass cell without a detail', () => {
    const ok = report([cell({}), cell({ browser: 'firefox', api: 'webgpu', executor: 'wgpu', status: 'unsupported', detail: 'no adapter' })]);
    expect(phaseCheck(ok)).toEqual({ pass: true, blocking: [] });

    const failed = cell({ status: 'fail', detail: 'timeout' });
    const r1 = phaseCheck(report([cell({ browser: 'firefox' }), failed]));
    expect(r1.pass).toBe(false);
    expect(r1.blocking).toEqual([failed]);

    const notBuilt = cell({ api: 'webgl2', executor: 'poof', status: 'not-built', detail: 'executor not registered' });
    const r2 = phaseCheck(report([cell({}), notBuilt]));
    expect(r2.pass).toBe(false);
    expect(r2.blocking).toEqual([notBuilt]);

    const silent = cell({ api: 'webgpu', executor: 'playcanvas', status: 'unsupported', detail: '  ' });
    const r3 = phaseCheck(report([cell({}), silent]));
    expect(r3.pass).toBe(false);
    expect(r3.blocking).toEqual([silent]);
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
    const lines = md.split('\n');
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
    // Environment findings never block the phase.
    expect(phaseCheck(r)).toEqual({ pass: true, blocking: [] });
  });

  it('prints no environment section when there are no records', () => {
    expect(toMarkdown(report([cell({})]))).not.toContain('## Environment');
  });
});
