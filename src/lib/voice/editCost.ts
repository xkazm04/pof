/**
 * What a cast or a take profile would un-prove, asked BEFORE it is made (registry `speech-synthesis-script-writing`:
 * a settings change states its re-hearing cost first). It asks `lineState` about the voices as they would be, so the
 * answer can not differ from what the edit then does. Reads only.
 */
import type Database from 'better-sqlite3';
import { lineState, syncQueue, voiceCtx, type VoiceCtx } from '@/lib/voice/lineQueue';
import { listTakes } from '@/lib/voice/voice-db';
import type { EditCost, QueueLine, TakeProfile, TakeRow } from '@/lib/voice/types';

interface Now { ctx: VoiceCtx; lines: QueueLine[]; takes: Map<string, TakeRow[]>; proven: ReadonlySet<QueueLine> }

const provenIn = (now: Pick<Now, 'lines' | 'takes'>, ctx: VoiceCtx): Set<QueueLine> =>
  new Set(now.lines.filter((l) => lineState(l, now.takes.get(`${l.questId}/${l.lineId}`) ?? [], ctx).state === 'proven'));

function readNow(db: Database.Database, gameId: string, root: string): Now {
  const lines = syncQueue(db, gameId, root);
  const takes = new Map<string, TakeRow[]>();
  for (const t of listTakes(db, gameId)) {
    const k = `${t.questId}/${t.lineId}`;
    takes.set(k, [...(takes.get(k) ?? []), t]);
  }
  const ctx = voiceCtx(db, gameId);
  return { ctx, lines, takes, proven: provenIn({ lines, takes }, ctx) };
}

function cost(now: Now, then: VoiceCtx): EditCost {
  const after = provenIn(now, then);
  const lost = [...now.proven].filter((l) => !after.has(l));
  return { unproves: lost.length, proves: [...after].filter((l) => !now.proven.has(l)).length, chars: lost.reduce((n, l) => n + l.text.length, 0) };
}

/** voice id -> what casting it would do. Only the voices whose cast changes what is proven. */
export function castCosts(db: Database.Database, gameId: string, root: string): Record<string, EditCost> {
  const now = readNow(db, gameId, root);
  const out: Record<string, EditCost> = {};
  for (const v of now.ctx.voices.values()) {
    if (v.status === 'cast') continue;
    const c = cost(now, { ...now.ctx, cast: new Map(now.ctx.cast).set(v.characterId, v.id) });
    if (c.unproves || c.proves) out[v.id] = c;
  }
  return out;
}

/** What saving `profile` on a voice would do; null when there is no such voice. */
export function profileCost(db: Database.Database, gameId: string, root: string, voiceId: string, profile: TakeProfile | null): EditCost | null {
  const now = readNow(db, gameId, root);
  const v = now.ctx.voices.get(voiceId);
  return v ? cost(now, { ...now.ctx, voices: new Map(now.ctx.voices).set(voiceId, { ...v, takeProfile: profile, profileUnreadable: undefined }) }) : null;
}
