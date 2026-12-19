/**
 * Floor Plan v2's pure reading of a `pof.status-snapshot/4`: what each room's status strip draws, when its walls are
 * heavy, which view blocks it shows, what the hall headlines when nothing is selected (the top move), the two lanes of
 * problems, and the review queue of drafts. No React, no clock: ages and countdowns are measured against `asOf`.
 */
import { PLAN_ROOMS, type Blocker, type Dominant, type StatusSnapshot, type StatusView, type Thought, type ViewBlock } from '@pof-std/contracts';
import { isSettled, moverOf, planDecisions, planRoomAreas, type PlanDecision, type PlanRoomArea } from './model';
import { timelineOf, type Timeline } from './pulseModel';
import { titleLines, toReviewOf, workingOf } from './thoughts/thoughtModel';

/** A decision's segment in a room's status strip; attention = a decision with an open problem on it. */
export type Segment = 'confirmed' | 'drafted' | 'open' | 'attention';
export const SEGMENT_ORDER: Segment[] = ['confirmed', 'drafted', 'open', 'attention'];

export function segmentOf(d: PlanDecision): Segment | null {
  if (d.state === 'na') return null;
  if (d.problems.length > 0 || d.state === 'blocked') return 'attention';
  if (isSettled(d.state)) return 'confirmed';
  return d.state === 'proposed' ? 'drafted' : 'open';
}

export type FigureBlock = Extract<ViewBlock, { type: 'figure' }>;

/**
 * Which block a room draws at rest: ONE, the most visual the agent wrote. Progress toward a scope and a designed-vs-built
 * tally say the most, so they come first. A cards block counts only when a card has a picture (its portraits are the
 * visual), a tally only when something is designed; text, facts and chips never draw at rest (they show when the room
 * is open).
 */
export const REST_ORDER: ViewBlock['type'][] = ['progress', 'tally', 'trend', 'figure', 'steps', 'bars', 'swatches', 'images', 'checklist', 'cards'];

const drawsAtRest = (b: ViewBlock) =>
  b.type === 'cards' ? b.items.some((c) => c.image) : b.type === 'tally' ? b.items.some((i) => i.designed > 0) : b.type !== 'asks';

export function restBlockOf(blocks: ViewBlock[] | undefined): ViewBlock | undefined {
  const drawable = (blocks ?? []).filter(drawsAtRest);
  for (const t of REST_ORDER) {
    const b = drawable.find((x) => x.type === t);
    if (b) return b;
  }
  return undefined;
}

/** Same kind of block (a steps block also by shape): the hall's version of it is the fuller one. */
const sameKind = (a: ViewBlock, b: ViewBlock) =>
  a.type === b.type && (a.type !== 'steps' || b.type !== 'steps' || a.shape === b.shape);

/**
 * What the hall draws when a room is open: the room's own blocks the hall does not already draw in a fuller form (a
 * block of the same kind), then the hall's blocks. So nothing the room held at rest is lost when it opens.
 */
export function openBlocksOf(view: StatusView | undefined): ViewBlock[] {
  const hall = view?.hall ?? [];
  const room = (view?.room ?? []).filter((b) => !hall.some((h) => sameKind(h, b)));
  return [...room, ...hall];
}

/**
 * An open room's main column, in reading order: the LEAD (the hall's fuller version of the block the room draws at
 * rest, so the room's picture grows into its detail), then the rest; the agent's `asks` go to the side column.
 */
export function hallLayoutOf(view: StatusView | undefined): { lead: ViewBlock | undefined; rest: ViewBlock[]; asks: Extract<ViewBlock, { type: 'asks' }>[] } {
  const all = openBlocksOf(view);
  const asks = all.filter((b): b is Extract<ViewBlock, { type: 'asks' }> => b.type === 'asks');
  const body = all.filter((b) => b.type !== 'asks');
  const rest0 = restBlockOf(view?.room);
  const lead = rest0 ? body.find((b) => sameKind(b, rest0)) : restBlockOf(body);
  return { lead, rest: body.filter((b) => b !== lead), asks };
}

export interface Room {
  /** The plan room (`PLAN_ROOMS`) rolled up as an area: its decisions and the problems on them. */
  area: PlanRoomArea;
  /** One per decision that applies, in strip order. */
  segments: Segment[];
  drafts: number;
  open: number;
  /** Nothing open or drafted (and something applies): heavy walls. */
  settled: boolean;
  view: StatusView | undefined;
  /** The one block the room draws at rest (`restBlockOf`); none: the room draws its decisions' marks. */
  rest: ViewBlock | undefined;
  /** Vision only (it holds ship): the milestone line Poof draws itself from `meta.milestones` (it leads over any written block). */
  timeline: Timeline | null;
  /** The owner's thoughts drawn in this room (`snap.thoughts` by `room`), newest first. */
  thoughts: Thought[];
}

export function roomOf(area: PlanRoomArea, view: StatusView | undefined, timeline: Timeline | null = null, thoughts: Thought[] = []): Room {
  const segs = area.decisions.map(segmentOf).filter((s): s is Segment => s !== null);
  const segments = SEGMENT_ORDER.flatMap((k) => segs.filter((s) => s === k));
  const live = area.decisions.filter((d) => d.state !== 'na');
  const drafts = live.filter((d) => d.state === 'proposed').length;
  const open = live.filter((d) => d.state === 'open' || d.state === 'asked').length;
  return {
    area, segments, drafts, open, view, rest: restBlockOf(view?.room), timeline: area.id === 'vision' ? timeline : null, thoughts,
    settled: live.length > 0 && live.every((d) => isSettled(d.state)),
  };
}

export function planRooms(snap: StatusSnapshot): Room[] {
  const timeline = timelineOf(snap);
  // Only the rooms drawn by views read one (vision, story and tech are also area ids); the others draw the production or the work.
  const thoughts = snap.thoughts ?? [];
  return planRoomAreas(snap, planDecisions(snap)).map((a) => roomOf(a, a.def.source === 'views' ? snap.views?.[a.id] : undefined, timeline,
    thoughts.filter((t) => t.room === a.id)));
}

/** "6 drafts · 1 open", "all settled", "not needed". */
export function stripWords(r: Room): string {
  const parts = [r.drafts && `${r.drafts} ${r.drafts === 1 ? 'draft' : 'drafts'}`, r.open && `${r.open} open`].filter(Boolean);
  if (parts.length) return parts.join(' · ');
  return r.segments.length === 0 ? 'not needed' : r.settled ? 'all settled' : `${r.segments.length} decisions`;
}

/**
 * What a room's head says, in words, only when non-zero: what needs the owner (problems only a person can move, and
 * decisions asked of them) and the drafts waiting to be confirmed. Replaces the decision segbar and problem keynote
 * glyphs that nobody could read at that size.
 */
/**
 * The owner's thoughts add two: "1 to review" (a part waits for their review, dashed like to-confirm) and "2 working"
 * (the agent works them now, with a live dot); their `title` lists each thought and its current part. Order: you,
 * review, working, confirm.
 */
export interface Badge { kind: 'you' | 'review' | 'working' | 'confirm'; n: number; text: string; title?: string }

export function badgesOf(r: Room): Badge[] {
  const asked = r.area.decisions.filter((d) => d.state === 'asked').length;
  const you = r.area.problems.filter((b) => moverOf(b).needsHuman).length + asked;
  const review = toReviewOf(r.thoughts ?? []);
  const working = workingOf(r.thoughts ?? []);
  const out: Badge[] = [];
  if (you > 0) out.push({ kind: 'you', n: you, text: `${you} ${you === 1 ? 'needs' : 'need'} you` });
  if (review.length) out.push({ kind: 'review', n: review.length, text: `${review.length} to review`, title: titleLines(review) });
  if (working.length) out.push({ kind: 'working', n: working.length, text: `${working.length} working`, title: titleLines(working) });
  if (r.drafts > 0) out.push({ kind: 'confirm', n: r.drafts, text: `${r.drafts} to confirm` });
  return out;
}

/** The drafted decisions waiting for the owner, in plan order (one room, or all). */
export function draftIds(snap: StatusSnapshot, room?: string): string[] {
  return planDecisions(snap).filter((d) => d.state === 'proposed' && (!room || d.room === room)).map((d) => d.id);
}

/* ------------------------------------------------------------ the hall at home */

export type TopMove = { kind: 'problem'; b: Blocker } | { kind: 'question'; q: Extract<Dominant, { kind: 'question' }> } | null;

/** The first problem only a person can move; else rank 1; else the decision asked now. */
export function topMoveOf(snap: StatusSnapshot): TopMove {
  const human = snap.blockers.find((b) => b.action?.needsHuman === true);
  const b = human ?? snap.blockers[0];
  if (b) return { kind: 'problem', b };
  return snap.dominant?.kind === 'question' ? { kind: 'question', q: snap.dominant } : null;
}

/** "Your move" holds every problem only a person can move; "Claude Code's move" the rest. */
export function lanesOf(snap: StatusSnapshot): { mine: Blocker[]; agent: Blocker[] } {
  const mine = snap.blockers.filter((b) => moverOf(b).needsHuman);
  return { mine, agent: snap.blockers.filter((b) => !moverOf(b).needsHuman) };
}

/** "ranks 2-6 of 11", "ranks 1, 4 of 5", "" when the lane is empty. */
export function rankWords(lane: Blocker[], total: number): string {
  if (!lane.length) return '';
  const r = lane.map((b) => b.rank);
  const run = r.every((x, i) => i === 0 || x === r[i - 1] + 1);
  const list = r.length === 1 ? `rank ${r[0]}` : run ? `ranks ${r[0]}-${r[r.length - 1]}` : `ranks ${r.join(', ')}`;
  return `${list} of ${total}`;
}

export function areaLabel(snap: StatusSnapshot, id: string): string {
  return snap.areas.find((a) => a.id === id)?.label ?? id;
}

/** A plan room's name ("Characters"); an unknown id is said as given. */
export function roomLabel(id: string): string {
  return PLAN_ROOMS.find((r) => r.id === id)?.label ?? id;
}

/* ------------------------------------------------------------ dates */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "14 Jun 2027" (or "14 Jun" with `year: false`) from an ISO instant or a YYYY-MM-DD day, read in UTC. */
export function fmtDay(at: string, year = true): string {
  const t = Date.parse(at.length === 10 ? `${at}T00:00:00Z` : at);
  if (!Number.isFinite(t)) return at;
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ''}`;
}

export interface Flag { label: string; day: string; pct: number; done: boolean }

/** The milestones placed on the line from today (`asOf`, 0 %) to launch (100 %); past ones pin to 0. */
export function flagsOf(snap: StatusSnapshot): Flag[] {
  const start = Date.parse(snap.asOf);
  const end = snap.meta.launchAt ? Date.parse(snap.meta.launchAt) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  return (snap.meta.milestones ?? []).map((m) => {
    const t = Date.parse(`${m.date}T00:00:00Z`);
    const pct = Math.max(0, Math.min(100, (100 * (t - start)) / (end - start)));
    return { label: m.label, day: fmtDay(m.date, false), pct, done: m.done === true };
  });
}
