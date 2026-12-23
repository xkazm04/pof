/** The rooms by keyboard and by ear: every list is walked to its end, every switch says whether it is on. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { MastKpis } from '@/components/floor/rooms/mast/RoomMast';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });

const all = (c: HTMLElement, sel: string) => [...c.querySelectorAll<HTMLElement>(sel)];
const key = (k: string) => act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
const serve = (node: string, change: (c: FloorL1) => FloorL1): FloorSource => ({ ...fixtureSource, l1: async (g, room) => (room === node ? { ok: true, data: change(floorFixture('rtai').l1.find((c) => c.node === node) as FloorL1) } : fixtureSource.l1(g, room)) });
async function open(room: string, list = '', source: FloorSource = fixtureSource) {
  window.history.replaceState(null, '', `/layout?v=cockpit&g=rtai&at=${room}${list}`);
  const page = (s: FloorSource) => <RoomPage source={s} gameId="rtai" room={room} onOpen={vi.fn()} onBack={vi.fn()} onRoom={vi.fn()} theme={null} />;
  const r = render(page(source));
  await waitFor(() => expect(r.container.querySelector('[data-role="l1-mast"]')).not.toBeNull());
  await act(async () => {});
  return { c: r.container, again: async (s: FloorSource) => { r.rerender(page(s)); await act(async () => { await new Promise((x) => setTimeout(x, 30)); }); } };
}

describe('the arrows and End reach every record', () => {
  it('a record without a page takes the focus among cards', async () => {
    const { c } = await open('characters', '&list=characters&as=cards');
    const cards = all(c, '[data-role="l1-card"]'), i = cards.findIndex((x) => x.tagName === 'ARTICLE');
    expect(i).toBeGreaterThanOrEqual(0);
    act(() => cards[i].focus());
    expect(document.activeElement).toBe(cards[i]);
  });

  it('a picture that is still missing does not stop the walk', async () => {
    const { c } = await open('characters', '&list=characters&as=pictures', serve('characters', (x) => ({ ...x, rows: x.rows.map((r, n) => ({ ...r, image: n % 2 ? '' : 'a.png' })) })));
    const tiles = all(c, '[data-role="l1-picture"]'), i = tiles.findIndex((x) => x.tagName === 'BUTTON' && x.textContent?.includes('No picture yet'));
    expect(i).toBeGreaterThanOrEqual(0);
    act(() => tiles[i].focus());
    expect(document.activeElement).toBe(tiles[i]);
    expect(tiles[i].getAttribute('aria-disabled')).toBe('true');
  });

  it('End goes to the last act', async () => {
    const { c } = await open('acts', '', serve('acts', (x) => {
      const head = x.rows.find((r) => r.kind === 'act') as FloorL1['rows'][number];
      return { ...x, rows: [...x.rows, { ...head, id: 'act2', act: 'act2', name: 'The harbour' }, { ...head, id: 'act3', act: 'act3', name: 'The bridge' }] };
    }));
    const acts = all(c, '[data-role="l1-act"]');
    expect(acts).toHaveLength(3);
    act(() => acts[0].focus());
    key('End');
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(document.activeElement).toBe(acts[2]);
  });
});

describe('an act list by Tab', () => {
  it('each act is three stops however many beats it has; the arrows walk the beats', async () => {
    const { c } = await open('acts', '', serve('acts', (x) => {
      const head = x.rows.find((r) => r.kind === 'act') as FloorL1['rows'][number], beat = x.rows.find((r) => r.kind !== 'act') as FloorL1['rows'][number];
      const more = ['act2', 'act3'].flatMap((a) => [{ ...head, id: a, act: a, name: a }, ...Array.from({ length: 12 }, (_, i) => ({ ...beat, id: `${a}-${i}`, act: a }))]);
      return { ...x, rows: [...x.rows, ...more] };
    }));
    const line = all(c, '[data-role="l1-act"]')[1].parentElement as HTMLElement, stops = () => all(line, 'a, button').filter((x) => x.tabIndex === 0);
    expect(all(line, 'a, button').length).toBe(14);
    expect(stops()).toHaveLength(3);
    act(() => stops()[1].focus());
    const from = document.activeElement;
    key('ArrowRight');
    expect(document.activeElement).toBe(from?.nextElementSibling);
    expect(stops()).toHaveLength(3);
    key('ArrowLeft');
    expect(document.activeElement).toBe(from);
  });
});

describe('the wing\u2019s rooms', () => {
  it('bring the open room into their row, which scrolls on a phone', async () => {
    const seen: string[] = [], was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this.textContent ?? ''); };
    try {
      await open('characters');
      expect(seen.filter((x) => x.startsWith('Characters')).length).toBe(1);
    } finally { Element.prototype.scrollIntoView = was; }
  });
});

describe('what is on is said', () => {
  it('a figure that filters the room says whether it is pressed', () => {
    const { container: c } = render(<MastKpis items={[{ key: 'misses', n: '2', label: 'Misses' }, { key: 'meets', n: '5', label: 'Meets' }]} picked="misses" onPick={vi.fn()} />);
    expect(all(c, 'button').map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('the coverage slider names its record from the start, and still does after the list got shorter', async () => {
    const { c, again } = await open('characters');
    const slider = () => c.querySelector('[role="slider"]') as HTMLElement;
    expect(slider().getAttribute('aria-valuetext')).toBeTruthy();
    act(() => slider().focus());
    key('End');
    expect(slider().getAttribute('aria-valuenow')).toBe('8');
    await again(serve('characters', (x) => ({ ...x, rows: x.rows.slice(0, 2) })));
    expect(slider().getAttribute('aria-valuemax')).toBe('2');
    expect(Number(slider().getAttribute('aria-valuenow'))).toBeLessThanOrEqual(2);
    expect(() => key('Enter')).not.toThrow();
    fireEvent.blur(slider());
  });
});
