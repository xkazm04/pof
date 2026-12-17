/**
 * The Floor Plan (WP3): L0 from a fixture snapshot (ten rooms, every mark named "<label> · <state>", the owner's
 * first move in the spotlight when rank 1 is Claude Code's), L2's controls posting the right bodies with the page
 * token, a refused POST shown inline with nothing changed, and the empty state on a 404.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { FloorPlan, ONBOARD_LINE } from '@/components/layout-lab/game/floorplan';
import { snapshot } from './fixture';

type Reply = { status: number; body: unknown };
const ok = (data: unknown): Reply => ({ status: 200, body: { success: true, data } });
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });

function stub(status: () => Reply, action: (body: unknown) => Reply = () => ok({ inboxId: 'i-1', snapshotAt: 'now' })) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    let r: Reply;
    if (url.endsWith('/status/gate')) r = ok({ token: 'tok-1', expiresAt: Date.now() + 600_000 });
    else if (url.endsWith('/status/actions')) r = action(JSON.parse(String(init?.body)));
    else if (url.endsWith('/status')) r = status();
    else r = fail(404, 'unexpected');
    return Promise.resolve({ status: r.status, json: () => Promise.resolve(r.body) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const posts = (fn: ReturnType<typeof stub>) => fn.mock.calls.filter(([u]) => String(u).endsWith('/status/actions'));
const reads = (fn: ReturnType<typeof stub>) => fn.mock.calls.filter(([u]) => String(u).endsWith('/status')).length;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const mount = () => render(<FloorPlan gameId="lanternfall" title="Lanternfall" fallback={<p data-testid="facts">facts</p>} />);

describe('the fixture', () => {
  it('is a valid pof.status-snapshot/3', () => {
    const r = parseStatusSnapshot(snapshot());
    expect(r.ok ? 'ok' : JSON.stringify(r.issues)).toBe('ok');
  });
});

describe('L0, the whole plan', () => {
  it('draws ten rooms and names every mark "<label> · <state>"', async () => {
    stub(() => ok(snapshot()));
    const { container } = mount();
    await screen.findByTestId('fp-plan');
    expect(container.querySelectorAll('section.fp-room')).toHaveLength(10);
    const marks = [...container.querySelectorAll('button.fp-mark')];
    expect(marks).toHaveLength(14); // 15 decisions; Rights holds only a not-needed one, so it is drawn as a ghost room
    for (const m of marks) expect(m.getAttribute('aria-label')).toMatch(/^.+ · .+$/);
    expect(screen.getByRole('button', { name: 'Pitch · Confirmed' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Genre and type · Proven' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Core loop · Proposed' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Scope · Locked' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Art direction · Asked now' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Combat · Not needed' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Performance budget · Needs attention, confirmed' })).toBeTruthy();
    expect(container.querySelector('[data-testid="fp-room-rights"]')?.getAttribute('data-mode')).toBe('ghost');
  });

  it('gives the spotlight to "Your first move" when rank 1 is Claude Code’s, and says rank 1 above it', async () => {
    stub(() => ok(snapshot()));
    mount();
    const spot = await screen.findByTestId('fp-spotlight');
    expect(within(spot).getByRole('heading', { level: 3 }).textContent).toBe('Ines has no voice yet');
    const chips = within(spot).getAllByTestId('fp-mover').map((c) => c.querySelector('.fp-mover-label')?.textContent);
    expect(chips).toContain('Your first move');
    expect(chips).toContain('Claude Code’s move');
    expect(within(spot).getByRole('button', { name: /^Problem 1: Linux runs at 42 fps/ })).toBeTruthy();
    expect(within(spot).getByTestId('fp-cause').textContent).toContain('No voice actor is booked');
    expect(within(spot).getByText('A synthetic voice is drafted today for you to approve')).toBeTruthy();
  });

  it('prints the ranking rule and lists every problem with one mover chip', async () => {
    stub(() => ok(snapshot()));
    mount();
    const band = await screen.findByTestId('fp-problems');
    expect(within(band).getByRole('heading', { level: 3 }).textContent).toBe('Before launch: 3');
    expect(within(band).getByTestId('fp-ranking').textContent).toContain('blocked before needs-attention');
    const rows = within(band).getAllByRole('listitem');
    expect(rows.map((r) => within(r).getAllByTestId('fp-mover').length)).toEqual([1, 1, 1]);
    expect(rows.map((r) => within(r).getByTestId('fp-mover').querySelector('.fp-mover-label')?.textContent)).toEqual(['Claude Code’s move', 'Your move', 'Tom’s move']);
    expect(screen.getByTestId('fp-ready').textContent).toContain('settled of 13');
  });
});

describe('L2, the decision sheet', () => {
  async function openDecision(name: string) {
    mount();
    await screen.findByTestId('fp-plan');
    fireEvent.click(screen.getByRole('button', { name }));
    return screen.findByTestId('fp-decision');
  }

  it('shows the answer, where it came from and the evidence; Back returns to the plan', async () => {
    stub(() => ok(snapshot()));
    const sheet = await openDecision('Genre and type · Proven');
    expect(within(sheet).getByTestId('fp-answer').textContent).toBe('Mystery adventure');
    expect(within(sheet).getByTestId('fp-source').textContent).toBe('design/genre.md');
    expect(within(sheet).getByTestId('fp-evidence').textContent).toContain('playthrough');
    expect(within(sheet).getByTestId('fp-evidence').textContent).toContain('passed');
    fireEvent.click(within(sheet).getByRole('button', { name: /Whole plan/ }));
    expect(await screen.findByTestId('fp-plan')).toBeTruthy();
  });

  it('each control posts its body with the page token', async () => {
    const fn = stub(() => ok(snapshot()));
    const sheet = await openDecision('Performance budget · Needs attention, confirmed');
    const controls = within(sheet).getByTestId('fp-controls');
    await act(async () => { fireEvent.click(within(controls).getByRole('button', { name: 'Lock' })); });
    await act(async () => { fireEvent.click(within(controls).getByRole('button', { name: 'Decide for me' })); });
    fireEvent.click(within(controls).getByRole('button', { name: 'Change' }));
    fireEvent.change(within(controls).getByLabelText('Your answer to Performance budget'), { target: { value: '45 fps on Linux' } });
    await act(async () => { fireEvent.click(within(controls).getByRole('button', { name: 'Save answer' })); });
    const panel = within(sheet).getByTestId('fp-problem-p-fps');
    expect(within(panel).getByTestId('fp-mover').textContent).toBe('Claude Code’s move');
    await waitFor(() => expect(posts(fn)).toHaveLength(3));
    const sent = posts(fn).map(([, init]) => ({ body: JSON.parse(String(init?.body)), gate: (init?.headers as Record<string, string>)['x-poof-gate'] }));
    expect(sent).toEqual([
      { body: { kind: 'move', dimension: 'tech.performance', value: 'locked' }, gate: 'tok-1' },
      { body: { kind: 'decide-for-me', dimension: 'tech.performance' }, gate: 'tok-1' },
      { body: { kind: 'answer', dimension: 'tech.performance', value: '45 fps on Linux' }, gate: 'tok-1' },
    ]);
  });

  it('a problem choice posts answer + problemId + choice; reopen asks first, then posts move open', async () => {
    const fn = stub(() => ok(snapshot()));
    const sheet = await openDecision('Dialogue and voice · Needs attention, confirmed');
    const panel = within(sheet).getByTestId('fp-problem-p-voice');
    expect(within(panel).getByText('You pick from 3 shortlisted actors; booking takes about 2 weeks')).toBeTruthy();
    await act(async () => { fireEvent.click(within(panel).getByRole('button', { name: 'Cast an actor' })); });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Reopen' }));
    const dialog = await screen.findByRole('dialog');
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Reopen' })); });
    await waitFor(() => expect(posts(fn)).toHaveLength(2));
    expect(posts(fn).map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { kind: 'answer', problemId: 'p-voice', choice: 'Cast an actor' },
      { kind: 'move', dimension: 'story.dialogue', value: 'open' },
    ]);
  });

  it('a refused POST shows its reason inline and changes nothing', async () => {
    const fn = stub(() => ok(snapshot()), () => fail(403, 'Human gate: the Floor Plan page token is missing or expired.'));
    const sheet = await openDecision('Pitch · Confirmed');
    const before = reads(fn);
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Lock' })); });
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('page token is missing or expired');
    expect(within(sheet).getByTestId('fp-l2-state').getAttribute('data-state')).toBe('confirmed');
    expect(within(sheet).getByRole('button', { name: 'Lock' })).toBeTruthy();
    expect(reads(fn)).toBe(before);
  });
});

describe('no status yet', () => {
  it('a 404 shows the empty state with the line to tell the agent', async () => {
    stub(() => fail(404, 'lanternfall has no project status yet'));
    mount();
    const empty = await screen.findByTestId('fp-empty');
    expect(empty.textContent).toContain('No project status yet.');
    expect(within(empty).getByTestId('fp-onboard-line').textContent).toBe(ONBOARD_LINE);
    expect(screen.queryByTestId('facts')).toBeNull();
  });

  it('a failed read shows the reason with Retry over the registered facts', async () => {
    stub(() => fail(500, 'database is locked'));
    mount();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('database is locked');
    expect(screen.getByTestId('facts')).toBeTruthy();
  });
});
