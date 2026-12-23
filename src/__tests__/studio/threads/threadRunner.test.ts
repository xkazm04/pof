import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { CLIExecutionEvent } from '@/lib/claude-terminal/cli-service';

// No real Claude CLI: startExecution records its call and hands the test the event sink.
type Spawned = { cwd: string; prompt: string; resume?: string; onEvent: (e: CLIExecutionEvent) => void; options: Record<string, unknown>; id: string };
const { spawned, startExecution, abortExecution, getExecution, restoreBeforeTurn, readBoard } = vi.hoisted(() => {
  const spawned: Spawned[] = [];
  return {
    spawned,
    startExecution: vi.fn((cwd: string, prompt: string, resume: string | undefined, onEvent: (e: unknown) => void, options: Record<string, unknown>) => {
      const id = `exec-test-${spawned.length + 1}`;
      spawned.push({ cwd, prompt, resume, onEvent: onEvent as Spawned['onEvent'], options, id });
      return id;
    }),
    abortExecution: vi.fn(() => true),
    getExecution: vi.fn(() => undefined),
    restoreBeforeTurn: vi.fn(() => 0),
    readBoard: vi.fn((gameId: string, slug: string) => ({
      gameId, slug, readAt: '', ops: [],
      cards: [{ id: 'card-a', view: 'lanes', params: {}, title: 'Lanes', span: 6, order: 0, pinned: false, highlighted: false, createdAt: '' }],
    })),
  };
});
vi.mock('@/lib/claude-terminal/cli-service', () => ({
  startExecution, abortExecution, getExecution, subscribeToExecution: vi.fn(() => null),
}));
// The real fence, with a door for a snapshot the test holds back.
vi.mock('@/lib/studio/fence', async (original) => {
  const real = await original<typeof import('@/lib/studio/fence')>();
  return { ...real, snapshotFence: vi.fn(real.snapshotFence) };
});
vi.mock('@/lib/studio/boardStore', () => ({ readBoard, restoreBeforeTurn, applyOwnerControl: vi.fn() }));

import { makeStudioFixture, uniqueSlug, type StudioFixture } from '@/__tests__/studio/threads/studioFixture';
import { snapshotFence, type FenceSnapshot } from '@/lib/studio/fence';
import { err, type Result } from '@/types/result';
import { clearBreach, startTurn, stopTurn, turnSettled } from '@/lib/studio/threadRunner';
import { createThread, ensureInboxThread, getThreadRow, readMessages, toThreadView, updateThread, type ThreadRow } from '@/lib/studio/threadStore';
import { subscribeStudio } from '@/lib/studio/studioEvents';
import type { StudioEvent } from '@/lib/studio/studioTypes';

let fx: StudioFixture;
beforeAll(() => { fx = makeStudioFixture(); });
afterAll(() => fx.restore());
beforeEach(() => { startExecution.mockClear(); abortExecution.mockClear(); restoreBeforeTurn.mockReset(); restoreBeforeTurn.mockReturnValue(0); });

async function readyThread(stem: string): Promise<ThreadRow> {
  const made = createThread('gtai', { slug: uniqueSlug(stem), title: `Thread ${stem}` });
  if (!made.ok) throw new Error(made.error.reason);
  const row = await made.data.prepared;
  if (row.state !== 'idle') throw new Error(`not idle: ${row.reason}`);
  return row;
}

/** Wait until the background turn has spawned (fence snapshot is async). */
async function spawnedFor(row: ThreadRow): Promise<Spawned> {
  for (let i = 0; i < 400; i++) {
    const s = spawned.find((x) => x.cwd === row.worktree && !('taken' in x));
    if (s) { Object.assign(s, { taken: true }); return s; }
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('the turn never spawned');
}

const ev = (type: CLIExecutionEvent['type'], data: Record<string, unknown>): CLIExecutionEvent => ({ type, data, timestamp: Date.now() });

describe('startTurn', () => {
  it('takes the lock synchronously: a second call is refused before any await', async () => {
    const row = await readyThread('lock');
    const a = startTurn('gtai', row.slug, 'first', { kind: 'owner' });
    const b = startTurn('gtai', row.slug, 'second', { kind: 'owner' });
    expect(a).toEqual({ ok: true, data: { turn: 1 } });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.error).toContain('already running');
    expect(getThreadRow('gtai', row.slug)?.state).toBe('running');
    const s = await spawnedFor(row);
    s.onEvent(ev('result', { sessionId: 'sess-1', isError: false }));
    await turnSettled('gtai', row.slug);
    expect(getThreadRow('gtai', row.slug)?.state).toBe('idle');
  });

  it('refuses the inbox: it has no workspace', () => {
    ensureInboxThread('gtai');
    const r = startTurn('gtai', 'inbox', 'hi', { kind: 'owner' });
    expect(r).toEqual({ ok: false, error: 'the inbox has no workspace; start a thread' });
  });

  it('caps running turns per game at STUDIO_MAX_RUNNING (a third is refused, not queued)', async () => {
    const [a, b, c] = [await readyThread('cap-a'), await readyThread('cap-b'), await readyThread('cap-c')];
    expect(startTurn('gtai', a.slug, 'go', { kind: 'owner' }).ok).toBe(true);
    expect(startTurn('gtai', b.slug, 'go', { kind: 'owner' }).ok).toBe(true);
    const third = startTurn('gtai', c.slug, 'go', { kind: 'owner' });
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.error).toContain('at most 2');
    expect(getThreadRow('gtai', c.slug)?.state).toBe('idle');
    for (const row of [a, b]) {
      const s = await spawnedFor(row);
      s.onEvent(ev('result', { sessionId: 's', isError: false }));
      await turnSettled('gtai', row.slug);
    }
    expect(startTurn('gtai', c.slug, 'now', { kind: 'owner' }).ok).toBe(true);
    const s = await spawnedFor(c);
    s.onEvent(ev('error', { message: 'boom' }));
    await turnSettled('gtai', c.slug);
    expect(readMessages(c.id).map((m) => m.text)).toContain('The turn ended with an error: boom');
  });

  it('first turn: brief + Studio MCP config + Studio logDir + attribution; streams deltas/tools; persists the reply and session', async () => {
    const row = await readyThread('stream');
    const seen: StudioEvent[] = [];
    const off = subscribeStudio('gtai', row.slug, 0, (e) => seen.push(e));
    expect(startTurn('gtai', row.slug, 'Make the hub brighter', { kind: 'owner' }).ok).toBe(true);
    const s = await spawnedFor(row);
    expect(s.resume).toBeUndefined();
    expect(s.prompt).toContain('# PoF Studio');
    expect(s.prompt).toContain('`night-page` "Night page": night (');
    expect(s.prompt).toContain('`figure-in-caption`');
    expect(s.prompt).toContain(`branch \`studio/${row.slug}\``);
    expect(s.prompt.endsWith('Make the hub brighter')).toBe(true);
    expect(s.options.mcpConfigPath).toBe(path.join(fx.studioDir, 'mcp.json'));
    expect(fs.existsSync(String(s.options.mcpConfigPath))).toBe(true);
    expect(s.options.logDir).toBe(path.join(fx.studioDir, 'logs'));
    expect(s.options.attribution).toEqual({ taskType: 'studio-turn', taskLabel: row.title, sessionKey: `gtai/${row.slug}` });

    s.onEvent(ev('init', { sessionId: 'sess-42' }));
    s.onEvent(ev('text', { content: 'Looking.' }));
    s.onEvent(ev('tool_use', { id: 't1', name: 'mcp__pof-mcp__pof_studio_show', input: {} }));
    s.onEvent(ev('tool_result', { toolUseId: 't1', content: 'ok' }));
    s.onEvent(ev('tool_use', { id: 't2', name: 'mcp__pof-mcp__pof_studio_board', input: {} }));
    s.onEvent(ev('text', { content: 'Placed the lanes.' }));
    s.onEvent(ev('result', { sessionId: 'sess-42', isError: false }));
    await turnSettled('gtai', row.slug);
    off();

    const after = getThreadRow('gtai', row.slug)!;
    expect(after.state).toBe('idle');
    expect(after.claudeSessionId).toBe('sess-42');
    expect(after.executionId).toBeUndefined();
    const msgs = readMessages(row.id);
    expect(msgs.map((m) => m.role)).toEqual(['system', 'owner', 'assistant']);
    expect(msgs[2].text).toBe('Looking.\n\nPlaced the lanes.');
    const deltas = seen.filter((e) => e.type === 'delta').map((e) => (e.type === 'delta' ? e.text : ''));
    expect(deltas).toEqual(['Looking.', 'Looking.\n\nPlaced the lanes.']);
    const tools = seen.filter((e) => e.type === 'tool').map((e) => (e.type === 'tool' ? `${e.name}:${e.status}` : ''));
    expect(tools).toEqual([
      'mcp__pof-mcp__pof_studio_show:started', 'mcp__pof-mcp__pof_studio_show:done',
      'mcp__pof-mcp__pof_studio_board:started', 'mcp__pof-mcp__pof_studio_board:error',
    ]);

    // Turn two resumes the session and sends only the owner's text plus the board line.
    expect(startTurn('gtai', row.slug, 'Now the night page', { kind: 'owner' })).toEqual({ ok: true, data: { turn: 2 } });
    const s2 = await spawnedFor(row);
    expect(s2.resume).toBe('sess-42');
    expect(s2.prompt).toBe('Now the night page\n\nBoard: card-a lanes.');
    s2.onEvent(ev('result', { sessionId: 'sess-42', isError: false }));
    await turnSettled('gtai', row.slug);
  });

  it('an answer turn reads as the owner\'s answer to the ask', async () => {
    const row = await readyThread('answer');
    updateThread(row.id, { claudeSessionId: 'sess-a' });
    expect(startTurn('gtai', row.slug, 'Question: which hue? Chosen: warm.', { kind: 'answer', askId: 'studio-x-1', choice: 'b', note: '' }).ok).toBe(true);
    const s = await spawnedFor(row);
    expect(s.prompt.startsWith('The owner answered your ask studio-x-1: option b.\n\nQuestion: which hue? Chosen: warm.')).toBe(true);
    s.onEvent(ev('result', { isError: false }));
    await turnSettled('gtai', row.slug);
  });

  it('an interrupted thread (stored running, execution lost) may start again', async () => {
    const row = await readyThread('resume');
    const r = updateThread(row.id, { state: 'running', executionId: 'exec-gone', turn: 3 });
    expect(toThreadView(r).state).toBe('interrupted');
    expect(startTurn('gtai', row.slug, 'carry on', { kind: 'owner' })).toEqual({ ok: true, data: { turn: 4 } });
    const s = await spawnedFor(row);
    s.onEvent(ev('result', { isError: false }));
    await turnSettled('gtai', row.slug);
    expect(getThreadRow('gtai', row.slug)?.state).toBe('idle');
  });
});

describe('fence after the turn', () => {
  it('a change to the game\'s main checkout during the turn breaches the thread; the owner clears it', async () => {
    const row = await readyThread('breach');
    expect(startTurn('gtai', row.slug, 'edit things', { kind: 'owner' }).ok).toBe(true);
    const s = await spawnedFor(row);
    fs.writeFileSync(path.join(fx.gtai, `escaped-${row.slug}.txt`), 'outside the fence');
    s.onEvent(ev('result', { isError: false }));
    await turnSettled('gtai', row.slug);
    fs.rmSync(path.join(fx.gtai, `escaped-${row.slug}.txt`));
    const after = getThreadRow('gtai', row.slug)!;
    expect(after.state).toBe('breached');
    expect(after.reason).toContain(`escaped-${row.slug}.txt`);
    expect(readMessages(row.id).at(-1)?.text).toContain('Fence breach');
    const refused = startTurn('gtai', row.slug, 'again', { kind: 'owner' });
    expect(refused.ok).toBe(false);
    const cleared = clearBreach('gtai', row.slug);
    expect(cleared.ok && cleared.data.state).toBe('idle');
  });

  it('a worktree moved off its branch during the turn is a breach', async () => {
    const row = await readyThread('branch');
    expect(startTurn('gtai', row.slug, 'go', { kind: 'owner' }).ok).toBe(true);
    const s = await spawnedFor(row);
    fx.git(row.worktree!, 'checkout', '-q', '-b', `side-${row.slug}`);
    s.onEvent(ev('result', { isError: false }));
    await turnSettled('gtai', row.slug);
    expect(getThreadRow('gtai', row.slug)?.reason).toContain(`side-${row.slug}`);
  });
});

describe('stop', () => {
  it('aborts the execution, restores the board to before the turn, and says how many changes rolled back', async () => {
    const row = await readyThread('stop');
    expect(startTurn('gtai', row.slug, 'go', { kind: 'owner' }).ok).toBe(true);
    const s = await spawnedFor(row);
    // The execution id lands on the row once the spawn returned.
    await new Promise((r) => setTimeout(r, 0));
    restoreBeforeTurn.mockReturnValue(2);
    s.onEvent(ev('text', { content: 'half done' }));
    const r = await stopTurn('gtai', row.slug);
    expect(r).toEqual({ ok: true, data: { rolledBack: 2 } });
    expect(abortExecution).toHaveBeenCalledWith(s.id);
    expect(restoreBeforeTurn).toHaveBeenCalledWith(row.id, 1);
    // The abort's own error event arrives after the stop: ignored.
    s.onEvent(ev('error', { message: 'Process exited with code 1' }));
    const texts = readMessages(row.id).map((m) => m.text);
    expect(texts).toContain('Stopped. Rolled back 2 board changes.');
    expect(texts).toContain('half done');
    expect(texts.some((t) => t.includes('code 1'))).toBe(false);
    expect(getThreadRow('gtai', row.slug)?.state).toBe('idle');
  });

  it('a turn stopped before it began leaves the next turn its lock when its own snapshot fails late', async () => {
    const row = await readyThread('stop-late');
    let late: (r: Result<FenceSnapshot, string>) => void = () => {};
    vi.mocked(snapshotFence).mockImplementationOnce(() => new Promise((r) => { late = r; }));
    expect(startTurn('gtai', row.slug, 'first', { kind: 'owner' }).ok).toBe(true);
    expect((await stopTurn('gtai', row.slug)).ok).toBe(true);
    expect(startTurn('gtai', row.slug, 'second', { kind: 'owner' }).ok).toBe(true);
    const s = await spawnedFor(row);
    late(err('git status timed out'));
    await new Promise((r) => setTimeout(r, 20));
    expect(startTurn('gtai', row.slug, 'third', { kind: 'owner' }).ok).toBe(false);
    expect(getThreadRow('gtai', row.slug)?.state).toBe('running');
    s.onEvent(ev('result', { isError: false }));
    await turnSettled('gtai', row.slug);
  });

  it('nothing rolled back reads "Stopped. Nothing changed."; stopping with no turn is refused', async () => {
    const row = await readyThread('stop0');
    expect((await stopTurn('gtai', row.slug)).ok).toBe(false);
    expect(startTurn('gtai', row.slug, 'go', { kind: 'owner' }).ok).toBe(true);
    await spawnedFor(row);
    await stopTurn('gtai', row.slug);
    expect(readMessages(row.id).at(-1)?.text).toBe('Stopped. Nothing changed.');
  });
});
