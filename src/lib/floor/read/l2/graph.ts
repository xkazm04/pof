/** Server-only: the `graph` pages, a record whose content is a graph or sequence (state graph, screen flow, dialogue tree, story arc, tutorial, input scheme). */
import type { L2Family } from './family';

export const graphFamily: L2Family = {
  kinds: ['graph'],
  index: () => [],
  page: () => null,
};
