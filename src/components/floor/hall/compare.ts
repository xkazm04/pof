/** What the match-cut compare shows for a matter (prototype `match.js` `open` / `opponent`), pure. */
import type { Entry } from './docket';
import type { Draft } from './reply';
import { opponentOf, type CompareItem, type CompareState } from './MatchCompare';
import { wordlessOf } from './reply';
import { isThought, thoughtPickOrder } from './thoughtModel';

export function compareItems(e: Entry): CompareItem[] {
  if (e.choices.length) {
    return e.choices.map((c) => ({
      id: c.id, label: c.label, ref: c.label, round: 0, title: c.title, text: c.then,
      recorded: c.study ? `${c.studyOf ?? ''} · ${c.study.ref}: ${c.study.summary}` : undefined, cover: c.study?.cover, clip: c.study?.clip,
    }));
  }
  return e.variants.map((v) => ({ id: v.id, label: v.label, ref: v.ref, round: v.round, title: v.summary, text: v.body, cover: v.cover, clip: v.clip, variant: v }));
}

/** The opening state: the focused take (or the held, picked, chosen, kept, first one) against its opponent. */
export function openCompare(e: Entry, q: Draft, items: CompareItem[], focusId: string | undefined, pair: boolean): CompareState {
  const now = items.filter((x) => !e.rounds.length || x.round === q.round);
  const pool = now.length ? now : items;
  const left = items.find((x) => x.id === focusId) ?? pool.find((x) => x.id === q.hold) ?? pool.find((x) => x.variant?.picked)
    ?? pool.find((x) => x.id === q.pick) ?? pool.find((x) => x.variant?.verdict === 'keep') ?? pool[0];
  const leftId = left?.id ?? '';
  const right = opponentOf(pool.length > 1 ? pool : items, leftId);
  const paired = pair && right !== leftId;
  return { left: leftId, right, pair: paired, wipe: paired && e.choices.length > 0 };
}

/** The ids 1-9 choose on a matter, in screen order. */
export function pickOrder(e: Entry, q: Draft): string[] {
  if (e.choices.length) return [...e.choices.map((c) => c.id), ...wordlessOf(e)];
  if (isThought(e)) return thoughtPickOrder(e);
  if (e.kind === 'op' && (e.gate || e.stale) && e.op?.open) return ['recheck', 'review'];
  if (e.kind === 'voice') {
    const rd = e.voiceRounds.find((r) => r.n === q.round);
    return (rd ? rd.takes : e.temp).map((t) => t.id);
  }
  const rd = e.rounds.find((r) => r.n === q.round) ?? e.rounds.at(-1);
  return rd ? rd.variants.map((v) => v.id) : wordlessOf(e);
}
