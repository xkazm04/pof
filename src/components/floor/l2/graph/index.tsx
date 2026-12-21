'use client';

/** The Desk surface of a `graph` record: a record whose content is a graph or sequence (state graph, screen flow, dialogue tree, story arc, tutorial, input scheme). */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { GraphItem } from '@/lib/floor/model/l2/graph';

export default function GraphPage({ item }: { ctx: DeskContext; item: GraphItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
