/**
 * An import says what it says and no more: what a record leaves out stays as it is stored, and what was measured of a
 * file never outlives that file's content.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { withMeasuredMedia } from '@/lib/game-status/mediaFacts';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables, type AssetRow } from '@/lib/game-status/statusDb';
import { importAssets, type AssetInput } from '@/lib/game-status/writes';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const ID = 'audio/bell.ogg';
const NOW = new Date('2026-12-21T12:00:00.000Z');
let db: Database.Database, dir: string;
const places = () => ({ gameRoot: dir, pofDir: path.join(dir, 'pof') });
const put = (rel: string, text: string | Buffer, day = 1) => {
  const at = path.join(dir, rel);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
  fs.utimesSync(at, NOW, new Date(Date.UTC(2026, 10, day)));
};
const bring = (...assets: AssetInput[]) => {
  const r = importAssets(G, assets, { db, now: NOW, places: places() });
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const row = (id = ID) => db.prepare('SELECT * FROM gs_assets WHERE id = ?').get(id) as AssetRow;
const media = (id = ID) => JSON.parse(row(id).media_json ?? 'null') as Record<string, unknown> | null;

const known = { category: 'Ambience', stage: 'final', licence: 'CC-BY 4.0', source: 'freesound.org/12', tool: 'Reaper', model: 'none' };
const sound = { type: 'audio', basis: 'real', from: 'takes/bell.wav', for: { node: 'sound', id: 'bell', stage: 'voice' }, durationMs: 900, peaks: [0.5] };

beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  dir = makeTempDir('pof-test-import-');
  put(ID, 'one');
  bring({ id: ID, name: 'Bell', ...known, media: sound });
});
afterEach(() => { db.close(); });

it('a call about one fact leaves the licence, the source and the rest', () => {
  expect(bring({ id: ID, name: 'Bell', stage: 'in-engine' })).toMatchObject({ updated: 1 });
  expect(row()).toMatchObject({ ...known, stage: 'in-engine' });
  expect(media()).toMatchObject(sound);
  expect(bring({ id: ID, name: 'Bell' })).toMatchObject({ updated: 0, unchanged: 1 });
});

it('the call that repairs unreadable media facts repairs only them', () => {
  db.prepare("UPDATE gs_assets SET media_json = '{\"type\":' WHERE id = ?").run(ID);
  // Left out, the damage stays and is still said; it is never taken for "none".
  bring({ id: ID, name: 'Bell', stage: 'in-engine' });
  expect(buildSnapshot(G, NOW, { db, places: places() })?.unreadable).toMatchObject([{ what: 'media', id: ID, repair: 'importAssets with media' }]);
  bring({ id: ID, name: 'Bell', media: sound });
  expect(buildSnapshot(G, NOW, { db, places: places() })?.unreadable).toBeUndefined();
  expect(row()).toMatchObject({ ...known, stage: 'in-engine' });
});

it('null or an empty text clears a field', () => {
  bring({ id: ID, name: 'Bell', licence: null, tool: '', media: null });
  expect(row()).toMatchObject({ licence: null, tool: null, media_json: null, source: known.source });
});

it('a file with another content keeps what it is evidence of and loses what was measured of the old one', () => {
  put(ID, 'another sound', 2);
  bring({ id: ID, name: 'Bell' });
  expect(media()).toEqual({ type: 'audio', basis: 'real', from: 'takes/bell.wav', for: sound.for });
  expect(row()).toMatchObject({ licence: known.licence, file_size: 13 });
});

it('an asset stored under another path is looked for there when the call does not name it', () => {
  put('sounds/gong.ogg', 'gong');
  bring({ id: 'gong', name: 'Gong', path: 'sounds/gong.ogg' });
  expect(bring({ id: 'gong', name: 'Gong', licence: 'CC0' })).toMatchObject({ homes: { game: 1, notFound: 0 } });
  expect(row('gong')).toMatchObject({ path: 'sounds/gong.ogg', home: 'game', licence: 'CC0' });
});

it('what the old file was is not told of a new path', () => {
  bring({ id: ID, name: 'Bell', path: 'audio/not-yet.ogg' });
  expect(row()).toMatchObject({ path: 'audio/not-yet.ogg', home: null, file_at: null, file_size: null, file_hash: null });
});

it('a GIF that changed is measured again under the facts it has, and one that did not is left alone', async () => {
  const gif = async (delay: number[]) => {
    const frames = await Promise.all(delay.map((_, i) => sharp({ create: { width: 4, height: 3, channels: 4, background: { r: i * 90, g: 0, b: 0, alpha: 1 } } }).png().toBuffer()));
    return sharp(frames, { join: { animated: true } }).gif({ delay, loop: 0 }).toBuffer();
  };
  const route = async (a: AssetInput) => {
    const { assets, report } = await withMeasuredMedia(G, [a], { ...places(), stored: row });
    return { report, ...bring(...assets as AssetInput[]) };
  };
  const clip = { id: 'swing', name: 'Swing', path: 'clips/swing.gif' };
  const about = { type: 'gif', basis: 'derived', from: 'sheet.png', for: { node: 'characters', id: 'keeper' } };
  put(clip.path, await gif([50, 100]));
  expect(await route({ ...clip, media: about })).toMatchObject({ added: 1, report: { measured: 1 } });
  expect(await route({ id: 'swing', name: 'Swing' })).toMatchObject({ unchanged: 1, report: { measured: 0 } });
  put(clip.path, await gif([40, 80, 120]), 2);
  expect(await route({ id: 'swing', name: 'Swing' })).toMatchObject({ updated: 1, report: { measured: 1, unmeasured: [] } });
  expect(media('swing')).toMatchObject({ ...about, frames: [40, 80, 120], durationMs: 240, strip: 'strips/clips/swing.strip.png' });
  // The same content under a new date is no change.
  put(clip.path, await gif([40, 80, 120]), 3);
  expect(await route({ id: 'swing', name: 'Swing' })).toMatchObject({ unchanged: 1 });
});
