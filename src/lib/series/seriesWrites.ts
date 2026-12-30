import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { RecordId } from '@/lib/game-status/recordShape';
import { publishSeriesStatusChanged } from '@/lib/game-status/events';
import { storedJson } from '@/lib/game-status/damaged';
import { appendHistory, byOf, fixProblem, openProblem, refuse, run, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';
import { CanonEntrySchema, type CanonEntry } from '@/lib/series/canonShape';
import { holdsIn } from '@/lib/series/carry';
import { ensureSeriesTables, canonFromRow, canonRows, getSeries, getSeriesDb, listCanon, listStands, proposalFromRow, seriesForGame } from '@/lib/series/seriesDb';
import { readProofNodes } from '@/lib/series/seriesRead';
import { SeriesId, SeriesSchema, type Series } from '@/lib/series/seriesShape';
import { Reason, StandInputSchema } from '@/lib/series/standShape';
import { seriesHref, type CanonProposal, type CanonProposalChange } from '@/lib/series/wire';

const MAX_CANON = 5000;
const By = z.string().optional();
const SetSeries = z.strictObject({
  series: z.strictObject({ ...SeriesSchema.shape, id: z.string().optional() }),
  by: By,
});
const SetCanon = z.strictObject({ entries: z.array(CanonEntrySchema).min(1).max(200), by: By });
const RemoveCanon = z.strictObject({ ids: z.array(RecordId).min(1).max(MAX_CANON), reason: Reason, by: By });
const Carry = z.strictObject({ stands: z.array(StandInputSchema).min(1).max(200), by: By });
const Decision = z.strictObject({ proposalId: RecordId, by: By });
export interface SeriesWriteOpts extends WriteOpts {
  owner?: boolean;
}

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
  const result = run('series', { ...opts, db, now }, (db, at) => ({ changed: false, value: body(db, at, notify) }));
  if (result.ok && !nested && notify.size) publishSeriesStatusChanged(id, [...notify], now.toISOString());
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

const topology = (series: Series) => series.parts.map(({ game, place }) => ({ game, place }));

function revise(db: Database.Database, id: string, ...subjects: string[]) {
  const write = db.prepare(`INSERT INTO gs_series_revisions VALUES (?, ?, 1)
    ON CONFLICT(series_id, subject) DO UPDATE SET revision = revision + 1`);
  for (const subject of ['content', ...subjects]) write.run(id, subject);
}

function proposalRevision(db: Database.Database, id: string, { kind, proposed }: CanonProposalChange): string {
  const subjects = kind === 'setSeries' ? ['content']
    : 'entry' in proposed ? ['topology', `canon/${proposed.entry}`, `stand/${proposed.game}/${proposed.entry}`]
    : ['topology', `canon/${proposed.id}`];
  const read = db.prepare('SELECT revision FROM gs_series_revisions WHERE series_id = ? AND subject = ?').pluck();
  return subjects.map((subject) => read.get(id, subject) ?? 0).join('.');
}

function protectedMembership(db: Database.Database, previous: Series, next: Series, canon: CanonEntry[]): boolean {
  const before = topology(previous);
  const after = topology(next);
  if (JSON.stringify(before) === JSON.stringify(after.slice(0, before.length))) return false;
  const partsFor = (series: Series, entry: CanonEntry) => {
    const order = orderOf(series);
    return topology(series).filter(({ game, place }, i) => game === entry.from.game || game === entry.since || game === entry.until
      || (place !== 'other' && holdsIn(entry, game, i, order, series.parts)));
  };
  const protectedEntries = new Set(listStands(db, previous.id).filter(({ confirmed }) => confirmed).map(({ entry }) => entry));
  return canon.some((entry) => (entry.weight === 'fixed' || protectedEntries.has(entry.id))
    && JSON.stringify(partsFor(previous, entry)) !== JSON.stringify(partsFor(next, entry)));
}

export function setSeries(id: string, input: unknown, opts: SeriesWriteOpts = {}): WriteResult<Series> {
  return finish<Series>(seriesWrite(id, opts, (db, at, notify) => {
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
    const canon = listCanon(db, id);
    // What could not be saved is refused before anybody is asked: the owner's yes would only meet the same refusal.
    for (const entry of canon) validateEntry(entry, order, 409);
    // Rules have their own store and may not have been written yet.
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gs_series_rules'").get()) {
      const rules = db.prepare('SELECT id, since FROM gs_series_rules WHERE series_id = ?').all(id) as { id: string; since: string }[];
      for (const rule of rules) if (!order.has(rule.since)) refuse(`Series rule "${rule.id}" starts in part "${rule.since}".`, 409);
    }
    if (!opts.owner && previous && protectedMembership(db, previous, series, canon)) {
      const hallGame = previous.parts[0].game;
      askProposal(db, at, notify, id, hallGame, who,
        { kind: 'setSeries', current: previous, proposed: series }, 'Should the membership of this series change?');
      return { conflict: `Changing these parts affects fixed canon or an owner's stand. See the question in "${hallGame}".` };
    }
    db.prepare(`INSERT INTO gs_series (id, title, about, by, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, about = excluded.about, by = excluded.by, updated_at = excluded.updated_at`)
      .run(id, series.title, series.about ?? null, who, at);
    revise(db, id, ...(JSON.stringify(previous && topology(previous)) === JSON.stringify(topology(series)) ? [] : ['topology']));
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
  }));
}

function unique(ids: readonly string[], field: string) {
  if (new Set(ids).size !== ids.length) refuse(`${field} contains a repeated id`);
}

function note(db: Database.Database, at: string, notify: Set<string>, game: string, who: string,
  kind: 'canon-set' | 'canon-removed' | 'canon-carried', what: string, from?: string, to?: string) {
  appendHistory(db, game, at, { who, kind, what, from, to });
  notify.add(game);
}

function askProposal(db: Database.Database, at: string, notify: Set<string>, series: string, game: string,
  who: string, fields: CanonProposalChange, title: string): string {
  const baseRevision = proposalRevision(db, series, fields);
  const fingerprint = createHash('sha256').update(JSON.stringify([fields.kind, fields.proposed, baseRevision])).digest('hex');
  const waiting = db.prepare('SELECT id FROM gs_canon_proposals WHERE series_id = ? AND fingerprint = ? AND decision IS NULL')
    .pluck().get(series, fingerprint) as string | undefined;
  if (waiting) return waiting;
  const id = 'canon-' + randomUUID();
  const proposal: CanonProposal = { id, ...fields, baseRevision };
  db.prepare('INSERT INTO gs_canon_proposals (series_id, id, game_id, fingerprint, body_json) VALUES (?, ?, ?, ?, ?)')
    .run(series, id, game, fingerprint, JSON.stringify(proposal));
  const asked = openProblem(game, {
    id, kind: 'canon', dimension: 'story.canon', severity: 'attention', owner: 'you', by: who, title,
    detail: `Compare the current and proposed fields, then accept or decline on the [series page](${seriesHref(series)}).`,
    action: { who: 'you', what: title, needsHuman: true, choices: [] },
  }, { db, now: new Date(at) });
  if (!asked.ok) refuse(asked.error, asked.status);
  notify.add(game);
  return id;
}

function fixedConflict(game: string, entry: string): string {
  return `Canon "${entry}" is fixed. The owner has a question in the Hall of "${game}".`;
}

export function proposeCanon(id: string, input: unknown, opts: SeriesWriteOpts = {}): WriteResult<{ proposalIds: string[] }> {
  return seriesWrite(id, opts, (db, at, notify) => {
    const series = neededSeries(db, id);
    const { entries, by } = parse(SetCanon, input);
    const who = byOf(by ?? (opts.owner ? 'you' : undefined));
    unique(entries.map((entry) => entry.id), 'entries');
    const order = orderOf(series);
    const previous = new Map(listCanon(db, id).map((entry) => [entry.id, entry]));
    return { proposalIds: entries.map((entry) => {
      validateEntry(entry, order);
      const current = previous.get(entry.id) ?? null;
      return askProposal(db, at, notify, id, current?.from.game ?? entry.from.game, who,
        { kind: 'setCanon', current, proposed: entry }, `Should the series adopt canon "${entry.id}"?`);
    }) };
  });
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
      const conflicts = changed.flatMap(({ row, entry }) => {
        const old = row && !row.removed_at && canonFromRow(id, row);
        if (!old || old.weight !== 'fixed') return [];
        askProposal(db, at, notify, id, old.from.game, who, { kind: 'setCanon', current: old, proposed: entry },
          `Should fixed canon "${entry.id}" change?`);
        return [fixedConflict(old.from.game, entry.id)];
      });
      if (conflicts.length) return { conflict: conflicts.join(' ') };
    }
    let seq = rows.at(-1)?.seq ?? 0;
    const save = db.prepare(`INSERT INTO gs_canon (series_id, id, seq, body_json, by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(series_id, id) DO UPDATE SET body_json = excluded.body_json, by = excluded.by,
      updated_at = excluded.updated_at, removed_at = NULL, removed_why = NULL`);
    for (const { entry, row, body } of changed) {
      save.run(id, entry.id, row?.seq ?? ++seq, body, who, at);
      revise(db, id, `canon/${entry.id}`);
      // Old databases can contain stands on retired entries. A new entry with the same id starts clean.
      if (row?.removed_at) db.prepare('DELETE FROM gs_carry WHERE series_id = ? AND entry = ?').run(id, entry.id);
      const old = row && !row.removed_at && canonFromRow(id, row);
      if (entry.weight === 'fixed' && old && old.weight !== 'fixed') {
        for (const { by: author, at: _at, confirmed, ...stand } of listStands(db, id, [entry.id])) {
          if (stand.state !== 'changed' || confirmed) continue;
          const index = order.get(stand.game);
          if (index === undefined || series.parts[index].place === 'other' || !holdsIn(entry, stand.game, index, order, series.parts)) continue;
          askProposal(db, at, notify, id, entry.from.game, author, { kind: 'carry', current: stand, proposed: stand },
            `Should the change to fixed canon "${entry.id}" in "${stand.game}" be confirmed?`);
        }
      }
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
        if (entry?.weight !== 'fixed') return [];
        askProposal(db, at, notify, id, entry.from.game, who,
          { kind: 'removeCanon', current: entry, proposed: { id: entry.id, reason } }, `Should fixed canon "${entry.id}" be removed?`);
        return [fixedConflict(entry.from.game, entry.id)];
      });
      if (conflicts.length) return { conflict: conflicts.join(' ') };
    }
    const remove = db.prepare('UPDATE gs_canon SET removed_at = ?, removed_why = ?, by = ?, updated_at = ? WHERE series_id = ? AND id = ?');
    const deleteStands = db.prepare('DELETE FROM gs_carry WHERE series_id = ? AND entry = ?');
    for (const row of selected) {
      remove.run(at, reason, who, at, id, row.id);
      revise(db, id, `canon/${row.id}`);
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
    const read = db.prepare('SELECT body_json, confirmed FROM gs_carry WHERE series_id = ? AND entry = ? AND game_id = ?');
    const proofs = new Map<string, ReturnType<typeof readProofNodes>>();
    const changed = stands.flatMap(({ entry: entryId, game, ...input }) => {
      const entry = canon.get(entryId) ?? refuse(`No canon named "${entryId}".`, 404);
      const index = order.get(game);
      if (index === undefined) refuse(`Game "${game}" is not a part of this series.`, 400);
      if (!holdsIn(entry, game, index, order, series.parts) || series.parts[index].place === 'other') {
        refuse(`Canon "${entryId}" does not apply to "${game}".`, 409);
      }
      if (input.gives && series.parts[index].place !== 'side') refuse('Only a side part can set gives to true.');
      if (input.state === 'kept' && input.node) {
        let exists = proofs.get(game);
        if (!exists) proofs.set(game, exists = readProofNodes(db, game));
        const evidence = exists(input.node);
        if (evidence !== 'present') refuse(`The node "${input.node}" in "${game}" is ${evidence}.`);
      }
      const outcomes = input.outcomes && Object.fromEntries(Object.entries(input.outcomes).sort(([a], [b]) => a.localeCompare(b)));
      if (outcomes && Object.keys(outcomes).some((outcome) => !entry.outcomes?.some(({ id }) => id === outcome))) {
        refuse(`Unknown outcome for canon "${entryId}".`);
      }
      const stand = { ...input, ...(outcomes ? { outcomes } : {}) };
      const body = JSON.stringify(stand);
      const previous = read.get(id, entryId, game) as { body_json: string; confirmed: number } | undefined;
      const needsConfirmation = !previous?.confirmed && (opts.owner || (entry.weight === 'fixed' && input.state === 'changed'));
      return previous?.body_json === body && !needsConfirmation
        ? [] : [{ entry, game, body, previous, input: stand }];
    });
    if (!opts.owner) {
      const conflicts = changed.flatMap(({ entry, game, input, previous }) => {
        const old = storedJson(previous?.body_json);
        const current = old.ok && typeof old.value === 'object' && old.value !== null
          ? StandInputSchema.safeParse({ ...old.value, entry: entry.id, game }).data ?? null : null;
        const fixedChange = entry.weight === 'fixed' && (input.state === 'changed' || current?.state === 'changed');
        if (!previous?.confirmed && !fixedChange) return [];
        askProposal(db, at, notify, id, entry.from.game, who,
          { kind: 'carry', current, proposed: { entry: entry.id, game, ...input } },
          `Should the stand on canon "${entry.id}" in "${game}" change?`);
        return [entry.weight === 'fixed' ? fixedConflict(entry.from.game, entry.id)
          : `The owner confirmed the stand on canon "${entry.id}" in "${game}". See the question in "${entry.from.game}".`];
      });
      if (conflicts.length) return { conflict: conflicts.join(' ') };
    }
    const save = db.prepare(`INSERT INTO gs_carry (series_id, entry, game_id, body_json, by, at, confirmed) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(series_id, entry, game_id) DO UPDATE SET body_json = excluded.body_json, by = excluded.by,
      at = excluded.at, confirmed = excluded.confirmed`);
    for (const { entry, game, body, previous, input } of changed) {
      save.run(id, entry.id, game, body, who, at, opts.owner ? 1 : 0);
      revise(db, id, `stand/${game}/${entry.id}`);
      note(db, at, notify, game, who, 'canon-carried', `Series "${id}" canon "${entry.id}": ${input.state}`, previous?.body_json, body);
    }
    if (changed.length) for (const { game } of series.parts) notify.add(game);
    return { written: changed.length, unchanged: stands.length - changed.length };
  }));
}

function decideCanon(id: string, input: unknown, opts: SeriesWriteOpts, decision: 'accepted' | 'declined'): WriteResult<{ proposalId: string; decision: 'accepted' | 'declined' }> {
  if (!opts.owner) return { ok: false, status: 400, error: 'Only the owner can decide a canon proposal.' };
  return seriesWrite(id, opts, (db, at, notify) => {
    const before = neededSeries(db, id);
    const { proposalId, by } = parse(Decision, input);
    const who = byOf(by ?? 'you');
    const row = db.prepare('SELECT body_json, game_id, decision FROM gs_canon_proposals WHERE series_id = ? AND id = ?')
      .get(id, proposalId) as { body_json: string; game_id: string; decision: string | null } | undefined;
    if (!row) refuse('Unknown canon proposal', 404);
    if (row.decision === decision) return { proposalId, decision };
    if (row.decision) refuse(`This proposal was already ${row.decision}.`, 409);
    if (decision === 'accepted') {
      const proposal = proposalFromRow(id, proposalId, row.body_json) ?? refuse('This proposal is unreadable.', 409);
      if (proposal.baseRevision !== proposalRevision(db, id, proposal)) {
        refuse('Canon, the stand, or series membership changed since this proposal was made.', 409);
      }
      const apply: SeriesWriteOpts = { ...opts, db, now: new Date(at) };
      let written: WriteResult<unknown>;
      switch (proposal.kind) {
        case 'setCanon': written = setCanon(id, { entries: [proposal.proposed], by: who }, apply); break;
        case 'removeCanon': written = removeCanon(id, { ids: [proposal.proposed.id], reason: proposal.proposed.reason, by: who }, apply); break;
        case 'carry': written = carry(id, { stands: [proposal.proposed], by: who }, apply); break;
        case 'setSeries': written = setSeries(id, { series: proposal.proposed, by: who }, apply); break;
        default: refuse('This proposal is unreadable.', 409);
      }
      if (!written.ok) refuse(written.error, written.status);
      for (const { game } of [...before.parts, ...neededSeries(db, id).parts]) notify.add(game);
    }
    const open = db.prepare("SELECT 1 FROM gs_problems WHERE game_id = ? AND id = ? AND status = 'open'").get(row.game_id, proposalId);
    if (open) {
      const closed = fixProblem(row.game_id, { id: proposalId, by: who, note: `Canon proposal ${decision}.` }, { db, now: new Date(at) });
      if (!closed.ok) refuse(closed.error, closed.status);
    }
    db.prepare('UPDATE gs_canon_proposals SET decision = ?, decided_at = ?, decided_by = ? WHERE series_id = ? AND id = ?')
      .run(decision, at, who, id, proposalId);
    notify.add(row.game_id);
    return { proposalId, decision };
  });
}

export function acceptCanon(id: string, input: unknown, opts: SeriesWriteOpts = {}) {
  return decideCanon(id, input, opts, 'accepted');
}

export function declineCanon(id: string, input: unknown, opts: SeriesWriteOpts = {}) {
  return decideCanon(id, input, opts, 'declined');
}
