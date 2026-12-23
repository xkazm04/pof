/**
 * A room and what leads to it say the same: a character has the picture Browse shows for it, a picture that is gone is explained in the same words on the plan and in the room, and none of
 * the sentences a reader meets holds a table, a field or a file name.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildDirectory } from '@/lib/floor/read/l2/directory';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { internalWords } from '@/lib/floor/read/internalWords';
import type { FloorGame } from '@/lib/floor/read/game';
import { FloorL1Schema, type FloorL1 } from '@/lib/floor/types';
import { setProduction } from '@/lib/game-status/productionWrites';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setMeta, writeDecision } from '@/lib/game-status/writes';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';

vi.mock('@/lib/floor/read/l2/assetPictures', async (orig) => ({
  ...(await orig<typeof import('@/lib/floor/read/l2/assetPictures')>()),
  keptCopy: (_: unknown, named: string) => (named === 'art/ines.webp' ? { path: 'explore/a/ines.webp', name: 'ines', kept: true, at: '2026-12-20' } : undefined),
}));

const G = 'lanternfall';
const NOW = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
const o = () => ({ db, now: NOW });
const written = (r: { ok: boolean; error?: unknown }) => { if (!r.ok) throw new Error(String(r.error)); };
beforeEach(() => {
  db = new Database(':memory:');
  written(setMeta(G, { pitch: 'A lantern-lit mystery', engine: 'web' }, o()));
  written(writeDecision(G, { dimension: 'systems.economy', action: 'propose', proposal: 'Coins from chests.' }, o()));
  written(setProduction(G, {
    acts: [], inventory: [],
    characters: [{ id: 'ines', name: 'Ines', acts: [], facets: {}, image: { path: 'art/ines.webp' } }, { id: 'odo', name: 'Odo', acts: [], facets: {}, image: { path: 'art/odo.webp' } }],
    economy: [{ id: 'eco-coins', name: 'Coins', kind: 'currency', state: 'partial', decision: 'systems.economy', quote: 'Coins', source: 'the decision' }],
    achievements: { source: 'The achievements list', basis: { icon: 'real: a brief', conditions: 'real: a trigger', implemented: 'real: wired' }, items: [{ id: 'A1', name: 'First', stages: { icon: 'done', conditions: 'done', implemented: 'done' }, image: { path: 'art/ines.webp' } }] },
  }, o()));
  db.exec(`CREATE TABLE voice_lines (gameId TEXT, questId TEXT, lineId TEXT, speaker TEXT, text TEXT, lineClass TEXT, beatId TEXT, beatTitle TEXT, questOrder INTEGER, lineOrder INTEGER, present INTEGER NOT NULL DEFAULT 1);
    INSERT INTO voice_lines VALUES ('${G}', 'q1', 'l1', 'ines', 'Hello.', 'story', 'b1', 'Wake', 0, 0, 1);`);
});
afterEach(() => { db.close(); });
const game = (): FloorGame => ({
  id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE },
  root: 'Z:/no/such/folder', snapshot: buildSnapshot(G, NOW, { db }), db, now: NOW, dataIds: [G],
});
const room = (id: string): FloorL1 => FloorL1Schema.parse(buildL1(game(), id));

it('a character whose picture left the game shows the kept copy Browse shows, and the room says so', () => {
  const c = room('characters');
  expect(c.rows.map((r) => r.image)).toEqual(['explore/a/ines.webp', undefined]);
  expect(c.rows[0].imageFrom).toMatch(/copy Poof kept/);
  expect(buildDirectory(game()).rows.characters.find(([id]) => id === 'ines')?.[2]).toBe('explore/a/ines.webp');
  expect(c.note).toMatch(/^2 of 2 picture files are gone from the game folder, 1 shown from Poof/);
  expect(room('achievements').rows[0].image).toBe('explore/a/ines.webp');
});

it('the plan says it in the room\u2019s words, without a file name', () => {
  const note = buildL0(game()).areas.find((a) => a.id === 'characters')?.note;
  expect(note).toBe('2 of 2 picture files are gone from the game folder');
  expect(room('characters').note?.startsWith(String(note))).toBe(true);
});

it('what the room says about itself holds no code name', () => {
  for (const id of ['economy', 'achievements', 'dialogue', 'characters']) {
    const c = room(id);
    const said = [c.source, c.note, c.derivedNote, ...c.facets.map((f) => f.source)].filter((x): x is string => typeof x === 'string');
    expect(said.flatMap((t) => [...internalWords(t), ...(/snapshot|\(owner,/.exec(t) ?? [])]), id).toEqual([]);
  }
});
