/**
 * Server-only (fs, git): `pof_studio_ready` - a Studio thread hands its work to the owner as a LANE on the PoF-owned
 * Studio page (spark game-cockpit Phase B, decision "To main -> Ready for review"). The page is the same
 * `gtai.night-page/1` contract the night runner writes (`nightTypes.ts`), at `<pageRoot>/page-draft/lanes.json`, so
 * the Night room lists it as night `studio` and the owner's verdicts land in the same `verdicts.json` shape.
 *
 *  - One lane per thread: id = slug, name = thread title, `commits` = `git rev-list --count <base>..studio/<slug>`
 *    in the worktree. A re-ready REPLACES that lane; every other lane and every unknown key of the page stays.
 *    `verdicts.json` is never touched (a changed question reads as a new key; nothing the owner said is erased).
 *  - Media are worktree-relative files copied to `<pageDir>/v/<slug>-<i>.<ext>` (the page's encoded copies, as
 *    `page.mjs` writes them) and listed `{ id, type, src, caption }`; a re-ready clears the lane's old copies first.
 *  - Never repairs: a lanes.json that exists but cannot be read is refused (409), not overwritten.
 *  - Order: validate, check the thread may take an op, write the page, then place the `ready` op line.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { serialised, writeTextAtomic } from '@/lib/games/atomicJson';
import { readLaneJsonFile } from '@/lib/games/laneJson';
import { mediaTypeOf } from '@/lib/games/decisions/readDecisions';
import { studioNightRoot, type NightsDeps } from '@/lib/games/nights/nightsConfig';
import { NIGHT_PAGE_SCHEMA } from '@/lib/games/nights/nightTypes';
import type { GameDef } from '@/lib/games/types';
import { GIT_TIMEOUT_MS } from '@/lib/studio/board/bindings';
import { resolveWorktreeFile } from '@/lib/studio/board/worktreePath';
import { checkThreadOp, recordReadyOp } from '@/lib/studio/boardStore';
import { getThreadRow } from '@/lib/studio/threadStore';
import { STUDIO_NIGHT_ID, type StudioOpResult, type StudioReadyRequest } from '@/lib/studio/studioTypes';

export const READY_TITLE = 'Studio: ready for review';
export const READY_ITEMS_MAX = 12;
export const READY_CALLS_MAX = 8;
export const READY_MEDIA_MAX = 6;
export const READY_TEXT_MAX = 2000;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const TYPE_OF_KIND = { image: 'img', video: 'video', text: 'text' } as const;

export type StudioReadyResult =
  | { ok: true; lane: Record<string, unknown>; file: string; op: StudioOpResult }
  | { ok: false; status: 400 | 404 | 409 | 500; reason: string; refusal?: string };

function strList(v: unknown, name: string): string[] | string {
  if (!Array.isArray(v) || v.some((s) => typeof s !== 'string')) return `${name} must be a list of text`;
  const out = (v as string[]).map((s) => s.trim()).filter(Boolean);
  if (out.length > READY_ITEMS_MAX) return `${name} holds more than ${READY_ITEMS_MAX} items`;
  if (out.some((s) => s.length > READY_TEXT_MAX)) return `an item of ${name} is longer than ${READY_TEXT_MAX} characters`;
  return out;
}

export function validateReadyRequest(raw: unknown): StudioReadyRequest | string {
  if (!isObj(raw)) return 'the body must be an object { verdict, got, weak, calls, media? }';
  const verdict = typeof raw.verdict === 'string' ? raw.verdict.trim() : '';
  if (!verdict) return 'verdict is required';
  if (verdict.length > READY_TEXT_MAX) return `verdict is longer than ${READY_TEXT_MAX} characters`;
  const got = strList(raw.got ?? [], 'got');
  if (typeof got === 'string') return got;
  const weak = strList(raw.weak ?? [], 'weak');
  if (typeof weak === 'string') return weak;
  const rawCalls = raw.calls ?? [];
  if (!Array.isArray(rawCalls) || rawCalls.length > READY_CALLS_MAX) return `calls must be a list of at most ${READY_CALLS_MAX}`;
  const calls: StudioReadyRequest['calls'] = [];
  for (const [i, c] of rawCalls.entries()) {
    if (!isObj(c) || typeof c.question !== 'string' || !c.question.trim()) return `calls[${i}] needs a question`;
    if (c.recommendation !== undefined && typeof c.recommendation !== 'string') return `calls[${i}].recommendation must be text`;
    calls.push({ question: c.question.trim(), recommendation: typeof c.recommendation === 'string' ? c.recommendation.trim() : '' });
  }
  if (raw.media !== undefined && (!Array.isArray(raw.media) || raw.media.some((m) => typeof m !== 'string'))) return 'media must be a list of worktree-relative paths';
  const media = (raw.media as string[] | undefined) ?? [];
  if (media.length > READY_MEDIA_MAX) return `media holds more than ${READY_MEDIA_MAX} files`;
  return { verdict, got, weak, calls, ...(media.length ? { media } : {}) };
}

/** Commits on `studio/<slug>` past the base, or undefined when git cannot say (the page then omits `commits`). */
export function countCommits(worktree: string, base: string, branch: string): number | undefined {
  try {
    const out = execFileSync('git', ['rev-list', '--count', `${base}..${branch}`], { cwd: worktree, timeout: GIT_TIMEOUT_MS, stdio: 'pipe' }).toString().trim();
    return /^\d+$/.test(out) ? Number(out) : undefined;
  } catch { return undefined; }
}

export interface StudioReadyDeps extends NightsDeps { commits?: (worktree: string, base: string, branch: string) => number | undefined }

async function ready(game: GameDef, slug: string, raw: unknown, deps: StudioReadyDeps): Promise<StudioReadyResult> {
  const req = validateReadyRequest(raw);
  if (typeof req === 'string') return { ok: false, status: 400, reason: req };
  const thread = getThreadRow(game.id, slug);
  if (!thread) return { ok: false, status: 404, reason: `no thread ${slug} in ${game.id}` };
  const root = studioNightRoot(game, deps);
  if (!root || !game.studio) return { ok: false, status: 404, reason: `${game.id} has no Studio page` };
  if (!thread.worktree) return { ok: false, status: 400, reason: `thread ${slug} has no worktree, so it has nothing to hand in` };

  const sources: { file: string; ext: string; kind: 'image' | 'video' | 'text'; rel: string }[] = [];
  for (const m of req.media ?? []) {
    const r = resolveWorktreeFile(thread.worktree, m);
    if (!r.ok) return { ok: false, status: 400, reason: `media ${m}: ${r.reason}` };
    const type = mediaTypeOf(r.file);
    if (!type) return { ok: false, status: 400, reason: `media ${m}: not an image, clip or text file` };
    sources.push({ file: r.file, ext: path.extname(r.file).toLowerCase(), kind: type.kind, rel: m });
  }
  const refused = checkThreadOp(game.id, slug, 'assistant');
  if (refused) return { ok: false, status: 409, reason: refused.reason, refusal: refused.refusal };

  const lanesFile = path.join(root.pageDir, 'lanes.json');
  let doc: Record<string, unknown> = { schema: NIGHT_PAGE_SCHEMA, night: STUDIO_NIGHT_ID, title: READY_TITLE, lanes: [] };
  if (fs.existsSync(lanesFile)) {
    let cur: unknown;
    try { cur = readLaneJsonFile(lanesFile); } catch (e) {
      return { ok: false, status: 409, reason: `lanes.json is unreadable (${e instanceof Error ? e.message : 'parse failed'}); not overwriting it` };
    }
    if (!isObj(cur) || cur.schema !== NIGHT_PAGE_SCHEMA || !Array.isArray(cur.lanes)) {
      return { ok: false, status: 409, reason: `lanes.json is not a ${NIGHT_PAGE_SCHEMA} page; not overwriting it` };
    }
    doc = cur;
  }

  const commits = (deps.commits ?? countCommits)(thread.worktree, game.studio.base, thread.branch);
  const vDir = path.join(root.pageDir, 'v');
  const media = sources.map((s, i) => ({ id: `${slug}-${i + 1}`, type: TYPE_OF_KIND[s.kind], src: s.file, caption: s.rel, ext: s.ext }));
  const lane: Record<string, unknown> = {
    id: slug, name: thread.title, ...(commits !== undefined ? { commits } : {}), verdict: req.verdict, got: req.got, weak: req.weak,
    calls: req.calls.map((c) => [c.question, c.recommendation]), media: media.map(({ ext: _e, ...m }) => { void _e; return m; }),
  };
  const lanes = (doc.lanes as unknown[]).filter((l) => !(isObj(l) && l.id === slug));
  const next = { ...doc, schema: NIGHT_PAGE_SCHEMA, night: STUDIO_NIGHT_ID, title: typeof doc.title === 'string' ? doc.title : READY_TITLE, lanes: [...lanes, lane] };
  // Copied beside the old ones first: a copy that fails (a full disk) must leave the live page and its pictures alone.
  const staged = media.map((m, i) => ({ from: sources[i].file, to: path.join(vDir, `${m.id}${m.ext}`), part: path.join(vDir, `${m.id}${m.ext}.part`) }));
  try {
    fs.mkdirSync(vDir, { recursive: true });
    for (const s of staged) fs.copyFileSync(s.from, s.part);
    const own = new RegExp(`^${slug}-\\d+\\.[A-Za-z0-9]+$`);
    for (const n of fs.readdirSync(vDir)) if (own.test(n)) fs.rmSync(path.join(vDir, n), { force: true });
    for (const s of staged) fs.renameSync(s.part, s.to);
    await writeTextAtomic(lanesFile, `${JSON.stringify(next, null, 2)}\n`);
  } catch (e) {
    for (const s of staged) { try { fs.rmSync(s.part, { force: true }); } catch { /* a leftover copy is harmless */ } }
    return { ok: false, status: 500, reason: `could not write the Studio page: ${e instanceof Error ? e.message : 'write failed'}` };
  }
  const op = recordReadyOp(game.id, slug, `Filed "${thread.title}" on the Studio page for review.`);
  return { ok: true, lane, file: lanesFile, op };
}

/** File (or refile) a thread's lane on the Studio page; serialised with the other Cockpit page writers. */
export function fileStudioReady(game: GameDef, slug: string, raw: unknown, deps: StudioReadyDeps = {}): Promise<StudioReadyResult> {
  return serialised(() => ready(game, slug, raw, deps));
}
