/**
 * What Poof derives about one area by itself, from the snapshot alone (the agent never writes these): the area's
 * decisions by state, its open problems with their age and who moves them, how fresh its evidence is, and what changed
 * in it over the last two weeks. Also the Ship room's milestone line, drawn from `meta.milestones` + `meta.launchAt`.
 * No React, no clock: every age is measured against the snapshot's `asOf`.
 */
import type { HistoryEntry, StatusSnapshot } from '@pof-std/contracts';
import { isSettled, moverOf, type PlanArea } from './model';

const DAY = 86_400_000;
/** Evidence older than this is stale: shown as such, never as current. */
export const STALE_DAYS = 14;
/** The change histogram's window. */
export const PULSE_DAYS = 14;

export interface Pulse {
  decisions: { settled: number; drafted: number; open: number; total: number };
  problems: { open: number; blocked: number; mine: number; oldestDays: number | null };
  /** Decisions in the area that carry evidence; failing = the newest evidence did not pass. */
  evidence: { checks: number; failing: number; newestDays: number | null; stale: boolean };
  /** One count per day, oldest first (`PULSE_DAYS` long), the total, and the newest change. */
  changes: { days: number[]; total: number; last: HistoryEntry | null };
}

const daysAgo = (at: string, asOf: string) => {
  const ms = Date.parse(asOf) - Date.parse(at);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / DAY)) : null;
};

/** A history line belongs to an area when its decision does, or when it set that area's view. */
export function inArea(h: HistoryEntry, snap: StatusSnapshot, area: PlanArea): boolean {
  if (h.dimension) return snap.dimensions[h.dimension]?.area === area.id;
  return h.kind === 'view-set' && h.what.startsWith(`View set: ${area.label} (`);
}

export function pulseOf(snap: StatusSnapshot, area: PlanArea): Pulse {
  const live = area.decisions.filter((d) => d.state !== 'na');
  const settled = live.filter((d) => isSettled(d.state)).length;
  const drafted = live.filter((d) => d.state === 'proposed').length;
  const ages = area.problems.map((b) => daysAgo(b.openedAt, snap.asOf)).filter((n): n is number => n !== null);
  const ev = area.decisions.map((d) => d.provenance?.evidence).filter((e) => !!e);
  const evAges = ev.map((e) => daysAgo(e.at, snap.asOf)).filter((n): n is number => n !== null);
  const newestDays = evAges.length ? Math.min(...evAges) : null;
  const days = Array.from({ length: PULSE_DAYS }, () => 0);
  let total = 0;
  let last: HistoryEntry | null = null;
  for (const h of snap.history) {
    if (!inArea(h, snap, area)) continue;
    const d = daysAgo(h.at, snap.asOf);
    if (d === null || d >= PULSE_DAYS) continue;
    days[PULSE_DAYS - 1 - d] += 1;
    total += 1;
    if (!last || Date.parse(h.at) > Date.parse(last.at)) last = h;
  }
  return {
    decisions: { settled, drafted, open: live.length - settled - drafted, total: live.length },
    problems: {
      open: area.problems.length,
      blocked: area.problems.filter((b) => b.severity === 'blocked').length,
      mine: area.problems.filter((b) => moverOf(b).needsHuman).length,
      oldestDays: ages.length ? Math.max(...ages) : null,
    },
    evidence: { checks: ev.length, failing: ev.filter((e) => !e.passed).length, newestDays, stale: newestDays !== null && newestDays > STALE_DAYS },
    changes: { days, total, last },
  };
}

/** "today", "yesterday", "5 days", "3 weeks", "4 months": an age in whole units. */
export function ageWords(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 21) return `${days} days`;
  if (days < 61) return `${Math.round(days / 7)} weeks`;
  return `${Math.round(days / 30.4)} months`;
}

/* ------------------------------------------------------------ the milestone line (Ship) */

export interface TimelineMark { label: string; date: string; pct: number; done: boolean; late: boolean; launch?: boolean }
export interface Timeline { marks: TimelineMark[]; today: number; start: string; end: string; next: TimelineMark | null; late: number }

/**
 * The milestones on one line from the first milestone (or onboarding) to launch, with today's place. A milestone whose
 * day has passed and is not done is late (said in words, never only by colour). `null` without milestones.
 */
export function timelineOf(snap: StatusSnapshot): Timeline | null {
  const ms = snap.meta.milestones;
  if (!ms?.length) return null;
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const start = Math.min(day(ms[0].date), Date.parse(snap.meta.onboardedAt));
  const launch = snap.meta.launchAt ? Date.parse(snap.meta.launchAt) : NaN;
  const end = Math.max(...ms.map((m) => day(m.date)), Number.isFinite(launch) ? launch : 0);
  const now = Date.parse(snap.asOf);
  if (!Number.isFinite(start) || !(end > start)) return null;
  const pct = (t: number) => Math.max(0, Math.min(100, (100 * (t - start)) / (end - start)));
  const marks: TimelineMark[] = ms.map((m) => ({
    label: m.label, date: m.date, pct: pct(day(m.date)), done: m.done === true, late: m.done !== true && day(m.date) < now,
  }));
  const launchDay = Number.isFinite(launch) ? new Date(launch).toISOString().slice(0, 10) : null;
  if (launchDay && !ms.some((m) => m.date === launchDay)) {
    marks.push({ label: snap.meta.launchLabel ?? 'Launch', date: launchDay, pct: 100, done: false, late: launch < now, launch: true });
  }
  return {
    marks, today: pct(now), start: new Date(start).toISOString().slice(0, 10), end: new Date(end).toISOString().slice(0, 10),
    next: marks.find((m) => !m.done) ?? null, late: marks.filter((m) => m.late).length,
  };
}
