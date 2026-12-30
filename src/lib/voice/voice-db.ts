/**
 * Voice room persistence (pure: every function takes the `db`, so tests run on `:memory:`).
 * Tables: `voice_voices`, `voice_lines` (the queue), `voice_takes`, `voice_verdicts` (history), `voice_changes`
 * (history: who was cast, and which take profile a voice had, before each change).
 */
import type Database from 'better-sqlite3';
import { addMissingColumns } from '@/lib/db-tables';
import { readJsonCell } from '@/lib/db-utils';
import { logDamaged, storedJson } from '@/lib/game-status/damaged';
import { announceVoice } from '@/lib/voice/announce';
import { readbackStateOf } from '@/lib/voice/readbackState';
import { isProfile } from '@/lib/voice/takeProfile';
import type { QueueLine, ReadbackStatus, TakeProfile, TakeRow, TakeSettings, VerdictEvent, VerdictFeedItem, VoiceChange, VoiceRow } from '@/lib/voice/types';

type Db = Database.Database;
type Raw = Record<string, unknown>;

export function createVoiceDb(db: Db): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS voice_voices (
      id TEXT PRIMARY KEY, gameId TEXT NOT NULL, characterId TEXT NOT NULL, name TEXT NOT NULL,
      providerVoiceId TEXT, source TEXT NOT NULL, designPrompt TEXT, previews TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'candidate', createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_voice_voices_char ON voice_voices(gameId, characterId);
    CREATE TABLE IF NOT EXISTS voice_lines (
      gameId TEXT NOT NULL, questId TEXT NOT NULL, lineId TEXT NOT NULL, speaker TEXT NOT NULL,
      text TEXT NOT NULL, textHash TEXT NOT NULL, purpose TEXT NOT NULL DEFAULT '[]',
      questOrder INTEGER NOT NULL, lineOrder INTEGER NOT NULL, present INTEGER NOT NULL DEFAULT 1,
      syncedAt INTEGER NOT NULL, PRIMARY KEY (gameId, questId, lineId)
    );
    CREATE TABLE IF NOT EXISTS voice_takes (
      id TEXT PRIMARY KEY, gameId TEXT NOT NULL, questId TEXT NOT NULL, lineId TEXT NOT NULL,
      voiceId TEXT NOT NULL, providerVoiceId TEXT NOT NULL, textHash TEXT NOT NULL, direction TEXT NOT NULL,
      sentText TEXT NOT NULL, settings TEXT NOT NULL, file TEXT NOT NULL, durationMs INTEGER,
      loudnessLufs REAL, maxSilenceMs INTEGER, chars INTEGER NOT NULL, verdict TEXT NOT NULL DEFAULT 'pending',
      verdictNote TEXT, verdictAt INTEGER, createdAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_voice_takes_line ON voice_takes(gameId, questId, lineId);
    CREATE TABLE IF NOT EXISTS voice_verdicts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, takeId TEXT NOT NULL, verdict TEXT NOT NULL, note TEXT, at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS voice_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, gameId TEXT NOT NULL, characterId TEXT NOT NULL, voiceId TEXT NOT NULL,
      kind TEXT NOT NULL, before TEXT, after TEXT, at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_voice_changes_char ON voice_changes(gameId, characterId);
  `);
  // A DB created before a column landed lacks it; add each once (silence screen, line class + beat).
  addMissingColumns(db, 'voice_voices', { takeProfile: 'TEXT' });
  addMissingColumns(db, 'voice_takes', { maxSilenceMs: 'INTEGER', readbackText: 'TEXT', readbackWer: 'REAL', readbackStatus: 'TEXT', readbackReason: 'TEXT' });
  addMissingColumns(db, 'voice_lines', {
    lineClass: "TEXT NOT NULL DEFAULT 'story'", whenTags: "TEXT NOT NULL DEFAULT '[]'", beatId: 'TEXT', beatTitle: 'TEXT', beatSummary: 'TEXT',
  });
}

/** The settings of a take that can not be read: a model no provider has, so they match no take profile. */
const NOT_READABLE: TakeSettings = { model: 'not readable', stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 };

/** A stored JSON cell. One that can not be read is logged and costs its own row this value, never the list. */
function cell<T extends object>(gameId: unknown, what: string, row: unknown, raw: unknown, otherwise: T): T {
  const value = readJsonCell(raw, Array.isArray(otherwise));
  if (value) return value as T;
  logDamaged(String(gameId), what, String(row), String(raw));
  return otherwise;
}

/** A damaged take profile is not the same as none: `profileUnreadable` says so, and no value stands in for it. */
function voiceOf(r: Raw): VoiceRow {
  const stored = r.takeProfile ? readJsonCell(r.takeProfile, false) : null;
  const takeProfile = isProfile(stored) ? stored : null;
  const lost = Boolean(r.takeProfile) && !takeProfile;
  if (lost) logDamaged(String(r.gameId), 'take profile of the voice', String(r.id), String(r.takeProfile));
  return { ...(r as unknown as VoiceRow), previews: cell(r.gameId, 'previews of the voice', r.id, r.previews, []), takeProfile, ...(lost ? { profileUnreadable: true as const } : {}) };
}
const lineOf = (r: Raw): QueueLine => {
  const { whenTags, ...rest } = r;
  return { ...(rest as unknown as QueueLine), purpose: cell(r.gameId, 'purpose of the line', r.lineId, r.purpose, []), when: cell(r.gameId, 'tags of the line', r.lineId, whenTags ?? '[]', []), present: r.present === 1 };
};
const takeOf = (r: Raw): TakeRow => {
  const base = r as unknown as TakeRow;
  return { ...base, settings: cell(r.gameId, 'settings of the take', r.id, r.settings, NOT_READABLE), ...readbackStateOf(base) };
};

// ── voices ──
export function insertVoice(db: Db, v: VoiceRow): void {
  db.prepare(`INSERT INTO voice_voices (id,gameId,characterId,name,providerVoiceId,source,designPrompt,previews,status,createdAt,updatedAt,takeProfile)
    VALUES (@id,@gameId,@characterId,@name,@providerVoiceId,@source,@designPrompt,@previews,@status,@createdAt,@updatedAt,@takeProfile)`)
    .run({ ...v, previews: JSON.stringify(v.previews), takeProfile: v.takeProfile ? JSON.stringify(v.takeProfile) : null });
}
export function listVoices(db: Db, gameId: string): VoiceRow[] {
  return (db.prepare('SELECT * FROM voice_voices WHERE gameId=? ORDER BY characterId, createdAt').all(gameId) as Raw[]).map(voiceOf);
}
export function getVoice(db: Db, id: string): VoiceRow | null {
  const r = db.prepare('SELECT * FROM voice_voices WHERE id=?').get(id) as Raw | undefined;
  return r ? voiceOf(r) : null;
}
export function setProviderVoiceId(db: Db, id: string, providerVoiceId: string, at = Date.now()): void {
  db.prepare('UPDATE voice_voices SET providerVoiceId=?, updatedAt=? WHERE id=?').run(providerVoiceId, at, id);
}
/** One line of history; a write that changes nothing leaves none. Values are stored as JSON. */
function recordChange(db: Db, v: VoiceRow, kind: VoiceChange['kind'], before: unknown, after: unknown, at: number): void {
  const [b, a] = [before, after].map((x) => (x === null ? null : JSON.stringify(x)));
  if (b === a) return;
  db.prepare('INSERT INTO voice_changes (gameId,characterId,voiceId,kind,before,after,at) VALUES (?,?,?,?,?,?,?)').run(v.gameId, v.characterId, v.id, kind, b, a, at);
}
/** A character's casts and take profile changes, newest first. */
export function listVoiceChanges(db: Db, gameId: string, characterId: string): VoiceChange[] {
  const rows = db.prepare('SELECT gameId, characterId, voiceId, kind, before, after, at FROM voice_changes WHERE gameId=? AND characterId=? ORDER BY at DESC, id DESC').all(gameId, characterId) as Raw[];
  const value = (r: Raw, x: unknown) => {
    const read = storedJson(x as string | null);
    if (!read.ok) logDamaged(gameId, 'history of the voice', String(r.voiceId), String(x));
    return read.ok ? read.value ?? null : null;
  };
  return rows.map((r) => ({ ...r, before: value(r, r.before), after: value(r, r.after) }) as unknown as VoiceChange);
}
/** Set (or, with null, clear) a voice's take profile. The caller has passed the human gate and validated it. */
export function setTakeProfile(db: Db, id: string, profile: TakeProfile | null, at = Date.now()): void {
  db.transaction(() => {
    const v = getVoice(db, id);
    if (v) recordChange(db, v, 'profile', v.takeProfile, profile, at);
    db.prepare('UPDATE voice_voices SET takeProfile=?, updatedAt=? WHERE id=?').run(profile ? JSON.stringify(profile) : null, at, id);
  }).immediate();
  const v = getVoice(db, id);
  if (v) announceVoice(db, v.gameId, at);
}
/** Cast `id` for its character; a previously cast voice of that character returns to candidate. */
export function castVoice(db: Db, id: string, at = Date.now()): VoiceRow | null {
  const v = getVoice(db, id);
  if (!v) return null;
  db.transaction(() => {
    const was = db.prepare("SELECT id FROM voice_voices WHERE gameId=? AND characterId=? AND status='cast'").get(v.gameId, v.characterId) as { id: string } | undefined;
    recordChange(db, v, 'cast', was?.id ?? null, id, at);
    db.prepare("UPDATE voice_voices SET status='candidate', updatedAt=? WHERE gameId=? AND characterId=? AND status='cast'").run(at, v.gameId, v.characterId);
    db.prepare("UPDATE voice_voices SET status='cast', updatedAt=? WHERE id=?").run(at, id);
  }).immediate();
  announceVoice(db, v.gameId, at);
  return getVoice(db, id);
}

// ── line queue ──
export function upsertLine(db: Db, l: QueueLine): void {
  const { when, ...rest } = l;
  db.prepare(`INSERT INTO voice_lines (gameId,questId,lineId,speaker,text,textHash,purpose,questOrder,lineOrder,present,syncedAt,lineClass,whenTags,beatId,beatTitle,beatSummary)
    VALUES (@gameId,@questId,@lineId,@speaker,@text,@textHash,@purpose,@questOrder,@lineOrder,@present,@syncedAt,@lineClass,@whenTags,@beatId,@beatTitle,@beatSummary)
    ON CONFLICT(gameId,questId,lineId) DO UPDATE SET speaker=excluded.speaker, text=excluded.text, textHash=excluded.textHash,
    purpose=excluded.purpose, questOrder=excluded.questOrder, lineOrder=excluded.lineOrder, present=excluded.present, syncedAt=excluded.syncedAt,
    lineClass=excluded.lineClass, whenTags=excluded.whenTags, beatId=excluded.beatId, beatTitle=excluded.beatTitle, beatSummary=excluded.beatSummary`)
    .run({ ...rest, whenTags: JSON.stringify(when), purpose: JSON.stringify(l.purpose), present: l.present ? 1 : 0 });
}
/** Lines no longer in any package stay (their takes keep history) but leave the queue. */
export function markAbsentExcept(db: Db, gameId: string, keep: ReadonlySet<string>, at: number): void {
  const rows = db.prepare('SELECT questId, lineId FROM voice_lines WHERE gameId=? AND present=1').all(gameId) as Raw[];
  const upd = db.prepare('UPDATE voice_lines SET present=0, syncedAt=? WHERE gameId=? AND questId=? AND lineId=?');
  for (const r of rows) if (!keep.has(`${r.questId}/${r.lineId}`)) upd.run(at, gameId, r.questId, r.lineId);
}
export function listLines(db: Db, gameId: string): QueueLine[] {
  return (db.prepare('SELECT * FROM voice_lines WHERE gameId=? AND present=1 ORDER BY questOrder, lineOrder').all(gameId) as Raw[]).map(lineOf);
}
export function getLine(db: Db, gameId: string, questId: string, lineId: string): QueueLine | null {
  const r = db.prepare('SELECT * FROM voice_lines WHERE gameId=? AND questId=? AND lineId=?').get(gameId, questId, lineId) as Raw | undefined;
  return r ? lineOf(r) : null;
}

// ── takes ──
export function insertTake(db: Db, t: TakeRow): void {
  db.prepare(`INSERT INTO voice_takes (id,gameId,questId,lineId,voiceId,providerVoiceId,textHash,direction,sentText,settings,file,durationMs,loudnessLufs,maxSilenceMs,readbackText,readbackWer,readbackStatus,readbackReason,chars,verdict,verdictNote,verdictAt,createdAt)
    VALUES (@id,@gameId,@questId,@lineId,@voiceId,@providerVoiceId,@textHash,@direction,@sentText,@settings,@file,@durationMs,@loudnessLufs,@maxSilenceMs,@readbackText,@readbackWer,@readbackStatus,@readbackReason,@chars,@verdict,@verdictNote,@verdictAt,@createdAt)`)
    .run({ ...t, readbackStatus: t.readbackStatus ?? 'pending', readbackReason: t.readbackReason ?? null, settings: JSON.stringify(t.settings) });
}
export function setReadback(db: Db, takeId: string, text: string, wer: number): void {
  db.prepare("UPDATE voice_takes SET readbackText=?, readbackWer=?, readbackStatus='measured', readbackReason=NULL WHERE id=?").run(text, wer, takeId);
}
/** Record a read-back that is not measured: queued/running (`pending`), `failed` with its reason, or `off`. */
export function setReadbackStatus(db: Db, takeId: string, status: Exclude<ReadbackStatus, 'measured'>, reason: string | null = null): void {
  db.prepare('UPDATE voice_takes SET readbackStatus=?, readbackReason=? WHERE id=? AND readbackWer IS NULL').run(status, status === 'failed' ? reason : null, takeId);
}
export function getTake(db: Db, id: string): TakeRow | null {
  const r = db.prepare('SELECT * FROM voice_takes WHERE id=?').get(id) as Raw | undefined;
  return r ? takeOf(r) : null;
}
export function listTakes(db: Db, gameId: string, questId?: string, lineId?: string): TakeRow[] {
  const where = ['gameId=?'];
  const args: string[] = [gameId];
  if (questId) { where.push('questId=?'); args.push(questId); }
  if (lineId) { where.push('lineId=?'); args.push(lineId); }
  return (db.prepare(`SELECT * FROM voice_takes WHERE ${where.join(' AND ')} ORDER BY createdAt, id`).all(...args) as Raw[]).map(takeOf);
}

/**
 * Record a verdict (the caller has already passed the human gate). Approving supersedes the line's
 * previous approved take, so a line holds at most one approved take; every change lands in history.
 */
export function setVerdict(db: Db, takeId: string, verdict: 'approved' | 'rejected', note: string | null, at = Date.now()): TakeRow | null {
  const t = getTake(db, takeId);
  if (!t) return null;
  const log = db.prepare('INSERT INTO voice_verdicts (takeId, verdict, note, at) VALUES (?,?,?,?)');
  db.transaction(() => {
    if (verdict === 'approved') {
      const prev = db.prepare("SELECT id FROM voice_takes WHERE gameId=? AND questId=? AND lineId=? AND verdict='approved' AND id<>?")
        .all(t.gameId, t.questId, t.lineId, takeId) as Raw[];
      for (const p of prev) {
        db.prepare("UPDATE voice_takes SET verdict='superseded', verdictAt=? WHERE id=?").run(at, p.id);
        log.run(p.id, 'superseded', `replaced by ${takeId}`, at);
      }
    }
    db.prepare('UPDATE voice_takes SET verdict=?, verdictNote=?, verdictAt=? WHERE id=?').run(verdict, note, at, takeId);
    log.run(takeId, verdict, note, at);
  }).immediate();
  announceVoice(db, t.gameId, at);
  return getTake(db, takeId);
}
export function verdictHistory(db: Db, takeIds: readonly string[]): VerdictEvent[] {
  if (takeIds.length === 0) return [];
  return db.prepare(`SELECT takeId, verdict, note, at FROM voice_verdicts WHERE takeId IN (${takeIds.map(() => '?').join(',')}) ORDER BY id`)
    .all(...takeIds) as VerdictEvent[];
}
/** Every verdict event after `since` (ms), oldest first, with the judged take's line and direction. */
export function verdictFeed(db: Db, gameId: string, since = 0): VerdictFeedItem[] {
  const rows = db.prepare(`SELECT v.takeId, v.verdict, v.note, v.at, t.questId, t.lineId, t.voiceId, t.direction, t.settings
    FROM voice_verdicts v JOIN voice_takes t ON t.id = v.takeId WHERE t.gameId=? AND v.at>? ORDER BY v.at, v.id`).all(gameId, since) as Raw[];
  return rows.map(({ settings, ...r }) => ({ ...(r as unknown as Omit<VerdictFeedItem, 'model'>), model: String(cell(gameId, 'settings of the take', r.takeId, settings, NOT_READABLE).model ?? '') }));
}
export function totalChars(db: Db, gameId: string): number {
  return (db.prepare('SELECT COALESCE(SUM(chars),0) AS n FROM voice_takes WHERE gameId=?').get(gameId) as { n: number }).n;
}
