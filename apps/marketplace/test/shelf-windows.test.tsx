// @vitest-environment jsdom
// The shelf's windows and poster for a keyboard or a screen reader: what is selected is said, an error belongs to its
// field, and the focus never falls off the page.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getStageB } from '@m/data/load';
import { realGame, shelfFrameworks, shelfGenres, toShelfGame } from '@m/shelf/data';
import { PlayScene } from '@m/shelf/layers/PlayScene';
import { DevScene, DobScene, ZoomScene } from '@m/shelf/layers/scenes';
import { Duo } from '@m/shelf/parts';
import { Poster } from '@m/shelf/preview/Poster';
import { ShelfContext, type ShelfContextValue } from '@m/shelf/runtime/context';

vi.mock('@m/shelf/runtime/ShelfLink', () => ({ ShelfLink: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const games = getStageB().map(toShelfGame);
const real = realGame();
const actions = { open() {}, back() {}, frame() {}, tag() {} };
const shelf: ShelfContextValue = {
  stage: 'B',
  catalog: { frameworks: shelfFrameworks(), genres: shelfGenres() },
  games: new Map(games.map((g) => [g.id, g])),
  adult: false,
  lockAdult() {},
  open() {},
  on: () => () => {},
  setAgentSource() {},
};
let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});
const show = (node: React.ReactNode) => act(() => root!.render(node));
const button = (label: RegExp) => [...host.querySelectorAll('button')].find((b) => label.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!;

describe('what is selected', () => {
  it('the poster names the game a turn brought in, and its strip is a named group', () => {
    show(
      <ShelfContext.Provider value={shelf}>
        <Poster ids={games.map((g) => g.id)} />
      </ShelfContext.Provider>,
    );
    expect(host.querySelector('[role="status"]')?.textContent).toBe(`${games[3]!.title}, 4 of 9`);
    act(() => button(/Next game/).click());
    expect(host.querySelector('[role="status"]')?.textContent).toBe(`${games[4]!.title}, 5 of 9`);
    expect(host.querySelector('.strip')?.getAttribute('role')).toBe('group');
  });

  it('the studio visit marks the drawing on show, and an enlarged picture says what it is', () => {
    show(<DevScene real={real} index={1} act={actions} />);
    expect([...host.querySelectorAll('.dev-select button')].map((b) => b.getAttribute('aria-pressed'))).toEqual(real.art.map((_, i) => String(i === 1)));
    show(<ZoomScene game={undefined} real={real} index={1} />);
    expect(host.querySelector('img')?.alt).toBe(`${real.title} concept art 2, enlarged`);
    show(<ZoomScene game={games[0]} real={real} index={0} />);
    expect(host.querySelector('img')?.alt).toBe(`${games[0]!.title}, enlarged`);
  });

  it('the store’s framework panels say which one filters the shelf', () => {
    const p = (name: string) => ({ name, line: '', src: '/a.webp', srcSet: '' });
    show(<Duo panels={[p('Decision story'), p('Web action')]} onPick={() => {}} picked={1} />);
    expect([...host.querySelectorAll('.panel')].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });
});

describe('nothing is lost', () => {
  it('an arrow key pressed on a poster button keeps the focus on that button of the next game', () => {
    show(
      <ShelfContext.Provider value={shelf}>
        <Poster ids={games.map((g) => g.id)} />
      </ShelfContext.Provider>,
    );
    host.querySelector<HTMLButtonElement>('.poster-text .secondary')!.focus();
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    expect(host.querySelector('[role="status"]')?.textContent).toBe(`${games[4]!.title}, 5 of 9`);
    expect(document.activeElement).toBe(host.querySelector('.poster-text .secondary'));
  });

  it('a wrong date of birth marks its field and is tied to it', () => {
    show(<DobScene act={actions} onAdult={() => {}} />);
    const input = host.querySelector('input')!;
    expect(input.getAttribute('aria-invalid')).toBeNull();
    act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toMatch(/Enter a real date of birth/);
    expect(document.activeElement).toBe(input);
  });

  it('Play it again puts the focus on the sample, not on nothing', () => {
    show(<PlayScene game={games.find((g) => g.session === 'runs')!} act={actions} />);
    for (let i = 0; i < 3; i++) act(() => host.querySelector<HTMLButtonElement>('.primary')!.click());
    act(() => button(/Play it again/).click());
    expect(document.activeElement).toBe(host.querySelector('#playback .primary'));
  });
});
