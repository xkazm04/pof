/** The plan's zoom across a refresh, a resize and a switch of games. */
import { readFileSync } from 'node:fs';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { useView, type ViewInput } from '@/components/floor/plan/useView';
import { READABLE_K, cellRect, fitView, phoneViews, type Rect } from '@/components/floor/plan/geometry';
import type { Cell } from '@/components/floor/plan/draft';
import PlanView, { type PlanHandle, type PlanViewProps } from '@/components/floor/plan/PlanView';
import { buildPlanModel } from '@/components/floor/plan/model';
import { firstNotes, readingsOf, writeNotes } from '@/components/floor/plan/changes/notes';
import { navigate } from '@/components/floor/shell/route';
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

describe('a plan that rests closer than the whole building (a phone)', () => {
  const { plan } = buildPlanModel(floorFixture('rtai').l0), stage = { width: 390, height: 710 }, plate = { x: 22, y: 16, w: 250, h: 100 };
  const views = phoneViews(plan, fitView(plan, [], stage, plate), stage, plate);

  it('rests at a readable zoom; Fit and the Overview show the whole building; Plan and Esc come back', async () => {
    if (!views) throw new Error('a phone has its own views');
    const none = { current: null };
    const { result } = renderHook(() => useView({ world: none, signLayer: none, plan, signs: [], fit: views.home, whole: views.whole, stage, onLevel: () => {}, onZoom: () => {}, onRest: () => {}, onMove: () => {} }));
    const at = () => [result.current.drawn.level, Math.round(result.current.drawn.k)], home = ['plan', READABLE_K], whole = ['overview', Math.round(views.whole.k)];
    await frames();
    expect(at()).toEqual(home);
    act(() => result.current.api.fit());
    await frames();
    expect([...at(), result.current.api.isZoomed()]).toEqual([...whole, true]);
    act(() => result.current.api.home());
    await frames();
    expect([...at(), result.current.api.isZoomed()]).toEqual([...home, false]);
    act(() => result.current.api.goLevel('overview'));
    await frames();
    expect(at()).toEqual(whole);
    act(() => result.current.api.goLevel('plan'));
    await frames();
    expect(at()).toEqual(home);
    for (let i = 0; i < 12; i++) act(() => result.current.api.zoomBy(1 / 1.35));
    await frames();
    expect(at()).toEqual(whole);
  });
});

const no = () => {};
function propsOf(g: 'pof' | 'rtai', more: Partial<PlanViewProps> = {}): PlanViewProps {
  const l0 = floorFixture(g).l0;
  return { gameId: g, l0, model: buildPlanModel(l0), art: artResolver(null, (p) => p), img: (p: string) => p, demo: false, lens: null, wingFocus: null, fixture: false, armedLot: null, handle: createRef<PlanHandle>(),
    onOpenRoom: no, onOpenHall: no, onLot: no, onLevel: no, onZoom: no, onWingFocus: no, onDemoOff: no, ...more };
}

describe('Tab to something off the stage', () => {
  const stage = readFileSync('src/components/floor/plan/Plan.module.css', 'utf8');
  /** Where a cell stands on the 1440 x 750 stage, from the one transform the plan writes. */
  const spot = (c: HTMLElement, cell: Cell) => {
    const world = c.querySelector<HTMLElement>('[data-role="l0-plan"]') as HTMLElement;
    const [, tx, ty, s] = /translate3d\(([-\d.]+)px, ([-\d.]+)px, 0(?:px)?\) scale\(([\d.]+)\)/.exec(world.style.transform) as RegExpExecArray;
    return cellRect(cell, { k: Number(world.style.getPropertyValue('--k')) * Number(s), tx: Number(tx), ty: Number(ty) });
  };
  const seen = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 1440 && r.y + r.h <= 750;
  const away = async (c: HTMLElement) => { fireEvent.wheel(c.querySelector('main') as HTMLElement, { deltaX: 5000.5, deltaY: 0.5 }); await frames(); };

  it('never lets the browser scroll the stage: the plan moves itself', () => {
    expect(/\.stage \{[^}]*\}/.exec(stage)?.[0]).toContain('overflow: clip');
  });

  it('brings the Hall back into view', async () => {
    const p = propsOf('pof'), { container: c } = render(<PlanView {...p} />);
    await frames();
    await away(c);
    expect(seen(spot(c, p.model.plan.hall))).toBe(false);
    act(() => { fireEvent.keyDown(document.body, { key: 'Tab' }); c.querySelector<HTMLElement>('[data-fig="waiting"]')?.focus(); });
    await frames();
    expect(seen(spot(c, p.model.plan.hall))).toBe(true);
  });

  it('brings a group card into view at the Overview', async () => {
    const handle = createRef<PlanHandle>(), p = propsOf('pof', { handle }), { container: c } = render(<PlanView {...p} />);
    await frames();
    act(() => handle.current?.goLevel('overview'));
    await away(c);
    const off = p.model.groups.find((G) => !seen(spot(c, G.rect)));
    expect(off).toBeDefined();
    act(() => { c.querySelector<HTMLElement>(`[data-group="${off?.group}"]`)?.focus(); });
    await frames();
    expect(seen(spot(c, off?.rect as Cell))).toBe(true);
  });
});

describe('the game’s own pictures', () => {
  it('are asked for at the width of their tile, at the Plan and at the Detail zoom', async () => {
    const asked: [string, number][] = [], handle = createRef<PlanHandle>();
    const { container: c } = render(<PlanView {...propsOf('rtai', { handle, img: (path, w) => { asked.push([path, w]); return `/pic/${w}/${path}`; } })} />);
    await frames();
    const widths = () => [...c.querySelectorAll<HTMLImageElement>('img[src^="/pic/"]')].map((i) => Number(i.getAttribute('src')?.split('/')[2]));
    const plan = widths();
    act(() => handle.current?.goLevel('detail'));
    await frames();
    const detail = widths();
    expect(Math.min(plan.length, detail.length)).toBeGreaterThan(0);
    for (const [, w] of asked) expect(w).toBeGreaterThan(0);
    // Hundreds of tiles: none may be as wide as a picture a person opens to look at.
    expect(Math.max(...plan, ...detail)).toBeLessThan(384);
  });
});

describe('another game on the plan', () => {
  it('opens whole, with a place for the keyboard, whatever zoom the last game was left at', async () => {
    const handle = createRef<PlanHandle>(), onLevel = vi.fn(), onZoom = vi.fn();
    const props = (g: 'pof' | 'rtai') => propsOf(g, { handle, onLevel, onZoom });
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

describe('a refresh that takes the focused room away', () => {
  it('leaves the plan one tab stop, on the Hall', async () => {
    const handle = createRef<PlanHandle>(), p = propsOf('pof', { handle }), { container: c, rerender } = render(<PlanView {...p} />);
    await frames();
    act(() => handle.current?.returnTo({ room: 'bestiary' }));
    await frames();
    const tabs = () => [...c.querySelectorAll<HTMLElement>('[data-id][tabindex="0"], [data-fig][tabindex="0"], [data-group][tabindex="0"]')].map((x) => x.dataset.id ?? x.dataset.fig);
    expect(tabs()).toEqual(['bestiary']);
    const l0 = { ...p.l0, areas: p.l0.areas.filter((a) => a.id !== 'bestiary') };
    rerender(<PlanView {...p} l0={l0} model={buildPlanModel(l0)} />);
    await frames();
    expect(tabs()).toEqual(['waiting']);
  });
});

describe('the mark of what changed since the last visit', () => {
  it('is settled by any way into the room, not only by its tile', async () => {
    const p = propsOf('pof'), room = p.model.sums.find((s) => s.state === 'measured' && (s.value ?? 0) > 5 && !s.money);
    if (!room) throw new Error('the fixture has no counted room');
    window.localStorage.setItem('poof.floor.seen.1:pof', writeNotes(firstNotes(readingsOf(p.model.sums.map((s) => (s.id === room.id ? { ...s, value: (s.value ?? 0) - 3 } : s)), p.l0), new Date())));
    const { container: c } = render(<PlanView {...p} />);
    await frames();
    const tile = () => c.querySelector(`[data-id="${room.id}"]`)?.outerHTML ?? '';
    expect(tile()).toContain('3 more ');
    // Find, a link and the room keys never touch the tile: all of them put the room in the address.
    act(() => navigate({ layer: 'room', room: room.id }, 'replace'));
    await frames();
    expect(tile()).not.toContain('3 more ');
    act(() => navigate({ layer: 'plan' }, 'replace'));
  });
});

describe('a plan that cannot be drawn', () => {
  it('says so in its own place, leads on to the hall, and draws again with the next good read', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), onOpenHall = vi.fn(), good = propsOf('pof', { onOpenHall });
    const bad = { ...good, model: { ...good.model, sums: null as never } };
    let c: HTMLElement | null = null, rerender: (ui: React.ReactElement) => void = () => {};
    expect(() => { const r = render(<div><nav>Header</nav><PlanView {...bad} /></div>); c = r.container; rerender = r.rerender; }).not.toThrow();
    const page = c as unknown as HTMLElement;
    expect(page.textContent).toContain('Header');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('The plan could not be shown');
    fireEvent.click([...page.querySelectorAll('button')].find((b) => b.textContent === 'Back to the hall') as HTMLElement);
    expect(onOpenHall).toHaveBeenCalledWith('waiting');
    rerender(<div><nav>Header</nav><PlanView {...good} /></div>);
    await frames();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelectorAll('[data-id]').length).toBeGreaterThan(5);
    quiet.mockRestore();
  });
});
