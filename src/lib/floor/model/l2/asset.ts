/** `FloorL2` kind `asset`: a picture or model of the game's inventory (props, vehicles, HUD, effects, store art, poses). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Count, Id, OpenFileSchema, RawState, ShortText, Text } from '../shared';
import { ShownSchema } from './pipelineBlocks';

const ShareBox = z.tuple([z.number(), z.number(), z.number(), z.number()]);

/** One picture file, with the facts its header states. */
export const PictureSchema = z.strictObject({
  path: z.string().min(1).max(400),
  name: ShortText,
  bytes: Count,
  w: Count.optional(),
  h: Count.optional(),
  /** The file format, in words ("PNG"). */
  format: z.string().min(1).max(20).optional(),
  /** The file has an alpha channel. */
  alpha: z.boolean().optional(),
  /** A copy Poof kept of a file that is no longer in the game. */
  kept: z.boolean().optional(),
  /** `YYYY-MM-DD` of a kept copy. */
  at: z.string().max(40).optional(),
  /** One drawing of a sheet: the part of the file to show and, inside it, where its own ink lies (both as shares of the
   *  file: left, top, right, bottom; the part may reach past the file's edge). */
  cell: z.strictObject({ index: Count, show: ShareBox, ink: ShareBox.optional() }).optional(),
});
export type Picture = z.infer<typeof PictureSchema>;

/** Files that belong with the picture, and the rule that found them. */
export const PictureSetSchema = z.strictObject({
  key: z.enum(['frames', 'numbered', 'versions', 'named', 'registered', 'folder']),
  label: ShortText,
  how: Text,
  pictures: z.array(PictureSchema).min(1),
  /** The set's full size, when more files exist than are listed. */
  total: Count.optional(),
});
export type PictureSet = z.infer<typeof PictureSetSchema>;

export const AssetSiblingSchema = z.strictObject({ key: Id, name: ShortText, state: RawState.optional(), picture: PictureSchema.optional() });
export type AssetSibling = z.infer<typeof AssetSiblingSchema>;

/** A file of the game's project that names the picture. */
export const AssetUseSchema = z.strictObject({ name: ShortText, kind: z.enum(['data', 'scene', 'code', 'style', 'tool', 'test']), path: z.string().min(1).max(400) });
export type AssetUse = z.infer<typeof AssetUseSchema>;

export const AssetSchema = Open({
  kind: z.literal('asset'),
  ...RecordCore,
  collection: z.strictObject({ id: Id, label: ShortText, count: Count }),
  act: z.strictObject({ id: Id, label: ShortText }).optional(),
  note: Text.optional(),
  picture: PictureSchema.optional(),
  /** The picture the production names but the game folder does not hold. */
  named: ShortText.optional(),
  /** What the production names as its picture when that is a file of another kind. */
  instead: Text.optional(),
  /** The file that shows it is done. */
  open: OpenFileSchema.optional(),
  sets: z.array(PictureSetSchema).optional(),
  /** The videos and 3D models filed for it. */
  show: z.array(ShownSchema).min(1).optional(),
  siblings: z.array(AssetSiblingSchema),
  /** Project files naming the picture; an empty list = searched, none; absent = not searched. */
  uses: z.array(AssetUseSchema).optional(),
  /** The search, or the look for drawings inside the picture, is still running or could not be done. */
  usesState: z.enum(['measuring', 'cannot']).optional(),
  framesState: z.enum(['measuring', 'cannot']).optional(),
  /** Why the search could not be done. */
  usesWhy: Text.optional(),
  /** The search also looked for the picture's engine id (Unity's `.meta` guid). */
  usesById: z.boolean().optional(),
  /** Nothing was found, and these files of the project were not read. */
  usesUnread: Text.optional(),
  /** What the row's coverage measures, and what nothing measures. */
  checks: z.array(z.strictObject({ label: ShortText, state: RawState, measured: z.boolean(), why: Text.optional() })),
});
export type AssetItem = z.infer<typeof AssetSchema>;
