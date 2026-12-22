/** What each form's reader answers; `graph.ts` adds the record core and the steps. */
import type { GraphItem } from '@/lib/floor/model/l2/graph';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { obj, stepArtifact } from '../catalog';
import { isTableCatalog } from '../rules/record';

export type Built = Pick<GraphItem, 'form' | 'checks'> &
  Partial<Pick<GraphItem, 'graph' | 'controls' | 'clip' | 'lesson' | 'limits' | 'subtitle' | 'links' | 'asWritten'>>;

export type StepData = (step: string) => Record<string, unknown> | undefined;

/** One entity's step documents by step name. */
export const stepReader = (catalogId: string, entity: StoredCatalogEntity): StepData => (step) => obj(stepArtifact(catalogId, entity.id, step)?.data);

/** The kinds of page a catalog's rows open. One not named here opens a `table` or a `pipeline` page, as the families do. */
const PAGE_KINDS: Readonly<Record<string, readonly string[]>> = {
  characters: ['character', 'enemy'], bestiary: ['enemy', 'character'], quests: ['quest', 'questmap'], spellbook: ['ability', 'spell'], items: ['item', 'weapon'],
  'dialog-trees': ['graph'], 'tutorial-beats': ['graph'], 'input-schemes': ['graph'], 'screen-flow': ['graph'], 'state-graph': ['graph'], 'story-arcs': ['graph'],
  'zone-map': ['zone'], 'combat-map': ['encounter'], music: ['audio'], ambient: ['audio'], achievements: ['achievement'],
};
/** Links a step wrote (`{catalogId, entityId, role}`) as record links; the page keeps those the game has a page for. */
export function linkTo(catalogId: string, entityId: string, desc: string): { kind: string; key: string; desc: string }[] {
  return (PAGE_KINDS[catalogId] ?? [isTableCatalog(catalogId) ? 'table' : 'pipeline']).map((kind) => ({ kind, key: entityId, desc }));
}
