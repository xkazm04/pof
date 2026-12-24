/** What a room of a game's own list shows at Detail: steps, names, pictures, loss; what does not fit is counted. */
import { describe, expect, it } from 'vitest';
import { detailSpec, type Section } from '@/components/floor/plan/detailFit';
import { stepWords } from '@/components/floor/plan/detailContents';
import { summarize } from '@/components/floor/plan/summary';
import { artResolver, symbolFor } from '@/components/floor/plan/symbols';
import { approxMeasure } from '@/components/floor/plan/text';
import type { OwnContents } from '@/lib/floor/model/l0';
import type { FloorL0Area } from '@/lib/floor/types';

const records = (n: number, state?: 'done' | 'partial'): OwnContents['records'] => Array.from({ length: n }, (_, i) => ({ name: `Crate ${i}`, ...(state ? { state } : {}) }));
function area(c: Partial<OwnContents>, more: Partial<FloorL0Area> = {}, states?: Record<string, number>): FloorL0Area {
  const contents: OwnContents = { total: c.records?.length ?? 0, steps: [], records: [], shots: [], pictured: 0, ...c };
  return { id: 'crates', group: 'assets', label: 'Cargo crates', state: 'measured', metrics: [{ label: 'Cargo crates', value: contents.total, ...(states ? { breakdown: states } : {}) }], contents, ...more };
}
const sections = (a: FloorL0Area, w = 460, h = 400): Section[] => detailSpec(summarize(a, undefined), w, h, undefined, approxMeasure).sections.map((x) => x.s);
const said = (s: Section[]) => JSON.stringify(s);

describe('the steps of a list', () => {
  const step = { label: 'Model', done: 9, reported: 0, partial: 0, missing: 0, na: 3 };
  it('counts "of" only what applies', () => {
    expect(stepWords(step, 12).at(-1)).toBe('9 of 9 done');
    expect(stepWords({ ...step, done: 3, partial: 2, na: 0 }, 12)[0]).toBe('3 of 12 done \u00B7 2 partial \u00B7 7 not reported');
    expect(stepWords({ ...step, done: 0, na: 12 }, 12)).toEqual(['not needed']);
    expect(stepWords({ ...step, done: 0, na: 0 }, 12)[0]).toBe('nobody has reported');
  });
  it('the line under a room\u2019s name does the same', () => {
    expect(summarize(area({ total: 12 }, {}, { done: 9, na: 3 }), undefined).sub).toBe('9 of 9 done');
  });
});

describe('a list\u2019s room at Detail', () => {
  it('shows steps, then records with their state, then pictures, then what is lost', () => {
    const s = sections(area({ total: 4, records: records(4, 'done'), steps: [{ label: 'Model', done: 4, reported: 0, partial: 0, missing: 0, na: 0 }], shots: [{ name: 'Crate 0', path: 'a.png' }], pictured: 1 }, { damage: 'One record can not be read.' }, { done: 4 }), 460, 440);
    expect(s.map((x) => x.kind)).toEqual(['steps', 'rows', 'pics', 'words']);
    expect(s[2]).toMatchObject({ title: 'The game\u2019s own pictures' });
  });

  it('counts what does not fit', () => {
    const rows = sections(area({ total: 74, records: records(60, 'partial') }), 224, 200)[0];
    if (rows.kind !== 'rows') throw new Error('no rows');
    const drawn = rows.columns.reduce((n, c) => n + c.length, 0);
    expect(rows.more).toBe(`and ${74 - drawn} more`);
  });

  it('says that nobody graded them, or that it is empty', () => {
    expect(said(sections(area({ records: records(3) })))).toContain('nobody has graded them');
    expect(said(sections(area({})))).toContain('Nothing is in this list yet.');
  });

  it('names pictures kept by Poof as Poof\u2019s, and keeps them off the plan tile', () => {
    const a = area({ records: records(1), shots: [{ name: 'Sketch', path: 'concepts/a.png', poof: true }], pictured: 1 });
    expect(summarize(a, undefined).images).toEqual([]);
    expect(said(sections(a))).toContain('Pictures kept by Poof');
  });
});

describe('the sign of a list the game names itself', () => {
  it('is its own name\u2019s first letters; a known area keeps its drawing', () => {
    expect(symbolFor(area({}))).toBe('initials:CC');
    expect(symbolFor(area({}, { id: 'weapons' }))).toBe('weapons');
    expect(symbolFor(area({}, { label: 'Tides' }))).toBe('initials:TI');
    expect(decodeURIComponent(artResolver(null, (p) => p)('initials:CC').src)).toContain('>CC</text>');
  });
});
