/**
 * The shape of a game's own records: what `setRecords` takes and what is stored (`./records.ts`). Client-safe.
 *
 * A game keeps its records in COLLECTIONS it names itself (items, enemies, weather presets, tracks of a racing game): no
 * list of kinds, no engine and no genre is assumed. A collection says which PARTS every record goes through, in the
 * game's own words ("Concept", "Model", "Prefab"); a record says how far each part is and what it holds.
 *
 *  - `files` and `image` are paths. Where a file lives says whose it is: in the game's folder it is the game's own, in
 *    `~/.pof/games/<id>/` it is Poof's (a concept, a reference, a capture). Poof never copies between the two.
 *  - a part's `state` is what the writer reports. `proof` names what shows it (a test run, a capture); without one the
 *    page says that none was named. A proof written again after the report no longer shows it (`ProofPrint`).
 */
import { z } from 'zod';
import { RelPath, ViewImageRefSchema } from '@pof-std/contracts';
import type { RecordOrigin } from '@/lib/series/takeOver';

const Words = (max: number) => z.string().trim().min(1).max(max);

/** A collection id: a lowercase slug without dots, so `<collection>.<record>` splits one way. */
export const CollectionId = z.string().regex(/^[a-z0-9][a-z0-9-]{1,47}$/, 'must be a lowercase id: letters, digits and "-" (2..48)');
/** A record id, as the game's own data names it (`iron_sword`, `Enemy.Wolf`). */
export const RecordId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9:._-]{0,119}$/, 'must be an id: letters, digits, ":", ".", "_" or "-" (1..120)');

export const PART_STATES = ['done', 'partial', 'todo', 'na'] as const;
export type PartState = (typeof PART_STATES)[number];

export type Json = string | number | boolean | Json[] | { [k: string]: Json };
export type JsonObject = { [k: string]: Json };

/** Data as the game wrote it, without its nulls (an absent value is an absent key). */
function clean(v: unknown): Json | undefined {
  if (typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (Array.isArray(v)) return v.map(clean).filter((x): x is Json => x !== undefined);
  if (v === null || typeof v !== 'object') return undefined;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)] as const).filter((e): e is [string, Json] => e[1] !== undefined));
}
const Data = z.record(z.string().min(1).max(120), z.unknown()).transform((v) => clean(v) as JsonObject);

/** `Assets/Art/sword.png`, or the same with a word on what it is. */
const FileSchema = z.union([RelPath, z.strictObject({ path: RelPath, what: Words(200).optional() })]).transform((f) => (typeof f === 'string' ? { path: f } : f));
export type RecordFile = { path: string; what?: string };

export const PartInputSchema = z.strictObject({ state: z.enum(PART_STATES), note: Words(2000).optional(), proof: Words(400).optional(), data: Data.optional() });
/**
 * What the file a proof names was when the part was reported done. Poof takes it; a writer can not send one. `commit`: the
 * one the game was at then, kept for a JSON file, which may be a check's result.
 */
export interface ProofPrint { path: string; home: 'game' | 'poof'; size: number; mtime: number; hash: string | null; commit?: string }
export interface StoredPart { state: PartState; note?: string; proof?: string; print?: ProofPrint; data?: JsonObject; by: string; at: string }

/** `null` clears a field, a field left out stays as it is. */
export const RecordLinkSchema = z.strictObject({ collection: CollectionId, id: RecordId, why: Words(200).optional() });
export const RECORD_LINKS_MAX = 80;

export const RecordInputSchema = z.strictObject({
  id: RecordId,
  name: Words(200).optional(),
  category: Words(120).nullish(),
  tags: z.array(Words(60)).max(24).nullish(),
  summary: Words(4000).nullish(),
  /** How far it is, for a collection without parts. */
  state: z.enum(PART_STATES).nullish(),
  image: z.union([RelPath.transform((path) => ({ path })), ViewImageRefSchema]).nullish(),
  files: z.array(FileSchema).max(80).nullish(),
  links: z.array(RecordLinkSchema).max(RECORD_LINKS_MAX).nullish(),
  data: Data.nullish(),
  /** By the part's name or id; `null` takes a part back. */
  parts: z.record(z.string(), PartInputSchema.nullable()).optional(),
  /** Where the facts were read (a path with a line or key). */
  source: Words(600).nullish(),
});
export type RecordInput = z.infer<typeof RecordInputSchema>;

/** What is stored of a record beside its id, name and times. */
export interface RecordBody {
  category?: string; tags?: string[]; summary?: string; state?: PartState;
  image?: { path: string } | { asset: string };
  files?: RecordFile[]; links?: { collection: string; id: string; why?: string }[];
  data?: JsonObject; parts?: Record<string, StoredPart>; source?: string;
  origin?: RecordOrigin;
}

export interface CollectionPart { id: string; label: string; about?: string }
/** "3D model" -> `3d-model`: a part is named the same way however it is written. */
export const partId = (label: string): string => label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const PartDecl = z.union([Words(60), z.strictObject({ label: Words(60), about: Words(300).optional() })])
  .transform((p): CollectionPart => (typeof p === 'string' ? { id: partId(p), label: p } : { id: partId(p.label), ...p }));

export const RECORDS_MAX = 500;
/** The longest one record may be, as stored JSON. */
export const RECORD_CHARS_MAX = 200_000;

export const RecordsMark = z.number().int().nonnegative();

export const SetRecordsSchema = z.strictObject({
  collection: CollectionId,
  /** The room's name ("Weather presets"); needed the first time for a collection Poof has no word for. */
  label: Words(60).optional(),
  /** What one of them is called ("Weather preset"). */
  one: Words(60).optional(),
  /** The plan's group the room stands in. */
  group: Words(60).optional(),
  about: Words(600).nullish(),
  parts: z.array(PartDecl).max(24).optional(),
  records: z.array(RecordInputSchema).max(RECORDS_MAX).optional(),
  basedOn: RecordsMark.optional(),
  reason: Words(400).optional(),
  by: z.string().optional(),
});

/**
 * Rooms another write or reader fills. A collection of the same name would stand beside the real one, so it is refused
 * with where the facts go instead.
 */
export const TAKEN_ROOMS: Readonly<Record<string, string>> = {
  vision: 'the decisions fill it (writeDecision)', tech: 'recordMetric fills it', codex: 'setLore fills it',
  acts: 'setProduction { acts } fills it', characters: 'setProduction { characters } fills it', achievements: 'setProduction { achievements } fills it',
  'combat-lab': 'the Combat lab fills it from a test result file (recordCombat)',
  'story-map': 'the Story map fills it from the quests; record them in the collection "quests"',
  economy: 'the decisions and setProduction { economy } fill it', dialogue: 'the lines of the quests fill it',
  'asset-files': 'importAssets fills it', 'llm-cost': 'Poof counts it', 'game-history': 'Poof reads it from the history of the game\u2019s folder',
  combat: 'the decisions about combat fill it; name what you record (combos, damage-types, arenas)',
  controls: 'the decisions about movement and controls fill it; name what you record (key-bindings, moves)',
  'ai-difficulty': 'the decisions about AI and difficulty fill it; name what you record (behaviours, difficulty-levels)',
  saving: 'the decisions about saving fill it; name what you record (save-points)',
};
