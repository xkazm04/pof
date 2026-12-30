import { z } from 'zod';
import { RecordId } from '@/lib/game-status/recordShape';
import { PartGameId } from '@/lib/series/seriesShape';

export const CANON_KINDS = ['person', 'place', 'event', 'fact', 'look', 'sound', 'term'] as const;
export const CanonSays = z.string().trim().min(1).max(600);
export const CanonNode = z.string().trim().regex(/^[\p{L}\p{N}:._/ -]{1,400}$/u)
  .refine((id) => !id.startsWith('/') && !id.split('/').includes('..'), 'Must name a game net node.');
const Outcome = z.strictObject({ id: RecordId.refine((id) => id !== 'all'), says: CanonSays });

export const CanonEntrySchema = z.strictObject({
  id: RecordId,
  kind: z.enum(CANON_KINDS),
  says: CanonSays,
  about: z.array(z.string().trim().min(1).max(200)).max(12),
  since: PartGameId,
  until: PartGameId.optional(),
  weight: z.enum(['fixed', 'open']),
  from: z.strictObject({ game: PartGameId, node: CanonNode }),
  quote: z.string().trim().min(1).max(6000),
  outcomes: z.array(Outcome).min(2).max(8).optional(),
  stands: RecordId.optional(),
}).superRefine(({ kind, outcomes, stands }, ctx) => {
  if (outcomes && kind !== 'event') {
    ctx.addIssue({ code: 'custom', path: ['outcomes'], message: 'Only events can have outcomes.' });
  }
  if (outcomes && new Set(outcomes.map(({ id }) => id)).size !== outcomes.length) {
    ctx.addIssue({ code: 'custom', path: ['outcomes'], message: 'Outcome ids must be unique.' });
  }
  if (outcomes ? stands !== 'all' && !outcomes.some(({ id }) => id === stands) : stands !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['stands'], message: 'Choose an outcome id or all for an event with outcomes.' });
  }
});

export type CanonEntry = z.infer<typeof CanonEntrySchema>;
