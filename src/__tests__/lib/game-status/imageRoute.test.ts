/**
 * `GET /api/games/[gameId]/files/image`: serves an image inside the game's root and refuses everything else.
 * The built-in game `gtai` is pointed at a temp folder through its root override (`POF_GAME_ROOT_GTAI`).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/games/[gameId]/files/image/route';
import { gameRootEnvVar } from '@/lib/games/gameRoot';
import { importAssets } from '@/lib/game-status/writes';

const GAME = 'gtai';
const ENV = gameRootEnvVar(GAME);
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

let tmp: string;
let root: string;
let outside: string;
let linked = false;
const prev = process.env[ENV];

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-image-'));
  root = path.join(tmp, 'game');
  outside = path.join(tmp, 'outside');
  fs.mkdirSync(path.join(root, 'art', 'cast'), { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(root, 'art', 'cast', 'keeper.png'), PNG);
  fs.writeFileSync(path.join(root, 'art', 'sheet.JPG'), PNG);
  fs.writeFileSync(path.join(root, 'art', 'notes.txt'), 'not an image');
  fs.writeFileSync(path.join(root, 'art', 'huge.png'), Buffer.alloc(8 * 1024 * 1024 + 1));
  fs.writeFileSync(path.join(outside, 'secret.png'), PNG);
  try {
    // A junction needs no privilege on Windows; elsewhere it is a plain directory symlink.
    fs.symlinkSync(outside, path.join(root, 'link'), 'junction');
    linked = true;
  } catch { linked = false; }
  process.env[ENV] = root;
  const r = importAssets(GAME, [
    { id: 'art/cast/keeper.png', name: 'Keeper' },
    { id: 'hero-portrait', name: 'Hero', path: 'art/cast/keeper.png' },
    { id: 'escape', name: 'Escape', path: 'link/secret.png' },
  ]);
  if (!r.ok) throw new Error(r.error);
});

afterAll(() => {
  if (prev === undefined) delete process.env[ENV]; else process.env[ENV] = prev;
  fs.rmSync(tmp, { recursive: true, force: true });
});

const get = (query: string, gameId = GAME) =>
  GET(new NextRequest(`http://localhost/api/games/${gameId}/files/image?${query}`), { params: Promise.resolve({ gameId }) });
const errorOf = async (r: Response) => ((await r.json()) as { success: boolean; error?: string });

describe('the image route', () => {
  it('serves an image inside the root by path and by asset, with its type and a private cache', async () => {
    const r = await get(`path=${encodeURIComponent('art/cast/keeper.png')}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toBe('private, max-age=300');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await r.arrayBuffer())).toEqual(PNG);

    const byId = await get(`asset=${encodeURIComponent('art/cast/keeper.png')}`);
    expect(byId.status).toBe(200);
    const byPath = await get('asset=hero-portrait');
    expect(byPath.status).toBe(200);
    expect(Buffer.from(await byPath.arrayBuffer())).toEqual(PNG);
    const jpg = await get('path=art/sheet.JPG');
    expect(jpg.headers.get('content-type')).toBe('image/jpeg');
  });

  it('refuses "..", absolute paths, other extensions, oversize files and a malformed query', async () => {
    for (const p of ['../outside/secret.png', 'art/../../outside/secret.png', '..\\outside\\secret.png']) {
      const r = await get(`path=${encodeURIComponent(p)}`);
      expect(r.status, p).toBe(400);
    }
    for (const p of [path.join(outside, 'secret.png'), '/etc/secret.png', 'C:/secret.png', '\\\\server\\share\\x.png']) {
      const r = await get(`path=${encodeURIComponent(p)}`);
      expect(r.status, p).toBe(400);
      expect((await errorOf(r)).error).toBe('path must be relative to the game folder');
    }
    expect((await get('path=art/notes.txt')).status).toBe(400);
    const big = await get('path=art/huge.png');
    expect(big.status).toBe(400);
    expect((await errorOf(big)).error).toMatch(/larger than 8 MB/);
    expect((await get('')).status).toBe(400);
    expect((await get('path=a.png&asset=b')).status).toBe(400);
    expect((await get('path=art/missing.png')).status).toBe(404);
  });

  it('refuses a file reached through a link that leaves the root', async () => {
    if (!linked) return;
    const r = await get('path=link/secret.png');
    expect(r.status).toBe(400);
    expect((await errorOf(r)).error).toMatch(/through a link/);
    expect((await get('asset=escape')).status).toBe(400);
  });

  it('refuses an unknown asset and an unknown game', async () => {
    const r = await get('asset=art/never-imported.png');
    expect(r.status).toBe(404);
    expect((await errorOf(r)).error).toMatch(/^no asset "art\/never-imported.png" for gtai/);
    expect((await get('path=art/cast/keeper.png', 'gs-not-registered')).status).toBe(404);
    expect((await get('path=art/cast/keeper.png', 'Not An Id')).status).toBe(404);
  });
});
