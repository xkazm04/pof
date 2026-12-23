/** The plan's zoom across a refresh, a resize and a switch of games. */
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { useView, type ViewInput } from '@/components/floor/plan/useView';
import { fitView } from '@/components/floor/plan/geometry';
import PlanView, { type PlanHandle, type PlanViewProps } from '@/components/floor/plan/PlanView';
import { buildPlanModel } from '@/components/floor/plan/model';
import { artResolver } from '@/components/floor/plan/symbols';
import { floorFixture } from '@/lib/floor/fixtures';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });
const frames = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });

describe('a zoom the owner chose', () => {
  const { plan } = buildPlanModel(floorFixture('pof').l0), stage = { width: 1440, height: 750 }, fit = fitView(plan, [], stage, null);
  function start() {
    const levels: string[] = [], onLevel = vi.fn(), none = { current: null };
    const base: ViewInput = { world: none, signLayer: none, plan, signs: [], fit, stage, onLevel, onZoom: () => {}, onRest: () => {}, onMove: () => {} };
    const hook = renderHook((p: ViewInput) => { const v = useView(p); levels.push(v.drawn.level); return v; }, { initialProps: base });
    return { hook, levels, onLevel, base };
  }

  it('is drawn the same through a refresh of the plan, without a frame of another level', async () => {
    const { hook, levels, base } = start();
    await frames();
    act(() => hook.result.current.api.goLevel('detail'));
    await frames();
    expect(hook.result.current.drawn.level).toBe('detail');
    levels.length = 0;
    hook.rerender({ ...base, fit: { ...fit } });
    await frames();
    expect(new Set(levels)).toEqual(new Set(['detail']));
  });

  it('tells the level switch when a larger window turns it into another level', async () => {
    const { hook, onLevel, base } = start();
    await frames();
    act(() => hook.result.current.api.goLevel('detail'));
    await frames();
    expect(onLevel).toHaveBeenLastCalledWith('detail');
    hook.rerender({ ...base, fit: { ...fit, k: fit.k * 1.5 } });
    await frames();
    expect(hook.result.current.drawn.level).toBe('plan');
    expect(onLevel).toHaveBeenLastCalledWith('plan');
  });
});

describe('another game on the plan', () => {
  it('opens whole, with a place for the keyboard, whatever zoom the last game was left at', async () => {
    const handle = createRef<PlanHandle>(), onLevel = vi.fn(), onZoom = vi.fn(), no = () => {};
    const props = (g: 'pof' | 'rtai'): PlanViewProps => {
      const l0 = floorFixture(g).l0;
      return { gameId: g, l0, model: buildPlanModel(l0), art: artResolver(null, (p) => p), img: (p) => p, demo: false, lens: null, wingFocus: null, fixture: false, armedLot: null, handle,
        onOpenRoom: no, onOpenHall: no, onLot: no, onLevel, onZoom, onWingFocus: no, onDemoOff: no };
    };
    const { container: c, rerender } = render(<PlanView {...props('pof')} />);
    await frames();
    act(() => handle.current?.goLevel('detail'));
    act(() => handle.current?.returnTo({ room: 'bestiary' }));
    await frames();
    expect(c.querySelector('[data-id="bestiary"]')?.getAttribute('tabindex')).toBe('0');
    rerender(<PlanView {...props('rtai')} />);
    await frames();
    expect(onLevel).toHaveBeenLastCalledWith('plan');
    expect(onZoom).toHaveBeenLastCalledWith(1);
    expect(c.querySelectorAll('[data-id][tabindex="0"], [data-fig][tabindex="0"], [data-group][tabindex="0"]')).toHaveLength(1);
  });
});
