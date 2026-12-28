// The words the runtime writes: the drawing's description per scene, the blueprint stage notes and the close
// reading ("Stylized art") per scene. The prototype's copy, with the numbers and statuses from FACTS and the two
// added scenes (quest, story decision) at 9 and 10. Everything here is set with textContent.
import { FACTS, STATUS_LABEL } from '@m/content/facts';
import { AUDIO, IMAGE, inWords, providerStatus } from '@m/content/words';

/** The artwork's aria-label after "Stylized art. ", per scene. */
export const SUMMARIES: readonly string[] = [
  'A robot cat with a giant pen touches down beside the Poof crate.',
  'A book, a server and a computer spring out of the crate.',
  'A castle rises through the page above a hidden treasure.',
  'A winged guardian flies up out of the castle.',
  'Three contrasting treatments of the same lightning shield.',
  'Headphones and a spinning record with a guardian on its label.',
  'A knight tries to dodge the guardian.',
  'A blueprint surrounds the guardian with six connected steps.',
  'A second path brings the shield into the same battle.',
  'A third blueprint lays a map of the quest in the middle of six steps.',
  'A signpost at the gate points two ways, inside a fourth blueprint.',
  'The guardian breathes fire. It rebounds off the shield.',
  'Fighting opens the vault. Negotiating hits a dead end.',
  'The guardian and the knight share the cover of a proposed game.',
  'The same fight, inside a browser on the creator’s machine.',
  'The cat leaps back out with a gamepad.',
];

/** A blueprint stage's note, per blueprint (boss, equipment, quest, decision); RELIC and BEAST are filled in. */
export const NODES: readonly (readonly string[])[] = [
  [
    'Guard the vault. The last RELIC must stay inside.',
    'Give the BEAST a sharp silhouette and a sweep of red across the wings.',
    'Draw the face, claws and wing markings for the character sheet.',
    'Build a 3D model. Add joints for the head, wings and tail.',
    'Time the wingbeat to warn the knight before a lunge.',
    'Cast the keeper and record its warning at the gate.',
  ],
  [
    'The knight needs a way through a wall of fire.',
    'A rare shield with a red bolt, light enough to carry on a jump.',
    'Give it fire resistance. Leave the knight vulnerable to claws.',
    'Try a steel rim around the insulated core.',
    'Keep the bolt readable at inventory size.',
    'Check the block against the BEAST before packaging the item.',
  ],
  [
    'Send the knight to the vault below the keep.',
    'Mark each step on the map: the bridge, the gate, the vault.',
    'The old gatekeeper offers the job, and a warning about the BEAST.',
    'The last RELIC waits at the end.',
    'Write the page the player reads in the journal.',
    'Check that every step can be finished before packaging the quest.',
  ],
  [
    'The knight reaches the gate. The BEAST blocks the way.',
    'Fight, or talk. Each answer leads somewhere else.',
    'Carry the RELIC and the BEAST listens. Without it, the BEAST attacks.',
    'Roll to talk your way past. A failed roll starts the fight.',
    'Record both answers in the BEAST’s voice.',
    'Frame the moment the player decides.',
  ],
];

export interface Choices {
  beast: string;
  relic: string;
  tool: string;
  mode: string;
}

type Row = readonly [title: string, image: string, entries: readonly (readonly [string, string])[]];

/** The close reading of the current scene: title, the drawing to enlarge, and its notes. */
export function detailRows(frame: number, c: Choices, frameworks: readonly string[]): Row {
  const { beast, relic, tool, mode } = c;
  const guardian = beast === 'phoenix' ? 'firesong' : 'dragon';
  const formats = frameworks.slice(0, 2).join(' and ') || 'Decision story and Web action';
  const S = STATUS_LABEL;
  const rows: readonly Row[] = [
    ['Meet your agent', 'cat', [
      [S[FACTS.onboarding.newGame.status], `Your AI coding agent (such as Claude Code or OpenAI Codex) sets Poof up, starts a new game from one of ${FACTS.onboarding.newGame.starters} starters and opens it in your browser.`],
      [S[FACTS.onboarding.status], 'Bringing in a game you already have. The agent starts the studio, connects its tools and reads your files.'],
      [S.planned, 'Open-source release. Your agent already fetches Poof from its public page on GitHub.']]],
    ['Choose a setup', ({ craft: 'book', hub: 'hub', full: 'studio' } as Record<string, string>)[mode] ?? 'studio', [
      ['Know-how', `Ask about combat pacing in your engine. Your agent draws on a craft library of ${FACTS.craftSubjects} subjects and ${FACTS.craftTechniques} techniques available today.`],
      ['Project hub', 'Ask what changed in a quest. The agent keeps your decisions and their history on your machine, with the evidence.'],
      ['Full studio', 'Open the drawn Floor Plan, follow a build or compare art in a gallery. The hub runs underneath.']]],
    ['World & lore', 'castle', [
      ['The Floor Plan', `A drawn map of your whole project. It covers ${FACTS.statusDecisions} decisions across ${inWords(FACTS.decisionAreaCount)} areas, from the world and cast to release.`],
      ['Existing games', 'Your agent can cite an answer from a project file and flag a contradiction between two sources.'],
      ['In this story', `The castle holds the last ${relic}. An intruder has reached the gate.`]]],
    ['The guardian', guardian, [
      ['Character', `The ${beast} has kept watch since the castle was built.`],
      ['World', 'The bridge is the only way in. The vault is hidden below the keep.'],
      ['Conflict', `The knight wants the ${relic}. The guardian stands in the way.`]]],
    ['Art direction', tool, [
      ['Today', `Poof uses ${IMAGE.today} for images.${IMAGE.planned}`],
      [S.building, 'A comparison view for different takes on a single brief.'],
      ['The shield', 'These illustrations stand in for generator results. The bolt has to be clear even in a tiny inventory icon.']]],
    ['Sound design', 'phones', [
      ['Today', `${AUDIO.today} can supply speech and sound. Poof also has tools for music.`],
      [S.building, `Compare versions of the same alarm.${AUDIO.planned}`],
      ['Sample audio', 'Both previews are short sounds made on this page. Neither is a recording from a provider.']]],
    ['Combat rules', 'knight', [
      ['Movement', 'A dash cuts across the bridge. A double jump clears the fire.'],
      ['Today', 'Poof has bridges to Godot and Unreal Engine 5.'],
      [S.building, `Poof is developing two frameworks, each with its own player and rules: ${formats}.`]]],
    ['Boss blueprint', guardian, [
      ['Purpose', `The ${beast} protects the ${relic}. A wingbeat warns the knight before it attacks.`],
      ['Today', 'Poof’s monster pipeline covers roles, abilities, balance, concept art, a rig and a test. Generated speech is available.'],
      [S.designing, 'The illustrated process combines these parts with animation and voice acting.']]],
    ['Item blueprint', tool, [
      ['Brief', 'Make a shield that protects the knight against fire.'],
      ['Today', 'The item pipeline covers rarity, special effects, value, material, an icon, comparison, testing and engine packaging.'],
      [S.designing, 'The illustrated blueprint connects a shorter set of modules.']]],
    ['Quest blueprint', 'scroll', [
      ['Brief', `Send the knight to the vault for the last ${relic}.`],
      ['Today', 'The quest pipeline covers objectives with branches, triggers, rewards, characters and their lines, a journal page, an icon, translation, a test and engine packaging.'],
      [S.designing, 'The illustrated blueprint connects a shorter set of modules.']]],
    ['Decision blueprint', 'signpost', [
      ['Brief', `At the gate the knight can fight the ${beast} or talk.`],
      ['Today', 'The dialogue pipeline covers branches, conditions and effects, skill checks, voice scripts and the camera. Story maps are checked for dead ends.'],
      [S.designing, 'The illustrated blueprint connects a shorter set of modules.']]],
    ['Combat checks', 'knight', [
      ['Simulate a fight', 'Compare an attack with and without the shield. Can a player survive the encounter?'],
      ['Check the economy', 'Is the shield affordable by the time the knight reaches the gate?'],
      ['This example', 'The pictured clash illustrates a test. It uses a prepared outcome.']]],
    ['Walk the paths', 'book', [
      ['Today', 'Poof checks for broken branches, dead ends and places no player can reach.'],
      [S.building, `Simulated players follow key routes through a game’s screens. The goal: a set of ${FACTS.goldenScenarios} scenarios.`],
      [S.planned, 'Large-scale playthroughs and consistency checks for art and lore.']]],
    ['Steam release', guardian, [
      ['Today', 'Poof’s craft library already covers the work that goes into a release.'],
      [S.planned, `Help with shipping a game on Steam. Poof already tracks the ${FACTS.steamMilestones} release steps for one game; none is done yet.`],
      ['Concept art', 'Vault Keeper is a fictional example. The printed box imagines its cover.']]],
    ['Web release', 'laptop', [
      ['Browser engine', 'Adapt the game to play in a tab with no install.'],
      ['First check', 'Test the game on the maker’s machine.'],
      ['Before listing', 'The marketplace checks again with a one-time challenge. A person reviews every game.']]],
    ['Your machine', 'player', [
      ['Free studio', 'All development takes place on your device. Your game stays in a folder you own.'],
      ['Model use', 'Poof is free. It runs on your computer, using your own AI subscription or key. Your provider’s costs still apply.'],
      [S.planned, 'Open-source release. The sentence for your agent is in the last chapter.']]],
  ];
  return rows[frame] ?? rows[0]!;
}

/** The mix line of the sound scene: which image and sound tools are paired. */
export function mixLabels(tool: string, audio: string): [string, string] {
  const mark = (list: typeof FACTS.imageProviders, name: string) => { const s = providerStatus(list, name); return s === 'today' ? name : `${name} · ${STATUS_LABEL[s]}`; };
  const image = ({ bolt: 'Codex', wings: 'Leonardo AI', mech: 'Higgsfield' } as Record<string, string>)[tool] ?? 'Codex';
  return [mark(FACTS.imageProviders, image), mark(FACTS.audioProviders, audio === 'bells' ? 'ElevenLabs' : 'Codex')];
}
