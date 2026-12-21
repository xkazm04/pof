/**
 * The plan model of one game's L0: room summaries, the drafted building, its growth lots, the group footprints, the
 * rooms recorded problems point at, and the group words. Rebuilt only when the read model changes.
 */
import { useMemo } from 'react';
import type { FloorL0 } from '@/lib/floor/types';
import { GROUP_ORDER, draft } from './draft';
import { groupShapes } from './geometry';
import { attachBlockers, summarize } from './summary';
import type { GroupInfo } from './GroupTile';

/** A group's short word for signs and chips ("Story and progression" -> "Story"). */
export function groupWord(label: string): string {
  const w = label.replace(/\s*\(.*\)/, '').split(/[\s:,]+/)[0] ?? label;
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export function buildPlanModel(l0: FloorL0) {
  const sums = l0.areas.map((a) => summarize(a, l0.images));
  const plan = draft(sums);
  const lots = plan.lots();
  const sorted = [...l0.groups].sort((a, b) => a.order - b.order).map((g) => g.id);
  const order = [...GROUP_ORDER.filter((g) => sorted.includes(g) || sums.some((s) => s.group === g)), ...sorted.filter((g) => !(GROUP_ORDER as readonly string[]).includes(g))];
  const groups = groupShapes(plan, order);
  const flags = attachBlockers(l0, sums);
  const info = new Map<string, GroupInfo>();
  for (const g of l0.groups) info.set(g.id, { id: g.id, label: groupWord(g.label), long: g.label });
  for (const s of sums) if (!info.has(s.group)) info.set(s.group, { id: s.group, label: groupWord(s.group), long: groupWord(s.group) });
  return { sums, plan, lots, groups, flags, info, order };
}
export type PlanModel = ReturnType<typeof buildPlanModel>;

export function usePlanModel(l0: FloorL0): PlanModel {
  return useMemo(() => buildPlanModel(l0), [l0]);
}
