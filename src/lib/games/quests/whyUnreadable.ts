/** Pure: why a quest file can not be read, in words the owner reads. */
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
  const n = at[2] !== undefined ? Number(at[2]) + 1 : undefined;
  // A list is named by which one of it: "check 1 of those let through", "beat 2".
  const which = n === undefined ? field : at[1] === 'overrides' ? `check ${n} of those let through` : at[1] === 'mechanics' ? `system ${n} of those it needs` : `${field.replace(/^a /, '')} ${n}`;
  return `Something is missing or written wrongly in ${which}.`;
}
