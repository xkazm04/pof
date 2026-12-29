import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import L2Page from '@/components/floor/l2/L2Page';
import { nearest } from '@/components/floor/l2/MissingRecord';
import { checklistOf, doneOf, loreFacet, spokenLine, weightOf } from '@/components/floor/l2/facets';
import { compact } from '@/components/floor/l2/media';
import { StatStrip, sourceWords } from '@/components/floor/l2/parts';
import { figure, numbers, partNumbers, ratingsOf } from '@/components/floor/l2/stats';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import type { Stage } from '@/lib/floor/types';
// `fixtureSource` loads the games on first use. Loaded here, so `settle` waits for the page and not for a module.
import '@/lib/floor/fixtures';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const settle = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount(gameId: string, room: string, kind: string, itemKey: string, source: FloorSource = fixtureSource) {
  const onOpen = vi.fn();
  const onBack = vi.fn();
  const r = render(<div data-floor-theme="universal"><L2Page source={source} gameId={gameId} room={room} kind={kind} itemKey={itemKey} onBack={onBack} onOpen={onOpen} /></div>);
  await settle();
  return { ...r, onOpen, onBack };
}
const press = (k: string, on: EventTarget = window) => act(() => { on.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true, bubbles: true })); });
const st = (o: Partial<Stage>): Stage => ({ key: 'concept', label: 'Art concept', state: 'missing', ...o });

describe('what a stage says', () => {
  it('turns a raw lore key into a heading and drops the record id', () => {
    expect(loreFacet('identity: id: `rivet` \u00b7 protagonist \u00b7 line unit L9-04')).toEqual({ label: 'Who', text: 'Protagonist \u00b7 line unit L9-04' });
    expect(loreFacet('motivation: Wants: to be one person')).toEqual({ label: 'Wants', text: 'Wants: to be one person' });
    expect(loreFacet('He said: go home')).toEqual({ text: 'He said: go home' });
  });
  it('reads a checklist only when every line is one, and counts what applies', () => {
    const c = checklistOf(st({ bullets: [{ text: 'done \u00b7 Walk', source: 'a' }, { text: 'partial \u00b7 Death', source: 'b' }, { text: 'n/a \u00b7 Swim', source: 'c' }] }));
    expect(c.map((x) => x.label)).toEqual(['Walk', 'Death', 'Swim']);
    expect(doneOf(c)).toBe('1 of 2');
    expect(checklistOf(st({ bullets: [{ text: 'Hear ye!', source: 'a' }] }))).toEqual([]);
  });
  it('quotes a written line once and keeps its cue apart', () => {
    expect(spokenLine('Greeting A: "Halt, traveler."')).toEqual({ cue: 'Greeting A', text: 'Halt, traveler.' });
    expect(spokenLine('Halt.')).toEqual({ text: 'Halt.' });
  });
  it('gives a wide picture more room than a gap', () => {
    const wide = st({ state: 'done', media: [{ type: 'image', label: 'x', path: 'x', basis: 'real', from: 'x', bytes: 1, w: 512, h: 256 }] });
    expect(weightOf(wide)).toBeGreaterThan(weightOf(st({})) * 2);
  });
  it('captions carry no file names, dates or table words; sources read as words', () => {
    expect(compact('Boss look target boss_torque (Look Table rounds 4-5, 2026-11-05)')).toBe('Boss look target');
    expect(compact('In-game card / sprite (the L1 picture, from the game file)')).toBe('In-game picture');
    expect(compact('patrol_cop strike: 4 frames')).toBe('patrol cop strike: 4 frames');
    expect(compact('Dent: attack act (wind-up, cut, follow, hit)')).toBe('Dent: attack act (wind-up, cut, follow, hit)');
    expect(sourceWords('pipeline_artifacts items/item-1 "Attributes"')).toBe('Values written by the \u201CAttributes\u201D production step.');
    expect(sourceWords('some/raw_file.json')).toBeUndefined();
  });
  it('shows numbers with their unit and never an engine identifier', () => {
    expect(numbers({ stats: { action: 'power_gearbox', id: 'gearbox', cooldown_s: 12 } })).toEqual([{ label: 'Cooldown', value: '12', unit: 's' }]);
    expect(figure('range_m', 40)).toEqual({ label: 'Range', value: '40', unit: 'm' });
    expect(figure('duration_s', 6)).toEqual({ label: 'Lasts', value: '6', unit: 's' });
  });
  it('says a clock step in seconds, a cosine in degrees, a turning rate as one, and leaves out what it cannot name', () => {
    expect(figure('charge_full_ticks', 54)).toMatchObject({ label: 'Full charge', value: '0.9', unit: 's' });
    expect(figure('cone_dot', 0.5)).toMatchObject({ value: '120', unit: '\u00b0' });
    expect(figure('spread_recover_dps', 24)).toEqual({ label: 'Spread settles', value: '24', unit: '\u00b0/s' });
    expect(figure('splash_damage', 0)).toBeUndefined();
    expect(figure('shot_cue', 'shot_gloria')).toBeUndefined();
    expect(partNumbers({ stats: { damage: 1, 'duel.step_m': 0.4 } })).toEqual([{ title: 'In a duel', items: [{ label: 'Step toward the target', value: '0.4', unit: 'm' }] }]);
  });
  it('keeps 0 to 100 ratings apart from the numbers of a fight', () => {
    const r = { sheet: { ratings: { HP: 100, ATK: 95 } } };
    expect(numbers(r)).toEqual([]);
    expect(ratingsOf(r)).toEqual([{ label: 'Health', value: '100' }, { label: 'Attack', value: '95' }]);
  });
});

describe('the Desk frame', () => {
  it('[ and ] step to the previous and next record, not while a dialog is open', async () => {
    const { onOpen, container } = await mount('rtai', 'characters', 'character', 'rivet');
    // The list of the room is a read of its own: without it there is nowhere to step.
    await waitFor(() => expect(container.querySelector('[aria-label="Next record"]')).not.toBeNull());
    await settle();
    press(']');
    expect(onOpen).toHaveBeenLastCalledWith('characters', 'character', 'dent', { replace: true });
    press('[');
    expect(onOpen).toHaveBeenCalledTimes(2);
    press('f');
    press(']');
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('the button that names the room goes to the room; Esc walks one step back', async () => {
    const onRoom = vi.fn();
    const onBack = vi.fn();
    const { container } = render(<div data-floor-theme="universal"><L2Page source={fixtureSource} gameId="rtai" room="characters" kind="character" itemKey="rivet" onBack={onBack} onRoom={onRoom} onOpen={vi.fn()} /></div>);
    await settle();
    fireEvent.click(container.querySelector('[data-back]') as HTMLElement);
    expect([onRoom.mock.calls.length, onBack.mock.calls.length]).toEqual([1, 0]);
    press('Escape');
    expect([onRoom.mock.calls.length, onBack.mock.calls.length]).toEqual([1, 1]);
  });

  it('holds the frame while a record is read, with its name when the room knows it', async () => {
    const slow: FloorSource = { ...fixtureSource, l2: () => new Promise(() => {}) };
    const { container } = await mount('rtai', 'characters', 'character', 'rivet', slow);
    const sk = container.querySelector('[data-testid="desk-skeleton"]');
    expect(sk?.querySelector('h1')?.textContent).toBe('Rivet');
  });

  it('a failed read can be tried again; it is not called missing', async () => {
    let n = 0;
    const flaky: FloorSource = { ...fixtureSource, l2: (g, k, key) => (n++ ? fixtureSource.l2(g, k, key) : Promise.resolve({ ok: false, error: 'offline' })) };
    const { container } = await mount('rtai', 'characters', 'character', 'rivet', flaky);
    expect(container.textContent).toContain('This record could not be read');
    fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Try again') as HTMLElement);
    await settle();
    expect(container.querySelector('[data-role="l2-proof-title"]')?.textContent).toContain('Rivet');
  });

  it('an error for a record the directory does not hold reads as gone, not as a failed read', async () => {
    const server: FloorSource = { ...fixtureSource, l2: () => Promise.resolve({ ok: false, error: 'no L2 page character/nobody for rtai' }) };
    const { container } = await mount('rtai', 'characters', 'character', 'nobody', server);
    expect(container.textContent).toContain('No character at this address');
    expect(container.textContent).not.toContain('no L2 page');
  });

  it('drops the open record on a confirmed deletion even if the directory still lists it', async () => {
    const desk = (source: FloorSource) => <L2Page source={source} gameId="rtai" room="characters" kind="character" itemKey="rivet" onBack={vi.fn()} onOpen={vi.fn()} />;
    const { container, rerender } = render(desk(fixtureSource));
    await settle();
    expect(container.querySelector('[data-role="l2-proof-title"]')?.textContent).toContain('Rivet');

    const gone = { ok: false, error: 'Record not found', gone: true } as const;
    rerender(desk({ ...fixtureSource, l2: async () => gone }));
    await settle();
    expect(container.textContent).toContain('No character at this address');
    expect(container.querySelector('[data-role="l2-proof-title"]')).toBeNull();
  });

  it('a link to a record that is gone offers the closest names', async () => {
    const dir = { gameId: 'g', index: {}, rooms: { c: 'Cast' }, entries: [['big-lenny', 'Big Lenny'], ['dent', 'Dent']].map(([key, name]) => ({ room: 'c', rowId: key, kind: 'character', key, name })) };
    expect(nearest(dir, 'character', 'lenny-lift')[0].key).toBe('big-lenny');
  });

  it('Browse moves with the arrows, opens with Enter, clears then closes with Esc, and gives the focus back', async () => {
    const { container, onOpen } = await mount('rtai', 'characters', 'character', 'rivet');
    const opener = container.querySelector('[aria-label$="browse records"]') as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    const input = container.querySelector('dialog input') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    const on = () => container.querySelector('dialog [aria-selected="true"]')?.textContent;
    expect(on()).toContain('Rivet');
    press('ArrowDown', input);
    expect(on()).toContain('Dent');
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(container.querySelector('dialog')?.textContent).toContain('No character matches');
    press('Escape', input);
    expect(input.value).toBe('');
    press('Escape', input);
    expect(container.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    press('ArrowDown', container.querySelector('dialog input') as HTMLElement);
    press('Enter', container.querySelector('dialog input') as HTMLElement);
    expect(onOpen).toHaveBeenLastCalledWith('characters', 'character', 'dent');
  });

  it('Sources lists what each stage rests on and the files', async () => {
    const { container } = await mount('rtai', 'characters', 'character', 'rivet');
    fireEvent.click(container.querySelector('[aria-label="Sources and record details"]') as HTMLElement);
    const text = container.querySelector('dialog')?.textContent ?? '';
    expect(text).toContain('What each stage rests on');
    expect(text).toContain('Files on this page');
  });
});

describe('a record nobody has a picture of', () => {
  const steps = [
    { name: 'Damage / Implicit', state: 'partial', reason: 'Written, but still open: attack speed.', raw: 'missing numeric field(s): attackSpeed (in "damage")' },
    { name: 'Icon 2D Art', state: 'partial', reason: 'A picture was generated and chosen.', verdict: { by: 'picture', passed: false, score: 61, theme: 'The picture misses the art direction.' } },
    { name: 'Economy', state: 'missing', reason: 'Not started. This step decides its price.' },
  ];
  const withSteps: FloorSource = {
    ...fixtureSource,
    l2: async (g, k, key) => { const r = await fixtureSource.l2(g, k, key); return r.ok && r.data ? { ...r, data: { ...r.data, item: { ...r.data.item, steps } as typeof r.data.item } } : r; },
  };
  it('draws every stage the headline counts, with its state and a reason', async () => {
    const { container } = await mount('pof', 'items', 'weapon', 'item-2', withSteps);
    const stages = [...container.querySelectorAll('[data-role="l2-pipeline-stage"]')];
    expect(stages.length).toBe(6);
    expect(container.querySelector('[data-role="l2-ledger-stats"]')).not.toBeNull();
    const states = stages.map((s) => s.querySelector('span[data-s]')?.textContent ?? '');
    for (const x of states) expect(x).toMatch(/Done|Partial|Missing|Unknown|Not applicable/);
    // The heading counts the production steps, as the list below it does, not the pictures' stages.
    const head = container.querySelector('[data-role="record-status"]')?.textContent ?? '';
    const count = /\d+ of \d+ steps done/.exec(head)?.[0] ?? 'none';
    expect(container.querySelector('[data-role="l2-production"]')?.textContent).toContain(count);
  });
  it('says each production step in plain words; the check\u2019s own words are under Sources only', async () => {
    const { container } = await mount('pof', 'items', 'weapon', 'item-2', withSteps);
    const text = container.querySelector('[data-role="l2-production"]')?.textContent ?? '';
    expect(text).toContain('Written, but still open: attack speed.');
    expect(text).toContain('chosen, but the picture review sent it back, 61\u00a0of\u00a0100.');
    expect(text).toContain('Decides its price.');
    expect(container.textContent).not.toContain('missing numeric field');
    fireEvent.click(container.querySelector('[aria-label="Sources and record details"]') as HTMLElement);
    expect(container.querySelector('dialog')?.textContent).toContain('missing numeric field(s): attackSpeed');
  });
  it('a value strip holds short values; a sentence is text under it', () => {
    const { container } = render(<StatStrip items={[{ label: 'Fire', value: '25' }, { label: 'Note', value: 'Fired-clay hide shrugs flame, stone cracks slower.' }]} />);
    const [tiles, said] = [...container.querySelectorAll('dl')];
    expect(tiles.textContent).toBe('Fire25');
    expect(said.textContent).toContain('NoteFired-clay hide shrugs flame');
  });
});
