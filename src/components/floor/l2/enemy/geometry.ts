/** An arc as an SVG path; angles in degrees, 0 is up, clockwise. */
export function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const p = (deg: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`; };
  return `M${p(from)}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} 1 ${p(to)}`;
}

/** Where a value sits between the lowest and the highest, 0 to 1; all equal sits in the middle. */
export function placeIn(value: number, min: number, max: number): number {
  return max > min ? (value - min) / (max - min) : 0.5;
}

/** A rank in words: how many of the others are above and below. */
export function rankWords(value: number, others: readonly { value: number }[], one = 'enemy'): string {
  const above = others.filter((o) => o.value > value).length;
  const below = others.filter((o) => o.value < value).length;
  const same = others.length - above - below;
  if (others.length === 1) return `The only ${one} that states it`;
  if (same === others.length) return `The same for every ${one}`;
  const shared = same > 1 ? ', shared' : '';
  if (!above) return `Highest of ${others.length}${shared}`;
  if (!below) return `Lowest of ${others.length}${shared}`;
  return `More than ${below} of the other ${others.length - 1}`;
}
