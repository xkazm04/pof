/**
 * The rooms drawn from the production and the work (2026-12-19): Story (the act spine at rest; the spine and the
 * current act's beats in the hall, an act switches on click), Characters (a dot matrix and "N/M complete" at rest; act
 * bands of tiles in the hall, a tile opens the character's facet checklists), Art (a filmstrip at rest; a gallery by
 * kind in the hall, picture tiles or a "no picture yet" slot, an item opens a dialog), Sound (kind tracks; rows by
 * kind), Tech (headline indicators at rest; stack chips, tiles and a device table in the hall), and Daily run (live
 * runs at rest; rows for now, planned and finished this week in the hall).
 */
import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
    // Art with a picture draws a filmstrip: the first picture of each kind that has one.
    const art = room('art');
    expect([...art.querySelectorAll('.fp-artglyph li')].map((li) => li.getAttribute('title'))).toEqual(['Districts and environments']);
    expect(art.querySelector('.fp-artglyph img')?.getAttribute('src')).toBe('/api/games/lanternfall/files/image?path=art%2Fdocks.png');
    expect(art.querySelector('.fp-rest-cap')?.textContent).toBe('2/4 done · 2 kinds');
    const sound = room('sound');
    expect([...sound.querySelectorAll('.fp-invglyph li span:first-child')].map((s) => s.textContent)).toEqual(['Music']);
    expect(sound.querySelector('.fp-rest-cap')?.textContent).toBe('1/2 done');
    // Story: one cell per act, the act being worked on marked; Tech: performance first, each with its verdict.
    const story = room('story');
    expect([...story.querySelectorAll('.fp-storyglyph li')].map((li) => [li.querySelector('span')?.textContent, li.getAttribute('data-s'), li.hasAttribute('data-cur')])).toEqual([
      ['Prologue', 'done', false], ['Act 1', 'partial', true], ['Act 2', 'unwritten', false],
    ]);
    expect(story.querySelector('.fp-rest-cap')?.textContent).toBe('3/5 beats built · now Act 1');
    const tech = room('tech');
    expect([...tech.querySelectorAll('.fp-techglyph li')].map((li) => [li.querySelector('b')?.textContent, li.getAttribute('data-v')])).toEqual([
      ['58 fps', 'near'], ['42 fps', 'missed'], ['412 MB', 'met'], ['118', 'none'],
    ]);
    expect(tech.querySelector('.fp-rest-cap')?.textContent).toBe('2 of 3 off target · 5 indicators');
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

describe('Story open', () => {
  it('opens on the act being worked on, with its summary and beats; another act opens on click', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Story');
    const story = within(hall).getByTestId('fp-story-hall');
    const spine = [...story.querySelectorAll('.fp-spine > li')];
    expect(spine.map((li) => li.getAttribute('data-s'))).toEqual(['done', 'partial', 'unwritten']);
    expect(spine.map((li) => li.hasAttribute('data-on'))).toEqual([false, true, false]);
    expect(spine[1].querySelector('.fp-spine-name')?.textContent).toBe('Act 1~40 min');
    expect(spine.map((li) => li.querySelector('.fp-spine-n')?.textContent)).toEqual(['2/2', '1/3', '–']);
    const act = () => within(hall).getByTestId('fp-story-act');
    expect(act().getAttribute('aria-label')).toBe('Act 1');
    expect(act().querySelector('.fp-act-h span')?.textContent).toBe('Partial · 1 of 3 done, 1 partial');
    expect(act().querySelector('.fp-act-sum')?.textContent).toBe('Ines asks the docks who lit the fire.');
    const beats = [...act().querySelectorAll('.fp-beats li')];
    expect(beats.map((b) => [b.querySelector('.fp-beat-label')?.textContent, b.getAttribute('data-s'), b.querySelector('.fp-beat-state')?.textContent]))
      .toEqual([['Talk to the keeper', 'done', 'Done'], ['Search the docks', 'partial', 'Partial'], ['The harbour master lies', 'todo', 'To do'], ['Cut chase', 'na', 'n/a']]);
    expect(beats[1].querySelector('.fp-beat-note')?.textContent).toBe('no night variant');

    fireEvent.click(within(story).getByRole('button', { name: 'Prologue: 2 of 2 done' }));
    expect(act().getAttribute('aria-label')).toBe('Prologue');
    expect(act().querySelector('.fp-act-h span')?.textContent).toBe('Done · 2 of 2 done');
    expect(within(story).getByRole('button', { name: 'Prologue: 2 of 2 done' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(story).getByRole('button', { name: 'Act 2: no beats yet' }));
    expect(act().querySelector('.fp-act-h span')?.textContent).toBe('No beats yet');
    expect(act().querySelector('.fp-beats')).toBeNull();
    expect(act().textContent).toContain('No quests or beats are written for this act yet.');
  });

  it('with no acts written, says so', async () => {
    stub(() => ok(producedSnapshot({ production: undefined })));
    mount();
    const hall = await openRoom('Story');
    expect(within(hall).getByTestId('fp-story-empty').textContent).toContain('No acts are tracked yet');
  });
});

describe('Art open', () => {
  it('is a gallery by kind: picture tiles or a "no picture yet" slot; an item opens its picture and facts in a dialog', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Art');
    const inv = within(hall).getByTestId('fp-inv-hall-art');
    expect(inv.querySelector('.fp-gtile')).toBeNull();
    const shelves = [...inv.querySelectorAll('section.fp-shelf')];
    expect(shelves.map((s) => [s.getAttribute('aria-label'), s.getAttribute('data-kind')])).toEqual([
      ['Districts and environments', 'environments'], ['Props and vehicles', 'props'],
    ]);
    expect(shelves[0].querySelector('.fp-shelf-h .fp-mono')?.textContent).toBe('1/3');
    expect(shelves[0].querySelector('.fp-shelf-aside')?.textContent).toBe('2 without a picture');
    const tiles = [...shelves[0].querySelectorAll('li.fp-art')];
    expect(tiles.map((t) => t.getAttribute('data-s'))).toEqual(['done', 'partial', 'todo']);
    expect(tiles[0].querySelector('.fp-art-pic img')?.getAttribute('src')).toBe('/api/games/lanternfall/files/image?path=art%2Fdocks.png');
    expect(tiles[0].querySelector('.fp-art-nopic')).toBeNull();
    expect(tiles[1].querySelector('img')).toBeNull();
    expect(tiles[1].querySelector('.fp-art-nopic')?.textContent).toBe('no picture yet');
    expect([...inv.querySelectorAll('.fp-art-name')].map((n) => n.textContent)).toEqual(['Docks', 'Lighthouse', 'Harbour', 'Lantern']);

    fireEvent.click(within(inv).getByRole('button', { name: 'Docks: Done. Open.' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('.fp-itemmodal img')?.getAttribute('alt')).toBe('Docks');
    const facts = Object.fromEntries([...dialog.querySelectorAll('.fp-runmodal dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]));
    expect(facts).toEqual({ State: 'Done', Group: 'Backgrounds', Act: 'Act 1', Note: '—', File: 'art/docks.png' });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(within(inv).getByRole('button', { name: 'Lighthouse: Partial. Open.' }));
    const second = await screen.findByRole('dialog');
    expect(second.querySelector('img')).toBeNull();
    expect(second.textContent).toContain('no night variant');
    expect(second.textContent).not.toContain('File');
  });

  it('the art room’s questions are behind its Decisions button', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Art');
    fireEvent.click(within(within(hall).getByTestId('fp-settle')).getByRole('button', { name: /^All \d+ decisions of Art; 1 to answer/ }));
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Art direction: answer' })).toBeTruthy();
  });

  it('Sound lists only the sound kinds, as rows', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Sound');
    const inv = within(hall).getByTestId('fp-inv-hall-sound');
    expect([...inv.querySelectorAll('section.fp-shelf')].map((s) => s.getAttribute('aria-label'))).toEqual(['Music']);
    expect(inv.querySelector('.fp-art')).toBeNull();
    const rows = [...inv.querySelectorAll('li.fp-snd')];
    expect(rows.map((r) => [r.querySelector('.fp-snd-name')?.textContent, r.getAttribute('data-s'), r.querySelector('.fp-snd-note')?.textContent]))
      .toEqual([['Main theme', 'done', ''], ['Night loop', 'todo', 'needs a composer']]);
  });
});

describe('Tech open', () => {
  it('draws the stack as chips, a device table when a kind was measured on two devices, and tiles otherwise', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    const hall = await openRoom('Tech');
    const tech = within(hall).getByTestId('fp-tech-hall');
    expect([...tech.querySelectorAll('section.fp-techsec')].map((s) => s.getAttribute('data-kind'))).toEqual(['stack', 'perf', 'size', 'quality']);
    expect([...tech.querySelectorAll('.fp-stack li')].map((li) => li.textContent)).toEqual(['Godot4.7.2']);

    const perf = tech.querySelector('section[data-kind="perf"]')!;
    expect(perf.querySelector('.fp-metric')).toBeNull();
    const table = perf.querySelector('table.fp-devtable')!;
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Indicator', 'Windows', 'Steam Deck']);
    const rows = [...table.querySelectorAll('tbody tr')];
    expect(rows.map((r) => r.querySelector('th')?.textContent)).toEqual(['Frame rate']);
    expect([...rows[0].querySelectorAll('td')].map((td) => [td.textContent, td.getAttribute('data-v')])).toEqual([['58 fps', 'near'], ['42 fps', 'missed']]);

    const size = tech.querySelector('section[data-kind="size"] li.fp-metric')!;
    expect(size.getAttribute('data-v')).toBe('met');
    expect(size.querySelector('.fp-metric-delta')?.textContent).toBe('-18');
    expect(size.querySelector('.fp-metric-foot')?.textContent).toBe('target ≤ 500 MB');
    expect(size.querySelector('svg.fp-spark polyline')).toBeTruthy();
    const quality = tech.querySelector('section[data-kind="quality"] li.fp-metric')!;
    expect(quality.getAttribute('data-v')).toBe('none');
    expect(quality.querySelector('.fp-metric-mark, .fp-spark, .fp-metric-delta')).toBeNull();

    fireEvent.click(within(tech).getByRole('button', { name: 'Build: 412 MB, meets target. Open.' }));
    const dialog = await screen.findByRole('dialog');
    const facts = Object.fromEntries([...dialog.querySelectorAll('.fp-runmodal dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]));
    expect(facts).toMatchObject({ Value: '412 MB (meets target)', Target: 'at most 500 MB', Source: 'export of night 42', Before: '12-15 430' });
  });

  it('one device: the performance indicators are tiles; with nothing measured it says so', async () => {
    const base = producedSnapshot();
    stub(() => ok({ ...base, production: { ...base.production!, metrics: base.production!.metrics.filter((m) => m.id !== 'fps-deck') } }));
    mount();
    const hall = await openRoom('Tech');
    const perf = within(hall).getByTestId('fp-tech-hall').querySelector('section[data-kind="perf"]')!;
    expect(perf.querySelector('table')).toBeNull();
    const tile = perf.querySelector('li.fp-metric')!;
    expect(tile.getAttribute('data-v')).toBe('near');
    expect(tile.querySelector('.fp-metric-label')?.textContent).toBe('Frame rateWindows');
    expect(tile.querySelector('.fp-metric-delta')?.textContent).toBe('+3');
    expect(within(perf as HTMLElement).getByRole('button', { name: 'Frame rate on Windows: 58 fps, just misses target. Open.' })).toBeTruthy();
  });

  it('with nothing measured, says so', async () => {
    const base = producedSnapshot();
    stub(() => ok({ ...base, production: { ...base.production!, metrics: [] } }));
    mount();
    const hall = await openRoom('Tech');
    expect(within(hall).getByTestId('fp-tech-empty').textContent).toContain('No indicator is measured yet');
    expect(room('tech').textContent).toContain('Nothing measured yet');
  });
});

describe('Daily run open', () => {
  it('lists rows: now (running, quiet, paused), planned (oldest first), finished this week; a row opens its facts', async () => {
    stub(() => ok(producedSnapshot()));
    mount();
    await screen.findByTestId('fp-plan');
    fireEvent.click(screen.getByRole('button', { name: 'Open Daily run' }));
    const hall = await screen.findByTestId('fp-room-hall');
    expect(hall.getAttribute('data-source')).toBe('run');
    expect(within(hall).queryByTestId('fp-settle')).toBeNull();
    const runs = within(hall).getByTestId('fp-run-hall');
    expect(runs.querySelector('.fp-runcard')).toBeNull();
    expect([...runs.querySelectorAll('section.fp-runsec')].map((s) => s.getAttribute('aria-label'))).toEqual(['Now', 'Planned', 'Finished this week']);
    const now = runs.querySelector('section[aria-label="Now"]')!;
    expect([...now.querySelectorAll('.fp-runrow')].map((c) => c.getAttribute('data-look'))).toEqual(['running', 'quiet', 'paused']);
    expect([...now.querySelectorAll('.fp-runrow-tag')].map((t) => t.textContent)).toEqual(['Quiet', 'Paused']);
    const running = within(now as HTMLElement).getByRole('button', { name: 'Running: Cutting Act 2 sprites, updated 30 min ago. Open.' });
    expect(running.querySelector('.fp-runrow-room')?.textContent).toBe('Art');
    const planned = runs.querySelector('section[aria-label="Planned"]')!;
    expect(planned.querySelector('.fp-side-aside')?.textContent).toBe('2');
    expect([...planned.querySelectorAll('.fp-runrow')].map((r) => [r.querySelector('.fp-runrow-title')?.textContent, r.getAttribute('data-look'), r.querySelector('.fp-runrow-when')?.textContent]))
      .toEqual([['Light the Act 2 docks', 'planned', 'planned 4 h ago'], ['Record the night loop', 'planned', 'planned 20 min ago']]);
    expect(planned.querySelector('.fp-runrow-tag')).toBeNull();
    expect([...runs.querySelectorAll('section[aria-label="Finished this week"] .fp-runrow-title')].map((t) => t.textContent)).toEqual(['Prologue polish', 'Deck export']);
    fireEvent.click(within(now as HTMLElement).getByRole('button', { name: /^Quiet: Balancing the night shop/ }));
    expect((await screen.findByRole('dialog')).textContent).toContain('Quiet (no update for 3 h)');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(within(planned as HTMLElement).getByRole('button', { name: 'Planned: Light the Act 2 docks, planned 4 h ago. Open.' }));
    const dialog = await screen.findByRole('dialog');
    const facts = Object.fromEntries([...dialog.querySelectorAll('.fp-runmodal dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]));
    expect(facts).toMatchObject({ State: 'Planned', By: 'Codex', Room: 'Art', Note: 'after the sprites' });
    expect(facts.Started).toBeUndefined();
    expect(facts.Planned).toBe('2026-12-17 06:00');
  });

  it('with nothing planned, the Planned section says so', async () => {
    const base = producedSnapshot();
    stub(() => ok({ ...base, work: base.work!.filter((w) => w.state !== 'planned') }));
    mount();
    await screen.findByTestId('fp-plan');
    fireEvent.click(screen.getByRole('button', { name: 'Open Daily run' }));
    const runs = await screen.findByTestId('fp-run-hall');
    expect(runs.querySelector('section[aria-label="Planned"]')?.textContent).toContain('Nothing planned yet.');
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
