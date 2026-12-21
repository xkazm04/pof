/** `FloorL2` kind `graph`: a record whose content is a graph or sequence (state graph, screen flow, dialogue tree, story arc, tutorial, input scheme). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const GraphSchema = Open({ kind: z.literal('graph'), ...RecordCore });
export type GraphItem = z.infer<typeof GraphSchema>;
