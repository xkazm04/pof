/** `/voice`: which game's voice work it opens, the way back, and what it says when there is none. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Voice, * as route from '@/app/voice/page';
import { voiceHref } from '@/components/voice/voiceAddress';

const open = async (q: Record<string, string>) => {
  window.history.replaceState({}, '', `/voice?${new URLSearchParams(q)}`);
  return render(await Voice({ searchParams: Promise.resolve(q) }));
};
const CHAR = { id: 'dent', title: 'Dent', hasArt: false, cast: false, role: 'ghost', group: 'Souls', rounds: 0, open: false };
const VIEW = { characterId: 'dent', title: 'Dent', role: 'ghost', art: [], bibleExcerpt: null, cast: null, rounds: [], characters: [CHAR] };

function stubFetch() {
  const ok = (data: unknown) => Promise.resolve({ json: () => Promise.resolve({ success: true, data }) });
  const fn = vi.fn((url: string) => {
    if (url.endsWith('/voice/gate')) return ok({ token: 'T' });
    if (url.includes('/casting?character=')) return ok(VIEW);
    if (url.includes('/casting')) return ok({ characters: [CHAR], demand: { speakers: [], needsVoice: [], castWithoutLines: [] } });
    return ok({ status: { proven: 0, total: 0, chars: 0, next: [], quests: [] }, queue: [], voices: [] });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const urls = (fn: ReturnType<typeof stubFetch>) => fn.mock.calls.map(([u]) => u);
const back = () => screen.getByRole('link', { name: /←/ });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/'); });

describe('/voice', () => {
  it('opens the voice work of the game the address names, and goes back to the room it came from', async () => {
    const fetch = stubFetch();
    await open({ g: 'gtai', from: 'characters' });
    await screen.findByTestId('voice-status');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Voice');
    expect(urls(fetch).every((u) => u.startsWith('/api/games/gtai/voice'))).toBe(true);
    expect(back().textContent).toContain('Back to the room');
    expect(back().getAttribute('href')).toBe('/?g=gtai&at=characters');
  });

  it('goes back to the matter in the Hall it came from', async () => {
    stubFetch();
    await open({ g: 'gtai', from: 'hall/voice:gtai:voice:dent' });
    expect(back().textContent).toContain('Back to the Hall');
    expect(back().getAttribute('href')).toBe('/?g=gtai&at=hall/voice:gtai:voice:dent');
  });

  it('a malformed way back leads to the plan', async () => {
    stubFetch();
    await open({ g: 'gtai', from: '//evil.example' });
    expect(back().getAttribute('href')).toBe('/?g=gtai');
  });

  it('cast= opens that character; picking another one, or another tab, moves the address', async () => {
    const fetch = stubFetch();
    await open({ g: 'gtai', from: 'quests', cast: 'dent' });
    await screen.findByTestId('voice-casting');
    expect(urls(fetch)).toContain('/api/games/gtai/voice/casting?character=dent');
    fireEvent.click(screen.getByRole('tab', { name: 'Queue' }));
    expect(window.location.search).toBe('?g=gtai&from=quests');
    expect(screen.queryByTestId('voice-casting')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Casting rounds' }));
    expect(new URLSearchParams(window.location.search).get('cast')).toBe('');
    fireEvent.click(await screen.findByTestId('casting-pick'));
    expect(window.location.search).toBe('?g=gtai&from=quests&cast=dent');
  });

  it('the browser\'s Back leaves the Casting page again', async () => {
    stubFetch();
    await open({ g: 'gtai', cast: 'dent' });
    await screen.findByTestId('voice-casting');
    act(() => { window.history.replaceState({}, '', '/voice?g=gtai'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(screen.queryByTestId('voice-casting')).toBeNull());
  });

  it('a game without voice work is told so, and nothing is asked for', async () => {
    const fetch = stubFetch();
    await open({ g: 'pof', from: 'characters' });
    expect(screen.getByRole('alert').textContent).toMatch(/has no voice work in Poof/);
    expect(back().getAttribute('href')).toBe('/?g=pof&at=characters');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('an unknown game, or none, says so and leads back', async () => {
    const fetch = stubFetch();
    await open({ g: 'no-such-game' });
    expect(screen.getByRole('alert').textContent).toContain('no-such-game');
    expect(back().getAttribute('href')).toBe('/');
    cleanup();
    await open({});
    expect(screen.getByRole('alert').textContent).toContain('No game named');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Voice');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('the browser tab names the page', () => expect(route.metadata.title).toBe('Voice · Poof'));

  it('voiceHref spells the address', () => {
    expect(voiceHref({ gameId: 'rtai' })).toBe('/voice?g=rtai');
    expect(voiceHref({ gameId: 'rtai', from: { layer: 'room', room: 'quests' }, cast: '' })).toBe('/voice?g=rtai&from=quests&cast=');
  });
});
