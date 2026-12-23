/**
 * The owner's answer reaches the thread that asked, also when that thread is still working. No Claude CLI: a turn is
 * `startExecution` recorded, and it ends when the test sends its `result`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CLIExecutionEvent } from '@/lib/claude-terminal/cli-service';

type Spawned = { cwd: string; prompt: string; onEvent: (e: CLIExecutionEvent) => void };
const { spawned } = vi.hoisted(() => ({ spawned: [] as Spawned[] }));
vi.mock('@/lib/claude-terminal/cli-service', () => ({
  startExecution: vi.fn((cwd: string, prompt: string, _resume: unknown, onEvent: Spawned['onEvent']) => `exec-${spawned.push({ cwd, prompt, onEvent })}`),
  abortExecution: vi.fn(() => true), getExecution: vi.fn(() => undefined), subscribeToExecution: vi.fn(() => null),
}));
vi.mock('@/lib/studio/boardStore', () => ({ readBoard: vi.fn(() => null), restoreBeforeTurn: vi.fn(() => 0) }));

import { makeStudioFixture, uniqueSlug, type StudioFixture } from '@/__tests__/studio/threads/studioFixture';
import { continueStudioThread } from '@/lib/studio/board/answerHook';
import { startTurn, stopTurn, turnSettled } from '@/lib/studio/threadRunner';
import { createThread, readMessages, updateThread, type ThreadRow } from '@/lib/studio/threadStore';

let fx: StudioFixture;
beforeAll(() => { fx = makeStudioFixture(); });
afterAll(() => fx.restore());
beforeEach(() => { spawned.length = 0; });

async function readyThread(): Promise<ThreadRow> {
  const made = createThread('gtai', { slug: uniqueSlug('answer'), title: 'Asks a question' });
  if (!made.ok) throw new Error(made.error.reason);
  return made.data.prepared;
}
function ask(row: ThreadRow, n: number, question: string): string {
  const id = `studio-${row.slug}-${n}`;
  fs.writeFileSync(path.join(fx.decisions, 'asks', `${id}.json`), JSON.stringify({
    id, lane: `studio-${row.slug}`, question, asked: '2026-12-23T02:00:00Z',
    options: [{ key: 'a', label: 'Paper dolls', tradeoff: 'quick' }, { key: 'b', label: 'Oil paint', tradeoff: 'slow' }],
  }));
  return id;
}
const answer = (id: string, choice: string, note = '') => continueStudioThread('gtai', fx.decisions, { id, choice, note });
const turnNo = async (n: number): Promise<Spawned> => { await vi.waitFor(() => expect(spawned).toHaveLength(n), { timeout: 20_000 }); return spawned[n - 1]; };
const end = (s: Spawned) => s.onEvent({ type: 'result', data: { sessionId: 'sess-1' }, timestamp: Date.now() });
const lines = (row: ThreadRow, role: string) => readMessages(row.id).filter((m) => m.role === role).map((m) => m.text);

describe('the owner answers a Studio ask', () => {
  it('while the thread is still working: the answer waits, says so, and starts the next turn', async () => {
    const row = await readyThread();
    const id = ask(row, 1, 'Which style?');
    expect(startTurn('gtai', row.slug, 'Design the mage', { kind: 'owner' }).ok).toBe(true);
    const first = await turnNo(1);
    expect(answer(id, 'a')).toEqual({ ok: true, queued: true });
    // Changed before it was sent: only the last word goes out.
    expect(answer(id, 'b', 'thick strokes')).toEqual({ ok: true, queued: true });
    expect(lines(row, 'system').at(-1)).toMatch(/Oil paint.*sent when this turn ends/);
    end(first);
    const second = await turnNo(2);
    expect(second.prompt).toContain('The owner answered your question "Which style?": Oil paint. Their note: thick strokes');
    end(second);
    await turnSettled('gtai', row.slug);
    await new Promise((r) => setTimeout(r, 50));
    expect(spawned).toHaveLength(2);
  });

  it('two answers during one turn are two turns, one after the other', async () => {
    const row = await readyThread();
    const ids = [ask(row, 1, 'Which style?'), ask(row, 2, 'Which size?')];
    startTurn('gtai', row.slug, 'Design the mage', { kind: 'owner' });
    const first = await turnNo(1);
    for (const id of ids) expect(answer(id, 'a')).toMatchObject({ ok: true });
    end(first);
    const second = await turnNo(2);
    expect(second.prompt).toContain('Which style?');
    end(second);
    const third = await turnNo(3);
    expect(third.prompt).toContain('Which size?');
    end(third);
    await turnSettled('gtai', row.slug);
  });

  it('Stop also holds the answers that waited for the turn: nothing starts by itself', async () => {
    const row = await readyThread();
    const id = ask(row, 1, 'Which style?');
    startTurn('gtai', row.slug, 'Design the mage', { kind: 'owner' });
    await turnNo(1);
    expect(answer(id, 'a')).toEqual({ ok: true, queued: true });
    expect((await stopTurn('gtai', row.slug)).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(spawned).toHaveLength(1);
    expect(lines(row, 'system').at(-1)).toMatch(/Paper dolls.*was not sent to the session: you stopped the thread/);
    // The next answer is a new act of the owner and goes out at once.
    expect(answer(ask(row, 2, 'Which size?'), 'b')).toMatchObject({ ok: true, turn: 2 });
    end(await turnNo(2));
    await turnSettled('gtai', row.slug);
  });

  it('an answer the thread cannot take is reported and left as a line in the thread', async () => {
    const row = await readyThread();
    const id = ask(row, 1, 'Which style?');
    updateThread(row.id, { state: 'breached', reason: 'Fence breach: main moved' });
    expect(answer(id, 'a')).toMatchObject({ ok: false, reason: expect.stringMatching(/breached/) });
    expect(lines(row, 'system').at(-1)).toMatch(/Paper dolls.*was not sent to the session.*Fence breach/);
    expect(spawned).toHaveLength(0);
  });
});
