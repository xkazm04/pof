/**
 * Server-only: the owner's voice clicks that are not a casting round, each with the news for the agent in the same
 * transaction. The caller has passed the human gate. A click that changes nothing tells nobody.
 */
import type Database from 'better-sqlite3';
import { announceVoice } from '@/lib/voice/announce';
import { castVoice, getTake, getVoice, setVerdict } from '@/lib/voice/voice-db';
import type { TakeRow, VoiceRow } from '@/lib/voice/types';
import { announceInbox, nameOf, pendingVoiceItems, queueVoice, voiceInbox, type VoiceInbox } from '@/lib/voice/voiceInbox';

/**
 * Verdicts come many at a time, so one unread item per quest holds them: the time of its first verdict is kept, and
 * the counts are each take's newest verdict since then. The agent reads the verdicts themselves from the feed.
 */
function queueVerdicts(db: Database.Database, to: VoiceInbox, quest: string, at: number): void {
  const since = pendingVoiceItems(db, to, 'takes-judged', quest)[0]?.payload.since ?? at;
  const rows = db.prepare(`SELECT v.takeId, v.verdict FROM voice_verdicts v JOIN voice_takes t ON t.id = v.takeId
    WHERE t.gameId = ? AND t.questId = ? AND v.at >= ? ORDER BY v.at, v.id`).all(to.store, quest, since) as Array<{ takeId: string; verdict: string }>;
  const newest = [...new Map(rows.map((r) => [r.takeId, r.verdict])).values()];
  const approved = newest.filter((v) => v === 'approved').length;
  const rejected = newest.filter((v) => v === 'rejected').length;
  queueVoice(db, to, at, {
    event: 'takes-judged', quest, since, approved, rejected,
    applied: `You judged takes of quest ${nameOf(quest)}: ${approved} approved, ${rejected} rejected`,
  });
}

export function judgeTake(db: Database.Database, takeId: string, verdict: 'approved' | 'rejected', note: string | null, at = Date.now()): TakeRow | null {
  const was = getTake(db, takeId);
  if (!was) return null;
  const changed = was.verdict !== verdict || (was.verdictNote ?? null) !== note;
  const to = changed ? voiceInbox(db, was.gameId) : null;
  const take = db.transaction(() => {
    const t = setVerdict(db, takeId, verdict, note, at);
    if (to) queueVerdicts(db, to, was.questId, at);
    return t;
  }).immediate();
  announceVoice(db, was.gameId, at);
  if (to) announceInbox(to, at);
  return take;
}

/** A voice cast outside a casting round. */
export function castByOwner(db: Database.Database, voiceId: string, at = Date.now()): VoiceRow | null {
  const was = getVoice(db, voiceId);
  if (!was) return null;
  if (was.status === 'cast') return was;
  const to = voiceInbox(db, was.gameId);
  const voice = db.transaction(() => {
    const v = castVoice(db, voiceId, at);
    queueVoice(db, to, at, {
      event: 'cast', character: was.characterId, cast: { voiceId, name: was.name.slice(0, 200) },
      applied: `You cast "${was.name.slice(0, 80)}" for ${nameOf(was.characterId)}`,
    });
    return v;
  }).immediate();
  announceVoice(db, was.gameId, at);
  announceInbox(to, at);
  return voice;
}
