/**
 * The Floor Plan's pure reading of a `pof.status-snapshot/4` (WP3, 2026-12-17; v2 helpers in `planModel.ts`): what each mark draws, who has the move
 * on each problem, which problem takes the spotlight, how a room's walls are drawn, and whether the owner's last click
 * on a decision or problem still waits for the agent. Ported from the tested renderer (`model.mjs`, `chrome.mjs`) so the
 * page shows what the four golden-path rounds measured. No React, no clock: every age is measured against `asOf`.
 */
import { PLAN_ROOMS, roomOfDecision, type PlanRoomDef, type PlanRoomId } from '@pof-std/contracts';
import type { AreaRollup, Blocker, DecisionState, DecisionView, HistoryEntry, StatusSnapshot } from '@pof-std/contracts';

export const AGENT = 'Claude Code';

/** What a mark draws: a decision state, or a problem flag laid over it. */
export type MarkKind = DecisionState | 'attention';

/** The owner-facing word for each mark (the tested key's words). */
export const MARK_LABEL: Record<MarkKind, string> = {
  open: 'Open', asked: 'Asked now', proposed: 'Drafted', confirmed: 'Confirmed', locked: 'Locked',
  evidenced: 'Proven', blocked: 'Blocked', na: 'Not needed', attention: 'Needs attention',
};

/** The key's order. */
export const KEY_ORDER: MarkKind[] = ['open', 'asked', 'proposed', 'confirmed', 'evidenced', 'locked', 'blocked', 'attention', 'na'];

const SETTLED: ReadonlySet<DecisionState> = new Set(['confirmed', 'locked', 'evidenced']);
export const isSettled = (s: DecisionState) => SETTLED.has(s);

/** `room`: the plan room the decision is drawn in (`roomOfDecision`); `area` stays its decision area. */
export interface PlanDecision extends DecisionView { id: string; room: PlanRoomId; mark: MarkKind; problems: Blocker[] }

/** The worst open problem on a decision draws over its state; a `blocked` state draws as blocked. */
export function markOf(d: DecisionView, problems: Blocker[]): MarkKind {
  if (d.state === 'blocked' || problems.some((b) => b.severity === 'blocked')) return 'blocked';
  if (problems.length > 0) return 'attention';
  return d.state;
}

/** "<decision label> · <state>", plus the state underneath a problem flag. */
export function markName(d: PlanDecision): string {
  const under = d.mark !== d.state && d.state !== 'blocked' ? `, ${MARK_LABEL[d.state].toLowerCase()}` : '';
  return `${d.label} · ${MARK_LABEL[d.mark]}${under}`;
}

export function planDecisions(snap: StatusSnapshot): PlanDecision[] {
  return Object.entries(snap.dimensions).map(([id, d]) => {
    const problems = snap.blockers.filter((b) => b.dimension === id);
    return { ...d, id, room: roomOfDecision(id, d.area), problems, mark: markOf(d, problems) };
  });
}

/** How a room's walls are drawn: ink when most is settled, pencil when most is at least drafted, dashed when open. */
export type WallMode = 'ink' | 'pencil' | 'open' | 'ghost';

export interface PlanArea extends AreaRollup { decisions: PlanDecision[]; mode: WallMode; flag: 'blocked' | 'attention' | null; problems: Blocker[] }

/** The room a problem is drawn in: its decision's room. */
export function roomOfProblem(snap: StatusSnapshot, b: Blocker): PlanRoomId {
  return roomOfDecision(b.dimension, snap.dimensions[b.dimension]?.area ?? b.area);
}

/**
 * The plan's rooms (`PLAN_ROOMS`) as areas: each holds the decisions drawn in it and the problems on them, rolled up
 * the way an area is. A room with no decisions (Daily run) has none.
 */
export interface PlanRoomArea extends PlanArea { def: PlanRoomDef }

export function planRoomAreas(snap: StatusSnapshot, decisions: PlanDecision[]): PlanRoomArea[] {
  return PLAN_ROOMS.map((def) => {
    const ds = decisions.filter((d) => d.room === def.id);
    const counts: AreaRollup['counts'] = { open: 0, asked: 0, proposed: 0, confirmed: 0, locked: 0, evidenced: 0, blocked: 0 };
    for (const d of ds) if (d.state !== 'na') counts[d.state] += 1;
    const problems = snap.blockers.filter((b) => roomOfProblem(snap, b) === def.id);
    const live = ds.filter((d) => d.state !== 'na');
    const status: AreaRollup['status'] = !live.length ? 'na' : problems.some((b) => b.severity === 'blocked') ? 'blocked'
      : problems.length ? 'attention' : counts.asked ? 'asked' : live.every((d) => isSettled(d.state)) ? 'done' : 'partial';
    return { ...rollupArea({ id: def.id, label: def.label, status, dimensions: ds.length, counts }, ds, problems), def };
  });
}

function rollupArea(a: AreaRollup, ds: PlanDecision[], problems: Blocker[]): PlanArea {
  const live = ds.filter((d) => d.state !== 'na');
  const n = live.length;
  const set = live.filter((d) => isSettled(d.state)).length;
  const pen = live.filter((d) => d.state === 'proposed').length;
  const mode: WallMode = !n ? 'ghost' : set > n / 2 ? 'ink' : set + pen > n / 2 ? 'pencil' : 'open';
  const flag = ds.some((d) => d.mark === 'blocked') ? 'blocked' : ds.some((d) => d.mark === 'attention') ? 'attention' : null;
  return { ...a, decisions: ds, mode, flag, problems };
}

/* ------------------------------------------------------------ who has the move */

export const isYou = (n: string | undefined) => /^you$/i.test(String(n ?? '').trim());
const isAgentName = (n: string) => /^claude(\s+code)?$/i.test(n.trim());
const human = (n: string | undefined): n is string => !!n && !isAgentName(n);
export const possessive = (n: string) => `${n}’${/s$/i.test(n) ? '' : 's'}`;

export interface Mover {
  kind: 'you' | 'person' | 'agent';
  /** Who makes the move. */
  who: string;
  /** "Your move", "Tom’s move", "Claude Code’s move". */
  label: string;
  needsHuman: boolean;
  /** What the agent is doing (agent moves), or what has to happen (a person's). */
  what: string;
}

/** One statement of responsibility per problem (the tested rule: a move only a person can make is never the agent's). */
export function moverOf(b: Blocker): Mover {
  const actor = b.action?.who ?? b.owner ?? '';
  const what = b.action?.what ?? '';
  const needsHuman = b.action ? b.action.needsHuman : human(actor);
  if (needsHuman) {
    const who = human(actor) ? actor : human(b.owner) ? b.owner : 'you';
    return { kind: isYou(who) ? 'you' : 'person', who, label: isYou(who) ? 'Your move' : `${possessive(who)} move`, needsHuman, what };
  }
  const who = !actor || human(actor) ? AGENT : actor;
  return { kind: 'agent', who, label: `${possessive(who)} move`, needsHuman, what };
}

/** A choice the agent can take is the filled one. */
export function isAgentChoice(c: { label: string; then: string }): boolean {
  return /\bclaude\b/i.test(c.label) || /^claude\b/i.test(c.then);
}

export interface Spotlight {
  /** The problem the card headlines. */
  card: Blocker;
  /** Rank 1, said in one line above the card, when the card is the owner's first move and rank 1 is somebody else's. */
  rankOne: Blocker | null;
  /** The card is the owner's first move under a rank 1 that is not theirs. */
  firstMove: boolean;
}

/** The viewer's own first move takes the card when rank 1 is not theirs to make; rank 1 is then said above it. */
export function spotlightOf(snap: StatusSnapshot): Spotlight | null {
  if (snap.dominant?.kind !== 'blocker') return null;
  const rank1 = snap.blockers[0];
  if (!rank1) return null;
  const mine = (b: Blocker) => moverOf(b).kind === 'you';
  const first = mine(rank1) ? null : snap.blockers.find(mine) ?? null;
  return first ? { card: first, rankOne: rank1, firstMove: true } : { card: rank1, rankOne: null, firstMove: false };
}

/* ------------------------------------------------------------ the owner's click, waiting */

export type ClickState = 'pending' | 'applied' | 'failed' | 'expired';
export interface ClickNote { state: ClickState; what: string; at: string }

const DECISION_LINE = (what: string, label: string) =>
  what === `You answered: ${label}` || what.endsWith(`decide: ${label}`) || what.startsWith(`You moved ${label} to `);
const PROBLEM_LINE = (what: string, title: string) =>
  what.endsWith(`: ${title}`) && (what.startsWith('You chose "') || what.startsWith('You asked Claude Code to decide: '));
const SETTLE = new Set<HistoryEntry['kind']>(['inbox-settled', 'inbox-expired']);

function settleNote(h: HistoryEntry): ClickNote {
  const state: ClickState = h.kind === 'inbox-expired' ? 'expired' : h.to === 'applied' ? 'applied' : 'failed';
  return { state, what: h.what, at: h.at };
}

/**
 * Where the owner's newest click on a decision stands, read from the history (newest first): its `owner-action` line,
 * then the agent's `inbox-settled` / expiry line for the same decision. `null` = no click on record.
 */
export function decisionClick(snap: StatusSnapshot, dimension: string, label: string): ClickNote | null {
  for (const h of snap.history) {
    if (h.dimension !== dimension) continue;
    if (SETTLE.has(h.kind)) return settleNote(h);
    if (h.kind === 'owner-action' && DECISION_LINE(h.what, label)) {
      return snap.inbox.pendingDimensions?.includes(dimension) ? { state: 'pending', what: h.what, at: h.at } : null;
    }
  }
  return null;
}

/**
 * The same for a problem: waiting exactly while the snapshot lists its id in `inbox.pendingProblems`, described by
 * the newest matching `owner-action` line.
 */
export function problemClick(snap: StatusSnapshot, b: Blocker): ClickNote | null {
  if (!snap.inbox.pendingProblems?.includes(b.id)) return null;
  for (const h of snap.history) {
    if (h.kind === 'owner-action' && h.dimension === b.dimension && PROBLEM_LINE(h.what, b.title)) {
      return { state: 'pending', what: h.what, at: h.at };
    }
  }
  return { state: 'pending', what: `Your click on: ${b.title}`, at: snap.asOf };
}

/* ------------------------------------------------------------ ages and words */

const DAY = 86_400_000;
/** "today", "3 h ago", "5 days ago", measured against the snapshot's `asOf`. */
export function ago(at: string | undefined, asOf: string): string {
  if (!at) return 'not recorded';
  const ms = Date.parse(asOf) - Date.parse(at);
  if (!Number.isFinite(ms)) return 'not recorded';
  if (ms < 3_600_000) return 'just now';
  if (ms < DAY) return `${Math.round(ms / 3_600_000)} h ago`;
  const d = Math.round(ms / DAY);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** "opened today", "open for 5 days" (the tested wording). */
export function openFor(at: string, asOf: string): string {
  const ms = Date.parse(asOf) - Date.parse(at);
  if (!Number.isFinite(ms)) return '';
  const d = Math.floor(ms / DAY);
  return d <= 0 ? 'opened today' : `open for ${d === 1 ? '1 day' : `${d} days`}`;
}

/** Days from `asOf` to `at` (negative once past), or null. */
export function daysUntil(at: string | undefined, asOf: string): number | null {
  if (!at) return null;
  const ms = Date.parse(at) - Date.parse(asOf);
  return Number.isFinite(ms) ? Math.ceil(ms / DAY) : null;
}

export const sevWord = (s: Blocker['severity']) => (s === 'blocked' ? 'Blocked' : 'Needs attention');
export const sevShort = (s: Blocker['severity']) => (s === 'blocked' ? 'Blocked' : 'Attention');
