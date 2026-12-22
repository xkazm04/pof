/** Steps whose own result says that they are not finished (`read/l2/stepBlocked`): three signs, and nothing vaguer. */
import { describe, expect, it } from 'vitest';
import { blockedBy, blockedSteps } from '@/lib/floor/read/l2/stepBlocked';
import { deleteArtifact, upsertArtifact } from '@/lib/pipeline-artifacts-db';

describe('blockedBy', () => {
  it('reads a check marked as blocked, and says why when the check does in plain words', () => {
    expect(blockedBy({ facialChecks: ['ok', 'BLOCKING: hero ships on SKM_Manny \u2014 none of the tracks below can be evaluated until a head rig exists (see rigDependency)'] }))
      .toBe('One of its own checks is blocked: none of the tracks below can be evaluated until a head rig exists.');
    expect(blockedBy({ checks: ['Slot set \u2014 UNMET TODAY: build_x.py assigns none'] })).toBe('One of its own checks is blocked, so it cannot be judged yet.');
  });
  it('reads a status that says not run, not verified or not built, and a test that has not been run', () => {
    expect(blockedBy({ runState: { status: 'not run' } })).toBe('Its own test has not been run yet.');
    expect(blockedBy({ evidenceNote: 'No evidence: VSCodexUnlockTest has never been run for it.' })).toBe('Its own test has not been run yet.');
    expect(blockedBy({ a11y: { state: 'Unverified. A requirement set.' } })).toMatch(/verified/);
    expect(blockedBy({ sound: { authoringState: 'specified \u2014 not yet authored' } })).toMatch(/not built/);
  });
  it('leaves blocking as a subject, a missing measurement and working notes alone', () => {
    expect(blockedBy({ brief: 'BLOCKED by a shove.', physics: { debris: 'a pawn is never body-blocked' }, hit: { note: 'The ignite is UNCONDITIONAL' }, density: 'not captured' })).toBeUndefined();
    expect(blockedBy({ wiringContract: { status: 'not run' }, checks: ['COVERED: the player is blocked inside the arena'] })).toBeUndefined();
  });
});

describe('blockedSteps', () => {
  it('finds every sentence about a test that the rule reads', () => {
    const said = ['VSCombatTest has never run.', 'The gate has never evaluated it.', 'Its tests have not evaluated the clip.', 'The runner has not run.', 'All tests ran.'];
    said.forEach((note, i) => upsertArtifact({ catalogId: 'props', entityId: `blocked-${i}`, step: 'Plan', data: { note }, ueAssets: [], status: 'pass', reason: 'test', updatedAt: '2026-12-21T10:00:00.000Z' }));
    const why = blockedSteps('props');
    expect(said.map((_, i) => why(`blocked-${i}`, 'Plan') !== undefined)).toEqual([true, true, true, true, false]);
    said.forEach((_, i) => deleteArtifact('props', `blocked-${i}`, 'Plan'));
  });
});
