/**
 * `FloorL2`: one record's page, the Desk (prototype `data/SCHEMA-L2.md`). A union on `kind`:
 * questmap, character, zone (zones and boss arenas, with their survey captures), weapon, ability, spell, economy,
 * achievement and graphics (game level, key `_game`), plus the kinds of `model/l2/<kind>.ts` (one file per kind). The typed core is what the surfaces read; per-game detail
 * (boss sheets, zone meta, reaction tables) stays an open JSON object until a surface needs more.
 */
import { z } from 'zod';
import { SurveyItemSchema } from '@pof-std/contracts';
import { EDGE_TYPES, ECONOMY_KINDS } from '@/lib/floor/states';
import { Count, Id, JsonObjectSchema, JsonValueSchema, L1RefSchema, MediaItemSchema, RawState, ShortText, Text } from './shared';
import { LinkFields, Open, StageSchema } from './l2Base';
import { AssetSchema } from './l2/asset';
import { AudioSchema } from './l2/audio';
import { EnemySchema } from './l2/enemy';
import { EncounterSchema } from './l2/encounter';
import { GraphSchema } from './l2/graph';
import { ItemSchema } from './l2/item';
import { TableSchema } from './l2/table';
import { PipelineSchema } from './l2/pipeline';
import { QuestSchema } from './l2/quest';
import { BeatSchema } from './l2/beat';
import { DimensionSchema } from './l2/dimension';

export { StageSchema, type Stage } from './l2Base';

export const QuestNodeSchema = Open({
  id: Id,
  title: ShortText,
  kind: z.enum(['quest', 'beat', 'side', 'unlock', 'outcome']),
  act: Id.optional(),
  order: z.number().optional(),
  state: RawState,
  /** Beside a beat reported done: the proof it lacks. */
  why: Text.optional(),
  summary: Text.optional(),
  l1Id: Id.optional(),
  alsoL1Id: Id.optional(),
  parent: Id.optional(),
  source: Text.optional(),
});

export const QuestEdgeSchema = z.strictObject({
  from: Id,
  to: Id,
  type: z.enum(EDGE_TYPES),
  /** In a plan, not built: drawn dashed, the plan named. */
  proposed: z.boolean().optional(),
  /** The other end lives in another act's graph. */
  external: z.strictObject({ act: Id, questmap: Id }).optional(),
  condition: Text.optional(),
  source: Text,
});

const QuestmapSchema = Open({
  kind: z.literal('questmap'),
  l1: L1RefSchema,
  title: ShortText,
  act: Id.optional(),
  summary: Text.optional(),
  prevAct: Id.optional(),
  nextAct: Id.optional(),
  nodes: z.array(QuestNodeSchema),
  edges: z.array(QuestEdgeSchema),
  /** Nodes no source relates to anything: shown, never given an invented edge. */
  unlinked: z.array(Id).optional(),
  unlinkedNote: Text.optional(),
});

const CharacterSchema = Open({
  kind: z.literal('character'),
  l1: L1RefSchema,
  header: Open({ name: ShortText, type: ShortText, typeBasis: Text.optional(), role: Text.optional(), acts: z.array(Id).optional() }),
  pipeline: z.array(StageSchema),
  /** Enemies and bosses: stats, abilities, phases, tells. */
  sheet: JsonObjectSchema.optional(),
  coverageL1: z.record(z.string(), RawState).optional(),
});

/** A measured count with its reason; `value` absent = no source counts it (null is not zero). */
const ZoneCountSchema = z.strictObject({ value: z.union([Count, z.number()]).optional(), unit: ShortText.optional(), note: Text.optional(), source: Text.optional() });

const ZoneSchema = Open({
  kind: z.literal('zone'),
  l1: L1RefSchema,
  meta: JsonObjectSchema,
  size: z.strictObject({ value: z.union([z.number(), z.array(z.number()), ShortText]).optional(), unit: ShortText.optional(), note: Text.optional(), source: Text.optional() }),
  counts: z.record(z.string(), ZoneCountSchema),
  /** grid | rects | sectors | graph | none, with the kind's own geometry. */
  map: Open({ kind: z.enum(['grid', 'rects', 'sectors', 'graph', 'none']) }),
  media: z.array(MediaItemSchema).optional(),
  state: RawState.optional(),
  /** A planned area no source lays out. */
  absent: z.union([z.boolean(), Text]).optional(),
  /** Top-down captures of this area (`pof.survey/1` items whose `l1` is this row). */
  survey: z.array(SurveyItemSchema).optional(),
});

const ArmsShape = {
  l1: L1RefSchema,
  stats: JsonObjectSchema.optional(),
  statsSource: Text.optional(),
  pipeline: z.array(StageSchema),
  reactions: JsonObjectSchema.optional(),
};
const WeaponSchema = Open({ kind: z.literal('weapon'), ...ArmsShape });
const AbilitySchema = Open({ kind: z.literal('ability'), ...ArmsShape });
const SpellSchema = Open({ kind: z.literal('spell'), ...ArmsShape });

const EconomySchema = z.strictObject({
  kind: z.literal('economy'),
  l1: L1RefSchema,
  title: ShortText,
  item: z.enum(ECONOMY_KINDS),
  record: JsonObjectSchema,
  ...LinkFields,
  sources: z.array(Text),
});

const AchievementSchema = z.strictObject({
  kind: z.literal('achievement'),
  l1: L1RefSchema,
  title: ShortText,
  record: JsonObjectSchema,
  ...LinkFields,
  sources: z.array(Text),
});

const GraphicsSchema = Open({
  kind: z.literal('graphics'),
  l1Note: Text.optional(),
  /** The L1 rows that lead here. */
  opensFrom: z.array(JsonValueSchema).optional(),
  current: JsonObjectSchema,
  artStyle: JsonObjectSchema,
  settings: JsonObjectSchema,
  alternatives: JsonObjectSchema,
});

export const L2_KINDS = ['questmap', 'character', 'zone', 'weapon', 'ability', 'spell', 'economy', 'achievement', 'graphics',
  'asset', 'audio', 'enemy', 'encounter', 'graph', 'item', 'table', 'pipeline', 'quest', 'beat', 'dimension'] as const;
export type L2Kind = (typeof L2_KINDS)[number];

export const FloorL2ItemSchema = z.discriminatedUnion('kind', [
  QuestmapSchema, CharacterSchema, ZoneSchema, WeaponSchema, AbilitySchema, SpellSchema, EconomySchema, AchievementSchema, GraphicsSchema,
  AssetSchema, AudioSchema, EnemySchema, EncounterSchema, GraphSchema, ItemSchema, TableSchema, PipelineSchema, QuestSchema, BeatSchema, DimensionSchema,
]);
export type FloorL2Item = z.infer<typeof FloorL2ItemSchema>;

/**
 * Facts measured at ingest for one media file of the page (never probed in the browser): a GIF's per-frame ms and its
 * frame strip (a media-route URL, every frame top to bottom), an audio file's duration and peaks (0-100, one per bar).
 */
export const MediaFactsSchema = z.strictObject({
  frameMs: z.array(z.number().min(0)).max(2000).optional(),
  strip: z.string().min(1).max(1200).optional(),
  durationS: z.number().min(0).optional(),
  peaks: z.array(z.number().min(0).max(100)).max(4096).optional(),
});
export type MediaFactsRecord = z.infer<typeof MediaFactsSchema>;

/**
 * One L2 page: the game, its key in `L2.games[game][kind]`, and the record. `mediaFacts`: keyed by a media item's
 * `path`, for the files of the page that have measured facts (absent when none do).
 */
export const FloorL2Schema = z.strictObject({
  gameId: Id, key: Id, item: FloorL2ItemSchema,
  mediaFacts: z.record(z.string().min(1).max(400), MediaFactsSchema).optional(),
});
export type FloorL2 = z.infer<typeof FloorL2Schema>;

/** Which L2 pages an L1 row opens: `index[node][rowId]` -> `[{ kind, key }]` (a row can open several kinds). */
export const FloorL2IndexSchema = z.record(z.string(), z.record(z.string(), z.array(z.strictObject({ kind: z.enum(L2_KINDS), key: Id }))));
export type FloorL2Index = z.infer<typeof FloorL2IndexSchema>;
