'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useLabCatalogData } from './useLabCatalogData';
import { usePersistedEntityHydration } from './hooks/usePersistedEntityHydration';
import { Baseline } from './Baseline';
import { CanonView } from './CanonView';
import { CatalogMatrix } from './CatalogMatrix';
import { WorkQueueStrip, useLabWorkQueue } from './WorkQueueStrip';
import { GlobalCoach } from './GlobalCoach';
import { LabSearch, useLabSearchShortcut } from './LabSearch';
import { LabRouteLinks } from './LabRouteLinks';
import { LAB_THEMES, LIGHT, themeAttr } from './theme';
import { labFontVars } from './fonts';
import { LabBridgeStrip } from './LabBridgeStrip';
import { ActivityChip } from './ActivityChip';
import { OneShotPanel } from './one-shot/OneShotPanel';
import { useOneShotLabStore } from '@/stores/oneShotLabStore';
import { setupOneShotToastHandler } from './one-shot/toastHandler';
import { useCanonStore } from './canonStore';
import { requestShellSwitch } from '@/hooks/useLeaveGuard';
import { useLabPrefs, type LabView, type ProductionTab } from './hooks/useLabPrefs';
import { LAB_VIEWS, PRODUCTION_TABS } from '@/lib/shell/labViews';
import { useLabLocation } from './hooks/useLabLocation';
import { useLabAddress } from './hooks/useLabRouteSync';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import { GameSelector } from './GameSelector';
import { GameCockpit, useFloorPlanShown } from './game/cockpit/cockpit';
import { FloorHostContext, type FloorHost } from '@/components/floor/shell/host';
import { StudioView } from './StudioView';
import { LabOverflowMenu } from './LabOverflowMenu';
import { useActiveGame, useActiveGameUrlSync } from '@/stores/activeGameStore';

/**
 * UI identity lab (/layout). Consolidated to a single Blueprint baseline with a
 * Light (Blueprint drafting) / Dark (Studio palette + type) theme toggle.
 *
 * Game-first (spark game-cockpit, 2026-12-13): every game has three views — the Cockpit (default: the
 * game's home + rooms), Studio (design threads with the assistant: docs/architecture/studio.md) and Production (the pipeline tooling: the Catalogs
 * composition screen, the Matrix and Canon behind a sub-tab bar). The header keeps where-am-I (game +
 * view) on the left and search / status / theme on the right; everything else sits behind ONE "More".
 *
 * On the Cockpit's Overview the Floor Plan draws the page's only header (2026-12-21): this one steps aside and lends
 * it the parts it lacks through `FloorHostContext` (the other views, activity, the UE bridge for a UE game, More).
 */
export function LayoutLab() {
  const reduce = useReducedMotion();
  const groups = useLabCatalogData();
  // The ACTIVE game (URL `g` wins on arrival, the store remembers): every view below shows only it.
  useActiveGameUrlSync();
  const { gameId, game } = useActiveGame();
  // Persisted entities (other sessions' one-shots, /diablo ingests) join the tree.
  usePersistedEntityHydration();
  const { prefs, setPrefs } = useLabPrefs();
  const themeId = prefs.themeId;
  // WHERE the lab is (catalog + entity + step + view) is ONE value behind ONE navigate door:
  // every writer — tree, rail, matrix cell/row/dropdown, LabSearch, work queue, coach jump and
  // the one-shot toast's "Open" — dispatches through `nav` (see `labLocation.ts`), so persistence
  // and step-reset are identical on every path and every "open" lands on Production > Catalogs.
  // The location is owned HERE, not per-Baseline, so it survives the view toggles that remount
  // Baseline via AnimatePresence. `loc` is already resolved: a phantom entity and an out-of-range
  // step are derived away in render, never written back.
  const { loc, detail, nav } = useLabLocation();
  const { catalogId, entityId, stepIdx, view, tab } = loc;
  const screen: LabScreen = view === 'production' ? tab : view;
  // The location's ADDRESS (`/?legacy=0&c=&e=&s=<step label>&v=`): arrival opens it, section moves push,
  // step moves replace, Back/Forward re-apply through the same `nav` door (useLabRouteSync).
  useLabAddress(loc, detail, nav, gameId);
  // Lab-wide search (⌘/Ctrl+K or "/"), driving the SAME navigate door (`nav`).
  const [searchOpen, setSearchOpen] = useLabSearchShortcut();
  const theme = LAB_THEMES.find((t) => t.id === themeId) ?? LIGHT;
  const hydrate = useCanonStore((s) => s.hydrate);
  const setPanelOpen = useOneShotLabStore((s) => s.setPanelOpen);

  useEffect(() => { hydrate(); }, [hydrate]);

  useEffect(() => {
    const dispose = setupOneShotToastHandler();
    return () => dispose();
  }, []);

  const workQueue = useLabWorkQueue(catalogId, entityId, nav.open); // Matrix queue: Next opens each stop like a cell

  // Names this entry as the lab (legacy=0) before pushing legacy=1, so Back returns here.
  // The skip link's target: Baseline's <main id="lab-canvas"> exists only on the composed Catalogs
  // screen; every other screen (Cockpit, Studio, Matrix, Canon, the empty-game board) is reached at the
  // view wrapper.
  const skipTarget = screen === 'catalogs' && groups.length > 0 ? 'lab-canvas' : 'lab-view';

  const floorPlan = useFloorPlanShown() && view === 'cockpit';

  const switchToLegacy = useCallback(() => { requestShellSwitch('legacy'); }, []);
  // The header's drain lane opens a finished drain's catalog on the Matrix (drain runs live in labRunnerStore).
  const openDrain = useCallback((c: string) => { if (c !== catalogId) nav.catalog(c); nav.tab('matrix'); }, [catalogId, nav]);

  const ue = game.engine.kind === 'ue5';
  const floorHost = useMemo<FloorHost | null>(() => (floorPlan ? {
    openStudio: () => nav.view('studio'),
    openProduction: () => nav.view('production'),
    activity: <ActivityChip t={theme} onOpenDrain={openDrain} />,
    bridge: ue ? <LabBridgeStrip t={theme} /> : null,
    more: (
      <LabOverflowMenu>
        <Button onClick={() => setSearchOpen(true)} data-testid="lab-search-open" title="Search the pipelines: catalogs, entities, steps and pages">Search pipelines and pages</Button>
        <Button onClick={() => setPanelOpen(true)}>+ One-shot</Button>
        <Button onClick={switchToLegacy}>Legacy shell</Button>
        <LabRouteLinks />
      </LabOverflowMenu>
    ),
  } : null), [floorPlan, nav, theme, openDrain, ue, setSearchOpen, setPanelOpen, switchToLegacy]);

  // `data-lab-entity` publishes the RESOLVED entity (the same id LabSearch resolves step hits
  // against and Baseline renders), so "what is rendered" and "what the location says" stay
  // checkable rather than silently diverging.
  return (
    <div
      data-testid="harness-lab-ready"
      data-lab-root=""
      data-lab-entity={entityId ?? ''}
      data-theme={themeAttr(themeId)}
      className={labFontVars}
      style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--lab-bg)' }}
    >
      <a href={`#${skipTarget}`} className="focus-ring"
         style={{ position: 'fixed', left: 'var(--lab-s2)', top: 'var(--lab-s2)', zIndex: 50,
                  padding: 'var(--lab-s2) var(--lab-s3)', background: 'var(--lab-panel)',
                  border: '1px solid var(--lab-line)', color: 'var(--lab-ink)',
                  transform: 'translateY(-200%)', transition: 'transform var(--lab-dur) var(--lab-ease)' }}
         onFocus={(e) => { e.currentTarget.style.transform = 'translateY(0)'; }}
         onBlur={(e) => { e.currentTarget.style.transform = 'translateY(-200%)'; }}>
        Skip to canvas
      </a>
      {/* ── Title-block (Blueprint) / glass command bar (Studio) chrome ── */}
      {!floorPlan && <header
        style={{
          flex: '0 0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lab-s2)',
          padding: 'var(--lab-s2) var(--lab-s4)', background: 'var(--lab-panel)',
          borderBottom: '1px solid var(--lab-line)', boxShadow: 'var(--lab-elev-1)',
          ...(theme.glass ? { backdropFilter: 'blur(var(--lab-glass-blur))' } : {}),
        }}
      >
        {/* Left zone: WHERE — the game, then which of its three views. The zones never shrink below
            their content — the header WRAPS to a second row instead of painting one zone under another. */}
        <div style={{ flex: '1 0 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: 'var(--lab-s3)' }}>
          {/* "All pipelines" is a Production concern; the Cockpit and Studio do not list pipelines. */}
          {/* A registered game (WP-H1) has no pipelines or rooms yet: picking one opens its Cockpit (Overview only). */}
          <GameSelector hideShowAll={view !== 'production'} onRegisteredPicked={() => nav.view('cockpit')} />
          <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', background: 'var(--lab-line)' }} />
          <div role="group" aria-label="View" style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s1)' }}>
            {LAB_VIEWS.map((v) => (
              <Button key={v} current={view === v} onClick={() => nav.view(v)} data-testid={`lab-view-${v}`}>{VIEW_LABEL[v]}</Button>
            ))}
          </div>
        </div>
        {/* Right zone: search, what is running, the bridge, the theme — then everything else behind More. */}
        <div style={{ flex: '1 0 auto', minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 'var(--lab-s2)' }}>
          <Button
            onClick={() => setSearchOpen(true)}
            data-testid="lab-search-open"
            ariaLabel="Search catalogs, entities, pipeline steps and pages"
            title="Search (Ctrl+K)"
          >
            Search <span aria-hidden="true" style={{ color: 'var(--lab-muted)' }}>⌘K</span>
          </Button>
          {/* ONE affordance for "what is running right now" — the UE drain lease, the
              one-shot orchestrator and the forge's background polls in one vocabulary.
              (Replaces the old RunnerChip + LabJobsChip pair, which shared nothing.) */}
          <ActivityChip t={theme} onOpenDrain={openDrain} />
          <LabBridgeStrip t={theme} />
          <ThemeToggle themeId={themeId} onToggle={() => setPrefs({ themeId: themeId === 'light' ? 'dark' : 'light' })} />
          <LabOverflowMenu>
            <Button onClick={() => setPanelOpen(true)}>+ One-shot</Button>
            <Button onClick={switchToLegacy}>Legacy shell</Button>
            {/* Full-page jumps to the app's other surfaces — derived from NAVIGABLE_SURFACES
                and drawn distinctly (dashed, ↗) from the in-place actions above. */}
            <LabRouteLinks />
          </LabOverflowMenu>
        </div>
      </header>}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {view === 'production' && (
          <ProductionTabs tab={tab} onTab={nav.tab} catalogLabel={detail?.catalog.catalogId ?? '—'} />
        )}
        {/* Lab-level cross-catalog coach — only over the composition (Baseline) screen;
            the Matrix and Canon carry their own catalog-wide summaries. */}
        {screen === 'catalogs' && groups.length > 0 && <><GlobalCoach t={theme} /><WorkQueueStrip q={workQueue} /></>}
        {/* The view lives in shell state, not a route change, so no framework announcer fires:
            name the active view in a polite live region (focus stays on the header row). */}
        <div role="status" aria-live="polite" className="sr-only" data-testid="lab-view-announcer">{SCREEN_NAME[screen]} view</div>
        {/* The Cockpit comes and goes at once: its header is part of it, so a cross-fade would leave the page headless. */}
        {screen === 'cockpit' ? (
          <div id="lab-view" tabIndex={-1} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', outline: 'none' }}>
            <FloorHostContext.Provider value={floorHost}><GameCockpit t={theme} /></FloorHostContext.Provider>
          </div>
        ) : <AnimatePresence mode="wait" initial={false}>
          <motion.div key={screen} id="lab-view" tabIndex={-1}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: reduce ? 0 : 0.18, ease: 'easeOut' }}
            style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {screen === 'studio' ? <StudioView t={theme} gameId={gameId} title={game.title} />
              : screen === 'canon' ? <CanonView t={theme} />
              // A game whose manifest names no registered pipeline yet: an honest, named empty
              // board — never a blank panel and never PoF's catalogs.
              : groups.length === 0 ? <EmptyGameBoard title={game.title} onOpenGame={() => nav.view('cockpit')} />
              : screen === 'matrix' ? <CatalogMatrix t={theme} groups={groups} catalogId={catalogId} onSelectCatalog={nav.catalog} onOpenStep={nav.open} onOpenQueue={workQueue.open} />
              : <Baseline theme={theme} groups={groups} detail={detail}
                  onSelectCatalog={nav.catalog}
                  entityId={entityId}
                  onSelectEntity={nav.entity}
                  stepIdx={stepIdx}
                  onSelectStep={nav.step}
                />}
          </motion.div>
        </AnimatePresence>}
      </div>
      <LabSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        currentEntityId={entityId}
        onSelectCatalog={nav.catalog}
        onNavigate={nav.open}
      />
      <OneShotPanel t={theme} />
    </div>
  );
}

const VIEW_LABEL: Record<LabView, string> = { cockpit: 'Cockpit', studio: 'Studio', production: 'Production' };
const TAB_LABEL: Record<ProductionTab, string> = { catalogs: 'Catalogs', matrix: 'Matrix', canon: 'Canon' };
/** What the canvas shows: the Cockpit, Studio, or one of Production's three screens. */
type LabScreen = 'cockpit' | 'studio' | ProductionTab;
const SCREEN_NAME: Record<LabScreen, string> = { cockpit: 'Cockpit', studio: 'Studio', ...TAB_LABEL };

/**
 * Production's sub-tab bar: today's Catalogs / Matrix / Canon screens behind one small segmented switch,
 * with the open catalog named at the right (the header no longer carries it — it means nothing on the Cockpit).
 */
function ProductionTabs({ tab, onTab, catalogLabel }: { tab: ProductionTab; onTab: (t: ProductionTab) => void; catalogLabel: string }) {
  return (
    <div data-testid="lab-production-tabs"
      style={{ flex: '0 0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lab-s2)', padding: 'var(--lab-s1) var(--lab-s4)', borderBottom: '1px solid var(--lab-line)', background: 'var(--lab-bg)' }}>
      <div role="group" aria-label="Production" style={{ display: 'flex', gap: 'var(--lab-s1)' }}>
        {PRODUCTION_TABS.map((p) => (
          <Button key={p} current={tab === p} onClick={() => onTab(p)} data-testid={`lab-production-${p}`}>{TAB_LABEL[p]}</Button>
        ))}
      </div>
      <span style={{ marginLeft: 'auto', fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        sheet · {catalogLabel}
      </span>
    </div>
  );
}

/** The Catalogs/Matrix surface for a game with no pipelines in its manifest yet. */
function EmptyGameBoard({ title, onOpenGame }: { title: string; onOpenGame: () => void }) {
  return (
    <div data-testid="game-empty-board" role="status"
      style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 'var(--lab-s3)', padding: 'var(--lab-s6)', color: 'var(--lab-muted)' }}>
      <p style={{ fontSize: 'var(--lab-fs-md)', color: 'var(--lab-ink-deep)' }}>No pipelines in {title}&apos;s manifest yet</p>
      <p style={{ fontSize: 'var(--lab-fs-xs)', maxWidth: 520, textAlign: 'center' }}>
        Its planned pipelines and engine binding are on the Cockpit&apos;s Overview. &ldquo;All pipelines&rdquo; beside the game reveals the registered ones it does not use.
      </p>
      <Button onClick={onOpenGame}>Open the Cockpit</Button>
    </div>
  );
}

/**
 * Light/Dark theme switch as a single icon button parked in the header's right
 * corner. Shows the icon of the theme you'd switch *to* (Moon → Studio Dark,
 * Sun → Blueprint); the aria-label names that target theme.
 */
function ThemeToggle({ themeId, onToggle }: { themeId: 'light' | 'dark'; onToggle: () => void }) {
  const toDark = themeId === 'light';
  const Icon = toDark ? Moon : Sun;
  const label = toDark ? 'Switch to Studio Dark theme' : 'Switch to Blueprint theme';
  return (
    <IconButton ariaLabel={label} onClick={onToggle}>
      <Icon size={16} aria-hidden style={{ display: 'block' }} />
    </IconButton>
  );
}
