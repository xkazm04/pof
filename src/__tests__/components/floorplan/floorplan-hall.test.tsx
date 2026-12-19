/**
 * Floor Plan v2, the hall with something open: a room (active, its settle bar, hall blocks, all decisions, Escape), the
 * Vision charter, review stepping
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
  it('makes the room active, dims the rest, and shows its problems in the settle bar, its hall blocks, and all its decisions in a dialog; Escape closes it', async () => {
    stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Tech');
    expect(room('tech').getAttribute('data-active')).toBe('true');
    expect(room('tech').querySelector('.fp-door')?.getAttribute('data-open')).toBe('true');
    expect(room('story').getAttribute('data-dimmed')).toBe('true');
    expect(within(hall).getByTestId('fp-crumbs').textContent).toContain('Tech');
    expect(within(hall).getByRole('button', { name: 'Close Tech' })).toBeTruthy();
    expect(hall.querySelector('aside')).toBeNull();
    const settle = within(hall).getByTestId('fp-settle');
    expect([...settle.querySelectorAll('button[aria-label^="Problem"]')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Problem 1: Linux runs at 42 fps (target 60). Claude Code’s move', 'Problem 4: Nothing has been measured on a real Steam Deck. Your move',
    ]);
    expect(settle.textContent).toContain('1 draft · Review');
    const lines = hall.querySelectorAll('.fp-check-line');
    expect(lines).toHaveLength(5);
    expect(lines[0].textContent).toContain('Performance inside budget');
    expect(lines[0].textContent).toContain('Night 42 slowed crowded fights');
    expect(lines[0].querySelector('.fp-check-problem')?.getAttribute('aria-label')).toBe('Problem 1: Claude Code’s move');
    expect(hall.querySelector('[data-block="facts"]')?.textContent).toContain('boot/main.tscn');
    fireEvent.click(within(settle).getByRole('button', { name: 'All decisions (3)' }));
    const dialog = await screen.findByRole('dialog');
    expect([...dialog.querySelectorAll('.fp-dchip')].map((c) => c.getAttribute('aria-label'))).toEqual([
      'Engine · Confirmed', 'Performance budget · Needs attention, confirmed', 'Platforms · Needs attention, drafted',
    ]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Platforms · Needs attention, drafted' }));
    expect((await screen.findByTestId('fp-decision')).getAttribute('data-dimension')).toBe('tech.platforms');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect((await screen.findByTestId('fp-room-hall')).getAttribute('data-area')).toBe('tech');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByTestId('fp-home')).toBeTruthy();
    expect(room('tech').getAttribute('data-active')).toBeNull();
  });

  it('Review steps through the room’s drafts; Confirm posts the move and steps on', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Vision');
    const settle = within(hall).getByTestId('fp-settle');
    expect(settle.textContent).toContain('4 drafts · Review');
    fireEvent.click(within(settle).getByRole('button', { name: /drafts · Review/ }));
    const review = await screen.findByTestId('fp-review');
    const count = () => within(review).getByTestId('fp-review-count').textContent;
    expect(count()).toBe('1 of 4');
    expect(within(review).getByTestId('fp-decision').getAttribute('data-dimension')).toBe('vision.audience');
    fireEvent.click(within(review).getByRole('button', { name: 'Next draft' }));
    expect(count()).toBe('2 of 4');
    fireEvent.click(within(review).getByRole('button', { name: 'Previous draft' }));
    expect(count()).toBe('1 of 4');
    await act(async () => { fireEvent.click(within(within(review).getByTestId('fp-controls')).getByRole('button', { name: 'Confirm' })); });
    await waitFor(() => expect(count()).toBe('2 of 4'));
    expect(within(review).getByTestId('fp-decision').getAttribute('data-dimension')).toBe('play.loop');
    expect(sent(fn)).toEqual([{ body: { kind: 'move', dimension: 'vision.audience', value: 'confirmed' }, gate: 'tok-1' }]);
  });

  it('Vision’s hall is the charter: one card per gathered area, each decision a row that opens it', async () => {
    stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Vision');
    const charter = within(hall).getByTestId('fp-charter');
    expect([...charter.querySelectorAll('.fp-ccard')].map((c) => c.getAttribute('data-area'))).toEqual(['vision', 'play', 'systems', 'ship', 'rights']);
    expect(charter.querySelector('.fp-charter-lead')).toBeTruthy();
    // Vision's hall has no "All decisions": the charter lists them all.
    expect(within(hall).queryByRole('button', { name: /^All decisions/ })).toBeNull();
    fireEvent.click(within(charter).getByRole('button', { name: /^Price · Confirmed:/ }));
    expect((await screen.findByTestId('fp-decision')).getAttribute('data-dimension')).toBe('ship.price');
    expect(within(screen.getByTestId('fp-decision-hall')).getByTestId('fp-crumbs').textContent).toMatch(/Vision.*Price/);
  });
});

describe('a decision open', () => {
  it('with its own hall view: a compact strip over the cast sheet; Confirm posts', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const story = await openRoom('Story');
    expect(story.querySelectorAll('.fp-route-stop')).toHaveLength(4);
    // The room's figure (the hall has none) opens with it; its spine is not repeated beside the hall's fuller one.
    expect(story.querySelector('[data-block="figure"] .fp-figure-value')?.textContent).toBe('1');
    // story.cast is drawn in Characters (ROOM_OF_DIMENSION): it opens from that room's decisions.
    fireEvent.click(screen.getByRole('button', { name: /^Open Characters:/ }));
    const hall = await screen.findByTestId('fp-room-hall');
    expect(hall.getAttribute('data-area')).toBe('characters');
    expect(within(hall).getByTestId('fp-cast-empty')).toBeTruthy();
    fireEvent.click(within(hall).getByRole('button', { name: 'All decisions (1)' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Characters · Drafted' }));
    const dh = await screen.findByTestId('fp-decision-hall');
    expect(within(dh).getByTestId('fp-crumbs').textContent).toMatch(/Characters.*Characters/);
    const strip = within(dh).getByTestId('fp-decision-strip');
    expect(strip.textContent).toContain('Drafted by Claude Code from pitch.md:65');
    expect(within(strip).getByTestId('fp-answer').textContent).toContain('Ines, who wants to know who lit the fire');
    expect([...dh.querySelectorAll('.fp-card-name')].map((n) => n.textContent)).toEqual(['Ines', 'The keeper']);
    expect(within(dh).getByTestId('fp-no-portrait').textContent).toBe('No portrait yet');
    await act(async () => { fireEvent.click(within(strip).getByRole('button', { name: 'Confirm' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(sent(fn)[0].body).toEqual({ kind: 'move', dimension: 'story.cast', value: 'confirmed' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect((await screen.findByTestId('fp-room-hall')).getAttribute('data-area')).toBe('characters');
  });

  it('without a view: the decision sheet, whose controls post their bodies with the page token', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Tech');
    fireEvent.click(within(within(hall).getByTestId('fp-settle')).getByRole('button', { name: /^Problem 1: Linux runs at 42 fps/ }));
    const sheet = await screen.findByTestId('fp-decision');
    expect(sheet.getAttribute('data-dimension')).toBe('tech.performance');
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
    fireEvent.click(within(hall).getByRole('button', { name: /^Pitch · Confirmed:/ }));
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
