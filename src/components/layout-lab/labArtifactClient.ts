'use client';

import { tryApiFetch } from '@/lib/api-utils';
import { readProvenance, LAB_PRODUCE_ENGINE, type ClientDeclarableEngine } from '@/lib/provenance';
import type { ApiResponse } from '@/types/api';
import type { Result } from '@/types/result';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import type { AcceptanceStatus, AcceptanceTier } from '@/lib/catalog/acceptance/types';
import type { DrainSummary } from '@/lib/test-gate-runner/types';
import type { DrainOutcome } from './batchDrainModel';
import type { DrainResponse } from './entityDrainOutcome';
import type { CatalogSummaries, StepSummary } from './stepSummary';

export interface ArtifactUpsertBody {
  catalogId: string;
  entityId: string;
  step: string;
  data: Record<string, unknown>;
  ueAssets: string[];
  status: AcceptanceStatus;
  tier?: AcceptanceTier;
  reason?: string;
  /**
   * Producer DECLARED to the server (recorded as `data._provenance.engine`). Optional —
   * {@link postArtifact} fills in the lab's deterministic-produce engine when the payload
   * does not already name one. Restricted server-side to the client allow-list.
   */
  engine?: ClientDeclarableEngine;
}

/**
 * GET persisted artifacts for a catalog (optionally one entity), keeping the failure.
 *
 * A failed GET is NOT an empty catalog: a dead server, a 500 or an offline moment used
 * to be folded into `[]`, which every surface then rendered as "nothing has been
 * produced here" — the operator could re-produce over server truth. Callers that must
 * distinguish the two (the lab's shared artifact cache) read this `Result`.
 */
export async function fetchArtifactsResult(catalogId: string, entityId?: string): Promise<Result<PipelineArtifact[], string>> {
  const q = new URLSearchParams({ catalogId });
  if (entityId) q.set('entityId', entityId);
  const r = await tryApiFetch<PipelineArtifact[]>(`/api/pipeline-artifacts?${q.toString()}`);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: r.error };
}

/**
 * GET the VERDICT-ONLY projection of a catalog's artifacts — status/tier/reason plus the two
 * content hashes, with no `data`/`ueAssets` blobs (see {@link StepSummary}).
 *
 * The whole-project read path. The coach ranks every catalog on first paint, and the full
 * route answers that with 7.41 MB of produce bodies against the real DB where this answers
 * with 134 KB. Same `Result` discipline as {@link fetchArtifactsResult}: a failed GET is NOT
 * an empty catalog, so the caller can render "unknown" rather than "nothing produced".
 */
export async function fetchStepSummaryResult(catalogId: string, entityId?: string): Promise<Result<StepSummary[], string>> {
  const q = new URLSearchParams({ catalogId });
  if (entityId) q.set('entityId', entityId);
  const r = await tryApiFetch<StepSummary[]>(`/api/pipeline-artifacts/summary?${q.toString()}`);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: r.error };
}

/**
 * The same projection for EVERY catalog in one request. A catalog missing from the answer holds no
 * rows; one that could not be read carries its own `error`. An answer without the map is a failure.
 */
export async function fetchAllStepSummariesResult(): Promise<Result<CatalogSummaries, string>> {
  const r = await tryApiFetch<{ catalogs?: CatalogSummaries } | null>('/api/pipeline-artifacts/summary?all=1');
  if (!r.ok) return { ok: false, error: r.error };
  const catalogs = r.data?.catalogs;
  return catalogs && typeof catalogs === 'object' ? { ok: true, data: catalogs } : { ok: false, error: 'the server sent an answer without a list' };
}

/**
 * POST one produced step's artifact, keeping the REASON a rejected write gave.
 *
 * This used to collapse to a boolean, which threw away the only information the operator
 * needed: the route answers a bad payload with the offending field names and a server
 * failure with its message, and all of it was reduced to `false` → a single unexplained
 * "not synced" dot. The `Result` mirrors {@link fetchArtifactsResult} on the read side, so
 * both directions of the write-through report failures the same way.
 */
export async function postArtifact(body: ArtifactUpsertBody): Promise<Result<PipelineArtifact, string>> {
  // Declare the producer. Everything this write-through carries was authored by a
  // deterministic produce body running in the browser — which is a real author, and used to
  // persist as `engine:'unknown'` (805 of 817 rows on 2026-09-04). It is declared only when
  // the payload does not ALREADY name a producer: a live-CLI produce round-trips the
  // server's own `Claude` stamp through here, and overwriting that with `Code` would replace
  // true provenance with a weaker truth. The server still refuses any engine a client
  // cannot honestly assert.
  const declared = readProvenance(body.data)?.engine ? undefined : LAB_PRODUCE_ENGINE;
  const r = await tryApiFetch<PipelineArtifact>('/api/pipeline-artifacts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, ...(declared ? { engine: declared } : {}) }),
  });
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: r.error };
}

/**
 * DELETE every persisted artifact for one entity (the server half of "Reset"). Returns a
 * `Result` rather than a boolean because the caller must SHOW the reason: a reset whose
 * server delete silently failed would be re-hydrated on the next load, so it may never be
 * reported as "done".
 */
export async function deleteEntityArtifacts(catalogId: string, entityId: string): Promise<Result<number, string>> {
  const q = new URLSearchParams({ catalogId, entityId });
  const r = await tryApiFetch<{ deleted: number }>(`/api/pipeline-artifacts?${q.toString()}`, { method: 'DELETE' });
  return r.ok ? { ok: true, data: r.data.deleted } : { ok: false, error: r.error };
}

/** Runner lease state read from the drain status route (mirrors `LeaseState` server-side). */
export interface DrainLeaseState {
  held: boolean;
  /** Scope of the oldest held lease (`catalog/entity` or `global`) — null when idle. */
  scope: string | null;
  since: string | null;
  scopes: string[];
}

/**
 * Read the current drain lease state (is the non-reentrant UE editor busy, and with what).
 * Non-throwing → null on failure so the runner chip degrades to "unknown/idle" rather than error.
 */
export async function fetchDrainLease(): Promise<DrainLeaseState | null> {
  const r = await tryApiFetch<DrainLeaseState>('/api/pipeline-artifacts/drain/status');
  return r.ok ? r.data : null;
}

/**
 * POST the drain route and keep EVERY outcome: the full {@link DrainSummary} on success, the
 * server's own refusal reason on a 409 (the lease names the scope already in flight), and the
 * error reason otherwise. Never throws.
 */
async function postDrain(body: Record<string, unknown>): Promise<DrainResponse> {
  try {
    const res = await fetch('/api/pipeline-artifacts/drain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 409) {
      // A refusal body that cannot be read is still a refusal — never an error.
      const refusal = (await Promise.resolve().then(() => res.json()).catch(() => null)) as { error?: unknown } | null;
      return typeof refusal?.error === 'string' ? { kind: 'locked', reason: refusal.error } : { kind: 'locked' };
    }
    const json = (await res.json()) as ApiResponse<DrainSummary>;
    if (!json.success) return { kind: 'error', reason: json.error };
    return { kind: 'ok', summary: json.data };
  } catch (e) {
    return { kind: 'error', reason: e instanceof Error ? e.message : 'Network error' };
  }
}

/**
 * Operator-triggered: run this entity's deferred L3/L4 gates through the live-UE runner. Returns
 * the whole outcome (ok / locked-with-reason / error) — it used to collapse every failure to
 * `null` and was typed as four counts, so the coach could show nothing of what happened.
 */
export async function drainGates(catalogId: string, entityId: string): Promise<DrainResponse> {
  return postDrain({ catalogId, entityId });
}

/**
 * CATALOG-LEVEL batch drain: sends the WHOLE set of deferred entities in ONE request
 * (`{ catalogId, entityIds }`), so the server does one artifact collection + one grouped
 * editor boot for every gate across all the entities — not one boot per entity. Returns
 * one of the three outcomes the Matrix drain reacts to:
 * - `ok` — the aggregate {@link DrainSummary} for the whole set (per-step results, tagged
 *   with their `job.entityId`, so per-entity fail reasons survive the fold).
 * - `locked` — HTTP 409: the batch lease is ALL-OR-NOTHING, so if ANY requested entity is
 *   already in flight the server refuses the whole batch (the caller retries once, then
 *   records every requested entity as locked).
 * - `error` — network/server failure.
 * The route documents no batch-size limit (one collection + one grouped boot cover the set),
 * so the caller sends the full list in a single POST.
 */
export async function drainCatalogGates(catalogId: string, entityIds: string[]): Promise<DrainOutcome> {
  const outcome = await postDrain({ catalogId, entityIds });
  // The batch path records a refusal per entity and points at the runner chip; its outcome
  // shape stays exactly `{ kind: 'locked' }`.
  return outcome.kind === 'locked' ? { kind: 'locked' } : outcome;
}
