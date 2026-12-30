/**
 * The L0 structure: Poof's derived default (owner decision 3), with the agent's `setStructure` override applied on
 * top. The rules:
 *
 *  - Groups: the override's groups when one is stored, else the five default groups.
 *  - An area in both keeps the derivation's figures (metrics, health, items, roster, ...) and takes the override's
 *    group, label, symbol, lot and size. Its state is the measured truth when the data measures it (`measured` /
 *    `partial` from a source beats a label); otherwise the override's word. An override that claims `measured` or
 *    `partial` for an area no source measures keeps the derivation's own state and note, or, when only the override names
 *    the area, is shown `no-source` with a note saying so (no invented number).
 *  - An area only the override names (a proposed or planned area) is drawn with no figures.
 *  - Stable lots: an area only the derivation names (new data since the override) is appended with no lot, so it
 *    takes the nearest free lot and nothing the override placed moves.
 */
import { RULES_ROOM } from '@/lib/game-status/ruleRoom';
import { CARRY_ROOM } from '@/components/series/links';
import { FloorStructureSchema, type FloorStructure } from '@pof-std/contracts';
import type { FloorL0, FloorL0Area } from '@/lib/floor/types';
import { isAreaMeasured } from '@/lib/floor/states';
import type { FloorGame } from '../game';
import { floorDoc } from '../sources';

export const DEFAULT_GROUPS: FloorL0['groups'] = [
  { id: 'equipment', label: 'Equipment', order: 0 },
  { id: 'story', label: 'Story and progression', order: 1 },
  { id: 'assets', label: 'Assets (audio, art, video)', order: 2 },
  { id: 'gameplay', label: 'Gameplay', order: 3 },
  { id: 'core', label: 'Core', order: 4 },
];

export interface StoredStructure { structure: FloorStructure; by: string; at: string }

/** The agent's plan structure, or undefined: none was set, or the stored one can no longer be read (logged; the default plan is drawn). */
export function storedStructure(game: FloorGame): StoredStructure | undefined {
  const d = floorDoc(game, 'structure', 'the plan structure', FloorStructureSchema);
  return d && d !== 'broken' ? { structure: d.data, by: d.by, at: d.at } : undefined;
}

export interface Structured {
  groups: FloorL0['groups'];
  areas: FloorL0Area[];
  structure: FloorL0['structure'];
}

export function applyStructure(derived: FloorL0Area[], stored: StoredStructure | undefined): Structured {
  if (!stored) return { groups: DEFAULT_GROUPS, areas: derived, structure: { source: 'derived' } };
  const s = stored.structure;
  const byId = new Map(derived.map((a) => [a.id, a]));
  const groups = new Set(s.groups.map((g) => g.id));
  const fallbackGroup = [...s.groups].sort((a, b) => a.order - b.order)[0].id;
  const areas: FloorL0Area[] = [];
  for (const o of s.areas) {
    const d = byId.get(o.id);
    if ((o.id === RULES_ROOM || o.id === CARRY_ROOM) && !d) continue;
    const place = { group: o.group, label: o.label, ...(o.symbol ? { symbol: o.symbol } : {}), ...(o.lot ? { lot: o.lot } : {}), ...(o.size ? { size: o.size } : {}) };
    if (d) {
      const keep = isAreaMeasured(d.state) || isAreaMeasured(o.state);
      if (d.id === RULES_ROOM || d.id === CARRY_ROOM) {
        place.group = groups.has(d.group) ? d.group : fallbackGroup;
        place.label = d.label;
      }
      areas.push({ ...d, ...place, state: keep ? d.state : o.state, ...(!keep && o.note ? { note: o.note } : {}), ...(o.source && !d.source ? { source: o.source } : {}) });
      byId.delete(o.id);
      continue;
    }
    const claimsNumber = isAreaMeasured(o.state);
    areas.push({
      id: o.id, ...place, metrics: [],
      state: claimsNumber ? 'no-source' : o.state,
      ...(claimsNumber
        ? { note: `On the plan, but nothing measures it yet${o.note ? ` (${o.note})` : ''}` }
        : o.note ? { note: o.note } : {}),
      ...(o.source ? { source: o.source } : {}),
    });
  }
  // New data since the override: appended unplaced, in its group when the override has it.
  for (const d of byId.values()) areas.push({ ...d, group: groups.has(d.group) ? d.group : fallbackGroup });
  return {
    groups: s.groups.map((g) => ({ id: g.id, label: g.label, order: g.order })),
    areas,
    structure: { source: 'agent', ...(s.by ?? stored.by ? { by: s.by ?? stored.by } : {}), reason: s.reason, at: stored.at.slice(0, 40) },
  };
}
