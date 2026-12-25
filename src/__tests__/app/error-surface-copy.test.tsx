/**
 * `src/app/error.tsx` is the only boundary of a whole page. It once told a person on the 3D view that the catalog had
 * crashed, and promised that nothing was lost. Pinned here: the page is derived from the address, a promise about the
 * person's work appears only where it is true, an unknown address guesses nothing, the way to the plan leaves the place
 * behind, nothing of the app's stores is needed, and the boundary never tries again by itself.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const pathname = { current: '/' };
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

import AppError from '@/app/error';
import NotFound from '@/app/not-found';
import { UNKNOWN_SURFACE, resolveSurface } from '@/lib/shell/surfaces';

const boom = Object.assign(new Error('rows.map is not a function'), { name: 'TypeError' });

/** Render the boundary at a path and return its full text + the retry spy. */
function renderAt(path: string, search = '') {
  pathname.current = path;
  window.history.replaceState(null, '', `${path}${search}`);
  const retry = vi.fn();
  const { container } = render(<AppError error={boom} retry={retry} />);
  return { text: container.textContent ?? '', retry, container };
}
const planLink = () => screen.getByRole('link', { name: 'Open the Floor Plan' });
const after = () => { cleanup(); pathname.current = '/'; window.history.replaceState(null, '', '/'); vi.restoreAllMocks(); };

describe('app/error.tsx', () => {
  afterEach(after);

  it('names the Floor Plan on /, and says what is kept', () => {
    const { text, container } = renderAt('/');
    expect(container.querySelector('h2')?.textContent).toBe('The Floor Plan could not be shown');
    expect(text).toContain('Nothing you recorded was changed.');
    expect(text).toContain('A thought or an answer you had not sent is kept in this tab.');
  });

  it('guesses nothing on an undeclared path', () => {
    const { text, container } = renderAt('/does-not-exist');
    expect(container.querySelector('h2')?.textContent).toBe('This page could not be shown');
    expect(text).not.toContain('kept in this tab');
  });

  it('opens the plan of the same game without the place in the address', () => {
    renderAt('/', '?g=glass-ferry&at=hall/decision:x&step=a');
    expect(planLink().getAttribute('href')).toBe('/?g=glass-ferry');
    cleanup();
    renderAt('/', '?g=..%2Fx&at=acts');
    expect(planLink().getAttribute('href')).toBe('/');
  });

  it('folds the technical text away, with a button that copies it, and tries again only when asked', () => {
    const { container, retry } = renderAt('/');
    const details = container.querySelector('details');
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain('TypeError: rows.map is not a function');
    expect(screen.getByRole('button', { name: 'Copy for an agent' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('takes something that is no Error too', () => {
    const { container } = render(<AppError error="a plain string" retry={() => {}} />);
    expect(container.textContent).toContain('Error: a plain string');
  });

  it('depends on no store and no game data, which could be what crashed', () => {
    for (const file of ['src/app/error.tsx', 'src/app/not-found.tsx', 'src/components/floor/shared/BrokenCard.tsx']) {
      expect(readFileSync(join(process.cwd(), file), 'utf8')).not.toMatch(/from '(@\/stores|\.\.\/data|@\/components\/floor\/data)/);
    }
  });
});

describe('app/error.tsx never auto-retries', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.runOnlyPendingTimers(); vi.useRealTimers(); after(); });

  it('does not call retry on mount, on re-render, or on any timer', () => {
    const retry = vi.fn();
    const { rerender } = render(<AppError error={boom} retry={retry} />);
    rerender(<AppError error={boom} retry={retry} />);
    vi.advanceTimersByTime(60_000);
    expect(retry).not.toHaveBeenCalled();
  });
});

describe('app/not-found.tsx gives a mistyped URL a way to the plan', () => {
  afterEach(after);

  it('names the missing path and links to the plan', () => {
    pathname.current = '/layuot';
    const { container } = render(<NotFound />);
    expect(container.textContent).toContain('/layuot');
    expect(planLink().getAttribute('href')).toBe('/');
  });
});

describe('the surface map itself', () => {
  it('resolves the longest matching page, and an unknown path to the one that guesses nothing', () => {
    expect(resolveSurface('/art/round-1').route).toBe('/art');
    expect(resolveSurface('/voice/').route).toBe('/voice');
    expect(resolveSurface('/nope')).toBe(UNKNOWN_SURFACE);
    expect(resolveSurface(null)).toBe(UNKNOWN_SURFACE);
    expect(resolveSurface('/').name).toBe('Floor Plan');
    expect(UNKNOWN_SURFACE.crash.stateClaim).toBeNull();
  });
});
