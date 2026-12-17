/**
 * `pof.dimensions/1` - the design decisions a game's status is measured against: eight areas, each
 * holding the decisions ("dimensions") a game has to settle before it ships. A dimension id is
 * `<area>.<key>`. `DEFAULT_DIMENSIONS` is the base set (copied from the tested blueprint list,
 * `pof.blueprint-dimensions/0`); a genre pack adds decisions with `extendDimensions`, never by
 * editing the base, and a duplicate id is refused.
 *
 * `who` says who settles a decision: `ask` = the owner answers it, `propose` = the agent drafts an
 * answer the owner confirms, `derive` = the agent works it out from the game itself (the owner
 * still confirms). `applies` is `'all'` or the genre tags it applies to; `minComplexity` is the
 * smallest project size (1..3) that needs it. Both are guidance for onboarding: a decision that
 * does not apply to a game is marked `na` in its status, not dropped from the set.
 */
import { z } from 'zod';
import { addDuplicateIssues, runParse, type ParseResult } from './common.ts';

export const DIMENSIONS_FORMAT = 'pof.dimensions/1' as const;

const AreaId = z.string().regex(/^[a-z][a-z0-9]{1,31}$/, 'must be an area id: [a-z][a-z0-9]{1,31}');
/** `<area>.<key>`: a lowercase area id, a dot, then a camelCase key (`ship.storePage`). */
export const DimensionId = z
  .string()
  .regex(/^[a-z][a-z0-9]{1,31}\.[a-z][A-Za-z0-9]{1,47}$/, 'must be a dimension id: <area>.<camelCaseKey>');

export const DimensionWhoSchema = z.enum(['ask', 'propose', 'derive']);
export type DimensionWho = z.infer<typeof DimensionWhoSchema>;

export const DimensionAreaSchema = z.strictObject({
  id: AreaId,
  label: z.string().min(1),
  purpose: z.string().min(1),
});
export type DimensionArea = z.infer<typeof DimensionAreaSchema>;

export const DimensionSchema = z.strictObject({
  id: DimensionId,
  area: AreaId,
  label: z.string().min(1),
  question: z.string().min(1),
  who: DimensionWhoSchema,
  applies: z.union([z.literal('all'), z.array(z.string().min(1)).min(1)]),
  minComplexity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  dependsOn: z.array(DimensionId),
});
export type Dimension = z.infer<typeof DimensionSchema>;

export const DimensionSetSchema = z
  .strictObject({
    format: z.literal(DIMENSIONS_FORMAT),
    areas: z.array(DimensionAreaSchema).min(1),
    dimensions: z.array(DimensionSchema).min(1),
  })
  .superRefine((set, ctx) => {
    addDuplicateIssues(ctx, set.areas.map((a) => a.id), ['areas'], 'id', 'area id');
    addDuplicateIssues(ctx, set.dimensions.map((d) => d.id), ['dimensions'], 'id', 'dimension id');
    const areas = new Set(set.areas.map((a) => a.id));
    const ids = new Set(set.dimensions.map((d) => d.id));
    set.dimensions.forEach((d, i) => {
      if (!areas.has(d.area)) {
        ctx.addIssue({ code: 'custom', path: ['dimensions', i, 'area'], message: `unknown area ${JSON.stringify(d.area)}` });
      } else if (!d.id.startsWith(`${d.area}.`)) {
        ctx.addIssue({ code: 'custom', path: ['dimensions', i, 'id'], message: `must start with its area "${d.area}."` });
      }
      d.dependsOn.forEach((dep, j) => {
        if (!ids.has(dep)) {
          ctx.addIssue({ code: 'custom', path: ['dimensions', i, 'dependsOn', j], message: `unknown dimension ${JSON.stringify(dep)}` });
        }
      });
    });
  });
export type DimensionSet = z.infer<typeof DimensionSetSchema>;

export function parseDimensions(input: unknown): ParseResult<DimensionSet> {
  return runParse(DimensionSetSchema, input);
}

/** What a genre pack adds: new areas (optional) and new decisions. Never a replacement. */
export interface DimensionExtension {
  areas?: DimensionArea[];
  dimensions: Dimension[];
}

/**
 * The base set plus a pack's additions, validated as one set. An id the base already has (area or
 * dimension) is refused with the issue at the extension's position, so a pack can never silently
 * redefine a base decision.
 */
export function extendDimensions(base: DimensionSet, extra: DimensionExtension): ParseResult<DimensionSet> {
  const baseAreas = new Set(base.areas.map((a) => a.id));
  const baseDims = new Set(base.dimensions.map((d) => d.id));
  const issues: { path: string; message: string }[] = [];
  (extra.areas ?? []).forEach((a, i) => {
    if (baseAreas.has(a.id)) issues.push({ path: `areas.${i}.id`, message: `area ${JSON.stringify(a.id)} is already in the base set` });
  });
  extra.dimensions.forEach((d, i) => {
    if (baseDims.has(d.id)) issues.push({ path: `dimensions.${i}.id`, message: `dimension ${JSON.stringify(d.id)} is already in the base set` });
  });
  if (issues.length > 0) return { ok: false, issues };
  return parseDimensions({
    format: DIMENSIONS_FORMAT,
    areas: [...base.areas, ...(extra.areas ?? [])],
    dimensions: [...base.dimensions, ...extra.dimensions],
  });
}

/** The decision states with their owner-facing labels (wire ids in `DecisionStateSchema`, `status.ts`). */
export const DECISION_STATE_LABELS = [
  { id: 'open', label: 'Not started', meaning: 'Nothing decided yet; waiting its turn.' },
  { id: 'asked', label: 'Asked now', meaning: 'The one dimension the agent is asking about right now.' },
  { id: 'proposed', label: 'Proposed', meaning: 'The agent drafted an answer; it waits for the creator to confirm or change it.' },
  { id: 'confirmed', label: 'Confirmed', meaning: 'The creator agreed. Can still change.' },
  { id: 'locked', label: 'Locked', meaning: 'The creator fixed it; agents may not change it.' },
  { id: 'evidenced', label: 'Proven', meaning: 'Backed by evidence from the game itself: a test, a build, a playthrough.' },
  { id: 'blocked', label: 'Blocked', meaning: 'Cannot move until something else is settled; names what.' },
  { id: 'na', label: 'Not needed', meaning: 'Does not apply to this game, with the reason.' },
] as const;

const DEFAULT_AREAS: DimensionArea[] = [
  { id: 'vision', label: 'Vision', purpose: 'What the game is and who it is for.' },
  { id: 'play', label: 'Play', purpose: 'What the player does, minute to minute.' },
  { id: 'story', label: 'World and story', purpose: 'Where it happens and who is in it.' },
  { id: 'systems', label: 'Systems', purpose: 'The rules that run underneath.' },
  { id: 'look', label: 'Look and sound', purpose: 'How it looks, moves and sounds.' },
  { id: 'tech', label: 'Engine and tech', purpose: 'What it is built with, where it runs, and how we know it works.' },
  { id: 'ship', label: 'Ship and production', purpose: 'Who builds it, when, at what cost, and how it reaches players.' },
  { id: 'rights', label: 'Rights', purpose: 'What it is allowed to use and say.' },
];

const DEFAULT_DIMENSION_ROWS: Dimension[] = [
  // Vision
  { id: 'vision.pitch', area: 'vision', label: 'Pitch', question: 'In one or two sentences, what is the game?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'vision.feeling', area: 'vision', label: 'Core feeling', question: 'What should a player feel after ten minutes?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'vision.audience', area: 'vision', label: 'Audience', question: 'Who is it for, and how old are they?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'vision.references', area: 'vision', label: 'References', question: 'Which games, films or books is it close to?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'vision.scope', area: 'vision', label: 'Scope', question: 'A weekend jam, a short game, or a long one?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'vision.goal', area: 'vision', label: 'Goal', question: 'For fun, a portfolio piece, or to sell?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  // Play
  { id: 'play.genre', area: 'play', label: 'Genre and type', question: 'Which genre and type fits the pitch?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'play.loop', area: 'play', label: 'Core loop', question: 'What does the player repeat, and what changes each time?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: ['vision.pitch'] },
  { id: 'play.verbs', area: 'play', label: 'Player verbs', question: 'What can the player do: talk, jump, build, shoot, choose?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: ['play.loop'] },
  { id: 'play.camera', area: 'play', label: 'Perspective', question: 'Side view, top-down, first person, third person, or text?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'play.input', area: 'play', label: 'Controls', question: 'Keyboard and mouse, gamepad, touch, or several?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: ['tech.platforms'] },
  { id: 'play.session', area: 'play', label: 'Session length', question: 'How long is one sitting?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'play.difficulty', area: 'play', label: 'Difficulty and failure', question: 'Can the player fail, and what happens when they do?', who: 'ask', applies: ['action', 'strategy', 'puzzle', 'roguelike', 'sim', 'sports', 'racing'], minComplexity: 2, dependsOn: [] },
  { id: 'play.progression', area: 'play', label: 'Progression', question: 'What grows over a playthrough: skills, story, base, unlocks?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'play.playtest', area: 'play', label: 'Human playtests', question: 'Who plays it before release, and when?', who: 'ask', applies: 'all', minComplexity: 3, dependsOn: [] },
  // World and story
  { id: 'story.setting', area: 'story', label: 'Setting', question: 'Where and when does it take place?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'story.structure', area: 'story', label: 'Story structure', question: 'Linear, branching, emergent, or no story?', who: 'ask', applies: ['story', 'rpg', 'adventure', 'visual-novel'], minComplexity: 1, dependsOn: [] },
  { id: 'story.cast', area: 'story', label: 'Characters', question: 'Who are the main characters, and what do they want?', who: 'propose', applies: ['story', 'rpg', 'adventure', 'visual-novel', 'social'], minComplexity: 1, dependsOn: [] },
  { id: 'story.world', area: 'story', label: 'World and levels', question: 'How is the world divided: scenes, levels, a map, rooms?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'story.quests', area: 'story', label: 'Content structure', question: 'How is content organised: chapters, quests, missions, runs?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: ['play.loop'] },
  { id: 'story.dialogue', area: 'story', label: 'Dialogue and voice', question: 'Written, voiced, or none? In how many languages?', who: 'propose', applies: ['story', 'rpg', 'adventure', 'visual-novel'], minComplexity: 2, dependsOn: [] },
  { id: 'story.canon', area: 'story', label: 'Canon', question: 'Which facts must never be contradicted?', who: 'derive', applies: ['story', 'rpg', 'adventure', 'visual-novel'], minComplexity: 3, dependsOn: ['story.cast'] },
  // Systems
  { id: 'systems.combat', area: 'systems', label: 'Combat', question: 'How do fights work, if there are any?', who: 'propose', applies: ['action', 'rpg', 'shooter', 'strategy', 'roguelike'], minComplexity: 2, dependsOn: [] },
  { id: 'systems.economy', area: 'systems', label: 'Economy and items', question: 'What can be earned, spent, crafted or found?', who: 'propose', applies: ['rpg', 'sim', 'strategy', 'roguelike', 'management'], minComplexity: 2, dependsOn: [] },
  { id: 'systems.ai', area: 'systems', label: 'Characters that act', question: 'How do enemies or townsfolk decide what to do?', who: 'propose', applies: ['action', 'rpg', 'shooter', 'strategy', 'sim', 'stealth'], minComplexity: 3, dependsOn: [] },
  { id: 'systems.save', area: 'systems', label: 'Save and load', question: 'Autosave, save slots, or one run with no saves?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'systems.procgen', area: 'systems', label: 'Generated content', question: 'Is any content generated: levels, loot, quests?', who: 'ask', applies: ['roguelike', 'sim', 'sandbox', 'strategy'], minComplexity: 2, dependsOn: [] },
  { id: 'systems.multiplayer', area: 'systems', label: 'Multiplayer', question: 'Alone, couch co-op, online co-op, or competitive?', who: 'ask', applies: ['multiplayer', 'co-op', 'party', 'competitive'], minComplexity: 2, dependsOn: [] },
  { id: 'systems.physics', area: 'systems', label: 'Physics', question: 'Does physics matter to play?', who: 'propose', applies: ['platformer', 'racing', 'puzzle', 'sandbox', 'sports'], minComplexity: 3, dependsOn: [] },
  { id: 'systems.accessibility', area: 'systems', label: 'Accessibility', question: 'Which options must exist: remapping, text size, colour, difficulty?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  // Look and sound
  { id: 'look.art', area: 'look', label: 'Art direction', question: 'What does it look like? Show or describe a style.', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'look.theme', area: 'look', label: 'Project theme', question: 'Poof bends its own colours to the game\'s art.', who: 'derive', applies: 'all', minComplexity: 1, dependsOn: ['look.art'] },
  { id: 'look.sources', area: 'look', label: 'Asset sources', question: 'Where do assets come from: Gravitone, generation, a store, by hand?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'look.animation', area: 'look', label: 'Animation', question: 'Sprites, rigs, motion capture, or very little motion?', who: 'propose', applies: 'all', minComplexity: 3, dependsOn: [] },
  { id: 'look.ui', area: 'look', label: 'Interface style', question: 'How do menus and the HUD look and read?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'look.music', area: 'look', label: 'Music', question: 'What should it sound like, and does it adapt to play?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'look.sfx', area: 'look', label: 'Sound effects', question: 'Which moments need sound most?', who: 'propose', applies: 'all', minComplexity: 3, dependsOn: [] },
  // Engine and tech
  { id: 'tech.engine', area: 'tech', label: 'Engine', question: 'Godot, Unity, Unreal, web, or Poof\'s story engine?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'tech.platforms', area: 'tech', label: 'Platforms', question: 'Browser, Windows, Mac, Linux, mobile, console?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'tech.repo', area: 'tech', label: 'Folder and manifest', question: 'Where does the game live? Poof writes pof.game.json there.', who: 'derive', applies: 'all', minComplexity: 1, dependsOn: ['tech.engine'] },
  { id: 'tech.build', area: 'tech', label: 'Build and run', question: 'How is it built and started, and does it boot?', who: 'derive', applies: 'all', minComplexity: 1, dependsOn: ['tech.repo'] },
  { id: 'tech.evidence', area: 'tech', label: 'Evidence', question: 'Which checks write evidence: lint, tests, boot, playthrough?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: ['tech.build'] },
  { id: 'tech.tests', area: 'tech', label: 'Tests and simulations', question: 'Which simulations run: playthroughs, art and lore checks, balance?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'tech.performance', area: 'tech', label: 'Performance budget', question: 'Which frame rate and memory on which machine?', who: 'propose', applies: 'all', minComplexity: 3, dependsOn: ['tech.platforms'] },
  { id: 'tech.playtimeAi', area: 'tech', label: 'AI at play time', question: 'Does the game use a model while it is played? Whose key pays?', who: 'ask', applies: ['ai-native'], minComplexity: 1, dependsOn: [] },
  { id: 'tech.online', area: 'tech', label: 'Online services', question: 'Accounts, leaderboards, cloud saves, servers?', who: 'ask', applies: ['multiplayer', 'competitive', 'live'], minComplexity: 3, dependsOn: [] },
  // Ship and production
  { id: 'ship.agents', area: 'ship', label: 'Agents and models', question: 'Which agents work on it, and which models do they use?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'ship.milestones', area: 'ship', label: 'Milestones', question: 'What are the first three milestones and their dates?', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'ship.budget', area: 'ship', label: 'Budget', question: 'How much may agents and generators spend per week?', who: 'ask', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'ship.team', area: 'ship', label: 'People', question: 'Solo, or with others? Who decides what?', who: 'ask', applies: 'all', minComplexity: 3, dependsOn: [] },
  { id: 'ship.cadence', area: 'ship', label: 'Working rhythm', question: 'Daytime sessions, nightly agent runs, or both?', who: 'propose', applies: 'all', minComplexity: 3, dependsOn: [] },
  { id: 'ship.risks', area: 'ship', label: 'Risks', question: 'What is most likely to sink it?', who: 'derive', applies: 'all', minComplexity: 3, dependsOn: [] },
  { id: 'ship.stores', area: 'ship', label: 'Stores', question: 'Poof marketplace, itch.io, Steam, mobile stores, consoles?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'ship.price', area: 'ship', label: 'Price', question: 'Free, pay what you want, or a price?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'ship.rating', area: 'ship', label: 'Content rating', question: 'Everyone, teen or mature, and why?', who: 'propose', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'ship.disclosure', area: 'ship', label: 'AI disclosure', question: 'What was made with AI, and how is it disclosed?', who: 'derive', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'ship.storePage', area: 'ship', label: 'Store page', question: 'Copy, screenshots, trailer, capsule art.', who: 'propose', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'ship.localization', area: 'ship', label: 'Languages', question: 'Which languages at launch, and later?', who: 'ask', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'ship.postLaunch', area: 'ship', label: 'After launch', question: 'Updates, community, telemetry with consent?', who: 'propose', applies: 'all', minComplexity: 3, dependsOn: [] },
  { id: 'ship.certification', area: 'ship', label: 'Certification', question: 'Which grade must it reach before it ships?', who: 'derive', applies: 'all', minComplexity: 2, dependsOn: [] },
  // Rights
  { id: 'rights.licenses', area: 'rights', label: 'Licences', question: 'Engine, assets, fonts and music: what do their licences allow?', who: 'derive', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'rights.provenance', area: 'rights', label: 'Asset provenance', question: 'Which service and model made each asset, under which terms?', who: 'derive', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'rights.ip', area: 'rights', label: 'Original or fan work', question: 'Is it based on someone else\'s world or characters?', who: 'ask', applies: 'all', minComplexity: 1, dependsOn: [] },
  { id: 'rights.name', area: 'rights', label: 'Name check', question: 'Is the title free to use in its stores?', who: 'derive', applies: 'all', minComplexity: 2, dependsOn: [] },
  { id: 'rights.privacy', area: 'rights', label: 'Player data', question: 'What player data is collected, and where does it go?', who: 'ask', applies: ['multiplayer', 'live', 'ai-native', 'competitive'], minComplexity: 2, dependsOn: [] },
];

/** The base set: 8 areas, 65 decisions. Validated by the contract tests (`dimensions.test.ts`). */
export const DEFAULT_DIMENSIONS: DimensionSet = {
  format: DIMENSIONS_FORMAT,
  areas: DEFAULT_AREAS,
  dimensions: DEFAULT_DIMENSION_ROWS,
};

/**
 * Decision ids that moved when the set went from ten areas to eight (2026-12-17): Know-how and quality was folded
 * into the areas it measures, and Production merged into Ship. A stored row, a problem, an inbox item or a write
 * that names an old id means the new one. History lines keep the id they were written with (they are append-only);
 * readers map them through `currentDimensionId`.
 */
export const DIMENSION_RENAMES: Readonly<Record<string, string>> = {
  'knowhow.tests': 'tech.tests',
  'knowhow.playtest': 'play.playtest',
  'knowhow.certification': 'ship.certification',
  'production.agents': 'ship.agents',
  'production.milestones': 'ship.milestones',
  'production.budget': 'ship.budget',
  'production.team': 'ship.team',
  'production.cadence': 'ship.cadence',
  'production.risks': 'ship.risks',
};

/**
 * Decisions that left the status in the same change: which framework pack and which know-how rules a game follows
 * are the agent's working settings, not design decisions the owner settles. A stored row for one is kept and
 * ignored; a problem, evidence line or inbox item on one is re-homed to the decision named here.
 */
export const RETIRED_DIMENSIONS: Readonly<Record<string, string>> = {
  'knowhow.framework': 'tech.engine',
  'knowhow.rules': 'tech.tests',
};

/** The current id for `id`: itself, its rename, or `undefined` when it is retired or unknown to the base set. */
export function currentDimensionId(id: string): string | undefined {
  if (id in DIMENSION_RENAMES) return DIMENSION_RENAMES[id];
  if (id in RETIRED_DIMENSIONS) return undefined;
  return DEFAULT_DIMENSION_ROWS.some((d) => d.id === id) ? id : undefined;
}

/**
 * The display order of a set: by area (the set's area order), then the smallest project size first,
 * then the set's own order. "The first open decision" (the snapshot's `dominant`) is first in this order.
 */
export function orderedDimensions(set: DimensionSet): Dimension[] {
  const areaIndex = new Map(set.areas.map((a, i) => [a.id, i]));
  return set.dimensions
    .map((d, i) => ({ d, i }))
    .sort((x, y) => (areaIndex.get(x.d.area) ?? 0) - (areaIndex.get(y.d.area) ?? 0)
      || x.d.minComplexity - y.d.minComplexity
      || x.i - y.i)
    .map((x) => x.d);
}
