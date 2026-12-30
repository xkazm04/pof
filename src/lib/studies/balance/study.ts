import { breaksOf, numbersOf, worthOf, type Break, type Numbers, type WorthOf } from '@/lib/studies/balance/numbers';
import { StudyAsk, type Study } from '@/lib/studies/world';

export interface BalanceAnswer {
  collections: { id: string; label: string; fields: number }[];
  categories?: string[];
  numbers?: Numbers;
  worth?: WorthOf;
  breaks?: Break[];
  along?: string;
  path?: string;
}

export const study: Study = (world, query): BalanceAnswer => {
  const counts = world.collections.map(({ id, label }) => ({ id, label, fields: numbersOf(world, id).fields.length }));
  const collections = counts.filter(({ fields }) => fields > 0)
    .sort((a, b) => b.fields - a.fields || a.id.localeCompare(b.id));
  const requested = query.get('collection');
  if (requested !== null && !collections.some(({ id }) => id === requested)) {
    throw new StudyAsk('No collection with numeric fields named "' + requested + '".');
  }
  const collection = requested ?? collections[0]?.id;
  const category = query.get('category');
  const numbers = collection === undefined ? undefined : numbersOf(world, collection, category ?? undefined);

  const pair = (first: string, second: string): [string, string] | undefined => {
    const a = query.get(first), b = query.get(second);
    if (a === null && b === null) return;
    if (a === null || b === null) throw new StudyAsk('Choose both ' + first + ' and ' + second + '.');
    for (const path of [a, b]) {
      if (!numbers?.fields.some((field) => field.path === path)) throw new StudyAsk('No numeric field named "' + path + '" in this selection.');
    }
    return [a, b];
  };
  const worth = pair('gain', 'cost'), trend = pair('along', 'path');
  if (!numbers) return { collections };
  const categories = [...new Set(world.records.flatMap((record) =>
    record.collection === collection && !record.unreadable && record.category ? [record.category] : [],
  ))].sort();
  return {
    collections, categories, numbers,
    ...(worth ? { worth: worthOf(numbers, ...worth) } : {}),
    ...(trend ? { breaks: breaksOf(numbers, ...trend), along: trend[0], path: trend[1] } : {}),
  };
};
