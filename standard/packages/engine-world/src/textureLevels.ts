import type { TextureResource } from '@pof-std/contracts';

/** Size of a mip level; the sides halve (rounding down) and stop at 1. */
export function levelSize(width: number, height: number, level: number): { width: number; height: number } {
  return { width: Math.max(1, Math.floor(width / 2 ** level)), height: Math.max(1, Math.floor(height / 2 ** level)) };
}

/**
 * The finest level whose larger side is <= capTexels (level 0 when there is no cap) and, when blockAligned, whose sides are
 * multiples of 4; if none qualifies, the coarsest level that is legal.
 */
export function baseLevelFor(d: TextureResource, capTexels: number | undefined, blockAligned: boolean): number {
  const last = d.levels.length - 1;
  const aligned = (l: number): boolean => {
    const s = levelSize(d.width, d.height, l);
    return !blockAligned || (s.width % 4 === 0 && s.height % 4 === 0);
  };
  for (let l = 0; l <= last; l++) {
    const s = levelSize(d.width, d.height, l);
    if ((capTexels === undefined || Math.max(s.width, s.height) <= capTexels) && aligned(l)) return l;
  }
  for (let l = last; l >= 0; l--) if (aligned(l)) return l;
  return last;
}

/**
 * Bytes of levels base..last in the blob as one range, or undefined when they are not one contiguous range: another level
 * lies inside it, or two of them are more than 15 bytes of padding apart.
 */
export function suffixRange(d: TextureResource, base: number): { offset: number; bytes: number } | undefined {
  if (!Number.isInteger(base) || base < 0 || base >= d.levels.length) throw new RangeError(`level ${base} is outside the ${d.levels.length} levels`);
  const wanted = d.levels.slice(base).sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < wanted.length; i++) {
    const gap = wanted[i].offset - (wanted[i - 1].offset + wanted[i - 1].bytes);
    if (gap < 0 || gap > 15) return undefined;
  }
  const offset = wanted[0].offset;
  const end = wanted[wanted.length - 1].offset + wanted[wanted.length - 1].bytes;
  for (const other of d.levels.slice(0, base)) {
    if (other.offset < end && other.offset + other.bytes > offset) return undefined;
  }
  return { offset, bytes: end - offset };
}

/** Bytes resident for levels base..last: 16 per 4x4 block on a block target, 4 per texel on rgba8. */
export function residentTextureBytes(d: TextureResource, base: number, blockTarget: boolean): number {
  let total = 0;
  for (let l = base; l < d.levels.length; l++) {
    const s = levelSize(d.width, d.height, l);
    total += blockTarget ? Math.ceil(s.width / 4) * Math.ceil(s.height / 4) * 16 : s.width * s.height * 4;
  }
  return total;
}
