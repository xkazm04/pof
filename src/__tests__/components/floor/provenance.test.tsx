import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PickStamp, StaleChip } from '@/components/floor/provenance/PickStamp';
import { DecisionLegend } from '@/components/floor/provenance/DecisionLegend';

afterEach(cleanup);

describe('PickStamp', () => {
  it('stamps the owner, an agent with its tool, and an unrecorded picker', () => {
    const you = render(<PickStamp who="you" when="Dec 18" />).getByTestId('pick-stamp');
    expect(you.getAttribute('data-picker')).toBe('you');
    expect(you.textContent).toContain('You picked');
    expect(you.textContent).toContain('Dec 18');
    cleanup();
    const agent = render(<PickStamp who="Claude Code" />).getByTestId('pick-stamp');
    expect(agent.getAttribute('data-picker')).toBe('agent');
    expect(agent.textContent).toContain('Recorded by agent \u00B7 Claude Code');
    cleanup();
    expect(render(<PickStamp who={null} />).getByTestId('pick-stamp').textContent).toContain('Picker not recorded');
  });
});

describe('StaleChip', () => {
  it('says it in words, not colour alone', () => {
    const chip = render(<StaleChip />).getByTestId('stale-chip');
    expect(chip.textContent).toContain('Stale');
    expect(chip.getAttribute('title')).toMatch(/earlier version/);
  });
});

describe('DecisionLegend', () => {
  it('lists six rungs in order, two states off the ladder, and marks the current one', () => {
    const el = render(<DecisionLegend current="proposed" />).getByTestId('decision-legend');
    const rungs = [...el.querySelectorAll('ol li')].map((li) => li.getAttribute('data-state'));
    expect(rungs).toEqual(['open', 'asked', 'proposed', 'confirmed', 'locked', 'evidenced']);
    expect([...el.querySelectorAll('ul li')].map((li) => li.getAttribute('data-state'))).toEqual(['blocked', 'na']);
    expect(el.querySelector('[aria-current="step"]')?.getAttribute('data-state')).toBe('proposed');
    expect(el.textContent).toContain('Proven');
  });
});
