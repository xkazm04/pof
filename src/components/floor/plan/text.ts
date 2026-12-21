/**
 * Text measurement for the plan's tiles: what fits is decided from the real width of the words in the real font, before
 * anything renders. No layout is read (canvas `measureText` with a cache), so a zoom never forces a reflow, and every
 * line is drawn as measured (`wrap` returns the lines; the tile never lets the browser wrap or cut them).
 */
export type Family = 'ui' | 'display' | 'label';
/** A type face as the CSS draws it. `ls` = letter spacing in em; `caps` = drawn in capitals. */
export interface Face { fam: Family; px: number; w: number; ls?: number; caps?: boolean }
export type Measure = (text: string, face: Face) => number;
export type Families = Readonly<Record<Family, string>> & { caps: boolean };

const AVG: Readonly<Record<Family, number>> = { ui: 0.56, display: 0.47, label: 0.6 };
/** Without a canvas (tests, server): an average width per letter, on the wide side. */
export const approxMeasure: Measure = (t, f) => t.length * f.px * (AVG[f.fam] * (f.w >= 600 ? 1.05 : 1) + (f.ls ?? 0) + (f.caps ? 0.07 : 0));

export function canvasMeasure(fams: Families): Measure {
  const ctx = typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ctx) return approxMeasure;
  const seen = new Map<string, number>();
  return (t, f) => {
    const font = `${f.w} ${f.px}px ${fams[f.fam]}`, s = f.caps && fams.caps ? t.toUpperCase() : t, key = `${font}|${s}`;
    let w = seen.get(key);
    if (w === undefined) { ctx.font = font; w = ctx.measureText(s).width; seen.set(key, w); }
    return w + s.length * (f.ls ?? 0) * f.px;
  };
}

/** Sub-pixel slack: the browser's own line width can differ from the canvas by a fraction. */
const SLACK = 1;

function greedy(words: readonly string[], widths: readonly number[], space: number, max: number): string[] | null {
  const lines: string[] = [];
  let line = '', w = 0;
  for (let i = 0; i < words.length; i++) {
    if (widths[i] > max) return null;
    if (line && w + space + widths[i] <= max) { line += ` ${words[i]}`; w += space + widths[i]; } else { if (line) lines.push(line); line = words[i]; w = widths[i]; }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The text as lines no wider than `max`, or null when a word is wider or it takes more than `maxLines`. `balance` evens
 * the lines out (a centred name reads "Voice lines / per quest", not "Voice lines per / quest").
 */
export function wrap(text: string, face: Face, max: number, maxLines: number, m: Measure, balance = false): string[] | null {
  // a lone slash, ampersand or dot stays with the word before it; a dot left at a line's end is dropped
  const words = text.trim().replace(/[ \n\t]+/g, ' ').replace(/ ([/&\u00B7]) /g, '\u00A0$1 ').split(' ').filter(Boolean);
  if (!words.length) return [];
  const widths = words.map((w) => m(w, face)), space = m(' ', face), room = max - SLACK;
  const out = greedy(words, widths, space, room);
  if (!out || out.length > maxLines) return null;
  const tidy = (l: string[]) => l.map((x, i) => (i < l.length - 1 ? x.replace(/\u00A0\u00B7$/, '') : x));
  if (!balance || out.length < 2) return tidy(out);
  let lo = room / 2, hi = room, best = out;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2, t = greedy(words, widths, space, mid);
    if (t && t.length === out.length) { best = t; hi = mid; } else lo = mid;
  }
  return tidy(best);
}

/** The first of several wordings, longest first, that fits; null when none does. */
export function firstFit(options: readonly string[], face: Face, max: number, maxLines: number, m: Measure): string[] | null {
  for (const o of options) { const l = o ? wrap(o, face, max, maxLines, m) : null; if (l?.length) return l; }
  return null;
}

/** Whole sentences from the start of a text, as many as fit in `maxLines` (never a cut sentence). */
export function wholeSentences(text: string, face: Face, max: number, maxLines: number, m: Measure): string[] {
  const parts = text.match(/[^.!?;]+[.!?;]*\s*/g) ?? [text];
  for (let n = parts.length; n > 0; n--) {
    const t = parts.slice(0, n).join('').trim().replace(/;$/, '.');
    const l = wrap(t, face, max, maxLines, m);
    if (l) return l;
  }
  return [];
}
