/**
 * Server-only (fs): records the owner's keep/drop verdicts for one art round in `<round>/verdicts.json`
 * (spark game-cockpit, 2026-12-13).
 *
 *  - Validated against the round: every id must be an image the round holds (`ArtImage.id`), every verdict
 *    `keep`|`drop`, every comment at most `ART_COMMENT_MAX` characters, no id twice. Anything wrong refuses the batch.
 *  - Additive: an existing entry keeps every field it had (unknown ones included) and gets the new `verdict` and
 *    `comment`; entries for images not in the batch are untouched; a new image gets `{ id, round, image, verdict,
 *    comment }` (`round` = the folder name, `track` omitted). A changed entry's old value goes to
 *    `verdicts.history.jsonl`.
 *  - Never repairs: a verdicts.json that exists but is not an array is refused (409). Atomic and serialised.
 */
import path from 'node:path';
import { appendHistory, serialised, writeTextAtomic } from '@/lib/games/atomicJson';
import type { GameDef } from '@/lib/games/types';
import { artRootFor, isRoundName } from './artConfig';
import { ART_COMMENT_MAX, ART_VERDICTS, type ArtRound, type ArtVerdict } from './artTypes';
import { readArtRound, readRoundVerdicts, type ReadArtDeps } from './readArtRounds';

export type ArtWriteResult = { ok: true; round: ArtRound } | { ok: false; status: 400 | 404 | 409 | 500; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

interface Item { id: string; verdict: ArtVerdict; comment: string }

function validate(verdicts: unknown, known: ReadonlySet<string>): Item[] | string {
  if (!Array.isArray(verdicts) || verdicts.length === 0) return 'verdicts must be a non-empty list';
  const out: Item[] = [];
  for (const [i, v] of verdicts.entries()) {
    if (!isObj(v) || typeof v.id !== 'string') return `verdicts[${i}] has no id`;
    if (!known.has(v.id)) return `${v.id} is not an image of this round`;
    if (out.some((x) => x.id === v.id)) return `${v.id} appears twice in the batch`;
    if (!(ART_VERDICTS as readonly unknown[]).includes(v.verdict)) return `${v.id}: verdict must be one of ${ART_VERDICTS.join(', ')}`;
    if (v.comment !== undefined && typeof v.comment !== 'string') return `${v.id}: comment must be text`;
    const comment = (v.comment ?? '').trim();
    if (comment.length > ART_COMMENT_MAX) return `${v.id}: comment is longer than ${ART_COMMENT_MAX} characters`;
    out.push({ id: v.id, verdict: v.verdict as ArtVerdict, comment });
  }
  return out;
}

async function write(game: GameDef, round: string, verdicts: unknown, now: Date, deps: ReadArtDeps): Promise<ArtWriteResult> {
  if (!isRoundName(round)) return { ok: false, status: 400, reason: 'round must be a folder name ([A-Za-z0-9._-], no ..)' };
  const root = artRootFor(game, deps);
  const view = readArtRound(game, round, deps);
  if (!root || !view) return { ok: false, status: 404, reason: `no art round ${round}` };
  const batch = validate(verdicts, new Set(view.images.map((i) => i.id)));
  if (typeof batch === 'string') return { ok: false, status: 400, reason: batch };
  const dir = path.join(root, round);
  const cur = readRoundVerdicts(dir);
  if (!cur.ok) return { ok: false, status: 409, reason: `${cur.reason}; not overwriting it` };

  const at = now.toISOString();
  const next: unknown[] = [...cur.raw];
  const history: unknown[] = [];
  for (const item of batch) {
    const i = next.findIndex((e) => isObj(e) && e.id === item.id);
    if (i >= 0) {
      const was = next[i] as Record<string, unknown>;
      if (was.verdict === item.verdict && (was.comment ?? '') === item.comment) continue;
      history.push({ replacedAt: at, was });
      next[i] = { ...was, verdict: item.verdict, comment: item.comment };
    } else {
      const image = view.images.find((x) => x.id === item.id)?.image ?? item.id;
      next.push({ id: item.id, round, image, verdict: item.verdict, comment: item.comment });
    }
  }
  try {
    appendHistory(path.join(dir, 'verdicts.history.jsonl'), history);
    await writeTextAtomic(path.join(dir, 'verdicts.json'), `${JSON.stringify(next, null, 1)}\n`);
  } catch (e) {
    return { ok: false, status: 500, reason: `could not write verdicts.json: ${e instanceof Error ? e.message : 'write failed'}` };
  }
  const back = readArtRound(game, round, { ...deps, now: () => now });
  return back ? { ok: true, round: back } : { ok: false, status: 500, reason: 'the round did not read back' };
}

/** One submit: the whole batch for one round. */
export function writeArtVerdicts(game: GameDef, round: string, verdicts: unknown, now = new Date(), deps: ReadArtDeps = {}): Promise<ArtWriteResult> {
  return serialised(() => write(game, round, verdicts, now, deps));
}
