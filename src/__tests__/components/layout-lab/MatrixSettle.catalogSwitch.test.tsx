/**
 * The Matrix stays mounted while its catalog changes, and Apply posts the catalog ON SCREEN with the
 * drop count of the preview. A preview read for one catalog must not arm Apply for the next one.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { MatrixSettle } from '@/components/layout-lab/MatrixSettle';
import { LIGHT } from '@/components/layout-lab/theme';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const plan = { passes: [], totals: { lifts: 2, drops: 0 } };
const body = (catalogId: string) => ({ catalogId, plan, bindIcons: { library: 0, examined: 0, bound: 0, changed: 0, skipped: 0, results: [] }, remaining: [] });

describe('MatrixSettle across a catalog switch', () => {
  it('drops the preview of the previous catalog, so nothing unseen can be applied', async () => {
    const fetchMock = vi.fn(async () => ({ json: async () => ({ success: true, data: body('items') }) }));
    vi.stubGlobal('fetch', fetchMock);
    const { rerender } = render(<MatrixSettle t={LIGHT} catalogId="items" />);
    fireEvent.click(screen.getByTestId('settle-preview'));
    await waitFor(() => expect((screen.getByTestId('settle-apply') as HTMLButtonElement).disabled).toBe(false));

    rerender(<MatrixSettle t={LIGHT} catalogId="bestiary" />);
    expect((screen.getByTestId('settle-apply') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('settle-plan')).toBeNull();
    fireEvent.click(screen.getByTestId('settle-apply'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ignores a preview that lands after the switch', async () => {
    let land!: (v: unknown) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((r) => { land = r; })));
    const { rerender } = render(<MatrixSettle t={LIGHT} catalogId="items" />);
    fireEvent.click(screen.getByTestId('settle-preview'));
    rerender(<MatrixSettle t={LIGHT} catalogId="bestiary" />);
    land({ json: async () => ({ success: true, data: body('items') }) });
    await new Promise((r) => setTimeout(r, 20));
    expect((screen.getByTestId('settle-apply') as HTMLButtonElement).disabled).toBe(true);
  });
});
