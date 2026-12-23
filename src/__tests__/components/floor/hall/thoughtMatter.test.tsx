/**
 * A thought's matter drawn from what `buildOperations` really returns (a seeded database), not from the prototype
 * fixture: parts come beside the recipe, and a first-of-its-kind thought has no recipe at all.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { OperationMatter } from '@/components/floor/hall/OperationMatter';
import { buildDocket } from '@/components/floor/hall/docket';
import { newDraft } from '@/components/floor/hall/reply';
import type { MatterProps } from '@/components/floor/hall/parts';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const AT = NOW.toISOString();
const G = 'gtai';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { cleanup(); db.close(); });

function thought(id: string, state: string, reason: string | null, recipe: object | null, parts: [string, string, string][]) {
  db.prepare(`INSERT INTO gs_thoughts (game_id, id, kind, text, title, room, state, part_index, reason, branch, work_run_id, fitting, recipe_json, session_id, worktree, turns, created_at, updated_at, ended_at)
    VALUES (?, ?, 'mission', 'text', 'A rooftop chase', 'quests', ?, 0, ?, NULL, '', 0, ?, NULL, NULL, 0, ?, ?, NULL)`)
    .run(G, id, state, reason, recipe ? JSON.stringify(recipe) : null, AT, AT);
  const put = db.prepare(`INSERT INTO gs_thought_parts (game_id, thought_id, idx, part_id, title, gate, state, items_json, note, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, '[]', NULL, ?)`);
  parts.forEach(([title, gate, st], i) => put.run(G, id, i, `part-${i}`, title, gate, st, AT));
}

function drawn(id: string): string {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  const d = buildDocket({ ...floorFixture('rtai').hall, operations: buildOperations(g.data).operations }, null);
  const e = d.byId.get(`${G}:thought:${id}`);
  if (!e) throw new Error('no thought');
  const props = { e, d, q: newDraft(e), art: (k: string) => k, media: (p: string) => p, jump: () => {}, pick: () => {} } as unknown as MatterProps;
  cleanup();
  return render(<OperationMatter {...props} />).container.textContent ?? '';
}

it('draws the parts without a recipe and says which part waits for the owner', () => {
  thought('t-00000001', 'review', null, null, [['Concept', 'review', 'approved'], ['Package', 'review', 'review'], ['Rows', 'auto', 'todo']]);
  const text = drawn('t-00000001');
  expect(text).toContain('Concept · Approved');
  expect(text).not.toContain('Approved · you approve it');
  expect(text).toContain('Package · Waits for you · you approve it');
  expect(text).toContain('Rows · Not started · goes on by itself');
  expect(text).toContain('The part "Package" waits for your approval.');
});

it('draws the parts beside a recipe', () => {
  thought('t-00000002', 'running', null, { title: 'A new character', summary: 'From idea to cast member.' }, [['Concept', 'review', 'running']]);
  const text = drawn('t-00000002');
  expect(text).toContain('A new character');
  expect(text).toContain('Concept · Being made · you approve it');
});

it('shows why a thought failed or was cancelled, and nothing when no reason was stored', () => {
  thought('t-00000003', 'failed', 'The build broke twice', null, [['Concept', 'review', 'review']]);
  thought('t-00000004', 'cancelled', null, null, []);
  const failed = drawn('t-00000003');
  expect(failed).toContain('Why it failed');
  expect(failed).toContain('The build broke twice');
  expect(failed).toContain('Concept · Not finished');
  expect(drawn('t-00000004')).not.toContain('Why it');
});
