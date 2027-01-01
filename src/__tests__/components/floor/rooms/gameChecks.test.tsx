/**
 * The game's own checks in the room Tech: only a pass on the version the game is at now looks like a pass, a line says when
 * and on what it ran, and the search and the empty room know them.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ReportView } from '@/components/floor/rooms/report/ReportView';
import type { FloorL1, GameCheckLine } from '@/lib/floor/types';

afterEach(cleanup);

const check = (over: Partial<GameCheckLine> & { key: string }): GameCheckLine => ({ label: over.key, file: `build/evidence/${over.key}.json`, result: 'passed', on: 'now', at: '2026-12-18T09:00:00.000Z', commit: 'abc1234', said: `${over.key} said so`, ...over });
const tech = (items: GameCheckLine[], left?: number): FloorL1 => ({ gameId: 'x', node: 'tech', title: 'Tech', source: 's', real: true, kindHint: 'info', rows: [], facets: [], checks: { items, ...(left ? { left } : {}) } });
const show = (l1: FloorL1, q = '') => render(<ReportView collection={l1} unmeasured={false} info="all" onInfo={vi.fn()} q={q} onQuery={vi.fn()} />).container;
const lines = (c: HTMLElement) => [...c.querySelectorAll('[data-check] summary')].map((x) => [...x.children].slice(0, 4).map((e) => e.textContent).join(' | '));

describe('the game\u2019s own checks', () => {
  it('say the result, the version it is about and the day; no older pass has the mark of a pass', () => {
    const c = show(tech([
      check({ key: 'Bench', result: 'failed', on: 'older', behind: 327 }), check({ key: 'Parity', result: undefined, on: undefined, at: undefined, commit: undefined, said: undefined, why: 'unparseable JSON' }),
      check({ key: 'Units', on: 'older', behind: 1 }), check({ key: 'Export', on: 'elsewhere' }), check({ key: 'Boot', on: 'unknown' }), check({ key: 'Lint' }),
    ], 4));
    expect(lines(c)).toEqual([
      '\u00d7Failed | Bench | 327 commits ago | 18 Dec', '!Unreadable | Parity | No result can be read | No date', '\u25cbPassed then | Units | 1 commit ago | 18 Dec',
      '\u25cbPassed then | Export | A version that is not in the game\u2019s history | 18 Dec', '\u25cbPassed then | Boot | Not known which version | 18 Dec', '\u25cfPassed | Lint | The game as it is now | 18 Dec',
    ]);
    expect(c.querySelector('h2')?.textContent).toBe('The game\u2019s own checks1 failed \u00b7 1 unreadable \u00b7 1 passed \u00b7 3 passed before, may not now');
    expect(c.textContent).toContain('4 more are in the folder.');
  });

  it('open to the check\u2019s words, its counts and its file, and say to run it again only when that helps', () => {
    const c = show(tech([check({ key: 'Bench', result: 'failed', on: 'older', behind: 2, counts: { passed: 15, failed: 3, skipped: 0 } }), check({ key: 'Lint' }), check({ key: 'Parity', result: undefined, said: undefined, why: 'unparseable JSON' })]));
    const [bench, lint, parity] = [...c.querySelectorAll('[data-check]')].map((x) => [...x.querySelectorAll('p')].map((p) => p.textContent));
    expect(bench).toEqual(['Bench said so', '15 passed, 3 failed, 0 skipped. It has to run again to say anything about the game as it is now. Read from build/evidence/Bench.json, written at commit abc1234.']);
    expect(lint[1]).toBe('Read from build/evidence/Lint.json, written at commit abc1234.');
    expect(parity[0]).toBe('unparseable JSON');
  });

  it('that counted nothing have no mark of a pass, and say why beside their own words', () => {
    const why = 'The result counted nothing, so it shows no pass.';
    const c = show(tech([check({ key: 'Units', result: 'unverifiable', why, counts: { passed: 0, failed: 0, skipped: 0 } }), check({ key: 'Lint' })]));
    expect(lines(c)[0]).toBe('?Unverifiable | Units | The game as it is now | 18 Dec');
    expect(c.querySelector('h2')?.textContent).toBe('The game\u2019s own checks1 unverifiable \u00b7 1 passed');
    expect([...c.querySelector('[data-check]')!.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Units said so', `${why} 0 passed, 0 failed, 0 skipped. Read from build/evidence/Units.json, written at commit abc1234.`]);
  });

  it('take the whole width when the room holds nothing else, and share it when it does', () => {
    const panes = (l1: FloorL1) => { const n = show(l1).querySelectorAll('[data-role="l1-scroller"]').length; cleanup(); return n; };
    const l1 = tech([check({ key: 'Bench' })]);
    expect(panes(l1)).toBe(1);
    expect(panes({ ...l1, cards: [{ title: 'Engine', body: 'Godot', state: 'proposed', key: 'tech.engine', source: 's' }] })).toBe(2);
    expect(panes({ ...l1, lists: [{ title: 'Open blockers (tech)', items: ['No export'], source: 's' }] })).toBe(2);
  });

  it('are found by their name and words', () => {
    const l1 = tech([check({ key: 'Bench' }), check({ key: 'Lint' })]);
    expect(lines(show(l1, 'lint'))).toHaveLength(1);
    cleanup();
    expect(lines(show(l1, 'nothing here'))).toHaveLength(0);
  });
});
