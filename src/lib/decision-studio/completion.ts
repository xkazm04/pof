/**
 * Onboarding completion: how many of a game's design decisions are settled, per area, and which are still open. Pure
 * and client-safe (the /decide completion sheet reads it from the status snapshot it already has).
 *
 * The set is EVERY decision, explored in the Studio or not: the base `DEFAULT_DIMENSIONS` (65) in its own order, plus
 * any decision the snapshot carries beyond it (a genre pack's additions), after them. A decision the snapshot does
 * not carry counts as `open`. Settled = `confirmed | locked | evidenced | na`; a proposal still waits on the owner.
 */
import { DEFAULT_DIMENSIONS } from '@pof-std/contracts';

export const SETTLED_STATES: readonly string[] = ['confirmed', 'locked', 'evidenced', 'na'];

/** What completion needs from a status snapshot (`StatusSnapshot` fits). */
export interface CompletionInput {
  dimensions?: Record<string, { area: string; label: string; state: string }>;
  areas?: readonly { id: string; label: string }[];
}

export interface OpenDecision { dimension: string; label: string; area: string; state: string }
export interface AreaCompletion { area: string; label: string; total: number; settled: number }
export interface Completion {
  total: number;
  settled: number;
  open: OpenDecision[];
  byArea: AreaCompletion[];
}

export const isSettled = (state: string | undefined): boolean => !!state && SETTLED_STATES.includes(state);

/** The planned work run the handoff logs (`floorPlanHandoff.ts`); its presence in the snapshot means "handed off". */
export const HANDOFF_WORK_TITLE = 'Fill the Floor Plan rooms';

/**
 * Whether the game is past onboarding, so the sheet only opens the Floor Plan: its phase is set and is not `concept`,
 * or the handoff's work run is in the snapshot.
 */
export function isPastOnboarding(snap: { meta?: { phase?: string }; work?: readonly { title: string }[] } | null | undefined): boolean {
  const phase = snap?.meta?.phase;
  return (!!phase && phase !== 'concept') || !!snap?.work?.some((w) => w.title === HANDOFF_WORK_TITLE);
}

export function completionOf(snap: CompletionInput | null | undefined): Completion {
  const dims = snap?.dimensions ?? {};
  const base = DEFAULT_DIMENSIONS.dimensions;
  const baseIds = new Set(base.map((d) => d.id));
  const rows = [
    ...base.map((d) => ({ dimension: d.id, area: d.area, label: dims[d.id]?.label ?? d.label, state: dims[d.id]?.state ?? 'open' })),
    ...Object.entries(dims).filter(([id]) => !baseIds.has(id)).map(([id, d]) => ({ dimension: id, area: d.area, label: d.label, state: d.state })),
  ];

  const labels = new Map<string, string>(DEFAULT_DIMENSIONS.areas.map((a) => [a.id, a.label]));
  for (const a of snap?.areas ?? []) labels.set(a.id, a.label);
  const areaOrder = [...DEFAULT_DIMENSIONS.areas.map((a) => a.id)];
  for (const r of rows) if (!areaOrder.includes(r.area)) areaOrder.push(r.area);

  const byArea = new Map<string, AreaCompletion>(areaOrder.map((id) => [id, { area: id, label: labels.get(id) ?? id, total: 0, settled: 0 }]));
  const open: OpenDecision[] = [];
  for (const r of rows) {
    const a = byArea.get(r.area) as AreaCompletion;
    a.total += 1;
    if (isSettled(r.state)) a.settled += 1;
    else open.push(r);
  }
  open.sort((x, y) => areaOrder.indexOf(x.area) - areaOrder.indexOf(y.area));
  const areas = [...byArea.values()].filter((a) => a.total > 0);
  return { total: rows.length, settled: rows.length - open.length, open, byArea: areas };
}
