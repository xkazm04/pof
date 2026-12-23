// @vitest-environment jsdom
// The store as a visitor with a screen reader meets it: one spoken sentence per change, never the rolling digits or
// the whole reader panel, and a framework panel that says whether it is chosen.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shelfFrameworks, shelfGenres, storeGames } from '@m/shelf/data';
import { Store } from '@m/shelf/preview/store/Store';
import { ShelfContext, type ShelfContextValue } from '@m/shelf/runtime/context';

vi.mock('@m/shelf/runtime/ShelfLink', () => ({ ShelfLink: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const games = storeGames();
const value: ShelfContextValue = {
  stage: 'C',
  catalog: { frameworks: shelfFrameworks(), genres: shelfGenres() },
  games: new Map(games.map((g) => [g.id, g])),
  adult: false,
  lockAdult() {},
  open() {},
  on: () => () => {},
  setAgentSource() {},
};
const panel = (name: string) => ({ name, line: '', src: '/a.webp', srcSet: '' });
let root: Root | null = null;
let host: HTMLElement;

const frame = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(undefined))); });
const mount = () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <ShelfContext.Provider value={value}>
        <Store panels={[panel('Decision story'), panel('Web action')]} />
      </ShelfContext.Provider>,
    ),
  );
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  window.history.replaceState(null, '', '/preview/browse/');
  mount();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const LIVE = '[aria-live],[role="status"],[role="alert"]';

describe('the address', () => {
  it('opens on the shelf a link describes, and keeps the address in step', async () => {
    act(() => root!.unmount());
    window.history.replaceState(null, '', '/preview/browse/?genre=racing&time=short');
    mount();
    await frame();
    const said = host.querySelector('#results [role="status"]')!;
    const short = Number(said.textContent!.split(' ')[0]);
    expect(short).toBeGreaterThan(0);
    expect(host.querySelector<HTMLSelectElement>('select[data-filter="time"]')!.value).toBe('short');
    act(() => host.querySelector<HTMLButtonElement>('.quick button[aria-pressed="true"]')!.click());
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(window.location.search).toBe('?genre=racing');
    expect(Number(said.textContent!.split(' ')[0])).toBeGreaterThan(short);
  });
});

describe('clearing the filters', () => {
  it('keeps the focus in the results: the button that was pressed is gone', async () => {
    act(() => host.querySelector<HTMLButtonElement>('.duo .p1')!.click());
    const reset = host.querySelector<HTMLButtonElement>('.reset')!;
    reset.focus();
    act(() => reset.click());
    await frame();
    expect(host.querySelector('.reset')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('#results'));
  });
});

describe('what the store says out loud', () => {
  it('speaks the count as one sentence, outside the digits that roll', () => {
    expect(host.querySelector('.count b')?.closest(LIVE)).toBeNull();
    expect(host.querySelector('#results [role="status"]')?.textContent).toBe('224 sample games, 18+ hidden');
    act(() => host.querySelector<HTMLButtonElement>('.duo .p1')!.click());
    expect(host.querySelector('#results [role="status"]')?.textContent).toBe('83 sample games, 18+ hidden');
  });

  it('does not read the reader panel aloud each time a card takes the focus', () => {
    const reader = host.querySelector('#reader')!;
    expect(reader.closest(LIVE)).toBeNull();
    expect(reader.getAttribute('aria-label')).toBe('About the game in focus');
  });
});
