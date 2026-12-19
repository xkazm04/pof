import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS, checkedAdd, checkedMul, uastcLevelBytes } from '@pof-std/engine-world';

describe('checked arithmetic', () => {
  it('multiplies past 32 bits and refuses unsafe results', () => {
    expect(checkedMul(65536, 65536, 4)).toBe(17179869184);
    expect(checkedMul(2 ** 27, 2 ** 27)).toBeUndefined();
    expect(checkedMul(3, -1)).toBeUndefined();
    expect(checkedMul(1.5, 2)).toBeUndefined();
    expect(checkedMul(Number.NaN)).toBeUndefined();
  });
  it('adds and refuses unsafe results', () => {
    expect(checkedAdd(1, 2, 3)).toBe(6);
    expect(checkedAdd(Number.MAX_SAFE_INTEGER, 1)).toBeUndefined();
    expect(checkedAdd(-1, 2)).toBeUndefined();
  });
  it('sizes UASTC levels', () => {
    expect(uastcLevelBytes(1024, 1024, 0)).toBe(1048576);
    expect(uastcLevelBytes(1024, 1024, 10)).toBe(16);
    expect(uastcLevelBytes(1024, 1024, 1)).toBe(262144);
    expect(uastcLevelBytes(6, 5, 0)).toBe(2 * 2 * 16);
  });
  it('holds the default decode limits', () => {
    expect(DEFAULT_LIMITS).toEqual({ maxVertices: 16_777_216, maxIndices: 50_331_648, maxSamples: 1025, maxBytes: 268_435_456 });
  });
});
