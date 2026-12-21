/**
 * The story group's L2 pages (economy entries and achievements), built from the same derivation as their L1 rows so a
 * row and its page cannot disagree (`app/story.js`, "Derived L2 entries"). The L2 read model (`../l2`) merges these
 * into its index and page lookup.
 *
 *  - economy: one page per economy row, `l1 = { node: 'economy', id: rowId }` (a decision card opens its `dimension` page);
 *  - achievement: one page per row of the Achievements room.
 */
import type { FloorL1, FloorL2, FloorL2Index, JsonObject } from '@/lib/floor/types';
import type { FloorGame } from '../game';
import { buildL1 } from './index';
import { getAllFlows } from '@/lib/economy/definitions';
import { noteWords } from '../l2/recordNote';
import { stepReader } from '../l2/stepGrade';
import { economyItems } from './story';

/** A row or card as a JSON record (drops undefined, which `JsonValue` has no room for). */
function record(v: object): JsonObject {
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as JsonObject;
}

/** A page per economy row. A decision of the room has one page, its `dimension` page (`../l2/dimension`). */
export function economyPages(game: FloorGame, c: FloorL1 | null | undefined): FloorL2[] {
  if (!c) return [];
  const flows = new Map(getAllFlows().map((f) => [f.id, f]));
  return (c.economy ?? economyItems(c)).filter((it) => it.kind !== 'decision').map((it) => {
    const row = c.rows.find((r) => r.id === it.rowId);
    // A flow that takes a share of the purse states no fixed amount: its base of 0 is not a price of 0.
    const share = row?.baseAmount !== undefined ? flows.get(it.key)?.percentOfBalance : undefined;
    const said = (v: unknown) => (typeof v === 'string' ? noteWords(v) : undefined);
    return {
      gameId: game.id, key: it.key,
      item: {
        kind: 'economy' as const, l1: { node: 'economy', id: it.rowId, name: it.name }, title: it.name, item: it.kind,
        record: record({ ...(row ?? it), state: it.state, percentOfBalance: share, why: said(row?.stateNote), valueWhy: said(row?.valueNote) }), sources: [it.source],
      },
    };
  });
}

/** Old addresses of a decision (`economy:decision:<id>`): answered by lookup only, never listed, so the Desk can lead
 *  on to the `dimension` page instead of a dead end. */
function movedDecisions(game: FloorGame, c: FloorL1 | null | undefined): FloorL2[] {
  return (c?.economy ?? []).filter((it) => it.kind === 'decision' && it.decision).map((it) => ({
    gameId: game.id, key: it.key,
    item: { kind: 'economy', l1: { node: 'economy', id: it.rowId, name: it.name }, title: it.name, item: 'decision', record: { decision: it.decision as string }, sources: [it.source] },
  }));
}

export function achievementPages(game: FloorGame, c: FloorL1 | null | undefined): FloorL2[] {
  if (!c) return [];
  // A design catalog's achievements are made in production steps, graded as their row is.
  const steps = c.facets.some((f) => f.group === 'step') ? stepReader('achievements') : undefined;
  return c.rows.map((r) => ({
    gameId: game.id, key: r.id,
    item: { kind: 'achievement', l1: { node: 'achievements', id: r.id, name: r.name }, title: r.name, record: record(steps ? { ...r, steps: steps(r.id).all } : r), sources: [c.source] },
  }));
}

export function storyL2Pages(game: FloorGame): { index: FloorL2Index; pages: FloorL2[] } {
  const economy = buildL1(game, 'economy');
  const pages = [...economyPages(game, economy), ...achievementPages(game, buildL1(game, 'achievements'))];
  const index: FloorL2Index = {};
  for (const p of pages) {
    const l1 = 'l1' in p.item ? p.item.l1 : undefined;
    if (!l1 || typeof l1 !== 'object' || Array.isArray(l1) || !('node' in l1)) continue;
    const node = String(l1.node);
    const id = String(l1.id);
    ((index[node] ??= {})[id] ??= []).push({ kind: p.item.kind, key: p.key });
  }
  return { index, pages: [...pages, ...movedDecisions(game, economy)] };
}
