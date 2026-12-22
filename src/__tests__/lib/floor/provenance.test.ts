import { describe, expect, it } from 'vitest';
import { DECISION_LADDER, OFF_LADDER, decisionStateWords, isStaleCheck, pickerOf, pickerWords, wordingChangedAt } from '@/lib/floor/provenance';
import { DECISION_STATE, DECISION_STATES } from '@/lib/floor/states';

describe('pickerOf / pickerWords', () => {
  it('reads the stored deciders', () => {
    expect(pickerWords(pickerOf('you'))).toBe('You picked');
    expect(pickerWords(pickerOf('Owner'))).toBe('You picked');
    expect(pickerWords(pickerOf('Claude Code'))).toBe('Recorded by agent \u00B7 Claude Code');
    expect(pickerWords(pickerOf('cc'))).toBe('Recorded by agent \u00B7 Claude Code');
    expect(pickerWords(pickerOf('agent'))).toBe('Recorded by agent');
    expect(pickerWords(pickerOf('Ana'))).toBe('Picked by Ana');
  });
  it('never invents a picker', () => {
    expect(pickerOf(null).kind).toBe('unrecorded');
    expect(pickerOf('  ').kind).toBe('unrecorded');
    expect(pickerWords(pickerOf(undefined))).toBe('Picker not recorded');
  });
});

describe('wordingChangedAt', () => {
  it('takes the newest line that changed the words', () => {
    expect(wordingChangedAt([
      { at: '2026-12-01T00:00:00Z', kind: 'decision-proposed', to: 'A' },
      { at: '2026-12-02T00:00:00Z', kind: 'evidence-added' },
      { at: '2026-12-03T00:00:00Z', kind: 'decision-changed', to: 'B' },
      { at: '2026-12-04T00:00:00Z', kind: 'problem-opened' },
    ])).toBe('2026-12-03T00:00:00Z');
  });
  it('confirming a draft as written is not a change', () => {
    expect(wordingChangedAt([
      { at: '2026-12-01T00:00:00Z', kind: 'decision-proposed', to: 'A' },
      { at: '2026-12-05T00:00:00Z', kind: 'decision-confirmed', to: 'A' },
    ])).toBe('2026-12-01T00:00:00Z');
  });
  it('reads history in time order whatever order it arrives in', () => {
    expect(wordingChangedAt([
      { at: '2026-12-05T00:00:00Z', kind: 'decision-confirmed', to: 'B' },
      { at: '2026-12-01T00:00:00Z', kind: 'decision-proposed', to: 'A' },
    ])).toBe('2026-12-05T00:00:00Z');
  });
  it('counts "not needed" and ignores lines without dates or words', () => {
    expect(wordingChangedAt([{ at: '2026-12-02T00:00:00Z', kind: 'decision-na' }])).toBe('2026-12-02T00:00:00Z');
    expect(wordingChangedAt([{ at: 'nope', kind: 'decision-proposed', to: 'A' }, { at: '2026-12-02T00:00:00Z', kind: 'decision-proposed' }])).toBeUndefined();
  });
});

describe('isStaleCheck', () => {
  it('is stale only when the check ran before the last rewording', () => {
    // The RTAI case: a 2026-11-18 test gate on a decision redrafted 2026-12-18.
    expect(isStaleCheck('2026-11-18T19:44:13+01:00', '2026-12-18T08:32:33.794Z')).toBe(true);
    expect(isStaleCheck('2026-12-18T08:50:00Z', '2026-12-18T08:32:33.794Z')).toBe(false);
  });
  it('unknown dates are never stale', () => {
    expect(isStaleCheck(undefined, '2026-12-18T08:32:33Z')).toBe(false);
    expect(isStaleCheck('2026-11-18T00:00:00Z', undefined)).toBe(false);
    expect(isStaleCheck('later', '2026-12-18T08:32:33Z')).toBe(false);
  });
});

describe('the decision ladder', () => {
  it('places every state exactly once, on or off the ladder', () => {
    expect([...DECISION_LADDER, ...OFF_LADDER].sort()).toEqual([...DECISION_STATES].sort());
  });

  it('a heading, a row and the legend beside them call a state the same', () => {
    expect(DECISION_STATES.map((x) => DECISION_STATE[x].word)).toEqual(DECISION_STATES.map((x) => decisionStateWords(x).label));
  });
  it('uses the Hall words', () => {
    expect(decisionStateWords('evidenced').label).toBe('Proven');
    expect(decisionStateWords('open').meaning).not.toBe('');
  });
});
