import { createHash } from 'node:crypto';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { decodeLaneJson } from '@/lib/games/laneJson';
import { getVoiceDb } from '@/lib/voice/conn';
import {
  canEditCastDoc, castDraftResultSchema,
  type CastData, type CastDraft, type CastDraftWrite, type CastPerson,
} from '../cast';

const stored = castDraftResultSchema.extend({ draft: z.string() });
const key = (identity: Pick<CastDraftWrite, 'game' | 'id'>) => identity.game + '/' + identity.id;

/** The browser test must prove it reached its own scratch database before
 * writing. A normal installation never returns a database identifier. */
export function castDatabaseFingerprint(expected: string | null) {
  const file = process.env.POF_DB_PATH;
  if (process.env.NODE_ENV !== 'development' || !file) return null;
  const absolute = (name: string) => process.platform === 'win32' ? path.resolve(name).toLowerCase() : path.resolve(name);
  const fingerprint = createHash('sha256').update(absolute(file)).digest('hex');
  if (expected && expected !== fingerprint) return null;
  return absolute(getVoiceDb().name) === absolute(file) ? fingerprint : null;
}

/** Reading the collection does not create draft rows or change revision numbers. */
export function readCastDrafts(db: Database.Database) {
  const rows = new Map<string, CastDraftWrite>();
  const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='cast_sheet_drafts'").get();
  if (table) {
    for (const raw of db.prepare('SELECT game, id, revision, draft FROM cast_sheet_drafts').iterate()) {
      const row = stored.parse(raw);
      const data = castDraftResultSchema.parse({ ...row, draft: decodeLaneJson(Buffer.from(row.draft)) });
      rows.set(key(data), data);
    }
  }
  return (identity: Pick<CastDraftWrite, 'game' | 'id'>) =>
    rows.get(key(identity)) ?? { ...identity, revision: 0, draft: null };
}

function changes(person: CastPerson, draft: CastDraft | null): CastDraft | null {
  if (!draft) return null;
  const result: CastDraft = {};
  if (draft.bio && draft.bio !== person.lore) result.bio = draft.bio;
  if (draft.notes) result.notes = draft.notes;
  if (draft.note) result.note = draft.note;
  if (draft.decision) result.decision = draft.decision;
  if (draft.requests?.length) result.requests = [...new Set(draft.requests)];
  const docs = Object.entries(draft.docs ?? {}).filter(([title, value]) =>
    value && value !== person.docs.find((doc) => doc.title === title)?.text);
  if (docs.length) result.docs = Object.fromEntries(docs);
  const reviews = Object.entries(draft.reviews ?? {}).filter(([, r]) => r.note || r.value !== 'No decision');
  if (reviews.length) result.reviews = Object.fromEntries(reviews);
  const files = draft.files;
  if (files && (files.length !== person.images.length || files.some((f, i) => f !== person.images[i]?.file))) {
    result.files = files;
  }
  return Object.keys(result).length ? result : null;
}

type Save =
  | { ok: true; data: CastDraftWrite }
  | { ok: false; status: 400 | 404 | 409; error: string };

/** One compare-and-swap per sheet. Restore keeps the new revision so an old
 * browser tab cannot resurrect the previous draft with a delayed save. */
export function saveCastDraft(cast: CastData, input: CastDraftWrite, db = getVoiceDb()): Save {
  const { game, id, draft, revision } = input;
  const person = cast.people.find((p) => p.game === game && p.id === id);
  if (!person) return { ok: false, status: 404, error: 'Character not found in this game.' };
  const files = draft?.files ?? [];
  const library = new Set(cast.gallery.filter((image) => image.game === game).map((image) => image.file));
  if (new Set(files).size !== files.length || [...files, ...Object.keys(draft?.reviews ?? {})].some((f) => !library.has(f))) {
    return { ok: false, status: 400, error: 'Choose distinct images from this game’s library.' };
  }
  const editable = new Set(person.docs.filter(canEditCastDoc).map((doc) => doc.title));
  if (Object.keys(draft?.docs ?? {}).some((title) => !editable.has(title))) {
    return { ok: false, status: 400, error: 'Choose an editable source from this sheet.' };
  }
  const next = changes(person, draft);
  db.exec(`CREATE TABLE IF NOT EXISTS cast_sheet_drafts (
    game TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
    draft TEXT NOT NULL, PRIMARY KEY (game, id)
  )`);
  const statement = revision === 0
    ? 'INSERT INTO cast_sheet_drafts (game,id,revision,draft) VALUES (@game,@id,1,@draft) ON CONFLICT(game,id) DO NOTHING'
    : 'UPDATE cast_sheet_drafts SET revision=revision+1, draft=@draft WHERE game=@game AND id=@id AND revision=@revision';
  const saved = db.prepare(statement).run({ game, id, revision, draft: JSON.stringify(next) });
  if (!saved.changes) return { ok: false, status: 409, error: 'This sheet changed. Reload before saving again.' };
  return { ok: true, data: { game, id, revision: revision + 1, draft: next } };
}
