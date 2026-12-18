import { describe, expect, it } from 'vitest';
import { phaseCheck, toMarkdown, type ProbeCell, type ProbeReport } from '../src/report.ts';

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
