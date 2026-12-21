/**
 * A media file's facts, registered with the file through `importAssets` (`{ assets: [{ id, name, path, media }] }`,
 * Floor Plan v2, 2026-12-21). The facts are measured once, at ingest, by the agent's recipe (frame count, duration,
 * poster, audio peaks); the page never probes a file to learn them. `for` ties the file to the L1 row and the L2 stage
 * it is evidence of, which is how the Desk's Proof Sheet finds its pictures and clips.
 *
 * Stored as `gs_assets.media_json`; optional keys are omitted, never `null`.
 */
import { z } from 'zod';
import { RelPath } from '@pof-std/contracts';

export const ASSET_MEDIA_TYPES = ['image', 'gif', 'audio', 'video'] as const;
export type AssetMediaType = (typeof ASSET_MEDIA_TYPES)[number];

const Text = (max: number) => z.string().min(1).max(max);
const Id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9:._-]{0,119}$/, 'must be an id: letters, digits, ":", ".", "_" or "-"');
const Count = z.number().int().min(0);

export const AssetMediaSchema = z.strictObject({
  type: z.enum(ASSET_MEDIA_TYPES),
  /** The record the file is evidence of: the L1 row (`node` = area id, `id` = row id) and the L2 stage key. */
  for: z.strictObject({ node: Id, id: Id, stage: Id.optional() }).optional(),
  /** What the file shows within its stage (`concept`, `ingame`, `attack`, `impact`, `voice`). */
  kind: Text(40).optional(),
  /** `real`: a game file or a plain downscale; `derived`: cut or assembled from game files. */
  basis: z.enum(['real', 'derived']),
  /** Where it was made from (a game path, a sheet's cells). */
  from: Text(1000),
  /** Concept art is never the in-game look. */
  concept: z.boolean().optional(),
  cells: z.union([Text(2000), z.array(Text(200)).max(400)]).optional(),
  /** Where the frame times come from ("illustrative" is not the game's). */
  timing: Text(600).optional(),
  /** The words spoken (audio). */
  text: Text(4000).optional(),
  /** A TEMP voice standing in for a cast one. */
  temp: z.boolean().optional(),
  note: Text(4000).optional(),
  bytes: Count.optional(),
  w: Count.optional(),
  h: Count.optional(),
  frames: z.union([Count, z.array(z.number().min(0)).max(2000)]).optional(),
  durationMs: z.number().min(0).optional(),
  /** A still for a clip, relative like the file itself. */
  poster: RelPath.optional(),
  /** Audio peaks, 0..1, computed at ingest (the waveform the Hall draws). */
  peaks: z.array(z.number().min(0).max(1)).max(4096).optional(),
  /** Position within its stage (lower first). */
  order: z.number().int().min(0).max(9999).optional(),
});
export type AssetMedia = z.infer<typeof AssetMediaSchema>;
