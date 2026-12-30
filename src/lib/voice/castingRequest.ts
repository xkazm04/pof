/**
 * Server-only: the owner asks for voices for a character (first round, next round, or a new one for a cast
 * character). The request only waits, in `voice_cast_requests`, for an agent: nothing is generated or started here.
 */
import type Database from 'better-sqlite3';
import { openRound, standingRequest } from '@/lib/voice/castingDb';
import type { CastRequest } from '@/lib/voice/castingTypes';
import { announceVoice } from '@/lib/voice/announce';
import { announceInbox, nameOf, queueVoice, voiceInbox } from '@/lib/voice/voiceInbox';
import type { Result } from '@/types/result';

/** Asking again replaces the direction; the same words again change nothing and tell nobody. */
export function askForVoices(db: Database.Database, gameId: string, characterId: string, direction: string | null, at = Date.now()): Result<CastRequest, string> {
  const open = openRound(db, gameId, characterId);
  if (open) return { ok: false, error: `Round ${open.roundNo} waits for your verdicts; judge it before you ask for more voices.` };
  const was = standingRequest(db, gameId, characterId);
  if (was && was.direction === direction) return { ok: true, data: was };
  const to = voiceInbox(db, gameId);
  db.transaction(() => {
    db.prepare(`INSERT INTO voice_cast_requests (gameId, characterId, direction, askedAt, afterRound)
      VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(roundNo), 0) FROM voice_cast_rounds WHERE gameId = ? AND characterId = ?))
      ON CONFLICT(gameId, characterId) DO UPDATE SET direction = excluded.direction, askedAt = excluded.askedAt, afterRound = excluded.afterRound`)
      .run(gameId, characterId, direction, at, gameId, characterId);
    queueVoice(db, to, at, { event: 'asked', character: characterId, applied: `You asked for voices for ${nameOf(characterId)}`, ...(direction ? { note: direction } : {}) });
  }).immediate();
  announceVoice(db, gameId, at);
  announceInbox(to, at);
  return { ok: true, data: { direction, askedAt: at } };
}

/** Takes back a standing request; with none standing, nothing changes. */
export function takeBackRequest(db: Database.Database, gameId: string, characterId: string, at = Date.now()): void {
  if (!standingRequest(db, gameId, characterId)) return;
  const to = voiceInbox(db, gameId);
  db.transaction(() => {
    db.prepare('DELETE FROM voice_cast_requests WHERE gameId = ? AND characterId = ?').run(gameId, characterId);
    queueVoice(db, to, at, { event: 'taken-back', character: characterId, applied: `You took back your request for voices for ${nameOf(characterId)}` });
  }).immediate();
  announceVoice(db, gameId, at);
  announceInbox(to, at);
}
