/** `TellLore`: its button, the shortcut's target, the open-thought line, and what the composer says about a hole. */
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { HandedList } from '@/components/floor/thoughts/HandedList';
import { TellLore } from '@/components/floor/thoughts/TellLore';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, FloorLore } from '@/lib/floor/types';

let posts: Record<string, unknown>[] = [];
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  posts = [];
  thoughtMemory.forget();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return json({ success: true, data: { token: 'tok' } });
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return json({ success: true, data: { thought: { id: 't-0000aaaa' } } });
    }
    return json({ success: false, error: 'offline' }, 503);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });

const fx = floorFixture('rtai');
const lore = { ...fx.lore!, gaps: [{ id: 'g-boss', kind: 'open-decision', title: 'Act 1 has no boss', evidence: [] }] } as FloorLore;
const entry = { key: 'hole:g-boss', name: 'Act 1 has no boss' };
const about = { id: 'op-1', kind: 'thought-recipe', open: true, at: '2026-01-01T00:00:00Z', handed: { roomName: 'Codex / lore', lore: true, items: [{ id: 'hole:g-boss', name: 'x', open: [], at: { room: 'codex', kind: 'hole', key: 'g-boss' } }] } };
const sourceWith = (operations: unknown[]): FloorSource => ({
  ...fixtureSource,
  lore: async () => ({ ok: true, data: lore }),
  hall: async () => ({ ok: true, data: { ...fx.hall, operations } as FloorHall }),
});
const page = (source: FloorSource, demo = false) => {
  const handle = createRef<ThoughtsHandle>();
  render(<><Thoughts handle={handle} gameId="rtai" title="RTAI" demo={demo} /><TellLore gameId="rtai" source={source} entry={entry} /></>);
  return handle;
};

describe('TellLore', () => {
  it('is not drawn on staged data or without a composer', () => {
    page(sourceWith([]), true);
    expect(screen.queryByRole('button', { name: 'Tell an agent about this' })).toBeNull();
    cleanup();
    render(<TellLore gameId="rtai" source={sourceWith([])} entry={entry} />);
    expect(screen.queryByRole('button', { name: 'Tell an agent about this' })).toBeNull();
  });

  it('opens the composer about the entry, says where the answer goes, and sends the key', async () => {
    page(sourceWith([]));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Tell an agent about this' }));
    expect(screen.getByText('Hole: Act 1 has no boss')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
    expect(screen.getByText(/Your answer goes to the agent, who writes it into the story documents and the lore/)).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'The harbour master' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].records).toMatchObject({ room: 'codex', items: [{ id: 'hole:g-boss' }] });
  });

  it('the shortcut speaks about the entry while it is mounted', async () => {
    const handle = page(sourceWith([]));
    await act(async () => { handle.current!.open(); });
    expect(screen.getByText('Hole: Act 1 has no boss')).toBeTruthy();
  });

  it('says when a thought about it is open, with a link to the Hall', async () => {
    page(sourceWith([about]));
    expect((await screen.findByText(/A thought about this is open/)).textContent).toContain('See it in the Hall');
    expect(screen.getByRole('link', { name: 'See it in the Hall' }).getAttribute('href')).toContain('hall/operation:op-1');
  });

  it('a hole that is gone reads as closed in the Hall', () => {
    render(<HandedList handed={{ roomName: 'Codex / lore', lore: true, items: [{ id: 'hole:g-boss', name: 'Act 1 has no boss', open: ['Needs your decision'], gone: true }] }} onOpen={() => {}} />);
    expect(screen.getByText('Hole: Act 1 has no boss')).toBeTruthy();
    expect(screen.getByText('closed: no longer a hole in the lore')).toBeTruthy();
    expect(screen.getByText('when sent: Needs your decision')).toBeTruthy();
  });
});
