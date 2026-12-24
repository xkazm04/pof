/** A room of a game's own list sends how far each step is, names and pictures, and never more than its caps. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-contents-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { pofGameDir } from '@/lib/floor/read/places';
import { OWN_RECORDS_SENT, OWN_SHOTS_SENT } from '@/lib/floor/model/l0';
import { FloorL0Schema } from '@/lib/floor/types';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'tin-harbour', ROOT = path.join(TMP, 'games', G);
const put = (root: string, rel: string) => { const at = path.join(root, rel); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, 'x'); };
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const contents = (id: string) => { const a = FloorL0Schema.parse(buildL0(read())).areas.find((x) => x.id === id); if (!a?.contents) throw new Error(`no contents ${id}`); return a.contents; };
const ok = (r: { ok: boolean }) => expect(r).toMatchObject({ ok: true });

beforeAll(() => {
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Tin Harbour', engine: { kind: 'godot' } }));
  ok(registerGame(ROOT));
  for (let i = 0; i < 100; i++) put(ROOT, `art/c${i}.png`);
  put(pofGameDir(G), 'concepts/first.png');
  ok(setRecords(G, {
    collection: 'crates', label: 'Crates', parts: ['Model', 'Sound'], by: 'agent',
    records: Array.from({ length: 100 }, (_, i) => ({
      id: `c${i}`, name: `Crate ${i}`, image: i === 0 ? 'concepts/first.png' : `art/c${i}.png`,
      parts: { Model: { state: i < 40 ? 'done' as const : i < 60 ? 'partial' as const : 'todo' as const }, ...(i < 10 ? { Sound: { state: 'na' as const } } : {}) },
    })),
  }));
  ok(setRecords(G, { collection: 'tides', label: 'Tides', records: [{ id: 'neap', name: 'Neap' }, { id: 'spring', name: 'Spring' }], by: 'agent' }));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('a room of a list', () => {
  it('counts each step over every record, reported done apart from done, and names only the first ones', () => {
    const c = contents('crates');
    expect(c.total).toBe(100);
    expect(c.steps).toEqual([
      { label: 'Model', done: 0, reported: 40, partial: 20, missing: 40, na: 0 },
      { label: 'Sound', done: 0, reported: 0, partial: 0, missing: 0, na: 10 },
    ]);
    expect(c.records).toHaveLength(OWN_RECORDS_SENT);
    expect(c.records[0]).toEqual({ name: 'Crate 0', state: 'reported' });
    expect(c.records[50]).toEqual({ name: 'Crate 50', state: 'partial' });
  });

  it('sends a few pictures, says which are kept by Poof, and counts the records that name one', () => {
    const c = contents('crates');
    expect(c.shots).toHaveLength(OWN_SHOTS_SENT);
    expect(c.shots[0]).toEqual({ name: 'Crate 0', path: 'concepts/first.png', poof: true });
    expect(c.shots[1]).toEqual({ name: 'Crate 1', path: 'art/c1.png' });
    expect(c.pictured).toBe(100);
  });

  it('leaves a record nobody graded without a state', () => {
    expect(contents('tides')).toMatchObject({ total: 2, steps: [], records: [{ name: 'Neap' }, { name: 'Spring' }], shots: [], pictured: 0 });
  });
});
