/**
 * Server-only (fs): the Art room's reader (spark game-cockpit, 2026-12-13). A round is a sub-folder of the game's art
 * root holding images directly or under `img/`; once judged it holds `verdicts.json`, an array of
 * `{ id, round, track, image, verdict, comment }` (the shape the owner's earlier HTML pages wrote).
 *
 * Matching an image file to a verdict entry, first rule that hits:
 *  1. the entry's `id` is `<round folder>__<base>` (what this room writes for a new entry);
 *  2. `<entry.round>_<entry.image>` is the base (the older pages: `img/r1_a1_x.jpg` <-> `{ id: 'r1__a1_x', round: 'r1',
 *     image: 'a1_x' }`, where `round` is the sub-round, not the folder);
 *  3. the entry's `image` is the base.
 * The image's wire `id` is the matched entry's id, else `<round folder>__<base>`; the writer keys on that id.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readLaneJsonFile } from '@/lib/games/laneJson';
import type { MediaRead } from '@/lib/games/decisions/readDecisions';
import type { GameDef } from '@/lib/games/types';
import { ART_IMAGE_EXTS, artRootFor, isRoundName, type ArtDeps } from './artConfig';
import { ART_VERDICTS, type ArtBoard, type ArtImage, type ArtRound, type ArtRoundSummary, type ArtVerdict } from './artTypes';

export interface ReadArtDeps extends ArtDeps { now?: () => Date }

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export interface RoundFile { base: string; file: string; mtimeMs: number }

/** The round's images by base name (directly, then `img/`); a second file with the same base is a problem. */
export function listRoundImages(dir: string): { images: RoundFile[]; problems: string[] } {
  const images: RoundFile[] = [];
  const problems: string[] = [];
  for (const sub of ['', 'img']) {
    let names: string[];
    try { names = fs.readdirSync(path.join(dir, sub)).sort(); } catch { continue; }
    for (const name of names) {
      const ext = path.extname(name).toLowerCase();
      if (!(ART_IMAGE_EXTS as readonly string[]).includes(ext)) continue;
      const file = path.join(dir, sub, name);
      let st: fs.Stats;
      try { st = fs.statSync(file); } catch { continue; }
      if (!st.isFile()) continue;
      const base = name.slice(0, -ext.length);
      if (images.some((i) => i.base === base)) { problems.push(`${path.join(sub, name)} shares its name with another image; the first is shown`); continue; }
      images.push({ base, file, mtimeMs: st.mtimeMs });
    }
  }
  return { images, problems };
}

/** `ok: false` = verdicts.json exists but is unusable: the room says so and the writer refuses to touch it. */
export type ArtVerdictsRead = { ok: true; entries: Record<string, unknown>[]; raw: unknown[] } | { ok: false; reason: string };

export function readRoundVerdicts(dir: string): ArtVerdictsRead {
  const file = path.join(dir, 'verdicts.json');
  if (!fs.existsSync(file)) return { ok: true, entries: [], raw: [] };
  try {
    const doc = readLaneJsonFile(file);
    if (!Array.isArray(doc)) return { ok: false, reason: 'verdicts.json is not a JSON array' };
    return { ok: true, entries: doc.filter(isObj), raw: doc };
  } catch (e) {
    return { ok: false, reason: `verdicts.json is unreadable: ${e instanceof Error ? e.message : 'parse failed'}` };
  }
}

export const mintedId = (round: string, base: string) => `${round}__${base}`;

export function entryFor(entries: readonly Record<string, unknown>[], round: string, base: string): Record<string, unknown> | undefined {
  const rules: Array<(e: Record<string, unknown>) => boolean> = [
    (e) => e.id === mintedId(round, base),
    (e) => typeof e.round === 'string' && typeof e.image === 'string' && `${e.round}_${e.image}` === base,
    (e) => e.image === base,
  ];
  for (const rule of rules) { const hit = entries.find(rule); if (hit) return hit; }
  return undefined;
}

function titleOf(dir: string): string | undefined {
  for (const name of ['README.md', 'TARGETS.md']) {
    try {
      const line = fs.readFileSync(path.join(dir, name), 'utf8').split(/\r?\n/).find((l) => l.startsWith('# '));
      if (line) return line.slice(2).trim();
    } catch { /* no such file */ }
  }
  return undefined;
}

const mediaUrl = (gameId: string, round: string, image: string) =>
  `/api/games/${gameId}/art/media?round=${encodeURIComponent(round)}&image=${encodeURIComponent(image)}`;

function imagesOf(gameId: string, round: string, files: RoundFile[], entries: Record<string, unknown>[]): ArtImage[] {
  return files.map((f) => {
    const e = entryFor(entries, round, f.base);
    const verdict = (ART_VERDICTS as readonly unknown[]).includes(e?.verdict) ? (e?.verdict as ArtVerdict) : undefined;
    const comment = str(e?.comment);
    const track = str(e?.track);
    return {
      id: str(e?.id) || mintedId(round, f.base), image: f.base, url: mediaUrl(gameId, round, f.base),
      ...(track ? { track } : {}), ...(verdict ? { verdict } : {}), ...(comment ? { comment } : {}),
    };
  });
}

/** One round in full; `null` = not a round name, or no such folder with images. */
export function readArtRound(game: GameDef, round: string, deps: ReadArtDeps = {}): ArtRound | null {
  const root = artRootFor(game, deps);
  if (!root || !isRoundName(round)) return null;
  const dir = path.join(root, round);
  const { images, problems } = listRoundImages(dir);
  if (images.length === 0) return null;
  const v = readRoundVerdicts(dir);
  if (!v.ok) problems.push(v.reason);
  const title = titleOf(dir);
  return {
    gameId: game.id, round, readAt: (deps.now?.() ?? new Date()).toISOString(), ...(title ? { title } : {}),
    images: imagesOf(game.id, round, images, v.ok ? v.entries : []), problems,
  };
}

export function readArtBoard(game: GameDef, deps: ReadArtDeps = {}): ArtBoard {
  const readAt = (deps.now?.() ?? new Date()).toISOString();
  const root = artRootFor(game, deps);
  const none = (reason: string): ArtBoard => ({ gameId: game.id, readAt, configured: false, reason, rounds: [], problems: [] });
  if (!root) return none(`${game.id} declares no art rounds (GameDef.art, or POF_GAME_ART_${game.id.toUpperCase()})`);
  let dirs: fs.Dirent[];
  try { dirs = fs.readdirSync(root, { withFileTypes: true }); } catch { return none(`the art root ${root} is not on disk`); }
  const rounds: ArtRoundSummary[] = [];
  const problems: string[] = [];
  for (const d of dirs) {
    if (!d.isDirectory() || d.name.startsWith('.') || d.name.startsWith('_')) continue;
    const dir = path.join(root, d.name);
    const { images, problems: p } = listRoundImages(dir);
    if (images.length === 0) continue;
    if (!isRoundName(d.name)) { problems.push(`${d.name}: the folder name has characters outside [A-Za-z0-9._-]; not shown`); continue; }
    const v = readRoundVerdicts(dir);
    problems.push(...p.map((x) => `${d.name}: ${x}`), ...(v.ok ? [] : [`${d.name}: ${v.reason}`]));
    const judged = v.ok ? imagesOf(game.id, d.name, images, v.entries).filter((i) => i.verdict).length : undefined;
    const title = titleOf(dir);
    const at = new Date(Math.max(...images.map((i) => i.mtimeMs))).toISOString();
    rounds.push({ round: d.name, ...(title ? { title } : {}), images: images.length, ...(judged === undefined ? {} : { judged }), at });
  }
  rounds.sort((a, b) => b.at.localeCompare(a.at) || a.round.localeCompare(b.round));
  return { gameId: game.id, readAt, configured: true, rounds, problems };
}

/** The door: only an image the round folder holds, looked up by base name, never a path from the query. */
export function resolveArtMedia(game: GameDef, round: string, image: string, deps: ArtDeps = {}): MediaRead {
  const root = artRootFor(game, deps);
  if (!isRoundName(round) || !image || /[\\/]/.test(image) || image.includes('..')) return { ok: false, status: 400, reason: 'bad round or image' };
  if (!root) return { ok: false, status: 404, reason: 'no art root configured' };
  const hit = listRoundImages(path.join(root, round)).images.find((i) => i.base === image);
  if (!hit) return { ok: false, status: 404, reason: 'no such image in this round' };
  return { ok: true, file: hit.file, mime: MIME[path.extname(hit.file).toLowerCase()] };
}
