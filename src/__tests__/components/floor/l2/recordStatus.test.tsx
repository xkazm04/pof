import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import Production from '@/components/floor/l2/Production';
import { RecordHead } from '@/components/floor/l2/parts';
import { stagesStatus, stepWhy, stepsStatus, type ProductionStep } from '@/components/floor/l2/recordStatus';

afterEach(cleanup);

const review = (o: object = {}) => ({ by: 'design' as const, passed: false, score: 78, theme: 'Its own numbers contradict each other.', full: 'The table says 12.', ...o });
const steps: ProductionStep[] = [
  { name: 'Concept Brief', state: 'done', reason: 'Passed its automatic check.', verdict: review({ passed: true, score: 92, theme: undefined }) },
  { name: 'Economy', state: 'partial', reason: 'Passed its automatic check.', verdict: review() },
  { name: '3D Mesh', state: 'missing', reason: 'Not started. This step decides its model in the world.' },
];
const line = (c: HTMLElement) => c.querySelector('[data-role="record-status"]')?.textContent;

describe('the state of a record', () => {
  it('says the state, the count and the first open step with its reason', () => {
    const { container } = render(<RecordHead title="Ring" status={stepsStatus(steps)} />);
    expect(line(container)).toBe('\u25D0Partial1 of 3 steps doneNext: Economy. The design review sent it back, 78\u00a0of\u00a0100.');
  });
  it('works without a step count, and invents no next step', () => {
    const { container, rerender } = render(<RecordHead title="Pitch" status={{ state: 'partial', why: 'The answer is a proposal.' }} />);
    expect(line(container)).toBe('\u25D0PartialThe answer is a proposal.');
    rerender(<RecordHead title="Pitch" status={{ state: 'done', done: 2, of: 2 }} />);
    expect(line(container)).toBe('\u2713Done2 of 2 steps done');
    rerender(<RecordHead title="Pitch" />);
    expect(line(container)).toBeUndefined();
  });
  it('counts neither work from outside the steps nor what does not apply, and says so', () => {
    const { container } = render(<RecordHead title="Crystal" status={stepsStatus([
      { name: 'Economy', state: 'missing' }, { name: 'Held', state: 'n/a' }, { name: 'Attributes', state: 'partial', reason: 'Written.', extra: true },
    ])} />);
    expect(line(container)).toContain('0 of 1 steps done, 1 not needed, 1 older one not counted');
    expect(line(container)).toContain('Partial');
  });
  it('an unknown stage is not an open step: it says what nothing records', () => {
    expect(stagesStatus([{ key: 'stats', label: 'Stats', state: 'done' }, { key: 'concept', label: 'Art concept', state: 'unknown' }], 'weapon'))
      .toEqual({ state: 'unknown', done: 1, of: 2, why: 'Nothing records whether concept is made.' });
  });
  it('names the open points of a stage that has a checklist', () => {
    const s = stagesStatus([{ key: 'animation', label: 'In-game animation', state: 'partial', bullets: [{ text: 'done \u00b7 Walk', source: 'a' }, { text: 'missing \u00b7 Death', source: 'a' }] }], 'character');
    expect(s.next).toEqual({ name: 'Motion', why: 'Still open: Death.' });
  });
});

describe('the production list', () => {
  it('uses one title, the five state words and one name per reviewer text', () => {
    const { container } = render(<Production steps={steps} />);
    expect(container.querySelector('h3')?.textContent).toBe('Production');
    expect([...container.querySelectorAll('li > span[data-s]')].map((x) => x.textContent)).toEqual(['\u2713Done', '\u25D0Partial', '\u25CBMissing']);
    const names = [...container.querySelectorAll('summary')].map((x) => x.getAttribute('aria-label'));
    expect(names).toEqual(['What the reviewer wrote about Concept Brief', 'What the reviewer wrote about Economy']);
    expect(container.textContent).toContain('Passed its automatic check, but the design review sent it back, 78\u00a0of\u00a0100.');
    expect(container.textContent).toContain('Decides its model in the world.');
  });
  it('lists what each step settles, without equal flags, when nobody has started', () => {
    const { container } = render(<Production steps={[steps[2], { ...steps[2], name: 'Icon' }]} />);
    expect(container.querySelectorAll('li > span[data-s]').length).toBe(0);
    expect(container.textContent).toContain('None of these steps has been started.');
  });
  it('a partial step always has a reason', () => {
    expect(stepWhy({ name: 'x', state: 'partial' })).toBe('Started. What is still open is not recorded.');
    expect(stepWhy({ name: 'x', state: 'partial', verdict: review() })).toBe('The design review sent it back, 78\u00a0of\u00a0100.');
  });
});
