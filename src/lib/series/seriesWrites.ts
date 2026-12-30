import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { RecordId } from '@/lib/game-status/recordShape';
import { publishStatusChanged } from '@/lib/game-status/events';
import { storedJson } from '@/lib/game-status/damaged';
import { appendHistory, byOf, openProblem, refuse, run, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';
import { CanonEntrySchema, type CanonEntry } from '@/lib/series/canonShape';
import { holdsIn } from '@/lib/series/carry';
import { ensureSeriesTables, canonFromRow, canonRows, getSeries, getSeriesDb, listCanon, seriesForGame } from '@/lib/series/seriesDb';
import { SeriesId, SeriesSchema, type Series } from '@/lib/series/seriesShape';
import { Reason, StandInputSchema } from '@/lib/series/standShape';

const MAX_CANON = 5000;
const By = z.string().optional();
const SetSeries = z.strictObject({
  series: z.strictObject({ ...SeriesSchema.shape, id: z.string().optional() }),
  by: By,
});
const SetCanon = z.strictObject({ entries: z.array(CanonEntrySchema).min(1).max(200), by: By });
const RemoveCanon = z.strictObject({ ids: z.array(RecordId).min(1).max(MAX_CANON), reason: Reason, by: By });
const Carry = z.strictObject({ stands: z.array(StandInputSchema).min(1).max(200), by: By });
export interface SeriesWriteOpts extends WriteOpts { owner?: boolean }

function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) refuse(parsed.error.issues.map(({ path, message }) => `${path.map(String).join('.') || 'body'}: ${message}`).join('; '));
  return parsed.data;
}

function seriesWrite<T>(id: string, opts: SeriesWriteOpts, body: (db: Database.Database, at: string, notify: Set<string>) => T): WriteResult<T> {
  if (!SeriesId.safeParse(id).success) return { ok: false, error: 'Invalid series id', status: 400 };
  const db = opts.db ?? getSeriesDb();
  ensureSeriesTables(db);
  const notify = new Set<string>();
  const now = opts.now ?? new Date();
  const nested = db.inTransaction;
  // The shared transaction helper validates a game slug. Use a valid internal slug and publish the affected games ourselves.
  const result = run('series', { ...opts, db, now }, (db, at) => ({ changed: false, value: body(db, at, notify) }), true);
  if (result.ok && !nested) for (const game of notify) publishStatusChanged(game, now.toISOString());
  return result;
}

const orderOf = (series: Series) => new Map(series.parts.map(({ game }, index) => [game, index]));

function validateEntry(entry: CanonEntry, order: ReadonlyMap<string, number>, status: 400 | 409 = 400) {
  const since = order.get(entry.since);
  const until = entry.until === undefined ? undefined : order.get(entry.until);
  if (!order.has(entry.from.game) || since === undefined || (entry.until !== undefined && (until === undefined || until < since))) {
    refuse(`Canon "${entry.id}" needs a source and an ordered since/until range within the series.`, status);
  }
}

function neededSeries(db: Database.Database, id: string): Series {
  return getSeries(db, id) ?? refuse('Unknown series', 404);
}

export function setSeries(id: string, input: unknown, opts: SeriesWriteOpts = {}): WriteResult<Series> {
  return seriesWrite(id, opts, (db, at, notify) => {
    const { series: fields, by } = parse(SetSeries, input);
    const series = parse(SeriesSchema, { ...fields, id });
    const who = byOf(by ?? (opts.owner ? 'you' : undefined));
    const previous = getSeries(db, id);
    if (JSON.stringify(previous) === JSON.stringify(series)) return series;
    const order = orderOf(series);
    for (const { game } of series.parts) {
      const other = seriesForGame(db, game);
      if (other && other.id !== id) refuse(`Game "${game}" already belongs to series "${other.id}".`, 409);
    }
    for (const entry of listCanon(db, id)) validateEntry(entry, order, 409);
    // Rules have their own store and may not have been written yet.
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gs_series_rules'").get()) {
      const rules = db.prepare('SELECT id, since FROM gs_series_rules WHERE series_id = ?').all(id) as { id: string; since: string }[];
      for (const rule of rules) if (!order.has(rule.since)) refuse(`Series rule "${rule.id}" starts in part "${rule.since}".`, 409);
    }
    db.prepare(`INSERT INTO gs_series (id, title, about, by, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, about = excluded.about, by = excluded.by, updated_at = excluded.updated_at`)
      .run(id, series.title, series.about ?? null, who, at);
    db.prepare('DELETE FROM gs_series_parts WHERE series_id = ?').run(id);
    const add = db.prepare('INSERT INTO gs_series_parts (series_id, game_id, seq, label, place) VALUES (?, ?, ?, ?, ?)');
    series.parts.forEach(({ game, place, label }, seq) => {
      add.run(id, game, seq, label, place);
      notify.add(game);
    });
    for (const { game } of previous?.parts ?? []) {
      notify.add(game);
      if (!order.has(game)) db.prepare('DELETE FROM gs_carry WHERE series_id = ? AND game_id = ?').run(id, game);
    }
    return series;
  });
}

function unique(ids: readonly string[], field: string) {
  if (new Set(ids).size !== ids.length) refuse(`${field} contains a repeated id`);
}

function note(db: Database.Database, at: string, notify: Set<string>, game: string, who: string,
  kind: 'canon-set' | 'canon-removed' | 'canon-carried', what: string, from?: string, to?: string) {
  appendHistory(db, game, at, { who, kind, what, from, to });
  notify.add(game);
}

function fixedQuestion(db: Database.Database, at: string, notify: Set<string>, series: string, entry: CanonEntry,
  who: string, proposal: string, proposalKey = proposal): string {
  const game = entry.from.game;
  const id = 'canon-' + createHash('sha256').update(JSON.stringify([series, entry, proposalKey])).digest('hex').slice(0, 40);
  if (!db.prepare('SELECT 1 FROM gs_problems WHERE game_id = ? AND id = ?').get(game, id)) {
    const asked = openProblem(game, {
      id, kind: 'canon', dimension: 'story.canon', severity: 'attention', owner: 'you', by: who,
      title: `Should fixed canon "${entry.id}" change?`,
      detail: `Series "${series}" currently says: ${entry.says}\n${proposal}`,
      action: { who: 'you', what: 'Review the proposed change to the fixed canon.', needsHuman: true, choices: [] },
    }, { db, now: new Date(at) });
    if (!asked.ok) refuse(asked.error, asked.status);
    notify.add(game);
  }
  return `Canon "${entry.id}" is fixed. The owner has a question in the Hall of "${game}".`;
}

function finish<T>(result: WriteResult<T | { conflict: string }>): WriteResult<T> {
  if (!result.ok) return result;
  if (result.data && typeof result.data === 'object' && 'conflict' in result.data) {
    return { ok: false, status: 409, error: result.data.conflict };
  }
  return { ok: true, data: result.data };
}

export function setCanon(id: string, input: unknown, opts: SeriesWriteOpts = {}): WriteResult<{ added: number; updated: number; unchanged: number; total: number }> {
  return finish<{ added: number; updated: number; unchanged: number; total: number }>(seriesWrite(id, opts, (db, at, notify) => {
    const series = neededSeries(db, id);
    const { entries, by } = parse(SetCanon, input);
    const who = byOf(by ?? (opts.owner ? 'you' : undefined));
    unique(entries.map((entry) => entry.id), 'entries');
    const order = orderOf(series);
    for (const entry of entries) validateEntry(entry, order);
    const rows = canonRows(db, id);
    const previous = new Map(rows.map((row) => [row.id, row]));
    const added = entries.filter((entry) => !previous.has(entry.id) || previous.get(entry.id)?.removed_at).length;
    const total = rows.filter((row) => !row.removed_at).length + added;
    if (total > MAX_CANON) refuse(`A series can have at most ${MAX_CANON} canon entries.`);
    const changed = entries.flatMap((entry) => {
      const row = previous.get(entry.id);
      const body = JSON.stringify(entry);
      return row && !row.removed_at && row.body_json === body ? [] : [{ entry, row, body }];
    });
    if (!opts.owner) {
      const conflicts = changed.flatMap(({ row, body, entry }) => {
        const old = row && canonFromRow(id, row);
        return old?.weight === 'fixed'
          ? [fixedQuestion(db, at, notify, id, old, who, `Proposed replacement: ${entry.says}`, body)]
          : [];
      });
      if (conflicts.length) return { conflict: conflicts.join(' ') };
    }
    let seq = rows.at(-1)?.seq ?? 0;
    const save = db.prepare(`INSERT INTO gs_canon (series_id, id, seq, body_json, by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(series_id, id) DO UPDATE SET body_json = excluded.body_json, by = excluded.by,
      updated_at = excluded.updated_at, removed_at = NULL, removed_why = NULL`);
    for (const { entry, row, body } of changed) {
      save.run(id, entry.id, row?.seq ?? ++seq, body, who, at);
      note(db, at, notify, entry.from.game, who, 'canon-set', `Series "${id}" canon "${entry.id}": ${entry.says}`, row?.body_json, body);
    }
    if (changed.length) for (const { game } of series.parts) notify.add(game);
    return { added, updated: changed.length - added, unchanged: entries.length - changed.length, total };
  }));
}

export function removeCanon(id: string, input: unknown, opts: SeriesWriteOpts = {}): WriteResult<{ removed: number; total: number }> {
  return finish<{ removed: number; total: number }>(seriesWrite(id, opts, (db, at, notify) => {
    const series = neededSeries(db, id);
    const { ids, reason, by } = parse(RemoveCanon, input);
    const who = byOf(by ?? (opts.owner ? 'you' : undefined));
    unique(ids, 'ids');
    const rows = canonRows(db, id);
    const previous = new Map(rows.map((row) => [row.id, row]));
    const selected = ids.flatMap((entryId) => {
      const row = previous.get(entryId) ?? refuse(`No canon named "${entryId}".`, 404);
      return row.removed_at ? [] : [row];
    });
    if (!opts.owner) {
      const conflicts = selected.flatMap((row) => {
        const entry = canonFromRow(id, row);
        return entry?.weight === 'fixed' ? [fixedQuestion(db, at, notify, id, entry, who, `Proposed removal: ${reason.slice(0, 3000)}`)] : [];
      });
      if (conflicts.length) return { conflict: conflicts.join(' ') };
    }
    const remove = db.prepare('UPDATE gs_canon SET removed_at = ?, removed_why = ?, by = ?, updated_at = ? WHERE series_id = ? AND id = ?');
    const deleteStands = db.prepare('DELETE FROM gs_carry WHERE series_id = ? AND entry = ?');
    for (const row of selected) {
      remove.run(at, reason, who, at, id, row.id);
      deleteStands.run(id, row.id);
      const entry = canonFromRow(id, row);
      note(db, at, notify, entry?.from.game ?? series.parts[0].game, who, 'canon-removed',
        `Removed series "${id}" canon "${row.id}": ${reason}`, row.body_json);
    }
    if (selected.length) for (const { game } of series.parts) notify.add(game);
    return { removed: selected.length, total: rows.filter((row) => !row.removed_at).length - selected.length };
  }));
}

export function carry(id: string, input: unknown, opts: SeriesWriteOpts = {}): WriteResult<{ written: number; unchanged: number }> {
  return finish<{ written: number; unchanged: number }>(seriesWrite(id, opts, (db, at, notify) => {
    const series = neededSeries(db, id);
    const { stands, by } = parse(Carry, input);
    const who = byOf(by ?? (opts.owner ? 'you' : undefined));
    const order = orderOf(series);
    const canon = new Map(listCanon(db, id).map((entry) => [entry.id, entry]));
    unique(stands.map(({ entry, game }) => `${game}/${entry}`), 'stands');
    const read = db.prepare('SELECT body_json FROM gs_carry WHERE series_id = ? AND entry = ? AND game_id = ?');
    const changed = stands.flatMap(({ entry: entryId, game, ...input }) => {
      const entry = canon.get(entryId) ?? refuse(`No canon named "${entryId}".`, 404);
      const index = order.get(game);
      if (index === undefined) refuse(`Game "${game}" is not a part of this series.`, 400);
      if (!holdsIn(entry, game, index, order) || series.parts[index].place === 'other') {
        refuse(`Canon "${entryId}" does not apply to "${game}".`, 409);
      }
      const outcomes = input.outcomes && Object.fromEntries(Object.entries(input.outcomes).sort(([a], [b]) => a.localeCompare(b)));
      if (outcomes && Object.keys(outcomes).some((outcome) => !entry.outcomes?.some(({ id }) => id === outcome))) {
        refuse(`Unknown outcome for canon "${entryId}".`);
      }
      const body = JSON.stringify({ ...input, ...(outcomes ? { outcomes } : {}) });
      const previous = (read.get(id, entryId, game) as { body_json: string } | undefined)?.body_json;
      return previous === body ? [] : [{ entry, game, body, previous, ...input }];
    });
    if (!opts.owner) {
      const conflicts = changed.flatMap(({ entry, game, state, says, why, previous, body }) => {
        if (entry.weight !== 'fixed') return [];
        const old = storedJson(previous);
        const replacingChange = old.ok && typeof old.value === 'object' && old.value !== null
          && 'state' in old.value && old.value.state === 'changed';
        if (state !== 'changed' && !replacingChange) return [];
        const proposal = state === 'changed'
          ? `In "${game}": ${says}. Reason: ${why?.slice(0, 2000)}`
          : `In "${game}": replace the owner's change with "${state}".`;
        return [fixedQuestion(db, at, notify, id, entry, who, proposal, JSON.stringify([game, previous, body]))];
      });
      if (conflicts.length) return { conflict: conflicts.join(' ') };
    }
    const save = db.prepare(`INSERT INTO gs_carry (series_id, entry, game_id, body_json, by, at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(series_id, entry, game_id) DO UPDATE SET body_json = excluded.body_json, by = excluded.by, at = excluded.at`);
    for (const { entry, game, body, previous, state } of changed) {
      save.run(id, entry.id, game, body, who, at);
      note(db, at, notify, game, who, 'canon-carried', `Series "${id}" canon "${entry.id}": ${state}`, previous, body);
    }
    if (changed.length) for (const { game } of series.parts) notify.add(game);
    return { written: changed.length, unchanged: stands.length - changed.length };
  }));
}
