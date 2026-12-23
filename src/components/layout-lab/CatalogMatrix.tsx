'use client';

import '@/lib/catalog/pipelines/registry.generated';
import { useMemo, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useCachedArtifacts, retryArtifacts } from './labArtifactCache';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { Noted } from '@/components/ui/Noted';
import { Tooltip } from '@/components/ui/Tooltip';
import { useLabPipelineStore } from './labPipelineStore';
import { useCatalogStore } from '@/stores/catalogStore';
import { useLabDetail } from './useLabCatalogData';
import { resolveCatalogSteps } from './catalogManifest';
import { buildMatrixRows } from './matrixRows';
import { rankMatrixRows, filterMatrixRows, tallyRungs, nextColumnPredicate, type TriagePredicate } from './matrixTriage';
import { buildWorkQueue, type WorkQueue } from './workQueue';
import { MatrixTriageBar } from './MatrixTriageBar';
import { useMatrixCellStyle, cellGlyphOf as glyphOf, cellWordOf as wordOf } from './matrixCellStyle';
import { useCatalogJudgeVerdicts } from './hooks/useStepJudgeVerdicts';
import { MatrixBatchDrain } from './MatrixBatchDrain';
import { RefreshCatalogFromServer } from './RefreshCatalogFromServer';
import { CatalogChangesDigest } from './CatalogChangesDigest';
import { stepIndexResolver } from './labCatalogChanges';
import { useBatchDrain } from './hooks/useBatchDrain';
import { useCatalogRefresh } from './hooks/useCatalogRefresh';
import { useCatalogChanges } from './hooks/useCatalogChanges';
import { MatrixSkeleton } from './MatrixSkeleton';
import { SavedEntitiesNotice } from './SavedEntitiesNotice';
import { usePersistedEntityRead } from './hooks/usePersistedEntityHydration';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import type { LabTheme } from './theme';
import type { LabGroup } from './useLabCatalogData';

const pad2 = (n: number) => String(n).padStart(2, '0');

interface Props {
  t: LabTheme;
  groups: LabGroup[];
  catalogId: string;
  /** Write-through: the dropdown selects a catalog by updating LayoutLab's single-source catalogId. */
  onSelectCatalog: (id: string) => void;
  onOpenStep: (catalogId: string, entityId: string, stepIdx: number) => void;
  /** Open the filtered board as a work queue (LayoutLab owns it and opens its first stop). */
  onOpenQueue?: (queue: WorkQueue) => void;
}

/**
 * Catalog-wide pipeline status matrix: every entity in a catalog (rows) × every
 * pipeline step (columns), each cell colored by its derived Acceptance status. Status
 * is derived through the SAME `deriveEntityArtifacts` path the rail uses (via
 * `buildMatrixRows`), so the matrix and the rail can never disagree about a step. A
 * per-entity strip shows "X of N steps complete" and flags blockers (failed gates).
 * Click any cell to jump straight to that entity's step; pick a catalog from the selector.
 * Rows are ranked by the coach ladder and can be filtered to a rung or a column's status, and
 * the filtered set opens as a work queue (`matrixTriage.ts` / `workQueue.ts`).
 */
export function CatalogMatrix({ t, groups, catalogId, onSelectCatalog, onOpenStep, onOpenQueue }: Props) {
  // Controlled by LayoutLab's single-source catalogId — the dropdown writes through
  // `onSelectCatalog` instead of forking a private `selected`, so switching catalog here
  // and then opening the Catalogs tab lands on the SAME catalog (no stale fork).
  const reduce = useReducedMotion();
  const detail = useLabDetail(catalogId);
  const savedReadFailed = usePersistedEntityRead((s) => s.error !== null);

  // Same manifest step-source Baseline uses, so the matrix columns and the rail can
  // never disagree about a catalog's step list (incl. bespoke Items, which renders
  // its curated fine steps rather than its same-id registry pipeline labels).
  const steps = useMemo(() => resolveCatalogSteps(catalogId), [catalogId]);

  // Server is the source of truth for status — it carries the runner's L3/L4 overlay.
  // The shared cache (keyed by `catalogId`) is deduped with Baseline's fetch and
  // exposes an honest LOADING state instead of an all-pending flash on catalog switch.
  // Three states, not one: LOADING (skeleton) · EMPTY (grid of unproduced cells) ·
  // ERROR (the GET failed — the grid would show every cell as "never produced", which
  // is a lie, so the error takes the surface and names its reason).
  // Before the first fetch resolves (including the very first paint, before the cache's
  // fetch effect has run) nothing is known: skeleton, never a grid of "not produced".
  const { arts, loaded, error } = useCachedArtifacts(catalogId);
  const showSkeleton = !loaded && !error && arts.length === 0;

  const byEntity = useMemo(() => {
    const m = new Map<string, Map<string, PipelineArtifact>>();
    for (const a of arts) {
      const row = m.get(a.entityId) ?? new Map<string, PipelineArtifact>();
      row.set(a.step, a);
      m.set(a.entityId, row);
    }
    return m;
  }, [arts]);

  // Local produced steps overlay server truth add-only (local wins), exactly as the
  // rail hydrates the open entity — so the matrix reflects the same reconciled status.
  const localByEntity = useLabPipelineStore((s) => s.byEntity);

  // Same judge bridge the rail and the step banner apply — one cached fetch per catalog.
  const verdicts = useCatalogJudgeVerdicts(catalogId);
  // The live entity index the rail's CheckerContext reads, so link-aware cells grade like the rail.
  const entitiesByCatalog = useCatalogStore((s) => s.entitiesByCatalog);

  const rows = useMemo(
    () => buildMatrixRows(catalogId, detail?.entities ?? [], byEntity, localByEntity, steps, verdicts, entitiesByCatalog),
    [catalogId, detail?.entities, byEntity, localByEntity, steps, verdicts, entitiesByCatalog],
  );

  // Triage: the board is ranked by the coach ladder then entity id (never storage order) and a
  // predicate (rung chip / column header) filters it. Keyed by catalog, so a switch clears it.
  const [triage, setTriage] = useState<{ catalogId: string; p: TriagePredicate | null }>({ catalogId, p: null });
  const predicate = triage.catalogId === catalogId ? triage.p : null;
  const setPredicate = (p: TriagePredicate | null) => setTriage({ catalogId, p });
  const tally = useMemo(() => tallyRungs(rows), [rows]);
  const shown = useMemo(() => filterMatrixRows(rankMatrixRows(rows), predicate), [rows, predicate]);
  const queue = useMemo(() => (predicate ? buildWorkQueue(shown, predicate, catalogId) : null), [shown, predicate, catalogId]);

  const completeCount = rows.filter((r) => r.rollup.configComplete).length;
  const blockedCount = rows.filter((r) => r.blockers.length > 0).length;

  // Batch drain: every entity with ≥1 deferred gate, drained serially (single-lease UE
  // runner). The hook owns the loop/cancel/lease logic; the header owns the UI. As each
  // entity's result lands the cache is invalidated → this matrix refetches and updates live.
  const deferredEntities = useMemo(
    () => rows.filter((r) => r.rollup.deferred > 0).map((r) => ({ id: r.id, name: r.name })),
    [rows],
  );
  const { state: drainState, start: startDrain, cancel: cancelDrain, reset: dismissDrain } = useBatchDrain(catalogId);

  // Catalog-wide refresh from server. The board is the surface whose staleness actually
  // bites — another session's commit, a headless drain resolving L3/L4 gates, an MCP write —
  // and until now only the open ENTITY could be reconciled. It composes the same per-entity
  // `refreshEntity` (no second merge rule), keeps local-only work and REPORTS what it did.
  // Nothing polls: lab modules are LRU-suspended, so freshness is asked for.
  const refreshEntities = useMemo(
    () => (detail?.entities ?? []).map((e) => ({ id: e.id, name: e.name })),
    [detail?.entities],
  );
  const catalogRefresh = useCatalogRefresh(catalogId, refreshEntities);

  // "What moved since I was last here" — computed from STORED rows + archived versions when
  // this catalog is opened (never polled, never inferred). Every row jumps to the entity's OWN
  // step index (MatrixRow.stepIndex) and the regressions open through the work-queue door.
  const changes = useCatalogChanges(catalogId);
  const entityNameOf = useMemo(() => { const names = new Map(rows.map((r) => [r.id, r.name])); return (id: string) => names.get(id); }, [rows]);
  const stepIndexOf = useMemo(() => stepIndexResolver(rows), [rows]);

  const cellStyleFor = useMatrixCellStyle(t); // one style per status (matrixCellStyle.ts)

  const th = useMemo<React.CSSProperties>(() => ({
    position: 'sticky', top: 0, zIndex: 2, background: t.bg,
    padding: '8px 6px', borderBottom: `2px solid ${t.line}`, color: t.muted,
    fontSize: 'var(--lab-fs-xs)', fontWeight: 600, textAlign: 'center',
  }), [t]);
  const stickyLeft = useMemo<React.CSSProperties>(() => ({
    position: 'sticky', left: 0, zIndex: 1, background: t.bg, textAlign: 'left',
    borderRight: `1px solid ${t.line}`, minWidth: 200, maxWidth: 280,
  }), [t]);
  // Per-cell <td> styles, hoisted out of the row loop (one object per theme,
  // not one per cell).
  const stepTd = useMemo<React.CSSProperties>(() => ({
    padding: 2, textAlign: 'center', borderBottom: `1px solid ${t.line}`,
  }), [t]);
  // A row header, so the browser's own bold is taken back; the name inside sets its own weight.
  const nameTd = useMemo<React.CSSProperties>(() => ({
    fontWeight: 400,
    ...stickyLeft, padding: '6px 12px 6px 4px', borderBottom: `1px solid ${t.line}`,
  }), [stickyLeft, t]);

  return (
    <div data-testid="catalog-matrix" className={t.fontBody}
      style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%', background: t.bg, color: t.text }}>
      {/* ── Header strip: catalog picker + catalog-wide summary ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', padding: '16px 28px', borderBottom: `1px solid ${t.line}` }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="matrix-catalog" className={t.fontMono} style={{ fontSize: 'var(--lab-fs-xs)', letterSpacing: '0.12em', textTransform: 'uppercase', color: t.muted }}>Catalog</label>
          <select id="matrix-catalog" value={catalogId} onChange={(e) => onSelectCatalog(e.target.value)} className={t.fontMono}
            style={{ fontSize: 15, padding: '6px 10px', background: t.panel, color: t.text, border: `1px solid ${t.line}`, borderRadius: t.glass ? 6 : 0, cursor: 'pointer' }}>
            {groups.map((g) => (
              <optgroup key={g.category} label={g.category}>
                {g.catalogs.map((c) => <option key={c.catalogId} value={c.catalogId}>{c.label} ({c.total}){c.notInGame ? ` — not in ${c.notInGame}` : ''}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className={t.fontMono} style={{ fontSize: 14, color: t.muted, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <Noted note="Every step passes, or waits for its L3 or L4 gate"><span><strong style={{ color: t.ok }} data-testid="matrix-complete-count">{completeCount}</strong> / {rows.length} config-complete</span></Noted>
          <Noted note="At least one failed gate"><span>
            <strong style={{ color: blockedCount ? t.bad : t.muted }} data-testid="matrix-blocked-count">{blockedCount}</strong> blocked
          </span></Noted>
          <span>{steps.length} steps</span>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <MatrixBatchDrain t={t} deferredEntities={deferredEntities} state={drainState}
            onStart={() => startDrain(deferredEntities)} onCancel={cancelDrain} onDismiss={dismissDrain} />
          <RefreshCatalogFromServer t={t} onRefresh={catalogRefresh.refresh} refreshing={catalogRefresh.refreshing}
            error={catalogRefresh.error} outcome={catalogRefresh.outcome} onDismiss={catalogRefresh.dismiss} />
        </div>
      </div>

      {/* ── What moved since this catalog was last opened (stored facts only) ── */}
      <CatalogChangesDigest t={t} state={changes.state} stepIndexOf={stepIndexOf} nameOf={entityNameOf} onRetry={changes.retry}
        onOpenStep={(entityId, stepIdx) => onOpenStep(catalogId, entityId, stepIdx)} onOpenQueue={onOpenQueue} />

      {/* ── Numbered legend so the column numbers decode to step names ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '10px 28px', borderBottom: `1px solid ${t.line}` }}>
        {steps.map((s, i) => (
          <span key={s} className={t.fontMono} style={{ fontSize: 'var(--lab-fs-xs)', color: t.muted }}>
            <span style={{ color: t.ink, fontWeight: 600 }}>{pad2(i + 1)}</span> {s}{i < steps.length - 1 ? ' ·' : ''}
          </span>
        ))}
      </div>

      <MatrixTriageBar t={t} tally={tally} total={rows.length} shown={shown.length} predicate={predicate} onPredicate={setPredicate}
        queueSize={queue?.items.length ?? 0} onWork={onOpenQueue && queue ? () => onOpenQueue(queue) : undefined} />

      <SavedEntitiesNotice />
      {/* ── The grid ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 28px 28px' }} aria-busy={showSkeleton || undefined}>
        {error ? (
          <div data-testid="matrix-load-error" style={{ padding: '24px 0', maxWidth: 640 }}>
            <InlineErrorRetry
              message={`Couldn't load this catalog's status: ${error}`}
              onRetry={() => retryArtifacts(catalogId)}
            />
            <p style={{ fontSize: 'var(--lab-fs-xs)', color: t.muted, margin: '10px 0 0' }}>
              Statuses are unknown until this loads — steps may already be produced on the server.
            </p>
          </div>
        ) : showSkeleton ? (
          <MatrixSkeleton t={t} rows={Math.max(1, (detail?.entities ?? []).length)} cols={steps.length} reduce={!!reduce} />
        ) : rows.length === 0 ? (
          <p style={{ fontSize: 15, color: t.muted, padding: '24px 0' }}>{savedReadFailed ? 'No entities to show.' : 'No entities in this catalog yet.'}</p>
        ) : (
          <table className={t.fontMono} style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: 'var(--lab-fs-xs)' }}>
            <thead>
              <tr>
                <th scope="col" style={{ ...th, ...stickyLeft, zIndex: 3 }}>Entity · progress</th>
                {steps.map((s, i) => {
                  // A column header applies a column predicate: its most urgent status, then the next.
                  const colStatus = predicate?.kind === 'column' && predicate.step === s ? predicate.status : null;
                  const on = colStatus !== null;
                  return (
                    <th key={s} scope="col" style={th}>
                      <Tooltip content={`${s}: click to filter by this step's status`}>
                      <button onClick={() => setPredicate(nextColumnPredicate(rows, s, predicate))} data-testid={`matrix-col-${i}`}
                        aria-pressed={on} aria-label={`${s}: filter by status${on ? ` (showing ${colStatus})` : ''}`}
                        style={{ font: 'inherit', padding: '0 2px', cursor: 'pointer', border: 'none', color: on ? t.inkDeep : 'inherit', background: on ? t.accentBg : 'transparent' }}>
                        {pad2(i + 1)}
                      </button>
                      </Tooltip>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} data-draining={drainState.activeEntityIds.has(r.id) || undefined}>
                  <th scope="row" style={drainState.activeEntityIds.has(r.id) ? { ...nameTd, borderLeft: `3px solid ${t.warn}` } : nameTd}>
                    <Tooltip multiline content={r.blockers.length > 0 ? `Blocked: ${r.blockers.map((b) => `${b.step}: ${b.reason}`).join('; ')}`
                      : r.rollup.configComplete ? 'Every step passes, or waits for its L3 or L4 gate' : null}>
                    <button onClick={() => onOpenStep(catalogId, r.id, 0)} className={t.fontBody}
                      style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%', textAlign: 'left', cursor: 'pointer', background: 'transparent', border: 'none', color: t.text }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: t.inkDeep, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                      <span data-testid={`matrix-progress-${r.id}`} style={{ fontSize: 'var(--lab-fs-xs)', color: t.muted, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ color: r.rollup.configComplete ? t.ok : t.muted }}>{r.rollup.done}/{r.rollup.total} done</span>
                        {r.rollup.configComplete && <span style={{ color: t.ok }}>✓ complete</span>}
                        {r.blockers.length > 0 && (
                          <span data-testid={`matrix-blocker-${r.id}`} style={{ color: t.bad, fontWeight: 600 }}>
                            ⚠ {r.blockers.length} blocker{r.blockers.length > 1 ? 's' : ''}
                          </span>
                        )}
                        {drainState.activeEntityIds.has(r.id) && (
                          <span data-testid={`matrix-draining-${r.id}`} style={{ color: t.warn, fontWeight: 600 }}>· draining…</span>
                        )}
                      </span>
                    </button>
                    </Tooltip>
                  </th>
                  {steps.map((s) => {
                    // A step scoped to other canon profiles is not part of this entity's pipeline
                    // (D18): say so, never paint it "pending" as if it were owed.
                    if (!r.applies(s)) {
                      return (
                        <td key={s} style={stepTd}>
                          <Tooltip content={`${r.name} · ${s}: not part of this entity's pipeline`}>
                          <span data-cell={`${r.id}::${s}`} data-status="not-applicable"
                            // A generic <span> may not carry aria-label (AT ignores it); role=img
                            // makes the "·" an announced, named glyph like the button cells.
                            role="img"
                            aria-label={`${r.name} · ${s}: not part of this entity's pipeline`}
                            style={{ color: t.muted }}>·</span>
                          </Tooltip>
                        </td>
                      );
                    }
                    const status = r.statusByStep(s);
                    return (
                      <td key={s} style={stepTd}>
                        <Tooltip content={`${r.name} · ${s}: ${wordOf(status)}`}>
                        <button onClick={() => onOpenStep(catalogId, r.id, r.stepIndex(s))}
                          data-cell={`${r.id}::${s}`} data-status={status}
                          aria-label={`${r.name} · ${s}: ${wordOf(status)}`}
                          style={cellStyleFor(status)}>
                          {glyphOf(status)}
                        </button>
                        </Tooltip>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
