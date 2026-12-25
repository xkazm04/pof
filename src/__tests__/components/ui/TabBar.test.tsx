import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { TabBar, type TabItem } from '@/components/ui/TabBar';
import { STATUS_ERROR } from '@/lib/chart-colors';

// setup.ts has no afterEach(cleanup) — see reference_test_no_autocleanup.
afterEach(cleanup);

type Id = 'a' | 'b' | 'c';
const TABS: TabItem<Id>[] = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
  { id: 'c', label: 'Gamma' },
];

describe('TabBar', () => {
  it('renders a tablist with one tab per item and marks the active one selected', () => {
    render(<TabBar tabs={TABS} activeId="b" onChange={vi.fn()} layoutId="t1" accent={STATUS_ERROR} />);
    expect(screen.getByRole('tablist')).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
    expect(tabs[2].getAttribute('aria-selected')).toBe('false');
  });

  it('uses roving tabindex with only the active tab in the tab order', () => {
    render(<TabBar tabs={TABS} activeId="b" onChange={vi.fn()} layoutId="t1" accent={STATUS_ERROR} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0].getAttribute('tabindex')).toBe('-1');
    expect(tabs[1].getAttribute('tabindex')).toBe('0');
    expect(tabs[2].getAttribute('tabindex')).toBe('-1');
  });

  it('falls back to the first tab in the tab order when none is active', () => {
    render(<TabBar tabs={TABS} activeId={'x' as Id} onChange={vi.fn()} layoutId="t1" accent={STATUS_ERROR} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0].getAttribute('tabindex')).toBe('0');
    expect(tabs[1].getAttribute('tabindex')).toBe('-1');
  });

  it('calls onChange when a tab is clicked', () => {
    const onChange = vi.fn();
    render(<TabBar tabs={TABS} activeId="a" onChange={onChange} layoutId="t1" accent={STATUS_ERROR} />);
    fireEvent.click(screen.getByRole('tab', { name: /Gamma/ }));
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('moves between tabs with arrow keys and wraps around the ends', () => {
    const onChange = vi.fn();
    render(<TabBar tabs={TABS} activeId="a" onChange={onChange} layoutId="t1" accent={STATUS_ERROR} />);
    const tabs = screen.getAllByRole('tab');
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('b');
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('c'); // wraps to last
    fireEvent.keyDown(tabs[0], { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(tabs[0], { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('a');
  });

});
