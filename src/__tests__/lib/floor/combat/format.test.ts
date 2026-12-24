/** The two result formats: a number, "still alive" and "not measured" stay apart, and a file that can not be taken says why. */
import { describe, expect, it } from 'vitest';
import { parseCombat } from '@/lib/floor/read/combat/format';
import { combatFile, TTK } from './shapes';

const read = (doc: unknown) => parseCombat(typeof doc === 'string' ? doc : JSON.stringify(doc));
const ok = (doc: unknown) => { const r = read(doc); if (!r.ok) throw new Error(r.error); return r.data; };
const why = (doc: unknown) => { const r = read(doc); return r.ok ? '' : r.error; };

const SMALL = {
  format: 'pof.combat/1', weapons: [{ id: 'a' }, { id: 'b', name: 'Bow' }], enemies: [{ id: 'x' }, { id: 'y', record: 'foes/y' }],
  cells: [{ weapon: 'a', enemy: 'x', seconds: 1.5 }, { weapon: 'a', enemy: 'y', seconds: null }, { weapon: 'b', enemy: 'x', seconds: 0 }],
};

describe('pof.combat/1', () => {
  it('keeps a number, still alive and not measured apart', () => {
    const d = ok(SMALL);
    expect(d.views).toEqual([{ id: 'all', label: 'Every fight', rows: [[1.5, 'alive'], [0, null]] }]);
    expect(d).toMatchObject({ limit: null, middle: null, runs: null });
    expect(d.ranAt).toBeUndefined();
  });

  it('makes one grid per "from" and counts the runs', () => {
    const d = ok({ ...SMALL, ranAt: '2026-12-01', cells: [{ weapon: 'a', enemy: 'x', from: 'front', seconds: 1, runs: 3 }, { weapon: 'a', enemy: 'x', from: 'rear', seconds: 2, runs: 7 }] });
    expect(d.views.map((v) => [v.label, v.rows[0][0]])).toEqual([['From the front', 1], ['From behind', 2]]);
    expect(d.runs).toEqual({ least: 3, most: 7 });
  });

  it('refuses in words an agent can act on', () => {
    expect(why({ ...SMALL, weapons: [{ id: 'a' }, { id: 'a' }] })).toBe('"weapons" names "a" twice');
    expect(why({ ...SMALL, cells: [SMALL.cells[0], SMALL.cells[0]] })).toContain('given twice');
    expect(why({ ...SMALL, cells: [{ weapon: 'a', enemy: 'x' }] })).toContain('leave the pair out');
    expect(why({ ...SMALL, cells: [{ weapon: 'z', enemy: 'x', seconds: 1 }] })).toContain('is not in "weapons"');
    expect(why({ ...SMALL, cells: [SMALL.cells[0], { weapon: 'b', enemy: 'x', from: 'rear', seconds: 1 }] })).toContain('every cell or on none');
    expect(why({ ...SMALL, weapons: [{ id: 'a~b' }] })).toContain('keeps for addresses');
    expect(why({ ...SMALL, weapons: Array.from({ length: 201 }, (_, i) => ({ id: `w${i}` })) })).toContain('at most 200');
    expect(why({ ...SMALL, ranAt: 'yesterday' })).toContain('"ranAt"');
    expect(why({ rows: [] })).toContain('no format Poof knows');
    expect(why('{')).toContain('not JSON');
  });
});

describe('gtai.ttk/1', () => {
  it('is the file cell by cell, and leaves out the run with a rule switched off', () => {
    const d = ok(TTK);
    const w = d.weapons.map((s) => s.id), e = d.enemies.map((s) => s.id);
    for (const view of d.views) {
      for (const [i, weapon] of w.entries()) {
        for (const [j, enemy] of e.entries()) {
          const row = TTK.rows.find((r) => r.weapon === weapon && r.kind === enemy && r.face === view.id);
          expect(view.rows[i][j]).toBe(row ? row.median_s ?? 'alive' : null);
        }
      }
    }
    expect(d).toMatchObject({ limit: 30, middle: 'median', runs: { least: 3, most: 5 } });
    expect(d.notes[0]).toContain('switched off');
  });

  it('a file of 100 x 100 is taken', () => {
    expect(ok(combatFile(100, 100)).views[1].rows[99]).toHaveLength(100);
  });
});
