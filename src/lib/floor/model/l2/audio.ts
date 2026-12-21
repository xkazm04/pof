/** `FloorL2` kind `audio`: a sound of the game (music, SFX, ambience, voice sets). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const AudioSchema = Open({ kind: z.literal('audio'), ...RecordCore });
export type AudioItem = z.infer<typeof AudioSchema>;
