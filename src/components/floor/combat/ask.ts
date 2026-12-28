import type { CombatResult } from '@/lib/floor/model/combat';

/** The requests the owner copies and gives to the agent that works on the game. */
export const askForTest = (gameId: string): string =>
  `In Poof, the game "${gameId}" has no combat test. Measure in the game itself how long each weapon takes to kill each enemy, without working any number out from the damage rules, save the result as a file in the game's folder and record it in Poof. Read the Poof guide topic "combat" and use the op "recordCombat".`;

const NAMES = 20;
const some = (names: readonly string[]): string => `${names.slice(0, NAMES).join(', ')}${names.length > NAMES ? ` and ${names.length - NAMES} more` : ''}`;

/** A test that is there and may be old or leaves something out: the same again, beside it, so that the page can compare the two. */
export function askAgain(gameId: string, { title, file, older, unmeasured }: Pick<CombatResult, 'title' | 'file' | 'older' | 'unmeasured'>): string {
  const why = [...older,
    ...(unmeasured.weapons.length ? [`It leaves out these weapons of the game: ${some(unmeasured.weapons)}.`] : []),
    ...(unmeasured.enemies.length ? [`It leaves out these enemies of the game: ${some(unmeasured.enemies)}.`] : [])];
  return `In Poof, run the combat test "${title}" (${file}) of the game "${gameId}" again. ${why.join(' ')} Measure in the game itself, without working any number out from the damage rules. Save the result as a new file in the game's folder and record it in Poof under a new id, so that Poof shows what is different from the last run. Read the Poof guide topic "combat" and use the op "recordCombat".`;
}

export const askAbout = (gameId: string, sentence: string): string => `In Poof, the Combat lab of the game "${gameId}" says: ${sentence} `;
