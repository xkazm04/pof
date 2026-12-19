import type { TextureTarget } from '@pof-std/engine-render3d';

/** The order a run prefers texture targets (D3): the first one every executor of the run supports wins. */
export const TARGET_ORDER: readonly TextureTarget[] = ['bc7', 'astc4x4', 'etc2', 'rgba8'];

/** basisu `transcoder_texture_format` of each target (three's KTX2Loader.TranscoderFormat). */
export const BASIS_FORMAT: Record<TextureTarget, number> = { etc2: 1, bc7: 6, astc4x4: 10, rgba8: 13 };

/**
 * The first target of TARGET_ORDER that every list of mandatory targets holds. Every executor can take rgba8, so a
 * list without it is treated as holding it, and no lists at all give rgba8.
 */
export function commonTarget(mandatory: readonly (readonly TextureTarget[])[]): TextureTarget {
  if (mandatory.length === 0) return 'rgba8';
  for (const t of TARGET_ORDER) {
    if (mandatory.every((list) => t === 'rgba8' || list.includes(t))) return t;
  }
  return 'rgba8';
}
