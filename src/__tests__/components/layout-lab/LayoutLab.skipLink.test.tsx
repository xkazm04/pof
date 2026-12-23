/**
 * The lab header's "Skip to canvas" link pointed at `#lab-canvas`, an id only Baseline's
 * <main> carries. On the Matrix, Canon and Game views that element is unmounted, so the
 * skip link — the keyboard user's way past a header of ~14 controls — jumped nowhere.
 * The target must exist on every view (app-shell: "a skip link exists" on every page).
 */
import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { LayoutLab } from '@/components/layout-lab/LayoutLab';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';

const skipTarget = () => {
  const link = screen.getByText('Skip to canvas').closest('a') as HTMLAnchorElement;
  const id = (link.getAttribute('href') ?? '').replace(/^#/, '');
  return id ? document.getElementById(id) : null;
};

describe('LayoutLab skip link reaches a target on every view', () => {
  afterEach(cleanup);
  beforeEach(() => {
    useLabPipelineStore.setState({ byEntity: {} });
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, status: 200, json: async () => ({ success: false, error: 'offline in test' }),
    } as unknown as Response)));
  });

  // The three views + Production's three sub-tabs (a sub-tab button exists once Production is up).
  // The Floor Plan is loaded on first use, and its header holds the view buttons. Loading it here keeps a busy machine
  // from spending the first query's whole wait on the compile.
  beforeAll(async () => { await import('@/components/floor/FloorApp'); }, 120_000);

  it.each([['Cockpit'], ['Studio'], ['Catalogs'], ['Matrix'], ['Canon']])('%s view', async (view) => {
    render(<LayoutLab />);
    if (['Catalogs', 'Matrix', 'Canon'].includes(view)) {
      fireEvent.click(await screen.findByRole('button', { name: 'Production' }, { timeout: 30_000 }));
    }
    // The lab opens on the Cockpit, which has no button to itself.
    if (view !== 'Cockpit') { const b = await screen.findByRole('button', { name: view }, { timeout: 30_000 }); await act(async () => { fireEvent.click(b); }); }
    // Let AnimatePresence finish the outgoing view's exit, so the old view's DOM is gone.
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    if (view !== 'Catalogs') expect(document.querySelector('main#lab-canvas')).toBeNull();
    const target = skipTarget();
    expect(target).not.toBeNull();
    // Focusable by script, so following the link moves keyboard focus into the content.
    expect(target?.getAttribute('tabindex')).toBe('-1');
  });
});
