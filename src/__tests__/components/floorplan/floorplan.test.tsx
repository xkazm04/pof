/**
 * Floor Plan v2, the plan and the home hall: seven rooms (`PLAN_ROOMS`) from a /4 fixture (Vision, the one views room,
 * drawing ONE graphical block of its view at rest when it has no milestone line; Vision the milestone line, or its decisions' marks when it has neither), readiness and the countdown, the top move, the two lanes, since your last visit, drafts.
 */
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { FloorPlan, lastVisitKey } from '@/components/layout-lab/game/floorplan';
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
  it('draws seven rooms, four over the hall and three under it, each saying in words what waits on the owner', async () => {
    stub(() => ok(snapshot()));
    const { container } = mount();
    await screen.findByTestId('fp-plan');
    expect(container.querySelectorAll('section.fp-room')).toHaveLength(7);
    const rows = [...container.querySelectorAll('.fp-row')].map((r) => [...r.querySelectorAll('section.fp-room')].map((s) => s.getAttribute('data-testid')));
    expect(rows).toEqual([
      ['fp-room-vision', 'fp-room-story', 'fp-room-characters', 'fp-room-run'],
      ['fp-room-art', 'fp-room-sound', 'fp-room-tech'],
    ]);
    expect([...room('vision').querySelectorAll('.fp-room-name')].map((h) => h.textContent)).toEqual(['Vision']);
    expect(room('run').querySelector('.fp-room-name')?.textContent).toBe('Daily run');
    // Vision gathers the charter: 11 decisions, the trailer problem (Tom's), four drafts.
    expect(within(room('vision')).getByTestId('fp-strip-vision').getAttribute('title')).toMatch(/^11 decisions:/);
    expect([...within(room('vision')).getByTestId('fp-strip-vision').querySelectorAll('.fp-badge')].map((b) => b.textContent)).toEqual(['1 needs you', '4 to confirm']);
    // The voice problem sits on story.dialogue, which is drawn in Sound.
    expect([...within(room('sound')).getByTestId('fp-strip-sound').querySelectorAll('.fp-badge')].map((b) => b.textContent)).toEqual(['1 needs you']);
    expect(room('run').querySelector('[data-testid^="fp-strip-"]')).toBeNull();
    expect(container.querySelector('.fp-segbar, [data-testid="fp-key"]')).toBeNull();
    expect(container.querySelector('.fp-dim-text')).toBeNull();
    expect(container.querySelector('[aria-label$="the hall"]')).toBeTruthy();
    expect(container.querySelector('.fp-titleblock, aside')).toBeNull();
  });

  it('the hall header is one slim line without the game title: engine and phase ride as its tooltip', async () => {
    stub(() => ok(snapshot()));
    render(<FloorPlan gameId="lanternfall" title="Lanternfall" fallback={null} intro={<h2>Cockpit intro</h2>} />);
    const head = await screen.findByTestId('fp-titleblock');
    expect(head.querySelector('h3')).toBeNull();
    expect(head.textContent).not.toContain('Lanternfall');
    expect(head.getAttribute('title')).toContain('godot · production');
    expect(screen.queryByText('Cockpit intro')).toBeNull();
  });

  it('draws ONE graphical block per room at rest, the most visual one: figure before checklist, images before cards', async () => {
    // Only Vision draws the agent's view now (Story and Tech draw the production), and only without a milestone line.
    const base = snapshot();
    const snap = { ...base, meta: { ...base.meta, milestones: undefined }, views: { ...base.views, vision: base.views!.tech } };
    stub(() => ok(snap));
    const { container } = mount();
    await screen.findByTestId('fp-plan');
    for (const r of container.querySelectorAll('section.fp-room')) expect(r.querySelectorAll('[data-block]').length).toBeLessThanOrEqual(1);
    const vision = room('vision');
    expect(vision.querySelector('.fp-room-body')?.getAttribute('data-rest')).toBe('figure');
    expect(vision.querySelector('.fp-figure-value')?.textContent).toBe('3/5');
    expect(vision.querySelector('[data-block="checklist"]')).toBeNull();
    // Tech keeps its badges in words, but draws its indicators, never the tech view.
    const tech = room('tech');
    expect([...within(tech).getByTestId('fp-strip-tech').querySelectorAll('.fp-badge')].map((b) => b.textContent)).toEqual(['1 needs you', '1 to confirm']);
    expect(within(tech).getByTestId('fp-strip-tech').querySelector('svg')).toBeNull();
    expect(tech.querySelector('.fp-room-body')?.getAttribute('data-rest')).toBe('tech');
    expect(tech.querySelector('[data-block]')).toBeNull();
    expect(tech.textContent).toContain('Nothing measured yet');
    expect(room('story').querySelector('[data-block]')).toBeNull();
    expect(room('story').textContent).toContain('No acts tracked yet');
    // The look view never leaks into Art: with no production written, Art says nothing is tracked.
    expect(room('art').querySelector('[data-block]')).toBeNull();
    expect(room('art').textContent).toContain('Nothing tracked yet');
  });

  it('a room picks images over cards at rest, lazy and sized, with a real alt', async () => {
    const base = snapshot();
    stub(() => ok({ ...base, meta: { ...base.meta, milestones: undefined }, views: { ...base.views, vision: base.views!.look } }));
    mount();
    await screen.findByTestId('fp-plan');
    const look = room('vision');
    expect(look.querySelector('[data-block]')?.getAttribute('data-block')).toBe('images');
    const img = look.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/api/games/lanternfall/files/image?asset=ines-portrait');
    expect(img?.getAttribute('alt')).toBe('Ines, in game');
    expect(img?.getAttribute('loading')).toBe('lazy');
    expect(img?.getAttribute('width')).toBe('58');
    expect(look.querySelectorAll('img')[1]?.getAttribute('src')).toBe('/api/games/lanternfall/files/image?path=art%2Fghost.png');
    expect(look.textContent).not.toContain('Image model');
  });

  it('Vision draws the ship milestone line at rest when the meta has milestones', async () => {
    stub(() => ok(snapshot()));
    mount();
    await screen.findByTestId('fp-plan');
    expect(room('vision').querySelector('.fp-room-body')?.getAttribute('data-rest')).toBe('milestones');
    expect(room('story').querySelector('.fp-room-body')?.getAttribute('data-rest')).toBe('story');
    expect(room('characters').textContent).toContain('No cast tracked yet');
  });

  it('a room draws a spine as one bar with its stop names for a screen reader', async () => {
    const base = snapshot();
    stub(() => ok({ ...base, meta: { ...base.meta, milestones: undefined },
      views: { ...base.views, vision: { ...base.views!.story, room: base.views!.story.room!.filter((b) => b.type !== 'figure') } } }));
    mount();
    await screen.findByTestId('fp-plan');
    const v = room('vision');
    expect([...v.querySelectorAll('.fp-spine-label')].map((s) => s.textContent)).toEqual(['Prologue', 'Chapter 1', 'Chapter 2', 'Ending']);
    expect(v.querySelector('.fp-rest-caption')?.textContent).toBe('2 of 4 built');
  });

  it('a room draws a checklist as a meter', async () => {
    const base = snapshot();
    stub(() => ok({ ...base, meta: { ...base.meta, milestones: undefined },
      views: { ...base.views, vision: { ...base.views!.tech, room: base.views!.tech.room!.filter((b) => b.type !== 'figure') } } }));
    mount();
    await screen.findByTestId('fp-plan');
    const meter = room('vision').querySelector('[data-block="checklist"] .fp-check-meter');
    expect(meter?.getAttribute('aria-label')).toBe('2 of 5 ready');
    expect(meter?.querySelectorAll('li')).toHaveLength(5);
  });

  it('a room without a view shows its decisions as marks and one quiet line, never an empty box', async () => {
    const base = snapshot();
    // Without milestones Vision has no line to draw, and no view: its decisions' marks.
    stub(() => ok({ ...base, meta: { ...base.meta, milestones: undefined } }));
    mount();
    await screen.findByTestId('fp-plan');
    const fallback = within(room('vision')).getByTestId('fp-room-fallback');
    expect([...fallback.querySelectorAll('.fp-marks li')].map((c) => c.textContent)).toEqual([
      'Pitch (Confirmed)', 'Scope (Locked)', 'Audience (Drafted)', 'Genre and type (Proven)', 'Core loop (Drafted)',
      'Save and load (Open)', 'Combat (Not needed)', 'Store page (Needs attention)', 'Price (Confirmed)',
      'Original or fan work (Not needed)', 'Licences (Drafted)',
    ]);
    expect(fallback.querySelector('.fp-marks li')?.getAttribute('title')).toBe('Pitch: Confirmed');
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
    expect(within(top).getByRole('button', { name: /Let Claude Code generate one/ }).getAttribute('title')).toBe('A synthetic voice is drafted today for you to approve');
    expect(within(top).getByTestId('fp-cause').textContent).toBe('No voice actor is booked; all lines are written');
    const details = within(top).getByTestId('fp-top-details');
    const text = document.getElementById(details.getAttribute('aria-controls') ?? '');
    expect(details.getAttribute('aria-expanded')).toBe('false');
    expect(text?.hidden).toBe(true);
    fireEvent.click(details);
    expect(details.getAttribute('aria-expanded')).toBe('true');
    expect(text?.hidden).toBe(false);
    expect(text?.textContent).toBe('Cast a voice for Ines');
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
