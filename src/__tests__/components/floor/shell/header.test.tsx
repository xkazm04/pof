/** The Floor Plan's own header, title, first paint and Propose (lane SHELL). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Header, type HeaderProps } from '@/components/floor/shell/Header';
import { FloorHostContext, type FloorHost } from '@/components/floor/shell/host';
import { ProposeMenu, proposeRequest } from '@/components/floor/shell/ProposeMenu';
import { placeTitle, usePageTitle } from '@/components/floor/shell/pageTitle';
import { applyPaint, rememberPaint, rememberThemeSwitch } from '@/components/floor/shell/paint';
import { crumbShare, fitGames } from '@/components/floor/shell/useHeaderFit';
import { createZoomStore } from '@/components/floor/shell/zoomStore';
import { plainReason } from '@/components/floor/shell/Boot';
import { rtaiThemeFixture } from '@/lib/floor/fixtures';

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const no = () => {};
const games = Array.from({ length: 7 }, (_, i) => ({ id: `g${i}`, title: `Game ${i}`, line: 'Web', hint: `Game ${i}` }));
const props: HeaderProps = {
  at: { layer: 'plan' }, crumb: {}, games, gameId: 'g0', theme: { available: false, on: true, label: '', reason: '' }, proposeOpen: false,
  onPlan: no, onRoom: no, onGame: no, onFind: no, onTheme: no, onPropose: no,
};
const host: FloorHost = { openStudio: vi.fn(), openProduction: vi.fn(), activity: <i data-testid="activity" />, bridge: null, more: <i data-testid="more" /> };

describe('header', () => {
  it('names the open record, and every place above it is a way back', () => {
    render(<Header {...props} at={{ layer: 'item', room: 'acts', kind: 'questmap', key: 'act1' }} crumb={{ wing: { id: 'story', label: 'Story' }, room: { id: 'acts', label: 'Story acts and beats' }, item: 'Act 1' }} />);
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Act 1');
    expect([...nav.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Floor Plan', 'Story acts and beats']);
  });

  it('shows what the lab lends, and no engine bridge for a game that has none', () => {
    const { rerender } = render(<FloorHostContext.Provider value={host}><Header {...props} /></FloorHostContext.Provider>);
    fireEvent.click(screen.getByTestId('lab-view-studio'));
    expect(host.openStudio).toHaveBeenCalledOnce();
    expect(screen.getByTestId('activity')).toBeTruthy();
    expect(screen.queryByTestId('bridge')).toBeNull();
    rerender(<FloorHostContext.Provider value={{ ...host, bridge: <i data-testid="bridge" /> }}><Header {...props} /></FloorHostContext.Provider>);
    expect(screen.getByTestId('bridge')).toBeTruthy();
    cleanup();
    render(<Header {...props} />);
    expect(screen.queryByTestId('lab-view-studio')).toBeNull();
  });

  it('every game is one Tab stop, and the open one is marked as the current page', () => {
    render(<Header {...props} />);
    const list = [...document.querySelectorAll<HTMLButtonElement>('[data-role="app-game-switch"]')];
    expect(list.map((b) => b.tabIndex)).toEqual(games.map(() => 0));
    expect(list.filter((b) => b.getAttribute('aria-current') === 'page').map((b) => b.dataset.game)).toEqual(['g0']);
  });

  it('a game says how many things need the owner, and says nothing until that is counted or when it is none', () => {
    render(<Header {...props} games={games.map((g, i) => (i === 1 ? { ...g, waiting: { count: 1 } } : i === 2 ? { ...g, waiting: { count: 67 } } : i === 3 ? { ...g, waiting: { count: 0 } } : g))} />);
    const tab = (id: string) => document.querySelector(`[data-role="app-game-switch"][data-game="${id}"]`);
    expect(tab('g1')?.textContent).toContain('1 thing needs you');
    expect(tab('g2')?.textContent).toContain('67 things need you');
    for (const id of ['g0', 'g3']) expect(tab(id)?.querySelector('[data-role="app-game-needs"]')).toBeNull();
  });

  it('the game menu lists every game; a plain key stays inside it and Escape closes it', () => {
    const page = vi.fn();
    window.addEventListener('keydown', page);
    const onGame = vi.fn();
    render(<Header {...props} onGame={onGame} />);
    const open = screen.getByRole('button', { name: /^Game: Game 0/, hidden: true });
    fireEvent.click(open);
    const items = [...document.querySelectorAll<HTMLElement>('[data-role="app-game-item"]')];
    expect(items).toHaveLength(7);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: '2' });
    expect(page).not.toHaveBeenCalled();
    fireEvent.keyDown(items[1], { key: 'Escape' });
    expect(document.querySelector('[data-role="app-game-item"]')).toBeNull();
    fireEvent.click(open);
    fireEvent.click(document.querySelectorAll<HTMLElement>('[data-role="app-game-item"]')[5]);
    expect(onGame).toHaveBeenCalledWith('g5');
    window.removeEventListener('keydown', page);
  });

  it('the switcher gives way in order until the breadcrumb has its share', () => {
    const el = document.createElement('header'), brand = document.createElement('div');
    brand.dataset.part = 'brand';
    el.append(brand);
    Object.defineProperty(el, 'clientWidth', { value: 1440 });
    const free: Record<string, number> = { full: 0, open: 150, titles: 300, menu: 700 };
    Object.defineProperty(brand, 'clientWidth', { get: () => free[el.dataset.games ?? 'full'] });
    expect(crumbShare(1440)).toBe(245);
    expect(fitGames(el)).toBe('titles');
    free.titles = 200;
    expect(fitGames(el)).toBe('menu');
  });

  it('the levels between give way before the switcher, so the record keeps its whole name', () => {
    const el = document.createElement('header');
    el.innerHTML = '<div data-part="brand"><nav data-part="crumbs"><span aria-current="page">Gatekeeper Greeting</span></nav></div>';
    const brand = el.querySelector('[data-part="brand"]') as HTMLElement, name = el.querySelector('span') as HTMLElement;
    Object.defineProperty(el, 'clientWidth', { value: 1440 });
    Object.defineProperty(brand, 'clientWidth', { value: 300 });
    let room: Record<string, number> = { 'full all': 60, 'full nowing': 90, 'full noroom': 150 };
    Object.defineProperty(name, 'scrollWidth', { get: () => 140 });
    Object.defineProperty(name, 'clientWidth', { get: () => room[`${el.dataset.games} ${el.dataset.crumbs}`] ?? 0 });
    expect([fitGames(el), el.dataset.crumbs]).toEqual(['full', 'noroom']);
    room = { 'full noroom': 100, 'open all': 110, 'open nowing': 160 };
    expect([fitGames(el), el.dataset.crumbs]).toEqual(['open', 'nowing']);
  });

  it('one button left: the breadcrumb still shows every level that fits, also under its usual share (a phone)', () => {
    const el = document.createElement('header');
    el.innerHTML = '<div data-part="brand"><nav data-part="crumbs"><span aria-current="page">Tech</span></nav></div>';
    const brand = el.querySelector('[data-part="brand"]') as HTMLElement, name = el.querySelector('span') as HTMLElement;
    Object.defineProperty(el, 'clientWidth', { value: 390 });
    Object.defineProperty(brand, 'clientWidth', { value: 206 });
    let room = 40;
    Object.defineProperty(name, 'scrollWidth', { get: () => 30 });
    Object.defineProperty(name, 'clientWidth', { get: () => (el.dataset.crumbs === 'nowing' ? room + 20 : room) });
    expect([fitGames(el), el.dataset.crumbs]).toEqual(['menu', 'all']);
    room = 15;
    expect([fitGames(el), el.dataset.crumbs]).toEqual(['menu', 'nowing']);
    room = 5;
    expect([fitGames(el), el.dataset.crumbs]).toEqual(['menu', 'noroot']);
  });
});

describe('page title', () => {
  const T = ({ t }: { t: string | null }) => { usePageTitle(t); return null; };
  it('names the place, keeps the activity prefix, and leaves the old title behind', async () => {
    document.head.innerHTML = '<title>PoF</title>';
    const title = placeTitle({ layer: 'item', room: 'characters', kind: 'character', key: 'rivet' }, 'RTAI: Uprising', 'Characters', 'Rivet');
    expect(title).toBe('Rivet \u00B7 Characters \u00B7 RTAI: Uprising \u00B7 Poof');
    const { unmount } = render(<T t={title} />);
    expect(document.title).toBe(title);
    await act(async () => { document.title = '(Running) PoF'; await Promise.resolve(); });
    expect(document.title).toBe(`(Running) ${title}`);
    unmount();
    expect(document.title).toBe('(Running) PoF');
  });
});

describe('first paint', () => {
  it('wears the look the game had last time, unless the owner switched it off', () => {
    const el = document.createElement('div');
    rememberPaint('rtai', rtaiThemeFixture());
    const undo = applyPaint('rtai', el);
    expect(el.style.getPropertyValue('--ground')).toBe(rtaiThemeFixture().tokens.ground);
    undo();
    expect(el.style.getPropertyValue('--ground')).toBe('');
    rememberThemeSwitch(false);
    applyPaint('rtai', el);
    expect(el.style.getPropertyValue('--ground')).toBe('');
    rememberPaint('rtai', null);
    rememberThemeSwitch(true);
    applyPaint('rtai', el);
    expect(el.style.getPropertyValue('--ground')).toBe('');
  });
});

describe('propose', () => {
  it('says it sends nothing before anything is written, then copies a request the agent can act on', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText }, userAgent: 'x', platform: 'x' });
    const onCopied = vi.fn();
    render(<ProposeMenu at={{ left: 0, top: 0, lot: { x: 3, y: 4 } }} game={{ id: 'rtai', title: 'RTAI' }} onClose={no} onCopied={onCopied} />);
    expect(screen.getByRole('dialog').textContent).toContain('Poof does not send this');
    const copy = screen.getByRole('button', { name: 'Copy request' }) as HTMLButtonElement;
    expect(copy.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('The area to propose'), { target: { value: 'Photo mode' } });
    await act(async () => { fireEvent.click(copy); });
    expect(writeText).toHaveBeenCalledWith(proposeRequest({ id: 'rtai', title: 'RTAI' }, 'Photo mode', { x: 3, y: 4 }));
    expect(onCopied).toHaveBeenCalledOnce();
  });

  it('shows the text to copy by hand when the browser refuses', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('no')) }, userAgent: 'x', platform: 'x' });
    render(<ProposeMenu at={{ left: 0, top: 0 }} game={{ id: 'rtai', title: 'RTAI' }} onClose={no} onCopied={no} />);
    fireEvent.change(screen.getByLabelText('The area to propose'), { target: { value: 'Photo mode' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy request' })); });
    expect((screen.getByLabelText('The request to copy') as HTMLTextAreaElement).value).toContain('Photo mode');
  });
});

it('the zoom store tells only real changes', () => {
  const z = createZoomStore(), cb = vi.fn();
  z.subscribe(cb);
  z.set({ ratio: 1 }); z.set({ ratio: 1.2 }); z.set({ level: 'detail' });
  expect(cb).toHaveBeenCalledTimes(2);
  expect(z.get()).toEqual({ level: 'detail', ratio: 1.2 });
});

it('a failure reads as plain words, never as the server\u2019s text', () => {
  for (const e of ['Failed to fetch', 'Request failed (HTTP 500)', 'no fixture for x']) expect(plainReason(e)).not.toContain(e);
});

describe('lore addresses', () => {
  it('a full record is a place with its own name; a selection is still the room', async () => {
    const { isLoreRecord, loreName } = await import('@/components/floor/shell/recordName');
    const { floorFixture } = await import('@/lib/floor/fixtures');
    const lore = floorFixture('rtai').lore!;
    expect(loreName(lore, 'cast', 'rivet/record')).toBe('Rivet');
    expect(loreName(lore, 'thread', `${lore.threads[0].id}/record`)).toBe(lore.threads[0].label);
    expect(isLoreRecord({ layer: 'item', room: 'codex', kind: 'cast', key: 'rivet/record' })).toBe(true);
    const at = { layer: 'item' as const, room: 'codex', kind: 'cast', key: 'rivet' };
    expect(isLoreRecord(at)).toBe(false);
    render(<Header {...props} at={at} crumb={{ room: { id: 'codex', label: 'Codex / lore' }, selection: true }} />);
    expect(document.querySelector('[aria-current="page"]')?.textContent).toBe('Codex / lore');
  });
});
