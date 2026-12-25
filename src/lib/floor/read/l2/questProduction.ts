/**
 * Pure: a quest's production steps in order, each with its state and the sentence that explains it. The quest's page
 * and its row in the rooms take them from here. The steps are the quest ledger's own checks; the voices are counted as
 * a step of their own, because the ledger's art check passes while every final recording is still to come. Whether it
 * ran in the game is the last step, read from what agents recorded (`questPlayed.ts`), not from the quest's files.
 */
import type { LedgerQuest } from '../sources';
import { trunc } from '../derive';
import { voiceProgress, type VoiceCount } from './questVoice';
import { whyUnreadable } from '@/lib/games/quests/whyUnreadable';
import { letThrough, STORY_CHECK } from './questVerdictWords';

export interface QuestStep { key: string; label: string; state: string; detail?: string }

const LABEL: Readonly<Record<string, string>> = {
  council: 'Story council', plan: 'Plan', guards: 'Story checks', package: 'New characters and written lines',
};
export { STORY_CHECK };

function stateOf(status: string): string {
  if (status === 'pass') return 'done';
  return status === 'fail' || status === 'deferred' || status === 'pending' ? 'partial' : 'missing';
}

/** The story checks in words: which one stopped the quest, which could not run (the ledger's reason names it). */
function checksDetail(d: string, reason: string): string {
  const named = (ids: readonly string[]) => ids.map((g) => STORY_CHECK[g.trim()] ?? g.trim()).join('; ');
  const stopped = /^blocked by (.+)$/.exec(d);
  if (stopped) return `Did not pass: ${named(stopped[1].split(','))}.`;
  if (/unmeasured$/.test(d)) return `Not checked yet: ${named([...reason.matchAll(/(?:^unmeasured is never green: |; )(\w+) \(/g)].map((m) => m[1]))}.`;
  if (/^guards not/.test(d)) return 'Not checked yet: the quest could not be read.';
  if (/line judge report/.test(d)) return 'Nobody has judged the lines yet.';
  return d.replace(/ \u00B7 judge .*$/, '').replace(/^(\d+) guards clear$/, 'All $1 checks passed.');
}

/** A check's words without run ids, seat names and the tool's own shorthand. */
function plainDetail(key: string, d: string, reason: string): string | undefined {
  if (!d) return undefined;
  if (key === 'plan') return trunc(d.replace(/^"[^"]*" \u00B7 [\w-]+ \u00B7 /, '').replace('point(s)', 'points').replace(/ \u00B7 /g, ', '), 600);
  if (key === 'guards') return trunc(checksDetail(d, reason), 600);
  const m = key === 'package' ? /^(\d+) new character\(s\) with art \u00B7 (\d+) lines/.exec(d) : null;
  if (m) return `${m[1]} new ${m[1] === '1' ? 'character has its' : 'characters have their'} art, and ${m[2]} lines are written.`;
  return trunc(d.replace('character(s)', 'characters'), 600);
}

/** Said wherever the checks are said, when lines were changed after the judge read them. */
const changedWords = (n: number): string => (n ? `${n === 1 ? '1 line was changed after it was' : `${n} lines were changed after they were`} judged.` : '');

/** The story checks, with what did not pass and was let through: that never reads as passed. */
function checksWords(q: LedgerQuest, words: string | undefined): string | undefined {
  const changed = changedWords(q.snapshot.guards.judge.otherWords ?? 0);
  const detail = [words, changed].filter(Boolean).join(' ') || undefined;
  const verdict = q.snapshot.guards.verdict;
  const through = letThrough(verdict, q.snapshot.guards.overrides);
  if (!verdict || !through.length) return detail;
  const passed = verdict.guards.filter((g) => g.state === 'green').length;
  const counted = `${passed} of ${verdict.guards.length} checks passed.`;
  const rest = !words || /checks passed\.|guards (clear|passed)/.test(words) ? changed && ` ${changed}` : ` ${detail}`;
  return trunc(`${counted}${rest} ${through.map((t) => `Let through with a written reason: ${t.title}. Reason: ${t.reason.replace(/\.$/, '')}.`).join(' ')}`, 600);
}

function stepOf(q: LedgerQuest, s: LedgerQuest['steps'][number]): QuestStep {
  const label = LABEL[s.key] ?? s.label;
  // Nothing of an unreadable quest was checked: no step of it is done, started or missing.
  if (!q.snapshot.plan.parsed) {
    const detail = s.key === 'plan' ? `This quest can not be read. ${whyUnreadable(q.snapshot.plan.error)}` : 'Not checked: the quest can not be read.';
    return { key: s.key, label, state: 'unknown', detail };
  }
  const raw = s.acceptance.detail || s.acceptance.reason || '';
  const words = s.key === 'council' && s.acceptance.status === 'pass' ? 'Written by the story council.' : plainDetail(s.key, raw, s.acceptance.reason ?? '');
  const detail = s.key === 'guards' ? checksWords(q, words) : words;
  return { key: s.key, label, state: stateOf(s.acceptance.status), ...(detail ? { detail } : {}) };
}

export function questProduction(q: LedgerQuest | undefined, voice: VoiceCount, played: QuestStep): QuestStep[] {
  const steps = q ? q.steps.map((s) => stepOf(q, s)) : [];
  if (voice.lines) {
    const v = voiceProgress(voice);
    steps.push({ key: 'voices', label: 'Voices', state: v.state, detail: v.text });
  }
  // Nothing of an unreadable quest is known, whether it ran included.
  return [...steps, q && !q.snapshot.plan.parsed ? { ...played, state: 'unknown', detail: 'Not checked: the quest can not be read.' } : played];
}
