/**
 * Server-only: the agent's three Floor Plan v2 writes (`POST .../status/write`, port plan section 4 and owner decisions
 * 3 and 5). Each payload is the `@pof-std/contracts` format named in `FLOOR_WRITE_OPS`; each write replaces the game's
 * whole document. Same rules as `writes.ts`: validated first, ONE transaction, one append-only `gs_history` line,
 * `status.changed` after the commit; writing the same document again changes nothing and appends no history. A refusal
 * changes nothing.
 *
 *  - `setStructure` (`pof.floor-structure/1`): the area structure of the plan (groups, areas, lots, sizes, symbols,
 *    honesty states) replacing Poof's derived default. `reason` is required: why the agent overrides it. `{ clear: true,
 *    reason }` drops the override and the plan returns to the derived default.
 *  - `setLore` (`pof.lore/1`): the story world's coverage, the agent's recipe output (`derivations/lore`).
 *  - `setSurvey` (`pof.survey/1`): the zone and arena map captures; every `file` must exist in the game root or in
 *    `~/.pof/games/<id>/` (the readers try both, game root first).
 *
 * History kinds: the contract's `HistoryKindSchema` has no floor kinds yet, so a structure line is `view-set` (how the
 * plan is drawn) and a lore or survey line is `production-set` (what the game is made of); the `what` names the op.
 * No inbox item: the inbox carries the owner's clicks to the agent, and these are the agent's own writes.
 */
import type Database from 'better-sqlite3';
import { LoreSchema, SurveySchema, FloorStructureSchema, runParse, type HistoryKind } from '@pof-std/contracts';
import { resolveGameFile } from '@/lib/floor/read/places';
import { appendHistory, byOf, issuesText, refuse, run, touchMeta, type WriteOpts, type WriteResult } from './writes';
import type { FloorDocRow } from './statusDb';

export const FLOOR_DOC_TABLES = { structure: 'gs_floor_structure', lore: 'gs_lore', survey: 'gs_survey' } as const;
export type FloorDoc = keyof typeof FLOOR_DOC_TABLES;

export interface FloorWriteResult { changed: boolean; cleared?: boolean; historyId?: number }

type Body = Record<string, unknown>;

function readDoc(db: Database.Database, doc: FloorDoc, gameId: string): FloorDocRow | undefined {
  return db.prepare(`SELECT * FROM ${FLOOR_DOC_TABLES[doc]} WHERE game_id = ?`).get(gameId) as FloorDocRow | undefined;
}

function storeDoc(db: Database.Database, doc: FloorDoc, gameId: string, json: string, who: string, at: string): void {
  db.prepare(`INSERT INTO ${FLOOR_DOC_TABLES[doc]} (game_id, body_json, by, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(game_id) DO UPDATE SET body_json = excluded.body_json, by = excluded.by, updated_at = excluded.updated_at`).run(gameId, json, who, at);
  touchMeta(db, gameId, at);
}

/** Store a validated document; no-op (no history) when the same document by the same writer is already stored. */
function writeDoc(
  db: Database.Database, doc: FloorDoc, gameId: string, value: unknown, who: string, at: string,
  line: { kind: HistoryKind; what: string },
): { value: FloorWriteResult; changed: boolean } {
  const json = JSON.stringify(value);
  const old = readDoc(db, doc, gameId);
  if (old && old.body_json === json && old.by === who) return { value: { changed: false }, changed: false };
  storeDoc(db, doc, gameId, json, who, at);
  const historyId = appendHistory(db, gameId, at, { who, kind: line.kind, what: line.what });
  return { value: { changed: true, historyId }, changed: true };
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ------------------------------------------------------------ setStructure */

export function setStructure(gameId: string, input: Body, opts: WriteOpts = {}): WriteResult<FloorWriteResult> {
  return run<FloorWriteResult>(gameId, opts, (db, at) => {
    if (!input || typeof input !== 'object') refuse('body must be an object');
    const who = byOf(input.by);
    if (input.clear === true) {
      const reason = typeof input.reason === 'string' && input.reason.trim() ? input.reason.trim().slice(0, 400) : refuse('reason is required: why the plan returns to the derived structure');
      const old = readDoc(db, 'structure', gameId);
      if (!old) return { value: { changed: false, cleared: true }, changed: false };
      db.prepare('DELETE FROM gs_floor_structure WHERE game_id = ?').run(gameId);
      touchMeta(db, gameId, at);
      const historyId = appendHistory(db, gameId, at, { who, kind: 'view-set', what: `Floor structure cleared: back to the derived default (${reason})` });
      return { value: { changed: true, cleared: true, historyId }, changed: true };
    }
    const body: Body = { ...input };
    delete body.clear;
    body.by = who;
    const parsed = runParse(FloorStructureSchema, body);
    if (!parsed.ok) return refuse(issuesText('', parsed.issues));
    const s = parsed.value;
    return writeDoc(db, 'structure', gameId, s, who, at, {
      kind: 'view-set',
      what: `Floor structure set: ${plural(s.groups.length, 'group')}, ${plural(s.areas.length, 'area')} (${s.reason})`,
    });
  });
}

/* ------------------------------------------------------------ setLore */

export function setLore(gameId: string, input: Body, opts: WriteOpts = {}): WriteResult<FloorWriteResult> {
  return run<FloorWriteResult>(gameId, opts, (db, at) => {
    if (!input || typeof input !== 'object') refuse('body must be an object');
    const who = byOf(input.by);
    const body: Body = { ...input };
    delete body.by;
    const parsed = runParse(LoreSchema, body);
    if (!parsed.ok) return refuse(issuesText('', parsed.issues));
    const lore = parsed.value;
    if (lore.game !== undefined && lore.game !== gameId) refuse(`game is "${lore.game}" but the door names ${gameId}`);
    const c = lore.counts;
    return writeDoc(db, 'lore', gameId, lore, who, at, {
      kind: 'production-set',
      what: `Lore set: ${plural(c.characters.total, 'character')}, ${plural(c.places.total, 'place')}, ${plural(c.timeline.total, 'event')}, ${plural(c.gaps.total, 'gap')}`,
    });
  });
}

/* ------------------------------------------------------------ setSurvey */

export interface SurveyWriteOpts extends WriteOpts {
  /** Default: the game root and `~/.pof/games/<id>/` (`resolveGameFile`). Tests point it at a temp folder. */
  fileExists?: (gameId: string, rel: string) => boolean;
}

export function setSurvey(gameId: string, input: Body, opts: SurveyWriteOpts = {}): WriteResult<FloorWriteResult> {
  return run<FloorWriteResult>(gameId, opts, (db, at) => {
    if (!input || typeof input !== 'object') refuse('body must be an object');
    const who = byOf(input.by);
    const body: Body = { ...input, by: who };
    const parsed = runParse(SurveySchema, body);
    if (!parsed.ok) return refuse(issuesText('', parsed.issues));
    const survey = parsed.value;
    const exists = opts.fileExists ?? ((g: string, rel: string) => resolveGameFile(g, rel).ok);
    const missing = [...new Set(survey.items.map((i) => i.file))].filter((f) => !exists(gameId, f));
    if (missing.length) {
      refuse(`survey file${missing.length === 1 ? '' : 's'} not found in the game root or ~/.pof/games/${gameId}/: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ` (+${missing.length - 8} more)` : ''}`);
    }
    const rows = new Set(survey.items.map((i) => i.l1)).size;
    return writeDoc(db, 'survey', gameId, survey, who, at, {
      kind: 'production-set',
      what: `Survey set: ${plural(survey.items.length, 'capture')} over ${plural(rows, 'map row')}`,
    });
  });
}

/** The stored row of one floor document, or undefined (readers parse `body_json` through the contract). */
export function floorDocRow(db: Database.Database, doc: FloorDoc, gameId: string): FloorDocRow | undefined {
  return readDoc(db, doc, gameId);
}
