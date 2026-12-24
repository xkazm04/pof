/**
 * The payload of an inbox item of kind `voice` (`InboxKindSchema`, `status.ts`): what the owner did with a game's
 * voices, for the agent that makes them. `store` is the game id the voices are kept under, which the voice routes
 * take; it may differ from the game the item is for.
 */
import { z } from 'zod';

export const VOICE_EVENTS = ['asked', 'taken-back', 'round-submitted', 'cast', 'takes-judged'] as const;
export const VoiceEventSchema = z.enum(VOICE_EVENTS);
export type VoiceEvent = z.infer<typeof VoiceEventSchema>;

const Id = z.string().min(1).max(200);
const Count = z.number().int().min(0);

export const VoiceClickSchema = z.strictObject({
  event: VoiceEventSchema,
  store: Id,
  /** One plain sentence: what happened. */
  applied: z.string().min(1).max(400),
  /** Every event but `takes-judged`. */
  character: Id.optional(),
  /** `takes-judged`. */
  quest: Id.optional(),
  /** The owner's words: the direction of a request, or the comment on a round. */
  note: z.string().min(1).max(4000).optional(),
  /** `round-submitted`: the round, who was cast, and how many voices to iterate or declined. */
  round: Count.optional(),
  cast: z.strictObject({ voiceId: Id, name: z.string().min(1).max(200) }).optional(),
  iterate: Count.optional(),
  declined: Count.optional(),
  /** `takes-judged`: takes by their newest verdict since `since` (ms of the first verdict not read yet). */
  approved: Count.optional(),
  rejected: Count.optional(),
  since: Count.optional(),
});
export type VoiceClick = z.infer<typeof VoiceClickSchema>;
