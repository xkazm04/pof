import { describe, expect, it } from 'vitest';
import { commonTarget, planPhase2Cells, runPhase2Command, targetFor } from '../src/phase2Run.ts';

const quiet = () => {
  const lines: string[] = [];
  return { lines, io: { log: (s: string) => lines.push(s), error: (s: string) => lines.push(s) } };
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

describe('phase 2 command line', () => {
  it('refuses a full run while the thresholds are not frozen, or without --headed, before anything is launched', async () => {
    const { lines, io } = quiet();
    const open = { idDiffMax: 0.005, interiorDiffMax: 0, largestRegionReport: 12, missingEntityMinPixels: 6, shrunkEntityMinPixels: 24, shrunkEntityKeep: 0.5, depthAbsMetres: 0.02, depthRel: 0.002, depthQuantile: 0.999, frozen: false };
    expect(await runPhase2Command(['run'], io, { worldDir: 'C:/nowhere', thresholds: open })).toBe(2);
    const frozen = { ...open, frozen: true };
    const headless = quiet();
    expect(await runPhase2Command(['run'], headless.io, { worldDir: 'C:/nowhere', thresholds: frozen })).toBe(2);
    expect(headless.lines.join('\n')).toMatch(/a full run needs --headed/);
    expect(lines.join('\n')).toMatch(/a full run refuses to start while standard\/trials\/phase2\/thresholds.json says "frozen": false/);
  });

  it('refuses bad arguments with exit 2', async () => {
    for (const argv of [['run', '--only', 'executor=cpu'], ['run', '--modes', 'views,walk'], ['run', '--route-limit', '0'], ['sizes', '--only', 'executor=poof'], ['shots', '--passes', '1']]) {
      const { io } = quiet();
      expect([argv.join(' '), await runPhase2Command(argv, io, { worldDir: 'C:/nowhere' })]).toEqual([argv.join(' '), 2]);
    }
  });
});
