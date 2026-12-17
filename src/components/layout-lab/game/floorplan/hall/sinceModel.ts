/**
 * "Since your last visit": the history lines newer than the owner's last visit (first visit: since onboarding), grouped
 * by kind into a short numbered sequence, oldest group first ("Drafted 56 decisions", "Raised 11 problems",
 * "Imported 2,115 assets", "Applied your 3 answers"). Pure; the visit time comes from `useLastVisit`.
 */
import type { HistoryEntry } from '@pof-std/contracts';
import { isYou } from '../model';

export interface SinceGroup { key: string; text: string; sub: string; n: number }

const pl = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const COUNTED = /\d[\d,]*/g;

function sumOf(entries: HistoryEntry[]): number {
  return entries.reduce((s, e) => s + Number((e.what.match(COUNTED) ?? ['0'])[0].replace(/,/g, '')), 0);
}

function words(key: string, es: HistoryEntry[]): string {
  const n = es.length;
  switch (key) {
    case 'decision-proposed': return `Drafted ${pl(n, 'decision')}`;
    case 'decision-asked': return `Asked ${pl(n, 'question')}`;
    case 'decision-confirmed': return `Confirmed ${pl(n, 'decision')}`;
    case 'decision-changed': return `Changed ${pl(n, 'answer')}`;
    case 'decision-locked': return `Locked ${pl(n, 'decision')}`;
    case 'decision-na': return `Marked ${pl(n, 'decision')} not needed`;
    case 'decision-blocked': return `Blocked ${pl(n, 'decision')}`;
    case 'decision-reopened': return `Reopened ${pl(n, 'decision')}`;
    case 'proven': return `Proved ${pl(n, 'decision')}`;
    case 'evidence-added': return `Recorded ${pl(n, 'piece of evidence', 'pieces of evidence')}`;
    case 'problem-opened': return `Raised ${pl(n, 'problem')}`;
    case 'problem-fixed': return `Fixed ${pl(n, 'problem')}`;
    case 'assets-imported': { const s = sumOf(es); return s > 0 ? `Imported ${pl(s, 'asset')}` : `Imported assets ${pl(n, 'time')}`; }
    case 'meta-set': return 'Updated the game’s facts';
    case 'view-set': return `Drew ${pl(n, 'view')}`;
    case 'owner-action': return `You sent ${pl(n, 'click')}`;
    case 'inbox-settled:applied': return `Applied your ${pl(n, 'answer')}`;
    case 'inbox-settled:failed': return `Could not apply ${pl(n, 'click')}`;
    case 'inbox-expired': return `${pl(n, 'click')} expired`;
    default: return `${pl(n, 'change')}`;
  }
}

const keyOf = (e: HistoryEntry) => (e.kind === 'inbox-settled' ? `inbox-settled:${e.to === 'applied' ? 'applied' : 'failed'}` : e.kind);

/** Groups of the lines newer than `since` (ISO), oldest group first. `history` is newest first, as the snapshot holds it. */
export function sinceGroups(history: HistoryEntry[], since: string): SinceGroup[] {
  const t = Date.parse(since);
  const fresh = history.filter((h) => !Number.isFinite(t) || Date.parse(h.at) > t).reverse();
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of fresh) groups.set(keyOf(e), [...(groups.get(keyOf(e)) ?? []), e]);
  return [...groups.entries()].map(([key, es]) => {
    const who = [...new Set(es.map((e) => (isYou(e.who) ? 'you' : e.who)))].join(' and ');
    return { key, n: es.length, text: words(key, es), sub: es.length === 1 ? es[0].what : `by ${who}` };
  });
}
