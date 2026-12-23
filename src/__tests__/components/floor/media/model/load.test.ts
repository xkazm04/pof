/** Reading a model: its side files come from its own folder and from nowhere else, and a file that is no model says so. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Group, Mesh, BoxGeometry, MeshStandardMaterial, Texture, type WebGLRenderer } from 'three';
import { besidePath, dropEmpty, gltfHead, loadModel, sideOf } from '@/components/floor/media/model/load';

afterEach(() => vi.unstubAllGlobals());

const MODEL = 'Assets/Props/Lamp/lamp.gltf', real = globalThis.fetch;
const bytes = (t: string) => new TextEncoder().encode(t);
/** The game's files by path; anything else is 404. Returns what was asked for. */
function serve(files: Record<string, string>): string[] {
  const asked: string[] = [];
  // three.js reports its own downloads with a browser event that Node does not have.
  vi.stubGlobal('ProgressEvent', class extends Event {});
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith('data:')) return real(input, init);
    const path = decodeURIComponent(url.split('path=')[1] ?? url);
    asked.push(path);
    return Promise.resolve(files[path] === undefined ? new Response('', { status: 404 }) : new Response(bytes(files[path]) as BodyInit, { headers: { 'content-length': String(bytes(files[path]).length) } }));
  });
  return asked;
}
const load = (path: string, onProgress = vi.fn()) => loadModel(path, { urlOf: (p) => `http://poof.test/media?path=${encodeURIComponent(p)}`, signal: new AbortController().signal, onProgress, onSide: vi.fn(), renderer: {} as WebGLRenderer });

/** One triangle, its points inside the file. */
const points = btoa(String.fromCharCode(...new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]).buffer)));
const gltf = (uri = `data:application/octet-stream;base64,${points}`) => JSON.stringify({
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Flag' }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 2, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36, uri }],
});

describe('files a model names', () => {
  it('are beside it, or up from there, never above the game', () => {
    expect(besidePath(MODEL, 'planks.png')).toBe('Assets/Props/Lamp/planks.png');
    expect(besidePath(MODEL, './tex/../planks.png')).toBe('Assets/Props/Lamp/planks.png');
    expect(besidePath(MODEL, '..\\Shared\\wood.png')).toBe('Assets/Props/Shared/wood.png');
    expect(besidePath(MODEL, '../../../../../etc/x.png')).toBe('Assets/Props/Lamp/x.png');
  });
  it('are looked for by name when they were on another computer', () => {
    for (const p of ['C:\\Users\\me\\Desktop\\planks.png', '/home/me/planks.png', 'D:/art/planks.png']) expect(besidePath(MODEL, p)).toBe('Assets/Props/Lamp/planks.png');
  });
  it('are never fetched from the internet; what the file carries itself is used', () => {
    expect(sideOf(MODEL, 'data:image/png;base64,AAAA')).toBe('inside');
    expect(sideOf(MODEL, 'blob:http://localhost/1')).toBe('inside');
    for (const far of ['https://example.test/a.png', '//example.test/a.png', 'beside-the-model/https://example.test/a.png']) expect(sideOf(MODEL, far)).toBe('elsewhere');
    expect(sideOf(MODEL, 'beside-the-model/old%20wood.png')).toEqual({ path: 'Assets/Props/Lamp/old wood.png' });
    expect(sideOf(MODEL, 'beside-the-model/100%.png')).toEqual({ path: 'Assets/Props/Lamp/100%.png' });
  });
});

describe('loadModel', () => {
  it('reads a glTF file in metres and tells how far it is', async () => {
    serve({ [MODEL]: gltf() });
    const progress = vi.fn(), m = await load(MODEL, progress);
    expect(m).toMatchObject({ metresPerUnit: 1, lost: [], clips: [] });
    expect(m.root.getObjectByName('Flag')).toBeDefined();
    expect(progress).toHaveBeenLastCalledWith(gltf().length, gltf().length);
    await m.settled;
  });
  it('takes its second half from beside it, and names it when it is not there', async () => {
    const asked = serve({ [MODEL]: gltf('lamp.bin') });
    await expect(load(MODEL)).rejects.toThrow('The model needs lamp.bin beside it, and that file is not there.');
    expect(asked).toEqual([MODEL, 'Assets/Props/Lamp/lamp.bin']);
  });
  it('reads an OBJ file, whose unit nobody knows, and gives it a colour that shows on white', async () => {
    serve({ 'a.obj': 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n' });
    const m = await load('a.obj'), mesh = m.root.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    expect(m.metresPerUnit).toBeUndefined();
    expect(mesh.material.color.getHex()).not.toBe(0xffffff);
  });
  it('says what is wrong with a file that is no model, and with one that is gone', async () => {
    serve({ 'bad.glb': 'not a model', 'bad.fbx': 'not a model' });
    await expect(load('bad.glb')).rejects.toThrow('The file could not be opened as a glTF model.');
    await expect(load('bad.fbx')).rejects.toThrow('The file could not be opened as a FBX model.');
    await expect(load('gone.glb')).rejects.toThrow('The file is not there any more.');
  });
});

it('reads what a packed file needs from its head alone', () => {
  const json = bytes('{"extensionsUsed":["KHR_draco_mesh_compression"]} '), data = new ArrayBuffer(20 + json.length + 40), view = new DataView(data);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(12, json.length, true);
  new Uint8Array(data, 20).set(json);
  expect(gltfHead(data).trim()).toBe('{"extensionsUsed":["KHR_draco_mesh_compression"]}');
  expect(gltfHead(bytes('{"asset":{}}').buffer)).toBe('{"asset":{}}');
});

it('draws a surface plain when its texture never came, and keeps the ones that did', () => {
  const lost = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: new Texture() })), there = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: new Texture({ width: 4, height: 4 } as HTMLImageElement) }));
  const g = new Group();
  g.add(lost, there);
  dropEmpty(g);
  expect(lost.material.map).toBeNull();
  expect(lost.material.color.getHex()).not.toBe(0xffffff);
  expect(there.material.map).not.toBeNull();
});
