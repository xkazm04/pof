/** Plain words of the rules pages: a check's reason and a reviewer's findings, read without machine tags or invented verdicts. */
import { describe, expect, it } from 'vitest';
import { cleanFindings, keySentence, readVerdict, themeOf } from '@/lib/floor/read/l2/rules/words';
import { gradedStep, openBecause } from '@/lib/floor/read/l2/stepGrade';
import { chainReason, stepPurpose } from '@/lib/floor/read/stepPurpose';
import { stepReason } from '@/lib/floor/read/stepReason';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';

const verdict = (o: Partial<JudgeVerdict>): JudgeVerdict => ({
  catalogId: 'items', entityId: 'x', step: 'Economy', judge: 'llm-panel', verdict: 'fail', score: 80, findings: '', model: 'm', judgedAt: '2026-01-01', ...o,
}) as JudgeVerdict;

describe('stepReason', () => {
  it('says what an unstarted step decides, never "missing"', () => {
    expect(stepReason('Economy', undefined, undefined)).toBe('Not started. This step decides its price and how much power that buys.');
    expect(stepReason('Nobody knows this step', undefined, undefined, 'items')).toBe('Not started.');
  });
  it('names the real cause behind a deferred or pending step', () => {
    expect(stepReason('x', 'deferred', 'UARPGCurrencySubsystem not found in UE Source \u2014 generate/commit C++ then re-check')).toMatch(/engine code it names does not exist yet/);
    expect(stepReason('x', 'deferred', '3 UE declaration(s) not realized in Content/: /Game/A')).toMatch(/3 planned engine assets are not in the project/);
    expect(stepReason('x', 'pending', 'SOURCED: seeded from Diablo I (1996)')).toMatch(/Copied from the Diablo I reference/);
  });
  it('names the open fields in words, and says who left them open', () => {
    expect(stepReason('x', 'pending', 'missing numeric field(s): attackSpeed, baseDPS (in "damage" / "baseDPS")')).toBe('Written, but still open: attack speed and base damage per second.');
    expect(stepReason('x', 'pending', 'field "behavior" missing: aggroRange, leash (declared gap: aggroRange, leash \u2014 "not in the reference")'))
      .toBe('Copied from a reference that does not state the distance at which it attacks and how far it gives chase.');
    expect(stepReason('x', 'pending', 'field "stats": health has no unit (allowed: points); moveSpeed has no unit (allowed: cm/s) \u2014 beside the values (a value written "not in the reference" needs no unit)'))
      .toBe('Written, but these values name no unit: health and move speed.');
  });
  it('says what a balance check measured, and that an ungraded step has no limits yet', () => {
    expect(stepReason('Balance', 'fail', 'proj-balance power target: balance.sustainedDPS=3 is outside \u00b110% of 19.5 (allowed 17.6\u201321.5)'))
      .toBe('Too weak for its tier: it deals 3 damage per second, and 17.6 to 21.5 is allowed.');
    expect(stepReason('Balance', 'pending', 'UNGRADED: content invariant "proj-balance" is PoF law')).toMatch(/cannot be graded yet/);
  });
  it('falls back to the status and never shows the raw reason', () => {
    expect(stepReason('x', 'fail', 'field "zz_top" exploded in seed.py')).toBe('Failed its automatic check.');
  });
});

describe('reviewer findings', () => {
  it('strips tags, code marks and record addresses', () => {
    expect(cleanFindings('[rubric v4+canon] [median-of-3: 1,2,3] The `cost` of items::item-4 is wrong.')).toBe('The cost of item-4 is wrong.');
  });
  it('quotes the complaint, not the praise in front of it', () => {
    expect(keySentence('The arithmetic is clean and every sibling agrees \u2014 but the text spends most of its length defending itself against a grader instead of designing.', false))
      .toBe('The text spends most of its length defending itself against a grader instead of designing.');
  });
  it('takes the theme from the complaint and ignores a negated word', () => {
    expect(themeOf('I found no contradiction in the numbers, but the prose is written to the grader.', false)).toMatch(/argues with the reviewer/);
    expect(themeOf('Everything is wonderful.', false)).toBeUndefined();
  });
  it('marks a verdict on an older version and leaves a pass without a theme', () => {
    const v = readVerdict(verdict({ verdict: 'pass', score: 91, findings: 'Solid work.', contentHash: 'a' }), 'b');
    expect(v).toMatchObject({ by: 'design', passed: true, score: 91, older: true, quote: 'Solid work.' });
    expect(v.theme).toBeUndefined();
  });
});

describe('gradedStep', () => {
  const art = { catalogId: 'items', entityId: 'x', step: 'Economy', status: 'pass', contentHash: 'a' } as Parameters<typeof gradedStep>[1];
  it('a passed check whose review failed is not done, and says so', () => {
    const x = gradedStep('Economy', art, verdict({ score: 81 }), true);
    expect(x.state).toBe('partial');
    expect(openBecause(x)).toBe('The design review sent it back, 81\u00a0of\u00a0100.');
    expect(gradedStep('Economy', art, undefined, true).state).toBe('done');
  });
  it('a step nobody made is missing, whatever was judged', () => {
    expect(gradedStep('Economy', undefined, verdict({}), true)).toMatchObject({ state: 'missing', reason: expect.stringMatching(/^Not started/) });
  });
});

describe('stepPurpose', () => {
  it('says what a step settles for its own catalog', () => {
    expect(stepPurpose('Icon 2D Art', 'items')).toMatch(/bag and the shop/);
    for (const c of ['status-effects', 'loot-tables', 'zone-map', undefined]) expect(stepPurpose('Icon 2D Art', c)).not.toMatch(/bag|shop/);
    expect(stepPurpose('Concept Brief', 'factions')).not.toMatch(/player wants/);
  });
  it('does not tell a chain of strikes about rooms and cover', () => {
    expect(chainReason('Encounter Layout')).not.toMatch(/room|cover/);
    expect(chainReason('Balance')).toBeUndefined();
  });
});

describe('the sentence a page quotes', () => {
  const quote = (findings: string) => readVerdict(verdict({ verdict: 'fail', score: 70, findings }), undefined);
  it('is one a reader can read; the full text stays folded', () => {
    const v = quote('The stateMinDwell field is wrong but unused. However the shop never says when it closes.');
    expect(v.quote).toBe('The shop never says when it closes.');
    expect(v.full).toContain('stateMinDwell');
  });
  it('is left out when only praise can be read', () => {
    expect(quote('Clean arithmetic throughout. But UGE_Gen_Dazed is missing.').quote).toBeUndefined();
  });
  it('shows where stored findings were cut off', () => {
    expect(quote('Missing for a real implementation: base dro').quote).toMatch(/base\u2026$/);
  });
});
