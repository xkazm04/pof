/** Pure helpers of the Story map's reader: how names are matched and said. */

/** Two names of one act, place or storyline match without case, spaces and hyphens. */
export const nameKey = (s: string): string => s.toLowerCase().replace(/[\s_-]+/g, '');

/** `golden-key` -> "golden key": a name for a person where nothing but an id was recorded. */
export const spoken = (s: string): string => s.replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();

export const capital = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "Act 1" for `act1` or `act-1`; any other name as it was written. */
export const actTitle = (s: string): string => (/^act[-_ ]?\d+$/i.test(s) ? s.replace(/^act[-_ ]?/i, 'Act ') : /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) ? capital(spoken(s)) : s);

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
/** The word and the number of "Act 3", `act-3`, "Chapter IV: The Storm"; `null` for a name that says no order. */
export function numbered(name: string): { word: string; n: number } | null {
  const digits = /^(\p{L}+)[\s._-]*(\d+)(?![\p{L}\d])/u.exec(name), roman = /^(\p{L}+)[\s._-]+([ivx]+)(?![\p{L}\d])/iu.exec(name);
  if (digits) return { word: digits[1].toLowerCase(), n: Number(digits[2]) };
  const n = roman ? ROMAN.indexOf(roman[2].toLowerCase()) + 1 : 0;
  return n ? { word: roman![1].toLowerCase(), n } : null;
}

export const quoted = (s: string): string => `\u201C${s}\u201D`;

export const STEPS_MAX = 12;
export const STEP_CHARS = 120;
export const SUMMARY_CHARS = 400;

export const shortSteps = (xs: readonly string[]): string[] | undefined => {
  const out = xs.map((x) => x.trim()).filter(Boolean).slice(0, STEPS_MAX).map((x) => (x.length > STEP_CHARS ? `${x.slice(0, STEP_CHARS - 1)}\u2026` : x));
  return out.length ? out : undefined;
};
