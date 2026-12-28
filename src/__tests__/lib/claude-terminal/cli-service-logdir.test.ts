import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as path from 'path';
import { makeTempDir, waitForQuiet } from '@/__tests__/helpers/temp-dirs';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('@/lib/cli-spend-db', () => ({ recordSpend: vi.fn() }));
vi.mock('@/lib/process-tree-kill', () => ({ killProcessTree: vi.fn() }));
vi.mock('child_process', () => {
  const spawnFn = (...a: unknown[]) => spawn(...a);
  return { spawn: spawnFn, default: { spawn: spawnFn } };
});

function fakeProc() {
  const proc = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; stdin: { write: () => void; end: () => void; on: () => void }; killed: boolean; pid: number };
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.stdin = { write: vi.fn(), end: vi.fn(), on: vi.fn() };
  proc.killed = false;
  proc.pid = 4243;
  return proc;
}

import { startExecution, getExecution, type CLIExecutionEvent } from '@/lib/claude-terminal/cli-service';

const TMP = makeTempDir('pof-logdir-');
afterAll(async () => { await waitForQuiet(TMP); });

describe('startExecution — logDir / mcpConfigPath (Studio, additive)', () => {
  beforeEach(() => { spawn.mockReset(); spawn.mockImplementation(() => fakeProc()); });

  it('with logDir, a missing cwd is an ERROR event: nothing spawns and the cwd is NOT created', () => {
    const cwd = path.join(TMP, 'no-such-worktree');
    const logDir = path.join(TMP, 'logs-a');
    const events: CLIExecutionEvent[] = [];
    const id = startExecution(cwd, 'p', undefined, (e) => events.push(e), { logDir });
    expect(spawn).not.toHaveBeenCalled();
    expect(fs.existsSync(cwd)).toBe(false);
    expect(events.map((e) => e.type)).toEqual(['error']);
    expect(String(events[0].data.message)).toContain('does not exist');
    expect(getExecution(id)?.status).toBe('error');
  });

  it('with logDir, the terminal log lands there and never in <cwd>/.claude/logs', () => {
    const cwd = makeTempDir('pof-logdir-cwd-');
    const logDir = path.join(TMP, 'logs-b');
    const id = startExecution(cwd, 'p', undefined, undefined, { logDir, mcpConfigPath: 'C:/cfg/mcp.json' });
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(getExecution(id)?.logFilePath?.startsWith(logDir)).toBe(true);
    expect(fs.existsSync(path.join(cwd, '.claude'))).toBe(false);
    const args = spawn.mock.calls[0][1] as string[];
    expect(args.slice(-3)).toEqual(['--mcp-config', 'C:/cfg/mcp.json', '--strict-mcp-config']);
  });

  it('the session gets no key that bills an account and no mark of a session around Poof, and keeps what a game\'s tools read', () => {
    const gone = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT'], kept = ['POF_OPERATOR_TOKEN', 'LEONARDO_API_KEY'];
    for (const n of [...gone, ...kept]) vi.stubEnv(n, 'set');
    try {
      startExecution(TMP, 'p', undefined, undefined, { logDir: path.join(TMP, 'logs-env') });
    } finally { vi.unstubAllEnvs(); }
    const { env } = spawn.mock.calls[0][2] as { env: Record<string, string> };
    expect([...gone, ...kept].filter((n) => n in env)).toEqual(kept);
    expect(env.PATH ?? env.Path).toBeTruthy();
    expect(env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS).toBe('0');
  });

  it('without logDir, the long-standing behaviour holds: a missing cwd is created and the log is under it', () => {
    const cwd = path.join(TMP, 'fresh-project');
    const id = startExecution(cwd, 'p');
    expect(fs.existsSync(cwd)).toBe(true);
    expect(getExecution(id)?.logFilePath?.startsWith(path.join(cwd, '.claude', 'logs'))).toBe(true);
    expect(spawn).toHaveBeenCalledTimes(1);
  });

  it.runIf(process.platform === 'win32')('win32: a resume id carrying a cmd metacharacter is refused before spawn', () => {
    const cwd = makeTempDir('pof-logdir-q-');
    const events: CLIExecutionEvent[] = [];
    startExecution(cwd, 'p', 'abc&calc', (e) => events.push(e), { logDir: path.join(TMP, 'logs-c') });
    expect(spawn).not.toHaveBeenCalled();
    expect(events[0]?.type).toBe('error');
    expect(String(events[0]?.data.message)).toContain('metacharacter');
  });

  it.runIf(process.platform === 'win32')('win32: an MCP config path with a space is passed quoted', () => {
    const cwd = makeTempDir('pof-logdir-s-');
    startExecution(cwd, 'p', undefined, undefined, { logDir: path.join(TMP, 'logs-d'), mcpConfigPath: 'C:\\Users\\Jane Doe\\mcp.json' });
    const args = spawn.mock.calls[0][1] as string[];
    expect(args).toContain('"C:\\Users\\Jane Doe\\mcp.json"');
  });
});
