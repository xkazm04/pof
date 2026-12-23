import { describe, it, expect } from 'vitest';
import '@/lib/catalog/pipelines/registry.generated';
import { entriesHaveFields, fieldsPopulated, materialShape, minLength } from '@/lib/catalog/acceptance/dataCheckers';
import { ITEM_ATTR_SCHEMA, itemsAttributesPopulated } from '@/lib/catalog/acceptance/itemsBespokeCheckers';

// `value == null` was the whole presence test, so a field holding an empty text counted as filled in.

describe('a blank text is not a value', () => {
  it('fieldsPopulated names it as missing', () => {
    const r = fieldsPopulated('stats', 'Stats', ['role', 'hp'])({ stats: { role: '  ', hp: 10 } });
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('missing: role');
    expect(r.reason).not.toContain('declared gap');
  });

  it('entriesHaveFields names the entry', () => {
    const r = entriesHaveFields('rows', 'Rows', ['name', 'effect'])({ rows: [{ name: 'A', effect: 'x' }, { name: 'B', effect: '' }] });
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('[1] missing: effect');
  });

  it('materialShape rejects it on both shapes', () => {
    expect(materialShape('material', 'M')({ material: { parentMaterial: '', textures: { a: 1 } } }).status).toBe('pending');
    expect(materialShape('material', 'M')({ material: { parentMaterials: [{ surface: 'steel', parentMaterial: ' ', textures: {} }] } }).status).toBe('fail');
  });

  it('the item attributes reject a blank and a declared gap', () => {
    const stats = Object.fromEntries(ITEM_ATTR_SCHEMA.map((a) => [a.key, a.value as unknown]));
    expect(itemsAttributesPopulated({ stats }).status).toBe('pass');
    expect(itemsAttributesPopulated({ stats: { ...stats, Damage: '' } }).reason).toContain('Damage');
    expect(itemsAttributesPopulated({ stats: { ...stats, Range: 'not in the reference' } }).reason).toContain('Range');
  });

  it('zero, false and an empty list are still values', () => {
    expect(fieldsPopulated('s', 'S', ['a', 'b', 'c'])({ s: { a: 0, b: false, c: [] } }).status).toBe('pass');
  });
});

describe('minLength measures text', () => {
  it('blanks are not characters', () => {
    expect(minLength('brief', 'Brief', 300)({ brief: ' '.repeat(400) }).status).toBe('pending');
    expect(minLength('brief', 'Brief', 5)({ brief: '  abcde  ' }).status).toBe('pass');
  });

  it('a value that is not text is named, not measured', () => {
    const r = minLength('brief', 'Brief', 10)({ brief: { text: 'x' } });
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('not text');
  });
});
