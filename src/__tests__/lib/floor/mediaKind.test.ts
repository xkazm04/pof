/** One table says what a file is to the person who looks at it; the route, the readers and the pages all read it. */
import { describe, expect, it } from 'vitest';
import { DRAWN_MODEL_LIMIT, extOf, isSeen, MEDIA_EXTENSIONS, MEDIA_LIMIT, mediaKind, mediaType, mediaWord } from '@/lib/floor/mediaKind';

describe('what a file is', () => {
  it('goes by its extension, in any case, and only by the last one', () => {
    expect(['a.PNG', 'b.ogg', 'c.Mp4', 'd.glb', 'e.fbx', 'f.uasset', 'g.blend.glb', 'README'].map(mediaKind)).toEqual(['picture', 'sound', 'video', 'model', 'model', 'file', 'model', 'file']);
    expect(extOf('Assets/v1.2/Lamp.GLB')).toBe('.glb');
  });
  it('is served with its type, and what is not in the table is not served', () => {
    expect(mediaType('a.glb')).toBe('model/gltf-binary');
    expect(mediaType('a.bin')).toBe('application/octet-stream');
    for (const closed of ['a.blend', 'a.uasset', 'a.html', 'a.svg', 'a.js', 'a']) expect(mediaType(closed)).toBeUndefined();
    expect(MEDIA_EXTENSIONS).toEqual(expect.arrayContaining(['.png', '.webm', '.gltf', '.bin']));
  });
  it('is named in the words a person uses', () => {
    expect(['a.png', 'a.mp4', 'a.obj', 'a.blend'].map(mediaWord)).toEqual(['Picture', 'Video', '3D model', 'BLEND file']);
  });
  it('can be looked at when it is a picture, a video or a model; half of a model cannot', () => {
    expect((['picture', 'video', 'model', 'sound', 'file'] as const).filter(isSeen)).toEqual(['picture', 'video', 'model']);
    expect(isSeen(mediaKind('a.bin'))).toBe(false);
  });
  it('a model is held in memory whole and a video is not, so their limits differ', () => {
    expect(MEDIA_LIMIT.video).toBeGreaterThan(MEDIA_LIMIT.model);
    expect(DRAWN_MODEL_LIMIT).toBeLessThan(MEDIA_LIMIT.model);
  });
});
