import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canonicalJson, meshCodeDigest, MESH_CODE_FILES, openCookCache, sourceDigest } from '../src/index.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cook-cache-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('canonicalJson', () => {
  it('sorts keys recursively, keeps array order, omits undefined, has no whitespace', () => {
    expect(canonicalJson({ b: [3, { z: 1, a: undefined, y: 2 }], a: 'x' })).toBe('{"a":"x","b":[3,{"y":2,"z":1}]}');
  });
  it('throws on a non-finite number', () => {
    expect(() => canonicalJson({ a: NaN })).toThrow(TypeError);
    expect(() => canonicalJson([Infinity])).toThrow(TypeError);
  });
  it('throws a TypeError on anything but plain objects, arrays, strings, finite numbers, booleans and null', () => {
    class Box { v = 1; }
    const bad: [string, unknown][] = [
      ['Map', new Map([['a', 1]])], ['Set', new Set([1])], ['Date', new Date(0)], ['typed array', new Uint8Array(2)],
      ['undefined in an array', [1, undefined]], ['function', () => 1], ['class instance', new Box()], ['bigint', 1n],
      ['symbol', Symbol('s')], ['top-level undefined', undefined],
    ];
    for (const [name, v] of bad) {
      expect(() => canonicalJson(v), name).toThrow(TypeError);
      expect(() => canonicalJson({ key: { nested: [v] } }), `${name} nested`).toThrow(TypeError);
    }
    // Plain data, including a prototype-less object, still serialises.
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { b: 1, a: [true, null, 'x', -0.5] });
    expect(canonicalJson(bare)).toBe('{"a":[true,null,"x",-0.5],"b":1}');
  });
});

describe('sourceDigest', () => {
  const tree = async (name: string, files: Record<string, string>) => {
    const dir = join(root, name);
    await mkdir(dir, { recursive: true });
    for (const [f, text] of Object.entries(files)) await writeFile(join(dir, f), text);
    return Object.keys(files).map((f) => join(dir, f));
  };

  it('hashes the files by name and text with line endings normalised to LF', async () => {
    const lf = sourceDigest(await tree('lf', { 'a.ts': 'export const a = 1;\nexport const b = 2;\n', 'b.ts': 'x\n' }));
    const crlf = sourceDigest(await tree('crlf', { 'a.ts': 'export const a = 1;\r\nexport const b = 2;\r\n', 'b.ts': 'x\r\n' }));
    expect(crlf).toBe(lf);
    expect(lf).toMatch(/^[0-9a-f]{64}$/);
    const edited = sourceDigest(await tree('edited', { 'a.ts': 'export const a = 1;\nexport const b = 3;\n', 'b.ts': 'x\n' }));
    expect(edited).not.toBe(lf);
    const renamed = sourceDigest(await tree('renamed', { 'c.ts': 'export const a = 1;\nexport const b = 2;\n', 'b.ts': 'x\n' }));
    expect(renamed).not.toBe(lf);
  });

  it('reads each list once per process', async () => {
    const files = await tree('once', { 'a.ts': 'one\n' });
    const first = sourceDigest(files);
    await writeFile(files[0], 'two\n');
    expect(sourceDigest(files)).toBe(first);
  });

  it('the mesh code digest covers the mesh stages, tangents and the PMS1 encoder', () => {
    expect(MESH_CODE_FILES.map((u) => u.pathname.split('/').pop())).toEqual(['meshStages.ts', 'meshTangents.ts', 'pms1Encode.ts']);
    expect(meshCodeDigest()).toBe(sourceDigest(MESH_CODE_FILES));
  });
});

describe('cook cache', () => {
  it('finds a value under a key with the same content in another order', async () => {
    const cache = openCookCache(root);
    await cache.set({ b: 1, a: 2 }, { out: [1, 2] });
    expect(await cache.get({ a: 2, b: 1 })).toEqual({ out: [1, 2] });
    expect(await cache.get({ a: 2, b: 2 })).toBeUndefined();
  });

  it('leaves no temporary file behind when an entry cannot be written', async () => {
    const cache = openCookCache(root);
    await cache.set('k', 1);
    const [file] = await readdir(root);
    await rm(join(root, file));
    await mkdir(join(root, file)); // a folder holds the entry's name
    await expect(cache.set('k', 2)).rejects.toThrow();
    expect(await readdir(root)).toEqual([file]);
  });

  it('treats a corrupt cache file as a miss', async () => {
    const cache = openCookCache(root);
    await cache.set('k', 1);
    const [file] = await readdir(root);
    await writeFile(join(root, file), '{not json');
    expect(await cache.get('k')).toBeUndefined();
  });
});
