/**
 * The rooms drawn from the production and the work (2026-12-19): Characters (a dot matrix and "N/M complete" at rest;
 * act bands of tiles in the hall, a tile opens the character's facet checklists), Art (group tracks at rest; group
 * tiles in the hall, a tile opens the group's items), Sound, and Daily run (live runs at rest; the run cards in the hall).
 */
import { describe, expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { producedSnapshot } from './fixture';
import { mount, ok, openRoom, room, stub, setupFloorPlanEnv } from './harness';

setupFloorPlanEnv();

describe('the rooms at rest', () => {
  it('Characters says how many are complete, Art and Sound draw their group tracks, Daily run what is running', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    await screen.findByTestId('fp-plan');
    const chars = room('characters');
    expect(chars.querySelector('.fp-rest-cap')?.textContent).toBe('1/4 complete');
    expect(chars.querySelector('.fp-castglyph')?.getAttribute('aria-label')).toBe(
      '1 of 4 characters complete; Visual 3 of 6 done, Animation 2 of 3 done, Sound 1 of 1 done');
    expect(chars.querySelectorAll('.fp-castglyph-dots i')).toHaveLength(12);
    const art = room('art');
    expect([...art.querySelectorAll('.fp-invglyph li span:first-child')].map((s) => s.textContent)).toEqual(['Backgrounds', 'Props']);
    expect(art.querySelector('.fp-rest-cap')?.textContent).toBe('2/4 done');
    expect(room('sound').querySelector('.fp-rest-cap')?.textContent).toBe('1/2 done');
    const run = room('run');
    expect(run.querySelector('.fp-runglyph')?.getAttribute('data-live')).toBe('true');
    expect(run.querySelector('.fp-runglyph-head')?.textContent).toBe('1 running');
    expect(run.querySelector('.fp-runglyph-sub')?.textContent).toBe('Cutting Act 2 sprites');
  });
});

describe('Characters open', () => {
  it('shows one band per act with the character tiles; a tile opens its facet checklists in a dialog', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Characters');
    const cast = within(hall).getByTestId('fp-cast-hall');
    expect(cast.querySelector('.fp-prod-big')?.textContent).toBe('1/4characters complete');
    const bands = [...cast.querySelectorAll('section.fp-actband')];
    expect(bands.map((b) => b.getAttribute('aria-label'))).toEqual(['Prologue', 'Act 1', 'Not placed in an act']);
    expect(bands.map((b) => [...b.querySelectorAll('li.fp-ctile')].map((t) => t.getAttribute('data-testid')))).toEqual([
      ['fp-char-ines'], ['fp-char-keeper', 'fp-char-harbour-master'], ['fp-char-ghost'],
    ]);
    expect(bands[1].querySelector('.fp-actband-h span')?.textContent).toBe('2 characters · 0 complete');
    expect(within(cast).getByTestId('fp-char-ines').getAttribute('data-complete')).toBe('true');
    expect(within(cast).getByTestId('fp-char-keeper').getAttribute('data-complete')).toBeNull();

    fireEvent.click(within(within(cast).getByTestId('fp-char-harbour-master')).getByRole('button'));
    const dialog = await screen.findByRole('dialog');
    const modal = within(dialog).getByTestId('fp-char-modal');
    expect(modal.textContent).toContain('Appears in Act 1, Act 2');
    const facets = [...modal.querySelectorAll('.fp-cmodal-facets > section')];
    expect(facets.map((f) => f.getAttribute('aria-label'))).toEqual(['Visual', 'Animation', 'Sound']);
    expect([...facets[0].querySelectorAll('.fp-covlist-name')].map((n) => n.textContent)).toEqual(['Portrait']);
    expect(facets[2].textContent).toContain('not planned');
    expect(facets[2].textContent).toContain('Nothing written for this facet yet.');
    expect(modal.querySelector('.fp-cmodal-state')?.textContent).toBe('2 of 2 done');
  });

  it('a character’s checklist names each item with its state and note', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Characters');
    fireEvent.click(within(within(hall).getByTestId('fp-char-keeper')).getByRole('button', { name: /^The keeper, antagonist: 0 of 3 done, 1 partial/ }));
    const modal = within(await screen.findByRole('dialog')).getByTestId('fp-char-modal');
    const visual = modal.querySelector('section[aria-label="Visual"]')!;
    expect([...visual.querySelectorAll('.fp-covlist li')].map((li) => li.getAttribute('data-s'))).toEqual(['partial', 'todo']);
    expect(visual.querySelector('.fp-covlist-note')?.textContent).toBe('TEMP');
    expect(modal.querySelector('section[aria-label="Sound"] .fp-covlist-state')?.textContent).toBe('n/a');
  });
});

describe('Art open', () => {
  it('shows a tile per group; a tile opens every item of the group, with its act, in a dialog', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Art');
    const inv = within(hall).getByTestId('fp-inv-hall-art');
    expect([...inv.querySelectorAll('.fp-gtile')].map((t) => t.getAttribute('data-s'))).toEqual(['partial', 'done']);
    expect(inv.querySelectorAll('.fp-gtile')[0].querySelectorAll('.fp-gtile-marks i')).toHaveLength(3);
    fireEvent.click(within(inv).getByRole('button', { name: 'Backgrounds: 1 of 3 done, 1 partial. Open the list.' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Backgrounds · 1/3');
    const rows = [...dialog.querySelectorAll('.fp-covlist li')];
    expect(rows.map((r) => r.querySelector('.fp-covlist-name')?.textContent)).toEqual(['Docks', 'Lighthouse', 'Harbour']);
    expect(rows[0].querySelector('.fp-covlist-note')?.textContent).toBe('Act 1');
    expect(rows[1].querySelector('.fp-covlist-note')?.textContent).toBe('no night variant');
    // The art room's decisions still settle from its bar.
    expect(within(hall).getByTestId('fp-settle').textContent).toContain('Art direction: answer');
  });

  it('Sound lists only the sound groups', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Sound');
    const inv = within(hall).getByTestId('fp-inv-hall-sound');
    expect([...inv.querySelectorAll('.fp-gtile-head b')].map((b) => b.textContent)).toEqual(['Music']);
  });
});

describe('Daily run open', () => {
  it('shows the running card first, then quiet and paused, finished today and earlier', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    await screen.findByTestId('fp-plan');
    fireEvent.click(screen.getByRole('button', { name: 'Open Daily run' }));
    const hall = await screen.findByTestId('fp-room-hall');
    expect(hall.getAttribute('data-source')).toBe('run');
    expect(within(hall).queryByTestId('fp-settle')).toBeNull();
    const runs = within(hall).getByTestId('fp-run-hall');
    const now = runs.querySelector('section[aria-label="Now"]')!;
    expect([...now.querySelectorAll('.fp-runcard')].map((c) => c.getAttribute('data-look'))).toEqual(['running', 'quiet', 'paused']);
    const running = within(now as HTMLElement).getByRole('button', { name: 'Running: Cutting Act 2 sprites, Claude Code, updated 30 min ago. Open.' });
    expect(running.textContent).toContain('4 of 9 cut');
    expect(running.textContent).toContain('Art');
    expect([...runs.querySelectorAll('section[aria-label="Finished today"] .fp-runcard-title')].map((t) => t.textContent)).toEqual(['Prologue polish']);
    expect([...runs.querySelectorAll('section[aria-label="Earlier this week"] .fp-runcard-title')].map((t) => t.textContent)).toEqual(['Deck export']);
    fireEvent.click(within(now as HTMLElement).getByRole('button', { name: /^Quiet: Balancing the night shop/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Quiet (no update for 3 h)');
  });

  it('with no runs written, says nobody has reported work and still shows the activity', async () => {
    stub(() => ok(producedSnapshot({ work: undefined })));
    mount();
    await screen.findByTestId('fp-plan');
    expect(room('run').querySelector('.fp-runglyph-head')?.textContent).toBe('Idle');
    fireEvent.click(screen.getByRole('button', { name: 'Open Daily run' }));
    const runs = await screen.findByTestId('fp-run-hall');
    expect(runs.textContent).toContain('No agent has reported work yet');
    expect(runs.querySelectorAll('.fp-feedday li').length).toBeGreaterThan(0);
  });
});
