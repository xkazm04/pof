// @vitest-environment jsdom
/** The plan's own numbers: asked again with the plan, honest about an answered problem, and dated by the last check. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createFloorCache, lastChecked, type Fetched } from '@/components/floor/data/floorCache';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { modelsOf } from '@/components/floor/data/prefetch';
import { placeBlockers } from '@/components/floor/plan/blockers';
import { hallSpec, waitingWords } from '@/components/floor/plan/hallFit';
import { approxMeasure } from '@/components/floor/plan/text';
import { useHallRead, useNeedsYou } from '@/components/floor/shell/needsYou';
import type { PickedPlan } from '@/components/floor/shell/sources';
import { UI_TIMEOUTS } from '@/lib/constants';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorRoutes } from '@/lib/floor/routes';
import type { FloorL0 } from '@/lib/floor/types';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const plan = async (gameId: string, source: FloorSource): Promise<PickedPlan> => {
  const l0 = await fixtureSource.l0(gameId);
  if (!l0.ok) throw new Error(l0.error);
  return { ok: true, gameId, source, mode: 'fixture', l0: l0.data };
};

it('asks for the Hall wherever the plan or its tab shows the number', () => {
  for (const at of [{ layer: 'plan' }, { layer: 'hall' }, { layer: 'room', room: 'quests' }] as const) {
    expect(modelsOf('g', at)).toContain(floorRoutes.hall('g'));
  }
});

describe('an answered problem', () => {
  const action = { who: 'you', what: 'Pick the camera', needsHuman: true, choices: [] };
  const blocker = { id: 'b1', rank: 1, kind: 'k', dimension: 'none', area: 'nowhere', severity: 's', title: 'Camera is undecided', openedAt: '2026-12-01', action };

  it('asks nothing: it is held, under its own title', () => {
    const open = placeBlockers({ gameId: 'g', blockers: [blocker] as FloorL0['blockers'] }, []);
    expect([open.asks.length, open.hall.asks.length, open.hall.held.length]).toEqual([1, 1, 0]);
    const answered = placeBlockers({ gameId: 'g', blockers: [{ ...blocker, answered: true }] as FloorL0['blockers'] }, []);
    expect([answered.asks.length, answered.hall.asks.length, answered.hall.held.map((p) => p.name)]).toEqual([0, 0, ['Camera is undecided']]);
  });
});

describe('the time on the Hall', () => {
  const hall = floorFixture('rtai').l0.hall;
  const spec = (more: Partial<Parameters<typeof hallSpec>[0]>) => hallSpec({ W: 320, H: 260, hall, asOf: '2026-12-20T09:00:00', demo: false, waiting: { count: 0 }, asks: [], held: 0, m: approxMeasure, ...more });

  it('is the last check, and says beside it how long nothing changed', () => {
    const s = spec({ checked: new Date('2026-12-21T11:30:00').getTime() });
    expect(s.aside).toMatch(/^checked .*11:30$/);
    expect(s.asideNote).toBe('Poof checked at 11:30 and found nothing new since 09:00');
    expect(spec({}).aside).toMatch(/^read .*09:00$/);
  });

  it('is moved by an unchanged answer and not by a failed one', async () => {
    let t = 1000;
    let next: Fetched = { status: 'ok', data: 1, tag: 'a' };
    const c = createFloorCache(async () => next, () => t);
    await c.read('g', '/checked');
    t = 5000; next = { status: 'same' };
    await c.read('g', '/checked', { refresh: true });
    expect(lastChecked('/checked')).toBe(5000);
    t = 9000; next = { status: 'error', error: 'offline' };
    await c.read('g', '/checked', { refresh: true });
    expect(lastChecked('/checked')).toBe(5000);
  });
});

describe('a count that is not there', () => {
  it('says whether it is being read or could not be', () => {
    expect(waitingWords(undefined, [], 'reading').label[0]).toBe('Counting what waits');
    expect(waitingWords(undefined, [], 'unread').label[0]).toBe('The Hall could not be read');
  });

  it('the open game is counted before the other plans are in, and a failure is told', async () => {
    const source: FloorSource = { ...fixtureSource, hall: async () => ({ ok: false as const, error: 'offline' }) };
    window.history.replaceState(null, '', '/?g=pof&sample=1');
    const hook = renderHook(() => { useNeedsYou(['rtai', 'pof'], new Map(), 'pof'); return useHallRead('pof'); });
    await waitFor(() => expect(hook.result.current.state).toBeUndefined(), { timeout: 4000 });
    hook.unmount();
    const broken = new Map([['rtai', await plan('rtai', source)]]);
    const other = renderHook(() => { useNeedsYou(['rtai'], broken); return useHallRead('rtai'); });
    await waitFor(() => expect(other.result.current.state).toBe('unread'), { timeout: 4000 });
  });

  it('the other games are counted again one per tick, never all at once', async () => {
    vi.useFakeTimers();
    const hall = vi.fn(fixtureSource.hall);
    const source = { ...fixtureSource, hall };
    const plans = new Map([['rtai', await plan('rtai', source)], ['pof', await plan('pof', source)]]);
    renderHook(() => useNeedsYou(['rtai', 'pof'], plans));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    const first = hall.mock.calls.length;
    expect(first).toBe(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.floorOtherGameCount); });
    expect(hall.mock.calls.length).toBe(first + 1);
  });
});
