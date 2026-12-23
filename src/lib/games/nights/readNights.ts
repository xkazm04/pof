/**
 * Server-only (fs): the Night room's reader (spark game-cockpit, 2026-12-13). Reads the runner-written morning page
 * `<nightRoot>/<pageDir>/lanes.json` (`gtai.night-page/1`) into the wire shape (`nightTypes.ts`) and the owner's
 * `verdicts.json` beside it. Read-only: lanes.json is the runner's and is never written; anything that cannot be
 * read is a named problem, never a thrown error and never silently dropped.
 *
 * Media: each lane media `{ id, type, src }` is served from the page's encoded copy `<pageDir>/v/<id>.<ext>` when there
 * is one, else from `src` (an absolute path, often into the masters folder), else it is `unservable` with the reason.
 * The media door (`resolveNightMedia`) resolves the same way from (night, lane, index): never a path from the query.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readLaneJsonFile } from '@/lib/games/laneJson';
import { MAX_MEDIA_BYTES, MAX_TEXT_BYTES, mediaTypeOf, type MediaRead } from '@/lib/games/decisions/readDecisions';
import type { DecisionMedia, MediaKind } from '@/lib/games/decisions/decisionTypes';
import type { GameDef } from '@/lib/games/types';
import { isNightId, nightRootFor, nightsConfigFor, studioNightRoot, type NightRoot, type NightsDeps } from './nightsConfig';
import {
  NIGHT_CHOICES, NIGHT_PAGE_SCHEMA, NIGHT_VERDICTS_SCHEMA,
  type NightCall, type NightLane, type NightPage, type NightSummary, type NightVerdict, type NightVerdictsFile, type NightsList,
} from './nightTypes';

export interface ReadNightsDeps extends NightsDeps { now?: () => Date }

/** Lane and media ids go into keys and urls, so they are held to a safe alphabet. */
export const LANE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const KIND_OF_TYPE: Record<string, MediaKind> = { img: 'image', image: 'image', video: 'video', text: 'text' };
const V_EXTS: Record<MediaKind, readonly string[]> = {
  image: ['.jpg', '.jpeg', '.png', '.webp', '.gif'], video: ['.mp4', '.webm'], text: ['.md', '.txt', '.csv', '.log'],
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

interface RawMedia { id: string; type: string; src: string; caption?: string }
interface ParsedLane { lane: Omit<NightLane, 'media'>; media: RawMedia[] }
export interface ParsedPage {
  title?: string;
  lede?: string;
  howToPlay: string[];
  sharedCalls: NightCall[];
  lanes: ParsedLane[];
  problems: string[];
}

/** One call from `[question, recommendation]` (or `{ question, recommendation }`); a string is the reason it is unusable. */
function callOf(raw: unknown, key: string): NightCall | string {
  const [q, r] = Array.isArray(raw) ? [raw[0], raw[1]] : isObj(raw) ? [raw.question, raw.recommendation] : [undefined, undefined];
  if (!str(q).trim()) return `call ${key} has no question`;
  return { key, question: str(q), recommendation: str(r) };
}

function callsOf(raw: unknown, prefix: string, problems: string[]): NightCall[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) { problems.push(`${prefix} calls is not a list`); return []; }
  const out: NightCall[] = [];
  raw.forEach((c, i) => {
    const call = callOf(c, `${prefix}#${i}`);
    if (typeof call === 'string') problems.push(call); else out.push(call);
  });
  return out;
}

/** lanes.json (already JSON-parsed) -> the page's parts. A wrong schema is a problem; the rest is still read. */
export function parseNightPage(raw: unknown, night: string): ParsedPage {
  const problems: string[] = [];
  if (!isObj(raw)) return { howToPlay: [], sharedCalls: [], lanes: [], problems: ['lanes.json is not a JSON object'] };
  if (raw.schema !== NIGHT_PAGE_SCHEMA) problems.push(`lanes.json schema is ${JSON.stringify(raw.schema ?? null)}, expected ${NIGHT_PAGE_SCHEMA}`);
  if (raw.night !== undefined && raw.night !== night) problems.push(`lanes.json says night ${String(raw.night)} but sits in the ${night} root`);
  const lanes: ParsedLane[] = [];
  if (!Array.isArray(raw.lanes)) problems.push('lanes.json has no lanes list');
  for (const [i, l] of (Array.isArray(raw.lanes) ? raw.lanes : []).entries()) {
    const id = isObj(l) ? str(l.id) : '';
    if (!isObj(l) || !LANE_ID.test(id)) { problems.push(`lane ${i} has no usable id (letters, digits, . _ -)`); continue; }
    if (lanes.some((x) => x.lane.id === id)) { problems.push(`lane id ${id} appears twice; the second is skipped`); continue; }
    for (const p of strs(l.problems)) problems.push(`${id}: ${p}`);
    const media: RawMedia[] = [];
    for (const m of Array.isArray(l.media) ? l.media : []) {
      if (!isObj(m)) { problems.push(`${id}: a media entry is not an object`); continue; }
      const caption = str(m.caption);
      media.push({ id: str(m.id), type: str(m.type), src: str(m.src), ...(caption ? { caption } : {}) });
    }
    const commits = typeof l.commits === 'number' && Number.isFinite(l.commits) ? l.commits : undefined;
    lanes.push({
      lane: {
        id, name: str(l.name).trim() || str(l.short).trim() || id, ...(commits !== undefined ? { commits } : {}),
        verdict: str(l.verdict), got: strs(l.got), weak: strs(l.weak), calls: callsOf(l.calls, id, problems),
      },
      media,
    });
  }
  const title = str(raw.title).trim();
  const lede = str(raw.lede).trim();
  return {
    ...(title ? { title } : {}), ...(lede ? { lede } : {}),
    howToPlay: strs(raw.how_to_play), sharedCalls: callsOf(raw.shared_calls, 'shared', problems), lanes, problems,
  };
}

/** Every call key on the page, in page order (shared first). */
export const pageCalls = (p: ParsedPage): NightCall[] => [...p.sharedCalls, ...p.lanes.flatMap((l) => l.lane.calls)];

export type PageRead = { ok: true; page: ParsedPage; mtimeMs: number } | { ok: false; missing: boolean; reason: string };

export function readPageFile(r: NightRoot): PageRead {
  const file = path.join(r.pageDir, 'lanes.json');
  let mtimeMs: number;
  try { mtimeMs = fs.statSync(file).mtimeMs; } catch { return { ok: false, missing: true, reason: `no page: ${file} is not on disk` }; }
  try { return { ok: true, page: parseNightPage(readLaneJsonFile(file), r.night), mtimeMs }; } catch (e) {
    return { ok: false, missing: false, reason: `lanes.json is unreadable: ${e instanceof Error ? e.message : 'parse failed'}` };
  }
}

/** `doc` and `raw` (its `calls`, unfiltered) are kept whole so a writer preserves what it does not know; `ok: false` = present but unusable. */
export type VerdictsRead =
  | { ok: true; file?: NightVerdictsFile; doc?: Record<string, unknown>; raw: unknown[] }
  | { ok: false; reason: string };

export function readVerdictsFile(pageDir: string, night: string): VerdictsRead {
  const file = path.join(pageDir, 'verdicts.json');
  if (!fs.existsSync(file)) return { ok: true, raw: [] };
  let doc: unknown;
  try { doc = readLaneJsonFile(file); } catch (e) {
    return { ok: false, reason: `verdicts.json is unreadable: ${e instanceof Error ? e.message : 'parse failed'}` };
  }
  if (!isObj(doc) || !Array.isArray(doc.calls)) return { ok: false, reason: 'verdicts.json has no "calls" list' };
  if (doc.schema !== NIGHT_VERDICTS_SCHEMA) return { ok: false, reason: `verdicts.json schema is ${JSON.stringify(doc.schema ?? null)}, expected ${NIGHT_VERDICTS_SCHEMA}` };
  const raw: unknown[] = doc.calls;
  const calls: NightVerdict[] = raw.filter(isObj)
    .filter((c) => typeof c.key === 'string' && (NIGHT_CHOICES as readonly string[]).includes(str(c.choice)))
    .map((c) => ({ key: str(c.key), question: str(c.question), choice: c.choice as NightVerdict['choice'], ...(str(c.note) ? { note: str(c.note) } : {}) }));
  return { ok: true, doc, raw, file: { schema: NIGHT_VERDICTS_SCHEMA, night: str(doc.night) || night, at: str(doc.at), calls } };
}

/** The file a media entry is served from, or the reason it cannot be. */
function inspect(file: string): { kind: MediaKind; mime: string } | string {
  const type = mediaTypeOf(file);
  if (!type) return 'unsupported file type';
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return 'not a file';
    const cap = type.kind === 'text' ? MAX_TEXT_BYTES : MAX_MEDIA_BYTES;
    return st.size > cap ? `larger than ${cap / 1_000_000} MB` : type;
  } catch { return 'file not found'; }
}

function locateMedia(pageDir: string, m: RawMedia): { file: string; kind: MediaKind; mime: string } | string {
  const kind = KIND_OF_TYPE[m.type];
  if (LANE_ID.test(m.id)) {
    for (const ext of kind ? V_EXTS[kind] : []) {
      const file = path.join(pageDir, 'v', `${m.id}${ext}`);
      const found = inspect(file);
      if (typeof found !== 'string') return { file, ...found };
    }
  }
  if (!m.src) return kind ? `no v/ copy and no src` : `unknown media type ${JSON.stringify(m.type)} and no src`;
  if (!path.isAbsolute(m.src)) return `no v/ copy, and src is not an absolute path`;
  const found = inspect(m.src);
  return typeof found === 'string' ? `no v/ copy, and src: ${found}` : { file: m.src, ...found };
}

const mediaUrl = (gameId: string, night: string, lane: string, n: number) =>
  `/api/games/${gameId}/nights/${night}/media?lane=${encodeURIComponent(lane)}&n=${n}`;

function laneView(gameId: string, r: NightRoot, l: ParsedLane): NightLane {
  const media = l.media.map((m, n): DecisionMedia & { caption?: string } => {
    const at = locateMedia(r.pageDir, m);
    const name = m.src ? path.basename(m.src) : m.id || `media ${n}`;
    const caption = m.caption ? { caption: m.caption } : {};
    return typeof at === 'string'
      ? { kind: KIND_OF_TYPE[m.type] ?? 'image', name, unservable: at, ...caption }
      : { kind: at.kind, name, url: mediaUrl(gameId, r.night, l.lane.id, n), ...caption };
  });
  return { ...l.lane, media };
}

function summaryOf(r: NightRoot): NightSummary {
  const base = { night: r.night, root: path.basename(r.root) };
  const read = readPageFile(r);
  if (!read.ok) return { ...base, hasPage: false, lanes: 0, calls: 0, openCalls: 0, ...(read.missing ? {} : { problem: read.reason }) };
  const calls = pageCalls(read.page);
  const v = readVerdictsFile(r.pageDir, r.night);
  const answered = new Set(v.ok ? (v.file?.calls ?? []).map((c) => c.key) : []);
  return {
    ...base, hasPage: true, lanes: read.page.lanes.length, calls: calls.length,
    openCalls: calls.filter((c) => !answered.has(c.key)).length, ...(v.ok ? {} : { problem: v.reason }), at: new Date(read.mtimeMs).toISOString(),
  };
}

/**
 * Every night root, newest first. The Studio page (`studio`) is listed FIRST, and only once its lanes.json exists
 * (a game whose numbered nights are not configured still lists it, so a ready thread is never invisible).
 */
export function listNights(game: GameDef, deps: ReadNightsDeps = {}): NightsList {
  const readAt = (deps.now?.() ?? new Date()).toISOString();
  const cfg = nightsConfigFor(game, deps);
  const base = { gameId: game.id, readAt };
  const studioRoot = studioNightRoot(game, deps);
  const studio = studioRoot && fs.existsSync(path.join(studioRoot.pageDir, 'lanes.json')) ? [summaryOf(studioRoot)] : [];
  const unconfigured = (reason: string): NightsList => studio.length
    ? { ...base, configured: true, nights: studio }
    : { ...base, configured: false, reason, nights: [] };
  if (!cfg) return unconfigured(`${game.id} declares no night roots (GameDef.nights, or POF_GAME_NIGHTS_${game.id.toUpperCase()})`);
  if (!cfg.ok) return unconfigured(cfg.reason);
  return { ...base, configured: true, nights: [...studio, ...cfg.roots.map(summaryOf)] };
}

/** The whole page of `night`; `null` = the game has no such night root (or `night` is not a night id). */
export function readNightPage(game: GameDef, night: string, deps: ReadNightsDeps = {}): NightPage | null {
  const r = isNightId(night) ? nightRootFor(game, night, deps) : undefined;
  if (!r) return null;
  const page: NightPage = { gameId: game.id, night, readAt: (deps.now?.() ?? new Date()).toISOString(), howToPlay: [], sharedCalls: [], lanes: [], problems: [] };
  const read = readPageFile(r);
  if (!read.ok) return { ...page, problems: [read.reason] };
  const p = read.page;
  const v = readVerdictsFile(r.pageDir, night);
  const problems = [...p.problems, ...(v.ok ? [] : [v.reason])];
  return {
    ...page, ...(p.title ? { title: p.title } : {}), ...(p.lede ? { lede: p.lede } : {}),
    howToPlay: p.howToPlay, sharedCalls: p.sharedCalls, lanes: p.lanes.map((l) => laneView(game.id, r, l)),
    ...(v.ok && v.file ? { verdicts: v.file } : {}), problems,
  };
}

/** The door: only media entry `n` of lane `laneId` as the night's lanes.json lists it, and only when it is real media. */
export function resolveNightMedia(game: GameDef, night: string, laneId: string, n: number, deps: NightsDeps = {}): MediaRead {
  if (!isNightId(night) || !LANE_ID.test(laneId) || !Number.isInteger(n) || n < 0) return { ok: false, status: 400, reason: 'bad night, lane or index' };
  const r = nightRootFor(game, night, deps);
  if (!r) return { ok: false, status: 404, reason: `no night root for ${night}` };
  const read = readPageFile(r);
  if (!read.ok) return { ok: false, status: 404, reason: read.reason };
  const m = read.page.lanes.find((l) => l.lane.id === laneId)?.media[n];
  if (!m) return { ok: false, status: 404, reason: 'not listed in the night page' };
  const at = locateMedia(r.pageDir, m);
  return typeof at === 'string' ? { ok: false, status: 404, reason: at } : { ok: true, file: at.file, mime: at.mime };
}
