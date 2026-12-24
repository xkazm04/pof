/** A link from a game's own record to a record of any room with a page is followed, both ways; one to nowhere is named. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-links-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { LINKS_MAX } from '@/lib/floor/read/l2/linked';
import { FloorL2Schema } from '@/lib/floor/types';
import { setRecords } from '@/lib/floor/read/recordsAnswer';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setProduction } from '@/lib/game-status/productionWrites';
import { importAssets, setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'moss-keep', ROOT = path.join(TMP, 'games', G);
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const item = (kind: string, key: string) => FloorL2Schema.parse(buildL2Page(read(), kind, key)).item as unknown as {
  links?: { kind: string; key: string; desc: string }[]; linksCut?: number; linksLost?: { name: string; why?: string }[];
};
const ok = <T extends { ok: boolean }>(r: T): T => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
let answer: unknown;

beforeAll(() => {
  fs.mkdirSync(path.join(ROOT, 'Assets/Art'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'Assets/Art/keep.png'), 'x');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Moss Keep', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A keep.' }));
  ok(importAssets(G, [{ id: 'Assets/Art/keep.png', name: 'Keep' }]));
  ok(setProduction(G, {
    characters: [{ id: 'warden', name: 'The Warden', acts: ['a1'], facets: {} }],
    acts: [{ id: 'a1', label: 'Act one', beats: [{ label: 'Arrive', state: 'todo' }] }],
    inventory: [{ id: 'props', room: 'art', kind: 'props', label: 'Props', items: [{ name: 'Rusty Lantern', state: 'todo' }] }],
    achievements: { source: 'docs/a.md', basis: { icon: 'x', conditions: 'x', implemented: 'x' }, items: [{ id: 'first-light', name: 'First light', stages: { icon: 'todo', conditions: 'todo', implemented: 'todo' } }] },
  }));
  const r = ok(setRecords(G, {
    collection: 'keys', label: 'Keys', by: 'agent', records: [{
      id: 'brass', name: 'Brass key', links: [
        { collection: 'characters', id: 'warden', why: 'He carries it' }, { collection: 'acts', id: 'a1' }, { collection: 'achievements', id: 'first-light' },
        { collection: 'props', id: 'rusty-lantern' }, { collection: 'asset-files', id: 'keep.png' }, { collection: 'doors', id: 'north', why: 'It opens it' },
        { collection: 'characters', id: 'nobody' }, { collection: 'keys', id: 'iron' }, { collection: 'keys', id: 'spare' },
      ],
    }, { id: 'iron', name: 'Iron key' }],
  }));
  answer = r.ok ? (r as { data?: unknown; value?: unknown }) : undefined;
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the write', () => {
  it('names the links that lead nowhere and stores them all', () => {
    expect(JSON.stringify(answer)).toContain('"linksNotFound":["doors/north","characters/nobody","keys/spare"]');
  });
});

describe('a record\u2019s page', () => {
  it('follows links to every kind of page and lists the others by name', () => {
    const p = item('pipeline', 'keys.brass');
    expect(p.links?.map((l) => [l.kind, l.key])).toEqual([
      ['character', 'warden'], ['questmap', 'act:a1'], ['achievement', 'first-light'], ['asset', 'props-1'], ['pipeline', expect.stringMatching(/^asset-files\./)], ['pipeline', 'keys.iron'],
    ]);
    expect(p.links?.[0].desc).toBe('He carries it');
    expect(p.linksLost).toEqual([{ name: 'doors: north', why: 'It opens it' }, { name: 'characters: nobody' }, { name: 'Keys: spare' }]);
  });
});

describe('the page of the target', () => {
  it.each([['character', 'warden'], ['questmap', 'act:a1'], ['achievement', 'first-light'], ['asset', 'props-1'], ['pipeline', 'keys.iron']])('%s %s lists the record that names it', (kind, key) => {
    expect(item(kind, key).links).toContainEqual(expect.objectContaining({ kind: 'pipeline', key: 'keys.brass' }));
  });
  it('gives the writer\u2019s reason', () => {
    expect(item('character', 'warden').links).toContainEqual({ kind: 'pipeline', key: 'keys.brass', desc: 'He carries it' });
  });
  it('shows no more than the cap, and says how many are left', () => {
    ok(setRecords(G, { collection: 'guards', label: 'Guards', by: 'agent', records: Array.from({ length: LINKS_MAX + 5 }, (_, i) => ({ id: `g${i}`, name: `Guard ${i}`, links: [{ collection: 'characters', id: 'warden' }] })) }));
    const p = item('character', 'warden');
    expect(p.links?.filter((l) => l.kind === 'pipeline')).toHaveLength(LINKS_MAX);
    expect(p.linksCut).toBe(6);
  });
});
