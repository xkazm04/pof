import { describe, expect, it } from 'vitest';
import { LAB_HREF, validateShow, type DoorBindings, type DoorContext } from '@/lib/studio/boardDoor';
import { STUDIO_MAX_CARDS, STUDIO_MAX_OPS_PER_TURN, STUDIO_VIEW_LABEL, type StudioCard } from '@/lib/studio/studioTypes';
import type { ThreadRow } from '@/lib/studio/threadStore';
import { resolvesAll } from '@/__tests__/studio/board/studioFixture';

const thread = (over: Partial<ThreadRow> = {}): ThreadRow => ({
  id: 1, gameId: 'gtai', slug: 'boss-feel', title: 'Boss feel', state: 'running', branch: 'studio/boss-feel',
  worktree: '/tmp/wt', turn: 3, createdAt: '', updatedAt: '', ...over,
});
const card = (id: string, order = 0): StudioCard => ({
  id, view: 'lanes', params: {}, title: 'Lanes', span: 6, order, pinned: false, highlighted: false, createdAt: '',
});
const ctx = (over: Partial<DoorContext> = {}): DoorContext => ({
  thread: thread(), liveCards: [], opsThisTurn: 0, by: 'assistant', bindings: resolvesAll, ...over,
});
const refusalOf = (req: unknown, c: DoorContext = ctx()) => {
  const v = validateShow(req, c);
  return v.ok ? 'applied' : v.refusal;
};

describe('board door - thread rules', () => {
  it('unknown-thread, closed, breached (closed), not running (thread-not-running), inbox exempt', () => {
    const req = { view: 'lanes', params: {} };
    expect(refusalOf(req, ctx({ thread: undefined }))).toBe('unknown-thread');
    expect(refusalOf(req, ctx({ thread: thread({ state: 'closed' }) }))).toBe('closed');
    const breached = validateShow(req, ctx({ thread: thread({ state: 'breached' }) }));
    expect(breached).toMatchObject({ ok: false, refusal: 'closed', reason: expect.stringContaining('fence breach') });
    expect(refusalOf(req, ctx({ thread: thread({ state: 'idle' }) }))).toBe('thread-not-running');
    expect(refusalOf(req, ctx({ thread: thread({ slug: 'inbox', state: 'idle', worktree: undefined }) }))).toBe('applied');
  });
});

describe('board door - focus', () => {
  it('a focus naming no live card is stale-target; a live one passes with its kind', () => {
    const c = ctx({ liveCards: [card('card-a'), card('card-b', 1)] });
    expect(refusalOf({ view: 'lanes', params: {}, focus: { cardId: 'card-z', kind: 'focus' } }, c)).toBe('stale-target');
    expect(validateShow({ view: 'lanes', params: {}, focus: { cardId: 'card-b', kind: 'highlight' } }, c)).toMatchObject({ ok: true, kind: 'highlight', target: { id: 'card-b' } });
    expect(refusalOf({ focus: { cardId: 'card-b', kind: 'shake' } }, c)).toBe('bad-params');
  });
});

describe('board door - view, params, span', () => {
  it('unknown-view', () => {
    expect(refusalOf({ view: 'spreadsheet', params: {} })).toBe('unknown-view');
  });

  it('params per view: unknown keys dropped, missing/wrong types refused', () => {
    const v = validateShow({ view: 'art-round', params: { round: 'targets-2026-11-04', score: 9 } }, ctx());
    expect(v).toMatchObject({ ok: true, kind: 'show', draft: { params: { round: 'targets-2026-11-04' } } });
    expect(v.ok && v.kind === 'show' && 'score' in v.draft.params).toBe(false);
    expect(refusalOf({ view: 'art-round', params: {} })).toBe('bad-params');
    expect(refusalOf({ view: 'art-round', params: { round: 7 } })).toBe('bad-params');
    expect(refusalOf({ view: 'art-round', params: { round: '../etc' } })).toBe('bad-params');
    expect(refusalOf({ view: 'code', params: { path: 'a.ts', focusLine: 1.5 } })).toBe('bad-params');
    expect(refusalOf({ view: 'sim-chart', params: { sim: 'chess', preset: 'x' } })).toBe('bad-params');
    expect(refusalOf({ view: 'night-page', params: { night: 'n39' } })).toBe('applied');
    expect(refusalOf({ view: 'night-page', params: { night: 'studio' } })).toBe('applied');
    expect(refusalOf({ view: 'lanes', params: 'x' })).toBe('bad-params');
  });

  it('span: allowed values only, defaults 12 for wide views and 6 otherwise', () => {
    expect(refusalOf({ view: 'lanes', params: {}, span: 5 })).toBe('bad-span');
    const wide = validateShow({ view: 'diff', params: {} }, ctx());
    const narrow = validateShow({ view: 'lanes', params: {} }, ctx());
    expect(wide.ok && wide.kind === 'show' && wide.draft.span).toBe(12);
    expect(narrow.ok && narrow.kind === 'show' && narrow.draft.span).toBe(6);
  });
});

describe('board door - title and caption', () => {
  it('a figure in the title falls back to the host label and still applies, with a note', () => {
    const v = validateShow({ view: 'lanes', params: {}, title: 'Lane 3 is ahead' }, ctx());
    expect(v).toMatchObject({ ok: true, kind: 'show', draft: { title: STUDIO_VIEW_LABEL.lanes }, notes: [expect.stringContaining('figure')] });
    const long = validateShow({ view: 'lanes', params: {}, title: 'x'.repeat(200) }, ctx());
    expect(long).toMatchObject({ ok: true, draft: { title: STUDIO_VIEW_LABEL.lanes } });
    const plain = validateShow({ view: 'lanes', params: {}, title: 'Where the lanes stand' }, ctx());
    expect(plain).toMatchObject({ ok: true, draft: { title: 'Where the lanes stand' }, notes: [] });
  });

  it('a figure in the caption refuses the op (figure-in-caption)', () => {
    expect(refusalOf({ view: 'lanes', params: {}, caption: 'up 12 percent' })).toBe('figure-in-caption');
    expect(refusalOf({ view: 'lanes', params: {}, caption: 'x'.repeat(400) })).toBe('bad-params');
    expect(refusalOf({ view: 'lanes', params: {}, caption: 'the gun lane leads' })).toBe('applied');
  });
});

describe('board door - bindings', () => {
  const failing = (key: keyof DoorBindings): DoorBindings => ({ ...resolvesAll, [key]: () => `no such ${key}` });
  it.each([
    ['ask', { view: 'ask', params: { askId: 'studio-x-1' } }],
    ['artRound', { view: 'art-round', params: { round: 'r1' } }],
    ['night', { view: 'night-page', params: { night: 'n39', lane: 'alpha' } }],
    ['entityStep', { view: 'entity-step', params: { catalogId: 'items', entityId: 'sword', step: 'UE Packaging' } }],
    ['voiceCharacter', { view: 'voice-cast', params: { character: 'rivet' } }],
    ['worktreeFile', { view: 'doc', params: { path: 'docs/design.md' } }],
    ['worktreePath', { view: 'diff', params: { path: 'gone.md' } }],
    ['gitRef', { view: 'diff', params: { base: 'nope' } }],
    ['simPreset', { view: 'sim-chart', params: { sim: 'combat', preset: 'x' } }],
  ] as const)('%s unresolved -> unknown-binding', (key, req) => {
    expect(validateShow(req, ctx({ bindings: failing(key) }))).toMatchObject({ ok: false, refusal: 'unknown-binding', reason: `no such ${key}` });
  });

  it('navigate takes a relative lab address only', () => {
    expect(refusalOf({ view: 'navigate', params: { href: '/layout?game=gtai&view=night' } })).toBe('applied');
    expect(refusalOf({ view: 'navigate', params: { href: '/?game=gtai' } })).toBe('applied');
    for (const href of ['https://evil.example/', '//evil.example/?x', '/api/x?y', 'javascript:alert(1)', '/layout?x y']) {
      expect(LAB_HREF.test(href)).toBe(false);
      expect(refusalOf({ view: 'navigate', params: { href } })).toBe('unknown-binding');
    }
  });
});

describe('board door - density and rate', () => {
  it('board-full at STUDIO_MAX_CARDS live cards (focus still allowed)', () => {
    const full = ctx({ liveCards: Array.from({ length: STUDIO_MAX_CARDS }, (_, i) => card(`card-${i}`, i)) });
    expect(refusalOf({ view: 'lanes', params: {} }, full)).toBe('board-full');
    expect(refusalOf({ focus: { cardId: 'card-0', kind: 'focus' } }, full)).toBe('applied');
  });

  it('op-cap at STUDIO_MAX_OPS_PER_TURN in a running turn (focus included); the inbox is not turn-capped', () => {
    const capped = ctx({ opsThisTurn: STUDIO_MAX_OPS_PER_TURN, liveCards: [card('card-a')] });
    expect(refusalOf({ view: 'lanes', params: {} }, capped)).toBe('op-cap');
    expect(refusalOf({ focus: { cardId: 'card-a', kind: 'focus' } }, capped)).toBe('op-cap');
    expect(refusalOf({ view: 'lanes', params: {} }, ctx({ opsThisTurn: STUDIO_MAX_OPS_PER_TURN - 1 }))).toBe('applied');
    const inbox = ctx({ opsThisTurn: 50, thread: thread({ slug: 'inbox', state: 'idle' }) });
    expect(refusalOf({ view: 'lanes', params: {} }, inbox)).toBe('applied');
  });
});
