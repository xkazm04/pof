// The rendered-launch helper on stand-in processes: it may end only what it started, and may only hand back a picture
// this launch took. No editor is started here.
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { calls } = vi.hoisted(() => ({ calls: [] as string[][] }));
vi.mock('node:child_process', async (load) => ({
  ...(await load<typeof import('node:child_process')>()),
  spawn: () => Object.assign(new EventEmitter(), { pid: 4242 }),
  execFileSync: (_exe: string, args: string[]) => { calls.push(args); return ''; },
}));

let project = '';
const shots = () => join(project, 'Saved', 'Screenshots', 'WindowsEditor');
function shot(name: string, at: Date): void {
  mkdirSync(shots(), { recursive: true });
  writeFileSync(join(shots(), name), 'png');
  utimesSync(join(shots(), name), at, at);
}
async function launch(during?: () => void): Promise<string | null> {
  vi.stubEnv('POF_UE_PROJECT_DIR', project);
  vi.resetModules();
  const { launchAndScreenshot } = await import('./ue-verification');
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const done = launchAndScreenshot({ settleSec: 1 });
  during?.();
  await vi.runAllTimersAsync();
  return done;
}

beforeEach(() => { project = mkdtempSync(join(tmpdir(), 'pof-ue-')); calls.length = 0; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); rmSync(project, { recursive: true, force: true }); });

describe('launchAndScreenshot', () => {
  it('ends the editor it started and no other', async () => {
    await launch();
    expect(calls).toEqual([['/PID', '4242', '/T', '/F']]);
  });
  it('returns null instead of a picture from an earlier run', async () => {
    shot('old.png', new Date(Date.now() - 3_600_000));
    expect(await launch()).toBeNull();
  });
  it('returns the picture this launch took', async () => {
    shot('old.png', new Date(Date.now() - 3_600_000));
    expect(await launch(() => shot('new.png', new Date(Date.now() + 1000)))).toBe(join(shots(), 'new.png'));
  });
});
