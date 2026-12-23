/** UAT can exit 0 and leave no package. That is not a green build. */
import { describe, it, expect, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { cookExecutor, type CookEvent } from '@/lib/packaging/cook-executor';
import { createDefaultProfile } from '@/lib/packaging/build-profiles';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

function uat(stageDir: string): () => ChildProcess {
  return () => {
    const c = Object.assign(new EventEmitter(), {
      stdout: Readable.from([`Cleaning Stage Directory: ${stageDir}\nBUILD COMMAND COMPLETED\n`]), stderr: Readable.from([]), pid: undefined, exitCode: 0,
    });
    return c as unknown as ChildProcess;
  };
}
async function cook(stageDir: string): Promise<CookEvent> {
  const profile = { ...createDefaultProfile('Win64', 'Shipping'), id: 'p', createdAt: '', updatedAt: '' };
  let last: CookEvent | undefined;
  for await (const ev of cookExecutor({ profile, projectPath: 'C:\\P', projectName: 'PoF', ueVersion: '5.8', spawnFn: uat(stageDir) })) last = ev;
  return last!;
}

it('a cook that cannot start is named, and does not end the server', async () => {
  const profile = { ...createDefaultProfile('Win64', 'Shipping'), id: 'p', createdAt: '', updatedAt: '' };
  const spawnFn = () => {
    const c = Object.assign(new EventEmitter(), { stdout: Readable.from([]), stderr: null, exitCode: null });
    queueMicrotask(() => c.emit('error', new Error('spawn cmd.exe ENOENT')));
    return c as unknown as ChildProcess;
  };
  const events: CookEvent[] = [];
  for await (const ev of cookExecutor({ profile, projectPath: 'C:\\P', projectName: 'PoF', ueVersion: '5.8', spawnFn })) events.push(ev);
  expect(events.at(-1)).toMatchObject({ type: 'error', status: 'failed', message: expect.stringContaining('ENOENT') });
});

describe('a cook that exits 0', () => {
  it('fails when the stage folder it named is not there', async () => {
    const dir = join(tmpdir(), `pof-no-stage-${process.pid}`);
    expect(await cook(dir)).toMatchObject({ type: 'error', status: 'failed', message: expect.stringContaining(dir) });
  });

  it('fails when the stage folder is empty', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pof-stage-')); made.push(dir);
    mkdirSync(join(dir, 'Engine'));
    expect(await cook(dir)).toMatchObject({ type: 'error', status: 'failed' });
  });

  it('succeeds with the measured size when files were staged', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pof-stage-')); made.push(dir);
    writeFileSync(join(dir, 'PoF.exe'), 'abc');
    expect(await cook(dir)).toMatchObject({ type: 'done', sizeBytes: 3 });
  });
});
