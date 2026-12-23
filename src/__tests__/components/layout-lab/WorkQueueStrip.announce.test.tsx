/** Next in the Matrix queue changes the entity and the step; the announcement carried only the position. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { WorkQueueStrip } from '@/components/layout-lab/WorkQueueStrip';

afterEach(cleanup);

describe('WorkQueueStrip announces the stop', () => {
  it('a queue move is announced with its entity and step, not only its number', () => {
    const queue = { catalogId: 'items', label: 'deferred', cursor: 1, items: [{ entityId: 'a', entityName: 'Axe', step: 'Economy', stepIndex: 0 }, { entityId: 'b', entityName: 'Bow', step: 'Icon', stepIndex: 1 }] };
    render(<WorkQueueStrip q={{ queue, open: () => {}, next: () => {}, prev: () => {}, exit: () => {} }} />);
    const live = screen.getByTestId('work-queue-strip').querySelector('[aria-live]')!;
    expect(live.textContent).toContain('Bow');
    expect(live.textContent).toContain('Icon');
    expect(live.textContent).toContain('2 of 2');
  });
});
