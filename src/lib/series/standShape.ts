import { z } from 'zod';
import { RecordId } from '@/lib/game-status/recordShape';
import { CanonNode, CanonSays } from '@/lib/series/canonShape';
import { PartGameId } from '@/lib/series/seriesShape';

export const Reason = z.string().trim().min(1).max(4000);
export const StandInputSchema = z.strictObject({
  entry: RecordId,
  game: PartGameId,
  state: z.enum(['kept', 'changed', 'left out']),
  node: CanonNode.optional(),
  why: Reason.optional(),
  says: CanonSays.optional(),
  outcomes: z.record(RecordId, CanonSays).optional(),
  gives: z.boolean().optional(),
}).superRefine((stand, ctx) => {
  const required = stand.state === 'kept' ? ['node'] as const
    : stand.state === 'changed' ? ['why', 'says'] as const : ['why'] as const;
  for (const field of required) if (!stand[field]) {
    ctx.addIssue({ code: 'custom', path: [field], message: 'Required for this stand.' });
  }
});
