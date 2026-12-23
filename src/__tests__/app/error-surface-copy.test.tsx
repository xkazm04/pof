/**
 * `src/app/error.tsx` is the app's only error boundary, so it serves a crash on every page. It once told a person on the
 * 3D view that the catalog had crashed, and promised that nothing was lost. Pinned here: the page is derived from the
 * address, a promise about saved work appears only where it is true, an unknown address guesses nothing, and the
 * boundary never tries again by itself.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const pathname = { current: '/' };
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

import AppError from '@/app/error';
import NotFound from '@/app/not-found';
import { HOME_RETURN, NAVIGABLE_SURFACES, UNKNOWN_SURFACE, resolveSurface } from '@/lib/shell/surfaces';

const boom = Object.assign(new Error('rows.map is not a function'), { name: 'TypeError' });

/** Render the boundary at a path and return its full text + the reset spy. */
function renderAt(path: string) {
  pathname.current = path;
  const reset = vi.fn();
  const { container } = render(<AppError error={boom} reset={reset} />);
  return { text: container.textContent ?? '', reset, container };
}

const SENT = 'you had already sent are saved';

describe('app/error.tsx names the page it is on', () => {
  afterEach(() => { cleanup(); pathname.current = '/'; vi.restoreAllMocks(); });

  it('names the story map on /story and below it, and claims only what is true there', () => {
    for (const path of ['/story', '/story/act-1']) {
      const { text, container } = renderAt(path);
      expect(container.querySelector('h1')?.textContent).toBe('The story map crashed');
      expect(text).toContain('only reads graphs already imported');
      expect(text).not.toContain(SENT);
      cleanup();
    }
  });

  it('names the combat lab on /sim', () => {
    const { text, container } = renderAt('/sim');
    expect(container.querySelector('h1')?.textContent).toBe('The combat lab crashed');
    expect(text).not.toContain(SENT);
  });

  it('names the Floor Plan on /, and promises only what was sent', () => {
    const { text, container } = renderAt('/');
    expect(container.querySelector('h1')?.textContent).toBe('The Floor Plan crashed');
    expect(text).toContain(SENT);
  });

  it('guesses nothing on an undeclared path — no subject, no state claim', () => {
    const { text, container } = renderAt('/does-not-exist');
    expect(container.querySelector('h1')?.textContent).toBe('This page crashed');
    expect(text).toContain('could not match this address');
    expect(text).not.toContain(SENT);
  });

  it('offers the way back from every other page, and never points the start page at itself', () => {
    const off = renderAt('/story');
    const home = off.container.querySelector(`a[aria-label="${HOME_RETURN.ariaLabel}"]`);
    expect(home?.getAttribute('href')).toBe(HOME_RETURN.href);
    cleanup();
    const start = renderAt('/');
    expect(start.container.querySelector(`a[aria-label="${HOME_RETURN.ariaLabel}"]`)).toBeNull();
  });

  it('PRESERVED: still reports the error identity and both manual recovery affordances', () => {
    const { text } = renderAt('/');
    expect(text).toContain('TypeError: rows.map is not a function');
    expect(screen.getByText('Try rendering again')).toBeTruthy();
    expect(screen.getByText('Reload the page')).toBeTruthy();
  });
});

describe('app/error.tsx never auto-retries', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.runOnlyPendingTimers(); vi.useRealTimers(); cleanup(); pathname.current = '/'; });

  it('does not call reset on mount, on re-render, or on any timer', () => {
    pathname.current = '/story';
    const reset = vi.fn();
    const reload = vi.fn();
    Object.defineProperty(window, 'location', { value: { ...window.location, reload }, writable: true });
    const { rerender } = render(<AppError error={boom} reset={reset} />);
    rerender(<AppError error={boom} reset={reset} />);
    vi.advanceTimersByTime(60_000);
    expect(reset).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('app/not-found.tsx gives a mistyped URL a route home', () => {
  afterEach(() => { cleanup(); pathname.current = '/'; });

  it('names the missing path and links back to the start page with the shared accessible name', () => {
    pathname.current = '/layuot';
    const { container } = render(<NotFound />);
    expect(container.textContent).toContain('/layuot');
    const home = container.querySelector(`a[aria-label="${HOME_RETURN.ariaLabel}"]`);
    expect(home?.getAttribute('href')).toBe(HOME_RETURN.href);
    expect(home?.textContent).toBe(HOME_RETURN.label);
  });

  it('offers exactly the pages that open without a game', () => {
    pathname.current = '/nope';
    const { container } = render(<NotFound />);
    const hrefs = Array.from(container.querySelectorAll('li a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(NAVIGABLE_SURFACES.map((s) => s.route));
    expect(hrefs.length).toBeGreaterThan(0);
  });
});

describe('the surface map itself', () => {
  it('resolves the longest matching page, and an unknown path to the one that guesses nothing', () => {
    expect(resolveSurface('/story/act-1').route).toBe('/story');
    expect(resolveSurface('/voice/').route).toBe('/voice');
    expect(resolveSurface('/nope')).toBe(UNKNOWN_SURFACE);
    expect(resolveSurface(null)).toBe(UNKNOWN_SURFACE);
    expect(resolveSurface('/').isHome).toBe(true);
    expect(UNKNOWN_SURFACE.crash.stateClaim).toBeNull();
  });
});
