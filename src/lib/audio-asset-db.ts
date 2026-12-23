import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { dirname, isAbsolute, join, normalize, relative } from 'node:path';
import { resolveDbPath } from '@/lib/db';
import type { AudioAsset, AudioSet, AudioUsageSummary } from '@/types/audio-asset';
import type { AudioKind } from '@/lib/audio-gen/types';

/**
 * Where clip bytes live: `POF_AUDIO_DIR`, else `audio/` beside the app database.
 *
 * Derived from the same resolution `getDb()` uses, so the containment floor that redirects
 * the DB (`POF_DB_PATH` in vitest, e2e and the pof-mcp suite) redirects the clips with it.
 * With no override this is `~/.pof/audio` exactly as before; asset rows store paths
 * RELATIVE to it (`<setId>/<file>`), so no existing row changes meaning.
 */
export function resolveAudioDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return env.POF_AUDIO_DIR || join(dirname(resolveDbPath(env)), 'audio');
}

export const AUDIO_DIR = resolveAudioDir();

/** Informational monthly generation budget the usage meter fills against. */
export const DEFAULT_AUDIO_MONTHLY_QUOTA = 200;

export function ensureAudioDir(): string {
  if (!existsSync(AUDIO_DIR)) mkdirSync(AUDIO_DIR, { recursive: true });
  return AUDIO_DIR;
}

export function createAudioAssetDb(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS audio_sets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      eventKey TEXT,
      surface TEXT,
      loopable INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audio_assets (
      id TEXT PRIMARY KEY,
      setId TEXT NOT NULL,
      filename TEXT NOT NULL,
      relPath TEXT NOT NULL,
      prompt TEXT NOT NULL,
      provider TEXT NOT NULL,
      durationMs INTEGER NOT NULL DEFAULT 0,
      format TEXT NOT NULL,
      favorite INTEGER NOT NULL DEFAULT 0,
      promptHash TEXT,
      createdAt INTEGER NOT NULL,
      FOREIGN KEY (setId) REFERENCES audio_sets(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_audio_assets_setId ON audio_assets(setId);
    CREATE TABLE IF NOT EXISTS audio_gen_usage (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      kind TEXT NOT NULL,
      promptHash TEXT NOT NULL,
      cached INTEGER NOT NULL DEFAULT 0,
      durationMs INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audio_gen_usage_createdAt ON audio_gen_usage(createdAt);
  `);

  // Add the favorites + content-hash-cache columns on legacy DBs (idempotent).
  const cols = db.prepare(`PRAGMA table_info(audio_assets)`).all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('favorite')) db.exec(`ALTER TABLE audio_assets ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0`);
  if (!names.has('promptHash')) db.exec(`ALTER TABLE audio_assets ADD COLUMN promptHash TEXT`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_audio_assets_promptHash ON audio_assets(promptHash)`);

  db.pragma('foreign_keys = ON');
}

export interface UpsertSetInput {
  id?: string;
  name: string;
  kind: AudioKind;
  eventKey?: string | null;
  surface?: string | null;
  loopable: boolean;
}

export function upsertSet(db: Database.Database, input: UpsertSetInput): AudioSet {
  const id = input.id ?? randomUUID();
  const createdAt = Date.now();
  db.prepare(`
    INSERT INTO audio_sets (id, name, kind, eventKey, surface, loopable, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name=excluded.name, kind=excluded.kind, eventKey=excluded.eventKey,
      surface=excluded.surface, loopable=excluded.loopable
  `).run(id, input.name, input.kind, input.eventKey ?? null, input.surface ?? null, input.loopable ? 1 : 0, createdAt);
  return getSet(db, id)!;
}

export function listSets(db: Database.Database): AudioSet[] {
  const rows = db.prepare('SELECT * FROM audio_sets ORDER BY createdAt DESC').all() as Array<Record<string, unknown>>;
  return rows.map(rowToSet);
}

export function getSet(db: Database.Database, id: string): AudioSet | null {
  const row = db.prepare('SELECT * FROM audio_sets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? rowToSet(row) : null;
}

export function getAsset(db: Database.Database, id: string): AudioAsset | null {
  const row = db.prepare('SELECT * FROM audio_assets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? rowToAsset(row) : null;
}

/** @returns whether there was a row to delete. */
export function deleteSet(db: Database.Database, id: string): boolean {
  return db.prepare('DELETE FROM audio_sets WHERE id = ?').run(id).changes > 0;
}

export interface AddAssetInput {
  setId: string;
  filename: string;
  relPath: string;
  prompt: string;
  provider: string;
  durationMs: number;
  format: 'mp3' | 'wav';
  /** Content hash of the generation request (cache key). */
  promptHash?: string | null;
}

export function addAsset(db: Database.Database, input: AddAssetInput): AudioAsset {
  const id = randomUUID();
  const createdAt = Date.now();
  const promptHash = input.promptHash ?? null;
  db.prepare(`
    INSERT INTO audio_assets (id, setId, filename, relPath, prompt, provider, durationMs, format, favorite, promptHash, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(id, input.setId, input.filename, input.relPath, input.prompt, input.provider, input.durationMs, input.format, promptHash, createdAt);
  return { id, ...input, promptHash, favorite: false, createdAt };
}

export function listAssets(db: Database.Database, setId: string): AudioAsset[] {
  const rows = db.prepare('SELECT * FROM audio_assets WHERE setId = ? ORDER BY createdAt ASC').all(setId) as Array<Record<string, unknown>>;
  return rows.map(rowToAsset);
}

/**
 * Fetch every asset across all sets in a single indexed pass. Replaces the
 * per-set N+1 (`sets.flatMap(s => listAssets(s.id))`) the library GET used to
 * issue; rows already carry `setId`, so the client groups them itself.
 */
export function listAllAssets(db: Database.Database): AudioAsset[] {
  const rows = db.prepare('SELECT * FROM audio_assets ORDER BY createdAt ASC').all() as Array<Record<string, unknown>>;
  return rows.map(rowToAsset);
}

/** @returns whether there was a row to delete. */
export function deleteAsset(db: Database.Database, id: string): boolean {
  return db.prepare('DELETE FROM audio_assets WHERE id = ?').run(id).changes > 0;
}

/** Star/unstar a variation. Returns the updated asset, or null if it's gone. */
export function setAssetFavorite(db: Database.Database, id: string, favorite: boolean): AudioAsset | null {
  db.prepare('UPDATE audio_assets SET favorite = ? WHERE id = ?').run(favorite ? 1 : 0, id);
  const row = db.prepare('SELECT * FROM audio_assets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? rowToAsset(row) : null;
}

/**
 * Look up the most recent asset generated from an identical prompt (the
 * content-hash cache). A hit lets the API skip a billed provider call.
 */
export function findAssetByPromptHash(db: Database.Database, promptHash: string): AudioAsset | null {
  const row = db.prepare(
    'SELECT * FROM audio_assets WHERE promptHash = ? ORDER BY createdAt DESC, rowid DESC LIMIT 1',
  ).get(promptHash) as Record<string, unknown> | undefined;
  return row ? rowToAsset(row) : null;
}

function rowToSet(r: Record<string, unknown>): AudioSet {
  return {
    id: String(r.id), name: String(r.name), kind: r.kind as AudioKind,
    eventKey: (r.eventKey as string | null) ?? null,
    surface: (r.surface as string | null) ?? null,
    loopable: Number(r.loopable) === 1,
    createdAt: Number(r.createdAt),
  };
}
function rowToAsset(r: Record<string, unknown>): AudioAsset {
  return {
    id: String(r.id), setId: String(r.setId), filename: String(r.filename), relPath: String(r.relPath),
    prompt: String(r.prompt), provider: String(r.provider),
    durationMs: Number(r.durationMs), format: r.format as 'mp3' | 'wav',
    favorite: Number(r.favorite) === 1,
    promptHash: (r.promptHash as string | null) ?? null,
    createdAt: Number(r.createdAt),
  };
}

// ── On-disk lifecycle (nothing here used to garbage-collect) ──

/**
 * Outcome of one delete's file work. Never a bare boolean: when an unlink fails
 * the caller must be able to state WHAT was left behind and WHERE, alongside the
 * DB row's fate — a half-silent state (row gone, bytes forever) is the bug.
 */
export interface FileRemoval {
  ok: boolean;
  /** The path acted on (resolved + verified), or null when it could not be resolved. */
  path: string | null;
  /** How many files were actually removed. */
  removed: number;
  /** Populated whenever `ok` is false. */
  reason?: string;
}

/**
 * Resolve a module-relative path under {@link AUDIO_DIR} and prove containment.
 *
 * Deletion must only ever touch paths inside the module's own root — never a
 * caller-supplied path. Same structural guard the asset-serving route uses:
 * reject `..` up front, then require `path.relative(root, abs)` to be non-empty,
 * not `..`-prefixed and not absolute. Returns null when containment fails.
 */
export function resolveAudioPath(rel: string): string | null {
  if (!rel || rel.includes('..') || rel.includes('\0')) return null;
  const root = normalize(AUDIO_DIR);
  const abs = normalize(join(root, rel));
  const r = relative(root, abs);
  if (!r || r.startsWith('..') || isAbsolute(r)) return null;
  return abs;
}

/**
 * Delete one variation's file. Absence is success (the goal state is "gone"),
 * a containment failure or an fs error is reported with its reason.
 */
export function removeAssetFile(relPath: string): FileRemoval {
  const abs = resolveAudioPath(relPath);
  if (!abs) {
    return { ok: false, path: null, removed: 0, reason: `Refused: "${relPath}" does not resolve inside ${AUDIO_DIR}` };
  }
  if (!existsSync(abs)) return { ok: true, path: abs, removed: 0 };
  try {
    unlinkSync(abs);
    invalidateDiskFootprint();
    return { ok: true, path: abs, removed: 1 };
  } catch (e) {
    return { ok: false, path: abs, removed: 0, reason: e instanceof Error ? e.message : 'unlink failed' };
  }
}

/** Delete a set's whole `~/.pof/audio/<setId>` directory, guard-checked as above. */
export function removeSetDirectory(setId: string): FileRemoval {
  if (setId.includes('/') || setId.includes('\\')) {
    return { ok: false, path: null, removed: 0, reason: `Refused: set id "${setId}" does not resolve inside ${AUDIO_DIR}` };
  }
  const abs = resolveAudioPath(setId);
  if (!abs) {
    return { ok: false, path: null, removed: 0, reason: `Refused: set id "${setId}" does not resolve inside ${AUDIO_DIR}` };
  }
  if (!existsSync(abs)) return { ok: true, path: abs, removed: 0 };
  let removed = 0;
  try {
    removed = readdirSync(abs).length;
    rmSync(abs, { recursive: true, force: true });
    invalidateDiskFootprint();
    return { ok: true, path: abs, removed };
  } catch (e) {
    return { ok: false, path: abs, removed: 0, reason: e instanceof Error ? e.message : 'directory removal failed' };
  }
}

/** Total bytes + file count actually sitting under AUDIO_DIR. */
export interface AudioDiskFootprint { bytes: number; files: number }

/**
 * Measure the module's real on-disk footprint. Disk grew monotonically with no
 * surface even showing it; the Library now states this number.
 */
export function getDiskFootprint(root: string = AUDIO_DIR): AudioDiskFootprint {
  let bytes = 0;
  let files = 0;
  const walk = (dir: string) => {
    let entries: string[];
    try { entries = readdirSync(dir); } catch { return; }
    for (const name of entries) {
      const p = join(dir, name);
      try {
        const st = statSync(p);
        if (st.isDirectory()) walk(p);
        else { bytes += st.size; files += 1; }
      } catch { /* raced with a delete — not part of the footprint */ }
    }
  };
  if (existsSync(root)) walk(root);
  return { bytes, files };
}

/**
 * How long a measured footprint is served without re-walking. The module's own
 * writers (POST's clip write, both removals) invalidate immediately; the TTL only
 * bounds how stale bytes changed OUTSIDE the app can read.
 */
export const DISK_FOOTPRINT_TTL_MS = 30_000;

let footprintCache: { at: number; value: AudioDiskFootprint } | null = null;

/** Drop the cached footprint — call after anything writes or removes bytes under AUDIO_DIR. */
export function invalidateDiskFootprint(): void {
  footprintCache = null;
}

/**
 * {@link getDiskFootprint} over AUDIO_DIR, cached. The library GET runs on every
 * Library / Forge mount and refresh; walking every clip with statSync each time
 * grew linearly with the library and blocked the event loop.
 */
export function getCachedDiskFootprint(now: number = Date.now()): AudioDiskFootprint {
  if (footprintCache && now - footprintCache.at < DISK_FOOTPRINT_TTL_MS) return footprintCache.value;
  const value = getDiskFootprint();
  footprintCache = { at: now, value };
  return value;
}

// ── Generation usage log (powers the quota meter) ──

export interface LogUsageInput {
  provider: string;
  kind: AudioKind;
  promptHash: string;
  /** True when served from cache (a billed call we skipped). */
  cached: boolean;
  durationMs: number;
}

export function logUsage(db: Database.Database, input: LogUsageInput): void {
  db.prepare(`
    INSERT INTO audio_gen_usage (id, provider, kind, promptHash, cached, durationMs, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), input.provider, input.kind, input.promptHash, input.cached ? 1 : 0, input.durationMs, Date.now());
}

/**
 * Summarise generation usage for the meter. `windowStart` bounds the "this
 * period" counts (e.g. start of the current month); totals are all-time.
 */
export function getUsageSummary(
  db: Database.Database,
  windowStart: number,
  quota = DEFAULT_AUDIO_MONTHLY_QUOTA,
): AudioUsageSummary {
  // One pass: the all-time totals need the whole table anyway, so the window
  // counts ride along as conditional sums instead of a second scan.
  const row = db.prepare(
    `SELECT
       SUM(CASE WHEN cached = 0 AND createdAt >= ? THEN 1 ELSE 0 END) AS generated,
       SUM(CASE WHEN cached = 1 AND createdAt >= ? THEN 1 ELSE 0 END) AS cached,
       SUM(CASE WHEN cached = 0 THEN 1 ELSE 0 END) AS totalGenerated,
       SUM(CASE WHEN cached = 1 THEN 1 ELSE 0 END) AS totalCached
     FROM audio_gen_usage`,
  ).get(windowStart, windowStart) as Record<'generated' | 'cached' | 'totalGenerated' | 'totalCached', number | null>;
  return {
    generated: row.generated ?? 0,
    cached: row.cached ?? 0,
    quota,
    windowStart,
    totalGenerated: row.totalGenerated ?? 0,
    totalCached: row.totalCached ?? 0,
  };
}
