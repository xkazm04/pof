/** Server-only: the `encounter` pages, a combat-map encounter: layout, waves, win and fail. */
import type { L2Family } from './family';

export const encounterFamily: L2Family = {
  kinds: ['encounter'],
  index: () => [],
  page: () => null,
};
