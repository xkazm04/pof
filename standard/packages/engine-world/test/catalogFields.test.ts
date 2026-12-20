import { describe, expect, it } from 'vitest';
import {
  CATALOG_FORMAT, CATALOG_FORMAT_R1, CATALOG_SHARD_FORMAT, CATALOG_SHARD_FORMAT_R1, catalogRevision,
  type Catalog, type CatalogShard, type MaterialEntry, type Placement,
} from '@pof-std/contracts';
import {
  BAKED_SUN_DIRECTION, DEFAULT_MASK_CUTOFF, catalogFormatRevision, catalogShardMismatch, materialAlphaCutoff, materialFamily, materialKind, placementLight, placementTint,
} from '../src/index.ts';

const material = (over: Partial<MaterialEntry> = {}): MaterialEntry => ({
  normalSpace: 'none', vertexColor: 'none', alpha: 'opaque', wrap: 'clamp', uvScale: [1, 1], uvOffset: [0, 0], ...over,
});
const placement = (over: Partial<Placement> = {}): Placement => ({
  entity: 1, mesh: 0, lod: 0, materials: [0], t: [0, 0, 0], r: [0, 0, 0, 1], s: 1, ...over,
});

describe('catalog field readers', () => {
  it('a material without kind (revision 1) is standard; a kind given is returned', () => {
    expect(materialKind(material())).toBe('standard');
    expect(materialKind(material({ kind: 'water' }))).toBe('water');
  });

  it('a material without family has none', () => {
    expect(materialFamily(material())).toBeUndefined();
    expect(materialFamily(material({ kind: 'standard', family: 'timber' }))).toBe('timber');
  });

  it('the alpha cutoff: none when opaque, the default for a revision 1 mask, the given value otherwise', () => {
    expect(DEFAULT_MASK_CUTOFF).toBe(0.5);
    expect(materialAlphaCutoff(material())).toBeUndefined();
    expect(materialAlphaCutoff(material({ alpha: 'mask' }))).toBe(0.5);
    expect(materialAlphaCutoff(material({ alpha: 'mask', alphaCutoff: 0.3 }))).toBe(0.3);
  });

  it('a placement without tint is white, without light fully lit', () => {
    expect(placementTint(placement())).toEqual([255, 255, 255, 255]);
    expect(placementTint(placement({ tint: [1, 2, 3, 4] }))).toEqual([1, 2, 3, 4]);
    expect(placementLight(placement())).toEqual({ sun: 255, sky: 255 });
    expect(placementLight(placement({ light: { sun: 7, sky: 9 } }))).toEqual({ sun: 7, sky: 9 });
  });

  it('the defaults handed out are copies: changing one does not change the next', () => {
    const t = placementTint(placement()) as number[];
    t[0] = 0;
    expect(placementTint(placement())).toEqual([255, 255, 255, 255]);
    const l = placementLight(placement()) as { sun: number };
    l.sun = 0;
    expect(placementLight(placement())).toEqual({ sun: 255, sky: 255 });
  });
});

describe('catalogShardMismatch', () => {
  it('reads each format id of the contract as the contract does: same revision, no mismatch; crossed, a mismatch', () => {
    const docs = [CATALOG_FORMAT_R1, CATALOG_SHARD_FORMAT_R1, CATALOG_FORMAT, CATALOG_SHARD_FORMAT];
    for (const c of [CATALOG_FORMAT_R1, CATALOG_FORMAT]) {
      for (const s of [CATALOG_SHARD_FORMAT_R1, CATALOG_SHARD_FORMAT]) {
        const same = catalogRevision({ format: c }) === catalogRevision({ format: s });
        expect(catalogShardMismatch({ format: c }, 'catalog.json', { format: s }, 'shards/0_0.json') === undefined, `${c} with ${s}`).toBe(same);
      }
    }
    expect(docs.map((f) => catalogRevision({ format: f }))).toEqual([1, 1, 2, 2]);
  });

  const catalog = (format: Catalog['format']) => ({ format }) as Catalog;
  const shard = (format: CatalogShard['format']) => ({ format }) as CatalogShard;

  it('answers undefined when the catalog and its shard are the same revision', () => {
    expect(catalogShardMismatch(catalog('pof.catalog/1'), 'catalog.json', shard('pof.catalog-shard/1'), 'shards/0_0.json')).toBeUndefined();
    expect(catalogShardMismatch(catalog('pof.catalog/2'), 'catalog.json', shard('pof.catalog-shard/2'), 'shards/0_0.json')).toBeUndefined();
  });

  it('names both files and both formats when they differ', () => {
    const m = catalogShardMismatch(catalog('pof.catalog/2'), 'catalog.json', shard('pof.catalog-shard/1'), 'shards/1_0.json');
    expect(m).toBeDefined();
    for (const part of ['catalog.json', 'pof.catalog/2', 'shards/1_0.json', 'pof.catalog-shard/1']) expect(m).toContain(part);
  });
});

describe('the baked sun and the catalog revision a runtime reads', () => {
  it('BAKED_SUN_DIRECTION is normalize(0.45, 0.70, 0.55), the direction trial-world bakes with, to float32, and a frozen unit vector', () => {
    const l = Math.hypot(0.45, 0.7, 0.55);
    expect(BAKED_SUN_DIRECTION.map(Math.fround)).toEqual([0.45 / l, 0.7 / l, 0.55 / l].map(Math.fround));
    expect(Math.hypot(...BAKED_SUN_DIRECTION)).toBeCloseTo(1, 12);
    expect(Object.isFrozen(BAKED_SUN_DIRECTION)).toBe(true);
  });

  it('catalogFormatRevision reads the revision of every format id as catalogRevision does', () => {
    for (const format of [CATALOG_FORMAT, CATALOG_FORMAT_R1, CATALOG_SHARD_FORMAT, CATALOG_SHARD_FORMAT_R1]) {
      expect(catalogFormatRevision({ format })).toBe(catalogRevision({ format }));
    }
  });
});
