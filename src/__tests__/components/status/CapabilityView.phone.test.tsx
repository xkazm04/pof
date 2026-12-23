/** A phone has no room for three columns: the row's parts stack, and the column legend goes. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { CapabilityView } from '@/components/status/CapabilityView';

vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});
vi.mock('@/lib/api-utils', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  tryApiFetch: vi.fn(async (url: string) => ({ ok: true, data: url.includes('all=1') ? { catalogs: {} } : [] })),
}));
afterEach(cleanup);

describe('CapabilityView below the md breakpoint', () => {
  it('sets the three tracks from md up only, on the rows and on the legend above them', async () => {
    render(<CapabilityView onFilterClass={vi.fn()} />);
    const row = (await screen.findByText('Text & Systems Design', {}, { timeout: 30_000 })).closest('button') as HTMLElement;
    const legend = screen.getByText('where the wall is').parentElement as HTMLElement;
    for (const el of [row, legend]) {
      expect(el.style.gridTemplateColumns, 'an inline track list has no breakpoint').toBe('');
      expect(el.className).toContain('md:grid-cols-');
    }
    expect(row.className.split(' ')).toContain('grid');
    expect(legend.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'md:grid']));
    const tracks = (el: HTMLElement) => el.className.split(' ').find((c) => c.startsWith('md:grid-cols-'));
    expect(tracks(row)).toBe(tracks(legend));
  });
});
