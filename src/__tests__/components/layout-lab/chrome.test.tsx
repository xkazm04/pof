import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

// next/font is a Next compiler transform; stub it for the vitest environment.
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { LayoutLab } from '@/components/layout-lab/LayoutLab';

afterEach(() => { cleanup(); localStorage.clear(); });

describe('Lab chrome v2', () => {
  it('exposes data-theme on the lab root and the icon theme toggle flips it', () => {
    render(<LayoutLab />);
    const root = screen.getByTestId('harness-lab-ready');
    expect(root.getAttribute('data-theme')).toBe('blueprint');
    // In Blueprint the single icon button offers a switch to Studio Dark.
    fireEvent.click(screen.getByRole('button', { name: /switch to studio dark theme/i }));
    expect(root.getAttribute('data-theme')).toBe('studio');
    // …and now offers the reverse.
    fireEvent.click(screen.getByRole('button', { name: /switch to blueprint theme/i }));
    expect(root.getAttribute('data-theme')).toBe('blueprint');
  });
  it('no longer exposes a density toggle (single space-efficient baseline)', () => {
    render(<LayoutLab />);
    const root = screen.getByTestId('harness-lab-ready');
    expect(root.hasAttribute('data-density')).toBe(false);
    expect(screen.queryByRole('button', { name: /density/i })).toBeNull();
  });
  it('renders the three views, Production\'s sub-tabs, and One-shot + Legacy behind More', () => {
    render(<LayoutLab />);
    for (const v of ['Cockpit', 'Studio', 'Production']) expect(screen.getByRole('button', { name: v })).toBeTruthy();
    // The sub-tabs appear with Production (the lab opens on the Cockpit).
    expect(screen.queryByRole('button', { name: 'Matrix' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Production' }));
    for (const p of ['Catalogs', 'Matrix', 'Canon']) expect(screen.getByRole('button', { name: p })).toBeTruthy();
    // One-shot and Legacy are in the overflow, not on the header row.
    // (Exact names: the More trigger's own label mentions both.)
    expect(screen.queryByRole('button', { name: '+ One-shot' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Legacy shell' })).toBeNull();
    fireEvent.click(screen.getByTestId('lab-overflow'));
    expect(screen.getByRole('button', { name: '+ One-shot' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Legacy shell' })).toBeTruthy();
  });

  it('the More menu is a disclosure: aria-expanded, Escape closes it and focus returns to the trigger', () => {
    render(<LayoutLab />);
    const trigger = screen.getByTestId('lab-overflow');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByTestId('lab-overflow-panel');
    expect(trigger.getAttribute('aria-controls')).toBe(panel.id);
    // The route jumps moved here too.
    expect(panel.querySelector('[data-testid="lab-route-status"]')).toBeTruthy();
    // Focus entered the panel; Escape closes and hands focus back.
    expect(panel.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByTestId('lab-overflow-panel')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });
});
