// @vitest-environment jsdom
/**
 * Spark game-cockpit (2026-12-13): the lab's four views (catalogs / matrix / canon / game) became three
 * (cockpit / studio / production) with Production's sub-tab. A stored blob from before must reopen where it
 * was: `catalogs|matrix|canon` -> Production on that sub-tab, `game` -> Cockpit; and the next write persists
 * the new shape (the old value is not carried forward).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { parseLabPrefs, setLabPrefs } from '@/components/layout-lab/hooks/useLabPrefs';

const KEY = 'pof-lab-prefs';
afterEach(() => { localStorage.clear(); });

describe('lab prefs — view migration', () => {
  it.each([
    ['catalogs', { lastView: 'production', lastProductionTab: 'catalogs' }],
    ['matrix', { lastView: 'production', lastProductionTab: 'matrix' }],
    ['canon', { lastView: 'production', lastProductionTab: 'canon' }],
  ])('a stored `%s` reopens Production on that sub-tab', (old, expected) => {
    expect(parseLabPrefs(JSON.stringify({ themeId: 'dark', lastView: old, lastCatalogId: 'items' })))
      .toMatchObject({ themeId: 'dark', lastCatalogId: 'items', ...expected });
  });

  it('a stored `game` reopens the Cockpit (no sub-tab invented)', () => {
    const p = parseLabPrefs(JSON.stringify({ themeId: 'light', lastView: 'game' }));
    expect(p.lastView).toBe('cockpit');
    expect(p).not.toHaveProperty('lastProductionTab');
  });

  it('current values pass through; junk is dropped, never adopted', () => {
    expect(parseLabPrefs(JSON.stringify({ themeId: 'light', lastView: 'studio', lastProductionTab: 'canon' })))
      .toMatchObject({ lastView: 'studio', lastProductionTab: 'canon' });
    const junk = parseLabPrefs(JSON.stringify({ themeId: 'light', lastView: 'bogus', lastProductionTab: 'nope' }));
    expect(junk).not.toHaveProperty('lastView');
    expect(junk).not.toHaveProperty('lastProductionTab');
  });

  it('the next write persists the migrated shape', () => {
    localStorage.setItem(KEY, JSON.stringify({ themeId: 'light', lastView: 'matrix' }));
    setLabPrefs({ themeId: 'dark' });
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    expect(stored).toMatchObject({ themeId: 'dark', lastView: 'production', lastProductionTab: 'matrix' });
  });
});
