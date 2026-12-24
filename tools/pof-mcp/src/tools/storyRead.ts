/**
 * The Story map read back bounded (`poof_status_get { part: "story" }`): counts, what is not recorded, the problems a
 * page at a time, and with `id` one quest with what it needs and what it opens. Never the whole list of quests.
 */
type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);
const rows = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isObj) : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** The most ids of one gap, and problems of one page. */
export const STORY_IDS_SHOWN = 20;
export const STORY_PROBLEMS_SHOWN = 30;
/** The most quests one problem or one quest names. */
const NAMED_SHOWN = 20;

const first = <T>(all: T[], n: number) => ({ shown: all.slice(0, n), more: Math.max(0, all.length - n) });
const tally = (values: string[]) => values.reduce<Record<string, number>>((m, v) => ({ ...m, [v]: (m[v] ?? 0) + 1 }), {});

const problemOf = (p: Rec) => {
  const q = first(strings(p.quests), NAMED_SHOWN);
  return { kind: p.kind, say: p.say, quests: q.shown, ...(q.more ? { moreQuests: q.more } : {}) };
};

function overview(story: Rec, head: Rec, from: number): Rec {
  const quests = rows(story.quests), side = quests.filter((q) => q.kind === 'quest');
  const gap = (lacks: (q: Rec) => boolean) => {
    const ids = first(side.filter(lacks).map((q) => String(q.id)), STORY_IDS_SHOWN);
    return { ids: ids.shown, ...(ids.more ? { more: ids.more } : {}) };
  };
  const notRecorded = isObj(story.notRecorded) ? story.notRecorded : {};
  const none: Readonly<Record<string, (q: Rec) => boolean>> = { act: (q) => q.act === null, place: (q) => q.place === null, line: (q) => q.line === null };
  const all = rows(story.problems), page = all.slice(from, from + STORY_PROBLEMS_SHOWN), next = from + page.length;
  return {
    ...head,
    counts: {
      quests: side.length, mainStory: quests.length - side.length, acts: rows(story.acts).length, places: rows(story.places).length, storylines: rows(story.lines).length,
      states: tally(quests.map((q) => String(q.state))), endings: rows(story.endings).length, waitingForOwner: quests.filter((q) => q.you).length, cannotBeReached: quests.filter((q) => q.stuck).length,
    },
    notRecorded: Object.fromEntries(Object.entries(notRecorded).map(([k, n]) => [k, { count: n, ...(n && none[k] ? gap(none[k]) : {}) }])),
    problems: { total: all.length, items: page.map(problemOf), ...(next < all.length ? { next, note: `${all.length - next} more with from: ${next}` } : {}) },
    sources: story.sources, notes: story.notes,
    note: 'Pass id for one quest. What the fields mean: poof_status_guide { topic: "story" }.',
  };
}

function one(story: Rec, head: Rec, id: string): Rec {
  const quests = rows(story.quests), by = new Map(quests.map((q) => [String(q.id), q]));
  const q = by.get(id);
  if (!q) {
    const near = first(quests.filter((x) => String(x.id).includes(id)).map((x) => String(x.id)), STORY_IDS_SHOWN);
    throw new Error(`no quest "${id}" on the Story map.${near.shown.length ? ` Ids holding that: ${near.shown.join(', ')}` : ' Read part story without id for what is there.'}`);
  }
  const brief = (ids: string[]) => {
    const some = first(ids, NAMED_SHOWN);
    return [...some.shown.map((x) => ({ id: x, title: by.get(x)?.title, state: by.get(x)?.state })), ...(some.more ? [{ more: some.more }] : [])];
  };
  const opens = quests.filter((x) => strings(x.needs).includes(id) || strings(x.after).includes(id)).map((x) => String(x.id));
  // A quest's choices are bounded like every list here.
  const choices = first(rows(q.choices), NAMED_SHOWN);
  return {
    ...head, quest: q.choices ? { ...q, choices: choices.shown, ...(choices.more ? { moreChoices: choices.more } : {}) } : q, needs: brief(strings(q.needs)), after: brief(strings(q.after)), opens: brief(opens),
    problems: rows(story.problems).filter((p) => strings(p.quests).includes(id)).slice(0, STORY_PROBLEMS_SHOWN).map(problemOf),
  };
}

export function storyRead(story: unknown, gameId: string, args: { id?: string; from?: number }): Rec {
  if (!isObj(story)) return { gameId, part: 'story', note: 'Nobody has recorded a quest of this game yet. poof_status_guide { topic: "story" } says how.' };
  const head = { gameId, part: 'story' };
  return args.id !== undefined ? one(story, head, args.id) : overview(story, head, Math.max(0, args.from ?? 0));
}
