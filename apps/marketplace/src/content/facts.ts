// What Poof does, as facts with a status, for every page that makes a claim (the Crate, Ink to Life
// and the shelf). Copy lives in the pages; the numbers and statuses live here, so two pages cannot
// disagree.
//
// Source: the contest staging data for poof-what-scroll-r2, FULL-SCOPE.md and PIPELINES.md (read
// 2026-12-17). Rule from there: show the status wherever a claim is made; nothing building, planned
// or being designed is worded as shipped; never claim hosting, cloud saves or a paid tier.

/** today = works now · building = in progress · planned = intended, not started · designing = being designed. */
export type Status = 'today' | 'building' | 'planned' | 'designing';

/** The words the Crate (the desktop baseline) prints for each status. */
export const STATUS_LABEL: Readonly<Record<Status, string>> = {
  today: 'Today',
  building: 'In development',
  planned: 'Planned',
  designing: 'Being designed',
};

/**
 * Poof's public repository: the address the agent hand-off sentence names (owner decision 2026-12-19).
 * The one place it is written; the Crate's shipping label prints `POOF_REPO_SHORT`.
 */
export const POOF_REPO_URL = 'https://github.com/xkazm04/pof';

/** The repository address without its scheme (`github.com/xkazm04/pof`), for drawn labels. */
export const POOF_REPO_SHORT = POOF_REPO_URL.replace(/^https?:\/\//, '');

export interface Provider {
  readonly name: string;
  readonly status: Status;
  /** Set only where the source says more than the status (e.g. who named it). */
  readonly note?: string;
}

export interface Mode {
  readonly id: 'know-how' | 'project-hub' | 'full-studio';
  readonly name: string;
  readonly status: Status;
  readonly gives: string;
  readonly needs: string;
}

export interface DecisionState {
  readonly id: 'not-started' | 'drafted' | 'decided' | 'verified' | 'blocked' | 'not-needed';
  /** How the state is drawn. */
  readonly drawn: 'construction line' | 'pencil' | 'ink' | 'stamp' | 'hatching' | 'ghost';
  readonly meaning: string;
}

export interface Pipeline {
  readonly need: string;
  readonly name: string;
  readonly stages: readonly string[];
}

export interface Facts {
  /** Craft library size (game-production knowledge). Status: today. */
  readonly craftSubjects: number;
  readonly craftTechniques: number;
  /** Project status: decisions a game is described by, in `decisionAreaCount` areas. */
  readonly statusDecisions: number;
  readonly decisionAreaCount: number;
  /** The areas the source names; the rest are "and others". */
  readonly decisionAreasNamed: readonly string[];
  readonly decisionStates: readonly DecisionState[];
  /** Steam release milestones one game in Poof tracks; none is done yet. */
  readonly steamMilestones: number;
  readonly steamMilestonesDone: number;
  /** Golden scenarios the owner wants simulated players to walk (building). */
  readonly goldenScenarios: number;
  /**
   * Chapter-level status where the source gives one. Chapters 4 (tests), 5 (shipping) and
   * 6 (pricing) carry a status per claim instead (see `tests`, `shipping`, `pricing`).
   */
  readonly chapters: {
    readonly start: Status;
    readonly understanding: Status;
    readonly development: Status;
  };
  readonly modes: readonly Mode[];
  /** How it starts today, and the one real game it was tested on. */
  readonly onboarding: {
    readonly status: Status;
    readonly ask: string;
    readonly testedOn: string;
    readonly testedDate: string;
  };
  readonly imageProviders: readonly Provider[];
  readonly audioProviders: readonly Provider[];
  readonly threeDProviders: readonly Provider[];
  /** Comparing generators side by side for one request. */
  readonly generatorComparison: Status;
  readonly voiceCastingPipeline: Status;
  /** The existing ("legacy") pipelines, as the stages a creator walks today (written for an Unreal action-RPG). */
  readonly legacyPipelines: readonly Pipeline[];
  /** The owner's simplified boss pipeline; each stage ends in a check (a gate). Status: designing. */
  readonly simplifiedBossPipeline: readonly string[];
  readonly tests: { readonly today: readonly string[]; readonly building: readonly string[]; readonly planned: readonly string[] };
  readonly shipping: {
    readonly steam: Status;
    readonly shipKnowledge: Status;
    readonly webEngine: Status;
    readonly certification: Status;
    readonly certificationSteps: readonly string[];
  };
  readonly pricing: {
    readonly price: 'free';
    readonly decided: string;
    readonly where: string;
    readonly neverClaim: readonly string[];
  };
}

/** The craft library's size, counted 2026-12-23 (the game-production bundle of the knowledge registry). */
const CRAFT = { subjects: 95, techniques: 647 } as const;

export const FACTS: Facts = {
  craftSubjects: CRAFT.subjects,
  craftTechniques: CRAFT.techniques,
  statusDecisions: 67,
  decisionAreaCount: 10,
  decisionAreasNamed: ['vision and scope', 'world and story', 'cast', 'art', 'sound', 'systems', 'ship and stores'],
  decisionStates: [
    { id: 'not-started', drawn: 'construction line', meaning: 'not started' },
    { id: 'drafted', drawn: 'pencil', meaning: 'drafted' },
    { id: 'decided', drawn: 'ink', meaning: 'decided' },
    { id: 'verified', drawn: 'stamp', meaning: 'verified' },
    { id: 'blocked', drawn: 'hatching', meaning: 'blocked' },
    { id: 'not-needed', drawn: 'ghost', meaning: 'not needed for this game' },
  ],
  steamMilestones: 27,
  steamMilestonesDone: 0,
  goldenScenarios: 50,
  chapters: {
    start: 'building',
    understanding: 'building',
    development: 'designing',
  },
  modes: [
    {
      id: 'know-how',
      name: 'Know-how',
      status: 'today',
      gives: `the craft library (${CRAFT.subjects} subjects, ${CRAFT.techniques} techniques of game-production knowledge) and a command line`,
      needs: 'your agent; no server, no screens',
    },
    {
      id: 'project-hub',
      name: 'Project hub',
      status: 'building',
      gives: "the project's database and agent tools; the agent keeps the game's status (decisions, problems, evidence, history)",
      needs: 'your agent and a small local server; no screens',
    },
    {
      id: 'full-studio',
      name: 'Full studio',
      status: 'building',
      gives: "everything above plus the studio's screens: the Floor Plan (a drawn map of the whole project), pipelines and galleries",
      needs: 'your agent and Poof open on your computer',
    },
  ],
  onboarding: {
    status: 'building',
    ask: 'bring my game into Poof',
    testedOn: 'GTAI',
    testedDate: '2026-12-17',
  },
  imageProviders: [
    { name: 'Leonardo AI', status: 'today' },
    { name: 'Codex image generation', status: 'today', note: "used for one game's art" },
    { name: 'Higgsfield', status: 'planned', note: 'named by the owner' },
  ],
  audioProviders: [
    { name: 'ElevenLabs', status: 'today', note: 'speech and sound' },
    { name: 'Codex', status: 'planned', note: 'named by the owner' },
  ],
  threeDProviders: [
    { name: 'Tripo', status: 'today', note: 'inside the pipelines' },
    { name: 'Hunyuan', status: 'today', note: 'inside the pipelines' },
    { name: 'TRELLIS (local)', status: 'today', note: 'inside the pipelines' },
  ],
  generatorComparison: 'building',
  voiceCastingPipeline: 'building',
  legacyPipelines: [
    {
      need: 'A new boss or monster',
      name: 'bestiary',
      stages: ['Concept & Role', 'Lore / Codex', 'Stat Block', 'Resistances', 'Monster Rarity', 'Abilities', 'AI Behavior', 'Encounter Balance', 'Threat', 'Concept 2D Art', '3D & Rig', 'Sprite Render', 'Test Gate', 'Engine Packaging'],
    },
    {
      need: 'A new character',
      name: 'character',
      stages: ['Concept 2D', 'Face Gate 2D', '3D Generation', 'Face Gate 3D', 'Rig & Clips', 'Engine Import', 'Apparel', 'Playable Wire', 'Game-Tier Convert', 'Skins', 'Icon 2D Art', 'Visual Gate'],
    },
    {
      need: 'New equipment',
      name: 'items',
      stages: ['Concept Brief', 'Base Type & Rarity', 'Affixes', 'Economy (base value, power score)', 'Material', 'Icon 2D Art', 'Tooltip / Compare', 'Test Gate', 'Engine Packaging'],
    },
    {
      need: 'A new quest',
      name: 'quests',
      stages: ['Concept Brief', 'Objective Graph (with branches, e.g. a pact accepted or refused)', 'Triggers & World-State', 'Rewards', 'NPC & Dialog Binding', 'Marker / Tracker UI', 'Journal / Lore', 'Icon 2D Art', 'Localization', 'Test Gate', 'Engine Packaging'],
    },
    {
      need: 'A decision in the story tree',
      name: 'dialog trees',
      stages: ['Concept Brief', 'Branch Graph (lines, player choices, outcomes such as dismissed / hostile / unlocked)', 'Conditions & Effects', 'Skill Checks', 'VO Script', 'Camera'],
    },
  ],
  simplifiedBossPipeline: ['lore and purpose', 'art concept', '2D', '3D', 'animations', 'voice acting'],
  tests: {
    today: ['story graphs walked for dead ends', 'combat, encounter and economy simulators'],
    building: ["simulated players walking the project's screens (golden paths)", 'a golden set of 50 scenarios across genres, engines and kinds of creator'],
    planned: ['playthrough simulation at scale', 'art consistency', 'lore and canon consistency', 'an agent benchmark on game tasks'],
  },
  shipping: {
    steam: 'planned',
    shipKnowledge: 'today',
    webEngine: 'building',
    certification: 'building',
    certificationSteps: [
      "checked on the maker's machine",
      'checked again by the marketplace with a one-time seeded challenge',
      'passed by a person',
    ],
  },
  pricing: {
    price: 'free',
    decided: '2026-12-17',
    where: "All development happens on the creator's device, private, on the creator's own model tokens.",
    neverClaim: ['hosting', 'cloud saves', 'a paid tier'],
  },
};
