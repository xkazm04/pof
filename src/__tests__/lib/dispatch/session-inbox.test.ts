/**
 * What a session thought leaves in the inbox, and what an item nobody answered does: supersede, expiry, the failed ack,
 * rows from before `worker` existed, and the restart scan. In-memory stores at fixed instants; no recipe in the game.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/dispatch/recipes', () => ({
  defaultRecipe: () => null,
  gameRecipe: () => null,
  saveGameRecipe: () => ({ ok: true, data: { path: 'x' } }),
}));

import {
  cancelThought, createThought, getThought, patchThought, resumeSessionThought, reviewThought, setRecipe, submitPart, thoughtProgress,
} from '@/lib/dispatch/thoughtStore';
import { canTellSessionAgain } from '@/lib/dispatch/thoughtPending';
import { markInterruptedThoughts, setRunnerDeps, startThought } from '@/lib/dispatch/runner';
import { ensureStatusTables, type ThoughtRow } from '@/lib/game-status/statusDb';
import { ackInbox, expireInbox, INBOX_TTL_MS, listInbox, recordOwnerAction, setMeta, SUPERSEDED_NOTE } from '@/lib/game-status/writes';

const G = 'lanternfall';
const T0 = new Date('2026-12-19T10:00:00.000Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const late = new Date(T0.getTime() + INBOX_TTL_MS + 3_600_000);

let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); ensureStatusTables(db); });
afterEach(() => { db.close(); });

const o = (min: number) => ({ db, now: at(min) });
function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
const send = (worker?: 'poof', min = 0) =>
  must(createThought(G, { kind: 'quest', text: 'A heist on the lantern market', ...(worker ? { worker } : {}) }, o(min))).thought;
const items = (state?: string) => listInbox(G, state, { db });

describe('the inbox of a session thought', () => {
  it('a `poof` thought leaves nothing in it, and cancelling one says nothing either', () => {
    const t = send('poof');
    expect(t.worker).toBe('poof');
    must(cancelThought(G, t.id, o(1)));
    expect(items()).toEqual([]);
  });

  it('a newer item replaces only the pending one of the same thought; decision clicks are untouched', () => {
    must(setMeta(G, { pitch: 'x' }, o(0)));
    must(recordOwnerAction(G, { kind: 'answer', dimension: 'vision.pitch', value: 'Heists' }, o(0)));
    const a = send();
    send();
    must(cancelThought(G, a.id, o(2)));
    must(recordOwnerAction(G, { kind: 'answer', dimension: 'vision.pitch', value: 'Neon heists' }, o(3)));
    expect(items('pending').map((i) => i.kind).sort()).toEqual(['answer', 'thought', 'thought']);
    const replaced = items('failed').filter((i) => i.kind === 'thought');
    expect(replaced.map((i) => i.settled_note)).toEqual([SUPERSEDED_NOTE]);
  });

  it('expired unread: the thought is interrupted so the owner can resume it', () => {
    const t = send();
    must(expireInbox(late, { db }));
    expect(getThought(G, t.id, { db })).toMatchObject({ state: 'interrupted', reason: 'No session read it within 7 days' });
    expect(items('expired')).toHaveLength(1);
  });

  it('expired after an agent acted on the thought: it stays as it is', () => {
    const t = send();
    must(thoughtProgress(G, { thoughtId: t.id, note: 'reading the game' }, o(5)));
    must(expireInbox(late, { db }));
    expect(getThought(G, t.id, { db })?.state).toBe('running');
  });

  it('an `applied` ack leaves the thought alone; a `failed` one stops the thought and its part', () => {
    const a = send();
    const b = send();
    const [ia, ib] = items('pending');
    must(ackInbox(G, { id: ia.id, state: 'applied' }, o(1)));
    must(ackInbox(G, { id: ib.id, state: 'failed', note: 'no editor here' }, o(1)));
    expect(getThought(G, a.id, { db })?.state).toBe('running');
    expect(getThought(G, b.id, { db })).toMatchObject({ state: 'stuck', parts: [{ state: 'stuck' }] });
  });
});

describe('telling a session again', () => {
  const row = (id: string) => db.prepare('SELECT * FROM gs_thoughts WHERE id = ?').get(id) as ThoughtRow;
  const read = (min: number) => must(ackInbox(G, { id: items('pending')[0].id, state: 'applied' }, o(min)));

  it('is offered only when nothing is pending, and keeps a sent-back part and its note', () => {
    const t = send();
    // The game has no recipe, so part 0 is the fit: it is handed in only once a recipe is stored.
    must(setRecipe(G, { thoughtId: t.id, recipe: { format: 'pof.recipe/1', kind: 'quest', title: 'Q', room: 'story', parts: [{ id: 'beats', title: 'Beats', gate: 'review', produces: [{ id: 'outline', label: 'Outline', type: 'text' }] }], apply: { gates: [] } } }, o(1)));
    must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [{ id: 'recipe', label: 'Recipe for this game', type: 'text', text: 'x' }] }, o(1)));
    expect(canTellSessionAgain(db, row(t.id))).toBe(false); // in review
    must(reviewThought(G, t.id, { action: 'send-back', partIndex: 0, note: 'shorter' }, o(2)));
    expect(canTellSessionAgain(db, row(t.id))).toBe(false);
    expect(resumeSessionThought(G, t.id, o(3))).toMatchObject({ ok: false, status: 409, error: 'your session has not read the last message yet' });
    read(4);
    expect(canTellSessionAgain(db, row(t.id))).toBe(true);
    const again = must(resumeSessionThought(G, t.id, o(5))).thought;
    expect(again).toMatchObject({ state: 'running', parts: [{ state: 'sent-back', note: 'shorter' }] });
    expect(items('pending')).toHaveLength(1);
  });

  it('a `resumed` item nobody reads interrupts the thought', () => {
    const t = send();
    read(1);
    must(resumeSessionThought(G, t.id, o(2)));
    must(expireInbox(late, { db }));
    expect(getThought(G, t.id, { db })?.state).toBe('interrupted');
  });

  it('a `poof` thought is never offered it', () => {
    const t = send('poof');
    expect(canTellSessionAgain(db, row(t.id))).toBe(false);
    expect(resumeSessionThought(G, t.id, o(1))).toMatchObject({ ok: false, status: 409 });
  });
});

describe('rows and restarts', () => {
  it('a row from before `worker` reads as `poof`', () => {
    const old = new Database(':memory:');
    old.exec(`CREATE TABLE gs_thoughts (game_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, title TEXT NOT NULL,
      room TEXT NOT NULL, state TEXT NOT NULL, part_index INTEGER NOT NULL, reason TEXT, branch TEXT, work_run_id TEXT NOT NULL,
      fitting INTEGER NOT NULL, recipe_json TEXT, session_id TEXT, worktree TEXT, turns INTEGER NOT NULL, created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL, ended_at TEXT, PRIMARY KEY (game_id, id))`);
    old.prepare(`INSERT INTO gs_thoughts VALUES (?, 't-0123abcd', 'quest', 'old', 'old', 'story', 'running', 0, NULL, NULL, 'w-1', 1, NULL, NULL, NULL, 0, ?, ?, NULL)`)
      .run(G, T0.toISOString(), T0.toISOString());
    ensureStatusTables(old);
    expect(getThought(G, 't-0123abcd', { db: old })?.worker).toBe('poof');
    old.close();
  });

  it('the restart scan and the run door leave a session thought alone', () => {
    const session = send();
    const poof = send('poof');
    const restore = setRunnerDeps({
      listGameIds: () => [G],
      listLiveThoughts: () => [getThought(G, session.id, { db })!, getThought(G, poof.id, { db })!],
      getThought: (g, id) => getThought(g, id, { db }),
      patchThought: (g, id, p) => patchThought(g, id, p, { db }),
      startExecution: () => { throw new Error('a test never starts a session'); },
    });
    try {
      expect(startThought(G, session.id)).toMatchObject({ ok: false, error: expect.stringContaining('your own session') });
      expect(markInterruptedThoughts()).toBe(1);
    } finally { restore(); }
    expect(getThought(G, session.id, { db })?.state).toBe('running');
    expect(getThought(G, poof.id, { db })?.state).toBe('interrupted');
  });
});
