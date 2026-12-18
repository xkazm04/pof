/**
 * Who a decision waits on (`src/components/decide/decisionStatus.ts`) and what the page does with it: each status
 * from data, the transitions (note -> with-agent; agent posts a round + settles -> new-round; pick -> answered),
 * stepping that skips decisions with the agent or generating (counted in the top bar), the stage banner with the
 * agent's reply, the popover's marks, and the Submit warning while the agent already has a note.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration, Round, Variant } from '@/lib/decision-studio/types';
import type { StudioCouncilRunRow, StudioRequestRow } from '@/components/decide/api';
import { bannerText, decisionStatus, isDeferText, mergeRequests, statusesFor, withAgentCount } from '@/components/decide/decisionStatus';
import { nextExploring, stepRows, buildRoster } from '@/components/decide/rosterModel';
import { DecideApp } from '@/components/decide/DecideApp';
import { ExplorationView } from '@/components/decide/Stage';

vi.mock('@/components/layout-lab/fonts', () => ({ labFontVars: '' }));
vi.mock('next/navigation', async () => {
  const React = await import('react');
  return {
    useSearchParams: () => {
      const [, force] = React.useReducer((x: number) => x + 1, 0);
      React.useEffect(() => {
        const f = () => force();
        window.addEventListener('test-nav', f);
        return () => window.removeEventListener('test-nav', f);
      }, []);
      return new URLSearchParams(window.location.search);
    },
  };
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.localStorage.clear(); });

const variant = (id: string, label: string, over: Partial<Variant> = {}): Variant => ({
  id, roundId: 'r1', label, kind: 'text', summary: `Answer ${label}`, verdict: 'none', ...over,
});
const round = (n: number, createdAt: string, exId = 'x1', over: Partial<Round> = {}): Round => ({
  id: `${exId}-r${n}`, explorationId: exId, n, direction: 'Try', by: 'agent', blind: false, createdAt,
  variants: [variant(`${exId}-${n}A`, 'A'), variant(`${exId}-${n}B`, 'B')], ...over,
});
const ex = (over: Partial<Exploration> = {}): Exploration => ({
  id: 'x1', gameId: 'g', dimension: 'look.art', question: 'Which art?', state: 'exploring',
  createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z', rounds: [round(1, '2026-12-18T10:00:00Z')], ...over,
});
const req = (over: Partial<StudioRequestRow> = {}): StudioRequestRow => ({
  id: 'rq1', gameId: 'g', explorationId: 'x1', direction: 'Keep shortlisted and make more', state: 'pending', createdAt: '2026-12-18T16:16:00Z', ...over,
});
const run = (over: Partial<StudioCouncilRunRow> = {}): StudioCouncilRunRow => ({
  runId: 'run1', explorationId: 'x1', roundId: 'r9', direction: 'More', state: 'running', createdAt: '2026-12-18T16:00:00Z', ...over,
});

describe('decisionStatus: each state from data', () => {
  it('a first round the owner never answered waits on the owner; so does a seen round', () => {
    expect(decisionStatus({ exploration: ex(), requests: [], councilRuns: [], seenRound: 0 }).kind).toBe('waiting-on-you');
    expect(decisionStatus({ exploration: ex(), requests: [], councilRuns: [], seenRound: 1 }).kind).toBe('waiting-on-you');
  });

  it('a pending request is with the agent, and carries the note', () => {
    const s = decisionStatus({ exploration: ex(), requests: [req()], councilRuns: [], seenRound: 1 });
    expect(s.kind).toBe('with-agent');
    expect(s.pending?.direction).toBe('Keep shortlisted and make more');
    expect(bannerText(s)).toMatch(/^Your note "Keep shortlisted and make more" sent \d\d:\d\d; waiting for the next round$/);
  });

  it('a running council run is generating (before a pending request), other explorations\' runs do not count', () => {
    expect(decisionStatus({ exploration: ex(), requests: [req()], councilRuns: [run()], seenRound: 1 }).kind).toBe('generating');
    expect(decisionStatus({ exploration: ex(), requests: [], councilRuns: [run({ explorationId: 'x2' }), run({ state: 'landed' })], seenRound: 1 }).kind).toBe('waiting-on-you');
    const s = decisionStatus({ exploration: ex(), requests: [], councilRuns: [run()], seenRound: 1 });
    expect(bannerText(s, { done: 2, total: 6 })).toBe('Round 2: 2 of 6 options made');
  });

  it('picked is answered; a "decide later" pick or a parked exploration is deferred', () => {
    const picked = ex({ state: 'picked', pickedVariantId: 'x1-1B', updatedAt: '2026-12-18T16:09:00Z' });
    const s = decisionStatus({ exploration: picked, requests: [], councilRuns: [], seenRound: 1 });
    expect(s.kind).toBe('answered');
    expect(s.picked).toMatchObject({ label: 'B', round: 1 });
    expect(bannerText(s)).toMatch(/^B, picked \d\d:\d\d: Answer B$/);
    const later = ex({ state: 'picked', pickedVariantId: 'x1-1A', rounds: [round(1, '2026-12-18T10:00:00Z', 'x1', {
      variants: [variant('x1-1A', 'A', { summary: 'Decide later, after the first playable battle.' })] })] });
    expect(decisionStatus({ exploration: later, requests: [], councilRuns: [], seenRound: 1 }).kind).toBe('deferred');
    expect(decisionStatus({ exploration: ex({ state: 'parked' }), requests: [], councilRuns: [], seenRound: 1 }).kind).toBe('deferred');
  });

  it('the agent deferring the owner\'s note (no round after it) is deferred; "Later: a ladder" is an option, not a deferral', () => {
    const reply = req({ state: 'done', note: 'Deferred: a battle-interface round will follow once look.art is settled.', settledAt: '2026-12-18T16:20:00Z' });
    const s = decisionStatus({ exploration: ex(), requests: [reply], councilRuns: [], seenRound: 1 });
    expect(s.kind).toBe('deferred');
    expect(bannerText(s)).toContain('Your agent set it aside: Deferred: a battle-interface round');
    expect(isDeferText('Later: an arena ladder')).toBe(false);
    expect(isDeferText('Decide later, after the first playable battle')).toBe(true);
  });

  it('settled requests from older notes do not block: only the latest decides, and its note is the reply', () => {
    const old = req({ id: 'rq0', state: 'done', note: 'Round 2 posted', createdAt: '2026-12-18T11:00:00Z' });
    const s = decisionStatus({ exploration: ex(), requests: [old], councilRuns: [], seenRound: 1 });
    expect(s.kind).toBe('waiting-on-you');
    expect(s.reply?.note).toBe('Round 2 posted');
  });
});

describe('decisionStatus: transitions', () => {
  const seenRound = 1;
  it('submit note -> with-agent; agent posts round 2 + settles -> new-round; seen -> waiting; pick -> answered', () => {
    // The owner sends a note on round 1.
    const sent = req({ createdAt: '2026-12-18T16:16:00Z' });
    expect(decisionStatus({ exploration: ex(), requests: [sent], councilRuns: [], seenRound, lastSubmitAt: sent.createdAt }).kind).toBe('with-agent');
    // The agent posts round 2 and settles the request.
    const withR2 = ex({ rounds: [round(1, '2026-12-18T10:00:00Z'), round(2, '2026-12-18T16:24:00Z')] });
    const settled = { ...sent, state: 'done' as const, note: 'Round 2 posted: 6 options', settledAt: '2026-12-18T16:24:30Z' };
    const s = decisionStatus({ exploration: withR2, requests: [settled], councilRuns: [], seenRound, lastSubmitAt: sent.createdAt });
    expect(s.kind).toBe('new-round');
    expect(s.reply?.note).toBe('Round 2 posted: 6 options');
    expect(bannerText(s)).toBe('Round 2 from your agent, 2 options');
    // A fresh browser (never opened it) still sees the round as new: it landed after the owner's note.
    expect(decisionStatus({ exploration: withR2, requests: [settled], councilRuns: [], seenRound: 0 }).kind).toBe('new-round');
    // Opened: back to waiting on the owner.
    expect(decisionStatus({ exploration: withR2, requests: [settled], councilRuns: [], seenRound: 2 }).kind).toBe('waiting-on-you');
    // Picked.
    const picked = { ...withR2, state: 'picked' as const, pickedVariantId: 'x1-2A' };
    expect(decisionStatus({ exploration: picked, requests: [settled], councilRuns: [], seenRound: 2 }).kind).toBe('answered');
  });
});

describe('statuses across the roster and the stepping', () => {
  const snap = {
    areas: [{ id: 'vision', label: 'Vision' }, { id: 'look', label: 'Look' }],
    dimensions: {
      'vision.pitch': { area: 'vision', label: 'Pitch', question: 'What is it?', who: 'ask', state: 'proposed' },
      'look.art': { area: 'look', label: 'Art', question: 'Which art?', who: 'propose', state: 'open' },
      'look.ui': { area: 'look', label: 'UI', question: 'Which UI?', who: 'propose', state: 'open' },
      'look.sfx': { area: 'look', label: 'SFX', question: 'Which sounds?', who: 'propose', state: 'open' },
    },
  } as unknown as StatusSnapshot;
  const exs = [
    ex({ id: 'x1', dimension: 'look.art', rounds: [round(1, '2026-12-18T10:00:00Z', 'x1')] }),
    ex({ id: 'x2', dimension: 'look.ui', question: 'Which UI?', rounds: [round(1, '2026-12-18T10:00:00Z', 'x2')] }),
    ex({ id: 'x3', dimension: 'vision.pitch', question: 'What is it?', rounds: [round(1, '2026-12-18T10:00:00Z', 'x3')] }),
    ex({ id: 'x4', dimension: 'look.sfx', question: 'Which sounds?', rounds: [round(1, '2026-12-18T10:00:00Z', 'x4')] }),
  ];
  const data = { requests: [req({ explorationId: 'x1' })], councilRuns: [run({ explorationId: 'x2' })] };

  it('merges pending and recent requests by id (recent wins)', () => {
    expect(mergeRequests([req()], [req({ state: 'done', note: 'ok' })])).toEqual([req({ state: 'done', note: 'ok' })]);
  });

  it('steps and auto-advance skip with-agent and generating; the count says how many', () => {
    const groups = buildRoster(snap, exs, {});
    const statuses = statusesFor(groups.flatMap((g) => g.rows), data, {});
    expect(statuses['look.art'].kind).toBe('with-agent');
    expect(statuses['look.ui'].kind).toBe('generating');
    expect(withAgentCount(statuses)).toBe(2);
    const keep = (r: { dimension: string }) => ['waiting-on-you', 'new-round'].includes(statuses[r.dimension].kind);
    expect(stepRows(groups, keep).map((r) => r.dimension)).toEqual(['vision.pitch', 'look.sfx']);
    expect(nextExploring(groups, 'vision.pitch', keep)?.dimension).toBe('look.sfx');
    expect(nextExploring(groups, 'look.sfx', keep)?.dimension).toBe('vision.pitch');
  });

  describe('on the page', () => {
    const body = (d: unknown) => new Response(JSON.stringify({ success: true, data: d }));
    const studio = { format: 'pof.studio/1', gameId: 'g', explorations: exs, requests: data.requests, councilRuns: data.councilRuns, recentRequests: data.requests };
    beforeEach(() => {
      const push = window.history.pushState.bind(window.history);
      vi.spyOn(window.history, 'pushState').mockImplementation((...a) => { push(...a); window.dispatchEvent(new Event('test-nav')); });
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (url === '/api/games') return body({ games: [{ id: 'g', title: 'G', builtIn: false }] });
        if (url.endsWith('/status')) return body(snap);
        if (url.endsWith('/studio')) return body(studio);
        if (url === '/api/council/presets') return body({ presets: [] });
        if (url.startsWith('/api/council/runs/')) return body({ id: 'run1', state: 'running', blind: true, seats: [], outputs: [] });
        return new Response('{}', { status: 404 });
      }));
    });

    it('opens the first decision waiting on you, counts "2 with your agent", and steps over the others', async () => {
      window.history.replaceState(null, '', '/decide?g=g');
      const { findByText, container, getByLabelText } = await act(async () => render(<DecideApp />));
      await findByText('What is it?');
      expect(container.querySelector('[data-testid="dc-with-agent"]')?.textContent).toBe('⇢2 with your agent');
      expect(container.querySelector('[data-testid="dc-step-count"]')?.textContent).toBe('1 of 2');
      await act(async () => { fireEvent.click(getByLabelText('Next decision')); });
      expect(window.location.search).toContain('d=look.sfx');
      expect((getByLabelText('Next decision') as HTMLButtonElement).disabled).toBe(true);
    });

    it('a decision with the agent shows the banner and warns on Submit; the popover marks every row', async () => {
      window.history.replaceState(null, '', '/decide?g=g&d=look.art');
      const { findByText, container, getByText, getByLabelText } = await act(async () => render(<DecideApp />));
      await findByText('Which art?');
      const banner = container.querySelector('[data-testid="dc-banner"]');
      expect(banner?.getAttribute('data-status')).toBe('with-agent');
      expect(banner?.textContent).toContain('with your agent');
      expect(banner?.textContent).toContain('Your note "Keep shortlisted and make more" sent');
      expect(container.querySelector('[data-testid="dc-step-count"]')?.textContent).toBe('– of 2');
      expect(container.querySelector('[data-testid="dc-send-warn"]')).toBeNull();
      fireEvent.change(getByLabelText('Note for the next step (optional)'), { target: { value: 'and darker' } });
      expect(container.querySelector('[data-testid="dc-send-warn"]')?.textContent).toBe('Your agent already has a note on this one');
      expect((container.querySelector('[data-action="submit"]') as HTMLButtonElement).disabled).toBe(false);

      await act(async () => { fireEvent.click(getByText('All decisions')); });
      const marks = Object.fromEntries([...container.querySelectorAll('.dc-row[data-dimension]')].map((b) => [b.getAttribute('data-dimension'), b.getAttribute('data-status')]));
      expect(marks).toEqual({ 'look.art': 'with-agent', 'look.ui': 'generating', 'look.sfx': 'waiting-on-you', 'vision.pitch': 'waiting-on-you' });
      expect(container.querySelector('[data-testid="dc-status-summary"]')?.textContent).toContain('2 waiting on you');
    });
  });
});

describe('ExplorationView banner', () => {
  it('shows nothing when waiting on you with no reply, and the agent\'s reply on a new round', () => {
    const base = ex();
    const { container, rerender } = render(<ExplorationView gameId="g" exploration={base} councilRuns={[]} onChanged={() => {}}
      status={decisionStatus({ exploration: base, requests: [], councilRuns: [], seenRound: 1 })} />);
    expect(container.querySelector('[data-testid="dc-banner"]')).toBeNull();
    const r2 = ex({ rounds: [round(1, '2026-12-18T10:00:00Z'), round(2, '2026-12-18T16:24:00Z')] });
    const reply = req({ state: 'done', note: 'Round 2 posted: two more', settledAt: '2026-12-18T16:24:30Z' });
    rerender(<ExplorationView gameId="g" exploration={r2} councilRuns={[]} onChanged={() => {}}
      status={decisionStatus({ exploration: r2, requests: [reply], councilRuns: [], seenRound: 1 })} />);
    expect(container.querySelector('[data-testid="dc-banner"]')?.getAttribute('data-status')).toBe('new-round');
    expect(container.querySelector('[data-testid="dc-agent-reply"]')?.textContent).toMatch(/^Your agent replied \d\d:\d\dRound 2 posted: two more$/);
  });
});
