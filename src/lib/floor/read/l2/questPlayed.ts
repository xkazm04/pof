/**
 * Server-only: "Played in the game", the one step of a quest that no file of the quest can show. The newest test of the
 * quest an agent recorded speaks alone: Done when it passed and its file stands, as a decision's check is proven. With
 * no test, what the act plan marks on the beats that cite the quest is a report, never proof.
 */
import { questReports, type QuestReport } from '@/lib/game-status/questEvidence';
import { unprovenReasons, type ProofRead } from '@/lib/game-status/proof';
import type { QuestPackage } from '@/lib/games/gtai-quest/types';
import { proofReader } from '../claims';
import { dayWords, trunc } from '../derive';
import { perRead, type FloorGame } from '../game';
import { beatKey, citations, type ActBeat } from './questCite';
import type { QuestStep } from './questProduction';

const step = (state: string, detail: string): QuestStep => ({ key: 'inGame', label: 'Played in the game', state, detail: trunc(detail, 600) });

/** The day the test ran, else the day it was recorded. */
const dayOf = (r: QuestReport): string => dayWords(/^\d{4}-\d{2}-\d{2}/.test(r.checked ?? '') ? r.checked as string : r.at);

function ofReport(r: QuestReport, read: ProofRead): QuestStep {
  const test = `\u201c${r.name}\u201d on ${dayOf(r)}`;
  const file = r.run_ref ? ` It wrote ${r.run_ref}.` : '';
  if (r.passed !== 1) return step('partial', `The last test of it did not pass: ${test}.${file}`);
  const why = unprovenReasons([r], true, read);
  if (!why.length) return step('done', `Passed the test ${test}.${file}`);
  return step('reported', `Reported by the test ${test}, not proven. ${why.join(' ').replace(/The check\b/g, 'The test')}`);
}

/** `said` is, for each beat of the quest, the states the act plan gives the beats that cite it. */
function ofPlan(said: readonly (readonly string[])[]): QuestStep {
  const total = said.length;
  const done = said.filter((s) => s.includes('done')).length;
  const none = 'No test of the quest has been recorded.';
  if (total && done === total) return step('reported', `The act plan marks ${total === 1 ? 'its one beat' : `all ${total} beats`} done. ${none}`);
  if (done) return step('partial', `The act plan marks ${done} of ${total} beats done. ${none}`);
  if (said.some((s) => s.includes('partial'))) return step('partial', `The act plan marks beats of it as started, none as done. ${none}`);
  return step('missing', 'Nobody has reported this quest running in the game.');
}

export function playedStep(game: FloorGame, questId: string, docs: readonly QuestPackage[], acts: readonly ActBeat[]): QuestStep {
  const report = perRead(game, 'quest-reports', () => questReports(game.db, game.dataIds)).get(questId);
  if (report) return ofReport(report, proofReader(game));
  const cites = citations(game, docs, acts);
  const beats = docs.find((d) => d.id === questId)?.beats ?? [];
  return ofPlan(beats.map((b) => (cites.get(beatKey(questId, b.id)) ?? []).map((a) => a.beat.state)));
}
