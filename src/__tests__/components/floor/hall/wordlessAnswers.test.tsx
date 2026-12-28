/** A question can be answered without writing: left to the agent, or not needed. Read back from what the door really stores. */
import { useState } from 'react';
import Database from 'better-sqlite3';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { buildDocket, pendingDecisions, queueOf, recordedNow, type Entry } from '@/components/floor/hall/docket';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { finalPlan, isReadOnly, newDraft, type Draft } from '@/components/floor/hall/reply';
import { pickOrder } from '@/components/floor/hall/compare';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorGame } from '@/lib/floor/read/game';
import { buildHall } from '@/lib/floor/read/hall';
import type { FloorHall } from '@/lib/floor/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { ackInbox, expireInbox, INBOX_TTL_MS, listInbox, openProblem, recordOwnerAction, setMeta, writeDecision, type OwnerAction } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T12:00:00.000Z'), later = (ms: number) => new Date(NOW.getTime() + ms);
const G = 'gtai', PHYSICS = `${G}:systems.physics`;
let db: Database.Database;
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); db.close(); });

function hall(now = NOW): FloorHall {
  const g = floorGame(G, { db, now, root: null, snapshot: buildSnapshot(G, now, { db }) });
  if (!g.ok) throw new Error('no game');
  return buildHall(g.data);
}
const entry = (id: string, now = NOW): Entry => buildDocket(hall(now), null).byId.get(id)!;
const waits = (id: string, now = NOW) => queueOf(buildDocket(hall(now), null), new Set()).some((e) => e.id === id);
/** Sends what the reply bar would send, through the door's own function. */
function answer(e: Entry, over: Partial<Draft>, now = NOW): Record<string, unknown> {
  const w = finalPlan(e, { ...newDraft(e), ...over }).write;
  if (w?.door !== 'status/actions') throw new Error('no write');
  const r = recordOwnerAction(G, w.body as OwnerAction, { db, now });
  if (!r.ok) throw new Error(r.error);
  return w.body as unknown as Record<string, unknown>;
}

describe('a decision nobody drafted', () => {
  it('offers both answers on 1 and 2, and Enter says what each one does', () => {
    const e = entry(PHYSICS);
    expect(pickOrder(e, newDraft(e))).toEqual(['agent', 'na']);
    expect(finalPlan(e, newDraft(e))).toMatchObject({ valid: false, says: 'Write your answer first, or choose 1 or 2.' });
    expect(finalPlan(e, { ...newDraft(e), pick: 'agent' }).says).toMatch(/leaves Physics to the agent/);
    expect(finalPlan(e, { ...newDraft(e), pick: 'na' }).says).toMatch(/does not need Physics\. You can still answer it later\.$/);
  });

  it('left to the agent, it is with the agent after a reload too, and an own answer still replaces that', () => {
    expect(answer(entry(PHYSICS), { pick: 'agent', note: 'arcade, not a simulation' })).toEqual({ kind: 'decide-for-me', dimension: 'systems.physics', note: 'arcade, not a simulation' });
    const e = entry(PHYSICS);
    expect(e).toMatchObject({ waiting: false, bucket: 'With the agent', answered: 'You left this to the agent' });
    expect(waits(PHYSICS)).toBe(false);
    expect(isReadOnly(e, newDraft(e))).toBe(true);
    expect(isReadOnly(e, { ...newDraft(e), again: true })).toBe(false);
    answer(e, { again: true, note: 'Arcade' });
    expect(entry(PHYSICS).decision).toMatchObject({ settled: true, answer: 'Arcade' });
    expect(listInbox(G, 'pending', { db }).map((i) => i.kind)).toEqual(['answer']);
  });

  it('comes back when no agent read it in time', () => {
    answer(entry(PHYSICS), { pick: 'agent' });
    const late = later(INBOX_TTL_MS + 1000);
    expect(expireInbox(late, { db }).ok).toBe(true);
    expect(waits(PHYSICS, late)).toBe(true);
  });

  it('comes back as a draft when the agent drafts instead of deciding', () => {
    answer(entry(PHYSICS), { pick: 'agent' });
    expect(writeDecision(G, { dimension: 'systems.physics', action: 'propose', proposal: 'Arcade handling' }, { db, now: later(1000) }).ok).toBe(true);
    expect(entry(PHYSICS)).toMatchObject({ waiting: true, bucket: 'Drafts to confirm' });
    expect(entry(PHYSICS).answered).toBeUndefined();
  });

  it('what this session left to the agent is asked again when the agent could not do it', () => {
    answer(entry(PHYSICS), { pick: 'agent' });
    const log = [{ entryId: PHYSICS, action: 'Let the agent decide', at: NOW.toISOString(), decides: false }];
    expect(recordedNow(buildDocket(hall(), null), log).has(PHYSICS)).toBe(true);
    const id = listInbox(G, 'pending', { db })[0].id;
    expect(ackInbox(G, { id, state: 'failed', note: 'No file says it' }, { db, now: later(1000) }).ok).toBe(true);
    expect(recordedNow(buildDocket(hall(), null), log).has(PHYSICS)).toBe(false);
  });

  it.each(['ask', 'block'] as const)('takes an answer too when the agent gave a reason with it (%s)', (action) => {
    expect(writeDecision(G, { dimension: 'systems.physics', action, reason: 'No file says it' }, { db, now: NOW }).ok).toBe(true);
    const e = entry(PHYSICS);
    expect(e.waiting).toBe(true);
    expect(pickOrder(e, newDraft(e))).toEqual(['agent', 'na']);
    expect(answer(e, { note: 'Arcade' })).toEqual({ kind: 'answer', dimension: 'systems.physics', value: 'Arcade' });
  });

  it('not needed settles it with the owner\u2019s reason, and it can be answered later', () => {
    const before = pendingDecisions(buildDocket(hall(), null), new Set());
    expect(answer(entry(PHYSICS), { pick: 'na', note: 'a card game' })).toEqual({ kind: 'move', dimension: 'systems.physics', value: 'na', note: 'a card game' });
    expect(waits(PHYSICS)).toBe(false);
    expect(pendingDecisions(buildDocket(hall(), null), new Set())).toBe(before - 1);
    const e = entry(PHYSICS);
    expect(e.decision).toMatchObject({ state: 'na', settled: true });
    answer(e, { mode: 'own', note: 'Arcade after all' });
    expect(entry(PHYSICS).decision).toMatchObject({ state: 'confirmed', answer: 'Arcade after all' });
  });
});

describe('a problem that asks the owner', () => {
  const ask = (id: string, choices: { label: string; then: string }[]) => {
    expect(openProblem(G, { id, kind: 'question', dimension: 'look.art', severity: 'attention', title: `Title ${id}`, action: { who: 'you', what: 'Which one?', needsHuman: true, choices } }, { db, now: NOW }).ok).toBe(true);
    return `${G}:problem:${id}`;
  };

  it.each([['with choices', [{ label: 'Riso', then: 'stays' }, { label: 'Oil', then: 'repaint' }], 2], ['without choices', [], 0]] as const)('%s can be left to the agent', (_n, choices, at) => {
    const id = ask('p-1', [...choices]), e = entry(id);
    expect(pickOrder(e, newDraft(e))[at]).toBe('agent');
    expect(answer(e, { mode: 'pick', pick: 'agent' })).toEqual({ kind: 'decide-for-me', problemId: 'p-1' });
    expect(entry(id).waiting).toBe(false);
    expect(waits(id)).toBe(false);
  });
});

describe('from the page', () => {
  const posts: Record<string, unknown>[] = [];
  const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
  function Host({ source, item: first }: Pick<HallAppProps, 'source' | 'item'>) {
    const [item, setItem] = useState(first);
    return <HallApp source={source} gameId={G} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
  }
  async function open(id: string) {
    const source: FloorSource = { ...fixtureSource, hall: async () => ({ ok: true, data: hall() }), l0: async () => ({ ok: true, data: floorFixture('rtai').l0 }), theme: async () => ({ ok: false, error: 'none', status: 404 }) as never };
    const { container } = render(<Host source={source} item={{ kind: 'decision', id }} />);
    await waitFor(() => expect(container.querySelector('[data-role="hall-question"]')).not.toBeNull());
    await act(async () => {});
    return container;
  }
  beforeEach(() => {
    posts.length = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
    }));
  });

  it('1 and Enter leave the question to the agent and go on to the next one', async () => {
    const c = await open(PHYSICS);
    const asked = c.querySelector('[data-role="hall-question"]')?.textContent;
    key('1');
    expect(c.querySelector('[data-pick="agent"]')?.getAttribute('aria-pressed')).toBe('true');
    key('Enter');
    await waitFor(() => expect(posts).toEqual([{ kind: 'decide-for-me', dimension: 'systems.physics' }]));
    await waitFor(() => expect(c.querySelector('[data-role="hall-question"]')?.textContent).not.toBe(asked));
  });

  it('chosen twice it is taken back, and the words typed are the answer again', async () => {
    const c = await open(PHYSICS);
    key('2'); key('2');
    fireEvent.change(c.querySelector('main textarea') as HTMLElement, { target: { value: 'Arcade' } });
    expect(c.querySelector('[data-testid="hall-confirm"]')?.textContent).toMatch(/^Save answer/);
    fireEvent.click(c.querySelector('[data-testid="hall-confirm"]') as HTMLElement);
    await waitFor(() => expect(posts).toEqual([{ kind: 'answer', dimension: 'systems.physics', value: 'Arcade' }]));
  });

  it('the reason the agent gave stands above the field', async () => {
    expect(writeDecision(G, { dimension: 'systems.physics', action: 'block', reason: 'No file says it' }, { db, now: NOW }).ok).toBe(true);
    const c = await open(PHYSICS);
    expect(c.querySelector('main')?.textContent).toMatch(/Blocked.*No file says it.*Your answer/);
    expect(c.querySelector('main textarea')).not.toBeNull();
  });

  it('a question left to the agent shows no field until the owner answers again', async () => {
    answer(entry(PHYSICS), { pick: 'agent' });
    const c = await open(PHYSICS);
    expect(c.querySelector('main textarea')).toBeNull();
    expect(c.querySelector('main')?.textContent).toContain('Left to the agent');
    expect(c.textContent).toContain('You left this to the agent. The agent has not applied it yet; a new answer replaces it.');
    fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Answer again') as HTMLElement);
    expect(c.querySelector('main textarea')).not.toBeNull();
    expect(c.querySelector('[data-pick="na"]')).not.toBeNull();
  });
});
