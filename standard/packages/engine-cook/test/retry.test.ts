import { describe, expect, it } from 'vitest';
import { retryTransient } from '../src/retry.ts';

const err = (code: string): Error => Object.assign(new Error(code), { code });

describe('retryTransient', () => {
  it('retries a transient lock and then succeeds', async () => {
    let n = 0;
    const out = await retryTransient('x', async () => {
      if (++n < 3) throw err('EPERM');
      return 'ok';
    }, 5, 1);
    expect([out, n]).toEqual(['ok', 3]);
  });

  it('gives up after the bound with the label in the message', async () => {
    let n = 0;
    await expect(retryTransient('blob abc', async () => { n++; throw err('EBUSY'); }, 4, 1)).rejects.toThrow(/blob abc/);
    expect(n).toBe(4);
  });

  it('does not retry other errors', async () => {
    let n = 0;
    await expect(retryTransient('x', async () => { n++; throw err('ENOENT'); }, 5, 1)).rejects.toThrow('ENOENT');
    expect(n).toBe(1);
  });
});
