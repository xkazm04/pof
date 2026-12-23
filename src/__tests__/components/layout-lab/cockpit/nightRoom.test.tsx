/**
 * The Cockpit's Night room over a stubbed fetch (spark game-cockpit, 2026-12-13): the picker (newest first, a
 * night without a page disabled with why), the lane roster with "answered" counts, choice toggles drafting the
 * whole night, ONE submit carrying only new or changed answers and the human-gate header, ConfirmDialog only
 * when a recorded choice changes, and Submit held while the gate has no token.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { NightRoom, nightOptionLabel } from '@/components/layout-lab/game/cockpit/night/nightRoom';
import { howToPlayLines } from '@/components/layout-lab/game/cockpit/night/nightHowToPlay';
import { LIGHT } from '@/components/layout-lab/theme';
import type { NightPage, NightsList } from '@/lib/games/nights/nightTypes';

const list = (over: Partial<NightsList> = {}): NightsList => ({
  gameId: 'gtai', readAt: '2026-12-13T08:00:00Z', configured: true,
  nights: [
    { night: 'n39', root: 'gtai-n39', hasPage: true, lanes: 2, calls: 3, openCalls: 2, at: '2026-12-13T06:00:00Z' },
    { night: 'n38', root: 'gtai-n38', hasPage: false, lanes: 0, calls: 0, openCalls: 0 },
  ], ...over,
});
const page = (over: Partial<NightPage> = {}): NightPage => ({
  gameId: 'gtai', night: 'n39', readAt: '2026-12-13T08:00:00Z', title: 'Night 39', lede: 'Two lanes ran.',
  howToPlay: ['# Run it', 'godot --path game'],
  sharedCalls: [{ key: 'shared#0', question: 'Ship the build?', recommendation: 'yes' }],
  lanes: [
    {
      id: 'arena', name: 'Arena', commits: 3, verdict: 'Arena feels good.', got: ['dash'], weak: ['camera'],
      calls: [{ key: 'arena#0', question: 'Keep the dash?', recommendation: 'keep it' }],
      media: [{ kind: 'image', name: 'a.png', url: '/api/games/gtai/nights/n39/media?lane=arena&n=0', caption: 'the dash' }, { kind: 'video', name: 'b.mp4', unservable: 'file not found' }],
    },
    { id: 'hud', name: 'HUD', verdict: 'HUD is rough.', got: [], weak: [], calls: [{ key: 'hud#0', question: 'Bigger ammo font?', recommendation: '' }], media: [] },
  ],
  verdicts: { schema: 'gtai.night-verdicts/1', night: 'n39', at: '2026-12-13T07:00:00Z', calls: [{ key: 'arena#0', question: 'Keep the dash?', choice: 'yes', note: 'nice' }] },
  problems: [], ...over,
});

type Res = { success: boolean; data?: unknown; error?: string };
function stubFetch(h: { list?: Res; page?: Res; gate?: Res; save?: Res } = {}) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    const res: Res = url.endsWith('/decisions/gate') ? h.gate ?? { success: true, data: { token: 'tok' } }
      : init?.method === 'POST' ? h.save ?? { success: true, data: {} }
      : url.endsWith('/nights') ? h.list ?? { success: true, data: list() }
      : h.page ?? { success: true, data: page() };
    return Promise.resolve({ json: () => Promise.resolve(res) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const posts = (fn: ReturnType<typeof stubFetch>) =>
  fn.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'POST') as [string, RequestInit][];
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });
const room = () => render(<NightRoom t={LIGHT} gameId="gtai" />);
const call = (key: string) => screen.getAllByTestId('night-call').find((c) => c.getAttribute('data-key') === key)!;
const choose = (key: string, choice: string) => fireEvent.click(within(call(key)).getByTestId(`night-choice-${choice}`));
const submitReady = () => waitFor(() => expect((screen.getByTestId('night-submit') as HTMLButtonElement).disabled).toBe(false));

describe('nightOptionLabel', () => {
  it('tells a page that can not be read from one not written yet, and never counts calls it can not check', () => {
    const n = list().nights[0];
    expect(nightOptionLabel({ ...n, hasPage: false, problem: 'x' })).toBe('Night n39 · the morning page can not be read');
    expect(nightOptionLabel({ ...n, problem: 'x' })).toBe('Night n39 · 2 lanes · answers can not be read');
  });
});

describe('NightRoom', () => {
  it('lists nights newest first; a night without a page is disabled and says why', async () => {
    stubFetch();
    room();
    const picker = (await screen.findByTestId('night-picker')) as HTMLSelectElement;
    const opts = [...picker.options];
    expect(opts.map((o) => o.value)).toEqual(['n39', 'n38']);
    expect(opts[1].disabled).toBe(true);
    expect(opts[1].textContent).toContain('no morning page yet');
    expect(picker.value).toBe('n39');
    expect(nightOptionLabel(list().nights[0])).toBe('Night n39 · 2 lanes · 2 open');
  });

  it('shows the lane roster with answered counts, the selected lane\'s media, got/weak and its calls', async () => {
    stubFetch();
    room();
    await screen.findByTestId('night-roster');
    const items = screen.getAllByTestId('night-roster-item');
    expect(items.map((i) => i.getAttribute('data-id'))).toEqual(['arena', 'hud', 'shared']);
    expect(items[0].textContent).toContain('1/1 answered'); // prefilled from page.verdicts
    expect(items[1].textContent).toContain('0/1 answered');
    expect(items[0].getAttribute('aria-current')).toBe('true');
    expect(screen.getByTestId('night-media').querySelector('img')?.getAttribute('src')).toContain('lane=arena&n=0');
    expect(screen.getByTestId('night-got').textContent).toContain('dash');
    expect(screen.getByTestId('night-weak').textContent).toContain('camera');
    expect(within(call('arena#0')).getByTestId('night-choice-yes').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(items[2]);
    expect(call('shared#0').textContent).toContain('Ship the build?');
  });

  it('ONE submit sends only new or changed answers, with the gate header — no confirm when nothing recorded changes', async () => {
    const fn = stubFetch();
    room();
    await screen.findByTestId('night-roster');
    expect((screen.getByTestId('night-submit') as HTMLButtonElement).disabled).toBe(true); // nothing new yet
    fireEvent.click(screen.getAllByTestId('night-roster-item')[1]);
    choose('hud#0', 'no');
    fireEvent.click(screen.getAllByTestId('night-roster-item')[2]);
    choose('shared#0', 'play-first');
    choose('shared#0', 'play-first'); // toggled off again (never recorded)
    choose('shared#0', 'yes');
    await submitReady();
    fireEvent.click(screen.getByTestId('night-submit'));
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    const [url, init] = posts(fn)[0];
    expect(url).toBe('/api/games/gtai/nights/n39/verdicts');
    expect(JSON.parse(init.body as string)).toEqual({
      calls: [
        { key: 'hud#0', question: 'Bigger ammo font?', choice: 'no' },
        { key: 'shared#0', question: 'Ship the build?', choice: 'yes' },
      ],
    });
    expect((init.headers as Record<string, string>)['x-voice-gate']).toBe('tok');
  });

  it('says when a note has no answer (it is not sent), and that note survives the submit', async () => {
    const fn = stubFetch();
    room();
    await screen.findByTestId('night-roster');
    fireEvent.click(screen.getAllByTestId('night-roster-item')[2]);
    fireEvent.click(within(call('shared#0')).getByRole('button', { name: /note/i }));
    fireEvent.change(within(call('shared#0')).getByRole('textbox'), { target: { value: 'ask me tomorrow' } });
    expect(screen.getByTestId('night-submit-bar').textContent).toContain('1 note without an answer (not sent)');
    fireEvent.click(screen.getAllByTestId('night-roster-item')[1]);
    choose('hud#0', 'no');
    await submitReady();
    // The page is read again after the submit, as the server does it: a new read time, the answer recorded.
    const rec = page();
    const fresh = page({ readAt: '2026-12-13T09:00:00Z', verdicts: { ...rec.verdicts!, calls: [...rec.verdicts!.calls, { key: 'hud#0', question: 'Bigger ammo font?', choice: 'no' }] } });
    fn.mockImplementation((url: string, init?: RequestInit) => Promise.resolve({ json: () => Promise.resolve(
      url.endsWith('/decisions/gate') ? { success: true, data: { token: 'tok' } } : init?.method === 'POST' ? { success: true, data: {} }
        : url.endsWith('/nights') ? { success: true, data: list() } : { success: true, data: fresh }) }));
    fireEvent.click(screen.getByTestId('night-submit'));
    await waitFor(() => expect(screen.getByTestId('night-submit-bar').textContent).toContain('nothing new to send'));
    fireEvent.click(screen.getAllByTestId('night-roster-item')[2]);
    expect((within(call('shared#0')).getByRole('textbox') as HTMLInputElement).value).toBe('ask me tomorrow');
  });

  it('unsent answers are still there after leaving the tab and coming back', async () => {
    stubFetch();
    const first = room();
    await screen.findByTestId('night-roster');
    fireEvent.click(screen.getAllByTestId('night-roster-item')[1]);
    choose('hud#0', 'no');
    first.unmount();
    room();
    await screen.findByTestId('night-roster');
    expect(screen.getByTestId('night-submit-bar').textContent).toContain('1 new or changed');
  });

  it('changing a recorded choice asks first, names the change, and posts only after the confirm', async () => {
    const fn = stubFetch();
    room();
    await screen.findByTestId('night-roster');
    choose('arena#0', 'no');
    expect(call('arena#0').textContent).toContain('changed — recorded: Yes / as recommended');
    await submitReady();
    fireEvent.click(screen.getByTestId('night-submit'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('night-overwrite').textContent).toContain('Yes / as recommended → No');
    expect(posts(fn)).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send 1 answer' }));
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(JSON.parse(posts(fn)[0][1].body as string)).toEqual({ calls: [{ key: 'arena#0', question: 'Keep the dash?', choice: 'no', note: 'nice' }] });
  });

  it('a note-only edit of a recorded answer is sent without a confirm', async () => {
    const fn = stubFetch();
    room();
    await screen.findByTestId('night-roster');
    fireEvent.change(within(call('arena#0')).getByRole('textbox'), { target: { value: 'nicer' } });
    await submitReady();
    fireEvent.click(screen.getByTestId('night-submit'));
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(JSON.parse(posts(fn)[0][1].body as string).calls).toEqual([{ key: 'arena#0', question: 'Keep the dash?', choice: 'yes', note: 'nicer' }]);
  });

  it('holds Submit while the gate has no token and says why; a refused POST shows its message', async () => {
    stubFetch({ gate: { success: false, error: 'gate is browser-only' } });
    room();
    await screen.findByTestId('night-roster');
    choose('arena#0', 'play-first');
    expect((await screen.findByTestId('cockpit-gate-note')).textContent).toContain('gate is browser-only');
    expect((screen.getByTestId('night-submit') as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    sessionStorage.clear(); // a new visit: the unsent answer above would come back

    stubFetch({ save: { success: false, error: 'Human gate: token expired' } });
    room();
    await screen.findByTestId('night-roster');
    fireEvent.click(screen.getAllByTestId('night-roster-item')[1]);
    choose('hud#0', 'yes');
    await submitReady();
    fireEvent.click(screen.getByTestId('night-submit'));
    expect((await screen.findByText(/verdicts not saved/)).textContent).toContain('Human gate: token expired');
  });

  it('an unconfigured game names the reason instead of an empty panel', async () => {
    stubFetch({ list: { success: true, data: list({ configured: false, reason: 'no night root matches ../gtai-n*', nights: [] }) } });
    room();
    expect((await screen.findByText('No night roots configured')).parentElement?.textContent).toContain('no night root matches ../gtai-n*');
  });

  it('how to play: `# ` lines are headings, the rest are commands', () => {
    expect(howToPlayLines(['# Run it', 'godot --path game', '', '# Test'])).toEqual([
      { kind: 'heading', text: 'Run it' }, { kind: 'command', text: 'godot --path game' }, { kind: 'heading', text: 'Test' },
    ]);
  });
});
