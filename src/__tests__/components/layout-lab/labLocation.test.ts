/**
 * scan-sweep --challenge lab-shell-and-navigation/A — the lab's location rules as ONE pure
 * reducer. Where the lab is (catalog, entity, step, view) used to be written through five
 * hand-paired setter+setPrefs callbacks and three render-phase bail-outs, pinned only by
 * 10-second whole-shell mounts. These pin each rule at the unit rung.
 *
 * Spark game-cockpit (2026-12-13): the view is one of Cockpit / Studio / Production, and the old
 * Catalogs / Matrix / Canon screens are Production's `tab` — so `open` lands on Production > Catalogs
 * and persists both fields, and a `tab` move opens Production on that sub-tab.
 */
import { describe, it, expect } from 'vitest';
import {
  reduceLocation, resolveLocation, adoptPrefs, DEFAULT_LOCATION, type LabLocation,
} from '@/components/layout-lab/labLocation';

const at = (over: Partial<LabLocation> = {}): LabLocation =>
  ({ catalogId: 'items', entityId: 'x', stepIdx: 5, view: 'production', tab: 'matrix', ...over });

describe('reduceLocation — one navigate door, one prefs patch per action', () => {
  it('every game opens on its Cockpit', () => {
    expect(DEFAULT_LOCATION.view).toBe('cockpit');
  });

  it('a catalog switch resets entity + step, keeps the view, and persists exactly the three reset fields', () => {
    const { loc, patch } = reduceLocation(at(), { type: 'catalog', catalogId: 'bestiary' });
    expect(loc).toEqual({ catalogId: 'bestiary', entityId: null, stepIdx: 0, view: 'production', tab: 'matrix' });
    expect(patch).toStrictEqual({ lastCatalogId: 'bestiary', lastEntityId: null, lastStepIdx: 0 });
  });

  it('open lands on Production > Catalogs and persists the location, the view and the sub-tab', () => {
    const { loc, patch } = reduceLocation(at({ view: 'cockpit' }), { type: 'open', catalogId: 'items', entityId: 'e2', stepIdx: 4 });
    expect(loc).toEqual({ catalogId: 'items', entityId: 'e2', stepIdx: 4, view: 'production', tab: 'catalogs' });
    expect(patch).toStrictEqual({ lastCatalogId: 'items', lastEntityId: 'e2', lastStepIdx: 4, lastView: 'production', lastProductionTab: 'catalogs' });
  });

  it('a step move persists only the step; a view switch persists only the view and keeps the sub-tab', () => {
    const step = reduceLocation(at(), { type: 'step', stepIdx: 3 });
    expect(step.loc).toEqual(at({ stepIdx: 3 }));
    expect(step.patch).toStrictEqual({ lastStepIdx: 3 });
    const view = reduceLocation(at(), { type: 'view', view: 'cockpit' });
    expect(view.loc).toEqual(at({ view: 'cockpit' }));
    expect(view.patch).toStrictEqual({ lastView: 'cockpit' });
  });

  it('a sub-tab move opens Production on that tab and persists both', () => {
    const { loc, patch } = reduceLocation(at({ view: 'studio' }), { type: 'tab', tab: 'canon' });
    expect(loc).toEqual(at({ view: 'production', tab: 'canon' }));
    expect(patch).toStrictEqual({ lastView: 'production', lastProductionTab: 'canon' });
  });

  it('an entity pick resets the step and persists entity + step', () => {
    const { loc, patch } = reduceLocation(at(), { type: 'entity', entityId: 'e9' });
    expect(loc).toEqual(at({ entityId: 'e9', stepIdx: 0 }));
    expect(patch).toStrictEqual({ lastEntityId: 'e9', lastStepIdx: 0 });
  });
});

describe('resolveLocation — entity reconcile + step clamp as a derivation, never a write', () => {
  const a = { id: 'a' };
  const b = { id: 'b' };
  const stepCountOf = (e: { id: string } | undefined) => (e?.id === 'a' || e?.id === 'b' ? 12 : 0);

  it('a phantom entity falls back to the first real one and an index past ITS list clamps to 0', () => {
    const loc = at({ entityId: 'ghost', stepIdx: 12, tab: 'catalogs' });
    const resolved = resolveLocation(loc, [a, b], stepCountOf);
    expect(resolved).toEqual({ catalogId: 'items', entityId: 'a', stepIdx: 0, view: 'production', tab: 'catalogs' });
    // A derivation returns a location only — never a prefs patch (a render must not write localStorage).
    expect(resolved).not.toHaveProperty('patch');
    expect(Object.keys(resolved).sort()).toEqual(['catalogId', 'entityId', 'stepIdx', 'tab', 'view']);
  });

  it('returns the SAME object when nothing needs resolving', () => {
    const loc = at({ entityId: 'b', stepIdx: 11 });
    expect(resolveLocation(loc, [a, b], stepCountOf)).toBe(loc);
  });

  it('with no entity list (detail not loaded) any non-zero step clamps and the entity is left alone', () => {
    const loc = at({ entityId: null, stepIdx: 3 });
    expect(resolveLocation(loc, undefined, () => 0)).toEqual(at({ entityId: null, stepIdx: 0 }));
  });
});

describe('adoptPrefs — the one-time restore of the stored location', () => {
  it('adopts every stored location field', () => {
    const prefs = { themeId: 'light' as const, lastCatalogId: 'items', lastEntityId: 'e1', lastStepIdx: 4, lastView: 'production' as const, lastProductionTab: 'matrix' as const };
    expect(adoptPrefs(DEFAULT_LOCATION, prefs)).toEqual({ catalogId: 'items', entityId: 'e1', stepIdx: 4, view: 'production', tab: 'matrix' });
  });

  it('a blob with no location leaves the default untouched (same object)', () => {
    expect(adoptPrefs(DEFAULT_LOCATION, { themeId: 'light' })).toBe(DEFAULT_LOCATION);
  });
});
