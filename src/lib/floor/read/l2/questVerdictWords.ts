/**
 * Pure: what a quest's checks said, and why a quest can not be read, in words the owner reads. The names of the checks
 * are kept in one file (`checkNames.json`), which the council's choosing page reads too.
 */
import NAMES from '@/lib/games/gtai-quest/checkNames.json';
import type { GuardId, GuardOverride, QuestVerdict } from '@/lib/games/gtai-quest/types';
import type { QuestOrigin } from '@/lib/games/quests/questSnapshot';
import { trunc } from '../derive';
import { plainNote } from './noteWords';

/** The story checks by what each one asks, for every page that names one. A check without a name does not compile. */
export const STORY_CHECK: Readonly<Record<string, string>> = NAMES satisfies Record<GuardId, string>;
const checkName = (id: string): string => STORY_CHECK[id] ?? id;

/** A check's message without the tool's own shorthand. */
const plain = (m: string): string => m.replace(/\s*\(unmeasured\)/g, '').replace(/ \[[\w-]+\]$/, '').replace(/autosavePoints/g, 'save points');

/** The checks that did not pass and do not stop the quest, because a written reason lets each one through. */
export function letThrough(verdict: QuestVerdict | null | undefined, overrides: readonly GuardOverride[]): { title: string; reason: string }[] {
  return (verdict?.guards ?? []).filter((g) => g.state === 'red' && !verdict?.blockedBy.includes(g.guard))
    .map((g) => ({ title: checkName(g.guard), reason: overrides.find((o) => o.guard === g.guard && o.reason.trim())?.reason.trim() ?? 'none written' }));
}

/** What the checks noticed that stops nothing, one entry per check. */
export function warningsOf(verdict: QuestVerdict | null | undefined): { title: string; detail?: string }[] {
  return (verdict?.guards ?? []).flatMap((g) => {
    const warned = g.findings.filter((f) => f.severity === 'warn');
    // Code names leave a message; one that was nothing else leaves the check's name standing alone.
    const said = warned.flatMap((f) => plainNote(plain(f.message)) ?? []).join(' ');
    return warned.length ? [{ title: checkName(g.guard), ...(said ? { detail: trunc(said, 600) } : {}) }] : [];
  });
}

const FIELD: Readonly<Record<string, string>> = {
  act: 'which act it is in', status: 'how far it is', title: 'the title', logline: 'the one-line summary, the goal or why it exists', reward: 'the reward',
  difficulty: 'the difficulty', story: 'what it reads and changes in the story', provenance: 'where it came from', overrides: 'the checks let through',
  fingerprint: 'its giver, action, place and payoff', characters: 'a character', beats: 'a beat', lines: 'a line', mechanics: 'a system it needs',
};

/** Why a quest file can not be read, from the reader's error. */
export function whyUnreadable(error: string | undefined): string {
  const e = error ?? '';
  if (/is missing$/.test(e)) return 'The quest has no file yet.';
  if (/Unexpected end|Unterminated/i.test(e)) return 'The file is not finished: it stops in the middle.';
  if (/JSON\.|in JSON|unreadable JSON|Unexpected (token|non-whitespace)/i.test(e)) return 'The file is not written as JSON, so nothing in it can be read.';
  if (/^(quest\.json: )?expected a JSON object/.test(e)) return 'The file holds no quest.';
  if (/^schema:/.test(e)) return 'The file does not say it is a quest.';
  if (/^id:/.test(e)) return 'The name of the quest inside the file is not the name of its folder.';
  const at = /^([a-zA-Z]+)(?:\[(\d+)\])?/.exec(e);
  const field = at ? FIELD[at[1]] : undefined;
  if (!at || !field) return 'The file could not be read as a quest.';
  const which = at[2] !== undefined ? `${field.replace(/^a /, '')} ${Number(at[2]) + 1}` : field;
  return `Something is missing or written wrongly in ${which}.`;
}

/**
 * What the page says about which copy of the quest it shows; nothing when the game's copy is shown and agrees with
 * Poof's. `gameThere` is whether the game's folder could be looked in: without it nothing says the game lacks the quest.
 */
export function copyWords(o: QuestOrigin, gameThere: boolean): string | undefined {
  const broken = o.unreadable;
  if (broken?.copy === 'game' && o.from === 'poof') return `The game\u2019s copy of this quest can not be read, so this is Poof\u2019s working copy. ${broken.why}`;
  if (broken) return `${broken.copy === 'game' ? 'The game\u2019s' : 'Poof\u2019s'} copy of this quest can not be read. ${broken.why}`;
  if (o.differs?.length) return `The game\u2019s copy and Poof\u2019s working copy differ in ${o.differs.join(', ')}. This page shows ${o.from === 'game' ? 'the game\u2019s' : 'Poof\u2019s'}.`;
  if (o.from === 'game') return undefined;
  return gameThere ? 'Not in the game yet. This is Poof\u2019s working copy.' : 'This is Poof\u2019s working copy. The game\u2019s folder could not be looked in.';
}

/** Where the file of the shown copy is, for a reader who has to open it. */
export const fileWords = (o: QuestOrigin): string => `${o.file} in ${o.from === 'game' ? 'the game\u2019s' : 'Poof\u2019s'} folder`;
