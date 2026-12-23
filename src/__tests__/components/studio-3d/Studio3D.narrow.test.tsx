/**
 * The studio is three columns: two fixed rails (240 + 280 px) around the viewport. On a phone the rails alone
 * are wider than the window, so the page slid sideways and the viewport had no width. Below 760 px they stack.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
vi.mock('next/dynamic', () => ({ default: () => () => null })); // the three.js canvas
import { Studio3D } from '@/components/studio-3d/Studio3D';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function mountAt(width: number) {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('ResizeObserver', class { constructor(private cb: () => void) {} observe() { this.cb(); } unobserve() {} disconnect() {} });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: { assets: [] } }) }) as unknown as Response));
  render(<Studio3D />);
  return { inspector: screen.getByRole('complementary', { name: 'Inspector' }), main: screen.getByRole('main') };
}
const row = (el: HTMLElement) => el.parentElement!;

describe('Studio3D on a narrow window', () => {
  it('stacks the rails at 390 px, and no part has a fixed width', () => {
    const { inspector, main } = mountAt(390);
    expect(row(main).style.flexDirection).toBe('column');
    expect(inspector.style.width).toBe('');
    expect(main.style.height).toBe('70vh'); // a stacked viewport needs a height of its own
  });
  it('keeps the three columns at 1440 px', () => {
    const { inspector, main } = mountAt(1440);
    expect(row(main).style.flexDirection).toBe('');
    expect(inspector.style.width).toBe('280px');
  });
});
