// Where an arrow key goes in a ring of panels.

/**
 * The next index `step` (1 or -1) away from `from` in a ring of `count`. With nothing focused yet (`from` is -1) Right
 * starts at the first panel and Left at the last.
 */
export function ringStep(from: number, step: 1 | -1, count: number): number {
  if (from < 0) return step > 0 ? 0 : count - 1;
  return (from + step + count) % count;
}
