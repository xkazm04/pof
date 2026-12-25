/**
 * Server-only: the page of a quest that can not be read. It says why and where to look, and claims nothing else: no
 * beats, no counts, no state of any step.
 */
import { asItem, type L2Entry } from './entry';
import { compact, rowId } from '../derive';
import type { LedgerQuest } from '../sources';
import { questProduction } from './questProduction';
import { fileWords, whyUnreadable } from './questVerdictWords';
import { countVoices } from './questVoice';

export function unreadablePage(q: LedgerQuest): L2Entry {
  const id = q.questId;
  const none = countVoices([]);
  const item = asItem(`quest ${id}`, compact({
    kind: 'quest', l1: { node: 'quests', id: rowId.quest(id), name: q.title }, title: q.title, state: 'unknown',
    unreadable: `${whyUnreadable(q.snapshot.plan.error)} Look in ${fileWords(q.snapshot.origin)}.`,
    beats: [], cast: [], production: questProduction(q, none), systems: [], blockers: [],
    voice: { lines: 0, final: 0, approved: 0, outdated: 0, recorded: 0, temporary: 0, none: 0 },
    sources: [fileWords(q.snapshot.origin), 'quest step acceptance (the quest ledger)'],
  }));
  return { kind: 'quest', key: id, from: { node: 'quests', id: rowId.quest(id) }, item };
}
