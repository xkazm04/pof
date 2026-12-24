/** "Hand 40 to an agent": the room's listed records go into the one composer, and only the ticked ones are sent. */
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CreateThoughtBodySchema, THOUGHT_RECORDS_MAX } from '@pof-std/contracts';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { HandedList } from '@/components/floor/thoughts/HandedList';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

let posts: Record<string, unknown>[] = [];
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  posts = [];
  thoughtMemory.forget();
  window.history.replaceState(null, '', '/?g=rtai');
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return json({ success: true, data: { token: 'tok' } });
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return json({ success: true, data: { thought: { id: 't-0000aaaa' } } });
    }
    return json({ success: false, error: 'offline' }, 503);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });

/** The characters rows, `n` times over. */
const times = (n: number): FloorSource => ({
  ...fixtureSource,
  l1: async (g, room) => {
    const c = floorFixture('rtai').l1.find((x) => x.node === room) as FloorL1;
    return room === 'characters'
      ? { ok: true, data: { ...c, rows: Array.from({ length: n }, (_, i) => c.rows.map((r) => ({ ...r, id: `${r.id}-${i}` }))).flat() } }
      : fixtureSource.l1(g, room);
  },
});

async function mount(source: FloorSource = fixtureSource, room = 'characters', demo = false) {
  const handle = createRef<ThoughtsHandle>();
  const view = render(
    <>
      <Thoughts handle={handle} gameId="rtai" title="RTAI" room={room} demo={demo} />
      <RoomPage source={source} gameId="rtai" room={room} onOpen={vi.fn()} onBack={vi.fn()} theme={null} />
    </>,
  );
  await waitFor(() => expect(view.container.querySelector('[data-role="l1-mast"], [data-testid="room-empty"]')).not.toBeNull());
  await act(async () => {});
  return { ...view, handle };
}

const button = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('[data-role="l1-hand"]');
const sendButton = () => screen.getByRole('button', { name: /^Send(ing)?$/ }) as HTMLButtonElement;
const words = () => screen.getByLabelText('What should be made or changed?');
const type = (v: string) => fireEvent.change(words(), { target: { value: v } });
const boxes = () => [...document.querySelectorAll<HTMLInputElement>('[data-role="thought-records"] input[type="checkbox"]')];
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('handing records to an agent', () => {
  it('offers every listed record, follows the search, and sends the ticked ones with the filter in words', async () => {
    const { container: c } = await mount(times(20));
    expect(button(c)?.getAttribute('aria-label')).toBe('Hand 160 records to an agent');
    expect(button(c)?.textContent).toBe('Hand 160 to an agent');
    fireEvent.change(c.querySelector('[data-role="l1-search"]') as HTMLInputElement, { target: { value: 'kerf' } });
    await waitFor(() => expect(button(c)?.textContent).toBe('Hand 20 to an agent'));
    button(c)!.focus();
    fireEvent.click(button(c)!);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('20 records from Characters');
    expect(dialog.textContent).toContain('Listed as: search \u201Ckerf\u201D');
    expect((screen.getByRole('radio', { name: 'Character' }) as HTMLInputElement).checked).toBe(true);
    expect(dialog.textContent).toContain('Write what should be done with these records');
    expect(sendButton().disabled).toBe(true);
    type('Draw these');
    fireEvent.click(boxes()[0]);
    expect(dialog.textContent).toContain('19 records from Characters (of 20)');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(posts).toHaveLength(1);
    const body = CreateThoughtBodySchema.parse(posts[0]);
    expect(body.records).toMatchObject({ room: 'characters', filter: 'search \u201Ckerf\u201D' });
    expect(body.records?.items).toHaveLength(19);
    expect(thoughtMemory.of('rtai').records).toBeNull();
  });

  it('takes all pages, refuses more than the limit and an empty choice, and says why', async () => {
    const { container: c } = await mount(times(30));
    fireEvent.click(button(c)!);
    type('All of them');
    expect(boxes()).toHaveLength(240);
    expect(screen.getByRole('alert').textContent).toContain(`at most ${THOUGHT_RECORDS_MAX} records and 240 are chosen. Take 40 out`);
    expect(sendButton().disabled).toBe(true);
    press('None');
    expect(screen.getByRole('alert').textContent).toContain('No record is chosen');
    expect(sendButton().disabled).toBe(true);
    fireEvent.click(boxes()[3]);
    expect(sendButton().disabled).toBe(false);
    press('All');
    expect(boxes().every((b) => b.checked)).toBe(true);
    expect(posts).toHaveLength(0);
  });

  it('keeps the words and records on close, shows them on a later plain open, and removes them with one press', async () => {
    const { container: c, handle } = await mount();
    button(c)!.focus();
    fireEvent.click(button(c)!);
    type('Keep me');
    press('Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(button(c));
    act(() => handle.current?.open());
    expect(screen.getByRole('dialog').textContent).toContain('8 records from Characters');
    expect((words() as HTMLTextAreaElement).value).toBe('Keep me');
    press('Remove the records');
    expect(screen.getByRole('dialog').textContent).not.toContain('records from Characters');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(posts[0]).not.toHaveProperty('records');
  });

  it('hands a damaged record over as one that can not be read, marked as in the table', async () => {
    const damaged: FloorSource = {
      ...fixtureSource,
      l1: async (g, room) => {
        const c = floorFixture('rtai').l1.find((x) => x.node === room) as FloorL1;
        return room === 'characters'
          ? { ok: true, data: { ...c, rows: c.rows.slice(0, 3).map((r, i) => (i ? r : { ...r, unreadable: true })) } }
          : fixtureSource.l1(g, room);
      },
    };
    const { container: c } = await mount(damaged);
    expect(c.querySelector('[data-role="l1-card"][data-damaged]')?.textContent).toContain('Can not be read');
    fireEvent.click(button(c)!);
    expect(thoughtMemory.of('rtai').records?.items[0].open).toEqual(['This record can not be read']);
    expect(screen.getByRole('dialog').textContent).toContain('This record can not be read');
  });

  it('is not offered on staged data', async () => {
    const { container: c } = await mount(fixtureSource, 'characters', true);
    expect(button(c)).toBeNull();
  });
});

describe('the list on the thought\u2019s page', () => {
  it('links each record to its page and names, without a link, one that is gone', () => {
    const onOpen = vi.fn();
    const { container: c } = render(<HandedList onOpen={onOpen} handed={{ roomName: 'Props', filter: 'Incomplete only', items: [
      { id: 'lamp', name: 'Lamp', open: [], at: { room: 'props', kind: 'record', key: 'props.lamp' } },
      { id: 'crate', name: 'Crate', open: [], gone: true },
    ] }} />);
    expect(c.textContent).toContain('about 2 records in Props');
    expect(c.textContent).toContain('no longer in Props');
    const links = c.querySelectorAll('a');
    expect(links).toHaveLength(1);
    fireEvent.click(links[0]);
    expect(onOpen).toHaveBeenCalledWith('props', 'record', 'props.lamp');
  });
});
