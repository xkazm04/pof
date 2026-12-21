/**
 * A reviewer's findings as a short theme plus their own key sentence. Pure. The whole text stays on the record
 * (`full`) for Sources. What a step's own check said is worded in `read/stepReason.ts`.
 */
import type { RuleVerdict } from '@/lib/floor/model/l2/rules';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';
import { trunc } from '../../derive';
import { readable } from '../../internalWords';

/** Reviewer findings without the machine tags in front, code marks and record addresses. */
export function cleanFindings(t: string): string {
  return t.replace(/^(\s*\[[^\]]*\])+\s*/, '').replace(/`/g, '').replace(/\b[a-z-]+::/g, '').replace(/\s+/g, ' ').trim();
}

const THEMES: readonly (readonly [RegExp, string])[] = [
  [/off-canon|star wars|does(?:n't| not) belong|wrong (?:world|fiction)|reskin/i, 'It does not belong to this world.'],
  [/contradict|disagree|inconsisten|inverts on itself|incompatible|do(?:es)? not match|mismatch|falsified|violat|break(?:s)? the|sits oddly|coherence break/i, 'Its own numbers or statements contradict each other.'],
  [/meta-commentary|written to the grader|(?:to|at) (?:a|the) (?:grader|reviewer)|defensive|self-justif|audit|changelog|scaffolding|grading-harness|checker/i, 'Too much of the text argues with the reviewer instead of designing.'],
  [/no data source|does not exist|do(?:es)? not exist|never (?:declared|defined|states)|undeclared|dangling|unresolved|nothing (?:seeds|behind)/i, 'It relies on something nobody has defined.'],
  [/placeholder|template|generic|boilerplate/i, 'Parts of it still read like a placeholder.'],
  [/mostly contract|not evidence|nothing (?:runs|executes)|never observed|unproven|not (?:yet )?(?:built|implemented)/i, 'Little of it is proven in the running game yet.'],
];
const PICTURE_THEMES: typeof THEMES = [
  [/watermark|signature|stray text/i, 'The picture carries a stray signature or text.'],
  [/art direction|art canon|silhouette|readab|legib|composition|style|anchors/i, 'The picture misses the art direction.'],
];
const TURN = /\b(but|however|yet|what holds|the problem|fails?|contradict\w*|weak\w*|missing|soft spots?)\b/i;

/** Split into sentences without breaking decimals or abbreviations. */
const sentences = (t: string): string[] => t.split(/(?<=[a-z0-9)"'\]][.!?])\s+(?=[A-Z("'])/).map((x) => x.trim()).filter(Boolean);

/** At most `n` characters, cut between words. */
const clip = (t: string | undefined, n = 240): string | undefined => (t && t.length > n ? `${t.slice(0, t.lastIndexOf(' ', n - 1)).replace(/[\s,;:(\u2014-]+$/, '')}\u2026` : t);

/** The part of the findings that says what is wrong: from the turning word of the first sentence that has one. */
export function keySentence(full: string, whole: boolean): string | undefined {
  const all = sentences(full);
  if (whole) return clip(all[0]);
  const hit = all.find((x) => TURN.test(x)) ?? all[0];
  if (!hit) return undefined;
  const cut = hit.search(/(?:[\u2014,;:]| )\s*(?:but|yet|however)\b/i);
  const part = hit.slice(Math.max(0, cut)).replace(/^[\s\u2014,;:]*(?:but|yet|however)\b[\s,]*/i, '');
  if (part.length < 60) return clip([hit, all[all.indexOf(hit) + 1]].filter(Boolean).join(' ').replace(/^(?:But|Yet|However),? (\w)/, (_, x: string) => x.toUpperCase()));
  return clip(part.charAt(0).toUpperCase() + part.slice(1));
}

/**
 * The first complaint the reviewer makes, as a theme: praise in front of the turn ("clean arithmetic, but ...") and
 * negated words ("found no contradiction") do not count. No theme when none is recognised; the page then quotes them.
 */
export function themeOf(full: string, picture: boolean): string | undefined {
  const turn = picture ? 0 : Math.max(0, full.search(/\b(?:but|however|yet|what holds)\b/i));
  return firstTheme(unnegated(full.slice(turn)), picture) ?? firstTheme(unnegated(full), picture);
}
const unnegated = (t: string): string => t.replace(/\b(?:no|without|zero|any|not a single|never)\s+(?:\w+\s+)?(?:contradict\w*|mismatch\w*|inconsisten\w*|placeholder\w*|template\w*)/gi, '');

function firstTheme(body: string, picture: boolean): string | undefined {
  let best: { at: number; say: string } | undefined;
  for (const [re, say] of picture ? PICTURE_THEMES : THEMES) {
    const at = body.search(re);
    if (at >= 0 && (!best || (at < best.at && !picture))) best = { at, say };
  }
  return best?.say;
}

/**
 * The sentence a page quotes: the key one among those a reader can read. Code names stay in the folded full text. When
 * only praise is left of a review that sent the step back, nothing is quoted: it would say the opposite.
 */
function quoteOf(full: string, whole: boolean): string | undefined {
  const open = readable(full);
  if (!open || (!whole && open !== full && !TURN.test(open))) return undefined;
  const said = keySentence(open, whole);
  // Some findings were stored cut off in the middle of a word.
  return said && !/[.!?\u2026)"'\u201D\u2019]$/.test(said) ? `${said.replace(/\s+\S*$/, '')}\u2026` : said;
}

export function readVerdict(v: JudgeVerdict, currentHash: string | undefined): RuleVerdict {
  const full = cleanFindings(v.findings ?? '');
  const passed = v.verdict === 'pass';
  const picture = v.judge === 'vlm';
  const theme = passed ? undefined : themeOf(full, picture);
  const quote = quoteOf(full, passed || picture);
  return {
    by: picture ? 'picture' : v.judge === 'human' ? 'owner' : 'design', passed,
    ...(Number.isFinite(v.score) ? { score: v.score } : {}),
    ...(theme ? { theme } : {}),
    ...(quote ? { quote } : {}),
    ...(full ? { full: trunc(full, 4000) } : {}),
    ...(v.contentHash && currentHash && v.contentHash !== currentHash ? { older: true } : {}),
  };
}
