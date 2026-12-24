/**
 * Server-only: the main story, the row on top. The recorded acts' beats, with the state and page of the acts room; for a
 * game whose campaign Poof composes and that recorded no acts, the composed arc. A plan states an order, not a
 * dependency, so no beat needs another. A beat that is a quest's moment stays (the acts room counts it) and says so.
 * A beat the arc keeps for the owner waits for the owner either way: marked on the recorded beat of its title, else added.
 */
import type { CoverageState } from '@/lib/floor/states';
import { campaignMapOf } from '@/lib/games/story/campaignMap';
import { claimState, claimWords, proofReader } from '../claims';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { actBeats, citedBeat, noteWords, questDocs } from '../l2/quest';
import { questLedgerId } from '../sources';
import { rowKey, type Board } from './draft';
import { capital, nameKey, quoted, SUMMARY_CHARS } from './words';

const PLAN_WORD: Readonly<Record<string, string>> = { done: 'done', partial: 'started', todo: 'not started' };
const STATE: Readonly<Record<string, CoverageState>> = { done: 'done', reported: 'reported', partial: 'partial', todo: 'missing' };

export interface ActName { id: string; title: string }

const yours = (reason: string) => ({ say: `Yours to decide. ${capital(reason.replace(/^open canon:\s*/, '').replace(/;.*$/, ''))}.` });

/** Adds the main story and answers the board's first acts, in play order. */
export function addMainStory(game: FloorGame, board: Board, sources: string[]): ActName[] {
  const acts = game.snapshot?.production?.acts ?? [];
  if (!acts.length) return addArc(game, board, sources);
  const docs = questDocs(game), read = proofReader(game), beats = actBeats(game);
  const by = game.snapshot?.production?.by;
  if (beats.length) sources.push(`The act plan (${beats.length} ${beats.length === 1 ? 'beat' : 'beats'}).`);
  for (const a of beats) {
    const state = claimState(a.beat, read), cited = citedBeat(docs, a), note = noteWords(a.beat.note, docs);
    board.add(compact({
      id: a.id, title: a.beat.label, kind: 'main' as const, from: 'acts' as const, rows: [rowKey('acts', a.id)], act: a.act.id, needs: [],
      state: STATE[state] ?? 'unknown',
      why: trunc([`The act plan${by ? `, written by ${by},` : ''} marks it ${PLAN_WORD[a.beat.state] ?? 'in no known way'}.`, claimWords(a.beat, read)].filter(Boolean).join(' '), 600),
      summary: trunc([cited ? `A moment of the quest ${quoted(cited.quest.title)}.` : '', note].filter(Boolean).join(' ') || undefined, SUMMARY_CHARS),
      page: { room: 'acts', kind: 'beat', key: a.id }, tell: { room: 'acts', id: a.id, name: a.beat.label }, source: 'The act plan.',
    }));
  }
  const recorded = acts.map((a) => ({ id: a.id, title: a.label }));
  addOwnersBeats(game, board, sources, recorded);
  return recorded;
}

/** The arc's locked beats beside a recorded plan: one mark for each, on the recorded beat when the plan has it. */
function addOwnersBeats(game: FloorGame, board: Board, sources: string[], acts: readonly ActName[]): void {
  if (!questLedgerId(game)) return;
  const map = campaignMapOf(questDocs(game));
  let added = 0;
  for (const lock of map.protectedBeats) {
    const had = board.drafts.find((d) => d.kind === 'main' && nameKey(d.title) === nameKey(lock.title));
    if (had) { had.you = yours(lock.reason); continue; }
    const arc = map.acts.find((a) => a.act === lock.act);
    const act = acts.find((a) => [a.id, a.title].some((n) => [lock.act, arc?.title ?? ''].map(nameKey).includes(nameKey(n))));
    board.add(compact({
      id: `arc:${lock.id}`, title: lock.title, kind: 'main' as const, from: 'arc' as const, rows: [], act: act?.id ?? lock.act, needs: [],
      state: 'unknown' as const, why: 'The campaign arc names it and the act plan does not.', you: yours(lock.reason), source: 'The campaign arc.',
    }));
    added++;
  }
  if (added) sources.push(`The campaign arc Poof composes, for ${added === 1 ? 'a beat' : `${added} beats`} of yours the act plan does not have.`);
}

function addArc(game: FloorGame, board: Board, sources: string[]): ActName[] {
  if (!questLedgerId(game)) return [];
  const map = campaignMapOf(questDocs(game));
  sources.push('The campaign arc Poof composes from the quest files.');
  for (const act of map.acts) {
    for (const b of act.beats) {
      const lock = map.protectedBeats.find((p) => p.id === b.id);
      const claimed = map.acts.flatMap((a) => a.quests).find((q) => q.id === b.claimedBy);
      const proposal = b.tag === '[proposal]';
      board.add(compact({
        id: `arc:${b.id}`, title: b.title, kind: 'main' as const, from: 'arc' as const, rows: [], act: act.act, needs: [],
        state: proposal ? ('proposed' as const) : ('unknown' as const),
        why: proposal ? 'The campaign arc proposes it. It is not decided and nothing shows it in the game.' : 'The campaign arc names it. Nothing shows whether it is in the game.',
        summary: claimed ? `Played out by the quest ${quoted(claimed.title)}.` : undefined,
        you: lock ? yours(lock.reason) : undefined,
        source: 'The campaign arc.',
      }));
    }
  }
  return map.acts.map((a) => ({ id: a.act, title: a.title }));
}
