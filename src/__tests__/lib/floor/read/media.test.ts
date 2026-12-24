/**
 * The Floor Plan media route (`@/lib/floor/read/media`, `GET .../files/media`): the two places (game root first, then
 * Poof's per-game area), the type allow-list, the path guards (`..`, absolute, a link that leaves the root) and Range.
 * Every test runs over its own temp folders.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { MEDIA_LIMIT } from '@/lib/floor/mediaKind';
import { parseRange, serveMedia } from '@/lib/floor/read/media';
import { videoStill } from '@/lib/floor/read/videoStill';
import { GET as mediaGET } from '@/app/api/games/[gameId]/files/media/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

let tmp: string;
let root: string;
let pofDir: string;
const BYTES = Buffer.from(Array.from({ length: 100 }, (_, i) => i));

beforeAll(() => {
  tmp = makeTempDir('floor-media-');
  root = path.join(tmp, 'game');
  pofDir = path.join(tmp, 'pof', 'games', 'g');
  fs.mkdirSync(path.join(root, 'art'), { recursive: true });
  fs.mkdirSync(path.join(pofDir, 'media'), { recursive: true });
  fs.writeFileSync(path.join(root, 'art', 'a.webp'), BYTES);
  fs.writeFileSync(path.join(root, 'shared.png'), 'root');
  fs.writeFileSync(path.join(pofDir, 'shared.png'), 'pof');
  fs.writeFileSync(path.join(pofDir, 'media', 'clip.mp3'), BYTES);
  fs.writeFileSync(path.join(root, 'notes.txt'), 'x');
  fs.writeFileSync(path.join(tmp, 'outside.png'), 'secret');
});
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

const deps = () => ({ gameRoot: root, pofDir });
const serve = (rel: string | null, range: string | null = null) => serveMedia('g', rel, range, deps());
const text = async (r: Response) => Buffer.from(await r.arrayBuffer());

describe('parseRange', () => {
  it('reads one range, an open end and a suffix', () => {
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=95-500', 100)).toEqual({ start: 95, end: 99 });
  });
  it('serves whole without a header or with several ranges; refuses what cannot be met', () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange('bytes=0-1,5-6', 100)).toBeNull();
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=5-2', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=abc', 100)).toBe('unsatisfiable');
  });
});

describe('serveMedia', () => {
  it('serves a game-root file whole with its type and headers', async () => {
    const r = await serve('art/a.webp');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/webp');
    expect(r.headers.get('accept-ranges')).toBe('bytes');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-length')).toBe('100');
    expect((await text(r)).equals(BYTES)).toBe(true);
  });

  it('falls back to the Poof area, and the game root wins when both hold the path', async () => {
    const clip = await serve('media/clip.mp3');
    expect(clip.status).toBe(200);
    expect(clip.headers.get('content-type')).toBe('audio/mpeg');
    expect((await text(await serve('shared.png'))).toString()).toBe('root');
  });

  it('answers a range with 206 and Content-Range, and 416 when it cannot', async () => {
    const r = await serve('media/clip.mp3', 'bytes=10-19');
    expect(r.status).toBe(206);
    expect(r.headers.get('content-range')).toBe('bytes 10-19/100');
    expect(r.headers.get('content-length')).toBe('10');
    expect((await text(r)).equals(BYTES.subarray(10, 20))).toBe(true);
    const bad = await serve('media/clip.mp3', 'bytes=200-');
    expect(bad.status).toBe(416);
    expect(bad.headers.get('content-range')).toBe('bytes */100');
  });

  it('refuses other types, traversal and absolute paths (400) and a missing file (404)', async () => {
    expect((await serve('notes.txt')).status).toBe(400);
    expect((await serve('../outside.png')).status).toBe(400);
    expect((await serve('art/../../outside.png')).status).toBe(400);
    expect((await serve(path.join(tmp, 'outside.png'))).status).toBe(400);
    expect((await serve('C:/Windows/x.png')).status).toBe(400);
    expect((await serve(null)).status).toBe(400);
    expect((await serve('art/none.webp')).status).toBe(404);
  });

  it('refuses a link that leaves the game folder', async () => {
    // A junction needs no privilege on Windows; elsewhere it is a plain folder link.
    fs.symlinkSync(tmp, path.join(root, 'leak'), 'junction');
    const r = await serve('leak/outside.png');
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/link/);
  });

  it('serves a 3D model with its files, and a video piece by piece', async () => {
    for (const [name, type] of [['lamp.glb', 'model/gltf-binary'], ['lamp.gltf', 'model/gltf+json'], ['lamp.bin', 'application/octet-stream'], ['lamp.fbx', 'application/octet-stream'], ['turn.mp4', 'video/mp4']]) {
      fs.writeFileSync(path.join(root, 'art', name), BYTES);
      const r = await serve(`art/${name}`, 'bytes=0-9');
      expect([name, r.status, r.headers.get('content-type')]).toEqual([name, 206, type]);
    }
  });

  it('refuses a file over the limit of its kind before it reads any of it', async () => {
    const at = path.join(root, 'art', 'huge.glb'), fd = fs.openSync(at, 'w');
    fs.ftruncateSync(fd, MEDIA_LIMIT.model + 1);
    fs.closeSync(fd);
    const r = await serve('art/huge.glb');
    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain('larger than 128 MB');
    fs.rmSync(at);
  });

  it('never answers with a whole video where a small picture was asked for', async () => {
    fs.writeFileSync(path.join(root, 'art', 'broken.mp4'), 'not a video');
    const r = await serveMedia('g', 'art/broken.mp4', null, deps(), { w: '96' });
    expect(r.status).toBe(404);
    expect((await r.json()).error).toContain('no still');
  });
});

describe('the still of a video', () => {
  const frame = () => sharp({ create: { width: 64, height: 36, channels: 3, background: '#456' } }).jpeg().toBuffer();
  it('is a WebP of one frame, and nothing when no frame can be read', async () => {
    const still = await videoStill('a.mp4', 96, frame);
    expect(await sharp(still as Buffer).metadata()).toMatchObject({ format: 'webp', width: 64 });
    expect(await videoStill('a.mp4', 96, () => Promise.reject(new Error('ffmpeg is not installed')))).toBeNull();
    expect(await videoStill('a.mp4', 96, () => Promise.resolve(Buffer.from('no picture')))).toBeNull();
  });
  it('is made for two videos at a time, and one that fails does not hold up the rest', async () => {
    let now = 0, most = 0;
    const slow = async () => { now++; most = Math.max(most, now); await new Promise((r) => setTimeout(r, 5)); now--; if (most % 2 === 1 && now === 0) throw new Error('unreadable'); return frame(); };
    const got = await Promise.all(Array.from({ length: 7 }, (_, i) => videoStill(`${i}.mp4`, 96, slow)));
    expect(got).toHaveLength(7);
    expect(most).toBe(2);
    expect(now).toBe(0);
  });
});

describe('GET /api/games/[gameId]/files/media', () => {
  const prev = process.env.POF_GAME_ROOT_GTAI;
  beforeAll(() => { process.env.POF_GAME_ROOT_GTAI = root; });
  afterAll(() => { if (prev === undefined) delete process.env.POF_GAME_ROOT_GTAI; else process.env.POF_GAME_ROOT_GTAI = prev; });
  const get = (gameId: string, rel: string, headers: Record<string, string> = {}) =>
    mediaGET(new NextRequest(`http://localhost/api/games/${gameId}/files/media?path=${encodeURIComponent(rel)}`, { headers }), { params: Promise.resolve({ gameId }) });

  it('serves a file of a resolvable game with Range', async () => {
    const r = await get('gtai', 'art/a.webp', { range: 'bytes=0-3' });
    expect(r.status).toBe(206);
    expect(r.headers.get('content-range')).toBe('bytes 0-3/100');
  });

  it('answers 404 for a game that does not resolve', async () => {
    expect((await get('no-such-game-xyz', 'art/a.webp')).status).toBe(404);
    expect((await get('Bad Id', 'art/a.webp')).status).toBe(404);
  });
});
