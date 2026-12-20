/** The small predicates the boundary's rules and codecs share, so "a byte", "a u32" and "finite" mean one thing everywhere. */

export const isByte = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 255;
export const isU32 = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffffff;

/**
 * Finite as the boundary carries it: a float32. A number that is finite as a double and overflows float32 (1e39) would
 * reach a kernel, or a GPU buffer, as infinity, so it is refused by every executor alike, and not only by the one
 * that happens to decode the binary form.
 */
export const isFiniteF32 = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(Math.fround(v));

/** true for a number that is finite and in 0..1 inclusive as float32. */
export const unitInterval = (v: unknown): boolean => isFiniteF32(v) && Math.fround(v as number) >= 0 && Math.fround(v as number) <= 1;

/** The words of the three frame rules the frame encoder and `frameViolation` both give. */
export const FRAME_RULES = {
  frame: 'frame must be an integer in 0..4294967295',
  tick: 'tick must be an integer in 0..4294967295',
  alpha: 'alpha must be a finite number in 0..1',
} as const;

/** n rounded up to a multiple of 4; arithmetic, not bitwise, so a hostile u32 count cannot wrap negative. */
export const pad4 = (n: number): number => Math.ceil(n / 4) * 4;
