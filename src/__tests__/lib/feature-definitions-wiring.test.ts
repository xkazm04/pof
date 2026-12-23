import { describe, it, expect } from 'vitest';
import { SUB_MODULE_IDS } from '@/types/modules';
import {
  MODULE_PREREQUISITES,
  MODULE_WIRING_ASSETS,
  getWiringAssets,
  type WiringAsset,
} from '@/lib/feature-definitions';

const VALID_KINDS: WiringAsset['kind'][] = [
  'WidgetBlueprint',
  'AnimBlueprint',
  'BehaviorTree',
  'DataTable',
  'InputMappingContext',
  'GameMode',
  'Material',
  'Other',
];

describe('MODULE_PREREQUISITES coverage', () => {
  it('has an explicit entry (possibly []) for every SubModuleId', () => {
    const missing = SUB_MODULE_IDS.filter((id) => !(id in MODULE_PREREQUISITES));
    expect(missing).toEqual([]);
  });
});

describe('MODULE_WIRING_ASSETS coverage', () => {
  it('has an explicit entry for every SubModuleId', () => {
    for (const id of SUB_MODULE_IDS) {
      expect(id in MODULE_WIRING_ASSETS, `missing wiring entry for "${id}"`).toBe(true);
    }
  });

  it('every wiring asset has a non-empty name/note and a valid kind', () => {
    for (const id of SUB_MODULE_IDS) {
      for (const a of getWiringAssets(id)) {
        expect(a.name, `name in ${id}`).toBeTruthy();
        expect(a.note, `note in ${id}`).toBeTruthy();
        expect(VALID_KINDS, `kind in ${id}`).toContain(a.kind);
      }
    }
  });
});
