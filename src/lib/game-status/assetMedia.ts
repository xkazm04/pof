/**
 * A media file's facts, registered with the file through `importAssets` (`{ assets: [{ id, name, path, media }] }`,
 * Floor Plan v2, 2026-12-21). The facts are measured once, at ingest, never by the page: the agent gives what its recipe
 * knows (cells, timing, text), and Poof measures what the file itself says when it can read the file
 * (`./mediaFacts.ts`: a GIF's per-frame times, size and frame strip; an audio file's duration and peaks), replacing
 * any number given for those keys. `for` ties the file to the L1 row and the L2 stage
 * it is evidence of, which is how the Desk's Proof Sheet finds its pictures and clips.
 *
 * Stored as `gs_assets.media_json`; optional keys are omitted, never `null`.
 */
import { z } from 'zod';
import { RelPath } from '@pof-std/contracts';

export const ASSET_MEDIA_TYPES = ['image', 'gif', 'audio', 'video', 'model'] as const;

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
  /** A frame count, or each frame's display time in ms (what ingest measures for a GIF). */
  frames: z.union([Count, z.array(z.number().min(0)).max(2000)]).optional(),
  durationMs: z.number().min(0).optional(),
  /** Every frame of a GIF stacked top to bottom (a PNG Poof writes at ingest under `~/.pof/games/<id>/strips/`). */
  strip: RelPath.optional(),
  /** A still for a clip or a 3D model, relative like the file itself. */
  poster: RelPath.optional(),
  /** Audio peaks, 0..1 of full scale (the loudest sample per bucket), computed at ingest (the waveform drawn). */
  peaks: z.array(z.number().min(0).max(1)).max(4096).optional(),
  /** Position within its stage (lower first). */
  order: z.number().int().min(0).max(9999).optional(),
});
export type AssetMedia = z.infer<typeof AssetMediaSchema>;

/** What the content of a file decides; the rest (what it shows, what it is evidence of, its words) is the agent's. */
const MEASURED_KEYS = ['bytes', 'w', 'h', 'frames', 'durationMs', 'strip', 'peaks'] as const;

/** Stored facts without the ones that describe the content the file had: it is another content now. */
export function withoutMeasured(media: AssetMedia): AssetMedia {
  const out = { ...media };
  for (const k of MEASURED_KEYS) delete out[k];
  return out;
}
