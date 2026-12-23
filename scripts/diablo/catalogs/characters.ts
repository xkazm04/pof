import { aggregateClassWrappers, classesWithoutAttributes } from '@/lib/catalog/reference/classHeroes';
import { listWrappers } from '@/lib/catalog/reference/wrappers-db';
import { withPromotionLoreFacts } from './loreFacts';
import type { CatalogHandler } from './types';

let leftOut: string[] = [];

export const charactersHandler: CatalogHandler = {
  catalogId: 'characters',
  pool: (_db, _sourceId, wrappers) => {
    const characters = wrappers.filter((wrapper) => wrapper.catalogId === 'characters');
    leftOut = classesWithoutAttributes(characters);
    return withPromotionLoreFacts(aggregateClassWrappers(characters));
  },
  report: () => ({
    afterSummary: leftOut.map(
      (folder) => `   LEFT OUT class ${folder}: classes/${folder}/attributes.tsv has no wrapped row (missing or refused)`,
    ),
  }),
  seed: (ctx) => {
    const wrappers = aggregateClassWrappers(listWrappers(ctx.db, {
      sourceId: ctx.sourceId,
      catalogId: 'characters',
    })).filter((wrapper) => !ctx.ids || ctx.ids.includes(wrapper.entity.id));
    ctx.generic(wrappers);
  },
};
