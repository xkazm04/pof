import { describe, expect, it } from 'vitest';
import { LOOK_IDS } from '../src/index.ts';

describe('the looks', () => {
  it('are two, and each id carries its version', () => {
    expect(LOOK_IDS).toEqual(['realistic-v1', 'stylised-v1']);
    for (const id of LOOK_IDS) expect(id).toMatch(/-v\d+$/);
  });
});
