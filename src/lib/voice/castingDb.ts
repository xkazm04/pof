/**
 * Casting rounds (the Voice room's Casting page): a character's voice is found over ROUNDS of up to 5
 * designed candidates. The owner gives every candidate a verdict (cast / iterate / decline) and closes a round
 * with a comment the next round is written from. Pure persistence: every function takes the `db`.
 *
 * A candidate IS a `voice_voices` row (so takes, previews and the audio route keep working); this table adds
 * its round, label, design seed and lineage (`parentVoiceId` = the iterated voice it was derived from).
 */
import type Database from 'better-sqlite3';
import { announceVoice } from '@/lib/voice/announce';
import { castVoice, getVoice, listVoices } from '@/lib/voice/voice-db';
import { announceInbox, nameOf, queueVoice, voiceInbox } from '@/lib/voice/voiceInbox';
import type { CastRequest } from '@/lib/voice/castingTypes';
import type { VoiceRow } from '@/lib/voice/types';

type Db = Database.Database;
type Raw = Record<string, unknown>;

export type CastVerdict = 'pending' | 'cast' | 'iterate' | 'decline';
export type RoundStatus = 'open' | 'closed' | 'cast';
export const MAX_CANDIDATES_PER_ROUND = 5;

export interface CastRound {
  id: string;
  gameId: string;
  characterId: string;
  roundNo: number;
  /** What this round tries, in words (written by whoever composed it: Claude or the owner). */
  brief: string;
  /** The line(s) every candidate speaks, so the round compares like with like. */
  sampleText: string;
  model: string;
  status: RoundStatus;
  /** The owner's comment when closing the round: what the next round should change. */
  ownerNote: string | null;
  createdAt: number;
  closedAt: number | null;
}

export interface CastCandidate {
  voiceId: string;
  roundId: string;
  label: string;
  seed: number | null;
  parentVoiceId: string | null;
  verdict: CastVerdict;
  note: string | null;
  verdictAt: number | null;
}

export interface CandidateView { voice: VoiceRow; candidate: CastCandidate }
export interface RoundView { round: CastRound; candidates: CandidateView[] }

export function createCastingDb(db: Db): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS voice_cast_rounds (
      id TEXT PRIMARY KEY, gameId TEXT NOT NULL, characterId TEXT NOT NULL, roundNo INTEGER NOT NULL,
      brief TEXT NOT NULL, sampleText TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
      ownerNote TEXT, createdAt INTEGER NOT NULL, closedAt INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_voice_cast_rounds_char ON voice_cast_rounds(gameId, characterId, roundNo);
    CREATE TABLE IF NOT EXISTS voice_cast_candidates (
      voiceId TEXT PRIMARY KEY, roundId TEXT NOT NULL, label TEXT NOT NULL, seed INTEGER, parentVoiceId TEXT,
      verdict TEXT NOT NULL DEFAULT 'pending', note TEXT, verdictAt INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_voice_cast_candidates_round ON voice_cast_candidates(roundId);
    CREATE TABLE IF NOT EXISTS voice_cast_requests (
      gameId TEXT NOT NULL, characterId TEXT NOT NULL, direction TEXT, askedAt INTEGER NOT NULL,
      afterRound INTEGER NOT NULL, PRIMARY KEY (gameId, characterId)
    );
  `);
}

/** The requests for voices no newer round has answered, by `gameId/characterId`. */
export function standingRequests(db: Db, gameIds: readonly string[]): Map<string, CastRequest> {
  const rows = db.prepare(`SELECT q.* FROM voice_cast_requests q WHERE q.gameId IN (${gameIds.map(() => '?').join(',')}) AND NOT EXISTS
    (SELECT 1 FROM voice_cast_rounds r WHERE r.gameId = q.gameId AND r.characterId = q.characterId AND r.roundNo > q.afterRound)`)
    .all(...gameIds) as Array<CastRequest & { gameId: string; characterId: string }>;
  return new Map(rows.map((r) => [`${r.gameId}/${r.characterId}`, { direction: r.direction, askedAt: r.askedAt }]));
}
export const standingRequest = (db: Db, gameId: string, characterId: string): CastRequest | null =>
  standingRequests(db, [gameId]).get(`${gameId}/${characterId}`) ?? null;

export function insertRound(db: Db, r: CastRound): void {
  db.prepare(`INSERT INTO voice_cast_rounds (id,gameId,characterId,roundNo,brief,sampleText,model,status,ownerNote,createdAt,closedAt)
    VALUES (@id,@gameId,@characterId,@roundNo,@brief,@sampleText,@model,@status,@ownerNote,@createdAt,@closedAt)`).run(r);
}
export function insertCandidate(db: Db, c: CastCandidate): void {
  db.prepare(`INSERT INTO voice_cast_candidates (voiceId,roundId,label,seed,parentVoiceId,verdict,note,verdictAt)
    VALUES (@voiceId,@roundId,@label,@seed,@parentVoiceId,@verdict,@note,@verdictAt)`).run(c);
}

export function getRound(db: Db, id: string): CastRound | null {
  return (db.prepare('SELECT * FROM voice_cast_rounds WHERE id=?').get(id) as CastRound | undefined) ?? null;
}
export function listRounds(db: Db, gameId: string, characterId: string): CastRound[] {
  return db.prepare('SELECT * FROM voice_cast_rounds WHERE gameId=? AND characterId=? ORDER BY roundNo').all(gameId, characterId) as CastRound[];
}
export function openRound(db: Db, gameId: string, characterId: string): CastRound | null {
  return listRounds(db, gameId, characterId).find((r) => r.status === 'open') ?? null;
}
export function nextRoundNo(db: Db, gameId: string, characterId: string): number {
  const r = db.prepare('SELECT MAX(roundNo) AS n FROM voice_cast_rounds WHERE gameId=? AND characterId=?').get(gameId, characterId) as { n: number | null };
  return (r.n ?? 0) + 1;
}
export function getCandidate(db: Db, voiceId: string): CastCandidate | null {
  return (db.prepare('SELECT * FROM voice_cast_candidates WHERE voiceId=?').get(voiceId) as CastCandidate | undefined) ?? null;
}

/** Every round of a character with its candidates (and their voice rows), oldest round first. */
export function roundViews(db: Db, gameId: string, characterId: string): RoundView[] {
  const voices = new Map(listVoices(db, gameId).map((v) => [v.id, v]));
  return listRounds(db, gameId, characterId).map((round) => {
    const rows = db.prepare('SELECT * FROM voice_cast_candidates WHERE roundId=? ORDER BY rowid').all(round.id) as Raw[];
    const candidates = rows.flatMap((c) => {
      const voice = voices.get(String(c.voiceId));
      return voice ? [{ voice, candidate: c as unknown as CastCandidate }] : [];
    });
    return { round, candidates };
  });
}

export type VerdictResult = { ok: true; round: CastRound } | { ok: false; error: string; status: number };

export interface SubmittedVerdict { voiceId: string; verdict: Exclude<CastVerdict, 'pending'>; note: string | null }

/**
 * The owner's whole round in ONE submission (the Casting page sends every candidate's verdict and the round
 * comment together). Every candidate of the round needs a verdict, at most one may be `cast`. With a cast, the
 * voice is cast for its character and the round ends `cast`; without one it ends `closed`. All or nothing.
 */
export function submitRound(db: Db, roundId: string, verdicts: readonly SubmittedVerdict[], note: string | null, at = Date.now()): VerdictResult {
  const round = getRound(db, roundId);
  if (!round) return { ok: false, error: `no round ${roundId}`, status: 404 };
  if (round.status !== 'open') return { ok: false, error: `round ${round.roundNo} is already ${round.status}`, status: 409 };
  const ids = (db.prepare('SELECT voiceId FROM voice_cast_candidates WHERE roundId=?').all(roundId) as Array<{ voiceId: string }>).map((r) => r.voiceId);
  const byId = new Map(verdicts.map((v) => [v.voiceId, v]));
  const foreign = verdicts.filter((v) => !ids.includes(v.voiceId));
  if (foreign.length) return { ok: false, error: `not in round ${round.roundNo}: ${foreign.map((f) => f.voiceId).join(', ')}`, status: 400 };
  const missing = ids.filter((id) => !byId.has(id)).length;
  if (missing) return { ok: false, error: `${missing} voice${missing === 1 ? '' : 's'} still without a verdict: give every voice cast, iterate or decline`, status: 409 };
  const casts = verdicts.filter((v) => v.verdict === 'cast');
  if (casts.length > 1) return { ok: false, error: 'only one voice can be cast per round', status: 400 };
  const to = voiceInbox(db, round.gameId);
  db.transaction(() => {
    const upd = db.prepare('UPDATE voice_cast_candidates SET verdict=?, note=?, verdictAt=? WHERE voiceId=?');
    for (const v of verdicts) upd.run(v.verdict, v.note, at, v.voiceId);
    if (casts[0]) castVoice(db, casts[0].voiceId, at);
    db.prepare('UPDATE voice_cast_rounds SET status=?, ownerNote=?, closedAt=? WHERE id=?').run(casts[0] ? 'cast' : 'closed', note, at, roundId);
    const cast = casts[0] ? { voiceId: casts[0].voiceId, name: (getVoice(db, casts[0].voiceId)?.name ?? casts[0].voiceId).slice(0, 200) } : undefined;
    const iterate = verdicts.filter((v) => v.verdict === 'iterate').length;
    const declined = verdicts.filter((v) => v.verdict === 'decline').length;
    queueVoice(db, to, at, {
      event: 'round-submitted', character: round.characterId, round: round.roundNo, iterate, declined,
      ...(cast ? { cast } : {}), ...(note ? { note: note.slice(0, 4000) } : {}),
      applied: `You judged round ${round.roundNo} for ${nameOf(round.characterId)}: ${cast ? `cast "${cast.name.slice(0, 80)}"` : `nobody cast, ${iterate} to iterate, ${declined} declined`}`,
    });
  }).immediate();
  announceVoice(db, round.gameId, at);
  announceInbox(to, at);
  return { ok: true, round: getRound(db, roundId)! };
}

/** The voice a candidate was iterated from, if it still exists. */
export const parentOf = (db: Db, c: CastCandidate): VoiceRow | null => (c.parentVoiceId ? getVoice(db, c.parentVoiceId) : null);
