/** Server-only: the `pipeline` pages, a catalog record read through its production steps, for catalogs without a surface of their own. */
import type { L2Family } from './family';

export const pipelineFamily: L2Family = {
  kinds: ['pipeline'],
  index: () => [],
  page: () => null,
};
