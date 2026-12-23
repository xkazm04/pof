/**
 * The tree has one tab stop and a cursor that arrows move. The browser's focus has to go with that cursor:
 * otherwise the ring stays on the old row, a screen reader says nothing, and Enter opens a row that is not
 * the focused one. The rule lives in `useRovingFocus`, so the tree and the pipeline rail share it.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { CatalogTree } from '@/components/layout-lab/CatalogTree';
import { LIGHT } from '@/components/layout-lab/theme';

afterEach(cleanup);

const groups = [{ category: 'Core', catalogs: [
  { catalogId: 'items', label: 'Items', description: '', total: 2 },
  { catalogId: 'spellbook', label: 'Spellbook', description: '', total: 6 },
] }];
const entities = [
  { id: 'e1', name: 'Alpha', lifecycle: 'planned' as const },
  { id: 'e2', name: 'Beta', lifecycle: 'planned' as const },
] as never;
const mount = (onSelectEntity = vi.fn()) => {
  render(<CatalogTree t={LIGHT} groups={groups} selectedCatalogId="items" entities={entities} selectedEntityId={null}
    onSelectCatalog={() => {}} onSelectEntity={onSelectEntity} />);
  return onSelectEntity;
};
const row = (name: RegExp) => screen.getByRole('treeitem', { name });

describe('CatalogTree keyboard focus', () => {
  it('ArrowDown and ArrowUp move the focus, not only the tab stop', () => {
    mount();
    const items = screen.getByTestId('harness-catalog-items');
    items.focus();
    fireEvent.keyDown(items, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(row(/^Alpha/));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(row(/^Beta/));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(row(/^Alpha/));
  });

  it('starts from the row that has the focus, and Enter opens that row', () => {
    const pick = mount();
    row(/^Beta/).focus(); // a mouse click focuses a row without moving the stored cursor
    fireEvent.keyDown(row(/^Beta/), { key: 'Enter' });
    expect(pick).toHaveBeenLastCalledWith('e2');
    fireEvent.keyDown(row(/^Beta/), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(row(/^Alpha/));
  });

  it('leaves Ctrl, Cmd and Alt combinations to the page', () => {
    mount();
    row(/^Alpha/).focus();
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(fireEvent.keyDown(row(/^Alpha/), { key: 'k', ...mod })).toBe(true); // not default-prevented
      expect(document.activeElement).toBe(row(/^Alpha/));
    }
  });
});
