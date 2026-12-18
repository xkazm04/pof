/**
 * Floor Plan v2, the hall with something open: a room (active, its hall blocks and problems, Escape), review stepping
 * with a confirm, a decision with its own view under its strip or the decision sheet, a refusal, and the empty and
 * error states. Every click is checked against the body it posts and the page token it carries.
 */
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ONBOARD_LINE } from '@/components/layout-lab/game/floorplan';
import { snapshot } from './fixture';
import { fail, mount, ok, openRoom, posts, room, sent, stub, setupFloorPlanEnv } from './harness';

setupFloorPlanEnv();

describe('a room open', () => {
  it('makes the room active, dims the rest, and shows its problems, hall blocks and decisions; Escape closes it', async () => {
    stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Engine and tech');
    expect(room('tech').getAttribute('data-active')).toBe('true');
    expect(room('tech').querySelector('.fp-door')?.getAttribute('data-open')).toBe('true');
    expect(room('story').getAttribute('data-dimmed')).toBe('true');
    expect(within(hall).getByTestId('fp-crumbs').textContent).toContain('Engine and tech');
    expect(within(hall).getByRole('button', { name: 'Close Engine and tech' })).toBeTruthy();
    expect([...within(hall).getByTestId('fp-room-problems').querySelectorAll('b')].map((b) => b.textContent)).toEqual([
      'Linux runs at 42 fps (target 60)', 'Nothing has been measured on a real Steam Deck',
    ]);
    const lines = hall.querySelectorAll('.fp-check-line');
    expect(lines).toHaveLength(5);
    expect(lines[0].textContent).toContain('Performance inside budget');
    expect(lines[0].textContent).toContain('Night 42 slowed crowded fights');
    expect(lines[0].querySelector('.fp-check-problem')?.getAttribute('aria-label')).toBe('Problem 1: Claude Code’s move');
    expect(hall.querySelector('[data-block="facts"]')?.textContent).toContain('boot/main.tscn');
    expect(within(hall).getByRole('button', { name: 'Platforms · Needs attention, drafted' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByTestId('fp-home')).toBeTruthy();
    expect(room('tech').getAttribute('data-active')).toBeNull();
  });

  it('Review steps through the room’s drafts; Confirm posts the move and steps on', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('World and story');
    expect(within(hall).getByTestId('fp-drafts').textContent).toContain('2 drafts in this room');
    fireEvent.click(within(hall).getByRole('button', { name: 'Review' }));
    const review = await screen.findByTestId('fp-review');
    const count = () => within(review).getByTestId('fp-review-count').textContent;
    expect(count()).toBe('1 of 2');
    expect(within(review).getByTestId('fp-decision').getAttribute('data-dimension')).toBe('story.cast');
    fireEvent.click(within(review).getByRole('button', { name: 'Next draft' }));
    expect(count()).toBe('2 of 2');
    fireEvent.click(within(review).getByRole('button', { name: 'Previous draft' }));
    expect(count()).toBe('1 of 2');
    await act(async () => { fireEvent.click(within(within(review).getByTestId('fp-controls')).getByRole('button', { name: 'Confirm' })); });
    await waitFor(() => expect(count()).toBe('2 of 2'));
    expect(within(review).getByTestId('fp-decision').getAttribute('data-dimension')).toBe('story.structure');
    expect(sent(fn)).toEqual([{ body: { kind: 'move', dimension: 'story.cast', value: 'confirmed' }, gate: 'tok-1' }]);
  });
});

describe('a decision open', () => {
  it('with its own hall view: a compact strip over the cast sheet; Confirm posts', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('World and story');
    expect(hall.querySelectorAll('.fp-route-stop')).toHaveLength(4);
    // The room's figure (the hall has none) opens with it; its spine is not repeated beside the hall's fuller one.
    expect(hall.querySelector('[data-block="figure"] .fp-figure-value')?.textContent).toBe('1');
    fireEvent.click(within(hall).getByRole('button', { name: 'Characters · Drafted' }));
    const dh = await screen.findByTestId('fp-decision-hall');
    expect(within(dh).getByTestId('fp-crumbs').textContent).toMatch(/World and story.*Characters/);
    const strip = within(dh).getByTestId('fp-decision-strip');
    expect(strip.textContent).toContain('Drafted by Claude Code from pitch.md:65');
    expect(within(strip).getByTestId('fp-answer').textContent).toContain('Ines, who wants to know who lit the fire');
    expect([...dh.querySelectorAll('.fp-card-name')].map((n) => n.textContent)).toEqual(['Ines', 'The keeper']);
    expect(within(dh).getByTestId('fp-no-portrait').textContent).toBe('No portrait yet');
    await act(async () => { fireEvent.click(within(strip).getByRole('button', { name: 'Confirm' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(sent(fn)[0].body).toEqual({ kind: 'move', dimension: 'story.cast', value: 'confirmed' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect((await screen.findByTestId('fp-room-hall')).getAttribute('data-area')).toBe('story');
  });

  it('without a view: the decision sheet, whose controls post their bodies with the page token', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Engine and tech');
    fireEvent.click(within(hall).getByRole('button', { name: 'Performance budget · Needs attention, confirmed' }));
    const sheet = await screen.findByTestId('fp-decision');
    expect(within(sheet).getByTestId('fp-source').textContent).toBe('docs/perf.md');
    const controls = within(sheet).getByTestId('fp-controls');
    await act(async () => { fireEvent.click(within(controls).getByRole('button', { name: 'Lock' })); });
    fireEvent.click(within(controls).getByRole('button', { name: 'Change' }));
    fireEvent.change(within(controls).getByLabelText('Your answer to Performance budget'), { target: { value: '45 fps on Linux' } });
    await act(async () => { fireEvent.click(within(controls).getByRole('button', { name: 'Save answer' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(2));
    expect(sent(fn)).toEqual([
      { body: { kind: 'move', dimension: 'tech.performance', value: 'locked' }, gate: 'tok-1' },
      { body: { kind: 'answer', dimension: 'tech.performance', value: '45 fps on Linux' }, gate: 'tok-1' },
    ]);
  });

  it('a refused POST shows its reason inline and changes nothing', async () => {
    stub(() => ok(snapshot()), () => fail(403, 'Human gate: the Floor Plan page token is missing or expired.'));
    mount();
    const hall = await openRoom('Vision');
    fireEvent.click(within(hall).getByRole('button', { name: 'Pitch · Confirmed' }));
    const sheet = await screen.findByTestId('fp-decision');
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Lock' })); });
    expect((await within(sheet).findByRole('alert')).textContent).toContain('page token is missing or expired');
    expect(within(sheet).getByTestId('fp-l2-state').getAttribute('data-state')).toBe('confirmed');
  });
});

describe('no status yet, and a failed read', () => {
  it('a 404 shows the empty state with the line to tell the agent', async () => {
    stub(() => fail(404, 'lanternfall has no project status yet'));
    mount();
    const empty = await screen.findByTestId('fp-empty');
    expect(within(empty).getByTestId('fp-onboard-line').textContent).toBe(ONBOARD_LINE);
    expect(screen.queryByTestId('facts')).toBeNull();
  });

  it('a failed read shows the reason with Retry over the registered facts', async () => {
    stub(() => fail(500, 'database is locked'));
    mount();
    expect((await screen.findByRole('alert')).textContent).toContain('database is locked');
    expect(screen.getByTestId('facts')).toBeTruthy();
  });
});
