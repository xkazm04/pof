/**
 * The owner's thoughts on the Floor Plan (spark floor-plan-dispatch, WP3): the header's Thought button and composer,
 * the room badges ("1 working", "1 to review") with their titles and accessible names, home's "Ready for your review",
 * a room's "Working on" strip, and the thought hall (approve, send back with a required note, pick, cancel, resume,
 * Escape back). Every move is checked against the URL and body it posts and the page token it carries; fetch is mocked.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StatusSnapshotSchema, ThoughtSchema } from '@pof-std/contracts';
import { FloorPlan } from '@/components/layout-lab/game/floorplan';
import { resetStudioMedia } from '@/components/layout-lab/game/floorplan/hall/useStudioMedia';
import { badgesOf, planRooms } from '@/components/layout-lab/game/floorplan/planModel';
import { partWords, timelineOf } from '@/components/layout-lab/game/floorplan/thoughts/thoughtModel';
import { THOUGHTS, snapshot, thoughtSnapshot } from './fixture';

type Reply = { status: number; body: unknown };
const ok = (data: unknown): Reply => ({ status: 200, body: { success: true, data } });
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });

const MEDIA = {
  format: 'pof.studio-media/1', gameId: 'lanternfall', dimensions: {
    'quest.lighthouse.art': { explorationId: 'ex-quest-art', state: 'exploring', current: { roundId: 'r1', n: 1, variants: [
      { variantId: 'v-a', label: 'A', kind: 'image', summary: 'Tower at dusk' },
      { variantId: 'v-b', label: 'B', kind: 'image', summary: 'Tower in fog' },
    ] } },
  },
};

let snap = thoughtSnapshot();
function stub(move: (url: string, body: unknown) => Reply = () => ok({ thought: THOUGHTS[0] })) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    let r: Reply;
    if (url.endsWith('/status/gate')) r = ok({ token: 'tok-1', expiresAt: Date.now() + 600_000 });
    else if (url.endsWith('/status')) r = ok(snap);
    else if (url.endsWith('/studio/media')) r = ok(MEDIA);
    else if (url.includes('/thoughts')) r = move(url, JSON.parse(String(init?.body ?? '{}')));
    else r = fail(404, 'unexpected');
    return Promise.resolve({ status: r.status, json: () => Promise.resolve(r.body) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const moves = (fn: ReturnType<typeof stub>) => fn.mock.calls.filter(([u]) => String(u).includes('/thoughts')).map(([u, init]) => ({
  url: String(u), body: JSON.parse(String(init?.body)), gate: (init?.headers as Record<string, string>)['x-poof-gate'],
}));
const mount = () => render(<FloorPlan gameId="lanternfall" title="Lanternfall" fallback={<p>facts</p>} />);

beforeAll(() => { Element.prototype.scrollIntoView = () => {}; });
beforeEach(() => { window.localStorage.clear(); resetStudioMedia(); snap = thoughtSnapshot(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the fixture and the pure model', () => {
  it('holds every thought and the snapshot to the contract', () => {
    for (const t of THOUGHTS) expect(ThoughtSchema.safeParse(t).success).toBe(true);
    expect(StatusSnapshotSchema.safeParse(thoughtSnapshot()).success).toBe(true);
  });

  it('words a part and a timeline, and badges each room in order you, review, working, confirm', () => {
    expect(partWords(THOUGHTS[0])).toBe('Part 2 of 3: Animations');
    expect(partWords(THOUGHTS[1])).toBe('Waiting for you: Quest outline');
    expect(timelineOf(THOUGHTS[0]).map((s) => `${s.part.title}|${s.gate}|${s.state}|${s.current}`)).toEqual([
      'Concept|you review|Approved|false', 'Animations|runs without you|Working|true', 'In the game|you review|Not started|false',
    ]);
    const rooms = planRooms(thoughtSnapshot());
    const story = badgesOf(rooms.find((r) => r.area.id === 'story')!);
    expect(story.map((b) => b.kind)).toEqual(['review', 'confirm']);
    expect(story[0]).toMatchObject({ text: '1 to review', title: 'Relight the old lighthouse (Waiting for you: Quest outline)' });
    const characters = badgesOf(rooms.find((r) => r.area.id === 'characters')!);
    expect(characters[0]).toEqual({ kind: 'working', n: 1, text: '1 working', title: 'Sir Aldric, the turncoat knight (Part 2 of 3: Animations)' });
    expect(characters.map((b) => b.kind).filter((k) => k !== 'confirm')).toEqual(['working']);
    // A stuck thought is not "working": it waits on the owner in home's Ready section.
    expect(badgesOf(rooms.find((r) => r.area.id === 'tech')!).map((b) => b.kind)).toEqual(['you', 'confirm']);
  });
});

describe('the plan with thoughts', () => {
  it('badges the rooms with titles, names them in the room buttons, and lists what waits in Ready, inside the home column', async () => {
    stub();
    mount();
    await screen.findByTestId('fp-plan');
    const working = screen.getByTestId('fp-strip-characters').querySelector('[data-kind="working"]')!;
    expect(working.textContent).toBe('1 working');
    expect(working.getAttribute('title')).toBe('Sir Aldric, the turncoat knight (Part 2 of 3: Animations)');
    expect(working.querySelector('.fp-live-dot')).toBeTruthy();
    const review = screen.getByTestId('fp-strip-story').querySelector('[data-kind="review"]')!;
    expect(review.textContent).toBe('1 to review');
    expect(review.getAttribute('title')).toContain('Relight the old lighthouse');
    expect(screen.getByRole('button', { name: /^Open Characters.*; 1 working(;|$)/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Open Story.*; 1 to review; \d+ to confirm$/ })).toBeTruthy();
    const ready = screen.getByTestId('fp-thought-ready');
    // One screen: Ready sits in the home's main column, which scrolls inside the hall, above the drafts.
    expect(ready.parentElement?.classList.contains('fp-home-main')).toBe(true);
    const order = [...ready.parentElement!.children].map((c) => c.getAttribute('data-testid') ?? c.querySelector('[data-testid]')?.getAttribute('data-testid'));
    expect(order.indexOf('fp-thought-ready')).toBeLessThan(order.indexOf('fp-drafts'));
    expect([...ready.querySelectorAll('.fp-trow')].map((r) => r.getAttribute('data-thought'))).toEqual(['t-0000000b', 't-0000000c']);
    expect(within(ready).getByText(/Stuck: Part 1 used its 40 turns/)).toBeTruthy();
  });

  it('shows no Ready section when nothing waits', async () => {
    snap = thoughtSnapshot({ thoughts: [THOUGHTS[0]] });
    stub();
    mount();
    await screen.findByTestId('fp-home');
    expect(screen.queryByTestId('fp-thought-ready')).toBeNull();
  });

  it('Resume on a stuck thought posts resume with the page token', async () => {
    const fn = stub(() => ok({ thought: THOUGHTS[2] }));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Resume Steam Deck at 60 fps' }));
    await waitFor(() => expect(moves(fn)).toEqual([{ url: '/api/games/lanternfall/thoughts/t-0000000c/resume', body: {}, gate: 'tok-1' }]));
  });

  it('a room open draws its Working on strip; a line opens the thought; Escape returns to the room', async () => {
    stub();
    mount();
    await screen.findByTestId('fp-plan');
    fireEvent.click(screen.getByRole('button', { name: /^Open Characters:?/ }));
    const strip = await screen.findByTestId('fp-working-on');
    expect(strip.textContent).toContain('Sir Aldric, the turncoat knight');
    expect(strip.textContent).toContain('Part 2 of 3: Animations');
    expect(strip.textContent).toContain('15 min ago');
    fireEvent.click(within(strip).getByRole('button', { name: /^Working: Sir Aldric/ }));
    const hall = await screen.findByTestId('fp-thought-hall');
    expect(within(hall).getByTestId('fp-crumbs').textContent).toBe('What needs youCharactersSir Aldric, the turncoat knight');
    // Running: no review actions, only Cancel.
    expect(within(hall).queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(within(hall).getByRole('button', { name: 'Cancel thought' })).toBeTruthy();
    // An earlier part is viewable read-only.
    fireEvent.click(within(hall).getByRole('button', { name: /Concept/ }));
    expect(within(hall).getByTestId('fp-thought-part').getAttribute('data-part')).toBe('0');
    expect(within(hall).getByText('harbour guard').tagName).toBe('STRONG');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect((await screen.findByTestId('fp-room-hall')).getAttribute('data-area')).toBe('characters');
  });
});

describe('the composer', () => {
  it('opens from the header, sends kind and text with the page token, closes and says Sending… until the snapshot has it', async () => {
    const fn = stub(() => ok({ thought: { ...THOUGHTS[0], id: 't-000000ff' } }));
    mount();
    fireEvent.click(await screen.findByTestId('fp-thought-btn'));
    const dialog = await screen.findByRole('dialog');
    const send = within(dialog).getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect((within(dialog).getByRole('radio', { name: 'Character' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Quest' }));
    fireEvent.change(within(dialog).getByLabelText('What should Claude Code work on?'), { target: { value: '  A fog quest  ' } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(moves(fn)).toEqual([{ url: '/api/games/lanternfall/thoughts', body: { kind: 'quest', text: 'A fog quest' }, gate: 'tok-1' }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('fp-thought-sending').textContent).toContain('A fog quest');
  });

  it('keeps the dialog open with the server’s reason on a refusal', async () => {
    stub(() => fail(400, 'text: must not be empty'));
    mount();
    fireEvent.click(await screen.findByTestId('fp-thought-btn'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('What should Claude Code work on?'), { target: { value: 'x' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    expect(await within(dialog).findByText('text: must not be empty')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('the thought hall on a part waiting for review', () => {
  async function openQuest() {
    mount();
    const ready = await screen.findByTestId('fp-thought-ready');
    fireEvent.click(within(ready).getByRole('button', { name: 'Open Relight the old lighthouse' }));
    return screen.findByTestId('fp-thought-hall');
  }

  it('draws the header (text folded), the timeline and the items; Approve posts approve', async () => {
    const fn = stub(() => ok({ thought: THOUGHTS[1] }));
    const hall = await openQuest();
    expect(hall.querySelector('.fp-thall-text')?.getAttribute('data-folded')).toBe('true');
    expect(within(hall).getByText('Quest').closest('.fp-kicker')?.textContent).toContain('Waiting for you');
    expect(hall.querySelectorAll('.fp-ttimeline li').length).toBe(2);
    expect(within(hall).getByText('Climb the tower').tagName).toBe('LI');
    fireEvent.click(within(hall).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(moves(fn)).toEqual([
      { url: '/api/games/lanternfall/thoughts/t-0000000b/review', body: { action: 'approve', partIndex: 0 }, gate: 'tok-1' },
    ]));
  });

  it('Send back needs a note, then posts it', async () => {
    const fn = stub(() => ok({ thought: THOUGHTS[1] }));
    const hall = await openQuest();
    fireEvent.click(within(hall).getByRole('button', { name: 'Send back' }));
    const submit = within(hall).getByRole('button', { name: 'Send back with this note' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(submit);
    expect(moves(fn)).toEqual([]);
    fireEvent.change(within(hall).getByLabelText('What should change?'), { target: { value: 'Add a ferry scene' } });
    fireEvent.click(submit);
    await waitFor(() => expect(moves(fn)).toEqual([
      { url: '/api/games/lanternfall/thoughts/t-0000000b/review', body: { action: 'send-back', partIndex: 0, note: 'Add a ferry scene' }, gate: 'tok-1' },
    ]));
  });

  it('a pick item shows the Studio variants and Pick posts the thought’s review pick', async () => {
    const fn = stub(() => ok({ thought: THOUGHTS[1] }));
    const hall = await openQuest();
    const picks = await within(hall).findByTestId('fp-thought-picks-art');
    fireEvent.click(within(picks).getByRole('button', { name: 'Pick variant B for Art concept' }));
    await waitFor(() => expect(moves(fn)).toEqual([
      { url: '/api/games/lanternfall/thoughts/t-0000000b/review', body: { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'v-b' }, gate: 'tok-1' },
    ]));
    expect(fn.mock.calls.some(([u]) => String(u).endsWith('/studio/submit'))).toBe(false);
  });

  it('Cancel thought asks first, then posts cancel; Escape returns home', async () => {
    const fn = stub(() => ok({ thought: THOUGHTS[1] }));
    const hall = await openQuest();
    fireEvent.click(within(hall).getByRole('button', { name: 'Cancel thought' }));
    const confirm = await screen.findByRole('dialog');
    expect(moves(fn)).toEqual([]);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel thought' }));
    await waitFor(() => expect(moves(fn)).toEqual([{ url: '/api/games/lanternfall/thoughts/t-0000000b/cancel', body: {}, gate: 'tok-1' }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByTestId('fp-home')).toBeTruthy();
  });

  it('a stuck thought shows its reason and Resume', async () => {
    const fn = stub(() => ok({ thought: THOUGHTS[2] }));
    mount();
    const ready = await screen.findByTestId('fp-thought-ready');
    fireEvent.click(within(ready).getByRole('button', { name: 'Open Steam Deck at 60 fps' }));
    const hall = await screen.findByTestId('fp-thought-hall');
    expect(within(hall).getByTestId('fp-thought-reason').textContent).toBe('Stuck: Part 1 used its 40 turns without handing anything in.');
    fireEvent.click(within(hall).getByRole('button', { name: 'Resume' }));
    await waitFor(() => expect(moves(fn).map((m) => m.url)).toEqual(['/api/games/lanternfall/thoughts/t-0000000c/resume']));
  });
});

it('a snapshot without thoughts draws no thought badges', async () => {
  snap = snapshot();
  stub();
  mount();
  await screen.findByTestId('fp-plan');
  expect(document.querySelector('.fp-badge[data-kind="working"], .fp-badge[data-kind="review"]')).toBeNull();
});
