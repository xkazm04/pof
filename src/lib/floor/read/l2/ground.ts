/**
 * The ground a place's survey captures show. Captures can overlap, and can lie far apart: the box around them is only
 * their size when they fill it. Pure (used by the zone read model and its page).
 */
export type GroundBox = readonly [number, number, number, number];

export interface Ground {
  captures: number;
  /** Square metres under at least one capture. */
  m2: number;
  /** Width and depth, only when the captures fill the whole box around them. */
  box?: [number, number];
}

export function groundOf(boxes: readonly GroundBox[]): Ground | undefined {
  if (!boxes.length) return undefined;
  const line = (a: number, b: number) => [...new Set(boxes.flatMap((x) => [x[a], x[b]]))].sort((p, q) => p - q);
  const xs = line(0, 2), ys = line(1, 3);
  let m2 = 0;
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < ys.length; j++) {
    const x = (xs[i - 1] + xs[i]) / 2, y = (ys[j - 1] + ys[j]) / 2;
    if (boxes.some((b) => b[0] < x && x < b[2] && b[1] < y && y < b[3])) m2 += (xs[i] - xs[i - 1]) * (ys[j] - ys[j - 1]);
  }
  const w = xs[xs.length - 1] - xs[0], h = ys[ys.length - 1] - ys[0];
  return { captures: boxes.length, m2, ...(m2 >= w * h * 0.995 ? { box: [w, h] as [number, number] } : {}) };
}
