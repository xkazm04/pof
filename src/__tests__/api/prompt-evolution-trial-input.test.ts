/** An A/B verdict decides which prompt every later run gets, so a trial is only booked on an arm that exists. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';

const testDb = new Database(':memory:');
vi.mock('@/lib/db', () => ({ getDb: () => testDb }));

import { createVariant, startABTest, getAllTests } from '@/lib/prompt-evolution/engine';
import { POST } from '@/app/api/prompt-evolution/route';
import type { SubModuleId } from '@/types/modules';

const MOD = 'arpg-combat' as SubModuleId;
const ITEM = 'ac-1';
const post = (body: unknown) => POST(new Request('http://test/api/prompt-evolution', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}) as never);

beforeEach(() => {
  testDb.exec('DROP TABLE IF EXISTS prompt_variants');
  testDb.exec('DROP TABLE IF EXISTS prompt_ab_tests');
});

function pair() {
  return {
    a: createVariant(MOD, ITEM, 'Implement a melee attack for the character.'),
    b: createVariant(MOD, ITEM, 'Add a melee combo with verification steps.'),
  };
}
const start = (variantId: string, testId: string) =>
  post({ action: 'start-ab-test', moduleId: MOD, checklistItemId: ITEM, variantId, testId });

describe('record-trial', () => {
  it('refuses a slot that is neither A nor B instead of booking it on B', async () => {
    const { a, b } = pair();
    const test = startABTest(MOD, ITEM, a.id, b.id);
    if (!test.ok) throw new Error(test.error);
    const res = await post({ action: 'record-trial', testId: test.data.id, variantId: a.id, success: true });
    expect(res.status).toBe(400);
    expect(getAllTests()[0].variantBTrials).toBe(0);
  });

  it('refuses an outcome or a duration of the wrong type', async () => {
    const { a, b } = pair();
    const test = startABTest(MOD, ITEM, a.id, b.id);
    if (!test.ok) throw new Error(test.error);
    const base = { action: 'record-trial', testId: test.data.id, variantId: 'A' };
    expect((await post({ ...base, success: 'false' })).status).toBe(400);
    expect((await post({ ...base, success: true, durationMs: 'long' })).status).toBe(400);
    expect(getAllTests()[0].variantATrials).toBe(0);
    expect((await post({ ...base, success: true, durationMs: 5 })).status).toBe(200);
  });
});

describe('start-ab-test', () => {
  it('refuses a version tested against itself, and one that does not exist', async () => {
    const { a, b } = pair();
    expect((await start(a.id, a.id)).status).toBe(400);
    expect((await start(a.id, 'no-such-version')).status).toBe(404);
    expect(getAllTests()).toHaveLength(0);
    expect((await start(a.id, b.id)).status).toBe(200);
  });
});

it('a body that is not an object is a bad request, not a server error', async () => {
  expect((await post(null)).status).toBe(400);
});
