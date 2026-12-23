// @vitest-environment jsdom
// Page turns between the shelf's routes: an Up link goes back in history only when the page it names is the entry
// behind this one, and the waiting cue stays until the next page is really there.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Navigate = typeof import('@m/shelf/runtime/navigate');

let nav: Navigate;
const router = { push: vi.fn(), replace: vi.fn() };
const back = vi.fn();
const cue = () => document.querySelector('.turn-wait');

/** The address the browser shows when a route commits. */
const at = (path: string) => window.history.replaceState(null, '', path);
/** The router commits a page this turn asked for. */
const commit = (path: string) => {
  at(path);
  nav.routeCommitted(path);
};
/** The visitor uses the browser's Back or Forward and lands on `path`. */
const browserTo = (path: string) => {
  at(path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  nav.routeCommitted(path);
};
const press = (path: string, options: Parameters<Navigate['go']>[2] = {}) => {
  nav.go(router, path, options);
  commit(path);
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  window.matchMedia = ((q: string) => ({ matches: true, media: q })) as unknown as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.spyOn(window.history, 'back').mockImplementation(back);
  document.body.innerHTML = '<main tabindex="-1"></main><button>x</button>';
  nav = await import('@m/shelf/runtime/navigate');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  router.push.mockClear();
  router.replace.mockClear();
  back.mockClear();
});

describe('the Up link', () => {
  it('goes back when the page it names is the entry behind', () => {
    commit('/');
    press('/make/web-action/');
    nav.go(router, '/', { up: true });
    expect(back).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledTimes(1); // only the turn into the spread
  });

  it('still knows the entry behind after a sideways step that replaced this one', () => {
    commit('/');
    press('/make/web-action/');
    press('/make/web-action/racing/');
    press('/make/web-action/roguelite/', { replace: true });
    nav.go(router, '/make/web-action/', { up: true, replace: true });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('never goes back after the browser’s own Back: what lies behind may be another site', () => {
    commit('/make/web-action/'); // the visit starts here, from a shared link
    press('/');
    browserTo('/make/web-action/');
    nav.go(router, '/', { up: true });
    expect(back).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenLastCalledWith('/');
  });
});

describe('a slow turn', () => {
  it('keeps the waiting cue, the focus and the place until the page arrives, however late', async () => {
    commit('/');
    const button = document.querySelector('button')!;
    button.focus();
    nav.go(router, '/make/web-action/');
    await vi.advanceTimersByTimeAsync(400);
    expect(cue()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(6000);
    expect(cue()).not.toBeNull();
    expect(document.activeElement).toBe(button);
    expect(window.scrollTo).not.toHaveBeenCalled();
    commit('/make/web-action/');
    await vi.advanceTimersByTimeAsync(0);
    expect(cue()).toBeNull();
    expect(document.activeElement?.tagName).toBe('MAIN');
  });

  it('shows no cue for a page that arrives in time', async () => {
    commit('/');
    press('/make/web-action/');
    await vi.advanceTimersByTimeAsync(5000);
    expect(cue()).toBeNull();
    expect(document.activeElement?.tagName).toBe('MAIN');
  });

  it('drops the cue when the visitor goes back instead of waiting', async () => {
    commit('/');
    press('/make/web-action/');
    nav.go(router, '/make/web-action/racing/');
    await vi.advanceTimersByTimeAsync(4000);
    expect(cue()).not.toBeNull();
    browserTo('/');
    expect(cue()).toBeNull();
  });
});
