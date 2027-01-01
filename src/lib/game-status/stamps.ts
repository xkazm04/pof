/**
 * Server-only: what the files a write names are at that moment (`@/lib/floor/read/fingerprint`), gathered before the
 * write's transaction opens. A file that cannot be read gives no stamp and never fails the write.
 */
import type Database from 'better-sqlite3';
import { commitOf, printOf, WRITE_BUDGET_BYTES, type Print } from '@/lib/floor/read/fingerprint';
import { placesOf, resolveGameFile, type FileHome, type PlacesDeps } from '@/lib/floor/read/places';
import { proofFile } from '@/lib/floor/read/proofFile';
import { isWellFormedGameId } from '@/lib/games/types';
import type { ProofPrint } from './recordShape';
import { ensureStatusTables, getStatusDb, type AssetRow } from './statusDb';

export type Stamp = Print & { path: string; home: FileHome; commit: string | null };
/** An asset's file: whose it is, and its print when the file could be read. */
export type AssetStamp = { home: FileHome; commit: string | null } & Partial<Print>;

/** The file a check's `runRef` names, as it is now, and the commit the game is at; undefined when it names none Poof can read. */
export function stampRef(gameId: string, ref: unknown, places?: PlacesDeps): Stamp | undefined {
  if (typeof ref !== 'string' || !isWellFormedGameId(gameId)) return undefined;
  const at = places ?? placesOf(gameId), f = proofFile(gameId, ref, at);
  const print = f.ok ? printOf(f.abs, { left: WRITE_BUDGET_BYTES }) : undefined;
  return f.ok && print ? { ...print, path: f.path, home: f.home, commit: commitOf(at.gameRoot) } : undefined;
}

const isJson = (rel: string): boolean => /\.json$/i.test(rel);

/** What each proof names, as it is now, by the reference; one that names no file Poof can read is left out. */
export function stampProofs(gameId: string, refs: Iterable<string>, places?: PlacesDeps): Map<string, ProofPrint> {
  const out = new Map<string, ProofPrint>(), all = new Set(refs);
  if (!all.size || !isWellFormedGameId(gameId)) return out;
  const at = { ...(places ?? placesOf(gameId)), realDirs: new Map() }, budget = { left: WRITE_BUDGET_BYTES };
  let commit: string | null | undefined;
  for (const ref of all) {
    const f = proofFile(gameId, ref, at), print = f.ok ? printOf(f.abs, budget) : undefined;
    if (!f.ok || !print) continue;
    // Only a check's result is held against a commit, and git is asked once.
    if (isJson(f.path) && commit === undefined) commit = commitOf(at.gameRoot);
    out.set(ref, { path: f.path, home: f.home, ...print, ...(isJson(f.path) && commit ? { commit } : {}) });
  }
  return out;
}

/** The path an import means: the one it gives, else the stored one, else the id. An empty `path` means the id again. */
export function assetPath(asset: { id?: unknown; path?: unknown }, stored: Pick<AssetRow, 'path'> | undefined): string | undefined {
  if (typeof asset?.path === 'string' && asset.path.trim()) return asset.path.trim();
  if (asset?.path === undefined && stored?.path) return stored.path;
  return typeof asset?.id === 'string' ? asset.id : undefined;
}

/** The row stored for one asset of a game. */
export function storedAsset(gameId: string, id: string): AssetRow | undefined {
  return getStatusDb().prepare('SELECT * FROM gs_assets WHERE game_id = ? AND id = ?').get(gameId, id) as AssetRow | undefined;
}

/** The file of each asset of an import, by its path. A hash already stored for the same size and time is not read again. */
export function stampAssets(gameId: string, assets: readonly { id?: unknown; path?: unknown }[], opts: { db?: Database.Database; places?: PlacesDeps }): Map<string, AssetStamp> {
  const out = new Map<string, AssetStamp>();
  if (!isWellFormedGameId(gameId)) return out;
  const db = opts.db ?? getStatusDb();
  if (opts.db) ensureStatusTables(db);
  const places = opts.places ?? placesOf(gameId), budget = { left: WRITE_BUDGET_BYTES };
  const rows = db.prepare('SELECT path, id, file_size, file_mtime, file_hash FROM gs_assets WHERE game_id = ?').all(gameId) as AssetRow[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const stored = new Map(rows.filter((r) => r.file_hash).map((r) => [r.path ?? r.id, { size: r.file_size as number, mtime: r.file_mtime as number, hash: r.file_hash as string }]));
  let commit: string | null | undefined;
  for (const a of assets) {
    const rel = assetPath(a, typeof a?.id === 'string' ? byId.get(a.id) : undefined);
    if (!rel) continue;
    const f = resolveGameFile(gameId, rel, places);
    if (!f.ok) continue;
    const home: FileHome = f.data.place === 'pof' ? 'poof' : 'game';
    if (home === 'game' && commit === undefined) commit = commitOf(places.gameRoot);
    out.set(rel, { ...printOf(f.data.abs, budget, stored.get(rel)), home, commit: home === 'game' ? commit ?? null : null });
  }
  return out;
}
