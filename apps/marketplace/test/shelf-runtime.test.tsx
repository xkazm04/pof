// @vitest-environment jsdom
// The page runtime around server-rendered markup. A page link keeps what its address says after the `?`: a page turn to
// one showcase game must not land on another. And the studio visit keeps the keyboard on the drawing just picked.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { realGame, shelfFrameworks, shelfGenres } from '@m/shelf/data';
import { ShelfRuntime } from '@m/shelf/runtime/ShelfRuntime';

const go = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {} }), usePathname: () => '/make/web-action/racing/' }));
vi.mock('@m/shelf/runtime/navigate', () => ({ go, routeCommitted() {} }));

let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

it('picking a drawing in the studio visit leaves the focus on it', () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  act(() =>
    root.render(
      <ShelfRuntime stage="A" view="home" catalog={{ frameworks: shelfFrameworks(), genres: shelfGenres() }} real={realGame()}>
        <button type="button" data-act="real:0">
          In development
        </button>
      </ShelfRuntime>,
    ),
  );
  act(() => document.querySelector<HTMLButtonElement>('[data-act]')!.click());
  expect(document.activeElement?.className).toBe('go-back');
  const third = document.querySelectorAll<HTMLButtonElement>('.dev-select button')[2]!;
  third.focus();
  act(() => third.click());
  expect(document.activeElement).toBe(document.querySelectorAll('.dev-select button')[2]);
  expect(document.activeElement?.getAttribute('aria-pressed')).toBe('true');
});

it('turns to the full address of the link', () => {
  act(() =>
    root.render(
      <ShelfRuntime stage="A" view="idea" catalog={{ frameworks: shelfFrameworks(), genres: shelfGenres() }} real={realGame()}>
        <a href="/showcase/?game=wasteland-racing" data-turn="ink">
          See a real one
        </a>
      </ShelfRuntime>,
    ),
  );
  act(() => document.querySelector<HTMLAnchorElement>('a[data-turn]')!.click());
  expect(go.mock.calls.map((c) => c[1])).toEqual(['/showcase/?game=wasteland-racing']);
});
