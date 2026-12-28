/** The requests the owner copies and gives to the agent that works on the game. */
const START = (gameId: string) => `In Poof, the game "${gameId}" has a Story map of its quests.`;

/** `what` is asked for each quest; `order`: also the order of the acts. */
export const askForFacts = (gameId: string, what: readonly string[], order = false): string =>
  `${START(gameId)} ${what.length ? `Some quests miss facts. Record, for each quest that lacks it, ${what.join(', ')}. ` : ''}${order ? 'Record all acts of the story in the order they are played. ' : ''}Take it from the game's own documents and files, name the source, and leave out what they do not say.`;

export const askForQuests = (gameId: string): string =>
  `In Poof, the game "${gameId}" has no quest recorded yet. Record every quest and story scene: its title, the act it belongs to, the place it happens in, its storyline, what has to be done before it, and what happens in it. Take them from the game's own documents and files, name the source of each, and leave out what they do not say.`;

/** `wrong`: what the map says is wrong with it, when anything is. */
export const askAboutQuest = (gameId: string, title: string, wrong = ''): string =>
  `${START(gameId)} About the quest "${title}": ${wrong && `${wrong} `}`;

export const askAboutProblem = (gameId: string, say: string): string =>
  `${START(gameId)} It reports this problem: ${say} Look into it in the game's own files and fix it, or say why it is right as it is.`;
