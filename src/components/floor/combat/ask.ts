/** The requests the owner copies and gives to the agent that works on the game. */
export const askForTest = (gameId: string): string =>
  `In Poof, the game "${gameId}" has no combat test. Measure in the game itself how long each weapon takes to kill each enemy, without working any number out from the damage rules, save the result as a file in the game's folder and record it in Poof. Read the Poof guide topic "combat" and use the op "recordCombat".`;

export const askAbout = (gameId: string, sentence: string): string => `In Poof, the Combat lab of the game "${gameId}" says: ${sentence} `;
