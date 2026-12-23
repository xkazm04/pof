/**
 * The lab header holds two groups. Neither shrinks (one must never paint under the other), so on a window
 * narrower than a group the group has to wrap inside itself, or its last buttons are outside the page.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { LayoutLab } from '@/components/layout-lab/LayoutLab';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: false, error: 'offline in test' }) } as unknown as Response)));
});

describe('the lab header on a narrow window', () => {
  it('each group wraps inside itself and is never wider than the window', async () => {
    render(<LayoutLab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Production' }, { timeout: 30_000 }));
    const views = await screen.findByRole('group', { name: 'View' }, { timeout: 30_000 });
    const zones = [...views.closest('header')!.children] as HTMLElement[];
    expect(zones).toHaveLength(2);
    for (const el of [...zones, views]) expect(el.style.flexWrap).toBe('wrap');
    for (const z of zones) expect(z.style.maxWidth).toBe('100%');
  });

  it('keeps the right group together: the bridge does not push Search and the activity chip to mid-header', async () => {
    render(<LayoutLab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Production' }, { timeout: 30_000 }));
    const bridge = await screen.findByRole('button', { name: /Bridge Doctor/ }, { timeout: 30_000 });
    expect(bridge.closest('header')).not.toBeNull();
    expect(bridge.parentElement!.style.marginLeft).toBe('');
  });
});
