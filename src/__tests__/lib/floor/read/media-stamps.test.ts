/** The stamps behind a page's look for replaced files: the same guards as the media route, nothing read. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { mediaStamps } from '@/lib/floor/read/media';
import { POST } from '@/app/api/games/[gameId]/files/stamps/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

let tmp: string;
beforeAll(() => {
  tmp = makeTempDir('floor-stamps-');
  fs.mkdirSync(path.join(tmp, 'game'));
  fs.writeFileSync(path.join(tmp, 'game', 'a.png'), 'one');
  fs.writeFileSync(path.join(tmp, 'game', 'notes.txt'), 'x');
  fs.writeFileSync(path.join(tmp, 'outside.png'), 'secret');
});
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });
const deps = () => ({ gameRoot: path.join(tmp, 'game'), pofDir: path.join(tmp, 'pof') });

it('answers the files it may serve, and a new stamp when one is replaced', () => {
  const asked = ['a.png', 'notes.txt', '../outside.png', 'gone.png'];
  const first = mediaStamps('g', asked, deps());
  expect(Object.keys(first)).toEqual(['a.png']);
  fs.writeFileSync(path.join(tmp, 'game', 'a.png'), 'another');
  expect(mediaStamps('g', asked, deps())['a.png'][0]).not.toBe(first['a.png'][0]);
});

it('refuses another site and a body that is not a list', async () => {
  const ask = (body: unknown, origin?: string) => POST(new NextRequest('http://localhost/api/games/gtai/files/stamps', {
    method: 'POST', body: JSON.stringify(body), headers: { host: 'localhost', ...(origin ? { origin } : {}) },
  }), { params: Promise.resolve({ gameId: 'gtai' }) });
  expect((await ask({ paths: [] }, 'http://elsewhere.example')).status).toBe(403);
  expect((await ask({ paths: 'a.png' })).status).toBe(400);
});
