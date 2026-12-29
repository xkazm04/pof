import { createRef } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';

afterEach(() => {
  cleanup();
  thoughtMemory.forget();
  vi.unstubAllGlobals();
});

it('can still send the original filtered list after sending a thought from its only record page', async () => {
  const gameId = 'lanternfall';
  const posts: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return Response.json({ success: true, data: { token: 'test-page-token' } });
    if (url.endsWith('/thoughts') && init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)));
      return Response.json({ success: true, data: { thought: { id: 't-0000aaaa' } } });
    }
    return Response.json({ success: false }, { status: 404 });
  }));
  const handle = createRef<ThoughtsHandle>();
  const record = { id: 'market-guard', name: 'Market guard', open: [] };
  const room = { room: 'characters', roomName: 'Characters' };
  const filter = 'Search: market guard';
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const write = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });
  const send = async () => {
    click('Send');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };
  render(<Thoughts handle={handle} gameId={gameId} title="Lanternfall" />);
  act(() => thoughtMemory.handOver(gameId, { ...room, filter, items: [record] }));
  click('Cancel');

  const page = { kind: 'character', key: record.id };
  act(() => {
    thoughtMemory.look(gameId, { ...room, ...record, page, steps: [] });
    thoughtMemory.tell(gameId);
  });
  write('Make the guard carry a lantern');
  await send();
  expect(posts[0]).toMatchObject({ records: { items: [{ id: record.id }], page } });

  act(() => {
    thoughtMemory.look(gameId, null);
    handle.current?.open();
  });
  write('Review the filtered roster');
  await send();
  expect(posts[1]).toMatchObject({ records: { filter, items: [{ id: record.id }] } });
});
