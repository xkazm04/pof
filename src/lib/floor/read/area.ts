/**
 * Server-only: the files of Poof's per-game area. `previews/` is listed first and counted on its own, so what else the
 * area holds never costs a game its previews. The area is listed again only when one of its folders has changed, and a
 * read checks the folders once however many files ask (`areaOf`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { dependOn, fileStamp } from './deps';
import type { FloorGame } from './game';
import { trackedOnce } from './once';
import { pofGameDir } from './places';

export const PREVIEWS_DIR = 'previews';
/** The most files listed under `previews/`, and the most listed beside it. A test lowers it. */
export const AREA_LIMIT = { files: 40_000 };

export interface Area {
  /** Every listed file, as a path relative to the area. */
  files: readonly string[];
  /** Those under `previews/`. */
  previews: readonly string[];
  /** A limit was reached, so some files are not listed. */
  cut: boolean;
}

interface Listed extends Area { dirs: string[]; stamps: string }

const known = new Map<string, Listed>();
/** A folder's stamp changes when a file or folder in it comes or goes. */
const stampsOf = (dirs: readonly string[]): string => dirs.map(fileStamp).join('|');

function list(dir: string): Listed {
  const previews: string[] = [], others: string[] = [], dirs: string[] = [], stamps: string[] = [];
  let cut = false;
  const walk = (abs: string, rel: string, into: string[]) => {
    dirs.push(abs);
    stamps.push(fileStamp(abs));
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    if (!rel) entries.sort((a, b) => Number(b.name === PREVIEWS_DIR) - Number(a.name === PREVIEWS_DIR));
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || !(e.isDirectory() || e.isFile())) continue;
      const to = !rel && e.name === PREVIEWS_DIR && e.isDirectory() ? previews : into;
      if (to.length >= AREA_LIMIT.files) { cut = true; continue; }
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(abs, e.name), r, to);
      else to.push(r);
    }
  };
  walk(dir, '', others);
  return { files: previews.concat(others), previews, cut, dirs, stamps: stamps.join('|') };
}

/** The area as it is now. */
export function keptArea(gameId: string): Area {
  let dir: string;
  try { dir = pofGameDir(gameId); } catch { return { files: [], previews: [], cut: false }; }
  const depend = (l: Listed, seen: string) => dependOn(`area:${dir}`, () => stampsOf(l.dirs), seen);
  const had = known.get(dir);
  if (had && stampsOf(had.dirs) === had.stamps) { depend(had, had.stamps); return had; }
  const listed = list(dir);
  known.set(dir, listed);
  depend(listed, listed.stamps);
  return listed;
}

/** The area as this read sees it: listed, or checked, once. */
export const areaOf = (game: FloorGame): Area => trackedOnce(game, 'area', () => keptArea(game.id));

/** What a room says when the list was cut short, so a missing preview is never silent. */
export function areaCutWords(game: FloorGame): string | undefined {
  if (!areaOf(game).cut) return undefined;
  const most = AREA_LIMIT.files.toLocaleString('en-US');
  return `Poof\u2019s folder for this game holds more files than Poof lists (${most} previews and ${most} others). Some are left out, so a preview may be missing here.`;
}
