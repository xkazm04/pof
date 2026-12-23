/** A real game whose server fails says so; the staged data opens only when the address asks for it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook, waitFor } from '@testing-library/react';

const loaded = vi.fn();
vi.mock('@/lib/floor/fixtures', async (original) => { loaded(); return original(); });

const fetched = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ success: false, error: 'the plan source is broken' }), { status: 500 })));
beforeEach(() => { vi.resetModules(); loaded.mockClear(); fetched.mockClear(); vi.stubGlobal('fetch', fetched); window.history.replaceState(null, '', '/?g=rtai'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

it('shows the server\u2019s error for a real game, and loads no fixture', async () => {
  const m = await import('@/components/floor/shell/sources');
  expect(await m.pickSource('rtai')).toEqual({ ok: false, gameId: 'rtai', error: 'the plan source is broken' });
  const h = renderHook(() => m.useFloorData('rtai'));
  await waitFor(() => expect(h.result.current?.ok).toBe(false));
  expect(loaded).not.toHaveBeenCalled();
});

it('reads the sample data when the address asks, without asking the server for the game', async () => {
  window.history.replaceState(null, '', '/?g=rtai&sample=1');
  const m = await import('@/components/floor/shell/sources');
  const h = renderHook(() => m.useFloorData('rtai'));
  await waitFor(() => expect(h.result.current?.ok && h.result.current.mode).toBe('fixture'));
  expect(fetched).not.toHaveBeenCalled();
});

it('says on the whole page that the data is a sample, with a way back', async () => {
  window.history.replaceState(null, '', '/?g=rtai&at=hall&sample=1');
  const { PageNotice } = await import('@/components/floor/shell/PageNotice');
  const r = render(<PageNotice sample />);
  expect(r.getByRole('status').textContent).toContain('Sample data');
  expect(r.getByRole('link', { name: 'Show my game' }).getAttribute('href')).toBe('/?g=rtai&at=hall');
});

it('sends no answer from a sample page', async () => {
  window.history.replaceState(null, '', '/?g=rtai&at=hall&sample=1');
  const { useHallSession } = await import('@/components/floor/hall/useHall');
  const h = renderHook(() => useHallSession('rtai'));
  let sent: boolean | undefined;
  await waitFor(async () => { sent = await h.result.current.send('e', 'A question', 'answer', { door: 'status/actions', body: {}, says: '' } as never); });
  expect(sent).toBe(false);
  expect(fetched).not.toHaveBeenCalled();
});
