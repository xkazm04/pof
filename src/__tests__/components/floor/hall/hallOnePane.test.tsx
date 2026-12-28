/** The Hall on a phone: the list or the matter, never both, and a way back by button, key and history (round floor-phone). */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp from '@/components/floor/hall/HallApp';
import { isMatter, paneOf } from '@/components/floor/hall/onePane';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { fixtureSource } from '@/components/floor/data/floorSource';
import type { HallKind } from '@/lib/floor/url';

type Item = { kind: HallKind; id: string };
const phone = (on: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('max-width'), addEventListener: () => {}, removeEventListener: () => {} }));

beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => phone(true));
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

async function hall(item?: Item) {
  const moves: (Item | null)[] = [], onExit = vi.fn();
  const view = render(<HallApp source={fixtureSource} gameId="castra-clausa" item={item} onSelect={onSelect} onExit={onExit} onOpen={() => {}} />);
  function onSelect(to: Item | null) {
    moves.push(to);
    view.rerender(<HallApp source={fixtureSource} gameId="castra-clausa" item={to ?? undefined} onSelect={onSelect} onExit={onExit} onOpen={() => {}} />);
  }
  const root = view.getByTestId('floor-hall');
  await waitFor(() => expect(root.querySelector('[data-role="hall-docket-item"]')).not.toBeNull());
  await act(async () => {});
  return { ...view, root, moves, onExit, pane: () => root.dataset.pane, row: (n: number) => root.querySelectorAll<HTMLElement>('[data-role="hall-docket-item"]')[n], toList: () => root.querySelector<HTMLElement>('[data-role="hall-to-list"]') };
}
const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

describe('the Hall on a phone', () => {
  it('opens on the list; a row opens its matter with the focus on the question; "All items" leads back to that row', async () => {
    const h = await hall();
    expect([h.pane(), h.toList()]).toEqual(['list', null]);
    const id = h.row(1).dataset.entry;
    fireEvent.click(h.row(1));
    expect(h.pane()).toBe('matter');
    expect(document.activeElement?.id).toBe('hall-question');
    fireEvent.click(h.toList() as HTMLElement);
    expect([h.pane(), h.moves.at(-1)]).toEqual(['list', null]);
    expect((document.activeElement as HTMLElement).dataset.entry).toBe(id);
  });

  it('Enter on the row in focus opens its matter, also the one that is current already', async () => {
    const h = await hall();
    const row = h.root.querySelector<HTMLElement>('[data-role="hall-docket-item"][aria-current="true"]')!;
    row.focus();
    key('Enter');
    expect(h.pane()).toBe('matter');
  });

  it('a link to a matter opens the matter', async () => {
    const h = await hall({ kind: 'decision', id: 'castra-clausa:vision.pitch' });
    expect(h.pane()).toBe('matter');
  });

  it('Esc walks from the matter to the list, then to the plan; "/" brings the list with its search', async () => {
    const h = await hall({ kind: 'decision', id: 'castra-clausa:vision.pitch' });
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    key('Escape');
    expect([h.pane(), h.onExit.mock.calls.length]).toEqual(['list', 0]);
    key('Escape');
    expect(h.onExit).toHaveBeenCalledOnce();
    fireEvent.click(h.row(0));
    key('/');
    expect(h.pane()).toBe('list');
    await waitFor(() => expect(document.activeElement).toBe(h.root.querySelector('input[type="search"]')));
  });

  it('a wide window has no pane and no way back to a list that is there already', async () => {
    phone(false);
    const h = await hall({ kind: 'decision', id: 'castra-clausa:vision.pitch' });
    expect([h.pane(), h.toList()]).toEqual([undefined, null]);
    key('Escape');
    expect(h.onExit).toHaveBeenCalledOnce();
  });
});

describe('which pane shows', () => {
  it('a section is the list, an item its matter, an empty view its message, an empty search the list it is typed in', () => {
    const some = { active: true, search: '' };
    expect([isMatter(undefined), isMatter({ kind: 'section' }), isMatter({ kind: 'voice' })]).toEqual([false, false, true]);
    expect([paneOf(undefined, some), paneOf({ kind: 'section' }, some), paneOf({ kind: 'operation' }, some)]).toEqual(['list', 'list', 'matter']);
    expect([paneOf({ kind: 'operation' }, { active: false, search: '' }), paneOf(undefined, { active: false, search: 'zzz' })]).toEqual(['empty', 'list']);
  });
});
