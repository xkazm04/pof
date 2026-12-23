import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, renderHook, within, waitFor } from '@testing-library/react';

// next/font is a Next compiler transform; stub it for the vitest environment.
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

// Fully static framer-motion: AnimatePresence mode="wait" holds the entering view until
// an exit animation that never fires under jsdom, and real motion.* run rAF animations that
// can throw on detached nodes — both make cross-view swaps hang. Render plain elements.
vi.mock('framer-motion', async () => {
  const React = await import('react');
  const strip = (p: Record<string, unknown>) => {
    const { initial, animate, exit, transition, whileHover, whileTap, whileInView, layout, variants, drag, ...rest } = p;
    void initial; void animate; void exit; void transition; void whileHover; void whileTap; void whileInView; void layout; void variants; void drag;
    return rest;
  };
  // ONE stable component per tag, like the real `motion.div`: a fresh function per property
  // read would be a new component TYPE on every render, remounting the whole view subtree
  // (and the 2,574-cell Matrix grid) on each LayoutLab re-render and detaching any node a
  // test had just found.
  const byTag = new Map<string, (props: Record<string, unknown>) => React.ReactElement>();
  const motion = new Proxy({}, {
    get: (_t, tag: string) => {
      if (!byTag.has(tag)) byTag.set(tag, (props: Record<string, unknown>) => React.createElement(tag, strip(props)));
      return byTag.get(tag);
    },
  });
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    motion,
    useReducedMotion: () => true,
  };
});

// No server round-trips — keep the matrix/baseline artifact fetches deterministic (empty)
// so a view swap never awaits the network (which can hang under a leaked timer/env).
vi.mock('@/components/layout-lab/labArtifactClient', () => ({
  fetchArtifacts: vi.fn().mockResolvedValue([]),
  fetchArtifactsResult: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  // The cross-catalog coach reads the blob-free verdict projection, not the artifacts.
  fetchStepSummaryResult: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  fetchAllStepSummariesResult: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  postArtifact: vi.fn().mockResolvedValue(undefined),
  drainGates: vi.fn().mockResolvedValue(null),
  drainCatalogGates: vi.fn().mockResolvedValue({ kind: 'ok', summary: { ran: 0, passed: 0, failed: 0, skipped: 0, results: [] } }),
  // RunnerChip in the lab shell polls the drain lease on mount → null = idle/unknown (no network in tests).
  fetchDrainLease: vi.fn().mockResolvedValue(null),
}));

import { LayoutLab } from '@/components/layout-lab/LayoutLab';
import { useLabDetail } from '@/components/layout-lab/useLabCatalogData';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';
import { _resetArtifactCache, getCachedArtifacts } from '@/components/layout-lab/labArtifactCache';

const PREFS_KEY = 'pof-lab-prefs';
const readPrefs = () => JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
const pipeline = () => screen.getByRole('list', { name: /pipeline/i });
/**
 * A Matrix node, found only once the catalog's artifact fetch has LANDED. Before its effect
 * runs, the Matrix paints one grid from the empty cache entry, then swaps it for the loading
 * skeleton and back — a node found in that first paint is detached by the time it is clicked.
 */
const matrixGrid = (container: HTMLElement, selector: string) =>
  waitFor(() => {
    expect(getCachedArtifacts('items').loaded).toBe(true);
    const el = container.querySelector(selector);
    expect(el).toBeTruthy();
    return el as HTMLElement;
  });

/**
 * Direction 1 — "the lab never forgets": navigation state is owned by LayoutLab (single
 * source of truth), so it survives the view toggles that remount Baseline, the matrix
 * dropdown writes through to the same catalogId, a jump is consumed exactly once (never
 * replayed stale), and every open persists last-location the same way a tree click does.
 */
// Each case renders the whole LayoutLab and swaps to the Matrix (a full entity×step grid) —
// legitimately heavy, and CPU-starved when the suite runs many files in parallel workers.
// No local timeout: the file inherits the global budget in vitest.config.ts (the Matrix render here is ~12 s solo, so a 20 s override flaked under full-suite load).
describe('LayoutLab navigation state truth', () => {
  afterEach(cleanup);
  beforeEach(() => {
    useLabPipelineStore.setState({ byEntity: {} });
    // The artifact cache is module-level: without a reset each case depends on an EARLIER
    // case having warmed it (the Matrix grid is a skeleton until the fetch lands), so a case
    // run alone could not find a cell. Every Matrix case awaits its own fetch instead.
    _resetArtifactCache();
    localStorage.clear();
    // The lab opens on the Cockpit since spark game-cockpit; these cases drive Production's screens.
    localStorage.setItem(PREFS_KEY, JSON.stringify({ themeId: 'light', lastView: 'production' }));
  });

  it('retains the step position across a catalogs → matrix → catalogs view toggle', () => {
    render(<LayoutLab />);
    // Jump to the Economy step (not the default step 0).
    fireEvent.click(within(pipeline()).getByRole('button', { name: /Economy/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Economy' })).toBeTruthy();
    // Toggle away to the Matrix and back — Baseline remounts, but the step must persist.
    fireEvent.click(screen.getByRole('button', { name: 'Matrix' }));
    fireEvent.click(screen.getByRole('button', { name: 'Catalogs' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Economy' })).toBeTruthy();
  });

  it('syncs the matrix catalog selection back to the single-source catalogId', () => {
    render(<LayoutLab />);
    fireEvent.click(screen.getByRole('button', { name: 'Matrix' }));
    const select = screen.getByLabelText('Catalog') as HTMLSelectElement;
    // Pick any catalog other than the default 'items'.
    const other = Array.from(select.options).map((o) => o.value).find((v) => v && v !== 'items')!;
    expect(other).toBeTruthy();
    fireEvent.change(select, { target: { value: other } });
    // The controlled select now reflects the single-source catalogId (write-through).
    expect(select.value).toBe(other);
    // Back on the Catalogs tab the composition view is on the SAME catalog, not the old fork.
    fireEvent.click(screen.getByRole('button', { name: 'Catalogs' }));
    expect(screen.getByText(`sheet · ${other}`)).toBeTruthy();
  });

  it('consumes a matrix jump exactly once — a later manual step change is not overwritten', async () => {
    const { result } = renderHook(() => useLabDetail('items'));
    const firstId = result.current!.entities[0].id;
    const { container } = render(<LayoutLab />);
    // Jump from the first entity's Economy cell (a non-zero step).
    fireEvent.click(screen.getByRole('button', { name: 'Matrix' }));
    fireEvent.click(await matrixGrid(container, `[data-cell="${firstId}::Economy"]`));
    expect(screen.getByRole('heading', { level: 2, name: 'Economy' })).toBeTruthy();
    // The user then manually selects step 0 (Concept Brief).
    fireEvent.click(within(pipeline()).getByRole('button', { name: /Concept Brief/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Concept Brief' })).toBeTruthy();
    // Toggle view and back: the stale jump must NOT replay (still Concept Brief).
    fireEvent.click(screen.getByRole('button', { name: 'Matrix' }));
    fireEvent.click(screen.getByRole('button', { name: 'Catalogs' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Concept Brief' })).toBeTruthy();
  });

  it('lab search opens on Ctrl+K and jumps through the SAME lifted nav (persistence intact)', () => {
    const { result } = renderHook(() => useLabDetail('items'));
    const target = result.current!.entities[1] ?? result.current!.entities[0];
    render(<LayoutLab />);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = screen.getByTestId('lab-search-input');
    fireEvent.change(input, { target: { value: target.name.toLowerCase() } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // It went through `navigateTo`, so the composition view moved AND last-location persisted.
    expect(screen.getByRole('heading', { level: 1, name: target.name })).toBeTruthy();
    const prefs = readPrefs();
    expect(prefs.lastCatalogId).toBe('items');
    expect(prefs.lastEntityId).toBe(target.id);
  });

  it('reconciles a restored entity id that no longer exists — no consumer sees a phantom', () => {
    const { result } = renderHook(() => useLabDetail('items'));
    const real = result.current!.entities[0];
    // A persisted last-location pointing at an entity that has since been removed.
    localStorage.setItem(PREFS_KEY, JSON.stringify({ themeId: 'light', lastView: 'production', lastCatalogId: 'items', lastEntityId: 'ghost-entity-gone' }));

    const { container } = render(<LayoutLab />);
    // Render falls back to the first real entity…
    expect(screen.getByRole('heading', { level: 1, name: real.name })).toBeTruthy();
    // …and so does STATE — the phantom id must not survive anywhere.
    expect(container.querySelector('[data-lab-root]')?.getAttribute('data-lab-entity')).toBe(real.id);

    // …and STATE converged to it too: a step search resolves its hit against the entity
    // that is actually on screen (the phantom id would have resolved elsewhere).
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = screen.getByTestId('lab-search-input');
    fireEvent.change(input, { target: { value: 'economy' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(readPrefs().lastEntityId).toBe(real.id);
    expect(screen.getByRole('heading', { level: 1, name: real.name })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Economy' })).toBeTruthy();
  });

  /**
   * "The daily driver reopens where you left off" was only ever half true: catalog and
   * entity were stored, `stepIdx` initialised to 0. Every reload — and every return from
   * the full-page jump to /status or /3d — dropped you at step 01 of a pipeline that can
   * be 20 steps long. These pin the whole location, and pin that a restored index which
   * outlived its pipeline can never land the canvas on an undefined step.
   */
  describe('restores the step position it left off at', () => {
    const itemsSteps = () => renderHook(() => useLabDetail('items')).result.current!.steps;

    it('reopens on the stored step index, not step 01', () => {
      const steps = itemsSteps();
      const target = steps.indexOf('Economy');
      expect(target).toBeGreaterThan(0);
      localStorage.setItem(PREFS_KEY, JSON.stringify({ themeId: 'light', lastView: 'production', lastCatalogId: 'items', lastStepIdx: target }));

      render(<LayoutLab />);
      expect(screen.getByRole('heading', { level: 2, name: 'Economy' })).toBeTruthy();
    });

    it('persists the step position on a rail click', () => {
      const target = itemsSteps().indexOf('Economy');
      render(<LayoutLab />);
      fireEvent.click(within(pipeline()).getByRole('button', { name: /Economy/ }));
      expect(readPrefs().lastStepIdx).toBe(target);
    });

    it('falls back to step 01 when the stored index outran the pipeline — and writes nothing', () => {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ themeId: 'light', lastView: 'production', lastCatalogId: 'items', lastStepIdx: 999 }));

      render(<LayoutLab />);
      // Step 01, and a REAL step heading — never an undefined-step blank canvas.
      expect(screen.getByText(/^Step 01 \//)).toBeTruthy();
      expect(screen.getByRole('heading', { level: 2, name: itemsSteps()[0] })).toBeTruthy();
      // The render-phase fallback performed NO write: the bogus value is neither re-persisted
      // nor rewritten, because a render must not touch localStorage.
      expect(readPrefs().lastStepIdx).toBe(999);
    });

    it('a negative / non-integer stored index is rejected at parse, not adopted', () => {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ themeId: 'light', lastView: 'production', lastCatalogId: 'items', lastStepIdx: -3 }));
      render(<LayoutLab />);
      expect(screen.getByText(/^Step 01 \//)).toBeTruthy();
    });

    it('reopens in the view it left off in, and persists a view switch', () => {
      render(<LayoutLab />);
      fireEvent.click(screen.getByRole('button', { name: 'Matrix' }));
      // Matrix is Production's sub-tab now: the view and the sub-tab persist as two fields.
      expect(readPrefs().lastView).toBe('production');
      expect(readPrefs().lastProductionTab).toBe('matrix');

      cleanup();
      render(<LayoutLab />);
      // The Matrix's catalog picker — proof the stored view was adopted, not the default.
      expect(screen.getByLabelText('Catalog')).toBeTruthy();
    });
  });

  it('persists last-location on a matrix open the same way a tree click does', async () => {
    const { result } = renderHook(() => useLabDetail('items'));
    const firstEntity = result.current!.entities[0];
    const { container } = render(<LayoutLab />);
    fireEvent.click(screen.getByRole('button', { name: 'Matrix' }));
    // Open the first entity from the matrix (row-name button → onOpenStep at step 0).
    const progress = await matrixGrid(container, `[data-testid="matrix-progress-${firstEntity.id}"]`);
    fireEvent.click(within(progress.closest('button')!).getByText(firstEntity.name));
    const prefs = readPrefs();
    expect(prefs.lastCatalogId).toBe('items');
    expect(prefs.lastEntityId).toBe(firstEntity.id);
  });
});
