/** What the viewer says of a model is measured from the model, and what would mislead is said beside it. */
import { describe, expect, it } from 'vitest';
import { AnimationClip, Bone, BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Texture } from 'three';
import { boxOf, factRows, measureModel, modelNotes, setAside, sizeWords, type ModelFacts } from '@/components/floor/media/model/measure';

const box = (name: string, w = 1, h = 1, d = 1) => { const m = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial()); m.name = name; return m; };
const of = (...parts: (Mesh | Bone | Group)[]) => { const g = new Group(); g.add(...parts); return g; };
const NONE = { detail: 0, collision: 0 };
const facts = (x: Partial<ModelFacts>): ModelFacts => ({ triangles: 12, vertices: 24, meshes: 1, materials: 1, textures: 0, bones: 0, size: [2, 1, 1], metres: true, clips: [], aside: NONE, ...x });

describe('measuring', () => {
  it('counts what is drawn: copies of a mesh each, one picture for two channels once', () => {
    const lamp = box('lamp'), map = new Texture({ width: 512, height: 256 } as HTMLImageElement);
    lamp.material.roughnessMap = map;
    lamp.material.metalnessMap = map;
    const posts = new InstancedMesh(new BoxGeometry(1, 1, 1), lamp.material, 3);
    const got = measureModel(of(lamp, posts, new Bone()), [new AnimationClip('Sway', 1, [])], true, NONE);
    expect(got).toMatchObject({ triangles: 48, meshes: 4, materials: 1, textures: 1, largestTexture: 512, bones: 1, clips: ['Sway'] });
  });

  it('sets aside collision shapes and lower levels of detail, and measures without them', () => {
    const root = of(box('SM_Lamp_LOD0', 2, 1, 1), box('SM_Lamp_LOD1', 2, 1, 1), box('SM_Lamp_LOD2', 2, 1, 1), box('UCX_SM_Lamp_01', 9, 9, 9), box('Pier-col', 9, 9, 9));
    const aside = setAside(root);
    expect(aside).toEqual({ detail: 2, collision: 2 });
    expect(measureModel(root, [], true, aside)).toMatchObject({ meshes: 1, size: [2, 1, 1] });
    expect(boxOf(root).max.x).toBe(1);
  });

  it('draws a file that holds nothing but such shapes, and a level of detail without a first one', () => {
    expect(setAside(of(box('UCX_A'), box('UCX_B')))).toEqual(NONE);
    expect(setAside(of(box('Rock_LOD2'), box('Moss')))).toEqual(NONE);
  });
});

describe('in words', () => {
  it('gives the size in metres, in centimetres when small, and in units when the file does not say', () => {
    expect(sizeWords({ size: [2.3, 0.42, 0.9], metres: true })).toBe('2.3 \u00D7 0.42 \u00D7 0.9 m');
    expect(sizeWords({ size: [0.236, 0.042, 0.09], metres: true })).toBe('23.6 \u00D7 4.2 \u00D7 9 cm');
    expect(sizeWords({ size: [236, 42.4, 90], metres: false })).toBe('236 \u00D7 42 \u00D7 90 units');
  });
  it('names bones and animations only when there are some', () => {
    expect(factRows(facts({})).map((r) => r.label)).toEqual(['Size', 'Triangles', 'Parts', 'Materials', 'Textures']);
    expect(factRows(facts({ triangles: 3864, bones: 24, clips: ['a', 'b'], textures: 2, largestTexture: 2048 })).map((r) => r.value)).toEqual(['2 \u00D7 1 \u00D7 1 m', '3,864', '1', '1', '2, up to 2048 px', '24', '2']);
  });
  it('says what would mislead: a size nobody set, a wrong unit, missing textures, what is not drawn', () => {
    expect(modelNotes(facts({}), [])).toEqual([]);
    expect(modelNotes(facts({ size: [0.4, 1, 0.3] }), []).join()).toContain('about 1 m');
    expect(modelNotes(facts({ size: [180, 90, 40] }), []).join()).toContain('centimetres');
    expect(modelNotes(facts({ metres: false, size: [1, 1, 1] }), [])).toEqual([expect.stringContaining('does not say which unit')]);
    expect(modelNotes(facts({}), ['a.png', 'b.png', 'c.png', 'd.png'])).toEqual([expect.stringMatching(/^4 textures its file names were not found: a\.png, b\.png, c\.png and more\./)]);
    expect(modelNotes(facts({ aside: { detail: 1, collision: 2 } }), [])).toEqual(['Also in the file and not drawn: 1 lower level of detail and 2 collision shapes.']);
    expect(modelNotes(facts({ triangles: 0, size: [0, 0, 0] }), [])).toEqual(['The file holds no surface to draw.']);
  });
});
