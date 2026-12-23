/** `cli.ts probe` without a browser: which files a run writes, and what it answers. */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseProbeArgs, runProbe } from '../src/probeCommand.ts';
import { requiredCells, type ProbeCell, type ProbeReport } from '../src/report.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pof-probe-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const report = (cells: ProbeCell[]): ProbeReport => ({
  format: 'pof.trial-probe/1', at: '2026-12-23T00:00:00.000Z', commit: 'abc123', dirty: [], machine: { os: 'os', cpu: 'cpu', gpu: 'unmeasured' }, cells, env: [],
});
const cells = (over: Partial<ProbeCell>): ProbeCell[] => requiredCells().map(({ browser, api, executor }) => ({
  browser, api, executor, browserVersion: '140.0', status: 'pass', detail: '', failures: [], ms: 1, ...over,
}));
const run = async (argv: string[], made: ProbeCell[]) => {
  const lines: string[] = [];
  const errors: string[] = [];
  const code = await runProbe(argv, { log: (s) => lines.push(s), error: (s) => errors.push(s) }, { matrix: async () => report(made), env: async () => [], dir });
  return { code, lines, errors };
};

describe('runProbe', () => {
  it('a full run writes the evidence, both files whole, and answers the phase check', async () => {
    expect((await run(['probe'], cells({}))).code).toBe(0);
    expect(readdirSync(dir).sort()).toEqual(['phase1a-probe.json', 'phase1a-probe.md']);
    expect(JSON.parse(readFileSync(join(dir, 'phase1a-probe.json'), 'utf8'))).toMatchObject({ commit: 'abc123' });
    // A browser that ran and failed its cells is evidence.
    const failed = await run(['probe'], cells({ status: 'fail', detail: 'timeout' }));
    expect([failed.code, failed.errors]).toEqual([1, ['phase check blocked by 19 cell(s) and 0 missing required cell(s)']]);
    expect(readFileSync(join(dir, 'phase1a-probe.md'), 'utf8')).toContain('phase check: **blocked**');
  });

  it('a run in which no browser could be started leaves the evidence as it was', async () => {
    for (const f of ['phase1a-probe.json', 'phase1a-probe.md']) writeFileSync(join(dir, f), 'the evidence');
    const r = await run(['probe'], cells({ status: 'fail', browserVersion: 'unmeasured', detail: 'launch: no display' }));
    for (const f of ['phase1a-probe.json', 'phase1a-probe.md']) expect(readFileSync(join(dir, f), 'utf8'), f).toBe('the evidence');
    expect(r.code).toBe(1);
    expect(r.errors).toEqual(['no browser could be started, so nothing was measured: the committed evidence is unchanged']);
    // What the run saw is kept beside it.
    expect(readFileSync(join(dir, 'phase1a-probe.partial.md'), 'utf8')).toContain('launch: no display');
    // A filtered run that measured nothing is not a success either.
    expect((await run(['probe', '--browsers', 'firefox'], cells({ status: 'fail', browserVersion: 'unmeasured', detail: 'launch' }))).code).toBe(1);
  });

  it('names every browser whose environment was not probed, and why', async () => {
    const io = { log: () => {}, error: () => {} };
    const read = (): unknown => (JSON.parse(readFileSync(join(dir, 'phase1a-probe.json'), 'utf8')) as ProbeReport).envFailures;
    await runProbe(['probe'], io, {
      dir, matrix: async () => report(cells({})),
      env: async (o) => {
        o?.onError?.('firefox', new Error('page: closed\n  at somewhere'));
        return [];
      },
    });
    expect(read()).toEqual([{ browser: 'firefox', detail: 'page: closed' }]);
    // The server that could not start stops the probing of every browser that has no error of its own.
    await runProbe(['probe'], io, {
      dir, matrix: async () => report(cells({})),
      env: async (o) => {
        o?.onError?.('chrome-gpu', new Error('launch: gone'));
        throw new Error('the trial server did not start');
      },
    });
    expect(read()).toEqual([
      { browser: 'chrome-gpu', detail: 'launch: gone' },
      { browser: 'chromium-swiftshader', detail: 'the trial server did not start' },
      { browser: 'firefox', detail: 'the trial server did not start' },
    ]);
    expect(readFileSync(join(dir, 'phase1a-probe.md'), 'utf8')).toContain('- firefox: not measured: the trial server did not start');
  });

  it('a filtered run writes the partial files only and answers 0', async () => {
    const r = await run(['probe', '--only', 'executor=cpu'], cells({ status: 'fail', detail: 'x' }));
    expect(r.code).toBe(0);
    expect(existsSync(join(dir, 'phase1a-probe.json'))).toBe(false);
    expect(readdirSync(dir).sort()).toEqual(['phase1a-probe.partial.json', 'phase1a-probe.partial.md']);
  });

  it('refuses bad arguments with 2 and writes nothing', async () => {
    for (const argv of [[], ['probe', '--only', 'cpu'], ['probe', '--browsers', 'opera'], ['probe', '--browsers'], ['probe', '--x']]) {
      expect((await run(argv, cells({}))).code, argv.join(' ')).toBe(2);
    }
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('parseProbeArgs', () => {
  it('reads every option', () => {
    expect(parseProbeArgs(['probe', '--headed', '--only', 'executor=cpu', '--browsers', 'firefox,chrome-gpu'])).toEqual({
      ok: true, value: { headed: true, executors: ['cpu'], browsers: ['firefox', 'chrome-gpu'] },
    });
  });

  it('takes a browser named twice once', () => {
    expect(parseProbeArgs(['probe', '--browsers', 'firefox,chrome-gpu,firefox'])).toEqual({ ok: true, value: { browsers: ['firefox', 'chrome-gpu'] } });
  });
});
