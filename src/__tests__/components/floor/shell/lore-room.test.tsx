/** The lore document is read when the codex needs it or once the page has settled, never at the start (lane SHELL). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { LORE_SETTLE_MS, useLoreRoom } from '@/components/floor/shell/useLoreRoom';
import { apiSource, fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import type { FloorL0 } from '@/lib/floor/types';
import { LORE_SELECTION_KINDS, type FloorAt } from '@/lib/floor/url';

let l0: FloorL0;
beforeEach(async () => {
  const r = await fixtureSource.l0('rtai');
  if (!r.ok) throw new Error(r.error);
  l0 = r.data;
  vi.useFakeTimers();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const source = () => {
  const lore = vi.fn(async () => ({ ok: false as const, error: 'offline' }));
  const s: FloorSource = { ...apiSource, lore, l2Index: vi.fn(async () => ({ ok: false as const, error: 'offline' })) };
  return { s, lore };
};
const withHealth = (on: boolean): FloorL0 => {
  const health = { steps: 2, rungs: { R1: 2 }, waiting: 0, blocked: 0, readyPct: 50, crediblePct: 50, startedPct: 100, stepList: [] };
  return { ...l0, areas: l0.areas.map((a) => (a.id === 'codex' ? { ...a, health: on ? health : undefined } : a)) };
};
const PLAN: FloorAt = { layer: 'plan' };
const CODEX: FloorAt = { layer: 'room', room: 'codex' };

it('on the plan it waits until the page has settled, then reads once', async () => {
  const { s, lore } = source();
  const { result } = renderHook(() => useLoreRoom(s, withHealth(false), 'rtai', PLAN));
  await act(async () => { await vi.advanceTimersByTimeAsync(LORE_SETTLE_MS - 50); });
  expect(lore).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  expect(lore).toHaveBeenCalledTimes(1);
  expect(result.current).toBe(false);
});

it('a codex without catalog figures is the Stripboard in the first frame, without a read of its own', () => {
  const { s, lore } = source();
  const { result } = renderHook(() => useLoreRoom(s, withHealth(false), 'rtai', CODEX));
  expect(result.current).toBe(true);
  expect(lore).not.toHaveBeenCalled();
});

it('a codex that is a catalog room too looks at the document to decide', async () => {
  const { s, lore } = source();
  const { result } = renderHook(() => useLoreRoom(s, withHealth(true), 'rtai', CODEX));
  await act(async () => {});
  expect(lore).toHaveBeenCalledTimes(1);
  expect(result.current).toBe(false);
});

it('a document that could not be read is not "no lore": the owner coming back to the window asks again', async () => {
  const { s, lore } = source();
  const { result } = renderHook(() => useLoreRoom(s, withHealth(true), 'rtai', CODEX));
  await act(async () => {});
  const read = await fixtureSource.lore('rtai');
  lore.mockResolvedValue(read as never);
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(lore).toHaveBeenCalledTimes(2);
  expect(result.current).toBe(true);
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(lore).toHaveBeenCalledTimes(2);
});

it('a link to a row of the story opens the Stripboard, which says that the document was not read', async () => {
  const { s } = source();
  const row: FloorAt = { layer: 'item', room: 'codex', kind: LORE_SELECTION_KINDS[0], key: 'x' };
  const { result } = renderHook(() => useLoreRoom(s, withHealth(true), 'rtai', row));
  await act(async () => {});
  expect(result.current).toBe(true);
});
