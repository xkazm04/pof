/** What is chosen on a diagram: kept in the address, taken into a thought, taken out again. */
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CreateThoughtBodySchema } from '@pof-std/contracts';
import GraphPage from '@/components/floor/l2/graph';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { HandedList } from '@/components/floor/thoughts/HandedList';
import { hrefWithAt } from '@/components/floor/shell/route';
import { partsOfPage } from '@/lib/floor/parts';
import type { GraphItem } from '@/lib/floor/model/l2/graph';
import { PART_PARAM, withPart } from '@/lib/floor/url';

let posts: Record<string, unknown>[] = [];
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
beforeEach(() => {
  posts = [];
  thoughtMemory.forget();
  window.history.replaceState(null, '', '/?g=pof&at=quests/graph:d1');
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return json({ success: true, data: { token: 'tok' } });
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return json({ success: true, data: { thought: { id: 't-0000aaaa' } } });
    }
    return json({ success: false, error: 'offline' }, 503);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const item: GraphItem = {
  kind: 'graph', title: 'Quest giver', form: 'dialogue', family: 'Dialogue', purpose: 'A talk.', steps: [], l1: { node: 'dialog-trees', id: 'd1', name: 'Quest giver' },
  graph: {
    entry: 'a', relation: 'own', words: { node: 'line', nodes: 'lines', edge: 'branch', edges: 'branches' },
    nodes: [{ id: 'a', title: 'Who is this?', speaker: 'Vael', role: 'entry' }, { id: 'b', title: 'Nobody', speaker: 'Vael', role: 'step' }, { id: 'c', title: 'Bye', role: 'end' }],
    edges: [{ id: 'e0', from: 'a', to: 'b', kind: 'choice', label: 'Ask' }, { id: 'e1', from: 'a', to: 'c', kind: 'choice', label: 'Leave' }],
  },
  checks: [{ key: 'dead', tone: 'warn', title: 'Dead ends', text: 'Two have no way out.', nodes: ['b', 'c'] }],
} as GraphItem;

const part = () => new URLSearchParams(window.location.search).get(PART_PARAM);
const node = (c: HTMLElement, id: string) => c.querySelector<HTMLButtonElement>(`[data-node="${id}"]`)!;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

function mount() {
  thoughtMemory.look('pof', { room: 'dialog-trees', roomName: 'Dialogue', id: 'd1', name: 'Quest giver', open: [], page: { kind: 'graph', key: 'd1' }, steps: [], parts: partsOfPage(item) });
  const ctx = { gameId: 'pof', dir: null, page: { kind: 'graph', key: 'd1', gameId: 'pof', item }, open: vi.fn(), dialog: vi.fn() } as Partial<DeskContext> as DeskContext;
  const handle = createRef<ThoughtsHandle>();
  return { ...render(<><Thoughts handle={handle} gameId="pof" title="PoF" room="quests" demo={false} /><GraphPage ctx={ctx} item={item} /></>), handle };
}

describe('what is chosen on a diagram', () => {
  it('is in the address without a history entry, opens again from it, and leaves with unselect', () => {
    const { container: c } = mount();
    press('Details');
    const before = window.history.length;
    fireEvent.click(node(c, 'a'));
    expect(part()).toBe('node:a');
    fireEvent.click(node(c, 'b'));
    expect(part()).toBe('node:b');
    expect(window.history.length).toBe(before);
    expect(node(c, 'b').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(node(c, 'b'));
    expect(part()).toBeNull();

    cleanup();
    window.history.replaceState(null, '', `/${withPart(window.location.search, 'rule:a>b')}`);
    const again = mount();
    expect(again.container.querySelector('[data-edge="e0"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(hrefWithAt({ layer: 'room', room: 'quests' })).not.toContain('part=');
  });

  it('opens without a part the record does not have, and says so', () => {
    window.history.replaceState(null, '', '/?g=pof&at=quests/graph:d1&part=node:zz');
    const { container: c } = mount();
    expect(c.textContent).toContain('The line this link names is not in this record now.');
    act(() => thoughtMemory.tell('pof'));
    expect(thoughtMemory.of('pof').records?.part).toBeUndefined();
  });

  it('goes with the words by name, and can be taken off', async () => {
    const { container: c, handle } = mount();
    press('Details');
    fireEvent.click(node(c, 'a'));
    act(() => handle.current?.open());
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Quest giver \u00b7 line \u201CWho is this?\u201D');
    fireEvent.change(screen.getByLabelText('What should be made or changed?'), { target: { value: 'Warmer' } });
    await act(async () => { press('Send'); });
    expect(CreateThoughtBodySchema.parse(posts[0]).records?.part).toEqual({ type: 'node', id: 'a', name: 'line \u201CWho is this?\u201D' });

    act(() => handle.current?.open());
    press('Leave out the box, keep the record');
    expect(screen.getByRole('dialog').textContent).not.toContain('Who is this?\u201D');
    fireEvent.change(screen.getByLabelText('What should be made or changed?'), { target: { value: 'Again' } });
    await act(async () => { press('Send'); });
    expect(CreateThoughtBodySchema.parse(posts[1]).records).not.toHaveProperty('part');
  });

  it('a check steps through every box it is about, and can be the thing spoken about', () => {
    const { container: c } = mount();
    press('Details');
    press('Show on the diagram (1 of 2)');
    expect(part()).toBe('node:b');
    press('Show the next one (2 of 2)');
    expect(part()).toBe('node:c');
    press('Show the next one (1 of 2)');
    expect(part()).toBe('node:b');

    press('Tell an agent about this check: Dead ends');
    expect(part()).toBe('check:dead');
    expect(c.querySelector('li[aria-current]')?.textContent).toContain('(chosen)');
    expect(thoughtMemory.of('pof').records?.part).toEqual({ type: 'check', id: 'dead', name: 'check \u201CDead ends\u201D' });
    expect(screen.getByRole('dialog').textContent).toContain('Leave out the check');
  });

  it('is kept on the link from the Hall', () => {
    const onOpen = vi.fn();
    render(<HandedList onOpen={onOpen} handed={{ roomName: 'Dialogue', items: [{ id: 'd1', name: 'Quest giver', open: [], at: { room: 'quests', kind: 'graph', key: 'd1' }, part: { type: 'node', id: 'a', name: 'line A' } }] }} />);
    const link = screen.getByRole('link', { name: 'Quest giver' });
    expect(link.getAttribute('href')).toContain('&part=node:a');
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith('quests', 'graph', 'd1');
    expect(part()).toBe('node:a');
  });
});
