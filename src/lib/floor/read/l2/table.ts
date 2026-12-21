/** Server-only: the `table` pages, a rules record (affix, loot table, recipe, currency, vendor, faction, status effect). */
import type { L2Family } from './family';

export const tableFamily: L2Family = {
  kinds: ['table'],
  index: () => [],
  page: () => null,
};
