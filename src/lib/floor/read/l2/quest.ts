/** Server-only: the `quest` pages, one quest: beats, dialogue, proof. */
import type { L2Family } from './family';

export const questFamily: L2Family = {
  kinds: ['quest'],
  index: () => [],
  page: () => null,
};
