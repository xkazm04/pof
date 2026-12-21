/**
 * Pure: a quest's production steps in order, each with its state and the sentence that explains it. The quest's page
 * and its row in the rooms take them from here. The steps are the quest ledger's own checks; the voices are counted as
 * a step of their own, because the ledger's art check passes while every final recording is still to come.
 */
import type { LedgerQuest } from '../sources';
import { trunc } from '../derive';
import { voiceProgress, type VoiceCount } from './questVoice';

export interface QuestStep { key: string; label: string; state: string; detail?: string }

const LABEL: Readonly<Record<string, string>> = {
  council: 'Story council', plan: 'Plan', guards: 'Story checks', package: 'New characters and written lines', inGame: 'Played in the game',
};
const NOT_PLAYED = 'No recording or test of this quest running in the game has been handed in yet.';

function stateOf(key: string, status: string, detail: string): string {
  if (status === 'pass') return 'done';
  if (key === 'inGame' && /no runtime evidence/.test(detail)) return 'missing';
  return status === 'fail' || status === 'deferred' || status === 'pending' ? 'partial' : 'missing';
}

/** A check's words without run ids, seat names and the tool's own shorthand. */
function plainDetail(key: string, d: string): string | undefined {
  if (!d) return undefined;
  if (key === 'council' && /delivered/.test(d)) return 'Written by the story council, then approved.';
  if (key === 'plan') return trunc(d.replace(/^"[^"]*" \u00B7 \w+ \u00B7 /, '').replace('point(s)', 'points').replace(/ \u00B7 /g, ', '), 600);
  if (key === 'guards') return trunc(d.replace(/ \u00B7 judge .*$/, '').replace(/^(\d+) guards clear$/, 'All $1 checks passed.'), 600);
  if (key === 'inGame' && /no runtime evidence/.test(d)) return NOT_PLAYED;
  const m = key === 'package' ? /^(\d+) new character\(s\) with art \u00B7 (\d+) lines/.exec(d) : null;
  if (m) return `${m[1]} new ${m[1] === '1' ? 'character has its' : 'characters have their'} art, and ${m[2]} lines are written.`;
  return trunc(d.replace('character(s)', 'characters'), 600);
}

export function questProduction(q: LedgerQuest | undefined, voice: VoiceCount): QuestStep[] {
  const steps = (q?.steps ?? []).map((s): QuestStep => {
    const raw = s.acceptance.detail || s.acceptance.reason || '';
    const detail = plainDetail(s.key, raw);
    return { key: s.key, label: LABEL[s.key] ?? s.label, state: stateOf(s.key, s.acceptance.status, raw), ...(detail ? { detail } : {}) };
  });
  if (!voice.lines) return steps;
  const v = voiceProgress(voice);
  const at = steps.findIndex((s) => s.key === 'inGame');
  steps.splice(at < 0 ? steps.length : at, 0, { key: 'voices', label: 'Voices', state: v.state, detail: v.text });
  return steps;
}
