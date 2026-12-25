/**
 * Pure: what differs between the game's copy of a quest and Poof's, one short phrase per thing in the words the owner
 * reads, at most 6. Key order is no difference (spacing is gone once the files are parsed).
 */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The same value, whatever order its keys are written in. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)) ?? '';
const same = (a: unknown, b: unknown): boolean => canon(a) === canon(b);

const MAX_PHRASES = 6;
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** Rows by id; a row without one is named by its place. */
const rows = (v: unknown): Map<string, Obj> => new Map((Array.isArray(v) ? v : []).map((r, i) => {
  const o = isObj(r) ? r : {};
  return [typeof o.id === 'string' ? o.id : `#${i}`, o];
}));

/** How many rows of both copies differ in any of `keys`. */
const changed = (a: Map<string, Obj>, b: Map<string, Obj>, keys: readonly string[]): number =>
  [...a].filter(([id, row]) => { const other = b.get(id); return !!other && keys.some((k) => !same(row[k], other[k])); }).length;

const without = (row: Obj, keys: readonly string[]) => Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));

/** Lists told row by row: each named count, else the list's own name for anything left (order, a row in one copy only). */
function listPhrases(a: unknown, b: unknown, told: readonly { keys: string[]; one: string; many: string }[], rest: string): string[] {
  if (same(a, b)) return [];
  const [x, y] = [rows(a), rows(b)];
  const out = told.flatMap((t) => { const n = changed(x, y, t.keys); return n ? [`${t.one} ${counted(n, t.many.split('|')[0], t.many.split('|')[1])}`] : []; });
  const keys = told.flatMap((t) => t.keys);
  const stripped = (m: Map<string, Obj>) => [...m].map(([id, r]) => [id, without(r, keys)]);
  if (!same(stripped(x), stripped(y))) out.push(rest);
  return out;
}

const PLAIN: Readonly<Record<string, string>> = {
  title: 'the title', act: 'which act it is in', status: 'how far it is', logline: 'the summary', goal: 'the goal',
  whyNotFiller: 'why the quest exists', characters: 'the cast', beats: 'the beats', mechanics: 'the systems it needs',
  reward: 'the reward', difficulty: 'the difficulty', story: 'what it reads and changes in the story',
  fingerprint: 'its giver, action, place and payoff', provenance: 'where it came from', overrides: 'the checks let through',
};

export function questDiffers(game: unknown, poof: unknown): string[] {
  if (same(game, poof)) return [];
  const [g, p] = [isObj(game) ? game : {}, isObj(poof) ? poof : {}];
  const out = [
    ...listPhrases(g.autosavePoints, p.autosavePoints, [{ keys: ['why'], one: 'the reasons of', many: 'save point|save points' }], 'the save points'),
    ...listPhrases(g.lines, p.lines, [
      { keys: ['text', 'speaker'], one: 'the words of', many: 'line|lines' },
      { keys: ['audio', 'audioTake'], one: 'the sound of', many: 'line|lines' },
    ], 'which lines there are or what they are for'),
    ...Object.entries(PLAIN).flatMap(([key, words]) => (same(g[key], p[key]) ? [] : [words])),
  ];
  if (!out.length) return ['other details'];
  return out.length > MAX_PHRASES ? [...out.slice(0, MAX_PHRASES - 1), 'other details'] : out;
}
