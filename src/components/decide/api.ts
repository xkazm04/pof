/**
 * The Decision Studio page's client calls. Talks to the routes only (the studio, council and status libraries are
 * server-only); imports wire TYPES only, plus the pure URL helpers (`@/lib/decision-studio/urls`). Every call answers a `Result`, never throws.
 *
 *  - reads: `GET /api/games`, `GET /api/games/<g>/status`, `GET /api/games/<g>/studio`, `GET /api/council/presets`,
 *    `GET /api/council/runs/<id>`;
 *  - writes: `POST .../studio/submit` (human gate: a fresh page token from `GET .../status/gate` sent as
 *    `x-poof-gate`, the Floor Plan's approach), `POST .../studio/handoff` (the same human gate: the move to the Floor
 *    Plan) and `POST .../studio/explorations` (`requireOperator`: a same-origin
 *    browser fetch passes in local mode; with `POF_OPERATOR_TOKEN` set the page is refused and says so).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { CouncilPreset, CouncilRun } from '@/lib/council/types';
import type { Exploration, StudioRequest, StudioSubmit } from '@/lib/decision-studio/types';
import type { GamesList } from '@/lib/games/gameSummary';
import type { HandoffResult } from '@/lib/decision-studio/media';
import { floorPlanUrl, studioFileUrl } from '@/lib/decision-studio/urls';
import { err, ok, type Result } from '@/types/result';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';

/** The human-gate header: the one shared constant (`@/lib/game-status/gateHeader`). */
export const GATE_HEADER = STATUS_GATE_HEADER;

const g = (id: string) => `/api/games/${encodeURIComponent(id)}`;
export const decideUrls = {
  games: () => '/api/games',
  status: (id: string) => `${g(id)}/status`,
  studio: (id: string) => `${g(id)}/studio`,
  gate: (id: string) => `${g(id)}/status/gate`,
  submit: (id: string) => `${g(id)}/studio/submit`,
  explorations: (id: string) => `${g(id)}/studio/explorations`,
  presets: () => '/api/council/presets',
  run: (runId: string) => `/api/council/runs/${encodeURIComponent(runId)}`,
  /** A round's file (`<explorationId>/<roundId>/<file...>`), each segment encoded, `/` kept. */
  file: (id: string, explorationId: string, roundId: string, file: string) => studioFileUrl(id, explorationId, roundId, file),
  floorPlan: (id: string) => floorPlanUrl(id),
  media: (id: string) => `${g(id)}/studio/media`,
  handoff: (id: string) => `${g(id)}/studio/handoff`,
  /** /decide opened on one decision. */
  decide: (id: string, dimension?: string) => `/decide?g=${encodeURIComponent(id)}${dimension ? `&d=${encodeURIComponent(dimension)}` : ''}`,
};

/** The studio read (`pof.studio/1`). `councilRuns` rows are the Studio's own view of the runs it started. */
export interface StudioCouncilRunRow {
  runId: string; explorationId: string; roundId: string; direction: string;
  state: 'running' | 'landed' | 'failed'; createdAt: string; note?: string;
}
/** A request with when it was settled (the studio read's `recentRequests`). */
export type StudioRequestRow = StudioRequest & { settledAt?: string };
export interface StudioRead {
  format: string; gameId: string; explorations: Exploration[]; requests: StudioRequest[]; councilRuns: StudioCouncilRunRow[];
  /** The last 50 requests in every state (absent from an older server: the page then knows only the pending ones). */
  recentRequests?: StudioRequestRow[];
}
export interface SubmitAck {
  exploration: Exploration; inboxId?: string; councilRunId?: string; roundId?: string; requestId?: string;
}

async function call<T>(url: string, init?: RequestInit): Promise<Result<T, string> & { status?: number }> {
  try {
    const res = await fetch(url, { cache: 'no-store', ...init });
    let json: { success?: boolean; data?: T; error?: string } | null = null;
    try { json = await res.json(); } catch { /* an unreadable body is reported with its HTTP status */ }
    if (json?.success) return ok(json.data as T);
    return { ...err(json?.error || `Request failed (HTTP ${res.status})`), status: res.status };
  } catch (e) {
    return err(e instanceof Error ? e.message : 'Network error');
  }
}

export const getGames = () => call<GamesList>(decideUrls.games());
export const getStudio = (id: string) => call<StudioRead>(decideUrls.studio(id));
export const getPresets = () => call<{ presets: CouncilPreset[] }>(decideUrls.presets());
export const getRun = (runId: string) => call<CouncilRun>(decideUrls.run(runId));

/** The status snapshot; a 404 is "no status yet" (`ok` with `null`), not an error. */
export async function getStatus(id: string): Promise<Result<StatusSnapshot | null, string>> {
  const r = await call<StatusSnapshot>(decideUrls.status(id));
  if (r.ok) return r;
  return r.status === 404 ? ok(null) : r;
}

/** The human gate: a page token minted for this click (cheap, so never cached across clicks). */
async function gateToken(id: string): Promise<Result<string, string>> {
  const r = await call<{ token: string; expiresAt: number }>(decideUrls.gate(id));
  if (r.ok && typeof r.data?.token === 'string') return ok(r.data.token);
  return err(`Human gate: no page token (${r.ok ? 'the answer had no token' : r.error}); nothing was sent.`);
}

const json = (body: unknown, extra: Record<string, string> = {}): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body),
});

export async function postSubmit(id: string, body: StudioSubmit): Promise<Result<SubmitAck, string>> {
  const t = await gateToken(id);
  if (!t.ok) return t;
  return call<SubmitAck>(decideUrls.submit(id), json(body, { [GATE_HEADER]: t.data }));
}

export async function postExploration(id: string, dimension: string, question: string): Promise<Result<{ exploration: Exploration }, string>> {
  const r = await call<{ exploration: Exploration }>(decideUrls.explorations(id), json({ dimension, question }));
  if (r.ok || r.status !== 401) return r;
  return err(`${r.error} (this server sets POF_OPERATOR_TOKEN, so only the agent can open an exploration: ask it in chat)`);
}

/** "Move to the Floor Plan": phase, the planned fill run and the agent's request, once (a repeat answers `already`). */
export async function postHandoff(id: string): Promise<Result<HandoffResult, string>> {
  const t = await gateToken(id);
  if (!t.ok) return t;
  return call<HandoffResult>(decideUrls.handoff(id), json({}, { [GATE_HEADER]: t.data }));
}
