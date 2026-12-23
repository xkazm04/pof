/**
 * A decision that does not read as proven says why in the Hall, and an ordinary draft gains no such block.
 */
import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DecisionMatter } from '@/components/floor/hall/DecisionMatter';
import { buildDocket } from '@/components/floor/hall/docket';
import { newDraft } from '@/components/floor/hall/reply';
import type { MatterProps } from '@/components/floor/hall/parts';
import { floorFixture } from '@/lib/floor/fixtures';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, setMeta, writeDecision } from '@/lib/game-status/writes';

afterEach(cleanup);

const x = floorFixture('rtai');
const d = buildDocket(x.hall, x.l0);
const WHY = 'The check "Style check" fails.';

function show(unproven?: string[]) {
  const found = d.entries.find((y) => y.kind === 'decision' && !y.exploration);
  if (!found?.decision) throw new Error('fixture decision missing');
  const e = { ...found, decision: { ...found.decision, state: 'proposed' as const, settled: false, proposal: 'Riso print', ...(unproven ? { unproven } : {}) } };
  const none = () => {};
  const p = { e, d, q: newDraft(e), update: none, media: (s: string) => s, art: (s: string) => s, jump: none, record: none } as unknown as MatterProps;
  render(<DecisionMatter {...p} />);
}

it('says why a decision is not proven', () => {
  show([WHY]);
  expect(screen.getByText('Not proven')).toBeTruthy();
  expect(screen.getByText(WHY)).toBeTruthy();
});

it('adds nothing to an ordinary draft', () => {
  show();
  expect(screen.queryByText('Not proven')).toBeNull();
});

it('gets no reason for an open or drafted decision unless a check of it fails', () => {
  const db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta('gtai', { pitch: 'A robot city' }, { db }).ok).toBe(true);
  const why = () => buildSnapshot('gtai', new Date(), { db })?.dimensions['look.art']?.unproven;
  expect(why()).toBeUndefined();
  expect(writeDecision('gtai', { dimension: 'look.art', action: 'propose', proposal: 'Riso print', by: 'agent' }, { db }).ok).toBe(true);
  expect(why()).toBeUndefined();
  expect(addEvidence('gtai', { dimension: 'look.art', name: 'Style check', passed: false }, { db }).ok).toBe(true);
  expect(why()).toEqual([WHY]);
  db.close();
});
