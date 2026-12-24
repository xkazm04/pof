/**
 * Server-only: what an approved take of a line is worth today. Whether it still counts is the Voice page's own rule
 * (`staleReason` / `lineState`, `@/lib/voice/lineQueue`); whether it is in the game is what the game's quest record
 * names (`audioTake.takeId`, written by the voice export). Everything here only reads.
 *
 * The line it is judged against is the quest file the floor itself read; the `voice_lines` mirror, only as new as the
 * Voice page's last visit, answers for a line that file does not hold.
 */
import path from 'node:path';
import { z } from 'zod';
import { lineState, staleReason, voiceCtx, hashText, type VoiceCtx } from '@/lib/voice/lineQueue';
import { listTakes } from '@/lib/voice/voice-db';
import type { QueueLine, StaleReason, TakeRow } from '@/lib/voice/types';
import { workRoomsOf } from '@/lib/workroom/workrooms';
import { parseWith, readJsonFile } from '@/lib/floor/door';
import { hasTable, marks, perRead, type FloorGame } from '../game';
import { resolveGameFile } from '../places';
import { takeKey } from '../sources';
import { storeRead } from '../storeRead';
import { questDocs } from './questDocs';

export interface ApprovedVoice {
  state: 'final' | 'approved' | 'outdated';
  /** What to tell the owner, without a full stop. */
  note: string;
  /** Approved and current, but whether the game has it can not be known. */
  unplaced?: true;
  /** The Voice page can help, and the game has one. */
  fix?: true;
}

const STALE: Readonly<Record<StaleReason, string>> = {
  'text-edited': 'Needs a new recording: the text changed',
  'wrong-speaker': 'Needs a new recording: another character speaks the line now',
  recast: 'Needs a new recording: another voice was cast',
  'profile-changed': 'Needs a new recording: the voice\u2019s settings changed',
  audition: 'Approved as a try-out only: no voice is cast for this speaker yet',
};

/** The columns the rule reads. A store without them is from before it, and is taken as it was: approved is final. */
const NEEDED: Readonly<Record<string, readonly string[]>> = {
  voice_takes: ['id', 'gameId', 'questId', 'lineId', 'voiceId', 'textHash', 'settings', 'verdict', 'createdAt'],
  voice_voices: ['id', 'gameId', 'characterId', 'status', 'previews', 'createdAt'],
};
const readable = (game: FloorGame): boolean => Object.entries(NEEDED).every(([table, cols]) => {
  if (!hasTable(game.db, table)) return false;
  const have = new Set((game.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
  return cols.every((c) => have.has(c));
});

type Line = Pick<QueueLine, 'textHash' | 'speaker'>;

function mirrorLines(game: FloorGame): Map<string, Line> {
  return storeRead('the voice lines', new Map<string, Line>(), () => new Map((game.db.prepare(
    `SELECT questId, lineId, speaker, textHash FROM voice_lines WHERE gameId IN (${marks(game.dataIds)})`,
  ).all(...game.dataIds) as { questId: string; lineId: string; speaker: string; textHash: string }[])
    .map((r) => [takeKey(r.questId, r.lineId), { speaker: r.speaker, textHash: r.textHash }])));
}

const RecordSchema = z.looseObject({ lines: z.array(z.looseObject({ id: z.string(), text: z.unknown().optional(), audioTake: z.unknown().optional() })) });
type GameRecord = { lines: Map<string, { take?: string; text?: string }> } | { unknown: string };

/** The game's own copy of a quest, or why what it plays is not known. */
function gameRecord(game: FloorGame, questId: string): GameRecord {
  if (!game.root) return { unknown: 'the game\u2019s folder is not known' };
  const at = resolveGameFile(game.id, path.posix.join('project/quests', questId, 'quest.json'), { gameRoot: game.root });
  if (!at.ok || at.data.place !== 'game-root') return { unknown: 'the game has no record of this quest' };
  const raw = readJsonFile(at.data.abs);
  const doc = raw.ok ? parseWith(RecordSchema, raw.data) : raw;
  if (!doc.ok) return { unknown: 'the game\u2019s record of this quest can not be read' };
  return {
    lines: new Map(doc.data.lines.map((l) => {
      const take = (l.audioTake as { takeId?: unknown } | null | undefined)?.takeId;
      return [l.id, { ...(typeof take === 'string' ? { take } : {}), ...(typeof l.text === 'string' ? { text: l.text } : {}) }];
    })),
  };
}

export type ApprovedReader = (questId: string, lineId: string) => ApprovedVoice | undefined;

function build(game: FloorGame): ApprovedReader | null {
  if (!readable(game)) return null;
  return storeRead<ApprovedReader | null>('the voice takes', null, () => {
    const approved = new Map<string, TakeRow[]>();
    const pending = new Map<string, TakeRow[]>();
    const voices = new Map<string, VoiceCtx['voices'] extends ReadonlyMap<string, infer V> ? V : never>();
    const cast = new Map<string, string>();
    for (const id of game.dataIds) {
      for (const t of listTakes(game.db, id)) {
        const into = t.verdict === 'approved' ? approved : t.verdict === 'pending' ? pending : undefined;
        const k = takeKey(t.questId, t.lineId);
        into?.set(k, [...(into.get(k) ?? []), t]);
      }
      const ctx = voiceCtx(game.db, id);
      for (const [k, v] of ctx.voices) voices.set(k, v);
      for (const [k, v] of ctx.cast) cast.set(k, v);
    }
    const ctx: VoiceCtx = { voices, cast };
    const mirror = hasTable(game.db, 'voice_lines') ? mirrorLines(game) : new Map<string, Line>();
    const written = new Map(questDocs(game).flatMap((q) => q.lines.map((l) => [takeKey(q.id, l.id), { speaker: l.speaker, text: l.text }] as const)));
    const records = new Map<string, GameRecord>();
    const page = Boolean(workRoomsOf(game).workRooms?.includes('voice'));
    const fix = page ? { fix: true as const } : {};
    return (questId, lineId) => {
      const k = takeKey(questId, lineId);
      const takes = approved.get(k);
      if (!takes) return undefined;
      const said = written.get(k);
      const line = (said ? { speaker: said.speaker, textHash: hashText(said.text) } : mirror.get(k)) as QueueLine | undefined;
      if (!line) return undefined;
      let record = records.get(questId);
      if (!record) records.set(questId, (record = gameRecord(game, questId)));
      const inGame = 'lines' in record ? record.lines.get(lineId) : undefined;
      // The game's copy of the words is its own file: say when it is not the line that was judged.
      const differs = said && inGame?.text !== undefined && inGame.text !== said.text ? '. The game\u2019s copy of this line has different words' : '';
      const current = lineState(line, takes, ctx).approvedTakeId;
      if (!current) {
        const why = staleReason(takes[takes.length - 1], line, ctx) as StaleReason;
        const plays = !inGame?.take ? '' : takes.some((t) => t.id === inGame.take) ? '. The game still plays the old take' : '. The game plays another take';
        const next = lineState(line, pending.get(k) ?? [], ctx).pending ? `A new recording waits for your approval${plays}` : `${STALE[why]}${plays}`;
        return { state: 'outdated', note: `${next}${differs}`, ...fix };
      }
      if ('unknown' in record) return { state: 'approved', note: `Approved. Whether it is in the game is not known: ${record.unknown}`, unplaced: true };
      if (inGame?.take === current) return { state: 'final', note: `Final voice, in the game${differs}` };
      return { state: 'approved', note: `Approved, not in the game yet${inGame?.take ? '. The game plays another take' : ''}${differs}`, ...fix };
    };
  });
}

/** Read once per read. Null: the store can not say whether an approval still counts. */
export const approvedVoices = (game: FloorGame): ApprovedReader | null => perRead(game, 'approved-voices', () => build(game));
