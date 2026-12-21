/**
 * The Floor Plan media route (`@/lib/floor/read/media`, `GET .../files/media`): the two places (game root first, then
 * Poof's per-game area), the type allow-list, the path guards (`..`, absolute, a link that leaves the root) and Range.
 * Every test runs over its own temp folders.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { MEDIA_MAX_BYTES, parseRange, serveMedia } from '@/lib/floor/read/media';
import { GET as mediaGET } from '@/app/api/games/[gameId]/files/media/route';

let tmp: string;
let root: string;
let pofDir: string;
const BYTES = Buffer.from(Array.from({ length: 100 }, (_, i) => i));

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'floor-media-'));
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
    const link = path.join(root, 'leak.png');
    try {
      fs.symlinkSync(path.join(tmp, 'outside.png'), link, 'file');
    } catch {
      return; // Windows without the symlink privilege: the realpath guard is shared with files/image and tested there.
    }
    const r = await serve('leak.png');
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/link/);
  });

  it('states its size cap', () => {
    expect(MEDIA_MAX_BYTES).toBe(64 * 1024 * 1024);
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
