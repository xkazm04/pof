/**
 * What a room is for, in plain words: what it shows once it has a source, and the one real way to give it one. Read
 * by the empty room and by the rooms that hold only decisions. `ask` is a request the owner hands to their agent; it
 * names a status operation that exists (`POST /api/games/<id>/status/write`), never an invented one. Pure.
 */
export interface RoomPurpose {
  shows: readonly string[];
  why: string;
  ask?: string;
  /** The empty room's headline where "nothing measures this" is the wrong word: decisions are written, not measured. */
  empty?: string;
}

const items = (what: string, id: string) =>
  `list the ${what} (name, act, state done, partial or todo, one note each) and send them with setProduction as an inventory group whose id is "${id}". That call replaces the whole inventory, so read the stored groups first and send them along unchanged. Mark as done only what is really in the build.`;

const ROOMS: Readonly<Record<string, RoomPurpose>> = {
  vision: { shows: ['The pitch in one sentence', 'Who it is for and what it should feel like', 'Scope, goal and references', 'What selling and shipping it needs'], empty: 'No vision is written down yet', why: 'A game\u2019s vision is a set of decisions: its pitch, its players, its scope and its goal. None is written down for this game.', ask: 'read the design documents and write one draft per decision with writeDecision (action "propose", with the source of each). Do not confirm any: the answers are mine.' },
  tech: { shows: ['Frame rate, memory and build size against your targets', 'The engine and tools in use', 'Tests and checks from the last run'], why: 'No measurement of the build has been recorded.', ask: 'run the build\u2019s own benchmarks and tests and record each number with recordMetric (value, unit, target, which way is better, the date of the run).' },
  combat: { shows: ['Which moves hit, how hard and how often', 'Time to kill, per weapon and enemy', 'Findings from fight simulations'], why: 'No combat table or simulation is connected to this room.', ask: 'read the code and the design documents and write one draft for each decision named systems.combat, play.verbs and play.loop with writeDecision (action "propose", with its source). Do not confirm any: the answers are mine.' },
  controls: { shows: ['Every action and the button it sits on', 'Camera rules', 'Which accessibility options exist in the build'], why: 'No input map is connected to this room.', ask: 'read the code and the design documents and write one draft for each decision named play.input, play.verbs, play.camera and systems.accessibility with writeDecision (action "propose", with its source). Do not confirm any: the answers are mine.' },
  'ai-difficulty': { shows: ['How enemies sense, choose and attack', 'What each difficulty level changes', 'What playtests found'], why: 'No difficulty table or playtest is connected to this room.', ask: 'read the code and the design documents and write one draft for each decision named play.difficulty, systems.ai and play.playtest with writeDecision (action "propose", with its source). Do not confirm any: the answers are mine.' },
  saving: { shows: ['What a save keeps, and when it is written', 'Whether an old save still loads', 'The last save and load test'], why: 'No save format or save test is connected to this room.', ask: 'read the code and the design documents and write one draft for each decision named systems.save with writeDecision (action "propose", with its source). Do not confirm any: the answers are mine.' },
  economy: { shows: ['What the player earns and spends', 'Prices and payouts per hour of play', 'Where money piles up or runs out'], why: 'No economy table is connected to this room.', ask: 'write the currencies, income and prices the game\u2019s own files state and send them with setProduction as economy items (that call replaces the stored list, so keep what is there). Leave a value out when no file states it.' },
  cutscenes: { shows: ['Every scene, in story order', 'Which are scripted, staged, voiced and in the build', 'A clip of each finished one'], why: 'Nothing in the project lists cutscenes yet, so their number is unknown, not zero.', ask: items('cutscenes', 'cutscenes') },
  codex: { shows: ['Characters, places and factions, with sources', 'The timeline, and the holes in it'], why: 'No agent has written this game\u2019s lore yet.', ask: 'collect the characters, places, threads and timeline from the story documents and send them with setLore, each with its source. List what is unclear as a hole.' },
  achievements: { shows: ['Every achievement and what unlocks it', 'Which are wired and tested'], why: 'Nothing in the project lists achievements yet.', ask: 'list the achievements the game\u2019s files define and send them with setProduction as achievements.' },
  'llm-cost': { shows: ['What the models cost, by task and by day'], why: 'No model run has been recorded yet.' },
  'game-history': { shows: ['The latest changes, day by day', 'How many files are new, changed and removed'], why: 'Git did not answer for the game\u2019s folder. Poof asks again within the hour.' },
};

export function roomPurpose(room: string | undefined, title: string): RoomPurpose {
  const known = room ? ROOMS[room] : undefined;
  if (known) return known;
  const name = title.toLowerCase();
  return {
    shows: [`Every entry of ${name}, one row each`, 'What is done, half done and missing', 'A picture or a sound of each finished one'],
    why: `Nothing in the project lists ${name} yet, so the number is unknown, not zero.`,
    ...(room ? { ask: items(name, room) } : {}),
  };
}

/** The request as the owner pastes it into the agent's chat. */
export const agentRequest = (gameId: string, title: string, ask: string): string => `In Poof, for the game "${gameId}", fill the room "${title}": ${ask}`;
