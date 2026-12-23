/** What an agent stored for a game of any engine is a room, a table and a page, and each file says whose it is. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-own-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { attributeColumns } from '@/components/floor/rooms/model/columns';
import { compileSearch, indexRoom } from '@/components/floor/rooms/model/catalog';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { pofGameDir } from '@/lib/floor/read/places';
import { FloorL0Schema, FloorL1Schema, FloorL2Schema } from '@/lib/floor/types';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setProduction } from '@/lib/game-status/productionWrites';
import { importAssets, setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'lantern-bay', ROOT = path.join(TMP, 'games', G);
const put = (root: string, rel: string) => { const at = path.join(root, rel); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, 'x'); };
const ok = (r: { ok: boolean }) => expect(r).toMatchObject({ ok: true });
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const areaOf = (id: string) => FloorL0Schema.parse(buildL0(read())).areas.find((a) => a.id === id);
const room = (id: string) => { const l1 = buildL1(read(), id); if (!l1) throw new Error(`no room ${id}`); return FloorL1Schema.parse(l1); };
const page = (key: string) => { const p = buildL2Page(read(), 'pipeline', key); if (!p) throw new Error(`no page ${key}`); return FloorL2Schema.parse(p).item as unknown as PipelineItem; };

beforeAll(() => {
  put(ROOT, 'Assets/Art/lantern.png');
  put(ROOT, 'Assets/Audio/hum.ogg');
  put(ROOT, 'docs/tides.md');
  put(pofGameDir(G), 'concepts/lantern-sketch.png');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Lantern Bay', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A bay at night.' }));
  ok(setRecords(G, {
    collection: 'tides', label: 'Tides', one: 'Tide', group: 'gameplay', about: 'What the sea does each night.', parts: ['Design', 'Prefab', 'In game'], by: 'agent',
    records: [
      {
        id: 'spring', name: 'Spring tide', category: 'High', summary: 'The bay floods to the lamp posts. Boats reach the market.', image: 'concepts/lantern-sketch.png',
        files: ['Assets/Art/lantern.png', { path: 'Assets/Audio/hum.ogg', what: 'The hum' }, 'Assets/Art/gone.png', 'concepts/lantern-sketch.png'],
        data: { height_m: 3.4, moon: 'full', UEVersion: 'none', phases: [{ name: 'Rise', minutes: 12 }, { name: 'Fall', minutes: 20 }] },
        parts: { Design: { state: 'done', proof: 'docs/tides.md', data: { curve: 'sine' } }, Prefab: { state: 'partial', note: 'The water plane clips the pier.' } },
        links: [{ collection: 'boats', id: 'skiff', why: 'Only sails on this tide' }], source: 'docs/tides.md:12',
      },
      { id: 'neap', name: 'Neap tide', category: 'Low', data: { height_m: 0.6, moon: 'half' }, parts: { Design: { state: 'done' }, Prefab: { state: 'done' }, 'In game': { state: 'done' } } },
      { id: 'slack', name: 'Slack water', category: 'Low', data: { height_m: 1.1, moon: 'new' }, parts: { Prefab: { state: 'na' } } },
    ],
  }));
  ok(setRecords(G, { collection: 'boats', label: 'Boats', records: [{ id: 'skiff', name: 'Skiff', state: 'partial' }, { id: 'ferry', name: 'Ferry' }], by: 'agent' }));
  ok(importAssets(G, [
    { id: 'Assets/Art/lantern.png', name: 'Lantern', category: 'Props', licence: 'CC0', tool: 'Blender' },
    { id: 'concepts/lantern-sketch.png', name: 'Lantern sketch', category: 'Concept' },
    { id: 'Assets/Art/gone.png', name: 'Lost one' },
  ]));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the plan', () => {
  it('has a room for each collection, with how far its records are', () => {
    expect(areaOf('tides')).toMatchObject({ label: 'Tides', group: 'gameplay', state: 'measured', metrics: [{ label: 'Tides', value: 3, breakdown: { reported: 1, partial: 1, unknown: 1 } }] });
    expect(areaOf('boats')).toMatchObject({ group: 'assets', metrics: [{ value: 2, breakdown: { partial: 1, unknown: 1 } }] });
  });

  it('counts the asset files by whose they are', () => {
    expect(areaOf('asset-files')?.metrics).toEqual([{ label: 'in the game', value: 1, unit: 'files', counts: 'files' }, { label: 'kept by Poof', value: 1, unit: 'files', counts: 'files' }, { label: 'in neither folder', value: 1, unit: 'files', counts: 'files', kind: 'alert' }]);
  });

  it('gives a collection a room beside an inventory group of the same name', () => {
    ok(setRecords(G, { collection: 'weather', label: 'Weather', records: [{ id: 'fog', name: 'Fog' }] }));
    expect(areaOf('weather')?.label).toBe('Weather');
    ok(setProduction(G, { inventory: [{ id: 'weather', room: 'art', label: 'Weather', items: [{ name: 'Rain', state: 'done' }] }] }));
    expect(areaOf('weather-records')?.label).toBe('Weather (recorded)');
    expect(room('weather-records').rows.map((r) => r.id)).toEqual(['fog']);
    expect(room('weather').rows.map((r) => r.name)).toEqual(['Rain']);
  });
});

describe('the room', () => {
  it('has a column for each part and for the fields the game writes, which filter and are searched', () => {
    const l1 = room('tides'), idx = indexRoom(l1);
    expect(l1.facets.map((f) => f.label)).toEqual(['Design', 'Prefab', 'In game']);
    expect(l1.rows.map((r) => r.coverage)).toEqual([
      { design: 'done', prefab: 'partial', 'in-game': 'unknown' }, { design: 'reported', prefab: 'reported', 'in-game': 'reported' }, { design: 'unknown', prefab: 'n/a', 'in-game': 'unknown' },
    ]);
    expect(l1.columns).toEqual(['height_m', 'moon']);
    expect(attributeColumns(idx).map((c) => c.key)).toEqual(['height_m', 'moon']);
    expect(idx.options.map(([k]) => k)).toEqual(expect.arrayContaining(['moon', 'category']));
    expect(idx.options.map(([k]) => k)).not.toContain('height_m');
    expect(idx.entries.filter((d) => compileSearch('moon:full', idx.fs, l1.columns)(d) >= 0).map((d) => d.id)).toEqual(['spring']);
    expect(l1.note).toBe('What the sea does each night.');
  });

  it('says who reported a part, and that no proof is named', () => {
    const [spring, neap] = room('tides').rows;
    expect(spring.detail?.design).toMatch(/^Reported done by agent on \d+ \w+ \d{4}\. Shown by docs\/tides\.md\.$/);
    expect(neap.detail?.prefab).toMatch(/No proof is named\.$/);
  });

  it('shows a collection without parts by the state each record gives', () => {
    expect(room('boats').rows.map((r) => r.coverage)).toEqual([{ state: 'partial' }, { state: 'unknown' }]);
  });

  it('lists the asset files with whose each one is; the licence of a help file is no question', () => {
    const l1 = room('asset-files');
    expect(l1.groups).toMatchObject({ by: 'home', counts: { 'In the game': 1, 'Kept by Poof': 1, 'In neither folder': 1 } });
    expect(l1.rows.map((r) => [r.name, r.home, r.coverage.file, r.coverage.licence, r.coverage.origin])).toEqual([
      ['Lantern', 'In the game', 'done', 'done', 'done'], ['Lantern sketch', 'Kept by Poof', 'done', 'n/a', 'unknown'], ['Lost one', 'In neither folder', 'missing', 'unknown', 'unknown'],
    ]);
  });
});

describe('the page', () => {
  it('shows the record as it was written, and its files by whose they are', () => {
    const p = page('tides.spring');
    expect(p).toMatchObject({ title: 'Spring tide', shelf: 'Tide', state: 'partial', tags: ['High'], subtitle: expect.stringContaining('The bay floods') });
    // Its own picture first, then the other pictures among its files; the one that is gone is only named below.
    expect(p.overview[0]).toMatchObject({ t: 'show', items: [{ kind: 'picture', path: 'concepts/lantern-sketch.png', caption: expect.stringContaining('Kept by Poof') }, { kind: 'picture', path: 'Assets/Art/lantern.png', caption: 'The game\u2019s own file.' }] });
    const said = JSON.stringify(p.overview);
    for (const word of ['3.4', 'full', 'none', 'Rise', '12']) expect(said).toContain(word);
    const files = p.overview.filter((b) => b.t === 'files');
    expect(files.map((b) => [b.title, b.items.map((f) => `${f.kind} ${f.path}`)])).toEqual([
      ['In the game', ['picture Assets/Art/lantern.png', 'sound Assets/Audio/hum.ogg']], ['Kept by Poof', ['picture concepts/lantern-sketch.png']], ['Not found', ['file Assets/Art/gone.png']],
    ]);
    expect(p.sources).toEqual(expect.arrayContaining(['Read from docs/tides.md:12']));
  });

  it('shows each part with who reported it, and a part nobody reported on as unknown', () => {
    const [design, prefab, inGame] = page('tides.spring').steps;
    expect(design).toMatchObject({ name: 'Design', state: 'done', reported: { proven: true } });
    expect(JSON.stringify(design.blocks)).toContain('sine');
    expect(prefab).toMatchObject({ state: 'partial', reason: 'The water plane clips the pier.', reported: { proven: false } });
    expect(inGame).toMatchObject({ state: 'unknown' });
    expect(inGame.reported).toBeUndefined();
  });

  it('links both ways', () => {
    expect(page('tides.spring').links).toEqual([expect.objectContaining({ key: 'boats.skiff', desc: 'Only sails on this tide' })]);
    expect(page('boats.skiff').links).toEqual([expect.objectContaining({ key: 'tides.spring' })]);
  });

  it('is there for every record, also one with a name only', () => {
    expect(page('boats.ferry')).toMatchObject({ title: 'Ferry', steps: [], overview: [], state: 'unknown' });
    expect(buildL2Page(read(), 'pipeline', 'boats.nope')).toBeNull();
  });
});
