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
import { recordOwnerAction, writeDecision } from '@/lib/game-status/writes';

afterEach(() => {
  cleanup();
  hallMemory.forget();
  vi.unstubAllGlobals();
});

it('does not record a replacement when the owner confirms the 4,000-character draft they read', async () => {
  const db = new Database(':memory:');
  const gameId = 'gtai';
  const dimension = 'vision.feeling';
  const now = new Date('2026-12-29T10:00:00Z');
  const opts = { db, now };
  const draft = 'The player should feel safe enough to explore without a map. '
    .repeat(80).slice(0, 3999) + '.';
  const replacement = 'The player should feel lost until they find a map.';
  try {
    ensureStatusTables(db);
    const propose = (proposal: string, at: Date) => writeDecision(
      gameId, { action: 'propose', dimension, proposal }, { db, now: at },
    );
    expect(propose(draft, now).ok).toBe(true);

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
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/status/gate')) return Response.json({ success: true, data: { token: 'test-token' } });
      if (url.endsWith('/status/actions') && init?.method === 'POST') {
        const result = recordOwnerAction(gameId, JSON.parse(String(init.body)), {
          db, now: new Date('2026-12-29T10:02:00Z'),
        });
        return result.ok
          ? Response.json({ success: true, data: result.data })
          : Response.json({ success: false, error: result.error }, { status: result.status });
      }
      throw new Error('Unexpected request: ' + url);
    }));

    render(<HallApp source={source} gameId={gameId}
      item={{ kind: 'decision', id: gameId + ':' + dimension }}
      onSelect={vi.fn()} onExit={vi.fn()} onOpen={vi.fn()} />);
    const confirm = await screen.findByTestId('hall-confirm');
    expect(document.querySelector('article')?.textContent).toContain(draft);

    // The agent replaces the proposal in storage while the page is still showing the original.
    expect(propose(replacement, new Date('2026-12-29T10:01:00Z')).ok).toBe(true);
    await act(async () => { fireEvent.click(confirm); });

    const { state, proposal, answer } = snapshot().dimensions[dimension];
    expect({ state, proposal, answer }).toEqual({ state: 'proposed', proposal: replacement, answer: undefined });
  } finally {
    cleanup();
    db.close();
  }
});
