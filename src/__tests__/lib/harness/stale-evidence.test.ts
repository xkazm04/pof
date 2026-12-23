/**
 * A gate is judged by the file its own run wrote. Every area of a pool shares one iteration number,
 * so an earlier area's result sits at the same path when the next area's runner fails to start.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { makeTempDir } from '../../helpers/temp-dirs';

const hooks = vi.hoisted(() => ({ onRun: null as null | (() => void), error: null as null | Error, stderr: '' }));
vi.mock('child_process', async (importOriginal) => {
  const real = await importOriginal<typeof import('child_process')>();
  const exec = (_cmd: string, _opts: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
    hooks.onRun?.();
    queueMicrotask(() => cb(hooks.error, '', hooks.stderr));
    return { pid: undefined, kill: () => true };
  };
  return { ...real, exec, default: { ...real, exec } };
});

import { verify } from '@/lib/harness/verifier';
import type { ModuleArea, VerificationGate } from '@/lib/harness/types';

const AREA = { id: 'b', moduleId: 'arpg-combat', label: 'b', description: '', checklistItemIds: [], featureNames: [], dependsOn: [], status: 'pending', features: [] } as unknown as ModuleArea;
const PASS = JSON.stringify({ passed: true, modulesChecked: 5, errors: [], screenshots: [], modules: [], a11yViolations: 0 });
const PASS_LOG = 'LogAutomationController: Display: Test Completed. Result={Success} Name={A} Path={PoF.A}\n';

let statePath: string;
beforeEach(() => {
  statePath = makeTempDir('stale-');
  Object.assign(hooks, { onRun: null, error: new Error('runner failed to start'), stderr: 'runner failed to start' });
  vi.stubEnv('POF_UE_EDITOR_CMD', 'C:/UE/Engine/Binaries/Win64/UnrealEditor-Cmd.exe');
  vi.stubEnv('POF_UE_UPROJECT', 'C:/P/P.uproject');
});
afterEach(() => { vi.unstubAllEnvs(); });

const run = async (type: VerificationGate['type']) =>
  (await verify(AREA, 1, statePath, [{ name: type, type, required: true }], statePath)).gates[0];
const resultFile = () => path.join(statePath, 'screenshots', '1', 'result.json');
const logFile = () => path.join(statePath, 'ue-tests-1.log');
const write = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

describe('a runner that failed is not judged by an earlier area\'s file', () => {
  it('visual gate: an old passing result.json is not a pass', async () => {
    write(resultFile(), PASS);
    expect((await run('visual')).passed).toBe(false);
  });
  it('ue-test gate: an old passing log is not a pass', async () => {
    write(logFile(), PASS_LOG);
    const r = await run('ue-test');
    expect(r.passed).toBe(false);
    expect(r.unverifiable).toBe(true);
  });
  it('a file this run wrote is read, over an old one too', async () => {
    write(resultFile(), '{"passed":false}');
    write(logFile(), 'old');
    hooks.error = null;
    hooks.onRun = () => write(resultFile(), PASS);
    expect((await run('visual')).passed).toBe(true);
    hooks.onRun = () => write(logFile(), PASS_LOG);
    expect((await run('ue-test')).passed).toBe(true);
  });
});

describe('a visual gate that produced no result judged nothing', () => {
  it('is unverifiable when the runner failed, with the runner\'s own words', async () => {
    const r = await run('visual');
    expect(r).toMatchObject({ passed: false, unverifiable: true });
    expect(r.output).toContain('runner failed to start');
  });
  it('is unverifiable, not a pass, when the runner exited 0 without writing one', async () => {
    Object.assign(hooks, { error: null, stderr: '' });
    expect(await run('visual')).toMatchObject({ passed: false, unverifiable: true });
  });
  it('is unverifiable when the result it wrote can not be read', async () => {
    hooks.error = null;
    hooks.onRun = () => write(resultFile(), '{"passed": tr');
    expect(await run('visual')).toMatchObject({ passed: false, unverifiable: true });
  });
  it('a result that names errors is still a real failure', async () => {
    hooks.onRun = () => write(resultFile(), JSON.stringify({ passed: false, modulesChecked: 5, errors: ['BLANK_SCREEN: items'], screenshots: [], modules: [], a11yViolations: 0 }));
    const r = await run('visual');
    expect(r.passed).toBe(false);
    expect(r.unverifiable).toBeUndefined();
  });
});
