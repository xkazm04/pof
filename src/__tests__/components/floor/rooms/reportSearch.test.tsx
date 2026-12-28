/** A report room under a search: words that match nothing say so, and nothing recorded is dropped in silence. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ReportView } from '@/components/floor/rooms/report/ReportView';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); });

const room = (node: string, more: Partial<FloorL1>): FloorL1 => ({ gameId: 'rtai', node, title: node, kindHint: 'info', facets: [], rows: [], total: 0, source: 'a file', ...more } as FloorL1);
const text = (c: FloorL1, q: string, info = 'all') => render(<ReportView collection={c} unmeasured={false} info={info} onInfo={vi.fn()} q={q} onQuery={vi.fn()} />).container.textContent ?? '';
const fps = { label: 'Frames per second', value: 58, unit: 'fps', source: 'perf run' };

describe('a report room', () => {
  it('says which search matches nothing, with the way to clear it', () => {
    expect(text(room('tech', { facts: [fps] }), 'zebra')).toContain('Nothing matches \u201Czebra\u201D');
    cleanup();
    expect(text(room('research', { facts: [fps], lists: [{ title: 'Papers', items: ['Steering'], source: 'x' }] }), 'zebra')).toContain('Nothing matches \u201Czebra\u201D');
  });

  it('shows no heading over an empty list', () => {
    const said = text(room('research', { facts: [fps], lists: [{ title: 'Papers', items: ['Steering'], source: 'x' }] }), 'frames');
    expect(said).toContain('Frames per second');
    expect(said).not.toContain('Papers');
  });

  it('of facts and lists only can be reached and scrolled with the keyboard, and offers no search for decisions', () => {
    text(room('research', { facts: [fps], lists: [{ title: 'Papers', items: ['Steering'], source: 'x' }] }), '');
    expect(screen.getByRole('region', { name: 'research' }).tabIndex).toBe(0);
    expect(screen.getByPlaceholderText('Search this room')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Search decisions')).toBeNull();
  });

  it('keeps a spend line it cannot read as an amount', () => {
    const said = text(room('llm-cost', { facts: [{ label: 'Spend', value: 4, unit: 'USD', source: 'ledger' }], lists: [{ title: 'By task', items: ['judge-content: 3 runs, 4.00 USD', 'unlabelled: 7 runs, cost not recorded'], source: 'x' }] }), '');
    expect(said).toContain('Judging content');
    expect(said).toContain('unlabelled: 7 runs, cost not recorded');
  });
});
