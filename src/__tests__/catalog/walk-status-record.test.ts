/**
 * `e2e/walk-status.json` is what `validate` knows about the browser walks. The general walk rewrites it; a pipeline it skips
 * (items) has its own walk, whose last result is kept beside it. The file here is a stand-in, never the committed one.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const disk = vi.hoisted(() => ({ text: '' }));
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const isRecord = (p: unknown) => String(p).replace(/\\/g, '/').endsWith('e2e/walk-status.json');
  const readFileSync = (p: string, ...rest: unknown[]) => (isRecord(p) ? disk.text : (real.readFileSync as (...a: unknown[]) => unknown)(p, ...rest));
  const writeFileSync = (p: string, data: string) => {
    if (!isRecord(p)) throw new Error(`unexpected write: ${p}`);
    disk.text = data;
  };
  return { ...real, readFileSync, writeFileSync, default: { ...real, readFileSync, writeFileSync } };
});

import * as record from '../../../e2e/helpers/walk-status';

const AT = '2026-12-01T00:00:00.000Z';
const BASE = { generatedAt: AT, walked: ['bestiary'], skipped: { items: 'has its own walk' } };
const stored = () => JSON.parse(disk.text) as record.WalkStatus;

describe('the record of the browser walks', () => {
  beforeEach(() => { disk.text = JSON.stringify(BASE); });

  it('a full general walk keeps the last result of the walks it does not run', () => {
    const items = { at: AT, passed: true, steps: ['Concept Brief', 'Test Gate'] };
    disk.text = JSON.stringify({ ...BASE, reference: { items } });
    expect(record.writeWalkStatus(new Set(['bestiary', 'affixes']), ['bestiary', 'affixes'], BASE.skipped)).toBe(true);
    expect(stored().walked).toEqual(['affixes', 'bestiary']);
    expect(stored().reference).toEqual({ items });
  });

  it('a walk of its own records its result and its steps, a failed one too, and leaves the general record alone', () => {
    expect(record.writeReferenceWalk('items', ['a', 'b'], false)).toBe(true);
    expect(stored()).toMatchObject({ ...BASE, reference: { items: { passed: false, steps: ['a', 'b'] } } });
    record.writeReferenceWalk('items', ['a', 'b'], true);
    expect(stored().reference?.items.passed).toBe(true);
  });

  it('with no readable record there is nothing to add to', () => {
    disk.text = '';
    expect(record.writeReferenceWalk('items', ['a'], true)).toBe(false);
    expect(disk.text).toBe('');
  });

  it('says what is wrong with a recorded walk: it failed, or the steps changed since', () => {
    const walk = { at: AT, passed: true, steps: ['a', 'b'] };
    expect(record.referenceWalkProblem(walk, ['a', 'b'])).toBeNull();
    expect(record.referenceWalkProblem({ ...walk, passed: false }, ['a', 'b'])).toMatch(/failed/);
    expect(record.referenceWalkProblem(walk, ['a', 'new', 'b'])).toMatch(/new/);
    expect(record.referenceWalkProblem(walk, ['a'])).toMatch(/b/);
    expect(record.referenceWalkProblem(walk, ['b', 'a'])).toMatch(/order/);
  });
});
