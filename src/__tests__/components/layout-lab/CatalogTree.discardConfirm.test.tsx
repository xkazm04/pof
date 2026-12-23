/**
 * Discarding a draft deletes its saved artifacts and its saved entity on the server, with no undo. It asks
 * first, through the shared ConfirmDialog, as entity Reset and canon Delete do, and its button names the draft.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { CatalogTree } from '@/components/layout-lab/CatalogTree';
import { LIGHT } from '@/components/layout-lab/theme';
import { useCatalogStore } from '@/stores/catalogStore';

const ID = 'draft-items-1';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); useCatalogStore.setState({ draftEntitiesByCatalog: {} }); });

function mount() {
  const fetchMock = vi.fn(async (...a: [string]) => { void a; return { ok: true, status: 200, json: async () => ({ success: true, data: { deleted: 1 } }) } as unknown as Response; });
  vi.stubGlobal('fetch', fetchMock);
  useCatalogStore.setState({ draftEntitiesByCatalog: { items: { [ID]: { id: ID, catalogId: 'items', name: 'Iron Hatchet', categoryPath: [], tags: [], lifecycle: 'planned' } } } });
  render(<CatalogTree t={LIGHT} groups={[{ category: 'Core', catalogs: [{ catalogId: 'items', label: 'Items', description: '', total: 1 }] }]} selectedCatalogId="items"
    entities={[{ id: ID, name: 'Iron Hatchet', lifecycle: 'planned', data: {} }]} selectedEntityId={null} onSelectCatalog={() => {}} onSelectEntity={() => {}} />);
  return fetchMock;
}
const deletes = (f: ReturnType<typeof mount>) => f.mock.calls.filter(([u]) => String(u).startsWith('/api/')).length;

describe('discarding a draft asks first', () => {
  it('the first click deletes nothing; Cancel keeps the draft', () => {
    const f = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft Iron Hatchet' }));
    expect(deletes(f)).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deletes(f)).toBe(0);
    expect(useCatalogStore.getState().draftEntitiesByCatalog.items?.[ID]).toBeDefined();
  });

  it('confirming deletes both records', async () => {
    const f = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft Iron Hatchet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    await waitFor(() => expect(deletes(f)).toBe(2));
    await waitFor(() => expect(useCatalogStore.getState().draftEntitiesByCatalog.items?.[ID]).toBeUndefined());
  });
});
