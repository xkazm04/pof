/**
 * Server-only: the imported asset files of a game (`gs_assets`) and whose each one is. A file in the game's own folder
 * is an asset the game uses; one in Poof's area for the game only helps to make it (a concept, a reference, a capture).
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { lexicalInside } from '@/lib/decision-studio/fileArea';
import type { AssetRow } from '@/lib/game-status/statusDb';
import { dependOnFile } from './deps';
import { contentSince, READ_BUDGET_BYTES, type Content } from './fingerprint';
import { hasTable, marks, perRead, type FloorGame } from './game';
import { resolveOnce } from './once';
import { pofGameDir, type FileHome } from './places';
import { storeRead } from './storeRead';

export const ASSET_ROOM = 'asset-files';

export interface AssetFile {
  /** The row's id in the room: short, and the same every time the file is read. */
  id: string;
  path: string;
  row: AssetRow;
  home?: FileHome;
}

const shortId = (id: string): string => `f-${createHash('sha1').update(id).digest('hex').slice(0, 12)}`;

/** Every imported file. A row from before files had a home is placed by looking for it, once per state of the database. */
export const assetFiles = (game: FloorGame): AssetFile[] => perRead(game, 'asset-files', () => storeRead('the imported assets', [], () => {
  if (!hasTable(game.db, 'gs_assets')) return [];
  const rows = game.db.prepare(`SELECT * FROM gs_assets WHERE game_id IN (${marks(game.dataIds)}) ORDER BY rowid`).all(...game.dataIds) as AssetRow[];
  const pof = pofGameDir(game.id);
  dependOnFile(pof);
  const has = (root: string | null, rel: string) => { const at = root === null ? undefined : lexicalInside(root, rel); return !!at?.ok && fs.existsSync(at.data); };
  return rows.map((row) => {
    const rel = row.path ?? row.id, home = row.home ?? (has(game.root, rel) ? 'game' : has(pof, rel) ? 'poof' : undefined);
    return { id: shortId(row.id), path: rel, row, ...(home ? { home } : {}) };
  });
}));

/** Whether each imported file is still what it was at its import. A change is a mark here, never a fault. */
export function assetContents(game: FloorGame): (f: AssetFile) => Content {
  const places = { gameRoot: game.root, pofDir: pofGameDir(game.id) }, budget = { left: READ_BUDGET_BYTES };
  return ({ row, path, home }) => contentSince(game.id, {
    path, home: home ?? null, size: row.file_size ?? null, mtime: row.file_mtime ?? null, hash: row.file_hash ?? null, at: row.file_at ?? null,
  }, places, budget, 'imported', (_, rel, from) => resolveOnce(game, rel, from));
}

export function countHomes(game: FloorGame): { game: number; poof: number; unknown: number } | undefined {
  const all = assetFiles(game);
  if (!all.length) return undefined;
  const n = { game: 0, poof: 0, unknown: 0 };
  for (const f of all) n[f.home ?? 'unknown']++;
  return n;
}
