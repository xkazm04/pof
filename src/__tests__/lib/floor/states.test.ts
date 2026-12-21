import { describe, expect, it } from 'vitest';
import { AREA_STATES as CONTRACT_AREA_STATES } from '@pof-std/contracts';
import {
  AREA_STATE, COVERAGE_STATE, COVERAGE_STATES, DECISION_STATE, DECISION_STATES, OPERATION_KIND, OPERATION_KINDS,
  isAreaMeasured, isGap, isSettled, normalizeState, rollupCoverage,
} from '@/lib/floor/states';

describe('Floor Plan state module', () => {
  it('covers every contract area state, each with a glyph, a word and a role (never colour alone)', () => {
    expect(Object.keys(AREA_STATE)).toEqual([...CONTRACT_AREA_STATES]);
    for (const look of [...Object.values(AREA_STATE), ...Object.values(COVERAGE_STATE), ...Object.values(DECISION_STATE), ...Object.values(OPERATION_KIND)]) {
      expect(look.glyph.length).toBeGreaterThan(0);
      expect(look.word.length).toBeGreaterThan(0);
      expect(look.role.length).toBeGreaterThan(0);
    }
    expect(Object.keys(DECISION_STATE)).toEqual([...DECISION_STATES]);
    expect(Object.keys(OPERATION_KIND)).toEqual([...OPERATION_KINDS]);
  });

  it('gives each coverage state a distinct glyph', () => {
    const glyphs = COVERAGE_STATES.map((s) => COVERAGE_STATE[s].glyph);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });

  it('one normaliser: keeps proposed apart (planned is proposed), maps source words, unknown words stay unknown', () => {
    expect(normalizeState('proposed')).toBe('proposed');
    expect(normalizeState('planned')).toBe('proposed');
    expect(normalizeState('pass')).toBe('done');
    expect(normalizeState('confirmed')).toBe('done');
    expect(normalizeState('todo')).toBe('missing');
    expect(normalizeState('deferred')).toBe('partial');
    expect(normalizeState('na')).toBe('n/a');
    expect(normalizeState('Done ')).toBe('done');
    expect(normalizeState('wobbly')).toBe('unknown');
    expect(normalizeState(undefined)).toBe('unknown');
  });

  it('counts proposed as incomplete, never unknown or n/a', () => {
    expect(isGap('proposed')).toBe(true);
    expect(isGap('missing')).toBe(true);
    expect(isGap('partial')).toBe(true);
    expect(isGap('unknown')).toBe(false);
    expect(isGap('n/a')).toBe(false);
    expect(isGap('done')).toBe(false);
  });

  it('rolls up like the prototype', () => {
    expect(rollupCoverage(['done', 'done'])).toBe('done');
    expect(rollupCoverage(['missing', 'missing', 'n/a'])).toBe('missing');
    expect(rollupCoverage(['done', 'missing'])).toBe('partial');
    expect(rollupCoverage(['done', 'unknown'])).toBe('unknown');
    expect(rollupCoverage(['unknown'])).toBe('unknown');
    expect(rollupCoverage(['n/a'])).toBe('n/a');
  });

  it('knows which areas may carry a number and which decisions are settled', () => {
    expect(CONTRACT_AREA_STATES.filter(isAreaMeasured)).toEqual(['measured', 'partial']);
    expect(DECISION_STATES.filter(isSettled)).toEqual(['confirmed', 'locked', 'evidenced', 'na']);
  });
});
