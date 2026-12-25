/**
 * L1 collections from sources beyond the snapshot, ported from `derivations/l1/stage-l1.mjs` (`rtaiQuest`,
 * `dialogueRtai`) and the story builder (`app/story.js`, economy items),
 * generic over data shapes:
 *
 *  - Quests (the quest ledger): one row per quest (acceptance rolled up from its steps) and one per quest beat, with
 *    the Dialogue and voice column merged in (owner, 2026-12-21). A quest beat names the act beat that is the same
 *    moment (`actBeat`) and takes its state.
 *  - Economy items: each decision card is an item, and each economy row (written by an agent, or a flow from a currency's design) is one; items read out
 *    of the decisions' sentences by an agent are not derived here (they would arrive as agent data).
 */
import type { FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { compact, roll, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { actBeats, questDocs, twinsOf } from '../l2/quest';
import { playedStep } from '../l2/questPlayed';
import { questProduction, type QuestStep } from '../l2/questProduction';
import { whyUnreadable } from '@/lib/games/quests/whyUnreadable';
import { countVoices, questVoices, voiceProgress, type VoiceState } from '../l2/questVoice';
import type { Twin } from '@/lib/floor/model/l2/beat';
import { questLedger, type LedgerQuest } from '../sources';
import { F } from './snapshot';

type L1 = FloorL1;

const COV: Readonly<Record<string, L1Coverage>> = { done: 'done', reported: 'reported', partial: 'partial', missing: 'missing', todo: 'missing', 'n/a': 'n/a' };
const cov = (state: string | undefined): L1Coverage => COV[state ?? ''] ?? 'unknown';

type SaidVoice = { state: VoiceState; unsearched?: string; unplaced?: true };
const pickVoice = ({ state, unsearched, unplaced }: SaidVoice): SaidVoice => ({ state, unsearched, unplaced });

/** Quest rows (quests + quest beats), shared by Quests and the Story acts room. A quest's steps, a line's voice and a
 *  beat's state come from the functions its page uses (`l2/questProduction`, `l2/questVoice`, `l2/quest`). */
export function questRows(game: FloorGame): Row[] {
  const ledger = questLedger(game);
  if (!ledger) return [];
  const voices = questVoices(game);
  const docs = questDocs(game);
  const acts = actBeats(game);
  const written = docs.some((d) => d.lines.length);
  return ledger.quests.flatMap((q) => {
    const doc = docs.find((d) => d.id === q.questId);
    const beatsOf = (line: string) => (doc?.beats ?? []).filter((b) => b.lineIds.includes(line)).map((b) => b.id);
    const said = (doc?.lines ?? []).map((l) => ({ beats: beatsOf(l.id), ...pickVoice(voices.line(q.questId, l.id)) }));
    return rowsOfQuest(q, said, written, playedStep(game, q.questId, docs, acts), (beat) => twinsOf(game, docs, acts, q.questId, beat)[0]);
  });
}

function rowsOfQuest(q: LedgerQuest, said: readonly ({ beats: readonly string[] } & SaidVoice)[], hasLines: boolean, played: QuestStep, twin: (beat: string) => Twin | undefined): Row[] {
  const plan = q.snapshot.plan;
  const count = countVoices(said);
  const voice = voiceProgress(count);
  const steps = questProduction(q, count, played).map((s) => compact({ key: s.key, label: s.label, status: s.state, detail: trunc(s.detail, 600) }));
  // Nothing is known of a quest that can not be read, so it is filed neither as done nor as a gap.
  if (!plan.parsed) {
    return [compact({
      id: rowId.quest(q.questId), kind: 'quest', name: q.title, subtitle: 'Can not be read', act: q.act || undefined, steps, unreadable: true,
      coverage: { quest: 'unknown' }, detail: { quest: `This quest can not be read. ${whyUnreadable(plan.error)}` },
    }) as Row];
  }
  const quest = compact({
    id: rowId.quest(q.questId), kind: 'quest', name: q.title, subtitle: trunc(plan.logline, 4000), act: q.act || undefined, state: q.status || undefined,
    beats: plan.beats.length || undefined, steps,
    ...(count.lines ? { lines: count.lines, linesRecorded: count.lines - count.none - count.temporary, linesTemporary: count.temporary } : {}),
    coverage: { quest: roll(steps.map((s) => s.status)), ...(hasLines ? { voice: cov(voice.state) } : {}) },
    ...(hasLines ? { detail: { voice: voice.text } } : {}),
  }) as Row;
  const beats = plan.beats.map((b, i) => {
    const t = twin(b.id);
    const v = voiceProgress(countVoices(said.filter((l) => l.beats.includes(b.id))));
    return compact({
      id: rowId.questBeat(q.questId, b.id), kind: 'quest-beat', quest: q.questId, name: b.title, subtitle: trunc(b.summary, 4000),
      act: q.act || undefined, order: i + 1, actBeat: t?.key, coverage: { quest: cov(t?.state), ...(hasLines ? { voice: cov(v.state) } : {}) },
      detail: { quest: t ? [`As marked in the act plan, under "${t.title}".`, t.why].filter(Boolean).join(' ') : 'No beat of the act plan names it, so nothing says how far it is.', ...(hasLines ? { voice: v.text } : {}) },
    }) as Row;
  });
  return [quest, ...beats];
}

export function questsCollection(game: FloorGame, title: string): L1 | null {
  const ledger = questLedger(game);
  if (!ledger) return null;
  const rows = questRows(game);
  const hasLines = rows.some((r) => r.coverage.voice !== undefined);
  return {
    gameId: game.id, node: 'quests', title, real: true, kindHint: 'story',
    source: `The game\u2019s quest files${hasLines ? ', what each quest\u2019s checks said, and the recorded voice takes' : ' and what each quest\u2019s checks said'}.`,
    rows,
    facets: [
      F('quest', 'Quest acceptance', 'real: the quest\'s production steps (the ledger\'s checks and its voices); a quest beat takes the state of the act beat that names it, unknown when none does', { measured: true }),
      ...(hasLines ? [F('voice', 'Dialogue and voice', 'real: the quest\'s written lines with their voices (all final -> done, some recorded or temporary -> partial, none -> missing; no lines -> n/a)', { measured: true })] : []),
    ],
    groups: { by: 'act', counts: rows.filter((r) => r.kind === 'quest').reduce<Record<string, number>>((m, r) => ({ ...m, [String(r.act ?? '(none)')]: (m[String(r.act ?? '(none)')] ?? 0) + 1 }), {}) },
  };
}

/** One economy item per decision card and per economy row (`app/story.js` `economy()`). */
export function economyItems(c: L1): NonNullable<L1['economy']> {
  const KIND: Record<string, 'source' | 'sink' | 'converter'> = { faucet: 'source', sink: 'sink', converter: 'converter' };
  const cards = (c.cards ?? []).map((r, i) => compact({
    key: `decision:${r.key ?? i}`, rowId: `c${i}`, kind: 'decision' as const, name: r.title, state: r.state,
    value: r.body, question: r.question, decision: r.key, source: r.source,
  }));
  const rows = c.rows.map((r) => {
    const flow = typeof r.type === 'string' ? KIND[r.type] : undefined;
    const value = typeof r.value === 'string' ? r.value : typeof r.percentOfBalance === 'number' ? `${+(r.percentOfBalance * 100).toFixed(1)}% of the gold held \u00B7 ${String(r.perHour)}/h` : r.baseAmount !== undefined ? `${String(r.baseAmount)} gold base \u00B7 ${String(r.perHour)}/h` : undefined;
    return compact({
      key: r.id, rowId: r.id, kind: (typeof r.ecoKind === 'string' && ['currency', 'source', 'sink', 'converter', 'flow'].includes(r.ecoKind) ? r.ecoKind : flow ?? 'flow') as 'flow',
      // An item that only a plan names is not in the game: missing, with the plan as its reason on its page.
      name: r.name, state: r.state === 'proposed' ? 'missing' : r.state ?? 'unknown', value, decision: typeof r.decision === 'string' ? r.decision : undefined,
      source: typeof r.source === 'string' ? r.source : c.source,
    });
  });
  return [...cards, ...rows];
}
