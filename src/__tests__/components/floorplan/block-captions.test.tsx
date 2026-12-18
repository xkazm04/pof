/**
 * The honest captions of a room's blocks at rest: a checklist meter and a steps spine count only `done` (partial is
 * named beside it; decided, info, failing, todo and missing never count), and a bars block never presents a sum it was
 * not given as a total.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { ViewBlock } from '@pof-std/contracts';
import { ChecklistBlock } from '@/components/layout-lab/game/floorplan/blocks/ChecklistBlock';
import { BarsBlock } from '@/components/layout-lab/game/floorplan/blocks/BarsBlock';
import { StepsSpine } from '@/components/layout-lab/game/floorplan/blocks/StepsSpine';
import { barsCaption, progressWords } from '@/components/layout-lab/game/floorplan/blocks/progressWords';

afterEach(cleanup);

type Check = Extract<ViewBlock, { type: 'checklist' }>;
type Bars = Extract<ViewBlock, { type: 'bars' }>;
type Steps = Extract<ViewBlock, { type: 'steps' }>;

const items = (spec: Record<string, number>) =>
  Object.entries(spec).flatMap(([state, n]) => Array.from({ length: n }, (_, i) => ({ label: `${state} ${i}`, state: state as Check['items'][number]['state'] })));

describe('progressWords', () => {
  it('counts done only and names partial beside it', () => {
    expect(progressWords(items({ done: 7, partial: 2, todo: 1 }), 'ready')).toBe('7 of 10 ready · 2 partial');
  });
  it('never counts decided, info, failing, todo or missing as ready', () => {
    expect(progressWords(items({ done: 1, decided: 3, info: 2, failing: 1, todo: 2, missing: 1 }), 'ready')).toBe('1 of 10 ready');
  });
  it('treats an item without a state as not built', () => {
    expect(progressWords([{ state: 'done' }, {}, { state: 'partial' }], 'built')).toBe('1 of 3 built · 1 partial');
  });
});

describe('barsCaption', () => {
  it('uses the block title, else the bar count, never a sum', () => {
    expect(barsCaption({ title: 'Story parts', items: [1, 2] }, 2)).toBe('Story parts');
    expect(barsCaption({ items: [1, 2, 3] }, 3)).toBe('3 bars');
    expect(barsCaption({ items: [1] }, 1)).toBe('1 bar');
    expect(barsCaption({ items: Array.from({ length: 20 }) }, 12)).toBe('12 of 20 bars');
  });
});

describe('room captions', () => {
  it('a checklist meter says "7/10 ready · 2 partial" and the line most in the way, and draws each partial line as its own segment', () => {
    const b: Check = { type: 'checklist', title: 'Systems', items: items({ done: 7, partial: 2, todo: 1 }) };
    const { container } = render(<ChecklistBlock b={b} density="room" />);
    expect(container.querySelector('.fp-progress-cap')?.textContent).toBe('7/10 ready · 2 partial');
    expect(container.querySelector('.fp-rest-caption')?.textContent).toMatch(/^next: /);
    expect(container.querySelector('.fp-check-meter')?.getAttribute('aria-label')).toBe('Systems: 7 of 10 ready · 2 partial');
    expect(container.querySelectorAll('.fp-check-meter [data-state="partial"]')).toHaveLength(2);
    expect(container.querySelectorAll('.fp-check-meter [data-state="done"]')).toHaveLength(7);
  });

  it('a spine counts the same way as the meter', () => {
    const b: Steps = { type: 'steps', shape: 'spine', items: [{ label: 'A', state: 'done' }, { label: 'B', state: 'partial' }, { label: 'C', state: 'decided' }] };
    const { container } = render(<StepsSpine b={b} density="room" />);
    expect(container.querySelector('.fp-rest-caption')?.textContent).toBe('1 of 3 built · 1 partial');
  });

  it('a bars block never captions the sum of its bars as a total', () => {
    const b: Bars = { type: 'bars', unit: 'min', items: [{ label: 'Act 1', value: 120 }, { label: 'Act 2', value: 154 }] };
    const { container } = render(<BarsBlock b={b} density="room" />);
    const cap = container.querySelector('.fp-rest-caption')?.textContent ?? '';
    expect(cap).toBe('2 bars');
    expect(cap).not.toContain('274');
    const hall = render(<BarsBlock b={b} density="hall" />);
    expect(hall.container.textContent).not.toContain('274');
  });
});
