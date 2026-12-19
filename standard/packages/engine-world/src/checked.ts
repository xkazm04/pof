function isSizeInt(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0;
}

/** Product of safe non-negative integers; undefined if any operand or the result is not one. */
export function checkedMul(...n: number[]): number | undefined {
  let r = 1;
  for (const v of n) {
    if (!isSizeInt(v)) return undefined;
    r *= v;
    if (!Number.isSafeInteger(r)) return undefined;
  }
  return r;
}

/** Sum of safe non-negative integers; undefined if any operand or the result is not one. */
export function checkedAdd(...n: number[]): number | undefined {
  let r = 0;
  for (const v of n) {
    if (!isSizeInt(v)) return undefined;
    r += v;
    if (!Number.isSafeInteger(r)) return undefined;
  }
  return r;
}
