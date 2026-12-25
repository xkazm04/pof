/** What Find shows stays true: what waits follows the Hall, every game gets old, and a failed part is said and kept. */
import { createRef } from 'react';
import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidateFloor, refreshFloor } from '@/components/floor/data/floorSource';
import { useFindIndex } from '@/components/floor/find/useFindIndex';
import { FindDialog, type FindHandle } from '@/components/floor/find/FindDialog';
import { homeSections } from '@/components/floor/find/groups';
import { buildDocket, queueOf } from '@/components/floor/hall/docket';
import { floorRoutes } from '@/lib/floor/routes';
import { asked, serve, served } from './serve';

let later = 0;
const real = Date.now.bind(Date);
beforeAll(serve);
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => { later += 600_000; vi.spyOn(Date, 'now').mockImplementation(() => real() + later); asked.length = 0; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const queue = (g: string) => queueOf(buildDocket(served(g).hall, served(g).l0), new Set()).map((e) => e.id);
const open = (...ids: string[]) => renderHook(() => useFindIndex(ids[0], ids));
type Hook = ReturnType<typeof open>;
const waiting = (h: Hook) => { const w = h.result.current.waiting; return Array.isArray(w) ? w.map((d) => d.id) : w; };
const names = (h: Hook, g: string) => (h.result.current.indexes.find((x) => x.gameId === g)?.docs ?? []).filter((d) => d.kind === 'row').map((d) => d.name);
const settled = (h: Hook) => waitFor(() => expect(h.result.current.reading).toBeNull(), { timeout: 5000 });
/** The first decision of the queue, answered on the server. */
function answer(g: string): string {
  const id = queue(g).find((x) => served(g).hall.decisions.some((d) => d.id === x)) as string;
  const d = served(g).hall.decisions.find((x) => x.id === id) as { settled: boolean; state: string };
  served(g).hall = { ...served(g).hall, decisions: served(g).hall.decisions.map((x) => (x.id === id ? { ...x, ...d, settled: true, state: 'decided', stateLabel: 'Decided' } : x)) } as never;
  return id;
}
const rename = (g: string, room: string, name: string) => {
  const c = served(g).rooms.get(room) as { rows: { name: string }[] };
  served(g).rooms.set(room, { ...c, rows: c.rows.map((r, i) => (i ? r : { ...r, name })) });
};
const rowsOf = (g: string, room: string) => (served(g).rooms.get(room) as { rows: { name: string }[] }).rows.map((r) => r.name);

describe('what waits for you', () => {
  it('is the Hall queue, and an answered item is never shown as waiting again', async () => {
    const h = open('ans');
    await settled(h);
    expect(waiting(h)).toEqual(queue('ans'));
    const id = answer('ans');
    act(() => invalidateFloor('ans'));
    expect(waiting(h)).toBe('checking');
    const own = h.result.current.own;
    const home = homeSections(own, [], '', h.result.current.waiting).find((s) => s.key === 'waits');
    expect(home).toMatchObject({ aside: 'Checking\u2026', items: [] });
    await waitFor(() => expect(Array.isArray(h.result.current.waiting)).toBe(true));
    expect(waiting(h)).toEqual(queue('ans'));
    expect(waiting(h)).not.toContain(id);
  });

  it('follows an answer given while Find was closed, and an agent write while it is open', async () => {
    const first = open('closed');
    await settled(first);
    first.unmount();
    const one = answer('closed');
    invalidateFloor('closed');
    const h = open('closed');
    expect(waiting(h) === 'checking' || !(waiting(h) as string[]).includes(one)).toBe(true);
    await waitFor(() => expect(waiting(h)).toEqual(queue('closed')));
    const two = answer('closed');
    act(() => refreshFloor('closed', [floorRoutes.hall('closed')]));
    await waitFor(() => expect(waiting(h)).not.toContain(two));
    expect(waiting(h)).toEqual(queue('closed'));
  });

  it('says it could not check when the Hall does not answer after a write', async () => {
    const h = open('nohall');
    await settled(h);
    served('nohall').down.set('hall', 500);
    act(() => invalidateFloor('nohall'));
    await waitFor(() => expect(waiting(h)).toBe('unread'));
    expect(h.result.current.old).toMatchObject({ parts: 1 });
  });
});

describe('reading again', () => {
  it('keeps the lines of a part that failed, takes every other, and asks only that part at the next opening', async () => {
    const first = open('part');
    await settled(first);
    first.unmount();
    const lost = rowsOf('part', 'characters')[0];
    served('part').down.set('room:characters', 500);
    rename('part', 'characters', 'Not yet seen');
    const other = [...served('part').rooms.keys()].find((r) => r !== 'characters' && rowsOf('part', r).length && served('part').l0.areas.some((a) => a.id === r)) as string;
    rename('part', other, 'Freshly renamed');
    later += 61_000;
    const readAt = Date.now();
    const h = open('part');
    await waitFor(() => expect(h.result.current.old).not.toBeNull());
    expect(names(h, 'part')).toContain('Freshly renamed');
    expect(names(h, 'part')).toContain(lost);
    expect(h.result.current.old?.parts).toBe(1);
    expect(h.result.current.old?.since).toBeLessThan(readAt);
    h.unmount();
    asked.length = 0;
    served('part').down.clear();
    const again = open('part');
    await waitFor(() => expect(names(again, 'part')).toContain('Not yet seen'));
    expect(asked.filter((u) => u.includes('/floor/l1/'))).toEqual([floorRoutes.l1('part', 'characters')]);
    expect(again.result.current.old).toBeNull();
    expect(again.result.current.failed).toBe(0);
  });

  it('drops a part that is gone', async () => {
    const first = open('gone');
    await settled(first);
    first.unmount();
    const lost = rowsOf('gone', 'characters')[0];
    served('gone').down.set('room:characters', 404);
    later += 61_000;
    const h = open('gone');
    await waitFor(() => expect(names(h, 'gone')).not.toContain(lost));
    expect(h.result.current.failed).toBe(0);
    expect(h.result.current.old).toBeNull();
  });

  it('keeps a game it can not open any more and says from when it is', async () => {
    const first = open('shut');
    await settled(first);
    const before = names(first, 'shut');
    first.unmount();
    served('shut').down.set('l0', 500);
    later += 61_000;
    const h = open('shut');
    await waitFor(() => expect(h.result.current.old).toMatchObject({ parts: 0, title: 'shut' }));
    expect(names(h, 'shut')).toEqual(before);
    expect(h.result.current.failed).toBe(1);
  });

  it('reads another game again once it is old, one game at a time', async () => {
    const first = open('mine', 'theirs');
    await waitFor(() => expect(first.result.current.indexes).toHaveLength(2));
    await settled(first);
    first.unmount();
    rename('theirs', 'characters', 'Their new name');
    later += 61_000;
    asked.length = 0;
    const h = open('mine', 'theirs');
    await waitFor(() => expect(names(h, 'theirs')).toContain('Their new name'));
    const theirs = asked.findIndex((u) => u.includes('/games/theirs/'));
    expect(asked.slice(theirs).some((u) => u.includes('/games/mine/'))).toBe(false);
  });

  it('costs one conditional request per model of each game', async () => {
    const first = open('cost', 'cost2');
    await settled(first);
    const once = asked.length;
    first.unmount();
    later += 61_000;
    asked.length = 0;
    open('cost', 'cost2');
    await new Promise((go) => { setTimeout(go, 500); });
    const models = served('cost').l0.areas.length + 6; // plan, directory, lore, story, combat test, Hall and one per room
    expect(once).toBe(2 * models);
    expect(asked.length).toBe(2 * models);
  });
});

describe('the selection', () => {
  it('stays on the line the owner chose when the results are read again', async () => {
    const handle = createRef<FindHandle>();
    const { container } = render(<FindDialog handle={handle} gameId="sel" games={[{ id: 'sel', title: 'sel' }]} art={() => ({ src: 'a.webp' })} media={(g, p) => `${g}/${p}`} onOpen={() => {}} onClose={() => {}} />);
    const picked = () => container.querySelector('[role="option"][aria-selected="true"]');
    await waitFor(() => expect(container.querySelector('[role="status"]')?.textContent).toMatch(/places to go$/), { timeout: 5000 });
    act(() => handle.current?.move(1));
    act(() => handle.current?.move(1));
    act(() => handle.current?.move(1));
    const chosen = picked()?.textContent;
    const at = picked()?.id;
    act(() => handle.current?.move(1));
    act(() => handle.current?.move(-1));
    expect(picked()?.id).toBe(at);
    // The first line that waits is answered: every line below it moves up, the chosen one stays chosen.
    answer('sel');
    act(() => invalidateFloor('sel'));
    await waitFor(() => expect(container.querySelector('[role="status"]')?.textContent).not.toContain('Checking'));
    expect(picked()?.textContent).toBe(chosen);
    expect(container.querySelectorAll('[role="option"][aria-selected="true"]')).toHaveLength(1);
  });
});
