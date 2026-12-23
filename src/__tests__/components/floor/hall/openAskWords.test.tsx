/** An ask with nothing to choose between is headed as the question it is, drawn from what the reader really sends. */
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
import { openProblem, setMeta } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const G = 'gtai';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { cleanup(); db.close(); });

function ask(id: string, choices: { label: string; then: string }[]) {
  expect(openProblem(G, {
    id, kind: 'question', dimension: 'look.art', severity: 'attention', title: `Title of ${id}`,
    action: { who: 'you', what: `What is asked in ${id}?`, needsHuman: true, choices },
  }, { db, now: NOW }).ok).toBe(true);
}

function entry(id: string) {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  const d = buildDocket({ ...floorFixture('rtai').hall, operations: buildOperations(g.data).operations }, null);
  const e = d.byId.get(`${G}:problem:${id}`);
  if (!e) throw new Error('no ask');
  return { d, e };
}

it('an open ask without choices is a question: its badge word and its heading say so', () => {
  ask('p-open', []);
  const { d, e } = entry('p-open');
  expect(e.state).toBe('Question');
  expect(e.bucket).toBe('Questions to answer');
  const props = { e, d, q: newDraft(e), art: (k: string) => k, media: (p: string) => p, jump: () => {}, pick: () => {} } as unknown as MatterProps;
  const { container } = render(<OperationMatter {...props} />);
  expect(container.querySelector('h2')?.textContent).toBe('What is asked in p-open?');
  expect(container.textContent).not.toContain('Conflict');
});

it('an ask with choices keeps its wording', () => {
  ask('p-two', [{ label: 'Riso', then: 'riso stays' }, { label: 'Painterly', then: 'repaint' }]);
  const { e } = entry('p-two');
  expect(e.state).toBe('Conflict');
  expect(e.bucket).toBe('Conflicting answers');
});
