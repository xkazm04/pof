/** The place page: its sectors can be pointed at without a mouse, and what no source places is said. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import L2Page from '@/components/floor/l2/L2Page';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import type { FloorL2 } from '@/lib/floor/types';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const place = (more: Record<string, unknown>) => ({ kind: 'zone', l1: { node: 'zone-map', id: 'z1', name: 'Haven' }, size: { note: 'none' }, counts: {}, map: { kind: 'none' }, meta: {}, media: [], ...more }) as unknown as FloorL2['item'];
async function mount(item: FloorL2['item'], over: Partial<FloorSource> = {}) {
  const source: FloorSource = { ...fixtureSource, l2: async () => ({ ok: true, data: { gameId: 'rtai', key: 'z1', item } }), ...over };
  const r = render(<div data-floor-theme="universal"><L2Page source={source} gameId="rtai" room="districts" kind="zone" itemKey="z1" onBack={vi.fn()} onOpen={vi.fn()} /></div>);
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
  return r.container;
}

describe('the sectors of a place', () => {
  it('stay lit on the map when pressed, by key or by touch', async () => {
    const c = await mount(place({ map: { kind: 'sectors', diameterM: 44, sectors: [{ id: 'NW', label: 'Deadfall' }, { id: 'SE', label: 'Shrine' }] } }));
    const row = [...c.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Shrine') && b.hasAttribute('aria-pressed')) as HTMLElement;
    expect(row?.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(row);
    fireEvent.pointerLeave(row);
    fireEvent.blur(row);
    expect(row.getAttribute('aria-pressed')).toBe('true');
    expect(c.querySelector('[aria-label="Sector anchor: Shrine"]')?.className).toMatch(/lit/);
    fireEvent.click(row);
    expect(c.querySelector('[aria-label="Sector anchor: Shrine"]')?.className).not.toMatch(/lit/);
  });
});

describe('a sector no source places', () => {
  it('is said beside the map, never left out silently', async () => {
    const c = await mount(place({ map: { kind: 'sectors', diameterM: 44, sectors: [{ id: 'NW', label: 'Deadfall' }, { id: 'hollow', label: 'The Hollow' }] } }));
    expect(c.querySelector('[data-role="l2-map-piece"]')?.textContent).toContain('Not on the map: The Hollow');
  });
  it('a plan without a size is no map', async () => {
    const c = await mount(place({ map: { kind: 'sectors', sectors: [{ id: 'NW', label: 'Deadfall' }] } }));
    expect(c.querySelector('[data-role="l2-map-blank"]')).not.toBeNull();
    expect(c.textContent).not.toContain('NaN');
  });
});

describe('a survey picture that did not load', () => {
  it('can be asked for again', async () => {
    const c = await mount(place({ survey: [{ id: 's', file: 'survey/a.webp', boundsM: [0, 0, 40, 40], widthM: 40, heightM: 40, pxPerM: 4 }] }));
    const img = c.querySelector('[data-role="l2-map-stage"] img') as HTMLImageElement;
    fireEvent.error(img);
    const again = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Try again') as HTMLElement;
    expect(again).toBeTruthy();
    fireEvent.click(again);
    expect(c.textContent).not.toContain('could not be loaded');
    expect(c.querySelector('[data-role="l2-map-stage"] img')).not.toBe(img);
  });
});

describe('a count of one', () => {
  it('is said in the singular, whatever the plural is', async () => {
    const c = await mount(place({ counts: { enemies: { value: 1 }, quests: { value: 1, unit: 'story beats' } } }));
    const text = c.querySelector('[data-role="l2-map-census"]')?.textContent ?? '';
    expect(text).toContain('1Enemy');
    expect(text).not.toContain('Enemie');
    expect(text).toContain('1Story beat');
  });
});

describe('a marker reached with Tab', () => {
  it('is brought into view when it lies outside it', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const c = await mount(place({ map: { kind: 'sectors', diameterM: 44, sectors: [{ id: 'NW', label: 'Deadfall' }, { id: 'SE', label: 'Shrine' }] } }));
    for (let i = 0; i < 4; i++) fireEvent.click(c.querySelector('[aria-label="Zoom in"]') as HTMLElement);
    const mark = () => c.querySelector('[aria-label="Sector anchor: Shrine"]') as HTMLElement;
    expect(parseFloat(mark().style.left)).toBeGreaterThan(900);
    act(() => mark().focus());
    expect(parseFloat(mark().style.left)).toBeLessThan(900);
    expect(parseFloat(mark().style.left)).toBeGreaterThan(0);
  });
  it('cannot scroll the stage itself: the browser does that to a box with hidden overflow, and its buttons leave with it', () => {
    const css = readFileSync('src/components/floor/l2/MapPieceStage.module.css', 'utf8');
    expect(/\.stage \{[^}]*overflow: (\w+)/.exec(css)?.[1]).toBe('clip');
  });
});

describe('a place whose connected records could not be listed', () => {
  it('says so', async () => {
    const c = await mount(place({}), { directory: async () => ({ ok: false, error: 'offline' }) });
    expect(c.textContent).toContain('The connected records could not be listed just now');
  });
});

describe('two fingers on the map of a place', () => {
  it('zoom it: the browser cannot, because the map takes every touch', async () => {
    const c = await mount(place({ map: { kind: 'sectors', diameterM: 44, sectors: [{ id: 'NW', label: 'Deadfall' }, { id: 'SE', label: 'Shrine' }] } }));
    const stage = c.querySelector('[data-role="l2-map-stage"]') as HTMLElement;
    stage.setPointerCapture = () => undefined;
    const at = (n: string) => parseFloat((c.querySelector(`[aria-label="Sector anchor: ${n}"]`) as HTMLElement).style.left);
    const apart = () => at('Shrine') - at('Deadfall');
    const before = apart();
    const finger = (type: string, pointerId: number, x: number) => stage.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 270 }), { pointerId, pointerType: 'touch' }));
    act(() => { finger('pointerdown', 1, 400); finger('pointerdown', 2, 500); });
    act(() => { finger('pointermove', 1, 350); finger('pointermove', 2, 550); });
    expect(apart() / before).toBeCloseTo(2, 1);
    act(() => { finger('pointerup', 2, 550); finger('pointermove', 1, 340); finger('pointerup', 1, 340); });
    expect(apart() / before).toBeCloseTo(2, 1);
  });
});
