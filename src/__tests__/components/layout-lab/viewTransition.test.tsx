import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { LayoutLab } from '@/components/layout-lab/LayoutLab';

vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
afterEach(() => { cleanup(); localStorage.clear(); });

describe('view transitions', () => {
  it('swaps Production\'s sub-tabs to Canon and back, with the active one present each time', async () => {
    render(<LayoutLab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Production' }, { timeout: 30_000 }));
    fireEvent.click(screen.getByRole('button', { name: 'Canon' }));
    expect(screen.getByRole('button', { name: 'Canon' }).getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Catalogs' }));
    expect(screen.getByRole('button', { name: 'Catalogs' }).getAttribute('aria-current')).toBe('true');
  });

  it('each switch is one selection: exactly one aria-current per group, and no member is a pressed toggle', async () => {
    render(<LayoutLab />);
    // Every game opens on its Cockpit, whose own header leads to the other two views.
    fireEvent.click(await screen.findByRole('button', { name: 'Studio' }, { timeout: 30_000 }));
    const views = within(screen.getByRole('group', { name: 'View' })).getAllByRole('button');
    expect(views.map((b) => b.textContent)).toEqual(['Cockpit', 'Studio', 'Production']);
    expect(views.filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.textContent)).toEqual(['Studio']);
    expect(views.map((b) => b.getAttribute('aria-pressed'))).toEqual([null, null, null]);

    fireEvent.click(screen.getByRole('button', { name: 'Production' }));
    const tabs = within(screen.getByRole('group', { name: 'Production' })).getAllByRole('button');
    expect(tabs.map((b) => b.textContent)).toEqual(['Catalogs', 'Matrix', 'Canon']);
    expect(tabs.filter((b) => b.getAttribute('aria-current') === 'true')).toHaveLength(1);
    expect(tabs.map((b) => b.getAttribute('aria-pressed'))).toEqual([null, null, null]);
  });
});
