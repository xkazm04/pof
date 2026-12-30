import { z } from 'zod';
import { GAME_ID_PATTERN } from '@/lib/games/types';

export const SeriesId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
export const PartGameId = z.string().regex(GAME_ID_PATTERN);
export const SeriesPartSchema = z.strictObject({
  game: PartGameId,
  label: z.string().trim().min(1).max(200),
  place: z.enum(['main', 'side', 'other']),
});

export const SeriesSchema = z.strictObject({
  id: SeriesId,
  title: z.string().trim().min(1).max(200),
  about: z.string().trim().max(2000).optional(),
  parts: z.array(SeriesPartSchema).min(1).max(40),
}).refine(({ parts }) => new Set(parts.map(({ game }) => game)).size === parts.length,
  { path: ['parts'], message: 'A game may appear only once.' });

export type Series = z.infer<typeof SeriesSchema>;
export type SeriesPart = z.infer<typeof SeriesPartSchema>;
