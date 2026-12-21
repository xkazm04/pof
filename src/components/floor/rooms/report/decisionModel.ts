/** The decision cards of an info room as its surfaces read them: the ruling without bookkeeping, and what is unwritten. Pure. */
import type { FloorL1 } from '@/lib/floor/types';
import { DECISION_STATES, isSettled, type DecisionState } from '@/lib/floor/states';
import { rowWords } from '@/lib/floor/model/l2/codeText';
import { parseRuling } from '@/lib/floor/model/l2/dimensionRuling';
import { groupBy, norm } from '../model/text';

export interface RoomDecision {
  /** The decision's id: the key of its page. */
  key: string;
  area: string;
  title: string;
  question?: string;
  /** The ruling or the draft without its paths and commands (the page has every word); undefined when nothing is
   *  written (never the question standing in for an answer). */
  text?: string;
  /** Every written word, for the search. */
  words: string;
  state: DecisionState;
  settled: boolean;
}

const asState = (raw: string): DecisionState => DECISION_STATES.find((s) => s === raw) ?? 'open';

export function decisionsOf(c: FloorL1): RoomDecision[] {
  return (c.cards ?? []).flatMap((card) => {
    if (!card.key) return [];
    const state = asState(card.state);
    const written = card.body !== card.question && card.body !== card.title;
    return [{ key: card.key, area: card.key.split('.')[0], title: card.title, question: card.question, text: written ? rowWords(parseRuling(card.body).text) : undefined, words: norm(`${card.title} ${card.question ?? ''} ${written ? card.body : ''}`), state, settled: isSettled(state) }];
  });
}

/** The decision a room is named for reads first; the others keep the status order. */
const LEAD: Readonly<Record<string, string>> = { combat: 'systems.combat', controls: 'play.input', economy: 'systems.economy' };
export const leadFirst = (room: string, list: readonly RoomDecision[]): RoomDecision[] =>
  [...list].sort((a, b) => Number(b.key === LEAD[room]) - Number(a.key === LEAD[room]));

export const matches = (d: RoomDecision, query: string, info: string): boolean =>
  (info === 'all' || d.state === info) && (!query || d.words.includes(query));

const TITLES: Readonly<Record<string, string>> = { vision: 'Vision', ship: 'Production and release', rights: 'Rights', tech: 'Technology', play: 'Play', systems: 'Systems', story: 'Story', look: 'Look' };
export const decisionGroups = (list: readonly RoomDecision[]) => groupBy([...list], (d) => d.area).map(([area, items]) => ({ area, title: TITLES[area] ?? area, items }));

/** How far an area is, over the whole room: what a search or a filter hides still counts. */
export function progress(all: readonly RoomDecision[], area?: string): { settled: number; of: number } {
  const mine = area ? all.filter((d) => d.area === area) : all;
  return { settled: mine.filter((d) => d.settled).length, of: mine.length };
}
