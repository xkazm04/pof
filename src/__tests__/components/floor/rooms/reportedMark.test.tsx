/** Reported done is told apart without colour and by name, wherever a state is drawn. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { StateFlag } from '@/components/floor/l2/parts';
import { StateDot, StateGlyph, StateWord } from '@/components/floor/rooms/parts/StateMark';
import { COVERAGE_STATE, COVERAGE_STATES, normalizeState } from '@/lib/floor/states';

afterEach(cleanup);

describe('the mark of Reported done', () => {
  it('has a glyph and a word of its own', () => {
    expect(COVERAGE_STATE.reported.word).toBe('Reported done');
    expect(COVERAGE_STATES.filter((s) => COVERAGE_STATE[s].glyph === COVERAGE_STATE.reported.glyph)).toEqual(['reported']);
    expect(COVERAGE_STATE.reported.role).not.toBe(COVERAGE_STATE.done.role);
    expect(COVERAGE_STATE.reported.role).not.toBe(COVERAGE_STATE.partial.role);
    expect(normalizeState('reported')).toBe('reported');
  });

  it('is read by a screen reader in a cell, a bare mark and a record flag', () => {
    const word = render(<StateWord raw="reported" />);
    expect(word.container.textContent).toContain('Reported done');
    expect(word.container.querySelector('[data-state="reported"]')).not.toBeNull();
    const bare = render(<StateGlyph raw="reported" />);
    expect(bare.getByRole('img', { name: 'Reported done' })).toBeTruthy();
    const flag = render(<StateFlag state="reported" />);
    expect(flag.container.querySelector('[data-s="reported"]')?.textContent).toBe('\u201CReported done');
  });

  it('draws neither the check of Done nor the half disc of Partial', () => {
    const { container } = render(<StateDot state="reported" />);
    expect(container.textContent).toBe(COVERAGE_STATE.reported.glyph);
    expect(container.textContent).not.toBe(COVERAGE_STATE.done.glyph);
    expect(container.querySelector('i')?.getAttribute('data-state')).toBe('reported');
  });
});
