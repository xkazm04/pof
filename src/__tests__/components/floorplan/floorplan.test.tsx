/**
 * Floor Plan v2, the plan and the home hall: eight rooms from a /4 fixture (each drawing its own view, or its decisions
 * as chips when it has none), readiness and the countdown, the top move, the two lanes, since your last visit, drafts.
 */
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { lastVisitKey } from '@/components/layout-lab/game/floorplan';
import { snapshot } from './fixture';
import { mount, ok, posts, room, sent, stub, setupFloorPlanEnv } from './harness';

setupFloorPlanEnv();

describe('the fixture', () => {
  it('is a valid pof.status-snapshot/4', () => {
    const r = parseStatusSnapshot(snapshot());
    expect(r.ok ? 'ok' : JSON.stringify(r.issues)).toBe('ok');
  });
});

describe('the plan at rest', () => {
  it('draws eight rooms, four over the hall and four under it, each with its decision count', async () => {
    stub(() => ok(snapshot()));
    const { container } = mount();
    await screen.findByTestId('fp-plan');
    expect(container.querySelectorAll('section.fp-room')).toHaveLength(8);
    const rows = [...container.querySelectorAll('.fp-row')].map((r) => [...r.querySelectorAll('section.fp-room')].map((s) => s.getAttribute('data-testid')));
    expect(rows).toEqual([
      ['fp-room-vision', 'fp-room-play', 'fp-room-story', 'fp-room-systems'],
      ['fp-room-look', 'fp-room-tech', 'fp-room-ship', 'fp-room-rights'],
    ]);
    expect([...container.querySelectorAll('.fp-dim-text')].map((d) => d.textContent)).toContain('4 decisions');
    expect(container.querySelector('[aria-label$="the hall"]')).toBeTruthy();
    expect(container.querySelector('.fp-titleblock, aside')).toBeNull();
  });

  it('draws each room’s own view: figure, checklist, spine, images and provider chips', async () => {
    stub(() => ok(snapshot()));
    mount();
    await screen.findByTestId('fp-plan');
    const tech = room('tech');
    expect(tech.querySelector('.fp-figure-value')?.textContent).toBe('3/5');
    expect(tech.querySelectorAll('[data-block="checklist"] li')).toHaveLength(5);
    expect(within(tech).getByTestId('fp-strip-tech').textContent).toContain('1 draft');
    expect(tech.querySelectorAll('.fp-strip-tags li')).toHaveLength(2);
    const story = room('story');
    expect([...story.querySelectorAll('.fp-spine-label')].map((s) => s.textContent)).toEqual(['Prologue', 'Chapter 1', 'Chapter 2', 'Ending']);
    const img = room('look').querySelector('img');
    expect(img?.getAttribute('src')).toBe('/api/games/lanternfall/files/image?asset=ines-portrait');
    expect(img?.getAttribute('alt')).toBe('Ines, in game');
    expect(img?.getAttribute('loading')).toBe('lazy');
    expect(img?.getAttribute('width')).toBe('58');
    expect(room('look').querySelectorAll('img')[1]?.getAttribute('src')).toBe('/api/games/lanternfall/files/image?path=art%2Fghost.png');
    expect([...room('look').querySelectorAll('.fp-card-chip b')].map((b) => b.textContent)).toEqual(['Image model', 'Voice service']);
  });

  it('a room without a view shows its decisions as chips and one quiet line, never an empty box', async () => {
    stub(() => ok(snapshot()));
    mount();
    await screen.findByTestId('fp-plan');
    const fallback = within(room('vision')).getByTestId('fp-room-fallback');
    expect([...fallback.querySelectorAll('.fp-dchip')].map((c) => c.textContent)).toEqual([
      'Pitch(Confirmed)', 'Scope(Locked)', 'Audience(Drafted)',
    ]);
    expect(fallback.textContent).toContain('Claude Code has not drawn this room yet');
    expect(room('vision').getAttribute('data-walls')).toBe('pencil');
    expect(room('tech').querySelector('[data-testid="fp-room-fallback"]')).toBeNull();
  });

  it('shows readiness and the countdown to the launch with its milestone flags', async () => {
    stub(() => ok(snapshot()));
    mount();
    expect((await screen.findByTestId('fp-ready')).getAttribute('aria-label')).toMatch(/percent ready: 8 of 18 settled, 1 proven/);
    const count = screen.getByTestId('fp-countdown');
    expect(count.textContent).toContain('120 days');
    expect(count.textContent).toContain('to Next Fest, 16 Apr 2027');
    expect([...count.querySelectorAll('.fp-tl-flag .fp-tl-day')].map((d) => d.textContent)).toEqual(['31 Jan', '15 Mar']);
  });
});

describe('the hall, nothing selected: what needs you', () => {
  it('headlines the first move only a person can make, and its choice posts as a problem choice', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const top = await screen.findByTestId('fp-top-move');
    expect(within(top).getByRole('heading', { level: 3 }).textContent).toBe('Ines has no voice yet');
    expect(within(top).getByText('A synthetic voice is drafted today for you to approve')).toBeTruthy();
    await act(async () => { fireEvent.click(within(top).getByRole('button', { name: 'Cast an actor' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(sent(fn)).toEqual([{ body: { kind: 'answer', problemId: 'p-voice', choice: 'Cast an actor' }, gate: 'tok-1' }]);
  });

  it('lists every open problem in two lanes; an agent row opens its decision', async () => {
    stub(() => ok(snapshot()));
    mount();
    const you = await screen.findByTestId('fp-lane-you');
    expect([...you.querySelectorAll('.fp-lane-text b')].map((b) => b.textContent)).toEqual([
      'Ines has no voice yet', 'Trailer missing', 'Nothing has been measured on a real Steam Deck',
    ]);
    expect(you.textContent).toContain('ranks 2-4 of 4');
    expect(you.querySelector('li[data-top]')?.textContent).toContain('Ines has no voice yet');
    const agent = screen.getByTestId('fp-lane-agent');
    fireEvent.click(within(agent).getByRole('button', { name: /^Problem 1: Linux runs at 42 fps/ }));
    expect((await screen.findByTestId('fp-decision')).getAttribute('data-dimension')).toBe('tech.performance');
    expect(room('tech').getAttribute('data-active')).toBe('true');
  });

  it('groups what changed since onboarding on a first visit, and the drafts to review', async () => {
    stub(() => ok(snapshot()));
    mount();
    const since = await screen.findByTestId('fp-since');
    expect([...since.querySelectorAll('.fp-since-text b')].map((b) => b.textContent)).toEqual([
      'Drafted 3 decisions', 'Raised 2 problems', 'Imported 2,115 assets', 'Applied your 1 answer',
    ]);
    expect(within(screen.getByTestId('fp-home')).getByTestId('fp-drafts').textContent).toContain('8 drafts to review');
  });

  it('reads the last visit once from localStorage and writes it when the page goes away', async () => {
    window.localStorage.setItem(lastVisitKey('lanternfall'), '2026-12-14T00:00:00.000Z');
    stub(() => ok(snapshot()));
    const { unmount } = mount();
    const since = await screen.findByTestId('fp-since');
    expect([...since.querySelectorAll('.fp-since-text b')].map((b) => b.textContent)).toEqual(['Imported 2,115 assets', 'Applied your 1 answer']);
    unmount();
    expect(window.localStorage.getItem(lastVisitKey('lanternfall'))).not.toBe('2026-12-14T00:00:00.000Z');
  });
});
