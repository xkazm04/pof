/**
 * A game with no code seeds gets every entity from one read. When that read fails, "no entities yet" is
 * false: the tree and the Matrix say the read failed, why, and offer Retry.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, renderHook } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { usePersistedEntityHydration, usePersistedEntityRead } from '@/components/layout-lab/hooks/usePersistedEntityHydration';
import { SavedEntitiesNotice } from '@/components/layout-lab/SavedEntitiesNotice';
import { useCatalogStore } from '@/stores/catalogStore';

const good = { catalogId: 'bestiary', entityId: 'saved-1', source: 'intake', entity: { name: 'Ok', categoryPath: [], tags: [], lifecycle: 'planned' } };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); useCatalogStore.setState({ draftEntitiesByCatalog: {} }); usePersistedEntityRead.setState({ error: null }); });
const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('the read of saved entities', () => {
  it('a failure is shown with its reason, and Retry reads again and clears it', async () => {
    const fetchMock = vi.fn(async () => answer({ success: false, error: 'database is locked' }));
    vi.stubGlobal('fetch', fetchMock);
    renderHook(() => usePersistedEntityHydration());
    render(<SavedEntitiesNotice />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('database is locked'));

    fetchMock.mockImplementation(async () => answer({ success: true, data: { entities: [good] } }));
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(useCatalogStore.getState().draftEntitiesByCatalog.bestiary?.['saved-1']).toBeDefined();
  });

  it('a wrong-shaped answer counts as a failure too', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ success: true, data: { nope: 1 } })));
    renderHook(() => usePersistedEntityHydration());
    await waitFor(() => expect(usePersistedEntityRead.getState().error).toBeTruthy());
  });
});
