/** What each form's reader answers; `graph.ts` adds the record core and the steps. */
import type { GraphItem } from '@/lib/floor/model/l2/graph';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { obj, stepArtifact } from '../catalog';

export type Built = Pick<GraphItem, 'form' | 'checks'> &
  Partial<Pick<GraphItem, 'graph' | 'controls' | 'clip' | 'lesson' | 'limits' | 'subtitle' | 'links' | 'asWritten'>>;

export type StepData = (step: string) => Record<string, unknown> | undefined;

/** One entity's step documents by step name. */
export const stepReader = (catalogId: string, entity: StoredCatalogEntity): StepData => (step) => obj(stepArtifact(catalogId, entity.id, step)?.data);

/** Links a step wrote (`{catalogId, entityId, role}`) as record links; the page keeps those the game has a page for. */
const PAGE_KINDS: Readonly<Record<string, readonly string[]>> = {
  characters: ['character', 'enemy'], bestiary: ['enemy', 'character'], quests: ['quest', 'questmap'], spellbook: ['ability', 'spell'], 'dialog-trees': ['graph'],
  'hud-elements': ['asset'], 'icon-sets': ['asset'], vfx: ['asset'], 'tutorial-beats': ['graph'], 'input-schemes': ['graph'], 'screen-flow': ['graph'], factions: ['dimension', 'table'],
};
export function linkTo(catalogId: string, entityId: string, desc: string): { kind: string; key: string; desc: string }[] {
  return (PAGE_KINDS[catalogId] ?? []).map((kind) => ({ kind, key: entityId, desc }));
}
