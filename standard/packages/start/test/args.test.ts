import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Slug } from '@pof-std/contracts';
import { DEFAULT_PORT, STANDARD_DIR, parseArgs, parseStartersIndex, readStartersIndex, slugify } from '../src/index.ts';

describe('poof-start args', () => {
  it('parses <genre> with defaults', () => {
    expect(parseArgs(['racing'])).toEqual({ ok: true, value: { genre: 'racing', port: DEFAULT_PORT, play: true } });
    expect(DEFAULT_PORT).toBe(4519);
  });

  it('parses every option, spaced and with =', () => {
    const r = parseArgs(['jrpg', '--name', 'Moon Party', '--dir=games/x', '--port', '4600', '--no-play', '--starters', 's']);
    expect(r).toEqual({ ok: true, value: { genre: 'jrpg', name: 'Moon Party', dir: 'games/x', port: 4600, play: false, starters: 's' } });
    expect(parseArgs(['jrpg', '--name=A B', '--port=1'])).toMatchObject({ ok: true, value: { name: 'A B', port: 1 } });
  });

  it('refuses bad input', () => {
    expect(parseArgs([]).ok).toBe(false);
    expect(parseArgs(['a', 'b']).ok).toBe(false);
    expect(parseArgs(['a', '--port', 'x']).ok).toBe(false);
    expect(parseArgs(['a', '--port', '70000']).ok).toBe(false);
    expect(parseArgs(['a', '--name']).ok).toBe(false);
    expect(parseArgs(['a', '--name', '   ']).ok).toBe(false);
    expect(parseArgs(['a', '--name', '--no-play'])).toMatchObject({ ok: false, error: expect.stringMatching(/^--name wants a value/) });
    expect(parseArgs(['a', '--dir', '--port', '4600']).ok).toBe(false);
    expect(parseArgs(['a', '--name', 'x'.repeat(121)]).ok).toBe(false);
    expect(parseArgs(['a', '--lan']).ok).toBe(false);
    expect(parseArgs(['--help']).ok).toBe(false);
  });
});

describe('slugify', () => {
  it('makes valid Slugs', () => {
    for (const [input, want] of [
      ['Dust Run', 'dust-run'],
      ['  Café -- Noir!! ', 'cafe-noir'],
      ['Mech: The Heat 2', 'mech-the-heat-2'],
      ['racing', 'racing'],
    ] as const) {
      expect(slugify(input)).toBe(want);
      expect(Slug.safeParse(want).success).toBe(true);
    }
    const long = slugify('a'.repeat(30) + ' ' + 'b'.repeat(40));
    expect(long?.length).toBeLessThanOrEqual(63);
    expect(Slug.safeParse(long).success).toBe(true);
    expect(long?.endsWith('-')).toBe(false);
  });

  it('returns null when nothing usable is left', () => {
    expect(slugify('!!!')).toBeNull();
    expect(slugify('x')).toBeNull();
    expect(slugify('東京')).toBeNull();
  });
});

describe('starters index', () => {
  const entry = { genre: 'racing', framework: 'web-action', dir: 'racing', title: 'Racing', pitch: 'p', status: 'pending' };

  it('accepts pof.starters/1', () => {
    const r = parseStartersIndex({ format: 'pof.starters/1', starters: [entry] });
    expect(r).toEqual({ ok: true, starters: [entry] });
  });

  it('reads the committed standard/starters/index.json', () => {
    const r = readStartersIndex(join(STANDARD_DIR, 'starters'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.starters.length).toBeGreaterThanOrEqual(16);
  });

  it('refuses the wrong format, missing fields, bad values and duplicates', () => {
    const bad = (x: unknown): string => {
      const r = parseStartersIndex(x);
      expect(r.ok).toBe(false);
      return r.ok ? '' : r.reason;
    };
    expect(bad([])).toMatch(/not a JSON object/);
    expect(bad({ format: 'pof.starters/2', starters: [] })).toMatch(/format/);
    expect(bad({ format: 'pof.starters/1' })).toMatch(/starters/);
    expect(bad({ format: 'pof.starters/1', starters: [{ ...entry, title: '' }] })).toMatch(/title/);
    expect(bad({ format: 'pof.starters/1', starters: [{ ...entry, framework: 'ue5' }] })).toMatch(/framework/);
    expect(bad({ format: 'pof.starters/1', starters: [{ ...entry, status: 'done' }] })).toMatch(/status/);
    expect(bad({ format: 'pof.starters/1', starters: [{ ...entry, dir: '../x' }] })).toMatch(/dir/);
    expect(bad({ format: 'pof.starters/1', starters: [entry, entry] })).toMatch(/twice/);
  });
});
