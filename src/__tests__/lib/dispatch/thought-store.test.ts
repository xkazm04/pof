/**
 * The thoughts store (`src/lib/dispatch/thoughtStore.ts`): create (thought + parts + linked Daily run entry, one
 * transaction), the agent ops (`submitPart`, `thoughtProgress`, `setRecipe`), the owner's review (approve, send back,
 * pick), cancel, the runner's `patchThought`, and the snapshot's `thoughts`. Every refusal leaves the DB unchanged.
 * Each test runs on its own in-memory store (`opts.db`) at fixed instants; `recipes.ts` is a test double.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseStatusSnapshot, THOUGHT_MAX, THOUGHT_WINDOW_MS, type Recipe, type ThoughtItem, type ThoughtKind,
} from '@pof-std/contracts';

const recipes = vi.hoisted(() => ({
  game: new Map<string, unknown>(),
  saved: [] as unknown[],
  saveError: null as string | null,
}));
vi.mock('@/lib/dispatch/recipes', () => ({
  defaultRecipe: () => null,
  gameRecipe: (_g: string, kind: ThoughtKind) => recipes.game.get(kind) ?? null,
  saveGameRecipe: (_g: string, r: unknown) => {
    if (recipes.saveError) return { ok: false, error: recipes.saveError };
    recipes.saved.push(r);
    return { ok: true, data: { path: 'poof/recipes/x.json' } };
  },
}));

import {
  cancelThought, createThought, getRunState, getThought, listLiveThoughts, partBudget, patchThought, readThoughts,
  reviewThought, setRecipe, submitPart, thoughtProgress, titleOf,
} from '@/lib/dispatch/thoughtStore';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setMeta } from '@/lib/game-status/writes';
import { ensureStatusTables } from '@/lib/game-status/statusDb';

const G = 'lanternfall';
const T0 = new Date('2026-12-19T10:00:00.000Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);

let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  recipes.game.clear();
  recipes.saved = [];
  recipes.saveError = null;
});
afterEach(() => { db.close(); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
const o = (min: number) => ({ db, now: at(min) });

const CHARACTER: Recipe = {
  format: 'pof.recipe/1', kind: 'character', title: 'A new character', room: 'characters',
  parts: [
    { id: 'concept', title: 'Lore, voice, art concept', gate: 'review', produces: [
      { id: 'lore', label: 'Lore', type: 'text' },
      { id: 'art', label: 'Art concept', type: 'image', pick: 3 },
    ] },
    { id: 'rig', title: 'Rig and animations', gate: 'auto', budgetTurns: 12, produces: [{ id: 'anims', label: 'Animation set', type: 'file' }] },
    { id: 'wire', title: 'In the game', gate: 'review', produces: [{ id: 'code', label: 'Code', type: 'file' }] },
  ],
  apply: { gates: ['npm test'] },
};

const lore: ThoughtItem = { id: 'lore', label: 'Lore', type: 'text', text: 'A turncoat knight.' };
const art: ThoughtItem = { id: 'art', label: 'Art concept', type: 'image', text: 'Three looks', explorationId: 'ex-1' };

/** Everything a refusal must leave as it was. */
const dump = () => JSON.stringify(['gs_thoughts', 'gs_thought_parts', 'gs_work', 'gs_history']
  .map((t) => db.prepare(`SELECT * FROM ${t}`).all()));
const history = (kind: string) => db.prepare('SELECT * FROM gs_history WHERE kind = ? ORDER BY id').all(kind) as { what: string; who: string }[];

function sendCharacter(min = 0) {
  recipes.game.set('character', CHARACTER);
  return must(createThought(G, { kind: 'character', text: 'A knight who betrays the king in the second act and regrets it' }, o(min))).thought;
}

describe('createThought', () => {
  it('writes the thought, its parts from the game recipe and a linked Daily run entry; the snapshot shows both', () => {
    must(setMeta(G, { pitch: 'A lantern-lit mystery' }, o(0)));
    const t = sendCharacter(1);
    expect(t.id).toMatch(/^t-[0-9a-f]{8}$/);
    expect(t).toMatchObject({ kind: 'character', state: 'running', partIndex: 0, room: 'characters', title: 'A knight who betrays the king in the...' });
    expect(t.parts.map((p) => [p.id, p.state, p.gate])).toEqual([['concept', 'running', 'review'], ['rig', 'todo', 'auto'], ['wire', 'todo', 'review']]);
    expect(history('thought-sent').map((h) => h.what)).toEqual(['Thought sent: A knight who betrays the king in the...']);
    expect(history('work-logged')).toHaveLength(0);

    const snap = buildSnapshot(G, at(2), { db });
    expect(parseStatusSnapshot(snap).ok).toBe(true);
    expect(snap?.thoughts?.map((x) => x.id)).toEqual([t.id]);
    const run = snap?.work?.find((w) => w.id === t.workRunId);
    expect(run).toMatchObject({ thoughtId: t.id, state: 'running', room: 'characters', by: 'you' });
    expect(getRunState(G, t.id, { db })).toEqual({ recipe: CHARACTER, turns: 0 });
    expect(partBudget(G, t.id, { db })).toBe(40);
  });

  it('with no game recipe the thought is a fit: one part 0 "Fit the recipe"; the kind picks the room', () => {
    const t = must(createThought(G, { kind: 'quest', text: 'A heist on the lantern market' }, o(0))).thought;
    expect(t.room).toBe('story');
    expect(t.parts).toEqual([expect.objectContaining({ index: 0, id: 'fit', title: 'Fit the recipe', gate: 'review', state: 'running', items: [] })]);
    expect(getRunState(G, t.id, { db })?.recipe).toBeNull();
  });

  it('refuses a malformed body and changes nothing', () => {
    const before = dump();
    const r = createThought(G, { kind: 'weather' as ThoughtKind, text: '' }, o(0));
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(dump()).toBe(before);
  });

  it('titles are the first eight words', () => {
    expect(titleOf('  one two three  ')).toBe('one two three');
    expect(titleOf('a b c d e f g h i j')).toBe('a b c d e f g h...');
  });
});

describe('submitPart', () => {
  it('a review part goes to review everywhere', () => {
    const t = sendCharacter();
    const r = must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, art], title: 'Sir Aldric, the turncoat knight' }, o(5)));
    expect(r.next).toBe('wait');
    expect(r.thought).toMatchObject({ state: 'review', title: 'Sir Aldric, the turncoat knight' });
    expect(r.thought.parts[0]).toMatchObject({ state: 'review', items: [lore, art] });
    const run = buildSnapshot(G, at(6), { db })?.work?.[0];
    expect(run).toMatchObject({ state: 'paused', note: 'Waiting for your review: Lore, voice, art concept' });
    expect(history('thought-part').map((h) => h.what)).toEqual(['Part ready for your review: Lore, Art concept (Sir Aldric, the turncoat knight)']);
  });

  it('an auto part is approved and the next part runs; turns reset', () => {
    const t = sendCharacter();
    must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, art] }, o(1)));
    must(reviewThought(G, t.id, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'v2' }, o(2)));
    must(reviewThought(G, t.id, { action: 'approve', partIndex: 0 }, o(3)));
    expect(partBudget(G, t.id, { db })).toBe(12);
    must(patchThought(G, t.id, { turns: 7 }, o(4)));
    const r = must(submitPart(G, { thoughtId: t.id, partIndex: 1, items: [{ id: 'anims', label: 'Animation set', type: 'file', files: ['anim/walk.tres'] }] }, o(5)));
    expect(r.next).toBe('continue');
    expect(r.thought).toMatchObject({ state: 'running', partIndex: 2 });
    expect(r.thought.parts.map((p) => p.state)).toEqual(['approved', 'approved', 'running']);
    expect(getRunState(G, t.id, { db })?.turns).toBe(0);
  });

  describe("from a run of Poof's that outlived a restart", () => {
    const anims: ThoughtItem = { id: 'anims', label: 'Animation set', type: 'file' };
    /** On the auto part; Poof restarted, and the session it had started goes on. */
    function interrupted() {
      recipes.game.set('character', CHARACTER);
      const t = must(createThought(G, { kind: 'character', text: 'A knight', worker: 'poof' }, o(0))).thought;
      must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, art] }, o(1)));
      must(reviewThought(G, t.id, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'v2' }, o(2)));
      must(reviewThought(G, t.id, { action: 'approve', partIndex: 0 }, o(3)));
      must(patchThought(G, t.id, { state: 'interrupted', reason: 'Poof restarted while this thought ran' }, o(4)));
      return t;
    }

    it('an auto part is kept, and the thought still waits for Resume: no run is there to go on', () => {
      const t = interrupted();
      const r = must(submitPart(G, { thoughtId: t.id, partIndex: 1, items: [anims] }, o(5)));
      expect(r.next).toBe('wait');
      expect(r.thought).toMatchObject({ state: 'interrupted', partIndex: 2, reason: 'Poof restarted while this thought ran' });
      expect(r.thought.parts.map((p) => p.state)).toEqual(['approved', 'approved', 'running']);
      expect(history('thought-part').at(-1)?.what).toBe('Part done: Rig and animations, next In the game when you press Resume (A knight)');
      expect(buildSnapshot(G, at(6), { db })?.work?.[0]).toMatchObject({ state: 'paused' });
    });

    it('a review part goes to the owner, and the old reason goes', () => {
      const t = interrupted();
      must(submitPart(G, { thoughtId: t.id, partIndex: 1, items: [anims] }, o(5)));
      const r = must(submitPart(G, { thoughtId: t.id, partIndex: 2, items: [{ id: 'code', label: 'Code', type: 'file' }] }, o(6)));
      expect(r.thought.state).toBe('review');
      expect(r.thought.reason).toBeUndefined();
    });
  });

  it('refuses unknown, missing or mistyped items, the wrong part, and a part under review; nothing changes', () => {
    const t = sendCharacter();
    const before = dump();
    const unknown = submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, { ...art, id: 'portrait' }] }, o(1));
    expect(unknown).toMatchObject({ ok: false, status: 400 });
    expect(!unknown.ok && unknown.error).toMatch(/exactly the part's: lore, art; unknown portrait; missing art/);
    expect(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, { ...art, type: 'text' }] }, o(1))).toMatchObject({ ok: false, status: 400 });
    // A pick is the owner's click: an item that arrives already picked would be approved without one.
    const picked = submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, { ...art, picked: 'v1' }] }, o(1));
    expect(picked).toMatchObject({ ok: false, status: 400, error: expect.stringContaining('only the owner picks') });
    expect(submitPart(G, { thoughtId: t.id, partIndex: 1, items: [lore] }, o(1))).toMatchObject({ ok: false, status: 409 });
    expect(submitPart(G, { thoughtId: 't-00000000', partIndex: 0, items: [lore] }, o(1))).toMatchObject({ ok: false, status: 404 });
    expect(dump()).toBe(before);
    must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, art] }, o(2)));
    expect(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, art] }, o(3))).toMatchObject({ ok: false, status: 409 });
  });
});

describe('reviewThought', () => {
  function inReview() {
    const t = sendCharacter();
    must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, art] }, o(1)));
    return t;
  }

  it('pick stores the variant and waits; approve needs every pick first', () => {
    const t = inReview();
    expect(reviewThought(G, t.id, { action: 'approve', partIndex: 0 }, o(2))).toMatchObject({ ok: false, status: 409 });
    const r = must(reviewThought(G, t.id, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'v3' }, o(2)));
    expect(r.next).toBe('wait');
    expect(r.thought.parts[0].items[1].picked).toBe('v3');
    expect(r.thought.state).toBe('review');
    expect(reviewThought(G, t.id, { action: 'pick', partIndex: 0, itemId: 'lore', variantId: 'v1' }, o(3))).toMatchObject({ ok: false, status: 409 });
  });

  it('a pick item carries its own variants: only one of them can be picked; a pick with neither variants nor an exploration is refused', () => {
    const t = sendCharacter();
    const { explorationId: _ex, ...bare } = art;
    void _ex;
    const noVariants = submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, bare] }, o(1));
    expect(noVariants).toMatchObject({ ok: false, status: 400 });
    if (!noVariants.ok) expect(noVariants.error).toContain('give them variants');
    const own: ThoughtItem = { ...bare, variants: [{ id: 'a', label: 'Rusted' }, { id: 'b', label: 'Gilded', image: { path: 'art/b.png' } }] };
    must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, own] }, o(2)));
    expect(reviewThought(G, t.id, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'zzz' }, o(3))).toMatchObject({ ok: false, status: 400 });
    const r = must(reviewThought(G, t.id, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'b' }, o(3)));
    expect(r.thought.parts[0].items[1].picked).toBe('b');
    expect(must(reviewThought(G, t.id, { action: 'approve', partIndex: 0 }, o(4))).next).toBe('continue');
  });

  it('approve moves to the next part (continue) and the last approval to applying (apply)', () => {
    const t = inReview();
    must(reviewThought(G, t.id, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'v1' }, o(2)));
    const a = must(reviewThought(G, t.id, { action: 'approve', partIndex: 0 }, o(3)));
    expect(a.next).toBe('continue');
    expect(a.thought).toMatchObject({ state: 'running', partIndex: 1 });
    expect(history('thought-reviewed').at(-1)?.what).toBe('You approved Lore, voice, art concept: A knight who betrays the king in the...');
    must(submitPart(G, { thoughtId: t.id, partIndex: 1, items: [{ id: 'anims', label: 'Animation set', type: 'file' }] }, o(4)));
    must(submitPart(G, { thoughtId: t.id, partIndex: 2, items: [{ id: 'code', label: 'Code', type: 'file' }] }, o(5)));
    const last = must(reviewThought(G, t.id, { action: 'approve', partIndex: 2 }, o(6)));
    expect(last.next).toBe('apply');
    expect(last.thought.state).toBe('applying');
    const done = must(patchThought(G, t.id, { state: 'done', branch: `thought/${t.id}` }, o(7)));
    expect(done.thought).toMatchObject({ state: 'done', branch: `thought/${t.id}`, endedAt: at(7).toISOString() });
    expect(history('thought-ended').map((h) => h.what)).toEqual([`Thought merged: ${t.title}`]);
    expect(buildSnapshot(G, at(8), { db })?.work?.[0]).toMatchObject({ state: 'done' });
    expect(listLiveThoughts(G, { db })).toEqual([]);
  });

  it('send-back stores the note and the part reruns (continue)', () => {
    const t = inReview();
    must(patchThought(G, t.id, { turns: 9 }, o(1)));
    const r = must(reviewThought(G, t.id, { action: 'send-back', partIndex: 0, note: 'Make him older' }, o(2)));
    expect(r.next).toBe('continue');
    expect(r.thought).toMatchObject({ state: 'running', partIndex: 0 });
    expect(r.thought.parts[0]).toMatchObject({ state: 'sent-back', note: 'Make him older' });
    expect(getRunState(G, t.id, { db })?.turns).toBe(0);
    // The rerun submits again from sent-back.
    expect(must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [lore, art] }, o(3))).thought.state).toBe('review');
  });

  it('a missing note is a 400, the wrong part a 409, a part not in review a 409; nothing changes', () => {
    const t = inReview();
    const before = dump();
    expect(reviewThought(G, t.id, { action: 'send-back', partIndex: 0 }, o(2))).toMatchObject({ ok: false, status: 400 });
    expect(reviewThought(G, t.id, { action: 'approve', partIndex: 1 }, o(2))).toMatchObject({ ok: false, status: 409 });
    expect(reviewThought(G, 't-00000000', { action: 'approve', partIndex: 0 }, o(2))).toMatchObject({ ok: false, status: 404 });
    expect(dump()).toBe(before);
    const fresh = sendCharacter(3);
    const before2 = dump();
    expect(reviewThought(G, fresh.id, { action: 'approve', partIndex: 0 }, o(4))).toMatchObject({ ok: false, status: 409 });
    expect(dump()).toBe(before2);
  });
});

describe('the fit flow', () => {
  const fitted: Recipe = { ...CHARACTER, kind: 'quest', title: 'A quest here', room: 'story' };
  const recipeItem: ThoughtItem = { id: 'recipe', label: 'Recipe for this game', type: 'text', text: '1. Beats 2. Wire' };

  it('setRecipe, then approving part 0 saves the recipe and appends its parts', () => {
    const t = must(createThought(G, { kind: 'quest', text: 'A heist' }, o(0))).thought;
    expect(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [recipeItem] }, o(1))).toMatchObject({ ok: false, status: 409 });
    expect(setRecipe(G, { thoughtId: t.id, recipe: CHARACTER }, o(1))).toMatchObject({ ok: false, status: 400 });
    must(setRecipe(G, { thoughtId: t.id, recipe: fitted }, o(2)));
    expect(getRunState(G, t.id, { db })?.recipe).toEqual(fitted);
    must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [recipeItem] }, o(3)));
    const r = must(reviewThought(G, t.id, { action: 'approve', partIndex: 0 }, o(4)));
    expect(recipes.saved).toEqual([fitted]);
    expect(r.next).toBe('continue');
    expect(r.thought.parts.map((p) => [p.index, p.id, p.state])).toEqual([[0, 'fit', 'approved'], [1, 'concept', 'running'], [2, 'rig', 'todo'], [3, 'wire', 'todo']]);
    expect(r.thought.partIndex).toBe(1);
    // Part 1 of a fit follows the fitted recipe's part 0.
    expect(submitPart(G, { thoughtId: t.id, partIndex: 1, items: [lore, art] }, o(5))).toMatchObject({ ok: true });
  });

  it('a recipe that cannot be saved refuses the approval and changes nothing', () => {
    const t = must(createThought(G, { kind: 'quest', text: 'A heist' }, o(0))).thought;
    must(setRecipe(G, { thoughtId: t.id, recipe: fitted }, o(1)));
    must(submitPart(G, { thoughtId: t.id, partIndex: 0, items: [recipeItem] }, o(2)));
    recipes.saveError = 'recipes are not built yet';
    const before = dump();
    const r = reviewThought(G, t.id, { action: 'approve', partIndex: 0 }, o(3));
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toMatch(/recipes are not built yet/);
    expect(dump()).toBe(before);
  });

  it('setRecipe is refused on a thought that already follows the game recipe', () => {
    const t = sendCharacter();
    expect(setRecipe(G, { thoughtId: t.id, recipe: CHARACTER }, o(1))).toMatchObject({ ok: false, status: 409 });
  });
});

describe('progress, cancel and the runner patch', () => {
  it('thoughtProgress mirrors a note onto the Daily run entry without a history line', () => {
    const t = sendCharacter();
    const lines = db.prepare('SELECT count(*) AS n FROM gs_history').get() as { n: number };
    must(thoughtProgress(G, { thoughtId: t.id, note: 'Drafting the lore' }, o(1)));
    expect(buildSnapshot(G, at(2), { db })?.work?.[0]).toMatchObject({ note: 'Drafting the lore', state: 'running' });
    expect(db.prepare('SELECT count(*) AS n FROM gs_history').get()).toEqual(lines);
  });

  it('cancel ends the thought and fails its run; an ended thought refuses every move', () => {
    const t = sendCharacter();
    const c = must(cancelThought(G, t.id, o(1)));
    expect(c.thought).toMatchObject({ state: 'cancelled', endedAt: at(1).toISOString() });
    expect(buildSnapshot(G, at(2), { db })?.work?.[0]).toMatchObject({ state: 'failed', note: 'Cancelled by you' });
    const before = dump();
    expect(cancelThought(G, t.id, o(2))).toMatchObject({ ok: false, status: 409 });
    expect(thoughtProgress(G, { thoughtId: t.id, note: 'x' }, o(2))).toMatchObject({ ok: false, status: 409 });
    expect(patchThought(G, t.id, { state: 'running' }, o(2))).toMatchObject({ ok: false, status: 409 });
    expect(dump()).toBe(before);
  });

  it('keeps the process of the live session until it is cleared, also in a store made before the columns existed', () => {
    const t = sendCharacter();
    db.exec('ALTER TABLE gs_thoughts DROP COLUMN pid; ALTER TABLE gs_thoughts DROP COLUMN pid_started_at');
    ensureStatusTables(db);
    must(patchThought(G, t.id, { process: { pid: 4242, startedAt: 1000 } }, o(1)));
    must(patchThought(G, t.id, { turns: 1 }, o(2)));
    expect(getRunState(G, t.id, { db })?.process).toEqual({ pid: 4242, startedAt: 1000 });
    must(patchThought(G, t.id, { process: null }, o(3)));
    expect(getRunState(G, t.id, { db })).not.toHaveProperty('process');
  });

  it('patchThought stores the run state, writes a line on a state change and pauses the run when stuck', () => {
    const t = sendCharacter();
    must(patchThought(G, t.id, { sessionId: 's-1', worktree: '/tmp/wt', turns: 3 }, o(1)));
    expect(getRunState(G, t.id, { db })).toEqual({ recipe: CHARACTER, sessionId: 's-1', worktree: '/tmp/wt', turns: 3 });
    must(patchThought(G, t.id, { sessionId: null }, o(1)));
    expect(getRunState(G, t.id, { db })).not.toHaveProperty('sessionId');
    const s = must(patchThought(G, t.id, { state: 'stuck', reason: 'ran out of turns', partState: 'stuck' }, o(2)));
    expect(s.thought).toMatchObject({ state: 'stuck', reason: 'ran out of turns' });
    expect(s.thought.parts[0].state).toBe('stuck');
    expect(history('thought-part').at(-1)).toMatchObject({ who: 'Poof', what: `Thought stuck, it needs you: ${t.title} (ran out of turns)` });
    expect(buildSnapshot(G, at(3), { db })?.work?.[0]).toMatchObject({ state: 'paused' });
    const back = must(patchThought(G, t.id, { state: 'running', reason: null, partState: 'running' }, o(4)));
    expect(back.thought.reason).toBeUndefined();
  });
});

describe('the snapshot list', () => {
  it('omitted when none; live thoughts always, ended ones within the window; newest first; at most THOUGHT_MAX', () => {
    must(setMeta(G, { pitch: 'x' }, o(0)));
    expect(buildSnapshot(G, at(1), { db })?.thoughts).toBeUndefined();
    expect(readThoughts(G, at(1), { db })).toBeUndefined();
    const old = sendCharacter(2);
    must(cancelThought(G, old.id, o(3)));
    const live = sendCharacter(4);
    expect(readThoughts(G, at(5), { db })?.map((t) => t.id)).toEqual([live.id, old.id]);
    const later = new Date(at(3).getTime() + THOUGHT_WINDOW_MS + 60_000);
    expect(readThoughts(G, later, { db })?.map((t) => t.id)).toEqual([live.id]);
    for (let i = 0; i < THOUGHT_MAX + 2; i++) sendCharacter(10 + i);
    const snap = buildSnapshot(G, at(100), { db });
    expect(snap?.thoughts).toHaveLength(THOUGHT_MAX);
    expect(parseStatusSnapshot(snap).ok).toBe(true);
    expect(getThought(G, live.id, { db })?.id).toBe(live.id);
  });
});
