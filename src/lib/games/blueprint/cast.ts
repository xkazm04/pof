import { z } from 'zod';
import { GAME_IDS } from '@/lib/games/types';

const game = z.enum(GAME_IDS);
const text = z.string();
const count = z.int().nonnegative();
export const characterIdSchema = text.min(1).brand<'CharacterId'>();
export type CharacterId = z.infer<typeof characterIdSchema>;

export const castDecisions = ['Approve look', 'Request rework'] as const;
export const castRequests = ['Portrait', 'Hero concept', 'Turnaround', 'Top-down poses', 'Parts sheet'] as const;
export const castReviewValues = ['No decision', 'Keep', 'Rework', 'Reject'] as const;
const note = text.trim().max(40_000);
const file = text.min(1).max(512);
const review = z.strictObject({ value: z.enum(castReviewValues), note });

/** Source fields are never copied into drafts by default. An explicit [] detaches
 * all pictures. Otherwise files[0] is the proposed key art. */
export const castDraftSchema = z.strictObject({
  bio: note.optional(),
  notes: note.optional(),
  docs: z.record(text.min(1).max(256), note).optional(),
  files: z.array(file).max(500).optional(),
  note: note.optional(),
  decision: z.enum(castDecisions).optional(),
  requests: z.array(text).max(castRequests.length).refine(
    (values) => values.every((v) => castRequests.some((request) => request === v)),
  ).optional(),
  reviews: z.record(file, review).optional(),
});
export type CastDraft = z.infer<typeof castDraftSchema>;

/** Same payload on both sides. A write supplies the last seen revision. */
export const castDraftResultSchema = z.strictObject({
  game, id: characterIdSchema, revision: count, draft: castDraftSchema.nullable(),
});
export type CastDraftWrite = z.infer<typeof castDraftResultSchema>;

const doc = z.object({ title: text, text });
export type CastDoc = z.infer<typeof doc>;
export const canEditCastDoc = (source: CastDoc) =>
  source.title !== 'Character seed' && source.title !== 'Casting log';

const positive = z.number().positive();
const image = z.object({
  game, file, thumbnail: file, source: text, title: text, caption: text, group: text,
  personId: characterIdSchema.nullable(),
  px: z.tuple([positive, positive]),
  /** Focal point as x/y percentages and square side as a percentage of width. */
  crop: z.tuple([z.number(), z.number(), positive]).nullable(),
});
export type CastImage = z.infer<typeof image>;

const voice = z.object({
  id: text, name: text, label: text, designPrompt: text,
  status: z.enum(['candidate', 'cast']),
  verdict: z.enum(['pending', 'cast', 'iterate', 'decline']).nullable(),
  ownerNote: text.nullable(), seed: z.number().nullable(),
});
const round = z.object({
  roundNo: count, brief: text, sampleText: text, model: text,
  status: z.enum(['open', 'closed', 'cast']), ownerNote: text.nullable(),
  voices: z.array(voice),
});
const line = z.object({
  questId: text, lineId: text, text, purpose: z.array(text),
  beatId: text.nullable(), beatTitle: text.nullable(),
});
export type CastVoice = z.infer<typeof voice>;
export type CastRound = z.infer<typeof round>;
export type CastLine = z.infer<typeof line>;

export const castLookSchema = z.object({
  status: text, image: text, note: text.default(''), approvedAt: text.default(''),
});
export const castSeedSchema = z.object({
  data: z.record(text, z.unknown()).default({}), categoryPath: z.array(text),
  tags: z.array(text), lifecycle: text,
  links: z.array(z.object({ catalogId: text, entityId: text, role: text })).default([]),
});
const placement = z.object({
  act: text, actTitle: text, node: text, title: text, source: text,
  detail: text, beat: text.nullable(),
});
export type CastLink = z.infer<typeof placement>;

const person = castDraftResultSchema.extend({
  name: text, alias: text, kind: text, role: text, summary: text, lore: text,
  extra: z.boolean(), seed: castSeedSchema.nullable(),
  production: z.object({ catalog: text, id: text }).nullable(),
  docs: z.array(doc), look: castLookSchema.nullable(),
  references: z.array(z.object({ label: text, image: text.nullable() })),
  images: z.array(image), portrait: image.nullable(),
  links: z.array(placement), lines: z.array(line),
  voice: voice.nullable(), voiceCount: count, rounds: z.array(round),
});
const group = z.object({
  game, id: text, name: text, length: text.nullable(), ids: z.array(characterIdSchema),
});
export const castSchema = z.object({
  people: z.array(person), acts: z.array(group), groups: z.array(group),
  gallery: z.array(image), library: z.array(doc),
});
export type CastPerson = z.infer<typeof person>;
export type CastGroup = z.infer<typeof group>;
export type CastData = z.infer<typeof castSchema>;
