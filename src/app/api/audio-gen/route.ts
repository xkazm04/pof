import { NextRequest } from 'next/server';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { apiSuccess, apiError, readJsonObject } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { getAudioDb as db } from '@/lib/audio-db-conn';
import { getAudioProvider } from '@/lib/audio-gen/registry';
import { computePromptHash } from '@/lib/audio-gen/prompt-hash';
import {
  AUDIO_DIR,
  DEFAULT_AUDIO_MONTHLY_QUOTA,
  addAsset,
  deleteAsset,
  deleteSet,
  ensureAudioDir,
  findAssetByPromptHash,
  getAsset,
  getCachedDiskFootprint,
  getSet,
  invalidateDiskFootprint,
  getUsageSummary,
  listAllAssets,
  listSets,
  logUsage,
  removeAssetFile,
  removeSetDirectory,
  resolveAudioPath,
  setAssetFavorite,
  upsertSet,
  type FileRemoval,
} from '@/lib/audio-asset-db';
import { audioPromptFor } from '@/lib/media-prompts/audioPrompts';
import { AUDIO_KINDS, type AudioKind } from '@/lib/audio-gen/types';
import { isAudioKind, refusalMessage, supportsKind } from '@/lib/audio-gen/capabilities';
import { ProviderNotConfiguredError } from '@/lib/audio-gen/errors';
import { ok, err, type Result } from '@/types/result';
import type { AudioAsset, AudioSet } from '@/types/audio-asset';

/** Start-of-current-month epoch ms — the window the usage meter counts within. */
function startOfMonth(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/**
 * The monthly budget the usage meter fills against — INFORMATIONAL by design,
 * and POST deliberately never consults it.
 *
 * The number is a default nobody chose (200), so blocking on it would refuse a
 * generation the user never asked to have limited — a silent 402 replacing the
 * old silent overclaim. The meter says so in the UI (`AudioUsageMeter`), which
 * is the honest half of the pair: a limit that is displayed but not enforced
 * must say it is not enforced.
 */
function monthlyQuota(): number {
  const env = Number(process.env.AUDIO_MONTHLY_QUOTA);
  return Number.isFinite(env) && env > 0 ? env : DEFAULT_AUDIO_MONTHLY_QUOTA;
}

/** The Forge asks for 0.5-22 s (`AudioGenRequest.durationSeconds`); omitted means provider's choice. */
const MIN_DURATION_SECONDS = 0.5;
const MAX_DURATION_SECONDS = 22;
/** Set ids are directory names under AUDIO_DIR: UUIDs from `upsertSet`, or a caller-chosen slug. */
const SET_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

type Generated = Result<{ asset: AudioAsset; set: AudioSet }, { message: string; status: number; details?: unknown }>;
/** Billed generations still running, by content hash: an identical request waits for the first instead of paying again. */
const inFlight = new Map<string, Promise<Generated>>();

interface PostBody {
  provider?: string;
  kind?: AudioKind;
  prompt?: string;
  durationSeconds?: number;
  loop?: boolean;
  setId?: string;
  setName?: string;
  eventKey?: string;
  surface?: string;
}

export async function POST(request: NextRequest) {
  // Spends provider credit: refuse a cross-site POST (a text/plain form skips CORS preflight).
  const denied = requireOperator(request);
  if (denied) return denied;
  const parsedBody = await readJsonObject(request);
  if (!parsedBody.ok) return parsedBody.error;
  const body = parsedBody.data as PostBody;

  const { provider, kind, prompt } = body;
  if (!provider || !kind || !prompt || (!body.setId && !body.setName)) {
    return apiError('Missing provider/kind/prompt or setId/setName', 400);
  }
  // Request-shape checks BEFORE the cache and any billed call - the same refuse-early
  // order as the capability gate below. `setId` becomes a directory name and
  // DELETE already proves containment; POST must not be the unguarded half.
  if (body.setId !== undefined && (typeof body.setId !== 'string' || !SET_ID_PATTERN.test(body.setId))) {
    return apiError('Invalid setId: use 1-80 letters, digits, "_" or "-".', 400);
  }
  if (body.durationSeconds !== undefined) {
    const d = body.durationSeconds;
    if (typeof d !== 'number' || !Number.isFinite(d) || d < MIN_DURATION_SECONDS || d > MAX_DURATION_SECONDS) {
      return apiError(`Invalid durationSeconds: expected ${MIN_DURATION_SECONDS}-${MAX_DURATION_SECONDS}, or omit it for the provider's choice.`, 400);
    }
  }
  const p = getAudioProvider(provider);
  if (!p) return apiError(`Unknown provider: ${provider}`, 400);

  // The provider's capability contract, enforced — BEFORE the cache and before
  // any billed call. Until now `capabilities` was never consulted, so a `music`
  // or `tts` request went to ElevenLabs' sound-generation endpoint like any
  // other and returned an SFX clip filed under the requested kind. A kind the
  // provider cannot serve is now refused with the provider's own reason.
  if (!isAudioKind(kind)) {
    return apiError(`Unknown audio kind: ${String(kind)}. Expected one of ${AUDIO_KINDS.join(', ')}.`, 400);
  }
  if (!supportsKind(p, kind)) return apiError(refusalMessage(p, kind), 400);

  // Scope the cache to the destination set/event so the same prompt aimed at a
  // different set is a miss (and generates INTO that set) rather than returning
  // the original set's asset and silently dropping the requested one.
  // The craft pack is composed here so the provider still receives one prompt string; the stored
  // asset keeps the caller's own text. Hashing the composed text keeps the cache honest if a pack changes.
  const composedPrompt = audioPromptFor(kind, prompt);
  const promptHash = computePromptHash({
    provider: p.id, kind, prompt: composedPrompt, durationSeconds: body.durationSeconds,
    setKey: body.setId ?? body.setName, eventKey: body.eventKey,
  });

  // Content-hash cache: an identical prompt was generated before → return that
  // asset instead of paying for a billed provider call (folder idea-5f3f1c9d).
  const cached = findAssetByPromptHash(db(), promptHash);
  if (cached) {
    const cachedSet = getSet(db(), cached.setId);
    if (cachedSet) {
      logUsage(db(), { provider: p.id, kind, promptHash, cached: true, durationMs: cached.durationMs });
      return apiSuccess({ asset: cached, set: cachedSet, cached: true });
    }
    // Set was deleted out from under the cached row — fall through to regenerate.
  }

  // Nothing awaits between the cache read above and this map, so two identical requests cannot both start.
  const running = inFlight.get(promptHash);
  const work = running ?? generateAndStore(body, p, kind, prompt, composedPrompt, promptHash).finally(() => inFlight.delete(promptHash));
  if (!running) inFlight.set(promptHash, work);
  const outcome = await work;
  if (!outcome.ok) return apiError(outcome.error.message, outcome.error.status, outcome.error.details);
  if (running) logUsage(db(), { provider: p.id, kind, promptHash, cached: true, durationMs: outcome.data.asset.durationMs });
  return apiSuccess({ ...outcome.data, cached: !!running });
}

/** The billed half of POST: generate, write the clip, record it. Runs once per content hash at a time. */
async function generateAndStore(
  body: PostBody, p: NonNullable<ReturnType<typeof getAudioProvider>>, kind: AudioKind, prompt: string, composedPrompt: string, promptHash: string,
): Promise<Generated> {
  let result;
  try {
    result = await p.generate({ kind, prompt: composedPrompt, durationSeconds: body.durationSeconds });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'generation failed';
    return err({ message, status: e instanceof ProviderNotConfiguredError ? 503 : 502 });
  }

  const set = body.setId
    ? getSet(db(), body.setId) ?? upsertSet(db(), { id: body.setId, name: body.setName ?? body.setId, kind, eventKey: body.eventKey ?? null, surface: body.surface ?? null, loopable: !!body.loop })
    : upsertSet(db(), { name: body.setName!, kind, eventKey: body.eventKey ?? null, surface: body.surface ?? null, loopable: !!body.loop });

  ensureAudioDir();
  const setDir = resolveAudioPath(set.id);
  if (!setDir) return err({ message: `Set id "${set.id}" does not resolve inside the audio directory`, status: 400 });
  if (!existsSync(setDir)) mkdirSync(setDir, { recursive: true });
  const assetId = randomUUID();
  const filename = `${assetId}.${result.format}`;
  const relPath = `${set.id}/${filename}`;
  writeFileSync(join(setDir, filename), result.bytes);
  invalidateDiskFootprint();

  // The file exists before its row does. If the row cannot be written, remove the file:
  // with no row pointing at it, no DELETE could ever reach it again.
  let asset;
  try {
    asset = addAsset(db(), {
      setId: set.id, filename, relPath,
      prompt, provider: p.id, durationMs: result.durationMs, format: result.format, promptHash,
    });
  } catch (e) {
    const fileRemoval = removeAssetFile(relPath);
    return err({ message: `Could not record the generated clip: ${e instanceof Error ? e.message : 'asset insert failed'}`, status: 500, details: { fileRemoval } });
  }
  logUsage(db(), { provider: p.id, kind, promptHash, cached: false, durationMs: result.durationMs });

  return ok({ asset, set });
}

export async function GET() {
  const d = db();
  const sets = listSets(d);
  const assets = listAllAssets(d);
  const usage = getUsageSummary(d, startOfMonth(), monthlyQuota());
  // `audioDir` is the server-resolved absolute AUDIO_DIR. The client used to hand
  // the import CLI a `~/.pof/audio/...` path, but `~` is not expanded by PowerShell
  // env-var assignment — the dispatch carried an unusable path that only an
  // (absent) script's expanduser would have saved.
  // `disk` is the module's REAL footprint under AUDIO_DIR (bytes never had a surface),
  // cached and invalidated by this route's own writes (DISK_FOOTPRINT_TTL_MS bounds outside edits).
  return apiSuccess({ sets, assets, usage, audioDir: AUDIO_DIR, disk: getCachedDiskFootprint() });
}

interface PatchBody { assetId?: string; favorite?: boolean }

export async function PATCH(request: NextRequest) {
  const denied = requireOperator(request);
  if (denied) return denied;
  const parsedBody = await readJsonObject(request);
  if (!parsedBody.ok) return parsedBody.error;
  const body = parsedBody.data as PatchBody;
  if (!body.assetId || typeof body.favorite !== 'boolean') {
    return apiError('Pass assetId + favorite:boolean', 400);
  }
  const asset = setAssetFavorite(db(), body.assetId, body.favorite);
  if (!asset) return apiError('Asset not found', 404);
  return apiSuccess({ asset });
}

/**
 * Delete removes what it owns — the DB row AND the bytes it wrote.
 *
 * Previously SQL-only, so every mp3 under `~/.pof/audio/<setId>/` survived its
 * row forever and the module's disk use only ever grew. The file work is
 * attempted FIRST and its outcome is always reported alongside the DB row's
 * fate: a failed unlink returns `fileRemoval.ok === false` with the path left
 * behind, never a bare success. Paths are resolved and proven to sit under
 * AUDIO_DIR before anything is unlinked (`resolveAudioPath`).
 */
export async function DELETE(request: NextRequest) {
  const denied = requireOperator(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const assetId = url.searchParams.get('assetId');
  const setId = url.searchParams.get('setId');

  if (assetId) {
    // Read the row's relPath BEFORE deleting it — afterwards the path is unknowable.
    const asset = getAsset(db(), assetId);
    const fileRemoval: FileRemoval = asset
      ? removeAssetFile(asset.relPath)
      : { ok: true, path: null, removed: 0, reason: 'No such asset row — nothing on disk to remove' };
    return apiSuccess({ deleted: 'asset', dbRowDeleted: deleteAsset(db(), assetId), fileRemoval });
  }

  if (setId) {
    // The whole `<setId>` directory: assets cascade in SQL, and every clip the
    // set ever wrote lives under that one root.
    const fileRemoval = removeSetDirectory(setId);
    return apiSuccess({ deleted: 'set', dbRowDeleted: deleteSet(db(), setId), fileRemoval });
  }

  return apiError('Pass assetId or setId', 400);
}
