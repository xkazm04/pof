/* The statuses and numbers the Crate's copy prints, read from @m/content/facts wherever FACTS has the claim,
   so the Crate and Ink to Life cannot disagree. A claim FACTS does not carry keeps the prototype's status,
   written out here (and only here) with the word `prototype`. */
import { FACTS, type Provider, type Status } from '@m/content/facts';

/** The prototype's class for each status: `<em class="st now">`. */
export const ST_CLASS: Readonly<Record<Status, string>> = { today: 'now', building: 'dev', planned: 'plan', designing: 'des' };

/** The status of a test claim, by the list FACTS files it under. Fails the build if FACTS lost the claim. */
export function testStatus(claim: string): Status {
  for (const s of ['today', 'building', 'planned'] as const) if (FACTS.tests[s].includes(claim)) return s;
  throw new Error(`FACTS.tests has no claim "${claim}"`);
}

/** The status of a named provider (image or audio), matched on the start of its name. */
export function providerStatus(list: readonly Provider[], name: string): Status {
  const p = list.find((x) => x.name === name || x.name.startsWith(name + ' '));
  if (!p) throw new Error(`FACTS has no provider "${name}"`);
  return p.status;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** A small count in words ("ten areas"), as the prototype wrote it. */
export const inWords = (n: number): string => WORDS[n] ?? String(n);

const mode = (id: (typeof FACTS.modes)[number]['id']): Status => {
  const m = FACTS.modes.find((x) => x.id === id);
  if (!m) throw new Error(`FACTS has no mode "${id}"`);
  return m.status;
};

/** Every status the Crate prints, by where it is printed. */
export const STATUS = {
  start: FACTS.chapters.start,
  newGame: FACTS.onboarding.newGame.status,
  knowHow: mode('know-how'),
  projectHub: mode('project-hub'),
  fullStudio: mode('full-studio'),
  understanding: FACTS.chapters.understanding,
  storyWalk: testStatus('story graphs walked for dead ends'),
  simulators: testStatus('combat, encounter and economy simulators'),
  simulatedPlayers: testStatus("simulated players walking the project's screens (golden paths)"),
  playthroughs: testStatus('playthrough simulation at scale'),
  compare: FACTS.generatorComparison,
  webEngine: FACTS.shipping.webEngine,
  development: FACTS.chapters.development,
  certification: FACTS.shipping.certification,
  steam: FACTS.shipping.steam,
  pricing: FACTS.pricing.status,
  shipKnowledge: FACTS.shipping.shipKnowledge,
  codexImage: providerStatus(FACTS.imageProviders, 'Codex'),
  higgsfield: providerStatus(FACTS.imageProviders, 'Higgsfield'),
  leonardo: providerStatus(FACTS.imageProviders, 'Leonardo AI'),
  elevenLabs: providerStatus(FACTS.audioProviders, 'ElevenLabs'),
  codexAudio: providerStatus(FACTS.audioProviders, 'Codex'),
  /* No field in FACTS for these claims: the prototype's statuses. */
  castSheets: 'today' as Status, // prototype: "Character sheets and casts that keep one look."
  provenance: 'today' as Status, // prototype: "Every picture remembers which service and model made it."
  soundCast: 'today' as Status, // prototype: "Songs, effects and a cast voice for every character."
  engines: 'today' as Status, // prototype: "Works with Godot and Unreal Engine 5."
  steamTracking: 'building' as Status, // prototype: "One game tracks its 27 steps now."
} satisfies Record<string, Status>;

export const NUM = {
  starters: FACTS.onboarding.newGame.starters,
  craftSubjects: FACTS.craftSubjects,
  statusDecisions: FACTS.statusDecisions,
  decisionAreas: inWords(FACTS.decisionAreaCount),
  goldenScenarios: FACTS.goldenScenarios,
  steamMilestones: FACTS.steamMilestones,
  steamNoneDone: FACTS.steamMilestonesDone === 0,
};
