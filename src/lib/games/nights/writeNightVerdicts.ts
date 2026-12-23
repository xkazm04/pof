/**
 * Server-only (fs): records the owner's answers to a night page's calls in `<pageDir>/verdicts.json`
 * (`gtai.night-verdicts/1`, `NightVerdictsFile`), which the director session reads in the morning
 * (spark game-cockpit, 2026-12-13).
 *
 *  - Validated against the page: every key must be a call on that night's lanes.json, every choice one of
 *    `NIGHT_CHOICES`, every note at most `NIGHT_NOTE_MAX` characters, no key twice in one batch. The question is
 *    copied from the page, never from the request. Anything wrong refuses the WHOLE batch and writes nothing.
 *  - Merged by key: a resubmitted key replaces its entry in place (the replaced entry is appended to
 *    `verdicts.history.jsonl`, unless the answer is the same); a second entry with that key goes to the history too,
 *    so one key has one answer; every other entry and every unknown key of the file stays.
 *  - Never repairs: a verdicts.json that exists but cannot be read is refused (409), not overwritten.
 *  - Atomic and serialised (`atomicJson.ts`). lanes.json is never opened for write.
 */
import path from 'node:path';
import { appendHistory, serialised, writeTextAtomic } from '@/lib/games/atomicJson';
import type { GameDef } from '@/lib/games/types';
import { isNightId, nightRootFor, type NightsDeps } from './nightsConfig';
import { pageCalls, readPageFile, readVerdictsFile } from './readNights';
import { NIGHT_CHOICES, NIGHT_NOTE_MAX, NIGHT_VERDICTS_SCHEMA, type NightChoice, type NightVerdict, type NightVerdictsFile } from './nightTypes';

export type NightWriteResult =
  | { ok: true; file: NightVerdictsFile }
  | { ok: false; status: 400 | 404 | 409 | 500; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The batch as verdicts, or the reason it is refused. Questions come from `questionOf` (the page). */
function validate(calls: unknown, questionOf: Map<string, string>): NightVerdict[] | string {
  if (!Array.isArray(calls) || calls.length === 0) return 'calls must be a non-empty list';
  const out: NightVerdict[] = [];
  for (const [i, c] of calls.entries()) {
    if (!isObj(c) || typeof c.key !== 'string') return `calls[${i}] has no key`;
    const question = questionOf.get(c.key);
    if (question === undefined) return `${c.key} is not a call on this night's page`;
    if (out.some((v) => v.key === c.key)) return `${c.key} appears twice in the batch`;
    if (!(NIGHT_CHOICES as readonly unknown[]).includes(c.choice)) return `${c.key}: choice must be one of ${NIGHT_CHOICES.join(', ')}`;
    if (c.note !== undefined && typeof c.note !== 'string') return `${c.key}: note must be text`;
    const note = (c.note ?? '').trim();
    if (note.length > NIGHT_NOTE_MAX) return `${c.key}: note is longer than ${NIGHT_NOTE_MAX} characters`;
    out.push({ key: c.key, question, choice: c.choice as NightChoice, ...(note ? { note } : {}) });
  }
  return out;
}

async function write(game: GameDef, night: string, calls: unknown, now: Date, deps: NightsDeps): Promise<NightWriteResult> {
  if (!isNightId(night)) return { ok: false, status: 400, reason: 'night must look like n39 (or be studio)' };
  const r = nightRootFor(game, night, deps);
  if (!r) return { ok: false, status: 404, reason: `no night root for ${night}` };
  const page = readPageFile(r);
  if (!page.ok) return { ok: false, status: page.missing ? 404 : 409, reason: page.reason };
  const batch = validate(calls, new Map(pageCalls(page.page).map((c) => [c.key, c.question])));
  if (typeof batch === 'string') return { ok: false, status: 400, reason: batch };
  const cur = readVerdictsFile(r.pageDir, night);
  if (!cur.ok) return { ok: false, status: 409, reason: `${cur.reason}; not overwriting it` };

  const at = now.toISOString();
  const byKey = new Map(batch.map((v) => [v.key, v]));
  const written = new Set<string>();
  const replaced: unknown[] = [];
  const next: unknown[] = [];
  for (const e of cur.raw) {
    const v = isObj(e) && typeof e.key === 'string' ? byKey.get(e.key) : undefined;
    if (!isObj(e) || !v) { next.push(e); continue; }
    const same = !written.has(v.key) && e.choice === v.choice && (e.note ?? '') === (v.note ?? '') && e.question === v.question;
    if (!same) replaced.push({ replacedAt: at, was: e });
    if (written.has(v.key)) continue;
    written.add(v.key);
    next.push(same ? e : { ...v });
  }
  for (const v of batch) if (!written.has(v.key)) next.push({ ...v });
  const doc = { ...(cur.doc ?? {}), schema: NIGHT_VERDICTS_SCHEMA, night, at, calls: next };
  try {
    appendHistory(path.join(r.pageDir, 'verdicts.history.jsonl'), replaced);
    await writeTextAtomic(path.join(r.pageDir, 'verdicts.json'), `${JSON.stringify(doc, null, 2)}\n`);
  } catch (e) {
    return { ok: false, status: 500, reason: `could not write verdicts.json: ${e instanceof Error ? e.message : 'write failed'}` };
  }
  const back = readVerdictsFile(r.pageDir, night);
  return back.ok && back.file ? { ok: true, file: back.file } : { ok: false, status: 500, reason: 'verdicts.json did not read back' };
}

/** One submit: the whole batch, merged into the night's verdicts.json. */
export function writeNightVerdicts(game: GameDef, night: string, calls: unknown, now = new Date(), deps: NightsDeps = {}): Promise<NightWriteResult> {
  return serialised(() => write(game, night, calls, now, deps));
}
