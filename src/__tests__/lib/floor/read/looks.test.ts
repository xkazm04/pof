/** How a model, a video and a file only an engine opens are shown: on a record, in a list, and on the file's own page. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-looks-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { DRAWN_MODEL_LIMIT, MEDIA_LIMIT } from '@/lib/floor/mediaKind';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import type { Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import { buildDirectory } from '@/lib/floor/read/l2/directory';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { glanceAt, lookAt, previewsOf } from '@/lib/floor/read/looks';
import { pofGameDir } from '@/lib/floor/read/places';
import { FloorL1Schema, FloorL2Schema } from '@/lib/floor/types';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { importAssets, setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'pier', ROOT = path.join(TMP, 'games', G), POOF = pofGameDir(G), D = 'Assets/Props';
const put = (root: string, rel: string, text: string | number = 'x', daysAgo = 0) => {
  const at = path.join(root, rel);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  if (typeof text === 'number') { const fd = fs.openSync(at, 'w'); fs.ftruncateSync(fd, text); fs.closeSync(fd); } else fs.writeFileSync(at, text);
  if (daysAgo) { const t = new Date(Date.now() - daysAgo * 86_400_000); fs.utimesSync(at, t, t); }
};
const ok = (r: { ok: boolean }) => expect(r).toMatchObject({ ok: true });
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const row = (room: string, name: string) => { const l1 = FloorL1Schema.parse(buildL1(read(), room)); return l1.rows.find((r) => r.name === name); };
const page = (key: string) => FloorL2Schema.parse(buildL2Page(read(), 'pipeline', key)).item as unknown as PipelineItem;
const shows = (key: string): Shown[] => page(key).overview.flatMap((b) => (b.t === 'show' ? b.items : []));

beforeAll(() => {
  put(ROOT, `${D}/lamp.glb`);
  put(ROOT, `${D}/Lamp.blend`, 'x', 1);
  put(ROOT, `${D}/BP_Lamp.uasset`);
  put(ROOT, `${D}/Old.blend`);
  put(ROOT, `${D}/pointer.glb`, 'version https://git-lfs.github.com/spec/v1\noid sha256:00\nsize 9\n');
  put(ROOT, `${D}/huge.glb`, MEDIA_LIMIT.model + 1);
  put(ROOT, `${D}/large.glb`, DRAWN_MODEL_LIMIT + 1);
  put(ROOT, `${D}/hum.ogg`);
  put(ROOT, 'Assets/Art/lamp.png');
  put(POOF, 'captures/turn.mp4');
  put(POOF, `previews/${D}/Lamp.blend.glb`);
  put(POOF, `previews/${D}/Old.blend.png`, 'x', 40);
  put(POOF, `previews/${D}/large.glb.webp`);
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Pier', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A pier at night.' }));
  ok(setRecords(G, { collection: 'fittings', label: 'Fittings', one: 'Fitting', group: 'assets', by: 'agent', records: [
    { id: 'lamp', name: 'Lamp', files: ['captures/turn.mp4', { path: `${D}/lamp.glb`, what: 'As exported' }, `${D}/Lamp.blend`, `${D}/BP_Lamp.uasset`, `${D}/hum.ogg`] },
    { id: 'drawn', name: 'Drawn', image: 'Assets/Art/lamp.png', files: [`${D}/lamp.glb`] },
    { id: 'model', name: 'Model only', files: [`${D}/lamp.glb`] },
    { id: 'faults', name: 'Faults', files: [`${D}/pointer.glb`, `${D}/huge.glb`, `${D}/gone.glb`] },
    { id: 'named', name: 'Named a video', image: 'captures/turn.mp4' },
  ] }));
  ok(setProduction(G, { acts: [], characters: [], inventory: [{ id: 'props', room: 'art', kind: 'props', label: 'Props', items: [{ name: 'Lamp', state: 'todo' }, { name: 'Bench', state: 'todo' }] }] }));
  ok(importAssets(G, [
    { id: `${D}/lamp.glb`, name: 'Lamp model', category: 'Props', tool: 'Blender', media: { type: 'model', basis: 'real', from: 'art/lamp.blend', for: { node: 'fittings', id: 'lamp', stage: 'model' } } },
    { id: 'captures/turn.mp4', name: 'Turntable', media: { type: 'video', basis: 'derived', from: 'lamp.blend', for: { node: 'props', id: 'props-1', stage: 'art' } } },
    { id: `${D}/gone.glb`, name: 'Lost model' },
  ]));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('one file', () => {
  it('is shown as it is when the page can open it, with whose it is', () => {
    expect(lookAt(read(), `${D}/lamp.glb`)).toEqual({ home: 'game', bytes: 1, shown: { kind: 'model', path: `${D}/lamp.glb`, name: 'lamp.glb', caption: 'The game\u2019s own file.', bytes: 1 } });
    expect(lookAt(read(), 'captures/turn.mp4', 'Turntable').shown).toMatchObject({ kind: 'video', name: 'Turntable', caption: expect.stringContaining('Kept by Poof') });
  });

  it('is shown by the preview an agent keeps of it, which is called one, and said to be old when the file is newer', () => {
    expect(previewsOf(read(), `${D}/Lamp.blend`)).toEqual([`previews/${D}/Lamp.blend.glb`]);
    expect(lookAt(read(), `${D}/Lamp.blend`).shown).toMatchObject({ kind: 'model', path: `previews/${D}/Lamp.blend.glb`, name: 'Lamp.blend', of: `${D}/Lamp.blend`, caption: expect.stringMatching(/^A preview an agent kept on [^.]+\.$/) });
    expect(lookAt(read(), `${D}/Old.blend`).shown).toMatchObject({ kind: 'picture', caption: expect.stringContaining('The file is newer') });
  });

  it('keeps its own picture as its poster, and says why it cannot be shown', () => {
    expect(lookAt(read(), `${D}/large.glb`).shown).toMatchObject({ kind: 'model', poster: `previews/${D}/large.glb.webp` });
    expect(lookAt(read(), `${D}/pointer.glb`)).toMatchObject({ cannot: expect.stringContaining('git lfs pull') });
    expect(lookAt(read(), `${D}/huge.glb`)).toMatchObject({ cannot: expect.stringContaining('Too large to show') });
    expect(lookAt(read(), `${D}/huge.glb`).shown).toBeUndefined();
    expect(lookAt(read(), `${D}/gone.glb`)).toEqual({});
  });

  it('is drawn small by its picture, its still, or by the page from a model that is small enough', () => {
    expect(glanceAt(read(), 'Assets/Art/lamp.png')).toEqual({ image: 'Assets/Art/lamp.png' });
    expect(glanceAt(read(), 'captures/turn.mp4')).toEqual({ image: 'captures/turn.mp4', shows: 'video' });
    expect(glanceAt(read(), `${D}/lamp.glb`)).toEqual({ shows: 'model', drawFrom: `${D}/lamp.glb` });
    expect(glanceAt(read(), `${D}/Lamp.blend`)).toEqual({ shows: 'model', drawFrom: `previews/${D}/Lamp.blend.glb` });
    expect(glanceAt(read(), `${D}/large.glb`)).toEqual({ image: `previews/${D}/large.glb.webp`, shows: 'model' });
    expect(glanceAt(read(), `${D}/pointer.glb`)).toEqual({ shows: 'model' });
    expect(glanceAt(read(), `${D}/hum.ogg`)).toEqual({});
  });
});

describe('a record', () => {
  it('shows its models first, then its videos, and names the file nobody can open', () => {
    expect(shows('fittings.lamp').map((x) => [x.kind, x.name])).toEqual([['model', 'As exported'], ['model', 'Lamp.blend'], ['video', 'turn.mp4']]);
    const files = page('fittings.lamp').overview.flatMap((b) => (b.t === 'files' ? [b] : []));
    expect(files.map((b) => b.title)).toEqual(['In the game', 'Kept by Poof']);
    expect(files[0].note).toContain('Poof cannot open BP_Lamp.uasset. An agent can keep a preview to look at.');
    expect(files[0].items.map((f) => f.shown?.kind)).toEqual(['model', 'model', undefined, undefined]);
  });
  it('says at each file why it is not shown, and shows no stage without anything to see', () => {
    expect(shows('fittings.faults')).toEqual([]);
    const items = page('fittings.faults').overview.flatMap((b) => (b.t === 'files' ? b.items : []));
    expect(items.map((f) => [f.name, f.cannot?.slice(0, 9), f.lost])).toEqual([['pointer.glb', 'Only its ', undefined], ['huge.glb', 'Too large', undefined], ['gone.glb', undefined, true]]);
  });
  it('wears the mark of what its page shows in the room, whatever its picture is', () => {
    expect(row('fittings', 'Lamp')).toMatchObject({ image: 'captures/turn.mp4', shows: 'model' });
    expect(row('fittings', 'Drawn')).toMatchObject({ image: 'Assets/Art/lamp.png', shows: 'model' });
    expect(row('fittings', 'Model only')).toMatchObject({ drawFrom: `${D}/lamp.glb`, shows: 'model' });
    expect(row('fittings', 'Model only')?.image).toBeUndefined();
    expect(row('fittings', 'Named a video')).toMatchObject({ image: 'captures/turn.mp4', shows: 'video' });
  });
});

describe('the page of an asset file', () => {
  const keyOf = (name: string) => `asset-files.${row('asset-files', name)?.id}`;
  it('shows the file, what its import said, whose it is, and the records that name it', () => {
    const p = page(keyOf('Lamp model'));
    expect(p).toMatchObject({ title: 'Lamp model', shelf: 'Asset file', tags: ['Props'], stands: expect.stringContaining('The game uses it') });
    expect(p.overview.map((b) => b.t)).toEqual(['show', 'facts', 'files']);
    expect(JSON.stringify(p.overview)).toMatch(/3D model.*Not stated.*Blender/);
    expect(p.links?.map((l) => [l.key, l.desc])).toEqual([['fittings.lamp', 'It was imported for this'], ['fittings.drawn', 'Names this file'], ['fittings.model', 'Names this file']]);
  });
  it('says when the file is gone, and that a help file never ships', () => {
    expect(page(keyOf('Lost model'))).toMatchObject({ state: 'missing', stands: expect.stringContaining('neither in the game') });
    expect(page(keyOf('Turntable')).stands).toContain('It never ships.');
    expect(buildL2Page(read(), 'pipeline', 'asset-files.f-none')).toBeNull();
  });
  it('can be found by the directory every link is resolved with', () => {
    expect(Object.values(buildDirectory(read()).index['asset-files'] ?? {}).flat()).toHaveLength(3);
  });
});

it('an item of an inventory shows the video filed for it, and does not say that nothing was made', () => {
  const item = FloorL2Schema.parse(buildL2Page(read(), 'asset', 'props-1')).item as unknown as AssetItem;
  expect(item.show).toMatchObject([{ kind: 'video', name: 'Turntable' }]);
  expect(JSON.stringify(item.checks)).toContain('although files are filed for it');
  expect((FloorL2Schema.parse(buildL2Page(read(), 'asset', 'props-2')).item as unknown as AssetItem).show).toBeUndefined();
});
