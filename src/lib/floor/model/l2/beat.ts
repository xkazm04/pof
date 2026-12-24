/**
 * `FloorL2` kind `beat`: one story beat, of an act (`beat:<act>:<n>`) or of a quest (`qbeat:<quest>:<beat>`): what
 * happens, what proves it, its dialogue, its cast and place, and where it sits among its neighbours. A beat's
 * `position` is the order its source lists it in; an order is never a dependency.
 *
 * The scene, line and cast shapes are shared with the `quest` page (`quest.ts`), so a beat reads the same in both.
 */
import { z } from 'zod';
import { Count, Id, OpenFileSchema, RawState, ShortText, Text } from '../shared';
import { Open, RecordCore } from '../l2Base';

/** What a written line has for a voice: an approved take in the game, one not in the game yet, an approval that no longer
 *  counts, a recording nobody approved, a stand-in the game calls
 *  temporary, nothing, or not known because the game's folder could not be searched. */
export const LINE_VOICES = ['final', 'approved', 'outdated', 'recorded', 'temporary', 'none', 'unknown'] as const;

/** One written line. `takes`: recordings in the voice store; `sound`: the file that plays it, with its waveform. */
export const StoryLineSchema = z.strictObject({
  id: Id,
  speaker: ShortText,
  text: Text,
  /** `bark` lines wait for a moment (`when`); story lines play in order. */
  bark: z.boolean().optional(),
  when: z.array(ShortText).optional(),
  takes: Count,
  voice: z.enum(LINE_VOICES),
  /** For an approved take: whether it counts and is in the game, in words. */
  voiceNote: Text.optional(),
  /** The Voice page can help with this line. */
  voiceFix: z.literal(true).optional(),
  sound: z.strictObject({ path: z.string().min(1).max(400), durationS: z.number().min(0).optional(), peaks: z.array(z.number().min(0).max(100)).optional(), measuring: z.literal(true).optional(), unmeasured: z.literal(true).optional() }).optional(),
});
export type StoryLine = z.infer<typeof StoryLineSchema>;

/** Someone in the scene. `character`: the row of the Characters room this is, when the names agree. */
export const StoryCastSchema = z.strictObject({
  id: Id, name: ShortText, role: ShortText.optional(), character: Id.optional(), image: z.string().min(1).max(400).optional(),
  /** The picture is a row of poses: the face is its first one. */
  strip: z.boolean().optional(),
  lines: Count.optional(), voice: RawState.optional(), note: Text.optional(),
});
export type StoryCast = z.infer<typeof StoryCastSchema>;

export const ObjectiveSchema = z.strictObject({ verb: ShortText, target: ShortText.optional(), location: ShortText.optional(), seconds: z.number().optional() });

/** A beat among its siblings: enough for the rail, no more. */
export const StoryStepSchema = z.strictObject({
  key: Id, title: ShortText, state: RawState, lines: Count.optional(), voiced: Count.optional(), place: ShortText.optional(),
  /** What the source notes beside the step (the steps of an act). */
  note: ShortText.optional(),
});
export type StoryStep = z.infer<typeof StoryStepSchema>;

/** What happens in a beat, as its quest writes it. */
export const SceneSchema = z.strictObject({
  summary: Text.optional(),
  objective: ObjectiveSchema.optional(),
  lines: z.array(StoryLineSchema),
  /** The game saves here, and why the designer put it here. */
  checkpoint: z.strictObject({ at: z.enum(['start', 'end']), why: Text }).optional(),
});
export type Scene = z.infer<typeof SceneSchema>;

/** Where a beat of an act and a beat of a quest are the same moment, because one names the other. */
export const TwinSchema = z.strictObject({
  kind: z.enum(['quest', 'beat', 'questmap']), key: Id, title: ShortText, where: ShortText, state: RawState.optional(), note: Text.optional(),
  /** Beside a beat reported done: the proof it lacks. */
  why: Text.optional(),
});
export type Twin = z.infer<typeof TwinSchema>;

export const BeatSchema = Open({
  kind: z.literal('beat'), ...RecordCore,
  state: RawState,
  /** Beside a state done or reported done: the proof that shows it, or the one it lacks. */
  why: Text.optional(),
  /** The file that shows it is done. */
  open: OpenFileSchema.optional(),
  position: z.number().int().positive(),
  /** The act or quest it belongs to. */
  parent: z.strictObject({ kind: z.enum(['questmap', 'quest']), key: Id, title: ShortText, word: ShortText, summary: Text.optional() }),
  steps: z.array(StoryStepSchema),
  /** The note the source keeps beside the state: what proves it, or what is still open. */
  evidence: Text.optional(),
  scene: SceneSchema.optional(),
  cast: z.array(StoryCastSchema),
  twins: z.array(TwinSchema),
  /** What no source records about this beat, in words. */
  gaps: z.array(ShortText),
});
export type BeatItem = z.infer<typeof BeatSchema>;
