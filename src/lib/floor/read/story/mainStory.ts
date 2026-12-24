/**
 * Server-only: the main story, the row on top. The recorded acts' beats, with the state and page of the acts room; for a
 * game whose campaign Poof composes and that recorded no acts, the composed arc. A plan states an order, not a
 * dependency, so no beat needs another. A beat that is a quest's moment stays (the acts room counts it) and says so.
 */
import type { CoverageState } from '@/lib/floor/states';
import { campaignMapOf } from '@/lib/games/story/campaignMap';
import { claimState, claimWords, proofReader } from '../claims';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { actBeats, citedBeat, noteWords, questDocs } from '../l2/quest';
import { questLedgerId } from '../sources';
import { rowKey, type Board } from './draft';
import { capital, quoted, SUMMARY_CHARS } from './words';

const PLAN_WORD: Readonly<Record<string, string>> = { done: 'done', partial: 'started', todo: 'not started' };
const STATE: Readonly<Record<string, CoverageState>> = { done: 'done', reported: 'reported', partial: 'partial', todo: 'missing' };

export interface ActName { id: string; title: string }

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
  return acts.map((a) => ({ id: a.id, title: a.label }));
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
        you: lock ? { say: `Yours to decide. ${capital(lock.reason.replace(/^open canon:\s*/, '').replace(/;.*$/, ''))}.` } : undefined,
        source: 'The campaign arc.',
      }));
    }
  }
  return map.acts.map((a) => ({ id: a.act, title: a.title }));
}
