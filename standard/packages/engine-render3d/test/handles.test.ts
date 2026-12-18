import { describe, expect, it } from 'vitest';
import { createHandlePool, INVALID_HANDLE } from '../src/index.ts';

describe('handle pool', () => {
  it('a freed slot is reused under a new generation and the old handle is stale', () => {
    const p = createHandlePool(4);
    const a = p.alloc();
    expect(a).not.toBe(INVALID_HANDLE);
    expect(p.isLive(a)).toBe(true);
    expect(p.free(a)).toBe(true);
    expect(p.isLive(a)).toBe(false);
    expect(p.free(a)).toBe(false);
    const b = p.alloc();
    expect(b).not.toBe(a);
    expect(p.indexOf(b)).toBe(a & 0xfffff);
    expect(p.indexOf(a)).toBe(-1);
  });
  it('returns INVALID_HANDLE when full and never hands out 0', () => {
    const p = createHandlePool(2);
    expect(p.alloc()).not.toBe(0);
    expect(p.alloc()).not.toBe(0);
    expect(p.alloc()).toBe(INVALID_HANDLE);
    expect(p.liveCount()).toBe(2);
  });
  it('retires a slot whose generation is exhausted instead of wrapping', () => {
    const p = createHandlePool(1);
    for (let i = 0; i < 4095; i++) expect(p.free(p.alloc())).toBe(true);
    expect(p.alloc()).toBe(INVALID_HANDLE);
  });
  it('rejects invalid handles', () => {
    const p = createHandlePool(2);
    expect(p.isLive(INVALID_HANDLE)).toBe(false);
    expect(p.free(INVALID_HANDLE)).toBe(false);
    expect(p.indexOf(0xffffffff)).toBe(-1);
  });
});
