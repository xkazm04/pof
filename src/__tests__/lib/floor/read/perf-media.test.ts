// @vitest-environment node
import fs from 'node:fs'; import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveMedia, type MediaAsk } from '@/lib/floor/read/media';
import { floorRoutes, sizedPicture } from '@/lib/floor/routes';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const root = makeTempDir('floor-media-');
const deps = { gameRoot: root, pofDir: root };
const ask = (rel: string, a: MediaAsk = {}, range: string | null = null) => serveMedia('g', rel, range, deps, a);
const paint = (rel: string, width: number, background: string) => sharp({ create: { width, height: width, channels: 3, background } }).png().toFile(path.join(root, rel));
beforeAll(async () => { await paint('big.png', 800, 'red'); await paint('small.png', 40, 'red'); fs.writeFileSync(path.join(root, 'a.mp3'), Buffer.alloc(100)); });
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('media: conditional requests, versions and widths', () => {
  it('answers 304 to its own tag and date, and a new tag once the file changes', async () => {
    const one = await ask('a.mp3'); const tag = one.headers.get('etag') ?? ''; await one.arrayBuffer();
    expect((await ask('a.mp3', { ifNoneMatch: tag })).status).toBe(304);
    expect((await ask('a.mp3', { ifModifiedSince: one.headers.get('last-modified') })).status).toBe(304);
    fs.writeFileSync(path.join(root, 'a.mp3'), Buffer.alloc(120));
    const next = await ask('a.mp3', { ifNoneMatch: tag }); await next.arrayBuffer();
    expect([next.status, next.headers.get('content-length')]).toEqual([200, '120']);
  });

  it('keeps Range, and serves the whole file when If-Range names another version', async () => {
    const part = await ask('a.mp3', {}, 'bytes=0-9'); await part.arrayBuffer(); expect(part.status).toBe(206);
    const whole = await ask('a.mp3', { ifRange: '"old"' }, 'bytes=0-9'); await whole.arrayBuffer(); expect(whole.status).toBe(200);
  });

  it('serves a rung as WebP, never enlarges, ignores widths off the ladder, and repaints with the file', async () => {
    const small = await ask('big.png', { w: '96' }); const b = Buffer.from(await small.arrayBuffer());
    expect(small.headers.get('content-type')).toBe('image/webp'); expect((await sharp(b).metadata()).width).toBe(96);
    for (const [rel, w] of [['small.png', '96'], ['big.png', '97']]) { const r = await ask(rel, { w }); await r.arrayBuffer(); expect(r.headers.get('content-type')).toBe('image/png'); }
    await paint('big.png', 801, 'blue');
    const again = await ask('big.png', { w: '96' }); expect(again.headers.get('etag')).not.toBe(small.headers.get('etag'));
    const px = await sharp(Buffer.from(await again.arrayBuffer())).raw().toBuffer(); expect(px[2]).toBeGreaterThan(200);
  });

  it('keeps a versioned address for good, and only that', async () => {
    const v = await ask('small.png', { v: 'x1' }); await v.arrayBuffer(); expect(v.headers.get('cache-control')).toContain('immutable');
    const plain = await ask('small.png'); await plain.arrayBuffer(); expect(plain.headers.get('cache-control')).toBe('private, max-age=10');
    expect(floorRoutes.media('g', 'a.png', { w: 40 })).toMatch(/&w=96$/); expect(floorRoutes.media('g', 'a.png', { w: 900 })).not.toContain('&w');
  });
});

describe('sizes of Studio option pictures', () => {
  it('asks for a rung only on a Studio still, and leaves every other URL alone', () => {
    const png = '/api/games/rtai/studio/file/ex/1/a.png';
    expect(sizedPicture(png, 384)).toBe(`${png}?w=768`);
    for (const u of [png.replace('.png', '.gif'), '/floor/art/x.webp', `${png}?w=96`]) expect(sizedPicture(u, 384)).toBe(u);
    expect(sizedPicture(png, 2000)).toBe(png);
  });
});
