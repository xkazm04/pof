/**
 * The milestone line Poof draws itself (in Vision, which holds ship) from `meta.milestones` + `meta.launchAt`. The
 * per-area pulse that lived here left with the 2026-12-19 room redesign (the settle bar says what waits instead).
 * No React, no clock: every age is measured against the snapshot's `asOf`.
 */
import type { StatusSnapshot } from '@pof-std/contracts';

/** Evidence or a measurement older than this is stale: shown as such, never as current. */
export const STALE_DAYS = 14;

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
