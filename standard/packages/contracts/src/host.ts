/**
 * `pof.host/1`: the messages a game in a sandboxed frame and its host exchange over `postMessage`.
 *
 * The frame is the game's only world: it reaches storage outside itself and the player's model
 * only through its host. Model calls ride the same channel as `pof.ai/1` messages, unchanged.
 * Every request carries an `id`; its answer carries the same `id` and either `ok: true` with the
 * result or `ok: false` with one reason from a closed vocabulary.
 *
 * Saves: the `local` store lives inside the frame and never crosses this channel; `host` and
 * `file` do. The host refuses a store the game's `pof.engine-game/1` manifest did not declare.
 */
import { z } from 'zod';
import { SaveSchema, SaveSlotSchema, SaveSummarySchema } from './save.ts';
import { SemVer, Slug, runParse, type ParseResult } from './common.ts';

export const HOST_PROTOCOL = 'pof.host/1' as const;

const pof = z.literal(HOST_PROTOCOL);
const id = z.string().min(1).max(100);

/** Why the host refused a request. */
export const HostRefusalSchema = z.enum([
  'not-declared',
  'not-found',
  'quota',
  'newer-version',
  'invalid',
  'unavailable',
  'refused-by-player',
]);
export type HostRefusal = z.infer<typeof HostRefusalSchema>;

/** Stores that cross the channel (`local` never does). */
export const HostStoreSchema = z.enum(['host', 'file']);
export type HostStore = z.infer<typeof HostStoreSchema>;

/** Fidelity tier the host suggests at start; the engine still measures its own. */
export const FidelityTierSchema = z.enum(['full', 'reduced', 'floor']);
export type FidelityTier = z.infer<typeof FidelityTierSchema>;

const refused = z.strictObject({ pof, type: z.string(), id, ok: z.literal(false), reason: HostRefusalSchema, detail: z.string().max(500).optional() });

/* ------------------------------------------------------------ game -> host */

export const HostHelloSchema = z.strictObject({ pof, type: z.literal('host.hello'), id, gameId: Slug, engineVersion: SemVer });
export const GameReadySchema = z.strictObject({ pof, type: z.literal('game.ready'), id });
export const SaveListSchema = z.strictObject({ pof, type: z.literal('save.list'), id, store: HostStoreSchema });
export const SaveGetSchema = z.strictObject({ pof, type: z.literal('save.get'), id, store: z.literal('host'), slot: SaveSlotSchema });
export const SavePutSchema = z.strictObject({ pof, type: z.literal('save.put'), id, store: HostStoreSchema, save: SaveSchema });
export const SaveDeleteSchema = z.strictObject({ pof, type: z.literal('save.delete'), id, store: z.literal('host'), slot: SaveSlotSchema });
/** Ask the host to let the player pick a save file; answered by `save.get.result`. */
export const SaveImportSchema = z.strictObject({ pof, type: z.literal('save.import'), id });

/* ------------------------------------------------------------ host -> game */

export const HostWelcomeSchema = z.strictObject({
  pof,
  type: z.literal('host.welcome'),
  id,
  /** The stores this host serves for this game (declared AND available). */
  stores: z.array(HostStoreSchema),
  /** Whether any model provider is reachable now. */
  ai: z.boolean(),
  tier: FidelityTierSchema.optional(),
});
export const HostLifecycleSchema = z.strictObject({
  pof,
  type: z.literal('host.lifecycle'),
  id,
  state: z.enum(['pause', 'resume', 'hidden', 'visible']),
});
export const SaveListResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ pof, type: z.literal('save.list.result'), id, ok: z.literal(true), slots: z.array(SaveSummarySchema) }),
  refused.extend({ type: z.literal('save.list.result') }),
]);
export const SaveGetResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ pof, type: z.literal('save.get.result'), id, ok: z.literal(true), save: SaveSchema }),
  refused.extend({ type: z.literal('save.get.result') }),
]);
/** Answers `save.put` and `save.delete`. */
export const SaveDoneSchema = z.discriminatedUnion('ok', [
  z.strictObject({ pof, type: z.literal('save.done'), id, ok: z.literal(true) }),
  refused.extend({ type: z.literal('save.done') }),
]);

export const HOST_MESSAGE_TYPES = [
  'host.hello', 'game.ready', 'save.list', 'save.get', 'save.put', 'save.delete', 'save.import',
  'host.welcome', 'host.lifecycle', 'save.list.result', 'save.get.result', 'save.done',
] as const;
export type HostMessageType = (typeof HOST_MESSAGE_TYPES)[number];

/** One schema per `type`, so a malformed message is reported at its field, not as "invalid union". */
const BY_TYPE = {
  'host.hello': HostHelloSchema,
  'game.ready': GameReadySchema,
  'save.list': SaveListSchema,
  'save.get': SaveGetSchema,
  'save.put': SavePutSchema,
  'save.delete': SaveDeleteSchema,
  'save.import': SaveImportSchema,
  'host.welcome': HostWelcomeSchema,
  'host.lifecycle': HostLifecycleSchema,
  'save.list.result': SaveListResultSchema,
  'save.get.result': SaveGetResultSchema,
  'save.done': SaveDoneSchema,
} as const satisfies Record<string, z.ZodType>;

export const HostMessageSchema = z.union(Object.values(BY_TYPE) as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]]);
export type HostMessage = { [K in keyof typeof BY_TYPE]: z.infer<(typeof BY_TYPE)[K]> }[keyof typeof BY_TYPE];

/** Cheap structural check: `pof === 'pof.host/1'` and a known `type`. Validate with `parseHostMessage` before trusting more. */
export function isHostMessage(x: unknown): x is HostMessage {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as { pof?: unknown; type?: unknown };
  return o.pof === HOST_PROTOCOL && (HOST_MESSAGE_TYPES as readonly unknown[]).includes(o.type);
}

export function parseHostMessage(input: unknown): ParseResult<HostMessage> {
  const type = typeof input === 'object' && input !== null ? (input as { type?: unknown }).type : undefined;
  const schema = typeof type === 'string' && Object.hasOwn(BY_TYPE, type) ? BY_TYPE[type as HostMessageType] : undefined;
  if (schema === undefined) {
    return { ok: false, issues: [{ path: 'type', message: `type must be one of ${HOST_MESSAGE_TYPES.join(', ')}` }] };
  }
  return runParse(schema as z.ZodType<HostMessage>, input);
}
