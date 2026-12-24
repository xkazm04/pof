/** A thought from a record: which record each kind of page names, the control, the list that must not be lost. */
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CreateThoughtBodySchema } from '@pof-std/contracts';
import L2Page from '@/components/floor/l2/L2Page';
import { openThoughtsAbout } from '@/components/floor/l2/TellAbout';
import { recordTarget } from '@/components/floor/l2/recordTarget';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import type { Directory, DirEntry } from '@/components/floor/l2/directory';
import { ProblemList } from '@/components/floor/l2/dimension/sections';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { HandedList } from '@/components/floor/thoughts/HandedList';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { FIXTURE_GAME_IDS, floorFixture } from '@/lib/floor/fixtures';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import type { FloorHall, FloorL2 } from '@/lib/floor/types';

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

/** The directory the page builds for a source with no directory of its own. */
function directoryOf(gameId: (typeof FIXTURE_GAME_IDS)[number]): Directory {
  const f = floorFixture(gameId);
  const entries: DirEntry[] = [];
  const rooms: Record<string, string> = {};
  for (const [room, rows] of Object.entries(f.l2.index)) {
    const l1 = f.l1.find((x) => x.node === room);
    if (l1) rooms[room] = l1.title;
    for (const [rowId, pages] of Object.entries(rows)) {
      const name = l1?.rows.find((r) => r.id === rowId)?.name;
      for (const p of pages) entries.push({ room, rowId, kind: p.kind, key: p.key, name: name || p.key });
    }
  }
  return { gameId, index: f.l2.index, entries, rooms };
}

describe('which record a page is', () => {
  it('names the record of every kind of fixture page, or offers nothing with a known reason', () => {
    const named = new Set<string>();
    const none: Record<string, Set<string>> = {};
    for (const gameId of FIXTURE_GAME_IDS) {
      const f = floorFixture(gameId), dir = directoryOf(gameId);
      for (const page of f.l2.pages) {
        const kind = page.item.kind, own = dir.entries.filter((e) => e.kind === kind && e.key === page.key);
        const room = own[0]?.room ?? 'vision';
        const collection = f.l1.find((x) => x.node === room) ?? null;
        const t = recordTarget(dir, collection, page, room, kind, page.key);
        if (!t) {
          (none[kind] ??= new Set()).add(kind === 'dimension' ? 'a decision' : own.length ? 'no such row' : 'no row opens it');
          continue;
        }
        named.add(kind);
        expect(own.some((e) => e.room === t.room && e.rowId === t.id), `${gameId} ${kind}:${page.key}`).toBe(true);
        const row = f.l1.find((x) => x.node === t.room)?.rows.find((r) => r.id === t.id);
        if (row) expect(t.name).toBe(row.name);
      }
    }
    expect([...named].sort()).toEqual(['ability', 'achievement', 'character', 'economy', 'questmap', 'spell', 'weapon', 'zone']);
    // The trimmed fixtures index only some rows; the game's graphics page opens from no row at all.
    expect(Object.fromEntries(Object.entries(none).map(([k, v]) => [k, [...v]]))).toEqual({ economy: ['no row opens it'], graphics: ['no row opens it'], questmap: ['no row opens it'] });
  });
});

const pageOf = (kind: string, key: string, item: object = {}) => ({ gameId: 'g', key, item: { kind, ...item } }) as unknown as FloorL2;
const entry = (room: string, rowId: string, kind: string, key: string): DirEntry => ({ room, rowId, kind, key, name: key });

describe('a page keyed differently from its row', () => {
  const dir: Directory = { gameId: 'g', index: {}, rooms: { quests: 'Quests', acts: 'Acts', dialogue: 'Dialogue' }, entries: [
    entry('acts', 'q-7', 'quest', '7'), entry('quests', 'q-7', 'quest', '7'), entry('dialogue', 'line-1', 'audio', 'l1'),
  ] };
  it('is named by the row of the room in the address, also a room drawn inside it', () => {
    expect(recordTarget(dir, null, pageOf('quest', '7', { title: 'The heist' }), 'quests', 'quest', '7')).toMatchObject({ room: 'quests', id: 'q-7', name: 'The heist' });
    expect(recordTarget(dir, null, pageOf('audio', 'l1'), 'quests', 'audio', 'l1')).toMatchObject({ room: 'dialogue', id: 'line-1' });
    expect(recordTarget(dir, null, pageOf('quest', '9'), 'quests', 'quest', '9')).toBeNull();
  });
});

/** A character's page opened from a row with another id, so the key is not what the server is sent. */
function otherKey(): { room: string; kind: string; key: string; rowId: string; name: string } {
  const f = floorFixture('rtai');
  const page = f.l2.pages.find((p) => p.item.kind === 'character' && p.key in (f.l2.index.characters ?? {}))!;
  const row = f.l1.find((x) => x.node === 'characters')!.rows.find((r) => r.id !== page.key)!;
  return { room: 'characters', kind: 'character', key: page.key, rowId: row.id, name: row.name };
}
const keyedApart: FloorSource = {
  ...fixtureSource,
  l2Index: async () => { const at = otherKey(); return { ok: true, data: { characters: { [at.rowId]: [{ kind: 'character', key: at.key }] } } }; },
};

async function mount(at = otherKey(), source: FloorSource = keyedApart, demo = false) {
  const handle = createRef<ThoughtsHandle>();
  const view = render(
    <>
      <Thoughts handle={handle} gameId="rtai" title="RTAI" room={at.room} demo={demo} />
      <L2Page source={source} gameId="rtai" room={at.room} kind={at.kind} itemKey={at.key} onBack={vi.fn()} onOpen={vi.fn()} />
    </>,
  );
  await waitFor(() => expect(view.container.querySelector('[data-role="l2-now"]')?.textContent).not.toBe(''));
  await act(async () => {});
  return { ...view, handle, at };
}

const tell = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('[data-role="l2-tell"]');
const words = () => screen.getByLabelText('What should be made or changed?') as HTMLTextAreaElement;
const list = () => thoughtMemory.handOver('rtai', { room: 'characters', roomName: 'Characters', items: [{ id: 'a', name: 'A', open: [] }, { id: 'b', name: 'B', open: [] }] });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('the record page\u2019s control', () => {
  it('opens the composer with this one record, sends its row id and page, and gives focus back', async () => {
    const { container: c, at } = await mount();
    const b = tell(c)!;
    expect(b.textContent).toContain('Tell an agent about this');
    b.focus();
    fireEvent.click(b);
    expect(screen.getByRole('dialog').textContent).toContain(`1 record from`);
    expect(screen.getByRole('dialog').textContent).toContain(at.name);
    expect(screen.getByRole('dialog').querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    fireEvent.change(words(), { target: { value: 'Make it darker' } });
    press('Cancel');
    expect(document.activeElement).toBe(b);
    fireEvent.click(b);
    expect(words().value).toBe('Make it darker');
    await act(async () => { press('Send'); });
    expect(CreateThoughtBodySchema.parse(posts[0]).records).toEqual({ room: at.room, items: [{ id: at.rowId, name: at.name }], page: { kind: at.kind, key: at.key } });
  });

  it('is what the shortcut and the + menu do too, and one press removes the record', async () => {
    const { handle, at } = await mount();
    act(() => handle.current?.open());
    expect(screen.getByRole('dialog').textContent).toContain(at.name);
    press('Remove the record');
    expect(screen.getByRole('dialog').querySelector('[data-role="thought-records"]')).toBeNull();
    fireEvent.change(words(), { target: { value: 'About nothing in particular' } });
    await act(async () => { press('Send'); });
    expect(posts[0]).not.toHaveProperty('records');
  });

  it('never drops an unsent list: both stay visible, and the list is still there after the send', async () => {
    const { container: c, at } = await mount();
    act(list);
    fireEvent.change(words(), { target: { value: 'Draw these' } });
    press('Cancel');
    fireEvent.click(tell(c)!);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain(at.name);
    expect(dialog.textContent).toContain('Your list of 2 records from Characters is kept');
    press('Make it about the 2 records from Characters instead');
    expect(dialog.textContent).toContain('2 records from Characters');
    expect(dialog.textContent).toContain(`${at.name} is kept`);
    press(`Make it about ${at.name} instead`);
    expect(words().value).toBe('Draw these');
    await act(async () => { press('Send'); });
    expect(CreateThoughtBodySchema.parse(posts[0]).records?.items).toEqual([{ id: at.rowId, name: at.name }]);
    expect(thoughtMemory.of('rtai').records?.items.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('is not there on staged data, on a missing record or without a composer', async () => {
    const demo = await mount(otherKey(), keyedApart, true);
    expect(tell(demo.container)).toBeNull();
    act(() => demo.handle.current?.open());
    expect(thoughtMemory.of('rtai').records).toBeNull();
    cleanup();
    thoughtMemory.forget();
    thoughtMemory.change('rtai', { canHand: true });
    const gone = render(<L2Page source={fixtureSource} gameId="rtai" room="characters" kind="character" itemKey="nobody-at-all" onBack={vi.fn()} onOpen={vi.fn()} />);
    await waitFor(() => expect(gone.container.textContent).toContain('No character at this address'));
    expect(tell(gone.container)).toBeNull();
  });

  it('says which step of the record the address shows', async () => {
    window.history.replaceState(null, '', '/?g=rtai&step=model');
    thoughtMemory.change('rtai', { canHand: true });
    thoughtMemory.look('rtai', { room: 'r', roomName: 'Boats', id: 'b1', name: 'Skiff', open: [], page: { kind: 'pipeline', key: 'b1' }, steps: ['Lore', 'Model'] });
    thoughtMemory.tell('rtai');
    expect(thoughtMemory.of('rtai').records?.step).toEqual({ slug: 'model', name: 'Model' });
    await thoughtMemory.send('rtai', 'other');
    thoughtMemory.change('rtai', { text: 'Darker' });
    await thoughtMemory.send('rtai', 'other');
    expect(CreateThoughtBodySchema.parse(posts[0]).records?.step).toBe('model');
  });
});

describe('the record page and the Hall', () => {
  it('finds the open thoughts about a record in the Hall the session holds', () => {
    const op = (id: string, open: boolean, room: string) => ({ id, kind: 'thought-recipe', open, at: id, handed: { roomName: 'x', items: [{ id: 'b1', name: 'Skiff', open: [], at: { room, kind: 'pipeline', key: 'b1' } }] } });
    const hall = { operations: [op('g:thought:1', true, 'boats'), op('g:thought:2', false, 'boats'), op('g:thought:3', true, 'other')] } as unknown as FloorHall;
    const target = { room: 'boats', roomName: 'Boats', id: 'b1', name: 'Skiff', open: [], page: { kind: 'pipeline', key: 'b1' }, steps: [] };
    expect(openThoughtsAbout(hall, target)).toEqual(['g:thought:1']);
  });

  it('shows one record as one line that leads to its step', () => {
    const onOpen = vi.fn();
    const { container: c } = render(<HandedList onOpen={onOpen} handed={{ roomName: 'Boats', items: [
      { id: 'b1', name: 'Skiff', open: [], step: { slug: 'model', name: 'Model' }, at: { room: 'boats', kind: 'pipeline', key: 'b1' } },
    ] }} />);
    expect(c.textContent).toContain('1 record from Boats');
    expect(c.querySelector('ul')).toBeNull();
    const a = c.querySelector('a')!;
    expect(a.getAttribute('href')).toContain('at=boats/pipeline:b1&step=model');
    fireEvent.click(a);
    expect(onOpen).toHaveBeenCalledWith('boats', 'pipeline', 'b1');
    expect(window.location.search).toContain('step=model');
  });

  it('links a problem that needs the owner to its own entry in the Hall', () => {
    const p = { title: 'T', severity: 'high', open: true, openedAt: '2026-01-01', choices: [{ label: 'Keep it' }] };
    const item = { hallId: 'rtai:look.palette', checks: [], problems: [{ ...p, id: 'p-ask', needsYou: true }, { ...p, id: 'p-agent', needsYou: false }] } as unknown as DimensionItem;
    const { container: c } = render(<ProblemList item={item} ctx={{} as DeskContext} />);
    const links = c.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(c.textContent).toContain('Keep it');
    fireEvent.click(links[0]);
    expect(window.location.search).toContain('at=hall/operation:rtai:problem:p-ask');
  });
});

