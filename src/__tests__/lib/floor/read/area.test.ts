/**
 * Poof's per-game area under the Asset files room: a read checks its folders and resolves a file once, a preview that
 * comes, changes or goes is seen by the next read, and a list that was cut short says so.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-area-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { AREA_LIMIT, areaOf, keptArea } from '@/lib/floor/read/area';
import { proofReader } from '@/lib/floor/read/claims';
import { dependOn, tracked, unchanged } from '@/lib/floor/read/deps';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL1, l1Build } from '@/lib/floor/read/l1';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { resolveOnce, trackedOnce } from '@/lib/floor/read/once';
import { pofGameDir } from '@/lib/floor/read/places';
import { serveFloor } from '@/lib/floor/read/serve';
import { FloorL1Schema, type FloorL1 } from '@/lib/floor/types';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { importAssets, setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'quay', ROOT = path.join(TMP, 'games', G), POOF = pofGameDir(G);
const NAMES = Array.from({ length: 12 }, (_, i) => `Assets/d${i % 3}/f${i}.uasset`);
let tick = Date.UTC(2020, 0, 1);
/** A time no other change has, so a test never rests on the clock of the file system. */
const stamp = (abs: string) => { const t = new Date((tick += 60_000)); fs.utimesSync(abs, t, t); };
const put = (root: string, rel: string) => {
  const at = path.join(root, rel);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, 'x');
  for (let d = path.dirname(at); d.length >= root.length; d = path.dirname(d)) stamp(d);
};
const drop = (rel: string) => { const at = path.join(POOF, rel); fs.unlinkSync(at); stamp(path.dirname(at)); };
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };

const memo = createFloorMemo();
async function room(): Promise<FloorL1> {
  const res = await serveFloor(G, 'L1 assets', FloorL1Schema, l1Build('asset-files'), { memo });
  return ((await res.json()) as { data: FloorL1 }).data;
}
const rowOf = async (i: number) => (await room()).rows.find((r) => r.name === `Asset ${i}`);

beforeAll(() => {
  for (const n of NAMES) put(ROOT, n);
  put(POOF, `previews/${NAMES[0]}.png`);
  put(POOF, `previews/${NAMES[1]}.png`);
  put(POOF, 'captures/a/one.txt');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Quay', engine: { kind: 'unity' } }));
  expect(registerGame(ROOT)).toMatchObject({ ok: true });
  expect(setMeta(G, { pitch: 'A quay.' })).toMatchObject({ ok: true });
  expect(importAssets(G, NAMES.map((id, i) => ({ id, name: `Asset ${i}` })))).toMatchObject({ ok: true });
});
afterEach(() => { vi.restoreAllMocks(); AREA_LIMIT.files = 40_000; });
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('one read', () => {
  it('checks each folder of the area once and resolves each file once, however many files there are', () => {
    keptArea(G);
    const stats = vi.spyOn(fs, 'statSync'), reals = vi.spyOn(fs, 'realpathSync');
    buildL1(read(), 'asset-files');
    const times = (spy: { mock: { calls: unknown[][] } }, abs: string) => spy.mock.calls.filter((c) => String(c[0]) === abs).length;
    for (const dir of [path.join(POOF, 'previews', 'Assets'), path.join(POOF, 'captures', 'a')]) expect(times(stats, dir)).toBe(1);
    // The area itself is asked twice: as a folder of its list, and as one of the two places a file is looked for.
    expect(times(stats, POOF)).toBe(2);
    // A file's real path comes from its folder's, looked up once; only a link is followed by itself.
    for (const n of NAMES) expect(times(reals, path.resolve(ROOT, n))).toBe(0);
    expect(times(reals, path.resolve(ROOT, path.dirname(NAMES[0])))).toBe(1);
    expect(times(reals, ROOT)).toBeLessThanOrEqual(1);
  });

  it('looks a folder up once for the proofs of a record too, which are asked through their own reader', () => {
    const game = read(), reals = vi.spyOn(fs, 'realpathSync');
    resolveOnce(game, NAMES[0]);
    for (const n of NAMES) expect(proofReader(game).file(n)).toMatchObject({ ok: true, home: 'game' });
    const asked = reals.mock.calls.map((c) => String(c[0])).filter((d) => d.startsWith(path.resolve(ROOT)));
    expect(asked.sort()).toEqual([path.resolve(ROOT), ...[0, 1, 2].map((d) => path.resolve(ROOT, `Assets/d${d}`))]);
  });

  it('refuses every file behind a linked folder that leaves the game, also once the folder is known', () => {
    const outside = path.join(TMP, 'outside');
    for (const f of ['a.txt', 'b.txt', 'deep/c.txt']) put(outside, f);
    put(ROOT, 'Kept/a.txt');
    fs.symlinkSync(outside, path.join(ROOT, 'Leaves'), 'junction');
    fs.symlinkSync(path.join(ROOT, 'Kept'), path.join(ROOT, 'Stays'), 'junction');
    const game = read();
    for (const f of ['a.txt', 'b.txt', 'deep/c.txt']) expect(resolveOnce(game, `Leaves/${f}`)).toMatchObject({ ok: false, error: { status: 400 } });
    expect(resolveOnce(game, 'Leaves/none.txt')).toMatchObject({ ok: false, error: { status: 404 } });
    expect(resolveOnce(game, 'Stays/a.txt')).toMatchObject({ ok: true, data: { abs: path.join(fs.realpathSync(ROOT), 'Kept', 'a.txt'), place: 'game-root' } });
  });

  it('follows a file that is itself a link, and refuses it when it leaves the game', () => {
    // Played, not made: an ordinary Windows account may not make a link to a file.
    put(TMP, 'secret.txt');
    for (const f of ['out.txt', 'in.txt', 'real.txt']) put(ROOT, `Kept/${f}`);
    const kept = path.join(fs.realpathSync(ROOT), 'Kept'), leads = new Map([[path.join(kept, 'out.txt'), path.join(TMP, 'secret.txt')], [path.join(kept, 'in.txt'), path.join(kept, 'real.txt')]]);
    const lstat = fs.lstatSync, real = fs.realpathSync;
    vi.spyOn(fs, 'lstatSync').mockImplementation(((p: string, o?: fs.StatSyncOptions) => (leads.has(p) ? { isSymbolicLink: () => true } : lstat(p, o))) as typeof fs.lstatSync);
    vi.spyOn(fs, 'realpathSync').mockImplementation(((p: string) => leads.get(p) ?? real(p)) as typeof fs.realpathSync);
    const game = read();
    expect(resolveOnce(game, 'Kept/out.txt')).toMatchObject({ ok: false, error: { status: 400 } });
    expect(resolveOnce(game, 'Kept/in.txt')).toMatchObject({ ok: true, data: { abs: path.join(kept, 'real.txt'), size: 1 } });
  });

  it('keeps an answer no longer than itself, and keeps refusing a path that leaves the folder', () => {
    const game = read();
    expect(resolveOnce(game, '../outside.txt')).toMatchObject({ ok: false, error: { status: 400 } });
    expect(resolveOnce(game, '../outside.txt')).toMatchObject({ ok: false, error: { status: 400 } });
    expect(resolveOnce(game, 'Assets/later.txt').ok).toBe(false);
    put(ROOT, 'Assets/later.txt');
    expect(resolveOnce(game, 'Assets/later.txt').ok).toBe(false);
    expect(resolveOnce(read(), 'Assets/later.txt').ok).toBe(true);
  });

  it('gives every asker of a kept answer what it depended on', () => {
    const game = read();
    let v = 'one';
    const ask = () => trackedOnce(game, 'probe', () => { dependOn('probe', () => v); return v; });
    const first = tracked(() => tracked(ask)).value.deps, second = tracked(ask).deps;
    v = 'two';
    expect([unchanged(first), unchanged(second)]).toEqual([false, false]);
  });
});

describe('a preview', () => {
  it('that is added, replaced or removed is seen by the next read, not the list of the last one', async () => {
    expect((await rowOf(2))?.image).toBeUndefined();
    put(POOF, `previews/${NAMES[2]}.png`);
    expect((await rowOf(2))?.image).toBe(`previews/${NAMES[2]}.png`);
    drop(`previews/${NAMES[2]}.png`);
    put(POOF, `previews/${NAMES[2]}.mp4`);
    expect(await rowOf(2)).toMatchObject({ image: `previews/${NAMES[2]}.mp4`, shows: 'video' });
    drop(`previews/${NAMES[2]}.mp4`);
    expect((await rowOf(2))?.image).toBeUndefined();
    put(POOF, 'previews/Assets/new/folder.png');
    expect(areaOf(read()).previews).toContain('previews/Assets/new/folder.png');
  });
});

describe('a large area', () => {
  it('keeps its previews whatever else it holds, and says when the list was cut', async () => {
    for (let i = 0; i < 6; i++) put(POOF, `captures/shot${i}.png`);
    AREA_LIMIT.files = 4;
    stamp(path.join(POOF, 'captures'));
    expect(areaOf(read())).toMatchObject({ cut: true });
    expect((await rowOf(0))?.image).toBe(`previews/${NAMES[0]}.png`);
    expect((await room()).note).toContain('holds more files than Poof lists');
  });

  it('says nothing of a cut when everything is listed', async () => {
    stamp(path.join(POOF, 'captures'));
    expect(areaOf(read()).cut).toBe(false);
    expect((await room()).note).not.toContain('Poof lists');
  });
});
