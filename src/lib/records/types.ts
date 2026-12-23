/**
 * What a game's records hold, as the stored tables keep them. Everything but the ids is written by an agent, so a part
 * of another shape reads as absent and never takes the record (or the list it is in) with it.
 */
import { z } from 'zod';

const strings = z.array(z.string()).optional().catch(undefined);
const words = z.string().min(1).optional().catch(undefined);

const RecordLinkSchema = z.object({ catalogId: z.string(), entityId: z.string(), role: z.string().default('') });
export type RecordLink = z.infer<typeof RecordLinkSchema>;

/** Where a record's values came from. `kind: 'ingest'` = copied from another game's tables, for reference only. */
const RecordProvenanceSchema = z.object({
  kind: words, canonProfile: words, sourceGame: words, sourceProject: words, sourceFile: words,
  sourceRow: z.union([z.string(), z.number()]).optional().catch(undefined), licenceNote: words,
});

/** `catalog_entities.data`: the record itself; its own fields are in `data`. */
export const RecordBodySchema = z.object({
  name: words,
  categoryPath: strings,
  tags: strings,
  links: z.array(RecordLinkSchema).optional().catch(undefined),
  provenance: RecordProvenanceSchema.optional().catch(undefined),
  lifecycle: words,
  ueAssets: strings,
  lastTestResult: words,
  data: z.unknown().optional(),
});

export type StoredRecord = z.infer<typeof RecordBodySchema> & { id: string; catalogId: string; name: string };

/** The result of one production step, without its content. */
export interface StepResult {
  catalogId: string;
  entityId: string;
  step: string;
  /** `pass`, `pending`, `fail`, `deferred`, ... as its check wrote it. */
  status: string;
  reason?: string;
  updatedAt?: string;
  /** Names the content this result holds; absent = nothing can say whether a review read this version. */
  contentHash?: string;
}

/** A step's result with what was made. */
export interface StepContent extends StepResult { data: Record<string, unknown> }

/** The current review of one step by one judge. */
export interface StepReview {
  catalogId: string;
  entityId: string;
  step: string;
  judge: 'llm-panel' | 'vlm' | 'human';
  verdict: 'pass' | 'fail';
  /** 0 to 100. */
  score: number;
  findings: string;
  contentHash?: string;
  judgedAt?: string;
}
