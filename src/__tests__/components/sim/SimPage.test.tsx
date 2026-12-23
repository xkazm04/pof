import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Sim, * as simRoute from '@/app/sim/page';
import { SimPage } from '@/components/sim/SimPage';
import { Tables } from '@/components/sim/SimSections';
import { designedBars, measuredBars, sessionGrid, stationGrid } from '@/components/sim/simModel';
import type { CombatLabRead, CombatTable, TelemetrySession } from '@/lib/games/combatLab/combatTypes';

const session = (over: Partial<TelemetrySession> = {}): TelemetrySession => ({
  file: 's1.json', from: { id: 'main', label: 'game root (main)' }, mtimeMs: 1, ageMs: 125_000, metrics: [{ key: 'hitRate', value: 0.3870967741935484 }],
  ttk: [{ weapon: 'pistol', rangeM: 5, seconds: 1.1 }, { weapon: 'shotgun', rangeM: 5, seconds: 0.6 }, { weapon: 'pistol', rangeM: 10, seconds: 1.8 }], other: {}, ...over,
});
const weapons: CombatTable = {
  key: 'weapons', state: 'ok', file: 'project/data/tables/weapons.json', from: { id: 'main', label: 'game root (main)' }, columns: ['id', 'damage'], hiddenColumns: 0,
  targets: [{ id: 'thug', hp: 40 }, { id: 'brute', hp: 120 }],
  rows: [
    { values: { id: 'pistol', damage: 10, rof_hz: 4, range_m: 30 } },
    { values: { id: 'shotgun', damage: 8, pellets: 6, rof_hz: 1, range_m: 8 } },
    { values: { id: 'prop', enabled: false } },
  ],
};
const read = (over: Partial<CombatLabRead> = {}): CombatLabRead => ({
  gameId: 'rtai', readAt: '2026-12-22T10:00:00Z', configured: true, source: 'auto',
  sources: [{ id: 'auto', label: 'auto' }, { id: 'main', label: 'game root (main)' }],
  tables: [weapons, { key: 'enemies', state: 'missing', file: 'project/data/tables/enemies.json', reason: 'expected at project/data/tables/enemies.json', columns: [], hiddenColumns: 0, rows: [] }],
  stations: { dir: 'project/data/tables/arena_stations', expected: 'one JSON per lane', items: [{ file: 'a.json', from: { id: 'main', label: 'game root (main)' }, name: 'Range', spawns: 3 }] },
  telemetry: { dirs: ['d'], sessions: [session()], expected: 'one JSON file per arena session in d' }, ...over,
});

function stubFetch(res: (url: string) => unknown) {
  const fn = vi.fn((url: string) => Promise.resolve({ json: () => Promise.resolve(res(url)) }));
  vi.stubGlobal('fetch', fn);
  return fn;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('simModel', () => {
  it('measured bars sort by range then time and mark the fastest at each range', () => {
    const bars = measuredBars(session().ttk);
    expect(bars.map((b) => b.label)).toEqual(['5 m · shotgun', '5 m · pistol', '10 m · pistol']);
    expect(bars.map((b) => b.best)).toEqual([true, false, true]);
  });

  it('designed bars come from the table arithmetic, out of range and disabled weapons named', () => {
    const { bars, model } = designedBars(weapons, { id: 'thug', hp: 40 }, 10);
    expect(bars.map((b) => b.label)).toEqual(['pistol · 4 shots']);
    expect(bars[0].seconds).toBe(0.75);
    expect(model.outOfRange).toEqual(['shotgun']);
    expect(model.disabled).toEqual(['prop']);
  });

  it('a session grid says "not recorded", never 0, and rounds logged floats', () => {
    const g = sessionGrid([session()]);
    expect(g.rows[0].values).toMatchObject({ hitRate: 0.39, dodges: 'not recorded', age: '2m 5s ago', ttkPoints: 3 });
    expect(g.columns.map((c) => c.key)).not.toContain('pitTime');
  });

  it('a station grid omits a count the file does not carry', () => {
    const g = stationGrid(read().stations!.items);
    expect(g.rows[0].values).toMatchObject({ station: 'Range', spawns: 3 });
    expect('props' in g.rows[0].values).toBe(false);
  });
});

it('a table that leaves rows out says how many', () => {
  render(<Tables tables={[{ ...weapons, hiddenRows: 1 }]} />);
  expect(screen.getByTestId('sim-table-weapons').textContent).toContain('; 1 more row not shown');
});

describe('/sim page', () => {
  it('reads the game asked for and draws every section from its own tables', async () => {
    const fetch = stubFetch(() => ({ success: true, data: read() }));
    render(<SimPage gameId="rtai" from={{ layer: 'room', room: 'enemies' }} />);
    await screen.findByTestId('sim-ttk');
    expect(fetch.mock.calls[0][0]).toBe('/api/games/rtai/combat-lab?source=auto');
    expect(screen.getByTestId('sim-grid-weapons').textContent).toContain('pistol');
    expect(screen.getByTestId('sim-table-enemies').getAttribute('data-state')).toBe('missing');
    expect(screen.getByTestId('sim-stations').textContent).toContain('not in file');
    expect(screen.getByTestId('sim-sessions').textContent).toContain('not recorded');
    const back = screen.getByText(/Back to the room/) as HTMLAnchorElement;
    expect(back.getAttribute('href')).toContain('g=rtai');
    expect(back.getAttribute('href')).toContain('at=enemies');
  });

  it('a read made with the page is drawn at once, and not asked for again', () => {
    const fetch = stubFetch(() => ({ success: true, data: read() }));
    render(<SimPage gameId="rtai" from={null} first={read()} />);
    expect(screen.queryByTestId('sim-ttk')).not.toBeNull();
    expect(screen.queryByText(/Reading the combat tables/)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('sim-source'), { target: { value: 'main' } });
    expect(fetch.mock.calls[0][0]).toBe('/api/games/rtai/combat-lab?source=main');
  });

  it('a table that scrolls sideways can be reached and scrolled from the keyboard', () => {
    stubFetch(() => ({ success: true, data: read() }));
    render(<SimPage gameId="rtai" from={null} first={read()} />);
    const wrap = document.querySelector<HTMLElement>('[data-testid^="sim-grid-"]')!;
    expect(wrap.tabIndex).toBe(0);
    expect(screen.getAllByRole('region', { name: wrap.querySelector('caption')!.textContent! })).toContain(wrap);
  });

  it('weapons that kill equally fast are both marked fastest', () => {
    const { bars } = designedBars({ ...weapons, rows: [...weapons.rows, { values: { ...weapons.rows[0].values, id: 'rifle' } }] }, { id: 'thug', hp: 40 }, 10);
    const best = Math.min(...bars.map((b) => b.seconds));
    expect(bars.filter((b) => b.seconds === best).length).toBeGreaterThan(1);
    expect(bars.every((b) => b.best === (b.seconds === best))).toBe(true);
  });

  it('a game without a combat lab is told so in plain words', async () => {
    const el = await Sim({ searchParams: Promise.resolve({ g: 'pof' }) });
    expect(el.props.first.reason).toBe('This game has no combat lab yet.');
  });

  it('the browser tab names the page', () => {
    expect((simRoute as { metadata?: { title?: string } }).metadata?.title).toBe('Combat lab · Poof');
  });

  it('the page hands the first read to the lab', async () => {
    const el = await Sim({ searchParams: Promise.resolve({ g: 'pof', from: 'enemies' }) });
    expect(el.props).toMatchObject({ gameId: 'pof', from: { layer: 'room', room: 'enemies' }, first: { gameId: 'pof', configured: false } });
    expect((await Sim({ searchParams: Promise.resolve({ g: 'no-such-game' }) })).props.first).toBeNull();
  });

  it('the designed chart follows the target and range picked', async () => {
    stubFetch(() => ({ success: true, data: read() }));
    render(<SimPage gameId="rtai" from={null} />);
    await screen.findByTestId('sim-design');
    expect(screen.getByTestId('sim-design').textContent).toContain('pistol · 4 shots');
    fireEvent.change(screen.getByTestId('sim-target'), { target: { value: 'brute' } });
    expect(screen.getByTestId('sim-design').textContent).toContain('pistol · 12 shots');
    fireEvent.click(screen.getByRole('button', { name: '5 m' }));
    expect(screen.getByTestId('sim-design').textContent).toContain('shotgun');
  });

  it('a game with no combat lab says so; no game named says where to open it from', async () => {
    stubFetch(() => ({ success: true, data: read({ configured: false, reason: 'castra-clausa declares no combat lab (GameDef.combatLab)', tables: [], sources: [] }) }));
    render(<SimPage gameId="castra-clausa" from={null} />);
    expect((await screen.findByTestId('sim-unconfigured')).textContent).toContain('declares no combat lab');
    cleanup();
    render(<SimPage gameId={null} from={null} />);
    expect(screen.getByRole('alert').textContent).toContain('Enemies or Abilities room');
    // Not a dead end: the page names itself and leads back.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Combat lab');
    expect(screen.getByRole('link', { name: /Floor Plan/ }).getAttribute('href')).toBe('/');
  });

  it('a failed read says why and offers a retry', async () => {
    const fetch = stubFetch(() => ({ success: false, error: 'boom' }));
    render(<SimPage gameId="rtai" from={null} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('boom');
    fireEvent.click(screen.getByText('Try again'));
    expect(fetch.mock.calls.length).toBeGreaterThan(1);
  });
});
