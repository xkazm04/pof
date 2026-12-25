/**
 * Pure: a quest's production steps in order, each with its state and the sentence that explains it. The quest's page
 * and its row in the rooms take them from here. The steps are the quest ledger's own checks; the voices are counted as
 * a step of their own, because the ledger's art check passes while every final recording is still to come.
 */
import type { LedgerQuest } from '../sources';
import { trunc } from '../derive';
import { voiceProgress, type VoiceCount } from './questVoice';
import { letThrough, STORY_CHECK, whyUnreadable } from './questVerdictWords';

export interface QuestStep { key: string; label: string; state: string; detail?: string }

const LABEL: Readonly<Record<string, string>> = {
  council: 'Story council', plan: 'Plan', guards: 'Story checks', package: 'New characters and written lines', inGame: 'Played in the game',
};
export { STORY_CHECK };
const NOT_PLAYED = 'No recording or test of this quest running in the game has been handed in yet.';

function stateOf(key: string, status: string, detail: string): string {
  if (status === 'pass') return 'done';
  if (key === 'inGame' && /no runtime evidence/.test(detail)) return 'missing';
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
  if (key === 'inGame' && /no runtime evidence/.test(d)) return NOT_PLAYED;
  const m = key === 'package' ? /^(\d+) new character\(s\) with art \u00B7 (\d+) lines/.exec(d) : null;
  if (m) return `${m[1]} new ${m[1] === '1' ? 'character has its' : 'characters have their'} art, and ${m[2]} lines are written.`;
  return trunc(d.replace('character(s)', 'characters'), 600);
}

/** The story checks, with what did not pass and was let through: that never reads as passed. */
function checksWords(q: LedgerQuest, detail: string | undefined): string | undefined {
  const verdict = q.snapshot.guards.verdict;
  const through = letThrough(verdict, q.snapshot.guards.overrides);
  if (!verdict || !through.length) return detail;
  const passed = verdict.guards.filter((g) => g.state === 'green').length;
  const counted = `${passed} of ${verdict.guards.length} checks passed.`;
  const rest = detail && !/checks passed\.|guards (clear|passed)/.test(detail) ? ` ${detail}` : '';
  return trunc(`${counted}${rest} ${through.map((t) => `Let through by you: ${t.title}. Your reason: ${t.reason.replace(/\.$/, '')}.`).join(' ')}`, 600);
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
  return { key: s.key, label, state: stateOf(s.key, s.acceptance.status, raw), ...(detail ? { detail } : {}) };
}

export function questProduction(q: LedgerQuest | undefined, voice: VoiceCount): QuestStep[] {
  const steps = q ? q.steps.map((s) => stepOf(q, s)) : [];
  if (!voice.lines) return steps;
  const v = voiceProgress(voice);
  const at = steps.findIndex((s) => s.key === 'inGame');
  steps.splice(at < 0 ? steps.length : at, 0, { key: 'voices', label: 'Voices', state: v.state, detail: v.text });
  return steps;
}
