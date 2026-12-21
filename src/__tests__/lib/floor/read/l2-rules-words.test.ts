/** Plain words of the rules pages: a check's reason and a reviewer's findings, read without machine tags or invented verdicts. */
import { describe, expect, it } from 'vitest';
import { cleanFindings, keySentence, plainReason, readVerdict, themeOf } from '@/lib/floor/read/l2/rules/words';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';

const verdict = (o: Partial<JudgeVerdict>): JudgeVerdict => ({
  catalogId: 'items', entityId: 'x', step: 'Economy', judge: 'llm-panel', verdict: 'fail', score: 80, findings: '', model: 'm', judgedAt: '2026-01-01', ...o,
}) as JudgeVerdict;

describe('plainReason', () => {
  it('says what an unstarted step decides, never "missing"', () => {
    expect(plainReason('Economy', undefined, undefined)).toBe('Not started. This step decides its price and how much power that buys.');
  });
  it('names the real cause behind a deferred or pending step', () => {
    expect(plainReason('x', 'deferred', 'UARPGCurrencySubsystem not found in UE Source \u2014 generate/commit C++ then re-check')).toMatch(/engine code it names does not exist yet/);
    expect(plainReason('x', 'deferred', '3 UE declaration(s) not realized in Content/: /Game/A')).toMatch(/3 planned engine assets are not in the project/);
    expect(plainReason('x', 'pending', 'SOURCED: seeded from Diablo I (1996)')).toMatch(/Copied from the Diablo I reference/);
  });
  it('falls back to the status and never shows the raw reason', () => {
    expect(plainReason('x', 'fail', 'field "zz_top" exploded in seed.py')).toBe('Failed its automatic check.');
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
