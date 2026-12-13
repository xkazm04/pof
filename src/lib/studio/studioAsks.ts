/**
 * Server-only (fs): `pof_studio_ask` - a Studio thread asks the owner an A/B/C question ON THE GAME'S DECISIONS
 * BOARD (spark game-cockpit Phase B, decision "asks -> written to the game's decisions board"), then places an `ask`
 * card for it through the board door.
 *
 * The file is the lanes' own on-disk shape (`decisionTypes.ts` header), so the Decisions room, `parseAsk` and every
 * reader that already handles a lane's ask handle it unchanged: `<root>/asks/studio-<slug>-<n>.json` =
 * `{ id, lane: 'studio-<slug>', question, options: [{ key, label, tradeoff, frames: [abs paths] }], default?, asked }`,
 * `n` the next free number, written atomically (temp + rename) and serialised in this process. Option media are
 * worktree-relative paths resolved through the worktree door into absolute `frames`.
 *
 * Order: validate, run the door as a dry run (so a full board or a spent op cap refuses BEFORE a question lands on
 * the owner's board), write the file, then apply the card. The owner's answer continues the thread (the decisions
 * POST hook calls `startTurn`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { serialised, writeTextAtomic } from '@/lib/games/atomicJson';
import { decisionsRootFor } from '@/lib/games/decisions/decisionsConfig';
import { readAsks } from '@/lib/games/decisions/readDecisions';
import type { GameDef } from '@/lib/games/types';
import { realBindings } from '@/lib/studio/board/bindings';
import { resolveWorktreeFile } from '@/lib/studio/board/worktreePath';
import { applyShow, previewShow } from '@/lib/studio/boardStore';
import type { DoorBindings } from '@/lib/studio/boardDoor';
import { getThreadRow } from '@/lib/studio/threadStore';
import { studioAskLane, type StudioAskRequest, type StudioOpResult } from '@/lib/studio/studioTypes';

export const ASK_QUESTION_MAX = 500;
export const ASK_OPTION_TEXT_MAX = 400;
export const ASK_MEDIA_MAX = 4;
const OPTION_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export type StudioAskResult =
  | { ok: true; askId: string; file: string; card: StudioOpResult }
  | { ok: false; status: 400 | 404 | 409 | 500; reason: string; refusal?: string };

/** The request as a typed ask body, or the reason it is refused. Media stay worktree-relative here. */
export function validateAskRequest(raw: unknown): StudioAskRequest | string {
  if (!isObj(raw)) return 'the body must be an object { question, options, default? }';
  const question = typeof raw.question === 'string' ? raw.question.trim() : '';
  if (!question) return 'question is required';
  if (question.length > ASK_QUESTION_MAX) return `question is longer than ${ASK_QUESTION_MAX} characters`;
  if (!Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 4) return 'options must hold 2 to 4 choices';
  const options: StudioAskRequest['options'] = [];
  for (const [i, o] of raw.options.entries()) {
    if (!isObj(o)) return `options[${i}] must be an object`;
    const key = typeof o.key === 'string' ? o.key.trim() : '';
    if (!OPTION_KEY.test(key)) return `options[${i}].key must be letters, digits, _ or - (up to 40)`;
    if (options.some((x) => x.key === key)) return `option key ${key} appears twice`;
    const label = typeof o.label === 'string' ? o.label.trim() : '';
    if (!label || label.length > ASK_OPTION_TEXT_MAX) return `options[${i}].label must be 1-${ASK_OPTION_TEXT_MAX} characters`;
    if (o.tradeoff !== undefined && typeof o.tradeoff !== 'string') return `options[${i}].tradeoff must be text`;
    const tradeoff = typeof o.tradeoff === 'string' ? o.tradeoff.trim() : '';
    if (tradeoff.length > ASK_OPTION_TEXT_MAX) return `options[${i}].tradeoff is longer than ${ASK_OPTION_TEXT_MAX} characters`;
    if (o.media !== undefined && (!Array.isArray(o.media) || o.media.some((m) => typeof m !== 'string'))) return `options[${i}].media must be a list of paths`;
    const media = (o.media as string[] | undefined) ?? [];
    if (media.length > ASK_MEDIA_MAX) return `options[${i}] lists more than ${ASK_MEDIA_MAX} media`;
    options.push({ key, label, tradeoff, ...(media.length ? { media } : {}) });
  }
  if (raw.default !== undefined && (typeof raw.default !== 'string' || !options.some((o) => o.key === raw.default))) {
    return 'default must be one of the option keys';
  }
  return { question, options, ...(typeof raw.default === 'string' ? { default: raw.default } : {}) };
}

/** The next free `studio-<slug>-<n>` in the asks folder (counting files AND ids already used). */
export function nextAskId(asksDir: string, slug: string): string {
  const re = new RegExp(`^studio-${slug}-(\\d+)(?:\\.json)?$`);
  let max = 0;
  let names: string[] = [];
  try { names = fs.readdirSync(asksDir); } catch { /* no asks folder yet */ }
  for (const n of names) { const m = re.exec(n); if (m) max = Math.max(max, Number(m[1])); }
  for (const a of readAsks(path.dirname(asksDir)).asks) { const m = re.exec(a.id); if (m) max = Math.max(max, Number(m[1])); }
  return `studio-${slug}-${max + 1}`;
}

export interface StudioAskDeps { root?: string; bindings?: DoorBindings; now?: () => Date }

async function file(game: GameDef, slug: string, raw: unknown, deps: StudioAskDeps): Promise<StudioAskResult> {
  const req = validateAskRequest(raw);
  if (typeof req === 'string') return { ok: false, status: 400, reason: req };
  const thread = getThreadRow(game.id, slug);
  if (!thread) return { ok: false, status: 404, reason: `no thread ${slug} in ${game.id}` };
  const root = deps.root ?? decisionsRootFor(game.id);
  if (!root) return { ok: false, status: 404, reason: `${game.id} has no decision board` };

  const options: { key: string; label: string; tradeoff: string; frames: string[] }[] = [];
  for (const o of req.options) {
    const frames: string[] = [];
    for (const m of o.media ?? []) {
      if (!thread.worktree) return { ok: false, status: 400, reason: `thread ${slug} has no worktree, so its asks carry no media` };
      const r = resolveWorktreeFile(thread.worktree, m);
      if (!r.ok) return { ok: false, status: 400, reason: `option ${o.key}: ${r.reason}` };
      frames.push(r.file);
    }
    options.push({ key: o.key, label: o.label, tradeoff: o.tradeoff, frames });
  }

  const asksDir = path.join(root, 'asks');
  const id = nextAskId(asksDir, slug);
  const real = deps.bindings ?? realBindings(game, thread);
  // The door's dry run: the ask is not on disk yet, so the binding for THIS id resolves; nothing else changes.
  const dry: DoorBindings = { ...real, ask: (askId) => (askId === id ? null : real.ask(askId)) };
  const preview = previewShow(game.id, slug, { view: 'ask', params: { askId: id } }, 'assistant', { kind: 'ask', bindings: dry });
  if (!preview.ok) return { ok: false, status: 409, reason: preview.reason, refusal: preview.refusal };

  const doc = {
    id, lane: studioAskLane(slug), question: req.question, options,
    ...(req.default ? { default: req.default } : {}), asked: (deps.now?.() ?? new Date()).toISOString(),
  };
  const target = path.join(asksDir, `${id}.json`);
  try {
    fs.mkdirSync(asksDir, { recursive: true });
    if (fs.existsSync(target)) return { ok: false, status: 409, reason: `${id}.json already exists` };
    await writeTextAtomic(target, `${JSON.stringify(doc, null, 2)}\n`);
  } catch (e) {
    return { ok: false, status: 500, reason: `could not write the ask: ${e instanceof Error ? e.message : 'write failed'}` };
  }
  const card = applyShow(game.id, slug, { view: 'ask', params: { askId: id } }, 'assistant', { kind: 'ask', ...(deps.bindings ? { bindings: deps.bindings } : {}) });
  return { ok: true, askId: id, file: target, card };
}

/** File one Studio ask (serialised with the other Cockpit writers, so two asks never take the same number). */
export function fileStudioAsk(game: GameDef, slug: string, raw: unknown, deps: StudioAskDeps = {}): Promise<StudioAskResult> {
  return serialised(() => file(game, slug, raw, deps));
}
