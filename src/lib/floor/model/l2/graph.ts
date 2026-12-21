/**
 * `FloorL2` kind `graph`: a record whose content is a graph or sequence (state graph, screen flow, dialogue tree, story
 * arc, tutorial, input scheme), plus the clip a state graph row starts from. `form` says which of the parts below the
 * record has. Everything is stated by a source; what a source leaves out is absent, and `checks` says so in words.
 */
import { z } from 'zod';
import { Id, RawState, ShortText, Text } from '../shared';
import { Open, RecordCore } from '../l2Base';

export const GRAPH_FORMS = ['states', 'screens', 'dialogue', 'story', 'tutorial', 'controls', 'clip'] as const;
export type GraphForm = (typeof GRAPH_FORMS)[number];

/** A titled list of plain sentences about a node or a link ("Memory it reads", "Animation and ability hooks"). */
const FactSchema = z.strictObject({ label: ShortText, items: z.array(Text) });
export type GraphFact = z.infer<typeof FactSchema>;

const NodeSchema = z.strictObject({
  id: Id,
  title: ShortText,
  /** One line under the title. */
  body: Text.optional(),
  /** Who speaks (dialogue). `player` marks a line the player picks. */
  speaker: ShortText.optional(),
  player: z.boolean().optional(),
  /** `here`: the record itself inside a shared graph. */
  role: z.enum(['entry', 'step', 'end']),
  here: z.boolean().optional(),
  /** Which band of the graph it belongs to (an act, a quest). */
  group: ShortText.optional(),
  /** Things that happen here without leaving ("Save"). */
  loops: z.array(ShortText).optional(),
  facts: z.array(FactSchema).optional(),
  /** Another record this node is about. */
  link: z.strictObject({ kind: Id, key: Id }).optional(),
});
export type GraphNode = z.infer<typeof NodeSchema>;

const EdgeSchema = z.strictObject({
  id: Id,
  from: Id,
  to: Id,
  /** The readable words drawn on the line; absent when the source gives none. */
  label: ShortText.optional(),
  /** The rule as the source writes it. */
  condition: Text.optional(),
  facts: z.array(FactSchema).optional(),
  /** `back` returns to an earlier screen; `influence` changes odds, it is not a path. */
  kind: z.enum(['go', 'choice', 'back', 'influence']),
});
export type GraphEdge = z.infer<typeof EdgeSchema>;

export const GraphDocSchema = z.strictObject({
  entry: Id.optional(),
  nodes: z.array(NodeSchema),
  edges: z.array(EdgeSchema),
  /** `own`: this record's graph. `shared`: a table several records use. `exemplar`: another document, shown as a stand-in. */
  relation: z.enum(['own', 'shared', 'exemplar']),
  /** Where the graph comes from, one plain sentence. */
  about: Text.optional(),
  words: z.strictObject({ node: ShortText, nodes: ShortText, edge: ShortText, edges: ShortText }),
});
export type GraphDoc = z.infer<typeof GraphDocSchema>;

/** A reading of the graph, computed, in plain words. `nodes` are what it is about. */
export const GraphCheckSchema = z.strictObject({
  key: Id, tone: z.enum(['good', 'warn', 'note']), title: ShortText, text: Text, nodes: z.array(Id),
});
export type GraphCheck = z.infer<typeof GraphCheckSchema>;

const BindingSchema = z.strictObject({
  action: Id,
  name: ShortText,
  /** Physical control ids the layouts draw (`KeyW`, `MouseLeft`, `FaceDown`). */
  controls: z.array(Id),
  /** The control as a player reads it ("W A S D", "Square / X"). */
  shown: ShortText,
  alt: z.boolean().optional(),
  fixed: z.boolean().optional(),
  note: Text.optional(),
});
export type GraphBinding = z.infer<typeof BindingSchema>;

export const GraphControlsSchema = z.strictObject({
  device: z.enum(['gamepad', 'keyboard']),
  layers: z.array(z.strictObject({ key: Id, name: ShortText, about: Text.optional(), bindings: z.array(BindingSchema) })),
  /** Two actions on one control in one layer. */
  conflicts: z.array(z.strictObject({ layer: Id, control: Id, actions: z.array(ShortText), text: Text })),
  open: z.array(Text).optional(),
});
export type GraphControls = z.infer<typeof GraphControlsSchema>;

export const GraphClipSchema = z.strictObject({
  category: ShortText, frames: z.number(), fps: z.number(), seconds: z.number(), blendInS: z.number(), rootMotion: z.boolean(), memoryMB: z.number(),
  marks: z.array(z.strictObject({ frame: z.number(), label: ShortText, text: Text.optional() })).optional(),
  peers: z.array(z.strictObject({ key: Id, name: ShortText, seconds: z.number(), blendInS: z.number(), rootMotion: z.boolean() })),
});
export type GraphClip = z.infer<typeof GraphClipSchema>;

/** The tutorial as a sentence: what starts it, what it takes away, how it can end. */
export const GraphLessonSchema = z.strictObject({
  trigger: Text.optional(), triggerWhen: z.array(Text).optional(),
  locked: z.array(ShortText).optional(), allowed: z.array(ShortText).optional(), unlock: Text.optional(),
  outcomes: z.array(z.strictObject({ key: Id, name: ShortText, when: Text.optional(), effect: Text.optional() })).optional(),
  lines: z.array(z.strictObject({ key: Id, name: ShortText, text: Text })).optional(),
});
export type GraphLesson = z.infer<typeof GraphLessonSchema>;

/** One production step of the record with what its judge said. `for`: what the step is for, when nothing is written. */
export const GraphStepSchema = z.strictObject({
  name: ShortText, state: RawState, for: Text.optional(), score: z.number().optional(), verdict: z.enum(['pass', 'fail']).optional(),
  stale: z.boolean().optional(), problem: Text.optional(), fix: Text.optional(),
  /** Why it stands where it does, in plain words, and the check's own words, which Sources lists. */
  reason: Text.optional(), raw: Text.optional(),
});
export type GraphStep = z.infer<typeof GraphStepSchema>;

export const GraphSchema = Open({
  kind: z.literal('graph'),
  ...RecordCore,
  form: z.enum(GRAPH_FORMS),
  /** What a record of this kind is ("State graph"), and what it is for in one sentence. */
  family: ShortText,
  purpose: Text,
  graph: GraphDocSchema.optional(),
  checks: z.array(GraphCheckSchema),
  controls: GraphControlsSchema.optional(),
  clip: GraphClipSchema.optional(),
  lesson: GraphLessonSchema.optional(),
  /** Known limits the source itself lists. */
  limits: z.array(Text).optional(),
  steps: z.array(GraphStepSchema),
  siblings: z.array(z.strictObject({ key: Id, name: ShortText, desc: ShortText.optional(), written: z.number() })),
});
export type GraphItem = z.infer<typeof GraphSchema>;
