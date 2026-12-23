/**
 * Tripo3D cloud runner — the CLOUD 3D-generation route that sits next to PoF's
 * open-source LOCAL route (TripoSR / Hunyuan3D). Instead of spawning a python
 * process on the local GPU, it drives Tripo's REST API (api.tripo3d.ai):
 * upload → create task → poll to completion → download the resulting .glb.
 *
 * Why add it next to the local route:
 *  - it brings TEXT-to-3D, which the local route lacks (TripoSR/Hunyuan are image-only);
 *  - its image-to-3D competes with Hunyuan (higher fidelity + PBR textures + game-ready
 *    quad topology) with zero local VRAM.
 * License caveat: the Tripo FREE tier is NON-COMMERCIAL (CC BY 4.0) — same class as
 * Hunyuan3D. TripoSR (MIT) stays the commercial-safe local fallback behind the same
 * generate-route interface.
 *
 * Same testability shape as the local runners (triposr-runner / hunyuan-runner):
 * pure cores (body-builder + response parsers) + an injectable HTTP seam so the
 * create→poll→download orchestration is unit-tested without the network or credits.
 */
import { existsSync } from 'node:fs';

export const TRIPO_BASE = 'https://api.tripo3d.ai/v2/openapi';

/**
 * Slot names of Tripo's multiview input, in the POSITIONAL order the API expects.
 *
 * PROVEN LIVE 2026-09-07 (task 7f08effe, model v3.1-20260211), not read off the docs —
 * whose pages are JS-rendered and could not be fetched. A neutral grey cube was
 * generated from four views identical but for one large digit each (slot 0 -> "1" …
 * slot 3 -> "4"), then rendered from four yaws:
 *
 *     yaw   0 (+X) -> "1"   slot 0  front
 *     yaw  90 (+Y) -> "2"   slot 1  left
 *     yaw 180 (-X) -> "3"   slot 2  back
 *     yaw 270 (-Y) -> "4"   slot 3  right
 *
 * So the array is STRICTLY POSITIONAL: each slot lands on its own side, advancing one
 * quarter-turn per index, with 0/2 opposite and 1/3 opposite. With the front at +X and
 * up at +Z the object's OWN left is +Y — where slot 1 landed — so `left` here means the
 * subject's left (the side that appears on the viewer's right when facing the front),
 * the standard convention. Reorder this and every view lands on the wrong face.
 *
 * A first probe using a different COLOUR per side proved nothing and is not worth
 * repeating: the texture prior averaged the four colours across the whole mesh
 * (green 81% / blue 15% / yellow 4% / red 0%) instead of placing them. Localized marks
 * survive; global colour does not.
 */
export const TRIPO_VIEW_ORDER = ['front', 'left', 'back', 'right'] as const;
export type TripoView = (typeof TRIPO_VIEW_ORDER)[number];

/** One view of a multiview set. Supply exactly one of path / token / url. */
export interface TripoViewImage {
  /** Local image file (uploaded to get a token, like `imagePath`). */
  path?: string;
  /** Pre-uploaded Tripo image token. */
  token?: string;
  /** Public image URL. */
  url?: string;
  /** Image MIME sub-type; derived from `path`/`url` when unset. */
  type?: string;
}

export interface TripoSpec {
  mode: 'text-to-3d' | 'image-to-3d' | 'multiview-to-3d';
  /** Full output mesh path; Tripo returns a .glb. */
  outputPath: string;
  /** text-to-3d: the natural-language prompt. */
  prompt?: string;
  /** image-to-3d: a local image file (uploaded to get a token). */
  imagePath?: string;
  /** image-to-3d: a pre-uploaded Tripo image token (skip the upload step). */
  imageToken?: string;
  /** image-to-3d: a public image URL (skip the upload step). */
  imageUrl?: string;
  /** Image MIME sub-type Tripo expects (png/jpg/webp); derived from imagePath if unset. */
  imageType?: string;
  /**
   * multiview-to-3d: the view set. `front` is REQUIRED; the other slots are optional and
   * a skipped slot is sent as `{}` so the supplied views keep their position.
   *
   * PoF has described a multi-view master reference set since `reference-roles.ts`
   * (role `multiview-master`, practice #7) but every 3D runner accepted exactly ONE
   * image, so the extra views were generated and then discarded. This is the seam that
   * lets them reach the generator.
   */
  views?: Partial<Record<TripoView, TripoViewImage>>;
  /** Tripo model version, e.g. 'v2.5-20250123'. Omitted → account default. */
  modelVersion?: string;
  /**
   * Face budget handed to the provider. Authored in TRIANGLES (see `face-budget.ts`);
   * convert with `providerFaceLimit` when requesting `quad` topology, because the
   * provider counts FACES and a quad is two triangles.
   */
  faceLimit?: number;
  texture?: boolean;
  pbr?: boolean;
  /**
   * Texture fidelity Tripo renders at. `detailed` is what BOTH of PoF's independently
   * recorded pass recipes require — the character pipeline's audited winner
   * (`model_version=v3.1-20260211, texture_quality=detailed, pbr=true`) and the gap-loop
   * campaign's "settings that clear the bar" (`--face-limit 40000 --pbr
   * --texture-quality detailed`). The CLI (`scripts/visual-gen/pof_tripo.mjs`) could send
   * it and this server seam could not, so the governed path was unable to express the
   * only settings either source had ever seen pass.
   */
  textureQuality?: 'standard' | 'detailed';
  /** Quad (game-ready) topology instead of triangles. */
  quad?: boolean;
  /**
   * Tripo's "Smart Mesh" / hand-crafted-topology mode — what the vendor markets as
   * "P1"/"P2" is this flag on the SAME `model_version`, not a distinct model id (verified
   * against the primary API docs: model_version only ever accepts v3.1-20260211 or
   * v3.0-20250812). Unlike `quad`, this stays compatible with `texture`/`pbr` and does not
   * change the delivered container — the docs' apparent incompatibility note actually
   * belongs to a different flag, `generate_parts`, not this one. `face_limit` must be
   * 1000-20000 when this is true (500-10000 if `quad` is ALSO true). Costs +10 credits.
   */
  smartLowPoly?: boolean;
  /**
   * Asset class this mesh is being generated as (`character`, `prop`, …). Carried so the
   * Tier-1 gate can grade it class-aware; never sent to the provider.
   */
  assetClass?: string;
  /**
   * Real-world size the asset should have — its longest extent in METRES. Every
   * generator returns a ~1 m box regardless of the asset, so this is what the Tier-1
   * gate holds the delivery to (see `world-scale.ts`). Never sent to the provider.
   * Omitted → a character defaults to the UE5 Mannequin (1.8 m); other classes stay
   * ungraded rather than guessed.
   */
  targetExtentM?: number;
  /**
   * How many generations this request may spend before giving up on the Tier-1 gate.
   * Defaults to 1 (single shot, unchanged cost); the job store caps it at
   * `MAX_GENERATION_ATTEMPTS`. Orchestration only — never sent to the provider.
   */
  maxAttempts?: number;
  /** Override the API key; else env.TRIPO_API_KEY. */
  apiKey?: string;
  pollIntervalMs?: number;
  maxPollMs?: number;
  /** Hard cap on poll iterations (defaults to maxPollMs/pollIntervalMs). */
  maxPolls?: number;
}

export interface TripoResult {
  ok: boolean;
  error?: string;
  meshPath?: string;
  taskId?: string;
  status?: string;
  modelUrl?: string;
  /**
   * Tripo's own preview render of the finished mesh, when the task output carried one.
   * Captured because the Tier-1 gate is GEOMETRY only (`pof_mesh_critique.py` measures
   * faces/watertight/components through trimesh and cannot see a smeared face), while the
   * proven aesthetic gate is a VLM scoring an image. This is that image, produced by the
   * provider — so the app path can be gated without a local GLB renderer.
   */
  renderUrl?: string;
  /**
   * Set when the format Tripo delivered does not match the extension we wrote it to.
   * `quad: true` is documented to change the delivered container, so a `.glb` path can
   * end up holding FBX bytes — the extension would then lie to every consumer
   * (`mesh-critique`'s trimesh load, the GLB viewer, the UE import). Reported rather
   * than assumed: the check reads the delivered URL instead of trusting the option.
   */
  formatMismatch?: string;
  /**
   * On a failure that still holds `taskId`: whether that PAID task can be recovered by id
   * (`awaitTripoTask`) instead of bought again. `true` when PoF stopped looking (poll
   * window spent, unreadable polls, a failed download of a finished task); `false` when
   * Tripo itself gave a terminal verdict. Absent is read as recoverable when a task id is
   * held — see `isRecoverableTripoFailure`.
   */
  recoverable?: boolean;
  durationMs: number;
}

/**
 * Task ids are interpolated into `GET /task/{id}`, so only letters, digits and dashes pass
 * (Tripo issues UUIDs; nothing here depends on that shape). Pure.
 */
export function isTripoTaskId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(id);
}

/**
 * A failed result whose paid task may still deliver: it holds a task id and Tripo did not
 * report a terminal verdict. Re-rolling such a result buys a SECOND task while the first
 * one runs; the honest next step is to recover the first by id. Pure.
 */
export function isRecoverableTripoFailure(r: TripoResult): boolean {
  return !r.ok && isTripoTaskId(r.taskId) && r.recoverable !== false;
}

/** Mesh extension carried by a model URL, lowercased. Query/fragment stripped
 *  (signed CDN URLs carry both). Undefined when the URL states none — never guessed. */
export function deliveredFormat(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const path = url.split(/[?#]/)[0];
  const last = path.split('/').pop() ?? '';
  const dot = last.lastIndexOf('.');
  if (dot <= 0 || dot === last.length - 1) return undefined;
  return last.slice(dot + 1).toLowerCase();
}

/**
 * Compare what the provider delivered against the file we are about to write it to.
 * Returns a named reason on a mismatch (or when the delivered format is unknowable),
 * and undefined when they agree. Pure.
 */
export function formatMismatchReason(modelUrl: string | undefined, outputPath: string): string | undefined {
  const want = deliveredFormat(outputPath);
  const got = deliveredFormat(modelUrl);
  if (!got) {
    return `delivered format could not be determined from the model URL — the bytes were written to a ${want ?? 'extension-less'} path without confirming they are ${want ?? 'that format'}`;
  }
  if (!want || got === want) return undefined;
  return `Tripo delivered ${got} but the mesh was written to a .${want} path — the extension misreports the contents (quad topology can change the delivered container); convert it or write it to a .${got} path`;
}

function tripoErr(json: unknown): string {
  const j = json as { code?: number; message?: string; suggestion?: string } | undefined;
  if (j && typeof j.code === 'number') {
    return `Tripo error ${j.code}: ${j.message ?? 'unknown'}${j.suggestion ? ` (${j.suggestion})` : ''}`;
  }
  return 'unexpected Tripo response';
}

/**
 * File extension → the image `type` Tripo expects (jpeg→jpg), from a path or a URL. Reads
 * the last segment only, query/fragment stripped (signed CDN URLs carry both); a name with
 * no extension is `png`. Pure.
 */
export function imageTypeFromPath(path: string): string {
  const name = path.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return ext === 'jpeg' ? 'jpg' : ext || 'png';
}

/**
 * One entry of a `multiview_to_model` `files` array. A skipped slot is `{}` — the live
 * API accepts both `{}` and `null` there (probed 2026-09-07), and `{}` is Tripo's
 * documented form. Pure.
 */
export function viewFileEntry(view: TripoViewImage | undefined): Record<string, unknown> {
  if (!view || (!view.token && !view.url)) return {};
  const type = view.type ?? imageTypeFromPath(view.path ?? view.url ?? '');
  return view.token ? { type, file_token: view.token } : { type, url: view.url };
}

/** Build the POST /task JSON body. Pure. */
export function buildCreateTaskBody(spec: TripoSpec): Record<string, unknown> {
  const opt: Record<string, unknown> = {};
  if (spec.modelVersion) opt.model_version = spec.modelVersion;
  if (spec.faceLimit !== undefined) opt.face_limit = spec.faceLimit;
  if (spec.texture !== undefined) opt.texture = spec.texture;
  if (spec.pbr !== undefined) opt.pbr = spec.pbr;
  if (spec.textureQuality) opt.texture_quality = spec.textureQuality;
  if (spec.quad !== undefined) opt.quad = spec.quad;
  if (spec.smartLowPoly !== undefined) opt.smart_low_poly = spec.smartLowPoly;

  if (spec.mode === 'text-to-3d') {
    return { type: 'text_to_model', prompt: spec.prompt ?? '', ...opt };
  }
  if (spec.mode === 'multiview-to-3d') {
    const files = TRIPO_VIEW_ORDER.map((v) => viewFileEntry(spec.views?.[v]));
    return { type: 'multiview_to_model', files, ...opt };
  }
  const type = spec.imageType ?? imageTypeFromPath(spec.imagePath ?? spec.imageUrl ?? '');
  const file = spec.imageToken
    ? { type, file_token: spec.imageToken }
    : { type, url: spec.imageUrl };
  return { type: 'image_to_model', file, ...opt };
}

export interface ParsedCreate { ok: boolean; taskId?: string; error?: string }

/** Parse POST /task → task id. Pure. */
export function parseTaskCreate(json: unknown): ParsedCreate {
  const j = json as { code?: number; data?: { task_id?: string } } | undefined;
  if (j && j.code === 0 && j.data?.task_id) return { ok: true, taskId: j.data.task_id };
  return { ok: false, error: tripoErr(json) };
}

/**
 * `transient` is the state a POLL RESPONSE could not be read in, or in which Tripo itself says
 * "unknown" — distinct from
 * `failed`, which is a verdict Tripo actually reported. Conflating them abandoned a
 * live paid job on 2026-09-07 (task 7f08effe: given up after ~29 polls with
 * "unexpected Tripo response" while the task was still running, and still at 76% when
 * checked afterwards). A read error is not a build failure.
 */
export type TripoState = 'pending' | 'success' | 'failed' | 'transient';
export interface ParsedStatus {
  state: TripoState;
  status?: string;
  progress?: number;
  modelUrl?: string;
  pbrModelUrl?: string;
  /** Provider-rendered preview of the finished mesh, when the output carried one. */
  renderUrl?: string;
  error?: string;
}
const TERMINAL_FAIL = new Set(['failed', 'cancelled', 'banned', 'expired']);

/**
 * Tripo answered, and its answer is that it does not know. That is no verdict on a task that is
 * paid for, so it is watched on like an unreadable poll and stays collectable by its id. Pure.
 */
function unknownStatus(status: string): ParsedStatus | undefined {
  return status === 'unknown' ? { state: 'transient', status, error: 'Tripo gives the task status as "unknown"' } : undefined;
}

/** Parse GET /task/{id} → normalized state + the download URL. Pure. */
export function parseTaskStatus(json: unknown): ParsedStatus {
  const j = json as { code?: number; data?: { status?: string; progress?: number; output?: Record<string, string> } } | undefined;
  // Unreadable — a body that never parsed (defaultHttp turns a non-JSON response into
  // `undefined`), a rate-limit or 5xx envelope, a gateway HTML page. The task itself is
  // unaffected; only our view of it failed, so the caller must retry, not give up.
  if (!j || j.code !== 0 || !j.data) return { state: 'transient', error: tripoErr(json) };
  const status = String(j.data.status ?? '').toLowerCase();
  const out = j.data.output ?? {};
  const modelUrl = out.pbr_model || out.model || out.base_model;
  // Tripo names the preview render inconsistently across model versions; read all three
  // spellings the CLI already handles rather than pinning one and silently losing it.
  const renderUrl = out.rendered_image || out.render_image || out.thumbnail;
  if (status === 'success') {
    return { state: 'success', status, progress: 100, modelUrl, pbrModelUrl: out.pbr_model, renderUrl };
  }
  if (TERMINAL_FAIL.has(status)) return { state: 'failed', status, error: `task ${status}` };
  return unknownStatus(status) ?? { state: 'pending', status, progress: typeof j.data.progress === 'number' ? j.data.progress : undefined };
}

export interface ParsedUpload { ok: boolean; imageToken?: string; error?: string }

/** Parse POST /upload → the reusable image token. Pure. */
export function parseUpload(json: unknown): ParsedUpload {
  const j = json as { code?: number; data?: { image_token?: string } } | undefined;
  if (j && j.code === 0 && j.data?.image_token) return { ok: true, imageToken: j.data.image_token };
  return { ok: false, error: tripoErr(json) };
}

// ── v3 groundwork (2026-08-18) ──────────────────────────────────────────────
//
// Tripo's own official Python SDK (VAST-AI-Research/tripo-python-sdk, verified against
// its source — the vendor's real reference client, more authoritative than the docs
// site) still routes text_to_model/image_to_model through v2's universal POST /task as
// of its latest commit. v3 is used for exactly ONE operation there: mesh segmentation,
// and only for its newest model (v2.0-20260430). So this does NOT migrate generation —
// TripoSpec/buildCreateTaskBody/runTripo/TRIPO_BASE are all untouched and stay on v2,
// which is what actually works today. This adds the verified-real v3 transport + the
// one verified-real v3 request shape (mesh segmentation), so a future session building
// that feature (tracked in docs/research/impact-map.md as a real backlog item) has a
// tested foundation instead of starting from an unverified docs-site example. Nothing
// here is called by the production generation path.

export const TRIPO_V3_BASE = 'https://openapi.tripo3d.ai';

/** The only model version the SDK actually routes to v3 for mesh segmentation. */
export const TRIPO_V3_SEGMENT_MODEL = 'v2.0-20260430';

export interface MeshSegmentSpec {
  /** task_id of the already-generated model to segment. */
  originalModelTaskId: string;
  segmentationGranularity?: 'simple' | 'balanced' | 'detailed';
  /** Local file path or an apiv3 file_<uuid> token — pass the token, upload separately. */
  refImageToken?: string;
  splitByConnectivity?: boolean;
}

/**
 * Build the POST /v3/mesh/segment JSON body. Pure. Mirrors the SDK's verified v3 branch
 * of `mesh_segmentation()` exactly (model pinned to the v3-routed version — the v1.0
 * legacy version stays on v2's create_task, out of scope here).
 */
export function buildMeshSegmentBody(spec: MeshSegmentSpec): Record<string, unknown> {
  const body: Record<string, unknown> = {
    type: 'mesh_segmentation',
    model: TRIPO_V3_SEGMENT_MODEL,
    input: spec.originalModelTaskId,
  };
  if (spec.segmentationGranularity) body.segmentation_granularity = spec.segmentationGranularity;
  if (spec.refImageToken) body.ref_image = spec.refImageToken;
  if (spec.splitByConnectivity !== undefined) body.split_by_connectivity = spec.splitByConnectivity;
  return body;
}

/**
 * v3 task-status response shape, verified verbatim from Tripo's own quick-start example:
 * `{"code":0,"data":{"task_id":...,"type":...,"status":...,"progress":...,"output":
 * {"model_url":...,"rendered_image_url":...}}}`. The create-task envelope
 * (`{code,data:{task_id}}`) is IDENTICAL to v2's, so `parseTaskCreate` above already
 * covers v3 task creation — only the status/output field names differ (`model_url` /
 * `rendered_image_url` singular, vs v2's three-way model split and three render-field
 * spellings), which is why this gets its own parser instead of extending
 * `parseTaskStatus`.
 */
export function parseV3TaskStatus(json: unknown): ParsedStatus {
  const j = json as { code?: number; data?: { status?: string; progress?: number; output?: { model_url?: string; rendered_image_url?: string } } } | undefined;
  // Same rule as v2's parseTaskStatus: an unreadable poll is not a verdict on the task.
  if (!j || j.code !== 0 || !j.data) return { state: 'transient', error: tripoErr(json) };
  const status = String(j.data.status ?? '').toLowerCase();
  const out = j.data.output ?? {};
  if (status === 'success') {
    return { state: 'success', status, progress: 100, modelUrl: out.model_url, renderUrl: out.rendered_image_url };
  }
  if (TERMINAL_FAIL.has(status)) return { state: 'failed', status, error: `task ${status}` };
  return unknownStatus(status) ?? { state: 'pending', status, progress: typeof j.data.progress === 'number' ? j.data.progress : undefined };
}

export interface TripoV3Http {
  postJson: (url: string, headers: Record<string, string>, body: unknown) => Promise<{ status: number; json: unknown }>;
  getJson: (url: string, headers: Record<string, string>) => Promise<{ status: number; json: unknown }>;
}

const defaultV3Http: TripoV3Http = {
  postJson: async (url, headers, body) => {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => undefined) };
  },
  getJson: async (url, headers) => {
    const res = await fetch(url, { headers });
    return { status: res.status, json: await res.json().catch(() => undefined) };
  },
};

/**
 * Create a mesh-segmentation task on v3. No polling/download loop yet — unlike
 * `runTripo`, this has no production caller, so a full orchestration would be
 * unexercised code. Returns the task id; poll it with `parseV3TaskStatus` against
 * `GET {TRIPO_V3_BASE}/v3/tasks/{task_id}`.
 */
export async function createMeshSegmentTask(
  spec: MeshSegmentSpec,
  deps: { http?: TripoV3Http; env?: Record<string, string | undefined>; apiKey?: string } = {},
): Promise<{ ok: boolean; taskId?: string; error?: string }> {
  const env = deps.env ?? process.env;
  const key = deps.apiKey ?? env.TRIPO_API_KEY;
  if (!key) return { ok: false, error: 'TRIPO_API_KEY not set (get a free key at https://platform.tripo3d.ai)' };
  const http = deps.http ?? defaultV3Http;
  const body = buildMeshSegmentBody(spec);
  const res = await http.postJson(`${TRIPO_V3_BASE}/v3/mesh/segment`, { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body);
  return parseTaskCreate(res.json);
}

export interface TripoHttp {
  postJson: (url: string, headers: Record<string, string>, body: unknown) => Promise<{ status: number; json: unknown }>;
  getJson: (url: string, headers: Record<string, string>) => Promise<{ status: number; json: unknown }>;
  uploadImage: (url: string, headers: Record<string, string>, filePath: string) => Promise<{ status: number; json: unknown }>;
  download: (url: string, destPath: string) => Promise<boolean>;
}

export interface TripoDeps {
  http?: TripoHttp;
  env?: Record<string, string | undefined>;
  fileExists?: (p: string) => boolean;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /**
   * Called the moment Tripo accepts a new task — before polling starts — so a caller holds
   * the paid handle while the job runs, not only once it ends.
   */
  onTaskCreated?: (taskId: string) => void;
  /**
   * Called after every poll with Tripo's status (`unreadable` for a response that could not
   * be read) and progress, so an operator surface can show a run that is still alive.
   */
  onStatus?: (status: string, progress?: number) => void;
  /** Called with the reusable image token after each image upload (multiview: per slot). */
  onImageUploaded?: (token: string, view?: TripoView) => void;
}

/** How long to watch a task. Shared by a fresh run (from `TripoSpec`) and a recovery. */
export interface TripoPollOptions {
  /** Override the API key; else env.TRIPO_API_KEY. */
  apiKey?: string;
  pollIntervalMs?: number;
  maxPollMs?: number;
  /** Hard cap on poll iterations (defaults to maxPollMs/pollIntervalMs). */
  maxPolls?: number;
}

function terr(message: string, start: number, now: () => number, taskId?: string, recoverable?: boolean): TripoResult {
  return { ok: false, error: message, taskId, durationMs: now() - start, ...(recoverable !== undefined ? { recoverable } : {}) };
}

const MISSING_KEY = 'TRIPO_API_KEY not set (get a free key at https://platform.tripo3d.ai)';

const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

interface PollCtx {
  http: TripoHttp;
  auth: Record<string, string>;
  fileExists: (p: string) => boolean;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  onStatus?: (status: string, progress?: number) => void;
  start: number;
}

function resolveCtx(deps: TripoDeps): Omit<PollCtx, 'auth' | 'start'> {
  return {
    http: deps.http ?? defaultHttp,
    fileExists: deps.fileExists ?? existsSync,
    now: deps.now ?? (() => Date.now()),
    sleep: deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))),
    onStatus: deps.onStatus,
  };
}

/**
 * Recover an EXISTING Tripo task: poll `GET /task/{id}` to completion and download its
 * model. It never uploads and never creates a task, so it never pays — this is how a task
 * PoF stopped watching (the 5-min poll window, a server restart) is collected instead of
 * bought again. Same result shape as `runTripo`.
 */
export async function awaitTripoTask(
  taskId: string,
  outputPath: string,
  deps: TripoDeps & TripoPollOptions = {},
): Promise<TripoResult> {
  const ctx = resolveCtx(deps);
  const start = ctx.now();
  if (!isTripoTaskId(taskId)) {
    return terr('invalid Tripo task id (letters, digits and dashes only)', start, ctx.now, undefined, false);
  }
  const key = deps.apiKey ?? (deps.env ?? process.env).TRIPO_API_KEY;
  if (!key) return terr(MISSING_KEY, start, ctx.now, taskId);
  return pollTripoTask(taskId, outputPath, deps, { ...ctx, auth: { Authorization: `Bearer ${key}` }, start });
}

/** Poll one task to a terminal state and download its model. Shared by run + recover. */
async function pollTripoTask(taskId: string, outputPath: string, opts: TripoPollOptions, ctx: PollCtx): Promise<TripoResult> {
  const { http, auth, fileExists, now, sleep, start } = ctx;
  const pollInterval = opts.pollIntervalMs ?? 4000;
  const maxPoll = opts.maxPollMs ?? 300_000;
  const maxPolls = opts.maxPolls ?? Math.max(1, Math.ceil(maxPoll / pollInterval));
  let unreadable = 0;
  let lastUnreadable: string | undefined;
  for (let i = 0; i < maxPolls; i++) {
    // A rejected request (dropped socket, DNS blip) is an unreadable poll like any other:
    // the task is unaffected and paid for, so it must not escape as a job-ending throw.
    const ps: ParsedStatus = await http.getJson(`${TRIPO_BASE}/task/${taskId}`, auth).then(
      (s) => parseTaskStatus(s.json),
      (e: unknown): ParsedStatus => ({ state: 'transient', error: `poll request failed: ${reasonOf(e)}` }),
    );
    ctx.onStatus?.(ps.status ?? (ps.state === 'transient' ? 'unreadable' : ps.state), ps.progress);
    if (ps.state === 'success') {
      if (!ps.modelUrl) return terr('task succeeded but no model URL in output', start, now, taskId, false);
      // The task finished and is paid for: a fresh poll re-issues the model URL, so a
      // failed download is recoverable for free, however it failed.
      let thrown: string | undefined;
      const ok = await http.download(ps.modelUrl, outputPath).catch((e: unknown) => {
        thrown = reasonOf(e);
        return false;
      });
      if (thrown) return terr(`model download failed: ${thrown}`, start, now, taskId, true);
      if (!ok || !fileExists(outputPath)) return terr('model download failed', start, now, taskId, true);
      return {
        ok: true,
        meshPath: outputPath,
        taskId,
        status: ps.status,
        modelUrl: ps.modelUrl,
        renderUrl: ps.renderUrl,
        formatMismatch: formatMismatchReason(ps.modelUrl, outputPath),
        durationMs: now() - start,
      };
    }
    if (ps.state === 'failed') return { ...terr(ps.error ?? 'task failed', start, now, taskId, false), status: ps.status };
    if (ps.state === 'transient') {
      lastUnreadable = ps.error;
      unreadable++;
    }
    if (i < maxPolls - 1) await sleep(pollInterval);
  }
  if (unreadable > 0) {
    // Say how many reads failed and keep the task id: the job may still be running and
    // is already paid for, so the caller needs the handle to recover the mesh.
    return terr(
      `gave up after ${maxPolls} polls — ${unreadable} unreadable response(s), last: ${lastUnreadable ?? 'unknown'}. The task may still be running; recover it by task id.`,
      start, now, taskId, true,
    );
  }
  return terr(`timed out after ${maxPolls} polls (~${maxPoll}ms)`, start, now, taskId, true);
}

/** Run a Tripo cloud generation (text/image → .glb) and return the observed result. */
export async function runTripo(spec: TripoSpec, deps: TripoDeps = {}): Promise<TripoResult> {
  const env = deps.env ?? process.env;
  const ctx = resolveCtx(deps);
  const { fileExists, now, http } = ctx;
  const start = now();

  const key = spec.apiKey ?? env.TRIPO_API_KEY;
  if (!key) return terr(MISSING_KEY, start, now);
  const auth = { Authorization: `Bearer ${key}` };

  if (spec.mode === 'text-to-3d' && !spec.prompt?.trim()) return terr('text-to-3d needs a prompt', start, now);
  if (spec.mode === 'image-to-3d' && !spec.imagePath && !spec.imageToken && !spec.imageUrl) {
    return terr('image-to-3d needs imagePath, imageToken, or imageUrl', start, now);
  }
  if (spec.mode === 'multiview-to-3d') {
    const front = spec.views?.front;
    if (!front || (!front.path && !front.token && !front.url)) {
      return terr('multiview-to-3d needs at least a front view (views.front)', start, now);
    }
  }

  // Upload a local image → token (skipped when a token or public URL is supplied).
  let resolved = spec;
  if (spec.mode === 'multiview-to-3d') {
    const views: Partial<Record<TripoView, TripoViewImage>> = { ...spec.views };
    for (const slot of TRIPO_VIEW_ORDER) {
      const v = views[slot];
      if (!v?.path || v.token || v.url) continue;
      if (!fileExists(v.path)) return terr(`image not found: ${v.path}`, start, now);
      const up = await http.uploadImage(`${TRIPO_BASE}/upload`, auth, v.path);
      const pu = parseUpload(up.json);
      if (!pu.ok) return terr(`upload failed (${slot} view): ${pu.error}`, start, now);
      deps.onImageUploaded?.(pu.imageToken!, slot);
      views[slot] = { ...v, token: pu.imageToken, type: v.type ?? imageTypeFromPath(v.path) };
    }
    resolved = { ...spec, views };
  }
  if (spec.mode === 'image-to-3d' && spec.imagePath && !spec.imageToken && !spec.imageUrl) {
    if (!fileExists(spec.imagePath)) return terr(`image not found: ${spec.imagePath}`, start, now);
    const up = await http.uploadImage(`${TRIPO_BASE}/upload`, auth, spec.imagePath);
    const pu = parseUpload(up.json);
    if (!pu.ok) return terr(`upload failed: ${pu.error}`, start, now);
    deps.onImageUploaded?.(pu.imageToken!);
    resolved = { ...spec, imageToken: pu.imageToken, imageType: spec.imageType ?? imageTypeFromPath(spec.imagePath) };
  }

  const body = buildCreateTaskBody(resolved);
  const created = await http.postJson(`${TRIPO_BASE}/task`, { ...auth, 'Content-Type': 'application/json' }, body);
  const pc = parseTaskCreate(created.json);
  if (!pc.ok) return terr(pc.error ?? 'task creation failed', start, now);
  const taskId = pc.taskId!;
  // The task is paid for from here on: hand the id out before the first poll.
  deps.onTaskCreated?.(taskId);
  return pollTripoTask(taskId, spec.outputPath, spec, { ...ctx, auth, start });
}

// ── default HTTP seam (not unit-tested; exercised by the live smoke run) ───────
const defaultHttp: TripoHttp = {
  postJson: async (url, headers, body) => {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => undefined) };
  },
  getJson: async (url, headers) => {
    const res = await fetch(url, { headers });
    return { status: res.status, json: await res.json().catch(() => undefined) };
  },
  uploadImage: async (url, headers, filePath) => {
    const { readFile } = await import('node:fs/promises');
    const { basename } = await import('node:path');
    const bytes = await readFile(filePath);
    const form = new FormData();
    form.append('file', new Blob([bytes]), basename(filePath));
    const res = await fetch(url, { method: 'POST', headers, body: form });
    return { status: res.status, json: await res.json().catch(() => undefined) };
  },
  download: async (url, destPath) => {
    const { writeFile } = await import('node:fs/promises');
    const res = await fetch(url);
    if (!res.ok) return false;
    const bytes = Buffer.from(await res.arrayBuffer());
    // Written, it would pass the file-exists check and be graded as the paid mesh.
    if (bytes.length === 0) throw new Error('the file was empty');
    await writeFile(destPath, bytes);
    return true;
  },
};
