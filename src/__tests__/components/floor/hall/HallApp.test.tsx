import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import { hallMemory } from '@/components/floor/hall/hallMemory';

afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });
beforeAll(() => {
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {});
});

function mount(gameId: string, extra: Partial<HallAppProps> = {}) {
  const props: HallAppProps = { source: fixtureSource, gameId, onSelect: vi.fn(), onExit: vi.fn(), onOpen: vi.fn(), ...extra };
  const view = render(<HallApp {...props} />);
  return { ...view, props };
}
const key = (k: string, init: KeyboardEventInit = {}) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init })); });
const ready = async (c: HTMLElement) => {
  await waitFor(() => expect(c.querySelector('[data-role="hall-section-bar"]')).not.toBeNull());
  // The keymap listener is a passive effect: flush it before the first key press.
  await act(async () => {});
};
const text = (c: HTMLElement, sel: string) => c.querySelector(sel)?.textContent ?? '';

describe('HallApp', () => {
  it('renders the header, sections with counts, the queue and the first matter (Castra: the conflict first)', async () => {
    const { container: c } = mount('castra-clausa');
    await ready(c);
    expect(text(c, 'h1')).toBe('The Hall');
    const tabs = [...c.querySelectorAll('[data-role="hall-section-bar"] button')].map((b) => b.textContent);
    expect(tabs[0]).toMatch(/^For you\d+$/);
    expect(tabs.some((t) => t?.startsWith('Operations'))).toBe(true);
    expect(c.querySelectorAll('[data-role="hall-docket-item"]').length).toBeGreaterThan(0);
    expect(text(c, '[data-role="hall-question"]')).toBe('Choose which camera the genre means');
    expect(c.querySelectorAll('[data-role="hall-conflict-answer"]').length).toBe(2);
    expect(text(c, '[data-testid="hall-says"]')).toMatch(/Choose 1 or 2 first/);
  });

  it('Pillars of Fortune has no decision source and says so; its stale reviews take a recheck', async () => {
    const { container: c } = mount('pof');
    await ready(c);
    expect(c.textContent).toContain('No decision source');
    expect(c.querySelector('[data-role="hall-evidence"]')).not.toBeNull();
    key('1');
    expect(text(c, '[data-testid="hall-says"]')).toBe('Enter asks the agent for a fresh result. This one stays on record.');
    expect((c.querySelector('[data-testid="hall-confirm"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('Request rechecks lists the stale reviews, then asks for each of them through the same door', async () => {
    const sent: { kind: string; gate: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: `ib-${sent.length}` } }), { status: 200 });
    }));
    const { container: c } = mount('pof');
    await ready(c);
    const stale = [...new Set(floorFixture('pof').hall.operations.filter((o) => (o as { stale?: boolean }).stale).map((o) => o.id.slice(o.id.lastIndexOf(':') + 1)))];
    expect(stale.length).toBeGreaterThan(1);
    const ask = [...c.querySelectorAll('button')].find((b) => /^\s*Request .*recheck/.test(b.textContent ?? '')) as HTMLButtonElement;
    expect(ask.disabled).toBe(false);
    fireEvent.click(ask);
    const box = document.querySelector('[data-testid="hall-rechecks-confirm"]') as HTMLElement;
    expect(box.querySelectorAll('li').length).toBe(stale.length);
    expect(sent).toEqual([]);
    fireEvent.click(box.querySelector('[data-testid="hall-rechecks-send"]') as HTMLElement);
    await waitFor(() => expect(sent.length).toBe(stale.length));
    expect(sent.every((b) => b.kind === 'recheck')).toBe(true);
    expect(sent.map((b) => b.gate).sort()).toEqual([...stale].sort());
    await waitFor(() => expect(c.textContent).toContain(`${stale.length} rechecks requested`));
    expect(c.querySelector('[data-testid="hall-rechecks"]')).toBeNull();
  });

  it('keyboard: 1 chooses, the reply says the write, Enter sends it through status/actions with the gate header', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
    }));
    const { container: c, props } = mount('castra-clausa');
    await ready(c);
    key('2');
    expect(text(c, '[data-testid="hall-says"]')).toBe('Enter records "Keep side view" for this conflict. The agent applies it.');
    key('Enter');
    await waitFor(() => expect(calls.length).toBe(2));
    expect(calls[1].url).toBe('/api/games/castra-clausa/status/actions');
    expect((calls[1].init?.headers as Record<string, string>)['x-poof-gate']).toBe('t');
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ kind: 'answer', problemId: 'p-106d00ce', choice: 'Keep side view' });
    await waitFor(() => expect(c.textContent).toMatch(/Session · 1 write recorded/));
    expect(props.onSelect).toHaveBeenCalled();
  });

  it('J / K step through the queue and report the selection; Esc goes back to the plan', async () => {
    const { container: c, props } = mount('castra-clausa');
    await ready(c);
    const first = c.querySelector('[data-role="hall-docket-item"][aria-current="true"]')?.getAttribute('data-entry');
    key('j');
    const second = c.querySelector('[data-role="hall-docket-item"][aria-current="true"]')?.getAttribute('data-entry');
    expect(second).not.toBe(first);
    expect(props.onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id: second }));
    key('k');
    expect(c.querySelector('[data-role="hall-docket-item"][aria-current="true"]')?.getAttribute('data-entry')).toBe(first);
    key('Escape');
    expect(props.onExit).toHaveBeenCalled();
  });

  it('a deep link opens its matter (at=hall/decision:<id>)', async () => {
    const { container: c } = mount('rtai', { item: { kind: 'decision', id: 'rtai:vision.feeling' } });
    await ready(c);
    expect(c.querySelector('[data-role="hall-docket-item"][aria-current="true"]')?.getAttribute('data-entry')).toBe('rtai:vision.feeling');
    expect(text(c, '[data-testid="hall-says"]')).toMatch(/^Enter confirms the agent's draft as your answer to [^/]*\.$/);
  });

  it('casting: takes play through the shared AudioPlayer; P with nothing playing says so', async () => {
    const { container: c } = mount('rtai', { item: { kind: 'voice', id: 'rtai:voice:dent' } });
    await ready(c);
    expect(c.querySelectorAll('[data-role="hall-audition-take"]').length).toBeGreaterThan(0);
    expect(c.querySelector('[data-role="hall-audition-take"] audio')).not.toBeNull();
    key('p');
    expect(c.textContent).toContain('Play a candidate to select a voice.');
    expect(text(c, '[data-testid="hall-says"]')).toMatch(/A voice cannot be cast from the Hall yet\.$/); // this game has no Voice room
    expect([...c.querySelectorAll('button, a')].some((b) => b.textContent?.includes('Voice room'))).toBe(false);
  });

  it('casting: a game with a Voice room gets a way into it, on this character', async () => {
    const l0 = { ...floorFixture('rtai').l0, workRooms: ['voice' as const] };
    const source: FloorSource = { ...fixtureSource, l0: async () => ({ ok: true, data: l0 }) };
    const { container: c } = mount('rtai', { source, item: { kind: 'voice', id: 'rtai:voice:dent' } });
    await ready(c);
    expect(text(c, '[data-testid="hall-says"]')).toMatch(/A voice cannot be cast from the Hall yet\. Cast it in the Voice room\.$/);
    const link = [...c.querySelectorAll('a')].find((a) => a.textContent?.includes('Voice room'))!;
    const to = new URL(link.getAttribute('href')!, 'http://poof.test');
    expect(to.pathname).toBe('/voice');
    // `from` is this matter in the Hall, so the page's way back lands on it again.
    expect(Object.fromEntries(to.searchParams)).toEqual({ g: 'rtai', from: 'hall/voice:rtai:voice:dent', cast: 'dent' });
  });

  it('casting: the speed button changes how the takes play, and About shows the note on the take', async () => {
    const { container: c } = mount('rtai', { item: { kind: 'voice', id: 'rtai:voice:dent' } });
    await ready(c);
    const rate = () => c.querySelector<HTMLAudioElement>('[data-role="hall-audition-take"] audio')?.playbackRate;
    fireEvent.click(c.querySelector('[aria-label^="Playback speed"]') as HTMLElement);
    expect(rate()).toBe(1.2);
    const about = c.querySelector('[aria-label^="About "]') as HTMLElement;
    fireEvent.click(about);
    expect(about.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(about.getAttribute('aria-controls') ?? '')?.textContent).toBeTruthy();
  });

  it('search (/) filters across the Hall; the record dialog opens with H and closes with Esc', async () => {
    const { container: c } = mount('rtai');
    await ready(c);
    key('/');
    const input = c.querySelector('input[type="search"]') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'dent' } });
    expect(c.textContent).toMatch(/\d+ results? across the Hall/);
    input.blur();
    key('h');
    expect(document.querySelector('[data-testid="hall-record"]')).not.toBeNull();
    key('Escape');
    expect(document.querySelector('[data-testid="hall-record"]')).toBeNull();
  });
});
