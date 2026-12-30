import Database from 'better-sqlite3';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import HallApp from '@/components/floor/hall/HallApp';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { buildHall } from '@/lib/floor/read/hall';
import { floorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { listInbox, recordOwnerAction, writeDecision } from '@/lib/game-status/writes';

afterEach(() => {
  cleanup();
  hallMemory.forget();
  vi.unstubAllGlobals();
});

const fullDraft = 'The player should feel safe enough to explore without a map. '
  .repeat(80).slice(0, 3999) + '.';

it.each([
  { title: 'records the unchanged draft', replacement: fullDraft, state: 'confirmed', answer: fullDraft },
  { title: 'leaves a shorter replacement proposed', replacement: 'The player should feel lost until they find a map.', state: 'proposed' },
  { title: 'leaves a replacement with the same first 3,999 characters proposed', replacement: fullDraft.slice(0, -1) + '!', state: 'proposed' },
  { title: 'leaves a withdrawn draft open', replacement: undefined, state: 'open' },
])('confirming a viewed 4,000-character draft $title', async ({ replacement, state, answer }) => {
  const db = new Database(':memory:');
  const gameId = 'gtai';
  const dimension = 'vision.feeling';
  const now = new Date('2026-12-29T10:00:00Z');
  const opts = { db, now };
  try {
    ensureStatusTables(db);
    const propose = (proposal: string, at: Date) => writeDecision(
      gameId, { action: 'propose', dimension, proposal }, { db, now: at },
    );
    expect(propose(fullDraft, now).ok).toBe(true);

    const snapshot = () => buildSnapshot(gameId, now, { db });
    const source: FloorSource = {
      ...fixtureSource,
      hall: async () => {
        const game = floorGame(gameId, { ...opts, root: null, snapshot: snapshot() });
        if (!game.ok) return { ok: false, error: game.error.error };
        const data = buildHall(game.data, {
          demo: false,
          lanes: (id) => ({ gameId: id, readAt: '', configured: false, reason: 'none', roots: [] }),
        });
        return { ok: true, data };
      },
    };
    const submitAction = vi.fn((body: Parameters<typeof recordOwnerAction>[1]) => {
      const result = recordOwnerAction(gameId, body, {
        db, now: new Date('2026-12-29T10:02:00Z'),
      });
      return result.ok
        ? Response.json({ success: true, data: result.data })
        : Response.json({ success: false, error: result.error }, { status: result.status });
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/status/gate')) return Response.json({ success: true, data: { token: 'test-token' } });
      if (url.endsWith('/status/actions') && init?.method === 'POST') {
        return submitAction(JSON.parse(String(init.body)));
      }
      throw new Error('Unexpected request: ' + url);
    }));

    render(<HallApp source={source} gameId={gameId}
      item={{ kind: 'decision', id: gameId + ':' + dimension }}
      onSelect={vi.fn()} onExit={vi.fn()} onOpen={vi.fn()} />);
    const confirm = await screen.findByTestId('hall-confirm');
    expect(document.querySelector('article')?.textContent).toContain(fullDraft);

    const changedAt = new Date('2026-12-29T10:01:00Z');
    if (replacement === undefined) {
      expect(writeDecision(gameId, { action: 'reopen', dimension }, { db, now: changedAt }).ok).toBe(true);
    } else if (replacement !== fullDraft) {
      expect(propose(replacement, changedAt).ok).toBe(true);
    }
    await act(async () => { fireEvent.click(confirm); });
    expect(submitAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      kind: 'move', dimension, value: 'confirmed', draft: fullDraft,
    }));
    expect(submitAction.mock.results[0]?.value?.status).toBe(state === 'confirmed' ? 200 : 409);

    const result = snapshot()?.dimensions[dimension];
    expect(result?.state).toBe(state);
    expect(result?.proposal).toBe(state === 'proposed' ? replacement : undefined);
    expect(result?.answer).toBe(answer);
    expect(listInbox(gameId, 'pending', { db })).toHaveLength(state === 'confirmed' ? 1 : 0);
  } finally {
    cleanup();
    db.close();
  }
});
