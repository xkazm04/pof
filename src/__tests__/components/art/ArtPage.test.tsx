/** `/art`: which game's rounds it opens, the way back, and what it says when there are none. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import Art, * as route from '@/app/art/page';

const open = async (q: Record<string, string>) => render(await Art({ searchParams: Promise.resolve(q) }));
function stubFetch() {
  const fn = vi.fn((url: string) => Promise.resolve({ json: () => Promise.resolve({ success: true, data: url.endsWith('/gate') ? { token: 'T' }
    : { gameId: 'gtai', readAt: 'a', configured: true, problems: [], rounds: [] } }) }));
  vi.stubGlobal('fetch', fn);
  return fn;
}
const back = () => screen.getByRole('link', { name: /←/ });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('/art', () => {
  it('opens the rounds of the game the address names, and goes back to the room it came from', async () => {
    const fetch = stubFetch();
    await open({ g: 'gtai', from: 'store' });
    await screen.findByText('No art rounds yet');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Art');
    expect(fetch.mock.calls.map(([u]) => u)).toEqual(['/api/games/gtai/art']);
    expect(screen.getByTestId('art-what').textContent).toBe('Old picture rounds, to look at. Pictures are now judged in the Hall.');
    expect(screen.getByRole('link', { name: 'the Hall' }).getAttribute('href')).toBe('/?g=gtai&at=hall');
    expect(back().getAttribute('href')).toBe('/?g=gtai&at=store');
  });

  it('a game without art rounds is told so, and nothing is asked for', async () => {
    const fetch = stubFetch();
    await open({ g: 'pof' });
    expect(screen.getByRole('alert').textContent).toMatch(/has no art rounds in Poof/);
    expect(back().getAttribute('href')).toBe('/?g=pof');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('an unknown game, or none, says so and leads back', async () => {
    stubFetch();
    await open({ g: 'no-such-game' });
    expect(screen.getByRole('alert').textContent).toContain('no-such-game');
    expect(back().getAttribute('href')).toBe('/');
    cleanup();
    await open({});
    expect(screen.getByRole('alert').textContent).toContain('No game named');
  });

  it('the browser tab names the page', () => expect(route.metadata.title).toBe('Art · Poof'));
});
