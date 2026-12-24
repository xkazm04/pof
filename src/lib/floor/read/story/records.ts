/**
 * Server-only: the quests of the game's own records: the collection `quests`, and any other collection where one
 * record's data names both `act` and `needs` (a character can have an act and an item can need another; only a quest has both). State, words and page are the record's own, as its room and page read it.
 */
import { proofReader } from '../claims';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { damagedWords, reportedWords } from '../l1/ownRecords';
import { ownKey, ownRecords, ownRooms, recordState, type OwnRoom } from '../ownRecords';
import type { Collection, GameRecord } from '@/lib/game-status/records';
import type { Json } from '@/lib/game-status/recordShape';
import type { ProofRead } from '@/lib/game-status/proof';
import { rowKey, type Board, type Ref } from './draft';
import { shortSteps, spoken, SUMMARY_CHARS } from './words';

export const QUESTS_COLLECTION = 'quests';

const text = (v: Json | undefined): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined);
const list = (v: Json | undefined): string[] => (Array.isArray(v) ? v.map(text).filter((x): x is string => !!x) : text(v) ? [text(v) as string] : []);

/** A record's board id: bare in `quests`, `<collection>/<id>` elsewhere. */
const boardId = (collection: string, id: string): string => (collection === QUESTS_COLLECTION ? id : `${collection}/${id}`);

/** `needs` names ids of its own collection, or `<collection>/<id>`. */
function refOf(game: FloorGame, rooms: readonly OwnRoom[], here: string, written: string): Ref {
  const at = written.indexOf('/'), collection = at < 0 ? here : written.slice(0, at), id = at < 0 ? written : written.slice(at + 1);
  const key = boardId(collection, id);
  const record = collection !== QUESTS_COLLECTION && rooms.some((r) => r.collection.id === collection) && ownRecords(game, collection).some((r) => r.id === id);
  return { key, name: spoken(id), ...(record ? { notQuest: true } : {}) };
}

function whyOf(c: Collection, r: GameRecord, read: ProofRead): string | undefined {
  if (r.unreadable) return 'This record can not be read.';
  if (!c.parts.length) return r.state ? reportedWords({ state: r.state, by: r.by, at: r.updatedAt }, read) : 'Nobody has reported how far it is.';
  return trunc(c.parts.map((p) => { const x = r.parts?.[p.id]; return `${p.label}: ${x ? reportedWords(x, read) : 'Nobody has reported on it.'}`; }).join(' '), 600);
}

export function addRecordQuests(game: FloorGame, board: Board, sources: string[], notes: string[]): void {
  const rooms = ownRooms(game);
  const holding = rooms.filter(({ collection: c }) => c.id === QUESTS_COLLECTION || ownRecords(game, c.id).some((r) => r.data && 'act' in r.data && 'needs' in r.data))
    .sort((a, b) => Number(b.collection.id === QUESTS_COLLECTION) - Number(a.collection.id === QUESTS_COLLECTION));
  const read = proofReader(game);
  for (const { room, collection: c } of holding) {
    const records = ownRecords(game, c.id), lost = damagedWords(c, records);
    if (lost) notes.push(`${c.label}: ${lost}`);
    if (records.length) sources.push(`The game\u2019s records \u201C${c.label}\u201D (${records.length}).`);
    for (const r of records) {
      const d = r.data ?? {};
      const refs = (v: Json | undefined) => list(v).map((x) => refOf(game, rooms, c.id, x));
      const said = 'needs' in d || 'after' in d;
      board.add(compact({
        id: boardId(c.id, r.id), title: r.name, kind: 'quest' as const, from: 'records' as const, rows: [rowKey(room, r.id)],
        act: text(d.act), place: text(d.place), line: text(d.storyline), needs: said ? refs(d.needs) : undefined, after: said ? refs(d.after) : undefined,
        state: r.unreadable ? ('unknown' as const) : recordState(c, r, read), why: whyOf(c, r, read), summary: trunc(r.summary, SUMMARY_CHARS),
        steps: shortSteps(list(d.steps)), choice: d.choice === true ? true : undefined,
        page: { room, kind: 'pipeline', key: ownKey(c.id, r.id) }, tell: { room, id: r.id, name: r.name },
        source: `The record \u201C${r.name}\u201D of ${c.label}, written by ${r.by}.`,
      }));
    }
  }
}
