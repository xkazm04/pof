/** The map scene and its view (pure), the map page's empty state, and the economy item between its sources and sinks. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import L2Page from '@/components/floor/l2/L2Page';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { areasOf, clampView, fitView, homeView, sceneOf, showsAll, spread, worldScene, zoomAt } from '@/components/floor/l2/MapPieceScene';
import type { FloorL2 } from '@/lib/floor/types';
import { faceKind } from '@/lib/floor/read/l2/face';
import { groundOf } from '@/lib/floor/read/l2/ground';
import { placeDoc, placeName } from '@/lib/floor/read/l2/zone';
import { setsOf } from '@/components/floor/l2/GraphicsWallSets';
import { noteWords } from '@/lib/floor/read/l2/recordNote';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const CELLS = ['a,a,b', 'a,a,b'];
const GRID = { kind: 'grid', grid: { cellM: 100, cells: CELLS }, highlight: ['b'] };
const shot = (file: string, boundsM: [number, number, number, number]) => ({ file, boundsM, widthM: boundsM[2] - boundsM[0], heightM: boundsM[3] - boundsM[1], pxPerM: 2 });
const SIZE = { w: 800, h: 600 };

describe('the map scene', () => {
  const item = { map: GRID, l1: { node: 'districts', id: 'districts-1', name: 'Docks' }, meta: {}, city: { pieces: [{ key: 'districts-2', name: 'Quay', boundsM: [0, 0, 50, 50] }] } };
  const sc = sceneOf(item as never, [shot('survey/docks.webp', [210, 20, 290, 100])] as never);

  it('outlines each zone of the grid once and marks the page\u2019s own', () => {
    expect(areasOf(CELLS, 100, ['b']).map((a) => [a.id, a.on])).toEqual([['a', false], ['b', true]]);
    expect(sc?.kind).toBe('city');
    expect(sc?.all).toEqual([0, 0, 300, 200]);
    expect(sc?.pieces.map((p) => p.key)).toEqual(['districts-2']);
  });

  it('opens on the captured ground, never zooms out past the whole, and keeps the point under the pointer', () => {
    if (!sc) throw new Error('no scene');
    const home = homeView(sc, SIZE), whole = fitView(sc.all, SIZE);
    expect(home.k).toBeGreaterThan(whole.k);
    expect(showsAll(whole, sc, SIZE)).toBe(true);
    expect(clampView({ x: 0, y: 0, k: 0.0001 }, sc, SIZE).k).toBeCloseTo(whole.k * 0.85);
    const before = [home.x + (500 - 400) / home.k, home.y + (350 - 300) / home.k];
    const z = zoomAt(home, 1.2, 500, 350, sc, SIZE);
    expect(z.x + (500 - 400) / z.k).toBeCloseTo(before[0]);
    expect(z.y + (350 - 300) / z.k).toBeCloseTo(before[1]);
  });

  it('moves name plates of the world map apart and marks the open zone and its roads', () => {
    const out = spread([[10, 10], [12, 11], [80, 80]], [20, 10]);
    expect(Math.abs(out[0][0] - out[1][0]) >= 19.9 || Math.abs(out[0][1] - out[1][1]) >= 9.9).toBe(true);
    expect(out[2]).toEqual([80, 80]);
    const w = worldScene({ nodes: [{ id: 'z1', name: 'Hub', x: 10, y: 10 }, { id: 'z2', name: 'Woods', x: 60, y: 60 }], edges: [{ from: 'z1', to: 'z2' }] } as never, ['z2']);
    expect(w?.unit).toBeNull();
    expect(w?.nodes.map((n) => n.here)).toEqual([false, true]);
    expect(w?.edges[0]?.here).toBe(true);
  });
});

describe('record notes in words', () => {
  it('drops file names and flags, and nothing when only a citation was written', () => {
    expect(noteWords('dock 9 built; dock9_door.png exists; n18 districts lane, v32; turf_point')).toBe('Dock 9 built');
    expect(noteWords('wave dale_patrol: 6 patrol cops; only cash carries (CampaignState); ProloguePistol pickup')).toBe('6 patrol cops; only cash carries; Prologue pistol pickup');
    expect(noteWords('capture.webp')).toBeUndefined();
  });
});

async function mount(item: FloorL2['item'], room: string, key: string) {
  const source: FloorSource = { ...fixtureSource, l2: async () => ({ ok: true, data: { gameId: 'rtai', key, item } }) };
  const r = render(<div data-floor-theme="universal"><L2Page source={source} gameId="rtai" room={room} kind={item.kind} itemKey={key} onBack={vi.fn()} onOpen={vi.fn()} /></div>);
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
  return r.container;
}

describe('pages', () => {
  it('an economy item stands between what pays its currency and what it buys', async () => {
    const c = await mount({ kind: 'economy', l1: { node: 'economy', id: 'eco-scrap', name: 'Scrap' }, title: 'Scrap', item: 'currency', record: { id: 'eco-scrap', ecoKind: 'currency', state: 'proposed' }, sources: [] }, 'economy', 'eco-scrap');
    await vi.waitFor(() => expect([...c.querySelectorAll('[aria-current="true"]')].map((x) => x.textContent)).toEqual(['ScrapValue not stated']));
    expect(c.textContent).toContain('Kill value by tier');
    expect(c.textContent).toContain('Re-rolls');
  });

  it('a place with neither map nor picture says so instead of an empty frame', async () => {
    const none = { basis: 'unknown' as const, source: 'none' };
    const c = await mount({ kind: 'zone', l1: { node: 'districts', id: 'districts-14', name: 'Later' }, title: 'Later', state: 'todo', size: none, counts: { enemies: none }, map: { kind: 'none' }, meta: {}, media: [] } as never, 'districts', 'districts-14');
    expect(c.querySelector('[data-role="l2-map-blank"]')?.textContent).toContain('Not mapped or filmed yet');
    expect(c.querySelector('[data-role="l2-map-census"]')?.textContent).toBe('Not counted: Enemies');
  });
});

describe('what a place page counts and calls things', () => {
  it('measures the ground its captures show, never the box around captures that lie apart', () => {
    expect(groundOf([])).toBeUndefined();
    expect(groundOf([[0, 0, 10, 10], [0, 10, 10, 30]])).toEqual({ captures: 2, m2: 300, box: [10, 30] });
    expect(groundOf([[0, 0, 10, 10], [100, 100, 110, 110], [5, 0, 15, 10]])).toEqual({ captures: 3, m2: 250 });
  });
  it('names a place and its description without the table\u2019s own codes', () => {
    expect(placeName('Mixed + turf_a zones')).toBe('Mixed + turf A zones');
    expect(placeDoc('w07 VC-13: the docks alley (the it471 office roof) nearest the quay. Uses turf_point.')).toBe('The docks alley nearest the quay.');
    expect(noteWords('look.art pick: Storm')).toBe('Chosen look: Storm');
  });
  it('tells a face from a row and a sheet of poses', () => {
    expect(faceKind([267, 320], 'rivet.png')).toBe('face');
    expect(faceKind([1024, 1024], 'rivet_portrait.png')).toBe('face');
    expect(faceKind([950, 192], 'dent_card.png')).toBe('strip');
    expect(faceKind([830, 768], 'mulroney_walk.png')).toBe('sheet');
  });
  it('says whose figures a zone shows when its notes describe another zone', async () => {
    const c = await mount({ kind: 'zone', l1: { node: 'zone-map', id: 'z1', name: 'Haven' }, size: { value: 44, unit: 'm (clearing diameter)' }, counts: { enemies: { value: 38 } }, map: { kind: 'none' }, meta: {}, describes: { key: 'z2', name: 'Ash Wood' }, inconsistency: 'These notes describe Ash Wood.' } as never, 'zone-map', 'z1');
    expect(c.textContent).toContain('Ash Wood\u2019s clearing');
    expect(c.textContent).toContain('Planned for Ash Wood:');
    expect([...c.querySelectorAll('button')].some((b) => b.textContent === 'Open Ash Wood')).toBe(true);
  });
  it('keeps menus and posters out of the game now', () => {
    const pic = (label: string, from: string) => ({ type: 'image', path: from, kind: 'ingame', basis: 'real', label, from, bytes: 1 });
    const sets = setsOf({ kind: 'graphics', current: { items: [pic('Yard', 'a/yard.png'), pic('Pause', 'ux/pause.png'), pic('README poster: the city', 'docs/poster-city.jpg')] } } as never);
    expect(sets.map((x) => [x.name, x.count])).toEqual([['The game now', 1], ['Menus', 1], ['Posters', 1]]);
  });
  it('gives a flow that takes a share its share, not a price of 0', async () => {
    const c = await mount({ kind: 'economy', l1: { node: 'economy', id: 'toll', name: 'Toll' }, title: 'Toll', item: 'sink', record: { id: 'toll', type: 'sink', baseAmount: 0, perHour: 1.5, levelScaling: 0, minLevel: 1, percentOfBalance: 0.05 }, sources: [] } as never, 'economy', 'toll');
    expect(c.textContent).toContain('5%of the gold the player holds');
    expect(c.textContent).toContain('no fixed amount');
  });
});
