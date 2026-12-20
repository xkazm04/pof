/**
 * Catalog format revision 2 (phase 3, Task 2): a material's kind, family and alpha cutoff, a placement's tint and light
 * sample, and both revisions readable. A writer writes `/2`; a `/1` document (the cooked control world) still parses, and
 * refuses the revision 2 fields so nothing can write a half-new `/1`.
 */
import { describe, expect, it } from 'vitest';
import {
  CATALOG_FORMAT,
  CATALOG_FORMAT_R1,
  CATALOG_SHARD_FORMAT,
  CATALOG_SHARD_FORMAT_R1,
  MATERIAL_FAMILIES,
  MATERIAL_KINDS,
  catalogRevision,
  parseCatalog,
  parseCatalogShard,
  type ParseResult,
} from '@pof-std/contracts';
import { mutableFixture } from './loadFixture.ts';

function pathsOf(r: ParseResult<unknown>): string[] {
  return r.ok ? [] : r.issues.map((i) => i.path);
}
const messagesOf = (r: ParseResult<unknown>): string => (r.ok ? '' : r.issues.map((i) => `${i.path}: ${i.message}`).join('\n'));

const shard = () => mutableFixture('catalog-shard.valid.json');
const catalog = () => mutableFixture('catalog.valid.json');
const detail = (s: Record<string, any>) => s.cells[0].detail;

/** Every layer of a shard or catalog document. */
function layersOf(doc: Record<string, any>): Record<string, any>[] {
  if (doc.root) return [doc.root];
  return [doc.coarse, ...doc.cells.flatMap((c: any) => [c.coarse, c.detail, ...(c.rooms ?? []).map((r: any) => r.detail)])];
}

/** The same document as revision 1: the `/1` format id and none of the revision 2 fields. */
function toR1(doc: Record<string, any>): Record<string, any> {
  const out = structuredClone(doc);
  out.format = out.format === CATALOG_FORMAT ? CATALOG_FORMAT_R1 : CATALOG_SHARD_FORMAT_R1;
  for (const m of out.materials) {
    delete m.kind;
    delete m.family;
    delete m.alphaCutoff;
  }
  for (const layer of layersOf(out)) {
    for (const p of layer.placements) {
      delete p.tint;
      delete p.light;
    }
  }
  return out;
}

describe('catalog format ids', () => {
  it('a writer writes revision 2; revision 1 keeps its own named ids', () => {
    expect(CATALOG_FORMAT).toBe('pof.catalog/2');
    expect(CATALOG_SHARD_FORMAT).toBe('pof.catalog-shard/2');
    expect(CATALOG_FORMAT_R1).toBe('pof.catalog/1');
    expect(CATALOG_SHARD_FORMAT_R1).toBe('pof.catalog-shard/1');
  });

  it('the material families and kinds are the fixed sets', () => {
    expect(MATERIAL_FAMILIES).toEqual(['ground', 'stone', 'timber', 'plaster', 'fabric', 'metal', 'vegetation', 'painted']);
    expect(MATERIAL_KINDS).toEqual(['standard', 'water']);
  });

  it('both revisions parse, and catalogRevision names each', () => {
    for (const doc of [catalog(), shard()]) {
      const parse = doc.root ? parseCatalog : parseCatalogShard;
      const r2 = parse(doc);
      expect(messagesOf(r2)).toBe('');
      expect(r2.ok && catalogRevision(r2.value)).toBe(2);
      const r1 = parse(toR1(doc));
      expect(messagesOf(r1)).toBe('');
      expect(r1.ok && catalogRevision(r1.value)).toBe(1);
    }
  });

  it('an unknown revision, or a shard id on a catalog, is refused at format', () => {
    const c = catalog();
    c.format = 'pof.catalog/3';
    expect(pathsOf(parseCatalog(c))).toEqual(['format']);
    const d = catalog();
    d.format = CATALOG_SHARD_FORMAT;
    expect(pathsOf(parseCatalog(d))).toEqual(['format']);
    const s = shard();
    s.format = CATALOG_FORMAT;
    expect(pathsOf(parseCatalogShard(s))).toEqual(['format']);
  });
});

describe('revision 2 fields', () => {
  it('every new field round-trips through the parser and JSON unchanged', () => {
    const s = shard();
    s.materials.push({ ...s.materials[0], kind: 'water', alpha: 'mask', alphaCutoff: 0.25 });
    delete s.materials[1].family;
    detail(s).placements[0].tint = [10, 20, 30, 40];
    detail(s).placements[0].light = { sun: 0, sky: 255 };
    const first = parseCatalogShard(s);
    expect(messagesOf(first)).toBe('');
    if (!first.ok) return;
    expect(first.value).toEqual(s);
    const again = parseCatalogShard(JSON.parse(JSON.stringify(first.value)));
    expect(again.ok && again.value).toEqual(s);
  });

  it('the parser adds no default: an omitted family, cutoff, tint or light stays omitted', () => {
    const s = shard();
    delete s.materials[0].family;
    const p = detail(s).placements[0];
    delete p.tint;
    delete p.light;
    const r = parseCatalogShard(s);
    expect(messagesOf(r)).toBe('');
    if (!r.ok) return;
    expect('family' in r.value.materials[0]).toBe(false);
    expect('alphaCutoff' in r.value.materials[0]).toBe(false);
    const q = r.value.cells[0].detail.placements[0];
    expect('tint' in q).toBe(false);
    expect('light' in q).toBe(false);
  });

  it('every material carries kind', () => {
    const s = shard();
    delete s.materials[0].kind;
    expect(pathsOf(parseCatalogShard(s))).toEqual(['materials.0.kind']);
    const c = catalog();
    delete c.materials[0].kind;
    expect(pathsOf(parseCatalog(c))).toEqual(['materials.0.kind']);
  });

  it('a kind or family outside its set is refused', () => {
    const s = shard();
    s.materials[0].kind = 'lava';
    expect(pathsOf(parseCatalogShard(s))).toEqual(['materials.0.kind']);
    const t = shard();
    t.materials[0].family = 'glass';
    expect(pathsOf(parseCatalogShard(t))).toEqual(['materials.0.family']);
  });

  it("alphaCutoff: required with alpha 'mask', inside (0, 1), refused with alpha 'opaque'", () => {
    const masked = (cutoff?: number) => {
      const s = shard();
      s.materials[0].alpha = 'mask';
      if (cutoff !== undefined) s.materials[0].alphaCutoff = cutoff;
      return parseCatalogShard(s);
    };
    expect(pathsOf(masked())).toEqual(['materials.0.alphaCutoff']);
    expect(pathsOf(masked(0.5))).toEqual([]);
    expect(pathsOf(masked(0.001))).toEqual([]);
    for (const bad of [0, 1, -0.5, 1.5]) expect(pathsOf(masked(bad)), String(bad)).toEqual(['materials.0.alphaCutoff']);
    const opaque = shard();
    opaque.materials[0].alphaCutoff = 0.5;
    expect(pathsOf(parseCatalogShard(opaque))).toEqual(['materials.0.alphaCutoff']);
  });

  it('a tint is four integers 0..255', () => {
    for (const bad of [[256, 0, 0, 0], [0, -1, 0, 0], [0, 0, 1.5, 0], [0, 0, 0]]) {
      const s = shard();
      detail(s).placements[0].tint = bad;
      expect(pathsOf(parseCatalogShard(s)).every((p) => p.startsWith('cells.0.detail.placements.0.tint')), JSON.stringify(bad)).toBe(true);
      expect(parseCatalogShard(s).ok).toBe(false);
    }
    const ok = shard();
    detail(ok).placements[0].tint = [0, 255, 0, 255];
    expect(pathsOf(parseCatalogShard(ok))).toEqual([]);
  });

  it('a light sample is two integers 0..255, sun and sky, nothing else', () => {
    for (const bad of [{ sun: 256, sky: 0 }, { sun: 0, sky: -1 }, { sun: 0.5, sky: 0 }, { sun: 0 }, { sun: 0, sky: 0, bounce: 0 }]) {
      const s = shard();
      detail(s).placements[0].light = bad;
      const paths = pathsOf(parseCatalogShard(s));
      expect(paths.length, JSON.stringify(bad)).toBeGreaterThan(0);
      expect(paths.every((p) => p.startsWith('cells.0.detail.placements.0.light')), JSON.stringify(bad)).toBe(true);
    }
  });

  it('a non-positive scale is refused', () => {
    for (const s0 of [0, -1]) {
      const s = shard();
      detail(s).placements[0].s = s0;
      expect(pathsOf(parseCatalogShard(s))).toEqual(['cells.0.detail.placements.0.s']);
    }
  });
});

describe('revision 1 documents', () => {
  it('refuse every revision 2 field, naming the revision', () => {
    const s = toR1(shard());
    s.materials[0].kind = 'standard';
    s.materials[0].family = 'stone';
    s.materials[0].alpha = 'mask';
    s.materials[0].alphaCutoff = 0.5;
    detail(s).placements[0].tint = [255, 255, 255, 255];
    s.cells[0].rooms[0].detail.placements[0].light = { sun: 255, sky: 255 };
    const r = parseCatalogShard(s);
    expect(pathsOf(r).sort()).toEqual([
      'cells.0.detail.placements.0.tint',
      'cells.0.rooms.0.detail.placements.0.light',
      'materials.0.alphaCutoff',
      'materials.0.family',
      'materials.0.kind',
    ]);
    expect(messagesOf(r)).toContain('pof.catalog-shard/1');
    const c = toR1(catalog());
    c.materials[0].kind = 'water';
    c.root.placements[0].tint = [1, 2, 3, 4];
    expect(pathsOf(parseCatalog(c)).sort()).toEqual(['materials.0.kind', 'root.placements.0.tint']);
  });

  it("need no kind, and a mask needs no cutoff", () => {
    const s = toR1(shard());
    s.materials[0].alpha = 'mask';
    expect(pathsOf(parseCatalogShard(s))).toEqual([]);
  });
});
