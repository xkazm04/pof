'use client';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useCatalogStore } from '@/stores/catalogStore';
import { labRouteKey, labUrl, parseLabRoute, withoutLabParams, type LabRoute } from '@/lib/shell/labRoute';
import { entityStepList, resolveStepJump, toLabEntity } from '@/components/layout-lab/entityPipeline';
import { useLabPrefs } from '@/components/layout-lab/hooks/useLabPrefs';
import type { LabLocation } from '@/components/layout-lab/labLocation';
import { labEntitiesOf, type LabDetail } from '@/components/layout-lab/useLabCatalogData';
import { useActiveGame, useActiveGameStore } from '@/stores/activeGameStore';
import { poofTitle, usePageTitle } from '@/components/floor/shell/pageTitle';
import type { useLabLocation } from '@/components/layout-lab/hooks/useLabLocation';

type LabNav = ReturnType<typeof useLabLocation>['nav'];

/** Lab shells mounted in this document — the params are stripped only when the last one leaves. */
let mountedLabs = 0;

/** Room fields follow the address directly via useSyncExternalStore. Only shell moves need apply(). */
function covers(loc: LabRoute, route: LabRoute): boolean {
  return loc.catalogId === route.catalogId
    && (route.entityId === undefined || loc.entityId === route.entityId)
    && (route.step === undefined || loc.step === route.step)
    && (route.view === undefined || loc.view === route.view)
    && (route.tab === undefined || loc.tab === route.tab);
}

function write(kind: 'push' | 'replace', route: LabRoute): void {
  const url = labUrl(window.location.href, route);
  if (kind === 'push') window.history.pushState({}, '', url);
  else window.history.replaceState({}, '', url);
}

/**
 * Keeps the lab location and the address in step. `location` is the location ON SCREEN (the
 * resolved one, step as a label), or `null` until it has settled (prefs adopted); `apply`
 * moves the lab to an address — it must dispatch through the one navigate door.
 *
 * - Arrival: a parsed address outranks the persisted location and is applied; the entry is
 *   REPLACED once the location lands, never pushed. No / an unparseable address → the persisted
 *   location stays and the entry is replaced to name it.
 * - A catalog, entity, open or view move PUSHES one entry; a step-only move (a rail click, the
 *   step clamp) and an entity reconcile (the entity changed in the same commit as `universe`,
 *   the entity list it resolves against) REPLACE, so the URL bar is always a link to what is
 *   on screen and only user moves become history.
 * - A move made in the same commit as a `scope` change (the active GAME switched, and the
 *   location resolved away from a catalog the new game does not show) REPLACES: a game switch
 *   is not a history step (`activeGameStore` rewrites `g` in place for the same reason).
 * - popstate applies the entry's location and pushes nothing (Back/Forward never grow history).
 * - The lab's params leave with the lab: when it unmounts (shell switch), they are stripped
 *   from the entry it leaves behind. Deferred a microtask, so a StrictMode (or any immediate)
 *   remount keeps them.
 */
export function useLabRouteSync(location: LabRoute | null, apply: (route: LabRoute) => void, universe?: unknown, scope?: string): void {
  const prev = useRef<LabRoute | null>(null);
  const prevUniverse = useRef(universe);
  const prevScope = useRef(scope);
  const latest = useRef<LabRoute | null>(location);
  // The next location change came from the address (arrival / popstate): replace, never push.
  const fromAddress = useRef(false);
  const applyRef = useRef(apply);
  useEffect(() => { latest.current = location; applyRef.current = apply; });

  useEffect(() => {
    // A location that moved in the same commit as its entity universe (persisted entities
    // landing, an entity removed) is the render-time RECONCILE, not a user move.
    const reconciled = universe !== prevUniverse.current;
    prevUniverse.current = universe;
    const rescoped = scope !== prevScope.current;
    prevScope.current = scope;
    // `last === location`: a StrictMode effect re-run on the same commit — nothing moved.
    if (!location || prev.current === location) return;
    const last = prev.current;
    prev.current = location;
    if (!last) {
      const addressed = parseLabRoute(window.location.search, location.catalogId);
      if (addressed && !covers(location, addressed)) {
        fromAddress.current = true;
        applyRef.current(addressed);
      } else {
        write('replace', location);
      }
      return;
    }
    const wasAddress = fromAddress.current;
    fromAddress.current = false;
    // Landing from the address rewrites the entry to what is on screen even when the address
    // could not be fully honoured (e.g. an entity that no longer exists).
    if (labRouteKey(last) === labRouteKey(location) && !wasAddress) return;
    const moved = last.catalogId !== location.catalogId || last.view !== location.view || last.tab !== location.tab;
    const section = moved || (last.entityId !== location.entityId && !reconciled);
    write(section && !wasAddress && !rescoped ? 'push' : 'replace', location);
  }, [location, universe, scope]);

  useEffect(() => {
    mountedLabs += 1;
    const onPop = () => {
      const here = latest.current;
      const addressed = parseLabRoute(window.location.search, here?.catalogId);
      if (!addressed || !here || covers(here, addressed)) return;
      fromAddress.current = true;
      applyRef.current(addressed);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      mountedLabs -= 1;
      window.removeEventListener('popstate', onPop);
      queueMicrotask(() => {
        if (mountedLabs > 0) return;
        const url = withoutLabParams(window.location.href);
        if (url) window.history.replaceState({}, '', url);
      });
    };
  }, []);
}

/** The browser tab names Studio or the Production screen on show. The Cockpit names its own places (`null`). */
function labTitle(loc: LabLocation, detail: LabDetail | null, game: string): string | null {
  if (loc.view === 'cockpit') return null;
  if (loc.view === 'studio') return poofTitle('Studio', game);
  if (loc.tab === 'canon') return poofTitle('Canon', game);
  const catalog = detail?.catalog.label;
  if (loc.tab === 'matrix') return poofTitle('Matrix', catalog, game);
  return poofTitle(detail?.entities.find((e) => e.id === loc.entityId)?.name ?? 'Catalogs', catalog, game);
}

/**
 * LayoutLab's binding: derives the on-screen address from the resolved location (step index →
 * the entity's own step LABEL) and applies an address through `nav` — the one navigate door.
 */
export function useLabAddress(loc: LabLocation, detail: LabDetail | null, nav: LabNav, scope?: string): void {
  const { hydrated } = useLabPrefs();
  const { game } = useActiveGame();
  usePageTitle(hydrated ? labTitle(loc, detail, game.title) : null);
  const route = useMemo<LabRoute | null>(() => {
    if (!hydrated) return null;
    const entity = detail?.entities.find((e) => e.id === loc.entityId);
    const step = detail ? entityStepList(loc.catalogId, entity, detail.steps)[loc.stepIdx] : undefined;
    // The sub-tab travels only with Production (`t=`); the Cockpit and Studio addresses do not name it.
    return {
      catalogId: loc.catalogId, ...(loc.entityId ? { entityId: loc.entityId } : {}), ...(step ? { step } : {}),
      view: loc.view, ...(loc.view === 'production' ? { tab: loc.tab } : {}),
    };
  }, [hydrated, loc, detail]);

  const apply = useCallback((r: LabRoute) => {
    const { entitiesByCatalog, draftEntitiesByCatalog } = useCatalogStore.getState();
    // The ACTIVE game's set — the one the tree lists. Every game's rows used to be searched, so a
    // step-only address under GTAI jumped to a PoF seed the GTAI tree does not show.
    const { gameId } = useActiveGameStore.getState();
    const entities = labEntitiesOf(entitiesByCatalog[r.catalogId], draftEntitiesByCatalog[r.catalogId], gameId).map(toLabEntity);
    if (r.entityId) {
      const idx = r.step ? entityStepList(r.catalogId, entities.find((e) => e.id === r.entityId)).indexOf(r.step) : 0;
      nav.open(r.catalogId, r.entityId, Math.max(0, idx));
    } else {
      const jump = r.step ? resolveStepJump(r.catalogId, r.step, entities, null) : null;
      if (jump) nav.open(r.catalogId, jump.entityId, jump.stepIndex);
      else nav.catalog(r.catalogId);
    }
    // `open` lands on Production > Catalogs; an address naming another view or sub-tab moves there
    // after it (a bare `v=production` keeps the sub-tab the location already holds).
    if (r.view === 'production' && r.tab) nav.tab(r.tab);
    else if (r.view) nav.view(r.view);
  }, [nav]);

  useLabRouteSync(route, apply, detail?.entities, scope);
}
