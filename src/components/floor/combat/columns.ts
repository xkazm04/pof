/**
 * How wide an enemy's column has to be for the longest word of its name to stand whole, in the grid's 12px headings.
 * Estimated from the letters, so it is the same everywhere; past the widest a word is broken.
 */
export const NARROWEST = 46, WIDEST = 84;
const AROUND = 10;
const letter = (c: string): number => (/[mwMW]/.test(c) ? 10.5 : /[ijltfr.,'!|I1]/.test(c) ? 4.5 : /[A-Z]/.test(c) ? 8.5 : 7);

export function columnWidth(name: string): number {
  const longest = Math.max(0, ...name.split(/[\s-]+/).map((word) => [...word].reduce((t, c) => t + letter(c), 0)));
  return Math.min(WIDEST, Math.max(NARROWEST, Math.ceil(longest) + AROUND));
}
