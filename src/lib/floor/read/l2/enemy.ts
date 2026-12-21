/** Server-only: the `enemy` pages, an enemy of the combat lab: numbers, attacks, reactions. */
import type { L2Family } from './family';

export const enemyFamily: L2Family = {
  kinds: ['enemy'],
  index: () => [],
  page: () => null,
};
