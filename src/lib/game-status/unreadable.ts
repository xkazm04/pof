/**
 * Server-only: everything stored for a game that can no longer be read, named, with what repairs it. The snapshot
 * carries it (`unreadable`), so the pages and the agent's `poof_status_get` say it.
 */
import type Database from 'better-sqlite3';
import { FloorStructureSchema, LoreSchema, SurveySchema, type Unreadable } from '@pof-std/contracts';
import { AssetMediaSchema } from './assetMedia';
import { cannotRead, logDamaged, namesOf, storedJson } from './damaged';
import { listCollections, listGameRecords } from './records';
import type { StoredProduction } from './productionRead';
import type { ProblemRow } from './statusDb';

/** The most entries a snapshot carries; a store damaged further says so in the log. */
const MAX = 100;

const AGAIN = 'Ask the agent to write it again.';

/** Parts of the production the owner reads as more than one thing. */
const MANY: ReadonlySet<string> = new Set(['acts', 'characters', 'metrics', 'achievements']);

export function productionUnreadable({ lost }: StoredProduction): Unreadable[] {
  if (lost === 'all') return [{ what: 'production', words: `The production stored for this game can no longer be read. ${AGAIN}`, repair: 'setProduction with acts, characters and inventory together' }];
  return lost.map((part) => ({
    what: 'production', id: part, repair: `setProduction ${part}`,
    words: `The ${part} stored for this game can no longer be read. Ask the agent to write ${MANY.has(part) ? 'them' : 'it'} again.`,
  }));
}

function records(db: Database.Database, gameId: string): Unreadable[] {
  return listCollections(db, gameId).flatMap((c): Unreadable[] => {
    const parts: Unreadable[] = c.partsUnreadable ? [{ what: 'collection-parts', id: c.id, name: c.label, words: `The list of parts of "${c.label}" can not be read. ${AGAIN}`, repair: 'setRecords with parts' }] : [];
    const bad = listGameRecords(db, gameId, c.id).filter((r) => r.unreadable);
    if (!bad.length) return parts;
    return [...parts, { what: 'record', id: c.id, name: namesOf(bad.map((r) => r.id), 20), words: `${c.label}: ${cannotRead('record', bad.map((r) => r.name))}`, repair: 'setRecords' }];
  });
}

const DOCS = [
  { what: 'lore', table: 'gs_lore', schema: LoreSchema, words: 'The lore', op: 'setLore' },
  { what: 'survey', table: 'gs_survey', schema: SurveySchema, words: 'The map captures', op: 'setSurvey' },
  { what: 'structure', table: 'gs_floor_structure', schema: FloorStructureSchema, words: 'The plan structure', op: 'setStructure' },
] as const;

function documents(db: Database.Database, gameId: string): Unreadable[] {
  return DOCS.flatMap(({ what, table, schema, words, op }): Unreadable[] => {
    const row = db.prepare(`SELECT body_json FROM ${table} WHERE game_id = ?`).get(gameId) as { body_json: string } | undefined;
    if (!row) return [];
    const json = storedJson(row.body_json);
    if (json.ok && schema.safeParse(json.value).success) return [];
    logDamaged(gameId, 'document', what, row.body_json);
    return [{ what, words: `${words} stored for this game can not be read. ${AGAIN}`, repair: op }];
  });
}

function media(db: Database.Database, gameId: string): Unreadable[] {
  const rows = db.prepare('SELECT id, name, media_json FROM gs_assets WHERE game_id = ? AND media_json IS NOT NULL').all(gameId) as { id: string; name: string; media_json: string }[];
  return rows.flatMap((r): Unreadable[] => {
    const json = storedJson(r.media_json);
    if (json.ok && AssetMediaSchema.safeParse(json.value).success) return [];
    logDamaged(gameId, 'media facts of the file', r.id, r.media_json);
    return [{ what: 'media', id: r.id, name: r.name, words: `What was recorded about the file "${r.name}" can not be read. ${AGAIN}`, repair: 'importAssets with media' }];
  });
}

/** `choices`: the problems whose stored choices did not parse (`storedAction`). */
function problemChoices(gameId: string, choices: readonly ProblemRow[]): Unreadable[] {
  return choices.map((p) => {
    logDamaged(gameId, 'choices of the problem', p.id, p.action_json);
    return { what: 'problem-choices', id: p.id, name: p.title, words: `The choices of the problem "${p.title}" can not be read. Ask the agent to open it again with its choices.`, repair: 'fixProblem, then openProblem with a new id' };
  });
}

export function unreadableOf(db: Database.Database, gameId: string, read: { production: StoredProduction; badChoices: readonly ProblemRow[]; other: readonly Unreadable[] }): Unreadable[] | undefined {
  const all = [...productionUnreadable(read.production), ...records(db, gameId), ...read.other, ...problemChoices(gameId, read.badChoices), ...documents(db, gameId), ...media(db, gameId)];
  return all.length ? all.slice(0, MAX) : undefined;
}
