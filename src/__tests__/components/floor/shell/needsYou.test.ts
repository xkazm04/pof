/** The tab's number is the Hall's "For you" queue, and a game that could not be read has none (lane SHELL). */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { needsYou, useNeedsYou } from '@/components/floor/shell/needsYou';
import { buildDocket } from '@/components/floor/hall/docket';
import type { PickedPlan } from '@/components/floor/shell/sources';

afterEach(cleanup);
const plan = async (gameId: string, source: FloorSource = fixtureSource): Promise<PickedPlan> => {
  const l0 = await fixtureSource.l0(gameId);
  if (!l0.ok) throw new Error(l0.error);
  return { ok: true, gameId, source, mode: 'fixture', l0: l0.data };
};

it('counts what waits for the owner, for every game that can be read', async () => {
  const broken: FloorSource = { ...fixtureSource, hall: vi.fn(async () => ({ ok: false as const, error: 'offline' })) };
  const plans = new Map([['rtai', await plan('rtai')], ['pof', await plan('pof', broken)], ['castra-clausa', await plan('castra-clausa')]]);
  const { result } = renderHook(() => useNeedsYou([...plans.keys()], plans));
  expect(result.current.size).toBe(0);
  await waitFor(() => expect(result.current.has('castra-clausa')).toBe(true), { timeout: 4000 });
  const hall = await fixtureSource.hall('rtai'), l0 = await fixtureSource.l0('rtai');
  if (!hall.ok || !l0.ok) throw new Error('fixture');
  const waiting = buildDocket(hall.data, l0.data).entries.filter((e) => e.waiting);
  const got = result.current.get('rtai');
  expect(got?.count).toBe(waiting.length);
  expect(waiting.some((e) => e.id === got?.top?.id && e.name === got?.top?.name && e.urlKind === got?.top?.kind)).toBe(true);
  expect(got).toEqual(needsYou(hall.data, l0.data));
  expect(result.current.has('pof')).toBe(false);
});

it('waits for every plan first', async () => {
  const hall = vi.fn(fixtureSource.hall);
  const plans = new Map([['rtai', await plan('rtai', { ...fixtureSource, hall })]]);
  renderHook(() => useNeedsYou(['rtai', 'pof'], plans));
  await new Promise((r) => setTimeout(r, 300));
  expect(hall).not.toHaveBeenCalled();
});
