/** `FloorL2` kind `audio`: a sound of the game (music, SFX, ambience, voice sets). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Count, Id, OpenFileSchema, ShortText, Text } from '../shared';
import { RuleStepSchema } from './rules';

/** One sound file. Absent measures were not measured; none is ever a guess. */
export const TakeSchema = z.strictObject({
  id: Id,
  name: ShortText,
  /** The cue or part it belongs to. */
  group: ShortText.optional(),
  /** A game file (media route), or `url` for a file Poof's own audio store serves. */
  path: z.string().min(1).max(400).optional(),
  url: z.string().min(1).max(600).startsWith('/api/').optional(),
  bytes: Count,
  durationS: z.number().min(0).optional(),
  /** The loudest sample and the average (RMS) level, dB below full scale. */
  peakDb: z.number().max(0).optional(),
  levelDb: z.number().max(0).optional(),
  /** 0-100, one per bar. */
  peaks: z.array(z.number().min(0).max(100)).optional(),
  /** The measures are being taken (the page is told when they are in), or can not be taken from this file. */
  measuring: z.literal(true).optional(),
  unmeasured: z.literal(true).optional(),
  speaker: ShortText.optional(),
  text: Text.optional(),
  /** A stand-in: the game's own record calls it temporary. */
  temp: z.boolean().optional(),
  /** A file of another sound that this one borrows. */
  shared: z.boolean().optional(),
  /** Where it comes from, in words ("Generated", "Recording of the game running"). */
  origin: ShortText.optional(),
});
export type Take = z.infer<typeof TakeSchema>;

/** One cue of the family: how many files the note states, how many exist, where the game plays it. */
export const CueSchema = z.strictObject({
  id: Id,
  name: ShortText,
  stated: Count.optional(),
  /** Absent: not known (the item's `notSearched` or `unread` says why), never zero. */
  found: Count.optional(),
  plays: z.array(z.strictObject({ name: ShortText, text: Text.optional(), sound: ShortText.optional() })).optional(),
  morePlays: Count.optional(),
});
export type Cue = z.infer<typeof CueSchema>;

export const ScriptLineSchema = z.strictObject({ id: Id, speaker: ShortText, text: Text, beat: ShortText.optional(), draft: z.boolean().optional(), take: Id.optional(), voice: z.enum(['final', 'approved', 'outdated', 'recorded', 'temporary', 'none']).optional(), voiceNote: Text.optional(), voiceFix: z.literal(true).optional() });
export type ScriptLine = z.infer<typeof ScriptLineSchema>;

/** The written design of a catalog sound: its parts, the mixes they play in, the moves between mixes. */
export const SoundDesignSchema = z.strictObject({
  brief: Text.optional(),
  figures: z.array(z.strictObject({ label: ShortText, value: ShortText })),
  layers: z.array(z.strictObject({ id: Id, name: ShortText, note: Text.optional() })),
  parts: z.array(z.strictObject({
    id: Id, name: ShortText, group: ShortText.optional(), note: Text.optional(), gainDb: z.number().optional(),
    facts: z.array(ShortText).optional(),
    /** Layer id -> level 0..1 (1 where the design only says it plays). */
    on: z.record(z.string(), z.number().min(0).max(1)).optional(),
  })),
  moves: z.array(z.strictObject({ name: ShortText, from: ShortText, to: ShortText, seconds: z.number().min(0).optional(), bars: z.number().min(0).optional() })),
  gaps: z.array(Text).optional(),
});
export type SoundDesign = z.infer<typeof SoundDesignSchema>;

export const AudioSchema = Open({
  kind: z.literal('audio'),
  /** The file that shows it is done. */
  open: OpenFileSchema.optional(),
  ...RecordCore,
  collection: z.strictObject({ id: Id, label: ShortText, count: Count }),
  act: z.strictObject({ id: Id, label: ShortText }).optional(),
  note: Text.optional(),
  /** Why it is not done, in one plain sentence. */
  why: Text.optional(),
  takes: z.array(TakeSchema),
  /** The game's folder was not searched for sound files, and why. */
  notSearched: Text.optional(),
  /** It was searched, but some files may hold sounds it can not see into. */
  unread: Text.optional(),
  cues: z.array(CueSchema).optional(),
  /** How many moments of the game play one of these sounds, when its sound tables say so. */
  moments: Count.optional(),
  script: z.array(ScriptLineSchema).optional(),
  /** The game makes the sound in code: the source files the note names. */
  code: z.array(z.strictObject({ path: z.string().min(1).max(400), name: ShortText, lines: Count, makes: z.array(z.strictObject({ name: ShortText, note: Text.optional() })) })).optional(),
  /** Recordings Poof keeps for this game that no sound claims, offered only when the record has no file of its own. */
  recordings: z.array(TakeSchema).optional(),
  design: SoundDesignSchema.optional(),
  steps: z.array(RuleStepSchema).optional(),
});
export type AudioItem = z.infer<typeof AudioSchema>;
