/**
 * Every record page a game's rooms open, against the door a thought goes through: the room and row id the directory
 * states are accepted, and the thought names that record. Seeded collections on the per-worker test database.
 */
import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// A database of its own: what is seeded here must not show up in another file's rooms.
vi.hoisted(() => {
  const tmp = process.env.TEMP ?? process.env.TMPDIR ?? '/tmp';
  process.env.POF_DB_PATH = `${tmp}/pof-test-record-walk-${process.pid}-${Date.now()}.db`;
  // It walks the real game's pages; a worktree has no game beside it (`vitest.config.ts`).
  if (process.env.POF_TEST_GAME) process.env.POF_GAME_ROOT_GTAI ??= process.env.POF_TEST_GAME;
});
vi.mock('@/lib/dispatch/runner', () => ({ startThought: () => ({ ok: false, error: 'not started in a test' }) }));

import { readHandOver } from '@/lib/dispatch/thoughtRecords';
import { floorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Index } from '@/lib/floor/read/l2';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setRecords } from '@/lib/game-status/records';
import { storeRecords } from '../floor/read/recordRows';

storeRecords();
beforeAll(() => {
  expect(setRecords('pof', { collection: 'walkboats', label: 'Walk boats', parts: ['Model'], by: 'test', records: [{ id: 'skiff', name: 'Skiff' }] })).toMatchObject({ ok: true });
  expect(setProduction('pof', {
    acts: [{ id: 'one', label: 'The first night' }], characters: [],
    inventory: [{ id: 'walk-crates', label: 'Walk crates', room: 'art', kind: 'props', items: [{ name: 'Lantern', state: 'todo' }] }],
  })).toMatchObject({ ok: true });
});

const GAMES = ['gtai', 'pof'];

describe('a thought from every record page', () => {
  it('is taken with the row the page opens from, for every kind but a decision', () => {
    const wrong: string[] = [];
    let enemiesThere = false;
    const kinds = new Set<string>();
    for (const id of GAMES) {
      const game = floorGame(id);
      if (!game.ok) throw new Error(game.error.error);
      // Enemies are read from the game's own folder, which a worktree or another computer may not have.
      if (id === 'gtai') enemiesThere = !!game.data.root && existsSync(game.data.root);
      for (const [room, rows] of Object.entries(buildL2Index(game.data))) {
        const listed = new Map((buildL1(game.data, room)?.rows ?? []).map((r) => [r.id, r.name]));
        const perKind = new Map<string, number>();
        for (const [rowId, pages] of Object.entries(rows)) {
          for (const p of pages) {
            if (p.kind === 'dimension' || (perKind.get(p.kind) ?? 0) >= 3) continue;
            perKind.set(p.kind, (perKind.get(p.kind) ?? 0) + 1);
            const r = readHandOver(id, { room, items: [{ id: rowId }], page: p });
            if (!r.ok) wrong.push(`${id} ${room} ${p.kind}:${p.key} (row ${rowId}): ${r.error}`);
            else if (r.data.items[0].id !== rowId || (listed.get(rowId) || rowId) !== r.data.items[0].name) wrong.push(`${id} ${room} ${p.kind}:${p.key}: named ${r.data.items[0].name}`);
            else kinds.add(p.kind);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
    process.stdout.write(`KINDS ${[...kinds].sort().join(' ')}\n`);
    expect([...kinds]).toEqual(expect.arrayContaining(['pipeline', 'table', 'quest', 'beat', 'asset', ...(enemiesThere ? ['enemy'] : [])]));
  });
});
