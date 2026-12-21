/**
 * Plain words for the rules records (`item`, `table`): what a pipeline check's reason means, what a step decides, and
 * a reviewer's findings as a short theme plus their own key sentence. Pure. The raw text stays on the record (`raw`,
 * `full`) for Sources.
 */
import type { RuleVerdict } from '@/lib/floor/model/l2/rules';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';
import { trunc } from '../../derive';

/** What each step settles, for a step nobody has started ("Not started. It decides ..."). */
const DECIDES: Readonly<Record<string, string>> = {
  'Concept Brief': 'what it is for and why a player wants it',
  'Base Type & Rarity': 'the base it rolls on, its rarity, item level and built-in bonus',
  Affixes: 'which bonuses it can roll and how many',
  'Damage / Implicit': 'its combat numbers',
  Economy: 'its price and how much power that buys',
  Material: 'what its surface is made of',
  'Icon 2D Art': 'its picture in the bag and the shop',
  '3D Mesh': 'its model in the world',
  'Tooltip / Compare': 'the exact words the player reads',
  'Test Gate': 'how the running game proves it works',
  'UE Packaging': 'where it lives in the engine project',
  'Affix Definition': 'which stat it changes and by which rule',
  'Tiers & Item Level': 'the value range of each tier and when it opens',
  'Spawn Rules': 'which items it can appear on and how often',
  'Drop Generation': 'how often a kill drops something, and how many',
  'Rarity Odds': 'how rare each drop is',
  'Magic Find & Smart Loot': 'how luck and dry streaks bend the odds',
  'Currency & Unique Pools': 'which currency and unique items can drop',
  'Item Base Links': 'which items can drop',
  'Balance / Drop Sim': 'what an hour of play yields',
  'Inputs & Output': 'what goes in and what comes out',
  'Station & Skill': 'where it is made and the skill it needs',
  'Cost & Yield': 'what it costs against what it is worth',
  'Discovery / Unlock': 'how the player learns it',
  'Craft FX / Audio': 'how making it looks and sounds',
  'Recipe UI': 'how the recipe reads on screen',
  Localization: 'its text in every language',
  'Effect Logic': 'its strength, length, ticking and stacking',
  Balance: 'whether its numbers hold up',
};

const RULES: readonly (readonly [RegExp, string | ((m: RegExpMatchArray) => string)])[] = [
  [/^SOURCED:/, 'Copied from the Diablo I reference; not made for this game.'],
  [/non-decreasing/, 'The rule check refused it: the top value does not rise from tier to tier.'],
  [/not in the reference/, 'Copied from the Diablo I reference, which leaves some of the needed fields out.'],
  [/not found in UE Source/, 'The design is written. The engine code it names does not exist yet.'],
  [/not found in (seed_|author_)/, 'The design is written. Its row is not yet in the data the game loads.'],
  [/^(\d+) UE declaration\(s\) not realized/, (m) => `The design is written. ${m[1]} planned engine ${m[1] === '1' ? 'asset is' : 'assets are'} not in the project yet.`],
  [/no test matched/, 'The checks are written down. The engine test that would run them is not built yet.'],
  [/report: \d+ passed/, 'Its test passed in the running engine.'],
  [/swatch preview/, 'Only a colour swatch stands in for it; no picture or model was generated.'],
  [/no generation history/, 'A picture is marked as chosen, but there is no record of it being generated.'],
  [/^candidate \d+/, 'A picture was generated and chosen.'],
  [/links? resolve|no links declared/, 'Passed: every link to another record is good.'],
  [/has 0 item/, 'The list the check counts is still empty.'],
  [/missing numeric field/, 'Some of the numbers it needs are not filled in.'],
  [/missing:/, 'Some of the fields it needs are not filled in.'],
];

const BY_STATUS: Readonly<Record<string, string>> = {
  pass: 'Passed its automatic check.', deferred: 'Written. It waits for a check in the engine.',
  pending: 'Written. Its automatic check has not passed yet.', fail: 'Failed its automatic check.',
};

/** The reason a step stands where it does, in one or two plain sentences. */
export function plainReason(step: string, status: string | undefined, raw: string | undefined): string {
  if (!status) return DECIDES[step] ? `Not started. This step decides ${DECIDES[step]}.` : 'Not started.';
  for (const [re, say] of RULES) {
    const m = raw?.match(re);
    if (m) return typeof say === 'string' ? say : say(m);
  }
  return BY_STATUS[status] ?? 'Written.';
}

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

export function readVerdict(v: JudgeVerdict, currentHash: string | undefined): RuleVerdict {
  const full = cleanFindings(v.findings ?? '');
  const passed = v.verdict === 'pass';
  const picture = v.judge === 'vlm';
  const theme = passed ? undefined : themeOf(full, picture);
  const quote = keySentence(full, passed || picture);
  return {
    by: picture ? 'picture' : v.judge === 'human' ? 'owner' : 'design', passed,
    ...(Number.isFinite(v.score) ? { score: v.score } : {}),
    ...(theme ? { theme } : {}),
    ...(quote ? { quote } : {}),
    ...(full ? { full: trunc(full, 4000) } : {}),
    ...(v.contentHash && currentHash && v.contentHash !== currentHash ? { older: true } : {}),
  };
}
