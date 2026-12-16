/**
 * The AI block of a package manifest, and `pof.ai/1`: the messages a game and its host exchange
 * when the game asks for a model call.
 *
 * A capability says WHAT the game needs (text, image, speech) and in which order of preference the
 * host may serve it (`modes`). The host decides WHO serves it; the game never holds a key.
 */
import { z } from 'zod';
import { HttpsUrl, Slug, addDuplicateIssues, runParse, type ParseResult } from './common.ts';

export const AI_PROTOCOL = 'pof.ai/1' as const;

/** Who serves a capability: nobody (authored text only), the player's provider, the developer's endpoint, or the device. */
export const AiModeSchema = z.enum(['none', 'player', 'developer', 'device']);
export type AiMode = z.infer<typeof AiModeSchema>;

export const AiCapabilitySchema = z
  .strictObject({
    id: Slug,
    kind: z.enum(['text', 'image', 'speech']),
    /** Non-empty, no duplicates; order = preference. */
    modes: z.array(AiModeSchema).min(1, 'modes must name at least one mode'),
    /** `authored`: the game plays on without the model. `required`: the capability cannot be skipped. */
    fallback: z.enum(['authored', 'required']),
    purpose: z.string().min(1).max(200),
    maxOutputTokens: z.number().int().positive().optional(),
    developer: z.strictObject({ endpoint: HttpsUrl }).optional(),
  })
  .superRefine((c, ctx) => {
    addDuplicateIssues(ctx, c.modes, ['modes'], null, 'mode');
    if (c.modes.includes('none')) {
      if (c.modes.length !== 1) {
        ctx.addIssue({ code: 'custom', path: ['modes'], message: "a capability with mode 'none' must have exactly ['none']" });
      }
      if (c.fallback !== 'authored') {
        ctx.addIssue({ code: 'custom', path: ['fallback'], message: "a capability with mode 'none' must have fallback 'authored'" });
      }
    }
    const wantsDeveloper = c.modes.includes('developer');
    if (wantsDeveloper && c.developer === undefined) {
      ctx.addIssue({ code: 'custom', path: ['developer'], message: "modes include 'developer', so developer.endpoint is required" });
    }
    if (!wantsDeveloper && c.developer !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['developer'], message: "developer is present only when modes include 'developer'" });
    }
  });
export type AiCapability = z.infer<typeof AiCapabilitySchema>;

export const AiBlockSchema = z
  .strictObject({ capabilities: z.array(AiCapabilitySchema) })
  .superRefine((b, ctx) => {
    addDuplicateIssues(ctx, b.capabilities.map((c) => c.id), ['capabilities'], 'id', 'capability id');
  });
export type AiBlock = z.infer<typeof AiBlockSchema>;

export function parseAiBlock(input: unknown): ParseResult<AiBlock> {
  return runParse(AiBlockSchema, input);
}

/* ------------------------------------------------------------ pof.ai/1 messages */

const pof = z.literal(AI_PROTOCOL);
const messageId = z.string().min(1);

export const AiRefusalSchema = z.enum([
  'no-provider',
  'not-granted',
  'budget-exhausted',
  'provider-error',
  'timeout',
  'refused-by-player',
]);
export type AiRefusal = z.infer<typeof AiRefusalSchema>;

export const AiRequestSchema = z.strictObject({
  pof,
  type: z.literal('ai.request'),
  id: messageId,
  capability: Slug,
  input: z.strictObject({
    messages: z.array(
      z.strictObject({ role: z.enum(['system', 'user', 'assistant']), content: z.string() }),
    ),
    /** A JSON-schema object the text output must satisfy. */
    schema: z.unknown().optional(),
    image: z.strictObject({ prompt: z.string(), size: z.string().optional() }).optional(),
  }),
});
export type AiRequest = z.infer<typeof AiRequestSchema>;

const AiResultOkSchema = z.strictObject({
  pof,
  type: z.literal('ai.result'),
  id: messageId,
  ok: z.literal(true),
  output: z.strictObject({
    text: z.string().optional(),
    json: z.unknown().optional(),
    imageBlobUrl: z.string().optional(),
  }),
  ranOn: z.strictObject({ mode: AiModeSchema, provider: z.string(), model: z.string() }),
  usage: z.strictObject({
    inputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional(),
  }),
});

const AiResultRefusedSchema = z.strictObject({
  pof,
  type: z.literal('ai.result'),
  id: messageId,
  ok: z.literal(false),
  reason: AiRefusalSchema,
  detail: z.string().optional(),
});

export const AiResultSchema = z.discriminatedUnion('ok', [AiResultOkSchema, AiResultRefusedSchema]);
export type AiResult = z.infer<typeof AiResultSchema>;

export const AiStatusRequestSchema = z.strictObject({
  pof,
  type: z.literal('ai.status'),
  id: messageId,
});
export type AiStatusRequest = z.infer<typeof AiStatusRequestSchema>;

export const AiStatusResultSchema = z.strictObject({
  pof,
  type: z.literal('ai.status.result'),
  id: messageId,
  capabilities: z.record(
    z.string(),
    z.strictObject({ available: z.boolean(), mode: AiModeSchema.optional() }),
  ),
});
export type AiStatusResult = z.infer<typeof AiStatusResultSchema>;

export type AiMessage = AiRequest | AiResult | AiStatusRequest | AiStatusResult;

/** The four `type` values of `pof.ai/1`. */
export const AI_MESSAGE_TYPES = ['ai.request', 'ai.result', 'ai.status', 'ai.status.result'] as const;

/**
 * Cheap structural check: `pof === 'pof.ai/1'` and a known `type`. It does not validate the body;
 * use `parseAiMessage` before trusting any field beyond those two.
 */
export function isAiMessage(x: unknown): x is AiMessage {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as { pof?: unknown; type?: unknown };
  return o.pof === AI_PROTOCOL && (AI_MESSAGE_TYPES as readonly unknown[]).includes(o.type);
}

export const AiMessageSchema = z.discriminatedUnion('type', [
  AiRequestSchema,
  AiResultSchema,
  AiStatusRequestSchema,
  AiStatusResultSchema,
]);

export function parseAiMessage(input: unknown): ParseResult<AiMessage> {
  return runParse(AiMessageSchema, input);
}
export function parseAiRequest(input: unknown): ParseResult<AiRequest> {
  return runParse(AiRequestSchema, input);
}
export function parseAiResult(input: unknown): ParseResult<AiResult> {
  return runParse(AiResultSchema, input);
}
export function parseAiStatusRequest(input: unknown): ParseResult<AiStatusRequest> {
  return runParse(AiStatusRequestSchema, input);
}
export function parseAiStatusResult(input: unknown): ParseResult<AiStatusResult> {
  return runParse(AiStatusResultSchema, input);
}
