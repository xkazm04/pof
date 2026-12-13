/**
 * The lab's view vocabulary (pure, client- and server-safe). Spark game-cockpit, 2026-12-13.
 *
 * Three views, the same for EVERY game: the Cockpit (the game's home + its rooms, the default),
 * Studio (design sessions, Phase B) and Production (the pipeline tooling behind a sub-tab:
 * Catalogs / Matrix / Canon, today's screens unchanged). The persisted prefs (`useLabPrefs`) and the
 * address codec (`labRoute`) both read it, so a stored view and a link's `v=` migrate the same way.
 */
export type LabView = 'cockpit' | 'studio' | 'production';
export const LAB_VIEWS: readonly LabView[] = ['cockpit', 'studio', 'production'];

/** Production's sub-tabs — the Catalogs (composition), Matrix and Canon screens. */
export type ProductionTab = 'catalogs' | 'matrix' | 'canon';
export const PRODUCTION_TABS: readonly ProductionTab[] = ['catalogs', 'matrix', 'canon'];

export function isLabView(v: unknown): v is LabView {
  return v === 'cockpit' || v === 'studio' || v === 'production';
}

export function isProductionTab(v: unknown): v is ProductionTab {
  return v === 'catalogs' || v === 'matrix' || v === 'canon';
}

/**
 * A view name from the four-view shell (a stored pref or an old link's `v=`), mapped onto today's:
 * `catalogs|matrix|canon` -> Production + that sub-tab, `game` -> Cockpit. Anything else (a current
 * name included) -> null.
 */
export function legacyView(v: unknown): { view: LabView; tab?: ProductionTab } | null {
  if (isProductionTab(v)) return { view: 'production', tab: v };
  if (v === 'game') return { view: 'cockpit' };
  return null;
}
