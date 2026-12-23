'use client';

/**
 * Pipelines tab — the pipeline-centric health map (one swimlane per catalog, one cell
 * per step; the cell names its engine and its background is its rung on the ONE
 * production-readiness ladder, `@/lib/status/readiness`). Extracted from the original
 * StatusDashboard body so the dashboard shell can host it alongside the Item Focus tab.
 *
 * Click-through: a lane's label (and any of its cells) opens Item Focus on that
 * catalog — the entity-centric complement — via `onFocusCatalog`.
 *
 * A FAILED READ IS NOT A GRADE. Every per-catalog fetch here keeps its `Result`: a catalog
 * that could not be read is held out of `lanes` entirely and rendered as an UNKNOWN row,
 * because a lane built from a failure's empty list paints every step R0 NOT WIRED — the map
 * would then report "nothing was ever produced here" on the strength of a network blip, and
 * send someone to rebuild something that already works. Failure is per-lane: one dead catalog
 * never blanks the other 31, and its retry re-reads only itself.
 *
 * The artifact half of the map comes from `statusArtifactSource` — ONE shared, cross-tab
 * cached read of every catalog. This view used to fan out its own 32 artifact GETs on mount,
 * and the Capability tab fanned out the same 32 again on tab switch, and again on the way
 * back. Now the whole walk costs one read per catalog.
 */
import { useEffect, useMemo, useState } from 'react';
import '@/lib/catalog/pipelines/registry.generated';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { tryApiFetch } from '@/lib/api-utils';
import { useStatusArtifacts } from './statusArtifactSource';
import { useStatusVerdicts } from './statusVerdictSource';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';
import { getStepFact, type StepCell, type StepMeta } from '@/lib/status/statusModel';
import { assembleLanes, type UnknownLane } from '@/lib/status/statusReads';
import type { ArtifactVerdictRow } from '@/lib/pipeline-artifacts-db';
import {
  readinessOf,
  LADDER,
  RAMP,
  READINESS_NAME,
  READINESS_MEANING,
  BLOCKED_TOKEN,
  STATE_GLYPH,
  type ReadinessLevel,
  type ReadinessState,
} from '@/lib/status/readiness';
import { capabilityClassOf } from '@/lib/status/capabilityModel';
import { cellDistanceToRoof, type CraftVerdictView } from '@/lib/craft/craftCell';
import { CellHint, StatusCell } from './StatusCell';
import { Noted } from '@/components/ui/Noted';
import { Tooltip } from '@/components/ui/Tooltip';
import { WorkQueuePanel } from './WorkQueuePanel';
import { buildWorkQueue, cellMatches, queueSummary, type Highlight } from '@/lib/status/workQueue';
import { ROUTES, type ReadinessRoute } from '@/lib/status/readinessRoute';
import { EvidenceModal } from './EvidenceModal';

/** True when a step belongs to the given capability class (via its audited deliverable). */
function cellInClass(catalogId: string, cell: StepCell, klass: string | null): boolean {
  if (!klass) return true;
  const fact = getStepFact(catalogId, cell.label);
  if (!fact) return false;
  return capabilityClassOf(fact.deliverable, catalogId) === klass;
}

/** Swatch for a chip / legend entry, matching exactly how the cell paints that rung:
 *  solid for a reached rung, hatched for `waiting`, solid red for `blocked`. */
function swatchStyle(token: string, fill: number, hatched = false): React.CSSProperties {
  return {
    width: 10,
    height: 10,
    borderRadius: 2,
    border: `1px solid color-mix(in srgb, ${token} 70%, transparent)`,
    background: hatched
      ? `repeating-linear-gradient(45deg, color-mix(in srgb, ${token} ${fill}%, transparent) 0 3px, transparent 3px 6px)`
      : fill === 0
        ? 'transparent'
        : `color-mix(in srgb, ${token} ${fill}%, transparent)`,
  };
}

/** Highlight chip. `count` is the number of cells the chip picks out, so the number on
 *  the chip is exactly what clicking it un-dims (never an unrelated total). A chip that
 *  would highlight nothing is disabled — clicking it would ghost the whole map with no
 *  explanation — unless it is the active one, which must stay clickable to toggle off. */
function Chip({
  label,
  count,
  swatch,
  active,
  disabled = false,
  title,
  onClick,
}: {
  label: string;
  count?: number;
  /** Pre-built swatch style (see `swatchStyle`) so a chip paints exactly like the cells
   *  it selects — a hatched chip picks out hatched cells. */
  swatch?: React.CSSProperties;
  active: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
}) {
  return (
    <Tooltip content={title} multiline>
    <button
      type="button"
      className="focus-ring"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--lab-s1)',
        padding: 'var(--lab-s1) var(--lab-s2)',
        fontSize: 'var(--lab-fs-xs)',
        fontFamily: 'var(--lab-font-mono)',
        color: 'var(--lab-text)',
        background: active ? 'color-mix(in srgb, var(--lab-ink) 22%, transparent)' : 'transparent',
        border: `1px solid ${active ? 'var(--lab-ink)' : 'var(--lab-line)'}`,
        borderRadius: 'var(--lab-r-sm)',
        opacity: disabled ? 0.45 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {swatch && <span aria-hidden="true" style={swatch} />}
      {label}
      {count !== undefined && <span style={{ color: 'var(--text-subtle)' }}>({count})</span>}
    </button>
    </Tooltip>
  );
}

/** The whole scale in one line. Worth the space only because there is now ONE of them —
 *  the old grade-fill × tier-stripe pairing had 40 combinations and no legend could hold
 *  it. Static (never filtered), so it always states the full ladder even when a chip has
 *  dimmed the map to nothing. */
function Legend() {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 'var(--lab-s3)',
        padding: 'var(--lab-s2) var(--lab-s3)',
        marginBottom: 'var(--lab-s3)',
        fontSize: 'var(--lab-fs-xs)',
        fontFamily: 'var(--lab-font-mono)',
        color: 'var(--lab-muted)',
        border: '1px solid var(--lab-line)',
        borderRadius: 'var(--lab-r-sm)',
      }}
    >
      <span style={{ color: 'var(--lab-text)', fontWeight: 700 }}>ladder</span>
      {LADDER.map((level: ReadinessLevel) => (
        <Noted key={level} note={READINESS_MEANING[level]}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span aria-hidden="true" style={swatchStyle(RAMP[level].token, RAMP[level].fill)} />
          <span style={{ color: 'var(--lab-text)' }}>{level}</span> {READINESS_NAME[level]}
        </span></Noted>
      ))}
      <span aria-hidden="true" style={{ width: 1, height: 14, background: 'var(--lab-line)' }} />
      <Noted note="A gate that would prove the step is declared but has never been run. Not a rung: hatched at the rung it is aiming for."><span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <span aria-hidden="true" style={swatchStyle(RAMP.R4.token, RAMP.R4.fill, true)} />
        <span style={{ color: 'var(--lab-text)' }}>{STATE_GLYPH.waiting}</span> WAITING
      </span></Noted>
      <Noted note="A checker or a judge condemned the output."><span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <span aria-hidden="true" style={swatchStyle(BLOCKED_TOKEN, 30)} />
        <span style={{ color: 'var(--lab-text)' }}>{STATE_GLYPH.blocked}</span> BLOCKED
      </span></Noted>
      <span aria-hidden="true" style={{ width: 1, height: 14, background: 'var(--lab-line)' }} />
      <Noted note="The craft axis on each cell's second line: how the output measures against real AAA practice (A0 UNGAUGED, A1 HOBBY, A2 INDIE, A3 AA, A4 AAA-PARITY). ^ = at the medium's recorded roof, an achievement (3D meshes, for example, are taken to end at A2). ~ = the content changed since it was gauged. It does not move the readiness rung."><span>
        <span style={{ color: 'var(--lab-text)' }}>A0–A4</span> craft · ^ at roof · ~ stale · n/m partly gauged
      </span></Noted>
    </div>
  );
}

/** Stable empty row list for the evidence modal's ledger when a catalog has no rows. */
const NO_ROWS: ArtifactVerdictRow[] = [];

/** The registered step meta the evidence ledger re-derives each entity's rung with. */
function evidenceStep(catalogId: string, label: string): StepMeta {
  const s = allCatalogPipelines().find((p) => p.catalogId === catalogId)?.steps.find((x) => x.label === label);
  return s ? { label: s.label, archetype: s.archetype, engine: s.engine } : { label };
}

/** Stable empty list, so `built === null` doesn't hand a fresh array to memo dependents. */
const NO_UNKNOWN_LANES: UnknownLane[] = [];
/** Stable empty verdict index for a FAILED judge read (flagged `verdictsDegraded`). */
const NO_VERDICTS: ReadonlyMap<string, JudgeVerdict[]> = new Map();

/** The craft half of {@link VerdictLoad}, fetched by this view alone. */
type CraftLoad = Pick<VerdictLoad, 'craftByCatalog' | 'craftDegraded'>;

/** The two whole-project verdict streams, settled together. `craftByCatalog` is null when
 *  the craft fetch FAILED — absent gauges must never paint as A0. */
interface VerdictLoad {
  byCatalog: ReadonlyMap<string, JudgeVerdict[]>;
  craftByCatalog: Map<string, CraftVerdictView[]> | null;
  verdictsDegraded: boolean;
  craftDegraded: boolean;
}

/** Every filter row's label takes the width of the longest one ("readiness"), in its own mono characters. */
const FILTER_LABEL_WIDTH = '9ch';

/** Shared retry affordance for the two degraded-load surfaces below. */
function RetryButton({ onClick, label = 'Retry' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      className="focus-ring"
      onClick={onClick}
      style={{
        flexShrink: 0,
        padding: 'var(--lab-s1) var(--lab-s2)',
        fontSize: 'var(--lab-fs-xs)',
        fontFamily: 'var(--lab-font-mono)',
        fontWeight: 700,
        color: 'var(--lab-ink)',
        background: 'transparent',
        border: '1px solid var(--lab-ink)',
        borderRadius: 'var(--lab-r-sm)',
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );
}

export function PipelinesView({
  onFocusCatalog,
  onFocusEntity,
  filterClass = null,
  onClearFilter,
  route = null,
  onRouteChange,
}: {
  onFocusCatalog: (catalogId: string) => void;
  /** The evidence modal's per-entity hand-off to Item Focus. */
  onFocusEntity?: (catalogId: string, entityId: string) => void;
  /** Optional capability-class filter (from the Capability tab): only steps whose
   *  deliverable maps to this class render, and lanes with zero matching steps hide. */
  filterClass?: string | null;
  onClearFilter?: () => void;
  /** Addressed route highlight (`?route=`). When `onRouteChange` is given the route chips
   *  are controlled by it (so the choice is linkable); otherwise they highlight locally. */
  route?: ReadinessRoute | null;
  onRouteChange?: (route: ReadinessRoute | null) => void;
}) {
  // The artifact half of the map comes from the SHARED whole-project read (one deduped
  // fetch per catalog, cached across tabs) — not a private per-mount fan-out.
  const { catalogs, retryCatalog, reload: reloadArtifacts } = useStatusArtifacts();
  /** Non-null when the map could not be loaded at all — the view must SAY so rather than
   *  sit on "Loading…" forever (an honesty dashboard cannot fail silently). */
  const [error, setError] = useState<string | null>(null);
  /** Judge verdicts come from the SHARED /status verdict read (one deduped request across
   *  every tab, on the lab's 60 s verdict cache); craft verdicts are this view's own read. */
  const { verdicts: judge, reload: reloadJudge } = useStatusVerdicts();
  const [craftLoad, setCraftLoad] = useState<CraftLoad | null>(null);
  /** The two verdict streams, settled together. Null until they have. */
  const verdicts = useMemo<VerdictLoad | null>(
    () =>
      judge && craftLoad
        ? { ...craftLoad, byCatalog: judge.ok ? judge.byCatalog : NO_VERDICTS, verdictsDegraded: !judge.ok }
        : null,
    [judge, craftLoad],
  );
  const [reload, setReload] = useState(0);
  const [highlight, setHighlight] = useState<Highlight>(null);
  // Clicking a cell opens the evidence modal (the stored output the gate evaluated),
  // NOT Item Focus — so a verdict can be audited against its actual proof.
  const [evidence, setEvidence] = useState<{ catalogId: string; step: string; cell: StepCell } | null>(null);
  const evidenceMeta = useMemo(() => (evidence ? evidenceStep(evidence.catalogId, evidence.step) : null), [evidence]);

  // Craft verdicts are one whole-project read (not per-catalog, so nothing to fan out). The
  // judge half is the shared read above.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const craftRes = await tryApiFetch<CraftVerdictView[]>('/api/craft-verdicts');
        const craftByCatalog = new Map<string, CraftVerdictView[]>();
        for (const v of craftRes.ok ? craftRes.data : []) {
          const list = craftByCatalog.get(v.catalogId) ?? [];
          list.push(v);
          craftByCatalog.set(v.catalogId, list);
        }
        if (alive) {
          setCraftLoad({
            craftByCatalog: craftRes.ok ? craftByCatalog : null,
            craftDegraded: !craftRes.ok,
          });
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => { alive = false; };
  }, [reload]);

  /**
   * Derive the map. Pure over (catalogs, verdicts) — nothing here fetches, so a tab switch
   * that finds the cache warm renders the same lanes with no request at all.
   *
   * It waits for BOTH inputs on purpose: a lane painted before its judge verdicts arrive
   * would show a grade the verdicts then change, and this surface must not flicker a grade.
   */
  const built = useMemo(() => {
    if (!catalogs || !verdicts) return null;
    return assembleLanes({ catalogs, byCatalog: verdicts.byCatalog, craftByCatalog: verdicts.craftByCatalog });
  }, [catalogs, verdicts]);

  const lanes = built?.lanes ?? null;
  /** Catalogs whose artifact read FAILED — rendered as UNKNOWN rows, never as lanes. */
  const unknownLanes = built?.unknown ?? NO_UNKNOWN_LANES;
  /** The parallel A-axis (craft) readings, keyed `catalogId step`. Null while loading OR
   *  when the craft fetch failed — an absent chip means "not loaded", never a painted A0
   *  (painting UNGAUGED over a fetch failure would fabricate an audit result). */
  const craftByKey = built?.craft ?? null;
  /** True when the map rendered but judge verdicts did not load: grades below then reflect
   *  gate/checker status only, so a judged pass/fail is missing. Say it, don't hide it. */
  const verdictsDegraded = verdicts?.verdictsDegraded ?? false;
  const craftDegraded = verdicts?.craftDegraded ?? false;

  /** Operator-driven only — nothing here re-fetches a failed catalog on its own. An errored
   *  key that auto-retried would spin against a 500 (the lab's artifact cache learned this
   *  the hard way and bails out of `ensure` on a stored error for the same reason). */
  const retry = () => {
    setError(null);
    setCraftLoad(null);
    reloadJudge();
    reloadArtifacts();
    setReload((n) => n + 1);
  };

  /** The addressed route wins; otherwise the locally chosen chip. */
  const activeHighlight = useMemo<Highlight>(() => (route ? { kind: 'route', value: route } : highlight), [route, highlight]);

  const toggle = (kind: 'readiness' | 'state' | 'engine' | 'route', value: string) => {
    if (kind === 'route' && onRouteChange) {
      setHighlight(null);
      onRouteChange(route === value ? null : (value as ReadinessRoute));
      return;
    }
    if (route) onRouteChange?.(null);
    setHighlight((h) => (!route && h && h.kind === kind && h.value === value ? null : { kind, value }));
  };

  /** Lanes with cells restricted to the active capability-class filter (empty lanes hidden). */
  const visibleLanes = useMemo(() => {
    if (!lanes) return null;
    if (!filterClass) return lanes;
    return lanes
      .map((lane) => ({ ...lane, cells: lane.cells.filter((c) => cellInClass(lane.catalogId, c, filterClass)) }))
      .filter((lane) => lane.cells.length > 0);
  }, [lanes, filterClass]);

  /** Chip counts are taken over the lanes ACTUALLY RENDERED (so a capability filter can't
   *  leave a chip advertising steps that are off-screen) and count every cell the chip
   *  would un-dim. Engines are listed only when at least one cell is wired — an engine
   *  that never produced anything is a bottleneck, not a lens. */
  const { rungCounts, stateCounts, engines, totalCells } = useMemo(() => {
    const rungs = new Map<string, number>();
    const states = new Map<string, number>();
    const perEngine = new Map<string, { count: number; wired: number }>();
    let total = 0;
    for (const lane of visibleLanes ?? []) {
      for (const c of lane.cells) {
        total += 1;
        const r = readinessOf(c);
        if (r.state === 'reached') rungs.set(r.level, (rungs.get(r.level) ?? 0) + 1);
        else states.set(r.state, (states.get(r.state) ?? 0) + 1);
        const e = perEngine.get(c.engine) ?? { count: 0, wired: 0 };
        e.count += 1;
        if (c.grade !== 'unwired') e.wired += 1;
        perEngine.set(c.engine, e);
      }
    }
    return {
      rungCounts: rungs,
      stateCounts: states,
      engines: [...perEngine.entries()]
        .filter(([, v]) => v.wired > 0)
        .sort((a, b) => b[1].count - a[1].count)
        .map(([name, v]) => ({ name, count: v.count })),
      totalCells: total,
    };
  }, [visibleLanes]);

  /**
   * The campaign headline: rungs still to climb on the A-axis, per lens, over the lanes
   * actually rendered. An UNGAUGED cell counts its full ceiling distance and a STALE one
   * counts as ungauged (see `cellDistanceToRoof`) — the number can only shrink through
   * real gauges, never through absence.
   */
  const craftRoof = useMemo(() => {
    if (!craftByKey || !visibleLanes) return null;
    const perLens = new Map<string, { toRoof: number; gauged: number; cells: number }>();
    let total = 0;
    let audited = 0;
    for (const lane of visibleLanes) {
      for (const c of lane.cells) {
        const cc = craftByKey.get(`${lane.catalogId} ${c.label}`);
        if (!cc) continue;
        audited += 1;
        const d = cellDistanceToRoof(cc);
        total += d;
        const e = perLens.get(cc.lens) ?? { toRoof: 0, gauged: 0, cells: 0 };
        e.toRoof += d;
        e.cells += 1;
        if (cc.craft.level !== 'A0' && cc.craft.state !== 'stale' && !cc.coverage) e.gauged += 1;
        perLens.set(cc.lens, e);
      }
    }
    return {
      total,
      audited,
      lenses: [...perLens.entries()].sort((a, b) => b[1].toRoof - a[1].toRoof),
    };
  }, [craftByKey, visibleLanes]);

  /** Exactly how many rendered cells the active highlight keeps at full opacity. */
  const matchCount = useMemo(() => {
    if (!activeHighlight || !visibleLanes) return 0;
    let n = 0;
    for (const lane of visibleLanes) for (const c of lane.cells) if (cellMatches(c, activeHighlight)) n += 1;
    return n;
  }, [visibleLanes, activeHighlight]);

  /** The ranked Next-up list and the per-route chip counts, over the lanes rendered. */
  const workQueue = useMemo(() => buildWorkQueue(visibleLanes), [visibleLanes]);
  const routeCounts = useMemo(() => queueSummary(visibleLanes), [visibleLanes]);

  return (
    <>
      <Legend />
      {/* role="group", not "toolbar": a toolbar promises arrow-key roving focus, which these
          chips do not implement — every chip is its own tab stop. */}
      {/* ONE ladder: rungs ascending, then the two states that are deliberately not rungs.
          Each chip's swatch paints exactly like the cells it selects. */}
      <div role="group" aria-label="Highlight steps by production readiness" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lab-s2)', marginBottom: 'var(--lab-s2)' }}>
        <span style={{ fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: 'var(--lab-muted)', alignSelf: 'center', width: FILTER_LABEL_WIDTH }}>readiness</span>
        {LADDER.map((level: ReadinessLevel) => {
          const active = activeHighlight?.kind === 'readiness' && activeHighlight.value === level;
          const count = rungCounts.get(level) ?? 0;
          const name = READINESS_NAME[level];
          return (
            <Chip
              key={level}
              label={`${level} ${name}`}
              count={count}
              swatch={swatchStyle(RAMP[level].token, RAMP[level].fill)}
              active={active}
              disabled={count === 0 && !active}
              title={count === 0 ? `No steps at ${level} ${name}. ${READINESS_MEANING[level]}` : `${READINESS_MEANING[level]} Highlight the ${count} step${count === 1 ? '' : 's'} at ${level}.`}
              onClick={() => toggle('readiness', level)}
            />
          );
        })}
        {(['waiting', 'blocked'] as const).map((state: ReadinessState) => {
          const active = activeHighlight?.kind === 'state' && activeHighlight.value === state;
          const count = stateCounts.get(state) ?? 0;
          const waiting = state === 'waiting';
          return (
            <Chip
              key={state}
              label={`${STATE_GLYPH[state]} ${state.toUpperCase()}`}
              count={count}
              swatch={swatchStyle(waiting ? RAMP.R4.token : BLOCKED_TOKEN, waiting ? RAMP.R4.fill : 30, waiting)}
              active={active}
              disabled={count === 0 && !active}
              title={
                waiting
                  ? 'A gate that would prove these steps is declared but has never been run — not a rung, and never progress.'
                  : 'A checker or a judge condemned these outputs.'
              }
              onClick={() => toggle('state', state)}
            />
          );
        })}
      </div>
      <div role="group" aria-label="Highlight steps by route" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lab-s2)', marginBottom: 'var(--lab-s2)' }}>
        <span style={{ fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: 'var(--lab-muted)', alignSelf: 'center', width: FILTER_LABEL_WIDTH }}>route</span>
        {ROUTES.map((r) => {
          const active = activeHighlight?.kind === 'route' && activeHighlight.value === r;
          const count = routeCounts[r];
          return (
            <Chip
              key={r}
              label={r}
              count={count}
              active={active}
              disabled={count === 0 && !active}
              title={
                r === 'model-blocked'
                  ? 'Needs a commercial or local model - recorded, never attempted (2026-10-07 boundary).'
                  : r === 'at-r3'
                    ? 'Already reached R3 or above.'
                    : r === 'text'
                      ? 'Worked by the Claude engine or judge through the claude CLI.'
                      : 'UE runtime, deterministic code, packaging or a human gate.'
              }
              onClick={() => toggle('route', r)}
            />
          );
        })}
      </div>
      <div role="group" aria-label="Highlight steps by engine" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lab-s2)', marginBottom: 'var(--lab-s5)' }}>
        <span style={{ fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: 'var(--lab-muted)', alignSelf: 'center', width: FILTER_LABEL_WIDTH }}>engine</span>
        {engines.map((e) => (
          <Chip
            key={e.name}
            label={e.name}
            count={e.count}
            active={activeHighlight?.kind === 'engine' && activeHighlight.value === e.name}
            title={`Highlight the ${e.count} step${e.count === 1 ? '' : 's'} powered by ${e.name}`}
            onClick={() => toggle('engine', e.name)}
          />
        ))}
        {engines.length === 0 && (
          <span style={{ fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: 'var(--text-subtle)', alignSelf: 'center' }}>
            {!lanes ? 'awaiting data…' : unknownLanes.length > 0 ? 'no engine has produced a step in the pipelines that loaded' : 'no engine has produced a step yet'}
          </span>
        )}
      </div>
      {/* The A-axis rollup: distance to the recorded roof per lens, plain text (no
          highlight toggles — this is a headline, not a filter). Absent entirely while
          craft gauges are loading or failed to load. */}
      {craftRoof && (
        <div
          role="group"
          aria-label="Craft distance to roof per lens"
          data-testid="craft-roof-rollup"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lab-s3)', marginTop: 'calc(-1 * var(--lab-s4))', marginBottom: 'var(--lab-s5)', fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: 'var(--lab-muted)' }}
        >
          <span style={{ width: FILTER_LABEL_WIDTH }}>craft</span>
          <Noted note="Craft rungs still to climb across every audited step below. Ungauged and stale steps count their full distance, so only real gauges make this number smaller."><span>
            <strong style={{ color: 'var(--lab-text)' }}>{craftRoof.total}</strong> rungs to roof · {craftRoof.audited} audited steps
          </span></Noted>
          {craftRoof.lenses.map(([lens, e]) => (
            <Noted key={lens} note={`${lens}: ${e.toRoof} rungs to the recorded roof across ${e.cells} steps (${e.gauged} gauged under the current lens)`}><span>
              {lens} <strong style={{ color: 'var(--lab-text)' }}>{e.toRoof}</strong>
              <span style={{ color: 'var(--text-subtle)' }}> ({e.gauged}/{e.cells} gauged)</span>
            </span></Noted>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--lab-s3)',
            padding: 'var(--lab-s2) var(--lab-s3)',
            marginBottom: 'var(--lab-s3)',
            fontSize: 'var(--lab-fs-xs)',
            color: 'var(--lab-text)',
            background: 'color-mix(in srgb, var(--lab-bad) 10%, transparent)',
            border: '1px solid var(--lab-bad)',
            borderRadius: 'var(--lab-r-sm)',
          }}
        >
          <span style={{ minWidth: 0 }}>
            <strong style={{ fontFamily: 'var(--lab-font-mono)', color: 'var(--on-floor-bad, var(--lab-bad))' }}>LOAD FAILED</strong>{' '}
            — the map below is missing, not empty: {error}
          </span>
          <RetryButton onClick={retry} />
        </div>
      )}

      {unknownLanes.length > 0 && !error && (
        <div
          role="status"
          data-testid="unknown-lanes-banner"
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--lab-s3)',
            padding: 'var(--lab-s2) var(--lab-s3)',
            marginBottom: 'var(--lab-s3)',
            fontSize: 'var(--lab-fs-xs)',
            color: 'var(--lab-text)',
            // shorthand first — a later `border` would wipe the warn stripe.
            border: '1px solid var(--lab-line)',
            borderLeft: '3px solid var(--lab-warn)',
            borderRadius: 'var(--lab-r-sm)',
          }}
        >
          <span style={{ minWidth: 0 }}>
            <strong style={{ fontFamily: 'var(--lab-font-mono)' }}>PARTIAL</strong> —{' '}
            {unknownLanes.length} pipeline{unknownLanes.length === 1 ? '' : 's'} could not be read, so{' '}
            {unknownLanes.length === 1 ? 'its' : 'their'} steps are <strong>UNKNOWN</strong> below, not R0 NOT WIRED:{' '}
            <span style={{ fontFamily: 'var(--lab-font-mono)' }}>{unknownLanes.map((u) => u.catalogId).join(', ')}</span>.
            Every other pipeline below is real truth.
          </span>
          <RetryButton onClick={retry} label="Reload map" />
        </div>
      )}

      {craftDegraded && !error && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--lab-s3)',
            padding: 'var(--lab-s2) var(--lab-s3)',
            marginBottom: 'var(--lab-s3)',
            fontSize: 'var(--lab-fs-xs)',
            color: 'var(--lab-text)',
            border: '1px solid var(--lab-line)',
            borderLeft: '3px solid var(--lab-warn)',
            borderRadius: 'var(--lab-r-sm)',
          }}
        >
          <span style={{ minWidth: 0 }}>
            <strong style={{ fontFamily: 'var(--lab-font-mono)' }}>PARTIAL</strong> — craft gauges did not load, so the
            A-axis (chips and roof rollup) is hidden below: absent, not A0.
          </span>
          <RetryButton onClick={retry} label="Reload map" />
        </div>
      )}

      {verdictsDegraded && !error && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--lab-s3)',
            padding: 'var(--lab-s2) var(--lab-s3)',
            marginBottom: 'var(--lab-s3)',
            fontSize: 'var(--lab-fs-xs)',
            color: 'var(--lab-text)',
            // shorthand first — a later `border` would wipe the warn stripe.
            border: '1px solid var(--lab-line)',
            borderLeft: '3px solid var(--lab-warn)',
            borderRadius: 'var(--lab-r-sm)',
          }}
        >
          <span style={{ minWidth: 0 }}>
            <strong style={{ fontFamily: 'var(--lab-font-mono)' }}>PARTIAL</strong> — judge verdicts did not load, so cells
            show gate/checker status only: a judged pass or fail is not reflected below.
          </span>
          <RetryButton onClick={retry} label="Reload map" />
        </div>
      )}

      {filterClass && (
        <div style={{ marginBottom: 'var(--lab-s3)' }}>
          <button
            type="button"
            className="focus-ring"
            onClick={() => onClearFilter?.()}
            aria-label={`Clear ${filterClass} filter`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 'var(--lab-s1)',
              padding: 'var(--lab-s1) var(--lab-s2)',
              fontSize: 'var(--lab-fs-xs)',
              fontFamily: 'var(--lab-font-mono)',
              color: 'var(--lab-text)',
              background: 'color-mix(in srgb, var(--lab-ink) 16%, transparent)',
              border: '1px solid var(--lab-ink)',
              borderRadius: 'var(--lab-r-sm)',
              cursor: 'pointer',
            }}
          >
            capability: {filterClass}
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      )}

      <WorkQueuePanel
        items={workQueue}
        onOpen={(i) => setEvidence({ catalogId: i.catalogId, step: i.step, cell: i.cell })}
      />

      {/* Live region so the load/empty/highlight transitions are announced, not just drawn —
          the highlight is otherwise a pure opacity change no screen reader can perceive. */}
      <div role="status" aria-live="polite" style={{ fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-muted)' }}>
        {!lanes && !error && 'Loading pipeline truth…'}
        {/* Only claim "nothing is registered" when we actually READ every pipeline — with
            unknown lanes present, an empty map is missing truth, not absent truth. */}
        {lanes && lanes.length === 0 && unknownLanes.length === 0 && 'No catalog pipelines are registered yet — nothing to map.'}
        {lanes && lanes.length > 0 && filterClass && visibleLanes?.length === 0 && (
          <>
            No steps match the <strong>{filterClass}</strong> capability class. Clear the filter above to see the whole map.
          </>
        )}
        {activeHighlight && totalCells > 0 && (
          <>
            Highlighting {activeHighlight.kind}{' '}
            <strong>{activeHighlight.value}</strong> — {matchCount} of {totalCells} steps
            {matchCount === 0 ? '; nothing matches, so the whole map is dimmed' : '; the rest are dimmed'}. Click the{' '}
            {activeHighlight.value} chip again to clear.
          </>
        )}
      </div>

      {/* Lanes are wider than most screens, so the scroller is a named, tabbable region (WCAG 2.1.1). */}
      <div role="group" aria-label="Pipelines, one row each" tabIndex={0} className="focus-ring" style={{ overflowX: 'auto' }}>
        {visibleLanes?.map((lane) => (
          <div key={lane.catalogId} style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)', marginBottom: 'var(--lab-s2)', minWidth: 'max-content' }}>
            <Tooltip multiline content={`Focus an entity of ${lane.catalogId}. Production-ready (R4+) ${lane.readyPct}% · credible (R3+) ${lane.crediblePct}% · started (R1+) ${lane.startedPct}%${lane.blockedCount ? ` · ${lane.blockedCount} blocked` : ''}`}>
            <button
              type="button"
              data-lane={lane.catalogId}
              onClick={() => onFocusCatalog(lane.catalogId)}
              className="focus-ring"
              style={{ width: 200, flexShrink: 0, textAlign: 'left', fontSize: 'calc(var(--lab-fs-xs) + 3px)', fontWeight: 700, fontFamily: 'var(--lab-font-mono)', color: 'var(--lab-ink)', background: 'transparent', border: 'none', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {lane.label}
            </button>
            </Tooltip>
            {/* role="img" + aria-label so the bare number reads as "42% gate-verified" rather
                than an unlabelled percentage (a hint alone is not announced). */}
            <Tooltip content="Production-ready steps (R4+)">
            <span
              role="img"
              aria-label={`${lane.readyPct}% of ${lane.label} steps are production-ready (R4 or above)`}
              style={{ width: 44, flexShrink: 0, textAlign: 'right', fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: lane.readyPct > 0 ? 'var(--on-floor-ok, var(--lab-ok))' : 'var(--lab-muted)' }}
            >
              {lane.readyPct}%
            </span>
            </Tooltip>
            <div style={{ display: 'flex', gap: 'var(--lab-s1)' }}>
              {lane.cells.map((cell) => (
                <Tooltip key={cell.label} multiline content={<><CellHint cell={cell} craft={craftByKey?.get(`${lane.catalogId} ${cell.label}`)} /><span className="block">Opens the stored output this evaluation was based on</span></>}>
                <button
                  type="button"
                  onClick={() => setEvidence({ catalogId: lane.catalogId, step: cell.label, cell })}
                  className="focus-ring"
                  data-evidence-cell={cell.label}
                  style={{ padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}
                >
                  <StatusCell
                    inControl
                    cell={cell}
                    dimmed={!cellMatches(cell, activeHighlight)}
                    craft={craftByKey?.get(`${lane.catalogId} ${cell.label}`)}
                  />
                </button>
                </Tooltip>
              ))}
            </div>
          </div>
        ))}
        {/* UNKNOWN lanes render LAST and carry no cells and no percentage — there is nothing
            to grade. A `—` where the readiness number goes is the whole point: the map says
            "we could not read this", not "this is at 0%". */}
        {unknownLanes.map((u) => (
          <div
            key={u.catalogId}
            data-testid={`unknown-lane-${u.catalogId}`}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)', marginBottom: 'var(--lab-s2)', minWidth: 'max-content' }}
          >
            <span style={{ width: 200, flexShrink: 0, fontSize: 'calc(var(--lab-fs-xs) + 3px)', fontWeight: 700, fontFamily: 'var(--lab-font-mono)', color: 'var(--lab-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {u.catalogId}
            </span>
            <Tooltip content="Readiness unknown: the artifacts of this pipeline could not be read">
            <span
              role="img"
              aria-label={`${u.catalogId} readiness is unknown — its steps could not be read`}
              style={{ width: 44, flexShrink: 0, textAlign: 'right', fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: 'var(--lab-muted)' }}
            >
              —
            </span>
            </Tooltip>
            <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-text)' }}>
              <strong style={{ fontFamily: 'var(--lab-font-mono)', color: 'var(--on-floor-warn, var(--lab-warn))' }}>UNKNOWN</strong>
              <span style={{ color: 'var(--lab-muted)' }}>could not read this pipeline&apos;s artifacts: {u.error}</span>
              {/* Targeted: issues a read for THIS catalog only — the ones that answered are
                  still served from the shared cache and are never re-fetched. (The map does
                  show its loading state until the re-read settles: lanes are derived only
                  once every catalog has settled, so a half-settled map is never painted.) */}
              <RetryButton onClick={() => retryCatalog(u.catalogId)} />
            </span>
          </div>
        ))}
      </div>
      {evidence && evidenceMeta && (
        <EvidenceModal
          key={`${evidence.catalogId}::${evidence.step}`}
          catalogId={evidence.catalogId}
          step={evidenceMeta}
          cell={evidence.cell}
          rows={catalogs?.find((c) => c.catalogId === evidence.catalogId)?.rows ?? NO_ROWS}
          verdicts={judge}
          onClose={() => setEvidence(null)}
          onFocusEntity={onFocusEntity}
        />
      )}
    </>
  );
}
