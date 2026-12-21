'use client';

/** The Desk surface of a `pipeline` record: a catalog record read through its production steps, for catalogs without a surface of their own. */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';

export default function PipelinePage({ item }: { ctx: DeskContext; item: PipelineItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
