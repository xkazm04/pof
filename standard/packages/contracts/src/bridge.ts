/**
 * `pof.bridge/1`: the HTTP protocol between a host page and Poof Bridge, the helper on the
 * player's own computer that runs the player's subscription CLI (Claude Code, Codex).
 *
 * Routes (all JSON, all under `/pof-bridge/`):
 * - `GET  status` -> BridgeStatus. No token needed; reveals no prompt or history.
 * - `POST pair`   BridgePairRequest -> BridgePairResponse. The code is shown by the helper on the
 *   player's computer and is single-use; a device on the LAN must pair before it may call `ai`.
 *   A request from the same machine (loopback) pairs the same way, so there is one rule.
 * - `POST ai`     BridgeAiRequest (header `Authorization: Bearer <token>`) -> BridgeAiResponse.
 *
 * Refusals reuse the `pof.ai/1` vocabulary, so a host forwards them to the game unchanged.
 */
import { z } from 'zod';
import { AiRefusalSchema } from './ai.ts';
import { SemVer, Slug, runParse, type ParseResult } from './common.ts';

export const BRIDGE_PROTOCOL = 'pof.bridge/1' as const;

const pof = z.literal(BRIDGE_PROTOCOL);

/** The subscription CLIs Poof Bridge can drive. */
export const BridgeProviderSchema = z.enum(['claude-code', 'codex']);
export type BridgeProvider = z.infer<typeof BridgeProviderSchema>;

export const BridgeStatusSchema = z.strictObject({
  pof,
  version: SemVer,
  providers: z.array(
    z.strictObject({ id: BridgeProviderSchema, available: z.boolean(), detail: z.string().max(200).optional() }),
  ),
  /** Whether the caller's bearer token (if sent) is paired. */
  paired: z.boolean(),
});
export type BridgeStatus = z.infer<typeof BridgeStatusSchema>;

export const BridgePairRequestSchema = z.strictObject({
  pof,
  /** Six digits shown by the helper. */
  code: z.string().regex(/^[0-9]{6}$/, 'must be the 6-digit pairing code'),
  deviceName: z.string().min(1).max(60),
});
export type BridgePairRequest = z.infer<typeof BridgePairRequestSchema>;

export const BridgePairResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({ pof, ok: z.literal(true), token: z.string().min(32).max(200) }),
  z.strictObject({ pof, ok: z.literal(false), reason: z.enum(['bad-code', 'expired', 'too-many-tries']) }),
]);
export type BridgePairResponse = z.infer<typeof BridgePairResponseSchema>;

export const BridgeAiRequestSchema = z.strictObject({
  pof,
  gameId: Slug,
  capability: Slug,
  /** Omitted: the helper picks the first available provider. */
  provider: BridgeProviderSchema.optional(),
  input: z.strictObject({
    messages: z.array(z.strictObject({ role: z.enum(['system', 'user', 'assistant']), content: z.string() })).min(1),
    /** A JSON-schema object the text output must satisfy. */
    schema: z.unknown().optional(),
  }),
  maxOutputTokens: z.number().int().positive().optional(),
});
export type BridgeAiRequest = z.infer<typeof BridgeAiRequestSchema>;

export const BridgeAiResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    pof,
    ok: z.literal(true),
    output: z.strictObject({ text: z.string().optional(), json: z.unknown().optional() }),
    provider: BridgeProviderSchema,
    model: z.string(),
    usage: z.strictObject({
      inputTokens: z.number().int().nonnegative().optional(),
      outputTokens: z.number().int().nonnegative().optional(),
    }),
  }),
  z.strictObject({ pof, ok: z.literal(false), reason: AiRefusalSchema, detail: z.string().max(500).optional() }),
]);
export type BridgeAiResponse = z.infer<typeof BridgeAiResponseSchema>;

export function parseBridgeStatus(input: unknown): ParseResult<BridgeStatus> {
  return runParse(BridgeStatusSchema, input);
}
export function parseBridgeAiRequest(input: unknown): ParseResult<BridgeAiRequest> {
  return runParse(BridgeAiRequestSchema, input);
}
export function parseBridgeAiResponse(input: unknown): ParseResult<BridgeAiResponse> {
  return runParse(BridgeAiResponseSchema, input);
}
