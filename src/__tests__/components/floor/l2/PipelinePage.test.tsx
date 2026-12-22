/** The pipeline surface: the rail opens a step, the record comes back, a sent-back step says so, an empty record is composed. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import PipelinePage from '@/components/floor/l2/pipeline';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { PipelineSchema, type PipelineItem } from '@/lib/floor/model/l2/pipeline';

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); });
const item: PipelineItem = PipelineSchema.parse({
  kind: 'pipeline', l1: { node: 'cutscenes', id: 'c1', name: 'The Fall' }, title: 'The Fall', state: 'partial', shelf: 'Cutscene', sources: [],
  overview: [{ t: 'timeline', title: 'On one clock', wide: true, end: 90, tracks: [{ label: 'Beats', items: [{ from: 0, to: 8, label: '1', text: 'Black. A distant rumble.' }] }] }],
  steps: [
    { name: 'Beat Sheet', state: 'partial', reason: 'Passed its automatic check.', purpose: 'what happens, shot by shot', blocks: [{ t: 'table', columns: ['Shot', 'Seconds'], rows: [['Push-in', '8']] }], verdict: { by: 'design', passed: false, score: 78, theme: 'Its own numbers contradict each other.' } },
    { name: 'Lighting', state: 'missing', reason: 'Not started. This step decides the light of each moment.' },
  ],
});
const show = (i: PipelineItem) => {
  const part: Partial<DeskContext> = { gameId: 'pof', room: 'cutscenes', page: { gameId: 'pof', key: 'c1', item: i }, dir: null, open: vi.fn() };
  const ctx = part as DeskContext;
  const { container } = render(<PipelinePage ctx={ctx} item={i} />);
  const rail = [...container.querySelectorAll<HTMLButtonElement>('[data-role="step-rail"] button')];
  return { container, rail };
};

describe('PipelinePage', () => {
  it('opens on the record, and a clock item says what happens there', () => {
    const { container, rail } = show(item);
    expect(rail.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(container.textContent).toContain('0 of 2 steps done');
    fireEvent.click(container.querySelector('[aria-label^="Beats: 1"]') as Element);
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Beat 1, 0:00 to 0:08Black. A distant rumble.');
  });
  it('shows a step with its table, its purpose and the review that sent it back', () => {
    const { container, rail } = show(item);
    expect(rail[1].textContent).toContain('Partial');
    fireEvent.click(rail[1]);
    expect([...container.querySelectorAll('td')].map((x) => x.textContent)).toEqual(['Push-in', '8']);
    expect(container.textContent).toContain('Passed its automatic check, but the design review sent it back, 78\u00a0of\u00a0100.');
    expect(container.textContent).toContain('what happens, shot by shot');
    fireEvent.click(rail[2]);
    expect(container.textContent).toContain('Decides the light of each moment.');
  });
  it('keeps the step in the address, opens there on a reload, and Escape returns to the record before the room', () => {
    const { rail } = show(item);
    fireEvent.click(rail[2]);
    expect(window.location.search).toBe('?step=lighting');
    cleanup();
    const again = show(item);
    expect(again.rail[2].getAttribute('aria-pressed')).toBe('true');
    const esc = () => fireEvent.keyDown(window, { key: 'Escape' });
    expect(esc()).toBe(false); // answered here
    expect(window.location.search).toBe('');
    expect(again.rail[0].getAttribute('aria-pressed')).toBe('true');
    expect(esc()).toBe(true); // left to the page: back to the room
  });
  it('keeps the keyboard on the walk from step to step', () => {
    const { container, rail } = show(PipelineSchema.parse({ ...item, steps: [...item.steps, { name: 'Sound', state: 'missing', reason: 'Not started.' }] }));
    fireEvent.click(rail[1]);
    const press = (starts: string) => {
      const b = [...container.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.querySelector('small')?.textContent === starts) as HTMLButtonElement;
      b.focus();
      fireEvent.click(b);
      return document.activeElement?.textContent;
    };
    expect(press('Then')).toBe('ThenSound');
    expect(press('Then')).toBe('BeforeLighting'); // the last step: only the way back is left
    expect(press('Before')).toBe('BeforeBeat Sheet');
    expect(press('Before')).toBe('BeforeOverview');
    press('Before');
    expect(document.activeElement).toBe(rail[0]);
  });
  it('composes a record nobody has worked on from what its steps decide', () => {
    const { container } = show(PipelineSchema.parse({ ...item, overview: [], state: 'missing', steps: [item.steps[1]] }));
    expect(container.textContent).toContain('Nothing is written yet');
    expect(container.textContent).toContain('Nobody has worked on it yet.');
  });
});
