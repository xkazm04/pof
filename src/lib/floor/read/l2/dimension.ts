/** Server-only: the `dimension` pages, one design dimension of a decision room: the question, the ruling, its evidence. */
import type { L2Family } from './family';

export const dimensionFamily: L2Family = {
  kinds: ['dimension'],
  index: () => [],
  page: () => null,
};
