/**
 * What the Floor Plan tracks beside the design decisions (2026-12-19, owner's direction): the rooms the plan draws,
 * the production a game is made of, and the work agents are doing on it.
 *
 *  - `PLAN_ROOMS`: the plan's rooms are a PRESENTATION over the eight decision areas. Vision gathers the charter
 *    (vision, play, systems, ship, rights: metadata that moves rarely); Characters, Art and Sound are drawn from the
 *    production below; Daily run from the work runs. A decision lives in the room its id names in
 *    `ROOM_OF_DIMENSION`, else in its area's room. Decision ids never change.
 *  - `ProductionSchema`: the acts, the characters (each with its visual, animation and sound coverage, per item) and
 *    the inventory of everything else that is made (art and sound groups). The agent writes it from the game's files;
 *    Poof derives every count and percentage, so a room never shows a verdict nobody can check.
 *  - `WorkRunSchema`: one piece of agent work (a lane, a night, a fix), planned, started, updated and finished by the agent.
 *  - `TechMetricSchema`: the measured indicators the Tech room shows as a dashboard.
 *
 * Also the image reference every view and the production use (`ViewImageRefSchema`): a file the game serves.
 */
import { z } from 'zod';
import { IsoTime } from './common.ts';

const Short = (max: number) => z.string().min(1).max(max);

const RelImagePath = z.string().max(400).regex(
  /^(?![\\/])(?!.*(?:^|[\\/])\.\.(?:[\\/]|$))[^:*?"<>|]+\.(?:png|jpe?g|webp|gif)$/i,
  'must be a path inside the game folder to a .png, .jpg, .webp or .gif, with no ".." and no leading slash',
);

/** An image Poof serves from the game's own folder: an imported asset by id, or a path relative to the game root. */
export const ViewImageRefSchema = z.union([
  z.strictObject({ asset: z.string().min(1).max(256) }),
  z.strictObject({ path: RelImagePath }),
]);
export type ViewImageRef = z.infer<typeof ViewImageRefSchema>;

/* ------------------------------------------------------------ rooms */

export const PLAN_ROOM_IDS = ['vision', 'story', 'characters', 'run', 'art', 'sound', 'tech'] as const;
export const PlanRoomIdSchema = z.enum(PLAN_ROOM_IDS);
export type PlanRoomId = z.infer<typeof PlanRoomIdSchema>;

export interface PlanRoomDef {
  id: PlanRoomId;
  label: string;
  /** Decision areas whose decisions live here (unless `ROOM_OF_DIMENSION` moves one). */
  areas: string[];
  /**
   * What draws the room. Every source is a GENERAL shape any game fills, so a new game gets the same rooms:
   *  - `views`: the agent's views of the room's areas (Vision: the charter);
   *  - `story`: the acts in play order, each with its quests or beats (`ProductionActSchema`);
   *  - `characters`: the cast with visual, animation and sound coverage;
   *  - `art`, `sound`: the inventory groups of that room, sorted by their kind (`ART_KINDS`, `SOUND_KINDS`);
   *  - `run`: the work runs (now, planned, finished);
   *  - `tech`: the measured indicators (`TechMetricSchema`: stack, performance, build size, tests).
   */
  source: 'views' | 'story' | 'characters' | 'art' | 'sound' | 'run' | 'tech';
}

/** In plan order: the first half is the top row, the rest the bottom row. */
export const PLAN_ROOMS: readonly PlanRoomDef[] = [
  { id: 'vision', label: 'Vision', areas: ['vision', 'play', 'systems', 'ship', 'rights'], source: 'views' },
  { id: 'story', label: 'Story', areas: ['story'], source: 'story' },
  { id: 'characters', label: 'Characters', areas: [], source: 'characters' },
  { id: 'run', label: 'Daily run', areas: [], source: 'run' },
  { id: 'art', label: 'Art', areas: ['look'], source: 'art' },
  { id: 'sound', label: 'Sound', areas: [], source: 'sound' },
  { id: 'tech', label: 'Tech', areas: ['tech'], source: 'tech' },
];

/** Decisions that live in another room than their area's. */
export const ROOM_OF_DIMENSION: Readonly<Record<string, PlanRoomId>> = {
  'story.cast': 'characters',
  'look.animation': 'characters',
  'look.music': 'sound',
  'look.sfx': 'sound',
  'story.dialogue': 'sound',
};

/** The room a decision is drawn in. An area no room names goes to Vision. */
export function roomOfDecision(id: string, area: string): PlanRoomId {
  return ROOM_OF_DIMENSION[id] ?? PLAN_ROOMS.find((r) => r.areas.includes(area))?.id ?? 'vision';
}

/* ------------------------------------------------------------ production */

/** How far one piece is: `done` made and in the game, `partial` exists but temporary or incomplete, `todo` planned, `na` does not apply. */
export const CoverageStateSchema = z.enum(['done', 'partial', 'todo', 'na']);
export type CoverageState = z.infer<typeof CoverageStateSchema>;

const ItemId = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/, 'must be a lowercase id: letters, digits and "-", starting with a letter');

/** One quest or story beat of an act, as far as it is built. */
export const StoryBeatSchema = z.strictObject({
  label: Short(80),
  /** Built and playable (`done`), exists but incomplete (`partial`), only written (`todo`), cut (`na`). */
  state: CoverageStateSchema,
  note: Short(120).optional(),
});
export type StoryBeat = z.infer<typeof StoryBeatSchema>;

/** An act of the story spine, in play order: the Story room draws the spine, an act opens its beats. */
export const ProductionActSchema = z.strictObject({
  id: ItemId,
  label: Short(40),
  /** Planned play time in minutes. */
  minutes: z.number().positive().max(600).optional(),
  /** What happens, in one line. */
  summary: Short(160).optional(),
  beats: z.array(StoryBeatSchema).max(24).optional(),
});
export type ProductionAct = z.infer<typeof ProductionActSchema>;

export const CoverageItemSchema = z.strictObject({
  label: Short(60), state: CoverageStateSchema,
  /** The proof or the gap, in one line: "8 facings, project/actors/rivet/", "23 lines, TEMP". */
  note: Short(120).optional(),
});
export type CoverageItem = z.infer<typeof CoverageItemSchema>;

export const FACETS = ['visual', 'animation', 'sound'] as const;
export type Facet = (typeof FACETS)[number];
export const FACET_LABEL: Readonly<Record<Facet, string>> = { visual: 'Visual', animation: 'Animation', sound: 'Sound' };

export const FacetSchema = z.strictObject({ items: z.array(CoverageItemSchema).min(1).max(16) });

export const ProductionCharacterSchema = z.strictObject({
  id: ItemId,
  name: Short(60),
  role: Short(80).optional(),
  image: ViewImageRefSchema.optional(),
  /** The acts the character appears in, in play order; empty when not placed yet. */
  acts: z.array(ItemId).max(12),
  /** A facet left out has not been planned; a facet that does not apply holds one `na` item. */
  facets: z.strictObject({ visual: FacetSchema.optional(), animation: FacetSchema.optional(), sound: FacetSchema.optional() }),
});
export type ProductionCharacter = z.infer<typeof ProductionCharacterSchema>;

export const InventoryItemSchema = z.strictObject({
  name: Short(80), state: CoverageStateSchema,
  /** The act the piece belongs to, when it belongs to one. */
  act: ItemId.optional(),
  note: Short(120).optional(),
  /** What the piece looks like: the Art room is a gallery, so every art item should carry one. */
  image: ViewImageRefSchema.optional(),
});
export type InventoryItem = z.infer<typeof InventoryItemSchema>;

/**
 * The categories a room sorts its groups into, in the order the hall draws them. General on purpose: every game's
 * art and sound falls into these, so a group names its `kind` and the hall needs nothing game-specific.
 */
export const ART_KINDS = ['environments', 'props', 'weapons', 'hud', 'marketing', 'effects', 'other'] as const;
export const SOUND_KINDS = ['music', 'sfx', 'ambience', 'voice', 'other'] as const;
export type InventoryKind = (typeof ART_KINDS)[number] | (typeof SOUND_KINDS)[number];
export const INVENTORY_KIND_LABEL: Readonly<Record<InventoryKind, string>> = {
  environments: 'Districts and environments', props: 'Props and vehicles', weapons: 'Weapons', hud: 'HUD and menus',
  marketing: 'Store and marketing art', effects: 'Effects', music: 'Music', sfx: 'Sound effects', ambience: 'Ambience',
  voice: 'Voice lines', other: 'Other',
};

export const InventoryGroupSchema = z.strictObject({
  id: ItemId,
  room: z.enum(['art', 'sound']),
  /** One of the room's kinds (`ART_KINDS` or `SOUND_KINDS`); left out, the group sorts under `other`. */
  kind: z.enum([...new Set<InventoryKind>([...ART_KINDS, ...SOUND_KINDS])] as [InventoryKind, ...InventoryKind[]]).optional(),
  label: Short(60),
  items: z.array(InventoryItemSchema).min(1).max(60),
});
export type InventoryGroup = z.infer<typeof InventoryGroupSchema>;

/* ------------------------------------------------------------ tech indicators */

/** What an indicator measures, in the order the Tech room draws them. */
export const METRIC_KINDS = ['stack', 'perf', 'size', 'quality'] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];
export const METRIC_KIND_LABEL: Readonly<Record<MetricKind, string>> = {
  stack: 'Stack', perf: 'Performance', size: 'Build size', quality: 'Tests',
};
export const METRIC_HISTORY_MAX = 30;

/**
 * One measured indicator of the build: a version, a frame rate, a response time, a size, a pass count. The agent
 * records it each time it measures (`recordMetric`); Poof keeps the previous numeric values as `history` and derives
 * met / near / missed from `target` and `better`. A game on several devices records one indicator per device
 * (`device`), and the room lays them out side by side.
 */
export const TechMetricSchema = z.strictObject({
  id: ItemId,
  label: Short(40),
  kind: z.enum(METRIC_KINDS),
  value: z.union([z.number().finite(), Short(40)]),
  unit: Short(12).optional(),
  target: z.number().finite().optional(),
  better: z.enum(['higher', 'lower']).optional(),
  device: Short(40).optional(),
  /** Where the number comes from: the run, the commit, the file. */
  note: Short(160).optional(),
  at: IsoTime,
  history: z.array(z.strictObject({ at: IsoTime, value: z.number().finite() })).max(METRIC_HISTORY_MAX).optional(),
});
export type TechMetric = z.infer<typeof TechMetricSchema>;

const unique = (ids: string[], path: string, what: string, ctx: z.RefinementCtx) => {
  const seen = new Set<string>();
  ids.forEach((id, i) => {
    if (seen.has(id)) ctx.addIssue({ code: 'custom', path: [path, i, 'id'], message: `duplicate ${what} id ${JSON.stringify(id)}` });
    seen.add(id);
  });
};

export const ProductionBodySchema = z.strictObject({
  acts: z.array(ProductionActSchema).max(12),
  characters: z.array(ProductionCharacterSchema).max(80),
  inventory: z.array(InventoryGroupSchema).max(24),
  metrics: z.array(TechMetricSchema).max(40).default([]),
});

/** Every act a character or an item names must be one of `acts`; ids are unique. */
export function refineProduction(p: z.infer<typeof ProductionBodySchema>, ctx: z.RefinementCtx): void {
  unique(p.acts.map((a) => a.id), 'acts', 'act', ctx);
  unique(p.characters.map((c) => c.id), 'characters', 'character', ctx);
  unique(p.inventory.map((g) => g.id), 'inventory', 'group', ctx);
  unique(p.metrics.map((m) => m.id), 'metrics', 'metric', ctx);
  p.inventory.forEach((g, i) => {
    const kinds: readonly string[] = g.room === 'art' ? ART_KINDS : SOUND_KINDS;
    if (g.kind && !kinds.includes(g.kind)) ctx.addIssue({ code: 'custom', path: ['inventory', i, 'kind'], message: `kind ${JSON.stringify(g.kind)} is not one of the ${g.room} kinds: ${kinds.join(', ')}` });
  });
  const acts = new Set(p.acts.map((a) => a.id));
  const known = acts.size ? `: one of ${[...acts].join(', ')}` : ': write acts first';
  p.characters.forEach((c, i) => c.acts.forEach((a, j) => {
    if (!acts.has(a)) ctx.addIssue({ code: 'custom', path: ['characters', i, 'acts', j], message: `unknown act ${JSON.stringify(a)}${known}` });
  }));
  p.inventory.forEach((g, i) => g.items.forEach((it, j) => {
    if (it.act && !acts.has(it.act)) ctx.addIssue({ code: 'custom', path: ['inventory', i, 'items', j, 'act'], message: `unknown act ${JSON.stringify(it.act)}${known}` });
  }));
}

export const ProductionSchema = ProductionBodySchema.extend({ by: z.string().min(1), updatedAt: IsoTime }).superRefine(refineProduction);
export type Production = z.infer<typeof ProductionSchema>;

/* ------------------------------------------------------------ work runs */

/** `planned`: next up, not started; the Daily run lists it under the plan. */
export const WorkStateSchema = z.enum(['planned', 'running', 'paused', 'done', 'failed']);
export type WorkState = z.infer<typeof WorkStateSchema>;

export const WorkRunSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'must be a lowercase id'),
  title: Short(120),
  by: Short(80),
  state: WorkStateSchema,
  /** The room the work is for, when it is for one. */
  room: PlanRoomIdSchema.optional(),
  /** What is happening now, or how it ended. */
  note: Short(400).optional(),
  /** The owner's thought this run works (`dispatch.ts`), when it is one. */
  thoughtId: z.string().regex(/^t-[0-9a-f]{8}$/).optional(),
  startedAt: IsoTime,
  updatedAt: IsoTime,
  endedAt: IsoTime.optional(),
});
export type WorkRun = z.infer<typeof WorkRunSchema>;

/** A running run not updated for this long is drawn as quiet (the agent may have stopped without saying so). */
export const WORK_QUIET_MS = 2 * 60 * 60 * 1000;
/** The snapshot carries running and paused runs, and the others updated within this window. */
export const WORK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const WORK_MAX = 40;
