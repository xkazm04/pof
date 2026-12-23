/**
 * Seeking in a clip of the Decisions room: the media route answers the asked bytes and reads only those, so a drag on
 * the scrub bar (many small ranges) never holds the server for the whole file each time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/games/[gameId]/decisions/media/route';
import { makeStudioFixture, type StudioFixture } from '@/__tests__/studio/threads/studioFixture';

let fx: StudioFixture;
let clip: string;
const SIZE = 4 * 1024 * 1024;
beforeAll(() => {
  fx = makeStudioFixture();
  clip = path.join(fx.decisions, 'walk.mp4');
  fs.writeFileSync(clip, Buffer.alloc(SIZE, 'abcdefgh'));
  fs.writeFileSync(path.join(fx.decisions, 'asks', 'walk-1.json'), JSON.stringify({
    id: 'walk-1', lane: 'walk', question: 'Which walk?', asked: '', options: [{ key: 'a', label: 'A', tradeoff: '', frames: [clip] }],
  }));
});
afterAll(() => fx.restore());

const get = (range?: string) => GET(
  new NextRequest('http://localhost/api/games/gtai/decisions/media?ask=walk-1&opt=a&n=0', range ? { headers: { range } } : {}),
  { params: Promise.resolve({ gameId: 'gtai' }) },
);

describe('a clip served by range', () => {
  it('answers the slice without reading the whole file', async () => {
    const whole = vi.spyOn(fs, 'readFileSync');
    const r = await get('bytes=8-23');
    const readWhole = whole.mock.calls.filter(([f]) => String(f) === clip).length;
    whole.mockRestore();
    expect(r.status).toBe(206);
    expect(r.headers.get('content-range')).toBe(`bytes 8-23/${SIZE}`);
    expect(await r.text()).toBe('abcdefghabcdefgh');
    expect(readWhole).toBe(0);
  });

  it('answers the whole file, the last bytes and an impossible range as before', async () => {
    const all = await get();
    expect([all.status, all.headers.get('content-length'), all.headers.get('content-type')]).toEqual([200, String(SIZE), 'video/mp4']);
    expect((await all.arrayBuffer()).byteLength).toBe(SIZE);
    expect(await (await get('bytes=-4')).text()).toBe('efgh');
    const past = await get(`bytes=${SIZE}-`);
    expect([past.status, past.headers.get('content-range')]).toEqual([416, `bytes */${SIZE}`]);
    expect(past.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
