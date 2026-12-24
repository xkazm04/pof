/** What a room's filters offer is what its list holds, in words. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { FilterSheet, LensSheet } from '@/components/floor/rooms/sheets/RoomSheets';
import { indexRoom, passes } from '@/components/floor/rooms/model/catalog';
import { filterWords } from '@/components/floor/rooms/model/columns';
import { FIXTURE_GAME_IDS, floorFixture } from '@/lib/floor/fixtures';

afterEach(cleanup);

const story = FIXTURE_GAME_IDS.flatMap((g) => floorFixture(g).l1).filter((c) => c.rows.some((r) => r.kind === 'act') && c.rows.some((r) => r.kind !== 'act'));

describe('filters of a story room', () => {
  it('there is a room with acts to look at', () => { expect(story.length).toBeGreaterThan(0); });

  it('offer no choice that empties the list: the acts are its headings, not its rows', () => {
    const empty = story.flatMap((c) => { const idx = indexRoom(c); return idx.options.flatMap(([k, vs]) => vs.filter((v) => !idx.storyEntries.some((d) => passes(d, { [k]: v }))).map((v) => `${c.gameId}/${c.node} ${k}=${v}`)); });
    expect(empty).toEqual([]);
  });

  it('a column\u2019s states count the rows the list shows', () => {
    const idx = indexRoom(story[0]);
    render(<LensSheet idx={idx} facet={0} active={{}} onPick={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('All states').closest('button')?.textContent).toBe(`All states${idx.storyEntries.length}`);
  });


  it('a column offers Reported done where a row is, and its states add up to the whole list', () => {
    const real = indexRoom(story[0]);
    const idx = { ...real, storyEntries: real.storyEntries.map((d, i) => (i < 2 ? { ...d, row: { ...d.row, coverage: { ...d.row.coverage, [real.fs[0].key]: 'reported' as const } } } : d)) };
    render(<LensSheet idx={idx} facet={0} active={{}} onPick={vi.fn()} onClose={vi.fn()} />);
    const count = (b: Element) => Number(b.querySelector('b')?.textContent);
    const [all, gap, ...states] = [...screen.getByText('All states').closest('button')!.parentElement!.children];
    expect(states.find((b) => b.textContent?.startsWith('Reported done') || b.textContent?.includes('Reported done'))).toBeDefined();
    expect(count(gap)).toBeLessThanOrEqual(count(all));
    expect(states.reduce((n, b) => n + count(b), 0)).toBe(count(all));
  });
});

describe('filters of every room', () => {
  it('are named in words, never in the file\u2019s own tokens', () => {
    const raw = FIXTURE_GAME_IDS.flatMap((g) => floorFixture(g).l1).flatMap((c) => {
      const idx = indexRoom(c);
      return idx.options.flatMap(([k, vs]) => vs.map((v) => filterWords(idx, k, v)).filter((w) => /^[a-z]+(?:[-_][a-z]+)+$|^(?:true|false)$/i.test(w)).map((w) => `${c.gameId}/${c.node} ${k}: ${w}`));
    });
    expect(raw).toEqual([]);
  });

  it('name an act as the room does', () => {
    const c = floorFixture('rtai').l1.find((x) => x.node === 'acts'), head = c?.rows.find((r) => r.kind === 'act'), beat = c?.rows.find((r) => r.kind !== 'act');
    if (!c || !head || !beat) throw new Error('no acts room');
    const idx = indexRoom({ ...c, rows: [...c.rows, { ...head, id: 'act2', act: 'act2', name: 'The harbour' }, { ...beat, id: 'b2', act: 'act2' }] });
    render(<FilterSheet idx={idx} title={c.title} active={{}} onApply={vi.fn()} onClose={vi.fn()} />);
    const said = screen.getAllByRole('option').map((o) => o.textContent);
    expect(said).toEqual(expect.arrayContaining([head.name, 'The harbour']));
    expect(said).not.toContain('act2');
  });
});
