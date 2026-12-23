/** L1-TABLE: a row whose picture left the game shows the copy Poof kept, says so, and gains nothing by it. */
import { describe, expect, it, vi } from 'vitest';
import type { FloorGame } from '@/lib/floor/read/game';
import { goneNote, rowPicture } from '@/lib/floor/read/l1/pictures';

const named = (im: unknown) => (typeof im === 'object' && im !== null && 'path' in im && typeof im.path === 'string' ? im.path : undefined);
vi.mock('@/lib/floor/read/l0/snapshotAreas', () => ({
  goneCount: (_: unknown, ims: unknown[]) => { const all = ims.filter((im) => named(im)), gone = all.filter((im) => !named(im)?.startsWith('here/')).length; return gone ? `${gone} of ${all.length} picture files are gone from the game folder` : undefined; },
  namedImagePath: (_: unknown, im: unknown) => named(im),
  imagePath: (_: unknown, im: unknown) => (named(im)?.startsWith('here/') ? named(im) : undefined),
}));
vi.mock('@/lib/floor/read/l2/assetPictures', () => ({
  isPicture: (f: string) => /\.webp$/.test(f),
  keptCopy: (_: unknown, f: string) => (f === 'art/brace.webp' ? { path: 'explore/a/brace.webp', name: 'brace', kept: true, at: '2026-12-20' } : undefined),
}));
const game = {} as FloorGame;

describe('the picture of a row', () => {
  it('is the game\u2019s own file while it is there, with nothing to explain', () => {
    expect(rowPicture(game, { path: 'here/x.webp' })).toEqual({ image: 'here/x.webp' });
  });
  it('is the kept copy when the file is gone, dated and named as one', () => {
    const r = rowPicture(game, { path: 'art/brace.webp' });
    expect(r.image).toBe('explore/a/brace.webp');
    expect(r.imageFrom).toContain('20 Dec 2026');
    expect(r.imageFrom).toContain('no longer in the game folder');
  });
  it('stays absent when nobody kept it, or nothing was named', () => {
    expect(rowPicture(game, { path: 'art/lost.webp' })).toEqual({});
    expect(rowPicture(game, undefined)).toEqual({});
  });
  it('the room still counts the files as gone', () => {
    const images = [{ path: 'here/x.webp' }, { path: 'art/brace.webp' }, { path: 'art/lost.webp' }, undefined];
    expect(goneNote(game, images, images.map((im) => rowPicture(game, im)))).toMatch(/^2 of 3 picture files are gone from the game folder, 1 shown from Poof/);
    expect(goneNote(game, [images[0]], [{ image: 'here/x.webp' }])).toBeUndefined();
  });
});
