/** The small predicates the boundary's rules and codecs share, so "a byte", "a u32" and "finite" mean one thing everywhere. */

export const isByte = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 255;
export const isU32 = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffffff;

/**
 * Finite as the boundary carries it: a float32. A number that is finite as a double and overflows float32 (1e39) would
 * reach a kernel, or a GPU buffer, as infinity, so it is refused by every executor alike, and not only by the one
 * that happens to decode the binary form.
 */
export const isFiniteF32 = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(Math.fround(v));

/** n rounded up to a multiple of 4; arithmetic, not bitwise, so a hostile u32 count cannot wrap negative. */
export const pad4 = (n: number): number => Math.ceil(n / 4) * 4;
