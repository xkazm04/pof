/**
 * How an option card reads its text, as pure functions: the summary's lead-in (the kicker set bold, the rest regular),
 * the body's lines as bullets with a semantic marker (a fit, a cost or risk, or neutral) when a line opens with a cue
 * word, and whether an option is a "decide later" one. No React here, so the rules are unit-tested on their own.
 */

export type BulletTone = 'pro' | 'con' | 'neutral';

export interface Bullet {
  tone: BulletTone;
  /** The cue that set the tone, shown as the marker's word ("Risk", "Cheapest"); absent on a neutral line. */
  cue?: string;
  /** True when the cue was a label ("Risk: ...") whose colon the marker absorbs; false when it is the line's first word. */
  label?: boolean;
  /** The line's text after a label cue, or after the cue word when it is the first word; the whole line when neutral. */
  text: string;
}

/** A fit or upside: the line argues for the option. */
const PRO_WORDS = ['matches', 'cheapest', 'cheap', 'most', 'best', 'keeps', 'fits', 'easiest', 'widest', 'rewards', 'proven', 'upside', 'pro', 'plus'];
/** A cost, risk or gap: the line argues against it, or names what it would take. */
const CON_WORDS = ['trade-off', 'tradeoff', 'risk', 'risks', 'known', 'needs', 'cost', 'costs', 'costly', 'harder', 'loses', 'slower', 'heavier', 'downside', 'con', 'caveat'];
/** "Most costly", "Best only if": a pro word turned into a cost by the word after it. */
const TURNS_CON = /^(costly|expensive|risky|work|complex|fragile|demanding)\b/i;

const LABEL = /^([A-Za-z][A-Za-z-]*(?: [A-Za-z][A-Za-z-]*)?)\s*:\s+(.+)$/;
const FIRST_WORD = /^([A-Za-z][A-Za-z-]*)\b(.*)$/;
const BOLD_LABEL = /^(?:\*\*([^*]+?):\*\*|\*\*([^*]+?)\*\*:)\s+/;

function toneOf(word: string, after: string): BulletTone {
  const w = word.toLowerCase();
  if (CON_WORDS.includes(w)) return 'con';
  if (PRO_WORDS.includes(w)) return TURNS_CON.test(after.trim()) ? 'con' : 'pro';
  return 'neutral';
}

/** One body line as a bullet: a label cue ("Risk: x") becomes marker "Risk" + "x"; a first-word cue stays in the line. */
export function classifyLine(raw: string): Bullet {
  const line = raw.trim().replace(/^[-*•]\s+/, '');
  // A bold label ("**Risk:** x" or "**Risk**: x") reads as the plain label for the cue; a neutral line keeps its bold.
  const label = LABEL.exec(line.replace(BOLD_LABEL, '$1$2: '));
  if (label) {
    // "Risk: x", "Most costly: x", "Main risk: x": the label's first word sets the tone, else its last.
    const [head, ...tail] = label[1].split(' ');
    const byHead = toneOf(head, tail.join(' '));
    const tone = byHead !== 'neutral' || !tail.length ? byHead : toneOf(tail[tail.length - 1], '');
    if (tone !== 'neutral') return { tone, cue: label[1], label: true, text: label[2] };
  }
  const first = FIRST_WORD.exec(line);
  if (first) {
    const tone = toneOf(first[1], first[2]);
    if (tone !== 'neutral') return { tone, cue: first[1], label: false, text: first[2] };
  }
  return { tone: 'neutral', text: line };
}

/** What a body line is, for drawing it: a subheading, a typed list item, or a plain line. */
export type LineKind = 'heading' | 'item' | 'text';

export interface BodyLine extends Bullet {
  kind: LineKind;
  /** A blank line came before it: it opens a new group. */
  gap?: boolean;
  /** An ordered item's number ("1."), kept so the order still reads. */
  ordinal?: string;
  /** The line as written, without its list marker or heading marks (prose views draw this, cue included). */
  src: string;
}

/** A subheading line: `#` to `###`, or a line that is only bold (`**Works**`, `__Works__`, an optional trailing colon). */
const HEADING = /^(?:#{1,3}\s+(.+?)\s*#*|\*\*([^*]+?)\*\*:?|__([^_]+?)__:?)$/;
const ITEM = /^[-*•]\s+(.+)$/;
const ORDERED = /^(\d{1,3}[.)])\s+(.+)$/;

/** One trimmed, non-empty line as a BodyLine (no gap). */
export function lineOf(line: string): BodyLine {
  const h = HEADING.exec(line);
  if (h) {
    const text = (h[1] ?? h[2] ?? h[3]).trim();
    return { kind: 'heading', tone: 'neutral', text, src: text };
  }
  const o = ORDERED.exec(line);
  if (o) return { ...classifyLine(o[2]), kind: 'item', ordinal: o[1], src: o[2] };
  const item = ITEM.exec(line);
  return { ...classifyLine(line), kind: item ? 'item' : 'text', src: item ? item[1] : line };
}

/** The body's lines with their kind; a blank line marks the next line as opening a group. */
export function bodyLines(body: string | undefined): BodyLine[] {
  const out: BodyLine[] = [];
  let gap = false;
  for (const raw of (body ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { gap = out.length > 0; continue; }
    out.push(gap ? { ...lineOf(line), gap: true } : lineOf(line));
    gap = false;
  }
  return out;
}

/** The first `limit` non-heading lines, with the headings that lead into them (never a trailing heading). */
export function limitLines(lines: BodyLine[], limit: number | undefined): BodyLine[] {
  if (limit === undefined) return lines;
  const out: BodyLine[] = [];
  let n = 0;
  for (const l of lines) {
    if (n >= limit) break;
    out.push(l);
    if (l.kind !== 'heading') n++;
  }
  while (out.length && out[out.length - 1].kind === 'heading') out.pop();
  return out;
}

/** The body's non-empty lines as bullets. */
export function bodyBullets(body: string | undefined): Bullet[] {
  return (body ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(classifyLine);
}

export interface Kicker {
  /** The lead-in, set bold (absent when the summary has no clean break). */
  kicker?: string;
  /** The rest, set regular; the whole summary when there is no kicker. */
  rest: string;
}

const KICKER_MAX = 64;

/**
 * The summary's lead-in: up to the first ':' or ' - ' (or an en / em dash between spaces); failing those, up to the
 * first ';'. Only a short lead-in with text after it counts, and never a break inside quotes.
 */
export function splitKicker(summary: string): Kicker {
  const s = summary.trim();
  const at = (re: RegExp, from = 0): RegExpExecArray | null => {
    const g = new RegExp(re.source, 'g');
    g.lastIndex = from;
    for (let m = g.exec(s); m && m.index <= KICKER_MAX; m = g.exec(s)) if (clean(s.slice(0, m.index))) return m;
    return null;
  };
  const strong = [at(/:\s+/), at(/\s[-–—]\s/)].filter((m): m is RegExpExecArray => !!m).sort((a, b) => a.index - b.index)[0];
  // A long summary with no stronger break may still lead with a clause: its first ';', else a ', ' late enough to
  // carry a thought (not "Same core, ...").
  const m = strong ?? at(/;\s+/) ?? (s.length > LONG ? at(/,\s+/, COMMA_MIN) : null);
  if (!m) return { rest: s };
  const kicker = s.slice(0, m.index).trim();
  const rest = s.slice(m.index + m[0].length).trim();
  if (!kicker || !rest || kicker.length > KICKER_MAX) return { rest: s };
  return { kicker, rest: rest[0].toUpperCase() + rest.slice(1) };
}

/** A summary this long, with no kicker, is set a step smaller so it does not read as a wall. */
export const LONG = 60;
const COMMA_MIN = 12;

/** A lead-in may not end inside quotes or brackets. */
function clean(kicker: string): boolean {
  const n = (re: RegExp) => (kicker.match(re) ?? []).length;
  return n(/"/g) % 2 === 0 && n(/\(/g) === n(/\)/g) && n(/\[/g) === n(/\]/g);
}

/** A "decide later" option: it defers the choice rather than making it, so it is drawn lighter. */
export function isDeferOption(summary: string): boolean {
  return /^\s*(decide later|later\b)/i.test(summary) || /after the first playable/i.test(summary);
}

/** Which marker tones a set of bodies uses (for the legend: shown only when markers are present). */
export function markerTones(bodies: readonly (string | undefined)[]): Exclude<BulletTone, 'neutral'>[] {
  const seen = new Set(bodies.flatMap((b) => bodyBullets(b).map((x) => x.tone)));
  return (['pro', 'con'] as const).filter((t) => seen.has(t));
}
