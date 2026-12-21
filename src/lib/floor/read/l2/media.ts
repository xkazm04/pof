/**
 * Server-only: the pictures, clips and recordings an L2 page shows, and the stage builder every Proof Sheet uses.
 *
 * Only two kinds of file reach a page, and both are files the game or its agent put there:
 *  - a REGISTERED media file (`importAssets` with `media` facts, `gs_assets.media_json`): its `for` names the L1 row
 *    and the stage it is evidence of. The prototype's GIF cutter became the agent's recipe; the server never cuts;
 *  - the picture the status snapshot already names for a record (`image: { path } | { asset }`), shown as the game's
 *    own file (`basis: real`).
 * A path is relative to the game's media places (game root first, then `~/.pof/games/<id>/`, `../places.ts`); its byte
 * size is the registered fact, else the file's size on disk; a file found in neither place is left out, never faked.
 */
import type { ViewImageRef } from '@pof-std/contracts';
import { AssetMediaSchema, type AssetMedia } from '@/lib/game-status/assetMedia';
import type { MediaFactsRecord, MediaItem, Stage } from '@/lib/floor/types';
import { floorRoutes } from '@/lib/floor/routes';
import { parseJsonWith } from '@/lib/floor/door';
import { compact, trunc } from '../derive';
import { hasTable, marks, type FloorGame } from '../game';
import { resolveGameFile } from '../places';

interface AssetMediaRow { id: string; name: string; path: string | null; media_json: string | null }

export interface RegisteredMedia { path: string; name: string; media: AssetMedia }

/** Every registered media file of the game (and of the ids it shares data with), parsed; broken rows are skipped. */
export function registeredMedia(game: FloorGame): RegisteredMedia[] {
  if (!hasTable(game.db, 'gs_assets')) return [];
  const cols = game.db.prepare('PRAGMA table_info(gs_assets)').all() as { name: string }[];
  if (!cols.some((c) => c.name === 'media_json')) return [];
  const rows = game.db.prepare(`SELECT id, name, path, media_json FROM gs_assets WHERE game_id IN (${marks(game.dataIds)}) AND media_json IS NOT NULL`)
    .all(...game.dataIds) as AssetMediaRow[];
  const out: RegisteredMedia[] = [];
  for (const r of rows) {
    const m = parseJsonWith(AssetMediaSchema, r.media_json);
    if (m.ok) out.push({ path: r.path ?? r.id, name: r.name, media: m.data });
  }
  return out.sort((a, b) => (a.media.order ?? 9999) - (b.media.order ?? 9999) || a.path.localeCompare(b.path));
}

/** The registered media of one L1 row, by stage key (`''` = no stage named). */
export type MediaIndex = Map<string, Map<string, RegisteredMedia[]>>;

export function indexMedia(all: readonly RegisteredMedia[]): MediaIndex {
  const idx: MediaIndex = new Map();
  for (const m of all) {
    const f = m.media.for;
    if (!f) continue;
    const key = `${f.node}\u0000${f.id}`;
    const byStage = idx.get(key) ?? new Map<string, RegisteredMedia[]>();
    const list = byStage.get(f.stage ?? '') ?? [];
    list.push(m);
    byStage.set(f.stage ?? '', list);
    idx.set(key, byStage);
  }
  return idx;
}

export function mediaOf(idx: MediaIndex, node: string, id: string, stage?: string): RegisteredMedia[] {
  return idx.get(`${node}\u0000${id}`)?.get(stage ?? '') ?? [];
}

/** True when any registered file names this row (any stage). */
export function hasMediaFor(idx: MediaIndex, node: string, id: string): boolean {
  return idx.has(`${node}\u0000${id}`);
}

function sizeOf(game: FloorGame, rel: string, given: number | undefined): number | undefined {
  if (given !== undefined) return given;
  const f = resolveGameFile(game.id, rel, { gameRoot: game.root });
  return f.ok ? f.data.size : undefined;
}

/** A registered file as a page's media item; undefined when it is a video (no L2 player) or not on disk. */
export function toMediaItem(game: FloorGame, m: RegisteredMedia): MediaItem | undefined {
  const f = m.media;
  if (f.type === 'video') return undefined;
  const bytes = sizeOf(game, m.path, f.bytes);
  if (bytes === undefined) return undefined;
  return compact({
    type: f.type, kind: f.kind, label: trunc(m.name, 600) ?? m.path, path: m.path, basis: f.basis, from: trunc(f.from, 4000) ?? m.path,
    concept: f.concept, cells: f.cells, timing: f.timing, text: f.text, temp: f.temp, note: f.note,
    bytes, w: f.w, h: f.h, frames: f.frames,
  }) as MediaItem;
}

export function mediaItems(game: FloorGame, list: readonly RegisteredMedia[]): MediaItem[] {
  return list.map((m) => toMediaItem(game, m)).filter((x): x is MediaItem => x !== undefined);
}

/** The asset id or path a snapshot image names, resolved to a relative path (asset rows give their `path`). */
export function imageRefPath(game: FloorGame, ref: ViewImageRef | undefined): string | undefined {
  if (!ref) return undefined;
  if ('path' in ref) return ref.path;
  if (!hasTable(game.db, 'gs_assets')) return undefined;
  const row = game.db.prepare(`SELECT id, path FROM gs_assets WHERE game_id IN (${marks(game.dataIds)}) AND id = ?`).get(...game.dataIds, ref.asset) as
    { id: string; path: string | null } | undefined;
  return row ? row.path ?? row.id : undefined;
}

/** The picture the snapshot names for a record, as a real media item (undefined when it is not on disk). */
export function snapshotImage(game: FloorGame, ref: ViewImageRef | undefined, label: string, from: string, kind = 'ingame'): MediaItem | undefined {
  const rel = imageRefPath(game, ref);
  if (!rel) return undefined;
  const bytes = sizeOf(game, rel, undefined);
  if (bytes === undefined) return undefined;
  const ext = rel.toLowerCase().split('.').pop();
  return { type: ext === 'gif' ? 'gif' : 'image', kind, label, path: rel, basis: 'real', from, bytes };
}

/** An optional list: absent when empty (absent values are omitted keys). */
export function some<T>(list: readonly T[] | undefined): T[] | undefined {
  return list && list.length ? [...list] : undefined;
}

/** An optional object: absent when it has no key. */
export function someKeys<T extends object>(o: T | undefined): T | undefined {
  return o && Object.keys(o).length ? o : undefined;
}

/** A Proof Sheet stage: keeps its place even when the only thing to show is a gap. */
export function stage(
  key: string, label: string, state: string,
  o: { media?: (MediaItem | undefined)[]; bullets?: { text: string; source: string }[]; text?: string; note?: string; source?: string; scope?: string } = {},
): Stage {
  return compact({
    key, label, state,
    media: some((o.media ?? []).filter((m): m is MediaItem => m !== undefined)),
    bullets: some(o.bullets), text: trunc(o.text, 4000), note: trunc(o.note, 4000), source: trunc(o.source, 4000), scope: o.scope,
  }) as Stage;
}

/** One registered file's ingest facts as the Desk reads them; undefined when ingest measured nothing for it. */
export function factsOf(game: FloorGame, m: AssetMedia): MediaFactsRecord | undefined {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return someKeys(compact({
    frameMs: m.type === 'gif' && Array.isArray(m.frames) ? m.frames : undefined,
    strip: m.type === 'gif' && m.strip ? floorRoutes.media(game.id, m.strip) : undefined,
    durationS: m.durationMs !== undefined && (m.type === 'audio' || Array.isArray(m.frames)) ? Math.round(m.durationMs) / 1000 : undefined,
    peaks: m.type === 'audio' && m.peaks?.length ? m.peaks.map((p) => r1(p * 100)) : undefined,
  }) as MediaFactsRecord);
}

/** Every media `path` a page names (any depth: stages, sections, variants). */
function pathsIn(v: unknown, out: Set<string>): Set<string> {
  if (Array.isArray(v)) { for (const x of v) pathsIn(x, out); return out; }
  if (!v || typeof v !== 'object') return out;
  const o = v as Record<string, unknown>;
  if (typeof o.path === 'string' && (o.type === 'gif' || o.type === 'audio')) out.add(o.path);
  for (const x of Object.values(o)) if (x && typeof x === 'object') pathsIn(x, out);
  return out;
}

/** The page's measured media facts keyed by media path (`FloorL2.mediaFacts`), or undefined when none has any. */
export function mediaFactsFor(game: FloorGame, item: unknown, all: readonly RegisteredMedia[] = registeredMedia(game)): Record<string, MediaFactsRecord> | undefined {
  const paths = pathsIn(item, new Set());
  if (!paths.size) return undefined;
  const out: Record<string, MediaFactsRecord> = {};
  for (const m of all) {
    if (!paths.has(m.path) || out[m.path]) continue;
    const f = factsOf(game, m.media);
    if (f) out[m.path] = f;
  }
  return someKeys(out);
}
