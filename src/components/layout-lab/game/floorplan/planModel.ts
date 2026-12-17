/**
 * Floor Plan v2's pure reading of a `pof.status-snapshot/4`: what each room's status strip draws, when its walls are
 * heavy, which view blocks it shows, what the hall headlines when nothing is selected (the top move), the two lanes of
 * problems, and the review queue of drafts. No React, no clock: ages and countdowns are measured against `asOf`.
 */
import type { Blocker, Dominant, StatusSnapshot, StatusView, ViewBlock } from '@pof-std/contracts';
import { isSettled, moverOf, planAreas, planDecisions, type PlanArea, type PlanDecision } from './model';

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

export interface Room {
  area: PlanArea;
  /** One per decision that applies, in strip order. */
  segments: Segment[];
  drafts: number;
  open: number;
  /** Nothing open or drafted (and something applies): heavy walls. */
  settled: boolean;
  view: StatusView | undefined;
  /** The room view's key figure, drawn in the room's header. */
  figure: FigureBlock | undefined;
  /** The room view's other blocks, drawn compactly. */
  blocks: ViewBlock[];
}

export function roomOf(area: PlanArea, view: StatusView | undefined): Room {
  const segs = area.decisions.map(segmentOf).filter((s): s is Segment => s !== null);
  const segments = SEGMENT_ORDER.flatMap((k) => segs.filter((s) => s === k));
  const live = area.decisions.filter((d) => d.state !== 'na');
  const drafts = live.filter((d) => d.state === 'proposed').length;
  const open = live.filter((d) => d.state === 'open' || d.state === 'asked').length;
  const room = view?.room ?? [];
  const figure = room.find((b): b is FigureBlock => b.type === 'figure');
  return {
    area, segments, drafts, open, view, figure,
    settled: live.length > 0 && live.every((d) => isSettled(d.state)),
    blocks: room.filter((b) => b !== figure),
  };
}

export function planRooms(snap: StatusSnapshot): Room[] {
  return planAreas(snap, planDecisions(snap)).map((a) => roomOf(a, snap.views?.[a.id]));
}

/** "6 drafts · 1 open", "all settled", "not needed". */
export function stripWords(r: Room): string {
  const parts = [r.drafts && `${r.drafts} ${r.drafts === 1 ? 'draft' : 'drafts'}`, r.open && `${r.open} open`].filter(Boolean);
  if (parts.length) return parts.join(' · ');
  return r.segments.length === 0 ? 'not needed' : r.settled ? 'all settled' : `${r.segments.length} decisions`;
}

/** The drafted decisions waiting for the owner, in plan order (one area, or all). */
export function draftIds(snap: StatusSnapshot, area?: string): string[] {
  return planDecisions(snap).filter((d) => d.state === 'proposed' && (!area || d.area === area)).map((d) => d.id);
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
