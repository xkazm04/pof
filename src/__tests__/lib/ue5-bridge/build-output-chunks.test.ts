/** The build log and its progress do not depend on where the output was cut into chunks. UBT is mocked. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';

vi.mock('@/lib/db', async () => {
  const Database = (await import('better-sqlite3')).default;
  const db = new Database(':memory:');
  return { getDb: () => db };
});
const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();
  return { ...actual, default: { ...actual }, spawn: spawnMock };
});

import { executeBuild } from '@/lib/ue5-bridge/build-pipeline';
import type { BuildRequest } from '@/types/ue5-bridge';

const REQUEST: BuildRequest = {
  projectPath: 'C:\\proj', targetName: 'PoF', ueVersion: '5.8', platform: 'Win64', configuration: 'Development', targetType: 'Editor',
};
type Proc = EventEmitter & { pid: number; stdout: EventEmitter; stderr: EventEmitter };
let proc: Proc;
beforeEach(() => {
  proc = Object.assign(new EventEmitter(), { pid: 7, stdout: new EventEmitter(), stderr: new EventEmitter() });
  spawnMock.mockReturnValue(proc);
});

describe('executeBuild output', () => {
  it('keeps a character cut in two and reports a progress line cut in two', async () => {
    const onProgress = vi.fn();
    const run = executeBuild(REQUEST, { buildId: 'b-chunk', onProgress });
    const bytes = Buffer.from('[3/42] Compile Höhle.cpp\n', 'utf8');
    const cut = bytes.indexOf(0xc3) + 1;
    proc.stdout.emit('data', bytes.subarray(0, 2));
    proc.stdout.emit('data', bytes.subarray(2, cut));
    proc.stdout.emit('data', bytes.subarray(cut));
    proc.emit('close', 0);
    expect((await run).output).toBe('[3/42] Compile Höhle.cpp\n');
    expect(onProgress.mock.calls).toEqual([['[3/42] Compile Höhle.cpp', 7]]);
  });

  it('an error line is not mixed with the other stream, and a last line without a break is kept', async () => {
    const run = executeBuild(REQUEST, { buildId: 'b-mixed' });
    proc.stdout.emit('data', Buffer.from('C:\\p\\Source\\A.cpp(12): error C2'));
    proc.stderr.emit('data', Buffer.from('note from another tool\n'));
    proc.stdout.emit('data', Buffer.from("065: 'UFoo': undeclared identifier"));
    proc.emit('close', 6);
    const result = await run;
    expect(result.diagnostics).toMatchObject([{ severity: 'error', code: 'C2065', line: 12 }]);
    expect(result.errorCount).toBe(1);
  });
});
