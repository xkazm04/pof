/**
 * Floor Plan v2, deciding without opening: the quick Confirm / Change on the drafts list and on Claude Code's lane, the
 * headline when the owner has nothing to do, an open room's questions (its Decisions dialog), and Review's keys. Every
 * quick click is checked against the body it posts: the same body the decision sheet's controls post.
 */
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fps, snapshot } from './fixture';
import { mount, ok, openRoom, posts, sent, stub, setupFloorPlanEnv } from './harness';

setupFloorPlanEnv();

/** Only Claude Code's problem is open, and it sits on a draft (Platforms). */
const agentOnly = () => snapshot({ blockers: [{ ...fps, dimension: 'tech.platforms' }] });

describe('what needs you, when nothing does', () => {
  it('says nothing needs the owner (never Claude Code’s problem as theirs) and leads with the drafts', async () => {
    stub(() => ok(agentOnly()));
    mount();
    const top = await screen.findByTestId('fp-top-move');
    expect(within(top).getByRole('heading', { level: 3 }).textContent).toBe('Nothing needs you right now');
    expect(top.textContent).toContain('Claude Code has the open problem in hand');
    expect(top.textContent).toContain('8 drafts wait for your read');
    expect(top.textContent).not.toContain(fps.title);
    expect(screen.getByTestId('fp-drafts').textContent).toContain('8 drafts to review');
    expect(screen.getByTestId('fp-lane-agent').querySelector('li[data-top]')).toBeNull();
  });

  it('a draft row confirms in place with the sheet’s body', async () => {
    const fn = stub(() => ok(agentOnly()));
    mount();
    const home = await screen.findByTestId('fp-home');
    await act(async () => { fireEvent.click(within(home).getByRole('button', { name: 'Confirm Audience' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(sent(fn)).toEqual([{ body: { kind: 'move', dimension: 'vision.audience', value: 'confirmed' }, gate: 'tok-1' }]);
  });

  it('a draft row changes in place: the typed answer posts as an answer', async () => {
    const fn = stub(() => ok(agentOnly()));
    mount();
    const home = await screen.findByTestId('fp-home');
    fireEvent.click(within(home).getByRole('button', { name: 'Change Audience' }));
    fireEvent.change(within(home).getByLabelText('Your answer to Audience'), { target: { value: 'Teens and adults' } });
    await act(async () => { fireEvent.click(within(home).getByRole('button', { name: 'Save' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(sent(fn)[0].body).toEqual({ kind: 'answer', dimension: 'vision.audience', value: 'Teens and adults' });
  });

  it('Claude Code’s lane offers the draft its problem sits on, quietly', async () => {
    const fn = stub(() => ok(agentOnly()));
    mount();
    const lane = await screen.findByTestId('fp-lane-agent');
    const quick = within(lane).getByTestId('fp-quick');
    expect(quick.getAttribute('data-tone')).toBe('quiet');
    await act(async () => { fireEvent.click(within(lane).getByRole('button', { name: 'Confirm Platforms' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(sent(fn)[0].body).toEqual({ kind: 'move', dimension: 'tech.platforms', value: 'confirmed' });
  });

  it('a draft whose click waits for Claude Code says so instead of offering the buttons again', async () => {
    const s = agentOnly();
    stub(() => ok({ ...s, inbox: { pending: 1, pendingDimensions: ['vision.audience'] },
      history: [{ id: 99, at: s.asOf, who: 'you', kind: 'owner-action', dimension: 'vision.audience', what: 'You moved Audience to confirmed' }, ...s.history] }));
    mount();
    const home = await screen.findByTestId('fp-home');
    const row = home.querySelector('.fp-qrow[data-dimension="vision.audience"]') as HTMLElement;
    expect(within(row).getByTestId('fp-quick-wait').textContent).toBe('Waits for Claude Code');
    expect(within(row).queryByRole('button', { name: 'Confirm Audience' })).toBeNull();
  });
});

describe('the owner has a move', () => {
  it('headlines it and still lists the drafts with quick buttons under it', async () => {
    stub(() => ok(snapshot()));
    mount();
    const top = await screen.findByTestId('fp-top-move');
    expect(within(top).getByRole('heading', { level: 3 }).textContent).toBe('Ines has no voice yet');
    const home = screen.getByTestId('fp-home');
    expect(within(home).getAllByRole('button', { name: /^Confirm / }).length).toBeGreaterThan(0);
    expect(within(home).getByRole('button', { name: 'Show all 8' })).toBeTruthy();
  });
});

describe('an open room asks its questions first', () => {
  it('an open decision is a question in the Decisions dialog, answered in its sheet or left to Claude Code', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Vision');
    const settle = within(hall).getByTestId('fp-settle');
    expect(within(settle).getByRole('button', { name: /^All \d+ decisions of Vision/ }).querySelector('.fp-hallacts-flag[data-kind="ask"]')?.textContent).toBe('1');
    fireEvent.click(within(settle).getByRole('button', { name: /^All \d+ decisions of Vision/ }));
    const q = within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save and load: answer' });
    expect(q.getAttribute('title')).toBe('Save and load?');
    fireEvent.click(q);
    const sheet = await screen.findByTestId('fp-decision');
    expect(sheet.getAttribute('data-dimension')).toBe('systems.save');
    const controls = within(sheet).getByTestId('fp-controls');
    await act(async () => { fireEvent.click(within(controls).getByRole('button', { name: 'Decide for me' })); });
    fireEvent.click(within(controls).getByRole('button', { name: 'Answer' }));
    fireEvent.change(within(controls).getByLabelText('Your answer to Save and load'), { target: { value: 'Three slots, autosave' } });
    await act(async () => { fireEvent.click(within(controls).getByRole('button', { name: 'Save answer' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(2));
    expect(sent(fn).map((x) => x.body)).toEqual([
      { kind: 'decide-for-me', dimension: 'systems.save' },
      { kind: 'answer', dimension: 'systems.save', value: 'Three slots, autosave' },
    ]);
  });
});

describe('review keys', () => {
  it('→ and ← step; Enter confirms the draft and steps on', async () => {
    const fn = stub(() => ok(snapshot()));
    mount();
    const hall = await openRoom('Vision');
    fireEvent.click(within(hall).getByRole('button', { name: /^Review \d+ drafts/ }));
    const review = await screen.findByTestId('fp-review');
    const count = () => within(review).getByTestId('fp-review-count').textContent;
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(count()).toBe('2 of 4');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(count()).toBe('1 of 4');
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Enter' }); });
    await waitFor(() => expect(count()).toBe('2 of 4'));
    expect(sent(fn)).toEqual([{ body: { kind: 'move', dimension: 'vision.audience', value: 'confirmed' }, gate: 'tok-1' }]);
    expect(within(review).getByRole('button', { name: /^1\. Audience/ })).toBeTruthy();
  });
});
