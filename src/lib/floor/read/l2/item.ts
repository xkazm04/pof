/** Server-only: the `item` pages, a catalog item that is not a weapon (armor, consumables, ...). */
import type { L2Family } from './family';

export const itemFamily: L2Family = {
  kinds: ['item'],
  index: () => [],
  page: () => null,
};
